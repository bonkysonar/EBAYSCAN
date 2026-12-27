import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { ATTEMPT_MS, adoptSuccessor, expiredAcquisition, matchesAttempt, claimAttempt, failAttempt, newCycle, recordPublication } from "../../scripts/lib/dailyRetailSupervisor.mjs";
import { hashJson, redactSensitivePublicationData } from "../../scripts/lib/retailPublicationIdentity.mjs";
import { publishDailyFinal } from "../../scripts/lib/verifiedRetailPublication.mjs";
import { repairRetailCheckpoint } from "../../scripts/lib/repairRetailCheckpoint.mjs";

const now = Date.parse("2026-12-01T14:00:00Z"), time = new Date(now).toISOString();
const final = { runId: "scan-fixture", createdAt: time, phase: "final", publicationStatus: "final", schemaVersion: 2,
  publicationMode: "source_updates", researchFirstWindowDays: 365, finds: [], saleObservations: [],
  researchProgress: { selected: 3, completed: 3, planned: 3, complete: true, excluded: 0 }, researchQueue: { pending: 0 },
  summary: { shippingDestinationPostalCode: "12345" } };
const context = { runId: final.runId, validatedAt: time };
const proof = { runId: final.runId, inputHash: hashJson(redactSensitivePublicationData(final)), payloadHash: "1".repeat(64), publishedAt: time };
const hosted = { runId: final.runId, publication: proof };
const ack = { runId: final.runId, payloadHash: proof.payloadHash, status: "published" };

describe("hosted daily publication", () => {
  it("requires exact hosted content even after a successful response", async () => {
    const send = vi.fn(async () => ack);
    await expect(publishDailyFinal(context, final, { now, read: async () => null, send })).rejects.toThrow("not confirmed");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].summary).toEqual({});
    await expect(publishDailyFinal(context, final, { now, read: async () => ({ ...hosted, publication: { ...proof, inputHash: "2".repeat(64) } }), send })).rejects.toThrow("conflict");
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("recovers a committed POST with a lost reply and skips the write on the next invocation", async () => {
    let stored = null;
    const read = async () => stored;
    const send = vi.fn(async () => { stored = hosted; throw Error("connection reset"); });
    expect(await publishDailyFinal(context, final, { now, read, send })).toEqual(proof);
    expect(await publishDailyFinal(context, final, { now, read, send })).toEqual(proof);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("keeps missing research, stale evidence, all-excluded cohorts and newer publications out", async () => {
    const send = vi.fn();
    const options = { now, read: async () => null, send };
    await expect(publishDailyFinal(context, { ...final, researchQueue: { repair: 1 } }, options)).rejects.toThrow("incomplete");
    await expect(publishDailyFinal(context, { ...final, createdAt: new Date(now - 6 * 3600000).toISOString() }, options)).rejects.toThrow("expired");
    await expect(publishDailyFinal(context, { ...final, researchProgress: { ...final.researchProgress, excluded: 3 } }, options)).rejects.toThrow("No selected");
    await expect(publishDailyFinal(context, final, { ...options, read: async () => ({ runId: "newer", createdAt: time }) })).rejects.toThrow("newer");
    expect(send).not.toHaveBeenCalled();
  });
});
describe("continuous daily repair", () => {
  it("repairs a torn checkpoint from exact observed searches and preserves the damaged bytes", () => {
    const dir = mkdtempSync(join(tmpdir(), "vinyl-checkpoint-"));
    try {
      const ctx = { runId: "scan-test", draftPath: join(dir,"draft.json"), checkpointPath: join(dir,"research-checkpoint-scan-test.json") };
      writeFileSync(ctx.draftPath, JSON.stringify({runId:ctx.runId,phase:"scan",finds:[{
        id:"album",artist:"Sample Artist",title:"Example Album",purchasePrice:10,sourceId:"store",sourceUrl:"https://store.example/item"}]}));
      writeFileSync(ctx.checkpointPath, '{"runId":');
      writeFileSync(join(dir,"browser-product-research.json"), JSON.stringify({captureMethod:"visible_browser",pages:[{
        query:"Sample Artist Example Album",url:"https://www.ebay.com/sh/research?keywords=Sample+Artist+Example+Album&conditionId=1000&categoryId=176985&tabName=SOLD&dayRange=365",
        observedWindow:{startDate:"2025-12-01",endDate:"2026-12-01"},capturedAt:time,condition:"New",category:"Vinyl Records",
        complete:true,completePagination:true,periodDays:365,rows:[]}]}));
      expect(repairRetailCheckpoint(ctx,new Date(now))).toMatchObject({restoredOffers:1});
      expect(JSON.parse(readFileSync(ctx.checkpointPath)).entries[0].runs[0].rows).toEqual([]);
      expect(readFileSync(join(dir,readdirSync(dir).find(name=>name.endsWith(".bak"))),"utf8")).toBe('{"runId":');
      expect(repairRetailCheckpoint(ctx,new Date(now))).toBeNull();
      writeFileSync(ctx.checkpointPath, JSON.stringify({runId:"other",entries:[]}));
      expect(()=>repairRetailCheckpoint(ctx,new Date(now))).toThrow("Foreign");
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });
  it("counts a crashed worker once, fences overlapping owners and continues past three attempts", () => {
    const state = newCycle("2026-12-01");
    expect(claimAttempt(state, "first", now).attempt).toBe(1);
    expect(claimAttempt(state, "first", now + 10).attempt).toBe(1);
    expect(claimAttempt(state, "second", now + 10).action).toBe("busy");
    expect(claimAttempt(state, "second", now + ATTEMPT_MS).attempt).toBe(2);
    expect(state.attempts[0].failure).toBe("worker_deadline");
    failAttempt(state, "first", "wrong_owner", now);
    expect(state.attempts[1].endedAt).toBeUndefined();
    failAttempt(state, "second", "capture_incomplete", now + ATTEMPT_MS);
    expect(claimAttempt(state, "second", now + ATTEMPT_MS).action).toBe("await_repair");
    claimAttempt(state, "third", now + ATTEMPT_MS);
    expect(claimAttempt(state, "fourth", now + 2 * ATTEMPT_MS)).toEqual({action:"work",attempt:4});
    expect(state.attempts).toHaveLength(4);
    expect(state.alert).toBeNull();
    expect(state.repair.status).toBe("running");
    const last = state.attempts.at(-1);
    expect(matchesAttempt({startedAt:last.startedAt,attempt:3},last)).toBe(true);
    expect(matchesAttempt({startedAt:time,attempt:3},last)).toBe(false);
    failAttempt(state,"fourth","transport_outage",now + 2 * ATTEMPT_MS);
    expect(state.repair.status).toBe("pending");
    claimAttempt(state,"fifth",now + 3 * ATTEMPT_MS);
    recordPublication(state, proof, now + 3 * ATTEMPT_MS);
    expect(state.repair.status).toBe("verified");
    expect(claimAttempt(state, "owner", now).action).toBe("published");
  });
  it("keeps a private diagnostic directive through repeated failures and resets it when the cause changes",()=>{
    const state=newCycle("2026-12-01");
    for (const owner of ["one","two"]) {
      claimAttempt(state,owner,now);
      failAttempt(state,owner,"transport_outage",now);
    }
    expect(state.repair.plan).toMatchObject({next:"probe_after_backoff",repeats:2,diagnoseBeforeRetry:true});
    claimAttempt(state,"three",now);
    expect(state.repair.plan.diagnoseBeforeRetry).toBe(true);
    state.attempts.at(-1).stage="publication";
    failAttempt(state,"three","hosted_readback",now);
    expect(state.repair.plan).toMatchObject({next:"reconcile_readback",repeats:1,diagnoseBeforeRetry:false});
  });
  it("retries only the approved class of rejected inbox saves under a different owner", () => {
    for (const [stage,operation,action] of [["research","local_inbox","work"],["publication","local_inbox","approval_required"],
        ["research",undefined,"approval_required"],["research","credentials","approval_required"]]) {
      const state = newCycle("2026-12-01");
      claimAttempt(state,"one",now);
      state.attempts[0].stage = stage;
      failAttempt(state,"one","approval_denied",now,operation);
      expect(claimAttempt(state,"one",now).action).not.toBe("work");
      expect(claimAttempt(state,"two",now+ATTEMPT_MS).action).toBe(action);
      expect(state.attempts[0].failure).toBe("approval_denied");
    }
  });
  it("replaces only expired days with a durable exact successor and preserves attempt history",()=>{
    const prior = {day:"2026-12-01",dailyDealDate:"2026-12-01",localOnly:true,runId:"old"};
    const draft = {runId:"old",createdAt:time,phase:"scan",profitHunt:{}};
    const expiry = now + 6*3600000;
    expect(expiredAcquisition(prior,draft,expiry-1)).toBe(false);
    expect(expiredAcquisition(prior,draft,expiry)).toBe(true);
    expect(expiredAcquisition({...prior,publishedAt:time},draft,expiry)).toBe(false);
    const state = {...newCycle(prior.day),renewing:"old",manifest:{runId:"old"},blocks:[{id:1}]};
    claimAttempt(state,"one",now);
    const next = {...prior,runId:"new"};
    const replacement = {...draft,runId:"new",researchBacklog:{supersededRunIds:["old"]}};
    expect(()=>adoptSuccessor(state,prior,next,replacement)).toThrow();
    prior.supersededByRunId = next.runId;
    expect(()=>adoptSuccessor({...state,proof},prior,next,replacement)).toThrow();
    adoptSuccessor(state,prior,next,replacement);
    expect(state.retired[0]).toMatchObject({blocks:[{id:1}],manifest:{runId:"old"}});
    expect(state.attempts).toHaveLength(1);
    expect(state.blocks).toBeUndefined();
    expect(state.runId).toBe("new");
  });
  it("runs the CLI across independent retries, replays watchdog receipts and retires all mail actions", {timeout:20000}, () => {
    const cwd = mkdtempSync(join(tmpdir(), "vinyl-down-")), dir = join(cwd, "scripts");
    const run = (owner, ...args) => {
      const result = spawnSync(process.execPath, [resolve("scripts/runDailyRetailSupervisor.mjs"), ...args], {
        cwd, env: { ...process.env, CODEX_THREAD_ID: owner, RETAIL_WATCHDOG_ROOT: cwd, ARBITRAGE_UPLOAD_TOKEN: "", ARBITRAGE_UPLOAD_URL: "" }, windowsHide: true, encoding: "utf8" });
      expect(result.status, result.stderr).toBe(0);
      return JSON.parse(result.stdout);
    };
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, "runRetailWorkflow.mjs"), "process.exit(1)");
      expect(run("one","run").attempt).toBe(1);
      expect(run("two","run").attempt).toBe(2);
      expect(run("three","run")).toMatchObject({action:"await_repair",attempt:3,watchdog:{recorded:false}});
      const event = JSON.parse(readFileSync(run("one","status").watchdog.path,"utf8"));
      expect(event).toMatchObject({state:"failed",verified:false});
      writeFileSync(join(dir,"automation-alerts.mjs"), 'console.log(JSON.stringify({recorded:true}))');
      expect(run("auditor","watchdog").watchdog.recorded).toBe(true);
      expect(run("four","repair")).toMatchObject({action:"await_repair",attempt:4,watchdog:{recorded:true}});
      const saved = run("four","status");
      expect(saved.attempts).toHaveLength(4);
      expect(saved.alert).toBeNull();
      const path = join(cwd,"exports","daily-retail-control",saved.day+".json");
      for(const status of ["pending","sending","delivered"]){
        const legacy = {...saved,hostedStatus:{recorded:true},alert:{status}};
        writeFileSync(path,JSON.stringify(legacy));
        expect(run("mailer","alert")).toEqual({action:"quiet"});
        expect(run("mailer","confirm-email")).toEqual({action:"quiet"});
        expect(run("mailer","alerts").days).toEqual([]);
        expect(run("mailer","status")).toEqual(legacy);
      }
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });
});
