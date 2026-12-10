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
   x=replace(x,'var identity = JSON.stringify([from,to,day,revision,shape]);',`var binding = _appDataSnapshotCheckpointIdentity_();
  var identity = JSON.stringify(binding===null ? [from,to,day,revision,shape] : [from,to,day,revision,shape,binding]);`);
   x=replace(x,"identity:identity,pass:0,sheet:0,row:2,hash:'',expected:'',dates:[],settingsDates:[]",
     "identity:identity,pass:0,sheet:0,row:2,hash:'',expected:'',dates:[],settingsDates:[],chunkPlan:'NARROW_2000_V2'");
   x=replace(x,'  var save = function() {',
     "  if (state.chunkPlan !== undefined && state.chunkPlan !== 'NARROW_2000_V2') throw new Error('TRADE_DATE_SCAN_PLAN_INVALID');\n  var save = function() {");
   return replace(x,'    var count = Math.min(500,meta[1]-state.row+1);',`    // Keep old resumable scans on their original hash chunk boundaries.
    // Only price and snapshot date columns can use the narrow read optimization.
    var narrow = width === 1 && (spec[0] === CONFIG.SHEET_PH || spec[0] === CONFIG.SHEET_SNAPSHOT);
    var limit = narrow && state.chunkPlan === 'NARROW_2000_V2' ? 2000 : 500;
    var count = Math.min(limit,meta[1]-state.row+1);`);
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
