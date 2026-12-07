// Offline candidate on the exact #1577 handoff. No runtime transport or publisher.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {HANDOFF_BLOB,prepareSnapshot9319QueueHandoff} from './prepare-snapshot-9319-queue-handoff.mjs';
import {BASE,blob} from './compose-snapshot-budget-review.mjs';

export function prepareSnapshot9319BackupDeadlineReview({base}={}) {
  let {candidate:source}=prepareSnapshot9319QueueHandoff({base});
  assert.equal(blob(source),HANDOFF_BLOB);
  const swap=(s,from,to)=>{
    assert.equal(s.split(from).length,2,'unexpected anchor: '+from);
    return s.replace(from,()=>to);
  };
  const edit=(name,fn)=>{
    const start=source.indexOf('function '+name+'(');
    const end=source.indexOf('\n}',start)+2;
    assert(start>=0&&end>start);
    source=source.slice(0,start)+fn(source.slice(start,end))+source.slice(end);
  };
  edit('_assessTradeSnapshotWorkerDate_',s=>{
    s=swap(s,'    args._snapshotBudgetReview = {',`    var assertBackupStart = function() {
      if (!canSpend(140000)) throw new Error('SNAPSHOT_REVIEW_BACKUP_START_BUDGET');
    };
    args._snapshotBudgetReview = {
      backupStart:assertBackupStart,`);
    return swap(s,"        if (!canSpend(140000)) throw new Error('SNAPSHOT_REVIEW_BUDGET');",
      '        assertBackupStart();');
  });
  edit('_rebuildDailySnapshotsLocked',s=>{
    s=swap(s,'  var backupCleanup = errors.length',`  // This sentinel is emitted only before the scoped writer starts/copies a
  // new backup. Do not do another registry RPC just to settle an empty
  // operation. Existing post-copy failures still use normal settlement.
  var stoppedBeforeBackup = review && errors.length === 1 &&
    errors[0].message === 'SNAPSHOT_REVIEW_BACKUP_START_BUDGET';
  var backupCleanup = stoppedBeforeBackup ? [] : errors.length`);
    return swap(s,'BUDGET|SOURCE_CHANGED|TARGET_UNVERIFIED|BACKUP_UNVERIFIED',
      'BUDGET|BACKUP_START_BUDGET|SOURCE_CHANGED|TARGET_UNVERIFIED|BACKUP_UNVERIFIED');
  });
  edit('writeSnapshotRows',s=>swap(s,
    '      snapshotBackupRecord = _backupSnapshotBeforeWrite(ss, sh, scopedFundRead === true);',
    '      snapshotBackupRecord = _backupSnapshotBeforeWrite(ss, sh, scopedFundRead === true, review && review.backupStart);'));
  edit('_backupSnapshotBeforeWrite',s=>{
    s=swap(s,'(ss, sheet, useTemplate) {','(ss, sheet, useTemplate, checkBackupStart) {');
    return swap(s,'CONFIG.SHEET_SNAPSHOT, useTemplate === true);',
      'CONFIG.SHEET_SNAPSHOT, useTemplate === true, checkBackupStart);');
  });
  edit('_backupSheetBeforeWrite',s=>{
    s=swap(s,'(ss, sheet, sourceName, useTemplate) {','(ss, sheet, sourceName, useTemplate, checkBackupStart) {');
    s=swap(s,"  sourceName = String(sourceName || sheet.getName());",`  sourceName = String(sourceName || sheet.getName());
  // Only the scheduled Snapshot review path can supply the existing guard.
  // Backup preparation can itself consume the reserve: check after slow
  // reads, directly before any backup mutation, not only at outer entry.
  var guardSnapshotBackupStart = function() {
    if (sourceName === CONFIG.SHEET_SNAPSHOT && typeof checkBackupStart === 'function') checkBackupStart();
  };`);
    s=swap(s,'  if (reusableRecord) {','  if (reusableRecord) {\n    guardSnapshotBackupStart();');
    s=swap(s,'  // stale Properties는 실제 복구본을 증명하지 못하므로 제거합니다.','  guardSnapshotBackupStart();\n  // stale Properties는 실제 복구본을 증명하지 못하므로 제거합니다.');
    s=swap(s,'    _cleanupSystemBackups(ss, sourceName, false);','    guardSnapshotBackupStart();\n    _cleanupSystemBackups(ss, sourceName, false);');
    return swap(s,"  snapshotTimingMark('backup_tab_create','START');\n  var backup =",
      "  snapshotTimingMark('backup_tab_create','START');\n  guardSnapshotBackupStart();\n  var backup =");
  });
  // Keep this new artifact non-executable against a live workbook by construction.
  edit('runPendingTradeSnapshotRebuild',s=>swap(s,
    '  var reviewStopAt = startedMs + 350000;',`  if (!getss() || getss().getId() !== '!ISOLATED_MATCHED_PREFIX_FIXTURE!')
    return {status:'REVIEW_ONLY',processed:0};
  var reviewStopAt = startedMs + 350000;`));
  new vm.Script(source,{filename:'snapshot-9319-backup-deadline.review.gs'});
  return {candidate:source,manifest:Object.freeze({parentGitBlob:HANDOFF_BLOB,
    rollbackGitBlob:BASE,candidateGitBlob:blob(source),reviewOnly:true,
    deploymentAuthorized:false,activationAuthorized:false,financialWrites:0,liveCalls:0})};
}
