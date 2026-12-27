import { publicDiscoveryUrl } from "../../../scripts/lib/webSaleDiscovery.mjs";
import { matchTarget } from "../../../scripts/hunt/match.mjs";
import type { DealPick } from "./topDeals";

export interface Target {
  id: string;
  name: string;
  shop: string;
  group: string;
  reason: string;
  variants: string[];
  size: number;
  cap: number;
  count: number;
  d30: number;
  d45: number;
  d90: number;
  first: string;
  last: string;
  tenth: number | null;
  item: number;
  net: number;
  landed: number | null;
  refundUnits: number;
}
export interface Lead {
  url: string;
  title: string;
  source: string;
  first: string;
  last: string;
  checked: string;
  sitewide: boolean;
  price: number | null;
  closed: boolean;
  improved: boolean;
  published?: string | null;
  checkedRetail?: string;
}
export type Hunt = {
  at: string;
  through: string;
  records: Target[];
  leads: Lead[];
  checks: { name: string; at?: string; ok: boolean; info: string }[];
};
const date = (x: unknown): x is string => typeof x === "string" && Number.isFinite(Date.parse(x));
const strings = (...args: unknown[]) => args.every((x) => typeof x === "string");
export function readHunt(input: unknown): Hunt {
  const h = input as Hunt;
  if (
    !date(h?.at) ||
    !date(h.through) ||
    !Array.isArray(h.records) ||
    !Array.isArray(h.leads) ||
    !Array.isArray(h.checks) ||
    !h.records.every(
      (t) =>
        t &&
        strings(t.id, t.name, t.shop, t.group, t.reason) &&
        t.id &&
        t.name &&
        date(t.first) &&
        date(t.last) &&
        Array.isArray(t.variants) &&
        strings(...t.variants) &&
        [0, 5, 10, 20, 50].includes(t.size) &&
        Number.isFinite(t.cap) &&
        t.cap >= 0 &&
        (!t.size || t.cap > 0) &&
        [t.count, t.d30, t.d45, t.d90, t.refundUnits, t.tenth ?? 0].every(
          (v) => Number.isSafeInteger(v) && v >= 0,
        ) &&
        [t.item, t.net, t.landed ?? 0].every(Number.isFinite),
    ) ||
    new Set(h.records.map((t) => t.id)).size !== h.records.length
  )
    throw new Error("Choose the hunt.json file from the Record Scanner hunt folder.");
  return {
    ...h,
    checks: h.checks.filter(
      (c) => c && strings(c.name, c.info) && typeof c.ok === "boolean" && (!c.at || date(c.at)),
    ),
    leads: h.leads.filter(
      (l) =>
        l &&
        strings(l.title, l.source, l.url) &&
        l.title &&
        typeof l.sitewide === "boolean" &&
        (l.price === null || (Number.isFinite(l.price) && l.price > 0)),
    ),
  };
}
export function fresh(stamp: string | null | undefined, now: number, hours = 6) {
  const age = now - Date.parse(stamp ?? "");
  return age >= -300_000 && age < hours * 3_600_000;
}
export function activeLeads(hunt: Hunt | null, now: number) {
  if (!hunt || !fresh(hunt.at, now)) return [];
  return hunt.leads.flatMap((l) => {
    const url = publicDiscoveryUrl(l.url);
    if (
      !url ||
      l.closed ||
      !fresh(l.first, now, l.sitewide ? 24 : 6) ||
      !fresh(l.last, now) ||
      !fresh(l.checked, now) ||
      (l.published && !fresh(l.published, now, 24))
    )
      return [];
    return [{ ...l, url, price: l.checkedRetail && !fresh(l.checkedRetail, now) ? null : l.price }];
  });
}
export const defaultTax = 9.5;
export function checkout(t: Target, onHand = 0, limit = 50, shipping = 0, tax = defaultTax, price?: number) {
  const quantity = Math.min(Math.max(0, t.size - onHand), limit);
  const total = quantity * t.cap;
  const shelf = quantity
    ? Math.max(0, Math.floor(((t.cap - shipping / quantity) / (1 + tax / 100)) * 100 + 1e-7) / 100)
    : 0;
  const cart =
    price && quantity ? Math.ceil((price * quantity * (1 + tax / 100) + shipping) * 100 - 1e-7) / 100 : null;
  return { quantity, total, shelf, cart };
}

export const stockKey = (t: Target) => t.id + "|" + t.name;
export type Stock = Record<string, number>;
export type Skips = Record<string, number | null>;
export type Offer = DealPick & { target?: Target; within?: boolean; improved?: boolean; identity: string };
export const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");
export const normalize = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const signature = (s: string) =>
  normalize(s.replace(/^\[[^\]]+\]|\$\s*[\d.,]+|\b(?:vinyl|lps?|sealed)\b/gi, ""));
const speed = (o: Offer) => o.target?.d30 ?? 0;
const isSkipped = (s: Skips, key: string, price?: number) =>
  Object.hasOwn(s, key) && (price === undefined || (s[key] !== null && price >= s[key]!));

export function albumOffers(
  buys: DealPick[],
  radar: DealPick[],
  leads: Lead[],
  records: Target[],
  stock: Stock,
  skips: Skips,
) {
  const rows: Offer[] = [];
  const privateRows = leads
    .filter(
      (l) =>
        !l.sitewide &&
        !/\b(?:box[ -]?set|vinyl lot|album bundle|albums? collection|cd|cassette|dvd|used|damaged)\b/i.test(
          l.title,
        ),
    )
    .map((l) => ({
      key: l.url,
      name: l.title,
      url: l.url,
      source: l.source,
      checked: l.checkedRetail ?? l.first,
      price: l.price ?? undefined,
      value: "",
      improved: !!l.improved,
      tier: 4,
      score: 0,
      terms:
        (l.checkedRetail && l.price ? "Retail price" : l.price ? "Advertised" : "Check price") +
        " · resale unverified",
    }));
  for (const row of [...buys, ...radar, ...privateRows]) {
    const target = matchTarget(row.name, records) ?? undefined;
    const identity = target ? stockKey(target) : signature(row.name) || row.url;
    const verified = row.tier === 0;
    const priceKey = (verified ? "buy:" : "lead:") + identity;
    const quote = target && checkout(target, stock[identity]);
    const within = Boolean(quote?.quantity && row.price && row.price <= (verified ? target!.cap : quote.shelf));
    // A market BUY is still a pass for a slower title or a full shelf.
    const blocked = !!target && (!quote?.quantity || (!!row.price && !within));
    if (isSkipped(skips, priceKey, row.price) || (!verified && Object.hasOwn(skips, "buy:" + identity)))
      continue;
    rows.push({
      ...row,
      key: priceKey,
      target,
      identity,
      within,
      tier: blocked ? 6 : verified ? 0 : within ? 1 : row.price ? row.tier : 5,
    });
  }
  rows.sort(
    (a, b) =>
      a.tier - b.tier ||
      (a.tier <= 1 ? speed(b) - speed(a) : 0) ||
      Number(!!b.improved) - Number(!!a.improved) ||
      (a.tier === 4 ? Date.parse(b.checked) - Date.parse(a.checked) || (a.price ?? 0) - (b.price ?? 0) : 0) ||
      b.score - a.score ||
      (a.price ?? Infinity) - (b.price ?? Infinity) ||
      Date.parse(b.checked) - Date.parse(a.checked),
  );
  const seen = new Set<string>();
  const urls = new Set<string>();
  const distinct = rows.filter((o) => {
    if (seen.has(o.identity) || urls.has(o.url)) return false;
    seen.add(o.identity);
    urls.add(o.url);
    return true;
  });
  return {
    buys: distinct.filter((o) => o.tier === 0),
    leads: distinct.filter((o) => o.tier > 0 && o.tier < 6),
    matches: rows.filter((o) => o.target),
  };
}

// Surface the best candidate from each discovery channel before repeating
// a store. A qualified historical match always stays above general browsing.
export function mixLeads(rows: Offer[], unseen: (row: Offer) => boolean) {
  const counts = new Map<string, number>();
  return rows
    .map((row) => {
      const priority = (row.within ? 0 : row.price ? 2 : 4) + Number(!unseen(row));
      const bucket = priority + "|" + row.source;
      const turn = counts.get(bucket) ?? 0;
      counts.set(bucket, turn + 1);
      return { row, priority, turn: row.within ? 0 : turn };
    })
    .sort((a, b) => a.priority - b.priority || a.turn - b.turn)
    .map(({ row }) => row);
}

export type StoreSale = DealPick & { related: DealPick[]; confirmed: boolean };
function possibleSale(l: Lead, now: number) {
  if (
    !l.sitewide ||
    /\/(?:products?|dp|item|upc)\//i.test(new URL(l.url).pathname) ||
    /\b(?:expired|ended|sign up|newsletter|first order|members only)\b/i.test(l.title)
  )
    return false;
  // Search snippets can point to old collections long after the holiday.
  const month = new Date(now).getMonth() + 1;
  if (/\bhalloween\b/i.test(l.title) && ![9, 10].includes(month)) return false;
  if (
    /\b(black friday|cyber (?:week|monday))\b/i.test(l.title) &&
    !(month === 11 || (month === 12 && new Date(now).getDate() <= 8))
  )
    return false;
  const year = l.title.match(/\b20\d\d\b/);
  return !year || Number(year[0]) >= new Date(now).getFullYear();
}
function shopId(url: string) {
  return host(url)
    .replace(/^(shop|store)\./, "")
    .replace(/\.[^.]+$/, "");
}
export function priorBuys(sale: StoreSale, records: Target[], stock: Stock) {
  const names = [normalize(sale.name), normalize(shopId(sale.url))];
  return records.filter(
    (t) =>
      t.size > (stock[stockKey(t)] ?? 0) && t.shop.split(" + ").some((shop) => names.includes(normalize(shop))),
  );
}
export function storeSales(confirmed: DealPick[], leads: Lead[], skips: Skips, now: number) {
  const stores = new Map<string, StoreSale>();
  const other = leads
    .filter((l) => possibleSale(l, now))
    .map((l) => {
      const percent = l.title.match(/(?:up to\s+)?\d{1,2}\s*%\s*off/i)?.[0];
      const name = host(l.url);
      return {
        key: l.url,
        name: name === "reddit.com" ? l.title.split(/\s+[-–—]\s+/)[0] : name.replace(/^(?:shop|store)\./, ""),
        source: l.source,
        terms: l.title,
        checked: l.first,
        value: percent ?? "Check sale",
        url: l.url,
        tier: 6,
        score: 0,
      };
    })
    .sort(
      (a, b) =>
        Number(b.value !== "Check sale") - Number(a.value !== "Check sale") ||
        Date.parse(b.checked) - Date.parse(a.checked),
    );
  for (const sale of [...confirmed, ...other]) {
    const name = host(sale.url);
    const store =
      sale.tier < 6
        ? sale.key
        : name === "reddit.com"
          ? normalize(sale.name)
          : (confirmed.find((r) => host(r.url) === name)?.key ?? name);
    const key = "sale:" + store + ":" + normalize(sale.value + sale.terms);
    const group = stores.get(store);
    if (!group) stores.set(store, { ...sale, key, confirmed: sale.tier < 6, related: [] });
    else if (group.url !== sale.url && !group.related.some((r) => r.url === sale.url)) group.related.push(sale);
  }
  return [...stores.values()].filter((sale) => !Object.hasOwn(skips, sale.key));
}
