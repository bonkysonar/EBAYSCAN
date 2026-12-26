import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { assessSoldCapture, mergeSoldCaptures } from "./lib/soldCaptureQuality.mjs";
import { assessBrowserRetailObservations } from "./lib/browserRetailObservations.mjs";
import { readRetailObservationCatalog } from "./lib/retailObservationCatalog.mjs";
import { atomicJson, beginResearchWrite, readResearchSession } from "./lib/retailResearchSession.mjs";

import { once } from "node:events";
import { pacificDate } from "./lib/dailyRetailSupervisor.mjs";
import { recoveryPlan } from "./lib/dailyRecovery.mjs";

const observationSources = await readRetailObservationCatalog();
const oneSave = process.argv.includes("--save-research");
const requestKey = oneSave ? randomUUID() : null;
const port = oneSave ? 0 : Number(
  process.argv.find((arg) => arg.startsWith("--port="))?.split("=")[1] ?? 4319,
);
const outputPath = resolve(
  process.argv.find((arg) => arg.startsWith("--file="))?.slice(7) ??
    "exports/arbitrage-finds/browser-source-observations.json",
);
const page = `<!doctype html><html><head><title>Retail observation inbox</title></head><body><h1>Retail observation inbox</h1><p>Save public, visible retailer page observations captured through the normal browser. This stores local evidence only.</p><form method="post"><label>Observation JSON<textarea name="observations" rows="15" cols="100"></textarea></label><button>Save observations</button></form></body></html>`;
const server = createServer(async (req, res) => {
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;
  if (
    (oneSave && (req.method !== "POST" || req.url !== "/research" || req.headers["x-inbox-request"] !== requestKey)) ||
    req.headers.host !== `127.0.0.1:${port}` ||
    (req.headers.origin && req.headers.origin !== origin)
  ) {
    res.writeHead(403).end("Loopback origin required");
    return;
  }
  if (req.method === "GET") {
    res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page);
    return;
  }
  if (req.method !== "POST") {
    res.writeHead(405).end();
    return;
  }
  let release;
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8_000_000) throw new Error("Observation too large");
    }
    const value = JSON.parse(new URLSearchParams(body).get("observations"));
    const incoming = Array.isArray(value) ? value : [value];
    const research = req.url === "/research";
    const discovery = req.url === "/discovery";
    if (
      !incoming.every(
        (entry) =>
          entry &&
          /^https:\/\//.test(entry.url) &&
          Number.isFinite(Date.parse(entry.capturedAt)) &&
          (discovery ? typeof entry.query === "string" && Array.isArray(entry.links) : research
            ? typeof entry.query === "string" && Array.isArray(entry.rows)
            : typeof entry.sourceId === "string" &&
              typeof entry.visibleText === "string"),
      )
    )
      throw new Error("Fresh visible observation fields required");
    const targetPath = discovery ? resolve(dirname(outputPath), "browser-web-discovery.json") : research
      ? resolve(dirname(outputPath), "browser-product-research.json")
      : outputPath;
    release = beginResearchWrite();
    if (oneSave) {
      const session = readResearchSession(process.cwd());
      const state = JSON.parse(readFileSync(join("exports","daily-retail-control",pacificDate(Date.now())+".json"),"utf8"));
      const attempt = state.attempts.at(-1);
      if (!session?.ownerToken || !process.env.CODEX_THREAD_ID || session.ownerThreadId !== process.env.CODEX_THREAD_ID ||
          attempt?.owner !== session.ownerThreadId || attempt.endedAt || state.proof || session.phase !== "research" ||
          session.blockerCode || !(Date.parse(attempt.deadline) > Date.now()) ||
          !(Date.parse(session.lastVerifiedAt) >= Date.parse(attempt.startedAt)) ||
          session.workflowRunId !== state.runId || targetPath !== resolve("exports/arbitrage-finds/browser-product-research.json"))
        throw Error("Expected a live owned daily research session");
      const context = JSON.parse(readFileSync(session.contextPath,"utf8"));
      const plan = JSON.parse(readFileSync(context.planPath,"utf8"));
      const { next } = recoveryPlan(plan,state);
      const task = [...plan.entries,...plan.completed].find(row=>row.taskId === next?.id);
      if (!task || context.runId !== state.runId || !incoming.length || !incoming.every(page =>
          page.query === (next.search?.query ?? task.query) && page.searchFor === next.search?.searchFor &&
          page.periodDays === next.days && Date.parse(page.capturedAt) >= Date.parse(attempt.startedAt) &&
          Date.parse(page.capturedAt) <= Date.now() && page.captureMethod === "visible_browser"))
        throw Error("Expected the exact owned search, window, binding and observation time");
    }
    const previous = existsSync(targetPath)
      ? JSON.parse(readFileSync(targetPath, "utf8")).pages
      : [];
    if (research) {
      // Keep each browser revision independently of the rolling query index.
      // Store beneath the existing private research archive, never in learning.
      const revisions = resolve(dirname(targetPath), "research-revisions");
      mkdirSync(revisions, { recursive: true });
      for (const entry of incoming) {
        const hash = createHash("sha256").update(JSON.stringify(entry)).digest("hex");
        const path = resolve(revisions, hash + ".json");
        if (!existsSync(path)) atomicJson(path, entry);
        if (createHash("sha256").update(JSON.stringify(JSON.parse(readFileSync(path, "utf8")))).digest("hex") !== hash)
          throw Error("Saved revision failed verification");
      }
    }
    const pages = research ? mergeSoldCaptures(previous, incoming) : [
      ...new Map(
        [...previous, ...incoming].map((entry) => [
          `${entry.sourceId ?? entry.query}:${entry.url}`,
          entry,
        ]),
      ).values(),
    ];
    mkdirSync(dirname(targetPath), { recursive: true });
    const intake = !research && !discovery
      ? assessBrowserRetailObservations({ version: 1, captureMethod: "visible_browser", pages }, observationSources)
      : null;
    atomicJson(targetPath,
        { version: 1, captureMethod: "visible_browser", pages,
          ...(intake ? { intake: { assessedAt: new Date().toISOString(), summary: intake.summary, diagnostics: intake.diagnostics } } : {}) },
    );
    if (JSON.stringify(JSON.parse(readFileSync(targetPath, "utf8")).pages) !== JSON.stringify(pages))
      throw Error("Observation archive readback mismatch");
    if (oneSave) {
      const receipts = incoming.map(entry => {
        const hash = createHash("sha256").update(JSON.stringify(entry)).digest("hex");
        const quality = assessSoldCapture(pages.find(row => row.url === entry.url &&
          row.capturedAt === entry.capturedAt && row.captureConflict) ?? entry);
        return { hash, status: quality.status, reasons: quality.reasonCodes };
      });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ saved: receipts }));
      return;
    }
    const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    const quality = research ? incoming.map(entry => {
      const result = assessSoldCapture(pages.find(row => row.url === entry.url && row.capturedAt === entry.capturedAt && row.captureConflict) ?? entry);
      if (result.status === "collected_unpriced")
        return `<li>${escape(entry.query)}: Search collected. Rechecked duplicates lack listing links. The entire table is excluded from pricing and sales counts.</li>`;
      return `<li>${escape(entry.query)}: ${result.status === "complete" ? "Complete verified capture" : "Saved for repair"}${result.repairs.length ? `<ul>${result.repairs.map(text => `<li>${escape(text)}</li>`).join("")}</ul>` : ""}</li>`;
    }).join("") : intake
      ? `<li>Archive retained: ${intake.summary.accepted} usable fresh pages, ${intake.summary.expired} expired, ${intake.summary.rejected} excluded for review.</li>` +
        assessBrowserRetailObservations({ version: 1, captureMethod: "visible_browser", pages: incoming }, observationSources).diagnostics
          .map(item => `<li>${escape(item.sourceId ?? "Unknown source")}: ${escape(item.reason)}${item.detail ? ": " + escape(item.detail) : ""}. Saved as evidence only; not verified coverage.</li>`).join("")
      : "";
    res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(
        `<h1>Saved ${incoming.length} observations</h1><p>${pages.length} total pages</p>${quality ? `<ul>${quality}</ul>` : ""}<a href="${research ? "/research" : "/"}">Capture more</a>`,
      );
  } catch (error) {
    res
      .writeHead(400, { "content-type": "text/plain; charset=utf-8" })
      .end(error.message);
  } finally { release?.(); }
});

if (oneSave) {
  // A single lifecycle. The same guarded inbox handles the POST, verifies
  // the archive and closes its own ephemeral port, even after a failed save.
  const body = new URLSearchParams({ observations: readFileSync(0,"utf8") });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/research", {
      method: "POST", body, redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { "x-inbox-request": requestKey },
    });
    if (!response.ok) throw Error(await response.text());
    console.log(JSON.stringify(await response.json()));
  } finally { server.close(); server.closeAllConnections(); }
} else {
  server.listen(port, "127.0.0.1", () =>
    console.log("Retail observation inbox: http://127.0.0.1:" + port + "; output " + outputPath));
}
