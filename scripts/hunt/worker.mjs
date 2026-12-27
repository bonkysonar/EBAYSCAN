import {existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync, statSync} from "node:fs";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {makeTargets} from "./targets.mjs";
import {updateBrowserFile} from "./browserFile.mjs";
import {active,browserRows,feeds,mergeGoogle,observation,reconcile,reddit,searchPlan,quoteLeads} from "./discovery.mjs";

const base=join(process.env.LOCALAPPDATA,"RecordScanner");
const out=process.env.HUNT_PATH || join(base,"hunt");
const mode=process.argv[2]??"refresh";
const read=(path,fallback)=>existsSync(path) ? JSON.parse(readFileSync(path,"utf8").replace(/^\uFEFF/,"")):fallback;
function write(file,value) {
  const temp=file+"."+process.pid+".tmp";
  writeFileSync(temp,typeof value==="string"?value:JSON.stringify(value));
  renameSync(temp,file);
}
const dir=dirname(fileURLToPath(import.meta.url));
mkdirSync(out,{recursive:true});
const config=read(join(out,"paths.json"));
if(!config) throw Error("Missing local hunt configuration");
const googleFile=config.google;
const stateFile=join(out,"observations.json");
const lock=join(out,"writing.lock");
const now=Date.now();
const at=new Date(now).toISOString();
function targets() {
  const history=read(config.history);
  const ledger=read(config.ledger);
  const records=makeTargets(history,ledger,at.slice(0,10));
  if(!records.length)throw Error("No usable sales. Retaining the last hunt list.");
  return {records,through:ledger.reduce((d,x)=>x.saleDate>d?x.saleDate:d,"")};
}
function publish(state,doc,{records,through}) {
  const browser=browserRows(doc,state.reddit,now);
  const changes=[...(state.current??[]),...browser.rows];
  let rows=reconcile(state.rows??[],changes,records,now);
  const cached=state.cache??{};
  // Remove a retracted source entry immediately. Never replay an expired
  // detail during a subsequent browser-only refresh.
  rows=rows.map(x=>({...x,closed:!!cached[x.url]?.expired ||
    (x.source==="r/VinylDeals" && state.reddit?.status==="observed" && !browser.rows.some(y=>y.url===x.url))}));
  const checks=[...(state.checks??[]),...browser.checks];
  state.prices=(state.prices??[]).filter(p=>now-Date.parse(p.at)<6*3600000);
  const leads=quoteLeads(active(rows,now),state.prices,now);
  const data={at,through,records,leads,checks};
  const toCheck=leads.filter(l=>l.target && l.source==="Google" && !l.sitewide && !l.checkedRetail &&
    records.some(t=>t.id===l.target && t.size)).slice(0,4).map(l=>l.url);
  const html=readFileSync(join(dir,"board.html"),"utf8").replace("__HUNT_DATA__",()=>JSON.stringify(data).replaceAll("<","\\u003c"));
  const summary={at,mode,through,targets:records.filter(x=>x.size).length,
    leads:data.leads.length,matched:data.leads.filter(x=>x.target).length,checks,toCheck};
  state.rows=rows;
  state.history=[...(state.history??[]),summary].slice(-160);
  write(stateFile,state);
  write(join(out,"hunt.json"),data);
  write(join(out,"Hunt.html"),html);
  if(config.browserCopy===true) {
    try {
      updateBrowserFile(out,process.env.USERPROFILE);
      summary.browserCopy="updated";
    } catch(error) {
      // Keep discovery and the original snapshot working if the copy is locked.
      summary.browserCopy=error.code || "unavailable";
      console.error("Browser copy unchanged. Check the RecordScanner folder under the user profile.");
    }
  }
  console.log(JSON.stringify(summary));
}

async function run() {
  if(mode==="plan"){
    console.log(JSON.stringify({reddit,queries:searchPlan(new Date(now),targets().records),at}));
    return;
  }
  if(!["refresh","capture","render","prices"].includes(mode))throw Error("Expected plan, refresh, capture, prices or render");
  if(existsSync(lock) && now-statSync(lock).mtimeMs>180000)unlinkSync(lock);
  try{writeFileSync(lock,String(process.pid),{flag:"wx"});}
  catch(error){if(error.code==="EEXIST"){console.log("busy");process.exitCode=3;return;}throw error;}
  try{
    let doc=read(googleFile);
    const state=read(stateFile,{cache:{},rows:[]});
    const model=targets();
    if(mode==="prices") {
      const prices=JSON.parse(readFileSync(0,"utf8").replace(/^\uFEFF/,""));
      const pending=state.history?.at(-1)?.toCheck??[];
      if(!Array.isArray(prices)||prices.length>4)throw Error("Expected at most four price checks");
      for(const {url,price,checkedAt} of prices) {
        const age=now-Date.parse(checkedAt);
        if(!pending.includes(url)||!(age>=-60000 && age<900000)||
          !(price===null||(Number.isFinite(price)&&price>0&&price<=2000)))throw Error("Invalid retailer check");
        state.prices=[...(state.prices??[]).filter(x=>x.url!==url),{url,price,at:checkedAt}];
      }
    } else if(mode==="capture") {
      const payload=JSON.parse(readFileSync(0,"utf8").replace(/^\uFEFF/,""));
      if(!Array.isArray(payload)||!payload.length||payload.length>5)throw Error("Expected a small browser batch");
      const pages=payload.map(p=>observation(p,now));
      const post=pages.find(p=>p.url===reddit);
      if(post && (!state.reddit || Date.parse(state.reddit.capturedAt)<=Date.parse(post.capturedAt)))state.reddit=post;
      if(pages.some(p=>p.url!==reddit)) {
        doc=mergeGoogle(doc,pages,now);
        write(googleFile,doc);
        if(JSON.stringify(read(googleFile))!==JSON.stringify(doc))throw Error("Discovery write did not verify");
      }
    } else if(mode==="refresh") {
      state.cache=Object.fromEntries(Object.entries(state.cache).filter(([,d])=>now-Date.parse(d.at)<86400000));
      const network=await feeds(model.records,state.cache,now);
      state.checks=network.checks;
      state.current=network.rows;
    }
    publish(state,doc,model);
  }finally{unlinkSync(lock);}
}
const timer=setTimeout(()=>{console.error("Hunt deadline reached");process.exit(2);},105000);
try {await run();} finally {clearTimeout(timer);}
