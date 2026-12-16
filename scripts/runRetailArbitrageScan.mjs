import { suppressedOffers } from "./lib/dailyRecovery.mjs";
import { candidateIdentity } from "./lib/researchExclusions.mjs";
import { applyRetailLearning } from "./lib/retailLearning.mjs";
import { latestRetailScan } from "./lib/latestRetailScan.mjs";
import { catalogRechecks, huntSources, recentHuntSelections } from "./lib/retailHuntHistory.mjs";
import { checkCompetition } from "./lib/huntCompetition.mjs";
import { retailHuntReport } from "./lib/retailHuntReport.mjs";
import { recentUnpriceableOffers, unchangedUnpriceableOffer } from "./lib/researchExclusions.mjs";
import { beginResearchWrite } from "./lib/retailResearchSession.mjs";
import { publicationRequest } from "./lib/retailPublicationClient.mjs";
import { discoverVinylPriceDrop } from "./lib/vinylPriceDropDiscovery.mjs";
import { discoverSlickdealsFeeds } from "./lib/dealFeedDiscovery.mjs";
import { webSaleDiscovery } from "./lib/webSaleDiscovery.mjs";
import { createAlbumDemandIndex } from "./lib/albumDemand.mjs";
import { createMarketplaceAlbumDemandIndex } from "./lib/marketplaceAlbumDemand.mjs";
import { createCapturedSoldIndex } from "./lib/capturedSoldIndex.mjs";
import { buildSoldResearchQueryVariants } from "../src/lib/arbitrage/soldResearchLinks.mjs";
import {
  extractRetailCampaigns,
  applyCampaignOffers,
  campaignBasketScenario,
} from "./lib/campaignOffers.mjs";
import { deepDiscountCredit, shopifyIdentity, retailEligibility } from "./lib/retailIdentity.mjs";
import { shopifyScanPlan, readShopifyFirstPass } from "./lib/shopifyScanPlan.mjs";
import { failedSourceIds, observedProductSources } from "./lib/sourceRecovery.mjs";
import { prefetchShopifyCatalog } from "./lib/shopifyFeedPreflight.mjs";
import { assessBrowserRetailObservations, browserObservationUrl, browserObservationPage, browserSourceDiagnostics, browserProductCandidates, preferObservedSkuCandidates } from "./lib/browserRetailObservations.mjs";
import { reviewedRetailOffers } from "./lib/reviewedRetailOffers.mjs";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { currentHistory, dailyPriceCheck, guideLookup } from "./lib/dailyPriceCheck.mjs";
import {
  extractAmazonAsin,
  extractSlickdealsDealCards,
  parseOldRedditDealPage,
  parseRedditAtomFeed,
  splitDealArtistTitle,
} from "./lib/dealSourceAdapters.mjs";
import {
  assessRecordCandidate,
  candidateQualityScore,
  isHighSignalProductFind,
  purchaseOfferVerificationForSource,
  rankAndSelectCandidatesWithDiagnostics,
  selectResearchCandidates,
} from "./lib/candidatePipeline.mjs";
import { createPoliteFetcher } from "./lib/politeHttp.mjs";
import { purchaseHuntLanes, historyAlbums, watchAlbums, withCompetingStock } from "./lib/marketplaceHunt.mjs";
import { fastResearchSignal, prepareFastHuntFind } from "./lib/fastResearch.mjs";
import { prepareDailyReserves } from "./lib/dailyReserves.mjs";
import {
  DEFAULT_EBAY_PURCHASE_LANES,
  discoverEbayPurchases,
  ebayPurchaseOfferVerification,
  getEbayApplicationToken,
} from "./lib/ebayPurchaseDiscovery.mjs";
import {
  fieldstackResultsUrl,
  parseFieldstackResultTotal,
  parseFieldstackResultsPayload,
  parseFieldstackSearchConfig,
} from "./lib/fieldstackCatalog.mjs";
import { buildLocalSoldEvidence } from "./lib/localSoldEvidence.mjs";
import { assessRunQuality } from "./lib/runQuality.mjs";
import { normalizeSoldText } from "./lib/soldHistoryAggregation.mjs";
import {
  dedupeSaleCampaigns,
  discoverSaleLinks,
  advertisedCollectionLinks,
  extractPromoCode,
  hasBogoOfferSignal,
  hasCoherentSaleClaim,
  hasCouponSignal,
  httpFailureKind,
  isSaleSpecificUrl,
  sourceEntryTargetsWithPriorRechecks,
  verifiedSalePathOffer,
} from "./lib/retailSaleDiscovery.mjs";
import {
  priorSaleRecheckUrlsForSource,
  reconcileSaleCampaigns,
  saleCampaignIdFor,
  saleCampaignLedgerFromPayload,
} from "./lib/saleCampaignLifecycle.mjs";
import {
  decodeHtmlEntities,
  inferRetailArtist,
  inferRetailTitle,
  parseRetailProductPrices,
  parseAcousticSoundsListingIdentity,
} from "./lib/retailListingParsing.mjs";
import { discoverRetailCatalogLinks, isMissingRetailPage } from "./lib/retailCatalogDiscovery.mjs";
import { discoverRetailPaginationLinks, discoverNewestForumPages } from "./lib/retailPagination.mjs";
import { extractRetailProductCards } from "./lib/retailProductCards.mjs";
import {
  extractShopifyCurrency,
  normalizeShopifyProducts,
  selectShopifyCollectionLanes,
  shopifyCatalogUrls,
} from "./lib/shopifyCatalog.mjs";
import { parseStructuredRetailCatalog } from "./lib/structuredRetailCatalog.mjs";
import { discoverMagentoGroupedProducts, parseMagentoGroupedVinyl } from "./lib/magentoGroupedCatalog.mjs";
import { discoverBarsukProductUrls, readBuyButtonVinylProduct } from "./lib/shopifyBuyButtonCatalog.mjs";
import { discoverThrillJockeyProducts, parseThrillJockeyVinyl } from "./lib/thrillJockeyCatalog.mjs";
import { discoverTopshelfProducts, parseTopshelfVinyl } from "./lib/topshelfCatalog.mjs";
import { discoverStonesThrowProducts, parseStonesThrowVinyl } from "./lib/stonesThrowCatalog.mjs";
import { discoverHonestJonsProducts, parseHonestJonsVinyl, discoverResidentProducts, parseResidentVinyl, discoverZavviProducts, parseZavviVinyl, discoverPlasticHeadProducts, parsePlasticHeadVinyl } from "./lib/ukFormatCatalog.mjs";
import { discoverDominoProducts, parseDominoVinyl } from "./lib/dominoCatalog.mjs";
import { formatRetailAdapter } from "./lib/formatRetailAdapters.mjs";
import {
  assessWalmartAbsolutePrice,
  isFirstPartyWalmartOffer,
  parseWalmartCatalogPage,
} from "./lib/walmartCatalog.mjs";
import {
  candidateTierRank,
  evaluateOpportunity,
} from "../src/lib/arbitrage/evaluateOpportunity.mjs";

beginResearchWrite();
const WORKSPACE = process.cwd();
const DEFAULT_OUTPUT_DIR = join(WORKSPACE, "exports", "arbitrage-finds");
const DEFAULT_SOLD_INDEX_PATH = join(
  WORKSPACE,
  "exports",
  "sold-history",
  "sold-comps-index.json",
);
const SOURCE_FILE = join(
  WORKSPACE,
  "src",
  "lib",
  "arbitrage",
  "vinylShopSources.ts",
);
const LOCAL_ENV_PATH = join(WORKSPACE, ".env.local");
const DEFAULT_TAX_RATE = 0.095;
const EBAY_RESEARCH_NEW_CONDITION_ID = "1000";
const EBAY_RESEARCH_VINYL_CATEGORY_ID = "176985";
const DEFAULT_MAX_PRODUCT_FINDS = 80;
const DEFAULT_MAX_SALE_EVENTS = 40;
const DEFAULT_MAX_DISCOVERED_CATALOG_PAGES = 2;
const DEFAULT_MAX_DISCOVERED_SALE_PAGES = 5;
const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
const DEFAULT_DISCOVERY_DETAIL_LIMIT = 30;
const DEFAULT_DISCOVERY_CONCURRENCY = 5;
const DEFAULT_SOURCE_CONCURRENCY = 4;
const DEFAULT_FETCH_RETRIES = 2;
const DEFAULT_FETCH_RETRY_DELAY_MS = 1_000;
const DEFAULT_HOST_DELAY_MS = 650;
const DEFAULT_GENERIC_MAX_PAGES = 5;
// Finish useful current offers before their prices and market evidence expire.
// The full discovery pool remains in the local draft, outside required research.
const DEFAULT_MAX_RESEARCH_POOL_SIZE = 12;
const DEFAULT_RESEARCH_POOL_MULTIPLIER = 3;
const DEFAULT_SHOPIFY_COLLECTION_LANES = 6;
const DEFAULT_SHOPIFY_MAX_PAGES = 10;
const DEFAULT_SHOPIFY_ROOT_MAX_PAGES = 2;
const DEFAULT_WALMART_MAX_PAGES = 10;
const DEFAULT_WALMART_AVAILABILITY_DETAIL_LIMIT = 40;
const DEFAULT_EBAY_PURCHASE_MAX_CANDIDATES = 5_000;
const DEFAULT_EBAY_PURCHASE_MAX_DETAIL_REQUESTS = 150;
const DEFAULT_EBAY_PURCHASE_MAX_LANES = 10;
const DEFAULT_EBAY_PURCHASE_MAX_PAGES_PER_LANE = 4;
const DEFAULT_EBAY_PURCHASE_PAGE_SIZE = 100;
const DEFAULT_ACTIVE_ENRICHMENT_TIMEOUT_MS = 10 * 60 * 1000;
const DEFAULT_SOLD_HISTORY_SYNC_TIMEOUT_MS = 30 * 60 * 1000;
const SCANNER_VERSION = "retail-arbitrage-scanner/5";

loadLocalEnv(LOCAL_ENV_PATH);

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value = "true"] = arg.replace(/^--/, "").split("=");
    return [key, value];
  }),
);
const profitHunt = args.has("profitHunt");
const recoverSources = args.has("recoverFrom");
if (args.has("emptyOnly") && !recoverSources) throw new Error("--emptyOnly requires --recoverFrom");
const defaultHunt = profitHunt && !recoverSources && !args.has("sources") && !args.has("source");
if (recoverSources) {
  if (!profitHunt || args.has("sources") || args.has("source"))
    throw new Error("Use --recoverFrom with arbitrage:hunt instead of a source list");
  const drafts = args.get("recoverFrom").split(",").map(file => JSON.parse(readFileSync(resolve(file.trim()), "utf8")));
  args.set("sources", failedSourceIds(drafts, { emptyOnly: args.has("emptyOnly") }).join(","));
  args.set("skipActiveEnrichment", "true");
  if (!args.has("outputDir")) args.set("outputDir", "exports/source-repair");
}
const SOLD_INDEX_PATH = process.env.RETAIL_SOLD_INDEX_PATH
  ? resolve(process.env.RETAIL_SOLD_INDEX_PATH)
  : DEFAULT_SOLD_INDEX_PATH;
if (profitHunt) {
  if (args.has("mode") && args.get("mode") !== "sale-radar") throw new Error("Profit hunt uses bounded sale-radar discovery");
  args.set("skipUpload", "true");
  if (!args.has("dailySchedule")) args.set("skipEbaySync", "true");
  if (defaultHunt) args.set("sources", huntSources(new Date().toISOString()).join(","));
  if (!args.has("outputDir")) args.set("outputDir", "exports/profit-hunt");
  if (!args.has("maxResearchPoolSize")) args.set("maxResearchPoolSize", "3");
}
const scanMode = args.get("mode") ?? "sale-radar";
const OUTPUT_DIR = args.get("outputDir")
  ? resolve(WORKSPACE, args.get("outputDir"))
  : DEFAULT_OUTPUT_DIR;
const maxProductFinds = parseLimit(
  args.get("maxProductFinds"),
  scanMode === "comprehensive"
    ? Number.POSITIVE_INFINITY
    : DEFAULT_MAX_PRODUCT_FINDS,
);
const maxSaleEvents = parseLimit(
  args.get("maxSaleEvents"),
  scanMode === "comprehensive" ? 0 : DEFAULT_MAX_SALE_EVENTS,
);
const maxDiscoveredCatalogPages = parseLimit(
  args.get("maxDiscoveredCatalogPages"),
  DEFAULT_MAX_DISCOVERED_CATALOG_PAGES,
);
const maxDiscoveredSalePages = parseLimit(
  args.get("maxDiscoveredSalePages"),
  DEFAULT_MAX_DISCOVERED_SALE_PAGES,
);
const fetchTimeoutMs = parseLimit(
  args.get("fetchTimeoutMs"),
  DEFAULT_FETCH_TIMEOUT_MS,
);
const discoveryDetailLimit = parseLimit(
  args.get("discoveryDetailLimit"),
  DEFAULT_DISCOVERY_DETAIL_LIMIT,
);
const discoveryConcurrency = parseLimit(
  args.get("discoveryConcurrency"),
  DEFAULT_DISCOVERY_CONCURRENCY,
);
const sourceConcurrency = parseLimit(
  args.get("sourceConcurrency"),
  DEFAULT_SOURCE_CONCURRENCY,
);
const fetchRetries = parseLimit(
  args.get("fetchRetries"),
  DEFAULT_FETCH_RETRIES,
);
const fetchRetryDelayMs = parseLimit(
  args.get("fetchRetryDelayMs"),
  DEFAULT_FETCH_RETRY_DELAY_MS,
);
const hostDelayMs = parseLimit(args.get("hostDelayMs"), DEFAULT_HOST_DELAY_MS);
const genericMaxPages = parseLimit(
  args.get("genericMaxPages"),
  DEFAULT_GENERIC_MAX_PAGES,
);
const shopifyCollectionLanes = parseLimit(
  args.get("shopifyCollectionLanes"),
  DEFAULT_SHOPIFY_COLLECTION_LANES,
);
const shopifyMaxPages = parseLimit(
  args.get("shopifyMaxPages"),
  DEFAULT_SHOPIFY_MAX_PAGES,
);
const shopifyRootMaxPages = parseLimit(
  args.get("shopifyRootMaxPages"),
  DEFAULT_SHOPIFY_ROOT_MAX_PAGES,
);
const includeShopifyRootCatalog = args.get("shopifyRootCatalog") === "true";
const walmartMaxPages = parseLimit(
  args.get("walmartMaxPages"),
  DEFAULT_WALMART_MAX_PAGES,
);
const walmartAvailabilityDetailLimit = parseLimit(
  args.get("walmartAvailabilityDetailLimit"),
  DEFAULT_WALMART_AVAILABILITY_DETAIL_LIMIT,
);
const ebayPurchaseMaxCandidates = parseLimit(
  args.get("ebayPurchaseMaxCandidates"),
  DEFAULT_EBAY_PURCHASE_MAX_CANDIDATES,
);
const ebayPurchaseMaxDetailRequests = parseLimit(
  args.get("ebayPurchaseMaxDetailRequests"),
  DEFAULT_EBAY_PURCHASE_MAX_DETAIL_REQUESTS,
);
const ebayPurchaseMaxLanes = parseLimit(
  args.get("ebayPurchaseMaxLanes"),
  DEFAULT_EBAY_PURCHASE_MAX_LANES,
);
const ebayPurchaseMaxPagesPerLane = parseLimit(
  args.get("ebayPurchaseMaxPagesPerLane"),
  DEFAULT_EBAY_PURCHASE_MAX_PAGES_PER_LANE,
);
const ebayPurchasePageSize = parseLimit(
  args.get("ebayPurchasePageSize"),
  DEFAULT_EBAY_PURCHASE_PAGE_SIZE,
);
const researchPoolMultiplier = parsePositiveNumber(
  args.get("researchPoolMultiplier"),
  DEFAULT_RESEARCH_POOL_MULTIPLIER,
);
const maxResearchPoolSize = parseLimit(
  args.get("maxResearchPoolSize"),
  DEFAULT_MAX_RESEARCH_POOL_SIZE,
);
const researchPoolProductLimit =
  scanMode === "comprehensive" || !Number.isFinite(maxProductFinds)
    ? Number.POSITIVE_INFINITY
    : !args.has("researchPoolMultiplier")
      ? maxResearchPoolSize
      : Math.min(
        maxResearchPoolSize,
        Math.max(
          maxProductFinds,
          Math.ceil(maxProductFinds * researchPoolMultiplier),
        ),
      );
const activeEnrichmentTimeoutMs = parsePositiveNumber(
  args.get("activeEnrichmentTimeoutMs"),
  DEFAULT_ACTIVE_ENRICHMENT_TIMEOUT_MS,
);
const soldHistorySyncTimeoutMs = parsePositiveNumber(
  args.get("soldHistorySyncTimeoutMs") ??
    args.get("sold-history-sync-timeout-ms"),
  DEFAULT_SOLD_HISTORY_SYNC_TIMEOUT_MS,
);
const skipEbaySync =
  args.has("skipEbaySync") ||
  args.has("skip-ebay-sync") ||
  args.get("ebaySync") === "false" ||
  args.get("ebay-sync") === "false";
const skipActiveEnrichment =
  args.has("skipActiveEnrichment") || args.get("enrichActive") === "false";
const skipUpload = args.has("skipUpload") || args.get("upload") === "false";
const maxActiveQueries = parseLimit(
  args.get("maxActiveQueries"),
  researchPoolProductLimit,
);

const requestedSourceIds = new Set(
  String(args.get("sources") ?? args.get("source") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);
const sourceCatalog = await readVinylSources(SOURCE_FILE);
const webDiscoveryPath = resolve(args.get("webDiscovery") ?? "exports/arbitrage-finds/browser-web-discovery.json");
const webDiscovery = webSaleDiscovery(existsSync(webDiscoveryPath) ? JSON.parse(readFileSync(webDiscoveryPath, "utf8")) : null, sourceCatalog);
const sources = requestedSourceIds.size
  ? sourceCatalog.filter((source) => requestedSourceIds.has(source.id))
  : sourceCatalog;
if (requestedSourceIds.size && sources.length !== requestedSourceIds.size) {
  const matched = new Set(sources.map((source) => source.id));
  const missing = [...requestedSourceIds].filter((id) => !matched.has(id));
  throw new Error(
    `Unknown source id${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}`,
  );
}
const soldHistorySync = runSoldHistorySyncIfConfigured();
function optionalHistory(file) {
  if (!existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch {
    if (!args.has("dailySchedule")) throw Error("Invalid sales history index");
    soldHistorySync.status = "invalid_index";
    return null;
  }
}
const soldIndex = optionalHistory(SOLD_INDEX_PATH);
const capturedAt = new Date().toISOString();
const historyCurrent = currentHistory(soldIndex, capturedAt);
const guideFile = join(dirname(SOLD_INDEX_PATH), "price-guides.json");
let guideRows = [];
if (args.has("dailySchedule") && existsSync(guideFile)) {
  try {
    guideRows = JSON.parse(readFileSync(guideFile,"utf8"));
    if (!Array.isArray(guideRows)) throw Error("Expected an array");
  } catch { console.warn("Ignoring invalid local price guide file"); }
}
const lookupGuide = guideLookup(guideRows,capturedAt);
if (args.has("dailySchedule")) soldHistorySync.current = historyCurrent;
const albumDemandIndex = createAlbumDemandIndex(soldIndex ?? {}, { now: capturedAt });
const repeatAlbums = profitHunt ? historyAlbums(soldIndex, capturedAt) : [];
const rechecks = profitHunt && args.has("huntCatalog")
  ? catalogRechecks(JSON.parse(readFileSync(resolve(args.get("huntCatalog")), "utf8")), sources, albumDemandIndex, capturedAt)
  : new Map();
const previouslySelected = profitHunt ? recentHuntSelections(OUTPUT_DIR, capturedAt) : null;
const marketplaceResearchPath = resolve("exports/arbitrage-finds/browser-product-research.json");
const marketplaceCaptures = existsSync(marketplaceResearchPath) ? JSON.parse(readFileSync(marketplaceResearchPath, "utf8")) : {};
const capturedSoldIndex = createCapturedSoldIndex(marketplaceCaptures, capturedAt);
const marketplaceAlbumDemandIndex = createMarketplaceAlbumDemandIndex(marketplaceCaptures, capturedAt);
const inboxPath = join(DEFAULT_OUTPUT_DIR, "browser-source-observations.json");
const observationFile = args.get("browserObservations") ?? (profitHunt && existsSync(inboxPath) ? inboxPath : null);
const browserObservationAssessment = observationFile
  ? assessBrowserRetailObservations(JSON.parse(readFileSync(resolve(observationFile), "utf8")), sourceCatalog, capturedAt)
  : { pages: [], diagnostics: [], summary: { total: 0, accepted: 0, expired: 0, rejected: 0 } };
// Exact retailer checks for a discovery lead verify that selected offer during
// curation. They cannot stand in for a publisher catalog or seed a broad scan.
const browserObservations = browserObservationAssessment.pages.filter(page => !page.retailerOfferEvidence);
const freshProductSources = observedProductSources(browserObservations);
const observedIds = recoverSources ? freshProductSources : new Set(
  [...freshProductSources].filter(id => profitHunt && ["def-jam", "rough-trade", "target"].includes(id)),
);
if (defaultHunt) {
  sources.push(...sourceCatalog.filter(source => observedIds.has(source.id) && !requestedSourceIds.has(source.id)));
  for (const source of sources) requestedSourceIds.add(source.id);
}
const sourceMetadataById = new Map(sources.map(source => [source.id, source]));
if (browserObservationAssessment.diagnostics.length)
  console.log("Browser observation intake: " + JSON.stringify(browserObservationAssessment.summary));
const browserPagesByUrl = new Map(browserObservations.map((page) => [browserObservationUrl(page.url), page]));
const reviewedOffers = args.get("reviewedOffers") ? reviewedRetailOffers(JSON.parse(readFileSync(resolve(args.get("reviewedOffers")), "utf8")), capturedAt) : [];
const runId = `scan-${timestampForFile(capturedAt)}`;
const previousScanState = loadPreviousScanState(OUTPUT_DIR, args.get("previousScan"));
const sourceReports = [];
const allCandidates = [];
const allSaleEvents = [];
const inaccessibleRetailHosts = new Set();
const scanTargets = sources.map(source => {
  const previous = previousScanState.preferredUrls.get(source.id);
  return {
    ...source,
    priorSaleUrls: [...new Set([...(webDiscovery.sourceUrls[source.id] ?? []),
      ...priorSaleRecheckUrlsForSource(previousScanState.saleCampaignLedger, source)])],
    url: compatiblePreferredSourceUrl(source.url, previous) ? previous : source.url,
  };
});
const shopifyPlan = shopifyScanPlan(scanTargets, {
  browserOnly: args.has("browserOnly"), observedIds, reviewedOffers, comprehensive: scanMode === "comprehensive", recovery: recoverSources,
});
const scheduledFetch = createPoliteFetcher({
  baseRetryDelayMs: fetchRetryDelayMs + (args.has("dailySchedule") ? Math.random() * 400 : 0),
  maxConcurrency: sourceConcurrency,
  maxRetries: fetchRetries,
  minHostDelayMs: hostDelayMs,
  pacedHosts: shopifyPlan.hosts,
  minStartIntervalMs: 850,
  requestTimeoutMs: fetchTimeoutMs,
  // Access challenges are frequently delivered as 429 HTML by retailer hosts.
  // Defer that host to a normal browser observation instead of repeating it.
  retryStatuses: new Set([408, 425, 500, 502, 503, 504]),
});
const initialShopifyReads = await readShopifyFirstPass(shopifyPlan, fetchPage, source => [
  ...browserObservations.filter(page => page.sourceId === source.id).flatMap(page => [
    page.url, ...(page.links ?? []).map(link => typeof link === "string" ? link : link.url ?? link.href),
    ...(page.catalogProducts ?? []).map(product => product.url),
  ]),
  ...(rechecks.get(source.id) ?? []),
]);

const sourceScanResults = await mapWithConcurrency(
  sources,
  sourceConcurrency,
  async (source, index) => {
    const startedAt = Date.now() - (initialShopifyReads.get(source.id)?.elapsedMs ?? 0);
    const catalogUrl = source.url;
    const scanTarget = scanTargets[index];
    const preferredUrl = scanTarget.url;
    try {
      const scanResult = await scanSource(scanTarget);
      const candidates = scanResult.candidates ?? [];
      const saleEvents = scanResult.saleEvents ?? [];
      const pageReports = scanResult.pageReports ?? [];
      const failedPages = pageReports.filter(
        (report) => report.status === "error",
      );
      const successfulPages = pageReports.filter(
        (report) => report.status === "available",
      );
      const successfulSalePages = successfulPages.filter(
        (report) =>
          (report.role ?? inferredPageRole(report.purpose)) === "sale",
      );
      const coverage = pageCoverage(pageReports, source);
      const report = {
        candidateCount: candidates.length,
        adapterStats: scanResult.adapterStats,
        catalogUrl,
        ...coverage,
        ...sourceMetadataForReport(source),
        ...(scanResult.reportFields ?? {}),
        elapsedMs: Date.now() - startedAt,
        id: source.id,
        name: source.name,
        pageErrors: failedPages,
        preferredUrl:
          scanResult.preferredUrl ??
          preferredSourceUrl(scanTarget.url, pageReports),
        resolvedUrls: [
          ...new Set(successfulPages.map((report) => report.resolvedUrl)),
        ],
        salePageCheckedUrls: [
          ...new Set(
            successfulSalePages.flatMap((page) => [
              page.requestedUrl,
              page.resolvedUrl,
            ]),
          ),
        ].filter(Boolean),
        saleEventCount: saleEvents.length,
        status:
          scanResult.sourceStatus ??
          sourceReportStatus(coverage, candidates, saleEvents),
        url: preferredUrl,
      };
      console.log(
        `${source.name}: ${candidates.length} candidates, ${saleEvents.length} sale signals`,
      );
      return { candidates, report, saleEvents };
    } catch (error) {
      const pageReports = error?.pageReports ?? [];
      const successfulPages = pageReports.filter(
        (report) => report.status === "available",
      );
      const successfulSalePages = successfulPages.filter(
        (report) =>
          (report.role ?? inferredPageRole(report.purpose)) === "sale",
      );
      const coverage = pageCoverage(pageReports, source);
      const report = {
        candidateCount: 0,
        catalogUrl,
        ...coverage,
        ...sourceMetadataForReport(source),
        elapsedMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
        id: source.id,
        name: source.name,
        ...(error?.pendingProductUrls?.length ? { pendingProductUrls: error.pendingProductUrls } : {}),
        pageErrors: pageReports.filter((page) => page.status === "error"),
        saleEventCount: 0,
        status: "error",
        preferredUrl,
        resolvedUrls: [
          ...new Set(successfulPages.map((report) => report.resolvedUrl)),
        ],
        salePageCheckedUrls: [
          ...new Set(
            successfulSalePages.flatMap((page) => [
              page.requestedUrl,
              page.resolvedUrl,
            ]),
          ),
        ].filter(Boolean),
        url: preferredUrl,
      };
      console.log(
        `${source.name}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { candidates: [], report, saleEvents: [] };
    }
  },
);

for (const result of sourceScanResults) {
  Object.assign(result.report, browserSourceDiagnostics(browserObservations, result.report.id));
  sourceReports.push(result.report);
  allCandidates.push(...result.candidates.map(candidate => ({
    ...candidate,
    ...(parseAcousticSoundsListingIdentity(candidate.sourceListingTitle, candidate) ?? {}),
  })));
  allSaleEvents.push(...result.saleEvents);
}

const dedupedSaleEvents = dedupeSaleEvents(allSaleEvents);
const verifiedSaleCampaigns = dedupedSaleEvents.map((event) => ({
  ...event,
  saleCampaignId: saleCampaignIdFor(saleEventToFind(event)),
}));
const saleAdjustedCandidates = applyCampaignOffers(
  allCandidates,
  verifiedSaleCampaigns,
);
const enrichedProducts = applyRetailLearning(
  saleAdjustedCandidates.map((candidate) => {
    // An old index can point us to albums. Do not attach its prices or quantities.
    const enriched = capturedSoldIndex.enrich(enrichCandidate(candidate, args.has("dailySchedule") && !historyCurrent ? null : soldIndex));
    const prepared = profitHunt ? prepareFastHuntFind(enriched, repeatAlbums) : enriched;
    if (profitHunt && args.has("dailySchedule"))
      prepared.dailyPriceCheck = dailyPriceCheck(prepared, capturedAt, lookupGuide(prepared), previouslySelected.change(prepared));
    return {
      ...prepared,
      requiresRetailVerification: true,
      learningEvidenceRevision: JSON.stringify([
        enriched.soldEvidence?.latestSaleDate,
        enriched.soldEvidence?.unitsSold90Days,
        enriched.soldEvidence?.status,
      ]),
    };
  }),
  await readScannerFeedback(),
).filter((find) => find.purchasePrice > 0 && !find.learningSuppressed);
const blockedOffers = args.has("dailySchedule")
  ? suppressedOffers(join(WORKSPACE, "exports", "daily-retail-control"), Date.parse(capturedAt)) : new Set();
const researchOptions = {
  limit: researchPoolProductLimit,
  demandFirst: profitHunt,
  dailySchedule: args.has("dailySchedule"),
  freshDealShare: profitHunt ? 0 : 1 / 3,
  prioritizeRetailSales: true,
  profitHunt,
  previouslySelected,
  recentlyBlocked: find => blockedOffers.has(candidateIdentity(find)) || unchangedUnpriceableOffer(find, previousScanState.recentUnpriceable),
  uniqueAlbums: true,
  now: capturedAt,
};
const signal = find => profitHunt ? fastResearchSignal(find, capturedAt) ||
  (args.has("dailySchedule") && isHighSignalProductFind(find)) : isHighSignalProductFind(find);
const eligible = scanMode === "comprehensive" ? [] : enrichedProducts.filter(signal);
let competition;
if (profitHunt && !skipActiveEnrichment && researchPoolProductLimit > 0 && maxActiveQueries > 0) {
  const shortlist = selectResearchCandidates(eligible, {
    ...researchOptions, limit: Math.min(15, researchPoolProductLimit * 5,
      args.has("maxActiveQueries") ? maxActiveQueries : Infinity),
  });
  competition = await checkCompetition(shortlist.selected);
  for (const row of eligible) {
    if (competition.newlyResearchable.has(row.id)) row.reopenedForFastTurnResearch = true;
  }
  // Keep the actual offer checked. A more expensive copy of a screened-out
  // album must not slip back in from the full set of search results.
  researchOptions.competitionBatch = new Set(shortlist.selected.map(find => find.id));
  researchOptions.belowTarget = find => competition.statuses.get(find.id) === "undercut";
}
const researchSelection =
  scanMode === "comprehensive"
    ? rankAndSelectCandidatesWithDiagnostics(enrichedProducts, {
        limit: Number.POSITIVE_INFINITY,
      })
    : selectResearchCandidates(eligible, researchOptions);
const researchProductFinds = researchSelection.selected;
for (const report of sourceReports) {
  for (const outcome of report.adapterStats?.dealOutcomes ?? []) {
    if (!outcome.candidateId) continue;
    const find = enrichedProducts.find(row => row.id === outcome.candidateId);
    outcome.researchStatus = researchProductFinds.some(row => row.id === outcome.candidateId)
      ? "queued" : !find ? "learning_suppressed" : !signal(find)
        ? "below_discovery_threshold" : "deferred_research_budget";
  }
}
const researchSourceReports = annotateSourceYield(
  sourceReports,
  enrichedProducts,
  researchProductFinds,
  { researchSelectionDiagnostics: researchSelection.diagnostics },
);
const saleObservations = verifiedSaleCampaigns.map((event) =>
  saleEventToFind({
    ...event,
    basketScenario: campaignBasketScenario(allCandidates, event, capturedAt),
  }),
);
const saleLifecycle = reconcileSaleCampaigns({
  observedAt: capturedAt,
  previousLedger: previousScanState.saleCampaignLedger,
  runId,
  saleEvents: saleObservations,
  sourceReports: researchSourceReports,
});
const saleEventFinds = [...saleLifecycle.activeSaleEvents]
  .sort((left, right) => saleEventPriority(right) - saleEventPriority(left))
  .slice(0, maxSaleEvents);
const scored = [...saleEventFinds, ...researchProductFinds].sort(
  (left, right) => {
    const leftPriority = opportunitySortPriority(left);
    const rightPriority = opportunitySortPriority(right);
    if (leftPriority !== rightPriority) return rightPriority - leftPriority;
    const leftMargin = estimatedMargin(left);
    const rightMargin = estimatedMargin(right);
    return (
      rightMargin - leftMargin ||
      (right.totalSoldCount ?? 0) - (left.totalSoldCount ?? 0)
    );
  },
);

const reserveIds = profitHunt && args.has("dailySchedule") ? selectResearchCandidates(eligible,
  { ...researchOptions, limit: 6 }).selected.filter(row => !researchProductFinds.some(primary => primary.id === row.id))
    .slice(0, 3).map(row => row.id) : [];
let payload = {
  ...(profitHunt ? {
    ...(args.has("dailySchedule") ? { shadowReserves: await prepareDailyReserves(reserveIds, enrichedProducts) } : {}),
    profitHunt: { competition: competition?.summary ?? { status: "skipped" } },
  } : {}),
  browserObservationIntake: { summary: browserObservationAssessment.summary, diagnostics: browserObservationAssessment.diagnostics },
  discoveryCandidates: enrichedProducts,
  researchCohort: {
    version: 1,
    policy: scanMode === "comprehensive" ? "explicit_comprehensive" : "fresh_bounded_shortlist",
    discovered: enrichedProducts.length,
    selected: researchProductFinds.length,
    deferred: Math.max(0, enrichedProducts.length - researchProductFinds.length),
    freshDealSelected: researchSelection.diagnostics.freshDealSelectedCount ?? 0,
    campaignSelected: researchProductFinds.filter(find => find.appliedSaleCampaignId).length,
    previousExclusionsDeferred: researchSelection.diagnostics.previousExclusionsDeferred ?? 0,
    limit: Number.isFinite(researchPoolProductLimit) ? researchPoolProductLimit : null,
  },
  discoveryAudit: webDiscovery,
  createdAt: capturedAt,
  finds: scored,
  phase: "scan",
  researchFirstWindowDays: 365,
  publicationStatus: "draft",
  researchPool: {
    maxActiveQueries,
    maxVisibleProductFinds: maxProductFinds,
    productCandidateCount: researchProductFinds.length,
    selectionDiagnostics: researchSelection.diagnostics,
  },
  runId,
  runManifest: {
    scannerVersion: SCANNER_VERSION,
    requestedSourceIds: [...requestedSourceIds].sort(),
    scannedSourceCount: sources.length,
    sourceCatalogCount: sourceCatalog.length,
    startedAt: capturedAt,
  },
  runMode: scanMode,
  runQuality: assessRunQuality(researchSourceReports),
  saleCampaignLedger: saleLifecycle.ledger,
  saleEvents: saleLifecycle.activeSaleEvents,
  saleLifecycleSummary: saleLifecycle.summary,
  saleObservations,
  schemaVersion: 2,
  soldHistorySync,
  source:
    scanMode === "comprehensive"
      ? "comprehensive-retail-arbitrage-scan"
      : "sale-radar-retail-arbitrage-scan",
  sourceReports: researchSourceReports,
  summary: {
    ...summarize(scored, researchSourceReports, researchSelection.diagnostics),
    researchPoolProductFindCount: researchProductFinds.length,
  },
};

mkdirSync(OUTPUT_DIR, { recursive: true });
const outputPath = join(
  OUTPUT_DIR,
  `retail-arbitrage-${timestampForFile(capturedAt)}.json`,
);
writeFileSync(outputPath, JSON.stringify(payload, null, 2));
const activeEnrichment = profitHunt
  ? { status: "skipped", reason: "Research only. Competition screening does not verify supply." }
  : runActiveEnrichmentIfConfigured(outputPath);
if (activeEnrichment.status === "enriched") {
  payload = JSON.parse(readFileSync(outputPath, "utf8"));
}
const evaluatedAt = new Date().toISOString();
const evaluatedFinds = (payload.finds ?? [])
  .map((find) => evaluateOpportunity(find, {}, evaluatedAt))
  .sort(compareEvaluatedFinds);
const evaluatedSaleFinds = evaluatedFinds.filter(
  (find) => find.opportunityType === "sitewide_sale",
);
const evaluatedProductFinds = evaluatedFinds.filter(
  (find) => find.opportunityType !== "sitewide_sale",
);
const finalSelection = rankAndSelectCandidatesWithDiagnostics(
  evaluatedProductFinds,
  {
    compareCandidates: compareEvaluatedFinds,
    dedupePressings: false,
    limit: maxProductFinds,
    scoreCandidate: evaluatedCandidateScore,
  },
);
const finalProductFinds = finalSelection.selected;
payload.researchCandidates = evaluatedProductFinds;
payload.finds = [...evaluatedSaleFinds, ...finalProductFinds].sort(
  (left, right) =>
    opportunitySortPriority(right) - opportunitySortPriority(left) ||
    (Number(right.candidateScore) || 0) - (Number(left.candidateScore) || 0) ||
    (Number(right.priorityScore) || 0) - (Number(left.priorityScore) || 0) ||
    candidateQualityScore(right) - candidateQualityScore(left),
);
const finalSourceReports = annotateSourceYield(
  sourceReports,
  enrichedProducts,
  finalProductFinds,
  {
    researchSelectionDiagnostics: researchSelection.diagnostics,
    visibleSelectionDiagnostics: finalSelection.diagnostics,
  },
);
payload.sourceReports = finalSourceReports;
payload.selectionDiagnostics = finalSelection.diagnostics;
payload.runManifest = {
  ...payload.runManifest,
  completedAt: evaluatedAt,
};
payload.runQuality = assessRunQuality(finalSourceReports);
payload.summary = {
  ...summarize(payload.finds, finalSourceReports, finalSelection.diagnostics),
  activeEnrichment,
  researchPoolProductFindCount: researchProductFinds.length,
  researchPoolRepresentedSourceCount:
    researchSelection.diagnostics.representedSourceCount,
  soldHistorySync,
};
payload.evaluatedAt = evaluatedAt;
writeFileSync(outputPath, JSON.stringify(payload, null, 2));
const worksheet = profitHunt ? join(OUTPUT_DIR, "research-" + timestampForFile(capturedAt) + ".html") : null;
if (worksheet) {
  writeFileSync(worksheet, retailHuntReport({
    createdAt: capturedAt, offers: researchProductFinds, sourceReports: finalSourceReports,
    competition: payload.profitHunt.competition, soldHistorySync,
  }));
}
const uploadResult = {
  reason: skipUpload
    ? "Disabled by --skipUpload or --upload=false."
    : "Raw scan payloads are drafts; only the curated final payload may publish as latest.",
  status: "skipped",
};

const summary = {
  ...(profitHunt ? {
    worksheet,
    competition: payload.profitHunt.competition,
    shortlist: researchProductFinds.map(row => ({
      source: row.sourceId, researchPriority: row.researchPriority,
      reopenedForFastTurnResearch: row.reopenedForFastTurnResearch === true,
      ...(row.sourceId === "ebay-purchase" ? {} : { screen: row.researchScreen }),
      competition: competition?.statuses.get(row.id) ?? "unchecked",
      ...(row.sourceId !== "ebay-purchase" ? { artist: row.artist, album: row.title,
        sticker: row.purchasePrice, url: row.sourceUrl } : {}),
    })),
  } : {}),
  ...summarize(payload.finds, finalSourceReports, finalSelection.diagnostics),
  researchPoolProductFindCount: researchProductFinds.length,
};
console.log(
  JSON.stringify(
    { activeEnrichment, outputPath, soldHistorySync, uploadResult, ...summary },
    null,
    2,
  ),
);

async function readVinylSources(path) {
  const text = readFileSync(path, "utf8");
  const importedSources = await importVinylShopSources(text);
  if (importedSources.length) return importedSources;

  const catalogSources = readStructuredSourceCatalog(text);
  if (catalogSources.length) return catalogSources;

  const blocks = [
    ...text.matchAll(
      /\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*sourceType:\s*"([^"]+)",\s*url:\s*"([^"]+)",\s*\}/g,
    ),
  ];
  return blocks.map((match) => ({
    id: match[1],
    name: match[2],
    priority: 4,
    sourceType: match[3],
    url: match[4],
  }));
}

async function importVinylShopSources(text) {
  try {
    const ts = await import("typescript");
    const output = ts.transpileModule(text, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const moduleUrl = `data:text/javascript;base64,${Buffer.from(output).toString("base64")}`;
    const module = await import(moduleUrl);
    const fullSources =
      typeof module.getActiveRetailSources === "function"
        ? module.getActiveRetailSources()
        : Array.isArray(module.retailArbitrageSourceCatalog)
          ? module.retailArbitrageSourceCatalog.filter(
              (source) => !source.isDiscoveryOnly,
            )
          : [];
    if (fullSources.length) return fullSources.map(normalizeOperationalSource);
    return Array.isArray(module.vinylShopSources)
      ? module.vinylShopSources.map(normalizeOperationalSource)
      : [];
  } catch {
    return [];
  }
}

function normalizeOperationalSource(source) {
  return {
    ...source,
    name: source.name ?? source.displayName,
    retailSourceType: source.retailSourceType ?? source.sourceType,
    sourceType: source.crawlType ?? source.sourceType,
    url: source.url ?? source.baseUrl,
  };
}

function readStructuredSourceCatalog(text) {
  const sources = [];
  const sourceBlocks = [...text.matchAll(/source\(\{([\s\S]*?)\}\)/g)];
  const seenDomains = new Set();

  for (const match of sourceBlocks) {
    const block = match[1];
    if (readBooleanField(block, "isDiscoveryOnly")) continue;

    const id = readStringField(block, "id");
    const name = readStringField(block, "displayName");
    const domain = readStringField(block, "domain");
    const sourceType = readStringField(block, "crawlType");
    const url = readStringField(block, "baseUrl");
    const priority = readNumberField(block, "priority") ?? 4;
    if (!id || !name || !domain || !sourceType || !url) continue;
    if (seenDomains.has(domain)) continue;
    seenDomains.add(domain);

    sources.push({
      defaultDiscountThreshold: readNumberField(
        block,
        "defaultDiscountThreshold",
      ),
      domain,
      id,
      minNetProfit: readNumberField(block, "minNetProfit"),
      minROI: readNumberField(block, "minROI"),
      name,
      noiseLevel: readStringField(block, "noiseLevel"),
      priority,
      saleLikelihood: readStringField(block, "saleLikelihood"),
      sourceType,
      url,
    });
  }

  return sources.sort(
    (left, right) =>
      left.priority - right.priority || left.name.localeCompare(right.name),
  );
}

function readStringField(block, fieldName) {
  const match = block.match(new RegExp(`${fieldName}:\\s*"([^"]+)"`));
  return match?.[1] ?? null;
}

function readNumberField(block, fieldName) {
  const match = block.match(
    new RegExp(`${fieldName}:\\s*([0-9]+(?:\\.[0-9]+)?)`),
  );
  return match ? Number(match[1]) : null;
}

function readBooleanField(block, fieldName) {
  return new RegExp(`${fieldName}:\\s*true`).test(block);
}

async function scanSource(source) {
  const reviewed = reviewedOffers.filter(offer => offer.sourceId === source.id);
  if (reviewed.length) return { candidates: reviewed, saleEvents: [], sourceStatus: "partial",
    pageReports: reviewed.map(offer => ({purpose:"reviewed-product",requestedUrl:offer.sourceUrl,resolvedUrl:offer.sourceUrl,role:"catalog",status:"available",observedAt:offer.capturedAt,catalogCoverage:"bounded_primary_pages"})),
    reportFields: {scanComplete:false,coverageStopReason:"individually_reviewed_primary_pages",evidenceScope:"observed_public_pages_only"} };
  const adapter = sourceAdapterFor(source);
  const observed = browserObservations.filter((page) => page.sourceId === source.id);
  let result;
  if (args.has("browserOnly") || source.browserObservationOnly || observedIds.has(source.id)) {
    if (!observed.length) throw new Error(`No fresh browser observations for ${source.id}`);
    const observedReports = observed.map((page) => ({purpose:"browser-observation",requestedUrl:page.url,resolvedUrl:page.url,role:page.catalogProducts?.length || page.productEvidence ? "catalog" : "sale",status:page.outcome === "available" ? "available" : "confirmed_removed",observationMethod:"visible_browser",observedAt:page.capturedAt,catalogCoverage:"bounded_visible_page"}));
    result = genericRetailerResult(source,{pages:observed.filter((page)=>page.outcome === "available").map((page)=>({...browserObservationPage(page),scanPurpose:"browser-observation",scanRootPurpose:"configured"})),pageReports:observedReports});
    result.sourceStatus = "partial";
    result.reportFields = {scanComplete:false,coverageStopReason:"bounded_visible_browser_capture",evidenceScope:"observed_public_pages_only"};
  } else result = await adapter.scan(source);
  return {
    ...result,
    candidates: dedupeCandidates(preferObservedSkuCandidates([...browserProductCandidates(browserObservations, source, stableId), ...(result.candidates ?? [])])),
    adapterStats: {
      adapterFamily: adapter.id,
      ...(result.adapterStats ?? {}),
    },
  };
}

function sourceAdapterFor(source) {
  return [
    {
      id: "slickdeals-publisher-feed",
      matches: (candidate) => candidate.id === "slickdeals-vinyl-records",
      scan: scanSlickdealsFeeds,
    },
    {
      id: "vinyl-price-drop",
      matches: (candidate) => candidate.id === "vinyl-price-drop",
      scan: scanVinylPriceDrop,
    },
    {
      id: "ebay-browse-purchase",
      matches: (candidate) => candidate.id === "ebay-purchase",
      scan: scanEbayPurchaseSource,
    },
    {
      id: "walmart-structured-catalog",
      matches: (candidate) => candidate.id === "walmart",
      scan: scanWalmartSource,
    },
    {
      id: "shopify-structured-catalog",
      matches: (candidate) => candidate.sourceType === "shopify-store",
      scan: scanShopifySource,
    },
    {
      id: "reddit-deal-feed",
      matches: (candidate) => candidate.id.startsWith("reddit-"),
      scan: scanReddit,
    },
    {
      id: "craigslist-classifieds",
      matches: (candidate) => candidate.id.includes("craigslist"),
      scan: scanCraigslist,
    },
    {
      id: "fieldstack-catalog",
      matches: (candidate) =>
        /(?:^|\.)(?:bullmoose|ziarecords)\.com$/i.test(
          candidate.domain ?? new URL(candidate.url).hostname,
        ),
      scan: scanFieldstackSource,
    },
    {
      id: "generic-retailer",
      matches: () => true,
      scan: scanGenericRetailerSource,
    },
  ].find((adapter) => adapter.matches(source));
}

async function scanEbayPurchaseSource(source) {
  const endpointRoot =
    String(process.env.EBAY_ENV ?? "production").toLowerCase() === "sandbox"
      ? "https://api.sandbox.ebay.com"
      : "https://api.ebay.com";
  const tokenResult = await getEbayApplicationToken({
    endpointRoot,
    env: process.env,
    fetchImpl: fetch,
    requestTimeoutMs: fetchTimeoutMs,
  });
  const authorization = {
    credentialSource: tokenResult.credentialSource,
    expiresInSeconds: tokenResult.expiresInSeconds,
    httpStatus: tokenResult.httpStatus ?? null,
    status: tokenResult.status,
  };

  if (!tokenResult.available) {
    const tokenError = Object.assign(new Error(tokenResult.reason), {
      failureKind:
        tokenResult.status === "unavailable"
          ? "configuration_error"
          : "authentication_error",
    });
    return {
      adapterStats: {
        authorization,
        complete: false,
        evidenceScope: "active_purchase_listings_only",
        soldDataIncluded: false,
        stopReason: tokenError.failureKind,
      },
      candidates: [],
      pageReports: [
        failedPageReport(
          "ebay-browse-authorization",
          `${endpointRoot}/identity/v1/oauth2/token`,
          tokenError,
          "catalog",
        ),
      ],
      preferredUrl: source.url,
      reportFields: {
        coverageStopReason: tokenError.failureKind,
        evidenceScope: "active_purchase_listings_only",
        scanComplete: false,
        soldDataIncluded: false,
      },
      saleEvents: [],
      sourceStatus: "error",
    };
  }

  const discovery = await discoverEbayPurchases({
    ...(profitHunt ? { lanes: purchaseHuntLanes(DEFAULT_EBAY_PURCHASE_LANES.slice(0, 3), [...watchAlbums, ...repeatAlbums]) } : {}),
    deliveryPostalCode: process.env.EBAY_DELIVERY_POSTAL_CODE,
    endpointRoot,
    fetchImpl: fetch,
    marketplaceId: process.env.EBAY_MARKETPLACE_ID ?? "EBAY_US",
    maxCandidates: ebayPurchaseMaxCandidates,
    maxDetailRequests: ebayPurchaseMaxDetailRequests,
    maxLanes: ebayPurchaseMaxLanes,
    maxPagesPerLane: ebayPurchaseMaxPagesPerLane,
    pageSize: ebayPurchasePageSize,
    requestTimeoutMs: fetchTimeoutMs,
    token: tokenResult.token,
  });
  const genericAssessmentRejectedByReason = {};
  const candidates = withCompetingStock(discovery.candidates).flatMap((candidate) => {
    const assessment = assessRecordCandidate({
      context: "official eBay Browse API new fixed-price vinyl listing",
      source,
      title: candidate.sourceListingTitle,
      url: candidate.sourceUrl,
    });
    if (!assessment.accepted) {
      for (const reason of assessment.reasons) {
        genericAssessmentRejectedByReason[reason] =
          (genericAssessmentRejectedByReason[reason] ?? 0) + 1;
      }
      return [];
    }
    return [
      {
        ...candidate,
        candidateQualityReasons: [
          "official_ebay_browse_api",
          candidate.crossListedMusic ? "category_conflict_vinyl_fields" : "exact_ebay_vinyl_category_176985",
          "new_fixed_price_listing",
          ...assessment.reasons,
        ],
        candidateQualityScore: Math.max(80, assessment.score),
        costs: {
          ...(candidate.costs ?? {}),
          inboundShipping: 0,
        },
        ebayPurchaseEvidenceScope: discovery.evidenceScope,
        ebayPurchaseSoldDataIncluded: false,
        purchaseOfferVerification: ebayPurchaseOfferVerification(candidate),
        purchaseRetailerDomain: "ebay.com",
        purchaseRetailerName: "eBay",
        sourceId: source.id,
        sourceName: source.name,
        stockStatus: "in_stock",
      },
    ];
  });
  const pageReports = discovery.diagnostics.pageReports.map((page) => ({
    error: page.error ?? undefined,
    failureKind: page.failureKind ?? undefined,
    httpStatus: page.httpStatus,
    laneId: page.laneId,
    offset: page.offset,
    pageNumber: page.pageNumber,
    purpose: `ebay-browse-${page.laneId}-page-${page.pageNumber}`,
    rawItemCount: page.rawItemCount,
    requestedUrl: page.requestedUrl,
    resolvedUrl: page.resolvedUrl ?? page.requestedUrl,
    role: "catalog",
    status: page.status,
    totalReported: page.totalReported,
  }));
  const successfulPageCount = pageReports.filter(
    (page) => page.status === "available",
  ).length;
  const sourceStatus = discovery.complete
    ? candidates.length > 0
      ? "candidates"
      : "empty"
    : successfulPageCount > 0
      ? "partial"
      : "error";

  return {
    adapterStats: {
      authorization,
      browseApi: discovery.diagnostics,
      adapterValidatedCandidateCount: candidates.length,
      candidateMappingRejectedCount: Object.values(
        genericAssessmentRejectedByReason,
      ).reduce((total, count) => total + count, 0),
      complete: discovery.complete,
      evidenceScope: discovery.evidenceScope,
      genericAssessmentRejectedByReason,
      rateLimited: discovery.rateLimited,
      retryAfterMs: discovery.retryAfterMs,
      soldDataIncluded: discovery.soldDataIncluded,
    },
    candidates,
    pageReports,
    preferredUrl: source.url,
    reportFields: {
      coverageStopReason: discovery.diagnostics.stopReason,
      evidenceScope: discovery.evidenceScope,
      rateLimited: discovery.rateLimited,
      scanComplete: discovery.complete,
      soldDataIncluded: discovery.soldDataIncluded,
    },
    saleEvents: [],
    sourceStatus,
  };
}

async function scanFieldstackSource(source) {
  const pageScan = await fetchSourcePages(source, {
    allowEmpty: true,
    followPagination: false,
  });
  return scanFieldstackPageScan(source, pageScan);
}

async function scanFieldstackPageScan(source, pageScan) {
  const configuredPage = pageScan.pages.find(
    (page) =>
      page.scanRootPurpose === "configured" &&
      !isSuspiciousHomepageRedirect(page.requestedUrl, page.url),
  );
  const config = configuredPage
    ? parseFieldstackSearchConfig(configuredPage.html, configuredPage.url)
    : null;
  if (!configuredPage || !config) {
    if (pageScan.pages.length === 0) {
      const error = new Error(
        sourceFailureMessage(source, pageScan.pageReports),
      );
      error.pageReports = pageScan.pageReports;
      throw error;
    }
    return genericRetailerResult(source, pageScan);
  }

  const resultPages = [];
  const cookie = cookieHeaderFromPages([configuredPage]);
  let totalPages = 1;
  let resultErrorCount = 0;
  let resultHtmlLength = 0;
  const resultItemCounts = [];
  for (
    let pageNumber = 1;
    pageNumber <= Math.min(genericMaxPages, totalPages);
    pageNumber += 1
  ) {
    const resultUrl = fieldstackResultsUrl(
      configuredPage.url,
      config,
      pageNumber,
    );
    try {
      const response = await fetchPage(resultUrl, {
        headers: {
          ...(cookie ? { cookie } : {}),
          accept: "application/json",
          referer: configuredPage.url,
          "x-requested-with": "XMLHttpRequest",
          "x-search-guid": config.searchId,
        },
      });
      const parsed = parseFieldstackResultsPayload(response.html);
      if (!parsed)
        throw new Error(`Invalid FieldStack results payload for ${resultUrl}`);
      totalPages = Math.max(1, parsed.totalPages);
      resultHtmlLength += parsed.html.length;
      if (parsed.itemCountHtml) {
        resultItemCounts.push(cleanText(stripTags(parsed.itemCountHtml)));
      }
      const virtualUrl = new URL(configuredPage.url);
      virtualUrl.searchParams.set("page", String(pageNumber));
      resultPages.push({
        html: parsed.html,
        requestedUrl: resultUrl,
        scanPurpose: "fieldstack-results",
        scanRole: "catalog",
        scanRootPurpose: "configured",
        status: response.status,
        url: virtualUrl.toString(),
      });
      pageScan.pageReports.push(
        availablePageReport(
          "fieldstack-results",
          resultUrl,
          virtualUrl.toString(),
          "catalog",
        ),
      );
      if (!parsed.html.trim()) break;
    } catch (error) {
      resultErrorCount += 1;
      pageScan.pageReports.push(
        failedPageReport("fieldstack-results", resultUrl, error, "catalog"),
      );
      break;
    }
  }

  const productCards = resultPages.flatMap((page) =>
    extractRetailProductCards(page.html, page.url),
  );
  const resultTotals = resultItemCounts
    .map(parseFieldstackResultTotal)
    .filter((value) => value !== null);
  const explicitlyEmptyCategory =
    resultTotals.length > 0 &&
    resultTotals.every((value) => value === 0) &&
    productCards.length === 0;
  const candidates = dedupeCandidates(
    productCards
      .map((item) =>
        structuredRetailItemToCandidate(source, item, configuredPage.url),
      )
      .filter(Boolean),
  );
  return {
    adapterStats: {
      adapter: "fieldstack-search-results",
      candidateCount: candidates.length,
      categoryId: config.categoryId,
      resultErrorCount,
      resultHtmlLength,
      resultItemCounts,
      resultTotals,
      resultPageCount: resultPages.length,
      resultProductCardCount: productCards.length,
      totalPages,
    },
    candidates,
    pageReports: pageScan.pageReports,
    saleEvents: explicitlyEmptyCategory
      ? []
      : dedupeSaleEvents(
          [...pageScan.pages, ...resultPages].flatMap((page) =>
            detectSaleEvents(source, page.html, page.url),
          ),
        ),
  };
}

async function scanGenericRetailerSource(source) {
  if (source.id === "stones-throw") {
    const pages = await fetchSourcePages(source, { followPagination: false, linkedSalesOnly: true });
    const result = await scanFormatSpecificSource(source, pages, discoverStonesThrowProducts, parseStonesThrowVinyl);
    return { ...result, sourceStatus: "partial", reportFields: { scanComplete: false, coverageStopReason: "bounded_store_links" } };
  }
  const domino = ["domino-us", "domino-mart"].includes(source.id);
  const pageScan = await fetchSourcePages(source, { linkedSalesOnly: profitHunt && (domino || source.id === "target") });
  // This store advertises the lowest CD/digital price even on its vinyl category.
  // Its public grouped-product table is the available format-specific interface.
  if (source.id === "yep-roc") return scanMagentoGroupedSource(source, pageScan);
  if (source.id === "barsuk-records") return scanBuyButtonSource(source, pageScan);
  if (source.id === "thrill-jockey") return scanFormatSpecificSource(source, pageScan, discoverThrillJockeyProducts, parseThrillJockeyVinyl);
  if (source.id === "topshelf-records") return scanFormatSpecificSource(source, pageScan, discoverTopshelfProducts, parseTopshelfVinyl);
  if (source.id === "honest-jons") return scanFormatSpecificSource(source, pageScan, discoverHonestJonsProducts, parseHonestJonsVinyl);
  if (source.id === "resident-music") return scanFormatSpecificSource(source, pageScan, discoverResidentProducts, parseResidentVinyl);
  if (source.id === "zavvi") return scanFormatSpecificSource(source, pageScan, discoverZavviProducts, parseZavviVinyl);
  if (source.id === "plastic-head-megastore") return scanFormatSpecificSource(source, pageScan, discoverPlasticHeadProducts, parsePlasticHeadVinyl);
  if (domino) {
    const result = await scanFormatSpecificSource(source, pageScan, discoverDominoProducts, parseDominoVinyl);
    return { ...result, sourceStatus: "partial", reportFields: { scanComplete: false, coverageStopReason: "bounded_store_links" } };
  }
  const configuredPage = pageScan.pages.find(
    (page) =>
      page.scanRootPurpose === "configured" &&
      !isSuspiciousHomepageRedirect(page.requestedUrl, page.url),
  );
  if (
    configuredPage &&
    parseFieldstackSearchConfig(configuredPage.html, configuredPage.url)
  ) {
    return scanFieldstackPageScan(source, pageScan);
  }
  return genericRetailerResult(source, pageScan);
}

async function scanMagentoGroupedSource(source, pageScan) {
  const urls = [...new Set(genericCandidatePages(pageScan.pages, source)
    .flatMap((page) => discoverMagentoGroupedProducts(page.html, page.url)))];
  const candidates = [];
  const pageReports = [...pageScan.pageReports];
  const stats = { adapter: "magento-grouped-vinyl", catalogCoverage: "bounded_observed_catalog_links", discoveredProducts: urls.length, attemptedProducts: 0, groupedProducts: 0, vinylRows: 0, unavailableVinylRows: 0 };
  for (const url of urls) {
    stats.attemptedProducts += 1;
    try {
      const page = await fetchPage(url);
      if (new URL(page.url).origin !== new URL(source.url).origin) throw new Error("Product redirected outside configured store");
      // Yep Roc's US storefront explicitly displays dollar prices; no other store inherits USD.
      const parsed = parseMagentoGroupedVinyl(page.html, page.url, "USD");
      stats.groupedProducts += Number(parsed.supported);
      stats.vinylRows += parsed.vinylRows;
      stats.unavailableVinylRows += parsed.unavailableRows;
      candidates.push(...parsed.items.map((item) => structuredRetailItemToCandidate(source, item, page.url)).filter(Boolean));
      pageReports.push({ ...availablePageReport("grouped-product-detail", url, page.url, "catalog"), formatSpecific: parsed.supported });
    } catch (error) {
      pageReports.push(failedPageReport("grouped-product-detail", url, error, "catalog"));
      if (/403|429/.test(String(error?.message))) break;
    }
  }
  return { candidates: dedupeCandidates(candidates), pageReports, adapterStats: { ...stats, candidateCount: candidates.length }, saleEvents: [] };
}

async function scanBuyButtonSource(source, pageScan) {
  const urls = [...new Set(genericCandidatePages(pageScan.pages, source).flatMap((page) => discoverBarsukProductUrls(page.html, page.url)))];
  const candidates = [], pageReports = [...pageScan.pageReports];
  let attempted = 0, supported = 0;
  for (const url of urls) {
    attempted += 1;
    try {
      const page = await fetchPage(url);
      if (new URL(page.url).origin !== new URL(source.url).origin) throw new Error("Product redirected outside configured store");
      const parsed = await readBuyButtonVinylProduct(page.html, page.url, fetchPage, source);
      supported += Number(parsed.supported);
      candidates.push(...parsed.items.map((item) => structuredRetailItemToCandidate(source, item, page.url)).filter(Boolean));
      pageReports.push({ ...availablePageReport("buy-button-product", url, page.url, "catalog"), officialApiVerified: parsed.supported });
    } catch (error) {
      pageReports.push(failedPageReport("buy-button-product", url, error, "catalog"));
      if (/403|429/.test(String(error?.message))) break;
    }
  }
  return { candidates:dedupeCandidates(candidates), pageReports, saleEvents:[], adapterStats:{adapter:"shopify-public-buy-button", catalogCoverage:"bounded_observed_catalog_links", discoveredProducts:urls.length, attemptedProducts:attempted, supportedProducts:supported, candidateCount:candidates.length} };
}

async function scanFormatSpecificSource(source, pageScan, discoverProducts, parseVinyl) {
  const urls = [...new Set(genericCandidatePages(pageScan.pages, source).flatMap((page) => discoverProducts(page.html, page.url)))];
  const candidates = [], pageReports = [...pageScan.pageReports];
  let attempted = 0;
  for (const url of urls) {
    attempted += 1;
    try {
      const page = await fetchPage(url);
      if (new URL(page.url).origin !== new URL(source.url).origin) throw new Error("Product redirected outside configured store");
      const items = parseVinyl(page.html, page.url);
      candidates.push(...items.map((item) => structuredRetailItemToCandidate(source, item, page.url)).filter(Boolean));
      pageReports.push(availablePageReport("format-specific-product", url, page.url, "catalog"));
    } catch (error) {
      pageReports.push(failedPageReport("format-specific-product", url, error, "catalog"));
      if (/403|429/.test(String(error?.message))) break;
    }
  }
  return { candidates:dedupeCandidates(candidates), pageReports, saleEvents:[], adapterStats:{adapter:`${source.id}-format-rows`, catalogCoverage:"bounded_observed_catalog_links", discoveredProducts:urls.length, attemptedProducts:attempted, candidateCount:candidates.length} };
}

function genericRetailerResult(source, pageScan) {
  const candidatePages = genericCandidatePages(pageScan.pages, source);
  const structuredResults = candidatePages.map((page) => ({
    page,
    parsed: parseStructuredRetailCatalog({
      html: page.html,
      pageUrl: page.url,
    }),
  }));
  const structuredCandidates = structuredResults.flatMap(({ page, parsed }) =>
    parsed.items
      .map((item) => structuredRetailItemToCandidate(source, item, page.url))
      .filter(Boolean),
  );
  const productCardResults = candidatePages.map((page) => ({
    items: extractRetailProductCards(page.html, page.url),
    page,
  }));
  const productCardCandidates = productCardResults.flatMap(({ items, page }) =>
    items
      .map((item) => structuredRetailItemToCandidate(source, item, page.url))
      .filter(Boolean),
  );
  const slickdealsCardResults =
    source.id === "slickdeals-vinyl-records"
      ? candidatePages.map((page) => ({
          items: extractSlickdealsDealCards(page.html, page.url),
          page,
        }))
      : [];
  const slickdealsCardCandidates = slickdealsCardResults.flatMap(
    ({ items, page }) =>
      items
        .map((item) => slickdealsDealCardToCandidate(source, item, page.url))
        .filter(Boolean),
  );
  const htmlCandidates = candidatePages.flatMap((page) =>
    extractCandidatesFromHtml(source, page.html, page.url),
  );
  const candidates = dedupeCandidates([
    ...structuredCandidates,
    ...productCardCandidates,
    ...slickdealsCardCandidates,
    ...htmlCandidates,
  ]);
  return {
    adapterStats: {
      adapter: "generic-structured-and-html",
      candidateCount: candidates.length,
      candidatePageCount: candidatePages.length,
      fetchedPageCount: pageScan.pages.length,
      htmlProductCardCount: productCardResults.reduce(
        (total, result) => total + result.items.length,
        0,
      ),
      slickdealsDealCardCount: slickdealsCardResults.reduce(
        (total, result) => total + result.items.length,
        0,
      ),
      structuredPayloadCount: structuredResults.reduce(
        (total, result) => total + result.parsed.payloadCount,
        0,
      ),
      structuredProductCount: structuredResults.reduce(
        (total, result) => total + result.parsed.items.length,
        0,
      ),
    },
    candidates,
    pageReports: pageScan.pageReports,
    // Forum coupons are leads for retailer rechecks, never verified retail offers.
    saleEvents: source.sourceType === "deal-aggregator" && /\/threads\//.test(source.url) ? [] : dedupeSaleEvents(
      pageScan.pages.flatMap((page) =>
        detectSaleEvents(source, page.html, page.url),
      ),
    ),
  };
}

function cookieHeaderFromPages(pages) {
  const cookies = new Map();
  for (const setCookie of pages.flatMap((page) => page.setCookies ?? [])) {
    const pair = String(setCookie).split(";", 1)[0];
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    cookies.set(
      pair.slice(0, separator).trim(),
      pair.slice(separator + 1).trim(),
    );
  }
  return [...cookies.entries()]
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

function genericCandidatePages(pages, source) {
  const observedPages = pages.filter((page) => page.observationMethod === "visible_browser");
  const configuredPages = pages.filter(
    (page) =>
      page.scanRootPurpose === "configured" &&
      !isSuspiciousHomepageRedirect(page.requestedUrl, page.url),
  );
  const discoveredVinylSalePages = pages.filter(
    (page) =>
      page.scanRole === "sale" &&
      ["configured-sale-hint", "discovered-sale-link", "prior-sale-recheck"].includes(page.scanRootPurpose),
  );
  const recoveredCatalogPages = pages.filter(
    (page) => page.scanRootPurpose === "discovered-catalog-link",
  );
  if (configuredPages.length > 0)
    return dedupePages([...configuredPages, ...recoveredCatalogPages, ...discoveredVinylSalePages, ...observedPages]);
  if (recoveredCatalogPages.length > 0) {
    return dedupePages([...recoveredCatalogPages, ...discoveredVinylSalePages, ...observedPages]);
  }

  try {
    if (new URL(source.url).pathname.replace(/\/+$/, "") === "") {
      return pages.filter((page) => page.scanRootPurpose === "homepage");
    }
  } catch {
    // A malformed configured URL is already represented in source diagnostics.
  }
  return observedPages;
}

function isSuspiciousHomepageRedirect(requestedUrl, resolvedUrl) {
  try {
    const requested = new URL(requestedUrl);
    const resolved = new URL(resolvedUrl);
    return (
      requested.pathname.replace(/\/+$/, "") !== "" &&
      resolved.pathname.replace(/\/+$/, "") === ""
    );
  } catch {
    return false;
  }
}

function dedupePages(pages) {
  const byUrl = new Map();
  for (const page of pages) byUrl.set(page.url, page);
  return [...byUrl.values()];
}

function structuredRetailItemToCandidate(source, item, pageUrl) {
  if (
    !Number.isFinite(item.currentPrice) ||
    item.currentPrice < 2 ||
    item.currentPrice > 250
  )
    return null;
  if (item.available === false || item.availability === "out_of_stock")
    return null;
  const sourceUrl = item.canonicalUrl ?? pageUrl;
  const assessment = assessRecordCandidate({
    context: `${item.availability ?? ""} ${item.sourceKinds?.join(" ") ?? ""}`,
    source,
    title: item.title,
    url: sourceUrl,
  });
  if (!assessment.accepted) return null;

  return {
    artist: inferArtist(item.title),
    available: item.available,
    ...(item.physicalFormatConfirmed === true ? { physicalFormatConfirmed: true, recordFormat: item.recordFormat, retailVariantTitle: item.variantTitle } : {}),
    barcode: item.gtin ?? item.upc ?? null,
    candidateQualityReasons: assessment.reasons,
    candidateQualityScore: assessment.score,
    condition: "new/sealed",
    discoveryUrl: pageUrl !== sourceUrl ? pageUrl : null,
    id: stableId(source.id, item.stableId, item.title),
    purchasePrice: item.currentPrice,
    sku: item.sku ?? item.productId ?? item.tcin ?? null,
    sourceCurrency: item.currency,
    sourceDiscountPercent:
      item.regularPrice && item.regularPrice > item.currentPrice
        ? Math.round(
            ((item.regularPrice - item.currentPrice) / item.regularPrice) * 100,
          )
        : null,
    sourceId: source.id,
    sourceListingTitle: cleanText(item.title),
    sourceName: source.name,
    sourceOriginalPrice:
      item.regularPrice && item.regularPrice > item.currentPrice
        ? item.regularPrice
        : null,
    sourceUrl,
    stockStatus: item.availability,
    title: inferTitle(item.title),
    ...(item.identity ?? {}),
    ...(formatRetailAdapter(source.id) ? {retailFormatVariantId:item.stableId,retailEditionText:item.identity?.retailEditionText ?? item.variantTitle} : {}),
    ...(item.buyButtonProductId ? { buyButtonProductId:item.buyButtonProductId, buyButtonVariantId:item.buyButtonVariantId, retailVerification:item.retailVerification } : {}),
  };
}

async function scanWalmartSource(source) {
  const pageReports = [];
  const fetchedPages = [];
  const byStableId = new Map();
  const rejectionCounts = new Map();
  let availablePageCount = 0;
  let payloadCount = 0;
  let structuredProductCount = 0;
  let uniqueStructuredProductCount = 0;
  let vinylQualifiedProductCount = 0;
  let lowPriceEligibleProductCount = 0;
  let availableLowPriceProductCount = 0;
  let firstPartyLowPriceProductCount = 0;
  let thirdPartyLowPriceProductCount = 0;
  let unknownSellerLowPriceProductCount = 0;
  const unavailableLowPriceSamples = [];
  let availabilityDetailAttemptCount = 0;
  let availabilityDetailErrorCount = 0;
  let availabilityDetailVerifiedCount = 0;
  const lanes = walmartSearchLanes(source.url);

  for (const lane of lanes) {
    let nextUrl = lane.url;
    let consecutiveNoNewPages = 0;
    const attemptedUrls = new Set();

    for (
      let pageNumber = 1;
      pageNumber <= walmartMaxPages && nextUrl;
      pageNumber += 1
    ) {
      if (attemptedUrls.has(nextUrl)) break;
      attemptedUrls.add(nextUrl);
      const requestedUrl = nextUrl;
      try {
        const page = await fetchPage(requestedUrl);
        availablePageCount += 1;
        fetchedPages.push(page);
        const parsed = parseWalmartCatalogPage({
          html: page.html,
          pageUrl: page.url,
        });
        payloadCount += parsed.payloadCount;
        structuredProductCount += parsed.items.length;
        let newItemCount = 0;
        for (const item of parsed.items) {
          if (!byStableId.has(item.stableId)) {
            uniqueStructuredProductCount += 1;
            newItemCount += 1;
          }
          const existing = byStableId.get(item.stableId);
          byStableId.set(
            item.stableId,
            existing
              ? mergeWalmartLaneItem(existing, item, lane)
              : { ...item, lanes: [lane.id] },
          );
        }
        consecutiveNoNewPages =
          newItemCount === 0 ? consecutiveNoNewPages + 1 : 0;
        pageReports.push({
          ...availablePageReport(
            `${lane.id}-page-${pageNumber}`,
            requestedUrl,
            page.url,
            "catalog",
          ),
          payloadCount: parsed.payloadCount,
          structuredProductCount: parsed.items.length,
        });
        if (consecutiveNoNewPages >= 2 || parsed.items.length === 0) break;
        nextUrl =
          parsed.pagination.nextPageUrl ??
          walmartPageUrl(
            page.url,
            (parsed.pagination.currentPage ?? pageNumber) + 1,
          );
      } catch (error) {
        pageReports.push(
          failedPageReport(
            `${lane.id}-page-${pageNumber}`,
            requestedUrl,
            error,
            "catalog",
          ),
        );
        break;
      }
    }
  }

  if (availablePageCount === 0) {
    const error = new Error(sourceFailureMessage(source, pageReports));
    error.pageReports = pageReports;
    throw error;
  }

  const availabilityTargets = [...byStableId.values()]
    .filter((item) => {
      if (item.available !== false && item.stockStatus !== "out_of_stock")
        return false;
      if (!isFirstPartyWalmartOffer(item) || !item.canonicalUrl) return false;
      if (!assessWalmartAbsolutePrice(item.currentPrice).eligible) return false;
      return walmartRecordAssessment(item, source).accepted;
    })
    .sort(
      (left, right) =>
        walmartAvailabilityPriority(right) - walmartAvailabilityPriority(left),
    )
    .slice(0, walmartAvailabilityDetailLimit);
  availabilityDetailAttemptCount = availabilityTargets.length;
  await mapWithConcurrency(
    availabilityTargets,
    Math.max(1, Math.min(discoveryConcurrency, 5)),
    async (item) => {
      try {
        const page = await fetchPage(item.canonicalUrl);
        const parsed = parseWalmartCatalogPage({
          html: page.html,
          pageUrl: page.url,
        });
        const verified = parsed.items.find((candidate) =>
          walmartItemsMatch(item, candidate),
        );
        pageReports.push({
          ...availablePageReport(
            "walmart-product-availability",
            item.canonicalUrl,
            page.url,
            "catalog",
          ),
          payloadCount: parsed.payloadCount,
          structuredProductCount: parsed.items.length,
        });
        if (!verified) return;
        byStableId.set(item.stableId, {
          ...mergeWalmartLaneItem(item, verified, {
            id: "walmart-product-page",
          }),
          availabilityVerifiedAt: capturedAt,
          availabilityVerificationSource: "product_page",
        });
        if (
          verified.available === true ||
          verified.stockStatus === "in_stock" ||
          verified.stockStatus === "limited_stock"
        ) {
          availabilityDetailVerifiedCount += 1;
        }
      } catch (error) {
        availabilityDetailErrorCount += 1;
        pageReports.push(
          failedPageReport(
            "walmart-product-availability",
            item.canonicalUrl,
            error,
            "catalog",
          ),
        );
      }
    },
  );

  const candidates = [];
  for (const item of byStableId.values()) {
    const priceAssessment = assessWalmartAbsolutePrice(item.currentPrice);
    if (priceAssessment.eligible) {
      lowPriceEligibleProductCount += 1;
      if (item.available !== false && item.stockStatus !== "out_of_stock") {
        availableLowPriceProductCount += 1;
      } else if (unavailableLowPriceSamples.length < 8) {
        unavailableLowPriceSamples.push({
          price: item.currentPrice,
          sellerName: item.sellerName,
          stockStatus: item.stockStatus,
          title: item.title,
          url: item.canonicalUrl,
        });
      }
      if (item.soldByWalmart === true) firstPartyLowPriceProductCount += 1;
      else if (item.soldByWalmart === false)
        thirdPartyLowPriceProductCount += 1;
      else unknownSellerLowPriceProductCount += 1;
    }
    if (item.available === false || item.stockStatus === "out_of_stock") {
      incrementCount(rejectionCounts, "unavailable");
      continue;
    }
    if (!isFirstPartyWalmartOffer(item)) {
      incrementCount(
        rejectionCounts,
        item.soldByWalmart === false
          ? "third_party_seller"
          : "seller_unverified",
      );
      continue;
    }
    if (!item.canonicalUrl) {
      incrementCount(rejectionCounts, "missing_product_url");
      continue;
    }

    if (!priceAssessment.eligible) {
      incrementCount(
        rejectionCounts,
        item.currentPrice === null
          ? "missing_price"
          : "over_absolute_price_ceiling",
      );
      continue;
    }

    const assessment = walmartRecordAssessment(item, source);
    if (!assessment.accepted) {
      incrementCount(rejectionCounts, assessment.reasons[0] ?? "not_vinyl");
      continue;
    }
    vinylQualifiedProductCount += 1;

    const retailerBestSeller = item.badges.some((badge) =>
      /\b(?:best\s*seller|best\s*selling|popular\s+pick)\b/i.test(badge),
    );
    const retailerCustomerPick = item.badges.some((badge) =>
      /\b(?:customer(?:s')?\s+pick|overall\s+pick|top\s+rated)\b/i.test(badge),
    );
    const candidateQualityReasons = [
      ...assessment.reasons,
      `walmart_${priceAssessment.tier}_price`,
      ...(item.soldByWalmart === true ? ["sold_by_walmart"] : []),
      ...(retailerBestSeller ? ["retailer_best_seller"] : []),
      ...(retailerCustomerPick ? ["retailer_customer_pick"] : []),
      ...(item.upc ? ["upc_available"] : []),
    ];
    const sourceDiscountPercent =
      item.wasPrice !== null &&
      item.currentPrice !== null &&
      item.wasPrice > item.currentPrice
        ? Math.round(
            ((item.wasPrice - item.currentPrice) / item.wasPrice) * 100,
          )
        : null;
    const pickupEligible = item.fulfillment.includes("pickup");
    candidates.push({
      artist: inferArtist(item.title),
      barcode: item.upc,
      candidateQualityReasons,
      // Keep the embedded score focused on product identity. Price, first-party
      // status, badges, identifiers, and reviews are added once by the global
      // candidate ranker, which preserves useful separation between Walmart finds.
      candidateQualityScore: assessment.score,
      condition: "new/sealed",
      costs: pickupEligible ? { inboundShipping: 0 } : undefined,
      discoveryUrl: walmartLaneDiscoveryUrl(source.url, item.lanes),
      id: stableId(source.id, item.stableId),
      pickupEligible,
      purchasePrice: item.currentPrice,
      quantityAvailable: item.inventoryQuantity,
      retailerBadges: item.badges,
      retailerBestSeller,
      retailerCustomerPick,
      retailerRating: item.rating,
      retailerReviewCount: item.reviewCount,
      retailerSellerName: item.sellerName,
      retailerSoldBySource: item.soldByWalmart,
      sku: item.sku ?? item.usItemId,
      sourceCurrency: item.currency ?? "USD",
      sourceDiscountPercent,
      sourceId: source.id,
      sourceListingTitle: cleanText(item.title),
      sourceName: source.name,
      sourceOriginalPrice: item.wasPrice,
      sourceUrl: item.canonicalUrl,
      title: inferTitle(item.title),
      walmartAbsolutePriceTier: priceAssessment.tier,
      walmartAvailabilityVerificationSource:
        item.availabilityVerificationSource ?? "search_result",
      walmartAvailabilityVerifiedAt: item.availabilityVerifiedAt ?? null,
      walmartFulfillment: item.fulfillment,
      walmartRequiresDemandSupport: priceAssessment.requiresDemandSupport,
      walmartStockStatus: item.stockStatus,
      walmartUsItemId: item.usItemId,
    });
  }

  return {
    adapterStats: {
      adapter: "walmart-next-data",
      availabilityDetailAttemptCount,
      availabilityDetailErrorCount,
      availabilityDetailVerifiedCount,
      availablePageCount,
      availableLowPriceProductCount,
      candidateCount: candidates.length,
      firstPartyLowPriceProductCount,
      laneCount: lanes.length,
      lowPriceEligibleProductCount,
      payloadCount,
      rejectedProductCounts: Object.fromEntries(
        [...rejectionCounts.entries()].sort(),
      ),
      structuredProductCount,
      thirdPartyLowPriceProductCount,
      unavailableLowPriceSamples,
      uniqueStructuredProductCount,
      unknownSellerLowPriceProductCount,
      vinylQualifiedProductCount,
    },
    candidates: dedupeCandidates(candidates),
    pageReports,
    saleEvents: dedupeSaleEvents(
      fetchedPages.flatMap((page) =>
        detectSaleEvents(source, page.html, page.url),
      ),
    ),
  };
}

function walmartSearchLanes(configuredUrl) {
  const definitions = [
    { id: "walmart-configured", maxPrice: 20, sort: null },
    { id: "walmart-under-10-price-low", maxPrice: 10, sort: "price_low" },
    { id: "walmart-under-15-price-low", maxPrice: 15, sort: "price_low" },
    { id: "walmart-under-20-price-low", maxPrice: 20, sort: "price_low" },
    { id: "walmart-under-20-best-match", maxPrice: 20, sort: "best_match" },
    { id: "walmart-under-20-best-seller", maxPrice: 20, sort: "best_seller" },
  ];
  const seenUrls = new Set();
  return definitions
    .map((definition) => {
      const url = new URL(configuredUrl);
      if (!url.searchParams.get("q"))
        url.searchParams.set("q", "vinyl records");
      if (!url.searchParams.get("catId"))
        url.searchParams.set("catId", "4104_1205481");
      url.searchParams.set("max_price", String(definition.maxPrice));
      url.searchParams.set("facet", "retailer_type:Walmart");
      if (definition.sort) url.searchParams.set("sort", definition.sort);
      else url.searchParams.delete("sort");
      url.searchParams.delete("page");
      return { ...definition, url: url.toString() };
    })
    .filter((lane) => {
      if (seenUrls.has(lane.url)) return false;
      seenUrls.add(lane.url);
      return true;
    });
}

function walmartPageUrl(value, pageNumber) {
  const url = new URL(value);
  url.searchParams.set("page", String(pageNumber));
  return url.toString();
}

function walmartRecordAssessment(item, source) {
  return assessRecordCandidate({
    context: `Walmart vinyl records ${(item.badges ?? []).join(" ")}`,
    source,
    title: item.title,
    url: item.canonicalUrl,
  });
}

function walmartAvailabilityPriority(item) {
  const price = Number(item.currentPrice) || 999;
  const reviewCount = Math.max(0, Number(item.reviewCount) || 0);
  const badgeText = (item.badges ?? []).join(" ");
  return (
    (price <= 13 ? 35 : price <= 15 ? 25 : price <= 20 ? 10 : 0) +
    Math.min(30, Math.log2(1 + reviewCount) * 4) +
    (/\b(?:best\s*seller|best\s*selling|popular\s+pick|overall\s+pick)\b/i.test(
      badgeText,
    )
      ? 15
      : 0) +
    (item.wasPrice && item.wasPrice > price
      ? Math.min(15, item.wasPrice - price)
      : 0)
  );
}

function walmartItemsMatch(left, right) {
  if (left.stableId && right.stableId && left.stableId === right.stableId)
    return true;
  if (left.usItemId && right.usItemId && left.usItemId === right.usItemId)
    return true;
  if (!left.canonicalUrl || !right.canonicalUrl) return false;
  try {
    return (
      new URL(left.canonicalUrl).pathname.toLowerCase() ===
      new URL(right.canonicalUrl).pathname.toLowerCase()
    );
  } catch {
    return false;
  }
}

function walmartLaneDiscoveryUrl(configuredUrl, lanes) {
  const matchingLane = walmartSearchLanes(configuredUrl).find((lane) =>
    lanes.includes(lane.id),
  );
  return matchingLane?.url ?? configuredUrl;
}

function mergeWalmartLaneItem(existing, incoming, lane) {
  const currentPrice =
    existing.currentPrice === null
      ? incoming.currentPrice
      : incoming.currentPrice === null
        ? existing.currentPrice
        : Math.min(existing.currentPrice, incoming.currentPrice);
  return {
    ...existing,
    available:
      existing.available === true || incoming.available === true
        ? true
        : existing.available === false && incoming.available === false
          ? false
          : (existing.available ?? incoming.available),
    badges: [
      ...new Set([...(existing.badges ?? []), ...(incoming.badges ?? [])]),
    ],
    canonicalUrl: existing.canonicalUrl ?? incoming.canonicalUrl,
    currency: existing.currency ?? incoming.currency,
    currentPrice,
    fulfillment: [
      ...new Set([
        ...(existing.fulfillment ?? []),
        ...(incoming.fulfillment ?? []),
      ]),
    ],
    inventoryQuantity: existing.inventoryQuantity ?? incoming.inventoryQuantity,
    lanes: [...new Set([...(existing.lanes ?? []), lane.id])],
    rating: existing.rating ?? incoming.rating,
    reviewCount: existing.reviewCount ?? incoming.reviewCount,
    sellerId: existing.sellerId ?? incoming.sellerId,
    sellerName: existing.sellerName ?? incoming.sellerName,
    sku: existing.sku ?? incoming.sku,
    soldByWalmart: existing.soldByWalmart ?? incoming.soldByWalmart,
    stockStatus:
      existing.stockStatus === "in_stock" || incoming.stockStatus === "in_stock"
        ? "in_stock"
        : existing.stockStatus === "limited_stock" ||
            incoming.stockStatus === "limited_stock"
          ? "limited_stock"
          : existing.stockStatus === "out_of_stock" &&
              incoming.stockStatus === "out_of_stock"
            ? "out_of_stock"
            : "unknown",
    upc: existing.upc ?? incoming.upc,
    usItemId: existing.usItemId ?? incoming.usItemId,
    wasPrice: Math.max(existing.wasPrice ?? 0, incoming.wasPrice ?? 0) || null,
  };
}

function incrementCount(counts, key) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

async function scanShopifySource(source) {
  const { ajax, read, error } = initialShopifyReads.get(source.id);
  initialShopifyReads.delete(source.id);
  if (error) throw error;
  const recheckUrls = rechecks.get(source.id) ?? [];
  const useFeeds = !profitHunt && !ajax.stopped;
  const prefetched = !useFeeds ? null : await prefetchShopifyCatalog(source, fetchPage, {
    collectionLimit: shopifyCollectionLanes, maxPages: shopifyMaxPages,
    rootMaxPages: shopifyRootMaxPages, includeRootCatalog: includeShopifyRootCatalog,
  });
  const pageScan = await fetchSourcePages(source, {
    allowEmpty: true,
    followPagination: false,
    read,
    linkedSalesOnly: profitHunt,
  });
  pageScan.pageReports.unshift(...ajax.pageReports);
  const origin = pageScan.pages.length
    ? new URL(pageScan.pages[0].url).origin
    : new URL(source.url).origin;
  const byUrl = new Map();
  let shopifyFeedErrorCount = 0;
  let shopifyFeedPageCount = 0;
  let shopifyCollectionFeedPageCount = 0;
  let shopifyRootFeedPageCount = 0;
  let shopifyProductCount = 0;
  let shopifyRecordProductCount = 0;
  const shopifyCurrency = ajax.currency ?? extractShopifyCurrency(
    pageScan.pages.map((page) => page.html),
  );
  const collectionLaneSelection = selectShopifyCollectionLanes(
    pageScan.pages.map((page) => page.url),
    source.url,
    shopifyCollectionLanes,
  );
  const collectionDescriptors = collectionLaneSelection.selected.flatMap(
    ({ url }) =>
      shopifyCatalogUrls({ url }, 1, 250, { includeRootCatalog: false }),
  );
  const shouldScanRootCatalog =
    includeShopifyRootCatalog ||
    (collectionDescriptors.length === 0 &&
      !collectionLaneSelection.configuredExcluded);
  const firstPageDescriptors = [
    ...collectionDescriptors,
    ...(shouldScanRootCatalog
      ? [
          shopifyCatalogUrls({ url: origin }, 1).find(
            (descriptor) => descriptor.collectionContext === null,
          ),
        ]
      : []),
  ].filter(Boolean);

  const artistCredits = new Map();
  function addNormalizedItems(normalized) {
    for (const item of normalized) {
      const identity = shopifyIdentity(
        item.product,
        {
          id: item.variantId,
          title: item.variantTitle,
        },
        source,
      );
      const credit = artistCredits.get(item.product);
      const artist = credit ?? identity.artist;
      const candidate = {
        ...identity,
        ...(credit ? { identitySource: "retailer_artist_field", identityStatus: "resolved" } : {}),
        available: true,
        artist,
        availableVariantCount: item.availableVariantCount,
        barcode: item.barcode,
        candidateQualityReasons: item.candidateQualityReasons,
        candidateQualityScore: item.candidateQualityScore,
        collectionContext: item.collectionContext,
        collectionContexts: item.collectionContext
          ? [item.collectionContext]
          : [],
        condition: "new/sealed",
        discoveryUrl: item.collectionContext
          ? `${origin}/collections/${item.collectionContext}`
          : null,
        discoveryUrls: item.collectionContext
          ? [`${origin}/collections/${item.collectionContext}`]
          : [],
        id: stableId(
          source.id,
          item.productUrl,
          item.variantId ?? item.product.title,
        ),
        purchasePrice: item.price,
        quantityAvailable: item.inventoryQuantity,
        shopifyVariantId: item.variantId,
        shopifyVariantTitle: item.variantTitle,
        sku: item.sku,
        sourceCurrency: item.currency,
        sourceDiscountPercent:
          item.compareAtPrice && item.compareAtPrice > item.price
            ? Math.round(
                ((item.compareAtPrice - item.price) / item.compareAtPrice) *
                  100,
              )
            : null,
        sourceId: source.id,
        sourceListingTitle: cleanText(item.listingTitle),
        sourceName: source.name,
        sourceOriginalPrice: item.compareAtPrice,
        sourceUrl: item.productUrl,
        title: identity.title,
      };
      const current = byUrl.get(item.productUrl);
      const preferCandidate =
        !current ||
        collectionContextPriority(candidate.collectionContext) >
          collectionContextPriority(current.collectionContext) ||
        candidate.purchasePrice < current.purchasePrice;
      const preferred = preferCandidate ? candidate : current;
      byUrl.set(item.productUrl, {
        ...preferred,
        collectionContexts: [
          ...new Set([
            ...(current?.collectionContexts ??
              [current?.collectionContext].filter(Boolean)),
            ...candidate.collectionContexts,
          ]),
        ],
        discoveryUrls: [
          ...new Set([
            ...(current?.discoveryUrls ??
              [current?.discoveryUrl].filter(Boolean)),
            ...candidate.discoveryUrls,
          ]),
        ],
      });
    }
  }
  const ajaxNormalized = normalizeShopifyProducts({ assessment: assessRecordCandidate, source, origin, products: ajax.products, currency: ajax.currency });
  if (source.id === "deep-discount" && !ajax.stopped) {
    // Only read credits for already priced, physical products. Group variants
    // and keep the request on the same public product route as the Ajax check.
    const products = [...new Set(ajaxNormalized.map(item => item.product))].slice(0, 6);
    for (const product of products) {
      const url = new URL("/products/" + encodeURIComponent(product.handle), source.url).href;
      try {
        const page = await fetchPage(url);
        if (page.url !== url) throw new Error("Artist page redirected away from this product");
        const credit = deepDiscountCredit(page.html, product);
        if (credit) artistCredits.set(product, credit);
        pageScan.pageReports.push(availablePageReport("retailer-artist-credit", url, page.url, "metadata"));
      } catch (error) {
        pageScan.pageReports.push(failedPageReport("retailer-artist-credit", url, error, "metadata"));
        if (error.failureKind === "blocked") break;
      }
    }
  }
  shopifyProductCount += ajax.products.length;
  shopifyRecordProductCount += ajaxNormalized.length;
  addNormalizedItems(ajaxNormalized);
  for (const firstDescriptor of useFeeds ? firstPageDescriptors : []) {
    const pageLimit = firstDescriptor.collectionContext
      ? shopifyMaxPages
      : shopifyRootMaxPages;
    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
      const descriptor = {
        ...firstDescriptor,
        url: shopifyPageUrl(firstDescriptor.url, pageNumber),
      };
      const purpose = descriptor.collectionContext
        ? "shopify-collection-feed"
        : "shopify-catalog-feed";
      try {
        const cached = prefetched.get(descriptor.url);
        if (cached?.error) throw cached.error;
        const page = cached?.page ?? await fetchPage(descriptor.url, { headers: { accept: "application/json" } });
        pageScan.pageReports.push(
          availablePageReport(purpose, descriptor.url, page.url, "catalog"),
        );
        const payload = JSON.parse(page.html);
        const products = Array.isArray(payload.products)
          ? payload.products
          : [];
        shopifyFeedPageCount += 1;
        if (descriptor.collectionContext) shopifyCollectionFeedPageCount += 1;
        else shopifyRootFeedPageCount += 1;
        shopifyProductCount += products.length;
        const normalized = normalizeShopifyProducts({
          assessment: assessRecordCandidate,
          collectionContext: descriptor.collectionContext,
          currency: shopifyCurrency,
          origin,
          products,
          source,
        });
        shopifyRecordProductCount += normalized.length;
        addNormalizedItems(normalized);
        if (products.length < 250) break;
      } catch (error) {
        shopifyFeedErrorCount += 1;
        pageScan.pageReports.push(
          failedPageReport(purpose, descriptor.url, error, "catalog"),
        );
        break;
      }
    }
  }

  // A collection's "from" price can be a download or CD. Don't reintroduce
  // rejected variants from the same catalog after checking structured SKUs.
  if (byUrl.size === 0 && shopifyProductCount === 0) {
    if (pageScan.pages.length === 0) {
      const error = new Error(
        sourceFailureMessage(source, pageScan.pageReports),
      );
      error.pageReports = pageScan.pageReports;
      error.pendingProductUrls = ajax.pendingProductUrls;
      throw error;
    }
    const fallback = genericRetailerResult(source, pageScan);
    return {
      adapterStats: {
        ...fallback.adapterStats,
        adapter: "shopify-generic-fallback",
        pendingProductUrls: ajax.pendingProductUrls,
        adapterFamily: "shopify-with-retailer-neutral-fallback",
        candidateCount: fallback.candidates.length,
        collectionCandidateCount: collectionLaneSelection.candidateCount,
        collectionFeedPageCount: shopifyCollectionFeedPageCount,
        collectionConfiguredExcluded:
          collectionLaneSelection.configuredExcluded,
        collectionExcludedCount: collectionLaneSelection.excludedCount,
        collectionEligibleCount: collectionLaneSelection.eligibleCount,
        collectionLaneLimit: shopifyCollectionLanes,
        collectionLaneStopReason: collectionLaneSelection.stopReason,
        collectionOmittedCount: collectionLaneSelection.omittedCount,
        collectionOmittedLanes: collectionLaneSelection.omitted,
        collectionSelectedCount: collectionLaneSelection.selected.length,
        feedErrorCount: shopifyFeedErrorCount,
        feedPageCount: shopifyFeedPageCount,
        productCount: shopifyProductCount,
        recordProductCount: shopifyRecordProductCount,
        rejectedOrUnavailableProductCount: Math.max(
          0,
          shopifyProductCount - shopifyRecordProductCount,
        ),
        rootCatalogAttempted: useFeeds && shouldScanRootCatalog,
        rootFeedPageCount: shopifyRootFeedPageCount,
      },
      candidates: fallback.candidates,
      pageReports: fallback.pageReports,
      saleEvents: fallback.saleEvents,
    };
  }

  return {
    adapterStats: {
      adapter: !useFeeds ? "shopify-ajax" : "shopify-ajax-and-products-json",
      ajaxProductLimit: shopifyPlan.maxProducts,
      pendingProductUrls: ajax.pendingProductUrls,
      ...(profitHunt ? {
        catalogRecheckSeeds: recheckUrls.length,
        catalogRecheckProducts: ajax.products.filter(product =>
          recheckUrls.includes(new URL("/products/" + product.handle, source.url).href)).length,
      } : {}),
      ajaxDiscoveryScope: ajax.discoveryScope,
      ajaxProductCount: ajax.products.length,
      ajaxDiscoveredProductCount: ajax.discoveredProductCount,
      ajaxOmittedProductCount: ajax.omittedProductCount,
      candidateCount: byUrl.size,
      collectionCandidateCount: collectionLaneSelection.candidateCount,
      collectionConfiguredExcluded: collectionLaneSelection.configuredExcluded,
      collectionCount: collectionLaneSelection.selected.length,
      collectionExcludedCount: collectionLaneSelection.excludedCount,
      collectionEligibleCount: collectionLaneSelection.eligibleCount,
      collectionFeedPageCount: shopifyCollectionFeedPageCount,
      collectionLaneLimit: shopifyCollectionLanes,
      collectionLaneStopReason: collectionLaneSelection.stopReason,
      collectionOmittedCount: collectionLaneSelection.omittedCount,
      collectionOmittedLanes: collectionLaneSelection.omitted,
      collectionSelectedCount: collectionLaneSelection.selected.length,
      feedErrorCount: shopifyFeedErrorCount,
      feedPageCount: shopifyFeedPageCount,
      productCount: shopifyProductCount,
      recordProductCount: shopifyRecordProductCount,
      rejectedOrUnavailableProductCount: Math.max(
        0,
        shopifyProductCount - shopifyRecordProductCount,
      ),
      rootCatalogAttempted: useFeeds && shouldScanRootCatalog,
      rootFeedPageCount: shopifyRootFeedPageCount,
    },
    candidates: [...byUrl.values()],
    ...(profitHunt ? { sourceStatus: "partial", reportFields: {
      scanComplete: false, coverageStopReason: ajax.stopped ? "access_failure" : "bounded_shopify_ajax",
    } } : {}),
    pageReports: pageScan.pageReports,
    saleEvents: dedupeSaleEvents(
      pageScan.pages.flatMap((page) =>
        detectSaleEvents(source, page.html, page.url),
      ),
    ),
  };
}

async function fetchSourcePages(source, options = {}) {
  const pages = [];
  const pageReports = [];
  const attempted = new Set();
  const resolved = new Set();

  for (const observation of browserObservations.filter((page) => page.sourceId === source.id)) {
    await addPage(observation.url, "browser-observation", observation.role === "catalog" || /\/products\//.test(new URL(observation.url).pathname) ? "catalog" : "sale");
  }

  for (const target of sourceEntryTargetsWithPriorRechecks(source, {
    maxHintUrls: options.linkedSalesOnly ? 0 : salePathHintLimit(source),
  })) {
    if (target.purpose === "homepage" && options.linkedSalesOnly && pages.some(page => page.scanPurpose === "configured")) continue;
    await addPage(
      target.url,
      target.purpose,
      target.role ?? sourceEntryRole(source, target),
    );
  }

  const hasUsableConfiguredCatalog = pages.some(
    (page) =>
      page.scanRootPurpose === "configured" &&
      !isSuspiciousHomepageRedirect(page.requestedUrl, page.url),
  );
  if (!hasUsableConfiguredCatalog && maxDiscoveredCatalogPages > 0) {
    const homepage = pages.find((page) => page.scanRootPurpose === "homepage");
    const recoveryUrls = homepage
      ? discoverRetailCatalogLinks(
          homepage.html,
          homepage.url,
          maxDiscoveredCatalogPages,
        )
      : [];
    for (const url of recoveryUrls) {
      await addPage(url, "discovered-catalog-link", "catalog");
    }
  }

  const discoveredUrls = pages
    .filter(page => new URL(page.url).pathname === "/")
    .flatMap(page => advertisedCollectionLinks(page.html, page.url).map(link => link.url));
  for (const page of pages) {
    discoveredUrls.push(
      ...discoverSaleLinks(page.html, page.url, maxDiscoveredSalePages, source),
    );
  }

  for (const url of [...new Set(discoveredUrls)].filter(url => !attempted.has(url) && !resolved.has(url)).slice(
    0,
    maxDiscoveredSalePages,
  )) {
    await addPage(url, "discovered-sale-link", "sale");
  }

  const isForumThread = source.sourceType === "deal-aggregator" && /\/threads\//.test(source.url);
  if (isForumThread && options.followPagination !== false) {
    // Visit the latest linked page, then use its navigation to observe the previous page.
    // This avoids scanning page two of a years-old discussion for today's sale leads.
    for (let round = 0; round < 2; round += 1) {
      const latest = [...new Set(pages.flatMap((page) => discoverNewestForumPages(page.html,page.url,3)))].filter((url) => !attempted.has(url)).sort((a,b)=>Number(b.match(/page-(\d+)/)?.[1] ?? 0)-Number(a.match(/page-(\d+)/)?.[1] ?? 0))[0];
      if (!latest) break;
      await addPage(latest,"newest-forum-page","sale","configured");
    }
  }
  if (!isForumThread && options.followPagination !== false && genericMaxPages > 1) {
    let paginationPageCount = 0;
    for (
      let pageIndex = 0;
      pageIndex < pages.length && paginationPageCount < genericMaxPages - 1;
      pageIndex += 1
    ) {
      const page = pages[pageIndex];
      const paginationUrls = discoverRetailPaginationLinks(
        page.html,
        page.url,
        genericMaxPages - 1 - paginationPageCount,
      );
      for (const url of paginationUrls) {
        const added = await addPage(
          url,
          "pagination",
          page.scanRole ?? "catalog",
          page.scanRootPurpose ?? page.scanPurpose,
        );
        if (added) paginationPageCount += 1;
        if (paginationPageCount >= genericMaxPages - 1) break;
      }
    }
  }

  if (pages.length === 0 && !options.allowEmpty) {
    const error = new Error(sourceFailureMessage(source, pageReports));
    error.pageReports = pageReports;
    throw error;
  }

  return { pageReports, pages };

  async function addPage(url, purpose, role, rootPurpose = purpose) {
    if (attempted.has(url) || resolved.has(url)) return false;
    attempted.add(url);

    try {
      const page = await (options.read ?? fetchPage)(url);
      if (page.browserOutcome === "not_found" || isMissingRetailPage(page.html)) {
        pageReports.push({ purpose, requestedUrl: url, resolvedUrl: page.url, role,
          status: "confirmed_removed", failureKind: "not_found",
          ...(page.observationMethod ? { observationMethod: page.observationMethod, observedAt: page.observedAt } : {}) });
        return false;
      }
      pageReports.push({
        purpose,
        requestedUrl: url,
        resolvedUrl: page.url,
        role,
        status: "available",
        ...(page.observationMethod ? {observationMethod:page.observationMethod,observedAt:page.observedAt,catalogCoverage:"bounded_visible_page"} : {}),
      });
      if (!resolved.has(page.url)) {
        resolved.add(page.url);
        pages.push({
          ...page,
          requestedUrl: url,
          scanPurpose: purpose,
          scanRole: role,
          scanRootPurpose: rootPurpose,
        });
        return true;
      }
    } catch (error) {
      pageReports.push({
        error: error instanceof Error ? error.message : String(error),
        failureKind: error?.failureKind ?? "network_error",
        purpose,
        requestedUrl: url,
        role,
        status: "error",
      });
    }
    return false;
  }
}

function collectionContextPriority(value) {
  if (!value) return 0;
  if (
    /\b(?:sale|clearance|outlet|deal|discount|last-chance|warehouse|closeout|deep-cuts|50-off)\b/i.test(
      value,
    )
  )
    return 2;
  return 1;
}

function shopifyPageUrl(value, pageNumber) {
  const url = new URL(value);
  url.searchParams.set("page", String(pageNumber));
  return url.toString();
}

function salePathHintLimit(source) {
  if (source.saleLikelihood === "high" || source.priority === 1) return 4;
  if (source.saleLikelihood === "medium" || source.priority === 2) return 2;
  return 1;
}

function sourceEntryRole(source, target) {
  if (
    source.sourceType === "deal-aggregator" ||
    source.sourceType === "social-feed"
  )
    return "sale";
  if (target.purpose === "configured-sale-hint") return "sale";
  if (target.purpose === "homepage") return "catalog";
  const value = target.url;
  if (isSaleSpecificUrl(value, source)) return "sale";
  try {
    const parsed = new URL(value);
    if (
      (source.salePathHints ?? []).some((hint) => {
        try {
          return parsed.pathname.startsWith(
            new URL(hint, parsed.origin).pathname,
          );
        } catch {
          return false;
        }
      })
    ) {
      return "sale";
    }
    if (
      (source.saleUrlPatterns ?? []).some((pattern) => {
        try {
          return new RegExp(pattern, "i").test(value);
        } catch {
          return value.toLowerCase().includes(String(pattern).toLowerCase());
        }
      })
    ) {
      return "sale";
    }
  } catch {
    // Treat malformed configured URLs as catalog attempts so the failure is visible.
  }
  return "catalog";
}

function pageCoverage(pageReports, source) {
  const catalog = pageReports.filter(
    (report) => (report.role ?? inferredPageRole(report.purpose)) === "catalog",
  );
  const sale = pageReports.filter(
    (report) => (report.role ?? inferredPageRole(report.purpose)) === "sale",
  );
  return {
    catalogHealth: coverageHealth(catalog, "not_attempted"),
    catalogPageAttemptCount: catalog.length,
    catalogPageAvailableCount: catalog.filter(
      (report) => report.status === "available",
    ).length,
    configuredSalePathCount: (source.salePathHints ?? []).length,
    salePageAttemptCount: sale.length,
    salePageAvailableCount: sale.filter(
      (report) => report.status === "available",
    ).length,
    salePageHealth: coverageHealth(sale, "not_checked"),
  };
}

function coverageHealth(reports, emptyStatus) {
  if (reports.length === 0) return emptyStatus;
  const available = reports.filter(
    (report) => report.status === "available",
  ).length;
  if (available === reports.length) return "healthy";
  if (available > 0) return "partial";
  return "failed";
}

function annotateSourceYield(
  reports,
  enrichedCandidates,
  selectedProductFinds,
  diagnostics = {},
) {
  const enrichedBySource = groupBySourceId(enrichedCandidates);
  const selectedBySource = groupBySourceId(selectedProductFinds);
  const researchDiagnosticsBySource = selectionDiagnosticsBySource(
    diagnostics.researchSelectionDiagnostics,
  );
  const visibleDiagnosticsBySource = selectionDiagnosticsBySource(
    diagnostics.visibleSelectionDiagnostics,
  );

  return reports.map((report) => {
    const enriched = enrichedBySource.get(report.id) ?? [];
    const selected = selectedBySource.get(report.id) ?? [];
    const highSignalCandidateCount = enriched.filter(
      profitHunt ? find => fastResearchSignal(find, capturedAt) || (args.has("dailySchedule") && isHighSignalProductFind(find)) : isHighSignalProductFind,
    ).length;
    const ownHistoryMatchedCandidateCount = enriched.filter(
      (candidate) => Number(candidate.artistSoldUnits365Days) > 0,
    ).length;
    const productParseHealth = sourceProductParseHealth(report);
    const selectedProductFindCount = selected.length;
    const researchPoolSelection = sourceSelectionDiagnostic(
      researchDiagnosticsBySource.get(report.id),
      highSignalCandidateCount > 0 ? "not_selected" : "not_eligible",
    );
    const visibleProductSelection = sourceSelectionDiagnostic(
      visibleDiagnosticsBySource.get(report.id),
      researchPoolSelection.selectedCandidateCount > 0
        ? "not_selected"
        : highSignalCandidateCount > 0
          ? "not_in_research_pool"
          : "not_eligible",
    );
    const activeSelection = diagnostics.visibleSelectionDiagnostics
      ? visibleProductSelection
      : researchPoolSelection;
    const usableCoverage =
      selectedProductFindCount > 0
        ? "selected"
        : highSignalCandidateCount > 0
          ? "high_signal"
          : Number(report.candidateCount) > 0
            ? "raw_candidates"
            : productParseHealth === "empty"
              ? "parser_empty"
              : productParseHealth === "failed"
                ? "unavailable"
                : "not_attempted";

    return {
      ...report,
      highSignalCandidateCount,
      ownHistoryMatchedCandidateCount,
      productParseHealth,
      researchPoolSelectedProductFindCount:
        researchPoolSelection.selectedCandidateCount,
      researchPoolSelection,
      selectionExclusionReason:
        activeSelection.primaryExclusionReason ??
        (activeSelection.selectionStatus === "selected"
          ? null
          : activeSelection.selectionStatus),
      selectionStatus: activeSelection.selectionStatus,
      selectedProductFindCount,
      usableCoverage,
      visibleProductSelection,
    };
  });
}

function selectionDiagnosticsBySource(diagnostics) {
  return new Map(
    (diagnostics?.sources ?? []).map((source) => [source.sourceId, source]),
  );
}

function sourceSelectionDiagnostic(diagnostic, fallbackStatus) {
  if (diagnostic) return diagnostic;
  return {
    bestCandidateRank: null,
    bestCandidateScore: null,
    bestSelectedRank: null,
    eligibleCandidateCount: 0,
    excludedByReason: {},
    excludedCandidateCount: 0,
    inputCandidateCount: 0,
    primaryExclusionReason: null,
    selectedByPhase: {},
    selectedCandidateCount: 0,
    selectedShare: 0,
    selectionStatus: fallbackStatus,
  };
}

function groupBySourceId(items) {
  const grouped = new Map();
  for (const item of items) {
    if (!item?.sourceId) continue;
    const sourceItems = grouped.get(item.sourceId);
    if (sourceItems) sourceItems.push(item);
    else grouped.set(item.sourceId, [item]);
  }
  return grouped;
}

function sourceProductParseHealth(report) {
  if (Number(report.candidateCount) > 0) return "productive";
  const attemptedPages =
    Number(report.catalogPageAttemptCount ?? 0) +
    Number(report.salePageAttemptCount ?? 0);
  const availablePages =
    Number(report.catalogPageAvailableCount ?? 0) +
    Number(report.salePageAvailableCount ?? 0);
  if (attemptedPages === 0) return "not_attempted";
  if (availablePages > 0) return "empty";
  return "failed";
}

function inferredPageRole(purpose) {
  return /\b(?:deal|sale|sitewide)\b/i.test(String(purpose ?? ""))
    ? "sale"
    : "catalog";
}

function sourceReportStatus(coverage, candidates, saleEvents) {
  const attemptedHealth = [
    coverage.catalogHealth,
    coverage.salePageHealth,
  ].filter((health) => health !== "not_attempted" && health !== "not_checked");
  if (
    attemptedHealth.length &&
    attemptedHealth.every((health) => health === "failed")
  )
    return "error";
  if (
    attemptedHealth.some(
      (health) => health === "failed" || health === "partial",
    )
  )
    return "partial";
  if (candidates.length) return "candidates";
  if (saleEvents.length) return "sale_signals";
  return "empty";
}

function sourceMetadataForReport(source) {
  return {
    country: source.country ?? null,
    crawlType: source.crawlType ?? source.sourceType,
    defaultDiscountThreshold: source.defaultDiscountThreshold ?? null,
    domain: source.domain ?? null,
    group: source.group ?? null,
    minNetProfit: source.minNetProfit ?? null,
    minROI: source.minROI ?? null,
    noiseLevel: source.noiseLevel ?? null,
    notes: source.notes ?? null,
    priority: source.priority ?? null,
    retailSourceType: source.retailSourceType ?? null,
    saleLikelihood: source.saleLikelihood ?? null,
    saleUrlPatternCount: (source.saleUrlPatterns ?? []).length,
  };
}

function sourceFailureMessage(source, pageReports) {
  const failures = pageReports
    .filter((report) => report.status === "error")
    .map((report) => report.error)
    .slice(0, 3);
  return failures.length
    ? `All entry pages failed for ${source.name}: ${failures.join("; ")}`
    : `No usable entry page was found for ${source.name}.`;
}

function dedupeCandidates(candidates) {
  const byId = new Map();
  for (const candidate of candidates) {
    const current = byId.get(candidate.id);
    if (
      !current ||
      candidateQualityScore(candidate) > candidateQualityScore(current) ||
      (candidateQualityScore(candidate) === candidateQualityScore(current) &&
        candidate.purchasePrice < current.purchasePrice)
    ) {
      byId.set(candidate.id, {
        ...current,
        ...candidate,
        barcode: candidate.barcode ?? current?.barcode ?? null,
        discoveryUrl: candidate.discoveryUrl ?? current?.discoveryUrl ?? null,
        sku: candidate.sku ?? current?.sku ?? null,
      });
    }
  }
  return [...byId.values()];
}

function preferredSourceUrl(currentUrl, pageReports) {
  const configuredWasStale = pageReports.some(
    (report) =>
      report.purpose === "configured" &&
      report.status === "error" &&
      report.failureKind === "not_found",
  );
  if (!configuredWasStale) return currentUrl;
  const recoveredCatalog = pageReports
    .filter(
      (report) =>
        report.purpose === "discovered-catalog-link" &&
        report.status === "available" &&
        report.resolvedUrl,
    )
    .map((report) => report.resolvedUrl)
    .sort(
      (left, right) =>
        preferredRecoveryScore(right, currentUrl) -
          preferredRecoveryScore(left, currentUrl) || left.localeCompare(right),
    )[0];
  if (recoveredCatalog) return recoveredCatalog;
  return (
    pageReports.find(
      (report) =>
        report.purpose === "homepage" && report.status === "available",
    )?.resolvedUrl ?? currentUrl
  );
}

function compatiblePreferredSourceUrl(configuredUrl, preferredUrl) {
  if (!preferredUrl) return false;
  let configured;
  let preferred;
  try {
    configured = new URL(configuredUrl);
    preferred = new URL(preferredUrl);
  } catch {
    return false;
  }
  if (configured.origin !== preferred.origin) return false;
  if (isSaleSpecificUrl(configuredUrl) && !isSaleSpecificUrl(preferredUrl))
    return false;

  const preferredCollection =
    preferred.pathname.match(/\/collections\/([^/?#]+)/i)?.[1] ?? null;
  if (preferredCollection) {
    const selection = selectShopifyCollectionLanes(
      [preferredUrl],
      configuredUrl,
      2,
    );
    const preferredCanonical =
      `${preferred.origin}/collections/${preferredCollection}`.toLowerCase();
    if (
      !selection.selected.some(
        (lane) => lane.url.toLowerCase() === preferredCanonical,
      )
    )
      return false;
  }
  return true;
}

function preferredRecoveryScore(value, currentUrl) {
  let pathText = "";
  try {
    pathText = decodeURIComponent(new URL(value).pathname).replace(
      /[-_/]+/g,
      " ",
    );
  } catch {
    return 0;
  }
  return (
    (isSaleSpecificUrl(currentUrl) && isSaleSpecificUrl(value) ? 1_000 : 0) +
    (isSaleSpecificUrl(value) ? 500 : 0) +
    (/\bvinyl\s*records?\b/i.test(pathText) ? 180 : 0) +
    (/\bvinyl\b/i.test(pathText) ? 120 : 0) +
    (/\blps?\b/i.test(pathText) ? 100 : 0) +
    (/\brecords?\b/i.test(pathText) ? 80 : 0)
  );
}

async function scanReddit(source) {
  const subredditMatch = new URL(source.url).pathname.match(/\/r\/([^/]+)/i);
  const subreddit = subredditMatch ? subredditMatch[1] : "VinylDeals";
  const feedUrl = `https://www.reddit.com/r/${subreddit}/new/.rss`;
  const fallbackUrl = `https://old.reddit.com/r/${subreddit}/new/`;
  const pageReports = [];
  let adapter = "reddit-atom";
  let deals = [];

  try {
    const page = await fetchPage(feedUrl);
    pageReports.push(availablePageReport("feed", feedUrl, page.url, "sale"));
    deals = parseRedditAtomFeed(page.html);
  } catch (error) {
    pageReports.push(failedPageReport("feed", feedUrl, error, "sale"));
    adapter = "reddit-old-html";
    try {
      const page = await fetchPage(fallbackUrl);
      pageReports.push(
        availablePageReport("fallback", fallbackUrl, page.url, "sale"),
      );
      deals = parseOldRedditDealPage(page.html, page.url);
    } catch (fallbackError) {
      pageReports.push(
        failedPageReport("fallback", fallbackUrl, fallbackError, "sale"),
      );
      fallbackError.pageReports = pageReports;
      throw fallbackError;
    }
  }

  const activeDeals = deals.filter((deal) => !deal.expired);
  const candidates = activeDeals
    .map((deal) => discoveryDealToCandidate(source, deal))
    .filter(Boolean);
  const saleEvents = dedupeSaleEvents(
    activeDeals.flatMap((deal) =>
      detectSaleEventsFromText(
        source,
        deal.title,
        deal.directUrl ?? deal.discussionUrl ?? source.url,
      ),
    ),
  );

  return {
    adapterStats: {
      adapter,
      activeDealCount: activeDeals.length,
      candidateCount: candidates.length,
      expiredDealCount: deals.length - activeDeals.length,
      feedEntryCount: deals.length,
    },
    candidates: dedupeCandidates(candidates),
    pageReports,
    saleEvents,
  };
}

async function scanSlickdealsFeeds(source) {
  const discovery = await discoverSlickdealsFeeds({ fetchPage, now: capturedAt, retailerFeeds: true });
  const candidates = discovery.outcomes.flatMap(deal => {
    if (deal.status !== "discovery_lead") return [];
    const candidate = discoveryDealToCandidate(source, deal);
    deal.candidateId = candidate?.id ?? null;
    if (!candidate) deal.status = "identity_or_format_excluded";
    return candidate ? [candidate] : [];
  });
  return {
    candidates: dedupeCandidates(candidates),
    saleEvents: [],
    pageReports: discovery.pages,
    adapterStats: { ...discovery.stats, candidateCount: candidates.length, dealOutcomes: discovery.outcomes },
    sourceStatus: discovery.pages.some(page => page.status === "available") ? "partial" : "error",
    reportFields: {
      scanComplete: false,
      evidenceScope: "bounded_publisher_feeds_not_retailer_verification",
      coverageStopReason: "discovery_only_not_retailer_verification",
    },
  };
}

async function scanVinylPriceDrop(source) {
  const discovery = await discoverVinylPriceDrop({ fetchPage, mapConcurrent: mapWithConcurrency, concurrency: discoveryConcurrency, extraLimit: discoveryDetailLimit });
  const activeDetails = discovery.outcomes.filter(detail => detail.status === "discovery_lead");
  const candidates = activeDetails
    .filter(
      (detail) => detail.dealType === "product" && detail.currentPrice !== null,
    )
    .map((detail) => {
      const candidate = discoveryDealToCandidate(source, {
        directUrl: detail.directUrl,
        discussionUrl: detail.detailUrl,
        expired: false,
        originalPrice: detail.originalPrice,
        price: detail.currentPrice,
        publishedAt: null,
        sourceDiscountPercent: detail.discountPercent,
        title: detail.title,
      });
      detail.candidateId = candidate?.id ?? null;
      if (!candidate) detail.status = "identity_or_format_excluded";
      return candidate ? { ...candidate, discoveryHomepage: detail.homepage, discoveryCheckedAt: capturedAt } : null;
    })
    .filter(Boolean);
  const saleEvents = activeDetails
    .filter((detail) => detail.dealType === "sitewide")
    .map((detail) => vinylPriceDropSaleEvent(source, detail));
  const uniqueCandidates = dedupeCandidates(candidates);

  return {
    adapterStats: {
      ...discovery.stats,
      activeDealCount: activeDetails.length,
      candidateCount: uniqueCandidates.length,
      // Every homepage item has an outcome, even when it never reaches research.
      dealOutcomes: discovery.outcomes,
    },
    candidates: uniqueCandidates,
    pageReports: discovery.pages,
    reportFields: { scanComplete: false, evidenceScope: discovery.stats.evidenceScope, coverageStopReason: "discovery_only_not_retailer_verification" },
    saleEvents: dedupeSaleEvents(saleEvents),
  };
}

function discoveryDealToCandidate(source, deal) {
  const purchasePrice = deal.price ?? parsePrice(deal.title);
  if (!purchasePrice || purchasePrice < 2 || purchasePrice > 250) return null;
  const sourceUrl = deal.directUrl ?? deal.discussionUrl;
  if (!sourceUrl) return null;
  const parsedTitle = splitDealArtistTitle(deal.title);
  if (!parsedTitle.title || parsedTitle.title.length < 3) return null;
  const assessment = assessRecordCandidate({
    context: parsedTitle.artist,
    source,
    title: deal.title,
    url: sourceUrl,
  });
  if (!assessment.accepted) return null;
  const amazonAsin = extractAmazonAsin(sourceUrl);
  const purchaseRetailer = inferPurchaseRetailer(deal.directUrl);

  return {
    amazonAsin,
    artist: parsedTitle.artist,
    candidateQualityReasons: assessment.reasons,
    candidateQualityScore: assessment.score,
    condition: "new/sealed",
    discoveryUrl: deal.discussionUrl ?? null,
    id: stableId(source.id, sourceUrl, deal.title),
    ...purchaseRetailer,
    purchasePrice,
    purchaseOfferVerification: "discovery_lead",
    sourceDiscountPercent: deal.sourceDiscountPercent ?? null,
    sourceId: source.id,
    sourceListingTitle: cleanText(deal.title),
    sourceName: source.name,
    sourceOriginalPrice: deal.originalPrice ?? null,
    sourcePublishedAt: deal.publishedAt ?? null,
    sourceUrl,
    title: parsedTitle.title,
  };
}

function slickdealsDealCardToCandidate(source, deal, discoveryUrl) {
  if (
    deal.expired ||
    !deal.currentPrice ||
    deal.currentPrice < 2 ||
    deal.currentPrice > 250
  )
    return null;
  const artist = inferRetailArtist(deal.title);
  const title = inferRetailTitle(deal.title);
  if (!title || title.length < 3) return null;
  const assessment = assessRecordCandidate({
    context: `${artist} ${deal.storeName ?? ""}`,
    source,
    title: deal.title,
    url: deal.detailUrl,
  });
  if (!assessment.accepted) return null;

  return {
    artist,
    candidateQualityReasons: assessment.reasons,
    candidateQualityScore: assessment.score,
    condition: "new/sealed",
    discoveryUrl,
    id: stableId(source.id, deal.detailUrl, title),
    ...inferAdvertisedPurchaseRetailer(deal.storeName),
    purchasePrice: deal.currentPrice,
    purchaseOfferVerification: "discovery_lead",
    sourceDiscountPercent: deal.discountPercent,
    sourceId: source.id,
    sourceListingTitle: cleanText(deal.title),
    sourceName: source.name,
    sourceOriginalPrice: deal.originalPrice,
    sourcePublishedAt: deal.publishedAt,
    sourceUrl: deal.detailUrl,
    title,
  };
}

function vinylPriceDropSaleEvent(source, detail) {
  const rawSignal = cleanText(detail.title);
  const discountPercent =
    detail.discountPercent ?? extractMaxDiscountPercent(rawSignal);
  const discountQualifier = discountQualifierFor(rawSignal, discountPercent);
  const scope = /\ball\s+(?:vinyl|records|lps|music)\b/i.test(rawSignal)
    ? "vinyl-wide"
    : "sitewide";
  const url = detail.directUrl ?? detail.detailUrl ?? source.url;
  const signal = saleSignalSummary(
    source,
    rawSignal,
    discountPercent,
    scope,
    discountQualifier,
  );
  const fingerprint = saleFingerprint(
    source,
    rawSignal,
    url,
    discountPercent,
    scope,
  );
  return {
    capturedAt,
    discountPercent,
    discountQualifier,
    evidence: rawSignal.slice(0, 320),
    fingerprint,
    id: stableId("sale", source.id, fingerprint),
    scope,
    signal,
    sourceId: source.id,
    sourceName: source.name,
    sourceUrl: url,
    title: `${discountPercent ? `${discountLabel(discountPercent, discountQualifier)} sale` : "Broad sale"}: ${source.name}`,
    verification: "discovery-lead",
  };
}

function availablePageReport(
  purpose,
  requestedUrl,
  resolvedUrl,
  role = inferredPageRole(purpose),
) {
  return { purpose, requestedUrl, resolvedUrl, role, status: "available" };
}

function failedPageReport(
  purpose,
  requestedUrl,
  error,
  role = inferredPageRole(purpose),
) {
  return {
    error: error instanceof Error ? error.message : String(error),
    failureKind: error?.failureKind ?? "network_error",
    purpose,
    requestedUrl,
    role,
    status: "error",
  };
}

async function mapWithConcurrency(values, concurrency, mapper) {
  const results = new Array(values.length);
  let nextIndex = 0;
  const workerCount = Math.max(
    1,
    Math.min(
      values.length || 1,
      Number.isFinite(concurrency)
        ? Math.floor(concurrency)
        : DEFAULT_DISCOVERY_CONCURRENCY,
    ),
  );
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < values.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await mapper(values[index], index);
      }
    }),
  );
  return results;
}

function dedupeByKey(values, keyFor) {
  const seen = new Set();
  return values.filter((value) => {
    const key = keyFor(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function scanCraigslist(source) {
  const requestedUrl = source.url.replace("#search=2~gallery~0", "");
  const page = await fetchPage(requestedUrl);
  return {
    candidates: extractCandidatesFromHtml(source, page.html, page.url),
    pageReports: [
      availablePageReport("configured", requestedUrl, page.url, "catalog"),
    ],
    saleEvents: detectSaleEvents(source, page.html, page.url),
  };
}

function extractCandidatesFromHtml(source, html, pageUrl = source.url) {
  const candidates = [];
  const anchors = [
    ...html.matchAll(
      /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]{0,500}?)<\/a>/gi,
    ),
  ];
  const seen = new Set();

  for (const match of anchors) {
    const href = absolutize(pageUrl, decodeHtmlEntities(match[1]));
    if (!/^https?:\/\//i.test(href)) continue;
    const text = cleanText(stripTags(match[2]));
    const nearby = html.slice(
      Math.max(0, match.index - 300),
      Math.min(html.length, match.index + 900),
    );
    const assessment = assessRecordCandidate({
      context: stripTags(nearby),
      source,
      title: text,
      url: href,
    });
    if (!assessment.accepted) continue;

    const afterAnchor = stripTags(
      html.slice(
        match.index + match[0].length,
        Math.min(html.length, match.index + match[0].length + 450),
      ),
    );
    const beforeAnchor = stripTags(
      html.slice(Math.max(0, match.index - 250), match.index),
    );
    const primaryPrices = parseRetailProductPrices(
      cleanText(`${text} ${afterAnchor}`),
    ).filter((price) => price >= 2 && price <= 250);
    const prices =
      primaryPrices.length > 0
        ? primaryPrices
        : parseRetailProductPrices(cleanText(`${beforeAnchor} ${text}`)).filter(
            (price) => price >= 2 && price <= 250,
          );
    const price = prices.length ? Math.min(...prices) : null;
    if (!price || price < 2 || price > 250) continue;
    const originalPrice = prices.length > 1 ? Math.max(...prices) : null;

    const title = inferTitle(text);
    if (!title || title.length < 3) continue;
    const dedupeKey = `${href}::${title}::${price}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    candidates.push({
      artist: inferArtist(text),
      candidateQualityReasons: assessment.reasons,
      candidateQualityScore: assessment.score,
      condition: "new/sealed",
      discoveryUrl: pageUrl !== href ? pageUrl : null,
      id: stableId(source.id, href, title),
      purchasePrice: price,
      sourceDiscountPercent:
        originalPrice && originalPrice > price
          ? Math.round(((originalPrice - price) / originalPrice) * 100)
          : null,
      sourceId: source.id,
      sourceName: source.name,
      sourceOriginalPrice:
        originalPrice && originalPrice > price ? originalPrice : null,
      sourceListingTitle: text,
      sourceUrl: href,
      title,
    });
  }

  const jsonLdCandidates = extractJsonLdCandidates(source, html, pageUrl);
  for (const candidate of jsonLdCandidates) {
    const dedupeKey = `${candidate.sourceUrl}::${candidate.title}::${candidate.purchasePrice}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      candidates.push(candidate);
    }
  }

  return candidates;
}

function extractJsonLdCandidates(source, html, pageUrl = source.url) {
  const candidates = [];
  const scripts = [
    ...html.matchAll(
      /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ];
  for (const script of scripts) {
    try {
      const parsed = JSON.parse(script[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of flattenJsonLd(items)) {
        const name = item.name ?? item.title;
        const offers = item.offers
          ? Array.isArray(item.offers)
            ? item.offers
            : [item.offers]
          : [];
        const offer =
          offers.find(
            (candidate) =>
              !/outofstock|soldout|discontinued/i.test(
                String(candidate?.availability ?? ""),
              ),
          ) ?? null;
        if (offers.length > 0 && !offer) continue;
        const price = parsePrice(offer?.price ?? offer?.lowPrice ?? item.price);
        const sourceUrl = absolutize(
          pageUrl,
          item.url ?? offer?.url ?? pageUrl,
        );
        if (!/^https?:\/\//i.test(sourceUrl)) continue;
        const assessment = assessRecordCandidate({
          context: offer?.description ?? item.description ?? "",
          productType: item.category ?? "",
          source,
          title: name,
          url: sourceUrl,
        });
        if (!name || !price || !assessment.accepted) continue;
        candidates.push({
          artist: inferArtist(name),
          barcode: item.gtin13 ?? item.gtin12 ?? item.gtin ?? null,
          candidateQualityReasons: assessment.reasons,
          candidateQualityScore: assessment.score,
          condition: "new/sealed",
          discoveryUrl: pageUrl !== sourceUrl ? pageUrl : null,
          id: stableId(source.id, sourceUrl, name),
          purchasePrice: price,
          sku: item.sku ?? offer?.sku ?? null,
          sourceCurrency: offer?.priceCurrency ?? item.priceCurrency ?? null,
          sourceId: source.id,
          sourceName: source.name,
          sourceListingTitle: cleanText(name),
          sourceUrl,
          title: inferTitle(name),
        });
      }
    } catch {
      // Ignore malformed JSON-LD.
    }
  }
  return candidates;
}

function flattenJsonLd(items) {
  const flattened = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    if (Array.isArray(item["@graph"]))
      flattened.push(...flattenJsonLd(item["@graph"]));
    if (Array.isArray(item.itemListElement)) {
      flattened.push(
        ...flattenJsonLd(
          item.itemListElement.map((entry) => entry.item ?? entry),
        ),
      );
    }
    flattened.push(item);
  }
  return flattened;
}

function detectSaleEvents(source, html, pageUrl = source.url) {
  if (!html) return [];
  if (
    source.sourceType === "deal-aggregator" ||
    source.sourceType === "social-feed"
  ) {
    return detectDiscoverySaleEvents(source, html, pageUrl);
  }
  return extractRetailCampaigns(source, html, pageUrl, capturedAt);
}

function detectDiscoverySaleEvents(source, html, pageUrl) {
  const events = [];
  const anchors = [
    ...String(html).matchAll(
      /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]{0,700}?)<\/a>/gi,
    ),
  ];
  for (const match of anchors) {
    const text = cleanText(stripTags(match[2]));
    if (!hasVinylContext(text)) continue;
    events.push(
      ...detectSaleEventsFromText(source, text, absolutize(pageUrl, match[1])),
    );
  }
  return dedupeSaleEvents(events);
}

function detectSaleEventsFromText(source, text, url = source.url) {
  const rawSignal = cleanText(text);
  if (!rawSignal || !isLargeSaleSignal(rawSignal, source, url)) return [];

  const discountPercent = extractMaxDiscountPercent(rawSignal);
  const discountQualifier = discountQualifierFor(rawSignal, discountPercent);
  const scope = saleScope(rawSignal, source);
  const titlePrefix = discountPercent
    ? `${discountLabel(discountPercent, discountQualifier)} sale`
    : hasBogoSignal(rawSignal)
      ? "BOGO sale"
      : "Broad sale";
  const signal = saleSignalSummary(
    source,
    rawSignal,
    discountPercent,
    scope,
    discountQualifier,
  );
  const fingerprint = saleFingerprint(
    source,
    rawSignal,
    url,
    discountPercent,
    scope,
  );

  return [
    {
      capturedAt,
      discountPercent,
      discountQualifier,
      evidence: rawSignal.slice(0, 320),
      fingerprint,
      id: stableId("sale", source.id, fingerprint),
      promoCode: extractPromoCode(rawSignal),
      scope,
      signal,
      sourceId: source.id,
      sourceName: source.name,
      sourceUrl: url,
      title: `${titlePrefix}: ${source.name}`,
      verification:
        source.sourceType === "deal-aggregator" ||
        source.sourceType === "social-feed"
          ? "discovery-lead"
          : "retailer-page",
    },
  ];
}

function dedupeSaleEvents(events) {
  return dedupeSaleCampaigns(events, saleEventPriority, saleEventDedupeKey);
}

function saleEventPriority(event) {
  const scope = event.scope ?? event.saleScope;
  const scopeScore =
    scope === "sitewide"
      ? 5
      : scope === "vinyl-wide"
        ? 4
        : scope === "clearance"
          ? 3
          : 2;
  const discountScore =
    event.discountPercent ??
    event.saleDiscountPercent ??
    (hasBogoSignal(event.signal ?? event.saleSignal) ? 45 : 0);
  const verificationScore =
    (event.verification ?? event.saleVerification) === "retailer-page"
      ? 100_000
      : 0;
  const salePageScore =
    /\b(?:sale|clearance|deal|garage|overstock|promo)\b/i.test(
      String(event.sourceUrl ?? ""),
    )
      ? 1_000
      : 0;
  return verificationScore + salePageScore + discountScore * 10 + scopeScore;
}

function saleEventDedupeKey(event) {
  const rawDiscount = event.discountPercent ?? event.saleDiscountPercent;
  const discount =
    typeof rawDiscount === "number" &&
    Number.isFinite(rawDiscount) &&
    rawDiscount > 0
      ? Math.round(rawDiscount * 100) / 100
      : "none";
  const qualifier =
    event.discountQualifier ??
    event.saleDiscountQualifier ??
    discountQualifierFor(
      `${event.evidence ?? event.saleEvidence ?? ""} ${event.signal ?? event.saleSignal ?? ""}`,
      discount === "none" ? null : discount,
    );
  return `${saleCampaignIdFor(saleEventToFind(event))}|discount:${discount}|qualifier:${qualifier}`;
}

function isLargeSaleSignal(text, source, evidenceUrl = source.url) {
  if (/\b(?:expired|funko|figurines?|vinyl\s+figures?)\b/i.test(text))
    return false;
  if (
    (source.sourceType === "deal-aggregator" ||
      source.sourceType === "social-feed") &&
    /^(?:filter\s+amazon(?:\s+vinyl\s+records?)?\s+by\s+price|(?:vinyl\s+)?records?\s+under\s+\$?\d+|vinyl\s+under\s+\$?\d+)$/i.test(
      cleanText(text),
    )
  ) {
    return false;
  }
  if (!hasVinylContext(text) && hasNonVinylSaleContext(text)) return false;
  if (
    !hasVinylContext(text) &&
    !sourceIsVinylFocused({ ...source, url: evidenceUrl })
  )
    return false;
  if (
    hasVinylContext(text) &&
    hasNonVinylSaleContext(text) &&
    !hasCoherentSaleClaim(text)
  ) {
    return false;
  }
  const percent = extractMaxDiscountPercent(text);
  const largeDiscount = percent !== null && percent >= 30;
  const bogo = hasBogoSignal(text);
  const sourceIsKnownSalePage = isBroadSaleSource(
    source.id,
    source.name,
    evidenceUrl,
  );
  const claimedScope = saleScope(text, source);
  if (
    (claimedScope === "sitewide" || claimedScope === "vinyl-wide") &&
    !hasCoherentSaleClaim(text, claimedScope)
  ) {
    return false;
  }
  const broad = hasBroadSaleScope(text) || sourceIsKnownSalePage || bogo;
  const priceThreshold = hasPriceThresholdSignal(text) && hasVinylContext(text);
  const coupon =
    hasCouponSignal(text) && (hasVinylContext(text) || sourceIsKnownSalePage);
  const salePageSignal = sourceIsKnownSalePage && hasSalePageSignal(text);
  return (
    (largeDiscount ||
      bogo ||
      coupon ||
      priceThreshold ||
      hasVolumeDiscountSignal(text) ||
      salePageSignal) &&
    broad
  );
}

function hasBogoSignal(text) {
  return hasBogoOfferSignal(text);
}

function hasBroadSaleScope(text) {
  return /\b(?:sitewide|site-wide|storewide|store-wide|entire\s+site|everything|all\s+(?:vinyl|records|lps|music)|warehouse\s+(?:sale|overstock)|overstock|clearance|final\s+sale|closeout|super\s+sale|special\s+price|daily\s+deal|specials?\s+(?:and|&)\s+sales?|garage\s+sale|buy\s+more\s+save\s+more|vinyl\s+discount|under\s+\$?\s*(?:10|15|20))\b/i.test(
    text,
  );
}

function saleScope(text, source) {
  if (
    /\b(?:sitewide|site-wide|storewide|store-wide|entire\s+site|everything)\b/i.test(
      text,
    )
  )
    return "sitewide";
  if (/\ball\s+(?:vinyl|records|lps|music)\b/i.test(text)) return "vinyl-wide";
  if (
    /\b(?:warehouse\s+(?:sale|overstock)|overstock|clearance|final\s+sale|closeout|super\s+sale|garage\s+sale|special\s+price|under\s+\$?\s*(?:10|15|20))\b/i.test(
      text,
    )
  )
    return "clearance";
  if (
    /\b(?:daily\s+deal|specials?\s+(?:and|&)\s+sales?|buy\s+more\s+save\s+more|vinyl\s+discount)\b/i.test(
      text,
    )
  )
    return "deal-source";
  return isFinalDealSource(source.id, source.name, source.url)
    ? "deal-source"
    : "unknown";
}

function hasPriceThresholdSignal(text) {
  return /\b(?:under|below|less\s+than)\s+\$?\s*(?:10|15|20)\b/i.test(text);
}

function hasVolumeDiscountSignal(text) {
  return (
    hasBogoSignal(text) ||
    /\b(?:buy\s+more\s+save\s+more|buy\s+2\s+get\s+(?:one|1)|spend\s+\$?\d+\s+(?:get|save))\b/i.test(
      text,
    )
  );
}

function hasSalePageSignal(text) {
  return /\b(?:clearance|closeout|special\s+price|warehouse|overstock|daily\s+deal|specials?\s+(?:and|&)\s+sales?|garage\s+sale|vinyl\s+discount|buy\s+more\s+save\s+more|[3-9][0-9]\s*%\s*off)\b/i.test(
    text,
  );
}

function hasVinylContext(text) {
  return /\b(?:vinyl|record|records|lp|lps|album)\b/i.test(text);
}

function hasNonVinylSaleContext(text) {
  return /\b(?:baby|smart\s+home|pharmacy|kindle|books?|luxury|devices?|furniture|mattress|laptop|tablet|phone|kitchen|grocery|toys?|beauty|apparel|clothing|shoes?)\b/i.test(
    text,
  );
}

function saleSignalSummary(
  source,
  rawSignal,
  discountPercent,
  scope,
  discountQualifier = discountQualifierFor(rawSignal, discountPercent),
) {
  const scopeLabel = scope === "unknown" ? "broad" : scope.replace(/-/g, " ");
  const verb =
    source.sourceType === "deal-aggregator" ||
    source.sourceType === "social-feed"
      ? "surfaced"
      : "has";
  if (discountPercent)
    return `${source.name} ${verb} a ${scopeLabel} vinyl sale signal at ${discountLabel(discountPercent, discountQualifier)}.`;
  if (hasBogoSignal(rawSignal))
    return `${source.name} ${verb} a ${scopeLabel} vinyl BOGO or volume-discount sale signal.`;
  if (hasCouponSignal(rawSignal))
    return `${source.name} ${verb} a ${scopeLabel} vinyl coupon or promo-code sale signal.`;
  return `${source.name} ${verb} a ${scopeLabel} vinyl sale signal.`;
}

function discountQualifierFor(text, discountPercent) {
  if (discountPercent === null || discountPercent === undefined) return "none";
  const escapedDiscount = String(discountPercent).replace(".", "\\.");
  return new RegExp(
    `\\bup\\s+to\\s+(?:an?\\s+)?${escapedDiscount}\\s*(?:%|percent)\\s*off\\b`,
    "i",
  ).test(String(text ?? ""))
    ? "up_to"
    : "exact";
}

function discountLabel(discountPercent, qualifier) {
  return qualifier === "up_to"
    ? `up to ${discountPercent}% off`
    : `${discountPercent}% off`;
}

function extractMaxDiscountPercent(text) {
  const values = [
    ...String(text).matchAll(/\b([3-9][0-9])\s*%\s*off\b/gi),
    ...String(text).matchAll(/\b([3-9][0-9])\s*percent\s*off\b/gi),
  ]
    .map((match) => Number(match[1]))
    .filter(Number.isFinite);
  return values.length ? Math.max(...values) : null;
}

function saleEventToFind(event) {
  return {
    activeListingCount: null,
    artist: "Sale alert",
    averageSoldPrice: null,
    averageSoldShipping: null,
    capturedAt: event.capturedAt,
    condition: "new/sealed",
    id: event.id,
    notes: [
      event.signal,
      "Broad sale detected by the daily scan. Review the source before opening any per-record price research.",
      "No eBay API lookup was run for this sale alert.",
    ],
    oneSellerSoldCount: null,
    opportunityType: "sitewide_sale",
    purchasePrice: 0,
    campaignTerms: event.campaignTerms,
    basketScenario: event.basketScenario,
    saleCampaignId: event.saleCampaignId,
    saleDiscountPercent: event.discountPercent,
    saleDiscountQualifier: event.discountQualifier,
    saleCode:
      event.promoCode ?? extractPromoCode(event.evidence ?? event.signal),
    saleEvidence: event.evidence,
    saleFingerprint: event.fingerprint,
    saleScope: event.scope,
    saleSignal: event.signal,
    saleVerification: event.verification,
    sourceId: event.sourceId,
    sourceName: event.sourceName,
    sourceListingTitle: event.title,
    sourceUrl: event.sourceUrl,
    status: "WATCH",
    title: event.title,
    totalSoldCount: null,
  };
}

function saleFingerprint(source, rawSignal, url, discountPercent, scope) {
  const promoCode = extractPromoCode(rawSignal) ?? "no-code";
  const offerType = hasBogoSignal(rawSignal)
    ? "bogo"
    : hasVolumeDiscountSignal(rawSignal)
      ? "volume"
      : hasCouponSignal(rawSignal)
        ? "coupon"
        : "sale";
  let path = "/";
  try {
    path = new URL(url).pathname.toLowerCase().replace(/\/+$/, "") || "/";
  } catch {
    path = String(url ?? "");
  }
  const contentSignature = cleanText(rawSignal)
    .toLowerCase()
    .replace(/\b(?:today|now|currently|limited\s+time)\b/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 240);
  return stableId(
    "sale-fingerprint",
    source.id,
    path,
    scope,
    discountPercent ?? "none",
    offerType,
    promoCode,
    contentSignature,
  );
}

function loadPreviousScanState(outputDir, previousPath) {
  const preferredUrls = new Map();
  const latest = previousPath ? JSON.parse(readFileSync(resolve(previousPath), "utf8")) : latestRetailScan(outputDir);
  for (const report of latest?.sourceReports ?? []) {
    if (!report?.id) continue;
    if (report.preferredUrl) {
      preferredUrls.set(report.id, report.preferredUrl);
      continue;
    }
    const configuredWasStale = report.pageErrors?.some(
      (page) =>
        page.purpose === "configured" && page.failureKind === "not_found",
    );
    if (configuredWasStale && report.resolvedUrls?.[0])
      preferredUrls.set(report.id, report.resolvedUrls[0]);
  }

  return {
    preferredUrls,
    saleCampaignLedger: latest ? saleCampaignLedgerFromPayload(latest) : null,
    recentUnpriceable: recentUnpriceableOffers(latest, capturedAt),
  };
}

function enrichCandidate(candidate, index) {
  const sourceMetadata = sourceMetadataById.get(candidate.sourceId);
  const purchaseOfferVerification = purchaseOfferVerificationForSource(
    candidate,
    sourceMetadata,
  );
  const sourceCurrency =
    normalizeCurrency(candidate.sourceCurrency) ??
    defaultCurrencyForCountry(sourceMetadata?.country);
  const compMatch = index ? bestCompMatch(candidate, albumDemandIndex.matchingComps(candidate)) : null;
  const artistAggregate = index
    ? bestArtistAggregateMatch(candidate, index.artistAggregates)
    : null;
  const notes = [];
  const { metrics: conditionMetrics, soldEvidence } = buildLocalSoldEvidence(
    compMatch,
    index,
    {
      candidate,
      condition: "new_sealed",
      referenceAt: capturedAt,
    },
  );
  const averageSoldPrice = conditionMetrics?.averageSoldFor ?? null;
  const averageSoldShipping = conditionMetrics?.averageShipping ?? null;
  const totalSoldCount = conditionMetrics?.unitsSold ?? null;
  const conditionCounts = compMatch?.comp.conditionCounts;

  if (compMatch) {
    notes.push(
      conditionMetrics
        ? `Local new/sealed sold-history match ${(compMatch.matchScore * 100).toFixed(0)}%: ${conditionMetrics.unitsSold} units, avg total $${conditionMetrics.averageTotal.toFixed(2)}, 25th percentile $${conditionMetrics.priceP25.toFixed(2)}.`
        : `Local sold-history title match ${(compMatch.matchScore * 100).toFixed(0)}%, but no condition-matched new/sealed transactions were found.`,
    );
    notes.push(
      `Condition evidence: ${conditionCounts?.new_sealed ?? 0} new/sealed, ${conditionCounts?.used ?? 0} used, ${conditionCounts?.unknown ?? 0} unknown; latest condition-matched sale ${conditionMetrics?.latestSaleDate ?? "n/a"}.`,
    );
    notes.push(
      "Local CSV history is this account's own sales and does not prove repeat sales by one marketplace seller.",
    );
    if (soldEvidence?.artistMatchConfirmed === false) {
      notes.push(
        `Local sold-history artist evidence was downgraded: ${soldEvidence.artistMismatchReasons.join(", ")}.`,
      );
    }
    if (soldEvidence?.editionMatchConfirmed === false) {
      notes.push(
        `Local sold-history edition evidence was downgraded: ${soldEvidence.editionMismatchReasons.join(", ")}.`,
      );
    }
  } else {
    notes.push(
      "No strong local sold-history match; eBay Product Research needed.",
    );
  }
  if (artistAggregate) {
    notes.push(
      `Own-account artist history: ${artistAggregate.unitsSold365Days ?? 0} units in the last year across ${artistAggregate.distinctReleaseCount ?? "unknown"} releases. This is a weak evergreen prior, not proof that this pressing will sell.`,
    );
  }

  if (candidate.appliedSaleDiscountPercent) {
    notes.push(
      `Applied a retailer-page campaign discount of ${candidate.appliedSaleDiscountPercent}% to the verified ${candidate.appliedSaleScope === "sitewide" || candidate.appliedSaleScope === "vinyl-wide" ? candidate.appliedSaleScope : "matching sale collection"}${candidate.appliedSaleCode ? ` with code ${candidate.appliedSaleCode}` : ""}; list price ${formatSourcePrice(candidate.listPrice, sourceCurrency)}.`,
    );
    if (candidate.appliedSaleEvidence) {
      notes.push(`Sale evidence: ${candidate.appliedSaleEvidence}`);
    }
  } else if (
    candidate.sourceOriginalPrice &&
    candidate.sourceOriginalPrice > candidate.purchasePrice
  ) {
    notes.push(
      `Discovery source listed a previous price of ${formatSourcePrice(candidate.sourceOriginalPrice, sourceCurrency)}${candidate.sourceDiscountPercent ? ` (${candidate.sourceDiscountPercent}% drop)` : ""}.`,
    );
  }
  if (
    candidate.discoveryUrl &&
    candidate.discoveryUrl !== candidate.sourceUrl
  ) {
    notes.push(`Discovery evidence: ${candidate.discoveryUrl}`);
  }
  if (candidate.sourcePublishedAt)
    notes.push(
      `Discovery source published this deal at ${candidate.sourcePublishedAt}.`,
    );
  if (candidate.walmartAvailabilityVerificationSource === "product_page") {
    notes.push(
      "Walmart availability was rechecked on the product page after the search catalog reported stale or location-default stock.",
    );
  } else if (candidate.sourceId === "walmart") {
    notes.push(
      "Walmart availability came from the structured search catalog; confirm the signed-in delivery or pickup location before purchasing.",
    );
  }
  notes.push(
    candidate.purchasePriceIncludesShipping
      ? `Source scan captured this at ${formatSourcePrice(candidate.purchasePrice, sourceCurrency)} including the lowest listed shipping quote and before tax; inbound shipping is zeroed in the cost ledger to prevent double charging.`
      : `Source scan captured this at ${formatSourcePrice(candidate.purchasePrice, sourceCurrency)} before tax/shipping adjustments.`,
  );

  return {
    ...candidate,
    ...sourceMetadataForCandidate(sourceMetadata),
    ...(candidate.sourceId === "rough-trade" && candidate.observedStorefrontCountry === "US" &&
      sourceCurrency === "USD" ? { sourceCountry: "US" } : {}),
    activeListingCount: null,
    albumDemand: albumDemandIndex.match(candidate) ?? marketplaceAlbumDemandIndex.match(candidate),
    artistSoldUnits365Days: artistAggregate?.unitsSold365Days ?? null,
    artistSoldUnits1095Days: null,
    averageSoldPrice,
    averageSoldShipping,
    capturedAt: candidate.retailObservedAt ?? capturedAt,
    ebayResearchUrl: ebayResearchUrl(candidate),
    ebayResearchKeywordVariants: researchKeywordVariants(candidate),
    lowestActivePrice: null,
    notes,
    oneSellerSoldCount: null,
    purchaseOfferVerification,
    soldEvidence,
    sourceCurrency,
    totalSoldCount,
  };
}

function bestArtistAggregateMatch(candidate, aggregates) {
  if (!Array.isArray(aggregates) || aggregates.length === 0) return null;
  const artist = normalizeSoldText(candidate.artist ?? "");
  if (!artist || artist === "unknown artist") return null;
  return (
    aggregates.find((aggregate) => aggregate.normalizedArtist === artist) ??
    null
  );
}

function sourceMetadataForCandidate(source) {
  if (!source) return {};
  return {
    sourceCountry: source.country ?? null,
    sourceDefaultDiscountThreshold: source.defaultDiscountThreshold ?? null,
    sourceDomain: source.domain ?? null,
    sourceGroup: source.group ?? null,
    sourceMinNetProfit: source.minNetProfit ?? null,
    sourceMinROI: source.minROI ?? null,
    sourceNoiseLevel: source.noiseLevel ?? null,
    sourcePriority: source.priority ?? null,
    sourceRetailType: source.retailSourceType ?? null,
    sourceSaleLikelihood: source.saleLikelihood ?? null,
  };
}

function normalizeCurrency(value) {
  const currency = String(value ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : null;
}

function defaultCurrencyForCountry(value) {
  const country = String(value ?? "")
    .trim()
    .toUpperCase();
  if (["US", "USA", "UNITED STATES"].includes(country)) return "USD";
  if (["UK", "GB", "UNITED KINGDOM"].includes(country)) return "GBP";
  if (["CA", "CANADA"].includes(country)) return "CAD";
  if (["AU", "AUSTRALIA"].includes(country)) return "AUD";
  if (["JP", "JAPAN"].includes(country)) return "JPY";
  if (["EU", "EUROPEAN UNION"].includes(country)) return "EUR";
  return null;
}

function formatSourcePrice(value, currency) {
  return `${currency ?? "currency unknown"} ${Number(value).toFixed(2)}`;
}

function bestCompMatch(candidate, comps) {
  const query = normalize(`${candidate.artist} ${candidate.title}`);
  const queryTokens = new Set(query.split(" ").filter(Boolean));
  if (queryTokens.size < 2) return null;

  let best = null;
  for (const comp of comps) {
    const compTokens = new Set(
      comp.normalizedKey.replace(/::/g, " ").split(/\s+/).filter(Boolean),
    );
    let overlap = 0;
    for (const token of queryTokens) {
      if (compTokens.has(token)) overlap += 1;
    }
    const score = overlap / Math.max(queryTokens.size, compTokens.size);
    const conditionBoost =
      (comp.conditionCounts?.new_sealed ??
        comp.conditionMetrics?.new_sealed?.unitsSold ??
        0) > 0
        ? 0.05
        : 0;
    const adjustedScore = score + conditionBoost;
    if (!best || adjustedScore > best.matchScore) {
      best = { comp, matchScore: adjustedScore };
    }
  }

  if (!best || best.matchScore < 0.65) return null;
  return best;
}

async function fetchPage(url, options = {}) {
  const browserPage = browserPagesByUrl.get(browserObservationUrl(url));
  if (browserPage) return browserObservationPage(browserPage);
  const host = new URL(url).host;
  if (inaccessibleRetailHosts.has(host))
    throw Object.assign(
      new Error(`Retailer requests deferred after access failure for ${host}`),
      { failureKind: "blocked" },
    );
  const { headers: additionalHeaders = {}, ...requestOptions } = options;
  const response = await scheduledFetch(url, {
    ...requestOptions,
    headers: {
      accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7",
      "accept-language": "en-US,en;q=0.9",
      "cache-control": "no-cache",
      // This is a server-side feed client, not Chrome. Identify it honestly.
      "user-agent": "RecordScanner/4 (+https://github.com/bonkysonar/EBAYSCAN)",
      ...additionalHeaders,
    },
    redirect: requestOptions.redirect ?? "follow",
  });

  if (!response.ok) {
    if ([403, 412, 429].includes(response.status)) inaccessibleRetailHosts.add(host);
    const error = new Error(
      `HTTP ${response.status} ${response.statusText || "Error"} for ${url}`,
    );
    error.failureKind = httpFailureKind(response.status);
    error.status = response.status;
    error.url = url;
    throw error;
  }

  return {
    html: await response.text(),
    setCookies:
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : response.headers.get("set-cookie")
          ? [response.headers.get("set-cookie")]
          : [],
    status: response.status,
    url: response.url || url,
  };
}

function summarize(finds, reports, selectionDiagnostics = null) {
  const byDecision = { BUY: 0, REVIEW: 0, REJECT: 0, WATCH: 0 };
  for (const find of finds) {
    const decision =
      find.status ??
      (find.opportunityType === "sitewide_sale" ? "WATCH" : "REVIEW");
    byDecision[decision] += 1;
  }
  const productFinds = finds.filter(
    (find) => find.opportunityType !== "sitewide_sale",
  );
  const productSourceCounts = new Map();
  for (const find of productFinds) {
    const sourceId = find.sourceId ?? find.sourceName ?? "unknown";
    productSourceCounts.set(
      sourceId,
      (productSourceCounts.get(sourceId) ?? 0) + 1,
    );
  }
  const largestProductSourceCount = Math.max(
    0,
    ...productSourceCounts.values(),
  );
  const largestProductSourceShare = productFinds.length
    ? roundMetric(largestProductSourceCount / productFinds.length)
    : 0;
  const productSourceConcentrationHhi = productFinds.length
    ? roundMetric(
        [...productSourceCounts.values()].reduce(
          (total, count) => total + (count / productFinds.length) ** 2,
          0,
        ),
      )
    : 0;

  return {
    byDecision,
    candidateCount: allCandidates.length,
    eligibleProductSourceCount:
      selectionDiagnostics?.eligibleSourceCount ?? productSourceCounts.size,
    findCount: finds.length,
    includedProductFindCount: productFinds.length,
    largestProductSourceCount,
    largestProductSourceShare,
    productSourceConcentrationHhi,
    productSourceSelectionCap: selectionDiagnostics?.maxPerSource ?? null,
    representedProductSourceCount: productSourceCounts.size,
    saleEventCount: finds.length - productFinds.length,
    saleObservationCount: allSaleEvents.length,
    scanMode,
    sourceCount: reports.length,
    highSignalCandidateCount: reports.reduce(
      (total, report) => total + Number(report.highSignalCandidateCount ?? 0),
      0,
    ),
    ownHistoryMatchedCandidateCount: reports.reduce(
      (total, report) =>
        total + Number(report.ownHistoryMatchedCandidateCount ?? 0),
      0,
    ),
    selectedProductFindCount: reports.reduce(
      (total, report) => total + Number(report.selectedProductFindCount ?? 0),
      0,
    ),
    unrepresentedEligibleProductSourceCount:
      selectionDiagnostics?.unrepresentedEligibleSourceCount ?? 0,
    sourcesWithCatalogCoverage: reports.filter((report) =>
      ["healthy", "partial"].includes(report.catalogHealth),
    ).length,
    sourcesWithCandidates: reports.filter((report) => report.candidateCount > 0)
      .length,
    sourcesWithErrors: reports.filter((report) => report.status === "error")
      .length,
    sourcesWithHighSignalCandidates: reports.filter(
      (report) => Number(report.highSignalCandidateCount) > 0,
    ).length,
    sourcesWithParserEmptyProductCoverage: reports.filter(
      (report) => report.productParseHealth === "empty",
    ).length,
    sourcesWithProductParseFailures: reports.filter(
      (report) => report.productParseHealth === "failed",
    ).length,
    sourcesWithProductiveParsing: reports.filter(
      (report) => report.productParseHealth === "productive",
    ).length,
    sourcesWithSalePageCoverage: reports.filter((report) =>
      ["healthy", "partial"].includes(report.salePageHealth),
    ).length,
    sourcesWithSalePageFailures: reports.filter(
      (report) => report.salePageHealth === "failed",
    ).length,
    sourcesWithSaleEvents: reports.filter((report) => report.saleEventCount > 0)
      .length,
    sourcesWithSelectedProductFinds: reports.filter(
      (report) => Number(report.selectedProductFindCount) > 0,
    ).length,
    sourcesWithUsableProductCoverage: reports.filter((report) =>
      ["selected", "high_signal"].includes(report.usableCoverage),
    ).length,
  };
}

function inferPurchaseRetailer(directUrl) {
  if (!directUrl) return {};
  let hostname;
  try {
    hostname = new URL(directUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return {};
  }
  const knownRetailers = [
    {
      domain: "amazon.com",
      name: "Amazon",
      pattern: /(?:^|\.)(?:amazon\.[a-z.]+|amzn\.to|a\.co)$/i,
    },
    { domain: "ebay.com", name: "eBay", pattern: /(?:^|\.)ebay\.[a-z.]+$/i },
    {
      domain: "walmart.com",
      name: "Walmart",
      pattern: /(?:^|\.)walmart\.com$/i,
    },
    { domain: "target.com", name: "Target", pattern: /(?:^|\.)target\.com$/i },
    {
      domain: "thesoundofvinyl.us",
      name: "The Sound of Vinyl",
      pattern: /(?:^|\.)thesoundofvinyl\.us$/i,
    },
    {
      domain: "urbanoutfitters.com",
      name: "Urban Outfitters",
      pattern: /(?:^|\.)urbanoutfitters\.com$/i,
    },
    {
      domain: "barnesandnoble.com",
      name: "Barnes & Noble",
      pattern: /(?:^|\.)barnesandnoble\.com$/i,
    },
    {
      domain: "roughtrade.com",
      name: "Rough Trade",
      pattern: /(?:^|\.)roughtrade\.com$/i,
    },
  ];
  const retailer = knownRetailers.find(({ pattern }) => pattern.test(hostname));
  return retailer
    ? {
        purchaseRetailerDomain: retailer.domain,
        purchaseRetailerName: retailer.name,
      }
    : {};
}

function inferAdvertisedPurchaseRetailer(storeName) {
  const name = cleanText(storeName).toLowerCase();
  const knownRetailers = [
    { domain: "amazon.com", name: "Amazon", pattern: /^amazon$/i },
    { domain: "walmart.com", name: "Walmart", pattern: /^walmart$/i },
    { domain: "target.com", name: "Target", pattern: /^target$/i },
    { domain: "ebay.com", name: "eBay", pattern: /^ebay$/i },
  ];
  const retailer = knownRetailers.find(({ pattern }) => pattern.test(name));
  return retailer
    ? {
        purchaseRetailerDomain: retailer.domain,
        purchaseRetailerName: retailer.name,
      }
    : {};
}

function roundMetric(value) {
  return Math.round(value * 10_000) / 10_000;
}

function runSoldHistorySyncIfConfigured() {
  const daily = args.has("dailySchedule");
  const directory = dirname(SOLD_INDEX_PATH);
  const statePath = join(directory, "sync-state.json");
  if (skipEbaySync) {
    return {
      reason:
        "Disabled by --skipEbaySync, --skip-ebay-sync, or --ebaySync=false.",
      status: "skipped",
    };
  }

  if (daily) {
    if (basename(SOLD_INDEX_PATH) !== "sold-comps-index.json") return {status:"custom_index"};
    try {
      const state = readJsonFileIfPresent(statePath);
      const age = Date.now() - Date.parse(state?.lastSuccessfulTo);
      if (existsSync(SOLD_INDEX_PATH) && age >= 0 && age < 12 * 3600000) return {status:"recent"};
    } catch { return {status:"invalid_checkpoint"}; }
  }
  const hasStaticAccessToken = Boolean(process.env.EBAY_USER_ACCESS_TOKEN);
  const hasRefreshCredentials = Boolean(
    process.env.EBAY_CLIENT_ID &&
      process.env.EBAY_CLIENT_SECRET &&
      process.env.EBAY_USER_REFRESH_TOKEN,
  );
  if (!hasStaticAccessToken && !hasRefreshCredentials) {
    return {
      reason:
        "Missing EBAY_USER_ACCESS_TOKEN or the EBAY_CLIENT_ID / EBAY_CLIENT_SECRET / EBAY_USER_REFRESH_TOKEN refresh credential set.",
      status: "skipped",
    };
  }

  const result = spawnSync(
    process.execPath,
    [
      join(WORKSPACE, "scripts", "syncEbaySoldHistory.mjs"),
      "--lookback-days=730",
      "--refresh-overlap-days=14",
      "--output-dir=" + directory,
      ...(daily ? ["--max-retries=1", "--request-timeout-ms=10000"] : []),
    ],
    {
      cwd: WORKSPACE,
      encoding: "utf8",
      maxBuffer: 1024 * 1024 * 5,
      timeout: daily ? Math.min(120000,soldHistorySyncTimeoutMs) : soldHistorySyncTimeoutMs,
      windowsHide: true,
    },
  );

  if (result.status === 0) {
    if (daily) return {status:"synced"};
    const state = readJsonFileIfPresent(
      join(WORKSPACE, "exports", "sold-history", "sync-state.json"),
    );
    const index = readJsonFileIfPresent(SOLD_INDEX_PATH);
    return {
      asOf: index?.asOf ?? state?.lastSuccessfulTo ?? null,
      lastSuccessfulAt: state?.lastSuccessfulAt ?? null,
      range: state
        ? {
            from: state.lastSuccessfulFrom ?? null,
            to: state.lastSuccessfulTo ?? null,
          }
        : null,
      recordCount: index?.recordCount ?? null,
      status: "synced",
      stdout: tailLines(result.stdout, 4),
      unitCount: index?.unitCount ?? null,
    };
  }

  if (daily) return {
    status: result.error?.code === "ETIMEDOUT" ? "timeout" :
      /token refresh failed|unauthorized/i.test(result.stderr ?? "") ? "authorization_required" : "failed",
    usedExistingIndex: existsSync(SOLD_INDEX_PATH),
  };
  const processError =
    result.error instanceof Error
      ? result.error.message
      : result.error
        ? String(result.error)
        : "";
  return {
    error:
      processError ||
      tailLines(result.stderr || result.stdout, 8) ||
      `eBay sold-history sync exited without completing${result.signal ? ` (${result.signal})` : ""}.`,
    exitCode: result.status,
    signal: result.signal ?? undefined,
    status: "failed",
    timedOut: result.error?.code === "ETIMEDOUT",
    timeoutMs: soldHistorySyncTimeoutMs,
    usedExistingIndex: existsSync(SOLD_INDEX_PATH),
  };
}

function runActiveEnrichmentIfConfigured(outputPath) {
  if (skipActiveEnrichment) {
    return {
      status: "skipped",
      reason: "Disabled by --skipActiveEnrichment or --enrichActive=false.",
    };
  }

  const hasStaticApplicationToken = Boolean(
    process.env.EBAY_BROWSE_ACCESS_TOKEN ||
      process.env.EBAY_APPLICATION_ACCESS_TOKEN ||
      process.env.EBAY_APP_ACCESS_TOKEN,
  );
  const hasClientCredentials = Boolean(
    process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET,
  );
  if (!hasStaticApplicationToken && !hasClientCredentials) {
    return {
      status: "skipped",
      reason:
        "Missing EBAY_BROWSE_ACCESS_TOKEN or the EBAY_CLIENT_ID / EBAY_CLIENT_SECRET application credential pair.",
    };
  }

  const relativeOutputPath = outputPath.startsWith(WORKSPACE)
    ? outputPath.slice(WORKSPACE.length + 1)
    : outputPath;
  const result = spawnSync(
    process.execPath,
    [
      join(WORKSPACE, "scripts", "enrichArbitrageActiveEbay.mjs"),
      `--file=${relativeOutputPath}`,
      `--max=${maxActiveQueries}`,
      "--concurrency=1",
    ],
    {
      cwd: WORKSPACE,
      encoding: "utf8",
      maxBuffer: 1024 * 1024 * 5,
      timeout: activeEnrichmentTimeoutMs,
      windowsHide: true,
    },
  );

  if (result.status === 0) {
    const completion = lastJsonLine(result.stdout);
    if (
      completion &&
      Number(completion.completed) > 0 &&
      Number(completion.failed) >= Number(completion.completed) &&
      Number(completion.withLowest ?? 0) === 0 &&
      Number(completion.withoutResults ?? 0) === 0
    ) {
      return {
        error:
          "Every active eBay query failed; enrichment produced no usable supply evidence.",
        failed: Number(completion.failed),
        maxQueries: maxActiveQueries,
        status: "failed",
        stdout: tailLines(result.stdout, 5),
      };
    }
    return {
      completed: Number(completion?.completed) || null,
      failed: Number(completion?.failed) || 0,
      maxQueries: maxActiveQueries,
      status: "enriched",
      stdout: tailLines(result.stdout, 5),
      withLowest: Number(completion?.withLowest) || 0,
      withoutResults: Number(completion?.withoutResults) || 0,
    };
  }

  const processError =
    result.error instanceof Error
      ? result.error.message
      : result.error
        ? String(result.error)
        : "";
  return {
    error:
      processError ||
      tailLines(result.stderr || result.stdout, 8) ||
      `Active eBay enrichment exited without completing${result.signal ? ` (${result.signal})` : ""}.`,
    exitCode: result.status,
    maxQueries: maxActiveQueries,
    signal: result.signal ?? undefined,
    status: "failed",
    timedOut: result.error?.code === "ETIMEDOUT",
    timeoutMs: activeEnrichmentTimeoutMs,
  };
}

function tailLines(text, count) {
  return String(text ?? "")
    .trim()
    .split(/\r?\n/)
    .slice(-count)
    .join("\n");
}

function lastJsonLine(text) {
  for (const line of String(text ?? "")
    .trim()
    .split(/\r?\n/)
    .reverse()) {
    try {
      const value = JSON.parse(line);
      if (value && typeof value === "object" && !Array.isArray(value))
        return value;
    } catch {
      // Ignore progress text and keep looking for the final structured summary.
    }
  }
  return null;
}

function readJsonFileIfPresent(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function isFinalDealSource(sourceId, sourceName, sourceUrl) {
  return /\b(?:final|clearance|closeout|super-sale|super\s+sale|deep-cuts|deep\s+cuts|deep-discount|deep\s+discount|on-sale|on\s+sale|deals?|daily-deal|specials?|special-price|price-drop|price\s+drop|cheap-vinyl|cheap\s+vinyl|slickdeals|discount|warehouse|overstock|garage|volume-sale|buy-more-save-more|under-?1?[0459]9?9?)\b/i.test(
    `${sourceId} ${sourceName} ${sourceUrl}`,
  );
}

function isBroadSaleSource(sourceId, sourceName, sourceUrl) {
  return /\b(?:sitewide|storewide|50-off|30-80|buy-more-save-more|warehouse|overstock|clearance|super-sale|super\s+sale|special-price|garage-sale|garage\s+sale|under-?1?[0459]9?9?|4\+)\b/i.test(
    `${sourceId} ${sourceName} ${sourceUrl}`,
  );
}

function opportunitySortPriority(find) {
  if (find.opportunityType !== "sitewide_sale") {
    const tierRank = candidateTierRank(find.candidateTier);
    if (tierRank > 0) return tierRank + 4;
    if (find.candidateTier === "REJECT") return 1;
  }
  if (find.status === "BUY") return 5;
  if (find.opportunityType === "sitewide_sale") return 4;
  if (find.status === "WATCH") return 3;
  if (find.status === "REVIEW") return 2;
  if (find.status === "REJECT") return 1;
  return 0;
}

function compareEvaluatedFinds(left, right) {
  return (
    opportunitySortPriority(right) - opportunitySortPriority(left) ||
    (Number(right.candidateScore) || 0) - (Number(left.candidateScore) || 0) ||
    (Number(right.priorityScore) || 0) - (Number(left.priorityScore) || 0) ||
    (Number(right.expectedNetProfit) || Number.NEGATIVE_INFINITY) -
      (Number(left.expectedNetProfit) || Number.NEGATIVE_INFINITY) ||
    candidateQualityScore(right) - candidateQualityScore(left)
  );
}

function evaluatedCandidateScore(candidate) {
  const tierRank = candidateTierRank(candidate.candidateTier);
  const candidateScore = Math.max(
    0,
    Math.min(100, Number(candidate.candidateScore) || 0),
  );
  const priorityScore = Math.max(
    0,
    Math.min(100, Number(candidate.priorityScore) || 0),
  );
  const qualityScore = Math.max(
    0,
    Math.min(100, candidateQualityScore(candidate)),
  );
  return (
    tierRank * 1_000_000 +
    candidateScore * 1_000 +
    priorityScore * 10 +
    qualityScore
  );
}

function estimatedMargin(find) {
  const sale = soldTotal(find);
  if (sale === null) return Number.NEGATIVE_INFINITY;
  return sale - find.purchasePrice * (1 + DEFAULT_TAX_RATE);
}

function soldTotal(find) {
  if (find.averageSoldPrice === null || find.averageSoldPrice === undefined)
    return null;
  return find.averageSoldPrice + (find.averageSoldShipping ?? 0);
}

function parsePrice(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim();
  if (/^[0-9]+(?:\.[0-9]{1,2})?$/.test(raw)) {
    const direct = Number(raw);
    return Number.isFinite(direct) ? direct : null;
  }
  return parsePrices(raw)[0] ?? null;
}

function parsePrices(value) {
  return [
    ...String(value).matchAll(
      /(?:\$|USD\s*)\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]+(?:\.[0-9]{2})?)/gi,
    ),
  ]
    .map((match) => Number(match[1].replace(/,/g, "")))
    .filter(Number.isFinite);
}

function inferArtist(text) {
  return inferRetailArtist(text);
}

function inferTitle(text) {
  return inferRetailTitle(text);
}

function cleanProductTitle(text) {
  return cleanText(
    text
      .replace(/\bbest\s+seller\b/gi, " ")
      .replace(/\b(?:vinyl|lp|record|records|album)\b/gi, " ")
      .replace(
        /\b(?:sale|deal|clearance|limited|edition|exclusive|colored|colour|color)\b/gi,
        " ",
      ),
  );
}

function cleanText(text) {
  return decodeHtmlEntities(text).replace(/\s+/g, " ").trim();
}

function stripTags(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
}

function looksRecordRelated(text) {
  return hasVinylProductSignal(text);
}

function hasVinylProductSignal(text) {
  return /\b(?:vinyl|record|records|(?:[1-9]\s*(?:[x\u00d7-]\s*)?)?lp|(?:7|10|12)\s*(?:inch|in\.|["”']))\b/i.test(
    String(text ?? ""),
  );
}

function sourceIsVinylFocused(source) {
  return /\b(?:vinyl|records?|lps?|all-vinyl|super-sale-lps|deep-cuts)\b/i.test(
    `${source.id} ${source.name} ${source.url}`,
  );
}

function normalize(value) {
  return cleanProductTitle(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (token) =>
        token &&
        ![
          "the",
          "a",
          "an",
          "new",
          "sealed",
          "brand",
          "factory",
          "used",
        ].includes(token),
    )
    .join(" ")
    .trim();
}

function ebayResearchUrl(candidate) {
  const keywords = encodeURIComponent(researchKeywords(candidate));
  return `https://www.ebay.com/sh/research?marketplace=EBAY-US&keywords=${keywords}&dayRange=1095&categoryId=${EBAY_RESEARCH_VINYL_CATEGORY_ID}&conditionId=${EBAY_RESEARCH_NEW_CONDITION_ID}&offset=0&limit=50&sorting=-itemssold&tabName=SOLD&tz=America%2FLos_Angeles`;
}

function researchKeywords(candidate) {
  return buildSoldResearchQueryVariants(candidate)[0]?.query ?? "";
}

function researchKeywordVariants(candidate) {
  return buildSoldResearchQueryVariants(candidate).map((variant)=>variant.query);
}

function absolutize(base, href) {
  try {
    return new URL(href, base).toString();
  } catch {
    return base;
  }
}

function stableId(...parts) {
  const input = parts.join("|");
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 31 + input.charCodeAt(index)) >>> 0;
  }
  return `scan-${hash.toString(16)}`;
}

function timestampForFile(iso) {
  return iso.replace(/[:.]/g, "-");
}

function parseLimit(value, fallback) {
  if (value === undefined) return fallback;
  if (String(value).toLowerCase() === "all") return Number.POSITIVE_INFINITY;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function parsePositiveNumber(value, fallback) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function loadLocalEnv(path) {
  if (!existsSync(path)) return;

  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex <= 0) continue;
    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed
      .slice(separatorIndex + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function startsWithSameWords(value, prefix) {
  return (
    value.toLowerCase().split(/\s+/).slice(0, 4).join(" ") ===
    prefix.toLowerCase().split(/\s+/).slice(0, 4).join(" ")
  );
}

function normalizeResearchArtist(rawArtist) {
  return cleanResearchText(
    String(rawArtist)
      .replace(/[|:]+/g, " ")
      .replace(
        /\b(?:def\s+jam|official\s+store|records?|recordings|music|shop|store|sound\s+of\s+vinyl)\b/gi,
        " ",
      )
      .replace(/\b(?:unknown\s+artist|various\s+artists?)\b/gi, " "),
  );
}

function isStoreVendor(vendor) {
  if (!vendor || vendor === "Default Title") return true;
  return /\b(?:official\s+store|sound\s+of\s+vinyl|def\s+jam|records?|recordings|shop|store)\b/i.test(
    vendor,
  );
}

function normalizeResearchTitle(rawTitle) {
  const title = String(rawTitle)
    .replace(/[|:]+/g, " ")
    .replace(/\s+-\s+/g, " ")
    .replace(/\$\s*[0-9.,]+/g, " ")
    .trim();
  const firstUsefulSegment =
    title.split(
      /\s+(?:music\s+(?:on|and|from|by|performance)|was\s*\/\s*ea)\b/i,
    )[0] ?? title;
  return cleanResearchText(
    firstUsefulSegment
      .replace(/\bmusic\s+(?:on|and|from|by|performance)\b.*$/gi, " ")
      .replace(/\bmusic\s*(?:&|and)\s*performance\b.*$/gi, " ")
      .replace(/\bwas\s*\/\s*ea\b.*$/gi, " ")
      .replace(
        /\b(?:limited|deluxe|anniversary|collector'?s?|exclusive|import|indie|target|walmart|urban outfitters|uo)\s+edition\b/gi,
        " ",
      )
      .replace(
        /\b(?:limited|deluxe|anniversary|collector'?s?|exclusive|import|indie|target|walmart|urban outfitters|uo)\b/gi,
        " ",
      )
      .replace(
        /\b(?:colored|colour|color|clear|red|blue|green|yellow|pink|purple|orange|white|black|gold|silver|splatter|swirl|marbled|translucent|transparent)\s+vinyl\b/gi,
        " ",
      )
      .replace(
        /\b(?:vinyl|record|records|album|lp|2lp|3lp|4lp|ep|single)\b/gi,
        " ",
      )
      .replace(
        /\b(?:180g|180gram|180grams|heavyweight|remaster(?:ed)?|half-speed\s+master)\b/gi,
        " ",
      )
      .replace(
        /\b(?:pre[-\s]?order|sale|clearance|new|sealed|brand\s+new)\b/gi,
        " ",
      )
      .replace(/\bstaff\s+pick\b/gi, " ")
      .replace(
        /\bat\s+(?:amazon|target|walmart|urban outfitters|barnes\s*&\s*noble|deep discount)\b.*$/gi,
        " ",
      )
      .replace(/\[[^\]]*\]/g, " ")
      .replace(
        /\([^)]*(?:vinyl|lp|record|edition|exclusive|color|colour|soundtrack|remaster|sale|deal)[^)]*\)/gi,
        " ",
      )
      .replace(/[()]/g, " "),
  );
}

function cleanResearchText(value) {
  return cleanText(value)
    .replace(/[\u2013\u2014]/g, " ")
    .replace(/[–—]/g, " ")
    .replace(/[^A-Za-z0-9&'./\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function readScannerFeedback() {
  if (!process.env.ARBITRAGE_UPLOAD_TOKEN)
    return [];
  try {
    const response = await publicationRequest("/api/arbitrage/operations?action=feedback");
    if (!response.ok) throw new Error("HTTP " + response.status);
    return (await response.json()).entries ?? [];
  } catch {
    console.log(
      "Review learning unavailable for this run; no offers were suppressed.",
    );
    return [];
  }
}
