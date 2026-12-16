import { researchTarget } from "../../src/lib/arbitrage/priceScreen.mjs";
export { standardStickerLimit, researchTarget } from "../../src/lib/arbitrage/priceScreen.mjs";
import { normalizedGtin } from "./retailBarcodeIdentity.mjs";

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
