# GAS 9.319 snapshot budget review (isolated only)

The checker rebuilds the pinned 9.319 review baseline with the existing
`scripts/prepare-gas9319-close-queue-release.mjs` composer without writing a release artifact. Its Git blob must be
`bb3034c4689379bb8c035fe8287e8de76fe6a829`.

```sh
node scripts/check-snapshot-budget-9319-review.mjs
```

The tests invoke the full scheduled entry point, planner, backup, date-scoped
write, and cursor using in-memory Apps Script service fixtures. No SDK credentials,
network access, live sheets, release files, or workflows are involved. Never deploy
this composed artifact: the worker rejects every real workbook identity.

- A strict matching date, including row multiplicity and all business fields,
  omits the second and third valuation builds, backup, and date writer.
- On a mismatch, the existing planner can consume call-local calculated rows;
  before mutation it compares a fresh typed read of the nine input tables and
  raw target rows, with the original writer's CAS and readback still in place.
  Existing-price overwrites require exact backup source/copy signatures. Backups
  are retained; this candidate never runs successful automatic backup cleanup.
- Budget denial/Drift returns pending, without passing the affected date. A
  completed date write with a lost cursor confirmation is independently checked
  on restart, not blindly rewritten. The initial clock budget and reserves are
  conservative fixture hypotheses, not measured guarantees.
- Fresh reads are serial and not a transaction covering other Sheets API
  actors; runtime, Google IO, external-writer confinement, and backup retention
  policy must be validated separately before a release proposal. Do not infer
  production speed or atomic cross-service behavior from fixture wall time.
