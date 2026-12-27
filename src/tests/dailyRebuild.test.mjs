import { publicHuntSource, redactSensitivePublicationData } from "../../scripts/lib/retailPublicationIdentity.mjs";
import { describe, it, expect, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { dailyHealth, completeResearch, trialDay } from "../lib/arbitrage/dailyHealth.mjs";
import { recoveryPlan, recordBlockedTask, missingReceipts, suppressedOffers } from "../../scripts/lib/dailyRecovery.mjs";
import { scoreTrial } from "../../scripts/lib/retailTrial.mjs";
import { checkTransport, verifyRelease } from "../../scripts/lib/workerPreflight.mjs";
import { candidateIdentity } from "../../scripts/lib/researchExclusions.mjs";
import { failureCode } from "../../scripts/lib/dailyRetailSupervisor.mjs";
import { retailOperations } from "../server/retailOperationsApi";
import { huntSources } from "../../scripts/lib/retailHuntHistory.mjs";
import { getActiveRetailSources } from "../lib/arbitrage/vinylShopSources";

const start = "2026-12-16T13:30:00.000Z", now = Date.parse(start) + 60000;
const progress = { planned: 3, completed: 3, validated: 2, noRows: 1, complete: true };
const queue = { tasks: 5, reused: 5, distinctQueries: 3, offers: 3 };
const proof = { runId: "scan-local", inputHash: "a".repeat(64), payloadHash: "b".repeat(64), publishedAt: "2026-12-16T13:50:00.000Z" };
const report = { runId: proof.runId, publication: proof, createdAt: start, latestUpdateResearchProgress: progress, latestUpdateResearchQueue: queue };
const status = { runId: proof.runId, proof, attempt: 1, status: "partial", startedAt: start, updatedAt: start, researchProgress: progress, researchQueue: queue };
const after = Date.parse("2026-12-16T16:42:00.000Z");

describe("morning service and independent readback", () => {
  it("detects silence with zero starts, stalled workers, delayed results and stale public data", () => {
    expect(dailyHealth(null, null, now).status).toBe("scheduled");
    expect(dailyHealth(null, null, now + 14*60000).status).toBe("missing_start");
    expect(dailyHealth({ ...status, status: "running" }, null, now + 5*60000).status).toBe("stalled");
    expect(dailyHealth({ ...status, status: "running" }, null, after).status).toBe("overdue");
    expect(dailyHealth({ ...status, status: "failed", attempt: 3 }, null, after).status).toBe("waiting_repair");
    expect(dailyHealth(status, report, after).verified).toBe(true);
    expect(dailyHealth(status, {...report, latestUpdateResearchProgress:{...progress,limitedCoverage:1}}, after))
      .toMatchObject({verified:false,deliveryVerified:true,status:"verified_partial",skipped:0});
    expect(dailyHealth(status, { ...report, createdAt: "2026-12-15T13:30:00Z" }, after).verified).toBe(false);
    expect(dailyHealth(status, { ...report, publication: { ...proof, inputHash: "0".repeat(64) } }, after).verified).toBe(false);
    expect(dailyHealth({ ...status, recheckPending: true }, report, after).verified).toBe(false);
    const late = { ...proof, publishedAt: new Date(after).toISOString() };
    expect(dailyHealth({ ...status, proof: late }, { ...report, publication: late }, after).status).toBe("late");
  });
  it("never credits a partial, deferred, stale or empty group", () => {
    for (const key of ["repair","refresh","retryLater","editionReviews","pending","deferred"])
      expect(completeResearch(progress, { ...queue, [key]: 1 })).toBe(false);
    expect(completeResearch(progress, { ...queue, distinctQueries: 2 })).toBe(false);
    expect(completeResearch({ ...progress, excluded: 1 }, queue)).toBe(false);
    expect(completeResearch({ ...progress, planned: 0, completed: 0 }, queue)).toBe(false);
  });
  it("retains private diagnostic details locally and rejects unauthenticated status writes", async () => {
    const cwd = mkdtempSync(join(tmpdir(),"scanner-status-"));
    vi.stubEnv("ARBITRAGE_UPLOAD_TOKEN","test-only");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN","");
    try {
      const body = { ...status, startedAt: new Date().toISOString(), proof: { ...proof, publishedAt: new Date().toISOString() }, private: "private-diagnostic" };
      await expect(retailOperations(cwd,"POST",body,"bad")).rejects.toThrow("authorization");
      await retailOperations(cwd,"POST",body,"test-only");
      const result = await retailOperations(cwd,"GET");
      expect(JSON.stringify(result)).not.toContain("private-diagnostic");
      expect(result.proof.inputHash).toEqual(proof.inputHash);
      expect((await retailOperations(cwd,"GET",null,null,"health")).verified).toBe(false);
    } finally { vi.unstubAllEnvs(); rmSync(cwd, { recursive:true, force:true }); }
  });
  it("keeps publication receipts separate from retired email incidents", () => {
    expect(missingReceipts({ proof })).toBe(true);
    expect(missingReceipts({ alert:{status:"pending"}, watchdog:{recorded:true}, hostedStatus:{recorded:true} })).toBe(false);
    expect(missingReceipts({ alert:{status:"delivered"}, watchdog:{recorded:true}, hostedStatus:{recorded:true} })).toBe(false);
  });
  it("includes all thirty expected days, admits only unassisted matched readbacks", () => {
    const row = { proof, runId:proof.runId, attempts:[{scheduled:true, release:"a".repeat(40)}],
      metrics:{ full:true, buys:0, priced:2 }, manifest:{createdAt:start,albums:["a","b","c"]}, progress, queue,
      independentReadback:{result:"matched"}, hostedStatus:{recorded:true}, localPublication:{recorded:true}, watchdog:{recorded:true} };
    const score = (change = {}) => scoreTrial({"2026-12-16":{...row,...change}},Date.parse("2027-01-15T16:00:00Z"));
    expect(score()).toMatchObject({passed:1, elapsed:30, missing:29, evaluatedReports:1, buys:0});
    const replacement = {substitution:{slot:2,album:"d"},activeManifest:{albums:["a","d","c"]}};
    expect(score(replacement)).toMatchObject({passed:1,backupsUsed:1,verifiedWithBackup:1,slots:3});
    for (const change of [{activeManifest:null},{activeManifest:{albums:["a","d","b"]}},
      {independentReadback:null},{assisted:true},{progress:{...progress,completed:2}}])
      expect(score({...replacement,...change})).toMatchObject({backupsUsed:1,verifiedWithBackup:0,passed:0});
    expect(score({assisted:true}).passed).toBe(0);
    expect(score({progress:{...progress,limitedCoverage:1}})).toMatchObject({passed:0,partial:1});
    expect(score({independentReadback:null}).passed).toBe(0);
    expect(trialDay("2027-01-14")).toBe(30);
    expect(trialDay("2027-01-15")).toBe(0);
  });
});

describe("bounded, task-specific recovery", () => {
  const offer = { id:"one", artist:"Example", title:"Album", purchasePrice:10 };
  const draft = { runId:"test", researchCandidates:[offer] };
  const plan = { runId:"test", entries:[{taskId:"first",findIds:["one"]},{taskId:"second",findIds:["two"],status:"refresh"}],
    editionReviews:[{reviewId:"third",findId:"three"}] };
  const session = {ownerThreadId:"worker",ownerToken:"fixture",workflowRunId:"test",phase:"research",lastVerifiedAt:start};
  const diagnostic = { taskId:"first", runId:"test", owner:"worker", reason:"filters_unverified", observedAt:start,
    action:"reopened condition menu", before:"missing New", after:"still Used only", recoveryAttempted:true };
  const initial = () => ({ runId:"test",attempts:[{ number:1,owner:"worker",startedAt:start,deadline:new Date(now+60000).toISOString() }] });
  it("does independent refresh and edition work before rechecking a missing filter", () => {
    const state=initial();
    for(const patch of [{reason:"seller_authentication"},{owner:"stranger"},{recoveryAttempted:false},{taskId:"second"},{observedAt:"2025-12-01"}])
      expect(()=>recordBlockedTask(state,plan,draft,{...diagnostic,...patch},session,"worker",now)).toThrow();
    const result=recordBlockedTask(state,plan,draft,diagnostic,session,"worker",now);
    expect(result).toMatchObject({next:{id:"second",kind:"refresh"},remaining:2,blocked:1});
    expect(recoveryPlan({...plan,entries:[plan.entries[0]]},state).next.kind).toBe("edition");
    state.attempts.push({...state.attempts[0],number:2});
    expect(recoveryPlan(plan,state).next.id).toBe("second");
    expect(recoveryPlan({...plan,entries:[plan.entries[0]],editionReviews:[]},state).next.strategy).toBe("fresh_tab_recheck");
    expect(JSON.stringify(state.blocks)).not.toContain("Album");
    const dir=mkdtempSync(join(tmpdir(),"blocks-"));
    try {
      writeFileSync(join(dir,"2026-12-16.json"),JSON.stringify({...state,blocks:[...state.blocks,{...state.blocks[0],attempt:2}]}));
      const ids=suppressedOffers(dir,now);
      expect(ids.has(candidateIdentity(offer))).toBe(true);
      expect(ids.has(candidateIdentity({...offer,purchasePrice:8}))).toBe(false);
      expect(suppressedOffers(dir,now+7*86400000).size).toBe(0);
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });
  it("limits blanket outages and recovers a transient network loss",async()=>{
    const wait=vi.fn(),request=vi.fn(async()=>{throw Error("offline")});
    expect(await checkTransport(request,wait)).toBe(false);
    expect(request).toHaveBeenCalledTimes(6);
    expect(wait).toHaveBeenCalledTimes(1);
    let count=0;
    expect(await checkTransport(async()=>{if(++count<4)throw Error("offline");return {status:200}},wait)).toBe(true);
    for(const [error,code] of [["HTTP 401","publication_authorization"],["HTTP 429","provider_rate_limit"],
      ["No verified source coverage","source_coverage"],["Network probes failed","transport_outage"],
      ["Writer busy","research_ownership"],["Worker deadline elapsed","worker_deadline"],["HTTP 409","publication_conflict"]])
      expect(failureCode(Error(error),"validation")).toBe(code);
  });
  it("rejects changed installed code",()=>{
    const dir=mkdtempSync(join(tmpdir(),"pin-"));
    try {
      writeFileSync(join(dir,"worker-release.json"),JSON.stringify({commit:"a".repeat(40),files:{"scripts/runDailyRetailSupervisor.mjs":"abc"}}));
      expect(()=>verifyRelease(dir)).toThrow(/integrity/);
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });
  it("can load every rotating source in the active scanner catalog",async()=>{
    const ids=new Set(getActiveRetailSources().map(source=>source.id));
    for(let i=0;i<21;i++){
      const sources=huntSources(new Date(now+i*86400000).toISOString());
      expect(sources).toHaveLength(17);
      expect(sources.filter(id=>!ids.has(id))).toEqual([]);
    }
  });
});

it("keeps history-derived terms, provider messages and search URLs out of published coverage", () => {
  const report = {id:"ebay-purchase", candidateCount:4, catalogUrl:"https://www.ebay.com",
    preferredUrl:"https://api.ebay.com/?q=private", resolvedUrls:["private"], pageErrors:[{error:"private",httpStatus:429}],
    adapterStats:{browseApi:{laneReports:[{id:"album-4",query:"private"}],requestsMade:7,errors:["private"]}}};
  for (const safe of [publicHuntSource(report),redactSensitivePublicationData(report)]) {
    expect(JSON.stringify(safe)).not.toContain("private");
    expect(safe).toMatchObject({candidateCount:4,pageErrors:[{httpStatus:429}],adapterStats:{browseApi:{requestsMade:7}}});
  }
  expect(report.adapterStats.browseApi.laneReports[0].query).toBe("private");
});
