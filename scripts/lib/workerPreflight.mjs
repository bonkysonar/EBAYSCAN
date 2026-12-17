import { existsSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { publicationConfiguration, RETAIL_PUBLICATION_ORIGIN } from "./retailPublicationClient.mjs";

export function verifyRelease(root) {
  const path = join(root, "worker-release.json");
  if (!existsSync(path)) {
    if (process.env.RETAIL_PINNED === "1") throw Error("Release integrity manifest missing");
    return "development";
  }
  const { commit, files } = JSON.parse(readFileSync(path, "utf8"));
  if (!/^[0-9a-f]{40}$/.test(commit) || !files?.["scripts/runDailyRetailSupervisor.mjs"])
    throw Error("Release integrity manifest invalid");
  for (const [name, hash] of Object.entries(files)) {
    const file = resolve(root, name);
    if (!file.startsWith(resolve(root) + sep) || !existsSync(file) ||
        createHash("sha256").update(readFileSync(file)).digest("hex") !== hash)
      throw Error("Release integrity mismatch. Restore the pinned build.");
  }
  return commit;
}

async function loopback() {
  const marker = randomUUID();
  const server = createServer((req, res) => res.end(marker));
  try {
    await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
    const response = await fetch("http://127.0.0.1:" + server.address().port, { redirect: "error", signal: AbortSignal.timeout(2000) });
    return (await response.text()) === marker;
  } catch { return false; }
  finally { server.close(); }
}

export async function checkTransport(request = fetch, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  for (let round = 0; round < 2; round++) {
    const result = await Promise.all([RETAIL_PUBLICATION_ORIGIN, "https://api.ebay.com", "https://store.bluenote.com"]
      .map(async url => {
        try {
          // Keep a quick first probe. Allow a cold connection to complete on the existing retry.
          const response = await request(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(round ? 12000 : 4000) });
          return response.status > 0;
        } catch { return false; }
      }));
    if (result.some(Boolean)) return true;
    if (!round) await wait(500 + Math.random() * 800);
  }
  return false;
}

export async function runProbes(root, acquire) {
  const env = process.env;
  let publisher = false;
  try { publisher = !!publicationConfiguration(env).token; } catch { /* Local work can continue. */ }
  const config = { publisher, postal: !!env.EBAY_DELIVERY_POSTAL_CODE?.trim(),
    marketplace: !!((env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET) || env.EBAY_BROWSE_ACCESS_TOKEN ||
      env.EBAY_APPLICATION_ACCESS_TOKEN || env.EBAY_APP_ACCESS_TOKEN) && env.EBAY_ENV !== "sandbox",
    history: existsSync(env.RETAIL_SOLD_INDEX_PATH || join(root, "exports/sold-history/sold-comps-index.json")) };
  return { ...config, fingerprint: createHash("sha256").update(JSON.stringify(config)).digest("hex"),
    loopback: await loopback(), transport: acquire ? await checkTransport() : null };
}
