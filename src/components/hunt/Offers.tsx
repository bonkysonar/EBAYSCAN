import { useState } from "react";
import {
  checkout,
  host,
  normalize,
  priorBuys,
  stockKey,
  type Offer,
  type StoreSale,
} from "../../lib/arbitrage/hunt";
import { Calculator } from "./HuntList";
import { Icon, Out, Skip, Filters, Search, Sleeve, Code, ago, money } from "./Parts";
import { useImpressions, type Desk } from "./useDesk";

function Album({ row, desk }: { row: Offer; desk: Desk }) {
  const { target: t } = row;
  const quote = t && checkout(t, desk.stock[stockKey(t)]);
  const raw = row.name
    .replace(/^\[([^\]]+)\]\s*/, "")
    .replace(/\s*[-–—]*\s*\$\s*[\d.,]+(?:\s*\(with .+coupon\))?$/i, "");
  const [artist, ...title] = t ? t.name.split(" / ") : raw.split(/\s+[-–—]\s+/);
  const store = row.name.match(/^\[([^\]]+)\]/)?.[1];
  const verified = row.tier === 0;
  return (
    <li data-offer={row.key}>
      <div className="hd-offer">
        <Sleeve name={row.name} />
        <div>
          <Out url={row.url}>{title.join(" — ") || artist}</Out>
          <div className="hd-byline">
            {title.length > 0 && <b>{artist} · </b>}
            {store && store + " via "}
            {row.source}
          </div>
          <small>
            {row.terms}
            {/coupon/i.test(row.name) && " · Coupon required"}
          </small>
        </div>
        <div className="hd-price">
          <strong>{row.value || (row.price ? money(row.price) : "See price")}</strong>
          <small>
            {row.improved ? "Price down · " : row.tier === 3 || verified ? "Checked " : "Seen "}
            {ago(row.checked, desk.now)}
          </small>
        </div>
        <Skip name={row.name} action={() => desk.pass(row)} />
      </div>
      {t && quote && (
        <details className="hd-match">
          <summary>
            {verified ? "Plan order" : "Check pressing"} · {t.d30} sold in 30d · {money(t.cap)} all-in max · up
            to {quote.quantity} copies
          </summary>
          <p>{row.name}</p>
          <Calculator t={t} desk={desk} price={verified ? undefined : row.price} />
        </details>
      )}
    </li>
  );
}

function Sale({ row, desk, full = false }: { row: StoreSale; desk: Desk; full?: boolean }) {
  const prior = full ? priorBuys(row, desk.hunt.data?.records ?? [], desk.stock) : [];
  const code = row.confirmed && row.terms.match(/\bcode[\s:–-]+["“']?([a-z0-9_-]{3,24})\b/i)?.[1];
  const percent = row.value.match(/\d+%/);
  return (
    <li data-offer={row.key} className={"hd-sale " + (row.confirmed ? "confirmed" : "unconfirmed")}>
      <div className="hd-ticket">
        {percent ? (
          <>
            {/^up to/i.test(row.value) && <small>Up to</small>}
            <b>{percent[0]}</b>
            <small>off</small>
          </>
        ) : (
          <Icon name="tag" size={24} />
        )}
      </div>
      <div>
        <Out url={row.url}>
          {prior[0]?.shop.split(" + ").find((name) => normalize(row.name).startsWith(normalize(name))) ??
            row.name}
        </Out>
        <small>
          {row.confirmed ? row.source : row.source + " · Unconfirmed"} · {ago(row.checked, desk.now)}
        </small>
        <p>{row.terms}</p>
        {code && <Code code={code} />}
        {prior.length > 0 && (
          <details className="hd-prior">
            <summary>Past buys here ({prior.length})</summary>
            <small>Check edition, stock and sale eligibility.</small>
            {prior.map((t) => (
              <p key={t.id}>
                <Out
                  url={
                    "https://www.google.com/search?q=" +
                    encodeURIComponent("site:" + host(row.url) + " " + t.name + " vinyl")
                  }
                >
                  {t.name}
                </Out>
                <small>
                  {money(t.cap)} all-in max · up to {checkout(t, desk.stock[stockKey(t)]).quantity} copies
                </small>
              </p>
            ))}
          </details>
        )}
        {row.related.length > 0 && (
          <details>
            <summary>{row.related.length} more from this store</summary>
            {row.related.map((r) => (
              <p key={r.url}>
                <Out url={r.url}>{r.terms}</Out> · {r.tier === 6 ? "Unconfirmed" : r.source}
              </p>
            ))}
          </details>
        )}
      </div>
      <Skip name={row.name} action={() => desk.pass(row)} />
    </li>
  );
}

export function Sales({ desk }: { desk: Desk }) {
  const [q, setQ] = useState("");
  const [tab, select] = useState("All stores");
  const { stores } = desk;
  const groups: Record<string, StoreSale[]> = {
    "All stores": stores,
    Storewide: stores.filter((x) => x.source === "Storewide"),
    "Music-wide": stores.filter((x) => x.source === "Music-wide"),
    "Selected titles": stores.filter((x) => x.source === "Selected titles"),
    Unconfirmed: stores.filter((x) => !x.confirmed),
  };
  const filtered = groups[tab].filter((x) =>
    normalize(x.name + " " + x.terms + " " + x.related.map((r) => r.terms).join(" ")).includes(normalize(q)),
  );
  useImpressions(filtered);
  return (
    <>
      <div className="hd-tools">
        <Filters tabs={Object.entries(groups).map(([k, v]) => [k, v.length])} current={tab} select={select} />
        <Search value={q} set={setQ} placeholder="Search stores and codes" />
      </div>
      {["Retailer confirmed", "Unconfirmed leads"].map((heading, i) => {
        const rows = filtered.filter((r) => r.confirmed === !i);
        return rows.length ? (
          <section className="hd-sales-grid" key={heading}>
            <h2>
              {heading} <span>{rows.length}</span>
            </h2>
            <ul>
              {rows.map((row) => (
                <Sale key={row.key} row={row} desk={desk} full />
              ))}
            </ul>
          </section>
        ) : null;
      })}
      {!filtered.length && (
        <p className="hd-panel hd-empty">
          {desk.promo.payload || desk.promo.error ? "No current offers in this view." : "Checking stores…"}
        </p>
      )}
    </>
  );
}

export function Overview({ desk }: { desk: Desk }) {
  const [open, setOpen] = useState(false);
  const [filter, select] = useState("All leads");
  const { buys, leads } = desk.albums;
  const fresh = leads.filter(desk.unseen);
  const groups: Record<string, Offer[]> = {
    "All leads": leads,
    "New to you": fresh,
    "Under limit": leads.filter((x) => x.within),
  };
  const filtered = groups[filter];
  const visible = open ? filtered : filtered.slice(0, 5);
  const stores = desk.stores.slice(0, 5);
  useImpressions([...visible, ...stores, ...buys]);
  const busy = [desk.markdown, desk.radar].some((f) => !f.payload && !f.error);
  return (
    <>
      <section className="picks-albums hd-panel">
        <div className="hd-wrap">
          <div className="hd-verified">
            <Icon name="check" size={21} />
            <strong>
              {buys.length
                ? buys.length + " verified album " + (buys.length === 1 ? "buy" : "buys")
                : !desk.latest.payload && !desk.latest.error && !desk.hunt.data && busy
                  ? "Checking album buys…"
                  : "No verified album buys"}
            </strong>
          </div>
          <a href="#/retail-arbitrage">
            Hunt list <Icon name="next" />
          </a>
        </div>
        {!!buys.length && (
          <ul>
            {buys.map((row) => (
              <Album row={row} key={row.key} desk={desk} />
            ))}
          </ul>
        )}
      </section>
      <div className="hd-columns">
        <section className="album-research-leads">
          <div className="hd-section">
            <h2>
              Album leads <span>{leads.length}</span>
            </h2>
            <Filters
              tabs={Object.entries(groups).map(([key, rows]) => [key, rows.length])}
              current={filter}
              select={(v) => {
                select(v);
                setOpen(false);
              }}
            />
          </div>
          <div className="hd-panel">
            {visible.length ? (
              <ul>
                {visible.map((row) => (
                  <Album row={row} key={row.key} desk={desk} />
                ))}
              </ul>
            ) : (
              <p className="hd-empty">
                {busy
                  ? "Checking recent offers…"
                  : filter === "Under limit"
                    ? "No fresh offers within your shelf limits."
                    : filter === "New to you"
                      ? "You’ve seen the current leads."
                      : "No current album leads."}
              </p>
            )}
            {filtered.length > 5 && (
              <button className="hd-expand" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? "Show fewer" : "Show all " + filtered.length + " leads"} <Icon name="down" />
              </button>
            )}
          </div>
        </section>
        <section className="picks-sales">
          <div className="hd-section">
            <h2>
              Store sales <span>{desk.stores.length}</span>
            </h2>
            <a href="#/site-wide-sales">
              All sales <Icon name="next" />
            </a>
          </div>
          {stores.length ? (
            <ul>
              {stores.map((row) => (
                <Sale key={row.key} row={row} desk={desk} />
              ))}
            </ul>
          ) : (
            <p className="hd-panel hd-empty">
              {desk.promo.payload || desk.promo.error ? "No current sales." : "Checking stores…"}
            </p>
          )}
        </section>
      </div>
    </>
  );
}
