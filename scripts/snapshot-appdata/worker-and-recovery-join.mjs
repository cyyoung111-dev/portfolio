import vm from 'node:vm';
import fs from 'node:fs';
import {composeDirectMutators} from './source-writer-join.mjs';
function edit(s,fn,callback){
 const start=s.indexOf('\nfunction '+fn+'('),end=s.indexOf('\nfunction ',start+1);
 if(start<0||end<=start)throw Error('MISSING_'+fn);
 return s.slice(0,start)+callback(s.slice(start,end))+s.slice(end);
}
function replace(s,old,value,times=1){
 if(s.split(old).length!==times+1)throw Error('UNEXPECTED_MUTATOR_ANCHOR: '+old);
 return s.split(old).join(value);
}
const use=(name,scope)=>`_appDataSnapshotOrOriginalSheet_(ss, ${name}, "${scope}")`;
export function composeWorkerAndRecovery() {
 let s=composeDirectMutators();
 for(const fn of ['_buildSnapshotRangeReadContext','_collectDailySnapshotDates','_fundUnitsImpactEnd']){
   const name=fn==='_buildSnapshotRangeReadContext'?'name':'sheetName';
   s=edit(s,fn,x=>replace(x,'ss.getSheetByName('+name+')',use(name,fn)));
 }
 s=edit(s,'_collectTradeSnapshotWorkerDates_',x=>{
   x=replace(x,'ss.getSheetByName(spec[0])',use('spec[0]','TRADE_DISCOVERY'),2);
   x=replace(x,'ss.getSheetByName(meta[0])',use('meta[0]','TRADE_DISCOVERY'));
   return replace(x,'var identity = JSON.stringify([from,to,day,revision,shape]);',
      'var identity = JSON.stringify([from,to,day,revision,shape,_appDataSnapshotCheckpointIdentity_()]);');
 });
 for(const fn of ['runPendingTradeSnapshotRebuild','_tradeSnapshotRebuildFromSheetEdit']){
   s=edit(s,fn,x=>replace(x,'ss.getSheetByName(CONFIG.SHEET_SNAPSHOT)',use('CONFIG.SHEET_SNAPSHOT',fn)));
 }
 s=edit(s,'_reconcileFundUnitDerivedRows',x=>{
   x=replace(x,'  var configs = _readFundUnits(ss);',
    `  var appSnapshotWriter = _openAppDataSnapshotWriterForExecution_();
  if (!appSnapshotWriter || ['LEGACY','APP_DATA'].indexOf(appSnapshotWriter.mode)<0 ||
      (appSnapshotWriter.mode==='APP_DATA' && (!appSnapshotWriter.readOnlySheet || typeof appSnapshotWriter.persistBatch!=='function')))
    throw Error('FUND_SNAPSHOT_RECONCILE_UNVERIFIED');
  var configs = _readFundUnits(ss);`);
   x=replace(x,'  var snap = ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);',
    `  var snap = appSnapshotWriter.mode === 'APP_DATA' ? appSnapshotWriter.readOnlySheet : ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);`);
   return replace(x,'    snapshotBackup = snap && snap.getLastRow()',
    `    if (appSnapshotWriter.mode === 'APP_DATA') {
      _persistVerifiedFundReconcile_(appSnapshotWriter, code, originalSnapshots, reconciledSnapshots,
        _normalizeCodeRows(snapshotAppend,1));
    } else {
    snapshotBackup = snap && snap.getLastRow()`).replace(
      "      throw snapshotError;\n    }","      throw snapshotError;\n    }\n    }");
 });
 s=edit(s,'_runPendingKrxBackfillWithLease_',x=>replace(x,
  'var backup = _backupSheetBeforeWrite(ss, ss.getSheetByName(name), name);',
  'var backup = _snapshotRecoveryPrewriteBackup_(ss,name);'));
 s+='\n'+fs.readFileSync(new URL('./worker-and-recovery-join.gs.txt',import.meta.url),'utf8');
 new vm.Script(s);
 return s;
}
