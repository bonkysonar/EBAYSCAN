import { createHash } from "node:crypto";

// A hunt can issue album queries derived from private sales history. Keep
// diagnostics local, even if a provider echoes the query in its error text.
// Actual reviewed offers retain their normal product identity and evidence.
export function publicHuntSource(report) {
  if (report.id !== "ebay-purchase") return report;
  const { adapterStats, pageErrors, resolvedUrls, salePageCheckedUrls, preferredUrl, error, ...source } = report;
  const api = adapterStats?.browseApi;
  return {
    ...source, preferredUrl: source.catalogUrl, resolvedUrls: [], salePageCheckedUrls: [],
    pageErrors: (pageErrors ?? []).map(({ failureKind, status, httpStatus, role }) =>
      ({ failureKind, status, httpStatus, role, purpose: "ebay-browse" })),
    adapterStats: {
      complete: adapterStats?.complete, rateLimited: adapterStats?.rateLimited,
      evidenceScope: adapterStats?.evidenceScope, soldDataIncluded: false,
      browseApi: api && { lanesRequested: api.lanesRequested, lanesProcessed: api.lanesProcessed,
        requestsMade: api.requestsMade, rawItemsSeen: api.rawItemsSeen, stopReason: api.stopReason },
    },
  };
}

export function redactSensitivePublicationData(value) {
  if (Array.isArray(value)) return value.map(redactSensitivePublicationData);
  if (value && typeof value === "object") {
    // Also guard a direct publication of an older, unsanitized local final.
    if (value.id === "ebay-purchase" &&
        value.adapterStats?.browseApi?.laneReports?.some?.(lane => /^album-/.test(lane?.id)))
      return redactSensitivePublicationData(publicHuntSource(value));
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, nestedValue]) =>
        ["shippingDestinationPostalCode", "historySearchAlbum", "shadowReserves", "replacedOfferId"].includes(key)
          ? []
          : [[key, redactSensitivePublicationData(nestedValue)]],
      ),
    );
  }
  if (typeof value !== "string" || !/deliveryPostalCode/i.test(value))
    return value;

  try {
    const url = new URL(value);
    const filter = url.searchParams.get("filter");
    let redacted = false;
    if (filter) {
      const safeFilter = filter
        .split(",")
        .filter((entry) => !/^deliveryPostalCode:/i.test(entry.trim()))
        .join(",");
      if (safeFilter !== filter) {
        redacted = true;
        if (safeFilter) url.searchParams.set("filter", safeFilter);
        else url.searchParams.delete("filter");
      }
    }
    if (url.searchParams.has("deliveryPostalCode")) {
      url.searchParams.delete("deliveryPostalCode");
      redacted = true;
    }
    return redacted ? url.toString() : "[redacted eBay delivery diagnostic]";
  } catch {
    return "[redacted eBay delivery diagnostic]";
  }
}

export function hashJson(value) {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    // Also guard a direct publication of an older, unsanitized local final.
    if (value.id === "ebay-purchase" &&
        value.adapterStats?.browseApi?.laneReports?.some?.(lane => /^album-/.test(lane?.id)))
      return redactSensitivePublicationData(publicHuntSource(value));
    const record = value;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
