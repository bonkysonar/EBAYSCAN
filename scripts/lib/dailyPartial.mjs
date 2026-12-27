import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { repeatedSoldFilters } from "./repeatedSoldFilters.mjs";
import { publicNotice } from "./dailyBackup.mjs";
import { digest, frozenSelection, localReasons, pendingTasks, policy } from "./dailyRecovery.mjs";
import { atomicJson } from "./retailResearchSession.mjs";
import { candidateIdentity, researchSelection } from "./researchExclusions.mjs";
import { currentDailyCapture } from "./soldCaptureQuality.mjs";
import { pacificDay, partialResearch } from "../../src/lib/arbitrage/dailyHealth.mjs";

function boundBlock(block, attempt, identity, now) {
  const when = Date.parse(block.observedAt);
  return block.attempt === attempt.number && block.isolated === true && block.policy === policy &&
    localReasons.includes(block.reason) && /^[a-f0-9]{64}$/.test(block.evidence) &&
    block.offers.length === 1 && block.offers[0] === identity &&
    when >= Date.parse(attempt.startedAt) && when <= Date.parse(attempt.endedAt ?? attempt.deadline) &&
    currentDailyCapture({capturedAt:block.observedAt}, now);
}

export function exclusionFor(draft, find, reason, reviewedAt) {
  const slot = draft.researchCandidates.indexOf(find) + 1;
  const { label } = publicNotice(find, slot);
  return { runId:draft.runId, findId:find.id, candidateIdentity:candidateIdentity(find),
    reason, outcome:"excluded_unpriceable", reviewedAt, recoveryAttempted:true, evidenceVerified:false,
    slot, ...(label ? { label } : {}) };
}

// Only settle still-open, single-offer tasks in a refreshed plan. The full
// frozen cohort stays intact. Replan and validate every surviving window.
export function isolatedExclusions(state, draft, plan, now = Date.now(), reports) {
  const rows = draft.researchCandidates;
  const attempt = state.attempts.at(-1);
  if (!attempt || state.proof || !draft.profitHunt || draft.phase !== "scan" ||
      draft.researchFirstWindowDays !== 365 || draft.researchExclusions?.length ||
      state.runId !== draft.runId || plan.runId !== draft.runId ||
      state.day !== pacificDay(now) || state.day !== pacificDay(draft.createdAt) ||
      !currentDailyCapture({capturedAt:draft.createdAt}, now) ||
      ![2,3].includes(rows?.length) || new Set(rows.map(row => row.id)).size !== rows.length ||
      rows.some(row => row.requireFastTurn !== true) || plan.summary.offers !== rows.length ||
      plan.summary.deferred || (plan.summary.retryLater ?? 0) !== (plan.retryLater?.length ?? 0) ||
      plan.summary.tasks !== plan.completed.length + plan.entries.length + (plan.retryLater?.length ?? 0)) return [];
  const tasks = pendingTasks({...plan, entries:[...plan.entries, ...(plan.retryLater ?? [])]});
  if (!tasks.length || tasks.some(task => task.findIds.length !== 1)) return [];
  const manifest = state.activeManifest ?? state.manifest;
  const frozen = frozenSelection(draft);
  if (manifest?.runId !== draft.runId || manifest.sources !== frozen.sources ||
      digest(manifest.selection) !== digest(frozen.selection)) throw Error("Daily partial identity conflict");
  const skips = [];
  let corroborated;
  for (const id of new Set(tasks.map(task => task.findIds[0]))) {
    const find = rows.find(row => row.id === id);
    if (!find) return [];
    let block = state.blocks?.find(row => boundBlock(row, attempt, candidateIdentity(find), now) &&
      tasks.some(task => task.id === row.id && task.findIds[0] === id &&
        (task.kind === "edition") === (row.reason === "edition_unresolved")));
    if (!block) {
      corroborated ??= repeatedSoldFilters(state, draft, plan, reports, now);
      block = corroborated.get(id);
      if (!block) return [];
    }
    skips.push(exclusionFor(draft, find, block.reason === "edition_unresolved" ?
      "unverifiable_edition" : "unverifiable_sold_controls", block.observedAt));
  }
  const kept = researchSelection({ ...draft, researchExclusions:skips }).included;
  if (!kept.length || !kept.every(row => plan.completed.some(task =>
      task.periodDays === 365 && task.findIds.includes(row.id) &&
      currentDailyCapture({capturedAt:task.acceptedAt}, now)))) return [];
  return skips;
}

export function activeExclusions(draft, plan, result, now = Date.now()) {
  const ids = result.failedOffers;
  if (result.remaining || result.providerFailure || !result.failed || !Array.isArray(ids) ||
      new Set(ids).size !== result.failed || ids.length !== result.failed ||
      plan.runId !== draft.runId || !draft.profitHunt) return [];
  const { included } = researchSelection(draft);
  const eligible = new Set(plan.completed.filter(task => task.periodDays === 90).flatMap(task => task.findIds));
  const failed = included.filter(row => ids.includes(row.id) && eligible.has(row.id) &&
    row.ebayActiveSearchStatus === "failed" && Date.parse(row.ebayActiveSearchUpdatedAt) >= Date.parse(result.startedAt) &&
    currentDailyCapture({capturedAt:row.ebayActiveSearchUpdatedAt}, now));
  if (failed.length !== ids.length || failed.length === included.length) return [];
  // A successful sibling request or an offer-specific rejection distinguishes
  // a failed query from a service that never answered.
  if (!(result.completed > result.failed) &&
      !failed.every(row => /\b(400|404|422)\b/.test(row.ebayActiveSearchError ?? ""))) return [];
  return failed.map(row => exclusionFor(draft, row, "unverifiable_active", row.ebayActiveSearchUpdatedAt));
}

const read = path => JSON.parse(readFileSync(path, "utf8"));

// A new listing/pressing at the last retailer refresh invalidates the
// corresponding search binding. Keep the verified siblings and replan them.
export function refreshedExclusions(draft, plan, final, now = Date.now()) {
  if (!draft.profitHunt || draft.researchFirstWindowDays !== 365 ||
      final.runId !== draft.runId || plan.runId !== draft.runId ||
      !currentDailyCapture({capturedAt:final.curatedAt}, now)) return [];
  const {included} = researchSelection(draft);
  const rows = final.finds.filter(r=>r.opportunityType !== "sitewide_sale");
  if (rows.length !== included.length || !included.every(r=>rows.some(f=>f.id===r.id))) return [];
  const skips = [];
  for (const find of included) {
    const row = rows.find(r=>r.id===find.id);
    if (row.ebayResearchSearchComplete && ["validated","no_rows"].includes(row.ebayResearchStatus)) continue;
    if (row.decision === "BUY" || row.retailVerification?.status !== "verified" ||
        row.sourceId !== find.sourceId || candidateIdentity(row) === candidateIdentity(find) ||
        !currentDailyCapture({capturedAt:row.retailVerification.checkedAt}, now) ||
        !plan.completed.some(t=>t.periodDays === 365 && t.findIds.includes(row.id) &&
          currentDailyCapture({capturedAt:t.acceptedAt}, now))) return [];
    skips.push(exclusionFor(draft,find,"unverifiable_edition",row.retailVerification.checkedAt));
  }
  return skips.length === rows.length ? [] : skips;
}

export function installExclusions(context, draft, plan, exclusions, refreshed) {
  if (!exclusions.length || !context.localOnly || context.runId !== draft.runId || context.validatedAt ||
      context.publishedAt || digest(read(context.draftPath)) !== digest(draft) ||
      digest(read(context.planPath)) !== digest(plan)) throw Error("Stale partial workflow");
  const next = { ...draft, researchExclusions:[...(draft.researchExclusions ?? []), ...exclusions] };
  if (!researchSelection(next).included.length) throw Error("No selected offers were researched");
  const archive = join(dirname(context.draftPath), "before-skip-" + context.runId + "-" + next.researchExclusions.length + ".json");
  if (!existsSync(archive)) atomicJson(archive, { draft, plan, checkpoint:read(context.checkpointPath), exclusions, refreshed });
  if (digest(read(archive).exclusions) !== digest(exclusions)) throw Error("Conflicting partial workflow archive");
  atomicJson(context.draftPath, next);
}

export function assertPartialFinal(state, draft, final, now = Date.now(), context) {
  const { included, excluded } = researchSelection(draft);
  const products = final.finds.filter(row => row.opportunityType !== "sitewide_sale");
  const manifest = state.activeManifest ?? state.manifest;
  if (state.runId !== draft.runId || final.runId !== state.runId ||
      digest(manifest.selection) !== digest(draft.researchCandidates.map(candidateIdentity)) ||
      digest(final.researchExclusions ?? []) !== digest(excluded) ||
      !partialResearch(final.researchProgress, final.researchQueue, final) ||
      included.length !== products.length || included.length !== final.researchProgress.completed ||
      !included.every(find => products.some(row => row.id === find.id && row.requireFastTurn === true &&
        (row.decision !== "BUY" || row.gates?.fastTurn === true)))) throw Error("Incomplete partial report");
  for (const row of excluded) {
    const find = draft.researchCandidates.find(candidate => candidate.id === row.findId);
    if (context && row.reason === "unverifiable_edition") {
      const path = join(dirname(context.draftPath), "before-skip-" + draft.runId + "-" + excluded.length + ".json");
      const archive = existsSync(path) && read(path);
      if (archive?.refreshed && digest(archive.draft.researchCandidates.map(candidateIdentity)) === digest(manifest.selection) &&
          refreshedExclusions(archive.draft, archive.plan, archive.refreshed, now).some(skip=>digest(skip)===digest(row))) continue;
    }
    if (row.reason === "unverifiable_active") {
      if (find.ebayActiveSearchStatus === "failed" && find.ebayActiveSearchUpdatedAt === row.reviewedAt &&
          currentDailyCapture({capturedAt:row.reviewedAt}, now)) continue;
    } else if (state.blocks?.some(block => block.observedAt === row.reviewedAt &&
        (block.reason === "edition_unresolved") === (row.reason === "unverifiable_edition") &&
        state.attempts.some(attempt => boundBlock(block, attempt, row.candidateIdentity, now)))) continue;
    // Replay the pre-exclusion plan against the original diagnostics and
    // the surviving accepted captures. The skip ledger alone proves nothing.
    if (context && row.reason === "unverifiable_sold_controls") {
      const reports = dirname(context.draftPath);
      const path = join(reports, "before-skip-" + draft.runId + "-" + excluded.length + ".json");
      if (existsSync(path)) {
        const original = read(path);
        const surviving = read(context.planPath);
        const matches = original.plan.completed.every(task => surviving.completed.some(t =>
          t.taskId === task.taskId && t.acceptedAt === task.acceptedAt && t.query === task.query &&
          digest(t.findIds) === digest(task.findIds)));
        if (matches && digest(original.exclusions) === digest(excluded) &&
            digest(isolatedExclusions(state, original.draft, original.plan, now, reports)) === digest(excluded)) continue;
      }
    }
    throw Error("Missing isolated failure evidence");
  }
}
