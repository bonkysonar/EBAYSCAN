import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import {
  activeSearchKey,
  buildActiveSearchProfile,
  isExcludedEbayActiveListing,
  matchActiveListing,
  extractEditionIdentity,
} from "../src/lib/arbitrage/activeEbayMatching.mjs";
import { getEbayApplicationToken } from "./lib/ebayPurchaseDiscovery.mjs";
import { mergeActiveEvidenceCache, reuseActiveEvidence } from "./lib/activeEvidenceCache.mjs";
import { beginResearchWrite } from "./lib/retailResearchSession.mjs";

const WORKSPACE = process.cwd();
const FINDS_DIR = join(WORKSPACE, "exports", "arbitrage-finds");
const EBAY_VINYL_CATEGORY_ID = "176985";
const EBAY_MARKETPLACE_ID = "EBAY_US";
const SEARCH_PAGE_LIMIT = 100;
const DEFAULT_MAX_SEARCH_PAGES = 100;
const DEFAULT_CONCURRENCY = 1;
const DEFAULT_MAX_QUERIES = Number.POSITIVE_INFINITY;
const ACTIVE_REFRESH_MS = 24 * 60 * 60 * 1000;
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
export const ACTIVE_MATCHING_VERSION = 10;

const args = new Map(
  process.argv
    .slice(2)
    .map((arg) => {
      const [key, value = "true"] = arg.replace(/^--/, "").split("=");
      return [key, value];
    }),
);

const maxQueries = args.has("max") ? Number(args.get("max")) : DEFAULT_MAX_QUERIES;
const concurrency = args.has("concurrency") ? Math.max(1, Number(args.get("concurrency"))) : DEFAULT_CONCURRENCY;
const maxSearchPages = args.has("pages") ? Math.max(1, Number(args.get("pages"))) : DEFAULT_MAX_SEARCH_PAGES;
const includeCompleted = args.has("all");
const env = readLocalEnv();
let token = "";
let haltedByRateLimit = false;
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) await main();

async function main() {
  beginResearchWrite();
  const latestPath = args.get("file") ? join(WORKSPACE, args.get("file")) : latestFindsPath();
  const payload = JSON.parse(readFileSync(latestPath, "utf8"));
  const researchFinds = payload.researchCandidates ?? payload.finds;
  const cachePath = args.has("cache") ? resolve(args.get("cache")) : process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, "RecordScanner", "marketplace-cache", "active-evidence.json")
    : join(FINDS_DIR, "active-evidence-cache.json");
  const cacheOptions = { matchingVersion: ACTIVE_MATCHING_VERSION, destinationKey: activeDestinationKey() };
  const readCache = () => {
    if (!existsSync(cachePath)) return [];
    const saved = JSON.parse(readFileSync(cachePath, "utf8"));
    if (saved.version !== 1 || !Array.isArray(saved.records)) throw new Error("Unsupported active evidence cache");
    return saved.records;
  };
  let reuseFinds = [];
  if (args.has("reuse")) {
    const source = JSON.parse(readFileSync(resolve(args.get("reuse")), "utf8"));
    reuseFinds = source.researchCandidates ?? source.finds;
    if (!Array.isArray(reuseFinds)) throw new Error("--reuse must identify an existing scan artifact");
  }
  let cacheRecords = mergeActiveEvidenceCache(readCache(), [...researchFinds, ...reuseFinds], cacheOptions);
  const reusedOffers = includeCompleted ? 0 : reuseActiveEvidence(researchFinds, cacheRecords, cacheOptions);
  if (!includeCompleted && researchFinds !== payload.finds) reuseActiveEvidence(payload.finds, cacheRecords, cacheOptions);
  const persistCache = () => {
    cacheRecords = mergeActiveEvidenceCache([...readCache(), ...cacheRecords], researchFinds, cacheOptions);
    mkdirSync(dirname(cachePath), { recursive: true });
    const temporary = `${cachePath}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify({ version: 1, records: cacheRecords }));
    renameSync(temporary, cachePath);
  };
  // Save reused observations before any network call. A provider limit must not
  // discard valid evidence collected earlier by another scan or worktree.
  writeFileSync(latestPath, JSON.stringify(payload, null, 2));
  persistCache();
  let candidates = researchFinds;
  if (args.has("eligiblePlan")) {
    const plan = JSON.parse(readFileSync(resolve(args.get("eligiblePlan")), "utf8"));
    if (plan.runId !== payload.runId || !Array.isArray(plan.completed)) throw new Error("Active checks require this draft's completed research plan");
    const eligible = new Set(plan.completed.filter(task => task.periodDays === 90).flatMap(task => task.findIds));
    candidates = researchFinds.filter(find => eligible.has(find.id));
  }
  const queue = buildQueue(candidates).slice(0, maxQueries);
  const startedAt = new Date().toISOString();
  let completed = 0;
  let withLowest = 0;
  let withoutResults = 0;
  let failed = 0;
  const failedOffers = [];
  let providerFailure = false;

  console.log(
    JSON.stringify({
      file: latestPath,
      rows: researchFinds.length,
      uniqueQueries: queue.length,
      reusedOffers,
      concurrency,
      maxSearchPages,
      pageLimit: SEARCH_PAGE_LIMIT,
      startedAt,
    }),
  );

  if (args.has("cacheOnly") || !queue.length) {
    console.log(JSON.stringify({ completed: 0, reusedOffers, remaining: queue.length, cacheOnly: args.has("cacheOnly"), file: latestPath }));
    return;
  }
  const endpointRoot = env.EBAY_ENV === "sandbox" ? "https://api.sandbox.ebay.com" : "https://api.ebay.com";
  const tokenResult = await getEbayApplicationToken({ endpointRoot, env, fetchImpl: fetch });
  if (!tokenResult.available) throw new Error(tokenResult.reason);
  token = tokenResult.token;

  await runPool(queue, concurrency, async (entry) => {
    const result = await enrichActiveEntry(entry);
    if (haltedByRateLimit && result.status !== "failed") return;
    applyResult(researchFinds, entry.key, result);
    if (researchFinds !== payload.finds) applyResult(payload.finds, entry.key, result);
    completed += 1;
    if (result.status === "available") withLowest += 1;
    if (result.status === "no_results") withoutResults += 1;
    if (result.status === "failed") {
      failed += 1;
      const matches = candidates.filter(find => activeSearchKey(find) === entry.key);
      if (matches.length === 1) failedOffers.push(matches[0].id);
      if (/\b(401|403|429|5\d\d)\b|authenticat|forbidden|quota|rate limit/i.test(result.error ?? "")) providerFailure = true;
    }

    if (completed % 10 === 0 || completed === queue.length) {
      writeFileSync(latestPath, JSON.stringify(payload, null, 2));
      persistCache();
      console.log(
        JSON.stringify({
          completed,
          failed,
          remaining: queue.length - completed,
          withLowest,
          withoutResults,
        }),
      );
    }
  });

  writeFileSync(latestPath, JSON.stringify(payload, null, 2));
  persistCache();
  console.log(
    JSON.stringify({
      completed,
      failed,
      remaining: queue.length - completed,
      failedOffers, providerFailure: providerFailure || haltedByRateLimit,
      file: latestPath,
      finishedAt: new Date().toISOString(),
      startedAt,
      withLowest,
      withoutResults,
    }),
  );
}

function latestFindsPath() {
  const latest = readdirSync(FINDS_DIR)
    .filter((name) => name.endsWith(".json"))
    .map((name) => ({ name, mtime: statSync(join(FINDS_DIR, name)).mtimeMs }))
    .sort((left, right) => right.mtime - left.mtime)[0];
  if (!latest) throw new Error(`No arbitrage JSON files found in ${FINDS_DIR}`);
  return join(FINDS_DIR, latest.name);
}

function readLocalEnv() {
  const envPath = join(WORKSPACE, ".env.local");
  const parsed = {};
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (match) parsed[match[1].trim()] = match[2].trim();
    }
  }

  return {
    EBAY_APPLICATION_ACCESS_TOKEN:
      process.env.EBAY_APPLICATION_ACCESS_TOKEN ?? parsed.EBAY_APPLICATION_ACCESS_TOKEN,
    EBAY_APP_ACCESS_TOKEN: process.env.EBAY_APP_ACCESS_TOKEN ?? parsed.EBAY_APP_ACCESS_TOKEN,
    EBAY_BROWSE_ACCESS_TOKEN:
      process.env.EBAY_BROWSE_ACCESS_TOKEN ?? parsed.EBAY_BROWSE_ACCESS_TOKEN,
    EBAY_CLIENT_ID: process.env.EBAY_CLIENT_ID ?? parsed.EBAY_CLIENT_ID,
    EBAY_CLIENT_SECRET: process.env.EBAY_CLIENT_SECRET ?? parsed.EBAY_CLIENT_SECRET,
    EBAY_ENV: process.env.EBAY_ENV ?? parsed.EBAY_ENV ?? "production",
    EBAY_DELIVERY_POSTAL_CODE:
      process.env.EBAY_DELIVERY_POSTAL_CODE ?? parsed.EBAY_DELIVERY_POSTAL_CODE,
    EBAY_MARKETPLACE_ID: process.env.EBAY_MARKETPLACE_ID ?? parsed.EBAY_MARKETPLACE_ID ?? EBAY_MARKETPLACE_ID,
  };
}

export function activeDestinationKey(environment = env) {
  return createHash('sha256').update(JSON.stringify([
    environment.EBAY_ENV ?? 'production', environment.EBAY_MARKETPLACE_ID ?? EBAY_MARKETPLACE_ID,
    'US', String(environment.EBAY_DELIVERY_POSTAL_CODE ?? '').trim(),
  ])).digest('hex');
}

export function buildQueue(finds, now = Date.now(), environment = env) {
  const byKey = new Map();
  for (const find of finds) {
    const profile = buildActiveSearchProfile(find);
    if (!profile) continue;
    const key = profile.key;
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        needsRun: false,
        primary: profile.primary,
        profile,
        variants: profile.variants,
      });
    }
    const entry = byKey.get(key);
    if (
      includeCompleted ||
      !Number.isFinite(Date.parse(find.ebayActiveSearchUpdatedAt)) ||
      Number(now) - Date.parse(find.ebayActiveSearchUpdatedAt) > ACTIVE_REFRESH_MS ||
      Date.parse(find.ebayActiveSearchUpdatedAt) - Number(now) > 300000 ||
      find.ebayActiveMatchingVersion !== ACTIVE_MATCHING_VERSION ||
      find.ebayActiveProfileKey !== profile.key ||
      find.ebayActiveDestinationKey !== activeDestinationKey(environment) ||
      !["available", "no_results"].includes(find.ebayActiveSearchStatus) ||
      find.ebayActiveSearchComplete !== true
    ) {
      entry.needsRun = true;
    }
  }
  return [...byKey.values()].filter((entry) => entry.needsRun);
}

export async function enrichActiveEntry(entry, options = {}) {
  const listingsById = new Map();
  const matchedListingIds = new Set();
  const errors = [];
  const variantResults = [];
  let rawListingsInspected = 0;
  let excludedSourceListingCount = 0;
  let searchComplete = true;
  let shippingDestinationVerified = true;
  let successfulVariants = 0;

  for (const variant of entry.variants) {
    try {
      const result = options.searchVariant
        ? await options.searchVariant(variant, entry.profile)
        : await searchVariantPages(variant, entry.profile, options.searchOptions);
      successfulVariants += 1;
      rawListingsInspected += result.rawListingsInspected;
      excludedSourceListingCount += Number(result.excludedSourceListingCount) || 0;
      searchComplete = searchComplete && result.searchComplete;
      shippingDestinationVerified =
        shippingDestinationVerified && result.shippingDestinationVerified !== false;
      const resultMatchedIds = result.matchedListingIds?.length
        ? result.matchedListingIds
        : result.listings.map((listing) => listing.id);
      for (const id of resultMatchedIds) matchedListingIds.add(id);
      variantResults.push({
        keyword: variant,
        excludedSourceListingCount: result.excludedSourceListingCount ?? 0,
        exactMatchedListingCount:
          result.exactMatchedListingCount ?? resultMatchedIds.length,
        landedPriceListingCount: result.listings.length,
        matchedListings: result.listings.length,
        pagesFetched: result.pagesFetched,
        rawListingsInspected: result.rawListingsInspected,
        searchComplete: result.searchComplete,
        shippingDestinationVerified: result.shippingDestinationVerified === true,
      });
      for (const listing of result.listings) {
        const existing = listingsById.get(listing.id);
        if (!existing || listing.totalPrice < existing.totalPrice) listingsById.set(listing.id, listing);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isRateLimitError(message)) {
        haltedByRateLimit = true;
        return {
          error: `${message}. Stopped the batch to protect the shared eBay API quota.`,
          excludedSourceListingCount,
          rawListingsInspected,
          searchComplete: false,
          searchedVariants: entry.variants,
          status: "failed",
          variantResults,
        };
      }
      errors.push(`${variant}: ${message}`);
      searchComplete = false;
    }
  }

  if (successfulVariants === 0) {
    return {
      error: errors.join("; ") || "Active eBay search failed without a response.",
      excludedSourceListingCount,
      rawListingsInspected,
      searchComplete: false,
      searchedVariants: entry.variants,
      status: "failed",
      variantResults,
    };
  }

  const listings = [...listingsById.values()].sort((left, right) => left.totalPrice - right.totalPrice);
  const activeListingCount = matchedListingIds.size;
  const lowest = listings[0];
  const status = activeListingCount > 0 ? "available" : "no_results";
  return {
    activeListingCount,
    error: errors.length > 0 ? errors.join("; ") : undefined,
    excludedSourceListingCount,
    keyword: entry.primary,
    landedPriceCoverageComplete:
      shippingDestinationVerified && listings.length === activeListingCount,
    landedPriceListingCount: listings.length,
    listings: listings.slice(0, 10),
    lowest,
    matchConfidence: searchComplete ? "high" : "unknown",
    rawListingsInspected,
    searchComplete,
    searchedVariants: entry.variants,
    searchUrl: publicSearchUrl(entry.primary),
    shippingDestinationVerified,
    status,
    variantResults,
  };
}

export async function searchVariantPages(keyword, profile, options = {}) {
  const environment = options.env ?? env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const tokenValue = options.token ?? token;
  const pageLimit = Math.max(1, options.pageLimit ?? SEARCH_PAGE_LIMIT);
  const pageCountLimit = Math.max(1, options.maxPages ?? maxSearchPages);
  const requestTimeoutMs = positiveNumber(options.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS);
  const endpointRoot = environment.EBAY_ENV === "sandbox" ? "https://api.sandbox.ebay.com" : "https://api.ebay.com";
  const deliveryCountry = "US";
  const deliveryPostalCode = String(environment.EBAY_DELIVERY_POSTAL_CODE ?? "").trim();
  const listingsById = new Map();
  const matchedListingIds = new Set();
  let pagesFetched = 0;
  let excludedSourceListingCount = 0;
  let rawListingsInspected = 0;
  let untrustedMatchedListingCount = 0;
  let searchComplete = false;
  let detailRequests = 0;

  for (let page = 0; page < pageCountLimit; page += 1) {
    const offset = page * pageLimit;
    const url = new URL("/buy/browse/v1/item_summary/search", endpointRoot);
    url.searchParams.set("q", keyword);
    url.searchParams.set("category_ids", EBAY_VINYL_CATEGORY_ID);
    const filters = [
      "conditionIds:{1000}",
      "buyingOptions:{FIXED_PRICE}",
      `deliveryCountry:${deliveryCountry}`,
      `itemLocationCountry:${deliveryCountry}`,
    ];
    if (deliveryPostalCode) filters.splice(3, 0, `deliveryPostalCode:${deliveryPostalCode}`);
    url.searchParams.set(
      "filter",
      filters.join(","),
    );
    url.searchParams.set("limit", String(pageLimit));
    url.searchParams.set("offset", String(offset));
    url.searchParams.set("sort", "price");

    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${tokenValue}`,
      "X-EBAY-C-MARKETPLACE-ID": environment.EBAY_MARKETPLACE_ID,
    };
    if (deliveryPostalCode) {
      headers["X-EBAY-C-ENDUSERCTX"] = `contextualLocation=${encodeURIComponent(
        `country=${deliveryCountry},zip=${deliveryPostalCode}`,
      )}`;
    }
    const response = await fetchWithTimeout(fetchImpl, url, { headers }, requestTimeoutMs);
    const payloadText = await response.text();
    let payload = {};
    if (payloadText) {
      try {
        payload = JSON.parse(payloadText);
      } catch {
        if (response.ok) throw new Error("eBay Browse API returned invalid JSON.");
      }
    }
    if (!response.ok) {
      const message = payload.errors?.map((error) => error.message).join("; ") || payloadText.slice(0, 180) || response.statusText;
      throw new Error(`eBay Browse API failed (${response.status}): ${message}`);
    }

    const summaries = payload.itemSummaries ?? [];
    pagesFetched += 1;
    rawListingsInspected += summaries.length;
    for (const item of summaries) {
      if (isExcludedEbayActiveListing(item, profile)) {
        excludedSourceListingCount += 1;
        continue;
      }
      let match = matchActiveListing(item.title ?? "", profile);
      let editionDetailText = null;
      // Resolve omitted color on a few otherwise exact titles through the same
      // item's official API detail. Never repair conflicting album/edition text.
      if (!match.matched && match.reasons.length === 1 && match.reasons[0] === "edition-color-missing" &&
          /^v1\|\d+\|\d+$/.test(item.itemId ?? "") && detailRequests < 3) {
        detailRequests += 1;
        try {
          const detailResponse = await fetchWithTimeout(fetchImpl,
            new URL(`/buy/browse/v1/item/${encodeURIComponent(item.itemId)}`, endpointRoot), { headers }, requestTimeoutMs);
          if (detailResponse.ok) {
            const detail = await detailResponse.json();
            if (detail.itemId === item.itemId) {
              editionDetailText = activeEditionDetailText(detail);
              if (editionDetailText) match = matchActiveListing(`${item.title} ${editionDetailText}`, profile);
            }
          }
        } catch { /* Unresolved identity remains excluded; no price is inferred. */ }
      }
      if (!match.matched) continue;
      matchedListingIds.add(item.itemId ?? item.itemWebUrl ?? item.title);
      const listing = mapItem(item, {
        currency: "USD",
        deliveryCountry,
        deliveryPostalCode,
      });
      if (!listing) {
        untrustedMatchedListingCount += 1;
        continue;
      }
      const matchedListing = {
        ...listing,
        editionSignals: match.editionSignals,
        matchConfidence: match.confidence,
        matchScore: match.score,
        matchedVariant: keyword,
        ...(editionDetailText ? { editionDetailText, identitySource: "official_item_detail" } : {}),
      };
      const existing = listingsById.get(matchedListing.id);
      if (!existing || matchedListing.totalPrice < existing.totalPrice) listingsById.set(matchedListing.id, matchedListing);
    }

    const total = parseMoney(payload.total);
    const hasMoreByTotal = total !== null && offset + summaries.length < total;
    const hasMore = Boolean(payload.next) || hasMoreByTotal || (total === null && summaries.length === pageLimit);
    if (!hasMore) {
      searchComplete = true;
      break;
    }
  }

  return {
    excludedSourceListingCount,
    exactMatchedListingCount: matchedListingIds.size,
    listings: [...listingsById.values()].sort((left, right) => left.totalPrice - right.totalPrice),
    matchedListingIds: [...matchedListingIds],
    pagesFetched,
    rawListingsInspected,
    searchComplete,
    shippingDestinationVerified: Boolean(deliveryPostalCode),
    untrustedMatchedListingCount,
  };
}

export function activeEditionDetailText(item) {
  const aspects = (item.localizedAspects ?? []).filter(a => /^(?:color|colour)$/i.test(a.name ?? "") &&
    typeof a.value === "string" && a.value.length <= 100).map(a => `${a.value} vinyl`);
  const text = String(item.description ?? "").slice(0, 100000)
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/\s+/g, " ");
  const sentences = text.split(/[.!?]/).map(s => s.trim()).filter(s => s.length <= 300 &&
    /\bvinyl\s+pressing\b/i.test(s) && !/\b(?:not|no|original|previous|unlike|instead|other|formerly)\b/i.test(s) &&
    extractEditionIdentity(s).colors.length > 0);
  return [...new Set([...aspects, ...sentences])].join(" ") || null;
}

function mapItem(item, destination) {
  if (String(item.conditionId ?? "") !== "1000") return null;
  if (String(item.itemLocation?.country ?? "").toUpperCase() !== destination.deliveryCountry) return null;
  const price = parseMoney(item.price?.value);
  if (price === null || String(item.price?.currency ?? "").toUpperCase() !== destination.currency) return null;
  const shippingPrices = (item.shippingOptions ?? [])
    .filter((option) => {
      return (
        String(option.shippingCostType ?? "").toUpperCase() === "FIXED" &&
        String(option.shippingCost?.currency ?? "").toUpperCase() === destination.currency
      );
    })
    .map((option) => parseMoney(option.shippingCost?.value))
    .filter((value) => value !== null);
  if (shippingPrices.length === 0) return null;
  const shippingPrice = Math.min(...shippingPrices);
  return {
    condition: item.condition ?? "Unknown",
    currency: destination.currency,
    id: item.itemId ?? item.itemWebUrl ?? item.title,
    itemUrl: item.itemWebUrl,
    price,
    shippingPrice,
    title: item.title ?? "Untitled eBay listing",
    totalPrice: roundMoney(price + shippingPrice),
  };
}

function applyResult(finds, key, result) {
  const now = new Date().toISOString();
  for (const find of finds) {
    if (activeSearchKey(find) !== key) continue;
    const profile = buildActiveSearchProfile(find);
    if (!profile) continue;

    find.ebayActiveSearchStatus = result.status;
    find.ebayActiveMatchingVersion = ACTIVE_MATCHING_VERSION;
    find.ebayActiveDestinationKey = activeDestinationKey();
    find.ebayActiveProfileKey = profile.key;
    find.ebayActiveSearchUpdatedAt = now;
    find.ebayActiveSearchKeyword = result.keyword ?? result.searchedVariants?.[0] ?? profile.primary;
    find.ebayActiveSearchUrl = result.searchUrl ?? publicSearchUrl(result.keyword ?? profile.primary);
    find.ebayActiveSearchVariants = result.searchedVariants ?? (result.keyword ? [result.keyword] : undefined);
    find.activeListingCount = result.activeListingCount ?? null;
    find.activeListingCountIsExactMatch = result.searchComplete === true;
    find.activeEvidence = {
      capturedAt: now,
      exactMatchedListingCount: result.activeListingCount ?? null,
      excludedSourceListingCount: result.excludedSourceListingCount ?? 0,
      landedPriceCoverageComplete: result.landedPriceCoverageComplete === true,
      landedPriceListingCount: result.landedPriceListingCount ?? 0,
      matchConfidence: result.matchConfidence ?? "unknown",
      rawListingsInspected: result.rawListingsInspected ?? 0,
      searchComplete: result.searchComplete === true,
      shippingDestinationVerified: result.shippingDestinationVerified === true,
      status: result.status,
    };
    find.ebayActiveEditionIdentity = {
      colors: profile.edition.colors,
      format: profile.edition.format,
      key: profile.edition.key,
      retailerExclusive: profile.edition.retailerExclusive,
      signals: profile.edition.signals,
    };
    find.ebayActiveMatchConfidence = result.matchConfidence ?? "unknown";
    find.ebayActiveExcludedSourceListingCount = result.excludedSourceListingCount ?? 0;
    find.ebayActiveRawListingsInspected = result.rawListingsInspected ?? 0;
    find.ebayActiveSearchComplete = result.searchComplete === true;
    find.exactActiveListingCount = result.activeListingCount ?? null;
    find.lowestActivePrice = result.lowest?.totalPrice ?? null;
    find.lowestActivePriceDestinationVerified =
      Boolean(result.lowest) && result.shippingDestinationVerified === true;
    find.lowestActiveItemPrice = result.lowest?.price ?? null;
    find.lowestActiveShippingPrice = result.lowest?.shippingPrice ?? null;
    find.lowestActiveTitle = result.lowest?.title;
    find.lowestActiveUrl = result.lowest?.itemUrl;
    find.ebayActiveListings = result.listings ?? [];
    if (result.error) find.ebayActiveSearchError = result.error;
    else delete find.ebayActiveSearchError;
  }
}

async function runPool(items, size, worker) {
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (nextIndex < items.length && !haltedByRateLimit) {
      const item = items[nextIndex];
      nextIndex += 1;
      await worker(item);
    }
  });
  await Promise.all(workers);
}

function publicSearchUrl(keyword) {
  const url = new URL("https://www.ebay.com/sch/i.html");
  url.searchParams.set("_nkw", keyword);
  url.searchParams.set("_sacat", EBAY_VINYL_CATEGORY_ID);
  url.searchParams.set("LH_ItemCondition", "1000");
  url.searchParams.set("_sop", "15");
  return url.toString();
}

function parseMoney(value) {
  const parsed = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : null;
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function positiveNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function isRateLimitError(message) {
  return /\b429\b|too many requests|rate limit/i.test(message);
}
