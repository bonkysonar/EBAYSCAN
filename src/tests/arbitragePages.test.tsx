import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RetailArbitrage } from "../components/RetailArbitrage";
import { SiteWideSales } from "../components/SiteWideSales";
import { annualEvidence } from "./annualDemandFixture";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: ReturnType<typeof createRoot> | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  vi.useRealTimers();
  container?.remove();
  root = null;
  container = null;
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("arbitrage pages", () => {
  it("labels combined-shipping recommendations and shows the single-record profit", async () => {
    localStorage.setItem("record-scanner-arbitrage-settings-v1", JSON.stringify({
      combinedOrderRecords: 5, combinedOrderShipping: 7,
    }));
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({
      status: "available", fileName: "combined-shipping.json",
      payload: { createdAt: now(), phase: "final", runId: "combined-test",
        finds: [{ ...validatedBuyFind(), costs: {}, sourceCountry: "US" }], sourceReports: [] },
    })));
    await render(<RetailArbitrage />);
    expect(container?.textContent).toContain("Combined-shipping scenario: 5 records");
    expect(container?.textContent).toContain("Tax still applies");
    await selectResearchQueue();
    await clickButton("Runtime Test Album");
    expect(container?.textContent).toContain("$7.00 shipping ÷ 5 = $1.40 per record");
    expect(container?.querySelector('[aria-label="Annual eBay demand"]')?.textContent).toContain("up to $39.00 in landed cost per copy");
    expect(container?.textContent).toContain("Bought alone, estimated net is $14.17");
    expect(container?.textContent).toContain("with $5.00 inbound shipping");
  });

  it("keeps cached buys hidden until the authoritative latest request resolves", async () => {
    localStorage.setItem(
      "record-scanner-arbitrage-finds-v1",
      JSON.stringify([validatedBuyFind()]),
    );
    let resolveLatest: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveLatest = resolve;
          }),
      ),
    );

    await render(<RetailArbitrage />);

    expect(container?.textContent).not.toContain("Runtime Test Album");
    expect(container?.textContent).toContain(
      "Cached recommendations stay hidden",
    );

    await act(async () => {
      resolveLatest?.(
        jsonResponse({
          message: "No final publication is available.",
          status: "empty",
        }),
      );
      await flushAsyncWork();
    });
  });

  it("clears a previously loaded buy when the latest publication becomes empty", async () => {
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        latestCalls += 1;
        if (latestCalls === 1) {
          return jsonResponse({
            fileName: "retail-arbitrage-test.json",
            payload: {
              createdAt: now(),
              finds: [validatedBuyFind()],
              phase: "final",
              runId: "test-run",
              sourceReports: [],
            },
            status: "available",
          });
        }
        return jsonResponse({
          message: "No final publication is available.",
          status: "empty",
        });
      }),
    );

    await render(<RetailArbitrage />);
    expect(container?.textContent).toContain("Runtime Test Album");

    await clickButton("Reload scan data");

    expect(container?.textContent).not.toContain("Runtime Test Album");
    expect(container?.textContent).toContain(
      "No final publication is available.",
    );
    expect(container?.textContent).toContain(
      "No records currently meet the decision-list requirements",
    );
  });

  it("keeps the last verified retail publication when a refresh fails", async () => {
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        latestCalls += 1;
        if (latestCalls > 1) return errorResponse("Temporary latest failure.");
        return jsonResponse({
          fileName: "retail-arbitrage-test.json",
          payload: {
            createdAt: now(),
            finds: [validatedBuyFind()],
            phase: "final",
            runId: "test-run",
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<RetailArbitrage />);
    expect(container?.textContent).toContain("Runtime Test Album");

    await clickButton("Reload scan data");

    expect(container?.textContent).toContain("Runtime Test Album");
    expect(container?.textContent).toContain(
      "keeping the last verified publication",
    );
  });

  it("keeps an explicit Shopify vinyl variant visible under mixed CD product metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          fileName: "retail-arbitrage-test.json",
          payload: {
            createdAt: now(),
            finds: [
              {
                ...validatedBuyFind(),
                shopifyVariantTitle: "2xLP",
                sourceListingTitle:
                  "Runtime Test Artist - Runtime Test Album (CD / Vinyl) - 2xLP",
              },
            ],
            phase: "final",
            runId: "test-run",
            sourceReports: [],
          },
          status: "available",
        }),
      ),
    );

    await render(<RetailArbitrage />);

    expect(container?.textContent).toContain("Runtime Test Album");
  });

  it("labels the actual purchase retailer separately from a discovery feed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          fileName: "retail-arbitrage-test.json",
          payload: {
            createdAt: now(),
            finds: [
              {
                ...validatedBuyFind(),
                purchaseRetailerDomain: "amazon.com",
                purchaseRetailerName: "Amazon",
                sourceId: "deal-feed",
                sourceName: "Deal Feed",
                sourceUrl: "https://www.amazon.com/dp/example",
              },
            ],
            phase: "final",
            runId: "retailer-attribution-run",
            sourceReports: [],
          },
          status: "available",
        }),
      ),
    );

    await render(<RetailArbitrage />);

    expect(container?.textContent).toContain("Amazon via Deal Feed");
    expect(container?.textContent).toContain("Purchase retailerAmazon");
    expect(container?.textContent).toContain(
      "Open offer: Amazon via Deal Feed",
    );
    expect(
      Array.from(container?.querySelectorAll("select") ?? []).some((select) =>
        select.textContent?.includes("Amazon"),
      ),
    ).toBe(true);
  });

  it("shows adaptive priority, turnover, and buy-profile evidence", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          fileName: "retail-arbitrage-test.json",
          payload: {
            createdAt: now(),
            finds: [
              {
                ...validatedBuyFind(),
                artistSoldUnits365Days: 40,
                artistSoldUnits1095Days: 120,
                soldEvidence: {
                  ...validatedBuyFind().soldEvidence,
                  unitsSold1095Days: 96,
                },
              },
            ],
            phase: "final",
            runId: "test-run",
            sourceReports: [],
          },
          status: "available",
        }),
      ),
    );

    await render(<RetailArbitrage />);

    expect(
      container?.querySelector(".arbitrage-sort.active")?.textContent,
    ).toContain("Candidate");
    expect(container?.textContent).toContain("Tier A · verified");
    expect(container?.textContent).toContain("Evidence: BUY");
    expect(container?.textContent).toContain("Buy options");
    expect(container?.textContent).toContain("Fast turn / smaller margin");
    expect(container?.textContent).toContain("Balanced buy");
    expect(container?.textContent).toContain("Slower / higher margin");
    expect(container?.textContent).toContain("Profit / 30 days");
    expect(container?.textContent).toContain("Long-term velocity");
    expect(container?.textContent).toContain("Adaptive buy profiles");
  });

  it("shows and orders candidate tiers even when no record is an automatic BUY", async () => {
    const promising = {
      ...validatedBuyFind(),
      id: "promising-candidate",
      purchaseOfferVerification: "campaign_advertised",
      sourceListingTitle: "Runtime Test Artist - Promising Candidate Vinyl LP",
      title: "Promising Candidate",
    };
    const research = {
      ...validatedBuyFind(),
      conservativeResalePrice: undefined,
      id: "research-candidate",
      purchasePrice: 12,
      soldEvidence: {
        capturedAt: now(),
        condition: "new_sealed",
        conservativeResalePrice: null,
        latestSaleDate: null,
        matchConfidence: "unknown",
        source: "ebay-product-research",
        status: "pending",
        unitsSold90Days: null,
        velocityEvidence: "unknown",
      },
      sourceListingTitle: "Runtime Test Artist - Research Candidate Vinyl LP",
      title: "Research Candidate",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          fileName: "retail-arbitrage-candidates.json",
          payload: {
            createdAt: now(),
            finds: [research, promising],
            phase: "final",
            runId: "candidate-tier-run",
            sourceReports: [],
          },
          status: "available",
        }),
      ),
    );

    await render(<RetailArbitrage />);

    const stats = Array.from(
      container?.querySelectorAll<HTMLElement>(".seller-stat") ?? [],
    );
    expect(
      stats.find((stat) => stat.textContent?.includes("Tier B · promising"))
        ?.textContent,
    ).toContain("1");
    expect(
      stats.find((stat) => stat.textContent?.includes("Tier C · research"))
        ?.textContent,
    ).toContain("1");
    expect(
      stats.find((stat) => stat.textContent?.includes("Automatic BUY"))
        ?.textContent,
    ).toContain("0");
    expect(
      Array.from(
        container?.querySelectorAll<HTMLElement>(
          ".arbitrage-find-row .arbitrage-title strong",
        ) ?? [],
      ).map((element) => element.textContent),
    ).toEqual(["Runtime Test Artist — Promising Candidate"]);
    expect(container?.textContent).toContain("Why this candidate surfaced");
    expect(container?.textContent).toContain("Evidence: REVIEW");

    const queue = container?.querySelector<HTMLSelectElement>(
      ".seller-controls select",
    );
    await act(async () => {
      if (queue) {
        queue.value = "C";
        queue.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await flushAsyncWork();
    });
    expect(container?.textContent).toContain("Research Candidate");
    expect(container?.querySelector(".arbitrage-find-row")?.textContent).not.toContain("Promising Candidate");
    expect(container?.querySelector(".picks-albums")?.textContent).toContain("No verified album buys");
    expect(container?.textContent).toContain("No recorded album demand yet");
    expect(container?.textContent).toContain("lower research priority until purchases are verified");
  });

  it("shows signed-in Product Research and public sold-listing handoffs for every selected candidate", async () => {
    const openSpy = vi.spyOn(window, "open");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          fileName: "retail-arbitrage-test.json",
          payload: {
            createdAt: now(),
            finds: [
              {
                ...validatedBuyFind(),
                artist: "The Jimi Hendrix Experience",
                barcode: "0 12345-67890 5",
                ebayActiveEditionIdentity: {
                  colors: ["yellow"],
                  retailerExclusive: "walmart",
                },
                ebayResearchUrl:
                  "https://www.ebay.com/sh/research?keywords=wrong+Music+%26+Performance",
                sourceListingTitle:
                  "The Jimi Hendrix Experience - Are You Experienced (Walmart Exclusive) - Opaque Yellow Vinyl",
                title: "Are You Experienced - Opaque Yellow",
              },
            ],
            phase: "final",
            runId: "sold-research-links",
            sourceReports: [],
          },
          status: "available",
        }),
      ),
    );

    await render(<RetailArbitrage />);

    expect(container?.textContent).toContain("Check the sold market");
    expect(container?.textContent).toContain("Artist and album query");
    expect(container?.textContent).not.toContain("alternate sold-search");
    const productAnchor = Array.from(
      container?.querySelectorAll<HTMLAnchorElement>("a") ?? [],
    ).find((anchor) => anchor.textContent?.includes("eBay Product Research"));
    const publicAnchor = Array.from(
      container?.querySelectorAll<HTMLAnchorElement>("a") ?? [],
    ).find((anchor) => anchor.textContent?.includes("Public sold listings"));
    expect(productAnchor?.target).toBe("_blank");
    expect(publicAnchor?.target).toBe("_blank");
    expect(productAnchor?.rel).toContain("noreferrer");
    expect(publicAnchor?.rel).toContain("noreferrer");
    expect(
      new URL(
        productAnchor?.href ?? "https://invalid.example",
      ).searchParams.get("keywords"),
    ).toBe(
      "The Jimi Hendrix Experience Are You Experienced",
    );
    const publicUrl = new URL(publicAnchor?.href ?? "https://invalid.example");
    expect(publicUrl.searchParams.get("_nkw")).toBe(
      "The Jimi Hendrix Experience Are You Experienced",
    );
    expect(publicUrl.searchParams.get("LH_Complete")).toBe("1");
    expect(publicUrl.searchParams.get("LH_Sold")).toBe("1");
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("keeps retained CD variants out of every retail queue even with stale vinyl flags", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({
      fileName: "retail-arbitrage-formats.json",
      payload: {
        createdAt: now(), phase: "final", runId: "formats", sourceReports: [],
        finds: [validatedBuyFind(), {
          ...validatedBuyFind(), id: "retained-cd", title: "Forbidden Compact Disc Offer",
          sourceListingTitle: "Artist - Forbidden Compact Disc Offer Vinyl LP",
          shopifyVariantTitle: "Default Title", recordFormat: "CD", physicalFormatConfirmed: true,
        }],
      }, status: "available",
    })));
    await render(<RetailArbitrage />);
    expect(container?.textContent).toContain("Runtime Test Album");
    for (const value of ["ALL", "CANDIDATES", "C", "REJECT"]) {
      const select = Array.from(container?.querySelectorAll("select") ?? [])
        .find((element) => Array.from(element.options).some((option) => option.value === "CANDIDATES"));
      await act(async () => {
        if (select) {
          select.value = value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
      expect(container?.textContent).not.toContain("Forbidden Compact Disc Offer");
    }
  });

  it("shows observed album purchases as research context without inventing exact pressing proof", async () => {
    const researched = {
      ...validatedBuyFind(), id: "album-demand", soldEvidence: { status: "pending" },
      albumDemand: {
        version: 1, status: "observed", source: "local-own-sales-history",
        scope: "album_across_conditions_and_editions", artistMatchConfirmed: true, albumMatchConfirmed: true,
        capturedAt: now(), latestSaleDate: now(), transactionCount: 4, unitsSold: 7, unitsSold90Days: 2, unitsSold365Days: 7,
      },
    };
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({
      fileName: "retail-album-demand.json", status: "available",
      payload: { createdAt: now(), phase: "final", runId: "album-demand", sourceReports: [], finds: [researched] },
    })));
    await render(<RetailArbitrage />);
    const queue = Array.from(container?.querySelectorAll("select") ?? [])
      .find((select) => Array.from(select.options).some((option) => option.value === "CANDIDATES"));
    await act(async () => {
      if (queue) {
        queue.value = "ALL";
        queue.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    expect(container?.textContent).toContain("Purchased before · 7 copies in your history");
    expect(container?.textContent).toContain("across editions and conditions");
    expect(container?.textContent).toContain("exact pressing evidence is checked separately");
    expect(container?.textContent).not.toContain("Evidence: BUY");
  });

  it("fills the research queue with a provisional album range without creating a buy recommendation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-05T02:00:00.000Z"));
    const find = { ...validatedBuyFind(), soldEvidence: {status:"pending"}, conservativeResalePrice:null, albumPriceBenchmark: albumBenchmark() };
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({status:"available",fileName:"album-benchmark.json",payload:{createdAt:now(),phase:"final",runId:"album-benchmark",sourceReports:[],finds:[find]}})));
    await render(<RetailArbitrage />);
    await selectResearchQueue();
    const cell=container?.querySelector(".arbitrage-find-row .arbitrage-sold-value");
    expect(cell?.textContent).toContain("$18.00–$32.00");
    expect(cell?.textContent).toContain("Album benchmark · review pressing");
    expect(cell?.textContent).toContain("24 observed copies · 3y");
    expect(container?.textContent).toContain("shipping excluded");
    expect(container?.textContent).toContain("Runtime Test Artist Runtime Test Album");
    expect(container?.textContent).toContain("Window: 9/6/2023–9/5/2026");
    expect(container?.querySelector<HTMLAnchorElement>(".arbitrage-album-benchmark a")?.href).toContain("conditionId=1000");
    expect(container?.textContent).not.toContain("Evidence: BUY");
  });

  it("labels partial album captures and ten-copy samples without claiming total market volume", async () => {
    const find = { ...validatedBuyFind(), soldEvidence: {status:"pending"}, conservativeResalePrice:null, albumPriceBenchmark: {...albumBenchmark(),unitsSold1095Days:10,sampleStatus:"thin_sample",volumeSupported:false,sampleComplete:false} };
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({status:"available",fileName:"album-benchmark.json",payload:{createdAt:now(),phase:"final",runId:"album-benchmark",sourceReports:[],finds:[find]}})));
    await render(<RetailArbitrage />);
    await selectResearchQueue();
    expect(container?.textContent).toContain("At least 10 observed copies");
    expect(container?.textContent).toContain("At least 10 new copies observed in eBay research");
    expect(container?.textContent).not.toContain("No recorded album demand yet");
    expect(container?.textContent).toContain("Exact sold evidence needed");
    expect(container?.textContent).toContain("Thin sample · 10 or fewer copies");
    expect(container?.textContent).toContain("Partial capture: counts and prices describe the captured matching rows");
    expect(container?.textContent).not.toContain("Evidence: BUY");
  });

  it("acknowledges three observed album purchases when exact sold and supply checks are still missing", async () => {
    const find = {
      ...validatedBuyFind(), activeEvidence:undefined, soldEvidence:{status:"pending"}, conservativeResalePrice:null,
      albumPriceBenchmark:{...albumBenchmark(),unitsSold1095Days:3,listingCount:2,sampleStatus:"thin_sample",volumeSupported:false},
    };
    vi.stubGlobal("fetch",vi.fn(async()=>jsonResponse({status:"available",fileName:"observed-album.json",payload:{createdAt:now(),phase:"final",runId:"observed-album",sourceReports:[],finds:[find]}})));
    await render(<RetailArbitrage />);
    await selectResearchQueue();
    expect(container?.querySelector(".arbitrage-title")?.textContent).toContain("3 new copies observed in eBay research");
    expect(container?.textContent).toContain("Observed album sales provide a price benchmark");
    expect(container?.textContent).toContain("Exact sold + supply needed");
    expect(container?.textContent).not.toContain("No recorded album demand yet");
    expect(container?.textContent).not.toContain("lower research priority until purchases are verified");
    expect(container?.textContent).not.toContain("sold-market research is still required");
    expect(container?.textContent).not.toContain("Treat this as a research lead, not a value claim");
    expect(container?.textContent).not.toContain("Evidence: BUY");
  });

  it("does not display an expired album range from a retained publication", async () => {
    const find = { ...validatedBuyFind(), soldEvidence: {status:"pending"}, conservativeResalePrice:null, albumPriceBenchmark: {...albumBenchmark(),capturedAt:new Date(Date.now()-8*86400000).toISOString()} };
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({status:"available",fileName:"album-benchmark.json",payload:{createdAt:now(),phase:"final",runId:"album-benchmark",sourceReports:[],finds:[find]}})));
    await render(<RetailArbitrage />);
    await selectResearchQueue();
    expect(container?.querySelector(".arbitrage-sold-value")?.textContent).toContain("Not researched");
    expect(container?.textContent).not.toContain("$18.00–$32.00");
  });

  it("keeps the original broad-scan date when only album evidence was published", async () => {
    const broadScan=new Date(Date.now()-2*86400000).toISOString();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({status:"available",fileName:"album-evidence.json",payload:{
      createdAt:now(),publishedAt:now(),phase:"final",runId:"album-evidence",sourceReports:[],finds:[validatedBuyFind()],publicationMode:"evidence_updates",
      sourceUpdates:{version:1,updatedSourceIds:["runtime-store"],retainedSourceIds:[],lastBroadScanAt:broadScan,lastBroadAttemptAt:broadScan},
    }})));
    await render(<RetailArbitrage />);
    expect(container?.querySelector(".arbitrage-run-strip")?.textContent).toContain("Broad scan 2d ago · Album evidence added 0m ago");
    expect(container?.querySelector(".retail-scan-status")?.textContent).toContain("No retail source rescan");
    expect(container?.querySelector(".retail-scan-status")?.textContent).not.toContain("1 sources updated");
  });

  it("releases dismissal and outcome feedback when the retail offer price changes", async () => {
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        latestCalls += 1;
        return jsonResponse({
          fileName: `retail-arbitrage-${latestCalls}.json`,
          payload: {
            createdAt: now(),
            finds: [validatedBuyFind(11 - latestCalls)],
            phase: "final",
            runId: `test-run-${latestCalls}`,
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<RetailArbitrage />);
    await clickButton("Dismiss");
    expect(container?.textContent).not.toContain("Runtime Test Album");

    await clickButton("Reload scan data");
    expect(container?.textContent).toContain("Runtime Test Album");

    await clickButton("False positive");
    expect(container?.textContent).not.toContain("Runtime Test Album");

    await clickButton("Reload scan data");
    expect(container?.textContent).toContain("Runtime Test Album");
  });

  it("re-scores retail evidence on the clock and polls for a fresh publication", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-16T12:00:00.000Z"));
    localStorage.setItem(
      "record-scanner-arbitrage-settings-v1",
      JSON.stringify({ maxOfferAgeDays: 0 }),
    );
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        latestCalls += 1;
        return jsonResponse({
          fileName: `retail-arbitrage-${latestCalls}.json`,
          payload: {
            createdAt: now(),
            finds: [validatedBuyFind()],
            phase: "final",
            runId: `test-run-${latestCalls}`,
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<RetailArbitrage />);
    expect(container?.textContent).toContain("Runtime Test Album");

    vi.setSystemTime(new Date("2026-07-17T12:00:00.000Z"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
      await flushAsyncWork();
    });
    expect(container?.querySelector(".arbitrage-find-row")).toBeNull();
    expect(container?.textContent).toContain(
      "No records currently meet the decision-list requirements",
    );
    expect(container?.querySelector('[aria-label="Decision-list blockers"]')?.textContent).toContain("Checked 1 product. 0 qualify");
    expect(container?.textContent).toContain("retailer offer needs a fresh check");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60_000);
      await flushAsyncWork();
    });
    expect(latestCalls).toBe(2);
    expect(container?.textContent).toContain("Runtime Test Album");
  });

  it("refreshes and re-scores retail data when the window regains focus", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-16T12:00:00.000Z"));
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        latestCalls += 1;
        return jsonResponse({
          fileName: `retail-arbitrage-${latestCalls}.json`,
          payload: {
            createdAt: now(),
            finds: [validatedBuyFind()],
            phase: "final",
            runId: `test-run-${latestCalls}`,
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<RetailArbitrage />);
    expect(latestCalls).toBe(1);

    vi.setSystemTime(new Date("2026-07-16T12:05:00.000Z"));
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await flushAsyncWork();
    });

    expect(latestCalls).toBe(2);
  });

  it("shows parser-empty product sources as degraded instead of healthy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          fileName: "retail-arbitrage-coverage.json",
          payload: {
            createdAt: now(),
            finds: [validatedBuyFind()],
            phase: "final",
            runId: "coverage-run",
            runQuality: {
              directCatalogCoverageCount: 2,
              directProductiveSourceCount: 1,
              directSourceCount: 2,
              publishable: true,
              reasons: [
                "Only 50% of direct retailers produced parsed products; target is 40%.",
              ],
              status: "degraded",
            },
            selectionDiagnostics: {
              eligibleSourceCount: 2,
              largestSourceShare: 1,
              representedSourceCount: 1,
            },
            sourceReports: [
              {
                candidateCount: 1,
                catalogHealth: "healthy",
                catalogPageAvailableCount: 1,
                highSignalCandidateCount: 1,
                id: "runtime-store",
                name: "Runtime Records",
                priority: 1,
                productParseHealth: "productive",
                salePageHealth: "not_checked",
                selectedProductFindCount: 1,
                status: "candidates",
                usableCoverage: "selected",
              },
              {
                candidateCount: 0,
                catalogHealth: "healthy",
                catalogPageAvailableCount: 1,
                highSignalCandidateCount: 0,
                id: "empty-store",
                name: "HTTP Healthy Empty Store",
                priority: 1,
                productParseHealth: "empty",
                salePageHealth: "not_checked",
                selectedProductFindCount: 0,
                status: "empty",
                usableCoverage: "parser_empty",
              },
            ],
          },
          status: "available",
        }),
      ),
    );

    await render(<RetailArbitrage />);

    const productCoverage = Array.from(
      container?.querySelectorAll<HTMLElement>(".seller-stat") ?? [],
    ).find((stat) => stat.textContent?.includes("Sources with opportunities"));
    expect(productCoverage?.textContent).toContain("1/2");
    expect(container?.textContent).toContain(
      "1 healthy · 1 degraded · 0 blocked",
    );
    expect(container?.textContent).toContain(
      "Product yield 1/2; 1 parser-empty, 0 unavailable.",
    );
    expect(container?.textContent).toContain(
      "Degraded run · catalog reach 2/2",
    );
    expect(container?.textContent).toContain(
      "Selected from 1/2 eligible sources; largest source 100%",
    );
    expect(container?.textContent).toContain(
      "What the scanner actually checked",
    );
    expect(container?.textContent).toContain("Runtime Records");
    expect(container?.textContent).toContain("HTTP Healthy Empty Store");
    expect(container?.textContent).toContain("zero qualifying products parsed");
  });

  it("shows the newest campaign transition even when embedded history arrives oldest-first", async () => {
    const campaign = saleCampaign();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/history")) {
          return jsonResponse({
            campaigns: [campaign],
            events: [
              transition("older", "first_seen", "2026-07-10T12:00:00.000Z"),
              transition(
                "newer",
                "discount_changed",
                "2026-07-15T12:00:00.000Z",
              ),
            ],
            runId: "sale-run",
            status: "available",
            summary: { changed: 1 },
            updatedAt: "2026-07-15T12:00:00.000Z",
          });
        }
        return jsonResponse({
          fileName: "retail-arbitrage-sales.json",
          payload: {
            createdAt: "2026-07-15T12:00:00.000Z",
            finds: [],
            phase: "final",
            runId: "sale-run",
            saleCampaignLedger: {
              campaigns: [campaign],
              history: [],
            },
            saleEvents: [campaign],
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<SiteWideSales />);

    const card = container?.querySelector(".site-sale-card");
    expect(card?.textContent).toContain("Discount changed");
    expect(card?.textContent).not.toContain("First seen ·");
  });

  it("labels exact and up-to discounts without overstating either offer", async () => {
    const exact = saleCampaign();
    const upTo = {
      ...saleCampaign(),
      id: "sale-store-up-to",
      saleCampaignId: "campaign-up-to",
      saleDiscountPercent: 50,
      saleDiscountQualifier: "up_to" as const,
      saleEvidence: "Save up to 50% off select vinyl.",
      saleSignal: "Up to 50% off select vinyl.",
      sourceId: "up-to-store",
      sourceName: "Up To Store",
      sourceUrl: "https://up-to-store.example/sale",
      title: "Up to 50% off sale",
    };
    const campaigns = [exact, upTo];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/history")) {
          return jsonResponse({
            campaigns,
            events: [],
            runId: "discount-labels",
            status: "available",
            summary: { changed: 2 },
            updatedAt: "2026-07-15T12:00:00.000Z",
          });
        }
        return jsonResponse({
          fileName: "retail-arbitrage-sales.json",
          payload: {
            createdAt: "2026-07-15T12:00:00.000Z",
            finds: [],
            phase: "final",
            runId: "discount-labels",
            saleCampaignLedger: { campaigns, history: [] },
            saleEvents: campaigns,
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<SiteWideSales />);

    expect(container?.textContent).toContain("40% off");
    expect(container?.textContent).toContain("Up to 50% off");
    expect(container?.textContent).not.toMatch(/\d+%\+/);
  });

  it("shows every active offer by default and separates raw observations from offers and retailers", async () => {
    const changed = {
      ...saleCampaign(),
      saleCampaignId: "campaign-changed",
      sourceUrl: "https://sale-store.example/collections/summer-sale",
    };
    const changedPageFragment = {
      ...changed,
      id: "sale-store-page-two",
      saleCampaignId: "campaign-changed-page-two",
      sourceUrl:
        "https://sale-store.example/collections/summer-sale/format_tape?page=2&sort_by=best-selling",
    };
    const ongoing = {
      ...saleCampaign(),
      id: "ongoing-store",
      saleCampaignId: "campaign-ongoing",
      saleStatus: "ongoing",
      sourceId: "ongoing-store",
      sourceName: "Ongoing Store",
      sourceUrl: "https://ongoing.example/clearance",
    };
    const evergreen = {
      ...saleCampaign(),
      id: "evergreen-store",
      saleCampaignId: "campaign-evergreen",
      saleStatus: "evergreen",
      sourceId: "evergreen-store",
      sourceName: "Evergreen Store",
      sourceUrl: "https://evergreen.example/sale",
    };
    const campaigns = [changed, changedPageFragment, ongoing, evergreen];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          fileName: "retail-arbitrage-sales.json",
          payload: {
            createdAt: "2026-07-15T12:00:00.000Z",
            finds: [],
            phase: "final",
            saleCampaignLedger: { campaigns, history: [] },
            saleEvents: campaigns,
            saleObservations: campaigns,
            sourceReports: [
              {
                id: "healthy",
                name: "Healthy",
                productParseHealth: "productive",
                status: "candidates",
              },
              {
                catalogHealth: "healthy",
                catalogPageAttemptCount: 2,
                id: "empty",
                name: "Empty",
                productParseHealth: "empty",
                status: "empty",
              },
              {
                catalogHealth: "failed",
                id: "blocked",
                name: "Blocked",
                status: "error",
              },
              {
                catalogHealth: "healthy",
                catalogPageAvailableCount: 1,
                id: "sale-pages-failed",
                name: "Sale Pages Failed",
                pageErrors: [{ failureKind: "timeout" }],
                salePageHealth: "failed",
                status: "partial",
              },
            ],
          },
          status: "available",
        }),
      ),
    );

    await render(<SiteWideSales />);

    expect(container?.querySelectorAll(".site-sale-card")).toHaveLength(3);
    expect(siteSaleStat("Active retailers")).toBe("3");
    expect(siteSaleStat("Unique offers")).toBe("3");
    expect(siteSaleStat("Raw observations")).toBe("4");
    expect(siteSaleStat("Healthy")).toBe("1");
    expect(siteSaleStat("Empty")).toBe("1");
    expect(siteSaleStat("Blocked")).toBe("1");
    expect(siteSaleStat("Degraded")).toBe("1");
    const failedSaleSource = Array.from(
      container?.querySelectorAll<HTMLAnchorElement>(
        ".site-sale-coverage-list a",
      ) ?? [],
    ).find((anchor) => anchor.textContent?.includes("Sale Pages Failed"));
    expect(failedSaleSource?.textContent).toContain("sale-page checks failed");
    expect(failedSaleSource?.textContent).not.toContain("pages reached");
    const shelves = Array.from(
      container?.querySelectorAll<HTMLDetailsElement>(
        "details.site-sale-shelf",
      ) ?? [],
    );
    expect(
      shelves.find((shelf) =>
        shelf.querySelector("summary")?.textContent?.includes("Ongoing"),
      )?.open,
    ).toBe(true);
    expect(
      shelves.find((shelf) =>
        shelf.querySelector("summary")?.textContent?.includes("Evergreen"),
      )?.open,
    ).toBe(true);
  });

  it("returns a changed sale campaign to the priority queue despite older review feedback", async () => {
    const campaign = {
      ...saleCampaign(),
      reopenedAt: "2026-07-15T12:00:00.000Z",
      saleContentHash: "changed-content",
    };
    localStorage.setItem(
      "record-scanner-arbitrage-review-feedback-v1",
      JSON.stringify({
        recordOutcomes: {},
        saleOutcomes: {
          "campaign-1": {
            observationKey: "older-observation",
            status: "expired",
            updatedAt: "2026-07-14T12:00:00.000Z",
          },
        },
      }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/history")) {
          return jsonResponse({
            campaigns: [campaign],
            events: [],
            runId: "sale-run",
            status: "available",
            summary: { changed: 1 },
            updatedAt: "2026-07-15T12:00:00.000Z",
          });
        }
        return jsonResponse({
          fileName: "retail-arbitrage-sales.json",
          payload: {
            createdAt: "2026-07-15T12:00:00.000Z",
            finds: [],
            phase: "final",
            runId: "sale-run",
            saleCampaignLedger: {
              campaigns: [campaign],
              history: [],
            },
            saleEvents: [campaign],
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<SiteWideSales />);

    expect(
      container?.querySelector(".site-sale-priority .site-sale-card"),
    ).toBeTruthy();
    expect(
      container?.querySelector(".site-sale-feedback button.active"),
    ).toBeNull();
  });

  it("renders embedded campaigns without waiting for history and ignores a mismatched history run", async () => {
    const campaign = saleCampaign();
    const staleCampaign = {
      ...campaign,
      id: "stale-sale",
      saleCampaignId: "stale-campaign",
      sourceName: "Stale History Store",
    };
    let resolveHistory: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).includes("/history")) {
          return new Promise<Response>((resolve) => {
            resolveHistory = resolve;
          });
        }
        return Promise.resolve(
          jsonResponse({
            fileName: "retail-arbitrage-sales.json",
            payload: {
              createdAt: "2026-07-15T12:00:00.000Z",
              finds: [],
              phase: "final",
              runId: "sale-run",
              saleCampaignLedger: {
                campaigns: [campaign],
                history: [],
              },
              saleEvents: [campaign],
              sourceReports: [],
            },
            status: "available",
          }),
        );
      }),
    );

    await render(<SiteWideSales />);
    expect(container?.textContent).toContain("Sale Store");

    await act(async () => {
      resolveHistory?.(
        jsonResponse({
          campaigns: [staleCampaign],
          events: [],
          runId: "older-sale-run",
          status: "available",
          summary: { changed: 1 },
          updatedAt: "2026-07-14T12:00:00.000Z",
        }),
      );
      await flushAsyncWork();
    });

    expect(container?.textContent).toContain("Sale Store");
    expect(container?.textContent).not.toContain("Stale History Store");
    expect(container?.textContent).toContain("history was ignored");
  });

  it("bounds a stalled history request without removing embedded campaigns", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-16T12:00:00.000Z"));
    const campaign = saleCampaign();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).includes("/history"))
          return new Promise<Response>(() => {});
        return Promise.resolve(
          jsonResponse({
            fileName: "retail-arbitrage-sales.json",
            payload: {
              createdAt: now(),
              finds: [],
              phase: "final",
              runId: "sale-run",
              saleCampaignLedger: {
                campaigns: [campaign],
                history: [],
              },
              saleEvents: [campaign],
              sourceReports: [],
            },
            status: "available",
          }),
        );
      }),
    );

    await render(<SiteWideSales />);
    expect(container?.textContent).toContain("Sale Store");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
      await flushAsyncWork();
    });

    expect(container?.textContent).toContain("Sale Store");
    expect(container?.textContent).toContain("history was unavailable");
  });

  it("polls the site-wide sales publication periodically", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-16T12:00:00.000Z"));
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/history")) {
          return jsonResponse({
            campaigns: [saleCampaign()],
            events: [],
            runId: `sale-run-${latestCalls}`,
            status: "available",
            summary: { changed: 1 },
            updatedAt: now(),
          });
        }
        latestCalls += 1;
        return jsonResponse({
          fileName: `retail-arbitrage-sales-${latestCalls}.json`,
          payload: {
            createdAt: now(),
            finds: [],
            phase: "final",
            runId: `sale-run-${latestCalls}`,
            saleCampaignLedger: {
              campaigns: [saleCampaign()],
              history: [],
            },
            saleEvents: [saleCampaign()],
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<SiteWideSales />);
    expect(latestCalls).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      await flushAsyncWork();
    });
    expect(latestCalls).toBe(2);
  });

  it("refreshes site-wide sales when the page becomes visible again", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-16T12:00:00.000Z"));
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/history")) {
          return jsonResponse({
            campaigns: [saleCampaign()],
            events: [],
            runId: `sale-run-${latestCalls}`,
            status: "available",
            summary: { changed: 1 },
            updatedAt: now(),
          });
        }
        latestCalls += 1;
        return jsonResponse({
          fileName: `retail-arbitrage-sales-${latestCalls}.json`,
          payload: {
            createdAt: now(),
            finds: [],
            phase: "final",
            runId: `sale-run-${latestCalls}`,
            saleCampaignLedger: {
              campaigns: [saleCampaign()],
              history: [],
            },
            saleEvents: [saleCampaign()],
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<SiteWideSales />);
    expect(latestCalls).toBe(1);

    vi.setSystemTime(new Date("2026-07-16T12:05:00.000Z"));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await flushAsyncWork();
    });

    expect(latestCalls).toBe(2);
  });

  it("keeps embedded sale campaigns when a later publication refresh fails", async () => {
    let latestCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/history")) {
          return jsonResponse({
            campaigns: [saleCampaign()],
            events: [],
            runId: "sale-run",
            status: "available",
            summary: { changed: 1 },
            updatedAt: now(),
          });
        }
        latestCalls += 1;
        if (latestCalls > 1) return errorResponse("Temporary sales failure.");
        return jsonResponse({
          fileName: "retail-arbitrage-sales.json",
          payload: {
            createdAt: now(),
            finds: [],
            phase: "final",
            runId: "sale-run",
            saleCampaignLedger: {
              campaigns: [saleCampaign()],
              history: [],
            },
            saleEvents: [saleCampaign()],
            sourceReports: [],
          },
          status: "available",
        });
      }),
    );

    await render(<SiteWideSales />);
    expect(container?.textContent).toContain("Sale Store");

    await clickButton("Reload scan data");

    expect(container?.textContent).toContain("Sale Store");
    expect(container?.textContent).toContain(
      "keeping the last verified publication",
    );
  });
});

async function render(component: React.ReactNode) {
  const publicationFetch = globalThis.fetch;
  vi.stubGlobal("fetch", ((...args: Parameters<typeof fetch>) =>
    /\/(?:operations|deal-radar)/.test(String(args[0]))
      ? Promise.resolve(jsonResponse({ status: "unknown" }))
      : publicationFetch(...args)) as typeof fetch);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(component);
    await flushAsyncWork();
  });
}

async function clickButton(label: string) {
  const button = Array.from(
    container?.querySelectorAll<HTMLButtonElement>("button") ?? [],
  ).find((candidate) => candidate.textContent?.includes(label));
  expect(button).toBeTruthy();
  await act(async () => {
    button?.click();
    await flushAsyncWork();
  });
}

async function selectResearchQueue() {
  const queue=Array.from(container?.querySelectorAll("select")??[]).find(select=>Array.from(select.options).some(option=>option.value==="CANDIDATES"));
  await act(async()=>{
    if(queue){queue.value="CANDIDATES";queue.dispatchEvent(new Event("change",{bubbles:true}));await flushAsyncWork();}
  });
}

function albumBenchmark() {
  const capturedAt=now();
  const endDate=capturedAt.slice(0,10);
  const startDate=new Date(Date.parse(capturedAt)-1095*86400000).toISOString().slice(0,10);
  return {
    version:1,status:"observed",source:"ebay-product-research",scope:"provisional_album_across_pressings",currency:"USD",lowPrice:18,highPrice:32,weightedMeanPrice:24,weightedMedianPrice:22,
    unitsSold1095Days:24,listingCount:4,capturedAt,query:"Runtime Test Artist Runtime Test Album",
    url:"https://www.ebay.com/sh/research?keywords=Runtime+Test+Artist+Runtime+Test+Album&dayRange=1095&conditionId=1000&categoryId=176985&tabName=SOLD",
    volumeSupported:true,sampleStatus:"volume_supported",sampleComplete:true,unitCountBasis:"matched_captured_rows",priceBasis:"observed_listing_averages",shippingIncluded:false,
    observedWindow:{startDate,endDate},
  };
}

async function flushAsyncWork() {
  await Promise.resolve();
  if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
  else await new Promise((resolve) => setTimeout(resolve, 0));
  await Promise.resolve();
}

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    headers: { "content-type": "application/json" },
    status: 200,
  });
}

function errorResponse(error: string) {
  return new Response(JSON.stringify({ error }), {
    headers: { "content-type": "application/json" },
    status: 503,
  });
}

function now() {
  return new Date().toISOString();
}

function validatedBuyFind(purchasePrice = 10) {
  const capturedAt = now();
  return {
    activeEvidence: {
      capturedAt,
      exactMatchedListingCount: 2,
      matchConfidence: "high",
      rawListingsInspected: 25,
      searchComplete: true,
      status: "available",
    },
    artist: "Runtime Test Artist",
    capturedAt,
    condition: "new/sealed",
    conservativeResalePrice: 45,
    id: "runtime-buy",
    costs: { inboundShipping: 5 },
    opportunityType: "product_deal",
    purchasePrice,
    purchaseOfferVerification: "direct_retailer",
    soldEvidence: {
      capturedAt,
      condition: "new_sealed",
      conservativeResalePrice: 45,
      latestSaleDate: capturedAt.slice(0, 10),
      matchConfidence: "high",
      ...annualEvidence(capturedAt, 45),
      status: "validated",
      unitsSold30Days: 5,
      unitsSold90Days: 12,
      unitsSold365Days: 30,
    },
    sourceCurrency: "USD",
    sourceId: "runtime-store",
    sourceListingTitle: "Runtime Test Artist - Runtime Test Album Vinyl LP",
    sourceName: "Runtime Records",
    sourceUrl: "https://runtime-records.example/products/runtime-test-album",
    title: "Runtime Test Album",
  };
}

function saleCampaign() {
  return {
    artist: "Sale alert",
    capturedAt: "2026-07-10T12:00:00.000Z",
    firstSeenAt: "2026-07-10T12:00:00.000Z",
    id: "sale-store-campaign",
    lastSeenAt: "2026-07-15T12:00:00.000Z",
    opportunityType: "sitewide_sale",
    purchasePrice: 0,
    saleCampaignId: "campaign-1",
    saleDiscountPercent: 40,
    saleEvidence: "40% off select vinyl.",
    saleFingerprint: "campaign-1-v2",
    saleScope: "vinyl-wide",
    saleSignal: "40% off select vinyl.",
    saleStatus: "changed",
    saleVerification: "retailer-page",
    sourceId: "sale-store",
    sourceName: "Sale Store",
    sourceUrl: "https://sale-store.example/sale",
    title: "40% sale",
  };
}

function siteSaleStat(label: string): string | undefined {
  return (
    Array.from(
      container?.querySelectorAll<HTMLElement>(
        ".site-sale-stats .seller-stat",
      ) ?? [],
    )
      .find((stat) => stat.querySelector("span")?.textContent === label)
      ?.querySelector("strong")?.textContent ?? undefined
  );
}

function transition(id: string, reason: string, at: string) {
  return {
    at,
    campaignId: "campaign-1",
    fromStatus: "ongoing",
    id,
    reason,
    runId: "sale-run",
    sourceId: "sale-store",
    toStatus: "changed",
  };
}
