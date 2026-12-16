import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { candidateIdentity } from "./researchExclusions.mjs";
import { retailEligibility } from "./retailIdentity.mjs";

const DAY = 86_400_000;

// Reopen an improved offer immediately, but do not spend a new research
// slot on the same pressing just because the sticker price went UP.
function offerKey(find) {
  // Some feeds omit the barcode field on alternate reads of the same
  // variant. A SKU is only a scheduling key here, never an asserted GTIN.
  const barcode = find.barcode || (find.shopifyVariantId && find.sku) || null;
  return JSON.stringify([candidateIdentity({ ...find, barcode, purchasePrice: null }), find.sourceCurrency, find.shopifyVariantId,
    find.shopifyVariantTitle, find.appliedSaleCampaignId, find.appliedSaleCode,
    find.costs?.inboundShipping, find.purchaseOfferVerification]);
}

export function previousOfferCheck(drafts, now) {
  const seen = new Map();
  const latest = new Map();
  const stableKey = row => JSON.stringify([row.sourceId, row.sourceUrl, row.shopifyVariantId, row.shopifyVariantTitle,
    row.artist, row.title, row.barcode || row.sku, row.retailEditionText, row.sourceCurrency, row.costs?.inboundShipping]);
  for (const draft of drafts) {
    const age = Date.parse(now) - Date.parse(draft.createdAt);
    if (draft.phase !== "scan" || !(age >= 0 && age < 7 * DAY)) continue;
    for (const row of draft.discoveryCandidates ?? draft.researchCandidates ?? []) {
      if ((row.sourceId === "ebay-purchase" && age >= DAY/4) || !row.sourceUrl || !(row.purchasePrice > 0)) continue;
      const key = stableKey(row);
      if (!latest.has(key) || latest.get(key).age > age) latest.set(key,{age,price:row.purchasePrice});
    }
    const blocked = draft.replacedOfferId && draft.discoveryCandidates?.find(row => row.id === draft.replacedOfferId);
    const considered = blocked ? [...draft.researchCandidates,blocked] : draft.researchCandidates;
    for (const item of considered ?? []) {
      if (item.sourceId === "ebay-purchase" && age >= DAY / 4) continue;
      if (!Number.isFinite(item.purchasePrice) || item.purchasePrice <= 0) continue;
      const key = offerKey(item);
      seen.set(key, Math.min(seen.get(key) ?? Infinity, item.purchasePrice));
    }
  }
  const check = find => find.purchasePrice >= seen.get(offerKey(find));
  check.change = find => {
    const prior = latest.get(stableKey(find));
    if (!prior) return "new";
    return prior.price === find.purchasePrice ? "unchanged" : prior.price > find.purchasePrice ? "lower" : "higher";
  };
  return check;
}

export function recentHuntSelections(dir, now) {
  const asOf = Date.parse(now);
  const files = existsSync(dir) ? readdirSync(dir).filter(name =>
    /^retail-arbitrage-\d{4}-\d{2}-\d{2}T[\d-]+Z\.json$/.test(name) &&
    Date.parse(name.slice(17, 27)) >= asOf - 8 * DAY).sort().reverse().slice(0, 14) : [];
  function* drafts() {
    for (const name of files) {
      try {
        yield JSON.parse(readFileSync(join(dir, name), "utf8"));
      } catch {
        console.warn("Skipping unreadable retail hunt history:", name);
      }
    }
  }
  return previousOfferCheck(drafts(), now);
}

// A prior broad catalog can point to products that never appear on page one.
// Request only a same-store handle. The current Ajax response must supply
// the entire product, selected variant, price, availability and currency.
export function catalogRechecks(draft, sources, demandIndex, now, limit = 12) {
  if (draft?.phase !== "scan" || !Array.isArray(draft.discoveryCandidates))
    throw new Error("--huntCatalog must be a scanner draft with discoveryCandidates");
  const origins = new Map(sources.filter(s => s.sourceType === "shopify-store" &&
    s.country === "US" && s.resalePolicy !== "prohibited" && !s.browserObservationOnly)
    .map(s => [s.id, new URL(s.url).origin]));
  const bySource = new Map();
  for (const item of draft.discoveryCandidates) {
    const origin = origins.get(item.sourceId);
    if (!origin || !item.shopifyVariantId || item.identityStatus !== "resolved" ||
        !item.physicalFormatConfirmed || !retailEligibility(item).eligible ||
        item.recordFormat !== "LP" || item.sourceCurrency !== "USD" ||
        !(item.purchasePrice > 0)) continue;
    let url;
    try { url = new URL(item.sourceUrl); } catch { continue; }
    if (url.origin !== origin || url.username || url.password ||
        !/^\/products\/[\w-]+\/?$/.test(url.pathname)) continue;
    const units = demandIndex.match(item)?.unitsSold365Days ?? 0;
    if (!units && item.purchasePrice > 12 && !(item.sourceDiscountPercent >= 50)) continue;
    const rows = bySource.get(item.sourceId) ?? [];
    rows.push({ url: origin + url.pathname, units, price: item.purchasePrice });
    bySource.set(item.sourceId, rows);
  }
  const output = new Map();
  for (const [id, rows] of bySource) {
    rows.sort((a, b) => b.units - a.units || a.price - b.price || a.url.localeCompare(b.url));
    const urls = [...new Set(rows.map(row => row.url))];
    const known = new Set(rows.filter(row => row.units > 0).map(row => row.url));
    const top = urls.slice(0, Math.min(Math.ceil(limit / 2), known.size));
    const rest = urls.slice(top.length);
    const offset = rest.length ? (Math.floor(Date.parse(now) / DAY) * (limit - top.length)) % rest.length : 0;
    output.set(id, [...top, ...rest.slice(offset), ...rest.slice(0, offset)].slice(0, limit));
  }
  return output;
}

export function huntSources(now) {
  const core = ["walmart", "target", "ebay-purchase", "slickdeals-vinyl-records", "vinyl-price-drop",
    "blue-note-store", "udiscover-music", "newbury-comics", "relapse-records", "verve-store"];
  const rotation = [
    ["dais-records", "republic-records-store", "turntable-lab", "new-west-records"],
    ["equal-vision", "barsuk-records", "craft-recordings", "capitol-records-store"],
    ["fat-possum", "deathwish-inc", "rhino", "sumerian-records"],
  ];
  // Spread the recovered stores over a week. Keep each run small enough
  // to verify actual variants across the stores that share a platform.
  const weekly = [
    ["merge-records", "4ad", "waxwork-records"],
    ["numero-group", "run-for-cover-records", "beggars"],
    ["mvd-shop", "secretly-store", "third-man-records"],
    ["rough-trade-records", "napalm-records-america", "sacred-bones"],
    ["young-recordings", "stones-throw", "polyvinyl-records"],
    ["saddle-creek", "innovative-leisure", "pure-noise-records"],
    ["rise-records", "closed-casket-activities", "matador-records"],
  ];
  const day = Math.floor(Date.parse(now) / DAY);
  return [...core, ...rotation[day % rotation.length], ...weekly[day % weekly.length]];
}
