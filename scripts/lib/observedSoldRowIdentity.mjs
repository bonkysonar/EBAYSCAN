const DAY = 86400000;
const clean = value => String(value ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const listingUrl = row => String(row.itemUrl ?? row.href ?? row.url ?? "");
const listingId = url => url.match(/^https:\/\/(?:www\.)?ebay\.com\/itm\/(?:[^/]+\/)?(\d{9,15})(?:[/?#]|$)/)?.[1];

// Seller Hub retains older sales after their listing links disappear. Only an
// explicitly observed, complete annual table may use its displayed row instead.
// These signatures stay inside capture validation; they are never item IDs.
export function observedSoldRowIdentities(run, window) {
  const rows = Array.isArray(run.rows) ? run.rows : [];
  const identities = rows.map(row => {
    const url = listingUrl(row);
    const id = listingId(url);
    if (id) return `item:${id}`;
    const cells = row.cells;
    const date = Date.parse(row.dateLastSold ?? cells?.[7]);
    if (url || row.listingLinkUnavailable !== true || run.captureMethod !== "visible_browser" ||
        run.completePagination !== true || !window || window.duration < 365 ||
        !Array.isArray(cells) || cells.length !== 8 ||
        !Number.isFinite(date) || date < window.start || date > window.end - 90 * DAY) return null;
    return `observed:${rowSignature(row)}`;
  });
  const linked = identities.filter(Boolean);
  let duplicate = new Set(linked).size !== linked.length;
  // Also catch a repeated row when one page had a link and another did not.
  const { signatures, counts } = rowSignatures(rows);
  identities.forEach((identity, index) => {
    // A recent linkless row has no eligible identity at all. It still
    // blocks a repeated result rather than qualifying for the older exception.
    if (!identity?.startsWith("item:") && rows[index].cells?.length === 8 &&
        counts.get(signatures[index]) > 1) duplicate = true;
  });
  return { missing: identities.some(identity => !identity), duplicate };
}

function rowSignatures(rows) {
  const signatures = rows.map(rowSignature);
  const counts = new Map();
  for (const key of signatures) counts.set(key, (counts.get(key) ?? 0) + 1);
  return { signatures, counts };
}

function rowSignature(row) {
  const cells = row.cells ?? [];
  return JSON.stringify([0, 2, 3, 4, 5, 7].map(index => clean(cells[index])));
}

// A repeated, linkless row can be two indistinguishable results on the
// same page. A second observation of that exact page can establish that
// pagination finished. It can never establish the identity of either sale.
export function confirmedSamePageRedactions(run, window, now) {
  const check = run.recheckedPage;
  if (!check || window?.duration !== 365 || run.captureMethod !== "visible_browser" ||
      run.completePagination !== true || !Array.isArray(check.rows)) return false;
  const at = Date.parse(check.capturedAt);
  if (!(at > Date.parse(run.capturedAt) && at <= Number(now) && at - Date.parse(run.capturedAt) < 3600000)) return false;
  let offset;
  try {
    const url = new URL(run.url), repeat = new URL(check.url);
    const limit = Number(url.searchParams.get("limit"));
    offset = Number(repeat.searchParams.get("offset"));
    if (![10, 20, 50].includes(limit) || repeat.searchParams.getAll("offset").length !== 1 ||
        !/^\d+$/.test(repeat.searchParams.get("offset")) ||
        !Number.isInteger(offset) || offset < 0 || offset % limit ||
        check.rows.length !== Math.min(limit, run.rows.length - offset)) return false;
    url.searchParams.delete("offset");
    repeat.searchParams.delete("offset");
    if (url.href !== repeat.href) return false;
  } catch { return false; }
  if (JSON.stringify(run.rows.slice(offset, offset + check.rows.length)) !== JSON.stringify(check.rows)) return false;
  const { signatures, counts } = rowSignatures(run.rows);
  // Different listings may show identical cells. Fully linked groups are
  // checked by listing ID below. A mixed linked/linkless group still fails.
  const ambiguous = new Set(signatures.filter((key, i) =>
    counts.get(key) > 1 && !listingId(listingUrl(run.rows[i]))));
  const repeats = new Map(), others = [];
  for (const [index, row] of run.rows.entries()) {
    const key = signatures[index];
    if (!ambiguous.has(key)) {
      others.push(row);
      continue;
    }
    if (index < offset || index >= offset + check.rows.length || row.listingLinkUnavailable !== true ||
        row.itemUrl || row.href || row.url || !Array.isArray(row.cells) || row.cells.length !== 8) return false;
    const sold = Date.parse(row.cells[7] + " UTC");
    if (!(sold >= window.start && sold <= window.end - 90 * DAY)) return false;
    const full = JSON.stringify(row.cells);
    if (repeats.has(key) && repeats.get(key) !== full) return false;
    repeats.set(key, full);
  }
  // Any other repeated identity (including any linked listing) still blocks.
  return repeats.size > 0 && !observedSoldRowIdentities({ ...run, rows: others }, window).duplicate;
}
