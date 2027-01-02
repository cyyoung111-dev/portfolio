# #734 — year-boundary operating policy continuity (candidate, 2026-12-23 KST)

Scope: existing PR #1684 only. No production install, activation, financial
publication, RAW mutation, schedule change or new provider request.

* The valuation/effective date selects the FX regime (2026 MAR, from 2027-01-01 USD 16:00 TWAP). Delayed observations of exact 2026 targets remain MAR. Split a policy window at the effective-date boundary; observation windows may cross it. Do not label a 2027 target MAR or treat a MAR response as TWAP.
* Read-only successor compiler derives exact OPEN/CLOSED target days from reviewed CLOSE plan rows and each NAV observation horizon from its own reviewed provider job. FX observation windows are explicit review inputs and bind the separate FX policy; the function returns a review draft, not an approval. It rejects incomplete calendars, missing NAV jobs, conflicting dates and unverified methods. No source request, write or approval issuance occurs.
* Register multiple already-approved immutable successor records with one owner-side atomic queue update (maximum existing 24 windows). Validate all additions before writing, reject overlap/drift and preserve verified retirement evidence. Existing single-ref staging and exact hourly recovery remain compatible. This code does not bypass expiry, generate owner approvals or automatically approve future providers. An uncovered earlier approved CLOSE date returns the existing successor-required outcome before a later joint target; ordinary source collection is separate.
* Existing verified MAR collection stays unchanged apart from an explicit transport-contract guard. A 2027 TWAP source cannot be activated until a provider-specific actual source URL/schema, timestamp/effective-date evidence and exact immutable replay/calculation are separately verified. No fallback to MAR, previous day's quote, interpolation or synthetic values.
* KRX official calendar: 2026-12-30 last trading day, 12-31 closed, 2027-01-04 regular market 10:00–15:30 KST. https://kind.krx.co.kr/external/2026/12/17/000119/20261216003059/99303.htm . KRX rules do not determine the fund or FX publication calendars. Legal method change effective 2027-01-01: https://www.law.go.kr/LSW/flDownload.do?flSeq=169381691 . Both supplier calendars and the actual 2027 published source still require independent evidence.
* Existing 12/23–24 registered policies and 12/17–22 saved dates are not changed. Actual 12/28–30 reviewed successor draft and batch staging are a subsequent owner-approved operating step, reusing current verified source plans whenever exact. Future year readiness is intentionally not declared before its real source is confirmed.

Selective candidate: in the existing confirmed-source-publication module,
8 replacements plus 4 additions; existing FX module 1 replacement. Review
actual GAS declarations, consumer fingerprint, source/backup/lock and exact
rollback before any install. Re-run only relevant regression/CI; never force
Writer or republish a verified date.
