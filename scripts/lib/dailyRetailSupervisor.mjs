import { randomUUID } from "node:crypto";

export const MAX_ATTEMPTS = 3;
export const ATTEMPT_MS = 20 * 60000;
export const pacificDate = now => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
}).format(now);
export const newCycle = day => ({ version: 1, day, attempts: [], proof: null, alert: null });
const stamp = now => new Date(now).toISOString();

// Each scheduled chat can own one attempt for the day. Relaunching the CLI in
// that chat continues the same attempt. The caller serializes state transitions.
export function claimAttempt(state, owner, now) {
  if (state.proof) return { action: "published", proof: state.proof };
  const last = state.attempts.at(-1);
  if (last && !last.endedAt) {
    if (now < Date.parse(last.deadline)) return last.owner === owner
      ? { action: "work", attempt: last.number } : { action: "busy", deadline: last.deadline };
    failAttempt(state, last.owner, "worker_deadline", now);
  }
  if (state.attempts.length >= MAX_ATTEMPTS) {
    if (!state.alert || state.alert.status === "recovered_before_send")
      state.alert = { id: "vinyl-down-" + state.day, status: "pending", createdAt: stamp(now) };
    return { action: "check_alert" };
  }
  if (state.attempts.some(attempt => attempt.owner === owner)) return { action: "await_repair" };
  const attempt = { number: state.attempts.length + 1, owner, startedAt: stamp(now),
    deadline: stamp(now + ATTEMPT_MS), stage: "discovery", priorFailure: last?.failure ?? null };
  state.attempts.push(attempt);
  return { action: "work", attempt: attempt.number };
}

export function failAttempt(state, owner, failure, now) {
  if (state.proof) return;
  const attempt = state.attempts.at(-1);
  if (!attempt || attempt.owner !== owner || attempt.endedAt) return;
  Object.assign(attempt, { endedAt: stamp(now), failure });
  if (attempt.number === MAX_ATTEMPTS && !state.alert)
    state.alert = { id: "vinyl-down-" + state.day, status: "pending", createdAt: stamp(now) };
}

export function recordPublication(state, proof, now) {
  state.proof = proof;
  const attempt = state.attempts.at(-1);
  if (attempt && !attempt.endedAt) Object.assign(attempt, { stage: "published", endedAt: stamp(now) });
  if (state.alert?.status === "pending") state.alert.status = "recovered_before_send";
}

export function claimAlert(state, owner, now) {
  const alert = state.alert;
  if (!alert || ["delivered", "recovered_before_send"].includes(alert.status)) return { action: "quiet" };
  if (state.proof && alert.status !== "sending") return { action: "quiet" };
  if (alert.status === "sending" && alert.owner !== owner && now < Date.parse(alert.claimedAt) + ATTEMPT_MS)
    return { action: "busy" };
  const reconcile = alert.status === "sending";
  Object.assign(alert, { status: "sending", owner, claimedAt: stamp(now), token: randomUUID() });
  return { action: reconcile ? "reconcile_email" : "send_email", id: alert.id, token: alert.token,
    subject: "Daily vinyl scanner is down [" + alert.id + "]",
    attempts: state.attempts.map(({ number, stage, failure }) => ({ number, stage, failure })) };
}

export function confirmAlert(state, owner, token, receipt, now) {
  const a = state.alert;
  if (a?.status !== "sending" || a.owner !== owner || a.token !== token ||
      !/^https:\/\/mail\.google\.com\/mail\/u\/\d+\/#(?:[^\s]*\/)?[A-Za-z0-9_-]{12,}$/.test(receipt))
    throw Error("Email confirmation needs the current claim and exact Gmail message permalink");
  Object.assign(a, { status: "delivered", confirmedAt: stamp(now), receipt });
  delete a.token;
}

export function failureCode(error, stage) {
  const message = String(error?.message ?? error);
  if (/Active market checks unavailable/i.test(message)) return "active_checks_failed";
  if (/deadline elapsed/i.test(message)) return "worker_deadline";
  if (/Network probes failed/i.test(message)) return "transport_outage";
  if (/No verified source/i.test(message)) return "source_coverage";
  if (/No selected offers|three-album target/i.test(message)) return "insufficient_shortlist";
  if (/release integrity/i.test(message)) return "release_integrity";
  if (/HTTP 40[13]|credentials are missing/i.test(message)) return "publication_authorization";
  if (/HTTP 429|rate limit/i.test(message)) return "provider_rate_limit";
  if (/HTTP 422|Unsupported source|no verified|No selected offers/i.test(message)) return "publication_validation";
  if (/expired before upload/i.test(message)) return "evidence_expired";
  if (/identity conflict|newer hosted|HTTP 409/i.test(message)) return "publication_conflict";
  if (/lease|writer|mutex|owner|bind/i.test(message)) return "research_ownership";
  if (/readback|acknowledgement/i.test(message)) return "hosted_readback";
  if (/timeout|timed out|fetch failed|HTTP 5\d\d|ECONN/i.test(message)) return "provider_unavailable";
  return stage + "_failed";
}
