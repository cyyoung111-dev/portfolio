# #734 — 2027 TWAP source-readiness candidate (not installed)

Scope: standalone, inactive source-observation/resume core with a synthetic parser
and an in-memory receipt store in tests. No operation on GAS, Sheets, AppData,
Writer, financial source, existing schedule, website, or original MAR data.
The current real `_kmbSourceContract734_` intentionally returns null for
`KMB_TWAP_2027`; the existing production successor preview remains
`FX_METHOD_UNVERIFIED`. No new provider is activated by this candidate.

## Boundary and data model

- Source policy describes an explicit calendar for effective/valuation dates
  (all open/closed days), independently of KRX and NAV calendars; every open day
  has exact reviewed fixing date/time, observation window, source contract and
  date proof digests. The new lane applies only to effective dates from 2027-01-01.
- Fixing date, fixing time (16:00 KST), effective date, official publication date,
  actual observation time, and source identity are separate. The 2026-12-31
  fixing / 2027-01-04 effective-date fixture is synthetic, not an assertion of
  actual rate or release time. The exact official mapping must be established.
- Only a single decoded exact row with matching TWAP, USD/KRW, source,
  fixing date/time and publication date is a candidate. No MAR, previous-rate
  substitution, interpolation, nearest hour, or caller-supplied guessed value.
  An unresolved publication date is held. The candidate receipt binds raw SHA-256,
  byte length, policy/calendar/contract identity, exact dates, and actual rate.
  It counts as RAW verified only after replay of original bytes.

## Resume behavior

- Earliest eligible independent RAW target is proposed; a delayed or uncertain
  earlier one does not stop collection candidates for other dates. Finance is
  not authorized and remains ordered under the existing joint publication path.
- NO_ROW and explicitly transient errors retry at least an hour later within the
  reviewed observation window. Unknown/403/malformed data is held, not retried.
- STARTED is uncertain and is not restarted until the future adapter verifies
  durable raw readback (replay) or exact absence tied to the same attempt.
  No proof or conflicting/corrupt bytes leaves the item held. The inventory
  partition counts verified and unverified separately; even all RAW candidates
  verified does not mean financial publication.
- Functions only propose checkpoints; actual durable compare-and-set, owner
  fence, immutable receipt storage, inventory inspection, restoration and
  schedule integration require separate real adapter qualification. No
  network or write port is embedded or called by the candidate.

## Real activation checklist (not approved by this change)

1. Verify official source schema, source rights/free access, date fields,
   16:00 fixing label, exact publication date/availability and raw bytes.
   Public references: [FX regulation](https://www.law.go.kr/admRulLsInfoP.do?admRulId=22029&efYd=0)
   and [SMBS TWAP page](https://www.smbs.co.kr/ExRate/Twap.jsp).
2. Confirm effective-date ↔ fixing-date mapping (including year-end and
   holidays), explicit FX calendar, official source method and exact parser
   replay using actual source samples. No synthetic fixture may become a
   financial input.
3. Connect verified provider transport, owner-fenced checkpoint compare-and-set,
   raw storage/readback and uncertain-attempt inventory to candidate. Bind
   authenticated source contract only then; preserve prior 2026 MAR replay.
4. Integrate existing scheduled lane and joint source publication / calculation /
   backup after isolated end-to-end and exact owner approval. Register reviewed
   2027 policies only after evidence. No new schedule or duplicate Writer.
5. Test actual subsequent natural operation and restore; separately distinguish
   code, tests, installation, raw and financial completion.

Local focused test: `node --test scripts/snapshot-appdata/confirmed-twap-readiness-candidate734.test.mjs`.
CI enters through `scripts/check-confirmed-joint-close-recovery.mjs`. Tests use
the exact existing source-publication/FX contract code and fail if its existing
2027 production hold is relaxed, with 31 calendar days of synthetic convergence,
late/closed boundaries, failures, retries, uncertain readback, invalid source
and missing/corrupt receipt cases. No real finance or provider call.
