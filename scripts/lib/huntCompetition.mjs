import { buildQueue, enrichActiveEntry } from "../enrichArbitrageActiveEbay.mjs";
import { activeSearchKey } from "../../src/lib/arbitrage/activeEbayMatching.mjs";
import { getEbayApplicationToken } from "./ebayPurchaseDiscovery.mjs";
import { researchTarget } from "./retailHunt.mjs";

// This runs before expensive Seller Hub work. A pair of competitors under
// the target can move an offer back in the queue. Nothing can promote it
// to a buy. Keep no listing data or price in the scheduling result.
export function competitionStatus(result, target) {
  if (!target || result?.status !== "available" || result.searchComplete !== true ||
      result.shippingDestinationVerified !== true || result.matchConfidence !== "high") return "unknown";
  const matches = new Map();
  for (const row of result.listings ?? []) {
    if (!row.id || row.currency !== "USD" || !/^(?:new|brand new|new\/sealed)$/i.test(row.condition) ||
        row.matchConfidence !== "high" || !Number.isFinite(row.price) || row.price <= 0 ||
        !Number.isFinite(row.shippingPrice) || row.shippingPrice < 0 || !Number.isFinite(row.totalPrice) ||
        Math.abs(row.price + row.shippingPrice - row.totalPrice) > 0.011) continue;
    matches.set(row.id, row.totalPrice);
  }
  if (matches.size < 2) return "unknown";
  return [...matches.values()].filter(price => price < target.deliveredTarget).length >= 2
    ? "undercut" : "inconclusive";
}

export async function checkCompetition(candidates, {
  env = process.env, getToken = getEbayApplicationToken, search = enrichActiveEntry,
} = {}) {
  const statuses = new Map();
  const summary = { attempted: 0, undercut: 0, unknown: 0, inconclusive: 0, status: "skipped" };
  const newlyResearchable = new Set();
  const result = { summary, statuses, newlyResearchable };
  summary.sourceFloorUndercut = 0;
  summary.reopenedForResearch = 0;
  if (!env.EBAY_DELIVERY_POSTAL_CODE?.trim() || env.EBAY_ENV === "sandbox" || !candidates.length) return result;
  const auth = await getToken({ env, endpointRoot: "https://api.ebay.com" }).catch(() => null);
  if (!auth?.available) {
    summary.status = "credentials_unavailable";
    return result;
  }
  const batch = candidates.slice(0, 15);
  summary.status = "checked";
  for (const entry of buildQueue(batch, Date.now(), env)) {
    const market = await search(entry, {
      searchOptions: { env, token: auth.token, maxPages: 2, requestTimeoutMs: 7000 },
    }).catch(() => null);
    summary.attempted++;
    for (const item of batch.filter(row => activeSearchKey(row) === entry.key)) {
      const status = competitionStatus(market, researchTarget(item));
      // Use exactly the same quotes for both thresholds. An unknown
      // market can never establish a benefit from the lower floor.
      const before = item.requireFastTurn === true
        ? competitionStatus(market, researchTarget({ ...item, requireFastTurn: false })) : status;
      if (before === "undercut") {
        summary.sourceFloorUndercut++;
        if (status === "inconclusive") newlyResearchable.add(item.id);
      }
      summary.reopenedForResearch = newlyResearchable.size;
      statuses.set(item.id, status);
      summary[status]++;
    }
    if (market.status === "failed") {
      summary.status = "interrupted";
      break;
    }
  }
  return result;
}
