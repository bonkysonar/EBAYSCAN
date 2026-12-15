import { publicationRequest, RETAIL_PUBLICATION_ORIGIN } from "./retailPublicationClient.mjs";
import { hashJson, redactSensitivePublicationData } from "./retailPublicationIdentity.mjs";
import { assertResearchReady } from "./retailWorkflowState.mjs";

const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export async function readHostedReport() {
  const response = await fetch(new URL("/api/arbitrage/latest", RETAIL_PUBLICATION_ORIGIN), {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
    headers: { "Cache-Control": "no-cache" },
  });
  if (!response.ok) throw Error("Hosted readback HTTP " + response.status);
  const result = await response.json();
  if (result.status === "empty") return null;
  if (result.status !== "available" || !result.payload?.runId) throw Error("Hosted readback format invalid");
  return result.payload;
}

// The hosted service merges source updates with retained sources. Its input
// digest identifies our submitted final; its payload digest identifies the merge.
export async function publishDailyFinal(context, final, { read = readHostedReport,
  send = async body => (await publicationRequest("/api/arbitrage/upload", { method: "POST", body })).json(),
  now = Date.now(), allowWrite = true } = {}) {
  if (!context.validatedAt || final.runId !== context.runId || final.phase !== "final" ||
      final.publicationStatus !== "final" || final.schemaVersion !== 2 || final.publicationMode !== "source_updates" ||
      final.researchFirstWindowDays !== 365 || !Array.isArray(final.finds) || !Array.isArray(final.saleObservations) ||
      !final.researchProgress || !final.researchQueue) throw Error("Invalid validated daily final");
  assertResearchReady(final.researchProgress, final.researchQueue);
  if (final.researchProgress.selected > 0 && final.researchProgress.excluded === final.researchProgress.selected)
    throw Error("No selected offers were researched");
  const body = redactSensitivePublicationData(final);
  const inputHash = hashJson(body);
  function verify(hosted, ack) {
    if (hosted?.runId !== final.runId) return null;
    const proof = hosted.publication;
    if (proof?.runId !== final.runId || proof.inputHash !== inputHash || !digest(proof.payloadHash) ||
        !Number.isFinite(Date.parse(proof.publishedAt)) || (ack && proof.payloadHash !== ack.payloadHash))
      throw Error("Hosted publication identity conflict");
    return { runId: final.runId, inputHash, payloadHash: proof.payloadHash, publishedAt: proof.publishedAt };
  }
  const hosted = await read();
  const existing = verify(hosted);
  if (existing || !allowWrite) return existing;
  const age = now - Date.parse(final.createdAt);
  if (context.deadline && !(now < Date.parse(context.deadline))) throw Error("Worker deadline elapsed");
  if ((context.evidenceExpiresAt && !(now < Date.parse(context.evidenceExpiresAt))) ||
      !(age >= -300000 && age < 6 * 3600000)) throw Error("Daily evidence expired before upload");
  if (Date.parse(hosted?.createdAt) >= Date.parse(final.createdAt)) throw Error("A newer hosted report already exists");
  let ack;
  try {
    ack = await send(body);
  } catch (error) {
    // A dropped response after a successful write must never cause a second POST here.
    const recovered = verify(await read());
    if (recovered) return recovered;
    throw error;
  }
  if (!["published", "already-published"].includes(ack?.status) || ack.runId !== final.runId || !digest(ack.payloadHash))
    throw Error("Upload acknowledgement did not identify the exact final");
  const receipt = verify(await read(), ack);
  if (!receipt) throw Error("Hosted readback has not confirmed the upload");
  return receipt;
}
