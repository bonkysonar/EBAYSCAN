import { dailyHealth, trialDay, pacificDay } from "../src/lib/arbitrage/dailyHealth.mjs";
const now = Date.now();
const scheduled = process.env.GITHUB_EVENT_NAME === "schedule";
if (scheduled && !trialDay(pacificDay(now))) process.exit(0);
async function get(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch("https://ebayscan.vercel.app/api/arbitrage/" + path, {
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
      });
      if (response.ok) return await response.json();
      if (response.status < 500) break;
    } catch { /* Bounded transient read retry. */ }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 2000));
  }
  throw Error("Cannot verify public scanner health");
}
const [status, latest, hosted] = await Promise.all([get("operations"), get("latest"), get("operations?action=health")]);
const check = dailyHealth(status, latest.payload, now);
console.log(JSON.stringify(check));
if (hosted.day !== check.day || hosted.status !== check.status || hosted.verified !== check.verified ||
    hosted.reviewed !== check.reviewed || hosted.limitedCoverage !== check.limitedCoverage ||
    hosted.researchVerified !== check.researchVerified || hosted.deliveryVerified !== check.deliveryVerified ||
    hosted.completed !== check.completed || hosted.selected !== check.selected || hosted.skipped !== check.skipped ||
    JSON.stringify(hosted.skippedLabels) !== JSON.stringify(check.skippedLabels) ||
    hosted.backupSlot !== check.backupSlot || hosted.blockedLabel !== check.blockedLabel)
  throw Error("The public monitor and report disagree");
if (process.argv.includes("--probe") && !scheduled) process.exit(0);
if (!check.verified && !(process.argv.includes("--start") && check.current &&
    ["running","waiting_repair"].includes(check.status) && !check.deadlinePassed))
  throw Error("Daily research needs attention. Check the public scanner status.");
