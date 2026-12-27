import { expect, it, vi } from "vitest";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  activeLeads,
  albumOffers,
  checkout,
  mixLeads,
  priorBuys,
  readHunt,
  stockKey,
  storeSales,
  type Lead,
  type Target,
} from "../lib/arbitrage/hunt";
import type { DealPick } from "../lib/arbitrage/topDeals";
import { localHunt } from "../server/localHunt";

const date = "2026-12-20T12:00:00Z";
const now = Date.parse(date);
const before = (hours: number) => new Date(now - hours * 3600000).toISOString();
const t: Target = {
  id: "A1",
  name: "Jane Doe / Pacific",
  group: "Album",
  shop: "Test Records",
  size: 20,
  cap: 17.5,
  count: 25,
  d30: 21,
  d45: 24,
  d90: 25,
  first: "2026-02-01",
  last: "2026-03-10",
  tenth: 11,
  item: 34,
  net: 25,
  landed: 20,
  refundUnits: 0,
  reason: "",
  variants: [],
};
const lead: Lead = {
  url: "https://store.testrecords.com/products/pacific",
  title: "[Shop] Jane Doe - Pacific (Vinyl)",
  source: "Google",
  first: date,
  last: date,
  checked: date,
  sitewide: false,
  price: 15,
  closed: false,
  improved: false,
};
const hunt = { at: date, through: "2026-12-19", records: [t], checks: [], leads: [lead] };
const sale = { ...lead, sitewide: true, url: "https://store.testrecords.com/sale", title: "20% off vinyl" };
const verified: DealPick = {
  name: t.name,
  checked: date,
  key: "test",
  url: lead.url,
  value: "$17.50 landed",
  source: "Test Records",
  terms: "",
  tier: 0,
  score: 10,
  price: 17.5,
};

it("rejects malformed history and drops unsafe or expired entries independently", () => {
  expect(() => readHunt({ ...hunt, records: [{ ...t, size: -1 }] })).toThrow();
  expect(() => readHunt({ ...hunt, records: [t, t] })).toThrow();
  const data = readHunt({
    ...hunt,
    leads: [
      lead,
      null,
      { ...lead, price: -1 },
      { ...lead, url: "javascript:alert(0)" },
      { ...lead, checked: before(-1) },
      { ...lead, closed: true },
      { ...lead, last: before(6) },
      { ...lead, first: before(6) },
      { ...lead, published: before(24) },
      { ...sale, first: before(24) },
      { ...sale, first: before(23) },
    ],
  });
  expect(activeLeads(data, now)).toEqual([lead, { ...sale, first: before(23) }]);
  expect(activeLeads({ ...data, at: before(6) }, now)).toEqual([]);
  expect(activeLeads({ ...data, leads: [{ ...lead, checkedRetail: before(6) }] }, now)[0].price).toBeNull();
});
it("calculates the shelf ceiling after stock, store limit, shipping and tax, rounding down", () => {
  expect(checkout(t)).toMatchObject({ quantity: 20, shelf: 15.98, total: 350 });
  expect(checkout(t, 6, 4, 5, 9.5, 14.84)).toEqual({ quantity: 4, shelf: 14.84, total: 70, cart: 70 });
  expect(checkout(t, 6, 4, 5, 9.5, 14.85).cart).toBeGreaterThan(70);
  expect(checkout(t, 19, 4, 5).quantity).toBe(1);
  expect(checkout(t, 20, 4, 5)).toEqual({ quantity: 0, shelf: 0, total: 0, cart: null });
  expect(checkout(t, 1, 0).quantity).toBe(0);
});
it("keeps price matches separate from verified buys and respects slower titles and inventory", () => {
  const one = albumOffers([], [], [lead, lead], [t], {}, {});
  expect(one.buys).toHaveLength(0);
  expect(one.leads).toHaveLength(1);
  expect(one.leads[0]).toMatchObject({ within: true, target: t });
  expect(albumOffers([verified], [], [lead], [t], {}, {}).leads).toHaveLength(0);
  expect(albumOffers([verified], [], [], [t], {}, {}).buys).toHaveLength(1);
  expect(albumOffers([verified], [], [lead], [t], { [stockKey(t)]: 20 }, {}).buys).toHaveLength(0);
  expect(albumOffers([], [], [lead], [{ ...t, size: 0 }], {}, {}).leads).toHaveLength(0);
  const pass = albumOffers([], [], [{ ...lead, price: 16 }], [t], {}, {});
  expect(pass.leads).toHaveLength(0);
  expect(pass.matches[0].within).toBe(false);
});
it("suppresses a skip across sources until a lower quote or new verified evidence", () => {
  const skip = { ["lead:" + stockKey(t)]: 15 };
  const run = (price: number) => albumOffers([], [], [{ ...lead, price, source: "Reddit" }], [t], {}, skip);
  expect(run(16).leads).toHaveLength(0);
  expect(run(15).leads).toHaveLength(0);
  expect(run(14).leads).toHaveLength(1);
  expect(albumOffers([verified], [], [lead], [t], {}, skip).buys).toHaveLength(1);
});
it("requires title identity and does not match another release by a self-titled artist", () => {
  const self = { ...t, name: "Jane Doe / Jane Doe" };
  expect(albumOffers([], [], [lead], [self], {}, {}).matches).toHaveLength(0);
  expect(albumOffers([], [], [lead], [t, { ...t, id: "other" }], {}, {}).matches).toHaveLength(0);
});
it("mixes fresh leads across stores while retaining the faster matches first", () => {
  const rows = [
    lead,
    ...["Store", "Store", "Store", "Posts", "WordPress"].map((source, i) => ({
      ...lead,
      title: "Record " + i,
      source,
      url: "https://shop.example/" + i,
      price: 5 + i,
    })),
  ];
  const offers = albumOffers([], [], rows, [t], {}, {}).leads;
  const mixed = mixLeads(offers, (o) => o.name !== "Record 0");
  expect(mixed.slice(0, 4).map((x) => x.source)).toEqual(["Google", "Store", "Posts", "WordPress"]);
  expect(mixed.at(-1)?.name).toBe("Record 0");
});
it("groups stores, preserves verification, and avoids single-product and stale seasonal sale hits", () => {
  const selected = {
    ...verified,
    key: "testrecords",
    source: "Selected titles",
    value: "20% off",
    url: "https://store.testrecords.com/featured",
    tier: 2,
  };
  const rows = storeSales(
    [selected],
    [
      sale,
      sale,
      { ...sale, url: lead.url },
      { ...sale, title: "Halloween sale", url: "https://other.example/sale" },
    ],
    {},
    now,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].confirmed).toBe(true);
  expect(rows[0].related).toHaveLength(1);
  expect(priorBuys(rows[0], [t], {})).toEqual([t]);
  expect(priorBuys(rows[0], [t], { [stockKey(t)]: t.size })).toEqual([]);
  expect(storeSales([selected], [sale], { [rows[0].key]: null }, now)).toHaveLength(0);
  expect(storeSales([], [sale], {}, now)[0].confirmed).toBe(false);
});
it("only serves the private file to a local, same-origin request with the scanner header", async () => {
  const headers = { host: "127.0.0.1:5181", "x-record-scanner": "hunt" };
  for (const change of [
    { headers: {} },
    { headers: { ...headers, origin: "https://other.example" } },
    { headers: { ...headers, "sec-fetch-site": "same-site" } },
    { headers: { ...headers, host: "other.example" } },
    { socket: { remoteAddress: "192.168.1.1" } },
    { method: "POST" },
  ]) {
    const req = {
      method: "GET",
      socket: { remoteAddress: "127.0.0.1" },
      headers,
      ...change,
    } as unknown as IncomingMessage;
    const res = { setHeader: vi.fn(), end: vi.fn() } as unknown as ServerResponse;
    await localHunt(req, res);
    expect(res.statusCode).toBe(403);
    expect(res.end).toHaveBeenCalledWith("{}");
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
  }
});
