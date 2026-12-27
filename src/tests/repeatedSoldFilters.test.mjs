import { afterEach, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { digest, frozenSelection, policy } from "../../scripts/lib/dailyRecovery.mjs";
import { assertPartialFinal, isolatedExclusions } from "../../scripts/lib/dailyPartial.mjs";

const day = "2026-12-16", runId = "scan-example";
const time = s => new Date(Date.parse(day+"T14:00:00Z") + s*1000).toISOString();
const now = Date.parse(time(150));
const roots = [];
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir,{recursive:true,force:true}); });
const save = (path, data) => writeFileSync(path, JSON.stringify(data));

function fixture(edit = () => {}) {
  const root = mkdtempSync(join(tmpdir(), "sold-filters-"));
  roots.push(root);
  const reports = join(root,"arbitrage-finds"), cycles = join(root,"daily-retail-control");
  mkdirSync(cycles);
  mkdirSync(join(reports,"research-revisions"),{recursive:true});
  const ids = ["first","second","third"];
  const draft = {runId, createdAt:time(0), phase:"scan", profitHunt:{}, researchFirstWindowDays:365,
    sourceReports:[], researchCandidates:ids.map(id=>({id,artist:"Group",title:id,sourceId:"shop",requireFastTurn:true}))};
  const state = {runId, day, manifest:frozenSelection(draft), blocks:[],
    attempts:[0,100].map((s,i)=>({number:i+1, owner:"worker-"+i, startedAt:time(s), deadline:time(s+90),
      stage:"research", probes:{marketplace:true}, endedAt:time(s+40), failure:"capture_incomplete"}))};
  const entries = ids.map(id=>({findIds:[id],query:id,taskId:digest(id),periodDays:365}));
  const plan = {runId,summary:{offers:3,tasks:3,retryLater:2},editionReviews:[],entries:[],
    retryLater:entries.slice(0,2).map(e=>({...e,status:"repair",reasonCodes:["filters_unverified"]})),
    completed:[{...entries[2],acceptedAt:time(30)}]};
  const page = (query,s) => ({query,periodDays:365,capturedAt:time(s),captureMethod:"visible_browser",
    url:"https://www.ebay.com/sh/research?categoryId=176985&conditionId=1000&tabName=SOLD&keywords="+query,
    category:"Vinyl Records",complete:false,status:"failed",observedControls:"Empty. Condition filter disabled",
    observedWindow:{startDate:"2025-12-16",endDate:day},rows:[]});
  const good = {...page("third",30),status:"complete",condition:"New",complete:true,completePagination:true,
    observedControls:"New",rows:[{title:"Example",itemUrl:"https://www.ebay.com/itm/123456789012",
      totalSold:3,avgSoldPrice:18,dateLastSold:"2026-12-09"}]};
  const rev = p => { const hash=digest(p); save(join(reports,"research-revisions",hash+".json"),p); return hash; };
  for (const [i,e] of plan.retryLater.entries()) {
    for (const [j,a] of state.attempts.entries()) {
      const s = 100*j + 5 + 10*i;
      const before = page(e.query,s), after = page(e.query,s+2);
      edit({before,after,i,j});
      const diagnostic = {runId,owner:a.owner,taskId:e.taskId,query:e.query,observedAt:time(s+3),
        reason:"filters_unverified",recoveryAttempted:true,beforeHash:rev(before),afterHash:rev(after)};
      save(join(cycles,"diagnostic-"+i+"-"+j+".json"),diagnostic);
      state.blocks.push({attempt:a.number,id:e.taskId,offers:[state.manifest.selection[i]],isolated:false,policy,
        evidence:digest(diagnostic),reason:diagnostic.reason,observedAt:diagnostic.observedAt});
    }
  }
  const settle = () => {
    save(join(reports,"browser-product-research.json"), {pages:[good]});
    return isolatedExclusions(state,draft,plan,now,reports);
  };
  return {state,draft,plan,reports,good,settle};
}

it("replays independent controls at publication without upgrading failed captures or changing scope",()=>{
  const {state,draft,plan,reports,settle}=fixture();
  const exclusions=settle();
  expect(exclusions.map(e=>e.slot)).toEqual([1,2]);
  expect(exclusions.every(e=>!e.evidenceVerified && e.outcome==="excluded_unpriceable")).toBe(true);
  expect(state.blocks.every(b=>!b.isolated)).toBe(true);
  const context = {draftPath:join(reports,"draft.json"),planPath:join(reports,"plan.json")};
  save(join(reports,"before-skip-"+runId+"-2.json"),{draft,plan,exclusions});
  save(context.planPath,{completed:plan.completed});
  draft.researchExclusions=exclusions;
  const final={runId,finds:draft.researchCandidates.slice(2),researchExclusions:exclusions,
    researchProgress:{selected:3,planned:1,validated:0,completed:1,noRows:1,excluded:2,complete:true},
    researchQueue:{offers:1,distinctQueries:1,excluded:2,tasks:1,reused:1}};
  const check=()=>assertPartialFinal(state,draft,final,now,context);
  expect(check).not.toThrow();
  save(context.planPath,{completed:[]});
  expect(check).toThrow(/evidence/);
  save(context.planPath,{completed:plan.completed});
  state.blocks[0].evidence="0".repeat(64);
  expect(check).toThrow(/evidence/);
});

it("rejects shared service failures, missing proof, old or unusable controls and ambiguous tasks",()=>{
  for(const change of [
    f=>f.state.blocks.pop(), f=>{f.state.attempts[1].failure="browser_disconnected";},
    f=>{f.state.attempts[0].probes.marketplace=false;}, f=>{f.state.blocks[2].offers=["other"];},
    f=>{f.good.rows=[];}, f=>{f.good.condition="Used";}, f=>{f.good.completePagination=false;},
    f=>{f.good.capturedAt=f.plan.completed[0].acceptedAt=time(2);},
    f=>{f.good.capturedAt=f.plan.completed[0].acceptedAt=time(-24000);},
    f=>{f.plan.retryLater[0].periodDays=90;}, f=>{f.plan.retryLater[0].findIds.push("other");}
  ]) {
    const f=fixture();change(f);expect(f.settle()).toEqual([]);
  }
  for(const change of [
    p=>{p.before.observedControls="empty but enabled";},p=>{p.after.query="wrong";},
    p=>{p.after.url=p.after.url.replace("SOLD","ACTIVE");},p=>{p.before.condition="Used";},
    p=>{p.after.rows=[{}];},p=>{p.before.observedWindow.endDate="2026-12-15";}
  ]) expect(fixture(p=>{if(!p.i && p.j) change(p);}).settle()).toEqual([]);
});
