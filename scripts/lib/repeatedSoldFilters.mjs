import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { candidateIdentity } from "./researchExclusions.mjs";
import { digest, policy } from "./dailyRecovery.mjs";
import { assessSoldCapture, currentDailyCapture, researchQueryKey } from "./soldCaptureQuality.mjs";

const read = file => JSON.parse(readFileSync(file, "utf8"));
function during(attempt, at) {
  const when = Date.parse(at);
  return when >= Date.parse(attempt.startedAt) && when <= Date.parse(attempt.deadline) &&
    (!attempt.endedAt || when <= Date.parse(attempt.endedAt));
}

// A disabled filter on an empty result cannot establish zero demand. Only
// substantiate an abstention when the same worker subsequently obtained a
// usable annual table on a different album, and a second worker reproduced
// the original defect. Never change the recorded scope of a diagnostic.
export function repeatedSoldFilters(state, draft, plan, reports, now) {
  const none = new Map();
  const pending = [...plan.entries, ...(plan.retryLater ?? [])];
  if (!reports || state.substitution || state.proof || state.attempts.length < 2 ||
      state.runId !== plan.runId || state.runId !== draft.runId || !pending.length ||
      !plan.completed.length || plan.editionReviews.length || plan.summary.deferred ||
      pending.length + plan.completed.length !== draft.researchCandidates.length ||
      new Set([...pending, ...plan.completed].map(t => t.findIds?.[0])).size !== draft.researchCandidates.length ||
      [...pending, ...plan.completed].some(t => t.periodDays !== 365 || t.findIds?.length !== 1 ||
        !draft.researchCandidates.some(row => row.id === t.findIds[0])) ||
      pending.some(t => t.status !== "repair" || !t.reasonCodes?.includes("filters_unverified")) ||
      state.attempts.some(a => a.stage !== "research" && a.stage !== "publication" ||
        a.probes?.marketplace !== true || a.endedAt && a.failure !== "capture_incomplete")) return none;

  const cycles = join(reports, "..", "daily-retail-control");
  const diagnostics = new Map();
  const expected = new Set(state.blocks?.map(b => b.evidence));
  for (const name of readdirSync(cycles)) {
    if (!/^diagnostic-[a-z0-9-]+\.json$/i.test(name)) continue;
    let d;
    try { d = read(join(cycles, name)); } catch { continue; }
    if (d?.runId === state.runId && expected.has(digest(d))) diagnostics.set(digest(d), d);
  }
  function revision(hash) {
    if (!/^[a-f0-9]{64}$/.test(hash)) return null;
    const path = join(reports, "research-revisions", hash + ".json");
    if (!existsSync(path)) return null;
    const page = read(path);
    return digest(page) === hash ? page : null;
  }
  const archive = join(reports, "browser-product-research.json");
  if (!existsSync(archive)) return none;
  const pages = read(archive).pages;
  const controls = plan.completed.flatMap(task => pages.filter(p =>
    p.query === task.query && p.capturedAt === task.acceptedAt && p.captureMethod === "visible_browser" &&
    p.rows?.length && p.completePagination === true && currentDailyCapture(p, now) &&
    assessSoldCapture(p, now).status === "complete" && p.periodDays === 365 &&
    Date.parse(p.observedWindow.endDate) - Date.parse(p.observedWindow.startDate) === 365 * 86400000));
  if (!controls.length) return none;
  const results = new Map();
  for (const task of pending) {
    const id = task.findIds[0];
    const identity = candidateIdentity(draft.researchCandidates.find(row => row.id === id));
    const blocks = (state.blocks ?? []).filter(b => b.id === task.taskId || b.offers.includes(identity));
    if (blocks.length < 2) return none;
    let independentTable = false;
    const workers = new Set();
    for (const b of blocks) {
      const a = state.attempts.find(row => row.number === b.attempt);
      const d = diagnostics.get(b.evidence);
      if (!a || !d || b.id !== task.taskId || b.offers.length !== 1 || b.offers[0] !== identity ||
          b.reason !== "filters_unverified" || b.policy !== policy || d.reason !== b.reason ||
          d.taskId !== b.id || d.owner !== a.owner || d.observedAt !== b.observedAt ||
          !d.recoveryAttempted || !during(a, b.observedAt) || d.query !== task.query) return none;
      const before = revision(d.beforeHash), after = revision(d.afterHash);
      if (!before || !after || !(Date.parse(before.capturedAt) < Date.parse(after.capturedAt)) ||
          before.category !== "Vinyl Records" ||
          !/condition(?: filter)?["\s:\[]+disabled\b|disabled\s+condition\b/i.test(before.observedControls) ||
          !/\bempty\b|no results/i.test([before.failureReason, before.observedControls].join(" "))) return none;
      for (const p of [before, after]) {
        const reasons = assessSoldCapture(p, now).reasonCodes;
        if (!currentDailyCapture(p, now) || !during(a, p.capturedAt) ||
            Date.parse(p.capturedAt) > Date.parse(b.observedAt) || p.query !== task.query ||
            p.captureMethod !== "visible_browser" || p.status !== "failed" || p.complete !== false ||
            p.periodDays !== 365 || p.condition != null || !Array.isArray(p.rows) || p.rows.length ||
            !reasons.includes("filters_unverified") || reasons.some(r => !["capture_failed",
              "filters_unverified","pagination_incomplete","window_unverified"].includes(r)) ||
            new URL(p.url).searchParams.get("tabName") !== "SOLD" ||
            !controls.some(c => c.observedWindow.startDate === p.observedWindow?.startDate &&
              c.observedWindow.endDate === p.observedWindow?.endDate)) return none;
      }
      const params = new URL(before.url).searchParams;
      if (params.get("conditionId") !== "1000" || params.get("categoryId") !== "176985") return none;
      if (controls.some(c => during(a, c.capturedAt) && Date.parse(c.capturedAt) > Date.parse(b.observedAt) &&
          researchQueryKey(c.query) !== researchQueryKey(task.query))) independentTable = true;
      workers.add(a.owner);
    }
    if (!independentTable || workers.size < 2) return none;
    results.set(id, blocks.at(-1));
  }
  return results;
}
