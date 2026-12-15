import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isHighSignalProductFind, selectResearchCandidates } from "./lib/candidatePipeline.mjs";
import { huntScreen } from "./lib/retailHunt.mjs";
import { previousOfferCheck } from "./lib/retailHuntHistory.mjs";

// Offline, chronological comparison. Do not apply current competition or
// outcomes to a past draft. Only earlier simulated selections enter rotation.
const [dir, firstDay, lastDay] = process.argv.slice(2);
if (!dir || ![firstDay, lastDay].every(day => /^\d{4}-\d{2}-\d{2}$/.test(day)) || firstDay > lastDay)
  throw Error("Usage: node scripts/replayRetailHunt.mjs <draft directory> YYYY-MM-DD YYYY-MM-DD (UTC)");
const actual = [], replay = [], history = [];
let discovered = 0;
for (const name of readdirSync(dir).sort()) {
  const day = name.match(/^retail-arbitrage-(\d{4}-\d{2}-\d{2})T[\d-]+Z\.json$/)?.[1];
  if (!day || day < firstDay || day > lastDay) continue;
  const draft = JSON.parse(readFileSync(join(dir, name), "utf8"));
  if (draft.phase !== "scan" || !draft.discoveryCandidates?.length || !draft.researchCandidates?.length ||
      !Number.isFinite(Date.parse(draft.createdAt))) throw Error("Incomplete acquisition: " + name);
  const { selected } = selectResearchCandidates(draft.discoveryCandidates.filter(isHighSignalProductFind), {
    limit: draft.researchCandidates.length, now: draft.createdAt, uniqueAlbums: true,
    prioritizeRetailSales: true, freshDealShare: 1 / 3, profitHunt: true,
    previouslySelected: previousOfferCheck(history, draft.createdAt),
  });
  history.push({ phase: "scan", createdAt: draft.createdAt, researchCandidates: selected });
  discovered += draft.discoveryCandidates.length;
  actual.push(...draft.researchCandidates);
  replay.push(...selected);
}
if (!history.length) throw Error("No matching acquisition drafts");

function summarize(rows) {
  const screens = rows.map(huntScreen);
  const targets = screens.map(row => row.target?.deliveredTarget).filter(Number.isFinite).sort((a, b) => a - b);
  const mid = Math.floor(targets.length / 2);
  return {
    selected: rows.length, uniqueOfferUrls: new Set(rows.map(row => row.sourceUrl).filter(Boolean)).size,
    stockedDirect: screens.filter(row => row.stocked).length,
    pressingIdentifiers: screens.filter(row => row.identifiable).length,
    withCostTarget: targets.length,
    medianDeliveredTarget: targets.length ? (targets[mid] + targets[Math.floor((targets.length - 1) / 2)]) / 2 : null,
    bySource: rows.reduce((out, row) => {
      out[row.sourceId] = (out[row.sourceId] ?? 0) + 1;
      return out;
    }, Object.create(null)),
  };
}
console.log(JSON.stringify({ firstDay, lastDay, drafts: history.length, discovered,
  actual: summarize(actual), replay: summarize(replay) }, null, 2));
