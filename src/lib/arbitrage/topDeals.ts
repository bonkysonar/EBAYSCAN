import { publicDiscoveryUrl } from "../../../scripts/lib/webSaleDiscovery.mjs";
import { consideration } from "./decisionList.mjs";
import { recordOutcomeForFind, saleOutcomeForCampaign, type ReviewFeedback } from "./reviewFeedback";
import type { NormalizedSaleCampaign } from "./saleCampaigns";
import type { RetailCampaignRadarPayload, RetailDealRadarPayload, RetailMarkdownPayload } from "./dealRadar";
import type { ArbitrageScoredFind, ArbitrageSettings } from "./types";

const HOUR = 3_600_000;
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const fresh = (stamp: string | null | undefined, now: number, hours: number) => {
  const age = now - Date.parse(stamp ?? "");
  return age >= -300_000 && age < hours * HOUR;
};
const current = (feed: RetailCampaignRadarPayload | RetailDealRadarPayload | RetailMarkdownPayload | null, now: number) =>
  feed && feed.status !== "unavailable" && Date.parse(feed.expiresAt) > now;
const key = (text: string) => text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
function albumIdentity(artist: string, title: string) {
  const parts = title.split(/\s+[-–—]\s+/);
  const album = parts.length > 1 && key(parts[0]) === key(artist) ? parts.slice(1).join(" — ") : title;
  const shortTitle = album.replace(/\s*[(\[][^)\]]*(?:vinyl|\blp\b)[^)\]]*[)\]]/gi, "").replace(/\s+\d*LP\s*$/i, "").trim() || album;
  return { key: key(artist) + "|" + key(shortTitle), name: artist === "Unknown Artist" ? album : artist + " — " + album };
}

export type DealPick = {
  key: string; name: string; url: string; value: string; source: string; terms: string;
  checked: string; tier: number; score: number; price?: number;
};

function ranked(rows: DealPick[], limit: number) {
  const seen = new Set<string>();
  return rows.sort((a, b) => a.tier - b.tier || b.score - a.score ||
    (a.price ?? 0) - (b.price ?? 0) ||
    Date.parse(b.checked) - Date.parse(a.checked) || a.name.localeCompare(b.name))
    .filter(row => {
      if (seen.has(row.key)) return false;
      seen.add(row.key);
      return true;
    }).slice(0, limit);
}

export function topAlbums(finds: ArbitrageScoredFind[], feedback: ReviewFeedback, settings: ArbitrageSettings, now: number, limit = 5) {
  const rows: DealPick[] = [];
  for (const find of finds) {
    const sold = find.soldEvidence?.annualListingBenchmark;
    const url = publicDiscoveryUrl(find.sourceUrl);
    if (!url || !sold?.averageSoldPrice || !fresh(sold.capturedAt, now, 6) || !fresh(find.activeEvidence?.capturedAt, now, 6) ||
        !fresh(find.soldEvidence?.capturedAt, now, 6) || find.decision !== "BUY" || !find.gates.annualDemand ||
        !consideration(find, now, settings).qualifies || find.dismissedAt || find.learningSuppressed || recordOutcomeForFind(feedback, find)) continue;
    const landed = find.costLedger.landedCost;
    rows.push({ ...albumIdentity(find.artist, find.title), url, source: find.purchaseRetailerName || find.sourceName,
      value: dollars.format(landed) + " landed", checked: sold.capturedAt, tier: 0, score: find.expectedNetProfit!, price: landed,
      terms: `${sold.listingUnits} sold in one listing over 365 days · ${dollars.format(sold.averageSoldPrice)} average sold · ${dollars.format(sold.averageSoldPrice - landed)} spread · ${dollars.format(find.expectedNetProfit!)} est. net` });
  }
  return ranked(rows, limit);
}

export function retailLeadFilter(finds: ArbitrageScoredFind[], feedback: ReviewFeedback, now: number) {
  const excluded = new Set<string>();
  const unprofitablePrices = new Map<string, number>();
  for (const find of finds) {
    const url = publicDiscoveryUrl(find.sourceUrl);
    if (!url) continue;
    if (find.dismissedAt || find.learningSuppressed || recordOutcomeForFind(feedback, find)) {
      excluded.add(url);
      continue;
    }
    if (!fresh(find.soldEvidence?.capturedAt, now, 6) || !fresh(find.activeEvidence?.capturedAt, now, 6)) continue;
    if (find.gates?.soldEvidence && find.gates.activeEvidence && find.gates.matchConfidence &&
      find.expectedNetProfit != null && find.expectedNetProfit <= 0 && !find.currencyConversionRequired) {
      unprofitablePrices.set(url, find.purchasePriceUsd ?? find.purchasePrice);
    }
  }
  return (row:{url:string;price?:number|null}) => !excluded.has(row.url) &&
    (!unprofitablePrices.has(row.url) || (row.price != null && row.price < unprofitablePrices.get(row.url)!));
}

export function retailAlbumLeads(finds: ArbitrageScoredFind[], radar: RetailDealRadarPayload | null,
  feedback: ReviewFeedback, now: number, markdowns: RetailMarkdownPayload | null = null, limit = 5) {
  const rows: DealPick[] = [];
  if (current(markdowns, now) && markdowns?.evidenceScope === "in_stock_retail_markdowns") {
    for (const item of markdowns.items) {
      const url = publicDiscoveryUrl(item.url);
      if (!url || !item.artist || !item.title || !(item.price > 0 && item.compareAt > item.price)) continue;
      const discount = 100 * (1 - item.price / item.compareAt);
      rows.push({ ...albumIdentity(item.artist, item.title),
        url, value: dollars.format(item.price), source: item.retailer,
        terms: Math.round(discount) + "% below " + dollars.format(item.compareAt) + " · In stock · resale unverified",
        checked: markdowns.checkedAt, tier: 3, score: Math.round(discount), price: item.price });
    }
  }
  if (current(radar, now) && radar?.evidenceScope === "advertised_deals_not_retailer_or_resale_verification") {
    for (const item of radar.items) {
      const url = publicDiscoveryUrl(item.retailerUrl) || publicDiscoveryUrl(item.discussionUrl);
      if (!url || !item.title || !item.artist || !fresh(item.publishedAt, now, 48) ||
        !(Number.isFinite(item.advertisedPrice) && item.advertisedPrice > 0) || item.currency !== "USD" ||
        /\b(?:box[ -]?set|vinyl lot|album bundle|albums? collection)\b/i.test(item.title)) continue;
      rows.push({ ...albumIdentity(item.artist, item.title),
        url, value: dollars.format(item.advertisedPrice), source: item.retailerUrl && publicDiscoveryUrl(item.retailerUrl)
          ? new URL(url).hostname.replace(/^www\./, "") : item.publisher,
        terms: "Advertised price · resale unverified", checked: item.publishedAt, tier: 4, score: -item.advertisedPrice, price: item.advertisedPrice });
    }
  }
  return ranked(rows.filter(retailLeadFilter(finds,feedback,now)),limit);
}

const conditional = /\b(?:first (?:order|purchase)|newsletter|sign up|subscribe|members? only|new customers? only|free shipping only|expired|sale ended)\b/i;

export function topSales(campaigns: NormalizedSaleCampaign[], radar: RetailCampaignRadarPayload | null,
  feedback: ReviewFeedback, now: number, limit = 5) {
  const rows: DealPick[] = [];
  const excluded = new Set<string>();
  const add = (store: string, link: string, label: string, scope: string, discount: number, upTo: boolean, checked: string, live: boolean) => {
    const url = publicDiscoveryUrl(link);
    if (!url || !label || conditional.test(label) || !(discount > 0 && discount <= 100)) return;
    const breadth = scope === "sitewide" ? 0 : scope === "vinyl-wide" ? 1 : 2;
    rows.push({ key: key(store), name: store, url, value: (upTo ? "Up to " : "") + discount + "% off",
      source: scope === "sitewide" ? "Storewide" : scope === "vinyl-wide" ? "Music-wide" : "Selected titles",
      terms: label, checked, tier: (live ? 0 : 3) + breadth, score: discount });
  };
  for (const c of campaigns) {
    const outcome = saleOutcomeForCampaign(feedback, c);
    if (outcome && outcome !== "confirmed") { excluded.add(publicDiscoveryUrl(c.sourceUrl) ?? c.sourceUrl); continue; }
    const seen = c.lastSeenAt || c.capturedAt;
    if (c.saleVerification !== "retailer-page" || !["ongoing", "new", "changed", "evergreen"].includes(c.saleStatus) ||
      c.saleMissCount || c.saleObservedThisRun === false || !fresh(seen, now, 24) || c.campaignTerms?.termsUnresolved) continue;
    const terms = c.saleEvidence || c.saleSignal || "";
    const code = c.salePromoCode || c.saleCode;
    add(c.sourceName, c.sourceUrl, code && !terms.toUpperCase().includes(code.toUpperCase()) ? terms + " · Code " + code : terms,
      c.saleScope || "collection", c.saleDiscountPercent ?? 0, c.saleDiscountQualifier === "up_to", seen, false);
  }
  if (current(radar, now) && radar?.evidenceScope === "retailer_advertisements") {
    for (const item of radar.items) {
      const match = item.label.match(/(up to\s+)?(\d{1,2})\s*%\s*off/i);
      if (!match) continue;
      const storewide = /\b(?:site[ -]?wide|store[ -]?wide|entire (?:site|store))\b|%\s*off\s+(?:\(?almost\)?\s+)?everything\b/i.test(item.label);
      const scope = storewide ? "sitewide" : /\b(?:all (?:vinyl|music|LPs)|off music\b)/i.test(item.label) ? "vinyl-wide" : "collection";
      add(item.retailer, item.url, item.label, scope, Number(match[2]), Boolean(match[1]), radar.checkedAt, true);
    }
  }
  return ranked(rows.filter(row => !excluded.has(row.url)), limit);
}
