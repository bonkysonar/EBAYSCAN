import { useEffect, useState } from "react";
import type { DailyHealth } from "../lib/arbitrage/dailyHealth.mjs";

const copy: Record<string, string> = {
  scheduled: "Scheduled for 5:30 am PT", missing_start: "Awaiting today’s scan", waiting_repair: "Recovery pending",
  failed: "Recovery pending", overdue: "Awaiting verified results", running: "Research in progress",
  stalled: "Awaiting the next recovery check", readback_pending: "Checking publication",
  verified: "Research verified", late: "Research verified late", partial_research: "Coverage under review",
  verified_partial: "Partial coverage", late_partial: "Partial coverage · late update",
};
function pt(time: string | null) {
  return time ? new Date(time).toLocaleString("en-US", { timeZone: "America/Los_Angeles",
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " PT" : "unavailable";
}

export function DailyScannerHealth() {
  const [health, setHealth] = useState<DailyHealth | null>();
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/arbitrage/operations?action=health", {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const value = response.ok && await response.json();
        if (!controller.signal.aborted) setHealth(value?.day && copy[value.status] ? value : null);
      } catch { if (!controller.signal.aborted) setHealth(null); }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  if (health === undefined) return null;
  if (!health) return <div className="daily-scanner-health" data-tone="warn" role="status">Daily scanner status unavailable</div>;
  const tone = health.researchVerified ? "good" : ["scheduled", "running"].includes(health.status) ? "neutral" : "warn";
  return <section className="daily-scanner-health" data-tone={tone} aria-label="Daily scanner" role="status">
    <strong>{health.day} · {copy[health.status]}</strong>
    {health.current && <span>{health.reviewed ?? 0}/{health.selected || 3} albums fully reviewed</span>}
    {health.limitedCoverage > 0 && <span>{health.limitedCoverage} with limited evidence</span>}
    {health.skipped > 0 && <span>{health.skipped} skipped and unpriced · {health.skippedLabels.join(" · ")}</span>}
    {health.backupSlot && <span>{health.blockedLabel || "Original album #" + health.backupSlot} was blocked and remains unpriced.{" "}
      {health.researchVerified ? "One backup completed the three reviews." : "One backup selected."}</span>}
    {health.trialDay > 0 && <span>Trial day {health.trialDay} of 30</span>}
    <small>Last publication {pt(health.lastPublication)} · Observed {pt(health.lastAcquisition)}
      {health.updatedAt && " · Worker update " + pt(health.updatedAt)}</small>
  </section>;
}
