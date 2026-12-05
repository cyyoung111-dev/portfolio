# Matched Snapshot prefix GAS integration review

Not a release or a production trigger change. The composer pins the exact existing
observer candidate and injects the review path after native ordered discovery in
`runPendingTradeSnapshotRebuild`, inside the existing writer gate and ScriptLock.
The default build disables the branch; the test build is additionally limited to
an intentionally impossible, synthetic spreadsheet ID. Neither the current GAS
source, observer mode, release allowlist nor workflows are changed.

- The raw cursor must still describe the first native candidate. No jump over a
  calendar gap, no empty-date attestation, and no more than two contiguous dates.
  A UTC date round-trip rejects impossible dates such as 2026-02-30 instead of
  relying on the worker's format normalizer.
- Use the shared frozen Snapshot index and exact 12-cell keyed stored-versus-
  expected match. Requires nonempty unique rows and exact-date official KRW
  pricing or confirmed fund NAV. On verified 2026 KRX-closed days only, a
  precisely sourced last-session KRW close may qualify. The fund extension is
  narrower: weekends with no publication under the fund's own rule, with a
  unique provider-specific NAV row and unchanged lifecycle. Verify the anchor
  price/NAV from the same freshly fenced range, not from an old audit or a
  stored CARRY tag alone. US/FX, estimated/manual sources, malformed rows and
  incomplete or conflicting evidence are not skippable.
- Open-session carry is a distinct pending reason, not an automatic
  recalculation, deletion or completion. Leave the cursor on that date so a
  future run can re-prove the same date when the official value arrives.
  A carried-date mismatch never calls the legacy assessor. The candidate uses
  the existing confirmed 2026 KRX calendar; it does not promote tentative
  calendars or infer weekday NAV closure from the stock exchange alone.
- Match the frozen ledger against the worker's recorded fingerprint. Re-read and
  hash the raw ranges independently, including Settings DIVDATA, distribution
  history, FX and physical Snapshot. Check the target formula grid and fail closed
  on partial results, unknown checkpoints, source changes or exhausted budget.
- In a successful fixture only, update the forward cursor once under the same
  lock and compare its exact readback. A lost/uncertain reply is never retried
  automatically. A partial prefix stops at the first unproven day. No completion
  receipt, queue delete, financial write, backup, or new trigger is introduced.

The fixture drives the assembled worker with the real sheet reader, fingerprint,
discovery, digest and phase boundaries, using synthetic Google services. Tests
exercise the unchanged native calculator with 33 synthetic positions (30 KRX
and three provider-specific funds for the closed-day tests), and the
existing assessor with both injected status outcomes and the actual native
plan, copy, backup verification, date-scoped write and rollback against
in-memory Google adapters. No production financial writes or cloud benchmark
for the revised complete storage path were attempted. No production timing or convergence
claim. The budget gate cannot cancel a running Google service call. ScriptLock does not
block a spreadsheet user editing directly; the fresh fence detects changes
between reads, not atomic external edits after the last read. A future separately
approved release must demonstrate realistic full timing, preserve a monitored
path for dates still unproved or unchanged after legacy assessment, and prevent
concurrent direct edits during any operational verification. Do not publish
this candidate.

### Resume after an interrupted cursor commit

The guarded writer records the exact before/after queue strings in its durable
backup receipt only after independent date reproof and before moving the cursor.
The fixture-only entry checks this receipt even when date discovery finds no
candidates. An unchanged cursor requires another independent proof, not a
second snapshot write. If the exact new cursor is already present, cleanup
re-verifies the exact registered preimage and then clears the receipt under the
same lock, without replaying any financial write or moving the cursor again.
An unrelated cursor or changed/missing preimage does not qualify.

Backup cleanup eligibility comes after confirmed receipt removal. Interruption
after receipt removal but before registry completion preferentially leaves a
retained backup for separate investigation; it does not block queue processing.
The checks include dropped journal writes, dropped cursor writes, a committed
cursor with a lost response, repeated receipt-clear failure followed by recovery,
an independently changed cursor, a changed preimage and registry interruption.
