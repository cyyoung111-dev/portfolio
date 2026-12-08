# Issue 734 one-time snapshot repair (review only)

This candidate implements the owner-only Apps Script execution path and Google
Sheets atomic updateCells adapter for exactly 283 scoped Snapshot adjustments +
18 KODEX repairs and 17 missing price rows. No trading data, operational
identifiers, credentials, or private manifests are in this directory. No
public endpoint, job, or trigger invokes the repair. Do not publish using the
existing generic deployment flow.

The composer pins the production v376 source blob. Under its existing writer
drain and a script lock, the add-on requires verified external/direct writer
exclusion, an exact private manifest and one-time approval, fresh source
digest, and a separately controlled immutable archive. It binds the actual
price tail only after exclusion. A confirmed audit failure permits one
cell-level rollback using the verified preimage, and only while the exact
postimage, source and fence still match. Uncertain responses or state changes
hold the journal; no automatic second write. Successful readback can settle a
journal without writing the workbook again. The composer blocks normal writer
resume while a repair is unresolved.

Operational dependencies **not supplied or verified**:
- Provision and independently review the owner authority service
  (issue734SnapshotRecoveryAuthority_) for exact manifest and source evidence,
  writer inventory and fence attestation, immutable independent preimage and
  affected-date audit. A boolean filled by the repair executor or an
  owner-editable Drive copy is not proof.
- The exact private plan must match raw value types, source fingerprints,
  authoritative date/key price facts, selected deployment, owner, and archive.
  The price key scan does not replace corroboration of the 2/23 KRX row.
- Prove current deployments/HEAD/external writers coverage and test the actual
  Google implementation in a separate workbook. Record and supervise release
  of the maintenance gate; on uncertainty, review the exact journal and
  preimage rather than enabling a different rollback path.
- The compose/check commands are local and do not contact Google. No deployment,
  schedule changes, credential use, or operational sheet writes were made.

Validation: `node --test scripts/check-snapshot-repair-runtime-734.mjs` (also part of `npm run check:ci`).

The snapshot-only interlock checks for unconfirmed expired executions before and
after the v376 drain reconciler runs. A zero active count, an expired lease,
or a process timestamp is not an exact terminal receipt. Expiry evidence is
never deleted by the repair and blocks both initial execution and subsequent
proof checks. Normal automatic admission and recovery behavior is unchanged.
