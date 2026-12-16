import { normalizedGtin } from "./normalizedGtin.mjs";
import { priceScreen } from "../../src/lib/arbitrage/priceScreen.mjs";
import { pressingFacts, pressingConflict } from "../../src/lib/arbitrage/pressingIdentity.mjs";
import { extractEditionIdentity } from "../../src/lib/arbitrage/activeEbayMatching.mjs";

const DAY = 86_400_000;
const age = (stamp, now) => new Date(now).getTime() - Date.parse(stamp);
export function currentHistory(index, now) {
  return age(index?.createdAt,now) >= 0 && age(index.createdAt,now) < 2 * DAY &&
    (!index.asOf || (age(index.asOf,now) >= -DAY && age(index.asOf,now) < 3 * DAY));
}

// Optional private, rights-cleared estimates only. Store neither marketplace
// listings nor sales counts. Reject unknown fields, stale and ambiguous editions.
const fields = new Set(["source","barcode","artist","title","edition","condition","currency","delivered","asOf"]);
const norm = value => String(value ?? "").trim().toLowerCase().replace(/\s+/g," ");
export function guideLookup(rows, now) {
  const byCode = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const code = normalizedGtin(row?.barcode);
    if (!code || !["licensed","personal"].includes(row.source) || Object.keys(row).some(k=>!fields.has(k)) ||
        ![row.artist,row.title,row.edition].every(v=>typeof v === "string" && norm(v) && v.length <= 250) ||
        row.condition !== "new_sealed" || row.currency !== "USD" ||
        !(Number.isFinite(row.delivered) && row.delivered > 0 && row.delivered <= 100000) ||
        !(age(row.asOf,now) >= 0 && age(row.asOf,now) < 7 * DAY)) continue;
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push(row);
  }
  return find => {
    const rows = byCode.get(normalizedGtin(find.barcode));
    if (!rows) return null;
    const release = [find.artist,find.title].join(" ");
    const text = [find.sourceListingTitle || release,find.shopifyVariantTitle || find.variantTitle,find.retailEditionText].join(" ");
    const key = extractEditionIdentity(text,release).key;
    const facts = pressingFacts(text,find.barcode);
    const prices = rows.filter(r=> norm(r.artist) === norm(find.artist) && norm(r.title) === norm(find.title) &&
      extractEditionIdentity(r.edition,release).key === key &&
      !pressingConflict(facts,pressingFacts(r.edition,r.barcode))).map(r=>r.delivered);
    return prices.length ? Math.min(...prices) : null;
  };
}

export function dailyPriceCheck(find, now, guide, change) {
  const e = find.soldEvidence;
  const own = e?.source === "local-own-sales-history" && e.status === "validated" &&
    e.artistMatchConfirmed && e.albumMatchConfirmed && e.editionMatchConfirmed &&
    e.condition === "new_sealed" && e.unitsSold90Days >= 2 && age(e.capturedAt,now) >= 0 &&
    age(e.capturedAt,now) < 2 * DAY && age(e.latestSaleDate,now) >= 0 && age(e.latestSaleDate,now) <= 90 * DAY &&
    Number.isFinite(e.conservativeResalePrice) && e.conservativeResalePrice > 0 ? e.conservativeResalePrice : null;
  const hints = [own,guide].filter(v=>Number.isFinite(v) && v > 0);
  const price = priceScreen(find, hints.length ? Math.min(...hints) : null);
  // Only categorical scheduling hints leave this function.
  return { change, own: !!own, guide: !!guide, margin: price?.scenario ? price.scenario.clears ? "possible" : "short" : "unknown" };
}

export function compareDailyPrices(a,b) {
  const score = row => row?.margin === "possible" ? row.own ? 3 : 2 : row?.margin === "short" ? -1 : 0;
  const movement = { lower: 2, new: 1, unchanged: 0, higher: -1 };
  return score(b)-score(a) || (movement[b?.change] ?? 0)-(movement[a?.change] ?? 0);
}
