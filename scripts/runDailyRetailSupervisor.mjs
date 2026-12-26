import { assertBackupFinal, checkBackupSelection, chooseBackup, installBackup } from "./lib/dailyBackup.mjs";
import { assertPartialFinal, installExclusions, isolatedExclusions } from "./lib/dailyPartial.mjs";
import { dailyMetrics, digest, frozenSelection, missingReceipts, recordBlockedTask, recoveryPlan } from "./lib/dailyRecovery.mjs";
import { admittedSourceIds, researchProgress } from "./lib/retailWorkflowState.mjs";
import { verifyRelease, runProbes } from "./lib/workerPreflight.mjs";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { acquireResearchMutex, acquireResearchSession, atomicJson, beginResearchWrite, readResearchSession, updateResearchSession } from "./lib/retailResearchSession.mjs";
import { repairRetailCheckpoint } from "./lib/repairRetailCheckpoint.mjs";
import { assertResearchReady } from "./lib/retailWorkflowState.mjs";
import { adoptSuccessor, expiredAcquisition, claimAttempt, matchesAttempt, failAttempt, failureCode, newCycle, pacificDate, recordPublication } from "./lib/dailyRetailSupervisor.mjs";
import { publishDailyFinal, readHostedReport } from "./lib/verifiedRetailPublication.mjs";
import { publicationRequest } from "./lib/retailPublicationClient.mjs";

const cwd = process.cwd();
const reports = join(cwd, "exports", "arbitrage-finds");
const cycles = join(cwd, "exports", "daily-retail-control");
const [action = "status", ...argv] = process.argv.slice(2);
const args = Object.fromEntries(argv.map(arg => { const split = arg.indexOf("="); return [arg.slice(2, split), arg.slice(split + 1)]; }));
const day = args.day ?? pacificDate(new Date());
const owner = process.env.CODEX_THREAD_ID;
if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (["run", "repair", "recover-partial"].includes(action) && day !== pacificDate(new Date())))
  throw Error("Scan attempts use the current Pacific calendar date");
if (!["status", "alerts", "receipts", "alert", "confirm-email"].includes(action) && !/^[A-Za-z0-9_-]{1,100}$/.test(owner ?? "")) throw Error("This command requires its own chat ID");
const file = join(cycles, day + ".json");
const load = path => JSON.parse(readFileSync(path, "utf8"));
mkdirSync(cycles, { recursive: true });
mkdirSync(reports, { recursive: true });
// Separate lock from the scan writer. It is held only during a CLI invocation,
// never across chat/browser turns. Its process identity permits crash recovery.
const release = acquireResearchMutex(cycles, {});
process.once("exit", release);
const state = existsSync(file) ? load(file) : newCycle(day);
const save = () => atomicJson(file, state);
const live = () => {
  const attempt = state.attempts.at(-1);
  if (attempt?.owner !== owner || attempt.endedAt || state.proof || !(Date.parse(attempt.deadline) > Date.now()))
    throw Error("No current owned attempt");
  return attempt;
};
const watchdogRoot = process.env.RETAIL_WATCHDOG_ROOT ?? join(process.env.USERPROFILE, "OneDrive", "Documents", "Studio Director Agent");

function contextForDay() {
  const names = existsSync(reports) ? readdirSync(reports).filter(name => {
    const match = /^workflow-(\d{13})\.json$/.exec(name);
    return match && pacificDate(Number(match[1])) === day;
  }) : [];
  const matches = names.map(name => ({ ...load(join(reports, name)), contextPath: join(reports, name) }))
    .filter(context => context.dailyDealDate === day && context.draftPath && !context.supersededByRunId);
  if (matches.length > 1) throw Error("Conflicting daily contexts");
  const context = matches[0];
  if (context && [context.finalPath, context.draftPath, context.checkpointPath, context.planPath]
      .some(path => path && dirname(resolve(path)) !== reports)) throw Error("Unexpected daily artifact path");
  return context;
}

function reserveResearch() {
  const current = readResearchSession(cwd);
  if (current?.ownerToken && current.ownerThreadId === owner) {
    process.env.RETAIL_RESEARCH_OWNER = current.ownerToken;
    updateResearchSession(cwd, current.ownerToken, "renew");
    return;
  }
  const session = acquireResearchSession(cwd, { ownerThreadId: owner, binding: current?.binding ?? load(join(cycles, "browser-binding.json")),
    previousOwner: args.previousOwner ? load(resolve(args.previousOwner)) : undefined });
  process.env.RETAIL_RESEARCH_OWNER = session.ownerToken;
}
function releaseOwnResearch() {
  const session = readResearchSession(cwd);
  if (session?.ownerThreadId === owner && session.ownerToken)
    updateResearchSession(cwd, session.ownerToken, "release");
}
async function workflow(argument, deadline) {
  const time = Date.parse(deadline) - Date.now();
  if (!(time > 0)) throw Error("Worker deadline elapsed");
  let heartbeat;
  const timer = setInterval(() => {
    if (!heartbeat) heartbeat = syncHostedStatus().finally(() => { heartbeat = null; });
  }, 60000);
  try {
    await new Promise((ok, reject) => {
      const child = spawn(process.execPath, ["scripts/runRetailWorkflow.mjs", argument, "--localOnly",
        ...(action === "recover-partial" ? ["--savedResearch"] : []),
        ...(argument === "--dailyDeals" && state.renewing ? ["--renewExpired=" + state.renewing] : [])], {
        cwd, env: process.env, stdio: ["ignore", "ignore", "pipe"], windowsHide: true,
        detached: process.platform !== "win32",
      });
      let error = "", expired = false;
      child.stderr.on("data", data => { error = (error + data).slice(-4096); });
      const timeout = setTimeout(() => {
        expired = true;
        if (!child.pid || child.exitCode !== null) return;
        if (process.platform === "win32")
          spawnSync("taskkill.exe", ["/T", "/PID", String(child.pid), "/F"], { windowsHide: true, timeout: 10000 });
        else { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill(); } }
      }, time);
      child.once("error", reject);
      child.once("close", code => {
        clearTimeout(timeout);
        if (expired) reject(Error("Worker deadline elapsed"));
        else if (code !== 0) reject(Error(error || "Workflow step failed"));
        else ok();
      });
    });
  } finally { clearInterval(timer); await heartbeat; }
}
function move(attempt, stage) {
  if (attempt.stage !== stage) attempt.progressAt = new Date().toISOString();
  attempt.stage = stage;
  save();
}

function captureProgress(context) {
  const draft = load(context.draftPath);
  checkBackupSelection(state, draft);
  const manifest = frozenSelection(draft);
  const expected = state.activeManifest ?? (state.substitution ? null : state.manifest);
  if ((expected && (manifest.runId !== expected.runId ||
      digest(manifest.selection) !== digest(expected.selection))) ||
      (state.manifest && manifest.sources !== state.manifest.sources)) throw Error("Daily acquisition identity conflict");
  if (state.substitution) state.activeManifest = manifest;
  if (!state.manifest) {
    state.manifest = manifest;
    state.acquisitionHash = digest(draft);
  }
  const plan = load(context.planPath);
  state.runId = context.runId;
  if (plan.runId !== context.runId || draft.runId !== context.runId) throw Error("Wrong research plan identity");
  const progress = researchProgress(draft, load(context.checkpointPath));
  const queue = plan.summary;
  const attempt = state.attempts.at(-1);
  const stamp = digest([progress, queue, plan.completed.map(task => task.taskId)]);
  if (!attempt.endedAt && attempt.progressHash !== stamp) {
    attempt.progressHash = stamp;
    attempt.progressAt = new Date().toISOString();
  }
  Object.assign(state, { progress, queue, updated: admittedSourceIds(draft).length });
  save();
  return { draft, plan, ...recoveryPlan(plan, state) };
}

async function settleIsolated(context, work, deadline) {
  const { draft, plan } = work;
  const exclusions = isolatedExclusions(state, draft, plan, Date.now(), reports);
  if (!exclusions.length) return work;
  const endWrite = beginResearchWrite();
  try { installExclusions(context, draft, plan, exclusions); }
  finally { endWrite(); }
  await workflow("--resume=" + context.contextPath, deadline);
  return captureProgress(contextForDay());
}

function resumeSuccessor(context) {
  if (!state.renewing || context?.runId === state.renewing) return;
  const previous = readdirSync(reports).filter(name => /^workflow-\d{13}\.json$/.test(name))
    .map(name => load(join(reports, name))).find(item => item.runId === state.renewing);
  adoptSuccessor(state, previous, context, load(context.draftPath));
  save();
}

async function run() {
  // During rollout an earlier unsupervised attempt may already have finished
  // today's scan. Count that real attempt and carry its exact validated final.
  const oldPath = join(reports, "attempt-receipt-" + day.replaceAll("-", "") + ".json");
  if (!state.attempts.length && existsSync(oldPath)) {
    const previous = load(oldPath), context = contextForDay();
    if (context?.validatedAt && previous.runId === context.runId && previous.localValidation === "validated" &&
        previous.publication === "not_attempted" && Number.isFinite(Date.parse(previous.observedAt))) {
      state.attempts.push({ number: 1, owner: "previous-daily-runner", stage: "publication", startedAt: context.startedAt,
        endedAt: previous.observedAt, failure: "local_only", evidencePath: oldPath });
      save();
    }
  }
  // Classify a pre-upgrade rejection only after an exact owner/run match.
  // New journals capture the operation when the worker records the failure.
  if (args.localInboxOwner) {
    const last = state.attempts.at(-1);
    if (action !== "repair" || args.scheduled || state.proof || last?.owner !== args.localInboxOwner ||
        last.failure !== "approval_denied" || !last.endedAt || last.operation || last.stage !== "research" ||
        !state.runId || contextForDay()?.runId !== state.runId) throw Error("Wrong local inbox incident");
    Object.assign(last, { operation: "local_inbox", classifiedBy: owner, classifiedAt: new Date().toISOString() });
  }
  const claim = claimAttempt(state, owner, Date.now());
  save();
  if (claim.action !== "work") return claim;
  const attempt = state.attempts.at(-1);
  try {
    const release = verifyRelease(cwd);
    attempt.release = release;
    attempt.scheduled = args.scheduled === "true" || attempt.scheduled === true;
    let context = contextForDay();
    resumeSuccessor(context);
    if (context && expiredAcquisition(context, load(context.draftPath), Date.now())) {
      if (state.runId && state.runId !== context.runId) throw Error("Daily renewal identity conflict");
      const hosted = await readHostedReport();
      if (hosted?.runId === context.runId) {
        if (!context.validatedAt) throw Error("Hosted publication identity conflict");
        const proof = await publishDailyFinal(context, load(context.finalPath), { allowWrite: false, read: async () => hosted });
        if (!proof) throw Error("Unconfirmed hosted readback");
        recordPublication(state, proof, Date.now());
        save();
        return { action: "published", proof };
      }
      if (Date.parse(hosted?.createdAt) >= Date.parse(load(context.draftPath).createdAt))
        throw Error("A newer hosted publication exists");
      state.renewing = context.runId;
      save();
      context = null;
    }
    if (!context?.validatedAt) {
      move(attempt, context ? "research" : "discovery");
      if (!attempt.probes && (readResearchSession(cwd)?.binding || existsSync(join(cycles, "browser-binding.json")))) {
        await syncHostedStatus();
        attempt.probes = await runProbes(cwd, !context);
        save();
        if (!context && !attempt.probes.transport) throw Error("Network probes failed before discovery");
      }
      const current = readResearchSession(cwd);
      if (current?.ownerToken && current.ownerThreadId !== owner && !args.previousOwner) {
        return { action: "verify_previous_owner", ownerThreadId: current.ownerThreadId,
          ownerAttemptId: current.ownerAttemptId, leaseExpiresAt: current.leaseExpiresAt, deadline: attempt.deadline };
      }
      reserveResearch();
      if (context) {
        const endWrite = beginResearchWrite();
        try {
          const repaired = repairRetailCheckpoint(context);
          if (state.substitution) installBackup(state, context);
          if (repaired) { attempt.repairs = [...(attempt.repairs ?? []), repaired]; save(); }
        } finally { endWrite(); }
      }
      await workflow(context ? "--resume=" + context.contextPath : "--dailyDeals", attempt.deadline);
      context = contextForDay();
      resumeSuccessor(context);
      if (!context?.planPath) throw Error("Workflow did not produce its daily research plan");
      state.runId = context.runId;
      move(attempt, "research");
      let work = captureProgress(context);
      const session = readResearchSession(cwd);
      const decision = session?.ownerThreadId === owner && session.phase === "research" &&
        session.workflowRunId === context.runId && !session.blockerCode &&
        chooseBackup(state, work.draft, work.plan);
      if (decision) {
        live();
        const endWrite = beginResearchWrite();
        try {
          state.substitution = decision;
          save(); // Commit the one permitted replacement before updating any artifact.
          installBackup(state, context);
        } finally { endWrite(); }
        await workflow("--resume=" + context.contextPath, attempt.deadline);
        context = contextForDay();
        work = captureProgress(context);
      }
      if (session?.ownerThreadId === owner && session.phase === "research" &&
          session.workflowRunId === context.runId && !session.blockerCode && !work.next && (work.blocked || work.retryLater)) {
        live();
        work = await settleIsolated(context, work, attempt.deadline);
      }
      const { next, remaining, blocked, retryLater } = work;
      if (!state.updated) throw Error("No verified source coverage");
      const researchAction = () => {
        return { action: "research", next, remaining, blocked, retryLater, attempt: attempt.number, deadline: attempt.deadline, priorFailure: attempt.priorFailure,
          contextPath: context.contextPath, draftPath: context.draftPath, checkpointPath: context.checkpointPath, planPath: context.planPath };
      };
      if (next?.optional) return researchAction();
      try { assertResearchReady(state.progress, state.queue); } catch { return researchAction(); }
      move(attempt, "validation");
      await workflow("--finish=" + context.contextPath, attempt.deadline);
      context = contextForDay();
    }
    move(attempt, "publication");
    return await publish(context, attempt.deadline);
  } catch (error) {
    const code = failureCode(error, attempt.stage);
    failAttempt(state, owner, code, Date.now());
    save();
    return { action: "await_repair", attempt: attempt.number, stage: attempt.stage,
      failure: code, detail: String(error.message).split("\n").filter(line => !line.trim().startsWith("at ")).slice(0, 2).join(" ").slice(0, 350) };
  }
}

async function publish(context, deadline) {
  state.runId = context.runId;
  const final = load(context.finalPath);
  const draft = load(context.draftPath);
  assertBackupFinal(state, draft, final);
  state.manifest ??= frozenSelection(draft);
  state.metrics = dailyMetrics(final, state.activeManifest ?? state.manifest);
  state.progress = final.researchProgress;
  state.queue = final.researchQueue;
  state.updated = context.updatedSourceCount;
  if (state.manifest.selection.length !== final.researchProgress.selected)
    throw Error("Research incomplete for the selected offers");
  if (!state.metrics.full || draft.researchExclusions?.length || final.researchExclusions?.length)
    assertPartialFinal(state, draft, final, Date.now(), context);
  if (!state.manifest.selection.length) throw Error("No selected offers for daily research");
  state.coverage = { selected: final.researchProgress.selected, excluded: final.researchProgress.excluded ?? 0,
    sources: final.sourceReports.length, impaired: final.sourceReports.filter(report =>
      report.status === "error" || ["failed", "blocked", "empty"].includes(report.productParseHealth) ||
      ["failed", "blocked"].includes(report.catalogHealth)).map(report => report.id) };
  save();
  if (action !== "recover-partial") live();
  const proof = await publishDailyFinal({ ...context, deadline }, final);
  recordPublication(state, proof, Date.now());
  save();
  return { action: "published", proof, completed:state.progress.completed, skipped:state.coverage.excluded,
    limitedCoverage: state.progress.limitedCoverage ?? 0 };
}

// Manual reconciliation only. Never claim another attempt, discover offers,
// start a browser session, or create a second incident.
async function recoverPartial() {
  const release = verifyRelease(cwd);
  if (state.proof) return repair();
  let context = contextForDay();
  if (!context?.localOnly || context.runId !== state.runId || context.publishedAt ||
      state.attempts.length < 3 ||
      !state.attempts.every(row => row.endedAt) || readResearchSession(cwd)?.ownerToken ||
      !["capture_incomplete","edition_unresolved"].includes(state.attempts.at(-1).failure))
    throw Error("No exhausted, reconciled daily research incident available");
  const deadline = new Date(Date.now() + 5 * 60000).toISOString();
  const archive = join(cycles, "before-recovery-" + day + ".json");
  if (!existsSync(archive)) atomicJson(archive, state);
  reserveResearch();
  try {
    if (!context.validatedAt) {
      await workflow("--resume=" + context.contextPath, deadline);
      context = contextForDay();
      const work = await settleIsolated(context, captureProgress(context), deadline);
      if (!state.updated || !work.draft.researchExclusions?.length) throw Error("No verified partial update");
      assertResearchReady(state.progress, state.queue);
      await workflow("--finish=" + context.contextPath, deadline);
      context = contextForDay();
    }
    if (!load(context.finalPath).researchProgress?.excluded) throw Error("Expected a partial final");
    state.assisted = true;
    state.recoveryRelease = release;
    return await publish(context, deadline);
  } finally { releaseOwnResearch(); }
}

function syncWatchdog() {
  const pending = state.repair?.status === "pending" ? state.repair : null;
  if (!state.proof && !pending && !state.alert) return null;
  if (state.watchdog?.recorded && state.watchdog.verified === Boolean(state.proof) && (!pending || state.watchdog.attempt === pending.attempt)) return state.watchdog;
  const verified = Boolean(state.proof);
  const when = verified ? state.proof.publishedAt : pending?.updatedAt ?? state.alert.createdAt;
  const id = "daily-vinyl-retail-arbitrage-scan";
  const dir = join(watchdogRoot, "outputs", "automation-watchdog", "private");
  const revision = pending ? "-attempt-" + pending.attempt : state.previousProof ? "-reconciled-" + state.attempts.length : "";
  const path = join(dir, "events", id + "-" + day + revision + (verified ? "-published.json" : "-down.json"));
  const partialCoverage = Boolean(state.coverage?.impaired?.length || state.coverage?.excluded ||
    state.progress?.limitedCoverage || !state.metrics?.full);
  try {
    if (!existsSync(path)) atomicJson(path, { jobId: id, observedAt: new Date().toISOString(), ...(verified ? { completedAt: when } : {}),
      verified, state: verified ? (partialCoverage ? "warning" : "succeeded") : "failed", runId: state.runId, evidencePath: file,
      summary: verified ? "Daily source update published and verified by hosted run ID and content hashes." + (partialCoverage ? " Coverage is partial." : "")
        : "Automatic repair pending. Last failure: " + state.attempts.at(-1).failure });
    const stored = existsSync(join(dir, "state.json")) ? load(join(dir, "state.json")).jobs?.[id] : null;
    const event = load(path);
    if (!stored || Date.parse(stored.observedAt) < Date.parse(event.observedAt) ||
        (stored.observedAt === event.observedAt && stored.evidencePath !== file)) {
      const result = spawnSync(process.execPath, [join(watchdogRoot, "scripts", "automation-alerts.mjs"), "observe", path],
        { cwd: watchdogRoot, encoding: "utf8", windowsHide: true, timeout: 10000 });
      if (result.status !== 0 || JSON.parse(result.stdout).recorded !== true) throw Error("Watchdog processor rejected the event");
    }
    state.watchdog = { recorded: true, verified, path, attempt: pending?.attempt };
  } catch { state.watchdog = { recorded: false, verified, path, retry: "watchdog_receipt" }; }
  save();
  return state.watchdog;
}

async function repair() {
  if (state.proof) {
    // An independent worker verifies the website even when the local journal says success.
    try {
      const hosted = await readHostedReport();
      const exact = hosted?.runId === state.proof.runId && hosted.publication?.runId === state.proof.runId &&
        hosted.publication.publishedAt === state.proof.publishedAt && hosted.publication.inputHash === state.proof.inputHash &&
        hosted.publication?.payloadHash === state.proof.payloadHash;
      const successor = hosted?.runId !== state.proof.runId && hosted?.publication?.runId === hosted?.runId &&
        Date.parse(hosted?.publication?.publishedAt) > Date.parse(state.proof.publishedAt);
      if (exact || successor) {
        if (exact || state.independentReadback?.result !== "matched")
          state.independentReadback = { result: exact ? "matched" : "newer_publication", at: new Date().toISOString() };
        state.recheckPending = false;
        save();
        return { action: "published", proof: state.proof, independentReadback: state.independentReadback.result };
      }
    } catch { /* An unavailable read never invalidates a previously verified write. */ }
    state.recheckPending = true;
    save();
    return { action: "verify_readback", retry: "read_only" };
  }
  return run();
}

function recordRepairCheck(outcome) {
  // Independent liveness has its own receipt. It cannot mark the scan published.
  const id = "vinyl-scanner-repair-and-outage-alert", at = new Date().toISOString();
  const dir = join(watchdogRoot, "outputs", "automation-watchdog", "private", "events");
  const path = join(dir, id + "-" + at.replace(/[:.]/g, "-") + ".json");
  try {
    atomicJson(path, { jobId: id, observedAt: at, completedAt: at, state: "succeeded", verified: true,
      evidencePath: file, summary: "Independent vinyl repair worker checked the daily cycle. Result: " + outcome.action + "." });
    const proc = spawnSync(process.execPath, [join(watchdogRoot, "scripts", "automation-alerts.mjs"), "observe", path],
      { cwd: watchdogRoot, encoding: "utf8", windowsHide: true, timeout: 10000 });
    return proc.status === 0 && JSON.parse(proc.stdout).recorded === true;
  } catch { return false; }
}

function syncLocalPublication() {
  if (!state.proof || state.localPublication?.recorded) return state.localPublication;
  let unlock;
  try {
    unlock = acquireResearchMutex(cwd);
    const context = contextForDay();
    if (context?.runId !== state.proof.runId || !context.validatedAt) throw Error("Daily context mismatch");
    if (context.hostedPublication?.payloadHash !== state.proof.payloadHash || context.publishedAt !== state.proof.publishedAt) {
      const session = readResearchSession(cwd);
      if (session?.ownerToken && session.ownerThreadId !== owner) throw Error("Research writer busy");
      // The next day's normal research lease can now bind a new workflow.
      atomicJson(context.contextPath, { ...context, publishedAt: state.proof.publishedAt, hostedPublication: state.proof });
    }
    state.localPublication = { recorded: true };
  } catch { state.localPublication = { recorded: false }; }
  finally { unlock?.(); }
  save();
  return state.localPublication;
}

async function syncHostedStatus() {
  const attempt = state.attempts.at(-1);
  if (!attempt || attempt.failure === "approval_denied") return;
  const status = state.proof ? "partial" : attempt.endedAt ? "failed" :
    attempt.stage === "discovery" ? "running" : "research";
  const runId = state.proof?.runId ?? state.runId ?? "daily-" + day;
  const startedAt = attempt.startedAt;
  const final = state.proof || attempt.endedAt;
  const key = digest([startedAt, runId, status, !!state.recheckPending]);
  if (final && !state.proof && state.hostedStatus?.recorded && state.hostedStatus.key === key) return state.hostedStatus;
  if (!attempt.endedAt && !state.proof && attempt.owner === owner) {
    attempt.heartbeatAt = new Date().toISOString();
    save();
  }
  try {
    const read = async () => (await publicationRequest("/api/arbitrage/operations")).json();
    const previous = await read();
    if (state.proof && previous.runId === runId && matchesAttempt(previous, attempt) &&
        previous.status === status &&
        previous.backupSlot === state.substitution?.slot &&
        previous.proof?.inputHash === state.proof.inputHash && previous.proof.payloadHash === state.proof.payloadHash &&
        previous.proof.publishedAt === state.proof.publishedAt && !!previous.recheckPending === !!state.recheckPending) {
      state.hostedStatus = { recorded: true, key };
    } else if (Date.parse(previous.startedAt) > Date.parse(startedAt)) state.hostedStatus = { recorded: true, key, superseded: true };
    else {
      await publicationRequest("/api/arbitrage/operations", { method: "POST", body: {
        runId, status, mode: "refresh", startedAt, attempt: attempt.number, proof: state.proof,
        backupSlot: state.substitution?.slot,
        recheckPending: !!state.recheckPending, sourceCount: state.coverage?.sources ?? state.manifest?.requested?.length,
        updatedSourceCount: state.updated, researchProgress: state.progress, researchQueue: state.queue } });
      const result = await read();
      state.hostedStatus = { key, recorded: result.runId === runId && result.status === status &&
        matchesAttempt(result, attempt) &&
        result.backupSlot === state.substitution?.slot &&
        (!state.proof || result.proof?.payloadHash === state.proof.payloadHash) };
    }
  } catch (error) { state.hostedStatus = { recorded: false, reason: failureCode(error, "status") }; }
  save();
  return state.hostedStatus;
}

function outstandingDays() {
  return readdirSync(cycles).filter(name => /^\d{4}-\d\d-\d\d\.json$/.test(name))
    .map(name => load(join(cycles, name))).filter(missingReceipts)
    .map(s => s.day);
}

async function work() {
  if (action === "status") return state;
  if (action === "preflight") return { action: "ready", release: verifyRelease(cwd), probes: await runProbes(cwd, true) };
  if (["receipts","alerts"].includes(action)) return { days: outstandingDays() };
  // Retired commands are inert even for old pending or ambiguous mail.
  if (["alert","confirm-email"].includes(action)) return { action: "quiet" };
  if (action === "run") return run();
  if (action === "recover-partial") return recoverPartial();
  if (action === "repair") {
    if (state.proof) verifyRelease(cwd);
    return repair();
  }
  if (action === "pulse") {
    live();
    return { action: "heartbeat" };
  }
  if (action === "block") {
    live();
    const path = resolve(args.evidence ?? "");
    if (dirname(path) !== cycles || !/^diagnostic-[a-z0-9-]+\.json$/i.test(path.slice(cycles.length+1)))
      throw Error("Use a new private diagnostic-*.json in daily-retail-control");
    const context = contextForDay();
    const { plan, draft } = captureProgress(context);
    const result = recordBlockedTask(state, plan, draft, load(path), readResearchSession(cwd), owner);
    save();
    // Reimport saved pages before choosing a reserve or isolating the offer.
    if (!result.next && (state.blocks?.at(-1)?.isolated || !result.blocked && !result.retryLater)) return run();
    return { action: "research", ...result, deadline: live().deadline, planPath: context.planPath };
  }
  if (action === "fail") {
    if (["capture_incomplete", "edition_unresolved"].includes(args.code)) {
      live();
      const { next, blocked, retryLater, draft, plan } = captureProgress(contextForDay());
      if (!next && (chooseBackup(state, draft, plan) || isolatedExclusions(state, draft, plan, Date.now(), reports).length) &&
          readResearchSession(cwd)?.phase === "research") return run();
      if (next) return { action: "research", next, reason: "independent_work_remaining" };
      if (!blocked && !retryLater) throw Error("Resume the owned workflow and verify its research plan");
    }
    if (args.code === "worker_deadline" && Date.now() < Date.parse(state.attempts.at(-1)?.deadline))
      throw Error("Attempt deadline is still active");
    if (!["browser_disconnected", "seller_authentication", "capture_incomplete", "edition_unresolved", "writer_busy", "worker_deadline", "approval_denied"].includes(args.code)) throw Error("Use a documented failure code");
    failAttempt(state, owner, args.code, Date.now(), args.operation); save();
    return { action: "await_repair" };
  }
  if (action === "watchdog") {
    // A missing terminal receipt may predate the new journal fields.
    if (!state.progress && state.runId && state.attempts.at(-1)?.endedAt) {
      try {
        const context = contextForDay();
        if (context?.runId === state.runId && context.planPath) captureProgress(context);
      } catch { /* The watchdog can still record failure without the draft. */ }
    }
    return { action: "watchdog" };
  }
  if (action === "verify") {
    if (!state.proof) return { action: "no_publication" };
    return repair();
  }
  throw Error("Usage: run | repair | pulse | block --evidence=... | fail --code=... | status | receipts | watchdog | verify | recover-partial");
}

try {
  const outcome = await work();
  if (["run", "repair", "fail", "block"].includes(action) && outcome.action !== "research") {
    // A release failure never erases an already persisted publication or incident.
    try { releaseOwnResearch(); } catch { outcome.cleanupPending = true; }
  }
  if (!["status","alerts","receipts","alert","confirm-email","preflight"].includes(action) && !["busy", "no_publication"].includes(outcome.action)) {
    outcome.localPublication = syncLocalPublication();
    outcome.watchdog = syncWatchdog();
    if (day === pacificDate(Date.now()) || state.proof || state.alert || state.repair?.status === "pending") outcome.hostedStatus = await syncHostedStatus();
  }
  if (action === "repair") {
    outcome.repairWorkerRecorded = recordRepairCheck(outcome);
    outcome.outstandingDays = outstandingDays();
  }
  if (state.substitution && !["status","alerts","receipts","alert","confirm-email","preflight"].includes(action))
    outcome.backup = { originalSlot:state.substitution.slot, originalOutcome:"blocked_unpriced", limit:1 };
  console.log(JSON.stringify(outcome));
} finally { process.removeListener("exit", release); release(); }
