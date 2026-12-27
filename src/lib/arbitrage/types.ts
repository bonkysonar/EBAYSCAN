import type { VinylShopSource } from "./vinylShopSources";
import type { AlbumDemand } from "../../../scripts/lib/albumDemand.mjs";
import type { AlbumPriceBenchmark } from "../../../scripts/lib/albumPriceBenchmark.mjs";

export type ArbitrageDecision = "BUY" | "WATCH" | "REVIEW" | "REJECT";
export type ArbitrageCandidateTier = "A" | "B" | "C" | "WATCH" | "REJECT";
export type ArbitrageOpportunityType = "product_deal" | "sitewide_sale";
export type ArbitrageMatchConfidence = "high" | "medium" | "low" | "unknown";
export type ArbitrageSoldCondition = "new_sealed" | "used" | "unknown";
export type ArbitragePriorityBand = "A" | "B" | "C" | "REJECT";
export type ArbitrageStrategyId = "balanced" | "fast_turn" | "high_margin";
export type ArbitrageUserPreference = "avoid" | "neutral" | "prefer";

export type ArbitrageStrategyOption = {
  demandSupport: "partial" | "qualified" | "unsupported";
  demandQualified: boolean;
  economicsQualified: boolean;
  eligible: boolean;
  estimatedDaysToSell: number | null;
  id: ArbitrageStrategyId;
  label: string;
  maxDaysToSell: number;
  minNetProfitDollars: number;
  minRoiRatio: number;
  netProfitGapDollars: number | null;
  reason: string;
  roiGapRatio: number | null;
  thresholdReasons: string[];
  watchQualified: boolean;
};

export type ArbitragePriorityBreakdown = {
  competitionAndSupply: number;
  demandDurability: number;
  economics: number;
  evergreenPrior: number;
  evidenceQuality: number;
};

export type ArbitrageCostInputs = {
  buyerSalesTaxAmount?: number | null;
  buyerSalesTaxRatePercent?: number | null;
  duty?: number | null;
  fxFees?: number | null;
  inboundShipping?: number | null;
  marketplaceFeeFixed?: number | null;
  marketplaceFeeRate?: number | null;
  otherAcquisitionCosts?: number | null;
  otherSellingCosts?: number | null;
  outboundShipping?: number | null;
  packaging?: number | null;
  promotedListingRate?: number | null;
  returnsReserveAmount?: number | null;
  returnsReserveRate?: number | null;
  taxAmount?: number | null;
  taxRatePercent?: number | null;
};

export type ArbitrageCostLedger = {
  buyerSalesTax?: number;
  buyerSalesTaxRatePercent?: number;
  marketplaceFeeBase?: number | null;
  duty: number;
  expectedNetProfit: number | null;
  expectedResalePrice: number | null;
  fxFees: number;
  inboundShipping: number;
  landedCost: number;
  marketplaceFee: number;
  marketplaceFeeFixed: number;
  marketplaceFeeRate: number;
  marginRatio: number | null;
  otherAcquisitionCosts: number;
  otherSellingCosts: number;
  outboundShipping: number;
  packaging: number;
  promotedListingFee: number;
  promotedListingRate: number;
  purchasePrice: number;
  returnsReserve: number;
  returnsReserveRate: number;
  roiRatio: number | null;
  salesTax: number;
  sellingCosts: number;
  totalCost: number;
};

export type ArbitrageSoldEvidence = {
  annualListingBenchmark?: {
    startDate: string; endDate: string; capturedAt: string; maxListingUnits: number;
    listingUnits: number | null; averageSoldPrice: number | null;
  } | null;
  albumMatchConfirmed?: boolean;
  albumMismatchReasons?: string[];
  artistMatchConfirmed?: boolean;
  artistMismatchReasons?: string[];
  capturedAt?: string | null;
  condition?: ArbitrageSoldCondition;
  conservativeResalePrice?: number | null;
  daysSinceLastSale?: number | null;
  editionMatchConfirmed?: boolean;
  editionMismatchReasons?: string[];
  latestSaleDate?: string | null;
  matchConfidence?: ArbitrageMatchConfidence | number | null;
  priceP25?: number | null;
  salesPerMonth?: number | null;
  source?: string;
  status?: "candidate" | "failed" | "no_rows" | "pending" | "validated";
  supportsMarketplaceSellerRepeatProof?: boolean;
  transactionCount?: number | null;
  unitsSold30Days?: number | null;
  unitsSold90Days?: number | null;
  unitsSold365Days?: number | null;
  unitsSold1095Days?: number | null;
  observedWindow?: { startDate: string; endDate: string } | null;
  observedWindows?: Partial<Record<30 | 90 | 365, {
    startDate: string; endDate: string; capturedAt: string; windowCountIsLowerBound?: boolean;
  }>> | null;
  windowCountIsLowerBound?: boolean;
  velocityEvidence?:
    | "aggregate_last_sale_only"
    | "dated_transactions"
    | "verified_window_totals"
    | "unknown";
};

export type ArbitrageActiveEvidence = {
  capturedAt?: string | null;
  exactMatchedListingCount?: number | null;
  landedPriceCoverageComplete?: boolean;
  landedPriceListingCount?: number | null;
  matchConfidence?: ArbitrageMatchConfidence | number | null;
  rawListingsInspected?: number | null;
  searchComplete?: boolean;
  shippingDestinationVerified?: boolean;
  status?: "available" | "failed" | "no_results";
};

export type ArbitrageSettings = {
  considerationMinNetProfitDollars: number;
  considerationMinRoiRatio: number;
  defaultBuyerSalesTaxRatePercent: number;
  defaultDuty: number;
  defaultFxFees: number;
  defaultInboundShipping: number;
  combinedOrderRecords: number;
  combinedOrderShipping: number;
  defaultMarketplaceFeeFixed: number;
  defaultMarketplaceFeeRate: number;
  defaultOtherAcquisitionCosts: number;
  defaultOtherSellingCosts: number;
  defaultOutboundShipping: number;
  defaultPackaging: number;
  defaultPromotedListingRate: number;
  defaultReturnsReserveAmount: number;
  defaultReturnsReserveRate: number;
  balancedMaxDaysToSell: number;
  balancedMinNetProfitDollars: number;
  balancedMinRoiRatio: number;
  fastTurnMaxDaysToSell: number;
  fastTurnMinNetProfitDollars: number;
  fastTurnMinRoiRatio: number;
  highMarginMaxDaysToSell: number;
  highMarginMinNetProfitDollars: number;
  highMarginMinRoiRatio: number;
  maxActiveListings: number;
  maxActiveListingsForScarceSingle: number;
  maxActiveSupplyMonths: number;
  maxDaysSinceLastSale: number;
  maxEvidenceAgeDays: number;
  maxOfferAgeDays: number;
  minAverageSoldPrice: number;
  minBuyMatchConfidence: number;
  minMarginDollars: number;
  minMarginRatio: number;
  minNetProfitDollars: number;
  minOneSellerSoldCount: number;
  minRoiRatio: number;
  minSalesPerMonth: number;
  minSellThroughRate: number;
  minSoldUnits90Days: number;
  minTotalSoldCount: number;
  minPriorityScoreForBuy: number;
  minPriorityScoreForTest: number;
  sourceTaxRatePercent: number;
  watchMinNetProfitDollars: number;
  watchMinRoiRatio: number;
};

export type ArbitrageFind = {
  requireFastTurn?: boolean;
  sourceRemainingQuantity?: number | null;
  sourceCompetingQuantity?: number | null;
  sourceReportedSold?: number | null;
  crossListedMusic?: boolean;
  checkoutQuote?: {
    captureMethod: "visible_browser"; capturedAt: string; productUrl: string; variantId: string;
    currency: "USD"; quantity: number; unitPrice: number; subtotal: number; shipping: number; tax: number; total: number;
    productTitle: string; variantTitle: string; productLineText: string; costSummaryText: string;
  };
  verifiedCheckoutBasket?: {
    quantity: number; subtotal: number; orderShipping: number; perRecordShipping: number;
    observedTax: number; observedTotal: number; capturedAt: string; sourceUrl: string; modeledCashRequired: number;
  } | null;
  shippingOffer?: { sourceUrl: string; capturedAt: string; minimumSubtotal: number; currency: string; standardShipping: number };
  shippingScenario?: { quantity: number; minimumSubtotal: number; subtotal: number; additionalSpend: number; standardShipping: number; sourceUrl: string; condition: string; singleRecordNetProfit?: number | null } | null;
  historicalResalePrice?: number | null;
  activeResaleCap?: number | null;
  resalePricingScenario?: {
    basis: "sold_and_active_lower_quartile" | "lowest_active_undercut" | "fast_turn_price_cap";
    activeResaleCap: number | null; resalePrice: number | null; lowestActivePrice: number | null;
    quoteCount: number; lowestPriceNetProfit: number | null; lowestPriceRoiRatio: number | null;
    doubleLpShippingAllowance: number | null;
  };
  albumDemand?: AlbumDemand;
  albumPriceBenchmark?: AlbumPriceBenchmark;
  basketScenario?: {
    quantity: number;
    currency: string;
    total: number;
    freeShipping: boolean;
    additionalCash: number;
    eligible: boolean;
    reasons: string[];
  };
  requiresRetailVerification?: boolean;
  physicalFormatConfirmed?: boolean;
  identityStatus?: "resolved" | "unresolved";
  identitySource?: string;
  recordFormat?: string;
  available?: boolean;
  preorder?: boolean;
  advertisedPurchasePrice?: number;
  campaignTerms?: Record<string, unknown>;
  campaignChecks?: Array<{ campaignId: string; reasons: string[] }>;
  retailVerification?: {
    status: "verified" | "needs_confirmation" | "failed" | "unavailable";
    checkedAt: string;
    reason: string;
    advertisedPrice?: number;
    expectedPrice?: number;
    currency?: string;
    captureMethod?: string;
    retailerId?: string;
    productId?: string;
    condition?: string;
    sellerText?: string;
    fulfillerText?: string;
  };
  learningEvidenceRevision?: string;
  learningSuppressed?: boolean;
  feedbackReceipt?: {
    listRank: number | null;
    run: string;
    key: string;
    observation: string;
    expiresAt: string;
    signature: string;
  };

  activeEvidence?: ArbitrageActiveEvidence;
  activeListingCount?: number | null;
  activeListingCountIsExactMatch?: boolean;
  appliedSaleCampaignId?: string | null;
  saleCode?: string | null;
  appliedSaleCode?: string | null;
  appliedSaleDiscountPercent?: number | null;
  appliedSaleEvidence?: string | null;
  appliedSaleScope?: string | null;
  appliedSaleUrl?: string | null;
  artist: string;
  artistSoldUnits365Days?: number | null;
  artistSoldUnits1095Days?: number | null;
  externalEvergreenScore?: number | null;
  userEvergreenPreference?: ArbitrageUserPreference;
  averageSoldPrice?: number | null;
  averageSoldShipping?: number | null;
  barcode?: string | null;
  candidateReasons?: string[];
  candidateScore?: number;
  candidateTier?: ArbitrageCandidateTier;
  capturedAt: string;
  retailObservedAt?: string;
  retailObservationMethod?: "visible_browser" | "visible_browser_catalog" | "visible_browser_retailer_offer" | "public_page_reader";
  retailerOfferObservation?: Record<string, unknown>;
  retailObservationUrl?: string;
  condition?: string;
  conservativeResalePrice?: number | null;
  costs?: ArbitrageCostInputs;
  currencyConversionRate?: number | null;
  currencyConversionUpdatedAt?: string | null;
  daysSinceLastSale?: number | null;
  dismissedAt?: string;
  discoveryUrl?: string | null;
  ebayActiveEditionIdentity?: {
    colors?: string[];
    format?: string | null;
    key?: string;
    retailerExclusive?: string | null;
    signals?: string[];
  };
  ebayResearchKeyword?: string;
  ebayResearchKeywordVariants?: string[];
  ebayResearchLatestSaleDate?: string | null;
  ebayResearchRows?: Array<{
    avgShipping?: number | null;
    avgSoldPrice?: number | null;
    dateLastSold?: string | null;
    itemSales?: number | null;
    title: string;
    totalSold: number;
  }>;
  ebayResearchStatus?: "failed" | "no_rows" | "pending" | "validated";
  limitedSearchWindows?: number[];
  ebayResearchSearchComplete?: boolean;
  ebayResearchCompletionVersion?: number;
  ebayResearchUpdatedAt?: string;
  ebayResearchUrl?: string;
  ebaySoldCondition?: ArbitrageSoldCondition;
  ebaySoldMatchConfidence?: ArbitrageMatchConfidence | number | null;
  ebayActiveListings?: Array<{
    condition?: string;
    currency?: string;
    editionSignals?: string[];
    id?: string;
    itemUrl?: string;
    matchConfidence?: ArbitrageMatchConfidence;
    matchScore?: number;
    matchedVariant?: string;
    price: number;
    shippingPrice: number;
    title: string;
    totalPrice: number;
  }>;
  ebayActiveSearchError?: string;
  ebayActiveMatchingVersion?: number;
  ebayActiveDestinationKey?: string;
  ebayActiveProfileKey?: string;
  ebayActiveSearchKeyword?: string;
  ebayActiveSearchStatus?: "available" | "failed" | "no_results";
  ebayActiveSearchUpdatedAt?: string;
  ebayActiveSearchUrl?: string;
  ebayActiveSearchVariants?: string[];
  ebayActiveMatchConfidence?: ArbitrageMatchConfidence | number | null;
  ebayActiveRawListingsInspected?: number | null;
  ebayActiveSearchComplete?: boolean;
  exactActiveListingCount?: number | null;
  id: string;
  lowestActiveItemPrice?: number | null;
  lowestActivePrice?: number | null;
  lowestActivePriceDestinationVerified?: boolean;
  lowestActiveShippingPrice?: number | null;
  lowestActiveTitle?: string;
  lowestActiveUrl?: string;
  latestSoldDate?: string | null;
  listPrice?: number | null;
  longTermSalesPerMonth?: number | null;
  longTermSupplyMonths?: number | null;
  notes?: string[];
  oneSellerSoldCount?: number | null;
  opportunityType?: ArbitrageOpportunityType;
  productResearchRows?: Array<{
    avgShipping?: number | null;
    avgSoldPrice?: number | null;
    dateLastSold?: string | null;
    itemSales?: number | null;
    title: string;
    totalSold: number;
  }>;
  purchasePrice: number;
  purchasePriceIncludesShipping?: boolean;
  purchaseOfferVerification?:
    | "campaign_advertised"
    | "direct_retailer"
    | "discovery_lead"
    | "official_api";
  purchaseRetailerDomain?: string;
  purchaseRetailerName?: string;
  purchasePriceUsd?: number | null;
  quantityAvailable?: number | null;
  retailerBadges?: string[];
  retailerBestSeller?: boolean;
  retailerCustomerPick?: boolean;
  retailerRating?: number | null;
  retailerReviewCount?: number | null;
  retailerSellerName?: string | null;
  retailerSoldBySource?: boolean | null;
  endedAt?: string | null;
  lastSeenAt?: string;
  saleScope?: string;
  saleSignal?: string;
  saleCampaignId?: string;
  saleConsecutiveSeenCount?: number;
  saleContentHash?: string;
  saleDiscountPercent?: number | null;
  saleDiscountQualifier?: "exact" | "up_to";
  saleEvidence?: string;
  saleEvidenceHash?: string;
  saleFailureCount?: number;
  saleFingerprint?: string;
  saleLastCheckedAt?: string;
  saleMissCount?: number;
  saleObservedThisRun?: boolean;
  reopenedAt?: string | null;
  saleScanCount?: number;
  saleStatus?:
    | "changed"
    | "ended"
    | "evergreen"
    | "new"
    | "ongoing"
    | "unknown";
  saleVerification?: "discovery-lead" | "retailer-page";
  firstSeenAt?: string;
  sourceId: VinylShopSource["id"] | string;
  sourceDiscountPercent?: number | null;
  sourceCurrency?: string | null;
  sourceCountry?: string | null;
  sourceDefaultDiscountThreshold?: number | null;
  sourceGroup?: string | null;
  sourceMinNetProfit?: number | null;
  sourceMinROI?: number | null;
  sourceName: string;
  sourceNoiseLevel?: string | null;
  sourceListingTitle?: string;
  sourceOriginalPrice?: number | null;
  sourceItemPrice?: number | null;
  sourceShippingPrice?: number | null;
  sourcePublishedAt?: string | null;
  sourcePriority?: number | null;
  sourceRetailType?: string | null;
  sourceSaleLikelihood?: string | null;
  sourceUrl: string;
  status?: ArbitrageDecision;
  soldEvidence?: ArbitrageSoldEvidence;
  soldUnits30Days?: number | null;
  soldUnits90Days?: number | null;
  soldUnits365Days?: number | null;
  soldUnits1095Days?: number | null;
  salesPerMonth?: number | null;
  sellerAccountType?: string | null;
  sellerFeedbackPercentage?: number | null;
  sellerFeedbackScore?: number | null;
  sellThroughRate?: number | null;
  shopifyVariantId?: number | string | null;
  shopifyVariantTitle?: string | null;
  retailEditionText?: string | null;
  retailCatalogNumber?: string | null;
  sku?: string | null;
  activeSupplyMonths?: number | null;
  title: string;
  totalSoldCount?: number | null;
};

export type ArbitrageScoredFind = ArbitrageFind & {
  combinedShipping?: {
    orderRecords: number;
    orderShipping: number;
    perRecordShipping: number;
    singleRecordInboundShipping: number;
    singleRecordNetProfit: number | null;
  } | null;
  allInCost: number;
  cashReturnPer30Days: number | null;
  candidateReasons: string[];
  candidateScore: number;
  candidateTier: ArbitrageCandidateTier;
  costLedger: ArbitrageCostLedger;
  decision: ArbitrageDecision;
  currencyConversionRequired?: boolean;
  estimatedDaysToSell: number | null;
  evaluationVersion: number;
  estimatedMargin: number | null;
  expectedNetProfit: number | null;
  inventoryCoverageDays?: number | null;
  gates: {
    annualDemand?: boolean;
    fastTurn?: boolean;
    activeEvidence: boolean;
    demand: boolean;
    economics: boolean;
    evidenceFreshness: boolean;
    matchConfidence: boolean;
    offerFreshness: boolean;
    purchaseOffer: boolean;
    soldEvidence: boolean;
    supply: boolean;
  };
  marginRatio: number | null;
  longTermSalesPerMonth: number | null;
  longTermSupplyMonths: number | null;
  priorityBand: ArbitragePriorityBand;
  priorityBreakdown: ArbitragePriorityBreakdown;
  priorityScore: number;
  profitPer30Days: number | null;
  reasonCodes: string[];
  recommendedMaxPurchasePrice: number | null;
  recommendedStrategy: ArbitrageStrategyId | null;
  reasons: string[];
  roiRatio: number | null;
  strategyOptions: ArbitrageStrategyOption[];
};

export type ArbitrageRunQuality = {
  blockedSourceCount: number;
  directCatalogCoverageCount: number;
  directCatalogCoverageRate: number;
  directProductiveRate: number;
  directProductiveSourceCount: number;
  directSalePageCoverageCount: number;
  directSalePageCoverageRate: number;
  directSourceCount: number;
  minimumDirectCatalogCoverageRate: number;
  minimumDirectProductiveRate: number;
  parserEmptySourceCount: number;
  publishable: boolean;
  reasons: string[];
  status: "blocked" | "degraded" | "healthy";
  targetDirectCatalogCoverageRate: number;
  targetDirectProductiveRate: number;
  targetDirectSalePageCoverageRate: number;
};

export type ArbitrageRunManifest = {
  arguments?: Record<string, boolean | number | string>;
  completedAt?: string;
  requestedSourceIds?: string[];
  scannedSourceCount?: number;
  scannerVersion?: string;
  sourceCatalogCount?: number;
  startedAt?: string;
};

export type ArbitrageResearchProgress = {
  excluded?: number;
  selected?: number;
  coverage?: "partial" | "complete";
  scope?: "visible_report";
  planned: number;
  completed: number;
  validated: number;
  noRows: number;
  limitedCoverage?: number;
  failed: number;
  pending: number;
  researchedRows: number;
  limit: number;
  outsidePlan: number;
  complete: boolean;
  status: "not_needed" | "complete" | "incomplete";
};

export type ArbitrageResearchQueue = {
  excluded?: number;
  coverage?: "partial" | "complete";
  completeWithRedactedRows?: number;
  offers: number; distinctQueries: number; tasks: number; reused: number;
  repair: number; refresh: number; pending: number; retryLater: number;
  scheduled: number; deferred: number; editionReviews: number;
};

export type ArbitrageImportPayload = {
  researchExclusions?: Array<{runId: string; findId: string; candidateIdentity: string; slot?: number; label?: string;
    reason: "unverifiable_sold_controls" | "unverifiable_edition" | "unverifiable_active";
    outcome: "excluded_unpriceable"; reviewedAt: string; recoveryAttempted: true; evidenceVerified: false}>;
  researchCoverage?: {status: "partial" | "complete"; excluded: number; limitedCoverage?: number; reason: string};
  discoveryAudit?: {
    status: string;
    searches: Array<{ query: string; url: string; capturedAt: string; status: string; resultCount: number }>;
    leads: Array<{ url: string; title: string; status: string; sourceId: string | null; capturedAt: string }>;
    newRetailerLeads: Array<{ url: string; title: string; status: string; capturedAt: string }>;
  };
  researchProgress?: ArbitrageResearchProgress;
  researchCohort?: {
    version: 1;
    policy: string;
    discovered: number;
    selected: number;
    deferred: number;
    freshDealSelected: number;
    limit: number | null;
  };
  backupResearch?: { slot: 1 | 2 | 3; outcome: "blocked_unpriced"; label?: string };
  latestUpdateResearchProgress?: ArbitrageResearchProgress;
  researchFirstWindowDays?: number;
  latestUpdateResearchQueue?: ArbitrageResearchQueue;
  researchQueue?: ArbitrageResearchQueue;
  publicationMode?: "full" | "source_updates" | "evidence_updates";
  evidenceUpdateVersion?: number;
  evidenceUpdates?: {
    scope: "album_price_benchmarks";
    baseRunId: string;
    updatedFindIds?: string[];
    preparedAt?: string;
  };
  sourceUpdateVersion?: number;
  sourceUpdates?: {
    version: 1;
    updatedSourceIds: string[];
    retainedSourceIds: string[];
    lastBroadScanAt: string | null;
    lastBroadAttemptAt: string | null;
  };
  funnel?: Record<string, unknown>;
  publishedAt?: string;

  createdAt: string;
  finds: ArbitrageFind[];
  phase?: "final" | "scan" | string;
  publicationStatus?: "final" | "provisional" | string;
  runId?: string;
  runManifest?: ArbitrageRunManifest;
  runMode?: string;
  runQuality?: ArbitrageRunQuality;
  saleCampaignLedger?: unknown;
  saleEvents?: ArbitrageFind[];
  saleLifecycleSummary?: unknown;
  saleObservations?: ArbitrageFind[];
  schemaVersion?: number;
  source?: string;
  sourceReports?: Array<Record<string, unknown>>;
  summary?: Record<string, unknown>;
};
