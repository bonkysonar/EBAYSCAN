export const TRIAL_START = "2026-12-16";
export const TRIAL_END = "2027-01-14";
const zone = "America/Los_Angeles";
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const pacificDay = value => Number.isFinite(+new Date(value)) ? dayFormat.format(new Date(value)) : "";
export const trialDay = day => day >= TRIAL_START && day <= TRIAL_END ? 1 + (Date.parse(day) - Date.parse(TRIAL_START)) / 86400000 : 0;
export const onTime = (value, day) => pacificDay(value) === day && timeFormat.format(new Date(value)) <= "08:40";

function settled(progress, queue, count) {
  return progress?.complete === true && progress.planned === count && progress.completed === count &&
    [progress.validated, progress.noRows].every(n => Number.isInteger(n) && n >= 0) &&
    progress.validated + progress.noRows === count && !progress.failed && !progress.pending &&
    !progress.outsidePlan && queue?.offers === count && queue.distinctQueries >= count &&
    queue.tasks >= count && queue.reused === queue.tasks &&
    !["repair", "refresh", "pending", "retryLater", "deferred", "editionReviews"].some(key => queue[key]);
}

export function completeResearch(progress, queue) {
  return settled(progress, queue, 3) && !progress.excluded && !queue.excluded &&
    (progress.selected === undefined || progress.selected === 3);
}

// Run against just the incoming cohort before any older store history merges.
export function verifiedDailyRows(progress, rows) {
  const limited = rows.filter(r=>r.limitedSearchWindows?.length);
  return !!progress?.complete && rows.length > limited.length &&
    progress.planned === rows.length && progress.completed === rows.length &&
    !progress.failed && !progress.pending &&
    new Set(rows.map(r=>r.id)).size === rows.length &&
    rows.every(r=>r.ebayResearchSearchComplete === true && ["validated","no_rows"].includes(r.ebayResearchStatus)) &&
    progress.validated === rows.filter(r=>r.ebayResearchStatus==="validated").length &&
    progress.noRows === rows.filter(r=>r.ebayResearchStatus==="no_rows").length &&
    (progress.limitedCoverage ?? 0) === limited.length && !limited.some(r=>r.decision==="BUY");
}

// A successful delivery may contain fewer reviews than the trial target.
// Account for every selected offer, including explicit abstentions.
export function partialResearch(progress, queue, report) {
  const count = progress?.planned, skipped = progress?.excluded;
  const ledger = report?.researchExclusions ?? [];
  return [1,2].includes(count) && settled(progress, queue, count) &&
    [0,1,2].includes(skipped) && progress.selected === count + skipped && progress.selected <= 3 &&
    queue.excluded === skipped && Array.isArray(ledger) && ledger.length === skipped &&
    Array.isArray(report?.finds) && new Set(ledger.map(row => row?.findId)).size === skipped &&
    new Set(ledger.map(row => row?.slot)).size === skipped &&
    ledger.every(row => row && row.runId === report.runId && typeof row.findId === "string" && row.findId &&
      Number.isInteger(row.slot) && row.slot > 0 && row.slot <= progress.selected &&
      (!("label" in row) || (typeof row.label === "string" && row.label.length <= 150 && !/[\r\n\t]/.test(row.label))) &&
      /^[a-f0-9]{64}$/.test(row.candidateIdentity) && Number.isFinite(Date.parse(row.reviewedAt)) &&
      ["unverifiable_sold_controls","unverifiable_edition","unverifiable_active"].includes(row.reason) &&
      row.recoveryAttempted === true && row.evidenceVerified === false && row.outcome === "excluded_unpriceable" &&
      !report.finds.some(find => find.id === row.findId));
}

export function matchedReport(attempt, report, day) {
  const proof = report?.publication;
  return !!proof && attempt?.runId === report.runId && proof.runId === report.runId &&
    pacificDay(proof.publishedAt) === day && pacificDay(report.createdAt) === day &&
    ["inputHash", "payloadHash"].every(key => /^[a-f0-9]{64}$/.test(proof[key]) && proof[key] === attempt?.proof?.[key]) &&
    proof.publishedAt === attempt.proof.publishedAt;
}

// Compute against the clock on every read, even if no worker started.
export function dailyHealth(attempt, report, now = Date.now()) {
  const day = pacificDay(now), clock = timeFormat.format(new Date(now));
  const current = pacificDay(attempt?.startedAt) === day;
  const delivered = current && matchedReport(attempt, report, day);
  const research = current ? attempt.researchProgress : null;
  const backupSlot = current && [1,2,3].includes(attempt.backupSlot) ? attempt.backupSlot : null;
  const backup = delivered ? report.backupResearch : null;
  const reconciled = !backupSlot && !backup || (backupSlot && backup?.slot === backupSlot && backup.outcome === "blocked_unpriced");
  const progress = report?.latestUpdateResearchProgress ?? report?.researchProgress;
  const queue = report?.latestUpdateResearchQueue ?? report?.researchQueue;
  const complete = delivered && reconciled && !report.researchExclusions?.length &&
    ["planned","completed","validated","noRows"].every(key=>progress?.[key]===research?.[key]) &&
    completeResearch(research, attempt.researchQueue) && completeResearch(progress, queue);
  const partial = delivered && reconciled && partialResearch(research, attempt.researchQueue, report) &&
    partialResearch(progress, queue, report) && ["selected","completed","validated","noRows","excluded"]
      .every(key => progress[key] === research[key]) && queue.tasks === attempt.researchQueue.tasks;
  const limitedCoverage = delivered ? Math.max(progress?.limitedCoverage ?? 0, research?.limitedCoverage ?? 0) : 0;
  const limited = complete && limitedCoverage > 0;
  const age = Number(now) - Date.parse(attempt?.updatedAt);
  const status = !current ? clock < "05:45" ? "scheduled" : "missing_start"
    : attempt.recheckPending ? "readback_pending"
    : delivered && (partial || limited) ? onTime(report.publication.publishedAt, day) ? "verified_partial" : "late_partial"
    : delivered ? complete ? onTime(report.publication.publishedAt, day) ? "verified" : "late" : "partial_research"
    : ["failed","recovering"].includes(attempt.status) ? "waiting_repair"
    : ["partial", "published"].includes(attempt.status) ? "readback_pending"
    : clock >= "08:15" ? "overdue"
    : !(age >= -300000 && age < 300000) ? "stalled" : "running";
  return { day, trialDay: trialDay(day), status, current, completed: research?.completed ?? 0,
    reviewed: (complete || partial) ? Math.max(0, progress.completed - limitedCoverage) : 0,
    limitedCoverage, researchVerified: status === "verified" || status === "late",
    selected: research?.selected ?? 3, skipped: partial ? research.excluded : 0,
    skippedLabels: partial ? (report.researchExclusions ?? []).map(row => row.label || "Album #" + row.slot) : [],
    ...(backupSlot ? { backupSlot, blockedLabel: reconciled && typeof backup?.label === "string" ? backup.label.slice(0,150) : null } : {}),
    attempts: current ? attempt.attempt ?? 0 : 0, lastPublication: report?.publication?.publishedAt ?? null,
    lastAcquisition: report?.createdAt ?? null, updatedAt: current ? attempt.updatedAt : null,
    lastAttempt: current ? attempt.startedAt : null,
    deliveryVerified: ["verified","late","verified_partial","late_partial"].includes(status),
    verified: status === "verified", deadlinePassed: clock >= "08:41" };
}
