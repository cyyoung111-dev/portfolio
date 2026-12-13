# #1680 owner adapter configuration (isolated app)

The reviewed adapter is supplied as ownerAdapterSource to buildConfirmedInstallation. Do not include credentials, real project identifiers, approvals, or financial evidence in Git. The owner provisions private script properties in the newly created independent app after comparing the actual installed code/manifest fingerprint. The adapter deliberately fails closed when no configuration or reviewed evidence exists.

Config property confirmed_install_config_v1: epoch, projectId, cloudAppId, identity (same as cloudAppId), packageSha and release (same verified installed package fingerprint), credentialSha, legacyCredentialSha, maxObjectBytes, triggers. Each namespace property is prefixed confirmed_install_<epoch>_. credential is the independent owner credential. control_ref is the exact {id,name,sha} of a private AppData control record, named portfolio-owner-<epoch>-control-<sha>.json. All evidence records carry epoch/projectId/cloudAppId/packageSha/kind, and names include the SHA-256 of exact UTF-8 media. No data or credentials in logs. Owner reviews actual external isolation and source-freeze evidence, then supplies bounded-validity control, exclusion, fence, seed and readiness records. Readback verifies exact identity and bytes; it does NOT independently establish the external evidence facts. No production record should be supplied until those facts have actually been verified and migration authorized.

Use STAGED with routeActive=false and writesOpen=false before activation. The owner-only UserLock serializes new app entry and owner procedures; the authority acquires its separate ScriptLock internally. Neither lock excludes the old app or external writers. Approval records (approval_<id>) bind exact canonical digest, epoch, installed package and distinct initialization/recovery purpose, expire and are consumed once before a possible publication. Lost responses require inspection and fresh recovery approval, not blind retry.

The observation queue stores private pending notifications, not invented target dates; queue consumption, retention/capacity management and actual source publication/trade/NAV writes remain to be integrated. Readiness must be owner-reviewed and exact-source-bound. The real project identity, actual OAuth isolation, genuine external source fence, evidence producer, and source/device routes are not proved by tests or by installing this adapter. No public action for configuration, approval or seed import. The test-only app data must remain synthetic and separately scoped.


## Current operating boundary — 2026-12-13 KST

The preceding setup text is the original staged-adapter contract. Use [Issue #734](https://github.com/cyyoung111-dev/portfolio/issues/734) and the [installation source alignment notes](confirmed-installation-package-candidate.md#operational-handoff--2026-12-13-kst) for the actual active state. The independent app is not a fresh empty installation; never rerun the empty-inventory schedule installer on it.

- Keep the existing eight regular triggers, Writer renewal and independent finance source clocks unchanged. The old monthly dividend workflow (5th and 10th, 09:30 KST) is a distinct legacy dependency, not an independent-app dividend trigger. Do not merely replace its URL or enable the old Writer.
- The current ETF dividend reference contains 106 published per-share events for 20 instruments. Official read-only reconciliation covered 21 registered ETFs, 2026-08-15 through 2026-12-13 record dates, 23 matching rows and no new/corrected/missing rows. The approved independent history binder requires already reviewed immutable evidence and an actual new event; zero changes means no new history object or pointer write. A provider response, CI pass and storage candidate are not interchangeable.
- Keep domestic common-stock dividends separate from the ETF reference, and keep actual brokerage receipts and withholding separate from published per-share amounts. The remaining seven supply-API reads are subject to the user's separate 12/14 finance-success condition; do not consume that approval during source alignment.
- No deletion merely because an archive is old: the verified gen4 and gen5 recovery archives have different heads and are not duplicates. Preserve referenced archives and official source evidence. Only classify a deletion candidate after identical verified content, role and absence of references are established.
- No new production data, trigger, backup, permission, deployment, or financial write is authorized by this document. Source inventory reconciliation and offline candidate maintenance can continue without waiting for a trading day.

## Installed HEAD source inventory — 2026-12-13 23:57 KST

The owner editor was read without running a function or editing source. Hashes are SHA-256 of editor-exported UTF-8 text after CRLF-to-LF normalization, with no whitespace trimming. These are the ten installed files; this records the editing HEAD, not a comparison of the separately pinned v30 web deployment.

| Installed file | SHA-256 | Relationship |
| --- | --- | --- |
| `appsscript.json` | `13504734533c61a887199646c057811d996017756437123e4f4f6abf2fa3caad` | Installed manifest; do not replace scopes from a candidate. |
| `Code.gs` | `07a9ae584c8b62135b6d028457fe77d45a14bb054a6266b0808e81c37778b6e6` | Live editing HEAD, not deployed v30 fingerprint. |
| `OwnerCutover1680.gs` | `b0cd19a6bbfd1a3ca7b08907fd4a27097af1c9dcd0366e3a064f893f42bb4316` | Matches the prior installed baseline. |
| `OwnerDriveMetadata1680.gs` | `e072a14a016ffc998826e1d26773326d574de71667c4cfd8e9e0b7745f745aaf` | Installed owner metadata bridge. |
| `OwnerLockBridgePrivate.gs` | `3f073af19afb60f3e77886cfa2465e5d3e1c00b00ee675a0820fb900fcc56739` | Four consumer functions match the candidate individually. Keep its separate responder and doPost out of this owner file. |
| `OwnerRollbackSchedules1680.gs` | `55789042dc67f4b5781a740960c98f6ffac82576bd218745d7bade64459884a2` | Byte match: confirmed-owner-rollback-schedules.gs.txt. |
| `OwnerReviewedPublication1680.gs` | `a6330378fd09b5dd5ef5110404e079469beb637de1bd8632a21aee53d19a437c` | Byte match: confirmed-owner-publication-link.gs.txt. |
| `OwnerWriterRenewal734.gs` | `7bdf2675fc2ca0cf455af061366312b4a2c8d3d9b554740dab33914dbcaa04dc` | Installed Writer renewal; not a second scheduler. |
| `OwnerFxPublication734.gs` | `0ad124c29bc3c541c4354a729ee0dd873a971abcc5176182ea3757e6cb3fd28a` | Byte match: confirmed-owner-fx-publication734.gs.txt. |
| `OwnerKmbCollector734.gs` | `7f54771fd5064d0f1a764c925b118cf1336d3133d66af37318210cf7f612f5ac` | Seven of eight function bodies match; the collection planner hand-off differs. |

Do not mirror all files from either side:

- The installed recovery audit reads and rechecks the signed control reference around `control()`, retaining the minimum control/fence/exclusion expiry. The repository composite uses `controlSnapshot()` to obtain the same fence and expiry checks without duplicate reads. Its `readRecoveredImpactAudit` is not a standalone replacement for the installed body. This audit never reactivates expired publication permission.
- The installed KMB MAR collector runs the single-day planner then conditionally computes catch-up; the repository candidate exposes the catch-up planner's final decision. Preserve both states until the normal finance run validates the candidate or an isolated scenario proves that promotion behavior. Do not copy the older installed function over the candidate or apply the candidate during this inventory. This is a 2026 MAR lane, not a 2027 TWAP migration.
- The installed app has `readDividendHistory` only for reviewed existing dividend history; the new SEIBro batch collector and dividend pointer binder are absent. The candidate-only modules need actual independently verified new data and a separate schedule decision; no insertion into the eight regular finance triggers or replacement of the legacy monthly runner in this change.
- The completed one-time ETF and stock diagnostic functions are already absent from all installed source files. No backup was removed: distinct generations are not duplicates, and this inventory does not establish any other duplicate as unreferenced.
