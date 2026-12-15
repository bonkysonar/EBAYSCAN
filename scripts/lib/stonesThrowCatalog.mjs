import { decodeHtmlEntities } from "./retailListingParsing.mjs";

const clean = value => decodeHtmlEntities(String(value ?? "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const store = "https://www.stonesthrow.com";
const productPath = /^\/store\/[a-z0-9-]+\/?$/i;

// The label's public store links to individual releases. Its separate
// Shopify domain redirects to an account page. No login is needed here.
export function discoverStonesThrowProducts(html, pageUrl) {
  const urls = new Set();
  for (const link of String(html).matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)) {
    try {
      const url = new URL(link[1], pageUrl);
      if (url.origin === store && !url.username && !url.password && productPath.test(url.pathname) &&
          !/^\/store\/(?:account|login|cart|checkout|customer|orders|password)\/?$/i.test(url.pathname))
        urls.add(url.origin + url.pathname);
    } catch { /* Ignore malformed links. */ }
  }
  return [...urls];
}

export function parseStonesThrowVinyl(html, pageUrl) {
  const url = new URL(pageUrl);
  if (url.origin !== store || !productPath.test(url.pathname)) return [];
  const body = String(html).split(/class="merch__content"/i)[1] ?? "";
  const [heading, buttons] = body.split(/class="merch__buy-btns"/i);
  if (!buttons || /\b(?:pre[ -]?order|back[ -]?order|out of stock|sold out|shipping (?:in )?[a-z]+ 20\d\d)\b/i.test(clean(heading))) return [];
  const title = clean(heading.match(/<h1\b[^>]*\bmerch__title\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  const artist = clean(heading.match(/<h3\b[^>]*\bmerch__vendor\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1]);
  if (!artist || !title) return [];
  const items = [];
  for (const section of buttons.split(/class="merch__buy-details"/i).slice(1)) {
    const row = section.split(/<\/a>/i)[0];
    const price = row.match(/class="merch__price">\s*<span>(?:&#36;|\$)<\/span>\s*(\d+\.\d{2})\s*<\/div>/i);
    const control = row.match(/<a\b[^>]*\badd-to-cart\b[^>]*>/i)?.[0] ?? "";
    const id = control.match(/data-variantid="gid:\/\/shopify\/ProductVariant\/(\d+)"/i)?.[1];
    const label = clean(row.match(/class="btn__text">([^<]+)<\/span>/i)?.[1]);
    if (!id || !(Number(price?.[1]) > 0) || !/^Buy Vinyl(?:\s|$)/i.test(label) ||
        /disabled|sold[ -]?out|unavailable|pre[ -]?order|back[ -]?order|\bCD\b|digital|cassette/i.test(row)) continue;
    const variantTitle = label.slice(4);
    items.push({
      stableId: "stones-throw:" + id, productId: id, canonicalUrl: pageUrl,
      title: artist + " - " + title + " (" + variantTitle + ")", currentPrice: Number(price[1]),
      currency: "USD", available: true, availability: "in_stock", variantTitle,
      physicalFormatConfirmed: true, recordFormat: "vinyl", sourceKinds: ["stones_throw_purchase_option"],
      identity: { artist, title, identityStatus: "resolved", identitySource: "retailer_product_heading",
        physicalFormatConfirmed: true, retailEditionText: variantTitle },
    });
  }
  return items;
}
