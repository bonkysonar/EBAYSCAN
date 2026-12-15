// Take IDs only. Never replay a prior draft's prices, stock, or request URLs.
export function failedSourceIds(drafts, { emptyOnly = false } = {}) {
  const ids = new Set();
  for (const draft of drafts) {
    if (draft?.phase !== "scan" || !Array.isArray(draft.sourceReports))
      throw new Error("Source recovery needs a retail scan draft");
    for (const report of draft.sourceReports) {
      const empty = report.status === "partial" && report.candidateCount === 0 && report.saleEventCount === 0;
      if (emptyOnly ? !empty : report.status !== "error") continue;
      if (!/^[a-z0-9-]+$/.test(report.id)) throw new Error("Invalid failed source ID");
      ids.add(report.id);
    }
  }
  if (!ids.size) throw new Error(emptyOnly ? "No empty partial sources to retry" : "No failed sources to retry");
  return [...ids];
}

export function observedProductSources(pages) {
  return new Set(pages.filter(page => page.outcome === "available" && !page.retailerOfferEvidence &&
    (page.productEvidence || page.catalogProducts?.some(card => card.available !== false)))
    .map(page => page.sourceId));
}
