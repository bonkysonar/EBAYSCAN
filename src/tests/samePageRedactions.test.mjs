import { expect, it } from "vitest";
import { assessSoldCapture, mergeSoldCaptures } from "../../scripts/lib/soldCaptureQuality.mjs";
import { bestEvidenceForEntry } from "../../scripts/lib/productResearchCuration.mjs";

const now = new Date("2026-12-15T17:00:00Z");
const row = (name, i) => ({
  cells:[name,"Edit","$40.00","$0.00","25","$1,000.00","–","Jun 8, 2026"],
  ...(i ? {itemUrl:"https://www.ebay.com/itm/"+(100000000000+i)} : {listingLinkUnavailable:true}),
});
function sample() {
  const rows = Array.from({length:12},(_,i)=>row("Artist Album Vinyl "+i,i+1));
  rows[5]=row("Artist Album Vinyl");
  rows[6]=row("Artist Album Vinyl");
  const url="https://www.ebay.com/sh/research?keywords=Artist+Album&categoryId=176985&conditionId=1000&tabName=SOLD&limit=10&offset=10";
  return {query:"Artist Album",url,rows,capturedAt:"2026-12-15T16:00:00Z",captureMethod:"visible_browser",
    complete:true,completePagination:true,condition:"New",category:"Vinyl Records",
    observedWindow:{startDate:"2025-12-15",endDate:"2026-12-15"},
    recheckedPage:{url:url.replace("offset=10","offset=0"),capturedAt:"2026-12-15T16:05:00Z",rows:structuredClone(rows.slice(0,10))}};
}

it("accepts a confirmed same-page ambiguity for collection only, never for price or velocity",()=>{
  const page=sample();
  const first={...page,recheckedPage:undefined};
  expect(assessSoldCapture(first,now).searchComplete).toBe(false);
  const saved=mergeSoldCaptures([first],[page],now).find(p=>p.captureAssessment.searchComplete);
  expect(saved.captureAssessment).toMatchObject({collectionOnly:true,windowVerified:false,searchComplete:true,status:"collected_unpriced",repairs:[]});
  expect(saved.capturedAt).toBe(first.capturedAt);
  const result=bestEvidenceForEntry({id:"test",artist:"Artist",title:"Album",requireFastTurn:true},
    {findId:"test",runs:[saved]},now,{exactEntry:true});
  expect(result).toMatchObject({rows:[],status:"no_rows",annualListingBenchmark:null,sales365Days:null});
});

it("distinguishes coincident displayed values by actual listing ID outside the rechecked page",()=>{
  const page = sample();
  page.rows[11].cells = [...page.rows[10].cells];
  expect(assessSoldCapture(page,now)).toMatchObject({status:"collected_unpriced",windowVerified:false});
  page.rows[11].itemUrl = page.rows[10].itemUrl + "?ref=other";
  expect(assessSoldCapture(page,now).searchComplete).toBe(false);
  delete page.rows[11].itemUrl;
  page.rows[11].listingLinkUnavailable = true;
  expect(assessSoldCapture(page,now).searchComplete).toBe(false);
});

it("still blocks mismatched or partial rechecks, different pages, real link duplicates and bad filters",()=>{
  for (const mutate of [
    p=>delete p.recheckedPage,
    p=>p.recheckedPage.rows.pop(),
    p=>p.recheckedPage.rows[0].cells[0]="changed",
    p=>p.recheckedPage.capturedAt=p.capturedAt,
    p=>p.recheckedPage.url=p.url,
    p=>p.recheckedPage.url+="&offset=0",
    p=>p.recheckedPage.capturedAt=now.toISOString(),
    p=>{p.rows[6].cells[6]="different";p.recheckedPage.rows=structuredClone(p.rows.slice(0,10));},
    p=>{p.rows[5].cells[7]=p.rows[6].cells[7]="Dec 10, 2026";p.recheckedPage.rows=structuredClone(p.rows.slice(0,10));},
    p=>p.recheckedPage.url=p.recheckedPage.url.replace("Artist","Other"),
    p=>p.rows[11]=structuredClone(p.rows[5]),
    p=>p.rows[11]=structuredClone(p.rows[10]),
    p=>{p.rows[5].itemUrl=p.rows[6].itemUrl="https://www.ebay.com/itm/100000000099";p.recheckedPage.rows=structuredClone(p.rows.slice(0,10));},
    p=>p.completePagination=false,
    p=>p.condition="Used",
  ]) {
    const page=sample();mutate(page);
    expect(assessSoldCapture(page,now).searchComplete, String(mutate)).toBe(false);
  }
});
