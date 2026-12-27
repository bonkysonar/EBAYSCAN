// Install code from one committed build. Never copy exports, credentials or dependencies.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, mkdirSync, renameSync, unlinkSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { acquireResearchMutex, atomicJson, readResearchSession } from "./lib/retailResearchSession.mjs";
import { verifyRelease } from "./lib/workerPreflight.mjs";
import { pacificDate } from "./lib/dailyRetailSupervisor.mjs";

const root = join(process.env.LOCALAPPDATA, "RecordScanner");
const runner = join(root, "daily-runner");
const cycles = join(runner, "exports", "daily-retail-control");
const pin = "worker-release.json";
const git = (...args) => execFileSync("git", args, { windowsHide: true, encoding: "utf8" }).trim();
const hash = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const commit = git("rev-parse","HEAD");
const paths = ["scripts", "src/lib", "src/server/ebaySoldHistoryApi.ts", "src/server/ebayUserAuth.mjs",
  "AGENTS.md", "CODEX_RULES.md", "DAILY_RETAIL_OPERATIONS.md", "RESEARCH_BROWSER_RECOVERY.md",
  "RETAIL_RECOVERY.md", "RESEARCH_RELIABILITY.md", "RETAIL_ARBITRAGE.md", "RETAILER_BROWSER_OFFERS.md",
  "SOLD_HISTORY.md", "package.json", "package-lock.json"];
const allowed = name => (paths.includes(name) || /^(scripts|src\/lib)\//.test(name) || name === pin) &&
  !name.includes("..") && resolve(runner, name).startsWith(runner + sep);
const fileList = git("ls-tree","-r","--name-only","HEAD","--",...paths).split("\n");
if (git("status","--porcelain","--untracked-files=no","--",...paths) || !fileList.every(allowed))
  throw Error("Install from a clean committed scanner build");
if (!existsSync(join(runner, "node_modules")) || !readResearchSession(runner)?.binding)
  throw Error("Existing configured worker required");
const mode = process.argv[2];
const backup = join(root, "daily-releases", commit);
const manifest = join(backup, "rollback.json");
const undo = () => {
  const saved = JSON.parse(readFileSync(manifest, "utf8"));
  for (const [name, entry] of Object.entries(saved)) {
    if (!allowed(name) || (entry.before && hash(join(backup, name)) !== entry.before))
      throw Error("Invalid rollback manifest");
    const to = join(runner, name);
    const current = existsSync(to) ? hash(to) : null;
    if (current !== entry.after && current !== entry.before) throw Error("Worker changed since install. Review before rollback.");
  }
  for (const [name, entry] of Object.entries(saved)) {
    const to = join(runner,name);
    if (entry.before) replace(join(backup,name),to);
    else if (existsSync(to)) unlinkSync(to);
  }
};
function replace(from, to) {
  mkdirSync(dirname(to),{recursive:true});
  const temp = to + "." + randomUUID() + ".tmp";
  copyFileSync(from,temp);
  renameSync(temp,to);
}
const release = acquireResearchMutex(cycles, {});
let unlock;
try {
  unlock = acquireResearchMutex(runner, {});
  const journal = join(cycles, pacificDate(Date.now()) + ".json");
  const last = existsSync(journal) && JSON.parse(readFileSync(journal,"utf8")).attempts.at(-1);
  if ((last && !last.endedAt) || readResearchSession(runner)?.ownerToken) throw Error("Worker busy");
  if (mode === "--rollback") {
    undo();
    console.log(JSON.stringify({rolledBack:commit}));
  } else {
    const files = Object.fromEntries(fileList.map(name => [name, hash(name)]));
    const updates = {};
    for (const name of [...fileList, pin]) {
      const to = join(runner,name);
      const before = existsSync(to) ? hash(to) : null;
      const after = name === pin ? createHash("sha256").update(JSON.stringify({commit,files},null,2)).digest("hex") : files[name];
      if (before !== after) updates[name] = { before, after };
    }
    if (mode === "--install" && Object.keys(updates).length) {
      if (existsSync(manifest)) throw Error("This release already has a rollback record");
      for (const [name, entry] of Object.entries(updates)) {
        if (entry.before) replace(join(runner,name),join(backup,name));
      }
      atomicJson(manifest,updates);
      try {
        for (const name of Object.keys(updates)) if (name !== pin) replace(name,join(runner,name));
        atomicJson(join(runner,pin),{commit,files});
        if (verifyRelease(runner) !== commit) throw Error("Installed hash verification failed");
      } catch (error) { undo(); throw error; }
    }
    console.log(JSON.stringify({commit,checked:fileList.length,changed:Object.keys(updates).length,
      installed:mode === "--install" && verifyRelease(runner) === commit, backup}));
  }
} finally { unlock?.(); release(); }
