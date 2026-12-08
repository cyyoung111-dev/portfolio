# Isolated review: PC/mobile saved prices + trade and holdings receipt diagnosis

- Pinned to Apps Script 376 (9.319), baseline Git blob `bb3034c4689379bb8c035fe8287e8de76fe6a829`. The compiler validates both reviewed inputs before preserving their independent GET/POST admissions and helpers. Beyond the two admissions and scoped holdings receipt check, the receipt candidate is unchanged; the original ordinary writer admission and dispatch are not replaced.
- GAS review candidate `1ce903adbaed50d86637b37a30c92fdf1b9369e8`; price UI `28051ac3261237d3eb9947fa664b63d40dc13cc4`; receipt UI `9f290e7be38080ccb68c064187081f2e0731b89c`. These are offline Git blob identifiers, not deployed versions.
- Keep the anonymous GET marker nonfinancial, require the exact combined capability before receipt POST, and send credentials only in form bodies. Receipt browser form fields are allow-listed; the server trade-receipt read branch rejects duplicate form keys and uses a single strict credential read. A missing token, invalid gate, busy lock, active writer, or drain clear neither data nor receipts.
- Trade receipt probes do not call ordinary writer admission or the general ledger follow-up. `syncHoldings` only uses the new authenticated capability. It verifies a bounded request, receipt operation ID, request and content hashes, workbook identity, and the current holdings digest under the same gate lock; the browser suppresses stale results when its settings epoch or local receipt has changed. Unverified or incomplete reads do not show complete. Saved-price display does not persist data, revalue holdings, or rewrite the current/backup queue. Neither success of this test nor a PARTIAL reason resolves the underlying save or proves live PC/mobile recovery.

## Verification

Run from the repository root with its pinned sources and Git history available:

```sh
node scripts/check-pc-mobile-combined-review.mjs
node scripts/check-pc-mobile-stored-price-read.mjs
node scripts/check-pc-receipt-diagnostic-release.mjs
```

The combined test executes actual guarded price and receipt browser code, actual shared request helpers, the exact candidate GAS dispatcher and real receipt identity/hash input logic against simulated stores. Covers 39 price cases and 48 receipt cases and a direct, network-free partial-panel test, including old/price-only unsupported origin, dirty local records retained, both trade receipt protocols, missing or invalid authentication, lock/busy/draining, foreign fields, duplicate keys, malformed local receipt parameters, false capability markers, and ordinary writer control reaching its existing dispatcher. No live calls, storage writes, deployments, or trigger changes.

## Separately authorized preflight and rollback before deployment

1. Recheck active owner project/deployment, current 376 and exact source; preserve and read back the original editor and published source/manifest independently and verify trigger inventories. The regular publisher rejects this candidate. Obtain separate approval and affirmative evidence that existing triggers, editors, external writers, prior active executions and concurrent deployment changes are excluded; checking the GAS lock or an empty active list alone is insufficient.
2. Stage an immutable version without changing current web clients. Read back its exact bytes and run read-only synthetic probes on the intended fixed target for both capabilities. Do not release the new browser receipt client against 376/price-only; it deliberately will not send receipt POST there. A marker from one version followed by POST to a different one can still hit ordinary admission. For a reused URL, quiesce browser access and old in-flight requests across any pointer change; do not rely on the marker alone as a deployment barrier. Verify editor restoration and ensure separately configured scheduled routines do not inherit a review-only artifact.
3. Coordinate the exact web build + verified fixed server pointer only with separate publication/rollout approval. Keep a reviewed version and known previous web build available. If only browser behavior must be reverted first, quiesce the affected clients, restore the approved prior browser build, and wait for in-flight diagnostic requests to finish before reverting the server pointer. At each stage read back both exact published and editor state and trigger inventory. An ambiguous acknowledgement stops the procedure; never retry or reopen writes blindly.
4. For live completion, require actual PC/mobile price-read evidence and independently inspect the saved state through a separately approved read-only path. A partial reason is evidence, not a receipt repair. A verified holdings receipt only reports matching saved data at read time; it does not repair saved data or authorize replay. This isolated review cannot confirm production lock exclusion, exact deployment, credentials, browser cache, or the live mobile root cause.

The separate history-panel preview `portfolio-partial-stored-prices` / `previewPartialPortfolioStoredPricesReadOnly` is deliberately disabled and its callable returns a blocked status with zero network traffic. The general stored-price preview is not a substitute for its receipt/ledger/history proof. Do not re-enable this panel without a separately verified equivalent proof chain.
