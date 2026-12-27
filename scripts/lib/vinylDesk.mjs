import { dailyHealth, pacificDay, trialDay, TRIAL_END } from "../../src/lib/arbitrage/dailyHealth.mjs";
import { assertDailyProducts, dailyMetrics, digest, missingReceipts } from "./dailyRecovery.mjs";
import { assertBackupFinal } from "./dailyBackup.mjs";
import { matchesAttempt, repairPlan } from "./dailyRetailSupervisor.mjs";
import { hashJson, redactSensitivePublicationData } from "./retailPublicationIdentity.mjs";

const clock = new Intl.DateTimeFormat("en-GB", {timeZone:"America/Los_Angeles",hourCycle:"h23",hour:"2-digit",minute:"2-digit"});
export function deskPlan(now, history = [], finalSaved = false) {
  const day = pacificDay(now), time = clock.format(now), hour = Number(time.slice(0,2));
  const slot = Math.floor(hour/2)*2;
  const captured = history.some(h=>h.mode === "capture" && pacificDay(h.at) === day &&
    Number(clock.format(new Date(h.at)).slice(0,2)) >= slot && Date.parse(h.at)<=+now);
  const trial = trialDay(day);
  return {day, time, scanDue: time >= "05:30" && time < "23:00",
    huntDue: slot >= 6 && slot <= 22 && !captured,
    trial, scoreDue: !!trial && time >= "08:41",
    finalDue: !finalSaved && (day > TRIAL_END || (day === TRIAL_END && time >= "08:41"))};
}

export function reviewDelivery({state, draft, final, hosted, operations, health, probeOK, now}) {
  const proof = state.proof, attempt = state.attempts.at(-1);
  const local = dailyHealth(operations,hosted,now);
  const fullMatch = other => !!proof && ["runId","publishedAt","inputHash","payloadHash"].every(k=>proof[k] && proof[k]===other?.[k]);
  const match = !!proof && state.day === pacificDay(now) && state.runId === proof.runId &&
    fullMatch(hosted?.publication) && fullMatch(operations?.proof) && attempt && matchesAttempt(operations,attempt) &&
    final?.runId === proof.runId && hashJson(redactSensitivePublicationData(final))===proof.inputHash;
  const checks = {
    receipt: Boolean(match), local:!!state.localPublication?.recorded, independent:state.independentReadback?.result==="matched",
    watchdog:!!state.watchdog?.recorded && !!state.watchdog.verified, operations:!!state.hostedStatus?.recorded &&
      !state.hostedStatus.superseded && !state.recheckPending && !missingReceipts(state),
    publicHealth: !!probeOK && ["day","status","verified","reviewed","researchVerified","limitedCoverage","skipped","backupSlot"]
      .every(k=>health?.[k]===local[k]),
    products:false, coverage:false, originalUnpriced:!state.substitution,
  };
  const rows = final?.finds?.filter(r=>r.opportunityType!=="sitewide_sale") ?? [];
  if (match && draft) {
    try {
      assertBackupFinal(state,draft,final);
      if (state.substitution) checks.originalUnpriced = !hosted.finds.some(row=>digest(row.id)===state.substitution.blockedId);
      assertDailyProducts(draft,final);
      checks.products = rows.every(row=>{
        const same = hosted.finds.filter(h=>h.id===row.id);
        return same.length===1 && same[0].decision===row.decision && same[0].ebayResearchStatus===row.ebayResearchStatus &&
          same[0].ebayResearchSearchComplete===true && digest(same[0].limitedSearchWindows??[])===digest(row.limitedSearchWindows??[]);
      });
      const metrics = dailyMetrics(final,state.activeManifest ?? state.manifest);
      checks.coverage = metrics.full && state.metrics?.full === true && local.researchVerified &&
        [operations.researchProgress, hosted.latestUpdateResearchProgress ?? hosted.researchProgress, state.progress]
          .every(p=>["selected","completed","validated","noRows","limitedCoverage","excluded"].every(k=>
            (p?.[k]??0)===(final.researchProgress[k]??0)));
    } catch { /* An old or inconsistent final remains an open diagnostic. */ }
  }
  const ready = Object.values(checks).every(Boolean);
  const reasons = [...new Set([...state.attempts.map(a=>a.failure), ...(state.searchRepairs??[]).map(a=>a.reason),
    ...(state.blocks??[]).map(a=>a.reason)].filter(Boolean))];
  const next = ready ? "complete" : !proof ? repairPlan(state)?.next ?? "resume_checkpoint" :
    !checks.receipt || !checks.independent ? "reconcile_readback" :
    !checks.watchdog || !checks.local || !checks.operations ? "reconcile_receipts" :
    !checks.publicHealth ? "compare_monitor" : !checks.products ? "inspect_curated_rows" : "inspect_missing_windows";
  return {day:state.day, at:new Date(now).toISOString(), ready, checks, next, reasons,
    attempts:state.attempts.length, proof:proof??null, observed:health?.status??"unknown", computed:local.status,
    limited:state.progress?.limitedCoverage??0, skipped:state.progress?.excluded??0, reviewed:local.reviewed,
    unsettled:rows.filter(r=>!r.ebayResearchSearchComplete || !["validated","no_rows"].includes(r.ebayResearchStatus)).length,
    impaired:state.coverage?.impaired??[], backupUsed:!!state.substitution, verifiedWithBackup:!!state.substitution && ready};
}

// A later day can demonstrate recovery, but never changes the score or the
// evidence on the original day. Keep one resolution per proof.
export function followUp(prior, review) {
  if (!review.ready) return {status:"open", since:prior?.status==="open"?prior.since:review.at,
    last:review.at, day:review.day, next:review.next, reasons:[...new Set([
      ...(prior?.status==="open"?prior.reasons:[]), ...review.reasons,review.next])],
    lastResolution:prior?.lastResolution};
  const lastResolution = digest(review.proof);
  const solved = prior?.lastResolution !== lastResolution &&
    (prior?.status==="open" || review.attempts>1 || review.reasons.length>0);
  return {status:"verified", day:review.day, lastResolution, at:review.at,
    ...(solved ? {resolution:{since:prior?.since??review.day, reasons:[...new Set([
      ...(prior?.status==="open"?prior.reasons:[]),...review.reasons])],reviewed:review.reviewed}} : {})};
}
