export function retailEligibility(find?: Record<string, any>): {
  eligible: boolean;
  reason: string | null;
};
export function deepDiscountCredit(html: string, product: Record<string, any>): string | null;
export function shopifyIdentity(
  product: Record<string, any>,
  variant?: Record<string, any>,
  source?: Record<string, any>,
): {
  physicalFormatConfirmed: boolean;
  artist: string;
  title: string;
  identityStatus: "resolved" | "unresolved";
  identitySource: string;
  recordFormat: string;
  preorder: boolean;
  releaseDate: string | null;
  retailEditionText?: string | null;
  retailCatalogNumber?: string | null;
};
export function isVariantDescription(value: unknown): boolean;
export function hasResearchableRetailIdentity(find?: Record<string, any>): boolean;

export function retailerArtistConflict(
  artist: unknown,
  sourceName: unknown,
): boolean;
export function retailRecordFormat(
  find?: Record<string, any>,
): "vinyl" | "non_vinyl" | "unknown";
