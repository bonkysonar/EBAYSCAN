export type ResearchPlanEntry = {
  artist: string;
  capturedAt: string;
  findId: string;
  sourceId: string;
  sourceListingTitle?: string;
  title: string;
  variants: Array<{
    identitySignals: string[];
    kind: "exact" | "barcode" | "base";
    publicSoldUrl: string;
    query: string;
    url: string;
  }>;
};

export function buildProductResearchPlan(
  finds: Array<Record<string, unknown>>,
  options?: { maxEntries?: number },
): ResearchPlanEntry[];
export function buildProductResearchUrl(query: string): string;
export function buildPublicSoldSearchUrl(query: string): string;
export function curateResearchForFind(
  find: Record<string, unknown>,
  rawResearch: unknown,
  now?: Date,
): Record<string, unknown>;
export function parseProductResearchRow(row: unknown): Record<string, unknown>;
export function resetPressingSoldEvidence(find: Record<string, unknown>): Record<string, unknown>;
export function resetPressingActiveEvidence(find: Record<string, unknown>): Record<string, unknown>;
export function productResearchRowMatchScore(
  find: Record<string, unknown>,
  rowTitle: string,
): number;
export function researchVariants(find: Record<string, unknown>): string[];

export function researchCheckpointComplete(
  planEntry: ResearchPlanEntry,
  entry: any,
  now?: Date,
  firstWindowDays?: number,
  runId?: string,
): boolean;
