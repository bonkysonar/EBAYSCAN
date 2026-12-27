import { describe, it, expect } from "vitest";
import { dailyMetrics, assertDailyProducts, recoveryPlan } from "../../scripts/lib/dailyRecovery.mjs";
import { dailyHealth } from "../lib/arbitrage/dailyHealth.mjs";
import { recordPublication } from "../../scripts/lib/dailyRetailSupervisor.mjs";
import { deskPlan, followUp, reviewDelivery } from "../../scripts/lib/vinylDesk.mjs";
import { hashJson } from "../../scripts/lib/retailPublicationIdentity.mjs";
import { refreshedExclusions } from "../../scripts/lib/dailyPartial.mjs";

const createdAt = "2026-12-27T13:32:00Z", now = Date.parse("2026-12-27T16:46Z");
const proof = { runId:"scan-test", publishedAt:"2026-12-27T13:44:00Z", inputHash:"a".repeat(64), payloadHash:"b".repeat(64) };
const progress = { planned:3, selected:3, completed:3, validated:1, noRows:2, complete:true, limitedCoverage:2 };
const queue = { offers:3, distinctQueries:3, tasks:3, reused:3 };
const products = ["validated","no_rows","no_rows"].map((ebayResearchStatus,i)=>({
  id:"offer"+i, ebayResearchStatus, ebayResearchSearchComplete:true, decision:"REVIEW",
  ...(i ? {limitedSearchWindows:[365]} : {}),
}));
const draft = { runId:proof.runId, researchCandidates:products };
const final = { runId:proof.runId, createdAt, publication:proof, finds:products, researchProgress:progress, researchQueue:queue };
const manifest = { albums:[1,2,3], selection:[1,2,3] };

describe("recovery keeps delivery, research and resolution separate",()=>{
  it("keeps recovery open beyond three attempts without reporting a failure or a success",()=>{
    expect(dailyHealth({startedAt:createdAt,attempt:4,status:"recovering"},null,now))
      .toMatchObject({status:"waiting_repair",verified:false,researchVerified:false,attempts:4});
  });
  it("isolates a changed retailer listing after a real refresh and leaves unknown failures in recovery",()=>{
    const source = {...draft,profitHunt:{},researchFirstWindowDays:365};
    const changed = {...products[1],ebayResearchStatus:"pending",ebayResearchSearchComplete:false,
      purchasePrice:25,retailVerification:{status:"verified",checkedAt:createdAt}};
    const plan = {runId:proof.runId,completed:[{periodDays:365,findIds:[changed.id],acceptedAt:createdAt}]};
    const artifact = {...final,curatedAt:createdAt,finds:[products[0],changed,products[2]]};
    expect(refreshedExclusions(source,plan,artifact,now)).toMatchObject([{slot:2,outcome:"excluded_unpriceable"}]);
    expect(refreshedExclusions(source,plan,artifact,now+7*3600000)).toEqual([]);
    expect(refreshedExclusions(source,{...plan,completed:[]},artifact,now)).toEqual([]);
    expect(refreshedExclusions(source,plan,{...artifact,finds:[products[0],{...changed,purchasePrice:undefined},products[2]]},now)).toEqual([]);
  });
  it("keeps the Pacific scan, rotating discovery and finite trial on one clock",()=>{
    const at = stamp=>Date.parse("2026-12-27T"+stamp+"Z");
    expect(deskPlan(at("13:30"))).toMatchObject({scanDue:true,huntDue:false,scoreDue:false});
    expect(deskPlan(at("14:30"))).toMatchObject({scanDue:true,huntDue:true});
    expect(deskPlan(at("15:30"),[{mode:"capture",at:"2026-12-27T14:45:00Z"}]).huntDue).toBe(false);
    expect(deskPlan(at("16:41"))).toMatchObject({trial:12,scoreDue:true,finalDue:false});
    expect(deskPlan(Date.parse("2027-01-14T16:40Z")).finalDue).toBe(false);
    expect(deskPlan(Date.parse("2027-01-14T16:41Z")).finalDue).toBe(true);
    expect(deskPlan(Date.parse("2027-01-15T16:41Z"),[],true)).toMatchObject({scanDue:true,trial:0,finalDue:false});
  });
  it("closes once after matches across the hosted report, operations, receipts and individual records",()=>{
    const clean = {...final,publication:undefined,finds:products.map(row=>({...row,limitedSearchWindows:[]})),
      researchProgress:{...progress,limitedCoverage:0}};
    const receipt = {...proof,inputHash:hashJson(clean)};
    const hosted = {...clean,publication:receipt};
    const operations = {runId:proof.runId,startedAt:createdAt,attempt:1,proof:receipt,researchProgress:clean.researchProgress,researchQueue:queue};
    const state = {runId:proof.runId,day:"2026-12-27",proof:receipt,attempts:[{number:1,startedAt:createdAt}],
      manifest,metrics:{full:true},progress:clean.researchProgress,independentReadback:{result:"matched"},
      hostedStatus:{recorded:true},watchdog:{recorded:true,verified:true},localPublication:{recorded:true}};
    const args = {state,draft,final:clean,hosted,operations,health:dailyHealth(operations,hosted,now),probeOK:true,now};
    const ok = reviewDelivery(args);
    expect(ok.ready).toBe(true);
    for (const patch of [{probeOK:false},{health:null},{hosted:null},{state:{...state,watchdog:{recorded:false}}},
      {hosted:{...hosted,finds:products}},{hosted:{...hosted,publication:{...receipt,payloadHash:"c".repeat(64)}}},
      {operations:{...operations,proof:{...receipt,inputHash:"d".repeat(64)}}}])
      expect(reviewDelivery({...args,...patch}).ready).toBe(false);
    const held=followUp(null,reviewDelivery({...args,probeOK:false}));
    expect(held.status).toBe("open");
    const solved=followUp(held,ok);
    expect(solved.resolution.reasons).toContain("compare_monitor");
    expect(followUp(solved,ok).resolution).toBeUndefined();
  });
  it("recognizes one usable review despite a legacy status record with three completed searches",()=>{
    const attempt = {runId:proof.runId, startedAt:createdAt, proof, researchProgress:{...progress,limitedCoverage:undefined},researchQueue:queue};
    expect(dailyHealth(attempt,final,now)).toMatchObject({status:"verified_partial", reviewed:1, limitedCoverage:2, researchVerified:false});
    expect(dailyMetrics(final,manifest).full).toBe(false);
    const state = {attempts:[],repair:{status:"running"},progress,metrics:{full:true}};
    recordPublication(state,proof,now);
    expect(state.repair.status).not.toBe("verified");
  });
  it("checks each final row against the actual cohort and refuses empty, unresolved or unsafe results",()=>{
    expect(()=>assertDailyProducts(draft,final)).not.toThrow();
    for (const change of [{id:"other"},{ebayResearchStatus:"pending"},{ebayResearchSearchComplete:false},
      {limitedSearchWindows:[]},{decision:"BUY"},{ebayResearchStatus:"validated"}]) {
      const finds = [products[0],{...products[1],...change},products[2]];
      expect(()=>assertDailyProducts(draft,{...final,finds})).toThrow();
    }
    const limited = products.map(row=>({...row,limitedSearchWindows:[365]}));
    expect(()=>assertDailyProducts(draft,{...final,finds:limited,researchProgress:{...progress,limitedCoverage:3}})).toThrow();
    const clean = {...final,finds:products.map(row=>({...row,limitedSearchWindows:[]})),researchProgress:{...progress,limitedCoverage:0}};
    expect(dailyMetrics(clean,manifest).full).toBe(true);
    expect(()=>assertDailyProducts(draft,clean)).not.toThrow();
  });
  it("makes a fresh recovery check for a missing filter window without replaying good pages",()=>{
    const searches = [{index:0},{index:1,searchFor:"one"},{index:2,searchFor:"two"}];
    const plan = {runId:"run",entries:[],editionReviews:[],completed:[{taskId:"q",periodDays:365,findIds:["one"],
      limitedCoverage:true,searches,missingSearchIndexes:[1]}]};
    const saved = {id:"q",attempt:1,binding:"one",reason:"filters_unverified",nextIndex:3};
    const state = {runId:"run",attempts:[{number:1}], searchRepairs:[saved]};
    expect(recoveryPlan(plan,state).next).toMatchObject({search:searches[1],strategy:"fresh_tab_recheck", optional:true});
    state.searchRepairs.push({...saved,recheckedIndex:1});
    expect(recoveryPlan(plan,state).next).toBeNull();
    state.attempts.push({number:2});
    expect(recoveryPlan(plan,state).next?.search.index).toBe(1);
    plan.completed[0].limitedCoverage = false;
    expect(recoveryPlan(plan,state).next).toBeNull();
  });
});
