import { buildProductResearchPlan } from "./productResearchCuration.mjs";
import { fallbackIndex } from "./dailySoldSearch.mjs";
import { assessSoldCapture, captureRevisions, currentDailyCapture, researchQueryKey as queryKey } from "./soldCaptureQuality.mjs";

export function importBrowserSoldResearch(payload, captures, previous = {}, now = new Date()) {
  if (!payload.runId || payload.phase !== "scan") throw new Error("An unpublished scan draft is required.");
  if (previous.runId && previous.runId !== payload.runId) throw new Error("Checkpoint belongs to another scan.");
  const pool = payload.researchCandidates ?? payload.finds ?? [];
  const plan = buildProductResearchPlan(pool);
  const daily = payload.profitHunt && payload.researchFirstWindowDays === 365;
  const profiles = new Map(plan.map(entry => [entry.findId, entry.searchProfile]));
  const entries = new Map((previous.entries ?? []).map((entry) => [entry.findId,entry]));
  const accepted = [], rejected = [];
  const wanted = new Set(plan.flatMap(entry => entry.variants.map(v => queryKey(v.query))));
  const relevant = [];
  for (const page of captures.pages ?? []) {
    if (page.searchFor != null ? daily && (!page.captureMethod || page.captureMethod === "visible_browser")
      : wanted.has(queryKey(page.query))) relevant.push(page);
    else rejected.push({query:page.query,reason:"no_exact_artist_album_in_current_draft"});
  }
  const previousRuns = [...entries.values()].flatMap(entry => entry.runs ?? []);
  const revisions = captureRevisions([...previousRuns, ...(captures.captureMethod === "visible_browser" ? relevant : [])], now);
  // Fence a conflicting checkpoint too. Keep expired evidence on disk for
  // diagnosis but never import it as a new observation.
  for (const [id, entry] of entries) {
    const runs = (entry.runs ?? []).filter(run => {
      if (run.searchFor != null && (!daily || fallbackIndex(profiles.get(id), payload.runId, run,
          assessSoldCapture(run, now)) < 1)) return false;
      return !revisions.some(page => page.captureConflict && page.searchFor === run.searchFor &&
        page.url === run.url && page.capturedAt === run.capturedAt);
    });
    entries.set(id, { ...entry, runs });
  }
  for (const page of revisions.filter(page => !previousRuns.includes(page)).sort((a,b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt))) {
    const assessment = assessSoldCapture(page, now);
    if (payload.researchFirstWindowDays === 365 && !currentDailyCapture(page, now)) {
      rejected.push({query:page.query,reason:"daily_evidence_expired"}); continue;
    }
    if (captures.captureMethod !== "visible_browser" || !assessment.importable) {
      rejected.push({query:page.query,reason:"unverified_or_incomplete_capture",reasonCodes:assessment.reasonCodes,repairs:assessment.repairs}); continue;
    }
    const matching = plan.filter(entry => page.searchFor != null
      ? daily && fallbackIndex(entry.searchProfile, payload.runId, page, assessment) > 0
      : entry.variants.some(variant => queryKey(variant.query) === queryKey(page.query)));
    if (!matching.length) { rejected.push({query:page.query,reason:"no_exact_artist_album_in_current_draft"}); continue; }
    for (const entry of matching) {
      const query = page.searchFor ? page.query : entry.variants.find(variant => queryKey(variant.query) === queryKey(page.query)).query;
      const run = {...page,captureAssessment:assessment,capturedQuery:page.query,query,status:"complete",captureMethod:"visible_browser"};
      const prior = entries.get(entry.findId);
      const verifiedPrior = (prior?.runs ?? []).some(item => item.url === run.url && assessSoldCapture(item, now).windowVerified);
      if (verifiedPrior && !assessment.windowVerified) continue;
      const newer = (prior?.runs ?? []).some(item => item.url === run.url && Date.parse(item.capturedAt) > Date.parse(run.capturedAt));
      if (newer) continue;
      const runs = [...(prior?.runs ?? []).filter((item) => item.url !== run.url),run];
      entries.set(entry.findId,{findId:entry.findId,title:entry.title,runs});
      accepted.push({findId:entry.findId,query:page.query,rowCount:page.rows.length});
    }
  }
  return {runId:payload.runId,entries:[...entries.values()],importedAt:new Date(now).toISOString(),importSummary:{accepted,rejected}};
}
