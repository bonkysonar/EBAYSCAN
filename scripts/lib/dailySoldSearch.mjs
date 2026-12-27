import { createHash } from "node:crypto";
import { candidateIdentity } from "./researchExclusions.mjs";
import { researchQueryKey as key } from "./soldCaptureQuality.mjs";
import { buildBaseResearchQuery, buildEbayProductResearchUrl, normalizeResearchArtist,
  normalizeResearchTitle } from "../../src/lib/arbitrage/soldResearchLinks.mjs";

const hash = text => createHash("sha256").update(text).digest("hex");
export const soldTaskId = (query, days) => hash(key(query) + ":" + days);

// Alternatives belong to one required query. Never collapse two required
// searches (e.g. both sides of a single) into one broad search.
export function soldSearchProfile(find, variants) {
  const artist = normalizeResearchArtist(find.artist);
  if (!find.requireFastTurn || variants.length !== 1 || !artist || find.identityStatus === "unresolved") return null;
  const base = variants[0].query;
  const parts = String(find.title ?? "").split(/:\s+|\s+[-–—|]\s+/);
  if (parts.length > 1 && key(parts[0]) === key(artist)) parts.shift();
  // Some stores append pressing colors without punctuation. Make the
  // shorter query a discovery aid only. Matching retains the full offer.
  const core = normalizeResearchTitle(parts[0].replace(
    /\s+(?:pink|blue|red|green|silver|purple|gold|black|white|clear)\s+(?:galaxy|splatter|marble|swirl)\s*$/i, ""));

  if (!key(core) || key(core) === key(artist)) return null;
  const choices = [{ kind: "base", query: base }];
  const seen = new Set([key(base)]);
  for (const [kind, query] of [
    ["artist_core", buildBaseResearchQuery(artist, core)],
    ["title", buildBaseResearchQuery("", core)],
    ["artist", artist],
  ]) {
    const normalized = key(query);
    if (normalized.length < 3 || seen.has(normalized) || !key(base).includes(normalized) ||
        /^(?:the|and|album|vinyl|records?|various(?:artists?)?|unknown(?:artist)?)$/.test(normalized)) continue;
    seen.add(normalized);
    choices.push({ kind, query });
  }
  if (choices.length < 2) return null;
  return { choices, identity: hash(JSON.stringify([candidateIdentity(find), find.sourceListingTitle,
    find.shopifyVariantTitle, find.variantTitle, find.retailCatalogNumber])) };
}

function binding(profile, runId, days, query) {
  return hash(JSON.stringify([runId, profile.identity, soldTaskId(profile.choices[0].query, days), query]));
}

export function dailySearches(profile, runId, days) {
  if (!profile) return [];
  return profile.choices.map(({ kind, query }, index) => ({
    kind, query, index, url: buildEbayProductResearchUrl(query, { dayRange: days }),
    ...(index ? { searchFor: binding(profile, runId, days, query) } : {}),
  }));
}

// The opaque reference prevents an artist-only table from being reused for
// a different album, offer, run or window. The actual query and URL survive
// import unchanged. Ordinary captures can never opt in by query alone.
export function fallbackIndex(profile, runId, page, quality) {
  if (!profile || !runId || !page.searchFor || !quality.windowVerified) return -1;
  return profile.choices.findIndex(({ query }, i) => i > 0 && query === page.query &&
    page.searchFor === binding(profile, runId, quality.periodDays, query));
}
