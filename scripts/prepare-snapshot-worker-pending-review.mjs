// Offline-only review of the trade Snapshot worker and its read-only observers.
// Does not change any deployable source, release policy, trigger, or workflow.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {CANDIDATE_BLOB, prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';

const workerEdits = [
  ["      phase:result.status === 'RUNNING' ? (result.phase || 'ENTRY') : '',\n      runStartedAt:result.runStartedAt || '' }));\n", "      phase:result.status === 'RUNNING' ? (result.phase || 'ENTRY') : '',\n      pendingReason:result.status==='PENDING' && ['DISCOVERY_BUDGET','NEXT_DATE_BUDGET','BATCH_LIMIT'].indexOf(result.pendingReason)>=0 ? result.pendingReason : '',\n      runStartedAt:result.runStartedAt || '' }));\n"],
  ["  phase('DATE_PRECHECK_COMPLETE');\n  var deferrable = function(proof) {\n", "  phase('DATE_PRECHECK_COMPLETE');\n  // Reuse the tri-state holdings read only within one verification pass.\n  var holdingsRead = false, holdingsEvidence;\n  var readHoldings = function() {\n    if (!holdingsRead) { holdingsEvidence = _hasSnapshotHoldingsAtDate(ss,target); holdingsRead = true; }\n    return holdingsEvidence;\n  };\n  var deferrable = function(proof) {\n"],
  ["      && (proof.status === 'PARTIAL' || proof.status === 'NO_SNAPSHOT')\n      && _hasSnapshotHoldingsAtDate(ss,target) === true;\n  };\n", "      && (proof.status === 'PARTIAL' || proof.status === 'NO_SNAPSHOT')\n      && readHoldings() === true;\n  };\n"],
  ["  var beforeEmpty = before.status === 'NO_SNAPSHOT' && before.expectedRowCount === 0\n    && before.storedRowCount === 0 && _hasSnapshotHoldingsAtDate(ss,target) === false;\n  if (beforeEmpty) return {state:'VALID'};\n", "  var beforeEmpty = before.status === 'NO_SNAPSHOT' && before.expectedRowCount === 0\n    && before.storedRowCount === 0 && readHoldings() === false;\n  if (beforeEmpty) return {state:'VALID'};\n"],
  ["  var result = _rebuildDailySnapshotsLocked(target,target,{});\n  phase('DATE_REBUILD_COMPLETE');\n", "  var result = _rebuildDailySnapshotsLocked(target,target,{});\n  holdingsRead = false; // Never reuse pre-write evidence on a post-write check.\n  phase('DATE_REBUILD_COMPLETE');\n"],
  ["  var verifiedEmpty = proof.status === 'NO_SNAPSHOT' && proof.expectedRowCount === 0\n    && proof.storedRowCount === 0 && _hasSnapshotHoldingsAtDate(ss,target) === false;\n  if ((proof.status === 'VALID' || verifiedEmpty) && !proof.duplicateKeys.length && !proof.sourceDataErrors.length)\n", "  var verifiedEmpty = proof.status === 'NO_SNAPSHOT' && proof.expectedRowCount === 0\n    && proof.storedRowCount === 0 && readHoldings() === false;\n  if ((proof.status === 'VALID' || verifiedEmpty) && !proof.duplicateKeys.length && !proof.sourceDataErrors.length)\n"],
  ["    var discovery = _collectTradeSnapshotWorkerDates_(ss,pending.from,last,startedMs + 120000);\n    if (!discovery.complete) return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0});\n    var dates = discovery.dates;\n", "    var discovery = _collectTradeSnapshotWorkerDates_(ss,pending.from,last,startedMs + 120000);\n    if (!discovery.complete) return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,pendingReason:'DISCOVERY_BUDGET'});\n    var dates = discovery.dates;\n"],
  ["      if (Date.now() >= deadline - 60000)\n        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount});\n      var target = batch[i];\n", "      if (Date.now() >= deadline - 60000)\n        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount,pendingReason:'NEXT_DATE_BUDGET'});\n      var target = batch[i];\n"],
  ["    }\n    return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount});\n  } catch(error) {\n", "    }\n    return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,deferred:deferredCount,pendingReason:'BATCH_LIMIT'});\n  } catch(error) {\n"]
];

const readerEdits = [
  ["  'DEFERRED_OUTSTANDING','COMPLETED','PENDING','ERROR']);\nconst WORKER_SOURCES=new Set(['','UNCHANGED','BASELINED','CHANGED','UNSTABLE']);\n", "  'DEFERRED_OUTSTANDING','COMPLETED','PENDING','ERROR']);\nexport const WORKER_PENDING_REASONS=new Set(['','DISCOVERY_BUDGET','NEXT_DATE_BUDGET','BATCH_LIMIT']);\nconst WORKER_SOURCES=new Set(['','UNCHANGED','BASELINED','CHANGED','UNSTABLE']);\n"],
  ["    || !WORKER_PHASES.has(raw.phase||'')\n    || (raw.runStartedAt && (typeof raw.runStartedAt!=='string'\n", "    || !WORKER_PHASES.has(raw.phase||'')\n    || (raw.pendingReason !== undefined && (typeof raw.pendingReason!=='string'||!WORKER_PENDING_REASONS.has(raw.pendingReason)||(raw.pendingReason!==''&&raw.status!=='PENDING')))\n    || (raw.runStartedAt && (typeof raw.runStartedAt!=='string'\n"],
  ["  return {status:raw.status,at:raw.at,processed:raw.processed,\n    deferred:raw.deferred,blockedDate,sourceCheck:raw.sourceCheck||'',\n", "  return {status:raw.status,at:raw.at,processed:raw.processed,\n    ...(raw.pendingReason ? {pendingReason:raw.pendingReason} : {}),\n    deferred:raw.deferred,blockedDate,sourceCheck:raw.sourceCheck||'',\n"]
];

const healthEdits = [
  ["    processApiExecutionVerified:false,snapshotIntegrityVerified:false,\n    checkpointStatus,checkpointAge,runtimeAssessment,triggerVisibility,\n    lastPhase:SNAPSHOT_PUBLIC_WORKER_PHASES.has(last?.phase)?last.phase:'NOT_OBSERVED'};\n}\n", "    processApiExecutionVerified:false,snapshotIntegrityVerified:false,\n    checkpointStatus,checkpointAge,runtimeAssessment,triggerVisibility,\n    lastPhase:SNAPSHOT_PUBLIC_WORKER_PHASES.has(last?.phase)?last.phase:'NOT_OBSERVED',\n    ...(last?.status==='PENDING'&&['DISCOVERY_BUDGET','NEXT_DATE_BUDGET','BATCH_LIMIT'].includes(last.pendingReason)\n      ? {pendingReason:last.pendingReason} : {})};\n}\n"]
];

function applyExact(source, edits, label) {
  for (const [from, to] of edits) {
    assert.equal(source.split(from).length, 2, `${label}: review anchor missing or ambiguous`);
    source = source.replace(from, () => to);
  }
  return source;
}

export function prepareSnapshotPendingReview({
  baseline = prepareTradeSnapshotRelease().candidate,
  readerBaseline = readFileSync(new URL('./diagnose-backfill-status.mjs', import.meta.url), 'utf8'),
  healthBaseline = readFileSync(new URL('./assess-krx-overnight-health.mjs', import.meta.url), 'utf8'),
} = {}) {
  assert.equal(gitBlob(baseline), CANDIDATE_BLOB, 'exact 9.320 candidate prerequisite');
  assert.match(baseline, /tradeSnapshotWorkerLastResult:\s*tradeSnapshotWorkerLastResult/);
  const candidate = applyExact(baseline, workerEdits, 'GAS');
  const reader = applyExact(readerBaseline, readerEdits, 'read-only worker status');
  const health = applyExact(healthBaseline, healthEdits, 'overnight assessment');
  const reviewBlob = gitBlob(candidate);
  assert.notEqual(reviewBlob, CANDIDATE_BLOB, 'review must not match approved release');
  new vm.Script(candidate, {filename:'snapshot-pending.offline-review.gs'});
  return {candidate, reader, health, manifest:Object.freeze({
    reviewOnly:true, deploymentAuthorized:false, liveCalls:0, financialWrites:0,
    baselineBlob:CANDIDATE_BLOB, reviewBlob,
  })};
}
