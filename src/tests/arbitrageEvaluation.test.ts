import { applyCampaignOffers } from "../../scripts/lib/campaignOffers.mjs";
import { describe, expect, it } from "vitest";
import {
  buildCostLedger,
  candidateTierRank,
  defaultArbitrageSettings,
  evaluateOpportunity as evaluateNodeOpportunity,
} from "../lib/arbitrage/evaluateOpportunity.mjs";
import {
  evaluateOpportunity as evaluateTypedOpportunity,
  scoreArbitrageFind,
} from "../lib/arbitrage/rules";
import type { ArbitrageFind } from "../lib/arbitrage/types";
import { purchaseOfferVerificationForSource } from "../../scripts/lib/candidatePipeline.mjs";

const NOW = "2026-07-15T12:00:00.000Z";
const evaluateOpportunity = evaluateNodeOpportunity;

function validatedFind(overrides: Partial<ArbitrageFind> = {}): ArbitrageFind {
  return {
    activeEvidence: {
      capturedAt: "2026-07-15T10:00:00.000Z",
      exactMatchedListingCount: 3,
      matchConfidence: "high",
      rawListingsInspected: 100,
      searchComplete: true,
      status: "available",
    },
    artist: "Test Artist",
    capturedAt: "2026-07-15T09:00:00.000Z",
    condition: "new/sealed",
    conservativeResalePrice: 40,
    costs: { inboundShipping: 0 },
    ebayActiveSearchStatus: "available",
    ebayResearchStatus: "validated",
    id: "validated-test",
    purchasePrice: 10,
    purchaseOfferVerification: "direct_retailer",
    sourceCurrency: "USD",
    soldEvidence: {
      capturedAt: "2026-07-15T10:00:00.000Z",
      condition: "new_sealed",
      conservativeResalePrice: 40,
      latestSaleDate: "2026-07-12",
      matchConfidence: "high",
      source: "ebay-product-research",
      velocityEvidence: "verified_window_totals",
      observedWindow: { startDate: "2026-04-16", endDate: "2026-07-15" },
      annualListingBenchmark: { startDate: "2025-07-15", endDate: "2026-07-15", capturedAt: "2026-07-15T10:00:00Z",
        maxListingUnits: 30, listingUnits: 30, averageSoldPrice: 40 },
      status: "validated",
      unitsSold30Days: 5,
      unitsSold90Days: 12,
      unitsSold365Days: 30,
    },
    sourceId: "test",
    sourceName: "Test Store",
    sourceUrl: "https://example.test/record",
    title: "Test Album",
    ...overrides,
  };
}

describe("canonical arbitrage evaluation", () => {
  it("uses the current 3% new/sealed promotion policy while preserving explicit 6% overrides", () => {
    const baseline = evaluateOpportunity(validatedFind(), {}, NOW);
    const perOffer = evaluateOpportunity(validatedFind({ costs: { inboundShipping: 0, promotedListingRate: 0.06 } }), {}, NOW);
    const configured = evaluateOpportunity(validatedFind(), { defaultPromotedListingRate: 0.06 }, NOW);
    expect(defaultArbitrageSettings.defaultPromotedListingRate).toBe(0.03);
    expect(baseline.costLedger.promotedListingRate).toBe(0.03);
    expect(baseline.costLedger.promotedListingFee).toBe(1.31); // $40 delivered + $3.80 buyer tax, rounded to cents.
    expect(perOffer.costLedger.promotedListingRate).toBe(0.06);
    expect(configured.costLedger).toEqual(perOffer.costLedger);
    expect(perOffer.costLedger.promotedListingFee).toBe(2.63);
    expect(baseline.costLedger.marketplaceFee).toBe(perOffer.costLedger.marketplaceFee);
    expect(baseline.gates).toEqual(perOffer.gates);
  });
  it("offsets buyer-paid postage once and charges fees on withheld buyer tax", () => {
    // Synthetic $30 item + $4.39 shipping, with an exact $2.58 buyer-tax quote.
    const ledger = buildCostLedger(0, 34.39, {
      inboundShipping: 0, taxAmount: 0, buyerSalesTaxAmount: 2.58,
      outboundShipping: 4.39, packaging: 0, promotedListingRate: 0,
      returnsReserveRate: 0,
    });
    expect(ledger.marketplaceFeeBase).toBe(36.97);
    expect(ledger.marketplaceFee).toBe(5.10);
    expect(ledger.expectedNetProfit).toBe(24.90);
    expect(ledger.expectedResalePrice).toBe(34.39);
  });

  it("includes buyer tax in promoted fees without treating the tax as earnings", () => {
    const ledger = buildCostLedger(0, 50, {
      inboundShipping: 0, taxAmount: 0, buyerSalesTaxRatePercent: 10,
      outboundShipping: 0, packaging: 0, returnsReserveRate: 0,
    });
    expect(ledger.buyerSalesTax).toBe(5);
    expect(ledger.promotedListingFee).toBe(1.65); // $55 fee base at the current 3% policy.
    expect(ledger.expectedNetProfit).toBe(40.96);
  });
  it("allocates a same-shop order while retaining tax and the single-record comparison", () => {
    const find = validatedFind({ costs: {}, sourceCountry: "US" });
    const single = evaluateOpportunity(find, {}, NOW);
    const combined = evaluateOpportunity(find, { combinedOrderRecords: 3, combinedOrderShipping: 7 }, NOW);
    expect(combined.costLedger.inboundShipping).toBe(2.34);
    expect(combined.costLedger.salesTax).toBe(single.costLedger.salesTax);
    expect(combined.expectedNetProfit).toBeCloseTo(single.expectedNetProfit! + 2.66, 2);
    expect(combined.combinedShipping).toEqual({ orderRecords: 3, orderShipping: 7,
      perRecordShipping: 2.34, singleRecordInboundShipping: 5, singleRecordNetProfit: single.expectedNetProfit });
    expect(combined.recommendedMaxPurchasePrice).toBeGreaterThan(single.recommendedMaxPurchasePrice!);
    expect(combined.soldUnits90Days).toBe(single.soldUnits90Days);
  });

  it("does not replace quoted shipping, eBay offers, or international shipping with the combined estimate", () => {
    const settings = { combinedOrderRecords: 5, combinedOrderShipping: 7 };
    for (const overrides of [
      { costs: { inboundShipping: 0 }, sourceCountry: "US" },
      { costs: { inboundShipping: 9 }, sourceCountry: "US" },
      { costs: {}, sourceCountry: "UK" },
      { costs: {}, sourceCountry: undefined },
      { costs: {}, sourceCountry: "US", sourceId: "ebay" },
    ]) {
      const find = validatedFind(overrides);
      const combined = evaluateOpportunity(find, settings, NOW);
      expect(combined.costLedger).toEqual(evaluateOpportunity(find, {}, NOW).costLedger);
      expect(combined.combinedShipping).toBeNull();
    }
  });

  it("ignores invalid combined-order assumptions and never upgrades missing sales evidence", () => {
    const find = validatedFind({ costs: {}, sourceCountry: "US" });
    for (const settings of [
      { combinedOrderRecords: 0 }, { combinedOrderRecords: 2.5 },
      { combinedOrderRecords: 101 }, { combinedOrderRecords: 3, combinedOrderShipping: -1 },
      { combinedOrderRecords: 3, combinedOrderShipping: Number.NaN },
    ]) expect(evaluateOpportunity(find, settings, NOW).costLedger.inboundShipping).toBe(5);
    const noEvidence = evaluateOpportunity({ ...find, soldEvidence: undefined, conservativeResalePrice: undefined },
      { combinedOrderRecords: 5, combinedOrderShipping: 7 }, NOW);
    expect(noEvidence.gates.soldEvidence).toBe(false);
    expect(noEvidence.decision).not.toBe("BUY");
  });

  it("returns the same result through the Node scanner API and the typed React wrapper", () => {
    expect(
      evaluateTypedOpportunity(validatedFind(), defaultArbitrageSettings, NOW),
    ).toEqual(
      evaluateNodeOpportunity(validatedFind(), defaultArbitrageSettings, NOW),
    );
  });

  it("buys only when exact, fresh demand and full-cost economics clear every gate", () => {
    const result = evaluateOpportunity(
      validatedFind(),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("BUY");
    expect(result.candidateTier).toBe("A");
    expect(result.gates).toEqual({
      annualDemand: true,
      activeEvidence: true,
      demand: true,
      economics: true,
      evidenceFreshness: true,
      matchConfidence: true,
      offerFreshness: true,
      purchaseOffer: true,
      soldEvidence: true,
      supply: true,
    });
    expect(result.expectedNetProfit).toBe(15.19);
    expect(result.roiRatio).toBeCloseTo(1.3872, 4);
    expect(result.sellThroughRate).toBe(0.8);
    expect(result.activeSupplyMonths).toBe(0.75);
    expect(result.status).toBe("BUY");
  });

  it.each(["campaign_advertised", "discovery_lead"] as const)(
    "keeps an otherwise qualified %s acquisition offer in review until its live price is confirmed",
    (purchaseOfferVerification) => {
      const result = evaluateOpportunity(
        validatedFind({ purchaseOfferVerification }),
        defaultArbitrageSettings,
        NOW,
      );

      expect(result.decision).toBe("REVIEW");
      expect(result.gates.purchaseOffer).toBe(false);
      expect(result.reasonCodes).toContain("ACQUISITION_OFFER_UNVERIFIED");
      expect(result.reasons.join(" ")).toContain(
        "confirm the live retailer price",
      );
    },
  );

  it.each([undefined, "shipping_unverified", "direct-retailer"])(
    "fails closed for missing or unknown acquisition provenance (%s)",
    (purchaseOfferVerification) => {
      const result = evaluateOpportunity(
        {
          ...validatedFind(),
          purchaseOfferVerification,
        } as unknown as ArbitrageFind,
        defaultArbitrageSettings,
        NOW,
      );

      expect(result.decision).toBe("REVIEW");
      expect(result.reasonCodes).toContain("ACQUISITION_OFFER_UNVERIFIED");
    },
  );

  it("keeps campaign-adjusted and discovery-pipeline prices out of automatic BUY", () => {
    const [campaignCandidate] = applyCampaignOffers(
      [
        {
          ...validatedFind(),
          collectionContext: "summer-sale",
          purchasePrice: 20,
        },
      ],
      [
        {
          campaignTerms: {
            version: 1,
            kind: "percent",
            stacking: "unknown",
            priceMode: "advertised",
          },
          discountPercent: 50,
          evidence: "50% off all vinyl",
          scope: "vinyl-wide",
          sourceId: "test",
          sourceUrl: "https://example.test/collections/summer-sale",
          verification: "retailer-page",
        },
      ],
    );
    const discoveryCandidate = {
      ...validatedFind(),
      purchaseOfferVerification: purchaseOfferVerificationForSource(
        {},
        { crawlType: "deal-aggregator", id: "deal-feed" },
      ),
    };
    const unverifiedTargetMarketplaceCandidate = {
      ...validatedFind(),
      purchaseOfferVerification: purchaseOfferVerificationForSource(
        { retailerSoldBySource: null },
        { id: "target", retailSourceType: "marketplace_retailer" },
      ),
    };
    const unverifiedEbayCandidate = {
      ...validatedFind(),
      purchaseOfferVerification: purchaseOfferVerificationForSource(
        {},
        { id: "ebay-purchase", retailSourceType: "marketplace_retailer" },
      ),
    };

    for (const candidate of [
      campaignCandidate,
      discoveryCandidate,
      unverifiedTargetMarketplaceCandidate,
      unverifiedEbayCandidate,
    ]) {
      const result = evaluateOpportunity(
        candidate,
        defaultArbitrageSettings,
        NOW,
      );
      expect(result.decision).toBe("REVIEW");
      expect(result.reasonCodes).toContain("ACQUISITION_OFFER_UNVERIFIED");
    }
  });

  it("allows a smaller margin when the record qualifies for the fast-turn option", () => {
    const result = evaluateOpportunity(
      validatedFind({
        // Keep this strategy-boundary scenario below the $7 balanced floor.
        costs: { inboundShipping: 0, promotedListingRate: 0.06 },
        conservativeResalePrice: 30,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          conservativeResalePrice: 30,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("BUY");
    expect(result.gates.demand).toBe(true);
    expect(result.gates.economics).toBe(true);
    expect(result.expectedNetProfit).toBe(6.22);
    expect(result.recommendedStrategy).toBe("fast_turn");
    expect(
      result.strategyOptions.find((option) => option.id === "fast_turn"),
    ).toMatchObject({
      economicsQualified: true,
      eligible: true,
      minNetProfitDollars: 4,
    });
  });

  it("uses strict source floors only for the slower high-margin option", () => {
    const result = evaluateOpportunity(
      validatedFind({
        sourceMinNetProfit: 15,
        sourceMinROI: 1.5,
      }),
      {
        ...defaultArbitrageSettings,
        minNetProfitDollars: 1,
        minRoiRatio: 0.05,
      },
      NOW,
    );

    expect(result.expectedNetProfit).toBe(15.19);
    expect(result.roiRatio).toBeCloseTo(1.3872, 4);
    expect(result.gates.economics).toBe(true);
    expect(result.decision).toBe("BUY");
    expect(
      result.strategyOptions.find((option) => option.id === "high_margin"),
    ).toMatchObject({
      economicsQualified: false,
      minNetProfitDollars: 15,
      minRoiRatio: 1.5,
    });
  });

  it("withholds a purchase target for a profitable slow mover with only two annual sales", () => {
    const result = evaluateOpportunity(
      validatedFind({
        // Explicit allowance keeps the fixture $1.13 below its $15 floor.
        costs: { inboundShipping: 0, promotedListingRate: 0.06 },
        soldEvidence: {
          capturedAt: "2026-07-15T10:00:00.000Z",
          condition: "new_sealed",
          conservativeResalePrice: 40,
          latestSaleDate: "2026-05-01",
          matchConfidence: "high",
          source: "local-own-sales-history",
          status: "validated",
          unitsSold30Days: 0,
          unitsSold90Days: 1,
          unitsSold365Days: 2,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REJECT");
    expect(result.gates.economics).toBe(true);
    expect(result.gates.demand).toBe(false);
    expect(result.reasonCodes).toContain("DEMAND_GATE_FAILED");
    expect(result.reasonCodes).toContain("ANNUAL_LISTING_RESEARCH_NEEDED");
    expect(
      result.strategyOptions.find((option) => option.id === "high_margin"),
    ).toMatchObject({
      demandSupport: "partial",
      economicsQualified: false,
      minNetProfitDollars: 15,
      minRoiRatio: 0.6,
      netProfitGapDollars: 1.13,
      watchQualified: true,
    });
  });

  it("rejects a slow mover when it is not close to the larger margin cushion", () => {
    const result = evaluateOpportunity(
      validatedFind({
        purchasePrice: 20,
        soldEvidence: {
          capturedAt: "2026-07-15T10:00:00.000Z",
          condition: "new_sealed",
          conservativeResalePrice: 40,
          latestSaleDate: "2026-05-01",
          matchConfidence: "high",
          source: "local-own-sales-history",
          status: "validated",
          unitsSold30Days: 0,
          unitsSold90Days: 1,
          unitsSold365Days: 2,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REJECT");
    expect(result.reasonCodes).toContain("DEMAND_GATE_FAILED");
    expect(
      result.strategyOptions.find((option) => option.id === "high_margin"),
    ).toMatchObject({
      demandSupport: "partial",
      economicsQualified: false,
      watchQualified: false,
    });
  });

  it("derives demand and supply from canonical evidence before stale summary fields", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          exactMatchedListingCount: 50,
        },
        activeSupplyMonths: 1,
        salesPerMonth: 10,
        sellThroughRate: 0.9,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          salesPerMonth: undefined,
          unitsSold90Days: 3,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REJECT");
    expect(result.salesPerMonth).toBe(1);
    expect(result.sellThroughRate).toBeCloseTo(3 / 53, 4);
    expect(result.activeSupplyMonths).toBe(50);
    expect(result.gates.demand).toBe(false);
    expect(result.gates.supply).toBe(false);
  });

  it("keeps excessive exact supply in review when sold velocity is incomplete", () => {
    const result = evaluateOpportunity(
      {
        ...validatedFind(),
        soldEvidence: {
          capturedAt: "2026-07-15T00:00:00.000Z",
          condition: "new_sealed",
          matchConfidence: "unknown",
          status: "pending",
          velocityEvidence: "unknown",
        },
        activeEvidence: {
          capturedAt: "2026-07-15T00:00:00.000Z",
          exactMatchedListingCount: 99,
          matchConfidence: "high",
          rawListingsInspected: 256,
          searchComplete: true,
          status: "available",
        },
      },
      {},
      "2026-07-16T00:00:00.000Z",
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.reasonCodes).not.toContain("SUPPLY_HARD_FAIL");
  });

  it("rejects an exact active market already priced at or below the source buy cost", () => {
    const result = evaluateOpportunity(
      {
        ...validatedFind({
          lowestActivePrice: 9,
          purchasePrice: 10,
        }),
        soldEvidence: {
          capturedAt: "2026-07-15T00:00:00.000Z",
          condition: "new_sealed",
          matchConfidence: "unknown",
          status: "pending",
          velocityEvidence: "unknown",
        },
      },
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REJECT");
    expect(result.reasonCodes).toContain("ACTIVE_MARKET_BELOW_BUY_COST");
    expect(result.reasons).toContainEqual(
      expect.stringContaining(
        "active-market floor ($9.00) is already at or below the source buy price ($10.00)",
      ),
    );
  });

  it("does not use a higher active listing price as positive sold evidence", () => {
    const result = evaluateOpportunity(
      {
        ...validatedFind({
          lowestActivePrice: 12,
          purchasePrice: 10,
        }),
        soldEvidence: {
          capturedAt: "2026-07-15T00:00:00.000Z",
          condition: "new_sealed",
          matchConfidence: "unknown",
          status: "pending",
          velocityEvidence: "unknown",
        },
      },
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.reasonCodes).toContain("SOLD_EVIDENCE_INCOMPLETE");
    expect(result.reasonCodes).not.toContain("ACTIVE_MARKET_BELOW_BUY_COST");
  });

  it("does not reject a crowded listing market when validated velocity still implies a fast turn", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          exactMatchedListingCount: 64,
        },
        soldEvidence: {
          ...validatedFind().soldEvidence,
          unitsSold30Days: 100,
          unitsSold90Days: 300,
          unitsSold365Days: 500,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.estimatedDaysToSell).toBeLessThan(
      defaultArbitrageSettings.fastTurnMaxDaysToSell,
    );
    expect(result.decision).not.toBe("REJECT");
    expect(result.reasonCodes).not.toContain("SUPPLY_HARD_FAIL");
  });

  it("rejects excessive exact supply when validated long-term velocity implies a very slow turn", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          exactMatchedListingCount: 64,
        },
        soldEvidence: {
          ...validatedFind().soldEvidence,
          latestSaleDate: "2026-06-01",
          unitsSold30Days: 0,
          unitsSold90Days: 0,
          unitsSold365Days: 1,
          unitsSold1095Days: 2,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.estimatedDaysToSell).toBeNull();
    expect(result.decision).toBe("REJECT");
    expect(result.reasonCodes).toContain("SUPPLY_HARD_FAIL");
  });

  it("recomputes recency and can route an older sale to the slower high-margin option", () => {
    const result = evaluateOpportunity(
      validatedFind({
        daysSinceLastSale: 0,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          daysSinceLastSale: 0,
          latestSaleDate: "2026-05-01",
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.daysSinceLastSale).toBe(75);
    expect(result.gates.demand).toBe(true);
    expect(result.decision).toBe("BUY");
    expect(result.recommendedStrategy).toBe("high_margin");
  });

  it("does not treat an aggregate total with one latest-sale date as validated 90-day velocity", () => {
    const result = evaluateOpportunity(
      validatedFind({
        soldEvidence: {
          ...validatedFind().soldEvidence,
          source: "ebay-product-research-aggregate",
          velocityEvidence: "aggregate_last_sale_only",
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.gates.soldEvidence).toBe(false);
    expect(result.reasonCodes).toContain("SOLD_VELOCITY_UNVALIDATED");
  });

  it("does not promote legacy raw active totals or undated three-year sold counts to BUY", () => {
    const legacy = validatedFind({
      activeEvidence: undefined,
      activeListingCount: 2,
      averageSoldPrice: 40,
      conservativeResalePrice: undefined,
      ebayActiveSearchStatus: "available",
      ebayResearchStatus: "validated",
      soldEvidence: undefined,
      totalSoldCount: 30,
    });

    const result = evaluateOpportunity(legacy, defaultArbitrageSettings, NOW);

    expect(result.decision).toBe("REVIEW");
    expect(result.gates.activeEvidence).toBe(false);
    expect(result.gates.soldEvidence).toBe(false);
    expect(result.reasonCodes).toContain("SOLD_EVIDENCE_INCOMPLETE");
    expect(result.reasonCodes).toContain("ACTIVE_EVIDENCE_INCOMPLETE");
  });

  it("does not backfill explicit null structured evidence from stale summary fields", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          exactMatchedListingCount: null,
        },
        exactActiveListingCount: 3,
        salesPerMonth: 4,
        sellThroughRate: 0.8,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          unitsSold30Days: null,
          unitsSold90Days: null,
          unitsSold365Days: null,
        },
        soldUnits30Days: 5,
        soldUnits90Days: 12,
        soldUnits365Days: 30,
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.exactActiveListingCount).toBeNull();
    expect(result.soldUnits90Days).toBeNull();
    expect(result.gates.activeEvidence).toBe(false);
    expect(result.gates.soldEvidence).toBe(false);
  });

  it("keeps positive but incomplete economics reviewable instead of applying one hard floor", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: undefined,
        conservativeResalePrice: 25,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          conservativeResalePrice: 25,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.reasonCodes).toContain("ACTIVE_EVIDENCE_INCOMPLETE");
    expect(result.reasonCodes).not.toContain("ECONOMICS_HARD_FAIL");
  });

  it("does not mistake two aggregate sales against twenty active listings for real velocity", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          exactMatchedListingCount: 20,
        },
        artist: "Sam & Dave",
        conservativeResalePrice: 27.75,
        purchasePrice: 13,
        soldEvidence: {
          capturedAt: "2026-07-15T10:00:00.000Z",
          condition: "new_sealed",
          conservativeResalePrice: 27.75,
          latestSaleDate: "2026-07-12",
          matchConfidence: "high",
          source: "ebay-product-research-aggregate",
          status: "validated",
          unitsSold30Days: null,
          unitsSold90Days: null,
          unitsSold365Days: null,
          unitsSold1095Days: 2,
          velocityEvidence: "aggregate_last_sale_only",
        },
        title: "Hold On, I'm Comin'",
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.priorityBand).toBe("REJECT");
    expect(result.longTermSalesPerMonth).toBeCloseTo(0.06, 2);
    expect(result.longTermSupplyMonths).toBeGreaterThan(300);
    expect(result.gates.demand).toBe(false);
    expect(result.gates.soldEvidence).toBe(false);
    expect(result.strategyOptions.every((option) => !option.eligible)).toBe(
      true,
    );
  });

  it("does not use artist-level history to raise a record's priority", () => {
    const ordinary = evaluateOpportunity(
      validatedFind({ retailerBestSeller: true, retailerReviewCount: 500 }),
      defaultArbitrageSettings,
      NOW,
    );
    const evergreen = evaluateOpportunity(
      validatedFind({
        artist: "Creedence Clearwater Revival",
        artistSoldUnits365Days: 80,
        artistSoldUnits1095Days: 240,
        retailerBestSeller: true,
        retailerReviewCount: 500,
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(evergreen.priorityScore).toBe(ordinary.priorityScore);
    expect(evergreen.priorityBreakdown.evergreenPrior).toBe(
      ordinary.priorityBreakdown.evergreenPrior,
    );
    expect(evergreen.candidateScore).toBe(ordinary.candidateScore);
  });

  it("does not treat zero active listings as scarcity when no sold demand is validated", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          exactMatchedListingCount: 0,
          rawListingsInspected: 0,
          status: "no_results",
        },
        soldEvidence: {
          capturedAt: "2026-07-15T10:00:00.000Z",
          condition: "new_sealed",
          conservativeResalePrice: null,
          latestSaleDate: null,
          matchConfidence: "high",
          source: "local-own-sales-history",
          status: "candidate",
          unitsSold30Days: null,
          unitsSold90Days: null,
          unitsSold365Days: null,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.priorityBreakdown.competitionAndSupply).toBe(0);
  });

  it("uses a bounded evergreen discount only when exact item demand and low supply already qualify", () => {
    const result = evaluateOpportunity(
      validatedFind({
        // Exercise the discounted $5.60 floor with a profit below normal $7.
        costs: { inboundShipping: 0, promotedListingRate: 0.06 },
        activeEvidence: {
          ...validatedFind().activeEvidence,
          exactMatchedListingCount: 1,
        },
        artistSoldUnits365Days: 80,
        artistSoldUnits1095Days: 240,
        conservativeResalePrice: 30,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          conservativeResalePrice: 30,
          unitsSold30Days: 1,
          unitsSold90Days: 3,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    const balanced = result.strategyOptions.find(
      (option) => option.id === "balanced",
    );
    expect(result.expectedNetProfit).toBe(6.22);
    expect(result.decision).toBe("REVIEW");
    expect(result.candidateTier).toBe("B");
    expect(result.recommendedStrategy).toBe("balanced");
    expect(balanced).toMatchObject({
      demandSupport: "qualified",
      economicsQualified: true,
      eligible: true,
      label: "Evergreen balanced buy",
      minNetProfitDollars: 5.6,
      minRoiRatio: 0.3,
    });
    expect(balanced?.thresholdReasons).toContainEqual(
      expect.stringContaining("lowered the balanced floor by 20%"),
    );
    expect(balanced?.thresholdReasons).toContainEqual(
      expect.stringContaining("condition-matched item sales"),
    );
  });

  it("keeps a fast mover near the smaller-margin floor as a price-target WATCH", () => {
    const result = evaluateOpportunity(
      validatedFind({
        // Preserve a configured-cost scenario just below the $4 buy floor.
        costs: { inboundShipping: 0, promotedListingRate: 0.06 },
        conservativeResalePrice: 26.8,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          conservativeResalePrice: 26.8,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    const fastTurn = result.strategyOptions.find(
      (option) => option.id === "fast_turn",
    );
    expect(result.expectedNetProfit).toBe(3.77);
    expect(result.decision).toBe("WATCH");
    expect(result.reasonCodes).toContain("PRICE_TARGET_WATCH");
    expect(result.recommendedMaxPurchasePrice).toBeLessThan(
      result.purchasePrice,
    );
    expect(fastTurn).toMatchObject({
      demandSupport: "qualified",
      economicsQualified: false,
      netProfitGapDollars: 0.23,
      watchQualified: true,
    });
  });

  it("withholds USD profit and BUY when a foreign source price has not been converted", () => {
    const result = evaluateOpportunity(
      validatedFind({
        purchasePrice: 10,
        sourceCurrency: "GBP",
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.currencyConversionRequired).toBe(true);
    expect(result.expectedNetProfit).toBeNull();
    expect(result.decision).toBe("REVIEW");
    expect(result.reasonCodes).toContain("SOURCE_CURRENCY_UNCONVERTED");
  });

  it("requires a fresh dated rate before accepting a foreign purchase-price conversion", () => {
    const stale = evaluateOpportunity(
      validatedFind({
        currencyConversionRate: 1.3,
        currencyConversionUpdatedAt: "2026-05-01T00:00:00.000Z",
        purchasePriceUsd: 13,
        sourceCurrency: "GBP",
      }),
      defaultArbitrageSettings,
      NOW,
    );
    const fresh = evaluateOpportunity(
      validatedFind({
        currencyConversionRate: 1.3,
        currencyConversionUpdatedAt: "2026-07-15T10:00:00.000Z",
        purchasePriceUsd: 13,
        sourceCurrency: "GBP",
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(stale.currencyConversionRequired).toBe(true);
    expect(stale.expectedNetProfit).toBeNull();
    expect(fresh.currencyConversionRequired).toBe(false);
    expect(fresh.expectedNetProfit).not.toBeNull();
  });

  it("derives converted purchase cost from source price and rate instead of trusting a stale USD field", () => {
    const result = evaluateOpportunity(
      validatedFind({
        currencyConversionRate: 1.3,
        currencyConversionUpdatedAt: "2026-07-15T10:00:00.000Z",
        purchasePrice: 100,
        purchasePriceUsd: 10,
        sourceCurrency: "GBP",
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.currencyConversionRequired).toBe(false);
    expect(result.purchasePriceUsd).toBe(130);
    expect(result.costLedger.purchasePrice).toBe(130);
    expect(result.decision).toBe("REJECT");
  });

  it("does not treat materially future evidence timestamps as fresh", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          capturedAt: "2099-01-01T00:00:00.000Z",
        },
        soldEvidence: {
          ...validatedFind().soldEvidence,
          capturedAt: "2099-01-01T00:00:00.000Z",
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.gates.evidenceFreshness).toBe(false);
    expect(result.reasonCodes).toContain("EVIDENCE_STALE_OR_UNDATED");
  });

  it("accepts evidence captured after scan start when evaluation happens later", () => {
    const result = evaluateOpportunity(
      validatedFind({
        activeEvidence: {
          ...validatedFind().activeEvidence,
          capturedAt: "2026-07-15T12:10:00.000Z",
        },
        capturedAt: "2026-07-15T12:00:00.000Z",
        soldEvidence: {
          ...validatedFind().soldEvidence,
          capturedAt: "2026-07-15T12:10:00.000Z",
        },
      }),
      defaultArbitrageSettings,
      "2026-07-15T12:11:00.000Z",
    );

    expect(result.gates.evidenceFreshness).toBe(true);
    expect(result.decision).toBe("BUY");
  });

  it("downgrades an otherwise valid BUY when the retailer offer is stale", () => {
    const result = evaluateOpportunity(
      validatedFind({
        capturedAt: "2026-07-12T11:59:59.000Z",
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.gates.offerFreshness).toBe(false);
    expect(result.gates.evidenceFreshness).toBe(false);
    expect(result.gates.demand).toBe(true);
    expect(result.gates.economics).toBe(true);
    expect(result.reasonCodes).toContain("OFFER_STALE_OR_UNDATED");
    expect(result.reasonCodes).not.toContain("EVIDENCE_STALE_OR_UNDATED");
    expect(result.reasons).toContainEqual(
      expect.stringContaining(
        "refresh the source price and availability before buying",
      ),
    );
  });

  it("requires a dated retailer offer even when market evidence is current", () => {
    const result = evaluateOpportunity(
      validatedFind({
        capturedAt: "",
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.gates.offerFreshness).toBe(false);
    expect(result.reasonCodes).toContain("OFFER_STALE_OR_UNDATED");
    expect(result.reasonCodes).not.toContain("EVIDENCE_STALE_OR_UNDATED");
  });

  it("allows the offer-age threshold to be configured explicitly", () => {
    const find = validatedFind({
      capturedAt: "2026-07-12T12:00:00.000Z",
    });
    const strict = evaluateOpportunity(find, defaultArbitrageSettings, NOW);
    const relaxed = evaluateOpportunity(
      find,
      {
        ...defaultArbitrageSettings,
        maxOfferAgeDays: 3,
      },
      NOW,
    );

    expect(strict.decision).toBe("REVIEW");
    expect(relaxed.decision).toBe("BUY");
    expect(relaxed.gates.offerFreshness).toBe(true);
  });

  it("lets UI scoring use an explicit evaluation clock", () => {
    const find = validatedFind({
      capturedAt: "2026-07-15T09:00:00.000Z",
    });

    expect(
      scoreArbitrageFind(find, defaultArbitrageSettings, NOW).decision,
    ).toBe("BUY");
    expect(
      scoreArbitrageFind(
        find,
        defaultArbitrageSettings,
        "2026-07-18T12:00:00.000Z",
      ).decision,
    ).toBe("REVIEW");
  });

  it("does not treat a future latest-sale date as current demand", () => {
    const result = evaluateOpportunity(
      validatedFind({
        daysSinceLastSale: 0,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          daysSinceLastSale: 0,
          latestSaleDate: "2099-01-01",
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.daysSinceLastSale).toBeNull();
    expect(result.gates.demand).toBe(false);
    expect(result.decision).toBe("REJECT");
  });

  it("does not accept a materially future currency-conversion timestamp", () => {
    const result = evaluateOpportunity(
      validatedFind({
        currencyConversionRate: 1.3,
        currencyConversionUpdatedAt: "2099-01-01T00:00:00.000Z",
        purchasePriceUsd: 13,
        sourceCurrency: "GBP",
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.currencyConversionRequired).toBe(true);
    expect(result.expectedNetProfit).toBeNull();
    expect(result.decision).toBe("REVIEW");
    expect(result.reasonCodes).toContain("SOURCE_CURRENCY_UNCONVERTED");
  });

  it("withholds economics when neither source currency nor country can identify the currency", () => {
    const result = evaluateOpportunity(
      validatedFind({ sourceCurrency: null, sourceCountry: null }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.currencyConversionRequired).toBe(true);
    expect(result.reasonCodes).toContain("SOURCE_CURRENCY_UNKNOWN");
    expect(result.expectedNetProfit).toBeNull();
  });

  it("uses quantity-weighted Product Research rows to derive a conservative lower-quartile resale", () => {
    const result = evaluateOpportunity(
      validatedFind({
        conservativeResalePrice: undefined,
        productResearchRows: [
          {
            avgShipping: 5,
            avgSoldPrice: 35,
            title: "high comp",
            totalSold: 1,
          },
          {
            avgShipping: 0,
            avgSoldPrice: 24,
            title: "repeat comp",
            totalSold: 5,
          },
        ],
        soldEvidence: {
          ...validatedFind().soldEvidence,
          conservativeResalePrice: undefined,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.conservativeResalePrice).toBe(24);
  });

  it("surfaces an evidence-supported candidate even when dated sold velocity is incomplete", () => {
    const result = evaluateOpportunity(
      validatedFind({
        barcode: "081227934241",
        productResearchRows: [
          {
            avgShipping: 0,
            avgSoldPrice: 40,
            title: "exact new pressing",
            totalSold: 12,
          },
        ],
        soldEvidence: {
          capturedAt: "2026-07-15T10:00:00.000Z",
          condition: "new_sealed",
          conservativeResalePrice: 40,
          latestSaleDate: "2026-07-12",
          matchConfidence: "high",
          source: "ebay-product-research-aggregate",
          status: "validated",
          unitsSold90Days: null,
          velocityEvidence: "aggregate_last_sale_only",
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.candidateTier).toBe("B");
    expect(result.candidateScore).toBeGreaterThanOrEqual(50);
    expect(result.candidateReasons).toContainEqual(
      expect.stringContaining("Product Research units support demand"),
    );
  });

  it("labels a credible low-price offer without product demand as a research candidate", () => {
    const result = evaluateOpportunity(
      validatedFind({
        conservativeResalePrice: undefined,
        purchasePrice: 12,
        productResearchRows: [],
        soldEvidence: {
          capturedAt: "2026-07-15T10:00:00.000Z",
          condition: "new_sealed",
          conservativeResalePrice: null,
          latestSaleDate: null,
          matchConfidence: "unknown",
          source: "ebay-product-research",
          status: "pending",
          unitsSold90Days: null,
          velocityEvidence: "unknown",
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REVIEW");
    expect(result.candidateTier).toBe("C");
    expect(result.candidateReasons.at(-1)).toBe(
      "Treat this as a research lead, not a value claim.",
    );
  });

  it("does not treat an unconverted foreign amount as a cheap dollar acquisition", () => {
    const result = evaluateOpportunity(
      validatedFind({
        conservativeResalePrice: undefined,
        purchasePrice: 7.99,
        sourceCurrency: "GBP",
        sourceDiscountPercent: null,
        sourceOriginalPrice: null,
        soldEvidence: {
          capturedAt: "2026-07-15T10:00:00.000Z",
          condition: "new_sealed",
          conservativeResalePrice: null,
          latestSaleDate: null,
          matchConfidence: "unknown",
          source: "ebay-product-research",
          status: "pending",
          unitsSold90Days: null,
          velocityEvidence: "unknown",
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.currencyConversionRequired).toBe(true);
    expect(result.candidateReasons.join(" ")).toContain("GBP");
    expect(result.candidateReasons.join(" ")).not.toContain("$7.99");
  });

  it("keeps candidate-tier rank gaps absolute", () => {
    expect(candidateTierRank("A")).toBeGreaterThan(candidateTierRank("B"));
    expect(candidateTierRank("B")).toBeGreaterThan(candidateTierRank("C"));
    expect(candidateTierRank("C")).toBeGreaterThan(candidateTierRank("WATCH"));
    expect(candidateTierRank("REJECT")).toBe(0);
  });

  it("does not repackage a validated hard failure as a candidate", () => {
    const result = evaluateOpportunity(
      validatedFind({
        conservativeResalePrice: 12,
        purchasePrice: 20,
        soldEvidence: {
          ...validatedFind().soldEvidence,
          conservativeResalePrice: 12,
        },
      }),
      defaultArbitrageSettings,
      NOW,
    );

    expect(result.decision).toBe("REJECT");
    expect(result.candidateTier).toBe("REJECT");
    expect(result.candidateScore).toBe(0);
    expect(result.reasonCodes).toContain("ECONOMICS_HARD_FAIL");
  });

  it("keeps a loss caused by the default inbound allowance in review", () => {
    const find = validatedFind({
      purchasePrice: 12.99,
      costs: {},
      soldEvidence: { ...validatedFind().soldEvidence, conservativeResalePrice: 29.44 },
    });
    const estimate = evaluateOpportunity(find, {}, NOW);
    const quoted = evaluateOpportunity({ ...find, costs: { inboundShipping: 5 } }, {}, NOW);
    expect(estimate.expectedNetProfit).toBe(-1.51); // Current 3% promotion; inbound still an unverified $5.
    expect(estimate.decision).toBe("REVIEW");
    expect(estimate.candidateTier).toBe("C");
    expect(estimate.reasonCodes).toContain("INBOUND_SHIPPING_UNCONFIRMED");
    expect(estimate.reasonCodes).toContain("ECONOMICS_ESTIMATE_UNCONFIRMED");
    expect(estimate.reasonCodes).not.toContain("ECONOMICS_HARD_FAIL");
    expect(estimate.reasons.join(" ")).toContain("unconfirmed $5.00 allowance");
    expect(quoted.expectedNetProfit).toBe(estimate.expectedNetProfit);
    expect(quoted.decision).toBe("REJECT");
    expect(quoted.reasonCodes).toContain("ECONOMICS_HARD_FAIL");
  });

  it.each([
    { label: "candidate sold prices", soldEvidence: { status: "candidate" } },
    { label: "stale sold prices", soldEvidence: { capturedAt: "2026-05-01T10:00:00.000Z" } },
    { label: "wrong condition", soldEvidence: { condition: "used" } },
    { label: "unconfirmed edition", soldEvidence: { editionMatchConfirmed: false } },
    { label: "unverified retailer offer", purchaseOfferVerification: "discovery_lead" },
    { label: "stale retailer offer", capturedAt: "2026-05-01T10:00:00.000Z" },
  ] as const)("does not make $label a definitive economics rejection", ({ label: _label, soldEvidence, ...overrides }) => {
    const result = evaluateOpportunity({
      ...validatedFind({ purchasePrice: 30 }),
      ...overrides,
      soldEvidence: { ...validatedFind().soldEvidence, ...soldEvidence },
    }, {}, NOW);
    expect(result.expectedNetProfit).toBeLessThan(0);
    expect(result.decision).toBe("REVIEW");
    expect(result.candidateTier).toBe("C");
    expect(result.reasonCodes).toContain("ECONOMICS_ESTIMATE_UNCONFIRMED");
    expect(result.reasonCodes).not.toContain("ECONOMICS_HARD_FAIL");
  });

  it("keeps an advertised Little Creatures lead visible when row prices conflict with unconfirmed edition evidence", () => {
    const result = evaluateOpportunity(validatedFind({
      artist: "Talking Heads", title: "Little Creatures", purchasePrice: 9.99,
      // Replay the historical receipt's explicit 6% promotion assumption.
      costs: { promotedListingRate: 0.06 }, activeEvidence: undefined, purchaseOfferVerification: "discovery_lead",
      soldEvidence: { ...validatedFind().soldEvidence, status: "candidate", matchConfidence: 0.65,
        conservativeResalePrice: null, unitsSold90Days: null, editionMatchConfirmed: false },
      ebayResearchRows: [{ avgSoldPrice: 21.52, avgShipping: 0.18, totalSold: 24 }],
    } as Partial<ArbitrageFind>), {}, NOW);
    expect(result.expectedNetProfit).toBe(-5.13);
    expect(result.decision).toBe("REVIEW");
    expect(result.candidateTier).toBe("C");
    expect(result.gates.purchaseOffer).toBe(false);
    expect(result.gates.soldEvidence).toBe(false);
    expect(result.reasonCodes).not.toContain("ECONOMICS_HARD_FAIL");
  });

  it.each(["artistMatchConfirmed", "albumMatchConfirmed", "editionMatchConfirmed"] as const)(
    "does not approve profitable evidence with an explicit false %s flag", (field) => {
      const result = evaluateOpportunity(validatedFind({
        soldEvidence: { ...validatedFind().soldEvidence, [field]: false },
      }), {}, NOW);
      expect(result.expectedNetProfit).toBeGreaterThan(0);
      expect(result.gates.soldEvidence).toBe(false);
      expect(result.decision).toBe("REVIEW");
      expect(result.candidateTier).not.toBe("A");
    },
  );

  it("itemizes every configured acquisition and selling cost", () => {
    const ledger = buildCostLedger(
      20,
      60,
      {
        duty: 2,
        buyerSalesTaxRatePercent: 0,
        fxFees: 1,
        inboundShipping: 4,
        marketplaceFeeFixed: 0.4,
        marketplaceFeeRate: 0.1,
        otherAcquisitionCosts: 0.5,
        otherSellingCosts: 0.75,
        outboundShipping: 5,
        packaging: 1.25,
        promotedListingRate: 0.03,
        returnsReserveAmount: 0.5,
        returnsReserveRate: 0.02,
        taxRatePercent: 10,
      },
      defaultArbitrageSettings,
    );

    expect(ledger).toMatchObject({
      duty: 2,
      fxFees: 1,
      inboundShipping: 4,
      landedCost: 29.5,
      marketplaceFee: 6.4,
      outboundShipping: 5,
      packaging: 1.25,
      promotedListingFee: 1.8,
      returnsReserve: 1.7,
      salesTax: 2,
      sellingCosts: 16.9,
      totalCost: 46.4,
    });
    expect(ledger.expectedNetProfit).toBe(13.6);
  });
});
