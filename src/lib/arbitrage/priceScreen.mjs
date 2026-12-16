import { buildCostLedger, defaultArbitrageSettings as defaults } from "./evaluateOpportunity.mjs";
import { fastReturnFloors } from "./fastTurn.mjs";
import { sellingCostsForFormat } from "./resalePricing.mjs";
import { MIN_SOLD_PRICE_GAP } from "./annualDemand.mjs";
import { buildEbayPublicSoldUrl } from "./soldResearchLinks.mjs";
import { normalizedGtin } from "../../../scripts/lib/normalizedGtin.mjs";

// Links are opened by the reviewer. No guide price is a sales observation.
export function guideLinks(query, barcode) {
  const q = String(query ?? "").trim().slice(0, 180);
  if (!q) return [];
  const code = normalizedGtin(barcode) ? String(barcode).trim() : "";
  return [
    ["eBay sold · New vinyl", buildEbayPublicSoldUrl(q)],
    ...(code ? [["Sold by barcode", buildEbayPublicSoldUrl(code)]] : []),
    ["Discogs releases", "https://www.discogs.com/search/?" + new URLSearchParams({q:code || q,type:"release"})],
    ["Popsike", "https://www.popsike.com/php/quicksearch.php?" + new URLSearchParams({searchtext:q})],
    ["ValueYourMusic", "https://www.valueyourmusic.com/"],
    ["Goldmine guide", "https://shop.goldminemag.com/products/goldmine-record-album-price-guide-book"],
  ];
}

function clearsTarget({ expectedNetProfit, roiRatio }, floor) {
  return expectedNetProfit >= floor.net && roiRatio >= floor.roi;
}

// Price-only ceiling for a given postage allowance. The annual listing, turnover
// and supply checks can still rule out an otherwise affordable purchase.
export function standardStickerLimit(delivered, inboundShipping, outboundShipping = defaults.defaultOutboundShipping, source = {}) {
  if (!Number.isFinite(delivered) || delivered <= 0 ||
      !Number.isFinite(inboundShipping) || inboundShipping < 0) return null;
  return stickerLimit(delivered, { inboundShipping, outboundShipping }, source);
}

function stickerLimit(delivered, costs, source) {
  const floor = fastReturnFloors(source, defaults);
  let low = 0, high = Math.ceil(delivered * 100);
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (clearsTarget(buildCostLedger(mid / 100, delivered, costs), floor)) low = mid;
    else high = mid;
  }
  return low > 0 ? low / 100 : null;
}

export function priceScreen(find, delivered) {
  const target = researchTarget(find);
  if (!target) return null;
  const costs = sellingCostsForFormat(find, defaults) ?? {};
  const annualItemTarget = Math.round((target.landedCost + MIN_SOLD_PRICE_GAP) * 100) / 100;
  if (!(Number.isFinite(delivered) && delivered > 0 && delivered <= 100000))
    return { ...target, annualItemTarget, scenario: null };
  const ledger = buildCostLedger(find.purchasePrice, delivered, costs);
  return { ...target, annualItemTarget, scenario: {
    ceiling: stickerLimit(delivered, costs, find), net: ledger.expectedNetProfit, roi: ledger.roiRatio,
    clears: clearsTarget(ledger, fastReturnFloors(find, defaults)),
  } };
}

// Invert the existing ledger, without guessing the selling price. This is
// delivered revenue, separate from the annual item-only price comparison.
export function researchTarget(find) {
  if (find.sourceCurrency !== "USD" || find.sourceCountry !== "US" ||
      !Number.isFinite(find.purchasePrice) || find.purchasePrice <= 0) return null;
  const costs = sellingCostsForFormat(find, defaults) ?? {};
  const ledgerAt = cents => buildCostLedger(find.purchasePrice, cents / 100, costs);
  const { landedCost, inboundShipping } = ledgerAt(0);
  const floor = fastReturnFloors(find, defaults);
  const clears = cents => clearsTarget(ledgerAt(cents), floor);
  let low = 0, high = 100_000;
  if (!clears(high)) return null;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (clears(mid)) high = mid;
    else low = mid;
  }
  // A fee rounding boundary can make adjacent cents non-monotone.
  for (let i = Math.max(0, high - 8); i < high; i++) {
    if (clears(i)) { high = i; break; }
  }
  return {
    deliveredTarget: high / 100, landedCost, inboundShipping,
    shippingAssumed: !(Number.isFinite(costs.inboundShipping) && costs.inboundShipping >= 0),
  };
}
