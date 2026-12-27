import { parseProductResearchRow, cleanText, roundMoney } from "./soldRow.mjs";
export { parseProductResearchRow } from "./soldRow.mjs";
import { fallbackIndex, soldSearchProfile } from "./dailySoldSearch.mjs";
import { verifiedWindowSales, verifiedResearchWindow } from "./soldResearchWindow.mjs";
import { pressingFacts, pressingConflict } from "../../src/lib/arbitrage/pressingIdentity.mjs";
import { annualListingBenchmark } from "../../src/lib/arbitrage/annualDemand.mjs";
import { retailEligibility, hasResearchableRetailIdentity } from "./retailIdentity.mjs";
import { verifiedSoldItemIdentity } from "./soldItemIdentity.mjs";
import { assessSoldCapture, currentDailyCapture, researchQueryKey } from "./soldCaptureQuality.mjs";
import { ACTIVE_EVIDENCE_FIELDS } from "./activeEvidenceCache.mjs";
import { isRecordArtworkMerchandiseTitle } from "../../src/lib/arbitrage/marketplaceProductClassification.mjs";
import { extractEditionIdentity, releaseTitleMismatch, sameDistinctiveVariant } from "../../src/lib/arbitrage/activeEbayMatching.mjs";
import {
  buildEbayProductResearchUrl,
  buildEbayPublicSoldUrl,
  buildSoldResearchQueryVariants,
  normalizeResearchArtist as normalizeCanonicalResearchArtist,
  normalizeResearchTitle as normalizeCanonicalResearchTitle,
} from "../../src/lib/arbitrage/soldResearchLinks.mjs";

const NON_RECORD_PATTERN =
  /\b(?:cd|compact\s+disc|cassette|dvd|blu[-\s]?ray|book|shirt|t-?shirt|hoodie|sweatshirt|hat|pin|patch|sticker|slipmat|turntable|speaker|stylus|cartridge|gift\s+card|coupon|digital|download|mp3|flac|bundle|lot\s+of)\b/i;
const DAMAGED_PATTERN =
  /\b(?:damaged|opened|read\s+description|see\s+description|jacket\s+damage|sleeve\s+damage|shrink\s*wrap\s+tear|warped)\b/i;
const SIGNED_PATTERN = /\b(?:signed|autograph(?:ed)?)\b/i;
const BOX_SET_PATTERN = /\b(?:box\s*set|boxset)\b/i;
const PRODUCT_RESEARCH_PAGE_LIMIT = 50;
const TOKEN_NOISE = new Set([
  "a",
  "album",
  "an",
  "and",
  "at",
  "brand",
  "clearance",
  "colored",
  "colour",
  "edition",
  "for",
  "from",
  "gram",
  "grams",
  "limited",
  "lp",
  "new",
  "of",
  "preorder",
  "record",
  "records",
  "sale",
  "sealed",
  "soundtrack",
  "ost",
  "the",
  "vinyl",
  "with",
]);
const IDENTITY_TERMS = [
  "anniversary",
  "black",
  "blue",
  "clear",
  "deluxe",
  "exclusive",
  "gold",
  "green",
  "indie",
  "orange",
  "pink",
  "purple",
  "red",
  "remaster",
  "remastered",
  "silver",
  "splatter",
  "stereo",
  "mono",
  "transparent",
  "white",
  "yellow",
];

export function buildProductResearchPlan(finds, options = {}) {
  const maxEntries = finiteOr(options.maxEntries, finds.length);
  return finds
    .filter(
      (find) =>
        retailEligibility(find).eligible &&
        hasResearchableRetailIdentity(find),
    )
    .filter(isResearchableFind)
    // Evaluation and display ranking are independent of the browser-work order.
    // Restore the source-balanced, interleaved queue after those sorts.
    .sort((left, right) =>
      (Number.isInteger(left.researchOrder) ? left.researchOrder : Number.MAX_SAFE_INTEGER) -
      (Number.isInteger(right.researchOrder) ? right.researchOrder : Number.MAX_SAFE_INTEGER))
    .map((find) => {
      const variants = researchVariantDetails(find);
      const searchProfile = soldSearchProfile(find, variants);
      return {
        ...(searchProfile ? { searchProfile } : {}),
        artist: find.artist,
        identityStatus: find.identityStatus,
        requiresIdentityConfirmation: find.identityStatus === "unresolved" || /^unknown artist$/i.test(find.artist ?? ""),
        capturedAt: find.capturedAt,
        findId: find.id,
        sourceId: find.sourceId,
        discoveryLane: find.discoveryLane,
        researchPriority: find.researchPriority,
        sourceListingTitle: find.sourceListingTitle,
        title: find.title,
        variants: variants.map((variant) => ({
          identitySignals: variant.identitySignals,
          kind: variant.kind,
          publicSoldUrl: buildPublicSoldSearchUrl(variant.query),
          query: variant.query,
          url: buildProductResearchUrl(variant.query),
        })),
      };
    })
    .filter((entry) => entry.variants.length > 0)
    .slice(0, maxEntries);
}

export function curateResearchForFind(find, rawResearch, now = new Date()) {
  const entries = researchEntries(rawResearch);
  const exactEntries = entries.filter((entry) =>
    isExactResearchEntry(find, entry),
  );
  const candidates = (exactEntries.length > 0 ? exactEntries : entries)
    .map((entry) => ({
      entry,
      exactEntry: isExactResearchEntry(find, entry),
      score: exactEntries.length > 0 ? 1 : researchEntryScore(find, entry),
    }))
    .filter(({ score }) => score >= 0.58)
    .sort((left, right) => right.score - left.score);

  if (!candidates.length) {
    return {
      matchConfidence: null,
      rows: [],
      status: "pending",
      variants: researchVariants(find),
    };
  }

  let best = null;
  for (const candidate of candidates) {
    const evidence = bestEvidenceForEntry(find, candidate.entry, now, {
      exactEntry: candidate.exactEntry,
      runId: rawResearch.runId,
    });
    if (
      !best ||
      recentEvidenceRank(evidence) > recentEvidenceRank(best) ||
      (recentEvidenceRank(evidence) === recentEvidenceRank(best) && evidence.totalSoldCount > best.totalSoldCount) ||
      (recentEvidenceRank(evidence) === recentEvidenceRank(best) && evidence.totalSoldCount === best.totalSoldCount &&
        (evidence.matchScore > best.matchScore ||
          (evidence.status === "failed" && best.status === "no_rows")))
    ) {
      best = evidence;
    }
  }

  return best;
}

function matchedSoldRows(find, run, now) {
  if (run.error || ["failed", "unavailable", "blocked"].includes(run.status) ||
      (run.recheckedPage && !assessSoldCapture(run, now).windowVerified) ||
      hasUnresolvedSeriesIdentity(find, run.rows ?? [])) return [];
  const target = run.searchFor ? find : { ...find, researchQuery: find.researchQuery || run.query,
    researchRunQuery: run.query };
  const abbreviated = !run.searchFor && find.requireFastTurn &&
    fallbackReleaseTitle(find) !== normalizeCanonicalResearchTitle(find.title);
  return (run.rows ?? []).map(parseProductResearchRow)
    .filter(row => row.totalSold > 0 && row.avgSoldPrice !== null)
    .map(row => {
      const identity = verifiedSoldItemIdentity(row, now);
      // Details from this exact item may supplement, never replace, its title.
      const matchText = identity ? row.title + " " + identity.editionText : row.title;
      const { itemIdentityEvidence, ...sale } = row;
      let matchScore = productResearchRowMatchScore(target, matchText, run.searchFor ? row.title : null);
      // An identical pressing may already be in the specific table under
      // the abbreviated title. Apply the same strict proof before widening.
      if (abbreviated && confidenceForScore(matchScore) !== "high")
        matchScore = productResearchRowMatchScore(find, matchText, row.title);
      return { ...sale, ...(identity ? { verifiedItemIdentity: identity } : {}), matchScore };
    })
    .filter(row => find.requireFastTurn ? confidenceForScore(row.matchScore) === "high" : row.matchScore >= 0.68);
}

// Use one complete table per window. Prefer the most specific search with
// compatible rows, never the largest count or price across overlapping queries.
function selectSearchRuns(find, runs, now, options) {
  const profile = options.exactEntry && options.runId && find.requireFastTurn &&
    soldSearchProfile(find, researchVariantDetails(find));
  if (!profile) return { runs: runs.filter(run => run.searchFor == null) };
  const latest = new Map();
  for (const run of runs) {
    const quality = assessSoldCapture(run, now);
    if (!quality.searchComplete || ![30,90,365].includes(quality.periodDays) || !currentDailyCapture(run, now)) continue;
    const index = run.searchFor != null ? fallbackIndex(profile, options.runId, run, quality) :
      researchQueryKey(run.query) === researchQueryKey(profile.choices[0].query) ? 0 : -1;
    if (index < 0 || (new URL(run.url).searchParams.get("marketplace") ?? "EBAY-US") !== "EBAY-US") continue;
    const key = quality.periodDays + "/" + index;
    const prior = latest.get(key);
    if (!prior || run.observedWindow.endDate > prior.run.observedWindow.endDate ||
        (run.observedWindow.endDate === prior.run.observedWindow.endDate &&
        Date.parse(run.capturedAt) > Date.parse(prior.run.capturedAt)))
      latest.set(key, { run, index, days: quality.periodDays, verified: quality.windowVerified });
  }
  const selected = new Map();
  const matches = new Map();
  const covered = new Map();
  for (const { run, days, verified } of [...latest.values()].sort((a,b) => a.index - b.index)) {
    if (verified) covered.set(days, (covered.get(days) ?? 0) + 1);
    if (matches.get(selected.get(days))?.length) continue;
    const rows = matchedSoldRows(find, run, now);
    if (!selected.has(days) || rows.length) {
      selected.set(days, run);
      matches.set(run, rows);
    }
  }
  // Recompute coverage from current observations, even on checkpoint rebuild.
  const limited = [...selected.keys()].filter(days => !matches.get(selected.get(days)).length &&
    (covered.get(days) ?? 0) < profile.choices.length);
  return { runs: [...selected.values()], matches, limited };
}

export function bestEvidenceForEntry(
  find,
  entry,
  now = new Date(),
  options = {},
) {
  const { runs, matches, limited } = selectSearchRuns(find, entry.runs, now, options);
  const variants = runs.map((run) => run.query).filter(Boolean);
  const exactEntry = options.exactEntry === true;
  let best = null;
  const verifiedPeriods = [];
  const annualBenchmarks = [];
  const annualQueries = new Set(researchVariants(find).map(researchQueryKey));
  const windowKey = (days, query) => days === 365 ? `365/${researchQueryKey(query)}` : days;
  const newestWindows = new Map();
  for (const run of runs) {
    if (run.error || ["failed", "unavailable", "blocked"].includes(run.status)) continue;
    const window = verifiedResearchWindow(run, now);
    if (!window || !Array.isArray(run.rows)) continue;
    if (!assessSoldCapture(run, now).searchComplete) continue;
    const key = windowKey(window.duration, run.query);
    const prior = newestWindows.get(key);
    if (!prior || window.end > prior.end || (window.end === prior.end && Date.parse(run.capturedAt) > Date.parse(prior.run.capturedAt))) newestWindows.set(key, { ...window, run });
  }

  for (const run of runs) {
    const metadata = verifiedResearchWindow(run, now);
    const key = windowKey(metadata?.duration, run.query);
    const planned = Boolean(run.searchFor) || annualQueries.has(researchQueryKey(run.query));
    if (find.requireFastTurn && (!metadata || !exactEntry || !planned || !currentDailyCapture(run, now) ||
        newestWindows.get(key)?.run !== run ||
        (new URL(run.url).searchParams.get("marketplace") ?? "EBAY-US") !== "EBAY-US")) continue;
    if (metadata && newestWindows.has(key) && newestWindows.get(key).run !== run) continue;
    const rows = matches?.get(run) ?? matchedSoldRows(find, run, now);

    const windowSales = exactEntry ? verifiedWindowSales(rows, run, now) : null;
    if (exactEntry && metadata?.duration === 365 && newestWindows.get(key)?.run === run &&
        planned) {
      const complete = assessSoldCapture(run, now).windowVerified &&
        (new URL(run.url).searchParams.get("marketplace") ?? "EBAY-US") === "EBAY-US" &&
        Number(now) - Date.parse(run.capturedAt) < 6 * 3600000 && (windowSales || !rows.length);
      const comparable = rows.filter(row => confidenceForScore(row.matchScore) === "high");
      annualBenchmarks.push(complete ? annualListingBenchmark(comparable, metadata.observedWindow, run.capturedAt) : null);
    }
    const datedSales = windowSales ?? (exactEntry ? datedSingleUnitSales(rows, run, now) : null);
    const aggregatePeriodDays =
      exactEntry && rows.length ? productResearchPeriodDays(run) : null;
    const totalSoldCount = rows.reduce((sum, row) => sum + row.totalSold, 0);
    const averageSoldPrice = weightedAverage(rows, "avgSoldPrice");
    const averageSoldShipping = weightedAverage(rows, "avgShipping");
    const latestSoldDate =
      rows
        .map((row) => row.dateLastSold)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null;
    const oneSellerSoldCount = rows.reduce(
      (maximum, row) => Math.max(maximum, row.totalSold),
      0,
    );
    const matchScore = rows.length
      ? (weightedAverage(rows, "matchScore") ?? 0)
      : 0;
    const evidence = {
      capturedAt: run.capturedAt ?? null,
      observedWindow: windowSales?.observedWindow ?? null,
      windowCountIsLowerBound: windowSales?.windowCountIsLowerBound === true,
      aggregatePeriodDays,
      aggregateUnitsSold: exactEntry && rows.length ? totalSoldCount : null,
      averageSoldPrice,
      averageSoldShipping,
      latestSoldDate,
      matchConfidence: confidenceForScore(matchScore),
      matchScore,
      oneSellerSoldCount,
      query: run.query ?? variants[0] ?? "",
      rows,
      sales30Days: datedSales?.sales30Days ?? null,
      sales90Days: datedSales?.sales90Days ?? null,
      sales365Days: datedSales?.sales365Days ?? null,
      status: rows.length
        ? "validated"
        : run.error || ["failed", "unavailable", "blocked"].includes(run.status)
          ? "failed"
          : run.status === "pending"
            ? "pending"
            : "no_rows",
      totalSoldCount,
      url: run.url ?? "",
      variants,
      velocityStatus: windowSales
        ? "verified_window_totals"
        : datedSales
        ? "dated_single_unit_rows"
        : "unknown_from_aggregate_rows",
    };
    if (windowSales) verifiedPeriods.push(evidence);

    if (
      !best ||
      recentEvidenceRank(evidence) > recentEvidenceRank(best) ||
      (recentEvidenceRank(evidence) === recentEvidenceRank(best) && evidence.totalSoldCount > best.totalSoldCount) ||
      (recentEvidenceRank(evidence) === recentEvidenceRank(best) && evidence.totalSoldCount === best.totalSoldCount &&
        evidence.matchScore > best.matchScore)
    ) {
      best = evidence;
    }
  }

  if (best) {
    best.annualListingBenchmark = null;
    if (annualBenchmarks.length && annualBenchmarks.length === annualQueries.size && annualBenchmarks.every(Boolean)) {
      const [cheapest] = annualBenchmarks.sort((a, b) =>
        (a.averageSoldPrice ?? Infinity) - (b.averageSoldPrice ?? Infinity) || (b.listingUnits ?? 0) - (a.listingUnits ?? 0));
      best.annualListingBenchmark = { ...cheapest,
        capturedAt: annualBenchmarks.map(row => row.capturedAt).sort()[0],
        maxListingUnits: Math.max(...annualBenchmarks.map(row => row.maxListingUnits)) };
    }
  }
  if (best && verifiedPeriods.length) {
    const windows = {};
    for (const [field, days] of [["sales30Days",30],["sales90Days",90],["sales365Days",365]]) {
      const observed = verifiedPeriods.filter(evidence => evidence[field] !== null)
        .sort((a,b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))[0];
      if (!observed) continue;
      best[field] = observed[field];
      windows[days] = { capturedAt: observed.capturedAt, ...observed.observedWindow, windowCountIsLowerBound: observed.windowCountIsLowerBound === true };
    }
    best.observedWindows = windows;
    best.windowCountIsLowerBound = Object.values(windows).some(window => window.windowCountIsLowerBound);
  }
  if (best && matches) {
    best.selectedSearches = Object.fromEntries(runs.map(run => [
      verifiedResearchWindow(run, now).duration, { query: run.query, capturedAt: run.capturedAt },
    ]));
  }
  if (best && limited?.length) {
    best.limitedSearchWindows = limited;
    if (limited.includes(365)) best.annualListingBenchmark = null;
    if (best.status === "no_rows") best.totalSoldCount = best.oneSellerSoldCount = null;
  }
  return (
    best ?? {
      aggregatePeriodDays: null,
      aggregateUnitsSold: null,
      averageSoldPrice: null,
      averageSoldShipping: null,
      latestSoldDate: null,
      matchConfidence: null,
      matchScore: 0,
      oneSellerSoldCount: 0,
      query: variants[0] ?? "",
      rows: [],
      sales30Days: null,
      sales90Days: null,
      sales365Days: null,
      status: "pending",
      totalSoldCount: 0,
      url: entry.runs[0]?.url ?? "",
      variants,
      velocityStatus: "unknown_from_aggregate_rows",
    }
  );
}

/** Recheck the saved rows; old prices and quantities describe the old edition. */
export function resetPressingSoldEvidence(find) {
  return { ...find, averageSoldPrice: null, averageSoldShipping: null, totalSoldCount: null,
    conservativeResalePrice: null, ebayResearchRows: [], productResearchRows: [],
    soldEvidence: { source: "retail_identity_changed", status: "pending", condition: "new_sealed", matchConfidence: "unknown" } };
}

/** Active counts and quotes describe the old edition until an exact recheck. */
export function resetPressingActiveEvidence(find) {
  const reset = { ...find };
  for (const field of [...ACTIVE_EVIDENCE_FIELDS, "ebayActiveSearchError"]) delete reset[field];
  return reset;
}

// A query can drop any subtitle for discovery. A sale may omit only a
// redundant artist credit or a disc-count suffix proven by the source.
function fallbackReleaseTitle(find) {
  const title = normalizeCanonicalResearchTitle(withoutLeadingArtist(find.title, find.artist) || find.title);
  const credit = title.match(/^(.+?)\s+an album by (.+)$/i);
  if (credit && researchQueryKey(credit[2]) === researchQueryKey(find.artist)) return credit[1];
  if (/\bdouble\s+vinyl\b/i.test(find.sourceListingTitle)) return title.replace(/\s+double$/i, "");
  return title;
}

function namesRelease(find, listing) {
  const words = value => String(value).normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .match(/[\p{L}\p{N}]+/gu)?.filter(word => word !== "and") ?? [];
  const artist = words(find.artist);
  const title = words(find.title);
  const actual = words(listing);
  return artist.length && title.length && containsContiguousTokens(actual, artist) &&
    containsContiguousTokens(actual, title);
}

export function productResearchRowMatchScore(find, rowTitleValue, fallbackListing = null) {
  const rowTitle = cleanText(rowTitleValue);
  const originalTitle = find.title;
  if (fallbackListing !== null) {
    find = { ...find, title: fallbackReleaseTitle(find), sourceListingTitle: find.sourceListingTitle || find.title };
    if (!namesRelease(find, fallbackListing)) return 0;
  }
  // Quantity of discs in one album is legitimate. A LOT or a list of albums
  // is not an exact single-release comparable, even when title tokens match.
  if (/\b(?:lps?|vinyl|records?|albums?)\s+lot\b|\blot\s+(?:\d+|of)\b/i.test(rowTitle)) return 0;
  if (/\b[2-9]\s*lps?\s+vinyl\s*[,;:]/i.test(rowTitle) &&
      (rowTitle.match(/[,;]/g)?.length ?? 0) >= 2) return 0;
  if (releaseTitleMismatch(find.artist, find.title, rowTitle)) return 0;
  if (
    !rowTitle ||
    NON_RECORD_PATTERN.test(rowTitle) ||
    isRecordArtworkMerchandiseTitle(rowTitle, { artist: find.artist, title: normalizeCanonicalResearchTitle(find.title ?? "") }) ||
    DAMAGED_PATTERN.test(rowTitle)
  )
    return 0;

  const originalCandidateText = cleanText(
    `${find.artist ?? ""} ${originalTitle ?? ""} ${find.sourceListingTitle ?? ""} ${find.shopifyVariantTitle || find.variantTitle || ""} ${find.retailEditionText ?? ""}`,
  );
  const formatText = value => fallbackListing === null ? value : value.replace(/\bdouble\s+vinyl\b/gi, "2LP");
  if (hasIncompatibleRecordFormat(formatText(originalCandidateText), formatText(rowTitle))) return 0;
  if (hasUnconfirmedPressing(originalCandidateText, rowTitle)) return 0;
  const releaseName = `${find.artist ?? ""} ${normalizeCanonicalResearchTitle(find.title ?? "")}`;
  const candidateEdition = extractEditionIdentity(
    formatText(`${find.sourceListingTitle || releaseName} ${find.shopifyVariantTitle || find.variantTitle || ""} ${find.retailEditionText ?? ""}`), releaseName,
  );
  const rowEdition = extractEditionIdentity(formatText(rowTitle), releaseName);
  const expected = pressingFacts(originalCandidateText, find.barcode);
  const actual = pressingFacts(rowTitle);
  if (pressingConflict(expected, actual, sameDistinctiveVariant(candidateEdition, rowEdition))) return 0;
  const sameCode = expected.codes.length === 1 && expected.codes[0] === actual.codes[0];
  if (fallbackListing !== null) {
    if (!sameCode && !sameDistinctiveVariant(candidateEdition, rowEdition)) return 0;
    if (candidateEdition.signals.some(signal => !rowEdition.signals.includes(signal)) ||
        rowEdition.signals.some(signal => !candidateEdition.signals.includes(signal))) return 0;
    if (!sameCode && /\bexclusive\b/i.test(originalCandidateText) !== /\bexclusive\b/i.test(rowTitle)) return 0;
  }
  if (candidateEdition.retailerExclusive !== rowEdition.retailerExclusive &&
      !(sameCode && candidateEdition.retailerExclusive && !rowEdition.retailerExclusive)) return 0;
  if (find.requireFastTurn && candidateEdition.format !== rowEdition.format &&
      ![candidateEdition.format, rowEdition.format].every(format => !format || format === "1lp")) return 0;
  if (find.retailEditionText && !candidateEdition.colors.length && !candidateEdition.signals.length) return 0;
  const candidateColors = candidateEdition.colors.filter((color) => color !== "black");
  const rowColors = rowEdition.colors.filter((color) => color !== "black");
  if (!rowColors.length && /\bcolou?red\s+vinyl\b/i.test(rowTitle)) return 0;
  if (candidateColors.some((color) => !rowColors.includes(color)) ||
    rowColors.some((color) => !candidateColors.includes(color))) return 0;
  const pressingSignals = new Set(["signed", "splatter", "swirl", "marbled", "etched", "glow-in-the-dark", "picture-disc", "box-set", "deluxe", "translucent"]);
  if (sameDistinctiveVariant(candidateEdition, rowEdition)) pressingSignals.delete("deluxe");
  if (candidateEdition.signals.some((signal) => pressingSignals.has(signal) && !rowEdition.signals.includes(signal)) ||
    rowEdition.signals.some((signal) => pressingSignals.has(signal) && !candidateEdition.signals.includes(signal))) return 0;

  const candidateText = cleanText(
    `${originalCandidateText} ${find.researchQuery ?? ""} ${find.researchRunQuery ?? ""}`,
  );
  const artistTokens = usefulTokens(meaningfulArtist(find.artist));
  const originalTitleTokens = usefulTokens(
    normalizeCanonicalResearchTitle(find.title || preferredResearchTitle(find)),
  );
  const rowTokenList = usefulTokens(rowTitle);
  const rowTokens = new Set(rowTokenList);
  // These titles survive the explicit title-position check above, though
  // ordinary tokenization drops format words and single digits.
  const literal = normalizeCanonicalResearchTitle(find.title ?? "").toLowerCase().trim();
  if (!originalTitleTokens.length && /^(?:records?|vinyl|new|\d)$/.test(literal) && artistTokens.length) {
    if (overlapRatio(artistTokens, rowTokens) !== 1 || !/\b(?:vinyl|lp|record)\b/i.test(rowTitle)) return 0;
    originalTitleTokens.push(literal);
    rowTokens.add(literal);
  }
  const titleTokens = originalTitleTokens.length ? originalTitleTokens : usefulTokens(find.researchQuery || find.researchRunQuery);
  if (titleTokens.length === 0) return 0;

  const titleCoverage = overlapRatio(titleTokens, rowTokens);
  const artistCoverage = artistTokens.length
    ? overlapRatio(artistTokens, rowTokens)
    : 1;
  const requiredTitleCoverage =
    titleTokens.length <= 2 ? 1 : titleTokens.length <= 4 ? 0.67 : 0.55;
  if (titleCoverage < requiredTitleCoverage) return 0;
  if (
    titleTokens.length === 2 &&
    !containsContiguousTokens(rowTokenList, titleTokens)
  )
    return 0;
  if (artistTokens.length && artistCoverage === 0 && titleTokens.length < 5)
    return 0;

  const candidateIdentity = identityTerms(candidateText, find);
  const rowIdentity = new Set(identityTerms(rowTitle, find));
  // A generic edition cannot inherit the resale price of an unconfirmed premium pressing.
  const unconfirmedEdition = [...rowIdentity].some(
    (term) =>
      !["black", "stereo", "remaster", "remastered"].includes(term) &&
      !candidateIdentity.includes(term),
  );
  if (unconfirmedEdition) return Math.min(0.66, titleCoverage);
  const identityConflict =
    candidateIdentity.length > 0 &&
    rowIdentity.size > 0 &&
    candidateIdentity.every((term) => !rowIdentity.has(term)) &&
    /\b(?:exclusive|deluxe|anniversary|mono|stereo|remaster|splatter|transparent|clear|red|blue|green|pink|yellow|white|black)\b/i.test(
      candidateText,
    );
  if (identityConflict) return 0;
  if (!SIGNED_PATTERN.test(candidateText) && SIGNED_PATTERN.test(rowTitle))
    return Math.min(0.66, titleCoverage);

  const formatBonus = /\b(?:vinyl|lp|record)\b/i.test(rowTitle) ? 0.06 : 0;
  const identityBonus = candidateIdentity.some((term) => rowIdentity.has(term))
    ? 0.06
    : 0;
  return Math.min(
    1,
    titleCoverage * 0.68 + artistCoverage * 0.2 + formatBonus + identityBonus,
  );
}

export function researchVariants(find) {
  return researchVariantDetails(find).map((variant) => variant.query);
}

export function researchCheckpointComplete(planEntry, entry, now = new Date(), firstWindowDays = 90, runId) {
  const successful = new Set(
    (entry?.runs ?? [])
      .filter((run) => {
        const quality = assessSoldCapture(run, now);
        if (run.searchFor != null && (firstWindowDays !== 365 || entry.findId !== planEntry.findId ||
            fallbackIndex(planEntry.searchProfile, runId, run, quality) < 1)) return false;
        return quality.searchComplete && quality.periodDays === firstWindowDays &&
          (firstWindowDays !== 365 || currentDailyCapture(run, now));
      })
      .map((run) => researchQueryKey(run.searchFor ? planEntry.variants[0].query : run.query)),
  );
  return (
    planEntry.variants.length > 0 &&
    planEntry.variants.every((variant) =>
      successful.has(researchQueryKey(variant.query)),
    )
  );
}

export function buildProductResearchUrl(query) {
  return buildEbayProductResearchUrl(query);
}

export function buildPublicSoldSearchUrl(query) {
  return buildEbayPublicSoldUrl(query);
}

function researchVariantDetails(find) {
  return buildSoldResearchQueryVariants({
    artist: meaningfulArtist(find.artist),
    barcode: find.barcode,
    ebayActiveEditionIdentity: find.ebayActiveEditionIdentity,
    sourceListingTitle: find.sourceListingTitle,
    title: preferredResearchTitle(find),
  }).filter((variant) => variant.query.length >= 3);
}

function researchEntries(rawResearch) {
  if (Array.isArray(rawResearch?.entries)) {
    return rawResearch.entries.map((entry) => ({
      findId: entry.findId ?? null,
      key: entry.key ?? entry.findId ?? "",
      runs: entry.runs ?? entry.variants ?? [],
      title: entry.title ?? "",
    }));
  }

  return Object.entries(rawResearch ?? {}).map(([key, runs]) => ({
    findId: null,
    key,
    runs: Array.isArray(runs) ? runs : [],
    title: "",
  }));
}

function researchEntryScore(find, entry) {
  if (isExactResearchEntry(find, entry)) return 1;
  // Saved research can be reused across retail variants of the same album,
  // never merely because another album shares the artist's name.
  const key = (value) => cleanText(value).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
  const targetQueries = new Set(researchVariants(find).map(key));
  return [entry.key, ...entry.runs.map((run) => run.query)]
    .some((query) => targetQueries.has(key(query))) ? 1 : 0;
}

function isExactResearchEntry(find, entry) {
  return Boolean(
    find?.id && (entry.findId === find.id || entry.key === find.id),
  );
}

function isResearchableFind(find) {
  return (
    find &&
    find.opportunityType !== "sitewide_sale" &&
    Number(find.purchasePrice) > 0 &&
    cleanQuery(
      `${meaningfulArtist(find.artist)} ${normalizeResearchTitle(find.title || find.sourceListingTitle || "")}`,
    ).length >= 3
  );
}

function normalizeResearchTitle(value) {
  return cleanText(value)
    .replace(/\$\s*[0-9.,]+/g, " ")
    .replace(/\bfree\s+shipping\b.*$/gi, " ")
    .replace(
      /\bat\s+(?:amazon|target|walmart|urban\s+outfitters|barnes\s*&\s*noble|deep\s+discount)\b.*$/gi,
      " ",
    )
    .replace(
      /\b(?:music\s+(?:on|and|from|by|performance)|was\s*\/\s*ea)\b.*$/gi,
      " ",
    )
    .replace(
      /\b(?:pre[-\s]?order|sale|clearance|new|sealed|brand\s+new|staff\s+pick)\b/gi,
      " ",
    )
    .replace(
      /\b(?:vinyl|record|records|album|[1-9]?\s*[-x]?\s*lps?|ep|single)\b/gi,
      " ",
    )
    .replace(/\b(?:180g|180\s*grams?|180grams|heavyweight)\b/gi, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[()]/g, " ");
}

function preferredResearchTitle(find) {
  const title = cleanText(find?.title);
  return normalizeCanonicalResearchTitle(title) ? title : cleanText(find?.sourceListingTitle);
}

function meaningfulArtist(value) {
  const artist = normalizeCanonicalResearchArtist(value);
  if (/^(?:unknown\s+artist|various\s+artists?)$/i.test(artist)) return "";
  if (uniqueTokens(artist).length > 6) return "";
  if (/\b(?:album|motion\s+picture|soundtrack|vinyl|lp)\b/i.test(artist))
    return "";
  return artist;
}

function usefulTokens(value) {
  return cleanText(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !TOKEN_NOISE.has(token));
}

function uniqueTokens(value) {
  return [...new Set(usefulTokens(value))];
}

function containsContiguousTokens(haystack, needle) {
  if (!needle.length || needle.length > haystack.length) return false;
  for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    if (needle.every((token, offset) => haystack[index + offset] === token))
      return true;
  }
  return false;
}

function withoutLeadingArtist(value, artist) {
  const title = cleanText(value);
  if (!artist) return title;
  const normalizedTitle = cleanText(title).toLowerCase();
  const normalizedArtist = cleanText(artist).toLowerCase();
  if (!normalizedTitle.startsWith(normalizedArtist) ||
      !/^\s*[:–—-]\s*/.test(title.slice(artist.length))) return title;
  return title.slice(artist.length).replace(/^[\s:–—-]+/, "");
}

function identityTerms(value, find = {}) {
  let text = cleanText(value).toLowerCase().replace(/\bblue\s+note\b/g, " ")
    .replace(/\b(?:anniv|anni|ann)\b/g, "anniversary");
  for (const releasePart of [find.artist, normalizeCanonicalResearchTitle(find.title || "")]) {
    const tokens = String(releasePart || "").toLowerCase().match(/[a-z0-9]+/g) || [];
    if (tokens.length) text = text.replace(new RegExp(`\\b${tokens.join("[^a-z0-9]+") }\\b`, "gi"), " ");
  }
  return IDENTITY_TERMS.filter((term) =>
    new RegExp(`\\b${term}\\b`, "i").test(text),
  );
}

function hasIncompatibleRecordFormat(candidateText, rowTitle) {
  const candidateIsBoxSet = BOX_SET_PATTERN.test(candidateText);
  const rowIsBoxSet = BOX_SET_PATTERN.test(rowTitle);
  if (!candidateIsBoxSet && rowIsBoxSet) return true;

  const candidateLpCount = explicitLpCount(candidateText);
  const rowLpCount = explicitLpCount(rowTitle);
  const candidateLooksLikeOrdinaryLp =
    candidateLpCount === null &&
    /\b(?:vinyl\s+)?lp\b/i.test(candidateText) &&
    !candidateIsBoxSet;

  if (candidateLooksLikeOrdinaryLp && rowLpCount !== null && rowLpCount > 1)
    return true;
  if (candidateLpCount > 1 && rowLpCount === null) return true;
  return (
    candidateLpCount !== null &&
    rowLpCount !== null &&
    candidateLpCount !== rowLpCount
  );
}

function explicitLpCount(value) {
  const text = cleanText(value);
  const numeric = text.match(/\b([1-9])\s*(?:x|-)?\s*lp\b|\b([1-9])lp\b|\b([1-9])\s*[x×]\s*(?:vinyl\s+)?(?:records?|lps?)\b/i);
  if (numeric) return Number(numeric[1] ?? numeric[2] ?? numeric[3]);
  if (/\bdouble\s+lp\b/i.test(text)) return 2;
  if (/\btriple\s+lp\b/i.test(text)) return 3;
  return null;
}

function recentEvidenceRank(evidence) {
  return evidence?.sales90Days !== null && evidence?.sales90Days !== undefined &&
    ["dated_single_unit_rows", "verified_window_totals"].includes(evidence?.velocityStatus) ? 1 : 0;
}

function hasUnconfirmedPressing(candidate, row) {
  const markers = [
    /\bmusic\s+matters\b/i, /\banalogue\s+productions\b/i,
    /\b(?:mofi|mobile\s+fidelity)\b/i, /\b(?:promo|promotional)\b/i,
    /\b(?:japan|japanese|obi|hmv)\b/i, /\blenticular\b/i,
    /\b(?:orig(?:inal)?|first|1st)\s+press(?:ing)?\b/i, /\btest\s+press(?:ing)?\b/i,
    /\bpicture\s+(?:disc|vinyl)\b/i, /\bclub\s+press(?:ing)?\b/i,
    /\b(?:tone\s+poet)\b/i,
    /\bclassic\s+records\b/i, /\bhalf[-\s]?speed\b/i,
    /\bbonus\s+tracks?\b/i,
    /\b(?:anniversary|anniv|anni|\d+(?:th|rd|st|nd)?\s+ann)\b/i,
  ];
  if (markers.some((marker) => marker.test(row) && !marker.test(candidate))) return true;
  const oldPressYear = row.match(/\b(?:19[5-9]\d)\b/g) ?? [];
  if (oldPressYear.some((year) => !candidate.includes(year)) && !/\b(?:reissue|repress|remaster(?:ed)?)\b/i.test(row)) return true;
  const candidateSeries = pressingSeries(candidate);
  const rowSeries = pressingSeries(row);
  return Boolean((candidateSeries || rowSeries) && candidateSeries !== rowSeries);
}

function pressingSeries(text) {
  const series = [
    ["blue-note-essential", /\bblue\s+note\s+essentials?\b/i],
    ["blue-note-classic", /\bblue\s+note\s+classic\b/i],
    ["tone-poet", /\btone\s+poet\b/i],
    ["classic-records", /\bclassic\s+records\b/i],
    ["music-matters", /\bmusic\s+matters\b/i],
    ["analogue-productions", /\banalogue\s+productions\b/i],
    ["mobile-fidelity", /\b(?:mofi|mobile\s+fidelity)\b/i],
    ["verve-vault", /\bverve\s+vault\b/i],
  ];
  return series.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

function hasUnresolvedSeriesIdentity(find, rawRows) {
  const candidate = `${find.artist ?? ""} ${find.title ?? ""} ${find.sourceListingTitle ?? ""} ${find.shopifyVariantTitle || find.variantTitle || ""}`;
  const release = `${find.artist ?? ""} ${normalizeCanonicalResearchTitle(find.title ?? "")}`;
  const editionText = `${find.sourceListingTitle || release} ${find.shopifyVariantTitle || find.variantTitle || ""}`;
  if (pressingSeries(candidate) || extractEditionIdentity(editionText, release).colors.some((color) => color !== "black")) return false;
  const albumTokens = usefulTokens(normalizeCanonicalResearchTitle(find.title ?? ""));
  const artistTokens = usefulTokens(find.artist ?? "");
  if (!albumTokens.length || !artistTokens.length) return false;
  const series = new Set(rawRows.map(parseProductResearchRow).filter((row) => {
    const tokens = new Set(usefulTokens(row.title));
    return overlapRatio(albumTokens, tokens) === 1 && overlapRatio(artistTokens, tokens) >= .5;
  }).map((row) => pressingSeries(row.title)).filter(Boolean));
  // Different named series in the observed album results leave a generic
  // retail offer unresolved; these purchases remain album-level demand.
  return series.size > 1;
}

function datedSingleUnitSales(rows, run, now) {
  if (!rows.length || !validDate(now)) return null;
  const captured = Date.parse(run.capturedAt);
  if (run.observedWindow || run.complete !== true || run.condition !== "New" ||
    run.category !== "Vinyl Records" || !Number.isFinite(captured) ||
    captured > Number(now) + 300000 || Number(now) - captured > 7 * 86400000) return null;
  try {
    const url = new URL(run.url);
    if (url.protocol !== "https:" || url.hostname !== "www.ebay.com" || url.pathname !== "/sh/research" ||
      url.searchParams.get("categoryId") !== "176985" || url.searchParams.get("conditionId") !== "1000" ||
      url.searchParams.get("tabName") !== "SOLD") return null;
  } catch { return null; }
  const periodDays = productResearchPeriodDays(run);
  if (!periodDays) return null;
  const runRows = Array.isArray(run?.rows) ? run.rows : [];
  const pageLimit = productResearchPageLimit(run?.url);
  if (runRows.length >= pageLimit) return null;
  if (
    rows.some(
      (row) =>
        row.totalSold !== 1 ||
        !row.dateLastSold ||
        !Number.isFinite(Date.parse(row.dateLastSold)) || Date.parse(row.dateLastSold) > captured ||
        !productResearchListingIdentity(row.itemUrl),
    )
  ) {
    return null;
  }

  const identities = rows.map((row) =>
    productResearchListingIdentity(row.itemUrl),
  );
  if (new Set(identities).size !== identities.length) return null;
  const asOf = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const ages = rows.map((row) => {
    const soldAt = Date.parse(`${row.dateLastSold}T00:00:00Z`);
    return Math.floor((asOf - soldAt) / 86_400_000);
  });
  if (ages.some((age) => !Number.isFinite(age) || age < 0)) return null;

  return {
    sales30Days:
      periodDays >= 30 ? ages.filter((age) => age <= 30).length : null,
    sales90Days:
      periodDays >= 90 ? ages.filter((age) => age <= 90).length : null,
    sales365Days:
      periodDays >= 365 ? ages.filter((age) => age <= 365).length : null,
  };
}

function productResearchPageLimit(value) {
  try {
    const parsed = Number(new URL(value).searchParams.get("limit"));
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : PRODUCT_RESEARCH_PAGE_LIMIT;
  } catch {
    return PRODUCT_RESEARCH_PAGE_LIMIT;
  }
}

function productResearchPeriodDays(run) {
  const direct = Number(run?.periodDays);
  if (Number.isFinite(direct) && direct > 0) return direct;
  try {
    const params = new URL(run?.url).searchParams;
    const period =
      (Number(params.get("endDate")) - Number(params.get("startDate"))) /
      86400000;
    return Number.isFinite(period) && period > 0 ? Math.round(period) : null;
  } catch {
    return null;
  }
}

function productResearchListingIdentity(value) {
  try {
    const url = new URL(cleanText(value));
    if (url.protocol !== "https:" || !["ebay.com", "www.ebay.com"].includes(url.hostname)) return "";
    return url.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{9,15})\/?$/)?.[1] ?? "";
  } catch { return ""; }
}

function validDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function overlapRatio(tokens, tokenSet) {
  if (!tokens.length) return 0;
  return tokens.filter((token) => tokenSet.has(token)).length / tokens.length;
}

function weightedAverage(rows, field) {
  const usable = rows.filter((row) => Number.isFinite(row[field]));
  const weight = usable.reduce((sum, row) => sum + row.totalSold, 0);
  if (!weight) return null;
  return roundMoney(
    usable.reduce((sum, row) => sum + row[field] * row.totalSold, 0) / weight,
  );
}

function confidenceForScore(score) {
  if (score >= 0.88) return "high";
  if (score >= 0.76) return "medium";
  if (score > 0) return "low";
  return null;
}

function cleanQuery(value) {
  return cleanText(value)
    .replace(/[\u2013\u2014]|[â€“â€”]/g, " ")
    .replace(/[^A-Za-z0-9&'./\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function finiteOr(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
