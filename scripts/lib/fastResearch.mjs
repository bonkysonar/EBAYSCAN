import { researchDemand } from "./albumDemand.mjs";
import { watchAlbums } from "./marketplaceHunt.mjs";

const normalize = text => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Do not spend an album slot on an A/B-side 45. Full albums mastered at
// 45 RPM and a single LP are legitimate album formats.
export function dailySingle(find) {
  const text = [find.sourceListingTitle,find.title,find.shopifyVariantTitle,find.recordFormat].join(" ");
  if (/\b(?:7\s*(?:["”″]|''|[- ]?inch)|flexi[ -]?disc|b\s*\/\s*w\b|(?:maxi|vinyl|12["”])\s+single\b)/i.test(text)) return true;
  if (/\b(?:lps?|album)\b/i.test(text)) return false;
  return /\b(?:45s?|single)\b/i.test(text) || /-b-w-/i.test(find.sourceUrl?.split(/[?#]/)[0] ?? "");
}

export function watchedAlbumKey(find, albums = watchAlbums) {
  const title = " " + normalize(find.title) + " ";
  const artist = " " + normalize(find.artist) + " ";
  const candidate = albums.find(album => artist.includes(" " + normalize(album.artist) + " ") &&
    title.includes(" " + normalize(album.title.replace(/^the /i, "")) + " "));
  if (!candidate || /\b(instrumentals?|karaoke|tribute|covers?|live|redux|remix|single|performed by)\b/i
    .test([find.sourceListingTitle, find.title].join(" "))) return null;
  return normalize(candidate.artist + " " + candidate.title);
}

export function prepareFastHuntFind(find, repeats) {
  // Strip the advertised format prefix only when both the artist and
  // release agree with a requested album. Preserve raw listing text.
  const isPrefixed = find.sourceId === "ebay-purchase" && find.productIdentityVerification === "summary_only" &&
    /^vinyl\s+/i.test(find.artist) && watchedAlbumKey(find, [...watchAlbums, ...repeats]);
  return {
    ...find, requireFastTurn: true,
    ...(isPrefixed ? { artist: find.artist.replace(/^vinyl\s+/i, "") } : {}),
    historySearchAlbum: watchedAlbumKey(find, repeats),
  };
}

// These are reasons to spend a research slot. None supplies valuation or
// sales for a BUY. Source quantity and lifetime totals have no time window.
export function fastResearchSignal(find, now = Date.now()) {
  if (find.sourceCountry !== "US" || find.sourceCurrency !== "USD" || !(find.purchasePrice > 0)) return null;
  if (find.dailyPriceCheck?.margin === "possible") return "exact_price_lead";
  const demand = researchDemand(find);
  const age = new Date(now).getTime() - Date.parse(demand.latestSaleDate);
  if (demand.recentUnits >= 2 && age >= -86400000 && age <= 90 * 86400000)
    return "repeat_sales";
  if (watchedAlbumKey(find)) return "watched_album";
  if (find.historySearchAlbum) return "repeat_album_search";
  if (find.sourceId === "ebay-purchase" && find.sellerName?.toLowerCase() === "bullseye_deals" &&
      (find.identitySource === "cross_listed_vinyl_aspects" || find.productIdentityVerification === "detail_aspects") &&
      (find.sourceReportedSold >= 20 || find.sourceRemainingQuantity >= 100)) return "seller_restock_check";
  return null;
}
