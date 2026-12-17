import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { albumKey, digest, frozenSelection } from "./dailyRecovery.mjs";
import { atomicJson } from "./retailResearchSession.mjs";
import { candidateIdentity } from "./researchExclusions.mjs";
import { buildProductResearchPlan } from "./productResearchCuration.mjs";
import { currentDailyCapture, researchQueryKey } from "./soldCaptureQuality.mjs";
import { completeResearch, partialResearch, pacificDay } from "../../src/lib/arbitrage/dailyHealth.mjs";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const keys = rows => buildProductResearchPlan(rows).flatMap(p => p.variants.map(v => researchQueryKey(v.query)));
const localDefects = new Set(["filters_unverified", "pagination_incomplete", "duplicate_listings",
  "listing_identity_missing", "window_unverified", "query_mismatch", "rows_invalid", "capture_conflict"]);

// Public retailer names only. Suppress marketplace titles and private identifiers.
export function publicNotice(blocked, slot) {
  const notice = { slot, outcome:"blocked_unpriced" };
  if (blocked.sourceId !== "ebay-purchase" && blocked.artist && blocked.title)
    notice.label = (blocked.artist + " — " + blocked.title).replace(/[\r\n\t]+/g," ").slice(0,150);
  return notice;
}

// The private reserve list comes from the screened batch, in its original order.
// Never rerank from a newer scan or use a different copy of an original album.
export function chooseBackup(state, draft, plan, now = Date.now()) {
  const attempt = state.attempts.at(-1), frozen = state.manifest;
  const rows = draft.researchCandidates;
  if (!attempt || attempt.endedAt || state.substitution || state.proof || state.alert || draft.backupResearch ||
      !(Date.parse(attempt.deadline) > now) || !draft.profitHunt || draft.phase !== "scan" ||
      draft.researchFirstWindowDays !== 365 || !frozen?.reserveHashes?.length || rows?.length !== 3 ||
      draft.runId !== state.runId || plan.runId !== draft.runId || frozen.runId !== draft.runId ||
      pacificDay(draft.createdAt) !== state.day || pacificDay(now) !== state.day ||
      !currentDailyCapture({capturedAt:draft.createdAt}, now) || draft.researchExclusions?.length ||
      plan.summary?.offers !== 3 || plan.summary?.deferred || plan.summary?.retryLater ||
      plan.retryLater?.length || plan.editionReviews.length || !plan.entries.length) return null;
  const same = frozenSelection(draft);
  if (digest(frozen) !== digest(same)) throw Error("Frozen daily selection identity conflict");
  // Every remaining window must belong solely to the one isolated offer.
  const pending = new Set(plan.entries.flatMap(task => task.findIds));
  if (pending.size !== 1) return null;
  const slot = rows.findIndex(row => pending.has(row.id));
  if (slot < 0) return null;
  const original = rows[slot];
  const block = state.blocks?.find(row => row.attempt === attempt.number && row.isolated &&
    localDefects.has(row.reason) && row.offers.length === 1 && row.offers[0] === candidateIdentity(original) &&
    plan.entries.some(task => task.taskId === row.id && task.findIds.length === 1));
  if (!block || !rows.every(row => row.requireFastTurn === true) ||
      plan.summary.tasks !== plan.completed.length + plan.entries.length ||
      !rows.filter(row => row !== original).every(row => plan.completed.some(task =>
        task.periodDays === 365 && task.findIds.includes(row.id) &&
        currentDailyCapture({capturedAt:task.acceptedAt}, now)))) return null;
  const originalKeys = new Set(keys(rows));
  for (const [rank,id] of draft.shadowReserves.entries()) {
    const matches = draft.discoveryCandidates.filter(row => row.id === id);
    if (matches.length !== 1) continue;
    const row = matches[0];
    if (digest(row) !== frozen.reserveHashes[rank] || row.requireFastTurn !== true || row.crossListedMusic === true ||
        !row.requiresRetailVerification || row.available === false || row.learningSuppressed ||
        !currentDailyCapture(row, now) || !(row.purchasePrice > 0) || row.sourceCountry !== "US" ||
        row.sourceCurrency !== "USD" || rows.some(r => r.id === id || albumKey(r) === albumKey(row))) continue;
    const queries = keys([row]);
    if (!queries.length || queries.some(q => !q || originalKeys.has(q))) continue;
    return { slot:slot+1, rank, attempt:attempt.number, runId:draft.runId, selectedAt:new Date(now).toISOString(),
      blocked: candidateIdentity(original), blockedId:digest(original.id), notice:digest(publicNotice(original,slot+1)),
      reason:block.reason, evidence:block.evidence,
      replacement:digest(row.id), album:albumKey(row), originalHash:digest(draft) };
  }
  return null;
}

// The supervisor persists the one decision before changing the active draft.
// A crash before or after either atomic rename resumes the same decision.
export function installBackup(state, context) {
  const decision = state.substitution;
  if (!decision) return;
  const draft = read(context.draftPath), index = decision.slot - 1;
  if (context.runId !== decision.runId || draft.runId !== context.runId || state.runId !== context.runId ||
      context.validatedAt || context.publishedAt || state.proof) throw Error("Invalid backup workflow");
  const archive = join(dirname(context.draftPath), "original-cohort-" + state.day + ".json");
  if (!existsSync(archive)) {
    if (digest(draft) !== decision.originalHash) throw Error("Daily acquisition identity conflict");
    atomicJson(archive, { draft, checkpoint:read(context.checkpointPath), plan:read(context.planPath) });
  }
  const original = read(archive).draft;
  if (digest(original) !== decision.originalHash) throw Error("Original research archive identity conflict");
  const blocked = original.researchCandidates[index];
  const backup = original.discoveryCandidates.find(row => row.id === original.shadowReserves[decision.rank]);
  if (!backup || digest(backup.id) !== decision.replacement || digest(backup) !== state.manifest.reserveHashes[decision.rank] ||
      candidateIdentity(blocked) !== decision.blocked) throw Error("Daily backup identity conflict");
  if (!draft.backupResearch) {
    if (digest(draft) !== decision.originalHash) throw Error("Daily draft changed before substitution");
    const replacement = { ...backup, researchOrder:blocked.researchOrder, requiresRetailVerification:true };
    draft.researchCandidates[index] = replacement;
    draft.finds = [...draft.finds.filter(row => row.id !== blocked.id && row.id !== backup.id), replacement];
    draft.replacedOfferId = blocked.id;
    draft.backupResearch = publicNotice(blocked, decision.slot);
    atomicJson(context.draftPath, draft);
  }
  checkBackupSelection(state,read(context.draftPath));
  const checkpoint = read(context.checkpointPath);
  if (checkpoint.runId !== decision.runId) throw Error("Foreign checkpoint at substitution");
  if (checkpoint.entries.some(entry => entry.findId === blocked.id))
    atomicJson(context.checkpointPath,{ ...checkpoint, entries:checkpoint.entries.filter(entry => entry.findId !== blocked.id) });
}

// The identity and competition steps annotate the working copy after selection.
// The original reserve must still match its complete frozen hash. Compare all
// acquisition fields on the working copy, including edition, stock and costs.
const researchFields = new Set([
  "researchOrder", "releaseIdentityVersion", "releaseIdentityCheckedAt", "releaseIdentityStatus",
  "activeEvidence", "activeListingCount", "activeListingCountIsExactMatch", "exactActiveListingCount",
  "lowestActivePrice", "lowestActivePriceDestinationVerified", "lowestActiveItemPrice",
  "lowestActiveShippingPrice", "lowestActiveTitle", "lowestActiveUrl",
  "ebayActiveSearchStatus", "ebayActiveMatchingVersion", "ebayActiveDestinationKey",
  "ebayActiveProfileKey", "ebayActiveSearchUpdatedAt", "ebayActiveSearchKeyword",
  "ebayActiveSearchUrl", "ebayActiveSearchVariants", "ebayActiveEditionIdentity",
  "ebayActiveMatchConfidence", "ebayActiveExcludedSourceListingCount",
  "ebayActiveRawListingsInspected", "ebayActiveSearchComplete", "ebayActiveListings",
  "ebayActiveSearchError",
]);
const acquisitionHash = row => digest(Object.fromEntries(
  Object.entries(row).filter(([key]) => !researchFields.has(key))));

export function checkBackupSelection(state, draft) {
  const decision = state.substitution;
  if (!decision) {
    if (draft.backupResearch) throw Error("Unapproved backup");
    return;
  }
  const rows = draft.researchCandidates, index = decision.slot - 1;
  const original = state.manifest;
  const reserved = draft.discoveryCandidates.find(row => digest(row.id) === decision.replacement);
  if (decision.runId !== draft.runId || draft.backupResearch?.slot !== decision.slot ||
      digest(draft.backupResearch) !== decision.notice || original.selection[index] !== decision.blocked ||
      !draft.replacedOfferId || digest(draft.replacedOfferId) !== decision.blockedId ||
      !reserved || digest(reserved) !== original.reserveHashes[decision.rank] ||
      rows.length !== 3 || rows.some((row,i) => i === index ?
        acquisitionHash(row) !== acquisitionHash(reserved) :
        candidateIdentity(row) !== original.selection[i]) ||
      new Set(rows.map(albumKey)).size !== 3 || rows.some(row => row.id === draft.replacedOfferId))
    throw Error("Backup selection identity conflict");
}

export function assertBackupFinal(state, draft, final) {
  checkBackupSelection(state, draft);
  if (!state.substitution && !final.backupResearch) return;
  const products = final.finds.filter(row => row.opportunityType !== "sitewide_sale");
  const partial = partialResearch(final.researchProgress, final.researchQueue, final) &&
    final.researchProgress.selected === 3 && digest(draft.researchExclusions ?? []) === digest(final.researchExclusions);
  const kept = draft.researchCandidates.filter(candidate =>
    !draft.researchExclusions?.some(row => row.findId === candidate.id));
  if (!state.substitution || final.runId !== state.runId || !final.backupResearch ||
      digest(final.backupResearch) !== digest(draft.backupResearch) || products.length !== kept.length ||
      (!partial && (!completeResearch(final.researchProgress, final.researchQueue) || final.researchExclusions?.length || kept.length !== 3)) ||
      !kept.every(candidate => products.some(row => row.id === candidate.id &&
        row.requireFastTurn === true && (row.decision !== "BUY" || row.gates?.fastTurn === true))) ||
      products.some(row => row.id === draft.replacedOfferId)) throw Error("Incomplete or unverified backup report");
}
