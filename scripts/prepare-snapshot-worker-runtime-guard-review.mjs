// Offline-only successor review. No release selector or published GAS is modified.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareSnapshotPendingReview} from './prepare-snapshot-worker-pending-review.mjs';

const workerGuard = `var _snapshotRuntimeReviewEntryMs = 0;\n\nfunction _makeSnapshotWorkerRuntimeGuard_(startedMs, priorResult) {
  var props = PropertiesService.getScriptProperties();
  var key = 'trade_snapshot_worker_verified_write_review_v1';
  var last = Number(startedMs) + 360000;
  return {
    canStartWrite:function() { return Date.now() < last - 120000; },
    canStartPostcheck:function() { return Date.now() < last - 90000; },
    overBudget:function(date, firstDate) {
      return firstDate && priorResult && priorResult.blockedDate === date
        && ['WRITE_BUDGET','WRITE_BUDGET_REPEATED'].indexOf(priorResult.pendingReason) >= 0
        ? 'WRITE_BUDGET_REPEATED' : 'WRITE_BUDGET';
    },
    load:function() {
      try { return JSON.parse(props.getProperty(key) || 'null'); }
      catch (e) { return null; }
    },
    remember:function(date,digest) {
      var value = JSON.stringify({date:date,digest:digest});
      props.setProperty(key,value);
      if (props.getProperty(key) !== value) throw new Error('SNAPSHOT_WORKER_READBACK_MARKER_UNVERIFIED');
    },
    consume:function(date) {
      var current = this.load();
      if (current && current.date === date) props.deleteProperty(key);
    }
  };
}

function _snapshotWorkerVerifiedDigest_(date, rows) {
  if (!Array.isArray(rows) || !rows.length) return '';
  var keys = {}, signatures = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!Array.isArray(r) || r.length < 11 || _normalizeDate(r[0]) !== date
        || !String(r[10] || '').trim() || /^MANUAL/i.test(String(r[10]).trim())
        || r.slice(3,10).some(function(x){return x === '' || x === null || !isFinite(Number(x));})) return '';
    var k = _snapshotIntegrityKey(r);
    if (!k || Object.prototype.hasOwnProperty.call(keys,k)) return '';
    keys[k] = true;
    signatures.push(_snapshotComparableSignature(r));
  }
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, signatures.sort().join('\\n'), Utilities.Charset.UTF_8)
    .map(function(n){return ('0'+((n+256)%256).toString(16)).slice(-2);}).join('');
}

function _snapshotWorkerReplayVerified_(date, proof, marker) {
  if (!marker || marker.date !== date || !/^[a-f0-9]{64}$/.test(marker.digest)
      || !proof || proof.date !== date || proof.status !== 'VALID'
      || !Array.isArray(proof.duplicateKeys) || proof.duplicateKeys.length
      || !Array.isArray(proof.conflictKeys) || proof.conflictKeys.length
      || !Array.isArray(proof.sourceDataErrors) || proof.sourceDataErrors.length
      || !Array.isArray(proof.expectedRows) || !Array.isArray(proof.storedRows)
      || proof.expectedRows.length !== proof.expectedRowCount
      || proof.storedRows.length !== proof.storedRowCount
      || proof.expectedRowCount !== proof.storedRowCount) return false;
  return _snapshotWorkerVerifiedDigest_(date, proof.expectedRows) === marker.digest
    && _snapshotWorkerVerifiedDigest_(date, proof.storedRows) === marker.digest;
}

// Accept a no-op only for the currently queued past date whose full stored
// data agrees with fresh calculation and has positive date-scoped provenance.
// This is consistency with the frozen stored official-source inputs, not a
// fresh remote request or a replacement for independent source checks.
function _snapshotWorkerFreshNoopProof_(date, proof) {
  if (!proof || !Array.isArray(proof.expectedRows) ||
      !Array.isArray(proof.priceIntegrity) || !Array.isArray(proof.fundNavStates) ||
      !Array.isArray(proof.foreignFxStates) || proof.foreignFxStates.length) return false;
  var fields = ['missingCodes','unexpectedCodes','qtyMismatches','costAmtMismatches',
    'evalUnitMismatches','evalAmtMismatches','sourceMismatches'];
  if (fields.some(function(key){return !Array.isArray(proof[key]) || proof[key].length > 0;})) return false;
  var digest = _snapshotWorkerVerifiedDigest_(date,proof.expectedRows);
  if (!digest || !_snapshotWorkerReplayVerified_(date,proof,{date:date,digest:digest})) return false;
  var prices = Object.create(null), funds = Object.create(null), seenFunds = 0;
  for (var i = 0; i < proof.priceIntegrity.length; i++) {
    var p = proof.priceIntegrity[i];
    if (!p || !p.code || prices[p.code]) return false;
    prices[p.code] = p;
  }
  for (var j = 0; j < proof.fundNavStates.length; j++) {
    var n = proof.fundNavStates[j];
    if (!n || !n.code || funds[n.code]) return false;
    funds[n.code] = n;
  }
  var all = proof.expectedRows.every(function(row) {
    var code = _snapshotIntegrityKey(row), label = String(row[10]).trim().toUpperCase(), price = prices[code];
    if (!code || Number(row[3]) <= 0 || Number(row[6]) <= 0) return false;
    if (/^F[0-9]{5}$/.test(code)) {
      var fund = funds[code];
      seenFunds++;
      return label === 'FUND_NAV' && fund && fund.source === 'FUND_NAV'
        && fund.temporary === false && fund.sourceDate === date && fund.valueDate === date;
    }
    var qty = Number(row[3]), inputPrice = price && Number(price.storedPrice);
    var expectedAmount = Math.round(Math.round(inputPrice) * qty);
    return /^[0-9A-Z]{6}$/.test(code) && price && price.status === 'VALID'
      && price.date === date && price.sourceDate === date && price.currency === 'KRW'
      && /^(KRX|KRX_OTP|KRX_CONFIRMED_CLOSE)$/.test(label)
      && String(price.source || '').trim().toUpperCase() === label
      && inputPrice > 0 && Number.isSafeInteger(expectedAmount)
      && expectedAmount === Number(row[7])
      && Number((expectedAmount / qty).toFixed(2)) === Number(row[6]);
  });
  return all && seenFunds === proof.fundNavStates.length;
}

`;
function once(s,a,b) {
  assert.equal(s.split(a).length,2,'Snapshot runtime review anchor drift: '+a.slice(0,130));
  return s.replace(a,()=>b);
}
export function prepareSnapshotRuntimeGuardReview(options) {
  const previous = prepareSnapshotPendingReview(options);
  let gas = previous.candidate;
  const replace = (a,b) => {gas=once(gas,a,b);};
  for (const key of ['_assessTradeSnapshotWorkerDate_','_rebuildDailySnapshotsLocked','writeSnapshotRows'])
    assert.match(gas,new RegExp('^function '+key+'\\(','m'));
  const sliceEdit = (name, edit) => {
    const body=gas.match(new RegExp('^function '+name+'\\([^]*?^\\}','m'))?.[0];
    assert.ok(body,name); replace(body,edit(body));
  };
  replace('function _assessTradeSnapshotWorkerDate_(ss, target, markPhase) {',workerGuard+
    'function _assessTradeSnapshotWorkerDate_(ss, target, markPhase, budget, firstDate, allowFreshNoop) {');
  sliceEdit('_assessTradeSnapshotWorkerDate_',s => {
    s=once(s,"  var before = _diagnoseTradeSnapshotWorkerDate_(ss,target);",`  var sourceRevision = null;
  if (allowFreshNoop && target < today()
      && LockService.getScriptLock().hasLock() && !_tradeLedgerWriteUnverified_()) {
    try { sourceRevision = _peekSnapshotIntegritySourceRevisionReadonly_(); }
    catch (ignored) {}
  }
  var before = _diagnoseTradeSnapshotWorkerDate_(ss,target);`);
    return once(s,
    "  phase('DATE_REBUILD');\n  var result = _rebuildDailySnapshotsLocked(target,target,{});",
    `  if (budget && _snapshotWorkerReplayVerified_(target,before,budget.load())) return {state:'VALID'};
  if (sourceRevision !== null && _snapshotWorkerFreshNoopProof_(target,before)) {
    var stillSame = false;
    try {
      var current = _readPendingTradeSnapshotRebuild();
      var baseline = PropertiesService.getScriptProperties().getProperty(TRADE_LEDGER_FINGERPRINT_KEY);
      stillSame = !!(current && current.from === target && /^[a-f0-9]{64}$/.test(baseline || '')
        && LockService.getScriptLock().hasLock() && !_tradeLedgerWriteUnverified_()
        && _tradeLedgerContentFingerprint_(ss) === baseline
        && _peekSnapshotIntegritySourceRevisionReadonly_() === sourceRevision);
    } catch (ignored) {}
    if (!stillSame) return {state:'PENDING',reason:'SOURCE_RECHECK'};
    return {state:'VALID',noRewrite:true};
  }
  if (budget && !budget.canStartWrite()) return {state:'PENDING',reason:budget.overBudget(target,firstDate)};
  phase('DATE_REBUILD');
  var guard = budget ? {canStart:budget.canStartWrite,writtenDigest:''} : null;
  var result = _rebuildDailySnapshotsLocked(target,target,guard ? {snapshotWorkerGuard:guard} : {});
  if (result && result.workerBudgetPending)
    return {state:'PENDING',reason:budget.overBudget(target,firstDate)};
  if (guard && result && result.rebuilt === 1 && !result.skipped && !result.errors.length && guard.writtenDigest)
    budget.remember(target,guard.writtenDigest);
  if (budget && result && !result.skipped && !result.errors.length && !budget.canStartPostcheck())
    return {state:'PENDING',reason:'POSTWRITE_PROOF_PENDING'};`);
  });
  replace("['DISCOVERY_BUDGET','NEXT_DATE_BUDGET','BATCH_LIMIT'].indexOf(result.pendingReason)",
    "['DISCOVERY_BUDGET','NEXT_DATE_BUDGET','BATCH_LIMIT','WRITE_BUDGET','WRITE_BUDGET_REPEATED','POSTWRITE_PROOF_PENDING','SOURCE_RECHECK'].indexOf(result.pendingReason)");
  sliceEdit('runPendingTradeSnapshotRebuild',s => {
    s=once(s,'  var startedMs = Date.now(), deadline = startedMs + 240000;',
      '  var startedMs = _snapshotRuntimeReviewEntryMs || Date.now(), deadline = startedMs + 240000;');
    s=once(s,"  if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('runPendingTradeSnapshotRebuild', runPendingTradeSnapshotRebuild, this, arguments);", `  if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) {
    _snapshotRuntimeReviewEntryMs = Date.now();
    try { return _issue507GateInvoke_('runPendingTradeSnapshotRebuild',runPendingTradeSnapshotRebuild,this,arguments); }
    finally { _snapshotRuntimeReviewEntryMs = 0; }
  }`);
    s=once(s,"    markPhase('ENTRY');",`    var priorResult = null;
    try { priorResult = JSON.parse(PropertiesService.getScriptProperties().getProperty(TRADE_SNAPSHOT_WORKER_LAST_KEY) || 'null'); }
    catch (ignored) {}
    var budget = _makeSnapshotWorkerRuntimeGuard_(startedMs, priorResult);
    markPhase('ENTRY');`);
    s=once(s,'      var retry = _assessTradeSnapshotWorkerDate_(ss,next,markPhase);',`      var retry = _assessTradeSnapshotWorkerDate_(ss,next,markPhase,budget,true);
      if (retry.state === 'PENDING') return _markTradeSnapshotWorkerResult_({status:'PENDING',
        processed:0,blockedDate:next,deferred:1,pendingReason:retry.reason});`);
    s=once(s,'        _clearTradeSnapshotDeferredDate_(next);','        _clearTradeSnapshotDeferredDate_(next);\n        budget.consume(next);');
    s=once(s,'    var discovery = _collectTradeSnapshotWorkerDates_(ss,pending.from,last,startedMs + 120000);',`    // Retry just the previously discovered frontier if it is still exactly the
    // same pending start and the current ledger fingerprint did not change.
    // Never declare the remainder finished from a one-date discovery bypass.
    var retryFrontierOnly = !!(priorResult && priorResult.status === 'PENDING'
      && ['WRITE_BUDGET','WRITE_BUDGET_REPEATED'].indexOf(priorResult.pendingReason) >= 0
      && priorResult.blockedDate === pending.from && pending.from === _normalizeDate(pending.from)
      && pending.from <= last && pending.from < today() && fingerprint.state === 'UNCHANGED');
    var discovery = retryFrontierOnly ? {dates:(function(){var out={};out[pending.from]=true;return out;})(),complete:true}
      : _collectTradeSnapshotWorkerDates_(ss,pending.from,last,startedMs + 120000);`);
    s=once(s,'    if (!ordered.length || ordered.length <= batch.length) {','    if (!retryFrontierOnly && (!ordered.length || ordered.length <= batch.length)) {');
    s=once(s,'      var attempt = _assessTradeSnapshotWorkerDate_(ss,target,markPhase);',`      var attempt = _assessTradeSnapshotWorkerDate_(ss,target,markPhase,budget,i===0,
        fingerprint.state === 'UNCHANGED' && i === 0 && target === pending.from);
      if (attempt.state === 'PENDING') return _markTradeSnapshotWorkerResult_({status:'PENDING',
        processed:processed,blockedDate:target,deferred:deferredCount,pendingReason:attempt.reason});`);
    s=once(s,'        JSON.stringify({from:following,updatedAt:new Date().toISOString()}));',
      "        JSON.stringify({from:following,updatedAt:new Date().toISOString()}));\n      if (attempt.state === 'VALID') budget.consume(target);");
    return s;
  });
  sliceEdit('_rebuildDailySnapshotsLocked',s => {
    s=once(s,'  var dates = _collectDailySnapshotDates(ss, fromDate, toDate, options);',`  var guard = options.snapshotWorkerGuard || null;
  if (guard && (fromStr !== toStr || fromStr !== fromDate || fromDate >= today() || typeof guard.canStart !== 'function'))
    throw new Error('SNAPSHOT_WORKER_SCOPED_DATE_REQUIRED');
  // Worker already discovered this past date, under the same lock. The generic
  // multi-date API retains its original independent discovery behavior.
  var dates = guard ? (function(){var out={};out[fromDate]=true;return out;})()
    : _collectDailySnapshotDates(ss, fromDate, toDate, options);
  var workerBudgetPending = false;`);
    for(const args of ['[], true, null, rebuildFundConfigs, true','rewritePlan.raw, true, null, rebuildFundConfigs','rows, true, null, rebuildFundConfigs'])
      s=once(s,'writeSnapshotRows(ss, date, '+args+');',
        'writeSnapshotRows(ss, date, '+args+(args.endsWith('true')?', null, guard':', false, null, guard')+');');
    s=once(s,'    } catch (error) {\n      // 원자료',`    } catch (error) {
      if (guard && error === guard.budgetSignal && guard.budgetSignal) {
        workerBudgetPending = true;
        return;
      }
      // 원자료`);
    s=once(s,'  var backupCleanup = errors.length',
      "  if (workerBudgetPending) return {workerBudgetPending:true};\n  var backupCleanup = errors.length");
    s=once(s,'    rebuilt: rebuilt, unchanged:', '    rebuilt: rebuilt, unchanged:');
    return s;
  });
  sliceEdit('writeSnapshotRows',s => {
    s=once(s,'allowEmptyOverwrite, onlyCode) {','allowEmptyOverwrite, onlyCode, snapshotWorkerGuard) {');
    s=once(s,'  var snapshotBackupRecord = null;',`  var snapshotBackupRecord = null;
  var workerWriteBudget = function() {
    if (!snapshotWorkerGuard || snapshotWorkerGuard.canStart()) return;
    snapshotWorkerGuard.budgetSignal = new Error('SNAPSHOT_WORKER_WRITE_WINDOW');
    throw snapshotWorkerGuard.budgetSignal;
  };
  var rememberScopedReadback = function(date,rows) {
    if (snapshotWorkerGuard) snapshotWorkerGuard.writtenDigest = _snapshotWorkerVerifiedDigest_(date,rows);
  };`);
    s=once(s,'      sh = ss.insertSheet(CONFIG.SHEET_SNAPSHOT);','      workerWriteBudget();\n      sh = ss.insertSheet(CONFIG.SHEET_SNAPSHOT);');
    s=once(s,'      snapshotWriteTimingStartedAt = Date.now();','      workerWriteBudget();\n      snapshotWriteTimingStartedAt = Date.now();');
    s=once(s,"        Logger.log('[ISSUE860_FRESH_DATE_APPEND]", "        rememberScopedReadback(normDate,mergedDate);\n        Logger.log('[ISSUE860_FRESH_DATE_APPEND]");
    s=once(s,"      snapshotWriteTimingMark('cleanup_done');","      snapshotWriteTimingMark('cleanup_done');\n      rememberScopedReadback(normDate,mergedDate);");
    s=once(s,'      if (newRows.length > 0) { _setCodeColumnText(sh, 2);',
      '      if (newRows.length > 0) { workerWriteBudget(); _setCodeColumnText(sh, 2);');
    s=once(s,"  } catch(err) {\n    snapshotWriteTimingMark('error');",`  } catch(err) {
    if (snapshotWorkerGuard && err === snapshotWorkerGuard.budgetSignal) throw err;
    snapshotWriteTimingMark('error');`);
    return s;
  });
  const reasons = "'DISCOVERY_BUDGET','NEXT_DATE_BUDGET','BATCH_LIMIT'";
  const added = reasons+",'WRITE_BUDGET','WRITE_BUDGET_REPEATED','POSTWRITE_PROOF_PENDING','SOURCE_RECHECK'";
  const reader = once(previous.reader,reasons,added), health = once(previous.health,reasons,added);
  new vm.Script(gas,{filename:'snapshot-runtime.offline-review.gs'});
  const reviewBlob=gitBlob(gas);
  assert.notEqual(reviewBlob,previous.manifest.baselineBlob);
  return {candidate:gas,reader,health,manifest:Object.freeze({...previous.manifest,reviewBlob})};
}
