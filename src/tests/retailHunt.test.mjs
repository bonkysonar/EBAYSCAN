import { describe, expect, it, vi } from "vitest";
import { buildCostLedger } from "../lib/arbitrage/evaluateOpportunity.mjs";
import { selectResearchCandidates } from "../../scripts/lib/candidatePipeline.mjs";
import { huntScreen, researchTarget, standardStickerLimit } from "../../scripts/lib/retailHunt.mjs";
import { retailHuntReport } from "../../scripts/lib/retailHuntReport.mjs";
import { JSDOM } from "jsdom";
import { checkCompetition, competitionStatus } from "../../scripts/lib/huntCompetition.mjs";
import { catalogRechecks, huntSources, previousOfferCheck } from "../../scripts/lib/retailHuntHistory.mjs";
import { getActiveRetailSources } from "../lib/arbitrage/vinylShopSources";

const now = "2026-12-11T14:00:00Z";
const offer = (id, other = {}) => ({
  id, sourceId: "records", artist: "Example", title: "Album " + id,
  sourceListingTitle: "Example - Album " + id + " Vinyl LP", capturedAt: now,
  recordFormat: "LP", condition: "new/sealed", sourceCountry: "US", sourceCurrency: "USD",
  identityStatus: "resolved", physicalFormatConfirmed: true, shopifyVariantId: id,
  sourceUrl: "https://records.example/products/" + id + "?variant=5",
  purchasePrice: 10, available: true, purchaseOfferVerification: "direct_retailer", ...other,
});
const select = (pool, extra = {}) => selectResearchCandidates(pool, {
  profitHunt: true, prioritizeRetailSales: true, now, limit: 1, uniqueAlbums: true, ...extra,
});
const draft = { phase: "scan", createdAt: now, researchCandidates: [offer("tried")] };

describe("cost-first retail research", () => {
  it("solves the opposite question without overstating buying power by a cent", () => {
    expect(standardStickerLimit(20, 5)).toBeNull();
    for (const price of [25, 30, 35, 40, 50, 60]) {
      for (const shipping of [0, 1.5, 5]) {
        const limit = standardStickerLimit(price, shipping);
        const target = sticker => researchTarget(offer("lp", { purchasePrice: sticker, costs: { inboundShipping: shipping } }));
        expect(target(limit).deliveredTarget).toBeLessThanOrEqual(price);
        expect(target(limit + 0.01).deliveredTarget).toBeGreaterThan(price);
      }
    }
  });
  it("inverts the balanced cost ledger, including tax on fees and the inbound reserve", () => {
    const target = researchTarget(offer("base"));
    expect(target).toEqual({ deliveredTarget: 36.01, landedCost: 15.95, shippingAssumed: true, inboundShipping: 5 });
    expect(buildCostLedger(10, target.deliveredTarget).expectedNetProfit).toBeGreaterThanOrEqual(7);
    expect(buildCostLedger(10, target.deliveredTarget - 0.01).expectedNetProfit).toBeLessThan(7);
    expect(researchTarget(offer("double", { recordFormat: "2LP" })).deliveredTarget).toBeGreaterThan(target.deliveredTarget);
    expect(researchTarget(offer("postpaid", { costs: { inboundShipping: 0 } }))).toMatchObject({ landedCost: 10.95, shippingAssumed: false });
    expect(researchTarget(offer("import", { sourceCurrency: "CAD" }))).toBeNull();
    expect(researchTarget(offer("none", { purchasePrice: 0 }))).toBeNull();
    expect(buildCostLedger(40, researchTarget(offer("large", { purchasePrice: 40 })).deliveredTarget).roiRatio).toBeGreaterThanOrEqual(0.3);
  });
  it("prefers a traceable stocked LP to an unmatched lead, a single or a high nominal markdown", () => {
    const direct = offer("direct", { barcode: "036000291452" });
    const result = select([offer("single", { purchasePrice: 4, recordFormat: "7-inch" }),
      offer("promo", { purchasePrice: 16, sourceOriginalPrice: 100 }),
      offer("lead", { purchasePrice: 4, purchaseOfferVerification: "discovery_lead" }),
      offer("cheap", { purchasePrice: 9.99 }), direct]);
    expect(result.selected[0].id).toBe("direct");
    expect(result.selected[0].expectedNetProfit).toBeUndefined();
    expect(result.selected[0].decision).toBeUndefined();
    expect(direct.researchScreen).toBeUndefined();
    expect(huntScreen(offer("bad", { barcode: "036000291451" })).identifiable).toBe(false);
  });
  it("checks variant text even when the parent product claims to be a stocked LP", () => {
    const soldOut = offer("gone", { shopifyVariantTitle: "Blue / LP - SOLD OUT" });
    expect(huntScreen(soldOut).stocked).toBe(false);
    expect(select([soldOut]).selected).toHaveLength(0);
    for (const fields of [
      { shopifyVariantTitle: "Black vinyl 7''" },
      { sourceListingTitle: "Winter - 7 powder blue vinyl" },
      { sourceUrl: "https://records.example/products/title-b-w-flipside" },
    ]) expect(huntScreen(offer("short", fields)).album).toBe(false);
    expect(huntScreen(offer("full", { recordFormat: "vinyl", sourceListingTitle: "Album [LP] VINYL" })).album).toBe(true);
    expect(huntScreen(offer("long", { recordFormat: "2LP" })).album).toBe(true);
    const observed = offer("observed", { recordFormat: undefined, identitySource: "visible_product_page", shopifyVariantTitle: "LP" });
    expect(huntScreen(observed).album).toBe(true);
    expect(huntScreen({ ...observed, shopifyVariantTitle: "Vinyl" }).album).toBe(false);
  });
  it("rotates unchanged and more expensive copies, reopening improved terms and allowing fallback", () => {
    const prior = previousOfferCheck([draft], now);
    expect(prior(offer("tried", { purchasePrice: 11 }))).toBe(true);
    for (const changed of [{ purchasePrice: 8 }, { costs: { inboundShipping: 0 } },
      { barcode: "036000291452" }, { shopifyVariantTitle: "Pink" }, { appliedSaleCode: "NEW" }])
      expect(prior(offer("tried", changed))).toBe(false);
    expect(previousOfferCheck([draft], "2026-12-18T14:00:00Z")(offer("tried"))).toBe(false);
    expect(previousOfferCheck([draft], "2026-12-10T14:00:00Z")(offer("tried"))).toBe(false);
    const rows = [offer("tried"), offer("alternative", { purchasePrice: 15 })];
    expect(select(rows, { previouslySelected: prior }).selected[0].id).toBe("alternative");
    expect(select(rows, { previouslySelected: prior, limit: 2 }).selected).toHaveLength(2);
    expect(select(rows, { limit: 0 }).selected).toHaveLength(0);
  });
  it("prevents a competition problem from taking a fresh slot or hiding a second offer", () => {
    const first = offer("first", { purchaseOfferVerification: "discovery_lead", sourcePublishedAt: now, purchasePrice: 2 });
    const alt = offer("other", { title: first.title, sourceListingTitle: first.sourceListingTitle });
    const result = select([first, alt], { freshDealShare: 1 / 3, belowTarget: item => item.id === first.id });
    expect(result.selected.map(item => item.id)).toEqual(["other"]);
    expect(result.diagnostics.undercutOffersDeferred).toBe(1);
  });
  it("balances two slots across shops without sacrificing a large cost advantage", () => {
    const demand = { version: 1, status: "observed", source: "local-own-sales-history",
      artistMatchConfirmed: true, albumMatchConfirmed: true, unitsSold: 5 };
    const pick = purchasePrice => select([offer("discovery"), offer("known", { albumDemand: demand }),
      offer("other", { sourceId: "other", albumDemand: demand, purchasePrice })], { limit: 2 });
    expect(pick(11).selected.map(row => row.id)).toEqual(["other", "discovery"]);
    expect(pick(25).selected.map(row => row.id)).toEqual(["known", "discovery"]);
  });
  it("keeps the same retailer variant on cooldown when a feed omits a redundant identifier", () => {
    const item = offer("sku", { barcode: "036000291452", sku: "036000291452" });
    const prior = previousOfferCheck([{ ...draft, researchCandidates: [item] }], now);
    expect(prior({ ...item, barcode: null })).toBe(true);
    expect(prior({ ...item, barcode: "123456789012" })).toBe(false);
  });
});

describe("reverse sourcing", () => {
  it("uses only bounded same-origin product handles and current album demand, with no old offer fields", () => {
    const sources = [{ id: "records", sourceType: "shopify-store", country: "US", url: "https://records.example" }];
    const inventory = { phase: "scan", discoveryCandidates: [
      offer("cheap", { purchasePrice: 5 }), offer("repeat", { purchasePrice: 34 }),
      offer("bad", { sourceUrl: "https://elsewhere.example/products/bad" }),
      offer("redirect", { sourceUrl: "https://records.example/products/%2e%2e%2Fbad" }),
      offer("non-record", { physicalFormatConfirmed: false }), offer("off", { available: false }),
    ] };
    const index = { match: item => item.id === "repeat" ? { unitsSold365Days: 4 } : null };
    expect(catalogRechecks(inventory, sources, index, now).get("records")).toEqual([
      "https://records.example/products/repeat", "https://records.example/products/cheap",
    ]);
    expect(catalogRechecks(inventory, sources, index, now, 1).get("records")).toHaveLength(1);
    expect(catalogRechecks(inventory, [{ ...sources[0], resalePolicy: "prohibited" }], index, now).size).toBe(0);
    expect(() => catalogRechecks({}, sources, index, now)).toThrow(/draft/);
  });
  it("rotates real store IDs and preserves the core feeds", () => {
    const ids = new Set(getActiveRetailSources().map(source => source.id));
    const sets = Array.from({ length: 7 }, (_, i) => huntSources("2026-12-" + (11 + i)));
    expect(new Set(sets.flat()).size).toBe(43);
    for (const sources of sets) {
      expect(sources).toHaveLength(17);
      expect(new Set(sources).size).toBe(17);
      expect(sources.every(id => ids.has(id))).toBe(true);
      expect(sources).toEqual(expect.arrayContaining(["walmart", "target", "ebay-purchase", "slickdeals-vinyl-records"]));
    }
  });
});

describe("active competition screen", () => {
  const quote = id => ({ id, currency: "USD", price: 20, shippingPrice: 5, totalPrice: 25, condition: "New", matchConfidence: "high" });
  const market = { status: "available", searchComplete: true, shippingDestinationVerified: true,
    matchConfidence: "high", listings: [quote("a"), quote("b")] };
  const target = { deliveredTarget: 26 };
  it("requires two distinct matched delivered prices and never establishes a selling price", () => {
    expect(competitionStatus(market, target)).toBe("undercut");
    expect(competitionStatus(market, { deliveredTarget: 25 })).toBe("inconclusive");
    for (const change of [{ searchComplete: false }, { shippingDestinationVerified: false },
      { listings: [quote("a"), quote("a")] }, { listings: [quote("a"), { ...quote("b"), matchConfidence: "medium" }] },
      { listings: [quote("a"), { ...quote("b"), shippingPrice: null }] }])
      expect(competitionStatus({ ...market, ...change }, target)).toBe("unknown");
  });
  it("counts only new research openings using the same market observation", async () => {
    const find = offer("fast", { requireFastTurn: true, sourceMinNetProfit: 12, sourceMinROI: .5 });
    const search = vi.fn(async () => ({ ...market, listings: market.listings.map(r => ({ ...r, price: 33, totalPrice: 38 })) }));
    const opts = { env: { EBAY_DELIVERY_POSTAL_CODE: "00000" }, getToken: async () => ({ available: true, token: "mock" }), search };
    const result = await checkCompetition([find], opts);
    expect(search).toHaveBeenCalledTimes(1);
    expect(result.summary).toMatchObject({ sourceFloorUndercut: 1, reopenedForResearch: 1, undercut: 0 });
    expect(result.newlyResearchable.has(find.id)).toBe(true);
    const report = retailHuntReport({ createdAt: now, offers: [], sourceReports: [], competition: result.summary });
    expect(report).toContain("Reopened for research<b>1</b>");
    expect(report).toContain("Undercut at $7 / 30%<b>0</b>");
    const standard = await checkCompetition([{ ...find, requireFastTurn: false }], opts);
    expect(standard.summary).toMatchObject({ reopenedForResearch: 0, undercut: 1 });
    const incomplete = await checkCompetition([find], { ...opts, search: async () => ({ ...market, searchComplete: false }) });
    expect(incomplete.summary).toMatchObject({ unknown: 1, reopenedForResearch: 0 });
  });
  it("bounds live work, stops after provider failure and skips unconfigured destinations", async () => {
    const rows = Array.from({ length: 22 }, (_, i) => offer("abc" + i));
    const getToken = vi.fn(async () => ({ available: true, token: "mock" }));
    const search = vi.fn(async () => market);
    const opts = { env: { EBAY_DELIVERY_POSTAL_CODE: "00000" }, getToken, search };
    await checkCompetition(rows, { ...opts, env: {} });
    expect(getToken).not.toHaveBeenCalled();
    const res = await checkCompetition(rows, opts);
    expect(res.summary.attempted).toBe(15);
    expect(res.summary.undercut).toBe(15);
    search.mockResolvedValueOnce({ status: "failed" });
    expect((await checkCompetition(rows, opts)).summary).toMatchObject({ attempted: 1, status: "interrupted" });
  });
});

it("builds an interactive retailer-only worksheet and escapes untrusted catalog data", () => {
  const html = retailHuntReport({ createdAt: now, sourceReports: [], offers: [
    offer("test", { artist: "<img src=x>" }),
    offer("private", { sourceId: "ebay-purchase", title: "private acquisition" }),
    offer("bad", { sourceUrl: "javascript:void(0)" }),
  ] });
  expect(html).not.toContain("private acquisition");
  const { window } = new JSDOM(html, { runScripts: "dangerously" });
  const doc = window.document;
  expect(doc.querySelectorAll("article")).toHaveLength(1);
  expect(doc.querySelector("img")).toBeNull();
  expect(doc.querySelector(".target").textContent).toBe("$36.01");
  expect(doc.querySelector("#limit").textContent).toBe("$5.62");
  const shipping = doc.querySelector("#freight");
  shipping.value = "2";
  shipping.dispatchEvent(new window.Event("change"));
  expect(doc.querySelector(".landed").textContent).toBe("$10.95");
  expect(doc.querySelector("#limit").textContent).toBe("$10.18");
  expect(doc.querySelector("#double").textContent).toBe("$8.71");
  expect(doc.querySelector("#strictDouble").textContent).toBe("$4.15");
  expect(doc.querySelector("#coverage").textContent).toContain("30 days");
  const stock = doc.querySelector("#stock");
  stock.value = "200";
  stock.dispatchEvent(new window.Event("input"));
  expect(doc.querySelector("#coverage").textContent).toContain("Above the limit");
  window.close();
});
