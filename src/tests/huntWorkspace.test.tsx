import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../App";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: ReturnType<typeof createRoot>;
const name = "Smooth Sailing";
const url = "https://shop.example/products/sailing";
const stamp = new Date().toISOString();
const snapshot = {
  at: stamp,
  through: stamp,
  checks: [],
  records: [
    {
      id: "A",
      name: "Signal / " + name,
      group: "Album",
      shop: "Local Shop",
      reason: "",
      variants: [],
      size: 10,
      d30: 12,
      d45: 14,
      d90: 16,
      tenth: 14,
      first: stamp,
      last: stamp,
      cap: 15,
      item: 28,
      net: 23,
      count: 20,
      refundUnits: 0,
    },
  ],
  leads: [
    {
      url,
      title: "Signal - " + name,
      source: "Google",
      first: stamp,
      last: stamp,
      checked: stamp,
      sitewide: false,
      price: 12,
      closed: false,
    },
  ],
};
const button = (pattern: RegExp) =>
  Array.from(document.querySelectorAll("button")).find((el) => pattern.test(el.textContent || ""))!;
const click = async (el: HTMLElement) => {
  await act(async () => el.click());
};
async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
async function start(withLocalFile = true) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (uri: string) =>
      withLocalFile && uri.endsWith("/hunt") ? Response.json(snapshot) : new Response("offline", { status: 503 }),
    ),
  );
  window.location.hash = "#/top-deals";
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<App />);
  });
}
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

it("directs the hosted file picker to the user copy outside AppData", async () => {
  await start(false);
  await go("#/retail-arbitrage");
  expect(document.querySelector(".hd-sources code")?.textContent).toBe("%USERPROFILE%\\RecordScanner\\hunt.json");
  expect(document.body.textContent).not.toContain("%LOCALAPPDATA%");
});
it("keeps the private hunt usable when research and retailer feeds fail, and saves skips separately", async () => {
  await start();
  const link = () => document.querySelector('a[href="' + url + '"]');
  expect(link()?.textContent).toContain(name);
  expect(document.querySelector(".hd-match")?.textContent).toContain("up to 10 copies");
  expect(document.querySelector(".picks-albums")?.textContent).toContain("No verified album buys");
  await click(document.querySelector(".hd-skip")!);
  expect(link()).toBeNull();
  await click(button(/Restore skipped/));
  expect(link()).toBeTruthy();
});
it("subtracts saved stock from the same title on both pages without modifying Scanner", async () => {
  await start();
  await go("#/retail-arbitrage");
  await click(button(/Smooth Sailing/));
  const held = document.querySelector<HTMLInputElement>(".hd-fields input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(held, "8");
    held.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click(button(/Save stock/));
  expect(button(/Smooth Sailing/).textContent).toContain("8 on hand");
  await go("#/scanner");
  expect(document.querySelector(".hunt-app")).toBeNull();
  expect(document.querySelector(".scanner-workbench")).toBeTruthy();
  await go("#/top-deals");
  expect(document.querySelector(".hd-match")?.textContent).toContain("up to 2 copies");
  expect(
    vi.mocked(fetch).mock.calls.every(([uri, init]) => String(uri).startsWith("/api/") && !init?.body),
  ).toBe(true);
});
