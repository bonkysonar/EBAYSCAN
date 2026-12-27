import { publicHuntSource } from "./lib/retailPublicationIdentity.mjs";
import { researchSelection } from "./lib/researchExclusions.mjs";
import { createMarketplaceAlbumDemandIndex } from "./lib/marketplaceAlbumDemand.mjs";
import { beginResearchWrite } from "./lib/retailResearchSession.mjs";
import { createAlbumPriceBenchmarkIndex } from "./lib/albumPriceBenchmark.mjs";
import { revalidateCandidateLocalSold } from "./lib/localSoldEvidence.mjs";
import { browserVerifiedRetailOffer } from "./lib/browserRetailVerification.mjs";
import { refreshReviewedRetailOffer } from "./lib/reviewedRetailOffers.mjs";
import { mergeResearchSoldEvidence } from "./lib/soldResearchWindow.mjs";
import { verifyRetailOffers } from "./lib/retailOfferVerification.mjs";
import { refreshEbayPurchaseOffers } from "./lib/ebayOfferVerification.mjs";
import { retailerArtistConflict } from "./lib/retailIdentity.mjs";
import { createRetailVerificationFetcher } from "./lib/politeHttp.mjs";
import { deferredResearch, rememberResearch } from "./lib/researchMemory.mjs";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { evaluateOpportunity } from "../src/lib/arbitrage/evaluateOpportunity.mjs";
import {
  curateResearchForFind,
  buildProductResearchPlan,
  researchCheckpointComplete,
  resetPressingSoldEvidence,
  resetPressingActiveEvidence,
} from "./lib/productResearchCuration.mjs";

import {
  scannerFunnel,
  selectDecisionList,
} from "../src/lib/arbitrage/decisionList.mjs";

const [sourceArgument, rawResearchArgument, requestedDateStamp] =
  process.argv.slice(2);
beginResearchWrite();
const pendingOnly = rawResearchArgument === "--pending";
if (!sourceArgument || !rawResearchArgument) {
  throw new Error(
    "Usage: node scripts/curateRetailArbitrageRun.mjs <scan-json> <raw-research-json|--pending> [YYYY-MM-DD]",
  );
}

const workspace = process.cwd();
const sourcePath = resolve(workspace, sourceArgument);
const rawResearchPath = pendingOnly
  ? null
  : resolve(workspace, rawResearchArgument);
const payload = JSON.parse(readFileSync(sourcePath, "utf8"));
const rawResearch = pendingOnly
  ? {}
  : JSON.parse(readFileSync(rawResearchPath, "utf8"));
if (rawResearch.runId && rawResearch.runId !== payload.runId)
  throw new Error("Research checkpoint belongs to another scan.");
const scanCreatedAt = validIsoTimestamp(payload.createdAt)
  ? payload.createdAt
  : new Date().toISOString();
const curatedAt = new Date().toISOString();
const dateStamp = requestedDateStamp || scanCreatedAt.slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStamp)) {
  throw new Error(`Invalid date stamp: ${dateStamp}`);
}

const runId =
  cleanText(payload.runId) ||
  `daily-${dateStamp}-${basename(sourcePath, ".json").replace(/[^a-z0-9_-]+/gi, "-")}`;
const memoryPath = resolve(
  workspace,
  "exports",
  "arbitrage-finds",
  "research-memory.json",
);
const researchMemory = existsSync(memoryPath)
  ? JSON.parse(readFileSync(memoryPath, "utf8"))
  : {};
const browserPath = resolve(workspace, "exports/arbitrage-finds/browser-source-observations.json");
const browserCaptures = existsSync(browserPath) ? JSON.parse(readFileSync(browserPath, "utf8")) : {};
const localIndexPath = resolve(workspace, process.env.RETAIL_SOLD_INDEX_PATH || "exports/sold-history/sold-comps-index.json");
const localIndex = payload.soldHistorySync?.current !== false && payload.soldHistorySync?.status !== "invalid_index" && existsSync(localIndexPath) ? JSON.parse(readFileSync(localIndexPath, "utf8")) : null;
const marketplaceCapturesPath = resolve(workspace, "exports/arbitrage-finds/browser-product-research.json");
const marketplaceCaptures = existsSync(marketplaceCapturesPath) ? JSON.parse(readFileSync(marketplaceCapturesPath, "utf8")) : {};
const marketplaceDemand = createMarketplaceAlbumDemandIndex(marketplaceCaptures, curatedAt);
const albumBenchmarks = createAlbumPriceBenchmarkIndex(marketplaceCaptures, curatedAt);
const evidenceByFindId = {};
const selection = researchSelection(payload);
const retained = selection.included.filter(find => find.opportunityType !== "sitewide_sale");
let curatedProducts = retained.map((find) => localIndex ? revalidateCandidateLocalSold(find, localIndex, curatedAt) : find).map((find) => ({...find, albumDemand: find.albumDemand ?? marketplaceDemand.match(find), albumPriceBenchmark: albumBenchmarks.match(find) ?? find.albumPriceBenchmark})).map((find) =>
  curateFind(
    find.identitySource === "retailer_vendor" &&
      retailerArtistConflict(find.artist, find.sourceName)
      ? { ...find, artist: "Unknown Artist", identityStatus: "unresolved" }
      : find,
  ),
);
if (Number(String(payload.runManifest?.scannerVersion ?? "").split("/").at(-1)) >= 4) {
  const fetchRetail = createRetailVerificationFetcher(!!payload.profitHunt, { requestTimeoutMs: 12000 });
  curatedProducts = curatedProducts.map((find) => {
    let observed = browserVerifiedRetailOffer(find, browserCaptures, new Date(curatedAt));
    if (!observed) return find;
    if (observed.retailEditionText !== find.retailEditionText || observed.barcode !== find.barcode) {
      observed = resetPressingActiveEvidence(resetPressingSoldEvidence(observed));
      if (localIndex) observed = revalidateCandidateLocalSold(observed, localIndex, curatedAt);
    }
    return observed;
  });
  curatedProducts = curatedProducts.map(find => refreshReviewedRetailOffer(find, curatedAt));
  const purchaseRefresh = await refreshEbayPurchaseOffers(curatedProducts);
  curatedProducts = purchaseRefresh.finds;
  payload.purchaseOfferRefresh = purchaseRefresh.progress;
  const prioritized = [...curatedProducts]
    .filter((f) => f.identityStatus !== "unresolved" && f.retailVerification?.captureMethod !== "visible_browser")
    .sort((a, b) => (b.candidateScore ?? 0) - (a.candidateScore ?? 0));
  const verified = await verifyRetailOffers(
    prioritized,
    async (url) => {
      const response = await fetchRetail(url, {
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    },
    { concurrency: 2, readPage: async (url, init) => {
      const response = await fetchRetail(url, init);
      if (!response.ok) throw new Error("HTTP " + response.status);
      return {html:await response.text(),url:response.url};
    } },
  );
  const byId = new Map(verified.map((find) => [find.id, find]));
  curatedProducts = curatedProducts.map((find) => {
    let confirmed = byId.get(find.id) ?? find;
    if (confirmed.retailEditionText !== find.retailEditionText || confirmed.barcode !== find.barcode) {
      confirmed = resetPressingActiveEvidence(resetPressingSoldEvidence(confirmed));
      if (localIndex) confirmed = revalidateCandidateLocalSold(confirmed, localIndex, curatedAt);
    }
    return evaluateOpportunity(
      { ...curateFind(confirmed), requiresRetailVerification: true }, {}, new Date().toISOString(),
    );
  });
}
curatedProducts = curatedProducts.filter((find) => cleanText(find.title));
const recommendedIds = new Set(
  selectDecisionList(curatedProducts).map((find) => find.id),
);
const ranked = curatedProducts.sort(
  (a, b) =>
    Number(recommendedIds.has(b.id)) - Number(recommendedIds.has(a.id)) ||
    Number(b.ebayResearchStatus === "validated") - Number(a.ebayResearchStatus === "validated") ||
    (b.candidateScore ?? 0) - (a.candidateScore ?? 0),
);
const finds = [
  ...(payload.finds ?? [])
    .filter((find) => find.opportunityType === "sitewide_sale")
    .map(curateFind),
  ...ranked.slice(0, payload.researchPool?.maxVisibleProductFinds ?? 80),
];
const funnel = scannerFunnel(
  [
    ...finds.filter((f) => f.opportunityType === "sitewide_sale"),
    ...curatedProducts,
  ],
  payload.sourceReports,
  Date.parse(curatedAt),
);
const summary = buildSummary(finds);
const finalPath = resolve(
  workspace,
  "exports",
  "arbitrage-finds",
  `retail-arbitrage-final-${runId.replace(/[^a-z0-9_-]/gi, "-")}.json`,
);
const sidecarPath = resolve(
  workspace,
  "exports",
  "arbitrage-finds",
  `product-research-${runId.replace(/[^a-z0-9_-]/gi, "-")}.json`,
);
const limitedCoverage = curatedProducts.filter(find => find.limitedSearchWindows?.length).length;
const finalPayload = {
  ...payload,
  researchCoverage: { status: selection.excluded.length || limitedCoverage ? "partial" : "complete",
    excluded: selection.excluded.length, limitedCoverage, reason: limitedCoverage ?
      "Limited search coverage. Some searches could not be verified. Demand remains unknown for those windows." :
      "Excluded offers remain unpriceable, not researched zero-demand results." },
  createdAt: scanCreatedAt,
  researchCandidates: undefined,
  shadowReserves: undefined,
  replacedOfferId: undefined,
  sourceReports: payload.profitHunt ? payload.sourceReports.map(publicHuntSource) : payload.sourceReports,
  profitHunt: undefined,
  discoveryCandidates: undefined,
  funnel,
  curatedAt,
  evaluatedAt: curatedAt,
  finds: payload.profitHunt ? finds.map(({ historySearchAlbum, researchDemand, researchPriority,
    sellerHistoryMatch, researchScreen, dailyPriceCheck, discoveredByLanes, ...published }) => published) : finds,
  phase: "final",
  publicationStatus: "final",
  runId,
  saleObservations: Array.isArray(payload.saleObservations)
    ? payload.saleObservations
    : (payload.saleEvents ?? []),
  schemaVersion: 2,
  source: "daily-vinyl-retail-arbitrage-scan",
  summary: {
    ...(payload.summary ?? {}),
    ...summary,
  },
};

writeJsonAtomically(sidecarPath, {
  createdAt: curatedAt,
  evidenceByFindId,
  pendingOnly,
  runId,
  sourcePayload: relative(workspace, finalPath),
  sourceResearch: rawResearchPath ? relative(workspace, rawResearchPath) : null,
});
writeJsonAtomically(finalPath, finalPayload);
writeJsonAtomically(
  memoryPath,
  rememberResearch(curatedProducts, researchMemory, Date.parse(curatedAt)),
);

console.log(
  JSON.stringify(
    {
      byDecision: summary.byDecision,
      finalPath,
      productResearch: summary.productResearch,
      runId,
      sidecarPath,
    },
    null,
    2,
  ),
);

function curateFind(find) {
  if (!cleanText(find.artist)) {
    find = { ...find, artist: "Unknown Artist", identityStatus: "unresolved" };
  }
  if (find.opportunityType === "sitewide_sale") {
    return evaluateOpportunity(
      {
        ...find,
        capturedAt: find.capturedAt || scanCreatedAt,
        notes: unique([
          ...(find.notes ?? []),
          "Sale campaign only; evaluate individual records before purchasing.",
        ]),
      },
      {},
      curatedAt,
    );
  }

  let research = curateResearchForFind(find, rawResearch, new Date(curatedAt));
  const priorEmpty =
    research.status === "pending"
      ? deferredResearch(find, researchMemory, Date.parse(curatedAt))
      : null;
  if (priorEmpty)
    research = {
      ...research,
      status: "no_rows",
      totalSoldCount: 0,
      oneSellerSoldCount: 0,
    };
  const researchCheckedAt = priorEmpty?.checkedAt ?? research.capturedAt ?? curatedAt;
  evidenceByFindId[find.id] = research;
  const notes = [...(find.notes ?? [])];
  const output = {
    ...find,
    capturedAt: find.capturedAt || scanCreatedAt,
    condition: find.condition || "new/sealed",
    ebayResearchKeyword: research.query || research.variants?.[0] || "",
    ebayResearchKeywordVariants: research.variants ?? [],
    ebayResearchLatestSaleDate: research.latestSoldDate ?? null,
    ebayResearchRows: (research.rows ?? []).slice(0, 12),
    ebayResearchStatus: research.status,
    limitedSearchWindows: research.limitedSearchWindows,
    ebayResearchCompletionVersion: 2,
    ebayResearchSearchComplete: researchCheckpointComplete(
      buildProductResearchPlan([find])[0] ?? { variants: [] },
      rawResearch.entries?.find((entry) => entry.findId === find.id),
      new Date(), payload.researchFirstWindowDays, payload.runId,
    ),
    ebayResearchUpdatedAt: researchCheckedAt,
    ebayResearchUrl: research.url || find.ebayResearchUrl,
    latestSoldDate: research.latestSoldDate ?? find.latestSoldDate ?? null,
    notes,
    productResearchRows: (research.rows ?? []).slice(0, 12),
  };

  if (research.status === "validated") {
    output.averageSoldPrice = research.averageSoldPrice;
    output.averageSoldShipping = research.averageSoldShipping;
    output.oneSellerSoldCount = research.oneSellerSoldCount;
    output.totalSoldCount = research.totalSoldCount;
    output.ebaySoldCondition = "new_sealed";
    output.ebaySoldMatchConfidence = research.matchConfidence ?? "unknown";
    output.soldEvidence = mergeResearchSoldEvidence(
      find.soldEvidence,
      research,
      researchCheckedAt,
    );
    notes.push(
      `Product Research matched ${research.aggregateUnitsSold ?? research.totalSoldCount} sold units across ${
        research.rows.length
      } usable row${research.rows.length === 1 ? "" : "s"}; weighted average ${money(
        research.averageSoldPrice,
      )} + ${money(research.averageSoldShipping)} shipping; latest sale ${
        research.latestSoldDate ?? "unknown"
      }.`,
      research.velocityStatus === "verified_window_totals"
        ? "Sold quantities come from the observed, completed date-window search; counts apply only to that window, not shorter or longer periods."
        : research.velocityStatus === "dated_single_unit_rows"
        ? "Every accepted Product Research row was a unique, individually dated single-unit observation, so those rows can support dated 30/90/365-day velocity."
        : "Aggregate Product Research quantities remain long-window evidence only; they cannot prove recent velocity or create a BUY by themselves.",
    );
  } else if (research.status === "no_rows") {
    output.averageSoldPrice = null;
    output.averageSoldShipping = null;
    output.oneSellerSoldCount = research.limitedSearchWindows ? null : 0;
    output.totalSoldCount = research.limitedSearchWindows ? null : 0;
    if (!hasDatedVelocityEvidence(find.soldEvidence)) {
      output.soldEvidence = {
        capturedAt: researchCheckedAt,
        condition: "new_sealed",
        latestSaleDate: null,
        matchConfidence: "unknown",
        source: "ebay-product-research",
        status: "no_rows",
        supportsMarketplaceSellerRepeatProof: false,
        unitsSold30Days: null,
        unitsSold90Days: null,
        unitsSold365Days: null,
        unitsSold1095Days: research.limitedSearchWindows ? null : 0,
        velocityEvidence: "unknown",
      };
    }
    if (!research.limitedSearchWindows) notes.push(
      `Product Research ${priorEmpty ? "last successfully checked this unchanged offer on " + researchCheckedAt + "; deferred until price, identity, stock, evidence or the seven-day retry window changes. Queries: " : "checked "}${research.variants?.join(", ") || "the normalized query"} but found no usable same-record new-vinyl rows.`,
    );
  } else {
    if (!hasDatedVelocityEvidence(find.soldEvidence)) {
      output.soldEvidence = {
        ...(find.soldEvidence ?? {}),
        capturedAt: find.soldEvidence?.capturedAt ?? null,
        condition: find.soldEvidence?.condition ?? "new_sealed",
        matchConfidence: find.soldEvidence?.matchConfidence ?? "unknown",
        source: find.soldEvidence?.source ?? "ebay-product-research",
        status: research.status === "failed" ? "failed" : "pending",
        velocityEvidence: find.soldEvidence?.velocityEvidence ?? "unknown",
      };
    }
    notes.push(
      "Product Research is still pending or failed; the candidate remains a validation task rather than being converted into a false reject.",
    );
  }

  if (research.status !== "validated" && output.soldEvidence) {
    output.soldEvidence = { ...output.soldEvidence, annualListingBenchmark: null };
  }
  if (research.limitedSearchWindows?.length) notes.push(
    "Limited search coverage. Some searches could not be verified. Demand remains unknown for the affected windows.");
  output.notes = unique(notes);
  return evaluateOpportunity(output, {}, curatedAt);
}

function hasDatedVelocityEvidence(evidence) {
  return Boolean(
    evidence &&
      (evidence.velocityEvidence === "dated_transactions" ||
        evidence.velocityEvidence === "verified_window_totals" ||
        evidence.source === "local-own-sales-history"),
  );
}

function buildSummary(curatedFinds) {
  const byDecision = { BUY: 0, REVIEW: 0, REJECT: 0, WATCH: 0 };
  const productFinds = curatedFinds.filter(
    (find) => find.opportunityType !== "sitewide_sale",
  );
  for (const find of curatedFinds) {
    const decision = find.decision ?? find.status ?? "REVIEW";
    byDecision[decision] = (byDecision[decision] ?? 0) + 1;
  }
  return {
    byDecision,
    findCount: curatedFinds.length,
    productResearch: {
      failed: productFinds.filter(
        (find) => find.ebayResearchStatus === "failed",
      ).length,
      no_rows: productFinds.filter(
        (find) => find.ebayResearchStatus === "no_rows",
      ).length,
      pending: productFinds.filter(
        (find) =>
          !find.ebayResearchStatus || find.ebayResearchStatus === "pending",
      ).length,
      validated: productFinds.filter(
        (find) => find.ebayResearchStatus === "validated",
      ).length,
      velocityValidated: productFinds.filter((find) => find.gates?.soldEvidence)
        .length,
    },
  };
}

function writeJsonAtomically(path, value) {
  const temporaryPath = resolve(
    dirname(path),
    `.${basename(path)}.${process.pid}.tmp`,
  );
  writeFileSync(temporaryPath, JSON.stringify(value, null, 2));
  renameSync(temporaryPath, path);
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function money(value) {
  return value === null || value === undefined
    ? "n/a"
    : `$${Number(value).toFixed(2)}`;
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function validIsoTimestamp(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}
