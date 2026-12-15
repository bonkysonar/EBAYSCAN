// Synthetic exact-listing evidence for tests whose subject is a different BUY gate.
export function annualEvidence(capturedAt: string, averageSoldPrice: number, units = 30) {
  const dateBefore = (days: number) => new Date(Date.parse(capturedAt) - days * 86400000).toISOString().slice(0, 10);
  return {
    source: "ebay-product-research", velocityEvidence: "verified_window_totals" as const,
    observedWindow: { startDate: dateBefore(90), endDate: dateBefore(0) },
    annualListingBenchmark: { startDate: dateBefore(365), endDate: dateBefore(0), capturedAt,
      listingUnits: units, maxListingUnits: units, averageSoldPrice },
  };
}
