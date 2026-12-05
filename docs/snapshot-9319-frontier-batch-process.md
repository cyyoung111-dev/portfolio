# Snapshot queue-frontier batch review on published GAS 9.319

This is separate from the #1557 release. The older whole-backlog route
`reconcileTradeSnapshotBacklog` has two problems as an immediate shortcut:
its existing client deliberately accepts only 9.281–9.285, and the 9.319
published dispatcher admits that action through the ordinary writer gate,
even for `apply=0`. Do not widen that version allowlist or reuse the legacy
apply operation. It sweeps the whole known history and can clear the forward
cursor after creating a deferred list; that is not equivalent to an exact
bounded prefix.

Instead reuse the previously verified strict diagnostic used for 1/10–1/21
([read-only result](https://github.com/cyyoung111-dev/portfolio/actions/runs/47525622162/job/145691466781)).
One explicitly approved first-attempt main dispatch can provide its expected
queue frontier and request 1–12 contiguous historical calendar days; it
cannot also supply individually selected dates. The runtime must return the
exact approved 9.319 frontier at the start. If it has moved, stop without
reading any Snapshot date. Use the actual calendar, not only KRX weekdays:
weekend Snapshot rows can exist, and uncertain rows are never skipped.

There are at most two six-date requests plus one independent re-read of the
first date. The source digest/revision and observed queue must agree across
the read. Classify the consecutive match up to the first duplicate, empty
date, source/valuation gap, unverified source, or mismatch. Later valid
dates never jump a blocker. Emit bounded dates and reasons only. The existing
server reader and light gate bookkeeping are unchanged; no new privileged
actions, deployment, trigger, or ledger/Snapshot/queue write are introduced.

This is a **plan**, not an applied recovery. The reader observes normalized
diagnostics, not every raw formula, unrelated backup record or market
publication time; a matching date still requires independent fresh proof
under the same lock as any separately approved cursor action. No queue may
be moved, cleared, or reconstructed from this report. No update to the active
GAS deployment or the candidate #1557 is needed to run this review.
