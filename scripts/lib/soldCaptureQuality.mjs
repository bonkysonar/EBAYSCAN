import { parseProductResearchRow } from "./soldRow.mjs";
import { verifiedResearchWindow, verifiedResearchFilters } from "./soldResearchWindow.mjs";
import { observedSoldRowIdentities, confirmedSamePageRedactions } from "./observedSoldRowIdentity.mjs";

export const researchQueryKey = (value) => String(value ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
export const CAPTURE_REPAIRS = {
  capture_conflict: "Recapture the conflicting table with a new observation time.",
  capture_failed: "Retry the search and save the displayed result or explicit no-results state.",
  capture_stale: "Refresh this search; the saved capture is more than seven days old.",
  capture_time_invalid: "Save the actual capture timestamp.",
  research_url_invalid: "Save the visible Seller Hub Product Research URL.",
  query_mismatch: "Save the exact planned query shown in the search field and URL.",
  filters_unverified: "Select and confirm Sold, New, and Vinyl Records.",
  pagination_incomplete: "Finish every result page, then mark pagination complete.",
  rows_invalid: "Capture the complete sold table with prices, quantities, dates, and listing links.",
  window_unverified: "Save the actual displayed start/end dates and research timezone.",
  listing_identity_missing: "Capture each listing link. For older annual rows with no visible link, explicitly record that absence and all eight displayed cells.",
  duplicate_listings: "Check page boundaries. For identical older rows without links on one page, revisit that entire page and save recheckedPage. Never delete a displayed row.",
  row_date_outside_window: "Check that the saved table belongs to the displayed date window.",
};

/** Report collection defects separately from edition matching and profitability. */
export function assessSoldCapture(page = {}, now = new Date()) {
  const issues = [];
  const add = (code) => { if (!issues.includes(code)) issues.push(code); };
  const captured = Date.parse(page.capturedAt), age = Number(now) - captured;
  if (!Number.isFinite(captured) || age < -300000) add("capture_time_invalid");
  else if (age > 7 * 86400000) add("capture_stale");
  if (page.captureConflict) add("capture_conflict");
  if (page.error || page.failureReason || ["failed", "blocked", "unavailable"].includes(page.status)) add("capture_failed");
  let url;
  try {
    url = new URL(page.url);
    if (url.protocol !== "https:" || url.hostname !== "www.ebay.com" || url.pathname !== "/sh/research" || url.username || url.password || url.port) add("research_url_invalid");
    if (!researchQueryKey(page.query) || researchQueryKey(url.searchParams.get("keywords")) !== researchQueryKey(page.query)) add("query_mismatch");
    if (!verifiedResearchFilters(page, url)) add("filters_unverified");
    if (page.searchFor != null) {
      const params = url.searchParams;
      if (params.get("keywords") !== page.query || !/^[a-f0-9]{64}$/.test(page.searchFor)) add("query_mismatch");
      if (params.get("marketplace") !== "EBAY-US" ||
          ["keywords", "marketplace", "dayRange", "categoryId", "conditionId", "tabName"].some(k => params.getAll(k).length > 1) ||
          page.observedFilters?.tabName !== "SOLD" || page.observedFilters?.conditionId !== "1000" ||
          page.observedFilters?.categoryId !== "176985") add("filters_unverified");
      if (page.completePagination !== true) add("pagination_incomplete");
    }
  } catch { add("research_url_invalid"); }
  if (page.condition !== "New" || page.category !== "Vinyl Records") add("filters_unverified");
  if (page.complete !== true || page.completePagination === false) add("pagination_incomplete");
  if (!Array.isArray(page.rows) || page.rows.length > 10000) add("rows_invalid");
  const importable = issues.length === 0;
  const window = verifiedResearchWindow(page, now, [30, 90, 365, 1095]);
  if (!window) add("window_unverified");
  if (page.searchFor != null && (!currentDailyCapture(page, now) || ![30,90,365].includes(window?.duration) ||
      Number(url?.searchParams.get("dayRange")) !== window?.duration ||
      (page.periodDays != null && Number(page.periodDays) !== window?.duration))) add("window_unverified");
  const rows = Array.isArray(page.rows) ? page.rows.map(parseProductResearchRow) : [];
  const invalidRows = rows.filter(row => !row.title || !(row.avgSoldPrice > 0) || !Number.isInteger(row.totalSold) || row.totalSold <= 0 || !Number.isFinite(Date.parse(row.dateLastSold)));
  const malformedVisibleRows = invalidRows.filter(row => !/listing has been removed for a policy violation/i.test(row.title ?? ''));
  const identities = observedSoldRowIdentities(page, window);
  if (identities.missing) add("listing_identity_missing");
  if (identities.duplicate) add("duplicate_listings");
  if (invalidRows.length) add("rows_invalid");
  if (window && rows.some(row => Date.parse(row.dateLastSold) < window.start || Date.parse(row.dateLastSold) > window.end)) add("row_date_outside_window");
  const observed = importable && Boolean(window) && !issues.includes("window_unverified") &&
    !malformedVisibleRows.length && !issues.includes("row_date_outside_window");
  const collectionOnly = observed && identities.duplicate && confirmedSamePageRedactions(page, window, now);
  return {
    version: 1, importable, status: collectionOnly ? "collected_unpriced" : issues.length ? "repair" : "complete",
    // The search can be fully observed even when eBay redacts a listing.
    // This is completion of collection, never validation of the redacted sale.
    ...(collectionOnly ? { collectionOnly: true } : {}),
    searchComplete: observed && (!identities.duplicate || collectionOnly),
    periodDays: window?.duration ?? (Number(page.periodDays ?? url?.searchParams.get("dayRange")) || null),
    windowVerified: issues.length === 0, rowCount: rows.length,
    reasonCodes: issues, repairs: collectionOnly ? [] : issues.map(code => CAPTURE_REPAIRS[code]),
  };
}

export function currentDailyCapture(page, now) {
  const age = Number(now) - Date.parse(page.capturedAt);
  return age >= -300000 && age < 6 * 3600000;
}

// Revisions can share a timestamp after a metadata correction or page resume.
// A disagreement between two equally verified tables requires a fresh observation.
export function captureRevisions(pages, now) {
  const chosen = new Map();
  for (const page of pages) {
    const key = JSON.stringify([researchQueryKey(page.query), page.url, page.capturedAt, page.searchFor]);
    const old = chosen.get(key);
    if (!old) { chosen.set(key, page); continue; }
    if (old.captureConflict || page.captureConflict) {
      chosen.set(key, { ...old, captureConflict: true });
      continue;
    }
    const rank = quality => quality.windowVerified ? 3 : quality.searchComplete ? 2 : quality.importable ? 1 : 0;
    const a = rank(assessSoldCapture(old, now)), b = rank(assessSoldCapture(page, now));
    if (a === b && a >= 2 && JSON.stringify(old.rows) !== JSON.stringify(page.rows))
      chosen.set(key, { ...old, captureConflict: true });
    else if (b > a || (a === b && (page.rows?.length ?? 0) > (old.rows?.length ?? 0))) chosen.set(key, page);
  }
  return [...chosen.values()];
}

/** A failed attempt must not erase a still-usable capture of the same search. */
export function mergeSoldCaptures(previous = [], incoming = [], now = new Date()) {
  const pages = new Map();
  for (const page of captureRevisions([...previous, ...incoming], now)) {
    const quality = assessSoldCapture(page, now);
    const collectionState = quality.searchComplete ? "collected" : "unfinished";
    const key = JSON.stringify([researchQueryKey(page.query), page.url, collectionState, page.searchFor]);
    const old = pages.get(key);
    if (!old || Date.parse(page.capturedAt) >= Date.parse(old.capturedAt)) pages.set(key, { ...page, captureAssessment: quality });
  }
  return [...pages.values()];
}
