import { buildCostLedger, defaultArbitrageSettings as defaults } from "../../src/lib/arbitrage/evaluateOpportunity.mjs";
import { sellingCostsForFormat } from "../../src/lib/arbitrage/resalePricing.mjs";
import { buildSoldResearchLinks } from "../../src/lib/arbitrage/soldResearchLinks.mjs";
import { researchTarget, standardStickerLimit } from "./retailHunt.mjs";
import { guideLinks, priceScreen } from "../../src/lib/arbitrage/priceScreen.mjs";

const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const money = value => "$" + value.toFixed(2);
const freight = [5, 1.5, 0];
const strict = { sourceMinNetProfit: 12, sourceMinROI: .5 };
const resale = [20, 25, 30, 35, 40, 45, 50, 60];

function sourceCoverage(reports) {
  const rows = reports.filter(source => source.id && source.id !== "ebay-purchase").map(source => {
    const blocked = source.pageErrors?.some(error => error.failureKind === "blocked");
    const count = Number(source.candidateCount) || 0;
    const note = source.coverageStopReason === "bounded_visible_browser_capture" ? "Browser sample"
      : blocked ? (count ? "Partial access" : "Access blocked")
      : source.status === "error" ? "Needs review"
      : !count ? "No priced records found" : "Store sample";
    const links = [];
    try {
      const catalog = new URL(source.catalogUrl);
      if (catalog.protocol === "https:" && !catalog.username && !catalog.password && !/(^|\.)ebay\./i.test(catalog.hostname)) {
        links.push('<a target="_blank" rel="noreferrer" href="' + escape(catalog.href) + '">Catalog ↗</a>');
        const pending = source.pendingProductUrls ?? source.adapterStats?.pendingProductUrls ?? [];
        if (!count) for (const [i, url] of pending.entries()) {
          const item = new URL(url);
          if (item.origin !== catalog.origin || item.username || item.password || !/^\/products\/[\w-]+$/.test(item.pathname)) continue;
          links.push('<a target="_blank" rel="noreferrer" href="' + escape(item.href) + '">Unchecked product ' + (i + 1) + ' ↗</a>');
        }
      }
    } catch { /* Keep diagnostics even when a retailer URL is malformed. */ }
    return '<li><strong>' + escape(source.name ?? source.id) + '</strong> · ' + note + ' · ' + count +
      (count === 1 ? ' offer' : ' offers') + '<br>' + links.join(' ') + '</li>';
  });
  return rows.length ? '<details><summary>Retailer coverage and follow-up links</summary><p>Counts include leads. Unchecked links have no verified price or stock. Browser samples expire after six hours. Marketplace acquisitions are omitted.</p><ul>' + rows.join('') + '</ul></details>' : '';
}

// Retail observations only. No eBay listing details, acquisition prices, or
// active/sold result rows are embedded in this portable local worksheet.
export function retailHuntReport({ createdAt, offers, sourceReports, intro, competition, soldHistorySync, title = "Research shortlist" }) {
  const shops = sourceReports.filter(source => source.candidateCount > 0).length;
  const comparison = competition?.status === "checked" && Number.isInteger(competition.reopenedForResearch)
    ? `<section class="values" aria-label="Same offers at both thresholds">
      <div>Offers compared<b>${escape(competition.undercut + competition.unknown + competition.inconclusive)}</b></div>
      <div>Undercut at prior minimums<b>${escape(competition.sourceFloorUndercut)}</b></div>
      <div>Undercut at $7 / 30%<b>${escape(competition.undercut)}</b></div>
      <div>Reopened for research<b>${escape(competition.reopenedForResearch)}</b></div></section>
      <p>Two competing offers below the required resale price defer an offer. The same quotes are used for both thresholds. Incomplete evidence does not count as a new opportunity.</p>` : "";
  const cards = offers.map(find => {
    if (find.sourceId === "ebay-purchase" || !researchTarget(find)) return "";
    let url;
    try { url = new URL(find.sourceUrl); } catch { return ""; }
    if (url.protocol !== "https:" || url.username || url.password || /(^|\.)ebay\./i.test(url.hostname)) return "";
    const costs = sellingCostsForFormat(find, defaults) ?? {};
    const scenarios = freight.map(shipping => {
      const adjusted = { ...costs, inboundShipping: costs.inboundShipping ?? shipping };
      const target = priceScreen({ ...find, costs: adjusted });
      return { ...target, profits: resale.map(price => buildCostLedger(find.purchasePrice, price, adjusted).expectedNetProfit) };
    });
    const research = buildSoldResearchLinks(find, { productResearchDayRange: 365 })[0];
    const edition = [find.retailEditionText || find.shopifyVariantTitle, find.barcode].filter(Boolean).join(" · ");
    const kind = find.purchaseOfferVerification === "campaign_advertised" ? "Advertised campaign"
      : find.purchaseOfferVerification === "discovery_lead" ? "Feed lead" : "Store price";
    return `<article data-costs="${escape(JSON.stringify(scenarios))}">
      <div class="record"><small>${escape(find.sourceName)} / ${kind}${find.reopenedForFastTurnResearch ? " · Reopened for research" : ""}</small>
        <h2>${escape(find.artist)} <span>· ${escape(find.title)}</span></h2>
        <div class="sub">${escape(edition)}</div><p>${escape(find.reviewNote ?? "Check the exact pressing, shipping and sales history.")}</p>
        <a href="${escape(url.href)}" rel="noreferrer" target="_blank">Open offer ↗</a>
        ${research ? `<a href="${escape(research.productResearchUrl)}" rel="noreferrer" target="_blank">Annual sold search ↗</a>` : ""}
        ${research ? guideLinks(research.query,find.barcode).map(([label,href]) =>
          `<a href="${escape(href)}" rel="noreferrer" target="_blank">${escape(label)} ↗</a>`).join(" ") : ""}
        ${find.dailyPriceCheck ? `<p>Offer · ${escape(find.dailyPriceCheck.change)} · Margin screen · ${escape(find.dailyPriceCheck.margin)}${find.dailyPriceCheck.own ? " · Own sales" : ""}${find.dailyPriceCheck.guide ? " · Local guide" : ""}</p>` : ""}
        <p>Annual item average needed <strong class="annual"></strong></p>
      </div>
      <div class="values"><div>Sticker<b>${money(find.purchasePrice)}</b></div><div>Landed<b class="landed"></b></div>
       <div>Resale needed<b class="target"></b></div><div>Scenario net<b class="net"></b></div></div>
    </article>`;
  }).filter(Boolean);
  const options = (values, selected) => values.map((val, i) =>
    `<option value="${i}" ${val === selected ? "selected" : ""}>${money(val)}</option>`).join("");
  const stamp = new Date(createdAt).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Record Scanner · ${escape(title)}</title>
<style>
*{box-sizing:border-box}body{background:#f3f1ea;color:#202c29;font:16px/1.5 system-ui;margin:0}
main{max-width:1060px;margin:auto;padding:30px 22px}header{background:#123a33;color:white}header main{padding-top:42px;padding-bottom:36px}
small{font:bold 12px/1.5 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.07em;color:#44635c}
details{margin:0 0 22px;color:#304d43}summary{cursor:pointer;font-weight:650}li{margin:10px 0}ul{padding-left:20px}
header small{color:#b5e7ce}h1{font:normal clamp(36px,6vw,62px)/1.05 Georgia;margin:16px 0}
p{margin:9px 0 13px;max-width:79ch}section{display:flex;gap:15px;flex-wrap:wrap;align-items:center;padding-bottom:20px}
input{width:5em;font:inherit;padding:6px;border:1px solid #7b9288;border-radius:6px}label{font-size:14px;font-weight:650}select{margin-left:6px;font:inherit;border:1px solid #7b9288;border-radius:6px;padding:8px;background:white}
article{padding:22px 0;border-top:1px solid #c0c8bd;display:flex;align-items:center;gap:18px}
.record{flex:1;min-width:0;overflow-wrap:anywhere}h2{font-size:20px;line-height:1.3;margin:5px 0}h2 span{font-weight:430}
.sub,footer{color:#52645b;font-size:14px}.values{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;font-size:13px;color:#435f54}
b{display:block;font-size:20px;color:#203c31;font-variant-numeric:tabular-nums}.target{color:#105a83}.loss{color:#a33726}
a{font-size:14px;color:#085649;font-weight:650;text-underline-offset:3px;display:inline-block;margin-right:18px}
footer{border-top:1px solid #c0c8bd;padding-top:15px}@media(max-width:850px){article{display:block}.values{margin-top:18px;max-width:480px}}
@media(max-width:480px){main{padding:22px 16px}.values{grid-template-columns:1fr 1fr}label{display:flex;align-items:center;justify-content:space-between;width:100%}}
</style></head><body><header><main><small>Record Scanner &nbsp; / &nbsp; ${escape(stamp)} PT</small>
<h1>${escape(title)}</h1><p>${escape(intro || "These are leads for research. No purchase has been approved. Verify the exact edition, seller and checkout costs.")}</p>
<p>${soldHistorySync ? "Own sales · " + escape(soldHistorySync.status) + (soldHistorySync.current ? " · current" : " · prices withheld") : ""}</p>
<p>Guide links are for manual comparisons only. Match the pressing, color, volume and LP count. Sales indexed by two archives count once.</p>
<small>${shops} of ${sourceReports.length} sources returned offers · ${cards.length} retail scenarios · ${offers.filter(row => row.sourceId === "ebay-purchase").length} marketplace leads in the private draft</small></main></header>
<main>${comparison}${sourceCoverage(sourceReports)}<section><label>Inbound per record<select id="freight">${options(freight, 5)}</select></label>
<label>What if it sells for<select id="resale">${options(resale, 30)}</select></label>
</section><section class="values">
<div>Single LP · $7 / 30%<b id="limit"></b></div>
<div>Double LP · $7 / 30%<b id="double"></b></div>
<div>Single LP · $12 / 50%<b id="strict"></b></div>
<div>Double LP · $12 / 50%<b id="strictDouble"></b></div></section>
<p>These are maximum pre-tax sticker prices after allowing for the selected inbound freight. Set freight to $0 to see your total pre-tax buying limit including shipping. Use $7 net and 30% ROI only for verified fast sellers. The $12 and 50% columns show the previous eBay and Walmart thresholds.</p>
<details open><summary>How much supply can this album absorb?</summary>
<p>Enter matching units sold for the two periods and the number of competing listings, excluding your purchase source. For an eBay source include its stock before buying. Use 1 for a retail store. This models one proposed copy.</p>
<section><label>30-day sales <input type="number" min="0" id="month" value="4"></label>
<label>90-day sales <input type="number" min="0" id="quarter" value="12"></label>
<label>Competitors <input type="number" min="0" id="competition" value="3"></label>
<label>Source copies <input type="number" min="1" id="stock" value="1"></label></section>
<b id="coverage" aria-live="polite"></b>
<p>The estimate uses the slower sales pace. Competitors can hold multiple copies, so actual supply may be higher. The sample values are hypothetical. No entry is saved.</p></details>
<p><strong>Resale needed</strong> is the delivered price required for at least $${defaults.balancedMinNetProfitDollars} net and ${Math.round(defaults.balancedMinRoiRatio * 100)}% ROI in the fast-turn hunt. An offer can return to research before it qualifies as a buy. Scenario net uses your hypothetical delivered price. Neither figure predicts a sale.</p>
${cards.join("") || "<p>No eligible retail rows in the shortlist.</p>"}
<footer><p>The annual check requires one exact New listing with 20 sales and an average item price at least $6 above landed cost. The fast hunt also requires 12 matching sales in 90 days, four in 30 days, a sale in the last 14 days and no more than 30 days of competing supply including the proposed copy. Verify the pressing and shipping.</p>
<p>Model includes 9.5% purchase tax, 12.7% marketplace fee plus $0.40, 3% promotion, fees on estimated buyer tax, 3% reserve, $1 packing and $4.39 postage ($6 for a double LP). Existing cost overrides take precedence. Changing inbound freight models shared or free shipping only when actually available.</p>
<p>Snapshot only. Check prices, stock and dates again. Marketplace acquisitions and non-US or non-USD offers are omitted from this worksheet.</p></footer></main>
<script>
const freight=document.querySelector("#freight"),resale=document.querySelector("#resale");
const limits=${JSON.stringify(freight.map(inbound => resale.map(price => standardStickerLimit(price, inbound))))};
const doubleLimits=${JSON.stringify(freight.map(inbound => resale.map(price => standardStickerLimit(price, inbound, 6))))};
const inputs = Array.from(document.querySelectorAll("input"));
function updateCoverage(){
  const [month,quarter,competition,stock]=inputs.map(i=>i.valueAsNumber);
  const out=document.querySelector("#coverage");
  const valid=inputs.every(i=>Number.isSafeInteger(i.valueAsNumber)&&i.checkValidity())&&quarter>=month;
  const pace=Math.min(month,quarter/3);
  const days=pace>0?Math.ceil((competition+stock)*30/pace):null;
  out.textContent=!valid?"Check the counts. Quarter sales must include the last month.":pace<4?"Below the recent sales minimum.":days+" days of supply · "+(days>30?"Above the limit":"Within the supply limit. Other checks still apply.");
  out.classList.toggle("loss",!valid||pace<4||days>30);
}
inputs.forEach(input=>input.oninput=updateCoverage);updateCoverage();
const strict=${JSON.stringify(freight.map(inbound => resale.map(price => standardStickerLimit(price, inbound, undefined, strict))))};
const strictDouble=${JSON.stringify(freight.map(inbound => resale.map(price => standardStickerLimit(price, inbound, 6, strict))))};
const usd=n=>n.toLocaleString("en-US",{style:"currency",currency:"USD"});
function refresh(){
for(const [id,table] of Object.entries({limit:limits,double:doubleLimits,strict,strictDouble})){
  const price=table[freight.value][resale.value];
  document.getElementById(id).textContent=price===null?"No margin":usd(price);
}
for(const row of document.querySelectorAll("article")){
  const costs=JSON.parse(row.dataset.costs)[freight.value],net=costs.profits[resale.value];
  row.querySelector(".landed").textContent=usd(costs.landedCost);
  row.querySelector(".target").textContent=usd(costs.deliveredTarget);
  row.querySelector(".annual").textContent=usd(costs.annualItemTarget);
  row.querySelector(".net").textContent=usd(net);
  row.querySelector(".net").classList.toggle("loss",net<0);
}}
freight.onchange=resale.onchange=refresh;refresh();
</script></body></html>`;
}
