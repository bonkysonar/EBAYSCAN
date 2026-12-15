import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { scoreTrial } from "./lib/retailTrial.mjs";
import { atomicJson } from "./lib/retailResearchSession.mjs";
import { TRIAL_START, TRIAL_END } from "../src/lib/arbitrage/dailyHealth.mjs";
const dir = join(process.cwd(), "exports", "daily-retail-control");
const states = {};
for (const file of existsSync(dir) ? readdirSync(dir) : []) {
  const day = file.slice(0, 10);
  if (day < TRIAL_START || day > TRIAL_END || file !== day + ".json") continue;
  const state = JSON.parse(readFileSync(join(dir, file), "utf8"));
  if (state.day !== day) throw Error("Daily trial journal identity mismatch");
  states[day] = state;
}
const report = scoreTrial(states);
if (process.argv.includes("--save")) atomicJson(join(dir, "trial-summary.json"), report);
console.log(JSON.stringify(report, null, 2));
