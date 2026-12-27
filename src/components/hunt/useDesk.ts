import { useEffect, useMemo, useState } from "react";
import {
  type Skips,
  type Stock,
  activeLeads,
  albumOffers,
  mixLeads,
  storeSales,
  stockKey,
  type Target,
} from "../../lib/arbitrage/hunt";
import { retailAlbumLeads, retailLeadFilter, topAlbums, topSales } from "../../lib/arbitrage/topDeals";
import type {
  RetailDealRadarPayload,
  RetailCampaignRadarPayload,
  RetailMarkdownPayload,
} from "../../lib/arbitrage/dealRadar";
import { useDealResearch } from "../TopDeals";
import { useRetailRadar } from "../RetailDealRadar";
import { usePrivateHunt } from "./usePrivateHunt";

const storage = "record-scanner-hunt-v1:";
function saved<T extends Skips>(key: string): T {
  try {
    const obj = JSON.parse(localStorage.getItem(storage + key) || "{}");
    return Object.fromEntries(
      Object.entries(obj).filter(
        ([, value]) =>
          (key !== "stock" && value === null) ||
          (typeof value === "number" &&
            Number.isFinite(value) &&
            value >= 0 &&
            (key !== "stock" || Number.isSafeInteger(value))),
      ),
    ) as T;
  } catch {
    return {} as T;
  }
}
type Entry = { key: string; price?: number };
export function useDesk(page: string) {
  const hunt = usePrivateHunt();
  const { latest, feedback, settings, finds, sales } = useDealResearch();
  const radar = useRetailRadar<RetailDealRadarPayload>("/api/arbitrage/deal-radar");
  const markdown = useRetailRadar<RetailMarkdownPayload>("/api/arbitrage/deal-radar?scope=markdowns");
  const promo = useRetailRadar<RetailCampaignRadarPayload>("/api/arbitrage/deal-radar?scope=campaigns");
  const [stock, setStock] = useState(() => saved<Stock>("stock"));
  const [skips, setSkips] = useState(() => saved<Skips>("skips"));
  const previous = useMemo(() => saved<Skips>("seen"), [page]);
  const [failed, setFailed] = useState(false);
  const now = Math.max(latest.now, radar.now, markdown.now, promo.now);
  const write = (key: string, value: Skips) => {
    try {
      localStorage.setItem(storage + key, JSON.stringify(value));
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    const sync = () => {
      setStock(saved("stock"));
      setSkips(saved("skips"));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const results = useMemo(() => {
    const leads = activeLeads(hunt.data, now);
    const verified = topAlbums(finds, feedback, settings, now, Infinity);
    const retail = retailAlbumLeads(finds, radar.payload, feedback, now, markdown.payload, Infinity);
    const albums = albumOffers(
      verified,
      retail,
      leads.filter(retailLeadFilter(finds, feedback, now)),
      hunt.data?.records ?? [],
      stock,
      skips,
    );
    const stores = storeSales(topSales(sales, promo.payload, feedback, now, Infinity), leads, skips, now);
    const unseen = (o: Entry) =>
      !Object.hasOwn(previous, o.key) ||
      (o.price !== undefined && (previous[o.key] === null || o.price < previous[o.key]!));
    // First visits use evidence quality. Return visits promote newly surfaced titles
    // within each decision class without letting a retailer refresh reset their age.
    const priority = (a: Entry, b: Entry) => Number(unseen(b)) - Number(unseen(a));
    albums.leads = mixLeads(albums.leads, unseen);
    stores.sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || priority(a, b));
    return { albums, stores, unseen };
  }, [
    hunt.data,
    finds,
    sales,
    feedback,
    settings,
    now,
    radar.payload,
    markdown.payload,
    promo.payload,
    stock,
    skips,
    previous,
  ]);
  function updateStock(t: Target, count: number) {
    const next = { ...stock, [stockKey(t)]: count };
    setStock(next);
    write("stock", next);
  }
  function pass(row?: Entry) {
    const next = row ? { ...skips, [row.key]: row.price ?? null } : {};
    setSkips(next);
    write("skips", next);
  }
  return { hunt, stock, skips, failed, updateStock, pass, now, ...results, latest, radar, markdown, promo };
}

export type Desk = ReturnType<typeof useDesk>;
export function useImpressions(rows: Entry[]) {
  // Don't count offers below the fold or on a hidden tab as reviewed.
  const signature = JSON.stringify(rows.map((o) => [o.key, o.price ?? null]));
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const pairs = new Map<string, number | null>(JSON.parse(signature));
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = saved<Skips>("seen");
        for (const entry of entries) {
          const key = (entry.target as HTMLElement).dataset.offer;
          if (key && pairs.has(key) && entry.isIntersecting && document.visibilityState === "visible") {
            delete seen[key];
            seen[key] = pairs.get(key)!;
            observer.unobserve(entry.target);
          }
        }
        try {
          localStorage.setItem(
            storage + "seen",
            JSON.stringify(Object.fromEntries(Object.entries(seen).slice(-1500))),
          );
        } catch {
          /* Browsing still works with storage disabled. */
        }
      },
      { threshold: 0.5 },
    );
    document.querySelectorAll(".hunt-app [data-offer]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [signature]);
}
