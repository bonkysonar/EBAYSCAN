import { buildCostLedger } from "../../src/lib/arbitrage/evaluateOpportunity.mjs";
import { fastReturnFloors } from "../../src/lib/arbitrage/fastTurn.mjs";
import { MIN_SOLD_PRICE_GAP } from "../../src/lib/arbitrage/annualDemand.mjs";

const day = 86400000;
const elapsed = (a,b) => Math.round((Date.parse(b) - Date.parse(a)) / day);
const cents = v => Math.round(v * 100) / 100;
const quartile = (values,q) => [...values].sort((a,b)=>a-b)[Math.floor((values.length-1)*q)];
const floor = fastReturnFloors({requireFastTurn:true});

// Per unit, in USD. Sold For is an item price. Shipping and actual assessed
// fees are line totals, including on transactions for multiple copies.
export function netBeforePurchase(row, double) {
  const count = row.quantity;
  const gross = cents(row.soldFor + (row.shippingPaid ?? 0) / count);
  const ledger = buildCostLedger(0, gross, {inboundShipping:0, ...(double ? {outboundShipping:6} : {})});
  const fees = Math.max(ledger.marketplaceFee + ledger.promotedListingFee,
    ((row.ebaySaleFees ?? 0) + (row.ebayAdFees ?? 0)) / count);
  return cents(gross - fees - ledger.outboundShipping - ledger.packaging -
    ledger.returnsReserve - (row.otherEbayCharges ?? 0) / count);
}

export function limitFor(net, item) {
  if (![net,item].every(Number.isFinite)) return 0;
  const cap = Math.min(net - floor.net, net / (1+floor.roi), item - MIN_SOLD_PRICE_GAP);
  return Math.max(0, Math.floor((cap+1e-7)*4)/4);
}

export function sizeBatch({d30,d45,d90,count,refundShare,prior,uncertain,age,cap,orders,linked}) {
  if (!cap || uncertain || d90 < 5 || count < 5 || refundShare > .2 || age > 730) return 0;
  // No extrapolation from a quick pair of sales. Reserve larger orders
  // for demonstrated depth and high conversion of a known purchase.
  let size = d30 >= 10 || (d45 >= 10 && d90 >= 15) ? 10 : d45 >= 5 ? 5 : 0;
  if (orders && linked / orders >= .85 && refundShare <= .05 && !prior) {
    if (d30 >= 20 && d45 >= 20) size=20;
    if (d30 >= 50 && d90 >= 50) size=50;
  }
  if (prior || refundShare > .1 || age > 365 || (orders && linked/orders < .55)) size=Math.min(size,5);
  return Math.min(size, count);
}

export function makeTargets(history, ledger, now) {
  const all = new Map(), known = new Map();
  for (const a of history.Albums) {
    const [name,group,orders,linked,,,,,,,landed,shop,,,,,prior]=a;
    if (!linked && group!=="Conflict") continue;
    const v={id:a[24],name,group,orders,linked,landed,shop,prior,lines:[],formats:[],titles:new Set()};
    all.set(v.id,v);
  }
  for (const b of history.Purchases) if (b[5]) all.get(b[14])?.formats.push(b[15]);
  const unmatched = new Map(history["Only sales"].filter(x=>x[1]>=5 && x[6]==="Title").map(x=>[x[0],x]));
  for (const s of history.Sales) {
    const v=all.get(s[10]);
    if (v) {
      v.titles.add(s[1]);
      if(s[6] || (v.group==="Conflict" && s[8]==="Title")) known.set(s[1],v);
    }
  }
  // Add observed repeat sales even where receipts are missing. Never infer
  // their buy-in cost, nor merge similarly named editions.
  for(const [title] of unmatched) {
    if(known.has(title)) continue;
    const v={id:"sale-"+all.size, name:title.replace(/\b(?:brand new|new\/sealed|factory sealed)\b.*$/i,"").trim(),
      group:"Sales only", orders:null,linked:null,landed:null,shop:"Receipt missing",prior:0,
      lines:[],formats:[],titles:new Set([title])};
    known.set(title,v);
    all.set(v.id,v);
  }
  const seen=new Set();
  for (const row of ledger) {
    const v=known.get(row.title);
    if(!v || !row.recordKey || seen.has(row.recordKey) || row.currency!=="USD" ||
      !Number.isInteger(row.quantity)||row.quantity<=0||!(row.soldFor>0)||row.saleDate>now) continue;
    seen.add(row.recordKey);
    v.lines.push(row);
  }
  const targets=[];
  for(const v of all.values()) {
    const {id,name,group,orders,linked,landed,shop,prior,lines,formats,titles}=v;
    const double=[...formats,...titles].some(t=>/\b(?:[2-9]\s*[x×]?\s*lp|double (?:vinyl|lp)|box\s*set)\b/i.test(t));
    const valid=lines.filter(x=>x.refundAmount===0 && x.retainedQuantity>0)
      .flatMap(x=>Array(Math.min(x.quantity,x.retainedQuantity)).fill(x))
      .sort((a,b)=>a.saleDate.localeCompare(b.saleDate));
    if (valid.length<5) continue;
    const first=valid[0].saleDate,last=valid.at(-1).saleDate,age=elapsed(last,now);
    const count=valid.length;
    const within=days=>valid.filter(x=>elapsed(first,x.saleDate)<days).length;
    const d30=within(30),d45=within(45),d90=within(90);
    const qty=lines.reduce((n,x)=>n+x.quantity,0);
    const refundShare=1-count/qty;
    const item=quartile(valid.map(x=>x.soldFor),.25);
    const net=quartile(valid.map(x=>netBeforePurchase(x,double)),.25);
    const cap=limitFor(net,item);
    const bulk=group!=="Sales only" && group!=="Conflict" && !history.Albums.find(a=>a[24]===id)?.[14];
    const uncertain=bulk || ["Check format","Check condition","Check title"].includes(group) ||
      (group==="Conflict" && !/pink floyd/i.test(name)) ||
      [...titles,...formats].some(t=>/\b(?:[3-9]\s*[x×]?\s*lp|box\s*set)\b/i.test(t));
    const risk=prior>0 || group==="Sales only" || group==="Conflict";
    const size=sizeBatch({d30,d45,d90,count,refundShare,prior:risk,age,uncertain,cap,orders,linked});
    const reason = !cap?"No cost room":uncertain?"Check format or condition":refundShare>.2?"Frequent refunds":
      !size?"Slower turnover":group==="Conflict"?"Receipt mismatch":group==="Sales only"?"Missing receipt":
      prior?"Prior stock":refundShare>.1?"Refunds":age>365?"Older sales":group==="EP / short"?"Short release":
      group==="Album"&&orders&&linked/orders<.55?"Low match rate":"";
    targets.push({id,name,group,shop,orders,linked,landed,count,first,last,d30,d45,d90,
      tenth: count>=10 ? elapsed(first,valid[9].saleDate) : null, item,net,cap,size,reason,
      refundUnits:qty-count,double,variants:[...titles].slice(0,4)});
  }
  return targets.sort((a,b)=> Number(!a.size)-Number(!b.size) ||
    b.size-a.size || b.d30-a.d30 || (a.tenth??9999)-(b.tenth??9999) || b.cap-a.cap);
}

export { matchTarget } from "./match.mjs";
