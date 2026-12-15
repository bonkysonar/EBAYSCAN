import { readShopifyAjaxCatalog } from "./shopifyAjaxCatalog.mjs";

// Run the inexpensive structured checks across stores first. In particular,
// don't start a bulk feed or speculative sale URLs while another shop has
// yet to get its first request. The shared HTTP queue owns actual concurrency.
export function shopifyScanPlan(sources, { browserOnly, observedIds = new Set(), reviewedOffers = [], comprehensive = false, recovery = false } = {}) {
  const reviewed = new Set(reviewedOffers.map(offer => offer.sourceId));
  const shops = sources.filter(source => !browserOnly && !source.browserObservationOnly && !observedIds.has(source.id) &&
    source.sourceType === "shopify-store" && !reviewed.has(source.id));
  const hosts = new Set(shops.map(source => new URL(source.url).host));
  // A small scan keeps its depth. Broader discovery shares the first pass
  // between shops. Explicit comprehensive scans keep their existing depth.
  const maxProducts = comprehensive ? 60 : Math.min(recovery ? 6 : 60, Math.max(4, Math.floor(180 / Math.max(1, shops.length))));
  return { shops, hosts, maxProducts };
}

export async function readShopifyFirstPass(plan, fetchPage, seedUrlsFor) {
  return new Map(await Promise.all(plan.shops.map(async source => {
    const started = Date.now();
    // The sale parser needs the exact collection already read for product
    // links. Reuse the same response, including failures, within this scan.
    let collection;
    function read(url, options) {
      if (url !== source.url || options?.headers) return fetchPage(url, options);
      return collection ??= fetchPage(url, options);
    }
    try {
      const ajax = await readShopifyAjaxCatalog(source, read, {
        seedUrls: seedUrlsFor(source), maxProducts: plan.maxProducts, mixCatalog: true,
      });
      return [source.id, { ajax, read, elapsedMs: Date.now() - started }];
    } catch (error) {
      // Keep one invalid response from losing other stores' results.
      return [source.id, { error, elapsedMs: Date.now() - started }];
    }
  })));
}
