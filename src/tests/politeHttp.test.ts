import { describe, expect, it, vi } from "vitest";
import { createPoliteFetcher, createRetailVerificationFetcher } from "../../scripts/lib/politeHttp.mjs";

describe("polite HTTP scheduling", () => {
  it("recovers a dropped daily offer read once inside the same verification", async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce({status:200});
    const sleep = vi.fn(async () => {});
    const read = createRetailVerificationFetcher(true, { fetchImpl, sleep });
    expect((await read("https://shop.example/products/test.js")).status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1500);
  });

  it("caps transport failures and never retries writes, cancelled reads or ordinary catalog calls", async () => {
    for (const [daily, method, name, calls] of [
      [true,"GET","TimeoutError",2], [true,"GET","AbortError",1],
      [true,"POST","TypeError",1], [false,"GET","TypeError",1],
    ] as const) {
      const fetchImpl = vi.fn().mockRejectedValue(new DOMException("failed",name));
      const read = createRetailVerificationFetcher(daily, {fetchImpl, sleep:async () => {}});
      await expect(read("https://shop.example/products/test.js",{method})).rejects.toThrow("failed");
      expect(fetchImpl).toHaveBeenCalledTimes(calls);
    }
  });

  it.each([401,403,404,429,503])("respects a retailer response of %s immediately", async status => {
    const fetchImpl = vi.fn().mockResolvedValue({status});
    const read = createRetailVerificationFetcher(true, {fetchImpl, sleep:async () => {}});
    expect((await read("https://shop.example/products/test.js")).status).toBe(status);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("paces different Shopify stores together without delaying unrelated retailers", async () => {
    vi.useFakeTimers();
    try {
      const calls: string[] = [];
      const read = createPoliteFetcher({
        pacedHosts: new Set(["first.example", "second.example"]), minStartIntervalMs: 850,
        fetchImpl: async url => { calls.push(new URL(url).host); return { status: 200 }; },
      });
      const result = Promise.all(["first", "second", "other"].map(host => read("https://" + host + ".example/")));
      await vi.advanceTimersByTimeAsync(849);
      expect(calls).toEqual(["first.example", "other.example"]);
      await vi.advanceTimersByTimeAsync(1);
      await result;
      expect(calls).toEqual(["first.example", "other.example", "second.example"]);
    } finally { vi.useRealTimers(); }
  });
  it("retries retryable responses with bounded backoff", async () => {
    const delays: number[] = [];
    let attempts = 0;
    const politeFetch = createPoliteFetcher({
      baseRetryDelayMs: 25,
      fetchImpl: async () => {
        attempts += 1;
        return { headers: new Headers(), status: attempts === 1 ? 503 : 200 };
      },
      maxRetries: 2,
      minHostDelayMs: 0,
      sleep: async (milliseconds: number) => {
        delays.push(milliseconds);
      },
    });

    const response = await politeFetch("https://shop.example/sale");
    expect(response.status).toBe(200);
    expect(attempts).toBe(2);
    expect(delays).toEqual([25]);
  });

  it("clamps extreme Retry-After and exponential backoff delays", async () => {
    const delays: number[] = [];
    let attempts = 0;
    const politeFetch = createPoliteFetcher({
      baseRetryDelayMs: 1_000,
      fetchImpl: async () => {
        attempts += 1;
        return {
          headers: new Headers(attempts === 1 ? { "retry-after": "86400" } : {}),
          status: attempts <= 2 ? 503 : 200,
        };
      },
      maxRetries: 2,
      maxRetryDelayMs: 50,
      minHostDelayMs: 0,
      sleep: async (milliseconds: number) => {
        delays.push(milliseconds);
      },
    });

    const response = await politeFetch("https://shop.example/rate-limited");
    expect(response.status).toBe(200);
    expect(attempts).toBe(3);
    expect(delays).toEqual([50, 50]);
  });

  it("retries a timed-out attempt", async () => {
    let attempts = 0;
    const politeFetch = createPoliteFetcher({
      fetchImpl: async () => {
        attempts += 1;
        if (attempts === 1) throw new DOMException("timed out", "TimeoutError");
        return { headers: new Headers(), status: 200 };
      },
      maxRetries: 1,
      minHostDelayMs: 0,
      sleep: async () => undefined,
    });

    expect((await politeFetch("https://shop.example/slow")).status).toBe(200);
    expect(attempts).toBe(2);
  });

  it("never overlaps requests to the same host", async () => {
    let activeForHost = 0;
    let maxActiveForHost = 0;
    const politeFetch = createPoliteFetcher({
      fetchImpl: async () => {
        activeForHost += 1;
        maxActiveForHost = Math.max(maxActiveForHost, activeForHost);
        await new Promise((resolve) => setTimeout(resolve, 5));
        activeForHost -= 1;
        return { headers: new Headers(), status: 200 };
      },
      maxConcurrency: 3,
      maxPerHost: 1,
      maxRetries: 0,
      minHostDelayMs: 0,
    });

    await Promise.all([
      politeFetch("https://shop.example/a"),
      politeFetch("https://shop.example/b"),
      politeFetch("https://shop.example/c"),
    ]);
    expect(maxActiveForHost).toBe(1);
  });
});
