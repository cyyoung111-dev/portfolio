# Snapshot #1557 deployment preparation

This is an offline candidate only, not the #1551 observer or an authorization
to publish. It composes the exact verified #1557 storage/recovery source.
No runtime source file, deployment allowlist, manifest, live workflow, trigger,
or finance sheet is changed by this review.

- With no pilot flag or outstanding receipt, the existing processing path
  remains the default. A retained receipt prevents falling back to the ordinary
  writer. The separate read-only observer cannot run while the pilot or its
  receipt is present.
- A future pilot requires the exact existing clock-trigger UID and workbook,
  signed-off oldest date, a matching existing ledger fingerprint, and an
  unexpired window of at most three hours. It does not create a trigger.
  Trigger inventory is for the current actor only. Unverified scope stops without
  falling through to the regular writer. There is no command to set the flag
  in this review. Admission is only for the named date and its exact post-cursor
  reconciliation; a later date requires separate readiness review. An approved
  flag must remain unchanged through all writes, and the existing script lock
  and full source fences still apply. A first date can be corrected only via
  the verified native path. External manual spreadsheet edits remain outside
  the lock, so the production pilot would require temporarily no manual edits.
- This candidate preserves eight NAV source contracts across the version bump.
  The current publisher rejects this exact new artifact; 9.321 compatibility in
  NAV/web/dividend collectors is not a publishing authorization.
- Latest hosted fixture reports were for the core path, before this extra clock
  admission: real Apps Script 48.271 s for native backup/recalculation/write,
  39.498 s for the interrupted metadata commit, and 2.533 s for fresh recovery
  (zero duplicate snapshot writes; private synthetic workbook and simulated
  queue metadata). The exact release wrapper has isolated VM proof with the
  native storage route, not a production timing guarantee.

## Release gates, in order

1. Recheck current production version and the exact rollback/configuration
   source. The last approved existing read-only 9.321 evidence run
   (47520445020) was blocked; its queue/writer result must not be classified as
   stale-and-safe or as currently running without contemporary evidence.
2. Confirm a clean writer gate and terminal ownership evidence, no conflicting
   operations or permits, and verify the existing trigger owner/identity and
   exact raw queue frontier. Never retire a writer or clear a queue from this
   review. If writer/queue conflicts remain, diagnose before publishing.
3. Validate the release wrapper in the private script with an existing exact
   clock event and separately test default-disabled behavior. Do not reuse the
   prior observer attestation as a writer authorization.
4. Only after separate approval, prepare the exact pinned publishing route
   (including unchanged manifest intent and tested rollback), verify that review
   merge cannot trigger an automatic deployment, and request approval for the
   specific publish. Publishing defaults to disabled; any one-date pilot
   activation and real post-flight checks are separate decisions. Do not report
   live normalization until the exact production readback succeeds.
