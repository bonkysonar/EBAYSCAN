export function parseProductResearchRow(row) {
  const cells = row?.cells ?? [];
  const avgPaidShipping = money(row?.avgPaidShipping ?? row?.avgShipping ?? cells[3]);
  const freeMatch = String(cells[3] ?? "").match(/(\d+(?:\.\d+)?)%\s*Free shipping/i);
  const freeShippingPercent = row?.freeShippingPercent ?? (freeMatch ? Number(freeMatch[1]) : null);
  // eBay's tooltip explicitly excludes free-shipping sales from Avg shipping.
  // Apply the displayed free-shipping share before adding shipping to proceeds.
  const avgShipping = avgPaidShipping !== null && freeShippingPercent !== null
    ? roundMoney(avgPaidShipping * (1 - Math.min(100, Math.max(0, freeShippingPercent)) / 100))
    : avgPaidShipping;
  return {
    avgPaidShipping,
    freeShippingPercent,
    avgShipping,
    avgSoldPrice: (row?.currency && row.currency !== "USD") || /(?:[£€¥]|\b(?:CAD|AUD|GBP|EUR|JPY)\b|(?:C|AU)\$)/i.test(row?.avgSoldPrice ?? cells[2])
      ? null : money(row?.avgSoldPrice ?? cells[2]),
    dateLastSold: isoDate(row?.dateLastSold ?? cells[7]),
    itemUrl: cleanText(row?.itemUrl ?? row?.href ?? row?.url),
    itemSales: money(row?.itemSales ?? cells[5]),
    ...(row?.itemIdentityEvidence ? { itemIdentityEvidence: row.itemIdentityEvidence } : {}),
    ...(row?.listingLinkUnavailable === true ? { listingLinkUnavailable: true, cells: row.cells } : {}),
    title: rowTitle(row),
    totalSold: wholeNumber(row?.totalSold ?? cells[4]),
  };
}

function rowTitle(row) {
  return cleanText(
    row?.title ||
      String(row?.cells?.[0] || "")
        .split("\n")
        .filter(Boolean)
        .pop() ||
      "",
  );
}

function money(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const match = String(value ?? "").match(/\$?\s*([0-9,]+(?:\.[0-9]{1,2})?)/);
  return match ? Number(match[1].replace(/,/g, "")) : null;
}

function wholeNumber(value) {
  const parsed = Number(
    String(value ?? "")
      .replace(/,/g, "")
      .trim(),
  );
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

function isoDate(value) {
  if (!value) return null;
  const direct = new Date(String(value));
  if (!Number.isNaN(direct.getTime())) return direct.toISOString().slice(0, 10);
  return null;
}

export function cleanText(value) {
  return String(value ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function roundMoney(value) {
  return Math.round(value * 100) / 100;
}
