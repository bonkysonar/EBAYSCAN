import { describe, expect, it } from "vitest";
import { shopifyScanPlan, readShopifyFirstPass } from "../../scripts/lib/shopifyScanPlan.mjs";
import { failedSourceIds, observedProductSources } from "../../scripts/lib/sourceRecovery.mjs";
import { discoverStonesThrowProducts, parseStonesThrowVinyl } from "../../scripts/lib/stonesThrowCatalog.mjs";
import { getActiveRetailSources } from "../lib/arbitrage/vinylShopSources";
import { assessBrowserRetailObservations, browserProductCandidates } from "../../scripts/lib/browserRetailObservations.mjs";
import { retailHuntReport } from "../../scripts/lib/retailHuntReport.mjs";
import { normalizeShopifyProducts } from "../../scripts/lib/shopifyCatalog.mjs";
import { deepDiscountCredit, retailEligibility, shopifyIdentity } from "../../scripts/lib/retailIdentity.mjs";
import { assessRecordCandidate } from "../../scripts/lib/candidatePipeline.mjs";

const shop = id => ({ id, sourceType: "shopify-store", url: "https://" + id + ".example/collections/vinyl" });

describe("storefront recovery", () => {
  it("prices the shippable Saddle Creek LP with MP3 bonus independently of cheaper formats", () => {
    const source = shop("saddle-creek");
    const product = { title: "Example Album", handle: "example-album", vendor: "Example Artist",
      product_type: "Music", tags: ["Vinyl"], variants: [
        { id: 1, title: "MP3", price: 8.99, requires_shipping: false },
        { id: 2, title: "CD + MP3", price: 9.99, requires_shipping: true },
        { id: 3, title: "Colored LP + MP3", price: 20.99, requires_shipping: true },
        { id: 4, title: "LP + MP3", price: 7, requires_shipping: false },
        { id: 5, title: "LP + MP3", price: 8, available: false },
      ] };
    const offers = normalizeShopifyProducts({ source, products: [product], origin: new URL(source.url).origin,
      currency: "USD", assessment: assessRecordCandidate });
    expect(offers.map(row => [row.variantTitle, row.price])).toEqual([["Colored LP + MP3", 20.99]]);
    for (const variantTitle of ["MP3", "Download LP + MP3", "LP + MP3 code only", "No LP + MP3", "Cassette + MP3"]) {
      expect(retailEligibility({ physicalFormatConfirmed: true, variantTitle }).eligible).toBe(false);
    }
    expect(retailEligibility({ variantTitle: "LP + MP3" }).eligible).toBe(false);
  });

  it("honors Waxwork shipping notices even for purchasable variants and uses only a matching film credit", () => {
    const source = shop("waxwork-records");
    const product = { title: "Hokum", vendor: "Waxwork Records", product_type: "Vinyl" };
    const description = "<p>Presenting <b>HOKUM</b> Original Motion Picture Score by <b>Joseph Bishara</b>.</p>";
    const variant = { title: "Default Title", requires_shipping: true, available: true };
    const identity = shopifyIdentity({ ...product, description }, variant, source);
    expect(identity).toMatchObject({ artist: "Joseph Bishara", title: "Hokum", identityStatus: "resolved", preorder: false });
    expect(shopifyIdentity({ ...product, title: "Other", description }, variant, source).identityStatus).toBe("unresolved");
    expect(shopifyIdentity({ ...product, description }, variant, shop("another-label")).identityStatus).toBe("unresolved");
    for (const notice of ["This title is a pre-order", "Vinyl and CDs are on backorder"]) {
      const pending = shopifyIdentity({ ...product, body_html: notice + description }, variant, source);
      expect(retailEligibility(pending)).toMatchObject({ eligible: false, reason: "preorder" });
    }
  });

  it("takes only failed IDs from local drafts, never prior URLs or prices", () => {
    const draft = { phase: "scan", sourceReports: [
      { id: "failed", status: "error", url: "https://unrelated.example/" },
      { id: "ok", status: "partial", candidateCount: 4 },
      { id: "empty", status: "partial", candidateCount: 0, saleEventCount: 0 },
      { id: "campaign", status: "partial", candidateCount: 0, saleEventCount: 1 },
    ] };
    expect(failedSourceIds([draft], { emptyOnly: true })).toEqual(["empty"]);
    expect(failedSourceIds([draft, draft])).toEqual(["failed"]);
    expect(() => failedSourceIds([{ ...draft, phase: "final" }])).toThrow(/draft/);
    expect(() => failedSourceIds([])).toThrow(/No failed/);
  });

  it("requires the artist field and a matching tag at DeepDiscount, ignoring its record label vendor", () => {
    const product = { title: "Album - Ltd Gold Vinyl", tags: ["LP", "Example Artist"], vendor: "Example Label" };
    const html = 'Artist: <a href="/search?pf_m_::custom::artist_principals=Example Artist">Example Artist</a>';
    expect(shopifyIdentity(product, {}, shop("deep-discount")).identityStatus).toBe("unresolved");
    expect(deepDiscountCredit(html, product)).toBe("Example Artist");
    expect(deepDiscountCredit(html, { ...product, tags: [] })).toBeNull();
    expect(deepDiscountCredit(html + html, product)).toBeNull();
  });

  it("uses only exact Target product pages with an available vinyl price, excluding category ranges", () => {
    const source = { id: "target", url: "https://www.target.com/c/music" };
    const now = "2026-12-11T20:00:00Z";
    const page = { sourceId: "target", url: "https://www.target.com/p/sample-album-vinyl/-/A-12345",
      outcome: "available", capturedAt: now, productEvidence: { artist: "Sample", title: "Album",
        currency: "USD", price: 12.99, available: true, format: "Vinyl" } };
    function count(text, url = page.url) {
      return assessBrowserRetailObservations({ version: 1, captureMethod: "visible_browser",
        pages: [{ ...page, url, visibleText: "Sample - Album (Vinyl) " + text }] }, [source], now).summary.accepted;
    }
    expect(count("$12.99 reg $19.99 Add to cart")).toBe(1);
    expect(count("$12.99 - $29.99 Add to cart")).toBe(0);
    expect(count("$12.99 Add to cart (disabled)")).toBe(0);
    expect(count("$12.99 Add to cart", source.url)).toBe(0);
  });

  it("only substitutes a validated product or usable catalog, never a missing page or an ad", () => {
    const rows = [
      { sourceId: "in-stock", outcome: "available", catalogProducts: [{ available: true }] },
      { sourceId: "exact", outcome: "available", productEvidence: {} },
      { sourceId: "sold", outcome: "available", catalogProducts: [{ available: false }] },
      { sourceId: "ad", outcome: "available" },
      { sourceId: "removed", outcome: "not_found" },
    ];
    expect([...observedProductSources(rows)]).toEqual(["in-stock", "exact"]);
  });

  it("keeps browser and reviewed sources out of HTTP acquisition and shares the product budget", () => {
    const stores = Array.from({ length: 20 }, (_, index) => shop("shop" + index));
    const sources = [...stores, { ...shop("manual"), browserObservationOnly: true }, shop("reviewed"), shop("visible")];
    const opts = { reviewedOffers: [{ sourceId: "reviewed" }], observedIds: new Set(["visible"]) };
    expect(shopifyScanPlan(sources, opts)).toMatchObject({ shops: stores, maxProducts: 9 });
    expect(shopifyScanPlan(sources, { ...opts, comprehensive: true }).maxProducts).toBe(60);
    expect(shopifyScanPlan(sources, { ...opts, recovery: true }).maxProducts).toBe(6);
    expect(shopifyScanPlan(sources, { browserOnly: true }).shops).toEqual([]);
  });

  it("requires the visible US selector, USD, both US paths and a current browser page", () => {
    const source = { id: "rough-trade", url: "https://www.roughtrade.com/en-us/search" };
    const now = "2026-12-11T20:00:00Z";
    const card = { artist: "Sample", title: "Example", format: "LP", currency: "USD", price: 9.99, available: true,
      url: "https://www.roughtrade.com/en-us/product/sample/example#123",
      visibleText: "Sample Example LP $9.99 Add to cart" };
    const page = { sourceId: source.id, url: source.url, capturedAt: now, outcome: "available",
      visibleText: "United States | USD " + card.visibleText, currencyEvidence: "United States | USD", catalogProducts: [card] };
    function candidates(changes) {
      const { pages } = assessBrowserRetailObservations({
        version: 1, captureMethod: "visible_browser", pages: [{ ...page, ...changes }],
      }, [source], now);
      return browserProductCandidates(pages, source, () => "test");
    }
    expect(candidates({})[0].observedStorefrontCountry).toBe("US");
    expect(candidates({ currencyEvidence: null })[0].observedStorefrontCountry).toBeUndefined();
    expect(candidates({ url: source.url.replace("en-us", "en-gb") })[0].observedStorefrontCountry).toBeUndefined();
    expect(candidates({ catalogProducts: [{ ...card, url: card.url.replace("en-us", "en-gb") }] })[0].observedStorefrontCountry).toBeUndefined();
    expect(candidates({ capturedAt: "2026-12-11T13:59:59Z" })).toEqual([]);
  });

  it("exposes blocked catalogs and unpriced same-shop links without exposing marketplace rows", () => {
    const html = retailHuntReport({ offers: [], createdAt: "2026-12-11T20:00:00Z", sourceReports: [
      { id: "shop", name: "Example", candidateCount: 0, catalogUrl: "https://shop.example/catalog",
        pageErrors: [{ failureKind: "blocked" }], pendingProductUrls: [
          "https://shop.example/products/album", "https://elsewhere.example/products/album", "https://shop.example/account",
        ] },
      { id: "ebay-purchase", name: "Marketplace listing", catalogUrl: "https://www.ebay.com/itm/123" },
    ] });
    expect(html).toContain("Access blocked");
    expect(html).toContain("https://shop.example/products/album");
    expect(html).not.toContain("elsewhere.example");
    expect(html).not.toContain("/account");
    expect(html).not.toContain("Marketplace listing");
  });

  it("starts all stores before depth, reuses collection HTML and stops the challenged host", async () => {
    const sources = [shop("first"), shop("second")];
    const plan = shopifyScanPlan(sources);
    const calls = [];
    const result = await readShopifyFirstPass(plan, async url => {
      calls.push(url);
      const path = new URL(url).pathname;
      if (path.includes("suggest")) return { url, html: JSON.stringify({ resources: { results: { products: [
        { url: "/products/record", price: "1.00" }, { url: "https://other.example/products/no" },
      ] } } }) };
      if (url.startsWith("https://second.")) throw Object.assign(new Error("limited"), { status: 429 });
      if (path === "/cart.js") return { url, html: '{"currency":"USD"}' };
      if (url === sources[0].url) return { url, html: '<a href="/products/more">See more</a>' };
      return { url, html: JSON.stringify({ title: "LP", handle: path.split("/").at(-1).slice(0,-3),
        variants: [{ available: true, price: 2199 }] }) };
    }, () => []);
    expect(calls.slice(0, 2).every(url => url.includes("suggest"))).toBe(true);
    expect(result.get("second").ajax).toMatchObject({ stopped: true, products: [],
      pendingProductUrls: ["https://second.example/products/record"] });
    expect(calls.filter(url => url.startsWith("https://second."))).toHaveLength(2);
    expect(result.get("first").ajax.products.map(product => product.variants[0].price)).toEqual([21.99, 21.99]);
    await result.get("first").read(sources[0].url);
    expect(calls.filter(url => url === sources[0].url)).toHaveLength(1);
  });

  it("selects the current stores, preserving browser-only restrictions", () => {
    const catalog = new Map(getActiveRetailSources().map(source => [source.id, source]));
    expect(catalog.get("merge-records")).toMatchObject({ baseUrl: "https://mergerecords.com/collections/lps", crawlType: "shopify-store" });
    expect(catalog.get("deep-discount")).toMatchObject({ baseUrl: "https://www.deepdiscount.com/collections/shop-vinyl", crawlType: "shopify-store" });
    expect(catalog.get("run-for-cover-records").baseUrl).toBe("https://runforcoverrecords.com/collections/vinyl-shop");
    expect(catalog.get("def-jam").browserObservationOnly).toBe(true);
    expect(catalog.get("stones-throw")).toMatchObject({ baseUrl: "https://www.stonesthrow.com/store/", crawlType: "retailer" });
  });
});

describe("Stones Throw format-specific offers", () => {
  const url = "https://www.stonesthrow.com/store/album/";
  const heading = '<div class="merch__content"><h1 class="merch__title">Album</h1><h3 class="merch__vendor">Artist</h3>';
  const row = (format, price, id) => '<div class="merch__buy-details"><div class="merch__price"><span>&#36;</span>' +
    price + '</div><a class="add-to-cart" data-variantid="gid://shopify/ProductVariant/' + id +
    '"><span class="btn__text">Buy ' + format + '</span></a></div>';
  const buttons = '<div class="merch__buy-btns">' + row("CD", "9.99", 1) + row("Vinyl", "25.00", 2) + row("Digital", "5.00", 3);
  it("checks the individual vinyl option and excludes sold-out, future and non-vinyl prices", () => {
    expect(parseStonesThrowVinyl(heading + buttons, url)).toMatchObject([{ currentPrice: 25, stableId: "stones-throw:2" }]);
    expect(parseStonesThrowVinyl(heading + "Vinyl backorder" + buttons, url)).toEqual([]);
    expect(parseStonesThrowVinyl(heading + buttons.replace("Buy Vinyl", "Sold Out"), url)).toEqual([]);
    expect(parseStonesThrowVinyl(heading + buttons, "https://other.example/store/album/")).toEqual([]);
  });
  it("follows only public release pages", () => {
    expect(discoverStonesThrowProducts('<a href="/store/album/"></a><a href="/store/account/"></a>' +
      '<a href="https://store.stonesthrow.com/account"></a><a href="https://other.example/store/item/"></a>', url)).toEqual([url]);
  });
});
