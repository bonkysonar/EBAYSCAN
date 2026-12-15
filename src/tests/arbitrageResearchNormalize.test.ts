import { describe, expect, it } from "vitest";
import { buildNewVinylResearchUrl, buildResearchKeywordVariants, buildResearchKeywords, normalizeResearchTitle } from "../lib/arbitrage/normalizeResearch";
import {
  buildEbayProductResearchUrl,
  buildEbayPublicSoldUrl,
  buildSoldResearchLinks,
  buildSoldResearchQueryVariants,
  buildBaseResearchQuery,
} from "../lib/arbitrage/soldResearchLinks.mjs";

describe("arbitrage research normalization", () => {
  it("keeps a lead already named in the title without repeating a full guest credit", () => {
    const artist = "Sample Singer With Guest One And Guest Two";
    const query = (title: string) => buildSoldResearchQueryVariants({ artist, title })[0].query;
    expect(query("Sample Singer On Tour: Live Show Exclusive LP")).toBe("Sample Singer On Tour Live Show");
    expect(query("Sample Singers On Tour")).toBe(artist + " Sample Singers On Tour");
    expect(query("On Tour")).toBe(artist + " On Tour");
  });
  it("omits a series imprint and keeps a single-word soundtrack identifiable", () => {
    const query = (artist: string, title: string) => buildSoldResearchQueryVariants({artist,title})[0].query;
    expect(query("Sample Artist", "Ocean Air (Pacific Jazz) LP (Tone Poet Vinyl Series)")).toBe("Sample Artist Ocean Air");
    expect(query("Sample Artist", "A Story (Pacific Jazz)")).toContain("Pacific Jazz");
    expect(query("Various Artists","Friends Soundtrack")).toBe("Friends Soundtrack");
    expect(query("Various Artists","Friends")).toBe("Friends");
    expect(query("Sample Artist","Friends Soundtrack")).toBe("Sample Artist Friends");
  });
  it("preserves recovered album names and does not turn a missing artist into a null keyword", () => {
    expect(buildBaseResearchQuery(null, "Pavement Watery Domestic LP")).toBe("Pavement Watery Domestic");
    for (const [artist, title, expected] of [
      ["Grateful Dead", "In The Dark (Colored Vinyl) Vinyl LP", "Grateful Dead In The Dark"],
      ["10CC", "The Original Soundtrack LP", "10CC The Original Soundtrack"],
      ["Tara Clerkin Trio", "On The Turning Ground (Colored Vinyl) Vinyl LP - Turntable Lab Exclusive", "Tara Clerkin Trio On The Turning Ground"],
      ["Sevendust", "Truth Killer Only Best Buy", "Sevendust Truth Killer"],
      ["Seether", "Surface Seems So Far Explicit Content", "Seether Surface Seems So Far"],
    ]) expect(buildSoldResearchQueryVariants({ artist, title })[0].query).toBe(expected);
    expect(buildSoldResearchQueryVariants({ artist: "Artist", title: "Album Dark Blue Vinyl LP" })[0].query).toBe("Artist Album");
  });
  it("searches the album without a format-anchored named variant while retaining its pressing identity", () => {
    for (const [artist, title, expected] of [
      ["Bartees Strange", "Live Forever Exclusive LP (Pinwheel)", "Bartees Strange Live Forever"],
      ["Bartees Strange", "Live Forever Exclusive LP (Split)", "Bartees Strange Live Forever"],
      ["State Champs", "Kings Of The New Age Exclusive LP (Starfruit)", "State Champs Kings Of The New Age"],
      ["Structures", "Life Through a Window Vinyl (Extinction)", "Structures Life Through a Window"],
      ["Between The Buried And Me", "Colors II Vinyl (Trans Green + White Galaxy)", "Between The Buried And Me Colors II"],
    ]) {
      const candidate = { artist, title };
      expect(buildSoldResearchQueryVariants(candidate)[0].query).toBe(expected);
      expect(candidate.title).toBe(title);
    }
    expect(buildSoldResearchQueryVariants({ artist: "David Bowie", title: "Scary Monsters (And Super Creeps) LP" })[0].query).toBe("David Bowie Scary Monsters And Super Creeps");
  });

  it("removes trailing color labels anchored to a record format, without deleting album words", () => {
    for (const title of ["Ship To Shore 2LP - Color (Autographed)", "Ship To Shore 2LP (Color)", "Ship To Shore LP - Colour", "Ship To Shore 2xLP - Colored"]) {
      expect(buildSoldResearchQueryVariants({ artist: "Richard Thompson", title })[0].query).toBe("Richard Thompson Ship To Shore");
    }
    for (const title of ["Color", "The Colour And The Shape", "Living Color LP"]) {
      expect(buildSoldResearchQueryVariants({ artist: "Artist", title })[0].query).toBe(`Artist ${title.replace(/ LP$/, "")}`);
    }
  });

  it("removes retail and soundtrack noise from soundtrack listings", () => {
    expect(normalizeResearchTitle("Top Gun OST Original Motion Picture Soundtrack Music On Vinyl Was/EA")).toBe("Top Gun");
    expect(normalizeResearchTitle("$13.99 | Top Gun (Original Motion Picture Soundtrack) (Vinyl) at Amazon")).toBe("Top Gun");
    expect(buildResearchKeywords("", "Dirty Dancing Soundtrack (Walmart )")).toBe("Dirty Dancing");
    expect(buildResearchKeywordVariants("", "Dirty Dancing Soundtrack (Walmart )")).toEqual([
      "Dirty Dancing",
    ]);
  });

  it("builds concise artist and album keywords", () => {
    expect(buildResearchKeywords("Public Enemy", "It Takes A Nation Of Millions To Hold Us Back 2LP Limited Red Vinyl")).toBe(
      "Public Enemy It Takes A Nation Of Millions To Hold Us Back",
    );
    expect(buildResearchKeywords("Def Jam | Official Store", "Justin Bieber: My World")).toBe("Justin Bieber My World");
    expect(buildResearchKeywords("Garth Brooks", "Fresh Horses - Music & Performance - Was /ea")).toBe("Garth Brooks Fresh Horses");
  });

  it("builds new vinyl eBay Product Research links", () => {
    const url = new URL(buildNewVinylResearchUrl("Simon & Garfunkel", "Bookends"));

    expect(url.searchParams.get("keywords")).toBe("Simon & Garfunkel Bookends");
    expect(url.searchParams.get("dayRange")).toBe("1095");
    expect(url.searchParams.get("categoryId")).toBe("176985");
    expect(url.searchParams.get("conditionId")).toBe("1000");
    expect(url.searchParams.get("sorting")).toBe("-itemssold");
    expect(url.searchParams.get("tabName")).toBe("SOLD");
  });

  it("uses only artist and album even when exact edition and barcode data are available", () => {
    const variants = buildSoldResearchQueryVariants({
      artist: "The Jimi Hendrix Experience",
      barcode: "0 12345-67890 5",
      ebayActiveEditionIdentity: {
        colors: ["yellow"],
        retailerExclusive: "walmart",
      },
      sourceListingTitle:
        "The Jimi Hendrix Experience - Are You Experienced (Walmart Exclusive) - Opaque Yellow Vinyl",
      title: "Are You Experienced - Opaque Yellow",
    });

    expect(variants).toEqual([
      {
        identitySignals: [],
        kind: "base",
        query: "The Jimi Hendrix Experience Are You Experienced",
      },
    ]);
  });

  it("collects a single's A-side without discarding its full-title query", () => {
    expect(buildSoldResearchQueryVariants({ artist: 'Benny Sings', title: 'Sailing b/w Passionfruit' }).map(v => v.query))
      .toEqual(['Benny Sings Sailing b/w Passionfruit', 'Benny Sings Sailing']);
    expect(buildSoldResearchQueryVariants({ artist: 'Artist', title: 'Black/White' })).toHaveLength(1);
  });

  it("removes orphaned edition modifiers only with explicit source evidence", () => {
    for (const modifier of ['FIRST', 'STANDARD']) {
      const candidate = { artist: 'Aoife O\'Donovan', title: `Bull Frogs Croon (and Other Songs) - ${modifier}`,
        sourceListingTitle: `Aoife O'Donovan - Bull Frogs Croon (and Other Songs) - ${modifier} EDITION (Vinyl)` };
      expect(buildSoldResearchQueryVariants(candidate)[0].query).toBe("Aoife O'Donovan Bull Frogs Croon and Other Songs");
    }
    expect(buildSoldResearchQueryVariants({ artist: 'Artist', title: 'First' })[0].query).toBe('Artist First');
  });

  it("keeps pressing descriptors out of search while retaining genuine album subtitles", () => {
    expect(
      buildSoldResearchQueryVariants({
        artist: "David Bowie",
        sourceListingTitle: "David Bowie - Scary Monsters (And Super Creeps) (2017 Remastered Version)",
        title: "Scary Monsters (And Super Creeps) (2017 Remastered Version)",
      }),
    ).toEqual([
      {
        identitySignals: [],
        kind: "base",
        query: "David Bowie Scary Monsters And Super Creeps",
      },
    ]);
    expect(buildResearchKeywords("Taylor Swift", "1989 Vinyl LP")).toBe("Taylor Swift 1989");
  });

  it("removes retailer taxonomy and never promotes an arbitrary SKU to an identifier query", () => {
    expect(
      buildSoldResearchQueryVariants({
        artist: "Chicago",
        barcode: "5D80F701934C4A1797F88B3E4CF58C7D",
        sourceListingTitle: "Chicago - Greatest Hits - Music & Performance - Vinyl",
        title: "Greatest Hits - Music & Performance - Vinyl",
      }),
    ).toEqual([
      { identitySignals: [], kind: "base", query: "Chicago Greatest Hits" },
    ]);
    expect(
      buildSoldResearchQueryVariants({
        artist: "The Weeknd",
        sourceListingTitle: "The Weeknd - Hurry Up Tomorrow - R&B - Vinyl LP - Parental Advisory Label",
        title: "Hurry Up Tomorrow - R&B - - Parental Advisory Label",
      }),
    ).toEqual([
      { identitySignals: [], kind: "base", query: "The Weeknd Hurry Up Tomorrow" },
    ]);
  });

  it("removes observed bracketed merchandising without losing the album", () => {
    const cases = [
      ["10CC", "The Original Soundtrack (reissue)", "10CC The Original Soundtrack"],
      ["Seether", "Holding Onto Strings Better Left to Fray [Tiger's Eye Vinyl] [Only @ Best Buy] [LP]", "Seether Holding Onto Strings Better Left to Fray"],
      ["Seether", "Surface Seems So Far [Translucent Sea Blue Vinyl] [Best Buy Exclusive] [LP] [Explicit Content]", "Seether Surface Seems So Far"],
      ["Alter Bridge", "One Day Remains [20th Anniversary Deluxe Edition] [Blue Smoke 2 LP] [Only @ Best Buy] [LP] [VINYL]", "Alter Bridge One Day Remains"],
      ["THE BEATLES", "RUBBER SOUL - 2026 SPECIAL EDITION", "THE BEATLES RUBBER SOUL"],
      ["Julian Lennon", 'Imagine 45rpm 7" Vinyl', "Julian Lennon Imagine"],
      ["Artist", "45 RPM", "Artist 45 RPM"],
    ];
    for (const [artist, title, query] of cases) {
      expect(buildSoldResearchQueryVariants({ artist, title })[0].query).toBe(query);
    }
  });

  it("builds Product Research and public Sold plus Completed links from the same safely encoded query", () => {
    const query = "Simon & Garfunkel Bookends";
    const productUrl = new URL(buildEbayProductResearchUrl(query));
    const publicUrl = new URL(buildEbayPublicSoldUrl(query));

    expect(productUrl.origin).toBe("https://www.ebay.com");
    expect(productUrl.pathname).toBe("/sh/research");
    expect(productUrl.searchParams.get("keywords")).toBe(query);
    expect(productUrl.searchParams.get("dayRange")).toBe("1095");
    expect(productUrl.searchParams.get("conditionId")).toBe("1000");

    expect(publicUrl.origin).toBe("https://www.ebay.com");
    expect(publicUrl.pathname).toBe("/sch/i.html");
    expect(publicUrl.searchParams.get("_nkw")).toBe(query);
    expect(publicUrl.searchParams.get("_sacat")).toBe("176985");
    expect(publicUrl.searchParams.get("LH_Complete")).toBe("1");
    expect(publicUrl.searchParams.get("LH_Sold")).toBe("1");
    expect(publicUrl.searchParams.get("LH_ItemCondition")).toBe("1000");
  });

  it("derives both manual handoff links without trusting a persisted eBay URL", () => {
    const links = buildSoldResearchLinks({
      artist: "Chicago",
      sourceListingTitle: "Chicago - Greatest Hits - Music & Performance - Vinyl",
      title: "Greatest Hits - Music & Performance - Vinyl",
    });

    expect(links).toHaveLength(1);
    expect(links[0].query).toBe("Chicago Greatest Hits");
    expect(new URL(links[0].productResearchUrl).searchParams.get("keywords")).toBe("Chicago Greatest Hits");
    expect(new URL(links[0].publicSoldUrl).searchParams.get("_nkw")).toBe("Chicago Greatest Hits");
  });
});
