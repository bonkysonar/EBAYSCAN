import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { importBrowserSoldResearch } from "./browserSoldResearch.mjs";
import { atomicJson } from "./retailResearchSession.mjs";

// Caller holds the research writer lock. Restore collection only from actual
// visible captures admitted by the normal importer against this exact draft.
export function repairRetailCheckpoint(context, now = new Date()) {
  if (!context || context.validatedAt || context.publishedAt) return null;
  const dir = dirname(context.draftPath), file = join(dir, "research-checkpoint-" + context.runId + ".json");
  if (file !== context.checkpointPath) throw Error("Checkpoint path does not match this draft");
  const raw = existsSync(file) ? readFileSync(file) : null;
  if (raw) {
    let checkpoint;
    try { checkpoint = JSON.parse(raw); } catch { /* Interrupted or malformed write. */ }
    if (checkpoint?.runId && checkpoint.runId !== context.runId) throw Error("Foreign research checkpoint requires identity review");
    if (checkpoint?.runId === context.runId && Array.isArray(checkpoint.entries) &&
        checkpoint.entries.every(entry => entry?.findId && Array.isArray(entry.runs))) return null;
  }
  const draft = JSON.parse(readFileSync(context.draftPath, "utf8"));
  if (draft.runId !== context.runId || draft.phase !== "scan") throw Error("Cannot reconstruct a checkpoint for another draft");
  const archive = join(dir, "browser-product-research.json");
  const captures = existsSync(archive) ? JSON.parse(readFileSync(archive, "utf8")) : {};
  const rebuilt = importBrowserSoldResearch(draft, captures, {}, now);
  if (raw) {
    const backup = file + "." + createHash("sha256").update(raw).digest("hex").slice(0, 16) + ".bak";
    if (!existsSync(backup)) writeFileSync(backup, raw, { flag: "wx" });
  }
  atomicJson(file, rebuilt);
  return { repair: "checkpoint_rebuilt", restoredOffers: rebuilt.entries.length };
}
