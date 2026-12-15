import { buildCostLedger, defaultArbitrageSettings as defaults } from "../../src/lib/arbitrage/evaluateOpportunity.mjs";
import { fastReturnFloors } from "../../src/lib/arbitrage/fastTurn.mjs";
import { sellingCostsForFormat } from "../../src/lib/arbitrage/resalePricing.mjs";
import { normalizedGtin } from "./retailBarcodeIdentity.mjs";

function clearsTarget({ expectedNetProfit, roiRatio }, floor) {
  return expectedNetProfit >= floor.net && roiRatio >= floor.roi;
}

// Price-only ceiling for a given postage allowance. The annual listing, turnover
// and supply checks can still rule out an otherwise affordable purchase.
export function standardStickerLimit(delivered, inboundShipping, outboundShipping = defaults.defaultOutboundShipping, source = {}) {
  const floor = fastReturnFloors(source, defaults);
  if (!Number.isFinite(delivered) || delivered <= 0 ||
      !Number.isFinite(inboundShipping) || inboundShipping < 0) return null;
  let low = 0, high = Math.ceil(delivered * 100);
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (clearsTarget(buildCostLedger(mid / 100, delivered, { inboundShipping, outboundShipping }), floor)) low = mid;
    else high = mid;
  }
  return low > 0 ? low / 100 : null;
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

// Some storefronts report availability for the parent product even when
// the specific variant label still says that copy is sold out.
export function unavailableVariant(find) {
  return /\b(?:sold[ -]?out|out of stock|unavailable)\b/i.test(find.shopifyVariantTitle ?? "");
}

export function huntScreen(find) {
  const target = researchTarget(find);
  const direct = ["direct_retailer", "official_api"].includes(find.purchaseOfferVerification);
  const stocked = direct && !unavailableVariant(find) && find.available === true && find.physicalFormatConfirmed === true &&
    find.identityStatus === "resolved" && /^new(?:\/sealed)?$/i.test(find.condition ?? "");
  const identifiable = !!(normalizedGtin(find.barcode) || find.retailCatalogNumber || find.retailEditionText);
  const text = [find.title, find.shopifyVariantTitle, find.sourceListingTitle].join(" ");
  const shortFormat = /\b(?:flexi[ -]?disc|45|single)\b|\bb\s*\/\s*w\b|\b(?:7|10)\s*(?:["”″]|['’′]{2}|[- ]?inch)/i;
  const format = find.recordFormat ?? (find.identitySource === "visible_product_page" ? find.shopifyVariantTitle : "");
  const album = (/^(?:\d+\s*x?\s*)?LP$/i.test(format) ||
    (find.recordFormat === "vinyl" && /\bLP\b/i.test(text))) &&
    !shortFormat.test(text) && !/\s-\s7\s+[^-]*\bvinyl\b/i.test(text) &&
    !/-b-w-/i.test(find.sourceUrl?.split(/[?#]/)[0] ?? "");
  return { target, stocked, identifiable, album };
}

// No artist boosts, MSRP-as-value assumptions or lifting a different
// edition's economics. Within a $5 target band prefer identifiable copies.
export function compareHuntScreens(a, b, demandFirst = false) {
  const left = a.target?.deliveredTarget ?? Infinity;
  const right = b.target?.deliveredTarget ?? Infinity;
  return Number(!!b.target) - Number(!!a.target) ||
    (demandFirst ? Math.floor(left / 5) - Math.floor(right / 5) : 0) ||
    Number(b.stocked) - Number(a.stocked) ||
    Number(b.album) - Number(a.album) ||
    Math.floor(left / 5) - Math.floor(right / 5) ||
    Number(b.identifiable) - Number(a.identifiable) ||
    left - right || 0;
}
