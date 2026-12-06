import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotOrderedScanReview,scanner} from './prepare-snapshot-ordered-scan-review.mjs';
import {blob,BASE} from './compose-snapshot-budget-review.mjs';

export const HANDOFF_BLOB='f766af3f28373889da1ef3feb485e4fac9ae4d9c';
const REVIEW_FRONTIER='b8206b80e0bcbd6ccfd867271ad3756c59b2d2dc';

function swap(text, old, next) {
  assert.equal(text.split(old).length,2,'expected exactly one source anchor');
  return text.replace(old,()=>next);
}

export function prepareSnapshot9319QueueHandoff({base=prepareCloseQueueRelease().candidate}={}) {
  assert.equal(blob(base),BASE);
  let {frontier:source}=prepareSnapshotOrderedScanReview({base});
  assert.equal(blob(source),REVIEW_FRONTIER);
  // Only the offline builder replaces the fixture binding. Keep the same native
  // worker entry gate and ScriptLock. No deployed script or publisher imports it.
  source=swap(source,`  // This generated artifact is review-only and must not run against any real workbook.
  if (!getss() || getss().getId() !== '!ISOLATED_MATCHED_PREFIX_FIXTURE!')
    return {status:'REVIEW_ONLY',processed:0};
`,'');
  // Keep the pending date if the target cannot be read. Do not allow a lost
  // deferred-state acknowledgement to advance the main queue.
  source=swap(source,`    if (!sh || sh.getLastRow() < 2) {
      _clearPendingTradeSnapshotRebuild();
      return _markTradeSnapshotWorkerResult_({status:'NO_EXISTING_SNAPSHOT',processed:0});
    }`,`    if (!sh || sh.getLastRow() < 2)
      return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,phase:'SNAPSHOT_TARGET_UNVERIFIED'});
`.trimEnd());
  source=swap(source,`        _deferTradeSnapshotDate_(target);
        deferredCount++;`,`        _deferTradeSnapshotDate_(target);
        if (_readTradeSnapshotDeferredState_().dates.indexOf(target) < 0)
          return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount,blockedDate:target});
        deferredCount++;`);
  source=swap(source,`      _clearPendingTradeSnapshotRebuild();
      if (!deferredCount) _recordPortfolioSyncSnapshotCompletion_(ss);`,`      _clearPendingTradeSnapshotRebuild();
      if (_readPendingTradeSnapshotRebuild())
        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount});
      if (!deferredCount) _recordPortfolioSyncSnapshotCompletion_(ss);`);
  // Keep 9.319's saved 500-row digest encoding. A wider physical read only
  // prefetches within this invocation and within the same pass and sheet.
  const found=scanner(source);
  let scan=swap(found.text,'  var save = function() {',`  var slab = null;
  var save = function() {`);
  scan=swap(scan,'  if ([0,1].indexOf(state.pass) < 0',`  // Nonlegacy checkpoints were never emitted by this candidate or 9.319.
  if (state.chunkPlan !== undefined) throw new Error('TRADE_DATE_SCAN_STATE_INVALID');
  if ([0,1].indexOf(state.pass) < 0`);
  scan=swap(scan,'    var rows = sh.getRange(state.row,1,count,width).getValues();',`    var rows;
    if (width === 1 && (spec[0] === CONFIG.SHEET_PH || spec[0] === CONFIG.SHEET_SNAPSHOT)) {
      if (!slab || slab.pass !== state.pass || slab.sheet !== state.sheet ||
          state.row < slab.start || state.row + count > slab.start + slab.rows.length) {
        var slabCount = Math.min(2000,meta[1]-state.row+1);
        var loaded = sh.getRange(state.row,1,slabCount,1).getValues();
        if (loaded.length !== slabCount) throw new Error('TRADE_DATE_SCAN_READ_INCOMPLETE');
        slab = {pass:state.pass,sheet:state.sheet,start:state.row,rows:loaded};
      }
      rows = slab.rows.slice(state.row-slab.start,state.row-slab.start+count);
    } else rows = sh.getRange(state.row,1,count,width).getValues();`);
  source=source.slice(0,found.start)+scan+source.slice(found.end);
  new vm.Script(source,{filename:'snapshot-9319-queue-handoff.review.gs'});
  assert.equal(blob(source),HANDOFF_BLOB,'handoff candidate bytes changed');
  return {candidate:source,manifest:Object.freeze({
    baseGitBlob:BASE,rollbackGitBlob:BASE,candidateGitBlob:blob(source),reviewOnly:true,
    deploymentAuthorized:false,activationAuthorized:false,liveCalls:0,financialWrites:0,
    checkpointFormat:'LEGACY_500_ROW_DIGEST',narrowReadMax:2000,
  })};
}
