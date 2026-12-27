import { lazy, Suspense, useEffect, useState } from "react";
import { DailyScannerHealth } from "../DailyScannerHealth";
import { fresh } from "../../lib/arbitrage/hunt";
import { useDesk, type Desk } from "./useDesk";
import { HuntList } from "./HuntList";
import { Overview, Sales } from "./Offers";
import { Icon, ago } from "./Parts";
import "./hunt.css";

const RetailArbitrage = lazy(() => import("../RetailArbitrage").then((m) => ({ default: m.RetailArbitrage })));
const SiteWideSales = lazy(() => import("../SiteWideSales").then((m) => ({ default: m.SiteWideSales })));

const pages = {
  topDeals: ["Top deals", "#/top-deals"],
  arbitrage: ["Retail arbitrage", "#/retail-arbitrage"],
  siteSales: ["Site-wide sales", "#/site-wide-sales"],
};
type Page = keyof typeof pages;
function Navigation({ page }: { page: Page }) {
  return (
    <header className="hd-head">
      <div>
        <a className="hd-brand" href="#/top-deals">
          <i />
          Record Scanner
        </a>
        <nav aria-label="Deals">
          {Object.entries(pages).map(([id, [name, url]]) => (
            <a key={id} href={url} aria-current={id === page ? "page" : undefined}>
              {name}
            </a>
          ))}
        </nav>
        <a href="#/scanner" className="hd-scanner">
          <Icon name="scan" />
          Scanner
        </a>
        <details className="hd-more" key={page}>
          <summary>
            More <Icon name="down" size={14} />
          </summary>
          <div>
            <a href="#/bulk-buy">Bulk Buy</a>
            <a href="#/vinyl-lots">Vinyl Lots</a>
            <a href="#/vinyl-lot-artists">Lot Artists</a>
            <a href="#/seller-prices">Seller Price Analyzer</a>
            <a href="/downloads/record-scanner-discogs-helper.zip" download>
              Chrome extension
            </a>
          </div>
        </details>
      </div>
    </header>
  );
}

function Sources({ desk }: { desk: Desk }) {
  const { hunt, now, radar, markdown, promo } = desk;
  return (
    <section className="hd-panel hd-sources">
      <div>
        <h2>Private hunt</h2>
        {hunt.data && (
          <p>
            {hunt.data.records.length} titles · Sales through {hunt.data.through}
            <br />
            {hunt.mode === "snapshot" ? "Imported once" : "Auto-refresh on"} · Updated {ago(hunt.data.at, now)}
          </p>
        )}
        <p>
          {hunt.mode === "local"
            ? "Connected to the local worker."
            : hunt.mode === "linked"
              ? "Linked in this browser."
              : hunt.canLink
                ? "Link the worker file to refresh in this browser."
                : "Import a snapshot again to refresh."}{" "}
          Your history stays on this device.
        </p>
        {hunt.mode !== "local" && (
          <>
            <p>In the Windows file picker, paste this path into File name and choose Open.</p>
            <code>%USERPROFILE%\RecordScanner\hunt.json</code>
          </>
        )}
        <div className="hd-wrap">
          {hunt.mode !== "local" &&
            (hunt.canLink ? (
              <button className="hd-primary" onClick={() => void hunt.connect()}>
                Link hunt.json
              </button>
            ) : (
              <label>
                Import hunt.json
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void hunt.connect(file);
                  }}
                />
              </label>
            ))}
          {hunt.allow && <button onClick={hunt.allow}>Allow read access</button>}
          {hunt.linked && <button onClick={hunt.disconnect}>Disconnect</button>}
        </div>
        {hunt.message && <p role="status">{hunt.message}</p>}
      </div>
      <div>
        <h2>Discovery</h2>
        {hunt.data?.checks.map((c) => (
          <div className="hd-check" key={c.name}>
            <b>{c.name}</b>
            <span>{!c.ok ? "Unavailable" : !fresh(c.at, now) ? "Stale" : c.info}</span>
            <small>{c.at ? ago(c.at, now) : "No check"}</small>
          </div>
        ))}
        {Object.entries({ "Retail markdowns": markdown, "Store pages": promo, "Deal posts": radar }).map(
          ([label, feed]) => {
            const { payload: p, error } = feed;
            return (
              <div className="hd-check" key={String(label)}>
                <b>{String(label)}</b>
                <span>
                  {error || p?.status === "unavailable"
                    ? "Unavailable"
                    : !p
                      ? "Checking…"
                      : Date.parse(p.expiresAt) <= now
                        ? "Stale"
                        : p.sources.filter((x) => x.status === "available").length +
                          " of " +
                          p.sources.length +
                          " sources"}
                </span>
                <small>{p && ago(p.checkedAt, now)}</small>
              </div>
            );
          },
        )}
      </div>
    </section>
  );
}

function Workspace({ page, tools }: { page: Page; tools: () => void }) {
  const desk = useDesk(page);
  const { hunt, now, skips, latest } = desk;
  const [show, setShow] = useState(false);
  const connect = page === "arbitrage" && hunt.mode === "none";
  const last = hunt.data?.at;
  const count = Object.keys(skips).length;
  return (
    <div className="hd-body">
      <div className="hd-title">
        <div>
          <h1>{pages[page][0]}</h1>
          <p>
            {page === "topDeals"
              ? hunt.data
                ? "Offers within your hunt limits come first."
                : "Current album offers and retailer promotions."
              : page === "arbitrage"
                ? "Your fastest sellers, with price and quantity limits."
                : "Current promotions by store, with codes and exclusions."}
          </p>
        </div>
        <div className="hd-actions">
          {last && (
            <span>
              <Icon name="time" size={15} />
              {fresh(last, now) ? "Hunt" : "Last snapshot"} {ago(last, now)}
            </span>
          )}
          {count > 0 && page !== "arbitrage" && (
            <button onClick={() => desk.pass()}>Restore skipped ({count})</button>
          )}
          {!connect && (
            <button onClick={() => setShow(!show)} aria-expanded={show}>
              <Icon name="source" />
              {hunt.mode === "none" ? "Link hunt" : "Sources"}
            </button>
          )}
        </div>
      </div>
      {(show || connect) && <Sources desk={desk} />}
      {desk.failed && (
        <p role="status">Browser storage is unavailable. Changes will only last for this visit.</p>
      )}
      {page === "topDeals" ? (
        <Overview desk={desk} />
      ) : page === "arbitrage" ? (
        <HuntList desk={desk} />
      ) : (
        <Sales desk={desk} />
      )}
      <footer className="hd-footer">
        <span>
          {latest.error
            ? "The published research is unavailable."
            : latest.payload
              ? "Published research · " + ago(latest.payload.publishedAt ?? latest.payload.createdAt, now)
              : page === "topDeals"
                ? "Verified buys need current eBay sales and active listings."
                : ""}
          {page !== "arbitrage" && " Use × to skip an offer."}
        </span>
        <button onClick={tools}>
          {page === "siteSales" ? "Campaign research" : "Research tools"} <Icon name="next" />
        </button>
      </footer>
    </div>
  );
}

function deepLink() {
  const [path, search] = window.location.hash.split("?");
  const params = new URLSearchParams(search);
  return path === pages.arbitrage[1] && (params.has("source") || params.has("find"));
}
export function DealWorkspace({ page }: { page: Page }) {
  const [advanced, setAdvanced] = useState<Page | null>(() => (deepLink() ? "arbitrage" : null));
  useEffect(() => {
    const update = () => setAdvanced(deepLink() ? "arbitrage" : null);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return (
    <main className="hunt-app">
      <Navigation page={page} />
      {advanced === page ? (
        <div className="app-shell">
          <button
            onClick={() => {
              setAdvanced(null);
              if (deepLink()) window.location.hash = pages.arbitrage[1];
            }}
          >
            ← Back to {pages[page][0]}
          </button>
          <Suspense fallback={<p>Loading research…</p>}>
            <DailyScannerHealth />
            {page === "siteSales" ? <SiteWideSales /> : <RetailArbitrage />}
          </Suspense>
        </div>
      ) : (
        <Workspace
          page={page}
          tools={() => {
            setAdvanced(page);
            window.scrollTo(0, 0);
          }}
        />
      )}
    </main>
  );
}
