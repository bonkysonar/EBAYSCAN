import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { buildPersistentResearchQueue } from "../../scripts/lib/persistentResearchQueue.mjs";
import { recoveryPlan, recordBlockedTask, frozenSelection } from "../../scripts/lib/dailyRecovery.mjs";
import { isolatedExclusions } from "../../scripts/lib/dailyPartial.mjs";
import { importBrowserSoldResearch } from "../../scripts/lib/browserSoldResearch.mjs";
import { curateResearchForFind } from "../../scripts/lib/productResearchCuration.mjs";
import { mergeSoldCaptures } from "../../scripts/lib/soldCaptureQuality.mjs";
import { assertResearchReady, researchProgress } from "../../scripts/lib/retailWorkflowState.mjs";
import { rememberResearch } from "../../scripts/lib/researchMemory.mjs";

const now = new Date(), at = now.toISOString(), runId = "scan-test";
const date = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Los_Angeles"}).format(now);
const target = {id:"one", artist:"Say Anything", title:"Baseball: An Album By Sayanything Exclusive 2LP",
  sourceListingTitle:"Baseball: An Album By Sayanything Exclusive 2LP", retailEditionText:"Pink In Milky Clear 2LP",
  sourceId:"shop", sourceUrl:"https://shop.example/products/one", sourceCurrency:"USD",
  purchasePrice:10, condition:"new/sealed", requireFastTurn:true, identityStatus:"resolved",
  physicalFormatConfirmed:true, capturedAt:at, costs:{inboundShipping:0}, barcode:"036000291452"};
const other = {...target, id:"two", artist:"The Residents", title:"Demons Dance Alone: Double",
  sourceListingTitle:"The Residents - Demons Dance Alone: Double Vinyl Edition (LP)", retailEditionText:null};
const draft = {runId, phase:"scan", createdAt:at, researchFirstWindowDays:365, profitHunt:{},
  researchCandidates:[target], finds:[target], sourceReports:[]};
const session = {ownerThreadId:"worker",ownerToken:"fixture",workflowRunId:runId,phase:"research",lastVerifiedAt:at};
const stateFor = payload => ({runId, day:date, manifest:frozenSelection(payload), attempts:[{number:1,owner:"worker",
  startedAt:at,deadline:new Date(+now + 60000).toISOString()}]});
const row = {title:"Say Anything Baseball Exclusive Pink In Milky Clear 2LP Vinyl", totalSold:24,
  dateLastSold:date, avgSoldPrice:42, avgShipping:0, itemUrl:"https://www.ebay.com/itm/123456789012"};
const capture = (search, rows = [row]) => {
  const periodDays = Number(new URL(search.url).searchParams.get("dayRange"));
  const startDate = new Date(Date.parse(date) - periodDays*86400000).toISOString().slice(0,10);
  return {query:search.query, url:search.url, searchFor:search.searchFor, capturedAt:at,
    condition:"New", category:"Vinyl Records", complete:true, completePagination:true, periodDays,
    observedFilters:{tabName:"SOLD",categoryId:"176985",conditionId:"1000"},
    observedWindow:{startDate,endDate:date}, rows};
};
const captures = pages => ({captureMethod:"visible_browser", pages});
const queue = (pages=[], payload=draft, checkpoint={}) =>
  buildPersistentResearchQueue(payload,{now,captures:captures(pages),checkpoint});
const searches = queue().plan.entries[0].searches;
function block(plan, state, payload=draft, change={}, browser=session) {
  const {next} = recoveryPlan(plan,state);
  return recordBlockedTask(state,plan,payload,{owner:"worker",taskId:next.id,runId,observedAt:at,
    query:next.search.query,searchFor:next.search.searchFor,reason:"filters_unverified",recoveryAttempted:true,
    before:"disabled condition",action:"reapplied New and Vinyl",after:"only Used",...change},browser,"worker",+now);
}

describe("daily query recovery", () => {
  it("resumes prior verified filter failures at a shorter query including unpunctuated pressing colors",()=>{
    const payload = {...draft,researchCandidates:[{...target,title:"Baseball Pink Galaxy"}]};
    const {plan} = queue([],payload);
    const state = stateFor(payload);
    state.attempts[0].number = 2;
    state.blocks = [{id:plan.entries[0].taskId,attempt:1,policy:"daily-hunt-v1",reason:"filters_unverified",evidence:"b".repeat(64)}];
    expect(recoveryPlan(plan,state).next.search.query).toBe("Say Anything Baseball");
    state.blocks[0].reason = "query_mismatch";
    expect(recoveryPlan(plan,state).next.search.query).toContain("Pink Galaxy");
  });
  it("returns the next generated URL from the supervisor and resumes it from the private journal", {timeout:15000}, () => {
    const cwd = mkdtempSync(join(tmpdir(),"sold-supervisor-"));
    const reports = join(cwd,"exports","arbitrage-finds"), control = join(cwd,"exports","daily-retail-control");
    const save = (dir,name,data) => {
      const path = join(dir,name+".json");
      writeFileSync(path,JSON.stringify(data));
      return path;
    };
    try {
      mkdirSync(reports,{recursive:true});
      mkdirSync(control,{recursive:true});
      const {plan,checkpoint} = queue();
      const state = stateFor(draft);
      const journal = save(control,date,state);
      save(reports,"research-session",session);
      save(reports,"workflow-"+Number(now),{
        runId,dailyDealDate:date, draftPath:save(reports,"draft",draft),
        planPath:save(reports,"plan",plan),checkpointPath:save(reports,"checkpoint",checkpoint),
      });
      const manifest = JSON.parse(readFileSync(join(reports,"workflow-"+Number(now)+".json")));
      const sessionFile = save(reports,"research-session",{...session,contextPath:join(reports,"workflow-"+Number(now)+".json"),
        leaseExpiresAt:new Date(+now+60000).toISOString()});
      expect(manifest.runId).toBe(runId);
      const inbox = (packet,thread="worker")=>JSON.parse(execFileSync(process.execPath,
        [resolve("scripts/serveRetailObservationInbox.mjs"),"--save-research"],{cwd,windowsHide:true,stdio:"pipe",
          input:JSON.stringify(packet),env:{...process.env,CODEX_THREAD_ID:thread,RETAIL_RESEARCH_OWNER:session.ownerToken}}));
      const packet = {...capture(searches[0],[]),captureMethod:"visible_browser",condition:null,complete:false};
      expect(()=>inbox(packet,"other")).toThrow();
      expect(()=>inbox({...packet,query:"other search"})).toThrow();
      const saved = inbox(packet);
      expect(saved.saved[0].reasons).toContain("filters_unverified");
      expect(JSON.parse(readFileSync(join(reports,"research-revisions",saved.saved[0].hash+".json")))).toEqual(packet);
      expect(JSON.parse(readFileSync(sessionFile)).ownerThreadId).toBe("worker");
      const path = save(control,"diagnostic-test",{runId,taskId:plan.entries[0].taskId,owner:"worker",
        query:searches[0].query,observedAt:at,reason:"filters_unverified",recoveryAttempted:true,
        before:"disabled",action:"reapplied filters",after:"still disabled"});
      const actual = JSON.parse(execFileSync(process.execPath,[resolve("scripts/runDailyRetailSupervisor.mjs"),
        "block","--evidence="+path],{cwd,windowsHide:true,env:{...process.env,CODEX_THREAD_ID:"worker",
          RETAIL_WATCHDOG_ROOT:cwd,ARBITRAGE_UPLOAD_TOKEN:"",ARBITRAGE_UPLOAD_URL:""}}));
      expect(actual).toMatchObject({action:"research",next:{strategy:"simpler_search",search:searches[1]}});
      const resumed = JSON.parse(readFileSync(journal));
      expect(recoveryPlan(plan,resumed).next).toEqual(actual.next);
      expect(resumed.attempts).toEqual([expect.objectContaining({number:1,deadline:state.attempts[0].deadline})]);
      expect(resumed.proof).toBeUndefined();
      expect(resumed.alert).toBeUndefined();
    } finally { rmSync(cwd,{recursive:true,force:true}); }
  });
  it("keeps independent reviews moving, resumes the same bounded search and never upgrades shared failures", () => {
    const payload = {...draft,researchCandidates:[target,other]};
    const {plan} = queue([],payload);
    const state = stateFor(payload);
    expect(plan.summary.tasks).toBe(2);
    expect(plan.entries.map(task=>task.searches.map(s=>s.query))).toEqual([
      ["Say Anything Baseball An Album By Sayanything","Say Anything Baseball","Baseball","Say Anything"],
      ["The Residents Demons Dance Alone Double","The Residents Demons Dance Alone","Demons Dance Alone","The Residents"]]);
    expect(block(plan,state,payload).next.findIds).toEqual(["two"]);
    expect(block(plan,state,payload).next).toMatchObject({id:plan.entries[0].taskId,strategy:"simpler_search",
      search:{query:"Say Anything Baseball"}});
    expect(state.blocks).toBeUndefined();
    expect(isolatedExclusions(state,payload,plan,+now)).toEqual([]);
    expect(()=>block(plan,state,payload,{query:searches[0].query})).toThrow();
    expect(()=>block(plan,state,payload,{}, {...session,blockerCode:"seller_authentication"})).toThrow();
    expect(()=>block(plan,state,payload,{owner:"other"})).toThrow();
    expect(()=>block(plan,state,payload,{observedAt:"2020-01-01"})).toThrow();
    expect(block(plan,state,payload).next.search.query).toBe("Baseball");
    state.attempts.push({...state.attempts[0],number:2});
    expect(recoveryPlan(plan,JSON.parse(JSON.stringify(state))).next.search.query).toBe("Baseball");
    expect(block(plan,state,payload).next.search.query).toBe("Say Anything");
    for (let i=0;i<4;i++) block(plan,state,payload);
    expect(recoveryPlan(plan,state)).toMatchObject({next:null,blocked:2});
    expect(state.blocks).toHaveLength(2);
    expect(JSON.stringify(state.searchRepairs)).not.toContain("Baseball");
    expect(isolatedExclusions(state,payload,plan,+now)).toEqual([]);
  });
  it("preserves access backoff and treats pagination or identity defects as repairs, not new keywords", () => {
    const bad = {...capture(searches[0],[]),status:"failed",complete:false,condition:null,failureReason:"filters_unverified"};
    const {plan} = queue([bad]);
    expect(plan.entries[0].status).toBe("repair");
    expect(block(plan,stateFor(draft),draft,{reason:"duplicate_listings"}).next).toBeNull();
    expect(block(plan,stateFor(draft)).next.search.index).toBe(1);
    expect(queue([{...bad,error:"access denied"}]).plan.retryLater).toHaveLength(1);
    expect(queue([{...bad,failureReason:"filters_unverified: HTTP 429"}]).plan.retryLater).toHaveLength(1);
    expect(queue([],{...draft,profitHunt:null}).plan.entries[0].searches).toBeUndefined();
    const single = {...target,title:"First b/w Second"};
    const required = queue([],{...draft,researchCandidates:[single]}).plan.entries;
    expect(required).toHaveLength(2);
    expect(required.every(task=>!task.searches)).toBe(true);
  });
  it("deduplicates redundant artist credits and never uses an unknown artist as a fallback", () => {
    const choices = find => queue([],{...draft,researchCandidates:[find]}).plan.entries[0]?.searches;
    expect(choices({...target,title:"Say Anything - Baseball: An Album By Sayanything Exclusive 2LP"})
      .map(search=>search.query)).toEqual(searches.map(search=>search.query));
    expect(choices({...target,artist:"Unknown Artist",identityStatus:"unresolved"})).toBeUndefined();
  });
  it("retains the actual query and counts only one exact table in each of the three windows", () => {
    const base = capture(searches[0],[]);
    const broad = {...capture(searches[2],[{...row,totalSold:150,avgSoldPrice:90}]),
      capturedAt:new Date(+now+1000).toISOString()};
    const annual = capture(searches[1]);
    const first = queue([base,broad,annual]);
    expect(first.plan.entries.map(e=>e.periodDays)).toEqual([90,30]);
    expect(first.plan.completed[0]).toMatchObject({acceptedAt:at,capturedQuery:annual.query});
    const recent = first.plan.entries.map(task=>capture(task.searches.at(-1),[{...row,totalSold:task.periodDays===90?13:5}]));
    const next = queue(recent,draft,first.checkpoint);
    expect(next.plan.summary).toMatchObject({tasks:3,reused:3,scheduled:0});
    expect(recoveryPlan(next.plan,stateFor(draft)).next).toBeNull();
    expect(researchProgress(draft,next.checkpoint,now)).toMatchObject({completed:1,validated:1});
    expect(curateResearchForFind(target,next.checkpoint,now)).toMatchObject({sales365Days:24,sales90Days:13,sales30Days:5,
      annualListingBenchmark:{listingUnits:24,averageSoldPrice:42}});
    expect(next.checkpoint.entries[0].runs).toContainEqual(expect.objectContaining({query:annual.query,
      url:annual.url,capturedQuery:annual.query,searchFor:annual.searchFor}));
    expect(queue([capture(searches[0]),broad]).plan.completed[0].targets[0].evidence.units365Days).toBe(24);
    expect(queue([capture(searches[1],[{...row,totalSold:19}])]).plan.entries).toHaveLength(0);
    expect(queue([capture(searches[1],[{...row,avgSoldPrice:15}])]).plan.entries).toHaveLength(0);
  });
  it("accepts a confirmed double LP with the same barcode and rejects a generic artist-only result", () => {
    const payload = {...draft,researchCandidates:[other]};
    const search = queue([],payload).plan.entries[0].searches.at(-1);
    const title = "The Residents Demons Dance Alone Vinyl 2LP";
    const sale = extra => curateResearchForFind(other,queue([capture(search,[{...row,title:title+extra}])],payload).checkpoint,now);
    expect(sale("")).toMatchObject({status:"no_rows",averageSoldPrice:null});
    expect(sale(" "+target.barcode)).toMatchObject({status:"validated",sales365Days:24});
    expect(sale(" 4006381333931").status).toBe("no_rows");
    const proof = {captureMethod:"visible_browser",capturedAt:at,url:row.itemUrl,listingTitle:title,
      visibleText:title+" UPC "+target.barcode,editionText:"UPC "+target.barcode};
    const checked = patch => queue([capture(search,[{...row,title,itemIdentityEvidence:{...proof,...patch}}])],payload);
    expect(checked({}).plan.entries.map(task=>task.periodDays)).toEqual([90,30]);
    expect(checked({url:"https://www.ebay.com/itm/123456789013"}).plan.entries).toEqual([]);
    expect(checked({capturedAt:new Date(+now-7*3600000).toISOString()}).plan.entries).toEqual([]);
  });
  it.each(["Another Artist Baseball Exclusive Pink In Milky Clear 2LP Vinyl",
    "Say Anything Something Else Pink In Milky Clear 2LP Vinyl","Say Anything Baseball Live Pink In Milky Clear 2LP Vinyl",
    "Say Anything Baseball Vinyl 2LP","Say Anything Baseball Pink Clear Vinyl LP",
    "Say Anything Baseball Blue Clear 2LP Vinyl",row.title+" 4006381333931",row.title+" CD",row.title+" damaged",
    row.title+" lot of 2",row.title+" signed",row.title+" remastered"])("rejects a broader false positive %s",title=>{
    const result=queue([capture(searches.at(-1),[{...row,title}])]);
    expect(curateResearchForFind(target,result.checkpoint,now)).toMatchObject({status:"no_rows",rows:[],annualListingBenchmark:null});
    expect(result.plan.editionReviews).toHaveLength(1);
    expect(result.plan.sourcing).toHaveLength(0);
  });
  it("does not turn a different true subtitle into the target release or repeat a successful fallback", () => {
    const find = {...target, title:"Baseball: The Final Season",sourceListingTitle:"Baseball: The Final Season Exclusive 2LP"};
    const payload = {...draft,researchCandidates:[find]};
    const query = queue([],payload).plan.entries[0].searches[1];
    const result = queue([capture(query,[{...row,title:row.title+" "+target.barcode}])],payload);
    expect(result.plan.completed[0].targets[0].evidence.exactPrice).toBeNull();
    const recovered = queue([capture(searches[0],[]),capture(searches[1],[{...row,totalSold:5}])]);
    expect(recoveryPlan(recovered.plan,stateFor(draft)).next).toBeNull();
    expect(researchProgress(draft,recovered.checkpoint,now)).toMatchObject({validated:1,coverage:"complete"});
  });
  it("isolates bindings by offer, run, date window and pressing and rejects unsafe captures", () => {
    const page = capture(searches[1]);
    for(const change of [{searchFor:undefined},{searchFor:"x"},{query:"Baseball"},{url:searches[2].url},
      {completePagination:false},{observedFilters:undefined},{condition:"Used"},{periodDays:90},
      {url:page.url.replace("SOLD","ACTIVE")},{url:page.url.replace("EBAY-US","EBAY-GB")},
      {url:page.url.replace("dayRange=365","dayRange=30")},{category:"Clothing"},{observedWindow:null},
      {rows:[row,row]},{capturedAt:new Date(+now-21600000).toISOString()}]) {
      const result = queue([{...page,...change}]);
      expect(result.plan.summary.reused,JSON.stringify(change)).toBe(0);
      expect(result.checkpoint.entries).toHaveLength(0);
    }
    for(const payload of [{...draft,runId:"scan-other"},{...draft,profitHunt:null},
      {...draft,researchCandidates:[{...target,id:"other"}]},
      {...draft,researchCandidates:[{...target,retailEditionText:"Blue"}]}])
      expect(importBrowserSoldResearch(payload,captures([page]),{},now).entries).toEqual([]);
    const conflict = {...page,rows:[{...row,totalSold:100}]};
    expect(queue([conflict],draft,queue([page]).checkpoint).plan.summary.reused).toBe(0);
    expect(mergeSoldCaptures([page],[{...page,searchFor:"other"}],now)).toHaveLength(2);
  });
  it("retains a verified empty result with limited coverage after all broader searches fail, through local curation", () => {
    const empty=capture(searches[0],[]);
    const {plan,checkpoint}=queue([empty]);
    const state=stateFor(draft);
    for (const search of searches.slice(1)) {
      expect(recoveryPlan(plan,state).next).toMatchObject({optional:true,search});
      block(plan,state);
    }
    for (const search of searches.slice(1)) {
      expect(recoveryPlan(plan,state).next).toMatchObject({strategy:"fresh_tab_recheck",search});
      block(plan,state);
    }
    expect(recoveryPlan(plan,state)).toMatchObject({next:null,blocked:0});
    expect(state.blocks).toBeUndefined();
    const failures=searches.slice(1).map(s=>({...capture(s,[]),status:"failed",condition:null,complete:false}));
    const rebuilt=queue(failures,draft,checkpoint);
    expect(recoveryPlan(rebuilt.plan,state).next).toBeNull();
    expect(rebuilt.plan.completed[0]).toMatchObject({limitedCoverage:true,acceptedAt:at});
    const progress=researchProgress(draft,rebuilt.checkpoint,now);
    expect(progress).toMatchObject({complete:true,coverage:"partial",limitedCoverage:1,noRows:1,validated:0});
    expect(()=>assertResearchReady(progress,rebuilt.plan.summary)).not.toThrow();
    expect(curateResearchForFind(target,rebuilt.checkpoint,now)).toMatchObject({limitedSearchWindows:[365],
      status:"no_rows",totalSoldCount:null,annualListingBenchmark:null,sales365Days:null});
    const cwd=mkdtempSync(join(tmpdir(),"limited-sold-"));
    try {
      writeFileSync(join(cwd,"scan.json"),JSON.stringify(draft));
      writeFileSync(join(cwd,"research.json"),JSON.stringify(rebuilt.checkpoint));
      execFileSync(process.execPath,[resolve("scripts/curateRetailArbitrageRun.mjs"),"scan.json","research.json"],
        {cwd,windowsHide:true,env:{...process.env,RETAIL_SOLD_INDEX_PATH:"no-history"}});
      const report=JSON.parse(readFileSync(join(cwd,"exports/arbitrage-finds/retail-arbitrage-final-scan-test.json")));
      expect(report.researchCoverage).toMatchObject({status:"partial",limitedCoverage:1,reason:expect.stringContaining("unknown")});
      expect(report.finds[0]).toMatchObject({limitedSearchWindows:[365],totalSoldCount:null,oneSellerSoldCount:null,
        averageSoldPrice:null,soldEvidence:{unitsSold365Days:null,unitsSold1095Days:null},ebayResearchSearchComplete:true});
      expect(report.finds[0].decision).not.toBe("BUY");
      expect(rememberResearch(report.finds)).toEqual({});
    } finally { rmSync(cwd,{recursive:true,force:true}); }
  });
});
