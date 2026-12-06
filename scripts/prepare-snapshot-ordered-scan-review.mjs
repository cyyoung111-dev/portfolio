import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {compose,blob} from './compose-snapshot-budget-review.mjs';

export const SNAPSHOT_BUDGET_REVIEW_BLOB='6b2375c21a0770118ce883bb9b82dc0789276fbf';
export const INITIAL_SCAN_ORIGINAL_SHA='02177bdc857d034435e4cbb3efd60da9b20c2ead415094b6ddf1a5768c5228c0';
export const INITIAL_SCAN_BATCHED_SHA='66eb30fe1d9c11edc8bfaf8fa42431f57bdfda635a79105b1c9134720753bf1b';

export function scanner(source) {
  const start=source.indexOf('function _collectTradeSnapshotWorkerDates_(');
  const end=source.indexOf('\n}',start)+2;
  assert(start>=0 && end>start);
  return {start,end,text:source.slice(start,end)};
}

export function prepareSnapshotOrderedScanReview({base=prepareCloseQueueRelease().candidate}={}) {
  const budget=compose(base);
  assert.equal(blob(budget),SNAPSHOT_BUDGET_REVIEW_BLOB);
  const frontier=makeSnapshotFrontier1575(budget);
  assert.equal(blob(frontier),'b8206b80e0bcbd6ccfd867271ad3756c59b2d2dc');
  const found=scanner(frontier);
  const sha=s=>createHash('sha256').update(s).digest('hex');
  assert.equal(sha(found.text),INITIAL_SCAN_ORIGINAL_SHA);
  const batched=makeBatchScan1575(found.text);
  assert.equal(sha(batched),INITIAL_SCAN_BATCHED_SHA);
  const candidate=frontier.slice(0,found.start)+batched+frontier.slice(found.end);
  assert(candidate.includes("getId() !== '!ISOLATED_MATCHED_PREFIX_FIXTURE!'"));
  return {candidate,budget,frontier,manifest:{
    reviewOnly:true, productionDeploymentAuthorized:false, financialWrites:0,
    candidateGitBlob:blob(candidate),inputGitBlob:blob(budget)
  }};
}
function makeSnapshotFrontier1575(source) {
  function edit(old, updated) {
    if(source.split(old).length!==2)throw Error('FRONTIER_SOURCE_ANCHOR_CHANGED');
    source=source.replace(old,()=>updated);
  }
  edit('_assessTradeSnapshotWorkerDate_(ss, target, markPhase, reviewStopAt) {',
       '_assessTradeSnapshotWorkerDate_(ss, target, markPhase, reviewStopAt, scheduledDate) {');
  edit('      expected:before.expectedRows.length ? before.expectedRows : null,',
       `      // Native single-day discovery always includes an existing dated Snapshot
      // row. Only the ordered scheduled path may supply this read-backed witness.
      knownPastDate:scheduledDate === target && _normalizeDate(target) === target && target < today() &&
        ['MISMATCH','PARTIAL'].indexOf(before.status) !== -1 &&
        before.storedRows.some(function(row){return row[0] === target;}) ? target : '',
      expected:before.expectedRows.length ? before.expectedRows : null,`);
  edit('  var dates = _collectDailySnapshotDates(ss, fromDate, toDate, options);\n  if (review &&',
       `  var knownDate = !!review && fromDate === toDate && review.knownPastDate === fromDate &&
    _normalizeDate(fromDate) === fromDate && fromDate < today() && options.includeToday !== true;
  var dates = knownDate ? {} : _collectDailySnapshotDates(ss, fromDate, toDate, options);
  if (knownDate) dates[fromDate] = true;
  if (review &&`);
  edit('      var attempt = _assessTradeSnapshotWorkerDate_(ss,target,markPhase,reviewStopAt);',
       '      var attempt = _assessTradeSnapshotWorkerDate_(ss,target,markPhase,reviewStopAt,target);');
  return source;
}
function makeBatchScan1575(source) {
  function edit(old, next) {
    if (source.split(old).length !== 2) throw Error('SCAN_ANCHOR_CHANGED');
    source=source.replace(old,()=>next);
  }
  edit("identity:identity,pass:0,sheet:0,row:2,hash:'',expected:'',dates:[],settingsDates:[]",
       "identity:identity,pass:0,sheet:0,row:2,hash:'',expected:'',dates:[],settingsDates:[],chunkPlan:'NARROW_2000_V2'");
  edit('  var save = function() {',
       "  if (state.chunkPlan !== undefined && state.chunkPlan !== 'NARROW_2000_V2') throw Error('SCAN_PLAN_INVALID');\n  var save = function() {");
  edit('    var count = Math.min(500,meta[1]-state.row+1);',
       "    var narrow = width === 1 && (spec[0] === CONFIG.SHEET_PH || spec[0] === CONFIG.SHEET_SNAPSHOT);\n    var limit = narrow && state.chunkPlan === 'NARROW_2000_V2' ? 2000 : 500;\n    var count = Math.min(limit,meta[1]-state.row+1);");
  return source;
}
