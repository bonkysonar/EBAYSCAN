import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {updateBrowserFile} from "./browserFile.mjs";
import vm from "node:vm";
import {sizeBatch,limitFor,netBeforePurchase,makeTargets,matchTarget} from "./targets.mjs";
import {observation,mergeGoogle,active,reconcile,readWordpress,browserRows,reddit,searchPlan,quoteLeads} from "./discovery.mjs";
import {webSaleDiscovery} from "../lib/webSaleDiscovery.mjs";

const h=3600000,at="2026-12-26T19:00:00.000Z",now=Date.parse(at);
test("browser copy refreshes only the finished snapshot without replacing unrelated files",t=>{
  const root=mkdtempSync(join(tmpdir(),"rs-hunt-test-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const source=join(root,"private");
  const folder=join(root,"RecordScanner");
  const file=join(folder,"hunt.json");
  mkdirSync(source);
  writeFileSync(join(source,"paths.json"),"private settings");
  writeFileSync(join(source,"observations.json"),"worker state");
  for(const n of [1,2]){
    const value=JSON.stringify({at,records:[{id:n}],leads:[]});
    writeFileSync(join(source,"hunt.json"),value);
    updateBrowserFile(source,root);
    assert.deepEqual(readdirSync(folder),["hunt.json"]);
    assert.equal(readFileSync(file,"utf8"),value);
  }
  writeFileSync(file,"{}");
  assert.throws(()=>updateBrowserFile(source,root),/Unrecognized/);
  assert.equal(readFileSync(file,"utf8"),"{}");
});
const strong={count:50,d30:50,d45:50,d90:50,age:12,orders:50,linked:50,refundShare:0,cap:18};
test("batch sizes require observed volume, coverage and condition",()=>{
  assert.equal(sizeBatch(strong),50);
  for(const [n,qty] of [[2,0],[5,5],[10,10],[19,10],[20,20],[45,20]]){
    assert.equal(sizeBatch({...strong,d30:n,d45:n,d90:n,count:n,orders:n,linked:n}),qty);
  }
  for(const change of [{prior:1},{age:366},{refundShare:.15},{linked:10}])assert.equal(sizeBatch({...strong,...change}),5);
  for(const change of [{age:731},{uncertain:true},{refundShare:.3},{cap:0}])assert.equal(sizeBatch({...strong,...change}),0);
});
test("cash, return and spread floors survive rounding",()=>{
  for(let i=5;i<=800;i++) {
    const net=i/10, item=net+1;
    const cap=limitFor(net,item);
    if(cap)assert.ok(cap<=item-6 && (net-cap)>=6.9999 && (net-cap)/cap>=.29999);
  }
  assert.equal(limitFor(40,20.13),14);
  assert.equal(limitFor(20.9,30),13.75);
  assert.equal(limitFor(3,12),0);
});
const sale={title:"Unit Test - Self Titled LP New",quantity:1,soldFor:25,shippingPaid:4,currency:"USD",saleDate:"2026-10-20",
  refundAmount:0,retainedQuantity:1,ebaySaleFees:4,ebayAdFees:1};
test("line-level shipping and actual fees are charged once, double LP costs more",()=>{
  assert.equal(netBeforePurchase(sale,false),netBeforePurchase({...sale,quantity:2,shippingPaid:8,ebaySaleFees:8,ebayAdFees:2},false));
  assert.ok(netBeforePurchase(sale,true)<netBeforePurchase(sale,false));
  assert.ok(netBeforePurchase({...sale,ebayAdFees:5},false)<netBeforePurchase(sale,false));
});
test("refunds, duplicate keys, currency and sale dates",()=>{
  const ledger=Array.from({length:10},(_,i)=>({...sale,recordKey:"k"+i,saleDate:"2026-10-"+(10+i)}));
  ledger.push(ledger[0],{...sale,recordKey:"refund",refundAmount:2},{...sale,recordKey:"euro",currency:"EUR"});
  const [x]=makeTargets({Albums:[],Sales:[],Purchases:[],"Only sales":[[sale.title,10,null,null,null,null,"Title"]]},ledger,"2026-12-26");
  assert.equal(x.count,10);assert.equal(x.tenth,9);assert.equal(x.refundUnits,1);assert.equal(x.size,5);
});
test("an artist alone cannot match a self-titled LP or a CD",()=>{
  const t={name:"Bon Iver / Bon Iver",id:"1"};
  assert.equal(matchTarget("[Amazon] Bon Iver - Blood Bank $11.99",[t]),null);
  assert.equal(matchTarget("Bon Iver – Bon Iver CD",[t]),null);
  assert.equal(matchTarget("Bon Iver – Bon Iver LP",[t]),t);
  assert.equal(matchTarget("Bon Iver – Bon Iver LP",[t,t]),null);
});
const google={url:"https://www.google.com/search?q=vinyl%20clearance",query:"vinyl clearance",capturedAt:at,status:"observed",
  links:[{text:"LP sale",url:"https://vinyl.example.com/collections/sale?utm_campaign=a"}]};
test("browser document reaches scanner, rejecting unsafe and stale URLs",()=>{
  const page=observation(google,now);
  const doc=mergeGoogle(null,[page,page],now);
  assert.equal(doc.pages.length,1);
  const parsed=webSaleDiscovery(doc,[{id:"shop",baseUrl:"https://vinyl.example.com"}],now);
  assert.deepEqual(parsed.sourceUrls.shop,["https://vinyl.example.com/collections/sale"]);
  assert.equal(mergeGoogle(doc,[],now+25*h).pages.length,0);
  for(const url of ["http://localhost/","https://example.com","https://www.google.com/search?q=other"])assert.throws(()=>observation({...google,url},now));
  assert.throws(()=>observation({...google,status:"access_failed"},now));
  assert.throws(()=>observation({...google,url:reddit},now));
  assert.equal(observation({...google,links:[{url:"javascript:alert(1)",text:"Click me"}]},now).links.length,0);
  assert.equal(browserRows(doc,null,now+7*h).rows.length,0);
});
test("rotation, expired offers, repeated prices and changed prices",()=>{
  const titles=[{name:"Example / A Release",cap:9,size:10,reason:""}];
  assert.notDeepEqual(searchPlan(new Date(now),titles),searchPlan(new Date(now+2*h),titles));
  const row={source:"test",url:"https://vinyl.example.com/album",title:"Example – A Release",price:12,at};
  const one=reconcile([],[row],[],now);
  const later=now+7*h,seen={...row,at:new Date(later).toISOString()};
  const again=reconcile(one,[seen],[],later);
  assert.equal(active(again,later).length,0);
  assert.equal(active(reconcile(again,[{...seen,price:10}],[],later),later).length,1);
  assert.equal(active(reconcile(one,[{...seen,title:"Expired deal"}],[],later),later).length,0);
  assert.equal(active([{...one[0],closed:true}],now).length,0);
});
test("WordPress access failures differ from real empty feeds",()=>{
  assert.throws(()=>readWordpress("<html>Too many requests</html>"));
  assert.deepEqual(readWordpress("<rss><channel></channel></rss>"),[]);
});
test("only exact URL quotes under six hours old supplement search results",()=>{
  const rows=[{url:"https://shop.example.com/a"},{url:"https://shop.example.com/b"}];
  const quotes=[{at,price:19.99,url:rows[0].url}];
  const results=quoteLeads(rows,quotes,now);
  assert.equal(results[0].price,19.99);
  assert.equal(results[1].price,undefined);
  assert.equal(quoteLeads(rows,quotes,now+6*h)[0].price,undefined);
});
test("checkout calculator limits, inventory, tax and freight",()=>{
  const board=readFileSync(new URL("board.html",import.meta.url),"utf8");
  const program=board.split("<script>")[1].split("</script>")[0];
  const context=vm.createContext({document:{getElementById:()=>({value:"",textContent:'{"records":[],"leads":[],"checks":[]}'}),querySelectorAll:()=>[]},setInterval(){}});
  vm.runInContext(program,context);
  const c={hand:3,max:4,ship:4,tax:10,price:8};
  const x={size:10,cap:10};
  assert.ok(context.quote(x,c)[0].includes("4 copies max · $8.18 shelf max · $40.00"));
  assert.ok(context.quote(x,{...c,price:8.19})[1]);
  assert.ok(context.quote(x,{...c,hand:10})[1]);
  assert.ok(context.quote(x,{...c,max:0})[1]);
  assert.ok(context.quote(x,{...c,ship:100})[1]);
  assert.equal(context.groupLeads([{target:"a",price:13},{target:"a",price:10}])[0].offers[0].price,10);
});
