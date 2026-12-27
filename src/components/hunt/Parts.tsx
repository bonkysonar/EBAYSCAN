import { useState, type ReactNode } from "react";

const glyphs = {
  disc: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2" />
      <path d="M6 12a6 6 0 0 1 6-6m6 6a6 6 0 0 1-6 6" />
    </>
  ),
  external: <path d="M6 18 18 6M6 6h12v12" />,
  next: <path d="M4 12h16m-6-6 6 6-6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  scan: <path d="M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4M7 8v8m5-8v8m5-8v8" />,
  source: (
    <>
      <path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10" />
      <circle cx="9" cy="6" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="9" cy="18" r="2" />
    </>
  ),
  search: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="m15 15 6 6" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  tag: (
    <>
      <path d="M3 4h9l9 9-8 8-10-10z" />
      <circle cx="8" cy="9" r="1" />
    </>
  ),
  time: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  crate: <path d="M3 9h18v11H3zM6 9V5h12v4M9 5V2h6v3m-6 8h6" />,
};
export function Icon({ name, size = 17 }: { name: keyof typeof glyphs; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      {glyphs[name]}
    </svg>
  );
}
export function Out({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a className="hd-out" target="_blank" rel="noopener noreferrer" href={url}>
      {children} <Icon name="external" size={14} />
    </a>
  );
}
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (v: number) => currency.format(v);
export function ago(stamp: string, now: number) {
  const m = Math.max(0, Math.floor((now - Date.parse(stamp)) / 60000));
  return m < 1
    ? "just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
export function Skip({ name, action }: { name: string; action: () => void }) {
  return (
    <button className="hd-skip" aria-label={"Skip " + name} title="Skip this offer" onClick={action}>
      <Icon name="close" />
    </button>
  );
}
export function Sleeve({ name }: { name: string }) {
  const n = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 0);
  return (
    <span className={"hd-sleeve s" + (n % 6)} aria-hidden="true">
      <i />
    </span>
  );
}
export function Search({
  value,
  set,
  placeholder,
}: {
  value: string;
  set: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="hd-search">
      <Icon name="search" />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function Filters({
  tabs,
  current,
  select,
}: {
  tabs: [string, number][];
  current: string;
  select: (v: string) => void;
}) {
  return (
    <div className="hd-filters">
      {tabs.map(([title, n]) => (
        <button key={title} aria-pressed={current === title} onClick={() => select(title)}>
          {title}
          <span>{n}</span>
        </button>
      ))}
    </div>
  );
}
export function Code({ code }: { code: string }) {
  const [state, setState] = useState("Copy");
  return (
    <button
      className="hd-code"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          setState("Copied");
        } catch {
          setState("Select code");
        }
      }}
    >
      <b>{code}</b> {state}
    </button>
  );
}
