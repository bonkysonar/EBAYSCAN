import { describe, expect, it } from "vitest";
import { evaluateOpportunity } from "../lib/arbitrage/evaluateOpportunity.mjs";
import { researchTarget } from "../../scripts/lib/retailHunt.mjs";
import { prepareFastHuntFind } from "../../scripts/lib/fastResearch.mjs";
import { selectResearchCandidates } from "../../scripts/lib/candidatePipeline.mjs";
import { productResearchRowMatchScore } from "../../scripts/lib/productResearchCuration.mjs";
import { bullseyeDetail, historyAlbums, listingSupply, purchaseHuntLanes, withCompetingStock } from "../../scripts/lib/marketplaceHunt.mjs";
import { assessEbayPurchaseItem, buildEbayPurchaseSearchUrl, ebayPurchaseOfferVerification } from "../../scripts/lib/ebayPurchaseDiscovery.mjs";

const capturedAt = "2026-10-01T13:00:00Z", now = new Date("2026-10-01T14:00:00Z");
const window = startDate => ({ startDate, endDate: "2026-09-30", capturedAt });
const offer = { id: "test", artist: "Test Artist", title: "Actual Album", sourceId: "store", sourceName: "Example",
  sourceListingTitle: "Test Artist - Actual Album Vinyl LP", condition: "new/sealed", sourceCurrency: "USD",
  sourceCountry: "US", purchasePrice: 10, costs: { inboundShipping: 0 }, physicalFormatConfirmed: true,
  capturedAt, identityStatus: "resolved", sourceUrl: "https://example.test/products/test",
  requireFastTurn: true, purchaseOfferVerification: "direct_retailer" };
const annual = { ...window("2025-09-30"), maxListingUnits: 30, listingUnits: 20, averageSoldPrice: 40 };
const sold = { condition: "new_sealed", source: "ebay-product-research", capturedAt, status: "validated",
  matchConfidence: "high", velocityEvidence: "verified_window_totals", latestSaleDate: "2026-09-28",
  observedWindows: { 30: window("2026-08-31"), 90: window("2026-07-02") }, observedWindow: window("2026-07-02"),
  annualListingBenchmark: annual, unitsSold30Days: 4, unitsSold90Days: 12, unitsSold365Days: 40, conservativeResalePrice: 43 };
const active = { capturedAt, exactMatchedListingCount: 3, matchConfidence: "high", searchComplete: true, status: "available" };
const evaluate = (evidence = {}, extra = {}) => evaluateOpportunity({ ...offer, soldEvidence: { ...sold, ...evidence },
  activeEvidence: active, lowestActivePrice: 42, lowestActivePriceDestinationVerified: true, ...extra }, {}, now);

describe("fast-turn hunt", () => {
  it("leaves cross-listed discovery leads out of the daily shortlist and competition batch",()=>{
    const watch={...offer,artist:"Dr. Dre",title:"2001",sourceListingTitle:"Dr. Dre 2001 Vinyl",available:true};
    const options={profitHunt:true,demandFirst:true,uniqueAlbums:true,limit:3,now,dailySchedule:true};
    const lead={...watch,id:"lead",crossListedMusic:true,purchasePrice:1};
    expect(selectResearchCandidates([lead,watch],options).selected.map(x=>x.id)).toEqual(["test"]);
    expect(selectResearchCandidates([lead],{...options,competitionBatch:new Set(["lead"])}).selected).toEqual([]);
    expect(selectResearchCandidates([lead],{...options,dailySchedule:false}).selected).toHaveLength(1);
  });
  it("allows a profitable offer exactly at the 30-day supply boundary with separate recent evidence", () => {
    const value = evaluate();
    expect(value).toMatchObject({ decision: "BUY", inventoryCoverageDays: 30, conservativeResalePrice: 40,
      recommendedStrategy: "fast_turn", gates: { fastTurn: true } });
    expect(value.recommendedMaxPurchasePrice).toBeGreaterThan(10);
    expect(evaluate({}, { purchasePrice: value.recommendedMaxPurchasePrice + .01 }).decision).not.toBe("BUY");
  });
  it.each([
    { annualListingBenchmark: null }, { annualListingBenchmark: { ...annual, listingUnits: 19 } },
    { annualListingBenchmark: { ...annual, averageSoldPrice: 16.94 } },
    { source: "local-own-sales-history" }, { latestSaleDate: "2026-09-15" },
    { unitsSold30Days: 3 }, { unitsSold90Days: 11 }, { observedWindows: { 90: sold.observedWindow } },
    { observedWindows: { ...sold.observedWindows, 30: { ...sold.observedWindows[30], capturedAt: "2026-10-01T08:00:00Z" } } },
  ])("does not substitute a price, cumulative total, or stale window for fresh proof", change => {
    const value = evaluate(change, { sourceReportedSold: 1000 });
    expect(value.decision).not.toBe("BUY");
    expect(value.recommendedMaxPurchasePrice).toBeNull();
  });
  it("uses $7 and 30% only inside the verified fast-turn path", () => {
    const rates = { sourceMinNetProfit: 12, sourceMinROI: .5, purchasePrice: 14 };
    const find = { ...offer, ...rates };
    expect(researchTarget(find).deliveredTarget).toBeLessThan(researchTarget({ ...find, requireFastTurn: false }).deliveredTarget);
    const result = evaluate({}, rates);
    expect(result.decision).toBe("BUY");
    expect(result.expectedNetProfit).toBeGreaterThanOrEqual(7);
    expect(result.expectedNetProfit).toBeLessThan(12);
    expect(result.strategyOptions[0]).toMatchObject({ minNetProfitDollars: 7, minRoiRatio: .3 });
    expect(evaluate({ unitsSold30Days: 3 }, rates).decision).not.toBe("BUY");
    expect(evaluate({ annualListingBenchmark: null }, rates).decision).not.toBe("BUY");
    expect(evaluate({}, { ...rates, purchasePrice: result.recommendedMaxPurchasePrice + .01 }).reasonCodes).toContain("FAST_RETURN_REQUIRED");
    const highCost = evaluate({ conservativeResalePrice: 70, annualListingBenchmark: { ...annual, averageSoldPrice: 70 } },
      { ...rates, purchasePrice: 37, lowestActivePrice: 75 });
    expect(highCost.expectedNetProfit).toBeGreaterThan(7);
    expect(highCost.roiRatio).toBeLessThan(.3);
    expect(highCost.decision).not.toBe("BUY");
  });
  it("counts the residual lot, the proposed unit and competing offers at the slower rate", () => {
    const source = { sourceId: "ebay-purchase", shippingDestinationVerified: true, purchaseOfferVerification: "official_api" };
    expect(evaluate({ unitsSold30Days: 10 }, { ...source, sourceRemainingQuantity: 200 }))
      .toMatchObject({ inventoryCoverageDays: 1523, recommendedStrategy: null });
    for (const change of [source, { costs: {} }, { lowestActivePrice: 20 }, { lowestActivePriceDestinationVerified: false },
      { activeEvidence: { ...active, exactMatchedListingCount: 4 } }, { crossListedMusic: true }])
      expect(evaluate({}, change).decision).not.toBe("BUY");
  });
  it("does not use a different observed barcode for a matching album", () => {
    expect(productResearchRowMatchScore({ ...offer, barcode: "012345678905" }, offer.sourceListingTitle + " UPC 036000291452")).toBe(0);
  });
  it("never fills unused research slots with cheap unknowns or artist-only matches", () => {
    const watch = { ...offer, artist: "Dr. Dre", title: "2001", sourceListingTitle: "Dr. Dre 2001 vinyl" };
    const rows = [watch, { ...watch, id: "copy", title: "2001 double LP" },
      { ...watch, id: "different", title: "The Chronic", purchasePrice: 1 },
      { ...watch, id: "instrumental", title: "2001 Instrumental" }, { ...offer, id: "bargain", purchasePrice: .5 }];
    const select = (items, options = {}) => selectResearchCandidates(items, {
      profitHunt: true, demandFirst: true, uniqueAlbums: true, limit: 5, now, ...options }).selected;
    expect(select(rows)).toHaveLength(1);
    expect(select(rows, { belowTarget: () => true })).toEqual([]);
    expect(select(rows, { competitionBatch: new Set(["test"]), belowTarget: row => row.id === "test" })).toEqual([]);
  });
  it("keeps artist identity and prioritizes a cheaper researchable copy of the same album", () => {
    const record = { ...offer, artist: "VINYL Pink Floyd", title: "Dark Side of the Moon",
      sourceListingTitle: "VINYL Pink Floyd - Dark Side Of The Moon", sourceId: "ebay-purchase",
      productIdentityVerification: "summary_only" };
    const normalized = prepareFastHuntFind(record, []);
    expect(normalized.artist).toBe("Pink Floyd");
    const cheaper = { ...normalized, id: "lower", purchasePrice: 12, sourceId: "store", identityStatus: undefined };
    const expensive = { ...normalized, id: "higher", purchasePrice: 35, available: true };
    const result = selectResearchCandidates([expensive, cheaper], { demandFirst: true, profitHunt: true, uniqueAlbums: true, now });
    expect(result.selected.map(r => r.id)).toEqual(["lower"]);
  });
  it("extracts repeat New albums only from retained sales on different recent dates", () => {
    const sale = { conditionBucket: "new_sealed", retainedQuantity: 1, title: "Artist - Real Album 2016 Vinyl", saleDate: "2026-09-28" };
    const check = change => historyAlbums({ comps: [{ records: [sale, { ...sale, ...change }] }] }, now);
    expect(check({ saleDate: "2026-09-27" })).toEqual([{ artist: "Artist", title: "Real Album" }]);
    for (const change of [{}, { saleDate: "2025-09-27" }, { saleDate: "2026-09-27", retainedQuantity: 0 }]) expect(check(change)).toEqual([]);
  });
});

describe("seller discovery", () => {
  const lane = purchaseHuntLanes([])[1];
  const candidate = { sellerName: "bullseye_deals", crossListedMusic: true, ebayItemId: "abc", sourceItemPrice: 10,
    sourceListingTitle: "Artist - Album (Vinyl)", shippingDestinationVerified: true };
  const detail = { itemId: "abc", seller: { username: "bullseye_deals" }, title: candidate.sourceListingTitle,
    categoryId: "176984", conditionId: "1000", gtin: "012345678905", price: { value: "10", currency: "USD" },
    estimatedAvailabilities: [{ estimatedAvailabilityStatus: "IN_STOCK", estimatedRemainingQuantity: 200, estimatedSoldQuantity: 300 }],
    localizedAspects: Object.entries({ Artist: "Artist", "Release Title": "Album", Format: "Vinyl", Type: "Vinyl Records", UPC: "012345678905" })
      .map(([name,value]) => ({ name, value })) };
  it("confines cross-listing searches to Bullseye and checks actual seller", () => {
    const url = new URL(buildEbayPurchaseSearchUrl(lane));
    expect(url.searchParams.get("category_ids")).toBe("176984");
    expect(url.searchParams.get("filter")).toContain("sellers:{bullseye_deals}");
    expect(url.searchParams.has("q")).toBe(false);
    expect(assessEbayPurchaseItem({ title: "Artist Album Vinyl", seller: { username: "other" } }, lane).accepted).toBe(false);
  });
  it("requires matching fields and keeps conflicting categories as discovery only", () => {
    const result = bullseyeDetail(candidate, detail);
    const variant = bullseyeDetail(candidate, { ...detail, shortDescription: "Exclusive picture discs",
      description: "<p>Disco 2 - Lado A</p><p>Disco 2 - Lado B</p>" });
    expect(variant).toMatchObject({ recordFormat: "2LP", retailEditionText: "2LP picture disc" });
    expect(bullseyeDetail(candidate, { ...detail, shortDescription: "picture discs" }).recordFormat).toBe("vinyl");
    expect(result).toMatchObject({ sourceRemainingQuantity: 200, sourceReportedSold: 300 });
    expect(ebayPurchaseOfferVerification({ ...candidate, ...result, productIdentityVerification: "detail_aspects" })).toBe("discovery_lead");
    for (const changes of [{ gtin: "036000291452" }, { itemId: "xyz" }, { seller: { username: "other" } },
      { localizedAspects: detail.localizedAspects.filter(row => row.name !== "Type") }])
      expect(bullseyeDetail(candidate, { ...detail, ...changes })).toBeNull();
    const first = { ...candidate, ...result };
    expect(withCompetingStock([first, first, { ...first, ebayItemId: "second" }])[0].sourceCompetingQuantity).toBe(400);
    expect(listingSupply({ estimatedAvailabilities: [{ availabilityThreshold: 10 }] }).sourceRemainingQuantity).toBeNull();
  });
});
