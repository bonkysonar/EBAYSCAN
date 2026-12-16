import { describe, expect, it } from "vitest";
import { productResearchRowMatchScore } from "../../scripts/lib/productResearchCuration.mjs";
import { buildActiveSearchProfile, matchActiveListing } from "../lib/arbitrage/activeEbayMatching.mjs";
import { guideLinks, priceScreen } from "../lib/arbitrage/priceScreen.mjs";
import { evaluateOpportunity } from "../lib/arbitrage/evaluateOpportunity.mjs";
import { previousOfferCheck } from "../../scripts/lib/retailHuntHistory.mjs";
import { dailyPriceCheck, currentHistory, guideLookup } from "../../scripts/lib/dailyPriceCheck.mjs";
import { selectResearchCandidates } from "../../scripts/lib/candidatePipeline.mjs";
import { identityToken, prepareDailyReserves } from "../../scripts/lib/dailyReserves.mjs";
import { dailySingle } from "../../scripts/lib/fastResearch.mjs";

const now = "2026-03-01T11:30:00Z", prior = "2026-03-01T09:00:00Z";
const album = "North Shore Best of the Shore";
const offer = { id:"a",artist:"North Shore",title:"Best of the Shore",condition:"new/sealed",barcode:"036000291452",
  sourceListingTitle:album + " Walmart Exclusive Vinyl",sourceCurrency:"USD",sourceCountry:"US",available:true,
  purchasePrice:10,sourceId:"retail",sourceUrl:"https://example.org/products/shore",requireFastTurn:true,
  physicalFormatConfirmed:true,identityStatus:"resolved",purchaseOfferVerification:"direct_retailer" };
const guide = {artist:offer.artist,title:offer.title,edition:offer.sourceListingTitle,barcode:offer.barcode,
  asOf:prior,source:"licensed",currency:"USD",delivered:50,condition:"new_sealed"};
describe("pressing proof across windows and active supply",()=>{
  it("requires a literal format-word title in album position even when a search supplied the artist",()=>{
    const record = {...offer,title:"Records",sourceListingTitle:"North Shore - Records [New Vinyl LP]",researchRunQuery:"North Shore Records"};
    for (const bad of ["Other Title by North Shore (Record, 2020)","North Shore Other Album Vinyl Records"]) {
      expect(productResearchRowMatchScore(record,bad)).toBe(0);
      expect(matchActiveListing(bad,buildActiveSearchProfile(record)).matched).toBe(false);
    }
    expect(productResearchRowMatchScore(record,record.sourceListingTitle)).toBeGreaterThan(.85);
    expect(productResearchRowMatchScore(record,"Records by North Shore (Record, 2020)")).toBeGreaterThan(.85);
  });
  it("reserves album slots for LPs including full-length 45 RPM editions",()=>{
    for (const title of ['Example 45 First Song / Second Song','Vinyl single','East b/w West','7" Reissue'])
      expect(dailySingle({title})).toBe(true);
    for (const title of ["Single LP","45 RPM 2 LP","An Album At 45 RPM"]) expect(dailySingle({title})).toBe(false);
  });
  it.each(["Volumes 1 & 2","Vol. II","Vols I + II","Part Two","2LP","Double Vinyl","2 x Vinyl Records",
    "3 LPs","50th Ann.","Blue","Signed","4006381333931"])("excludes %s",variant=>{
    const title = offer.sourceListingTitle + " " + variant;
    expect(productResearchRowMatchScore(offer,title)).toBe(0);
    expect(matchActiveListing(title,buildActiveSearchProfile(offer)).matched).toBe(false);
  });
  it("requires the retailer or equivalent code and still rejects conflicts",()=>{
    expect(productResearchRowMatchScore(offer,album+" Vinyl")).toBe(0);
    expect(productResearchRowMatchScore(offer,album+" Target Exclusive LP 036000291452")).toBe(0);
    expect(productResearchRowMatchScore(offer,album+" LP 0036000291452")).toBeGreaterThan(.85);
    expect(productResearchRowMatchScore(offer,offer.sourceListingTitle)).toBeGreaterThan(.85);
  });
});
describe("daily price checks",()=>{
  it("limits the token retry to transport failures",async()=>{
    for (const [reason,count] of [["eBay application-token request failed: fetch failed",2],["HTTP 401",1],["HTTP 429",1]]) {
      let requests=0;
      await identityToken({},async()=>{requests++;return {available:false,reason}});
      expect(requests).toBe(count);
    }
  });
  it("prepares marketplace reserves before freezing and refuses changed profiles, prices or unavailable detail",async()=>{
    const base={...offer,sourceId:"ebay-purchase",title:"Records [New Vinyl LP]",sourceListingTitle:"North Shore - Records [New Vinyl LP]",
      ebayItemId:"test",productIdentityVerification:"summary_only"};
    const verified = {...base,title:"Records",productIdentityVerification:"detail_aspects",identitySource:"ebay_detail_aspects",sourceRemainingQuantity:39};
    const run=async change=>{
      const discovery=[base,{...offer,id:"retail"}];
      const ids=await prepareDailyReserves(["a","retail"],discovery,{env:{},token:async()=>({available:true}),
        verify:async()=>({candidates:change?[{...verified,...change}]:[base]})});
      return {ids,discovery};
    };
    const result=await run({});
    expect(result.ids).toEqual(["a","retail"]);
    expect(result.discovery[0]).toMatchObject({title:"Records",releaseIdentityStatus:"resolved",sourceRemainingQuantity:39});
    for (const diff of [null,{title:"Another Album"},{purchasePrice:9},{ebayItemId:"other"},{sourceUrl:"other"}])
      expect((await run(diff)).ids).toEqual(["retail"]);
  });
  it("restricts the private guide to exact current US sealed copies without mixing sales",()=>{
    for(const diff of [{asOf:"2025-01-01"},{asOf:"2027-03-01"},{artist:"Other"},{edition:album+" Vol II Walmart Exclusive Vinyl"},
      {edition:album+" Vinyl"},{source:"scrape"},{condition:"used"},{barcode:"4006381333931"},{url:"private"},{currency:"CAD"}])
      expect(guideLookup([{...guide,...diff}],now)(offer)).toBeNull();
    expect(guideLookup([guide,{...guide,delivered:42}],now)(offer)).toBe(42);
    const hint = dailyPriceCheck(offer,now,42,"lower");
    expect(hint).toEqual({change:"lower",own:false,guide:true,margin:"possible"});
    expect(["REVIEW","REJECT","WATCH"]).toContain(evaluateOpportunity({...offer,dailyPriceCheck:hint},{},now).decision);
  });
  it("uses the lower hint and drops stale or weak history",()=>{
    const soldEvidence = {source:"local-own-sales-history",status:"validated",artistMatchConfirmed:true,
      albumMatchConfirmed:true,editionMatchConfirmed:true,condition:"new_sealed",unitsSold90Days:3,
      capturedAt:prior,latestSaleDate:prior,conservativeResalePrice:16};
    expect(currentHistory({createdAt:prior},now)).toBe(true);
    expect(currentHistory({createdAt:"2026-02-20"},now)).toBe(false);
    expect(currentHistory(null,now)).toBe(false);
    expect(dailyPriceCheck({...offer,soldEvidence},now,45,"new").margin).toBe("short");
    for (const diff of [{editionMatchConfirmed:false},{unitsSold90Days:1},{capturedAt:"2026-02-20"}])
      expect(dailyPriceCheck({...offer,soldEvidence:{...soldEvidence,...diff}},now,null,"new").margin).toBe("unknown");
  });
  it("compares unselected discoveries, respects eBay expiry and ranks price drops first",()=>{
    const check = previousOfferCheck([{phase:"scan",createdAt:prior,discoveryCandidates:[offer]}],now);
    expect(check.change(offer)).toBe("unchanged");
    expect(check.change({...offer,purchasePrice:11})).toBe("higher");
    expect(check.change({...offer,purchasePrice:9})).toBe("lower");
    expect(check.change({...offer,shopifyVariantTitle:"Pink"})).toBe("new");
    const market = {...offer,sourceId:"ebay-purchase"};
    expect(previousOfferCheck([{phase:"scan",createdAt:"2026-03-01T01:00:00Z",discoveryCandidates:[market]}],now).change(market)).toBe("new");
    const rows=["unchanged","lower"].map((change,i)=>({...offer,id:String(i),title:"Shore Album "+i,
      dailyPriceCheck:dailyPriceCheck(offer,now,50,change)}));
    const result=selectResearchCandidates(rows,{profitHunt:true,dailySchedule:true,demandFirst:true,limit:1,now});
    expect(result.selected[0].id).toBe("1");
  });
  it("inverts both cost thresholds and links to the new sold filter",()=>{
    const {scenario,annualItemTarget,landedCost,deliveredTarget}=priceScreen(offer,43);
    expect(annualItemTarget).toBeCloseTo(landedCost+6);
    expect(priceScreen(offer,deliveredTarget).scenario.clears).toBe(true);
    expect(priceScreen({...offer,purchasePrice:scenario.ceiling},43).scenario.clears).toBe(true);
    expect(priceScreen({...offer,purchasePrice:scenario.ceiling+.01},43).scenario.clears).toBe(false);
    const links=guideLinks("A & B",offer.barcode);
    expect(new URL(links[0][1]).searchParams.get("LH_Sold")).toBe("1");
    expect(new URL(links[1][1]).searchParams.get("_nkw")).toBe(offer.barcode);
  });
});
