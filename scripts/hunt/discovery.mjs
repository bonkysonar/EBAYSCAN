import {extractVinylPriceDropCards, parseVinylPriceDropDetail} from "../lib/dealSourceAdapters.mjs";
import {parseSlickdealsFeed, SLICKDEALS_FEED_URLS} from "../lib/dealFeedDiscovery.mjs";
import {publicDiscoveryUrl, webSaleDiscovery} from "../lib/webSaleDiscovery.mjs";
import {decodeHtmlEntities} from "../lib/retailListingParsing.mjs";
import {matchTarget} from "./targets.mjs";

const hour=3600000;
export const reddit="https://www.reddit.com/r/VinylDeals/new/";
export function searchPlan(date,targets) {
  const time = new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"2-digit",hourCycle:"h23",day:"numeric",month:"numeric",year:"numeric"});
  const parts=Object.fromEntries(time.formatToParts(date).map(x=>[x.type,x.value]));
  const pacificDay=Date.UTC(+parts.year,+parts.month-1,+parts.day)/86400000;
  const tick=pacificDay*9+Math.floor(Number(parts.hour)/2);
  const month=date.toLocaleDateString("en-US",{month:"long",year:"numeric",timeZone:"America/Los_Angeles"});
  const themes=["vinyl clearance 30% off records US","vinyl records warehouse blowout sale label store US",
    "vinyl LP extra discount clearance sale record store US","vinyl sitewide sale code buy two get one records US",
    "Blue Note vinyl sale 30% off jazz records US","vinyl 40% off storewide sale LP label US"];
  const focus=targets.filter(t=>t.size && (t.cap>=7 || t.d45>=20));
  const title=focus[Math.floor(tick/2)%focus.length]?.name?.replace(" / "," ");
  return [themes[tick%themes.length]+" "+month,
    tick%2 && title ? title+' vinyl LP sale deal -ebay -discogs' :
    themes[(tick+3)%themes.length]+" "+month];
}
function recent(t,now,hours) {
  const delta=now-Date.parse(t);
  return Number.isFinite(delta) && delta>=-300000 && delta<hours*hour;
}
export function observation(page,now) {
  const url=publicDiscoveryUrl(page.url);
  if(!url || !recent(page.capturedAt,now,1) || !["observed","access_failed"].includes(page.status) ||
    !Array.isArray(page.links) || page.links.length>60) throw Error("Invalid browser observation");
  const parsed=new URL(url);
  const isReddit=url===reddit;
  const query=isReddit?"r/VinylDeals":parsed.searchParams.get("q")?.trim();
  if(!isReddit && (parsed.hostname!=="www.google.com" || parsed.pathname!=="/search" ||
    !query || query!==page.query || query.length>230 || !/vinyl|records|\blp\b/i.test(query))) throw Error("Invalid Google search");
  const links=[];
  for(const row of page.links) {
    const address=publicDiscoveryUrl(row.url);
    const text=typeof row.text==="string" ? row.text.replace(/\s+/g," ").trim().slice(0,250) : "";
    if(!address || !text || text.length<4) continue;
    const host=new URL(address).hostname;
    if(isReddit && !/^https:\/\/(?:www\.)?reddit\.com\/r\/vinyldeals\/comments\/[a-z0-9]+\//i.test(address)) continue;
    if(!isReddit && /(^|\.)(?:google|facebook|instagram|youtube|tiktok|ebay|pinterest|reddit)\.com$/i.test(host))continue;
    if(!links.some(l=>l.url===address)) links.push({url:address,text});
  }
  if(page.status==="access_failed" && links.length) throw Error("Failed reads cannot supply leads");
  if(isReddit && page.status==="observed" && !links.length) throw Error("Reddit needs visible posts or access_failed");
  return {query,url:isReddit?reddit:"https://www.google.com/search?q="+encodeURIComponent(query),
    capturedAt:page.capturedAt,status:page.status,links};
}

export function mergeGoogle(old,pages,now) {
  if(old) webSaleDiscovery(old,[],now);
  const all=[...(old?.pages??[]),...pages.filter(p=>p.url!==reddit)].filter(p=>recent(p.capturedAt,now,24));
  const unique=new Map();
  for(const p of all.sort((a,b)=>Date.parse(a.capturedAt)-Date.parse(b.capturedAt))) {
    const key=p.query+" "+p.status;
    unique.delete(key);
    unique.set(key,p);
  }
  const doc={version:1,captureMethod:"visible_browser",pages:[...unique.values()].slice(-40)};
  webSaleDiscovery(doc,[],now);
  return doc;
}

function plain(s) {
  return decodeHtmlEntities(s.replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]*>/g," ")).trim();
}
export function readWordpress(xml) {
  if(!/<rss\b/.test(xml)||!xml.includes("</channel>")||!xml.includes("</rss>")) throw Error("Incomplete WordPress feed");
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([,s])=>{
    const tag=k=>plain(s.split("<"+k+">")[1]?.split("</"+k+">")[0]??"");
    return {title:tag("title"),url:tag("link"),published:tag("pubDate")};
  });
}
async function request(url) {
  const timeout=AbortSignal.timeout(9000);
  const res=await fetch(url,{signal:timeout,redirect:"error",headers:{"user-agent":"RecordScanner/1.0 (private vinyl feed reader)"}});
  if(!res.ok)throw Error("HTTP "+res.status);
  const chunks=[];
  let n=0;
  for await(const chunk of res.body) {
    if((n+=chunk.length)>2500000)throw Error("Unexpected feed size");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
export async function feeds(targets,cache,now,get=request) {
  const checks=[],rows=[],at=new Date(now).toISOString();
  const check=async(name,read)=>{
    try {
      const {items,info}=await read();
      rows.push(...items.map(x=>({...x,source:name,at})));
      checks.push({name,at,ok:true,info});
    } catch(err) {checks.push({name,at,ok:false,info:err.message.slice(0,55)});}
  };
  const prices=async(sitewide)=>{
    const origin="https://vinylpricedrop.com";
    const url=sitewide?origin+"/deals/type/sitewide":origin+"/";
    const cards=extractVinylPriceDropCards(await get(url),url).filter(x=>x.detailUrl.startsWith(origin+"/deals/")).slice(0,70);
    if(!cards.length)throw Error("No readable cards");
    const pending=[],items=[];
    let expired=0,failed=0;
    for(const c of cards) {
      const cached=cache[c.detailUrl];
      if(!cached || cached.title!==c.title || !recent(cached.at,now,sitewide||matchTarget(c.title,targets)? .45:2))
        pending.push(c);
    }
    // One fetch per detail at most. Keep one bad page out of the critical path.
    const workers=async()=>{
      while(pending.length) {
        const c=pending.shift();
        try {
          const html=await get(c.detailUrl);
          if(!/<h1\b/i.test(html) || /captcha|verify you are human|just a moment/i.test(html))throw Error("Unavailable detail");
          const d=parseVinylPriceDropDetail(html,c.detailUrl,c.title);
          cache[c.detailUrl]={title:c.title,at,expired:d.expired,price:sitewide?null:d.currentPrice};
        }catch{failed++;}
        await new Promise(r=>setTimeout(r,280));
      }
    };
    await Promise.all([workers(),workers()]);
    for(const c of cards) {
      const d=cache[c.detailUrl];
      if(!d || d.title!==c.title || !recent(d.at,now,sitewide||matchTarget(c.title,targets)? .45:2))continue;
      if(d.expired){expired++;continue;}
      items.push({title:d.title,url:c.detailUrl,price:d.price,sitewide,checked:d.at});
    }
    if(failed===cards.length)throw Error("Detail reads unavailable");
    return {items,info:cards.length+" cards, "+expired+" expired, "+failed+" missed"};
  };
  await Promise.all([
    check("Vinyl Price Drop",()=>prices(false)),
    check("VPD sales",()=>prices(true)),
    check("Cheap Vinyl",async()=>{
      const all=readWordpress(await get("https://cheapvinyl.wordpress.com/category/deals/feed/"));
      const items=all.filter(x=>recent(x.published,now,24));
      return {items,info:items.length+" fresh posts in Deals"};
    }),
    check("Slickdeals",async()=>{
      const items=parseSlickdealsFeed(await get(SLICKDEALS_FEED_URLS[0])).filter(x=>!x.expired &&
        /\bvinyl\b/i.test(x.title) && recent(x.publishedAt,now,24)).map(x=>({
        title:x.title,url:x.discussionUrl,price:x.price,published:x.publishedAt
      }));
      return {items,info:items.length+" fresh posts"};
    })
  ]);
  return {rows,checks};
}

export function browserRows(doc,redditPage,now) {
  const rows=[],checks=[];
  for(const [name,pages] of [["Google",doc?.pages??[]],["r/VinylDeals",redditPage?[redditPage]:[]]]) {
    const fresh=pages.filter(p=>recent(p.capturedAt,now,6));
    const last=fresh.at(-1);
    checks.push({name,at:last?.capturedAt,ok:last?.status==="observed",info:last?.status==="access_failed"?
      "Access failed":!last?"Awaiting browser":fresh.filter(p=>p.status==="observed").length+" reads in 6h"});
    for(const p of fresh) if(p.status==="observed") {
      for(const l of p.links)rows.push({source:name,title:l.text,url:l.url,at:p.capturedAt,query:p.query});
    }
  }
  return {rows,checks};
}

// Keep the first sighting through repeated scans. An unchanged lead never
// becomes new just because its source was read again.
export function reconcile(prev,rows,targets,now) {
  const map=new Map(prev.filter(x=>recent(x.last,now,168)).map(x=>[x.url,x]));
  for(const row of rows) {
    const url=publicDiscoveryUrl(row.url);
    if(!url || !recent(row.at,now,24))continue;
    if(/\b(expired|sold out|out of stock|deal over|vinyl flooring|vinyl siding|sticker|turntable|storage|slipmat|sheet music|adhesive|gift card)\b/i.test(row.title)) {
      map.delete(url); continue;
    }
    const old=map.get(url);
    if(old && Date.parse(old.last)>Date.parse(row.at))continue;
    const sitewide=!!row.sitewide || /\b(clearance|sale|sitewide|storewide|blowout|warehouse sale|code|discount|bogo)\b|\d+%\s*off\b/i.test(row.title+" "+new URL(url).pathname.replace(/[-_/]/g," "));
    const price=row.price??(sitewide?null:Number(row.title.match(/\$\s*(\d+(?:\.\d{1,2})?)\b/)?.[1])||null);
    const improved=old && price>0 && old.price>price;
    const first=!old || improved ? row.at:old.first;
    const target=matchTarget(row.title,targets);
    map.set(url,{url,source:row.source,title:row.title,first,last:row.at,checked:row.checked??row.at,price,sitewide,
      published:row.published??null,target:target?.id??null,query:row.query,improved:!!improved || !!old?.improved});
  }
  return [...map.values()].sort((a,b)=>Date.parse(b.first)-Date.parse(a.first)).slice(0,3000);
}

export function active(rows,now) {
  return rows.filter(x=>!x.closed && recent(x.first,now,x.sitewide?24:6) && recent(x.last,now,6) &&
    recent(x.checked,now,6) && (!x.published || recent(x.published,now,24)));
}

export function quoteLeads(rows,prices,now) {
  return rows.map(row=>{
    const p=prices.find(p=>p.url===row.url && recent(p.at,now,6));
    return p?{...row,price:p.price,checkedRetail:p.at}:row;
  });
}
