import type { ArbitrageSoldEvidence } from "./types";

export const MIN_ANNUAL_LISTING_UNITS: 20;
export const MIN_SOLD_PRICE_GAP: 6;
export function currentAnnualBenchmark(evidence: ArbitrageSoldEvidence | undefined | null, now: number | Date):
  NonNullable<ArbitrageSoldEvidence["annualListingBenchmark"]> | null;
export function annualListingBenchmark(rows: Array<{ totalSold: number; avgSoldPrice: number }>,
  window: { startDate: string; endDate: string }, capturedAt: string): NonNullable<ArbitrageSoldEvidence["annualListingBenchmark"]>;
