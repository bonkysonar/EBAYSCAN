# Test Plan

## Vinyl scanner recovery (2026-12-27)

Reproduce a stripped eBay search URL, a genuine variant change, a filter gap after a successful narrower search, an all-limited cohort, an unresolved final row, stale receipts, and a conflicting public status. Confirm no failed report, duplicate upload, premature resolution or trial credit. Exercise the single schedule across Pacific midnight and the trial deadline. Run npm test, node --test scripts/hunt/check.mjs, npm run build and the installed read-only inspection.

## Research reliability and source recovery

Run `npm test` and `npm run build`. Verify a cohort larger than 240 completes across batches, and a rollover with only the prior checkpoint preserves fresh observed searches without refreshing timestamps. Pending query windows must prevent daily publication. Confirm visible-report coverage differs correctly from a zero-product partial attempt.

Exercise exact variant prices for mixed CD/vinyl stores, public Buy Button responses, unavailable variants, changed album identity, changed barcodes, different currencies and redirects. Keep malformed/blocked responses unknown. Double/Triple LP types and incidental mailer or hype-sticker language must not exclude actual records; accessory listings and explicit damaged stock must remain excluded.

Inspect Seller Hub New/Vinyl/Sold controls, date windows and pagination in the signed-in browser. Inspect the separate catalog, opportunity-source, research-completion and validated-sales counters. A union of recovery probes cannot serve as a fresh broad-scan result.

## Retail discovery refresh regression

Run `npx vitest run src/tests/retailDiscoveryRefresh.test.ts src/tests/retailDiscoveryStatus.test.tsx src/tests/albumDemand.test.ts src/tests/retailScannerRegressions.test.ts`, then `npm test` and `npm run build`. Verify >30 homepage cards all receive outcomes, duplicate URLs are not rechecked, failed details remain unknown, and empty parsing cannot mean complete. Confirm the 10% exploration reserve survives a full prior-demand queue and is source-diverse. Google observations expire, reject private/credentialed URLs, avoid prices from snippets, seed only known same-host sale pages, and expose unknown domains as unverified leads. Inspect Site-wide Sales after publication for homepage fractions, search dates and coverage limitations. Signed markdown bands remain collection-scoped/already marked. Research queries strip `(2xLP)` but preserve album identity.

## Manual Flow

1. Run `npm install`.
2. Create `.env.local` with `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` if testing real eBay lookup.
3. Run `npm run dev`.
4. Leave Condition set to Used, enter `fleetwood mac rumours` in manual mode, and press Enter. Expect real eBay used-condition results if the token is valid.
5. Enter `BXL1 0209` in catalog-number mode and press Enter. Expect a source summary showing both a catalog-number query and an expanded artist/title query if eBay returns enough title clues. If `DISCOGS_USER_TOKEN` is configured, expect a Discogs match with lowest price and for-sale/have/want counts.
6. Enter `012345LOW` in barcode mode and press Enter. Expect real eBay lookup if token is valid; explicit mock fallback should classify this demo input as RED skip if real lookup fails.
7. Upload an image and verify the image path uses mock data with an image-placeholder warning.
8. Switch Condition to New and Both and verify searches still run.
9. Turn on Speed Mode. Verify the barcode input receives focus immediately, catalog/manual/image inputs are disabled, scanning/submitting a barcode works, and focus returns to the barcode input after the result appears.
10. With helper v0.3 installed, run a Discogs match and verify the first result opens one visible Discogs helper window. Complete any browser challenge and verify the stats return to Record Scanner automatically.
11. Paste or upload saved Discogs Statistics text/HTML containing Last Sold, Low, Median, and High. Verify the Discogs panel displays the imported values and a below-threshold Discogs median prevents GREEN.
12. Scan a second Discogs match and verify the existing helper window is reused instead of creating another tab/window. Verify a successful read returns focus to the scanner input.
13. Close the helper window, click Reconnect Discogs Window, and verify helper v0.3 creates one replacement window. Verify an installed v0.2 helper produces an update message.
14. Adjust the threshold in Settings and verify the result changes after searching again.
15. Verify the default `#/scanner` page does not show the Bulk Buy ledger or add scans to a bulk batch.
16. Open `#/bulk-buy` from the top navigation. Verify it uses the same lookup controls as the scanner and shows the Bulk Buy ledger.
17. Paste a different Discogs `/release/` URL into Discogs pressing URL. Verify the visible Discogs release updates immediately even if the stats pull is blocked.
18. Verify the Bulk Buy ledger adds each Bulk Buy scan/search in stable sequential order.
19. Sort Bulk Buy by buy, sell, profit, album, condition, category, and reference price. Verify the Order column values do not change.
20. Resize Bulk Buy table columns and verify the table remains usable.
21. Delete a Bulk Buy row and verify totals update.
22. Click a Bulk Buy row and verify the middle review column restores that record's result.
23. Save a named Bulk Buy batch, load it from the Saved selector, download CSV, and reset the batch.
24. Verify Bulk Buy values round down to the nearest `$0.50`, show `$0.50` buys under `$5`, and include marketplace fee, 5% ad fee, shipping supplies, and self-employment tax in profit.
25. Open `#/seller-prices`. Verify the Seller Price Analyzer page is separate from the scanner and does not change scanner inputs/results.
26. With `EBAY_USER_ACCESS_TOKEN` configured, click Load Active Listings and verify active store listings load read-only.
27. Click Analyze Prices and verify rows are analyzed incrementally with current price, cheapest-10 average, delta percent, active comp count, and recommendation.
28. Click Pause Analysis while analysis is running. Verify the current row finishes, no new row starts, and Analyze Next continues pending rows without re-running completed rows.
29. Leave `#/seller-prices` and return. Verify active listings and completed analysis are restored from browser storage.
30. Click a compact seller row. Verify an analytics panel opens instead of navigating to eBay.
31. In the analytics panel, tag a row for change, enter a proposed price/note, close and reopen the row, and verify the values persist.
32. Filter by status and verify only matching analyzer rows remain visible, including tagged rows.
33. Sort by current price, delta, status, and active comps in both directions.
34. Click Download CSV and verify the export includes `sku`, `custom_label`, `item_id`, proposed price, change note, pricing recommendation, delta, active comp count, and item URL.
35. Click Import Snapshot CSV with a saved browser snapshot export. Verify analyzed rows restore without running eBay Browse calls, and SKU/custom label values are preserved when matching active listings were already loaded.

## Vinyl Lot Finder Manual Flow

1. Open `#/vinyl-lots`. Verify it is a separate page and neither the Bulk Buy ledger nor Retail Arbitrage queue is present.
2. Confirm the default minimum is 12, all four genres are enabled, unknown-count collections are included, and singles/7-inch/45 RPM filtering is enabled. Change an option, reload, and verify the local preference persists.
3. Click **Scan now** with valid eBay application credentials. Verify the selected genre lanes finish, the observation and expiry times appear, and the expiry is no more than six hours after observation. At expiry, verify all listing cards and unfinished review drafts disappear and the page requests a fresh scan.
4. Verify every selected category shows at least 10 retained candidates or a prominent coverage shortfall. Confirm fallback/artist searches are added only for a short category and total Browse calls never exceed 20. In the automated deadline fixture, confirm the 50-second scan budget aborts in-flight calls, stops queued calls from starting, and leaves response time inside the route's 60-second Vercel limit.
5. Verify 12+ record leads, custom-threshold near-matches, needs-evidence listings, and removed noise are reported separately.
6. Verify choice listings, per-record offers, single LPs, 7-inch/45 RPM/single lots, empty-sleeve lots, non-vinyl formats, and stated counts under 12 do not appear as review cards.
7. Verify a listing with no supported VG+ evidence says the condition is unverified; VG/G+/untested/as-is language must not produce a supported lead.
8. Open `#/vinyl-lot-artists`. Add, edit, pause, reassign, and remove an artist. Verify the scanner sends enabled artist signals and never lets an artist rescue an apparent single or excluded format.
9. Rate every displayed result and the overall scan with a score and explanation. Verify **Save & open in Codex** stays disabled until all feedback is complete.
10. Save feedback on loopback and verify the filesystem packet contains ratings, explanations, settings, coverage, hashed item keys, and derived flags but no eBay title, price, image, URL, seller, description, or raw item ID. Repeat on a non-loopback hostname and verify the sanitized packet stays in browser-local storage, the complete request is copied, and no feedback request is sent to the server. Verify neither Codex handoff sends automatically.
11. Verify genre filtering works without changing the eBay response order inside each lane.
12. Verify every visible listing links to the current eBay page and shows source price and quoted shipping separately, before tax.
13. Verify no sold-comparable, value, seller-type, purchasing, or price-recommendation language appears.
14. In a production-like environment, verify a missing browser key opens Hosted scan access without sending a request; a wrong or stale saved key returns 401, is cleared, and reopens the panel; and a correct key succeeds. Check **Remember this key on this device**, reload, and verify the successful key is restored. Click **Forget saved key** and verify it is removed. Separately verify a missing server-side `VINYL_LOT_SCAN_TOKEN` returns 503.
15. Reload the page and verify prior listing results are gone rather than persisted.

## Retail Arbitrage Manual Flow

1. Run a small diagnostic source scan:

   ```powershell
   node scripts/runRetailArbitrageScan.mjs --sources=<source-id-1>,<source-id-2> --skipUpload
   ```

   Verify the timestamped artifact is `phase: "scan"` and `publicationStatus: "draft"`, has a safe `runId`, and contains a `sourceReports` entry for every requested source. Catalog and sale-page health must be reported separately, including requested/resolved URLs and page errors.

2. Run a default sale-radar scan. Verify candidates are ranked globally before the cap, more than one source can survive the queue limit, obvious navigation/merch/non-vinyl rows are absent, and sale alerts remain separate from record-level opportunities. Include high-noise fixtures for Walmart, Barnes & Noble, and Cheap Vinyl: ISBN books, category/filter links, record players, and `Vinyl` apparel must be rejected, while an explicitly identified vinyl LP remains eligible. Verify `/ea`, `/lb`, shipping, savings, and coupon amounts cannot become the purchase price; retailer taxonomy and escaped HTML entities must not pollute the artist/title or eBay query. For Slickdeals, verify the role-labelled card parser keeps the real current/list prices, advertised discount, retailer, and thread together, preserves fractional cents, and never treats `free shipping on $35+` as a `$35` list price. For Walmart, verify the structured `$10`/`$15`/`$20` lanes retain first-party records at or below `$20` even without a markdown, paginate, deduplicate, and recover stale search-result inventory through bounded product-page availability checks.

3. On a Shopify source, verify the scan follows multiple JSON pages when available, ignores unavailable variants, and retains compare-at price, currency, SKU, barcode, variant identity, inventory, and collection context. On a mixed CD/LP product, only the LP variant may become a vinyl candidate and it must retain the LP's price and exact variant URL. Include `2LP`, `2xLP`, and `2-LP` variant spellings under contradictory CD/Vinyl product taxonomy. Reproduce a descriptive stale handle whose URL names a different record and verify it is excluded, while a normal artist/title handle and an opaque catalog-number handle remain eligible. Verify a source with `resalePolicy: prohibited` is absent from active acquisition targets.

4. With eBay credentials configured, verify active enrichment paginates, inspects all returned pages within its cap, and reports exact matched supply separately from raw listings inspected. A broad eBay result total must not be labeled exact supply. Repeat without `EBAY_DELIVERY_POSTAL_CODE`: exact matched identities/counts must still work, while shipping/landed price is marked destination-unverified and cannot hard-reject the offer or authorize `BUY`. If every child query fails, verify the parent status is `failed`, not `enriched`.

5. Build a Product Research plan:

   ```powershell
   node scripts/prepareArbitrageResearchPlan.mjs exports\arbitrage-finds\<scan-file>.json --max=40
   ```

   Verify every entry is keyed by stable find ID and carries artist/album queries, source identity, Seller Hub URLs, and public Sold/Completed URLs. A single titled A b/w B also receives an A-side search. Colors, formats, barcodes, and retailer copy must not appear in keyword fields. The 240-task work batch retains all remaining candidates for subsequent batches; a standalone explicit cap is honored. Returned rows still require edition and condition matching.

6. Curate the scan with a raw Product Research result:

   ```powershell
   node scripts/curateRetailArbitrageRun.mjs exports\arbitrage-finds\<scan-file>.json exports\arbitrage-finds\<raw-research-file>.json YYYY-MM-DD
   ```

   Verify bundles, merch, damaged, used, and conflicting-edition rows are excluded. Pending/failed/no-row research must remain a validation state instead of becoming a false reject.

7. Verify three-year aggregate rows plus last-sale dates cannot create 90-day velocity. A completed, fresh New/Vinyl search with an observed exact 90-day results header and distinct listing identities may populate only the 90-day count. Missing header/filter/completeness metadata, wrong dates, duplicate IDs, and invalid sale dates must withhold window counts. All other BUY gates still apply.

8. Inspect known fully evidenced records. Verify a fast mover can qualify at the smaller-margin profile, a balanced record uses the middle thresholds, and a slower record requires the higher-margin profile. Every `BUY` must still require condition-matched dated velocity, fresh sold and active evidence, confident artist/title/edition matches, complete exact active supply, an acceptable estimated turn, full-ledger economics, and sufficient priority. A same-title/different-artist local sale must remain unvalidated. A complete exact search above the active-listing ceiling must hard-reject even when sold research is pending. Two aggregate sales over three years against roughly twenty active listings must not become recent velocity or a buy.

9. Inspect the cost ledger. Verify it includes purchase, tax, inbound shipping, FX/duty when supplied, marketplace and promoted-listing fees, outbound shipping, packaging, returns reserve, and other configured costs. Missing inbound shipping must use the `$5` default reserve; an explicit zero must preserve known free shipping. Unknown currency and stale/missing foreign conversion must withhold USD profit/ROI and stay `REVIEW`; a fresh dated rate is required before economics can pass.

10. Open `#/retail-arbitrage`. Verify the default queue shows Tier A/B/C candidates ordered A > B > C even when automatic `BUY` is zero; Tier A must always be a canonical `BUY`, aggregate-only research must cap at B, and C must say it is a research lead rather than a value claim. Verify tier filters, candidate score/reasons, the separate evidence decision, source price/currency, retailer link, Product Research link, and public Sold/Completed link. Verify the detail panel still shows all three adaptive profiles, evidence score breakdown, gates, 30/90/365-day and long-window evidence, sell-through, supply horizon, and freshness/confidence.

11. Record bought, listed, sold, returned, not-for-me, too-slow, margin-too-thin, and false-positive outcomes. Reload the page and verify local outcome feedback persists and routes rows into the corresponding local queue. Change the offer price and verify the older dismissal/outcome no longer hides it. Verify the page polls every five minutes, refreshes immediately after focus or visibility restoration, re-scores freshness every minute, and retains the last verified publication when a later refresh fails.

12. Open `#/site-wide-sales`. Verify New and Changed lead the page, Ongoing/Evergreen/Unknown/Ended are separate, simultaneous campaigns from one retailer are retained, and failed source checks produce Unknown rather than Ended. Duplicate title/body fragments for the same campaign must collapse, while distinct discounts or promo codes remain separate.

13. Record confirmed, false-positive, expired, and wrong-scope campaign feedback. Reload and verify the feedback persists locally. Reopen, materially change, or recover an unknown campaign and verify the old outcome is released. Verify current embedded campaigns render before optional history, stalled history times out, and mismatched history run IDs cannot replace the current run.

14. Verify publication safety:

   ```powershell
   node scripts/uploadLatestArbitrageFinds.mjs --file=exports\arbitrage-finds\<scan-file>.json --dryRun
   node scripts/uploadLatestArbitrageFinds.mjs --file=exports\arbitrage-finds\retail-arbitrage-YYYY-MM-DD.json --dryRun
   ```

   The raw scan must be rejected as non-final. The curated schema-version-2 payload must pass the dry run with its `runId`. A legacy payload with explicit draft phase/status must also be rejected even if its filename looks final. When no latest pointer exists, legacy fallback must choose by lifecycle observation time rather than file modification/upload time.

## Automated Tests

Run `npm test`.

Coverage should include:

- Low-value obvious records score RED.
- High-value obvious records score GREEN.
- Mixed or ambiguous results score YELLOW.
- Overlapping catalog-number results stay YELLOW.
- Risk keywords prevent RED skip.
- Manual artist/title searches calculate low-end value from the cheapest title-matching comparable listings.
- Visible candidate listings are sorted from lowest total price upward.
- Real eBay searches with more than 200 active matches paginate beyond the first page and report pages/returned counts in the source summary.
- Discogs sales statistics parser extracts Last Sold, Low, Median, and High from pasted text or saved HTML.
- Discogs price-suggestion selection prefers Very Good (VG), falls back through usable conditions, and never labels the result as historical median.
- A Discogs match automatically requests the persistent helper unless historical stats are already present.
- The extension background creates one helper window, reuses it for the next release, and returns focus to the scanner after success.
- Imported Discogs sales median prevents GREEN when it is at or below the configured threshold.
- Browser-helper Discogs median acts as the hard threshold decision with 100% confidence.
- Best-effort Discogs page pull reports blocked/failed page fetches without fabricating sales stats.
- Default scanner route does not show or populate the Bulk Buy ledger.
- Bulk Buy math rounds down to half-dollar increments and applies the low-price flat buy, title-match markdowns, fees, ad fee, shipping supplies, and tax calculations.
- Bulk Buy table sorting, deletion, CSV download, named save/load, and row click-to-review behavior.
- Pasted Discogs pressing URL fallback updates three different releases even when stats pulls are blocked.
- Seller Price Analyzer flags listings more than 25% above active eBay cheapest-10 average.
- Seller Price Analyzer flags possible underpricing more than 20% below active eBay cheapest-10 average.
- Seller Price Analyzer flags crowded pricing risk at 50+ active comps and very crowded risk at 150+ active comps.
- Seller Price Analyzer marks too-few-comps cases as NEEDS_REVIEW.
- Seller Price Analyzer uses the seller-pricing lookup profile, limiting Browse calls to the cheapest active comps and auto-pausing on 429 rate limits.
- Seller listing XML parser maps GetMyeBaySelling ActiveList XML to normalized seller listings.
- Seller listing parser captures SKU and CustomLabel for export workflows.
- Seller browser snapshot CSV import restores analyzed rows and preserves matching SKU/custom label metadata.
- Retail source scanning preserves source metadata and reports honest per-page catalog/sale health.
- Polite HTTP scheduling enforces concurrency, per-host pacing, timeout, retry, and backoff behavior.
- Candidate filtering rejects high-noise marketplace/category rows, ISBN books, digital products, turntables, apparel/merch, and conflicting formats while retaining credible soundtracks, unknown-artist vinyl, and explicit record products.
- General-retailer parsing rejects unit/shipping/promo prices, decodes HTML entities and URLs, produces usable artist/title text, and admits only credible exploratory compare-at markdowns.
- Candidate selection ranks globally and applies source diversity/exploration quotas before the final limit.
- Candidate tier is the primary queue/rank: A is verified BUY, B is promising with explicit proof gaps, and C is a source-linked research lead; artist history cannot alter tier or ordering.
- Shopify catalog discovery paginates and evaluates available variants individually while preserving compare-at price, currency, identifiers, inventory, collection context, and exact variant URL.
- Active eBay enrichment paginates, removes retailer taxonomy from queries, distinguishes exact matched supply from raw inspected listings, reports match confidence/search completeness, and times out stalled requests.
- Local sold-history building preserves quantity-weighted dated 30/90/365-day velocity and condition evidence and does not validate same-title rows from another artist.
- eBay sold-history synchronization paginates bounded Fulfillment/Finances slices, sanitizes persisted output, joins fees/refunds/labels without buyer data, refreshes an overlap idempotently, and builds artist aggregates.
- The canonical arbitrage evaluator applies fast-turn, balanced, and high-margin profiles, returns `BUY` only when one profile plus evidence/priority gates pass, and hard-rejects known excessive exact supply.
- Long-window Product Research aggregates cannot masquerade as recent velocity; verified complete window totals apply only to their observed window.
- Product Research planning and curation are find-ID based, cover all visible candidates by default, provide manual Seller Hub and public sold links, reject incompatible rows generically, and keep pending research in review.
- The full arbitrage ledger includes acquisition costs, marketplace/advertising costs, fulfillment, packaging, and returns reserve; unknown inbound shipping uses the default reserve and foreign economics require fresh conversion evidence.
- Scan and enrichment payloads cannot be published as latest; explicit legacy drafts remain drafts, final publication is immutable and idempotent by `runId`, and latest/fallback selection uses lifecycle observation time.
- Sale campaign lifecycle covers duplicate-fragment collapse, distinct simultaneous offers, New, Changed, Ongoing, Evergreen, Unknown, reopening, and Ended after repeated healthy misses.
- `/api/arbitrage/history` filters campaign history by source/status and returns a bounded event list.
- Retail-record and sale-campaign outcome feedback persists locally without mutating marketplace data, but expires when the material offer/campaign observation changes.
- Retail and sale pages poll for current publications, retain the last verified data on transient refresh failure, and reject mismatched/late optional history.
- Barcode, catalog-number, manual, and image inputs share the marketplace interface.
- Price normalization.
- Title normalization.
- Consensus extraction.
- eBay application-token resolution prefers renewable client credentials over a configured short-lived static fallback.

## API Mock Testing

Mocks should remain deterministic and credential-free. Add fixture cases whenever scoring behavior changes.

## Future Real eBay Testing

Prefer official eBay APIs; explicitly authorized signed-in Seller Hub research may use normal visible browser pages and the local evidence inbox. Do not bypass challenges or access controls. Keep unit tests independent from credentials. Add integration tests behind environment-gated configuration once token minting is automated.

## Hosted Testing

Before deploying, run `npm test` and `npm run build`.

For the arbitrage pipeline, also run:

```powershell
npx vitest run src/tests/candidatePipeline.test.ts src/tests/shopifyCatalog.test.ts
npx vitest run src/tests/arbitrageEvaluation.test.ts src/tests/productResearchCuration.test.ts
npx vitest run src/tests/saleCampaignLifecycle.test.ts src/tests/arbitrageFindsApi.test.ts
node scripts/uploadLatestArbitrageFinds.mjs --file=exports\arbitrage-finds\retail-arbitrage-YYYY-MM-DD.json --dryRun
```

After a Vercel deployment, verify:

- Manual search returns real eBay results from `/api/ebay/search`.
- Catalog search still performs identifier expansion.
- Barcode search still accepts scanner-style Enter submit.
- Condition filter defaults to Used.
- Discogs data appears only when `DISCOGS_USER_TOKEN` is configured.
- Discogs VG price guide appears automatically when the authenticated price-suggestions endpoint returns data.
- Helper v0.3 opens one visible Discogs window, allows normal browser verification, and reuses that window across scans.
- The Download Chrome Extension link returns `record-scanner-discogs-helper.zip`.
- `/api/arbitrage/latest` returns only a final published run and never a raw scan/enrichment artifact.
- `/api/arbitrage/history` returns campaign states and transitions, including Unknown on source failure and Ended only after healthy misses.
- `#/retail-arbitrage` opens on the priority-sorted active queue and uses the same evaluator/reason codes as the scan output.
- `#/site-wide-sales` leads with New/Changed and shows honest source coverage.
- No secrets appear in browser source, network payloads, or committed files.



## Retail decision-list and campaign release

Run `npm test` and `npm run build`. The added retailScannerRegressions and retailOperations suites cover Blue Note-style mixed 20%/15% offers, separate selected/sitewide scopes through lifecycle and display, physical merchandise and digital variants, identity parsing, stacking/exclusions, basket thresholds/BOGO, expired discounts, exact-variant/currency verification, sparse turnover, a positive campaign-to-shortlist case, partial-source timestamp retention, signed feedback privacy/tampering, and bounded release grouping. Existing UI clock/polling tests now assert that stale/weak candidates leave the default list while remaining in research.

Browser smoke test: load Retail Arbitrage; verify Worth considering is the default, diagnostics are collapsed, stale data cannot become current, and the research queue remains accessible. Load Site-wide Sales; inspect Records behind the sales and a retailer link back to research. Check browser errors and both latest/operations API responses. Verify the production deployment and latest immutable run ID after publishing. Do not insert synthetic recommendations or fake review outcomes into production.



Release verification, September 4, 2026: the fresh broad run attempted 127 sources and discovered Blue Note's 20% music campaign; 49 sources failed or were blocked, so it requires the separately labeled source-update publication path. Seller Hub browser validation reproduced and fixed the missing explicit date-range URL problem while retaining New/Vinyl Records filters. This release establishes measurement; it does not claim a measured 70% usefulness rate or comprehensive source coverage.

## Signed-in research and resumable workflow regression

- Run `npx vitest run src/tests/persistentResearchQueue.test.ts src/tests/browserSoldResearch.test.ts src/tests/productResearchWindow.test.ts src/tests/retailScanStatus.test.tsx src/tests/retailOperations.test.ts`, then `npm test` and `npm run build`.
- Reuse one fresh query across a new run and multiple shops; verify each edition is matched separately and only one query/window needs collection. Resume with only the run checkpoint. Persist unfinished task identity without titles, queries, prices, URLs or raw item IDs in queue state.
- Save a failed or incomplete capture after a usable capture of the same URL. Verify the usable result survives, failure reasons are actionable, access failures back off, and stale captures require refreshing. Verify annual follow-up is limited to plausible thin-sample opportunities and independently measured 90/365-day counts are not added together. A newer complete window replaces an older overlapping count.
- Verify fresh exact captured sales can admit a normally priced retailer offer before discovery filtering. Conflicting editions remain unpriced and appear as edition-review tasks. Production status must distinguish offer coverage from distinct query/window reuse and repair counts.

- Run `npx vitest run src/tests/albumDemand.test.ts src/tests/localSoldEvidence.test.ts src/tests/retailWorkflow.test.ts src/tests/retailOperations.test.ts src/tests/productResearchWindow.test.ts`.
- Verify an album with observed purchases precedes cheaper unproven campaigns; unproven rows occupy at most 10% of actual selections, with at most one bootstrap lead if no observed album exists. Exact pricing must never borrow another album, condition, or pressing.
- Capture a real Seller Hub page through the normal signed-in browser and save it at `http://127.0.0.1:4319/research`. Import to the exact new draft. Confirm checkpoint find IDs match the draft and the importer rejects stale, incomplete, or wrong-query captures.
- Finish a saved workflow with `--browserResearch=<captures>` and verify import precedes curation. Finish with no `--research` argument and verify the existing checkpoint is resumed. A mismatched checkpoint must fail rather than attach evidence to another scan.
- Verify empty and pending checkpoints have completed=0; blocked runs count as failed; complete successful-empty searches count as noRows; validated rows count separately. Partial publication must not change researchProgress.complete to true. Verify context, final artifact, and operations status agree.
- Compare updatedSourceCount with the source-update publication contract. Reachable empty or failed catalogs and failed sale pages must not increase it.
- Pass `--browserObservations=<captures>` only when creating a new scan. Verify it reaches the scanner and cannot retroactively alter an existing draft.
- Run `node scripts/runRetailWorkflow.mjs --browserOnly --browserObservations=<captures> --previousScan=<exact-draft-or-final>` after capturing recovery pages. Verify refresh mode even when a broad scan is due, only fresh observed source IDs are requested, the exact previous path reaches the scanner, broad cadence remains unchanged, and the new output supplies its own run/context/checkpoint/plan and actual source count. Reject stale-only captures, a context passed as the previous scan, a prior run returned as the new output, and scan arguments supplied to `--finish`. Published recovery coverage stays partial and all-pending research stays incomplete.
- Verify named Essentials/Classic series, Ghostly Blue/Apple Red colors, translucent variants and 2LP formats cannot borrow generic or incompatible pressing sales. An album search containing multiple named series supports album demand, but an unidentified pressing must not inherit exact prices. Leading VINYL/LP merchandising should not discard an otherwise exact artist-and-album purchase match.
- Verify `Gábor Szabó Spellbinder` remains accented and omits Verve Vault Series in both freshly generated and previously stored searches.
- Reproduce sale-only source updates against a productive prior catalog. Its catalog evidence and dates must survive; a real new catalog failure must remain visible.
- Mock a stale regional mutable Blob response. Status and latest-pointer reads must return the immutable sibling selected by the current control-plane ETag, reject a mismatched sibling, preserve pointer concurrency, and allow only exact-byte immutable-write retries. Confirm operations GET/POST and latest GET in the deployed region after publication, not only locally.

## Provisional album price and evidence publication regression

- Run `npx vitest run src/tests/albumPriceBenchmark.test.ts src/tests/retailEvidenceUpdates.test.ts src/tests/arbitrageFindsApi.test.ts src/tests/arbitragePages.test.tsx`.
- Confirm three-year New/Vinyl rows match the full artist and album across pressings, exclude other albums/CDs/lots, deduplicate observed rows, and expose a partial sample as a captured-count lower bound. Eleven units supports comparison; ten stays thin. These fields must not supply exact sold-evidence gates, resale economics, or BUY.
- Prepare from the exact currently published final snapshot. Publish under a new immutable ID; confirm all product IDs, original retail capture dates, source reports, strict sold evidence, sale campaign ledger, and pending research counts survive. Only matching benchmark values may change. Repeating the identical publication succeeds idempotently; a stale baseline, changed acquisition identity, invalid range, or attempted new product must fail without changing latest.
- In the browser, inspect the price column and expanded provisional details, including currency, shipping exclusion, actual three-year window, partial/full sample label, and captured unit count. Confirm exact pressing evidence remains separately labeled and the status describes an evidence update without implying a retailer rescan.


## Full-store seller pricing regression

Run `npx vitest run src/tests/sellerPricing.test.ts`, `npm test`, and `npm run build`.

Verify more than 25 rows finish in one run, no more than two searches are in flight, and repeated queries share one response. Pause and reload must preserve completed rows and resume interrupted ones. A 429/auth failure stops further requests; a partial inventory or non-advancing cursor must not replace the saved store. Refreshing a changed current price invalidates its old analysis.

Confirm item prices are compared before shipping; missing shipping is not free; EUR stays EUR. Exclude own listings in both legacy and Browse ID formats, duplicates, wrong currencies, wrong format/grade and named edition conflicts. Sparse or expired evidence remains review-only, and broad query totals never trigger crowding. Faster-sales drafts never increase prices, never cut more than 20%, preserve user-entered prices and do not appear for weak evidence. Confirm the displayed comparator tiles are the exact retained sample.

Run `src/tests/sellerMatchingV4.test.ts` for sealed M/M versus New, unspecified multi-disc albums versus mixed-album bundles, self-titled identity, explicit description grades versus sleeve grades, missing covers, apostrophe normalization, a single 200-result extended request and robust medians. Three/four matches, unknown seller coverage and wide spreads must stay tentative with a 10% cap; supported evidence needs five matches from at least two known sellers. Fewer than three matches cannot generate drafts. CSVs and UI must show confidence separately from price direction.

Load a full-store checkpoint in the browser, filter and page through results, prepare drafts, export filtered CSV and reload. Verify IndexedDB preserves notes and proposals, errors remain distinct from analyzed counts, expired evidence requeues and local-run loading is available only on loopback. The CLI should leave a review CSV, separate draft CSV, explicit completion status and no active lock after a normal exit. `--resume --report-only` must not call eBay.
# Seller checkpoint import recovery

- Copy a full queue with proposed prices, paste it into another browser/origin, and verify the imported counts and proposed amounts match.
- Reload the destination after the saved confirmation; the imported queue and tags must persist.
- A file-read failure must offer Paste Checkpoint, and selecting the same file again must trigger another read.
- Invalid/truncated transfer text and duplicate IDs must leave the saved queue unchanged.
- Expired checkpoints retain proposals but remove expired comparison evidence without changing timestamps.
- `npx vitest run src/tests/sellerCheckpoint.test.ts` covers compressed/plain transfers, proposals, expiry, corrupt text, duplicate IDs and size limits.
