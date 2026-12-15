import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { ATTEMPT_MS, claimAlert, claimAttempt, confirmAlert, failAttempt, newCycle, recordPublication } from "../../scripts/lib/dailyRetailSupervisor.mjs";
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
describe("daily recovery and outage delivery", () => {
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
  it("counts a crashed worker once, fences overlapping owners and caps actual attempts at three", () => {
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
    expect(claimAttempt(state, "fourth", now + 2 * ATTEMPT_MS).action).toBe("check_alert");
    expect(state.attempts).toHaveLength(3);
    expect(state.alert.status).toBe("pending");
    const email = claimAlert(state, "mailer", now + 2 * ATTEMPT_MS);
    expect(email.action).toBe("send_email");
    expect(claimAlert(state, "other", now + 2 * ATTEMPT_MS).action).toBe("busy");
    const recovery = claimAlert(state, "other", now + 3 * ATTEMPT_MS);
    expect(recovery.action).toBe("reconcile_email");
    expect(() => confirmAlert(state, "mailer", email.token, "bad", now)).toThrow();
    confirmAlert(state, "other", recovery.token, "https://mail.google.com/mail/u/0/#inbox/abcdefghijklmn", now);
    expect(claimAlert(state, "mailer", now).action).toBe("quiet");
  });
  it("cancels an unsent incident when the hosted final is recovered", () => {
    const state = newCycle("2026-12-01");
    for (const owner of ["one", "two", "three"]) { claimAttempt(state, owner, now); failAttempt(state, owner, "hosted_readback", now); }
    recordPublication(state, proof, now);
    expect(claimAlert(state, "owner", now).action).toBe("quiet");
    expect(claimAttempt(state, "owner", now).action).toBe("published");
  });
  it("runs the real CLI across four isolated workers, replays a failed watchdog receipt, and opens one mail incident", () => {
    const cwd = mkdtempSync(join(tmpdir(), "vinyl-down-")), dir = join(cwd, "scripts");
    const run = (owner, ...args) => {
      const result = spawnSync(process.execPath, [resolve("scripts/runDailyRetailSupervisor.mjs"), ...args], {
        cwd, env: { ...process.env, CODEX_THREAD_ID: owner, RETAIL_WATCHDOG_ROOT: cwd }, windowsHide: true, encoding: "utf8" });
      expect(result.status, result.stderr).toBe(0);
      return JSON.parse(result.stdout);
    };
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, "runRetailWorkflow.mjs"), "process.exit(1)");
      expect(run("one","run").attempt).toBe(1);
      expect(run("two","run").attempt).toBe(2);
      expect(run("three","run")).toMatchObject({action:"check_alert",attempt:3,watchdog:{recorded:false}});
      const event = JSON.parse(readFileSync(run("one","status").watchdog.path,"utf8"));
      expect(event).toMatchObject({state:"failed",verified:false});
      writeFileSync(join(dir,"automation-alerts.mjs"), 'console.log(JSON.stringify({recorded:true}))');
      expect(run("four","run")).toMatchObject({action:"check_alert",watchdog:{recorded:true}});
      expect(run("four","status").attempts).toHaveLength(3);
      // Even damage to the failed scan itself must not break the mail outbox.
      writeFileSync(join(cwd, "exports", "arbitrage-finds", "workflow-" + Date.now() + ".json"), "{");
      expect(run("mailer","alert").action).toBe("send_email");
      expect(run("mailer","alert").action).toBe("reconcile_email");
      expect(run("auditor","repair").outstandingDays).toContain(run("mailer","status").day);
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });
});
