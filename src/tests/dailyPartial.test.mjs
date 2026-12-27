import { describe, expect, it } from "vitest";
import { frozenSelection, recordBlockedTask, recoveryPlan } from "../../scripts/lib/dailyRecovery.mjs";
import { activeExclusions, assertPartialFinal, isolatedExclusions } from "../../scripts/lib/dailyPartial.mjs";
import { claimAttempt, recordPublication } from "../../scripts/lib/dailyRetailSupervisor.mjs";
import { dailyHealth, completeResearch } from "../lib/arbitrage/dailyHealth.mjs";
import { scoreTrial } from "../../scripts/lib/retailTrial.mjs";

const at = "2026-12-17T13:40:00.000Z", now = Date.parse(at) + 5000;
const runId = "scan-fixture", day = at.slice(0,10);
const entry = id => ({taskId:id,findIds:[id],periodDays:365});
const completed = id => ({...entry(id),acceptedAt:at});
const session = { ownerThreadId:"worker",ownerToken:"fixture",phase:"research",workflowRunId:runId,lastVerifiedAt:at };
function fixture() {
  const rows = ["one","two","three"].map(id => ({id,title:id,artist:"Group",sourceId:"store",requireFastTurn:true}));
  const draft = {runId,researchCandidates:rows,createdAt:at,phase:"scan",profitHunt:{},researchFirstWindowDays:365,sourceReports:[]};
  const plan = {runId,summary:{offers:3,tasks:3},entries:[entry("two")],completed:[completed("one"),completed("three")],editionReviews:[]};
  const state = {runId,day,manifest:frozenSelection(draft),attempts:[{number:1,startedAt:at,owner:"worker",deadline:new Date(now+60000).toISOString()}]};
  function block(id, options={}) {
    return recordBlockedTask(state, plan, draft, {owner:"worker",runId,taskId:id,reason:"filters_unverified",
      observedAt:at,recoveryAttempted:true,scope:"single_offer",serviceHealthy:true,
      before:"not enabled",action:"verified condition options",after:"still disabled",...options}, session,"worker",now);
  }
  function settle() { return isolatedExclusions(state,draft,plan,now); }
  return {draft,plan,state,block,settle};
}
function resolved() {
  const {draft,state,block,settle}=fixture();
  block("two");
  draft.researchExclusions=settle();
  const progress={planned:2,completed:2,selected:3,validated:1,noRows:1,excluded:1,complete:true};
  const queue={offers:2,distinctQueries:2,tasks:4,reused:4,excluded:1};
  const proof={runId,publishedAt:new Date(now).toISOString(),inputHash:"a".repeat(64),payloadHash:"b".repeat(64)};
  const report={runId,createdAt:at,publication:proof,latestUpdateResearchProgress:progress,latestUpdateResearchQueue:queue,
    researchExclusions:draft.researchExclusions,finds:draft.researchCandidates.filter(row=>row.id!=="two")};
  const status={runId,proof,startedAt:at,updatedAt:at,status:"partial",attempt:1,researchProgress:progress,researchQueue:queue};
  const final={...report,researchProgress:progress,researchQueue:queue};
  return {draft,state,progress,queue,proof,report,final,status};
}

describe("isolated daily failures",()=>{
  it("finishes independent work, ignores other windows of the blocked offer and reopens a repaired task",()=>{
    const {plan,block,settle,state}=fixture();
    plan.completed.pop();
    plan.entries.push({...entry("two"),taskId:"recent",periodDays:90},entry("three"));
    plan.summary.tasks++;
    expect(block("two")).toMatchObject({next:{id:"three"},blocked:2});
    expect(settle()).toEqual([]);
    plan.entries.pop();
    plan.completed.push(completed("three"));
    expect(settle()).toMatchObject([{findId:"two",slot:2,outcome:"excluded_unpriceable",evidenceVerified:false}]);
    plan.completed.push(completed("two"));
    plan.entries.shift();
    expect(recoveryPlan(plan,state).next.id).toBe("recent");
    expect(settle()).toEqual([]);
  });
  it("settles the documented task if it moved into backoff, while keeping unrelated retries open",()=>{
    const {plan,block,settle}=fixture();
    block("two");
    plan.retryLater=plan.entries.splice(0);
    plan.summary.retryLater=1;
    expect(settle()).toHaveLength(1);
    plan.retryLater[0]=entry("other");
    expect(settle()).toEqual([]);
  });
  it("can skip an independently blocked edition as well, without exposing marketplace names",()=>{
    const {plan,draft,block,settle,state}=fixture();
    draft.researchCandidates[2].sourceId="ebay-purchase";
    state.manifest=frozenSelection(draft);
    plan.editionReviews.push({reviewId:"edition",findId:"three"});
    expect(block("two").next.kind).toBe("edition");
    block("edition",{reason:"edition_unresolved"});
    expect(settle()).toMatchObject([{findId:"two"},{findId:"three",reason:"unverifiable_edition"}]);
    expect(settle()[1].label).toBeUndefined();
  });
  it("refuses an empty report even when every blocker was individually documented",()=>{
    const {plan,block,settle}=fixture();
    plan.completed=[];
    plan.entries.push(entry("one"),entry("three"));
    for(const id of ["two","one","three"]) block(id);
    expect(settle()).toEqual([]);
  });
  it("rejects systemic and shared failures, mismatched evidence, deferrals, stale windows and changed acquisitions",()=>{
    for (const change of [
      ({state})=>{state.blocks[0].isolated=false;},
      ({state})=>{state.blocks[0].attempt=2;},
      ({state})=>{state.blocks[0].evidence="";},
      ({state})=>{state.blocks[0].offers=["foreign"];},
      ({plan})=>plan.entries[0].findIds.push("one"),
      ({plan})=>{plan.summary.deferred=1;},
      ({plan})=>{plan.retryLater=[entry("two")];},
      ({plan})=>{plan.completed[0].acceptedAt="2026-12-16T13:30:00Z";},
    ]) {
      const f=fixture();f.block("two");change(f);
      expect(f.settle()).toEqual([]);
    }
    const f=fixture();f.block("two");
    expect(isolatedExclusions(f.state,f.draft,f.plan,now+6*3600000)).toEqual([]);
    f.draft.researchCandidates[1].barcode="different";
    expect(f.settle).toThrow(/identity/);
  });
  it("settles an isolated active query failure but retains provider failures for repair",()=>{
    const {draft,plan}=fixture();
    plan.completed.push({...completed("two"),periodDays:90});
    Object.assign(draft.researchCandidates[1],{ebayActiveSearchStatus:"failed",ebayActiveSearchUpdatedAt:at});
    const result={completed:2,failed:1,remaining:0,failedOffers:["two"],startedAt:at};
    expect(activeExclusions(draft,plan,result,now)).toMatchObject([{findId:"two",reason:"unverifiable_active"}]);
    for(const patch of [{completed:1},{remaining:1},{providerFailure:true},{failedOffers:["one"]}])
      expect(activeExclusions(draft,plan,{...result,...patch},now)).toEqual([]);
  });
});

describe("partial delivery is verifiable separately from a full trial day",()=>{
  it("requires the exact evidence and prevents an excluded BUY from returning",()=>{
    const {state,draft,final}=resolved();
    expect(()=>assertPartialFinal(state,draft,final,now)).not.toThrow();
    for(const change of [{researchExclusions:[]},{finds:[...final.finds,{id:"two",decision:"BUY"}]},
      {finds:final.finds.slice(1)},{finds:final.finds.map(row=>({...row,decision:"BUY"}))}])
      expect(()=>assertPartialFinal(state,draft,{...final,...change},now)).toThrow();
    state.blocks=[];
    expect(()=>assertPartialFinal(state,draft,final,now)).toThrow(/evidence/);
  });
  it("matches both receipts and all counts, including a replacement which also failed",()=>{
    const {status,report,queue,progress}=resolved();
    expect(dailyHealth(status,report,now)).toMatchObject({verified:false,deliveryVerified:true,status:"verified_partial",completed:2,selected:3,skipped:1,skippedLabels:["Group — two"]});
    const replacement={...status,backupSlot:2};
    expect(dailyHealth(replacement,report,now).verified).toBe(false);
    expect(dailyHealth(replacement,{...report,backupResearch:{slot:2,outcome:"blocked_unpriced"}},now).deliveryVerified).toBe(true);
    for(const change of [{researchExclusions:[]},{researchExclusions:[{...report.researchExclusions[0],runId:"wrong"}]},
      {finds:[{id:"two"}]},{latestUpdateResearchProgress:{...progress,noRows:0,validated:2}},
      {latestUpdateResearchQueue:{...queue,pending:1}},{latestUpdateResearchQueue:{...queue,excluded:0}},
      {publication:{...report.publication,inputHash:"c".repeat(64)}}])
      expect(dailyHealth(status,{...report,...change},now).deliveryVerified).toBe(false);
    expect(dailyHealth({...status,recheckPending:true},report,now).verified).toBe(false);
    expect(completeResearch(progress,queue)).toBe(false);
  });
  it("preserves all failures and the delivered alert without creating a new attempt or crediting a full day",()=>{
    const {state,proof,progress,queue}=resolved();
    const attempts=[1,2,3].map(number=>({number,endedAt:at,failure:"capture_incomplete"}));
    Object.assign(state,{attempts:structuredClone(attempts),alert:{status:"delivered"},assisted:true,
      progress,queue,metrics:{full:false},hostedStatus:{recorded:true},localPublication:{recorded:true},independentReadback:{result:"matched"}});
    recordPublication(state,proof,now);
    expect(claimAttempt(state,"another",now).action).toBe("published");
    expect(state.attempts).toEqual(attempts);
    expect(state.alert.status).toBe("delivered");
    expect(scoreTrial({[day]:state},now).days.at(-1).outcome).toBe("partial");
  });
});
