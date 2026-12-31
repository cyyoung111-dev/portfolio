# C4.3 common transport and resume candidate (not installed)
2026-12-31 KST. Base d557ca4, C4.2 integrated candidate. Real GAS probe: Hanwha 50,148ms without usable response code; KB 403 in 347ms; two calls, 51,872ms, zero financial writes. Public KOFIA rendered screen confirms both exact 2026-12-30 classes; this is not an unattended source contract. Official OpenAPI catalog does not list NAV. Prior #1493 already stopped repeated unverified KOFIA calls. No route bypass, no new provider, credentials, schedules or source data.

## One common policy
- The economic obligation key (epoch, asset, source, exact day, contract and calendar) is unchanged. Transport health is a small independent index, keyed by the reviewed source contract and route, not fund-specific exception flags or daily authorization renewal. The source phase checks its due time before the batch limit and again before each request. Denial blocks the same exact contract/route across plan and date changes; different routes cannot grant themselves authorization. Rate limits and explicit transport failures use one bounded retry time. Missing data is not a transport refusal, and budget/scope deferral does not manufacture an observation or consume an attempt. Unverified live NAV route is blocked before network access, not mislabeled as an actual HTTP denial.
- Existing approved raw/source receipt, exact class/date/calendar, source proof, immutable ledger, financial CAS, readback and independent restore guards are retained. Prior terminal denial migrates without calling the provider. Compact health is checksummed with the existing slot; old slots without the field retain existing digest semantics. Expired temporary holds are pruned; terminal holds never silently disappear; the bounded index fails closed rather than dropping security state. A new reviewed contract identity (not a cosmetic policy rebind) is required for a terminal route to become available; the actual source authorization remains outside this change.
- The candidate physical GAS binding requires independently verified actual NAV connectivity before constructing any direct NAV request. The same-day final quote contract and the official machine-readable KOFIA supply are still unverified. The public source fixture remains for isolated tests only. No new automatic NAV provider is installed or inferred.
- No new schedule or financial write. Real source publication, independent future-date prefetch, source-only external receipt producer, 2027 FX contract, actual calendar, shadow/restore, PC/mobile parity and cutover remain NO-GO until validated. Removing legacy GitHub slots before receipt producer is ready risks losing intake. Source and backup claims still protect exact current grant; source network must stay outside the critical financial route after approved supply is established. Do not relax writer/claim checks to make a renewal look successful.

## Exception inventory / disposition
| Existing condition | Disposition |
| --- | --- |
| Per-provider direct fallback, repeated denied calls | Block live unverified NAV; shared transport health, no fallback |
| 429/network timeout vs exact data not yet available | Common route cooldown vs exact obligation wait |
| Scope/budget expiration | Defer without fake failed receipt |
| Date/holiday/carry/contract | Retain calendar/contract authority; no guessed values |
| Prior-date unresolved, changed input, correction | Existing chronological single writer, exact replay/renewal; future source-only bridge still pending |
| Monthly boundaries, duplicate ledger IDs, zero holdings | Existing packed monthly data and exact coverage; no shortcut to publish |
| Rebind/claim, save/ack, backup/restore | Preserve CAS/readback/restore, compact index changes only |
| Old GitHub NAV schedule | Do not remove until common source intake is operationally verified |

Tests: same-contract denial across 35 holdings, distinct independent contract, expiry/restart, batch cap filtering, budget deferral, real GAS unverified NAV guard, existing raw/session/financial tests. Counts in test log are synthetic, not live reduction. No production changes.

- A new independently authorized plan may explicitly pin an already durable exact receipt through the existing mailbox route after direct denial. The old exact DENIED obligation is not carried to that distinct receipt route only when the persisted direct denial can be verified and the new receipt route is not itself held. The direct denial remains in the health index. No provider fallback is issued, and receipt/date/class/digest/approval/RAW readback are still enforced. Unknown prior route state fails closed.
