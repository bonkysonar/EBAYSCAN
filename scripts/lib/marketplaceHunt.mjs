import { normalizedGtin } from "./normalizedGtin.mjs";

// Search instructions only. Neither a watched title nor a large lot is
// evidence for a selling price, recent demand, or the identity of a pressing.
export const watchAlbums = [
  { artist: "Dr. Dre", title: "2001" },
  { artist: "Pink Floyd", title: "The Dark Side of the Moon" },
];

// Extract only a clean artist and album. Recount distinct recent selling
// dates after refunds rather than trusting the date of a saved index.
export function historyAlbums(index, now, limit = 5) {
  const items = new Map();
  for (const comp of index?.comps ?? []) {
    for (const record of comp.records ?? []) {
      const age = new Date(now).getTime() - Date.parse(record.saleDate);
      if (record.conditionBucket !== "new_sealed" || !(age >= 0 && age <= 90 * 86400000) ||
          !(record.retainedQuantity > 0)) continue;
      const [artist, release] = String(record.title ?? "").split(/\s+[-–—|]\s+/);
      if (!artist || !release) continue;
      const title = release.replace(/\s+(?:19\d\d|20\d\d|limited|lmtd|remaster(?:ed)?|brand new|new|sealed|pressing|vinyl|\d*x?lp|180g|light blue|red|blue|colored|deluxe|anniversary|rsd)\b.*$/i, "").trim();
      const text = artist + " " + title;
      if (title.length < 3 || text.length > 75 || !/^[\p{L}\d .&'!?,()-]+$/u.test(text) ||
          /\b(?:lot|bundle|promo|poster|cd|dvd|cassette|various|https?|www|set|signed|sale|record[s]?)\b|\d{5}/i.test(text)) continue;
      const key = text.toLowerCase().replace(/\W+/g, " ").trim();
      if (!items.has(key)) items.set(key, { artist, title, dates: new Set() });
      items.get(key).dates.add(record.saleDate.slice(0, 10));
    }
  }
  return [...items.values()].filter(row => row.dates.size >= 2)
    .sort((a,b) => b.dates.size - a.dates.size || a.artist.localeCompare(b.artist))
    .slice(0, limit).map(({ artist, title }) => ({ artist, title }));
}

export function withCompetingStock(candidates) {
  const stock = new Map();
  const barcode = row => row.sellerName?.toLowerCase() === "bullseye_deals" && normalizedGtin(row.barcode);
  for (const row of candidates) {
    const code = barcode(row);
    if (!code) continue;
    if (!stock.has(code)) stock.set(code, new Map());
    stock.get(code).set(row.ebayItemId, row.sourceRemainingQuantity);
  }
  return candidates.map(row => {
    const listings = stock.get(barcode(row));
    if (!listings || listings.size < 2) return row;
    const counts = [...listings.values()];
    return { ...row, sourceCompetingQuantity: counts.every(Number.isSafeInteger)
      ? counts.reduce((sum, value) => sum + value, 0) : null };
  });
}

export function purchaseHuntLanes(broad, albums = watchAlbums) {
  const seller = { seller: "bullseye_deals", categoryOnly: true, sort: "newlyListed" };
  return [
    { ...seller, id: "bullseye-vinyl", query: "Vinyl Records" },
    { ...seller, id: "bullseye-music", query: "Music format check", crossListedMusic: true },
    ...albums.slice(0, 7).map(({ artist, title }, index) => ({
      id: "album-" + (index + 1), query: artist + " " + title, sort: "price",
      requiredTitleTokens: [artist, title.replace(/^the /i, "")],
    })),
    ...broad,
  ];
}

// Remaining stock is a competing supply estimate, never a dated sales count.
// Do not convert "more than ten" to an exact quantity or sum shipping options.
export function listingSupply(item) {
  const stock = (item.estimatedAvailabilities ?? []).filter(row =>
    !row.deliveryOptions?.length || row.deliveryOptions.includes("SHIP_TO_HOME"));
  const single = stock.length === 1 ? stock[0] : null;
  const units = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  return {
    sourceRemainingQuantity: units(single?.estimatedRemainingQuantity),
    sourceReportedSold: units(single?.estimatedSoldQuantity),
  };
}

// Some of this store's LPs are listed in Music > CDs. Require both format
// fields, a matching barcode, and artist and release in this listing. Never
// change the category of the corresponding sold or active resale searches.
export function bullseyeDetail(candidate, detail) {
  if (detail.seller?.username?.toLowerCase() !== "bullseye_deals" ||
      detail.itemId !== candidate.ebayItemId || detail.categoryId !== "176984" ||
      detail.conditionId !== "1000" || detail.title !== candidate.sourceListingTitle ||
      detail.price?.currency !== "USD" || Number(detail.price.value) !== candidate.sourceItemPrice ||
      !detail.estimatedAvailabilities?.some(row => row.estimatedAvailabilityStatus === "IN_STOCK")) return null;
  const aspects = pattern => [...new Set((detail.localizedAspects ?? [])
    .filter(a => pattern.test(a.name)).flatMap(a => a.value).map(v => String(v ?? "").trim()).filter(Boolean))];
  const artists = aspects(/^artist$/i), releases = aspects(/^release title$/i);
  const formats = aspects(/^(?:record )?format$/i), types = aspects(/^(?:product )?type$/i);
  const codes = aspects(/^(?:upc|ean|gtin)$/i);
  if (artists.length !== 1 || releases.length !== 1 ||
      formats.length !== 1 || !/^vinyl$/i.test(formats[0]) ||
      types.length !== 1 || !/^vinyl records?$/i.test(types[0]) ||
      !normalizedGtin(detail.gtin) || !codes.length ||
      codes.some(code => normalizedGtin(code) !== normalizedGtin(detail.gtin))) return null;
  const key = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  let artist = artists[0];
  let title = releases[0];
  if (title.toLowerCase().startsWith(artist.toLowerCase() + " "))
    title = title.slice(artist.length).replace(/^\s*[-–—]\s*/, "");
  title = title.replace(/\(\s*(?:limited\s+)?\d*\s*vinyl(?:\s+12")?\s*\)\s*$/i, "").trim();
  title = title.replace(/\s*\(\s*limited\s*$/i, "");
  const supply = listingSupply(detail);
  if (!title || /^(?:unknown|various|n\/?a)$/i.test(artist) || !key(title) || !key(artist) ||
      !key(detail.title).includes(key(artist)) || !key(detail.title).includes(key(title)) ||
      supply.sourceRemainingQuantity === 0) return null;
  if (/soundtrack$/i.test(artist) && /^\(\d*lp\b/i.test(title)) {
    title = artist;
    artist = "Various Artists";
  }
  // Item titles can omit the pressing and number of discs. Only accept
  // explicit format words or the two numbered sides of a second disc.
  const text = [detail.title, detail.shortDescription, String(detail.description ?? "").slice(0, 40000)
    .replace(/<[^>]*>/g, " ")].join(" ").replace(/\s+/g, " ");
  const double = /\b(?:2\s*(?:vinyl|(?:x|-)?\s*lp)|double (?:lp|vinyl))\b/i.test(text) ||
    (/\bdisc(?:o)? 2\s*[-:]\s*(?:side|lado) a\b/i.test(text) &&
     /\bdisc(?:o)? 2\s*[-:]\s*(?:side|lado) b\b/i.test(text) &&
     !/\bdisc(?:o)? 3\s*[-:]\s*(?:side|lado) a\b/i.test(text));
  const pictureDisc = /\bpicture[\s-]+discs?\b/i.test(text);
  return { ...supply, artist, title, barcode: detail.gtin, physicalFormatConfirmed: true,
    identityStatus: "resolved", identitySource: "cross_listed_vinyl_aspects",
    ...(pictureDisc ? { retailEditionText: double ? "2LP picture disc" : "picture disc" } : {}),
    recordFormat: double ? "2LP" : "vinyl" };
}
