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
  // A tool rejection ends that invocation. A fresh worker can retry a
  // standard inbox save under normal review. Never generalize this to
  // unknown denials, publishing, credentials or explicit access restrictions.
  if (last?.failure === "approval_denied" &&
      !(last.stage === "research" && last.operation === "local_inbox"))
    return { action: "approval_required", retry: "stop_until_authorized" };
  if (state.attempts.some(attempt => attempt.owner === owner)) return { action: "await_repair" };
  const attempt = { number: state.attempts.length + 1, owner, startedAt: stamp(now),
    deadline: stamp(now + ATTEMPT_MS), stage: "discovery", priorFailure: last?.failure ?? null };
  state.attempts.push(attempt);
  if (last) state.repair = { since: state.repair?.since ?? last.endedAt, status: "running",
    attempt: attempt.number, priorFailure: last.failure, plan: repairPlan(state) };
  return { action: "work", attempt: attempt.number };
}

// Derive the next action from the journal, including records written by
// older installed workers. Never put raw errors or marketplace data here.
export function repairPlan(state) {
  const closed = state.attempts.filter(a => a.endedAt);
  const last = closed.at(-1);
  if (!last?.failure || state.proof) return null;
  let repeats = 0;
  for (const a of closed.reverse()) {
    if (a.stage !== last.stage || a.failure !== last.failure || a.operation !== last.operation) break;
    repeats++;
  }
  const reason = last.failure;
  const next = reason === "approval_denied" ? last.stage === "research" && last.operation === "local_inbox"
    ? "retry_owned_inbox" : "respect_denial"
    : ["publication_authorization","seller_authentication"].includes(reason) ? "verify_access"
    : ["research_ownership","writer_busy"].includes(reason) ? "verify_owner"
    : ["provider_rate_limit","transport_outage","provider_unavailable"].includes(reason) ? "probe_after_backoff"
    : last.stage === "publication" ? "reconcile_readback"
    : reason === "limited_search" ? "recheck_missing_windows"
    : reason === "final_mismatch" ? "compare_refreshed_listing"
    : ["capture_incomplete","edition_unresolved"].includes(reason) ? "repair_saved_search"
    : reason === "browser_disconnected" ? "reconnect_bound_browser"
    : "inspect_checkpoint";
  return { stage: last.stage, reason, next, repeats, diagnoseBeforeRetry: repeats >= 2 };
}

export function failAttempt(state, owner, failure, now, operation) {
  if (state.proof) return;
  const attempt = state.attempts.at(-1);
  if (!attempt || attempt.owner !== owner || attempt.endedAt) return;
  Object.assign(attempt, { endedAt: stamp(now), failure });
  if (failure === "approval_denied" && attempt.stage === "research" && operation === "local_inbox")
    attempt.operation = operation;
  state.repair = { since: state.repair?.since ?? attempt.endedAt, status: "pending",
    attempt: attempt.number, failure, stage: attempt.stage, updatedAt: attempt.endedAt, plan: repairPlan(state) };
}

export function recordPublication(state, proof, now) {
  state.proof = proof;
  const attempt = state.attempts.at(-1);
  if (attempt && !attempt.endedAt) Object.assign(attempt, { stage: "published", endedAt: stamp(now) });
  // A write receipt alone cannot close an incident.
  if (state.repair) Object.assign(state.repair, { status: "checking", publishedAt: stamp(now) });
}

// The hosted API historically capped the displayed attempt at three.
// Never truncate the real journal or accept an unrelated worker's status.
export function matchesAttempt(receipt, attempt) {
  return receipt.startedAt === attempt.startedAt &&
    (receipt.attempt === attempt.number || (attempt.number > 3 && receipt.attempt === 3));
}

// A stale cohort may be replaced only after reconciling any possible
// committed upload. Preserve the old context until a successor is durable.
export function expiredAcquisition(context, draft, now) {
  if (!context?.localOnly || context.publishedAt || context.supersededByRunId ||
      context.dailyDealDate !== pacificDate(now) || draft?.runId !== context.runId ||
      draft?.phase !== "scan" || !draft.profitHunt || !Number.isFinite(Date.parse(draft.createdAt))) return false;
  return now - Date.parse(draft.createdAt) >= 6 * 3600000;
}

export function adoptSuccessor(state, prior, next, draft) {
  if (state.proof || !state.renewing || state.renewing !== prior?.runId ||
      prior.publishedAt || prior.supersededByRunId !== next?.runId || !next.runId ||
      next.runId === prior.runId || next.dailyDealDate !== state.day || prior.dailyDealDate !== state.day ||
      draft.runId !== next.runId || !draft.researchBacklog?.supersededRunIds?.includes(prior.runId))
    throw Error("Daily successor identity conflict");
  const archived = { runId: prior.runId, supersededByRunId: next.runId, supersededAt: prior.supersededAt };
  for (const key of ["manifest", "activeManifest", "acquisitionHash", "progress", "queue", "blocks",
      "substitution", "searchRepairs", "coverage", "metrics", "updated", "hostedStatus"]) {
    if (key in state) { archived[key] = state[key]; delete state[key]; }
  }
  (state.retired ??= []).push(archived);
  state.runId = next.runId;
  delete state.renewing;
}

export function failureCode(error, stage) {
  const message = String(error?.message ?? error);
  if (/All selected searches have limited coverage/i.test(message)) return "limited_search";
  if (/Final research differs/i.test(message)) return "final_mismatch";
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
