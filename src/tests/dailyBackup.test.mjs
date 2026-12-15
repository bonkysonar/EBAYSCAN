import { it, expect, describe } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chooseBackup, installBackup, assertBackupFinal, checkBackupSelection } from "../../scripts/lib/dailyBackup.mjs";
import { frozenSelection, recordBlockedTask } from "../../scripts/lib/dailyRecovery.mjs";
import { previousOfferCheck } from "../../scripts/lib/retailHuntHistory.mjs";
import { dailyHealth } from "../lib/arbitrage/dailyHealth.mjs";

const at = "2026-12-16T13:30:00.000Z", now = Date.parse(at)+60000, runId = "scan-test";
const row = (title, id) => ({ id, artist:"Example Ensemble", title, sourceId:"retailer",
  sourceUrl:"https://store.example/products/"+id, sourceListingTitle:"Example Ensemble "+title+" Vinyl LP",
  purchasePrice:12, sourceCountry:"US", sourceCurrency:"USD", condition:"new/sealed",
  identityStatus:"resolved", physicalFormatConfirmed:true, available:true, capturedAt:at,
  requireFastTurn:true, requiresRetailVerification:true });
function setup() {
  const rows = ["South Side","East Coast","North Wind","West End","Back Street"].map((title,i) => row(title,"album"+i));
  const draft = { runId, phase:"scan", profitHunt:{}, researchFirstWindowDays:365, createdAt:at,
    sourceReports:[{id:"retailer"}], researchCandidates:rows.slice(0,3), finds:rows.slice(0,3),
    discoveryCandidates:rows, shadowReserves:["album3","album4"] };
  const state = { day:"2026-12-16",runId,manifest:frozenSelection(draft),attempts:[{
    owner:"worker",number:1,startedAt:at,deadline:new Date(now+600000).toISOString() }] };
  const plan = {runId,entries:[{taskId:"missing",periodDays:365,findIds:["album1"]}],editionReviews:[],
    completed:["album0","album2"].map(id=>({findIds:[id],periodDays:365,acceptedAt:at})),summary:{tasks:3,offers:3}};
  const session = {ownerThreadId:"worker",ownerToken:"fixture",workflowRunId:runId,phase:"research",lastVerifiedAt:at};
  recordBlockedTask(state,plan,draft,{owner:"worker",taskId:"missing",runId,observedAt:at,
    recoveryAttempted:true,before:"New unavailable",after:"Only Used visible",action:"reopened controls",
    scope:"single_offer",serviceHealthy:true,reason:"filters_unverified"},session,"worker",now);
  return {state,draft,plan};
}
const read = path => JSON.parse(readFileSync(path,"utf8"));
describe("one approved reserve per daily acquisition",()=>{
  it("requires an observed isolated problem and two independent fresh completions",()=>{
    const {state,draft,plan}=setup();
    expect(chooseBackup(state,draft,plan,now)).toMatchObject({slot:2,rank:0,reason:"filters_unverified"});
    for(const change of [{editionReviews:[{}]},{retryLater:[{}]},{completed:plan.completed.slice(0,1)},
      {entries:[{taskId:"missing",findIds:["album1","album2"]}]},
      {completed:plan.completed.map(task=>({...task,acceptedAt:"2026-12-16T06:00:00Z"}))}])
      expect(chooseBackup(state,draft,{...plan,...change},now)).toBeNull();
    for(const change of [{proof:{}},{alert:{}},{substitution:{}},{blocks:[]},{day:"2026-12-15"}])
      expect(chooseBackup({...state,...change},draft,plan,now)).toBeNull();
    for(const change of [{isolated:false},{reason:"seller_authentication"},{reason:"edition_unresolved"},
      {reason:"browser_disconnected"},{attempt:2},{offers:[]}])
      expect(chooseBackup({...state,blocks:[{...state.blocks[0],...change}]},draft,plan,now)).toBeNull();
    expect(chooseBackup(state,draft,plan,now+86400000)).toBeNull();
    expect(chooseBackup(state,{...draft,researchExclusions:[{}]},plan,now)).toBeNull();
    expect(chooseBackup(state,{...draft,runId:"wrong"},plan,now)).toBeNull();
  });
  it("rejects a changed snapshot and never reuses another copy of a blocked album",()=>{
    const {state,draft,plan}=setup();
    draft.discoveryCandidates[3].title = draft.researchCandidates[1].title;
    expect(()=>chooseBackup(state,draft,plan,now)).toThrow(/conflict/);
    state.manifest=frozenSelection(draft);
    expect(chooseBackup(state,draft,plan,now).rank).toBe(1);
    draft.discoveryCandidates[4].available=false;
    state.manifest=frozenSelection(draft);
    expect(chooseBackup(state,draft,plan,now)).toBeNull();
  });
  it("passes over a reserve outside the allowed vinyl category",()=>{
    const {state,draft,plan}=setup();
    draft.discoveryCandidates[3].crossListedMusic=true;
    state.manifest=frozenSelection(draft);
    expect(chooseBackup(state,draft,plan,now)).toMatchObject({rank:1});
    draft.discoveryCandidates[4].crossListedMusic=true;
    state.manifest=frozenSelection(draft);
    expect(chooseBackup(state,draft,plan,now)).toBeNull();
  });
  it("restores the same backup after interruption, preserves evidence and never publishes the blocked offer",()=>{
    const {state,draft,plan}=setup();
    const dir=mkdtempSync(join(tmpdir(),"daily-backup-"));
    try {
      const context={runId,draftPath:join(dir,"draft.json"),checkpointPath:join(dir,"checkpoint.json"),planPath:join(dir,"plan.json")};
      writeFileSync(context.draftPath,JSON.stringify(draft));
      writeFileSync(context.planPath,JSON.stringify(plan));
      writeFileSync(context.checkpointPath,JSON.stringify({runId,entries:draft.finds.map(row=>({findId:row.id,runs:[]}))}));
      state.substitution=chooseBackup(state,draft,plan,now);
      installBackup(state,context);
      installBackup(state,context);
      const active = read(context.draftPath);
      Object.assign(active.researchCandidates[1],{
        releaseIdentityVersion:2,releaseIdentityCheckedAt:at,releaseIdentityStatus:"unknown",
        activeEvidence:{status:"no_results"},ebayActiveSearchUpdatedAt:at,activeListingCount:0,
      });
      expect(()=>checkBackupSelection(state,active)).not.toThrow();
      for (const patch of [{purchasePrice:1},{barcode:"other"},{available:false},{requireFastTurn:false},
        {sourceUrl:"https://other.example"},{sourceRemainingQuantity:300},{retailEditionText:"other"}]) {
        const changed=structuredClone(active);
        Object.assign(changed.researchCandidates[1],patch);
        expect(()=>checkBackupSelection(state,changed)).toThrow(/conflict/);
      }
      expect(active.researchCandidates.map(r=>r.id)).toEqual(["album0","album3","album2"]);
      expect(active.backupResearch).toMatchObject({slot:2,outcome:"blocked_unpriced",label:"Example Ensemble — East Coast"});
      expect(read(context.checkpointPath).entries.map(e=>e.findId)).toEqual(["album0","album2"]);
      expect(read(join(dir,"original-cohort-2026-12-16.json")).draft).toEqual(draft);
      expect(previousOfferCheck([active],at)(draft.finds[1])).toBe(true);
      expect(chooseBackup(state,active,plan,now)).toBeNull();
      const final={runId,backupResearch:active.backupResearch,finds:active.finds,
        researchProgress:{planned:3,completed:3,complete:true,noRows:1,validated:2},
        researchQueue:{offers:3,distinctQueries:3,tasks:3,reused:3}};
      expect(()=>assertBackupFinal(state,active,final)).not.toThrow();
      for(const change of [{finds:draft.finds},{researchExclusions:[{}]},{researchQueue:{...final.researchQueue,repair:1}},
        {backupResearch:undefined},{finds:active.finds.map(row=>({...row,decision:"BUY"}))}])
        expect(()=>assertBackupFinal(state,active,{...final,...change})).toThrow();
      expect(()=>checkBackupSelection(state,{...active,replacedOfferId:"other"})).toThrow(/conflict/);
      expect(()=>checkBackupSelection(state,{...active,backupResearch:{...active.backupResearch,label:"other"}})).toThrow(/conflict/);
      active.researchCandidates[1].title="Changed";
      expect(()=>checkBackupSelection(state,active)).toThrow(/conflict/);
      active.researchCandidates[1]=draft.discoveryCandidates[4];
      expect(()=>checkBackupSelection(state,active)).toThrow(/conflict/);
    } finally {rmSync(dir,{recursive:true,force:true});}
  });
  it("shows a blocked slot while pending and requires a matching replacement receipt to count a report",()=>{
    const proof={runId,inputHash:"a".repeat(64),payloadHash:"b".repeat(64),publishedAt:at};
    const attempt={runId,proof,startedAt:at,updatedAt:at,backupSlot:2,status:"partial",
      researchProgress:{complete:true,planned:3,completed:3,validated:2,noRows:1},
      researchQueue:{offers:3,distinctQueries:3,tasks:4,reused:4}};
    const report={...attempt,createdAt:at,publication:proof};
    expect(dailyHealth(attempt,null,now)).toMatchObject({backupSlot:2,verified:false});
    expect(dailyHealth(attempt,report,now).verified).toBe(false);
    const backupResearch={slot:2,outcome:"blocked_unpriced",label:"Example Ensemble — East Coast"};
    expect(dailyHealth(attempt,{...report,backupResearch},now)).toMatchObject({verified:true,backupSlot:2,blockedLabel:backupResearch.label});
    expect(dailyHealth(attempt,{...report,backupResearch:{...backupResearch,slot:3}},now).verified).toBe(false);
  });
});
