import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareSnapshot9319BackupDeadlineReview} from './prepare-snapshot-9319-backup-deadline-review.mjs';
const {candidate:src}=prepareSnapshot9319BackupDeadlineReview();
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
assert.equal(blob(src),'9fad5f1fcb1e4c31468c0f35f6845c071268aa70');
const start=src.indexOf('function runPendingTradeSnapshotRebuild() {'), end=src.indexOf('\n}',start)+2;
assert(start>=0&&end>start);
let worker=src.slice(start,end);
function once(a,b){assert.equal(worker.split(a).length,2,a);worker=worker.replace(a,()=>b);}
once('        _clearTradeSnapshotDeferredDate_(next);\n        _recordPortfolioSyncSnapshotCompletion_(ss);',`        var expectedRemaining = deferred.dates.filter(function(day) { return day !== next; });
        _clearTradeSnapshotDeferredDate_(next);
        var remaining = _readTradeSnapshotDeferredState_();
        if (remaining.dates.join('|') !== expectedRemaining.join('|') ||
            remaining.cursor !== (expectedRemaining.length ? deferred.cursor : ''))
          return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,blockedDate:next,phase:'DEFERRED_QUEUE_UNVERIFIED'});
        // Re-evaluate scoped receipts; unrelated old dates remain visibly outstanding.
        _recordPortfolioSyncSnapshotCompletion_(ss);
        if (remaining.dates.length)
          return _markTradeSnapshotWorkerResult_({status:'DEFERRED_OUTSTANDING',processed:1,deferred:remaining.dates.length});`);
once('      _writeTradeSnapshotDeferredState_(deferred);',`      _writeTradeSnapshotDeferredState_(deferred);
      var roundRobin = _readTradeSnapshotDeferredState_();
      if (roundRobin.cursor !== next || roundRobin.dates.join('|') !== deferred.dates.join('|'))
        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,blockedDate:next,phase:'DEFERRED_QUEUE_UNVERIFIED'});`);
once('        _clearTradeSnapshotDeferredDate_(target);',`        var beforeClear = _readTradeSnapshotDeferredState_();
        var afterExpected = beforeClear.dates.filter(function(day) { return day !== target; });
        _clearTradeSnapshotDeferredDate_(target);
        var afterClear = _readTradeSnapshotDeferredState_();
        if (afterClear.dates.join('|') !== afterExpected.join('|') ||
            afterClear.cursor !== (afterExpected.length ? beforeClear.cursor : ''))
          return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount,blockedDate:target,phase:'DEFERRED_QUEUE_UNVERIFIED'});`);
once(`      if (!deferredCount) _recordPortfolioSyncSnapshotCompletion_(ss);
      return _markTradeSnapshotWorkerResult_({status:deferredCount?'DEFERRED_OUTSTANDING':'COMPLETED',
        processed:processed,deferred:deferredCount});`,`      var outstanding = _readTradeSnapshotDeferredState_().dates.length;
      if (!deferredCount) _recordPortfolioSyncSnapshotCompletion_(ss);
      return _markTradeSnapshotWorkerResult_({status:outstanding?'DEFERRED_OUTSTANDING':'COMPLETED',
        processed:processed,deferred:outstanding});`);
const candidate=src.slice(0,start)+worker+src.slice(end);
new vm.Script(candidate);
assert.match(worker,/ISOLATED_MATCHED_PREFIX_FIXTURE/);
export {worker};
