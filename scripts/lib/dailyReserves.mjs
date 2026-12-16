import { activeSearchKey } from "../../src/lib/arbitrage/activeEbayMatching.mjs";
import { getEbayApplicationToken, verifyEbayPurchaseCandidateDetails } from "./ebayPurchaseDiscovery.mjs";
import { dailySingle } from "./fastResearch.mjs";

export const releaseIdentityVersion = 2;

// Retry one network interruption. A response denying access or rate limiting
// the client must go back to the supervisor without a second request.
export async function identityToken(options, request = getEbayApplicationToken) {
  const first = await request(options);
  if (!first.available && /^eBay application-token request failed: (?:fetch failed|network error|.*timed out)$/i.test(first.reason))
    return request(options);
  return first;
}

// Resolve the same screened offers before their complete hashes are frozen.
// Unavailable detail omits that reserve without blocking the original three.
export async function prepareDailyReserves(ids, discovery, {
  env = process.env, token = identityToken, verify = verifyEbayPurchaseCandidateDetails, now = Date.now(),
} = {}) {
  const ranked = ids.slice(0,3).map(id=>discovery.find(row=>row.id===id)).filter(Boolean);
  const marketplace = ranked.filter(row=>row.sourceId === "ebay-purchase");
  const ready = new Map();
  for (const row of ranked) {
    if (row.sourceId !== "ebay-purchase" && row.identityStatus === "resolved" && row.physicalFormatConfirmed &&
        (!row.shopifyVariantId || row.barcode) && !dailySingle(row)) ready.set(row.id,row);
  }
  if (marketplace.length && env.EBAY_ENV !== "sandbox") {
    const endpointRoot = "https://api.ebay.com";
    try {
      const auth = await token({env,endpointRoot,requestTimeoutMs:7000});
      if (auth.available) {
        const result = await verify(marketplace,{
          fetchImpl:fetch, token:auth.token, maxDetailRequests:marketplace.length, requestTimeoutMs:7000,
          requestOptions:{endpointRoot,marketplaceId:env.EBAY_MARKETPLACE_ID ?? "EBAY_US"},
        });
        for (const update of result.candidates) {
          const row = marketplace.find(r=>r.id === update.id);
          if (!row || row === update || row.ebayItemId !== update.ebayItemId ||
              update.sourceUrl !== row.sourceUrl || update.purchasePrice !== row.purchasePrice ||
              update.productIdentityVerification !== "detail_aspects" || update.identitySource !== "ebay_detail_aspects" ||
              update.identityStatus !== "resolved" || !update.physicalFormatConfirmed || dailySingle(update) ||
              !activeSearchKey(row) || activeSearchKey(row) !== activeSearchKey(update)) continue;
          const verified = {...update, releaseIdentityVersion, releaseIdentityStatus:"resolved",
            releaseIdentityCheckedAt:new Date(now).toISOString()};
          discovery[discovery.indexOf(row)] = verified;
          ready.set(row.id, verified);
        }
      }
    } catch { console.warn("Marketplace reserve detail unavailable. Keeping verified retail reserves only."); }
  }
  return ranked.filter(row=>ready.has(row.id)).map(row=>row.id);
}
