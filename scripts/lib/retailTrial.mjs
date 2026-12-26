import { completeResearch, onTime, pacificDay, TRIAL_START, TRIAL_END } from "../../src/lib/arbitrage/dailyHealth.mjs";
import { missingReceipts } from "./dailyRecovery.mjs";

export function scoreTrial(states, now = Date.now()) {
  const days = [], albums = new Set();
  let repeats = 0, slots = 0;
  const today = pacificDay(now);
  for (let time = Date.parse(TRIAL_START); time <= Date.parse(TRIAL_END); time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10);
    if (day > today) break;
    const state = states[day];
    const proof = state?.proof;
    const verified = !!proof && proof.runId === state.runId && pacificDay(proof.publishedAt) === day &&
      pacificDay(state.manifest?.createdAt) === day && state.independentReadback?.result === "matched" &&
      [proof.inputHash, proof.payloadHash].every(hash => /^[a-f0-9]{64}$/.test(hash)) &&
      state.hostedStatus?.recorded && !state.hostedStatus.superseded && !state.recheckPending &&
      state.localPublication?.recorded;
    const assisted = !!state?.attempts?.some(a => !a.scheduled || !/^[a-f0-9]{40}$/.test(a.release)) || !!state?.assisted;
    const backup = state?.substitution;
    const active = state?.activeManifest ?? state?.manifest;
    const correctSelection = !backup || ([1,2,3].includes(backup.slot) && active?.albums?.length === 3 &&
      new Set(active.albums).size === 3 && !state.manifest?.albums?.includes(backup.album) &&
      active.albums.every((album,i) => album === (i === backup.slot-1 ? backup.album : state.manifest?.albums?.[i])));
    const full = !!verified && correctSelection && state.metrics?.full && !state.progress?.limitedCoverage &&
      completeResearch(state.progress, state.queue);
    const counted = !!full && !assisted && onTime(proof.publishedAt, day);
    const outcome = !state ? "missing" : !proof ? state.alert || state.repair?.status === "pending" ? "failed" : "unconfirmed" :
      !verified ? "unconfirmed" : !full ? "partial" : assisted ? "assisted" : counted ? "passed" : "late";
    for (const album of active?.albums ?? []) {
      slots++;
      if (albums.has(album)) repeats++;
      albums.add(album);
    }
    days.push({ day, outcome, assisted, skipped:state?.progress?.excluded ?? 0, backupSlot:state?.substitution?.slot ?? null,
      originalOutcome:state?.substitution ? "blocked_unpriced" : null, attempts: state?.attempts.length ?? 0,
      receiptGap: !state || missingReceipts(state) || !state.watchdog?.recorded,
      email: state?.alert?.status ?? "none", blocked: state?.blocks?.length ?? 0,
      completed: state?.progress?.completed ?? 0, publishedAt: proof?.publishedAt ?? null,
      discovered: state?.manifest?.discovered ?? null, updatedSources: state?.updated ?? null,
      priced: full ? state.metrics.priced : null, costVerified: full ? state.metrics.costVerified : null,
      buys: full ? state.metrics.buys : null });
  }
  const sum = key => days.reduce((n, row) => n + (row[key] ?? 0), 0);
  const passed = days.filter(row => row.outcome === "passed").length;
  return { start: TRIAL_START, end: TRIAL_END, expected: 30, target: 29, elapsed: days.length, passed,
    partial: days.filter(row => row.outcome === "partial").length, skipped: sum("skipped"),
    missing: days.filter(row => row.outcome === "missing").length,
    receiptGaps: days.filter(row => row.receiptGap).length,
    backupsUsed: days.filter(row => row.backupSlot).length,
    verifiedWithBackup: days.filter(row => row.backupSlot && row.outcome === "passed").length,
    uniqueAlbums: albums.size, slots, repeats, priced: sum("priced"), costVerified: sum("costVerified"),
    buys: sum("buys"), evaluatedReports: days.filter(row => row.buys !== null).length, days };
}
