# C2 구조 재설계 검토 — Issue #734 (2026-12-30 KST)
**Reference design, not an installed GAS candidate.** Existing C15 and ff760d2 are retained; no partial installations. Purpose: exact-date valuation as soon as the held assets' applicable official sources are available, one financial write, recoverable durable history, minimal calls/security scope. Do not confuse an available NAV, a stored source receipt, and a verified published evaluation.

## Why the current structure cannot be fixed by schedule count
C15 reduced physical triggers 9→3, but time-window approvals and a serialized queue still couple previous unconfirmed dates, current source acquisition, control verification, financial publication and backup. 12/29 missed window blocked later work; 12/30 acquisition and 12/29 recovery must be independently admissible. Existing 22:27:21 financial backup recorded successful independent read-back/restore at 22:28:39; RAW supplemental execution at 22:32:27 deferred at ROOT_PLAN with prior proof validation 72,301 ms and root planning 118,849 ms, zero new verified receipts. Reducing triggers alone does not fix this design. Treat financial backup success and supplemental RAW progress separately.

## Target process
```text
3 existing triggers (no new trigger)
    │ dispatcher: due key index + current authority + budget
    ├── Source lane (each date × holding × provider × method)
    │     Official calendar/contract → exact receipt, RAW hash → verified source
    │     Unpublished → retry only due key | denied → hold | closed → explicit carry
    │     Old finalization failure never blocks collection of new dates.
    ├── Finance lane (only when necessary)
    │     All required applicable sources + ledger/holdings basis
    │          → PREPARED → WRITE_UNCERTAIN → COMMITTED → VERIFIED
    │          → PC / mobile same stored result
    │     Any unknown Writer result: reconcile receipt/readback, never blindly replay.
    └── Independent backup lane
          financial archive + read-only restore proof
          immutable RAW capture → durable graph cursor → copy missing/changed
          → checkpoint per object → exact graph restore proof
          → next existing execution resumes; no re-walk of all prior evidence.
```
Control refresh: independently read active finite authorization; no Writer hold for detached source or backup work. Only the final claim/commit uses exclusive Writer fencing. Shared state CAS prevents control/dispatch from overwriting one another. Grant identity, grant time, work identity, and retry due time are distinct. An expired grant does not permit new writes; a missed attempt does not retire an obligation. Read-only reconciliation of an already-started transaction remains available. A reviewed fresh exact scope may resume PREPARED only on durable never-started proof; unknown Writer must reconcile.

## Design comparison
| Concern | Current C15 | C2 target |
|---|---|---|
| Scheduling | three triggers, per-window duties | retain three initially; durable due index, no unnecessary callbacks |
| Source timing | missed prior slot can bind next date | applicable source key and calendar, collect immediately when due |
| Authority | window and consumer-specific binding repeated | finite exact date/source/action scope, separate retry clock, immutable approval history |
| Evaluation | source and general queue coupling | readiness by actual holdings; chronological financial continuity, independent source acquisition |
| Verification | repeated broad source/control checks | reuse exact hash/version proof; changed bytes, unknown state or authorization change require check |
| Backup | broad prior proof checks before root progress | capture root first, persistent traversed frontier, one-object external receipt, exact restore |
| UI | global date can imply everything pending | verified basis date, published time, per-asset pending source; PC/mobile common stored snapshot |

## Source semantics / correctness
- No US close dependency for assets not actually held. Compute expected sources from registered holdings/valuation rules, not a fixed market list. Trade-close and same-trade-date MAR require exact date. NAV must match the date applicable under fund contract, not merely latest visible quote. Closed/no-publication is not missing; explicitly verified applicable carry is distinct from exact source publication.
- Check eligible NAV early, preserve provider-specific publication timing and cooldown. 2026 KMB MAR and morning applied fixing are different methodologies; no silent substitution, and 2027 TWAP requires verified provider contract before activation.
- Source retries: reviewed unpublished 20m, temporary 1h, rate-limit 2h, 401/403 blocked. External provider call only for due and authorized key; late duty flagged overdue but neither fabricated as success nor dropped. Corrections to previously verified value require reviewed reconciliation, not silent changes.
- Source state includes exact receipt, RAW hash, value hash, provider, method, applicability and calendar contract. Date readiness derives from source evidence; midnight ledger/archival close is distinct from market valuation confirmation where applicable. Never replace financial originals or backdated confirmed values without proper authority.
- Transaction identity = date + exact source basis + ledger/positions/units + calculator version. Read current head/fence, persist intent before external write, durable idempotent journal, verify actual stored head and rows before publication; mismatch is held. Persist revision with CAS, not naive read-modify-write.
- RAW graph checkpoints are additive, capture carries finance archive anchor, proof includes content hash and external object version, descendants via validated manifest edges. Reconcile current capture drift incrementally; changed/missing object invalidates restore, previously verified immutable object proofs retained. True completion requires exact closure and independent restore receipt. In production, persisted frontier/visited index must be bounded per invocation; reference implementation computes closure in memory, not a claim of GAS budget performance.

## Implementation / transition gates (one integrated candidate, no partial deployment)
1. Verify current exact manifest/code fingerprints and source/financial/RAW receipts; build read-only migration mapping current pending queue + verified historical evidence + source contract/calendar and approvals. No old expired grant may be silently renewed. Preserve old snapshots, ledgers, receipts, lineage, and backup objects.
2. Implement durable CAS adapter and due-index against existing owner-store primitives; distinguish source-only, finance, backup permissions. Verify grant issuer/expiry/identity at required boundaries, lock/Writer fence and actual provider/source/RAW evidence. Reuse existing valid proof only if exact.
3. Integrate actual collection and publication routes in one graph, use existing writer idempotency/receipt/read-back and separate financial backup. Add persistent RAW frontier and incremental checkpoint/restore. Migrate with a reversible state pointer only after verifying old/new closure, all unknown writes, reconstructability and equivalent consumer approval coverage. Do not run shadow finance writes.
4. Integrated mixed runtime tests: pending 12/29 + current 12/30, early/late exact NAV, ambiguous provider publication, no-publication/holiday, FX basis change year boundary, auth expiry and fresh exact scope, overlapping refresh/dispatcher, CAS conflicts, restart every phase, unknown response, same-day/after-midnight recovery, unchanged 12 cycles, new RAW arrival, version drift, readback/rollback and PC/mobile. All require real adapters; current tests use injected fixture proofs.
5. Review actual mixed GAS source, server read-back, live trigger count, current Writer/approval state, rollback and metadata migration. One integrated operational approval only after these are verified. Then observe normal untouched scheduled runs and verify 12/29 and 12/30 stored evaluation receipts plus correct actual source dates, incremental backup progress and restore receipts. No claim of normalization from candidate CI alone.

## Verified reference evidence
Pure Node model tests: 6 end-to-end synthetic scenarios, 80 dated source obligations (37 domestic closes + 2 NAV + FX for each date, illustrative), old grant holds only old financial publication not current morning NAV, later fresh reviewed scope publishes in chronological order, 12 unchanged cycles schedule zero source/finance operations, uncertain write reconciles without reopening Writer, expired due window flags overdue rather than losing a task, explicit no-publication carry, and RAW checkpoint continuation/version drift. This is not evidence of actual operational API/Drive call reductions. Provider adapters, CAS persistence/migration, real restore/financial receipts and integrated GAS deployment still unverified. Do not install this reference model directly.
