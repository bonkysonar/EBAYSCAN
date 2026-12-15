export const MIN_ANNUAL_LISTING_UNITS = 20;
export const MIN_SOLD_PRICE_GAP = 6;

// The cheapest qualifying listing sets the ceiling. Pooling low-volume
// listings or averaging in a more expensive pressing would overstate demand.
export function annualListingBenchmark(rows, window, capturedAt) {
  const valid = rows.filter(row => Number.isSafeInteger(row.totalSold) && row.totalSold > 0 &&
    Number.isFinite(row.avgSoldPrice) && row.avgSoldPrice > 0);
  const qualifying = valid.filter(row => row.totalSold >= MIN_ANNUAL_LISTING_UNITS);
  const cheapest = qualifying.sort((a, b) => a.avgSoldPrice - b.avgSoldPrice || b.totalSold - a.totalSold)[0];
  return { ...window, capturedAt, maxListingUnits: Math.max(0, ...valid.map(row => row.totalSold)),
    listingUnits: cheapest?.totalSold ?? null, averageSoldPrice: cheapest?.avgSoldPrice ?? null };
}

export function currentAnnualBenchmark(evidence, now) {
  const value = evidence?.annualListingBenchmark;
  if (!value) return null;
  const age = Number(now) - Date.parse(value?.capturedAt);
  const endAge = Date.parse(value?.capturedAt) - Date.parse(value?.endDate);
  if (evidence?.source !== "ebay-product-research" || evidence.condition !== "new_sealed" ||
      evidence.status !== "validated" || evidence.editionMatchConfirmed === false ||
      !(age >= -300000 && age < 6 * 3600000) ||
      !(endAge >= -86400000 && endAge < 3 * 86400000) ||
      Date.parse(value.endDate) - Date.parse(value.startDate) !== 365 * 86400000 ||
      !Number.isSafeInteger(value.maxListingUnits) || value.maxListingUnits < 0) return null;
  if (value.maxListingUnits < MIN_ANNUAL_LISTING_UNITS)
    return value.listingUnits === null && value.averageSoldPrice === null ? value : null;
  return Number.isSafeInteger(value.listingUnits) && value.listingUnits >= MIN_ANNUAL_LISTING_UNITS &&
    value.listingUnits <= value.maxListingUnits && Number.isFinite(value.averageSoldPrice) && value.averageSoldPrice > 0 ? value : null;
}
