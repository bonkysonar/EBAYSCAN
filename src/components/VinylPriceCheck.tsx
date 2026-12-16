import { useState } from "react";
import type { ArbitrageFind } from "../lib/arbitrage/types";
import { defaultArbitrageSettings as defaults } from "../lib/arbitrage/evaluateOpportunity.mjs";
import { guideLinks, priceScreen } from "../lib/arbitrage/priceScreen.mjs";
import "./VinylPriceCheck.css";

const usd = (value: number) => value.toLocaleString("en-US", { style:"currency", currency:"USD" });
const labels = ["Store price","Inbound shipping","Sold item price","Buyer shipping","Postage","Packaging"];

export function VinylPriceCheck({find, query = ""}: {find?:ArbitrageFind; query?:string}) {
  const [search,setSearch] = useState(query);
  const [values,setValues] = useState(() => [
    find ? String(find.purchasePrice ?? "") : "", String(find?.costs?.inboundShipping ?? defaults.defaultInboundShipping),
    "", "0", String(find?.costs?.outboundShipping ?? (/\b(?:2\s*x?\s*lp|double (lp|vinyl))\b/i.test(find?.sourceListingTitle ?? "") ? 6 : defaults.defaultOutboundShipping)),
    String(find?.costs?.packaging ?? defaults.defaultPackaging),
  ]);
  const [price, inboundShipping, item, shipping, outboundShipping, packaging] = values.map(value =>
    /^\d{1,5}(?:\.\d{1,2})?$/.test(value) ? Number(value) : NaN);
  const links = guideLinks(search,find?.barcode);
  const result = [price,inboundShipping,outboundShipping,packaging].every(Number.isFinite) ?
    priceScreen({sourceCountry:"US",sourceCurrency:"USD", requireFastTurn:true, purchasePrice:price,
      costs:{inboundShipping,outboundShipping,packaging}}, item > 0 ? Math.round((item + shipping)*100)/100 : undefined) : null;
  const scenario = result?.scenario;
  return <details className="panel vinyl-price">
    <summary>Check a pressing &amp; calculate your max price</summary>
    <p>Compare the same sealed edition, volume, color and LP count. Check the barcode when available. Archive sales can overlap. Guide prices and asking prices cannot establish demand.</p>
    {find ? <strong>{[find.sourceListingTitle || query, find.barcode].filter(Boolean).join(" · ")}</strong> :
      <label>Artist, album and edition or barcode
        <input value={search} type="search" placeholder="Search a pressing" onChange={e=>{
          setSearch(e.target.value);
          setValues(["",String(defaults.defaultInboundShipping),"","0",String(defaults.defaultOutboundShipping),String(defaults.defaultPackaging)]);
        }} />
      </label>}
    <div className="seller-detail-actions arbitrage-links">
      {links.map(([name,url])=><a key={name} href={url} target="_blank" rel="noreferrer">{name} ↗</a>)}
    </div>
    <div className="vinyl-price-grid">{labels.map((label,i)=>
      <label key={label}>{label} ($)
        <input type="number" step="0.01" min="0" inputMode="decimal" value={values[i]} placeholder="0.00"
          onChange={e=>setValues(values.map((v,j)=>i===j ? e.target.value : v))} />
      </label>)}</div>
    <div aria-live="polite">
      {result ? <>
        <div className="vinyl-price-grid">
          <span>Landed cost<strong>{usd(result.landedCost)}</strong></span>
          <span>Delivered resale needed<strong>{usd(result.deliveredTarget)}</strong></span>
          <span>Annual item average needed<strong>{usd(result.annualItemTarget)}</strong></span>
          {scenario && <>
            <span>Max sticker for margin<strong>{scenario.ceiling ? usd(scenario.ceiling) : "No margin"}</strong></span>
            <span>Net profit<strong>{usd(scenario.net)}</strong></span>
            <span>Return on cost<strong>{(100*scenario.roi).toFixed(1)}%</strong></span>
          </>}
        </div>
        <p>{scenario ? scenario.clears ? "Meets the margin screen. Verify turnover, supply and checkout separately." : "Below the profit or return minimum." : "Enter a sold item price and buyer shipping to calculate margin."}</p>
      </> : <p>Enter a positive store price and all costs in USD. Use zero for free shipping.</p>}
    </div>
    <small>US fast-turn scenario · $7 net · 30% ROI · {defaults.sourceTaxRatePercent}% purchase tax. Check the shipping allowances. Changes stay in this calculator and never authorize a BUY.</small>
  </details>;
}
