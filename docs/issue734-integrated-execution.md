# Issue #734 — single integration lane (2026-12-11)

This branch consolidates #1674–#1679 onto main 2f17d0e83105, retaining exact candidate blobs except the union of preflight test registrations. It is the single working candidate for subsequent changes. Do not merge the stacked PRs separately or create a PR for each incremental adapter fix. Keep one integrated review and build. Existing production stays online until the new environment is actually verified and the owner approves cutover.

Execution order:
1. Review the integrated CI once per changed head. Reuse unchanged evidence. Implement the real owner/operating adapters in this branch; connect explicit project/Cloud OAuth identity, source/readiness/approval evidence, admission and durable observation handling. Verify distinct lease and authority lock behavior. No mock attestations.
2. Build and provision an independent new app under owner authority, with minimum actual scopes and Drive API availability, exact installed code/manifest fingerprint, no access to legacy financial writes. Exercise full-size synthetic input, snapshot, actual readback, and cleanup. B2/B3 login on its separate approved test path only if DNS works; DNS is not a prerequisite to the new app work.
3. Connect source ingestion and device operations (including ledger/NAV writes, not only read/recalculate) and validate in the independent environment. Preserve the separate instrument-normalization/mortgage functions. Reuse the 367-row correction candidate, 37-price comparison, NAV/FX and quarantine hashes. Resolve remaining source/approval conditions without repeating complete data analyses.
4. Once the new environment works, verify legacy writer exclusion/terminal evidence, final frozen capture, exact seed, rollback and PC/mobile paths. Request one explicit production cutover approval. Never overwrite financial originals, disable live writers, change production routing, or deploy to the old app without that approval.

Do not treat the existing 54-byte real REST test, mock capacity test, or CI as evidence that this new operating app has been installed or that it can process the real portfolio.
