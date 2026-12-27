import { DailyScannerHealth } from "./DailyScannerHealth";
import { useEffect, useState } from "react";
import type { ArbitrageImportPayload, ArbitrageResearchProgress, ArbitrageResearchQueue } from "../lib/arbitrage/types";
type Attempt = {
  status: string;
  attempt?: number;
  updatedAt?: string;
  startedAt?: string;
  sourceCount?: number;
  message?: string;
  researchProgress?: ArbitrageResearchProgress | null;
  researchQueue?: ArbitrageResearchQueue | null;
};
const date = (value?: string | null) =>
  value ? new Date(value).toLocaleString() : "Not yet available";
export function RetailScanStatus({
  payload,
}: {
  payload: ArbitrageImportPayload | null;
}) {
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch("/api/arbitrage/operations", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.ok) setAttempt(await response.json());
      } catch {
        /* Publication dates remain visible if the status service is unavailable. */
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  const interrupted =
    attempt &&
    ["running", "research"].includes(attempt.status) &&
    Date.now() - Date.parse(attempt.updatedAt ?? "") > 5 * 60000;
  const publishedQueue = payload?.latestUpdateResearchQueue ?? payload?.researchQueue;
  const publicationTime = Date.parse(payload?.publishedAt ?? payload?.createdAt ?? "");
  const attemptTime = Date.parse(attempt?.updatedAt ?? attempt?.startedAt ?? "");
  const queue = attempt?.researchQueue && (!publishedQueue || attemptTime >= publicationTime)
    ? attempt.researchQueue
    : publishedQueue;
  const latestUpdateProgress = payload?.latestUpdateResearchProgress;
  return (
    <aside className="panel retail-scan-status" aria-label="Scanner freshness">
      <DailyScannerHealth />
      <strong>
        {payload?.publicationMode === "evidence_updates"
          ? "Album price research updated · retail observations unchanged"
          : payload?.publicationMode === "source_updates"
          ? "Verified retailer updates · partial coverage"
          : "Daily scanner"}
      </strong>
      <p>
        Latest report: {date(payload?.publishedAt ?? payload?.createdAt)}.
        {!attempt?.attempt && attempt && <span> Latest check: {date(attempt.startedAt)}
          {interrupted || attempt.status === "failed" ? " · Recovery pending" : ""}.</span>}
      </p>
      {payload?.sourceUpdates ? (
        <p>
          Last successful broad scan:{" "}
          {date(payload.sourceUpdates.lastBroadScanAt)}. Last broad attempt:{" "}
          {date(payload.sourceUpdates.lastBroadAttemptAt)}.{" "}
          {payload.publicationMode === "evidence_updates"
            ? "No retail source rescan; offers retain their original observation dates."
            : `${payload.sourceUpdates.updatedSourceIds.length} sources updated; other observations retain their original dates.`}
        </p>
      ) : null}
      {attempt?.message && !attempt.attempt && attempt.status !== "failed" ? <p role="status">{attempt.message}</p> : null}
      {payload?.researchCoverage?.limitedCoverage ? (
        <p role="status">Limited search coverage for {payload.researchCoverage.limitedCoverage} {payload.researchCoverage.limitedCoverage === 1 ? "offer" : "offers"}. Some searches could not be verified. Demand remains unknown for those windows.</p>
      ) : null}
      {latestUpdateProgress ? (
        <ResearchSummary label="Latest published update" progress={latestUpdateProgress} />
      ) : payload?.researchProgress ? (
        <ResearchSummary label="Scan report" progress={payload.researchProgress} />
      ) : null}
      {latestUpdateProgress && payload?.researchProgress ? (
        <details>
          <summary>Research across retained report history</summary>
          <p>These totals include older offers. They do not describe completion of the latest research shortlist.</p>
          <ResearchSummary label="All report observations" progress={payload.researchProgress} />
        </details>
      ) : null}
      {payload?.researchCohort ? (
        <p aria-label="Daily research shortlist">
          Latest scan shortlist: {payload.researchCohort.selected} offers selected from {payload.researchCohort.discovered} discovered offers.
          {" "}{payload.researchCohort.deferred} were outside this research shortlist; they are not completed checks.
        </p>
      ) : null}
      {!attempt?.attempt && attempt?.researchProgress && attempt.status !== "failed" ? <ResearchSummary label="Latest attempt" progress={attempt.researchProgress} /> : null}
      {queue ? (
        <p aria-label="Research queue">
          {queue.distinctQueries} distinct album searches across {queue.offers} offers. {queue.reused} date-window captures reused; {queue.repair} need capture repair; {queue.refresh} need fresh evidence; {queue.pending} await research. {queue.scheduled} searches queued now; {queue.retryLater} retry later; {queue.editionReviews} need edition identification.
        </p>
      ) : null}
    </aside>
  );
}

function ResearchSummary({ label, progress }: { label: string; progress: ArbitrageResearchProgress }) {
  if (progress.limitedCoverage) return <p>{label} · {Math.max(0,progress.completed - progress.limitedCoverage)} of {progress.planned} fully reviewed. {progress.limitedCoverage} with limited coverage. Demand for missing searches remains unknown.</p>;
  if (!progress.planned) return <p>{label}: no product research in this update. {progress.excluded ? `${progress.excluded} offers excluded as unpriceable; no verified purchase recommendations from these exclusions.` : ""}</p>;
  return <p>{label} sold research: {progress.completed}/{progress.planned} offers researched; {progress.validated} with matching sales; {progress.noRows} without confirmed matching sales; {progress.pending} pending; {progress.failed} failed; {progress.outsidePlan} deferred. {progress.excluded ? `${progress.excluded} selected offers excluded as unpriceable; partial research coverage, not zero demand.` : ""}</p>;
}
