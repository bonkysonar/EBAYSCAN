import { useState } from "react";
import { checkout, defaultTax, host, normalize, stockKey, type Target } from "../../lib/arbitrage/hunt";
import { Icon, Filters, Search, Sleeve, Out, money } from "./Parts";
import type { Desk } from "./useDesk";

type Props = { desk: Desk; t: Target };
const input = (s: string, fallback: number, max: number, whole = false) => {
  if (!s) return fallback;
  const n = Number(s);
  return (whole ? /^\d+$/ : /^\d*\.?\d{1,2}$/).test(s) && n <= max ? n : NaN;
};
export function Calculator({ t, desk, price }: Props & { price?: number }) {
  const held = desk.stock[stockKey(t)] ?? 0;
  const [fields, set] = useState({
    held: String(held),
    limit: "",
    tax: String(defaultTax),
    shipping: "0",
    price: price?.toFixed(2) ?? "",
  });
  const onHand = input(fields.held, 0, 9999, true);
  const limit = input(fields.limit, 50, 9999, true);
  const tax = input(fields.tax, defaultTax, 100);
  const shipping = input(fields.shipping, 0, 9999);
  const each = input(fields.price, 0, 9999);
  const valid = [onHand, limit, tax, shipping, each].every(Number.isFinite) && (!fields.price || each > 0);
  const { quantity, cart, shelf, total } = checkout(t, onHand, limit, shipping, tax, each);
  const field = (key: keyof typeof fields, label: string, placeholder?: string) => (
    <label>
      {label}
      <input
        inputMode={key === "held" || key === "limit" ? "numeric" : "decimal"}
        placeholder={placeholder}
        value={fields[key]}
        onChange={(e) => set({ ...fields, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <div className="hd-calc">
      <div className="hd-fields">
        {field("held", "On hand", "0")}
        {t.size > 0 && (
          <>
            {field("limit", "Store limit", "None")}
            {field("tax", "Tax %", String(defaultTax))}
            {field("shipping", "Shipping $", "0")}
            {field("price", "Price each $", "Optional")}
          </>
        )}
      </div>
      <div className="hd-wrap">
        <div role="status">
          {!valid ? (
            "Check the values. Use whole copies and nonnegative dollar amounts."
          ) : !t.size ? (
            "Watch only"
          ) : !quantity || !shelf ? (
            "Pass · no room for this order"
          ) : (
            <>
              <strong>{cart !== null && cart > total ? "Pass" : "Up to " + quantity + " copies"}</strong>
              {" · "}
              {money(shelf)} shelf max · {money(total)} order max
              {cart !== null && " · " + money(cart) + " estimated checkout"}
            </>
          )}
        </div>
        {onHand !== held ? (
          <button
            className="hd-primary"
            disabled={!Number.isInteger(onHand)}
            onClick={() => desk.updateStock(t, onHand)}
          >
            Save stock
          </button>
        ) : (
          <small>{held} on hand · this browser</small>
        )}
      </div>
    </div>
  );
}

function History({ t, desk }: Props) {
  const matches = desk.albums.matches.filter((o) => o.target?.id === t.id);
  const priced = matches
    .filter((o) => o.price && o.tier !== 0 && !o.value.includes("landed"))
    .sort((a, b) => a.price! - b.price!);
  return (
    <div className="hd-history">
      <div className="hd-wrap">
        <b>From your first sale on {t.first}</b>
        <span>
          {t.d30} in 30 days · {t.d45} in 45 · {t.d90} in 90 · {t.count} total
        </span>
      </div>
      <p>
        {t.tenth !== null && "10th copy in " + t.tenth + " days · "}Last sold {t.last} · {money(t.item)}{" "}
        lower-quartile sale
        {t.landed !== null && " · " + money(t.landed) + " average cost"}
        {t.refundUnits > 0 && " · " + t.refundUnits + " refunded"}
      </p>
      {t.reason && (
        <p>
          <b>{t.reason}</b>
        </p>
      )}
      {matches.length > 0 && (
        <div className="hd-wrap">
          {matches.map((o) => (
            <Out key={o.url + o.key} url={o.url}>
              {host(o.url)} · {o.value || (o.price ? money(o.price) : "Check price")}
            </Out>
          ))}
        </div>
      )}
      <Calculator t={t} desk={desk} price={priced[0]?.price} />
      <div className="hd-wrap">
        <Out url={"https://www.google.com/search?q=" + encodeURIComponent(t.name + " vinyl LP sale")}>
          Find offers
        </Out>
        <Out
          url={
            "https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&LH_ItemCondition=1000&_nkw=" +
            encodeURIComponent(t.name + " vinyl")
          }
        >
          Check sold copies
        </Out>
        {t.variants.length > 0 && (
          <details>
            <summary>Edition history</summary>
            {t.variants.map((v) => (
              <p key={v}>{v}</p>
            ))}
          </details>
        )}
      </div>
    </div>
  );
}

function TargetRow({ t, desk }: Props) {
  const [open, setOpen] = useState(false);
  const [artist, ...title] = t.name.split(" / ");
  const stock = desk.stock[stockKey(t)] ?? 0;
  const { shelf, quantity } = checkout(t, stock);
  const match = desk.albums.matches.find((o) => o.target?.id === t.id);
  return (
    <div className="hd-target">
      <button className="hd-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="hd-album">
          <Sleeve name={t.name} />
          <span>
            <b>{title.join(" / ") || artist}</b>
            <small>
              {title.length ? artist : t.group}
              {stock > 0 && " · " + stock + " on hand"}
            </small>
            {match && (
              <em>
                {match.within ? "Check match" : "Offer found"}
                {match.price ? " · " + money(match.price) : ""}
              </em>
            )}
          </span>
        </span>
        <span>
          <b>{t.d30}</b>
          <small>sold in 30d</small>
        </span>
        <span>
          <b>{t.size ? money(shelf) : "—"}</b>
          <small>shelf max</small>
        </span>
        <span>
          <b>{t.size ? money(t.cap) : "—"}</b>
          <small>all-in max</small>
        </span>
        <span className={quantity ? "hd-good" : ""}>
          <b>{quantity || (t.size ? "Full" : "Watch")}</b>
          <small>{quantity === 1 ? "copy" : "copies"}</small>
        </span>
        <Icon name="down" />
      </button>
      {open && <History t={t} desk={desk} />}
    </div>
  );
}

export function HuntList({ desk }: { desk: Desk }) {
  const [q, setQ] = useState("");
  const [tab, select] = useState("Hunt list");
  const items = desk.hunt.data?.records ?? [];
  const groups: Record<string, Target[]> = {
    "Hunt list": items.filter((t) => t.size && t.cap >= 7),
    "Deep discounts": items.filter((t) => t.size && t.cap < 7),
    Watch: items.filter((t) => !t.size),
    "In stock": items.filter((t) => desk.stock[stockKey(t)] > 0),
  };
  const rows = normalize(q)
    ? items.filter((t) => normalize(t.name + " " + t.shop + " " + t.variants.join(" ")).includes(normalize(q)))
    : groups[tab];
  return (
    <section className="hd-list">
      <div className="hd-tools">
        <Filters
          tabs={Object.entries(groups).map(([k, v]) => [k, v.length])}
          select={(v) => {
            select(v);
            setQ("");
          }}
          current={q ? "" : tab}
        />
        <Search value={q} set={setQ} placeholder="Search all titles and artists" />
      </div>
      {desk.hunt.data && (
        <p className="hd-note">
          {q ? rows.length + (rows.length === 1 ? " result" : " results") + " across all lists. " : ""}
          {tab === "Watch" && !q
            ? "No batch recommended. Open a title to see why."
            : "Shelf max includes room for 9.5% tax with free shipping. Open a title to adjust your order."}
        </p>
      )}
      <div className="hd-panel">
        {rows.length > 0 ? (
          <>
            <div className="hd-line hd-labels">
              <span>Record</span>
              <span>First 30 days</span>
              <span>Shelf max</span>
              <span>All-in max</span>
              <span>Max copies</span>
            </div>
            {rows.map((t) => (
              <TargetRow t={t} key={stockKey(t)} desk={desk} />
            ))}
          </>
        ) : (
          <p className="hd-empty">
            {desk.hunt.mode === "loading"
              ? "Reading hunt list…"
              : !desk.hunt.data
                ? "Link your private hunt file to see purchase limits."
                : q
                  ? "No titles match your search."
                  : "No titles here yet."}
          </p>
        )}
      </div>
      <details className="hd-method">
        <summary>How the limits work</summary>
        <p>
          Sales through {desk.hunt.data?.through || "the last export"}. Counts start with each title’s first
          sale. The batch uses early sales, refunds and purchase matches, with a 50-copy ceiling. Your on-hand
          count reduces it. The all-in limit allows for fees, postage, a $7 net, 30% return and a $6 price gap.
          Deep discounts require less than $7 all-in. Verify the pressing, current demand and checkout before
          ordering.
        </p>
      </details>
    </section>
  );
}
