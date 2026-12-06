import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const BASE='bb3034c4689379bb8c035fe8287e8de76fe6a829';
export function blob(s){return createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');}
export function compose(s) {
  assert.equal(blob(s),BASE,'exact approved 9.319 required');
  function edit(name, fn) {
    const start=s.indexOf('function '+name+'('), end=s.indexOf('\n}',start)+2;
    assert(start>=0&&end>start,name);
    s=s.slice(0,start)+fn(s.slice(start,end))+s.slice(end);
  }
  function pin(t,a,b,n=1){
    assert.equal(t.split(a).length-1,n,a);
    return t.split(a).join(b);
  }
  edit('_buildSnapshotRangeReadContext',t=>pin(t,'  names.forEach(function(name) {',
    '  if (options && options.snapshotBudgetReview) names = names.concat([CONFIG.SHEET_SETTINGS, CONFIG.SHEET_ETF_DIVIDENDS]);\n  names.forEach(function(name) {'));
  edit('_assessTradeSnapshotWorkerDate_', t=>{
    t=pin(t,'(ss, target, markPhase) {','(ss, target, markPhase, reviewStopAt) {');
    t=pin(t,"  phase('DATE_PRECHECK');\n  var before = _diagnoseTradeSnapshotWorkerDate_(ss,target);",`  var proofContext = null, readBefore = null, rawBefore = null;
  phase('DATE_PRECHECK');
  if (typeof reviewStopAt === 'number') {
    proofContext = _buildSnapshotRangeReadContext(ss, {snapshotBudgetReview:true});
    rawBefore = _snapshotBudgetReviewTarget_(proofContext.ss,target);
    readBefore = _snapshotBudgetReviewImage_(proofContext);
  }
  var before = proofContext ? diagnoseSnapshotIntegrity(proofContext.ss,target) : _diagnoseTradeSnapshotWorkerDate_(ss,target);`);
    t=pin(t,"  if (beforeEmpty) return {state:'VALID'};",
      "  if (beforeEmpty && !proofContext) return {state:'VALID'};");
    t=pin(t,"  phase('DATE_REBUILD');\n  var result = _rebuildDailySnapshotsLocked(target,target,{});",`  var args = {};
  if (proofContext) {
    var reject = {state:'RETRY_LATER'};
    var canSpend = function(ms){ return reviewStopAt - Date.now() >= ms; };
    var verify = function(){
      phase('DATE_SOURCE_REVALIDATE');
      try {
        var after = _buildSnapshotRangeReadContext(ss, {historyOnly:true,snapshotBudgetReview:true});
        return readBefore === _snapshotBudgetReviewImage_(after)
          && rawBefore === _snapshotBudgetReviewTarget_(ss,target);
      } catch (ignore) { return false; }
    };
    var certain = before.status === 'VALID' && !before.sourceDataErrors.length && !before.duplicateKeys.length &&
      before.expectedRows.length > 0 && before.expectedRows.length === before.storedRows.length &&
      _snapshotRowsSignature(before.expectedRows) === _snapshotRowsSignature(before.storedRows) &&
      !_snapshotRewritePlan(proofContext.ss,target,before.expectedRows).needsRewrite;
    if (certain || (beforeEmpty && !before.sourceDataErrors.length)) {
      if (!canSpend(55000) || !verify() || !canSpend(10000)) return reject;
      phase('DATE_EXACT_MATCH');
      return {state:'VALID'};
    }
    // Unknown or suspicious sources never gain write permission from reuse.
    if (before.sourceDataErrors.length || (before.priceIntegrity || []).some(function(row){
      return ['VALID','MANUAL_PROTECTED'].indexOf(row.status) < 0;
    })) return {state:'DEFERRED',reason:'REVIEW_SOURCE_UNVERIFIED'};
    if (!canSpend(160000)) return reject;
    args._snapshotBudgetReview = {
      expected:before.expectedRows.length ? before.expectedRows : null,
      backup:function(){
        phase('DATE_BACKUP_BUDGET');
        if (!canSpend(140000)) throw new Error('SNAPSHOT_REVIEW_BUDGET');
      },
      write:function(){
        if (!canSpend(125000)) throw new Error('SNAPSHOT_REVIEW_BUDGET');
        if (!verify()) throw new Error('SNAPSHOT_REVIEW_SOURCE_CHANGED');
        if (!canSpend(85000)) throw new Error('SNAPSHOT_REVIEW_BUDGET');
        phase('DATE_WRITE_GUARDED');
      }
    };
  }
  phase('DATE_REBUILD');
  var result = _rebuildDailySnapshotsLocked(target,target,args);
  if (result && result.reviewRetry) return {state:'RETRY_LATER'};
  if (proofContext && reviewStopAt - Date.now() < 55000) return {state:'RETRY_LATER'};`);
    return t;
  });
  edit('_rebuildDailySnapshotsLocked',t=>{
    t=pin(t,'  var dates = _collectDailySnapshotDates(ss, fromDate, toDate, options);',`  var review = options._snapshotBudgetReview;
  var dates = _collectDailySnapshotDates(ss, fromDate, toDate, options);
  if (review && (fromDate !== toDate || Object.keys(dates).length !== 1 || !dates[fromDate]))
    return {ok:false,reviewRetry:true};`);
    t=pin(t,'      var rows = _buildSnapshotRowsFromTradeAndPriceHistory(ss, date, true);',`      var rows = review && review.expected
        ? review.expected.map(function(row){return row.slice();})
        : _buildSnapshotRowsFromTradeAndPriceHistory(ss, date, true);`);
    t=pin(t,'writeSnapshotRows(ss, date, [], true, null, rebuildFundConfigs, true);','writeSnapshotRows(ss, date, [], true, null, rebuildFundConfigs, true, undefined, review);');
    for (const value of ['rewritePlan.raw','rows']) {
      t=pin(t,'writeSnapshotRows(ss, date, '+value+', true, null, rebuildFundConfigs);','writeSnapshotRows(ss, date, '+value+', true, null, rebuildFundConfigs, undefined, undefined, review);');
    }
    t=pin(t," : _settleSnapshotBackupOperation(ss, rebuildOperationId, true);",
      " : (review ? [] : _settleSnapshotBackupOperation(ss, rebuildOperationId, true));");
    t=pin(t,'rebuilt: rebuilt, unchanged:',`reviewRetry:!!review && errors.some(function(item) {
      return /^SNAPSHOT_REVIEW_(BUDGET|SOURCE_CHANGED|TARGET_UNVERIFIED|BACKUP_UNVERIFIED)$/.test(item.message);
    }), rebuilt: rebuilt, unchanged:`);
    return t;
  });
  edit('writeSnapshotRows',t=>{
    t=pin(t,'allowEmptyOverwrite, onlyCode) {','allowEmptyOverwrite, onlyCode, review) {');
    // Fail closed on unusual target shape for this candidate. Normal callers are untouched.
    t=pin(t,'    if (!sh) {',`    if (review && (!sh || sh.getLastRow() <= 1))
      throw new Error('SNAPSHOT_REVIEW_TARGET_UNVERIFIED');
    if (!sh) {`);
    t=pin(t,"      snapshotWriteTimingStartedAt = Date.now();","      if (review) review.backup();\n      snapshotWriteTimingStartedAt = Date.now();");
    t=pin(t,'        _writeSnapshotDateScoped_(ss, sh, normDate, existing, mergedDate, colSize);','        if (review) review.write();\n        _writeSnapshotDateScoped_(ss, sh, normDate, existing, mergedDate, colSize);');
    t=pin(t,"      snapshotWriteTimingMark('date_write_start');",`      if (review) {
        if (!snapshotBackupRecord || !snapshotBackupRecord.sourceSignature ||
            snapshotBackupRecord.sourceSignature !== snapshotBackupRecord.signature ||
            snapshotBackupRecord.copySignatureDrift !== false) throw new Error('SNAPSHOT_REVIEW_BACKUP_UNVERIFIED');
        review.write();
      }
      snapshotWriteTimingMark('date_write_start');`);
    return t;
  });
  edit('runPendingTradeSnapshotRebuild',t=>{
    t=pin(t,'  var lock = LockService.getScriptLock();',`  // This generated artifact is review-only and must not run against any real workbook.
  if (!getss() || getss().getId() !== '!ISOLATED_MATCHED_PREFIX_FIXTURE!')
    return {status:'REVIEW_ONLY',processed:0};
  var reviewStopAt = startedMs + 350000;
  var lock = LockService.getScriptLock();`);
    t=pin(t,'      var retry = _assessTradeSnapshotWorkerDate_(ss,next,markPhase);',`      var retry = _assessTradeSnapshotWorkerDate_(ss,next,markPhase,reviewStopAt);
      if (retry.state === 'RETRY_LATER')
        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,blockedDate:next});`);
    t=pin(t,'      var attempt = _assessTradeSnapshotWorkerDate_(ss,target,markPhase);',`      var attempt = _assessTradeSnapshotWorkerDate_(ss,target,markPhase,reviewStopAt);
      if (attempt.state === 'RETRY_LATER')
        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount,blockedDate:target});`);
    t=pin(t,"        JSON.stringify({from:following,updatedAt:new Date().toISOString()}));",
      `        JSON.stringify({from:following,updatedAt:new Date().toISOString()}));
      var persisted = _readPendingTradeSnapshotRebuild();
      if (!persisted || persisted.from !== following)
        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,deferred:deferredCount,blockedDate:target});`);
    return t;
  });
  s+=`
function _snapshotBudgetReviewImage_(context) {
  var values = context.valuesByName;
  // Full exact cell image, not timestamps, dimensions or a mutable revision counter.
  // Exclude Snapshot; its target rows are separately compared and its mutation CAS is retained.
  var names=[CONFIG.SHEET_TRADES,CONFIG.SHEET_HOLD,CONFIG.SHEET_PH,CONFIG.SHEET_CODES,
    FUND_NAV_SHEET,FUND_UNITS_SHEET,'환율이력',CONFIG.SHEET_SETTINGS,CONFIG.SHEET_ETF_DIVIDENDS];
  return JSON.stringify(names.map(function(name) {
    if (!Object.prototype.hasOwnProperty.call(values,name)) throw new Error('SNAPSHOT_REVIEW_SOURCE_CHANGED');
    return _snapshotBudgetReviewTyped_(values[name]);
  }));
}
function _snapshotBudgetReviewTarget_(ss,date) {
  var sh=ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);
  if (!sh) throw new Error('SNAPSHOT_REVIEW_TARGET_UNVERIFIED');
  // Preserve order, raw types and multiplicity, including duplicate rows.
  return JSON.stringify(_snapshotBudgetReviewTyped_(_snapshotDateValues_(sh,date)));
}
function _snapshotBudgetReviewTyped_(rows) {
  return rows.map(function(row){return row.map(function(v){
    if (v instanceof Date && isFinite(v.getTime())) return ['date',v.getTime()];
    if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && isFinite(v))) return [typeof v,v];
    throw new Error('SNAPSHOT_REVIEW_SOURCE_CHANGED');
  });});
}
`;
  return s;
}
