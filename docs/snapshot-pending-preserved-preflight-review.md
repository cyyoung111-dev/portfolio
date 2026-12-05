# Rehearsal: preserve pending Snapshot queue while checking a default-off release

This is an **offline verification contract**, not new release authorization.
No existing workflow, deployment eligibility, script deployment, operator
property, trigger, or financial data is changed. The exact #1557 one-date
candidate and existing 9.319 rollback are pinned. The current publisher must
still reject the reviewed candidate, and a positive rehearsal must not issue
a deployment permission, activation permission, recovery permit, or cursor.

## What this solves

A nonempty *forward Snapshot queue* is not, by itself, proof of an active
writer. A default-off artifact should not require falsely declaring that queue
empty. The 08:12 KST production read saw a 2026-01-12 frontier, zero active
writers at that observation, and zero separate pending or deferred items
([read-only evidence](https://github.com/cyyoung111-dev/portfolio/actions/runs/47581102424/job/145865536291)).
That single report is **not** a frozen release window or permission to deploy.

The rehearsal allows one queue to remain pending only if every other stated
guard succeeds and authenticated evidence could bind both samples to the same
workbook, project, immutable source/manifest pair and scheduler ownership.
The differing timestamps of the two samples themselves are not a failure.
Changing even the cursor record's timestamp while its displayed date remains
the same **is** a failure. Preserve exact raw values in protected memory,
and report bounded reasons, not raw property values, ledger rows, owner
identifiers or URLs.

## Remaining production prerequisites

| Requirement | Isolated check | Existing production evidence |
| --- | --- | --- |
| Exact queue unchanged | byte-for-byte raw cursor, valid KST work date/UTC update timestamp, no separate pending or deferred queue | current 9.319 status returns the normalized frontier, not the raw-record digest |
| Feature off | exact absence of pilot flag, observer flag, recovery journal and split checkpoint/permit | the current status response cannot prove all five are absent |
| Protected state unchanged | transaction, Snapshot, backup registry, automation and source revisions; all compared across two fresh samples | the existing published read path does not emit this combined proof |
| Quiet, exclusive release window | zero active/unresolved writers; exact scheduling owner coverage; manual editors and scheduled writers excluded during the HEAD mount/publish path | observing zero at one instant is not exclusivity and one actor's installed trigger list does not prove ownership for every actor |
| Exact rollback and stable config | published 9.319 v376, exact editor/rollback source, unchanged proposed editor manifest, validated scope | existing read-only manifest comparison is helpful but does not fence a subsequent write |

## Next gate

Design a separately approved, least-privilege read-only evidence source for the
missing fields, with exact project/owner scope and no credentials/contents in
logs. Use an independently enforced quiet window for any future editor HEAD
mount as well as publishing: installable triggers can run editor HEAD even
before the web app points at a new version. If no enforceable quiet window is
available or anything changes, stop rather than retry, clear the queue, or
authorize deploying a changed artifact. No live adapter is implemented here.
Preserve queue, data and default-disabled flag on future readback; activation
of the existing one-date pilot remains a separate decision. That pilot does
not yet authorize batch advancement or financial recovery.
