# Independently recoverable snapshot backup (fixture review only)

This augments the #1591 fixture, not the published Apps Script. No web route,
scheduler, Drive API adapter, production backup, or mutation is included.

1. Capture and recheck the exact 376 snapshot fingerprint plus only the four
   allow-listed raw queue/checkpoint values under the same bounded exclusion and
   writer epoch. Require stable same-workbook geometry and exact copies.
2. Require independently observed owner-only metadata for both the copy and the
   separate checkpoint object. Create the checkpoint only if absent. Its local
   fixture store is file-backed with exclusive create and mode 0600 in a
   private temporary directory, rather than the Apps Script property's store.
   Reopen and compare the full bundle hash; no raw values are returned.
3. A new VM and store reader restore into a different fixture target, verify
   typed values and formulas, checkpoint geometry, and all four raw values.
   Missing values are read back as absent, not as an empty string or JSON null.
   Require the same externally supplied seal; neither bare existence nor a
   self-reported digest is sufficient.

A candidate that writes an object but does not complete capture/recheck returns
no seal and cannot be treated as an approved recovery point. In a live design,
keep unacknowledged objects quarantined, outside the usable backup registry;
separate approval is needed for any cleanup.

Production requirements are not proven: real Google Drive/My Drive ownership
and full effective ACLs (including inherited/group/domain/link grants), identity
of immutable file revisions, same-owner editing or external API exclusions,
restored per-tab data provenance beyond the snapshot and checkpoint geometry,
and coordinated readback/rollback under the actual writer gate. No production
authority or resumability follows from the mock certificate.

Run:
```sh

node scripts/check-snapshot-checkpoint-backup-review.mjs
```
