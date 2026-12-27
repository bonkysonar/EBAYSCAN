import { latestRetailScan } from "./lib/latestRetailScan.mjs";
import { activeExclusions, installExclusions, refreshedExclusions } from "./lib/dailyPartial.mjs";
import { assertDailyProducts } from "./lib/dailyRecovery.mjs";
import {
  existsSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { publicationPreflight, publicationRequest } from "./lib/retailPublicationClient.mjs";
import { expiredAcquisition, pacificDate } from "./lib/dailyRetailSupervisor.mjs";
import { createRetailAttempt, retailAttemptStatus } from "./lib/retailAttemptStatus.mjs";
import { atomicJson, beginResearchWrite, readResearchSession, updateResearchSession } from "./lib/retailResearchSession.mjs";
import { resumableResearchWorkflow, carryUnfinishedResearch, carryResearchCheckpoint } from "./lib/retailResearchBacklog.mjs";
import { admittedSourceIds, assertResearchReady, assertWorkflowDraftFresh, browserRecoveryScan, freshWorkflowDraftSummary, researchProgress, scannerOutputPath, workflowFailure, WORKFLOW_RESEARCH_LIMIT } from "./lib/retailWorkflowState.mjs";
const cwd = process.cwd(),
  dir = join(cwd, "exports", "arbitrage-finds");
for (const line of (existsSync(".env.local")
  ? readFileSync(".env.local", "utf8")
  : ""
).split(/\r?\n/)) {
  const match = line.match(/^([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
  if (match && !process.env[match[1]])
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
}
const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, ...value] = arg.replace(/^--/, "").split("=");
    return [key, value.join("=") || true];
  }),
);
const dailyDeals = args.has("dailyDeals");
const savedResearch = args.has("savedResearch");
if (savedResearch && (!args.has("localOnly") || !(args.has("resume") || args.has("finish"))))
  throw Error("Saved research requires a local, existing workflow");
if (dailyDeals) {
  if (["full", "sources", "browserOnly", "resume", "finish", "preflight"].some(key => args.has(key)))
    throw new Error("--dailyDeals starts or retrieves today's local discovery. Use the exact context for research and finish.");
  args.set("localOnly", true);
}
if (args.has("preflight")) {
  if (args.has("localOnly")) throw new Error("--localOnly does not contact the publication service; omit --preflight.");
  try {
    console.log(JSON.stringify(await publicationPreflight(), null, 2));
    process.exit(0);
  } catch (error) {
    console.error(`Retail publication preflight failed: ${error.message}. Check runner network access and automatic credentials before scanning.`);
    process.exit(1);
  }
}
beginResearchWrite();
mkdirSync(dir, { recursive: true });
const cadencePath = join(dir, "workflow-cadence.json");
const cadence = existsSync(cadencePath)
  ? JSON.parse(readFileSync(cadencePath, "utf8"))
  : {};
if (args.has("finish") && ["full", "browserOnly", "browserObservations", "previousScan", "sources", "webDiscovery", "reviewedOffers"].some((name) => args.has(name)))
  throw new Error("Browser retailer recovery must start a new workflow; these scan options cannot change an existing draft.");
if (args.has("previousScan") && !args.has("browserOnly")) throw new Error("--previousScan requires a new --browserOnly recovery workflow.");
if (args.has("sources") && (args.has("full") || args.has("browserOnly"))) throw new Error("Explicit sources require a separate bounded refresh.");
if (args.has("finish") && args.has("resume")) throw new Error("Choose either --resume or --finish.");
if (args.has("resume") && ["full", "browserOnly", "browserObservations", "previousScan", "sources", "webDiscovery", "reviewedOffers"].some(name => args.has(name)))
  throw new Error("Resume cannot start a replacement scan; use --full without --resume.");
const contextArgument = args.get("finish") ?? args.get("resume");
let context = contextArgument
  ? JSON.parse(readFileSync(resolve(String(contextArgument)), "utf8"))
  : null;
if (context) {
  if (context.localOnly) args.set("localOnly", true);
  context.contextPath = resolve(String(contextArgument));
  if (context.publishedAt || context.supersededByRunId) throw new Error("This workflow is already published or superseded.");
  const savedDraft = JSON.parse(readFileSync(context.draftPath, "utf8"));
  if (savedDraft.runId !== context.runId || savedDraft.phase !== "scan") throw new Error("Workflow context does not identify its unpublished scan draft.");
  if (context.localOnly && context.validatedAt) {
    const final = JSON.parse(readFileSync(context.finalPath, "utf8"));
    if (final.phase !== "final" || final.runId !== context.runId) throw new Error("Validated local final does not match this workflow.");
    console.log(JSON.stringify({ reused: true, localOnly: true, status: "validated", runId: final.runId, finalPath: context.finalPath }));
    process.exit(0);
  }
  assertWorkflowDraftFresh(savedDraft);
}
const standaloneRefresh = dailyDeals || ["browserOnly", "sources", "previousScan"].some(name => args.has(name));
let priorWorkflows = [];
const session = readResearchSession(cwd);
const attempt = session ? { id: session.ownerAttemptId, startedAt: session.attemptStartedAt } : createRetailAttempt();
try {
// The bounded daily scan owns its cohort. It never supersedes a broad workflow.
priorWorkflows = !context ? readUnfinishedWorkflows(dailyDeals) : [];
if (!args.has("finish") && !args.has("full") && !standaloneRefresh) {
  const pending = context ? { context } : resumableResearchWorkflow(priorWorkflows);
  if (pending) {
    context = pending.context;
    const savedDraft = JSON.parse(readFileSync(context.draftPath, "utf8"));
    if (savedDraft.runId !== context.runId || savedDraft.phase !== "scan") throw new Error("Resume context does not identify its unpublished scan draft.");
    readCheckpoint(context.checkpointPath, context.runId);
    if (session) updateResearchSession(cwd, process.env.RETAIL_RESEARCH_OWNER, "bind", { contextPath: context.contextPath });
    context.resumedAt = new Date().toISOString();
    importBrowserResearch();
    prepareResearchPlan();
    context.researchProgress = researchProgress(JSON.parse(readFileSync(context.draftPath, "utf8")), readCheckpoint(context.checkpointPath, context.runId));
    await status("research");
    console.log(JSON.stringify({ resumed: true, contextPath: context.contextPath,
      draftPath: context.draftPath, checkpointPath: context.checkpointPath,
      planPath: context.planPath, researchProgress: context.researchProgress,
      researchQueue: context.researchQueue }, null, 2));
  }
}
  if (!context) {
    const browserObservationsPath = args.has("browserObservations") ? argumentPath("browserObservations") : null;
    const previousScanPath = args.has("previousScan") ? argumentPath("previousScan") : null;
    const recovery = args.has("browserOnly") ? browserRecoveryScan({
      observationsPath: browserObservationsPath,
      observations: browserObservationsPath ? JSON.parse(readFileSync(browserObservationsPath, "utf8")) : null,
      previousScanPath,
      previousScan: previousScanPath ? JSON.parse(readFileSync(previousScanPath, "utf8")) : null,
    }) : null;
    const today = pacificDate(Date.now());
    if (dailyDeals) {
      const previous = readdirSync(dir).filter(name => {
        const match = /^workflow-(\d{13})\.json$/.exec(name);
        return match && pacificDate(Number(match[1])) === today;
      })
        .map(name => JSON.parse(readFileSync(join(dir, name), "utf8")))
        .find(saved => saved.dailyDealDate === today && !saved.supersededByRunId && saved.draftPath && existsSync(saved.draftPath));
      const renewal = args.get("renewExpired");
      if (renewal && (!previous || previous.runId !== renewal || session?.workflowRunId !== renewal ||
          !priorWorkflows.some(({draft}) => draft.runId === renewal && expiredAcquisition(previous, draft, Date.now()))))
        throw Error("No matching expired daily acquisition");
      if (!renewal && (previous?.planPath || previous?.validatedAt)) {
        console.log(JSON.stringify({ reused: true, contextPath: previous.contextPath, draftPath: previous.draftPath,
          planPath: previous.planPath, status: previous.status }, null, 2));
        process.exit(0);
      }
      if (previous && !renewal) {
        throw new Error(`Discovery already saved. Resume the exact context to finish preparing research: ${previous.contextPath}`);
      }
    }
    const latest = dailyDeals ? null : latestRetailScan(dir);
    const localHour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        hour: "numeric",
        hourCycle: "h23",
      }).format(new Date()),
    );
    const full =
      args.has("full") ||
      !latest ||
      (localHour >= 5 && cadence.lastBroadDate !== today);
    const activeSources = [
      ...new Set([
        ...(latest?.saleEvents ?? [])
          .filter((c) => !["ended", "unknown"].includes(c.saleStatus))
          .map((c) => c.sourceId),
        ...(latest?.finds ?? [])
          .filter((f) => ["A", "B"].includes(f.candidateTier))
          .map((f) => f.sourceId),
      ]),
    ].filter(Boolean);
    const priority = (latest?.sourceReports ?? [])
      .filter((r) => Number(r.priority) <= 2)
      .map((r) => r.id);
    const offset =
      Number(cadence.rotation ?? 0) % Math.max(1, activeSources.length);
    const pinned = activeSources
      .filter((id) => priority.includes(id))
      .slice(0, 6);
    const explicitSources = args.has("sources") ? String(args.get("sources")).split(",").map(id => id.trim()).filter(Boolean) : null;
    if (explicitSources && !explicitSources.length) throw new Error("--sources requires at least one source id");
    const selected = explicitSources ?? [
      ...new Set([
        ...pinned,
        ...activeSources.slice(offset),
        ...activeSources.slice(0, offset),
        ...priority,
      ]),
    ].slice(0, 12);
    context = {
      version: 1,
      ...(dailyDeals ? { dailyDealDate: today, localOnly: true } : {}),
      mode: dailyDeals || recovery || explicitSources ? "refresh" : full || !selected.length ? "full" : "refresh",
      startedAt: new Date().toISOString(),
      runId: "workflow-" + Date.now(),
      ...(recovery ? { browserOnly: true, previousScanPath, previousRunId: recovery.previousRunId, requestedSourceIds: recovery.sourceIds } : {}),
    };
    const contextPath = join(dir, `${context.runId}.json`);
    context.contextPath = contextPath;
    await status("running");
    if (!recovery) {
      if (context.mode === "full") cadence.lastBroadDate = today;
      cadence.rotation = offset + 4;
      atomicJson(cadencePath, cadence);
    }
    const scanArgs = recovery?.scanArgs ?? ["scripts/runRetailArbitrageScan.mjs", "--skipUpload", ...(dailyDeals ? ["--profitHunt", "--dailySchedule", "--outputDir=exports/arbitrage-finds"] : ["--skipActiveEnrichment"])];
    if (dailyDeals) scanArgs.push("--maxResearchPoolSize=3", "--fetchRetries=1", "--fetchTimeoutMs=7000",
      "--genericMaxPages=2", "--discoveryDetailLimit=8", "--walmartMaxPages=1", "--walmartAvailabilityDetailLimit=4",
      "--ebayPurchaseMaxLanes=12", "--ebayPurchaseMaxPagesPerLane=1", "--ebayPurchaseMaxDetailRequests=48",
      "--maxDiscoveredSalePages=2", "--shopifyMaxPages=2");
    if (args.has("reviewedOffers")) scanArgs.push("--reviewedOffers=" + argumentPath("reviewedOffers"));
    if (args.has("webDiscovery")) scanArgs.push("--webDiscovery=" + argumentPath("webDiscovery"));
    if (browserObservationsPath) {
      context.browserObservationsPath = browserObservationsPath;
    }
    if (browserObservationsPath && !recovery) {
      scanArgs.push("--browserObservations=" + context.browserObservationsPath);
    }
    if (context.mode === "refresh" && !recovery && !dailyDeals)
      scanArgs.push("--sources=" + selected.join(","), "--skipEbaySync");
    // Recheck handles only. The adapter requires a fresh same-origin observation.
    if (dailyDeals) {
      const recent = readdirSync(dir).filter(name => /^retail-arbitrage-\d{4}-\d\d-\d\dT[\d-]+Z\.json$/.test(name))
        .sort().reverse().slice(0, 3);
      for (const name of recent) {
        try {
          const file = join(dir, name), prior = JSON.parse(readFileSync(file, "utf8"));
          if (prior.phase === "scan" && Array.isArray(prior.discoveryCandidates) &&
              Date.now() - Date.parse(prior.createdAt) < 7 * 86400000) {
            scanArgs.push("--huntCatalog=" + file);
            break;
          }
        } catch { console.warn("Skipped unreadable optional recheck catalog"); }
      }
    }
    const scanResult = run(scanArgs, true);
    process.stdout.write(scanResult.stdout);
    const draftPath = resolve(scannerOutputPath(scanResult.stdout));
    if (draftPath === previousScanPath) throw new Error("The scanner returned the previous artifact instead of a new draft.");
    const draft = carryUnfinishedResearch(JSON.parse(readFileSync(draftPath, "utf8")), priorWorkflows);
    if (dailyDeals && draft.profitHunt && (!admittedSourceIds(draft).length || !draft.researchCandidates.length)) {
      // An entirely unproductive acquisition has no cohort to resume. Keep
      // the artifact for audit and leave the next scheduled slot eligible.
      context.failedAcquisition = { runId: draft.runId, draftPath };
      throw Error(!admittedSourceIds(draft).length ? "No verified source coverage" : "No selected offers");
    }
    atomicJson(draftPath, draft);
    Object.assign(context, freshWorkflowDraftSummary(draft, context));
    context.draftPath = draftPath;
    context.checkpointPath = join(
      dir,
      `research-checkpoint-${draft.runId}.json`,
    );
    if (!existsSync(context.checkpointPath))
      atomicJson(context.checkpointPath, carryResearchCheckpoint(draft, priorWorkflows));
    atomicJson(contextPath, context);
    // Retire prior contexts only after the fresh cohort and reusable checkpoint
    // are durable. Historical drafts/checkpoints remain intact for audit; their
    // unrediscovered offers are explicitly deferred, never counted as completed.
    const superseded = new Set(draft.researchBacklog.supersededRunIds);
    for (const prior of priorWorkflows.filter(prior => superseded.has(prior.draft.runId))) {
      const path = prior.context.contextPath;
      writeFileSync(`${path}.tmp`, JSON.stringify({ ...prior.context, supersededByRunId: context.runId, supersededAt: new Date().toISOString() }, null, 2));
      renameSync(`${path}.tmp`, path);
    }
    importBrowserResearch();
    prepareResearchPlan();
    context.researchProgress = researchProgress(JSON.parse(readFileSync(context.draftPath, "utf8")), readCheckpoint(context.checkpointPath, draft.runId));
    await status("research");
    console.log(
      JSON.stringify(
        {
          contextPath,
          draftPath: context.draftPath,
          checkpointPath: context.checkpointPath,
          mode: context.mode,
          sourceCount: context.sourceCount,
          researchProgress: context.researchProgress,
          planPath: context.planPath,
        },
        null,
        2,
      ),
    );
  }
  if (args.has("finish")) {
    const draft = JSON.parse(readFileSync(context.draftPath, "utf8"));
    if (draft.runId !== context.runId || draft.phase !== "scan") throw new Error("Workflow context does not identify this unpublished scan draft.");
    assertWorkflowDraftFresh(draft);
    if (session) updateResearchSession(cwd, process.env.RETAIL_RESEARCH_OWNER, "bind", { contextPath: context.contextPath });
    importBrowserResearch();
    const checkpointPath = args.has("research") ? argumentPath("research") : context.checkpointPath;
    const research = checkpointPath && existsSync(checkpointPath) ? checkpointPath : "--pending";
    context.checkpointPath = checkpointPath;
    if (research !== "--pending") prepareResearchPlan();
    const checkpoint = checkpointPath && existsSync(checkpointPath) ? readCheckpoint(checkpointPath, draft.runId) : { runId: draft.runId, entries: [] };
    context.researchProgress = researchProgress(JSON.parse(readFileSync(context.draftPath, "utf8")), checkpoint);
    await status("research");
    assertResearchReady(context.researchProgress, context.researchQueue);
    if (savedResearch && JSON.parse(readFileSync(context.planPath, "utf8")).completed.some(row => row.periodDays !== 365))
      throw Error("Saved research cannot initiate additional competition checks");
    if (context.researchProgress.planned > 0 && !savedResearch) {
      // Refresh the selected current cohort. The enrichment command reuses
      // only current complete checks.
      const active = run(["scripts/enrichArbitrageActiveEbay.mjs",
        "--file=" + relative(cwd, context.draftPath), ...(context.dailyDealDate ?
          ["--pages=2", "--eligiblePlan=" + context.planPath] : ["--pages=100"])], true);
      process.stdout.write(active.stdout);
      if (draft.profitHunt) {
        const result = JSON.parse(active.stdout.trim().split("\n").at(-1));
        context.activeChecks = { completed: result.completed ?? 0, failures: result.failed ?? 0, remaining: result.remaining ?? 0 };
        if (result.failed || result.remaining) {
          const checked = JSON.parse(readFileSync(context.draftPath, "utf8"));
          const plan = JSON.parse(readFileSync(context.planPath, "utf8"));
          const skips = context.dailyDealDate ? activeExclusions(checked, plan, result) : [];
          if (!skips.length) throw Error("Active market checks unavailable. Retain completed research for retry.");
          installExclusions(context, checked, plan, skips);
          prepareResearchPlan();
          context.researchProgress = researchProgress(JSON.parse(readFileSync(context.draftPath, "utf8")),
            readCheckpoint(checkpointPath, draft.runId));
          assertResearchReady(context.researchProgress, context.researchQueue);
        }
      }
    }
    function curate() {
      const result = run(["scripts/curateRetailArbitrageRun.mjs", context.draftPath, research], true);
      const curated = JSON.parse(result.stdout);
      return {curated, final:JSON.parse(readFileSync(curated.finalPath,"utf8"))};
    }
    let {curated,final} = curate();
    if (context.dailyDealDate && draft.profitHunt && !savedResearch) {
      const checked = JSON.parse(readFileSync(context.draftPath,"utf8"));
      const plan = JSON.parse(readFileSync(context.planPath,"utf8"));
      const skips = refreshedExclusions(checked,plan,final);
      if (skips.length) {
        installExclusions(context,checked,plan,skips,final);
        prepareResearchPlan();
        context.researchProgress = researchProgress(JSON.parse(readFileSync(context.draftPath,"utf8")),
          readCheckpoint(checkpointPath,draft.runId));
        assertResearchReady(context.researchProgress,context.researchQueue);
        ({curated,final} = curate());
      }
    }
    if (final.runId !== draft.runId)
      throw new Error("Curation returned the wrong run.");
    const partial =
      context.mode === "refresh" || (final.researchExclusions?.length ?? 0) > 0 || !final.runQuality?.publishable;
    final.publicationMode = partial ? "source_updates" : "full";
    if (partial) final.sourceUpdateVersion = 1;
    final.researchProgress = context.researchProgress;
    final.researchQueue = context.researchQueue;
    if (context.dailyDealDate && draft.profitHunt)
      assertDailyProducts(JSON.parse(readFileSync(context.draftPath, "utf8")), final);
    atomicJson(curated.finalPath, final);
    run([
      "scripts/uploadLatestArbitrageFinds.mjs",
      "--file=" + curated.finalPath,
      "--dryRun",
    ]);
    if (!args.has("localOnly")) run([
      "scripts/uploadLatestArbitrageFinds.mjs",
      "--file=" + curated.finalPath,
    ]);
    context.updatedSourceIds = admittedSourceIds(final);
    context.updatedSourceCount = context.updatedSourceIds.length;
    if (draft.profitHunt && context.planPath) {
      const completed = JSON.parse(readFileSync(context.planPath, "utf8")).completed;
      const times = completed.map(row => Date.parse(row.acceptedAt));
      if (!times.length || !times.every(Number.isFinite)) throw Error("Missing fresh window identity");
      context.evidenceExpiresAt = new Date(Math.min(Date.parse(draft.createdAt), ...times) + 6 * 3600000).toISOString();
    }
    context.finalPath = curated.finalPath;
    context.publicationMode = final.publicationMode;
    if (args.has("localOnly")) context.validatedAt = new Date().toISOString();
    else context.publishedAt = new Date().toISOString();
    await status(args.has("localOnly") ? "validated" : partial ? "partial" : "published", final.funnel);
    console.log(
      JSON.stringify(
        {
          runId: final.runId,
          finalPath: curated.finalPath,
          publicationMode: final.publicationMode,
          funnel: final.funnel,
          updatedSourceCount: context.updatedSourceCount,
          researchProgress: context.researchProgress,
          localOnly: args.has("localOnly"),
        },
        null,
        2,
      ),
    );
  }
} catch (error) {
  if (context) {
    context.failure = { ...workflowFailure(error, context.status), failedAt: new Date().toISOString() };
    await status("failed").catch(() => {});
  }
  throw error;
}
function argumentPath(name) {
  const value = args.get(name);
  if (typeof value !== "string") throw new Error(`--${name} requires a file path.`);
  const path = resolve(value);
  if (!existsSync(path)) throw new Error(`--${name} file not found: ${path}`);
  return path;
}
function readUnfinishedWorkflows(onlyBoundDaily = false) {
  return readdirSync(dir).filter(name => /^workflow-\d+\.json$/.test(name)).flatMap(name => {
    try {
      const contextPath = join(dir, name);
      if (onlyBoundDaily && resolve(session?.contextPath ?? ".") !== contextPath) return [];
      const saved = JSON.parse(readFileSync(contextPath, "utf8"));
      if (onlyBoundDaily && !saved.dailyDealDate) return [];
      if (saved.publishedAt || saved.supersededByRunId || !saved.draftPath || !existsSync(saved.draftPath)) return [];
      const draft = JSON.parse(readFileSync(saved.draftPath, "utf8"));
      const checkpoint = saved.checkpointPath && existsSync(saved.checkpointPath)
        ? JSON.parse(readFileSync(saved.checkpointPath, "utf8")) : {};
      return [{ context: { ...saved, contextPath }, draft, checkpoint }];
    } catch (error) {
      throw new Error(`Cannot safely recover unfinished research from ${name}: ${error.message}`);
    }
  });
}
function readCheckpoint(path, runId) {
  const checkpoint = JSON.parse(readFileSync(path, "utf8"));
  if (checkpoint.runId !== runId || !Array.isArray(checkpoint.entries)) throw new Error("Research checkpoint must belong to the exact scan draft.");
  return checkpoint;
}
function importBrowserResearch() {
  if (savedResearch) return;
  const defaultCaptures = join(dir, "browser-product-research.json");
  if (!args.has("browserResearch") && (!existsSync(defaultCaptures) || args.has("research"))) return;
  const standardCheckpoint = join(dirname(context.draftPath), `research-checkpoint-${context.runId}.json`);
  if (args.has("research") && argumentPath("research") !== standardCheckpoint) throw new Error("Browser research imports into the draft's own checkpoint; omit --research or supply that same checkpoint path.");
  const capturePath = args.has("browserResearch") ? argumentPath("browserResearch") : defaultCaptures;
  run(["scripts/enrichRetailReleaseIdentity.mjs", context.draftPath]);
  const result = run(["scripts/importBrowserSoldResearch.mjs", context.draftPath, capturePath], true);
  const imported = JSON.parse(result.stdout);
  context.checkpointPath = imported.checkpointPath;
  context.browserResearchPath = capturePath;
  context.browserResearchImport = { accepted: imported.accepted?.length ?? 0, rejected: imported.rejected?.length ?? 0 };
}
function prepareResearchPlan() {
  if (!savedResearch) run(["scripts/enrichRetailReleaseIdentity.mjs", context.draftPath]);
  const command = ["scripts/prepareArbitrageResearchPlan.mjs", context.draftPath, "--max=" + WORKFLOW_RESEARCH_LIMIT, "--checkpoint=" + context.checkpointPath];
  if (context.browserResearchPath) command.push("--captures=" + context.browserResearchPath);
  const result = JSON.parse(run(command, true).stdout);
  context.planPath = result.outputPath;
  context.researchQueue = result.queueSummary;
}
function run(command, capture = false) {
  const result = spawnSync(process.execPath, command, {
    cwd,
    env: process.env,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
    windowsHide: true,
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const error = new Error(
      `Workflow step ${command[0]} failed: ${result.stderr ?? result.error ?? result.status}`,
    );
    error.workflowStep = command[0];
    throw error;
  }
  return result;
}
async function status(state, funnel) {
  if (state !== "failed") delete context.failure;
  context.status = state;
  context.updatedAt = new Date().toISOString();
  context.lastAttempt = attempt;
  atomicJson(context.contextPath, context);
  if (session && context.draftPath && context.checkpointPath && !context.publishedAt) {
    updateResearchSession(cwd, process.env.RETAIL_RESEARCH_OWNER, "bind", { contextPath: context.contextPath });
    context.browserRecovery = JSON.parse(readFileSync(context.contextPath, "utf8")).browserRecovery;
  }
  if (args.has("localOnly") || !process.env.ARBITRAGE_UPLOAD_TOKEN)
    return;
  const body = retailAttemptStatus(context, attempt, state, funnel);
  try {
    await publicationRequest(
      "/api/arbitrage/operations",
      {
        method: "POST",
        body,
      },
    );
  } catch (error) {
    console.error("Scan status update unavailable: " + error.message);
  }
}
