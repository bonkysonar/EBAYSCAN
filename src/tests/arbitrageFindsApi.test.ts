import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/arbitrage/vinylShopSources", () => ({
  getActiveRetailSources: () => [{ id: "store" }],
}));
import {
  assertFinalArbitragePayload,
  readArbitrageFindsHistory,
  readLatestArbitrageFinds,
  uploadArbitrageFinds,
} from "../server/arbitrageFindsApi";

describe("arbitrage finds publication", () => {
  const originalUploadToken = process.env.ARBITRAGE_UPLOAD_TOKEN;
  const originalBlobToken = process.env.BLOB_READ_WRITE_TOKEN;
  let workspace = "";

  it.each(["2026-09-05T10:37:23.6Z", "2026-09-05T10:37:23.60Z", "2026-09-05T10:37:23.600Z"])("preserves valid fractional-second observation timestamps: %s", (capturedAt) => {
    const payload = finalPayload({ finds: [productFind({ capturedAt })] });
    expect(assertFinalArbitragePayload(payload).finds[0].capturedAt).toBe(capturedAt);
  });

  it.each(["yesterday", "2026-09-05", "2026-09-05T10:37:23.badZ"])("still rejects invalid observation timestamps: %s", (capturedAt) => {
    expect(() => assertFinalArbitragePayload(finalPayload({ finds: [productFind({ capturedAt })] }))).toThrow("capturedAt must be an ISO timestamp");
  });

  it("accepts only a complete backup report with three distinct products and a bounded public notice", () => {
    const backupResearch = {slot:2,outcome:"blocked_unpriced",label:"Example — Blocked"};
    const finds = ["first","second","third"].map(id => productFind({id,title:id,requireFastTurn:true}));
    const payload = finalPayload({backupResearch,finds,
      researchProgress:{planned:3,completed:3,complete:true,noRows:1,validated:2},
      researchQueue:{offers:3,distinctQueries:3,tasks:3,reused:3}});
    expect(assertFinalArbitragePayload(payload).backupResearch).toEqual(backupResearch);
    for (const change of [{backupResearch:null},{backupResearch:{...backupResearch,slot:4}},
      {backupResearch:{...backupResearch,price:25}}, {researchProgress:{}}, {researchExclusions:[{}]},
      {finds:finds.slice(1)},{finds:[finds[0],finds[0],finds[2]]},{finds:[finds[0],finds[1],productFind()]}])
      expect(()=>assertFinalArbitragePayload({...payload,...change})).toThrow("A backup requires");
  });

  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), "record-scanner-arbitrage-"));
    process.env.ARBITRAGE_UPLOAD_TOKEN = "test-upload-token";
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  afterEach(() => {
    rmSync(workspace, { force: true, recursive: true });
    restoreEnv("ARBITRAGE_UPLOAD_TOKEN", originalUploadToken);
    restoreEnv("BLOB_READ_WRITE_TOKEN", originalBlobToken);
  });

  it("publishes an immutable final run and atomically points latest to it", async () => {
    const result = await uploadArbitrageFinds(
      workspace,
      finalPayload({ createdAt: "2026-07-13T12:45:44.923Z", runId: "daily-2026-07-13" }),
      "test-upload-token",
    );

    const directory = join(workspace, "exports", "arbitrage-finds");
    const pointerPath = join(directory, "latest.json");
    const runPath = join(directory, "runs", "daily-2026-07-13", "final.json");
    expect(result).toMatchObject({
      runId: "daily-2026-07-13",
      status: "published",
      storage: "local-filesystem",
    });
    expect(existsSync(pointerPath)).toBe(true);
    expect(existsSync(runPath)).toBe(true);
    expect(JSON.parse(readFileSync(pointerPath, "utf8"))).toMatchObject({
      runId: "daily-2026-07-13",
      storagePath: "arbitrage-finds/runs/daily-2026-07-13/final.json",
    });
    expect(JSON.parse(readFileSync(runPath, "utf8"))).toMatchObject({
      phase: "final",
      publication: {
        runId: "daily-2026-07-13",
      },
      runId: "daily-2026-07-13",
      schemaVersion: 2,
    });
  });

  it("removes destination postal data from public publication artifacts", async () => {
    const diagnosticUrl =
      "https://api.ebay.com/buy/browse/v1/item_summary/search?filter=conditionIds%3A%7B1000%7D%2CdeliveryPostalCode%3A19406%2CpriceCurrency%3AUSD";
    const sourceReports = [
      {
        ...sourceReport("healthy"),
        adapterStats: {
          browseApi: {
            errors: [{ message: "Invalid deliveryPostalCode value 19406" }],
            pageReports: [{ requestedUrl: diagnosticUrl, resolvedUrl: diagnosticUrl }],
          },
        },
      },
    ];

    await uploadArbitrageFinds(
      workspace,
      finalPayload({
        finds: [
          productFind({
            id: "private-postal-candidate",
            purchaseOfferVerification: "discovery_lead",
            shippingDestinationPostalCode: "19406",
          }),
        ],
        runId: "postal-redaction-run",
        sourceReports,
      }),
      "test-upload-token",
    );

    const runPath = join(
      workspace,
      "exports",
      "arbitrage-finds",
      "runs",
      "postal-redaction-run",
      "final.json",
    );
    const rawStoredPayload = readFileSync(runPath, "utf8");
    expect(rawStoredPayload).not.toContain("19406");
    expect(rawStoredPayload).not.toContain("shippingDestinationPostalCode");
    expect(rawStoredPayload).not.toContain("deliveryPostalCode");
  });

  it("preserves observed album demand, bounded sold windows, and research progress on the public API", async () => {
    const albumDemand = {
      version: 1, status: "observed", source: "ebay-product-research",
      scope: "album_across_conditions_and_editions", artistMatchConfirmed: true,
      albumMatchConfirmed: true, capturedAt: "2026-07-13T12:45:44.923Z",
      latestSaleDate: "2026-07-12", unitsSold: 3, unitsSold90Days: null,
      unitsSold365Days: null, transactionCount: null,
    };
    const observedWindow = { startDate: "2026-04-14", endDate: "2026-07-13" };
    const researchProgress = {
      planned: 10, completed: 2, validated: 1, noRows: 1, failed: 0, pending: 8,
      researchedRows: 2, limit: 240, outsidePlan: 0, complete: false, status: "incomplete",
    };
    await uploadArbitrageFinds(workspace, finalPayload({
      runId: "evidence-preservation", researchProgress,
      finds: [productFind({ albumDemand, soldEvidence: {
        source: "ebay-product-research", status: "candidate", observedWindow,
        velocityEvidence: "verified_window_totals", unitsSold90Days: 3,
      } })],
    }), "test-upload-token");
    const latest = await readLatestArbitrageFinds(workspace);
    expect(latest).toMatchObject({ status: "available", payload: {
      researchProgress,
      finds: [expect.objectContaining({ albumDemand, soldEvidence: expect.objectContaining({
        observedWindow, velocityEvidence: "verified_window_totals", unitsSold90Days: 3,
      }) })],
    } });
  });

  it("publishes immutable benchmark updates without refreshing retail or campaign observations and retries safely", async () => {
    const now = Date.now();
    const oldTime = new Date(now - 8 * 60 * 60 * 1000).toISOString();
    await uploadArbitrageFinds(workspace, finalPayload({
      runId: "benchmark-base", createdAt: oldTime,
      finds: [productFind({ capturedAt: oldTime, averageSoldPrice: 22,
        soldEvidence: { source: "ebay-product-research", status: "candidate", unitsSold90Days: 3 } }),
        productFind({ id: "retained", capturedAt: oldTime })],
      saleEvents: [saleEvent({ capturedAt: oldTime })],
      sourceReports: [{ ...sourceReport("healthy"), verifiedAt: oldTime }],
    }), "test-upload-token");
    const read = await readLatestArbitrageFinds(workspace);
    if (read.status !== "available") throw new Error("Baseline missing");
    const baseline = read.payload;
    const offer = baseline.finds.find((find) => find.id === "product")!;
    const benchmark = albumBenchmark(new Date(now).toISOString());
    const patch = finalPayload({
      runId: "benchmark-patch", createdAt: new Date(now).toISOString(),
      publicationMode: "evidence_updates", evidenceUpdateVersion: 1,
      evidenceUpdates: { scope: "album_price_benchmarks", baseRunId: baseline.runId },
      finds: [{ ...offer, albumPriceBenchmark: benchmark, averageSoldPrice: 999 }],
      sourceReports: [], saleEvents: [], saleObservations: [],
    });
    const result = await uploadArbitrageFinds(workspace, patch, "test-upload-token");
    expect(result).toMatchObject({ status: "published", runId: "benchmark-patch" });
    const after = await readLatestArbitrageFinds(workspace);
    if (after.status !== "available") throw new Error("Updated publication missing");
    expect(after.payload.finds.map((find) => find.id)).toEqual(baseline.finds.map((find) => find.id));
    expect(after.payload.finds.find((find) => find.id === "product")).toMatchObject({
      capturedAt: oldTime, purchasePrice: offer.purchasePrice,
      averageSoldPrice: offer.averageSoldPrice, soldEvidence: offer.soldEvidence,
      albumPriceBenchmark: benchmark,
    });
    expect(after.payload.sourceReports).toEqual(baseline.sourceReports);
    expect(after.payload.saleCampaignLedger).toEqual(baseline.saleCampaignLedger);
    expect(after.payload.saleEvents).toEqual(baseline.saleEvents);
    expect(after.payload.sourceUpdates).toMatchObject({ updatedSourceIds: [], lastBroadScanAt: oldTime });
    expect(existsSync(join(workspace, "exports/arbitrage-finds/runs/benchmark-base/final.json"))).toBe(true);
    await expect(uploadArbitrageFinds(workspace, patch, "test-upload-token")).resolves.toMatchObject({ status: "already-published" });
    await expect(uploadArbitrageFinds(workspace, { ...patch, runId: "stale-patch", createdAt: new Date(now + 1000).toISOString() }, "test-upload-token")).rejects.toMatchObject({ statusCode: 409 });
    expect((await readLatestArbitrageFinds(workspace))).toMatchObject({ payload: { runId: "benchmark-patch" } });
  });

  it("rejects a benchmark patch that changes acquisition evidence and leaves latest untouched", async () => {
    const now = Date.now();
    await uploadArbitrageFinds(workspace, finalPayload({ runId: "unchanged-base", createdAt: new Date(now - 10000).toISOString(), finds: [productFind()] }), "test-upload-token");
    await expect(uploadArbitrageFinds(workspace, finalPayload({
      runId: "spoofed-patch", createdAt: new Date(now).toISOString(), publicationMode: "evidence_updates", evidenceUpdateVersion: 1,
      evidenceUpdates: { scope: "album_price_benchmarks", baseRunId: "unchanged-base" },
      finds: [productFind({ capturedAt: new Date(now).toISOString(), albumPriceBenchmark: albumBenchmark(new Date(now).toISOString()) })],
    }), "test-upload-token")).rejects.toMatchObject({ statusCode: 422 });
    expect(await readLatestArbitrageFinds(workspace)).toMatchObject({ payload: { runId: "unchanged-base" } });
    expect(existsSync(join(workspace, "exports/arbitrage-finds/runs/spoofed-patch/final.json"))).toBe(false);
  });

  it("rejects draft, legacy, and unsafe run payloads", async () => {
    await expect(
      uploadArbitrageFinds(
        workspace,
        { ...finalPayload(), phase: "scan", publicationStatus: "draft" },
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      uploadArbitrageFinds(
        workspace,
        { ...finalPayload(), publicationStatus: "draft" },
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      uploadArbitrageFinds(
        workspace,
        {
          createdAt: "2026-07-13T12:45:44.923Z",
          finds: [],
          source: "daily-vinyl-retail-arbitrage-scan",
        },
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      uploadArbitrageFinds(workspace, finalPayload({ runId: "../../outside" }), "test-upload-token"),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          createdAt: "2099-01-01T00:00:00.000Z",
          runId: "future-run",
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects a final run when direct-retailer coverage is below the publication floor", async () => {
    const sourceReports = Array.from({ length: 10 }, (_, index) => ({
      candidateCount: index < 6 ? 2 : 0,
      catalogHealth: index < 6 ? "healthy" : "failed",
      catalogPageAvailableCount: index < 6 ? 1 : 0,
      crawlType: "retailer",
      id: `source-${index}`,
      productParseHealth: index < 6 ? "productive" : "failed",
      salePageAvailableCount: index < 6 ? 1 : 0,
      salePageHealth: index < 6 ? "healthy" : "failed",
      status: index < 6 ? "candidates" : "error",
    }));

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({ runId: "low-coverage-run", sourceReports }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("stores a server-assessed quality summary for an authoritative complete run", async () => {
    const sourceReports = [{
      candidateCount: 2,
      catalogHealth: "healthy",
      catalogPageAvailableCount: 1,
      crawlType: "retailer",
      id: "store",
      productParseHealth: "productive",
      salePageAvailableCount: 1,
      salePageHealth: "healthy",
      status: "candidates",
    }];

    await uploadArbitrageFinds(
      workspace,
      finalPayload({ runId: "degraded-coverage-run", sourceReports }),
      "test-upload-token",
    );
    const latest = await readLatestArbitrageFinds(workspace);

    expect(latest).toMatchObject({
      payload: {
        runQuality: {
          directCatalogCoverageRate: 1,
          directProductiveRate: 1,
          publishable: true,
          status: "healthy",
        },
      },
      status: "available",
    });
  });

  it("rejects targeted scans even when every selected source was reachable", async () => {
    const sourceReports = Array.from({ length: 2 }, (_, index) => ({
      candidateCount: 2,
      catalogHealth: "healthy",
      catalogPageAvailableCount: 1,
      crawlType: "retailer",
      id: `selected-source-${index}`,
      productParseHealth: "productive",
      status: "candidates",
    }));

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          runId: "targeted-scan-run",
          runManifest: {
            scannedSourceCount: 2,
            sourceCatalogCount: 120,
          },
          sourceReports,
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("rejects a targeted manifest even when its source counts self-report as complete", async () => {
    const sourceReports = [sourceReport("healthy")];
    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          runId: "targeted-equal-count-run",
          runManifest: {
            requestedSourceIds: ["store"],
            scannedSourceCount: 1,
            sourceCatalogCount: 1,
          },
          sourceReports,
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("rejects a self-attested complete run whose source IDs do not match the configured catalog", async () => {
    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          runId: "forged-catalog-run",
          sourceReports: [{ ...sourceReport("healthy"), id: "not-the-configured-store" }],
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("rejects runs whose manifest omits scanned source reports", async () => {
    const sourceReports = Array.from({ length: 2 }, (_, index) => ({
      candidateCount: 2,
      catalogHealth: "healthy",
      catalogPageAvailableCount: 1,
      crawlType: "retailer",
      id: `reported-source-${index}`,
      productParseHealth: "productive",
      status: "candidates",
    }));

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          runId: "missing-report-run",
          runManifest: {
            scannedSourceCount: 3,
            sourceCatalogCount: 3,
          },
          sourceReports,
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("rejects schema-v2 publications that omit source reports, manifest counts, or per-source diagnostics", async () => {
    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({ runId: "missing-source-reports", sourceReports: [] }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({ runId: "missing-manifest-counts", runManifest: {} }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          runId: "missing-source-diagnostics",
          sourceReports: [{ id: "opaque-source" }],
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("rejects a reachable run when every direct-retailer parser is empty", async () => {
    const sourceReports = Array.from({ length: 10 }, (_, index) => ({
      candidateCount: 0,
      catalogHealth: "healthy",
      catalogPageAvailableCount: 1,
      crawlType: "retailer",
      id: `empty-source-${index}`,
      productParseHealth: "empty",
      status: "empty",
    }));

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({ runId: "all-parsers-empty", sourceReports }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("rejects duplicate source report IDs", async () => {
    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          runId: "duplicate-source-reports",
          sourceReports: [sourceReport("healthy"), sourceReport("healthy")],
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("leaves the latest pointer unchanged after targeted, malformed, and parser-empty uploads", async () => {
    await uploadArbitrageFinds(
      workspace,
      finalPayload({ runId: "known-good-baseline" }),
      "test-upload-token",
    );

    const attempts = [
      finalPayload({
        createdAt: "2026-07-14T12:45:44.923Z",
        runId: "bad-targeted",
        runManifest: {
          requestedSourceIds: ["store"],
          scannedSourceCount: 1,
          sourceCatalogCount: 1,
        },
      }),
      finalPayload({
        createdAt: "2026-07-14T12:45:44.923Z",
        runId: "bad-malformed",
        runManifest: {},
      }),
      finalPayload({
        createdAt: "2026-07-14T12:45:44.923Z",
        runId: "bad-empty-parsers",
        sourceReports: Array.from({ length: 10 }, (_, index) => ({
          candidateCount: 0,
          catalogHealth: "healthy",
          catalogPageAvailableCount: 1,
          crawlType: "retailer",
          id: `empty-${index}`,
          productParseHealth: "empty",
          status: "empty",
        })),
      }),
    ];

    for (const attempt of attempts) {
      await expect(
        uploadArbitrageFinds(workspace, attempt, "test-upload-token"),
      ).rejects.toMatchObject({ statusCode: 422 });
      expect(await readLatestArbitrageFinds(workspace)).toMatchObject({
        payload: { runId: "known-good-baseline" },
        status: "available",
      });
    }
  });

  it("rejects a fabricated BUY whose acquisition offer is not verified and preserves latest", async () => {
    await uploadArbitrageFinds(
      workspace,
      finalPayload({ runId: "buy-safety-baseline" }),
      "test-upload-token",
    );

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          createdAt: "2026-07-14T12:45:44.923Z",
          finds: [
            productFind({
              decision: "BUY",
              purchaseOfferVerification: "campaign_advertised",
              status: "BUY",
            }),
          ],
          runId: "fabricated-unverified-buy",
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 422 });

    expect(await readLatestArbitrageFinds(workspace)).toMatchObject({
      payload: { runId: "buy-safety-baseline" },
      status: "available",
    });
  });

  it("makes retries idempotent and rejects conflicting content for one runId", async () => {
    const payload = finalPayload({ runId: "same-run" });
    const first = await uploadArbitrageFinds(workspace, payload, "test-upload-token");
    const retry = await uploadArbitrageFinds(workspace, payload, "test-upload-token");

    expect(first.status).toBe("published");
    expect(retry).toMatchObject({ runId: "same-run", status: "already-published" });
    await expect(
      uploadArbitrageFinds(
        workspace,
        { ...payload, finds: [productFind({ id: "different-find" })] },
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("recovers a completed immutable run when the latest pointer was not committed", async () => {
    const payload = finalPayload({ runId: "recoverable-run" });
    const first = await uploadArbitrageFinds(workspace, payload, "test-upload-token");
    const pointerPath = join(workspace, "exports", "arbitrage-finds", "latest.json");
    rmSync(pointerPath);

    const recovered = await uploadArbitrageFinds(workspace, payload, "test-upload-token");
    expect(recovered).toMatchObject({
      fileName: first.fileName,
      payloadHash: first.payloadHash,
      runId: "recoverable-run",
      status: "published",
    });
    expect(await readLatestArbitrageFinds(workspace)).toMatchObject({
      payload: { runId: "recoverable-run" },
      status: "available",
    });
  });

  it("does not let an older final run replace latest", async () => {
    await uploadArbitrageFinds(
      workspace,
      finalPayload({ createdAt: "2026-07-14T12:00:00.000Z", runId: "run-newer" }),
      "test-upload-token",
    );

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({ createdAt: "2026-07-13T12:00:00.000Z", runId: "run-older" }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(await readLatestArbitrageFinds(workspace)).toMatchObject({
      payload: { runId: "run-newer" },
      status: "available",
    });
  });

  it("orders latest by scan observation time instead of later curation time", async () => {
    await uploadArbitrageFinds(
      workspace,
      finalPayload({
        createdAt: "2026-07-14T13:00:00.000Z",
        runId: "observed-july-14",
        saleCampaignLedger: emptyLedger("observed-july-14", "2026-07-14T12:00:00.000Z"),
      }),
      "test-upload-token",
    );

    await expect(
      uploadArbitrageFinds(
        workspace,
        finalPayload({
          createdAt: "2026-07-15T18:00:00.000Z",
          runId: "curated-late-but-observed-old",
          saleCampaignLedger: emptyLedger("curated-late-but-observed-old", "2026-07-13T12:00:00.000Z"),
        }),
        "test-upload-token",
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(await readLatestArbitrageFinds(workspace)).toMatchObject({
      payload: { runId: "observed-july-14" },
      status: "available",
    });
  });

  it("ignores a newer raw archive when no latest pointer exists", async () => {
    const directory = join(workspace, "exports", "arbitrage-finds");
    const finalPath = join(directory, "retail-arbitrage-2026-07-13.json");
    const rawPath = join(directory, "retail-arbitrage-2026-07-14T12-00-00-000Z.json");
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      finalPath,
      JSON.stringify({
        createdAt: "2026-07-13T12:00:00.000Z",
        finds: [],
        source: "daily-vinyl-retail-arbitrage-scan",
      }),
    );
    writeFileSync(
      rawPath,
      JSON.stringify({
        createdAt: "2026-07-14T12:00:00.000Z",
        finds: [],
        phase: "scan",
        publicationStatus: "draft",
        source: "daily-vinyl-retail-arbitrage-scan",
      }),
    );

    expect(await readLatestArbitrageFinds(workspace)).toMatchObject({
      fileName: "retail-arbitrage-2026-07-13.json",
      payload: { source: "daily-vinyl-retail-arbitrage-scan" },
      status: "available",
    });
  });

  it("preserves legacy site-wide alerts that exist only in finds", async () => {
    const directory = join(workspace, "exports", "arbitrage-finds");
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, "retail-arbitrage-2026-07-13.json"),
      JSON.stringify({
        createdAt: "2026-07-13T12:00:00.000Z",
        finds: [saleEvent()],
        source: "daily-vinyl-retail-arbitrage-scan",
      }),
    );

    const latest = await readLatestArbitrageFinds(workspace);
    expect(latest).toMatchObject({
      payload: {
        finds: [expect.objectContaining({ opportunityType: "sitewide_sale" })],
      },
      status: "available",
    });
  });

  it("deduplicates legacy sale-page variants and rebuilds summary counts from returned rows", async () => {
    const directory = join(workspace, "exports", "arbitrage-finds");
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, "retail-arbitrage-2026-07-13.json"),
      JSON.stringify({
        createdAt: "2026-07-13T12:00:00.000Z",
        finds: [
          saleEvent(),
          saleEvent({
            id: "sale-store-page-2",
            sourceUrl: "https://store.example/collections/sale?page=2&sort_by=best-selling",
          }),
          productFind({ id: "album" }),
          productFind({ id: "navigation", sourceListingTitle: "Home", title: "Home" }),
        ],
        source: "daily-vinyl-retail-arbitrage-scan",
        summary: {
          byDecision: { BUY: 50, REVIEW: 50, REJECT: 0, WATCH: 50 },
          findCount: 150,
          includedProductFindCount: 100,
          saleEventCount: 50,
        },
      }),
    );

    const latest = await readLatestArbitrageFinds(workspace);
    expect(latest.status).toBe("available");
    if (latest.status !== "available") return;
    expect(latest.payload.finds).toHaveLength(2);
    expect(new Set(latest.payload.finds.map((find) => find.id)).size).toBe(2);
    expect(latest.payload.finds.filter((find) => find.opportunityType === "sitewide_sale")).toHaveLength(1);
    expect(latest.payload.summary).toMatchObject({
      byDecision: { BUY: 0, REVIEW: 1, REJECT: 0, WATCH: 1 },
      findCount: 2,
      includedProductFindCount: 1,
      saleEventCount: 1,
    });
  });

  it("orders pointerless legacy finals by observation time instead of file modification time", async () => {
    const directory = join(workspace, "exports", "arbitrage-finds");
    mkdirSync(directory, { recursive: true });
    const newerPath = join(directory, "retail-arbitrage-newer.json");
    const olderPath = join(directory, "retail-arbitrage-older.json");
    writeFileSync(
      newerPath,
      JSON.stringify({
        createdAt: "2026-07-15T12:00:00.000Z",
        finds: [],
        source: "daily-vinyl-retail-arbitrage-scan",
      }),
    );
    writeFileSync(
      olderPath,
      JSON.stringify({
        createdAt: "2026-07-14T12:00:00.000Z",
        finds: [],
        source: "daily-vinyl-retail-arbitrage-scan",
      }),
    );
    const early = new Date("2026-07-01T00:00:00.000Z");
    const late = new Date("2026-07-20T00:00:00.000Z");
    utimesSync(newerPath, early, early);
    utimesSync(olderPath, late, late);

    expect(await readLatestArbitrageFinds(workspace)).toMatchObject({
      fileName: "retail-arbitrage-newer.json",
      payload: { createdAt: "2026-07-15T12:00:00.000Z" },
      status: "available",
    });
  });

  it("can migrate the same legacy final artifact to pointer-backed publication", async () => {
    const directory = join(workspace, "exports", "arbitrage-finds");
    mkdirSync(directory, { recursive: true });
    const legacy = {
      createdAt: "2026-07-13T12:45:44.923Z",
      finds: [],
      saleEvents: [],
      source: "daily-vinyl-retail-arbitrage-scan",
    };
    writeFileSync(join(directory, "retail-arbitrage-2026-07-13.json"), JSON.stringify(legacy));

    const result = await uploadArbitrageFinds(
      workspace,
      {
        ...legacy,
        phase: "final",
        publicationStatus: "final",
        runId: "migrated-legacy-run",
        saleObservations: [],
        schemaVersion: 2,
        runManifest: {
          requestedSourceIds: [],
          scannedSourceCount: 1,
          sourceCatalogCount: 1,
        },
        sourceReports: [sourceReport("healthy")],
      },
      "test-upload-token",
    );

    expect(result).toMatchObject({ runId: "migrated-legacy-run", status: "published" });
    expect(existsSync(join(directory, "latest.json"))).toBe(true);
  });

  it("persists campaign history, uses failures as unknown, and ends after two successful misses", async () => {
    await uploadArbitrageFinds(
      workspace,
      finalPayload({
        createdAt: "2026-07-13T12:00:00.000Z",
        finds: [saleEvent()],
        runId: "run-day-1",
        saleEvents: [saleEvent()],
        saleObservations: [saleEvent()],
        sourceReports: [sourceReport("healthy")],
      }),
      "test-upload-token",
    );
    await uploadArbitrageFinds(
      workspace,
      finalPayload({
        createdAt: "2026-07-14T12:00:00.000Z",
        runId: "run-day-2",
        saleEvents: [],
        saleObservations: [],
        sourceReports: [sourceReport("blocked")],
      }),
      "test-upload-token",
    );

    let latest = await readLatestArbitrageFinds(workspace);
    expect(latest).toMatchObject({
      payload: {
        saleEvents: [],
        saleCampaignLedger: {
          campaigns: [
            expect.objectContaining({
              lastSeenAt: "2026-07-13T12:00:00.000Z",
              saleMissCount: 0,
              saleStatus: "unknown",
            }),
          ],
        },
      },
    });

    await uploadArbitrageFinds(
      workspace,
      finalPayload({
        createdAt: "2026-07-15T12:00:00.000Z",
        runId: "run-day-3",
        saleEvents: [],
        saleObservations: [],
        sourceReports: [sourceReport("healthy")],
      }),
      "test-upload-token",
    );
    await uploadArbitrageFinds(
      workspace,
      finalPayload({
        createdAt: "2026-07-16T12:00:00.000Z",
        runId: "run-day-4",
        saleEvents: [],
        saleObservations: [],
        sourceReports: [sourceReport("healthy")],
      }),
      "test-upload-token",
    );

    latest = await readLatestArbitrageFinds(workspace);
    expect(latest).toMatchObject({ payload: { saleEvents: [] } });
    const history = await readArbitrageFindsHistory(workspace, { sourceId: "store" });
    expect(history).toMatchObject({
      campaigns: [
        expect.objectContaining({
          endedAt: "2026-07-16T12:00:00.000Z",
          lastSeenAt: "2026-07-13T12:00:00.000Z",
          saleMissCount: 2,
          saleStatus: "ended",
        }),
      ],
      runId: "run-day-4",
      status: "available",
      summary: { ended: 1 },
    });
    expect(history.status === "available" ? history.events.map((event) => event.reason) : []).toEqual(
      expect.arrayContaining(["first_seen", "source_check_failed", "successful_miss", "ended_after_successful_misses"]),
    );
  });

  it("keeps valid unknown-artist records while filtering obvious non-record navigation", async () => {
    await uploadArbitrageFinds(
      workspace,
      finalPayload({
        finds: [
          productFind({ artist: "Unknown Artist", id: "soundtrack", title: "Stranger Things 5 Soundtrack" }),
          productFind({ artist: "Select Accts", id: "navigation", title: "Home" }),
          productFind({
            id: "mixed-shopify",
            shopifyVariantTitle: "2xLP",
            sourceListingTitle: "Artist - Album (CD / Vinyl) - 2xLP",
          }),
        ],
      }),
      "test-upload-token",
    );

    const latest = await readLatestArbitrageFinds(workspace);
    expect(latest.status === "available" ? latest.payload.finds.map((find) => find.id) : []).toEqual([
      "soundtrack",
      "mixed-shopify",
    ]);
  });

  it("requires the configured upload token", async () => {
    await expect(uploadArbitrageFinds(workspace, finalPayload(), "wrong-token")).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});

function finalPayload(overrides: Record<string, unknown> = {}) {
  const sourceReports = Array.isArray(overrides.sourceReports)
    ? overrides.sourceReports
    : [sourceReport("healthy")];
  return {
    createdAt: "2026-07-13T12:45:44.923Z",
    finds: [],
    phase: "final",
    publicationStatus: "final",
    runId: "daily-2026-07-13-default",
    saleEvents: [],
    saleObservations: [],
    schemaVersion: 2,
    source: "daily-vinyl-retail-arbitrage-scan",
    runManifest: {
      requestedSourceIds: [],
      scannedSourceCount: sourceReports.length,
      sourceCatalogCount: sourceReports.length,
    },
    sourceReports,
    ...overrides,
  };
}

function productFind(overrides: Record<string, unknown> = {}) {
  return {
    artist: "Artist",
    capturedAt: "2026-07-13T12:45:44.923Z",
    id: "product",
    opportunityType: "product_deal",
    purchasePrice: 10,
    sourceId: "store",
    sourceName: "Store",
    sourceUrl: "https://store.example/products/album",
    title: "Album",
    ...overrides,
  };
}

function albumBenchmark(capturedAt: string) {
  const end = Date.parse(capturedAt.slice(0, 10));
  return {
    version: 1, status: "observed", source: "ebay-product-research",
    scope: "provisional_album_across_pressings", currency: "USD",
    lowPrice: 10, highPrice: 30, weightedMeanPrice: 20, weightedMedianPrice: 20,
    unitsSold1095Days: 12, listingCount: 2, capturedAt, query: "Artist Album",
    url: "https://www.ebay.com/sh/research?keywords=Artist+Album&dayRange=1095&categoryId=176985&conditionId=1000&tabName=SOLD&marketplace=EBAY-US",
    observedWindow: { startDate: new Date(end - 1095 * 86400000).toISOString().slice(0, 10), endDate: capturedAt.slice(0, 10) },
    sampleComplete: false, unitCountBasis: "matched_captured_rows", priceBasis: "observed_listing_averages", shippingIncluded: false,
    volumeSupported: true, sampleStatus: "volume_supported",
  };
}

function saleEvent(overrides: Record<string, unknown> = {}) {
  return {
    artist: "Sale alert",
    capturedAt: "2026-07-13T12:00:00.000Z",
    id: "sale-store",
    opportunityType: "sitewide_sale",
    purchasePrice: 0,
    saleDiscountPercent: 40,
    saleEvidence: "Banner: 40% off all vinyl.",
    saleFingerprint: "store-sale-40",
    saleScope: "vinyl-wide",
    saleSignal: "Store has 40% off all vinyl.",
    saleVerification: "retailer-page",
    sourceId: "store",
    sourceName: "Store",
    sourceUrl: "https://store.example/collections/sale",
    title: "40%+ sale: Store",
    ...overrides,
  };
}

function sourceReport(status: string) {
  return {
    candidateCount: 1,
    catalogHealth: "healthy",
    catalogPageAvailableCount: 1,
    crawlType: "retailer",
    id: "store",
    productParseHealth: "productive",
    salePageHealth: { status },
    status: status === "healthy" ? "empty" : "partial",
  };
}

function emptyLedger(runId: string, updatedAt: string) {
  return {
    campaigns: [],
    history: [],
    runId,
    schemaVersion: 1,
    updatedAt,
  };
}

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
