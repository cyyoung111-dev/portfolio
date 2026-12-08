# Snapshot deferred queue readback (review only)

This review composes the pinned #1588 timing candidate and changes only the
isolated snapshot worker. Its real-workbook guard remains intact; this is not
a deployment artifact.

* Verify the deferred queue and its cursor after a removal or retry before
  acknowledging progress. Preserve unrelated deferred dates.
* Report global completion using the **persisted** outstanding queue, not just
  the number deferred in the current run.
* Keep scoped transaction receipt evaluation independent of global queue
  completion; a receipt continues to check its own affected date range.

Run `node scripts/check-snapshot-deferred-readback-review.mjs`. The synthetic
test matrix covers missing acknowledgments, unexpected deletion of unrelated
days, old backlog, clean completion, and the real-workbook guard. This does
not run any operational job, modify a schedule, or authorize production data.
