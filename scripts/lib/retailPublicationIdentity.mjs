import { createHash } from "node:crypto";

export function redactSensitivePublicationData(value) {
  if (Array.isArray(value)) return value.map(redactSensitivePublicationData);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, nestedValue]) =>
        ["shippingDestinationPostalCode", "historySearchAlbum", "shadowReserves"].includes(key)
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
    const record = value;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
