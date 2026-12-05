# Matched Snapshot prefix GAS integration review

Not a release or a production trigger change. The composer pins the exact existing
observer candidate and injects the review path after native ordered discovery in
`runPendingTradeSnapshotRebuild`, inside the existing writer gate and ScriptLock.
The default build disables the branch; the test build is additionally limited to
an intentionally impossible, synthetic spreadsheet ID. Neither the current GAS
source, observer mode, release allowlist nor workflows are changed.

- The raw cursor must still describe the first native candidate. No jump over a
  calendar gap, no empty-date attestation, and no more than two contiguous dates.
- Use the shared frozen Snapshot index and exact 12-cell keyed stored-versus-
  expected match. Requires nonempty unique rows and exact-date official KRW
  pricing or confirmed fund NAV. US/FX, carried/estimated/manual sources,
  malformed rows and incomplete or conflicting evidence are not skippable.
- Match the frozen ledger against the worker's recorded fingerprint. Re-read and
  hash the raw ranges independently, including Settings DIVDATA, distribution
  history, FX and physical Snapshot. Check the target formula grid and fail closed
  on partial results, unknown checkpoints, source changes or exhausted budget.
- In a successful fixture only, update the forward cursor once under the same
  lock and compare its exact readback. A lost/uncertain reply is never retried
  automatically. A partial prefix stops at the first unproven day. No completion
  receipt, queue delete, financial write, backup, or new trigger is introduced.

The fixture drives the assembled worker with the real sheet reader, fingerprint,
discovery, digest and phase boundaries, using synthetic Google services and
deterministic calculation results. Existing calculator and observer regressions
remain separate. No production timing or convergence claim. ScriptLock does not
block a spreadsheet user editing directly; the fresh fence detects changes
between reads, not atomic external edits after the last read. A future separately
approved release must specify the nonmatch handoff (particularly a permanently
unproven first date), prove realistic timing and prevent concurrent direct edits
during any operational verification. Do not publish this candidate.
