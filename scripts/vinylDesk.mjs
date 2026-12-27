// Single scheduled entry point. The supervisor owns scan state, leases and uploads.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { acquireResearchMutex, atomicJson } from "./lib/retailResearchSession.mjs";
import { verifyRelease } from "./lib/workerPreflight.mjs";
import { readHostedReport } from "./lib/verifiedRetailPublication.mjs";
import { RETAIL_PUBLICATION_ORIGIN } from "./lib/retailPublicationClient.mjs";
import { newCycle, pacificDate } from "./lib/dailyRetailSupervisor.mjs";
import { deskPlan, followUp, reviewDelivery } from "./lib/vinylDesk.mjs";
import { digest } from "./lib/dailyRecovery.mjs";
import { TRIAL_END } from "../src/lib/arbitrage/dailyHealth.mjs";

const cwd = process.cwd(), cycles = join(cwd,"exports","daily-retail-control");
const reports = join(cwd,"exports","arbitrage-finds"), evidence = join(cycles,"trial-evidence");
const follow = join(cycles,"recovery-review.json"), finalTrial = join(evidence,"trial-final.json");
const read = (path, fallback) => path && existsSync(path) ? JSON.parse(readFileSync(path,"utf8")) : fallback;
const hunt = join(process.env.LOCALAPPDATA ?? cwd, "RecordScanner", "hunt", "observations.json");
const mode = process.argv[2] ?? "plan", now = Date.now();
const release = verifyRelease(cwd);
let history;
try { history = read(hunt)?.history; } catch { /* Hunt repair must never block the daily scan. */ }
const plan = deskPlan(now, Array.isArray(history)?history:[], existsSync(finalTrial));
const day = plan.day, journal = join(cycles, day+".json");
function child(script,args,timeout=120000) {
  const p = spawnSync(process.execPath, ["scripts/"+script+".mjs",...args],{
    cwd,encoding:"utf8",windowsHide:true,timeout,maxBuffer:4*1024*1024});
  if (p.status!==0) throw Error(script+" needs local inspection");
  return JSON.parse(p.stdout);
}
const supervise = (...args)=>child("runDailyRetailSupervisor",args);
async function get(path) {
  const r = await fetch(new URL("/api/arbitrage/"+path, RETAIL_PUBLICATION_ORIGIN),
    {redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if (!r.ok) throw Error("Public read unavailable");
  return r.json();
}
function currentFiles(state) {
  if (!state.proof) return {};
  const paths = readdirSync(reports).filter(name=>{
    const m=/^workflow-(\d{13})\.json$/.exec(name);
    return m && pacificDate(Number(m[1]))===day;
  }).map(name=>read(join(reports,name))).filter(c=>c.runId===state.runId && c.dailyDealDate===day);
  return paths.length===1 ? {draft:read(paths[0].draftPath),final:read(paths[0].finalPath)} : {};
}

async function audit(save) {
  const missed = [];
  const tryStep = (key,operation) => { try { return operation(); } catch { missed.push(key); } };
  if (save && read(journal)?.proof) tryStep("verify",()=>supervise("verify","--day="+day));
  let receipts = tryStep("receipts",()=>supervise("receipts"))?.days;
  if (save && receipts?.length) {
    for (const d of receipts) tryStep("receipt-"+d,()=>supervise("watchdog","--day="+d));
    receipts = tryStep("receipts",()=>supervise("receipts"))?.days;
  }
  const state = read(journal,newCycle(day));
  const files = tryStep("workflow",()=>currentFiles(state));
  const probe = tryStep("probe",()=>child("checkScannerHealth",["--probe"],140000));
  const [hosted,operations,health] = await Promise.all([readHostedReport(),get("operations"),get("operations?action=health")]
    .map((request,i)=>request.catch(()=>{missed.push(["latest","operations","health"][i]);return null;})));
  const review = reviewDelivery({state,...files,hosted,operations,health,probeOK:!!probe,now});
  if (missed.length || receipts?.includes(day)) review.ready=false;
  if (review.next==="complete" && !review.ready) review.next="reconcile_receipts";
  const score = (plan.trial || plan.finalDue) && tryStep("scorecard",()=>child("reportRetailTrial",save?["--save"]:[]));
  const result = {day, release, next:review.next, ready:review.ready, reviewed:review.reviewed,
    checks:review.checks, outstanding:receipts, missed};
  if (!save) return result;
  const unlock = acquireResearchMutex(cycles,{});
  try {
    if (day!==pacificDate(Date.now()) || digest(state)!==digest(read(journal,newCycle(day))) ||
        (state.attempts.length && !state.attempts.at(-1).endedAt))
      return {day,next:"recheck_after_owner"};
    const record = followUp(read(follow),review);
    const saved = {...review, release, outstanding:receipts, missed, followUp:record, huntDue:plan.huntDue};
    atomicJson(join(evidence,day+"-check-"+now+".json"),saved);
    if (score && plan.scoreDue && [7,14,21,30].includes(plan.trial)) {
      atomicJson(join(evidence,day+"-milestone.json"),{...score,repeatShare:score.slots?score.repeats/score.slots:null,
        impairedByDay:score.days.map(({day})=>({day,impaired:read(join(cycles,day+".json"))?.coverage?.impaired??null}))});
    }
    if (plan.finalDue && score?.elapsed===30 && score.end===TRIAL_END) {
      atomicJson(finalTrial,{...score,reviewedAt:review.at,assessment:"pending"});
      result.assessTrial=true;
    }
    if (read(finalTrial)?.assessment==="pending") result.assessTrial=true;
    if (state.repair && state.proof) {
      state.repair.status=review.ready?"verified":"follow_up";
      state.repair.next=review.next;
      if (review.ready) state.repair.verifiedAt??=review.at;
      atomicJson(journal,state);
    }
    atomicJson(follow,record);
    if (record.resolution) result.resolution=record.resolution;
    return result;
  } finally { unlock(); }
}
async function main() {
  if (mode==="plan") return {...plan,release,followUp:read(follow)?.next};
  if (mode==="inspect") return audit(false);
  if (mode==="audit") return audit(true);
  if (mode!=="start" || process.argv[3]!=="--scheduled=true") throw Error("Expected plan, inspect, audit or scheduled start");
  if (!plan.scanDue) return {plan,action:"outside_window"};
  // Inherit the owning thread and environment. Do not time out and orphan
  // an acquisition. Its supervisor enforces the worker deadline.
  const action=child("runDailyRetailSupervisor",["repair","--scheduled=true"],0);
  return {plan,followUp:read(follow)?.next,...action};
}
console.log(JSON.stringify(await main()));
