import assert from 'node:assert/strict';
import {test} from 'node:test';
import {describeWorkerCheckpointEvidence,describeTradeSnapshotQueue} from './assess-krx-overnight-health.mjs';
test('safe Snapshot stage survives the read-only summary and is still not process proof',()=>{
 const result=describeWorkerCheckpointEvidence({tradeSnapshotWorkerLastResult:{phase:'DATE_REBUILD',status:'RUNNING'}});
 assert.equal(result.lastPhase,'DATE_REBUILD');assert.equal(result.processApiExecutionVerified,false);
});
test('unrecognized stage and empty checkpoint reveal no unvalidated text',()=>{
 for(const value of ['private-data','',null,{}])assert.equal(describeWorkerCheckpointEvidence({tradeSnapshotWorkerLastResult:{phase:value}}).lastPhase,'NOT_OBSERVED');
 assert.equal(describeWorkerCheckpointEvidence({}).lastPhase,'NOT_OBSERVED');
});

test('advanced cursor and deferred dates are separate from saved snapshot integrity',()=>{
 const r=describeTradeSnapshotQueue({pendingTradeSnapshotRebuildFrom:'2026-02-03',tradeSnapshotDeferredCount:1,tradeSnapshotDeferredOldestDate:'2026-02-02'});
 assert.equal(r.disposition,'CURSOR_AND_DEFERRED');assert.equal(r.deferredOldest,'2026-02-02');
 assert.equal(r.snapshotIntegrityVerified,false);
});
test('zero or absent queue is not evidence of completed repair',()=>{
 assert.equal(describeTradeSnapshotQueue({tradeSnapshotDeferredCount:0}).disposition,'NO_QUEUE_REPORTED');
 assert.equal(describeTradeSnapshotQueue({}).disposition,'QUEUE_UNVERIFIED');
 assert.equal(describeTradeSnapshotQueue({}).snapshotIntegrityVerified,false);
});
