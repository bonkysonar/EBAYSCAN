import type { ArbitrageFind } from "./types";
export function guideLinks(query: string, barcode?: string | null): [string,string][];
export function priceScreen(find: Partial<ArbitrageFind>, delivered?: number): {
  landedCost: number;
  deliveredTarget: number;
  annualItemTarget: number;
  inboundShipping: number;
  shippingAssumed: boolean;
  scenario: {ceiling: number | null; net: number; roi: number; clears: boolean} | null;
} | null;
