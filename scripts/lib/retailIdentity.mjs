import {
  decodeHtmlEntities,
  inferRetailArtist,
  inferRetailTitle,
} from "./retailListingParsing.mjs";

const clean = (value) =>
  decodeHtmlEntities(String(value ?? "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
const damaged =
  /\b(?:damaged\s+(?:stock|jacket|sleeve|cover|record|vinyl)|dented|b-stock|defective|warped|(?:jacket|sleeve|slv|cover|pkg)\s+(?:damaged?|dmg|flaw)|bent\s+(?:cover|jacket|sleeve)|scratch\s+and\s+dent|shopworn|open[ -]box)\b/i;
const digital =
  /\b(?:digital(?:[ -]album|[ -]download)?|download|mp3|flac|wav)\b/i;
const accessory =
  /\b(?:funko|figurines?|vinyl\s+figures?|pop!|record\s+bowl|coasters?|slipmats?|washer\s+(?:replacement\s+)?filters?|(?:record|vinyl)\s+(?:cleaning\s+(?:kits?|brushes|fluid|solution)|storage\s+(?:crates?|cases?)|inner\s+sleeves|outer\s+sleeves))\b/i;
const vinyl = /\b(?:(?:\d[ x-]?)?lp|vinyl|12[ -]inch)\b/i;
const vinylFormat =
  /\b(?:vinyl\b|(?:[1-9]\s*[x-]?\s*)?lps?\b|phonograph\s+record\b|record\s+album\b|(?:7|10|12)\s*(?:[ -]?inch\b|in\.?\b|["”]))/i;
const nonVinylFormat =
  /\b(?:(?:\d+\s*x?\s*)?cds?|compact\s+discs?|cassettes?|(?:audio\s+)?tapes?|dvds?|blu[ -]?ray|sacd|mini[ -]?disc)\b/i;
// “Tapes” also names albums (The Basement Tapes, The Tiberi Tapes). A
// product title needs an explicit tape-format cue; selected SKU metadata does not.
const nonVinylTitleFormat =
  /\b(?:(?:\d+\s*x?\s*)?cds?|compact\s+discs?|cassettes?|audio\s+tapes?|\d+\s+tapes|tape|dvds?|blu[ -]?ray|sacd|mini[ -]?disc)\b/i;
const variantOnly =
  /^(?:(?:baby|royal|cloudy|opaque|transparent|translucent|milky|neon|hot|light|dark|limited|exclusive|standard|180g|180|gram|vinyl|lp|2lp|3lp|black|white|red|blue|pink|purple|orange|yellow|green|gold|silver|bone|clear|beer|tan|tangerine|amber|ruby|coral|navy|teal|grey|gray|sea|coke|bottle|inch|in|marble|marbled|galaxy|splatter|swirl|smoke|in|with|w|and|edition|pressing|colour|color|colored|coloured|\d+)|[\s/&()+.\-"”])+$/i;
const storeVendor =
  /\b(?:records?|recordings|official|shop|store|merchnow|music|distribution|entertainment)\b/i;

export function retailEligibility(find = {}) {
  const title = clean(
    find.sourceListingTitle ?? find.listingTitle ?? find.title,
  );
  const variant = clean(find.shopifyVariantTitle ?? find.variantTitle);
  const text = `${title} ${variant}`;
  // A selected SKU's format takes precedence over a mixed-format parent page.
  // Explicit non-vinyl variants cannot borrow "vinyl" from tags or title copy.
  const format = retailRecordFormat(find);
  if (format === "non_vinyl")
    return { eligible: false, reason: "non_vinyl_format" };
  if (find.physicalFormatConfirmed === false)
    return { eligible: false, reason: "physical_record_format_unconfirmed" };
  if (accessory.test(text))
    return { eligible: false, reason: "record_accessory" };
  if (damaged.test(text) || /\/\s*BUMP\s*\//i.test(text)) return { eligible: false, reason: "damaged_stock" };
  if (
    (digital.test(variant) && !(
      find.physicalFormatConfirmed === true &&
      physicalRecordWithDigitalBonus(variant) &&
      /\b(?:lp|vinyl)\s*\+\s*mp3$/i.test(variant) &&
      !digital.test(variant.replace(/\+\s*mp3$/i, ""))
    )) ||
    (digital.test(title) &&
      !vinyl.test(variant) &&
      !physicalRecordWithDigitalBonus(title))
  )
    return { eligible: false, reason: "digital_product" };
  if (
    find.available === false ||
    find.quantityAvailable === 0 ||
    /\b(?:sold[ -]?out|out[ -]of[ -]stock|discontinued)\b/i.test(
      find.stockStatus ?? "",
    )
  )
    return { eligible: false, reason: "unavailable" };
  if (/\bpre[ -]?order\b/i.test(text) || find.preorder === true)
    return { eligible: false, reason: "preorder" };
  return { eligible: true, reason: null };
}

// AutoRip/download bonuses do not turn an explicitly physical record into a
// digital product. A selected digital SKU still fails above, as does a title
// offering only the download code from a vinyl purchase.
function physicalRecordWithDigitalBonus(title) {
  return vinyl.test(title) &&
    !/\b(?:digital|download|mp3|code)\s*[- ]?only\b|\b(?:no|without)\s+(?:physical\s+)?(?:vinyl|lp|record)\b/i.test(title) &&
    /\b(?:vinyl|lp)\b\s*(?:[),]\s*)?(?:\+|&|with\b|w\s*\/|includes?\b)\s*(?:(?:free|bonus|autorip|digital)\s+)*(?:mp3|download|digital\s+(?:album|copy))\b/i.test(title);
}

export function retailRecordFormat(find = {}) {
  const variant = clean(find.shopifyVariantTitle ?? find.variantTitle);
  if (nonVinylFormat.test(variant)) return "non_vinyl";
  if (vinylFormat.test(variant)) return "vinyl";
  const structured = clean(find.recordFormat);
  if (structured === "non_vinyl" || nonVinylFormat.test(structured))
    return "non_vinyl";
  const title = clean(
    find.sourceListingTitle ?? find.listingTitle ?? find.title,
  );
  if (nonVinylTitleFormat.test(title)) return "non_vinyl";
  if (vinylFormat.test(`${title} ${structured}`)) return "vinyl";
  return "unknown";
}

// DeepDiscount uses the label for "vendor" and the album for "title".
// Require the labeled product credit to agree with the same product's tags.
export function deepDiscountCredit(html, product) {
  const matches = [...String(html).matchAll(/\bArtist:\s*<a\b[^>]*\bartist_principals=[^>]*>([^<]+)<\/a>/gi)];
  const artist = clean(matches[0]?.[1]);
  return matches.length === 1 && artist && Array.isArray(product.tags) && product.tags.map(clean).includes(artist)
    ? artist : null;
}

export function shopifyIdentity(product, variant = {}, source = {}) {
  const sourceId = source.sourceId ?? source.id;
  // Carpark prefixes its display title with its own catalog identifier.
  // It is release metadata, not part of the artist name.
  const rawTitle = clean(product.title).replace(
    sourceId === "carpark-records" ? /^CAK\d+[A-Z]?\s+/i : /$^/,
    "",
  );
  const tags = Array.isArray(product.tags)
    ? product.tags
    : String(product.tags ?? "").split(",");
  const taggedArtist = tags
    .map(clean)
    .find((tag) => /^(?:artist|band)\s*[:=]/i.test(tag))
    ?.replace(/^[^:=]+[:=]\s*/, "");
  const vendor = clean(product.vendor);
  // This distributor's vendor is the issuing label (for example Enjoy the
  // Ride), while the artist may appear only in unstructured tags. Do not guess
  // which unlabelled tag is the artist.
  const vendorIsLabel =
    source.vendorIsLabel === true || sourceId === "light-in-the-attic";
  const retailerVendor = retailerArtistConflict(
    vendor,
    source.name ?? source.displayName ?? source.sourceName ?? source.id,
  );
  const knownArtist =
    taggedArtist ||
    (vendor &&
    !vendorIsLabel &&
    !retailerVendor &&
    !storeVendor.test(vendor) &&
    vendor !== "Default Title"
      ? vendor
      : null);
  const parts = rawTitle.split(/\s+[-–—]\s+/);
  const endsInVariant = parts.length > 1 && isVariantDescription(parts.at(-1));
  let artist = inferRetailArtist(rawTitle);
  let title = inferRetailTitle(rawTitle);
  // For split releases the vendor often names only one of the two artists.
  // The explicit shared artist heading is stronger than that partial vendor.
  const splitArtist =
    parts.length > 1 &&
    /\s\/\s/.test(parts[0]) &&
    (!knownArtist ||
      parts[0]
        .split(/\s\/\s/)
        .some((part) => part.toLowerCase() === knownArtist.toLowerCase()));
  if (
    !splitArtist &&
    knownArtist &&
    (taggedArtist ||
      // Newbury's vendor is the displayed artist heading. Colons and dashes
      // in album subtitles (Act III: Life and Death) are not artist separators.
      sourceId === "newbury-comics" ||
      !title ||
      variantOnly.test(title) ||
      vinylFormat.test(artist) ||
      /^(?:soundtrack|ost)$/i.test(artist) ||
      (endsInVariant && parts.length === 2) ||
      artist === "Unknown Artist" ||
      rawTitle.toLowerCase().startsWith(knownArtist.toLowerCase()))
  ) {
    artist = knownArtist;
    const withoutArtist = rawTitle
      .toLowerCase()
      .startsWith(`${knownArtist.toLowerCase()} - `)
      ? rawTitle.slice(knownArtist.length + 3)
      : rawTitle.replace(/^(?:soundtrack|ost)\s+[-–—]\s+/i, "");
    title =
      clean(
        withoutArtist
          .split(/\s+[-–—]\s+/)
          .filter(
            (part, i, all) =>
              i !== all.length - 1 || !isVariantDescription(part),
          )
          .join(" - "),
      ) || withoutArtist;
  } else if (endsInVariant && parts.length > 2) {
    title = parts.slice(1, -1).join(" - ");
  } else if (endsInVariant) {
    artist = "Unknown Artist";
    title = parts.slice(0, -1).join(" - ");
  }
  if (sourceId === "carpark-records" && /^CAK\d+[A-Z]?\s+/i.test(clean(product.title)) && parts.length > 1) {
    artist = parts[0];
    title = parts.slice(1, endsInVariant ? -1 : undefined).join(" - ");
  }
  // Waxwork lists the composer and preorder notices in the introduction.
  // Only accept a direct credit for this exact title, never other film credits.
  const introduction = sourceId === "waxwork-records"
    ? clean(product.description || product.body_html).slice(0, 450) : "";
  const credit = introduction.match(/\boriginal motion picture (?:soundtrack|score) by ([\p{L}’'-]+(?:\s+[\p{L}’'-]+){1,4})\s*\./iu);
  const composer = artist === "Unknown Artist" && rawTitle && credit &&
    (" " + introduction.slice(0, credit.index).trimEnd()).toLowerCase().endsWith(" " + rawTitle.toLowerCase())
    ? credit[1] : null;
  if (composer) {
    artist = composer;
    title = rawTitle;
  }
  if (sourceId === "deep-discount") {
    artist = taggedArtist || "Unknown Artist";
    title = rawTitle;
  }
  const formatText = [
    rawTitle,
    variant.title,
    product.product_type,
    product.type,
    ...tags.filter((tag) => !/^(?:artist|band)\s*[:=]/i.test(tag)),
  ].join(" ");
  const selectedFormat = retailRecordFormat({
    sourceListingTitle: rawTitle,
    shopifyVariantTitle: variant.title,
  });
  const explicitVinylVariant = vinylFormat.test(clean(variant.title));
  const physicalFormatConfirmed =
    variant.requires_shipping !== false &&
    selectedFormat !== "non_vinyl" &&
    (explicitVinylVariant ||
      (!nonVinylFormat.test(formatText) && vinylFormat.test(formatText)));
  const explicitArtist =
    artist !== "Unknown Artist" && !variantOnly.test(artist);
  return {
    artist: explicitArtist ? artist : "Unknown Artist",
    title,
    ...newburyPressingMetadata(product, variant, sourceId, tags, physicalFormatConfirmed),
    physicalFormatConfirmed,
    identityStatus: explicitArtist ? "resolved" : "unresolved",
    identitySource: composer ? "retailer_composer_credit" : taggedArtist
      ? "retailer_artist_tag"
      : knownArtist && sourceId !== "deep-discount"
        ? "retailer_vendor"
        : explicitArtist
          ? "title_structure"
          : "needs_artist",
    recordFormat:
      selectedFormat === "non_vinyl"
        ? "non_vinyl"
        : /\b7\s*(?:inch|in\.|["”])|7-inch/i.test(
              `${rawTitle} ${variant.title ?? ""}`,
            )
          ? "7-inch"
          : /\b(?:box\s*set|boxset)\b/i.test(rawTitle)
            ? "box_set"
            : "LP",
    preorder: /\bpre[ -]?order\b/i.test(`${rawTitle} ${variant.title ?? ""} ${tags}`) ||
      /\b(?:pre|back)[ -]?order\b/i.test(introduction),
    releaseDate: product.release_date ?? null,
  };
}

/** A precise retailer title may justify investigation before its artist is resolved.
 * This never resolves identity or supplies valuation evidence.
 */
export function hasResearchableRetailIdentity(find = {}) {
  if (find.identityStatus !== "unresolved" &&
      clean(find.artist) && !/^unknown artist$/i.test(clean(find.artist))) return true;
  if (find.physicalFormatConfirmed !== true || !retailEligibility(find).eligible) return false;
  const title = clean(find.sourceListingTitle || find.title);
  const words = title.toLowerCase()
    .replace(/\b(?:vinyl|records?|lps?|album|limited|edition|exclusive|new|sealed|remastered|sale|clearance|black|white|red|blue|green|colored|colour|color|set)\b/g, " ")
    .match(/[\p{L}][\p{L}'’]+/gu) ?? [];
  return title.length <= 240 && new Set(words).size >= 3;
}

function newburyPressingMetadata(product, variant, sourceId, tags, isVinyl) {
  if (sourceId !== "newbury-comics") return {};
  const empty = { retailEditionText: null, retailCatalogNumber: null };
  // Product-level tags cannot identify a color for a multi-variant product.
  if (!isVinyl || product.variants?.length !== 1 ||
      String(product.variants[0].id) !== String(variant.id)) return empty;
  const tagged = name => {
    const prefix = `fg_${name}_`;
    const values = [...new Set(tags.map(clean).filter(tag => tag.startsWith(prefix)).map(tag => tag.slice(prefix.length).trim()).filter(Boolean))];
    return values.length === 1 && values[0].length <= 160 ? values[0] : null;
  };
  const color = tagged("Vinyl Color");
  const discs = tagged("Number of Discs");
  return {
    retailEditionText: color ? `${color} ${/^[2-9]$/.test(discs ?? "") ? discs : ""}LP`.trim() : null,
    retailCatalogNumber: tagged("Catalog Number"),
  };
}

export function isVariantDescription(value) {
  const text = clean(value);
  return (
    variantOnly.test(text) ||
    /^(?:[\w -]{1,40}\s+)?picture\s+disc(?:\s+vinyl(?:\s+lp)?)?$/i.test(text)
  );
}

export function retailerArtistConflict(artist, sourceName) {
  const compact = value => clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
  const brand = (value) =>
    clean(value)
      .toLowerCase()
      .replace(/\b(?:official|store|shop|recordings?|records?|music)\b/g, "")
      .replace(/[^a-z0-9]/g, "");
  return Boolean(
    brand(artist) && brand(sourceName) && (brand(artist) === brand(sourceName) ||
      compact(artist).replace(/prod(?:uction)?$/, "") === compact(sourceName) ||
      brand(artist).replace(/prod(?:uction)?$/, "") === brand(sourceName)),
  );
}
