import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { candidateIdentity } from "./researchExclusions.mjs";
import { completeResearch, verifiedDailyRows } from "../../src/lib/arbitrage/dailyHealth.mjs";
export const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const policy = "daily-hunt-v1";
const day = 86400000;
export const localReasons = ["filters_unverified", "pagination_incomplete", "duplicate_listings",
  "listing_identity_missing", "window_unverified", "query_mismatch", "rows_invalid", "capture_conflict", "edition_unresolved"];
const normalize = value => String(value || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
export const albumKey = row => digest([normalize(row.artist), normalize(row.title)]);

export function frozenSelection(draft) {
  const rows = draft.researchCandidates ?? [];
  return { policy, runId: draft.runId, createdAt: draft.createdAt,
    expiresAt: new Date(Date.parse(draft.createdAt) + day / 4).toISOString(),
    scanner: draft.runManifest?.scannerVersion, requested: draft.runManifest?.requestedSourceIds,
    selection: rows.map(candidateIdentity), albums: rows.map(albumKey),
    reserves: (draft.shadowReserves ?? []).map(digest),
    reserveHashes: (draft.shadowReserves ?? []).map(id => {
      const row = draft.discoveryCandidates?.find(candidate => candidate.id === id);
      return row ? digest(row) : null;
    }), sources: digest(draft.sourceReports),
    discovered: draft.discoveryCandidates?.length ?? 0,
    competition: draft.profitHunt?.competition?.status ?? "not_run" };
}

export function pendingTasks(plan) {
  return [
    ...plan.entries.map(row => ({ id: row.taskId, kind: row.status === "refresh" ? "refresh" :
      row.status === "repair" ? "repair_capture" : "collect", days: row.periodDays, findIds: row.findIds ?? [row.findId] })),
    ...plan.editionReviews.map(row => ({ id: row.reviewId, kind: "edition", findIds: [row.findId] })),
  ];
}

// Don't spend the rest of an attempt on other windows of the same blocked
// pressing. Once its exact task clears, new windows are eligible again.
export function recoveryPlan(plan, state) {
  if (state.runId !== plan.runId) throw Error("Wrong plan identity");
  const attempt = state.attempts.at(-1);
  const history = state.blocks ?? [];
  const current = history.filter(row => row.attempt === attempt.number);
  const blocked = new Set(current.map(row => row.id));
  const prior = new Set(history.map(row => row.id));
  const searches = new Map([...plan.entries, ...(plan.completed ?? [])].map(row => [row.taskId, row]));
  const tasks = pendingTasks(plan);
  // A complete empty search can stand on its own. Try the remaining options
  // before edition review, without making them required publication windows.
  const optional = (plan.completed ?? []).filter(row => row.nextSearchIndex > 0 ||
    (row.limitedCoverage && row.missingSearchIndexes?.length && row.searches?.length > 1)).map(row => ({
    id: row.taskId, kind: "collect", days: row.periodDays, findIds: row.findIds, optional: true,
  }));
  const isolated = new Set(tasks.filter(task => task.findIds.length === 1 &&
    current.some(row => row.id === task.id && row.isolated && row.offers.length === 1)).map(task => task.findIds[0]));
  const available = tasks.filter(task => !blocked.has(task.id) &&
    !(task.findIds.length === 1 && isolated.has(task.findIds[0])));
  const choices = [...available, ...optional.filter(task => !isolated.has(task.findIds[0]))].flatMap(task => {
    const row = searches.get(task.id);
    if (!row?.searches?.length) return [task];
    const repair = state.searchRepairs?.findLast(entry => entry.id === task.id &&
      entry.binding === row.searches[1].searchFor);
    // Older journals contain verified filter blocks but no search cursor.
    // Resume at the first alternate only for that same task and run.
    const priorFilter = history.some(block => block.id === task.id &&
      block.reason === "filters_unverified" && block.policy === policy &&
      block.attempt < attempt.number && /^[a-f0-9]{64}$/.test(block.evidence));
    const index = Math.max(row.nextSearchIndex ?? 0, repair?.nextIndex ?? (priorFilter ? 1 : 0));
    if (task.optional && (!row.nextSearchIndex || index >= row.searches.length)) {
      // An accepted narrow table can mask a missing broader search (or vice
      // versa). Retry only the affected binding once in a fresh tab per owner.
      if (!row.limitedCoverage || repair?.reason !== "filters_unverified") return [];
      const retry = row.missingSearchIndexes?.find(i => row.searches[i] &&
        !state.searchRepairs.some(entry => entry.id === task.id && entry.binding === repair.binding &&
          entry.attempt === attempt.number && entry.recheckedIndex === i));
      return retry === undefined ? [] : [{ ...task, search:row.searches[retry], recheck:true }];
    }
    const search = row.searches[Math.min(index, row.searches.length - 1)];
    return [{ ...task, search }];
  });
  const broadening = new Set(choices.filter(task => task.optional).flatMap(task => task.findIds));
  const priority = task => {
    if (task.kind === "edition" && broadening.has(task.findIds[0])) return 4;
    if (task.optional) return 3;
    if (prior.has(task.id)) return 2;
    return task.search?.index ? 1 : 0;
  };
  choices.sort((a,b) => priority(a) - priority(b));
  const next = choices[0];
  return { next: next ? { ...next, strategy: next.recheck ? "fresh_tab_recheck" : next.search?.index ? "simpler_search" : prior.has(next.id) ? "fresh_tab_recheck" :
    next.kind === "repair_capture" ? "repair_saved_pages" : "observe" } : null,
    remaining: choices.length, blocked: tasks.length - available.length, retryLater: plan.retryLater?.length ?? 0 };
}

export function recordBlockedTask(state, plan, draft, diagnostic, session, owner, now = Date.now()) {
  const attempt = state.attempts.at(-1);
  const next = recoveryPlan(plan, state).next;
  const age = now - Date.parse(diagnostic.observedAt);
  if (!next || diagnostic.taskId !== next.id || diagnostic.runId !== state.runId || draft.runId !== state.runId ||
      attempt.endedAt || attempt.owner !== owner || now >= Date.parse(attempt.deadline) ||
      diagnostic.owner !== owner || session?.ownerThreadId !== owner || !session.ownerToken ||
      session.workflowRunId !== state.runId || session.phase !== "research" ||
      !(Date.parse(session.lastVerifiedAt) >= Date.parse(attempt.startedAt)) ||
      !(age >= 0 && age < 300000 && Date.parse(diagnostic.observedAt) >= Date.parse(attempt.startedAt)) ||
      !localReasons.includes(diagnostic.reason) || (next.kind === "edition") !== (diagnostic.reason === "edition_unresolved") ||
      !["before", "after", "action"].every(key => typeof diagnostic[key] === "string" && diagnostic[key].trim().length >= 4) ||
      diagnostic.recoveryAttempted !== true)
    throw Error("Need fresh verified recovery evidence for the next owned task");
  const offers = draft.researchCandidates.filter(row => next.findIds.includes(row.id)).map(candidateIdentity);
  if (!offers.length) throw Error("Foreign task identity");
  if (next.search) {
    if (session.blockerCode || diagnostic.query !== next.search.query || diagnostic.searchFor !== next.search.searchFor)
      throw Error("Need a diagnostic for the exact current search and a healthy browser session");
    const task = (next.optional ? plan.completed : plan.entries).find(row => row.taskId === next.id);
    const advance = diagnostic.reason === "filters_unverified" && next.search.index + 1 < task.searches.length;
    if (advance || next.optional) {
      // A search step is neither an offer failure nor permission to exclude
      // or suppress it. Save only opaque identities in the control journal.
      (state.searchRepairs ??= []).push({ id: next.id, attempt: attempt.number,
        binding: task.searches[1].searchFor, nextIndex: advance && !next.recheck ? next.search.index + 1 : task.searches.length,
        ...(next.recheck ? {recheckedIndex:next.search.index} : {}),
        reason: diagnostic.reason, observedAt: diagnostic.observedAt, evidence: digest(diagnostic) });
      return recoveryPlan(plan, state);
    }
  }
  const row = { id: next.id, attempt: attempt.number, offers, reason: diagnostic.reason,
    observedAt: diagnostic.observedAt, evidence: digest(diagnostic), policy,
    isolated: diagnostic.scope === "single_offer" && diagnostic.serviceHealthy === true &&
      next.findIds.length === 1 && offers.length === 1 && !session.blockerCode,
    probeAfter: new Date(now + 7 * day).toISOString() };
  (state.blocks ??= []).push(row);
  return recoveryPlan(plan, state);
}

export function suppressedOffers(dir, now) {
  const counts = new Map();
  for (const file of existsSync(dir) ? readdirSync(dir) : []) {
    if (!/^\d{4}-\d\d-\d\d\.json$/.test(file) || Date.parse(file.slice(0, 10)) < now - 9 * day) continue;
    const state = JSON.parse(readFileSync(join(dir, file), "utf8"));
    for (const block of state.blocks ?? []) {
      if (block.policy !== policy || !(Date.parse(block.probeAfter) > now)) continue;
      for (const offer of block.offers) {
        const key = digest([block.id, block.reason, offer]);
        const entry = counts.get(key) ?? { offer, count: 0 };
        entry.count++;
        counts.set(key, entry);
      }
    }
  }
  return new Set([...counts.values()].filter(entry => entry.count >= 2).map(entry => entry.offer));
}

// Compare the final curated rows (after listing refresh) with the frozen
// cohort. A complete checkpoint alone cannot authorize publication.
export function assertDailyProducts(draft, final) {
  const kept = draft.researchCandidates.filter(row=>!draft.researchExclusions?.some(x=>x.findId===row.id));
  const rows = final.finds.filter(row=>row.opportunityType !== "sitewide_sale");
  const progress = final.researchProgress;
  const limited = rows.filter(r=>r.limitedSearchWindows?.length);
  if (limited.length === rows.length) throw Error("All selected searches have limited coverage. Repair missing windows.");
  if (draft.runId !== final.runId || kept.length !== rows.length || !kept.every(k=>rows.some(r=>r.id===k.id)) ||
      !verifiedDailyRows(progress,rows))
    throw Error("Final research differs from selected evidence. Recheck the affected listing.");
}

export function dailyMetrics(final, manifest) {
  const records = final.finds.filter(row => row.opportunityType !== "sitewide_sale");
  const full = completeResearch(final.researchProgress, final.researchQueue) &&
    !final.researchProgress.limitedCoverage && records.length === 3 &&
    records.every(r=>r.ebayResearchSearchComplete === true && !r.limitedSearchWindows?.length &&
      ["validated","no_rows"].includes(r.ebayResearchStatus)) &&
    new Set(manifest?.albums ?? []).size === 3 && manifest.selection.length === 3;
  return { full, priced: final.researchProgress.validated, unpriced: final.researchProgress.noRows,
    costVerified: records.filter(row => row.gates?.purchaseOffer && !row.shippingScenario && Number.isFinite(row.costs?.inboundShipping) && Number.isFinite(row.costLedger?.landedCost)).length,
    buys: records.filter(row => row.decision === "BUY" && row.gates?.fastTurn === true).length,
    distinct: new Set(manifest?.albums ?? []).size, discovered: manifest?.discovered ?? 0 };
}

export function missingReceipts(state) {
  const failed = state.repair?.status === "pending" || state.alert;
  return Boolean((state.proof || failed) && (!state.watchdog?.recorded ||
    (!state.hostedStatus?.recorded && state.attempts?.at(-1)?.failure !== "approval_denied") ||
    (state.proof && (!state.localPublication?.recorded || state.recheckPending))));
}
