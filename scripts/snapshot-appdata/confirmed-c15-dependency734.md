# C15 dependency-ready frontier candidate — 2026-12-30 KST

**Not installed.** Baseline PR #1684 `896e3f9`, actual installed 18:56
cutover and Issue #734 observations #8217440729 / #8217833816.

## Actual evidence

- 19:04:51 dispatcher: exact 12/29 evaluation wait, 150.387s, no saved
  evaluation; app latest saved date 12/28. 19:19:51 dispatcher: renewal
  priority, 2.791s. Do not infer financial completion.
- One owner read-only diagnostic at 19:23:07–14: source generation 16,
  pending mutation count 0; no observation or publication impact;
  12/29 NAV occurrence ACK, joint NOT_STARTED and no archive save.
  Direct evaluation was selected without a reviewed target. 12/30 joint
  likewise NOT_STARTED. Temporary diagnostic removed, server 18 files.
- 12/29 joint is authorized 08:45–21:45 KST today; prior cooldown expired
  at 14:20:54. 12/30 close is due 19:00 today; FX window 22:10 today;
  12/30 NAV, joint and evaluation earliest 12/31 08:45 KST. No policy
  window has been enlarged by this candidate. Earlier same-day official
  source observations are not operating publication receipts.

## Minimal correction

The same exact date, run day and immutable plan's unresolved C_ONLY joint
task owns publication, PERSISTED recovery, evaluation and verified terminal
readback. Its separate direct calculation cannot precede it. The compact
frontier retains and validates *all* tasks, includes their complete hash,
does not ACK blocked evaluation, and schedules independently ready dates.
The joint route retains existing due source precedence and its own durable
evaluation continuation. Joint cooldown and future windows do not cause
early execution. Existing source, expiry, pending, Writer, renewal, backup
and CAS guards are untouched. Direct calculation remains available for
independent reviewed work, or after exact joint readback. A bounded exception avoids a dependency deadlock if the joint returns JOINT_CASH_WAIT_PREVIOUS_IMPACT before any journal exists. The owner projection matches the retained exact window/head/source/no-entry evidence; direct entry still refuses an absent or other-date target. No additional remote query is added.

Exact direct evaluation now returns only bounded categorical wait reasons:
NO_REVIEWED_EVALUATION_TARGET, OTHER_EVALUATION_DATE_PENDING,
OBSERVATION_ALREADY_DRAINED, PUBLICATION_ALREADY_DRAINED, and
EVALUATION_READINESS_DATE_MISMATCH. Existing dispatcher already logs the
allowed uppercase reason. No amount, account data or credential is logged.

## Installation boundary and regression

Overlay only the three declarations in the candidate module. Existing historical
sources and their installation/rebind fingerprints remain immutable; the
new manifest pins before/after function hashes. A live source comparison and
consumer fingerprint recalculation, fresh PREPARE evidence, separate approved
grant/rebind and rollback plan must precede any installation. No policy,
schedule, source, snapshot, Writer, RAW or backup changes in this candidate.

Same-day 12/30 and later dates need separately approved source and joint
windows based on verified official publication and actual holdings. Do not
reuse tomorrow's grant earlier, broaden scopes, or bypass exact-date checks.
