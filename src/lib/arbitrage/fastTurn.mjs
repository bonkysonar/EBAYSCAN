import { MIN_SOLD_PRICE_GAP } from "./annualDemand.mjs";

const DAY = 86400000;

// Discovery can test the fast-turn scenario before the sold searches.
// Only fastTurnCheck plus the usual evidence gates can authorize that margin.
export function fastReturnFloors(find, settings = {}) {
  if (find.requireFastTurn === true) return { net: 7, roi: .30 };
  return {
    net: Math.max(7, find.sourceMinNetProfit ?? 0, settings.balancedMinNetProfitDollars ?? 0,
      settings.fastTurnMinNetProfitDollars ?? 0, settings.considerationMinNetProfitDollars ?? 0),
    roi: Math.max(.3, find.sourceMinROI ?? 0, settings.balancedMinRoiRatio ?? 0,
      settings.fastTurnMinRoiRatio ?? 0, settings.considerationMinRoiRatio ?? 0),
  };
}
function current(at, now) {
  const age = Number(now) - Date.parse(at);
  return age >= -300000 && age < DAY / 4;
}

function verifiedPeriod(evidence, days, minimum, now) {
  const window = evidence?.observedWindows?.[days];
  const units = evidence?.["unitsSold" + days + "Days"];
  const endAge = Date.parse(window?.capturedAt) - Date.parse(window?.endDate);
  return Number.isSafeInteger(units) && units >= minimum &&
    current(window?.capturedAt, now) && endAge >= -DAY && endAge < 3 * DAY &&
    Date.parse(window?.endDate) - Date.parse(window?.startDate) === days * DAY;
}

// The periods overlap. Use the slower rate and count at least one unit
// per active listing, our proposed copy and any known residual source supply.
// This is a conservative screen, not a forecast of an individual sale.
export function fastTurnCheck(find, { annual, sold, active, now, floor, ledger, shippingKnown, settings }) {
  const evidence = find.soldEvidence;
  const blocks = [];
  const block = (code, message) => blocks.push({ code, message });
  const marketplace = find.sourceId === "ebay-purchase";
  const quantity = marketplace ? ("sourceCompetingQuantity" in find ? find.sourceCompetingQuantity : find.sourceRemainingQuantity) : 1;
  const recent = evidence?.velocityEvidence === "verified_window_totals" &&
    evidence.matchConfidence === "high" && verifiedPeriod(evidence, 30, 4, now) &&
    verifiedPeriod(evidence, 90, 12, now) && sold.units30 <= sold.units90 &&
    sold.daysSinceLastSale !== null && sold.daysSinceLastSale >= 0 && sold.daysSinceLastSale <= 14;
  const stockKnown = Number.isSafeInteger(quantity) && quantity > 0;
  const currentSupply = current(active.capturedAt, now) && active.searchComplete &&
    Number.isSafeInteger(active.exactCount) && active.exactCount >= 0 &&
    (active.exactCount === 0 || (floor > 0 && find.lowestActivePriceDestinationVerified === true));
  const coverageDays = currentSupply && recent && stockKnown
    ? Math.ceil(30 * (active.exactCount + quantity) / Math.min(sold.units30, sold.units90 / 3)) : null;
  if (!annual?.listingUnits)
    block("ANNUAL_LISTING_REQUIRED", "Verify 20 sales on one matching New listing in the last year.");
  else if (Math.round((annual.averageSoldPrice - ledger.landedCost) * 100) < MIN_SOLD_PRICE_GAP * 100)
    block("ANNUAL_PRICE_GAP", "Landed cost must be at least $6 below the lowest qualifying annual average.");
  if (!recent) block("RECENT_VELOCITY_REQUIRED", "Verify 12 sales in 90 days, four in 30 days and a sale within 14 days.");
  if (!currentSupply || !stockKnown) block("CURRENT_SUPPLY_REQUIRED", "Verify current competing listings, delivered prices and remaining marketplace stock.");
  if (coverageDays > 30) block("EXCESS_COMPETING_STOCK", "Estimated inventory coverage exceeds 30 days.");
  if (!shippingKnown || !current(find.capturedAt, now) || find.crossListedMusic ||
      (marketplace && !find.shippingDestinationVerified))
    block("FAST_OFFER_REQUIRED", "Confirm current offer, vinyl category and shipping to the destination.");
  const { net, roi } = fastReturnFloors(find, settings);
  if (!(ledger.expectedNetProfit >= net && ledger.roiRatio >= roi))
    block("FAST_RETURN_REQUIRED", "Require at least $" + net + " net and " + Math.round(100 * roi) + "% ROI after costs.");
  return { coverageDays, blocks, passed: blocks.length === 0 };
}
