import vm from 'node:vm';
import fs from 'node:fs';
import {composeWorkerAndRecovery} from './worker-and-recovery-join.mjs';
const edit=(s,name,cb)=>{
 const a=s.indexOf('\nfunction '+name+'('),z=s.indexOf('\nfunction ',a+1);
 if(a<0||z<=a)throw Error('MAINTENANCE_SOURCE_DRIFT:'+name);
 return s.slice(0,a)+cb(s.slice(a,z))+s.slice(z);
};
const replace=(s,a,b)=>{if(s.split(a).length!==2)throw Error('MAINTENANCE_ANCHOR_DRIFT:'+a);return s.replace(a,b);};
export function composeMaintenance(){
 let s=composeWorkerAndRecovery();
 for(const name of ['_backfillExecute','_seedRecentMissingKrxSnapshotDays_']){
  s=edit(s,name,f=>replace(f,'ss.getSheetByName(CONFIG.SHEET_SNAPSHOT)',
   `_readBoundSnapshotSheetForExecution_(ss,"${name}")`));
 }
 s=edit(s,'_cleanupSnapshotDuplicatesLocked',f=>replace(f,
 '  var ss = getss(), sh = ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);',
 `  var ss = getss(), storage = _openAppDataSnapshotWriterForExecution_();
  if (storage && storage.mode === 'APP_DATA') return _cleanupVersionedSnapshot_(ss,storage);
  if (!storage || storage.mode !== 'LEGACY') throw Error('SNAPSHOT_CLEANUP_MODE_UNVERIFIED');
  var sh = ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);`));
 for(const name of ['handleRepairOct08FundSourceOnly','issue507F00001SnapshotRepair_','clearPriceAndSnapshotRows']){
  s=edit(s,name,f=>{
   let anchor=f.split('\n').find(l=>l.includes('return _issue507GateInvoke_('));
   if(!anchor) anchor=f.split('\n').find(l=>l.startsWith('function '+name+'(') && l.endsWith('{')); if(!anchor)throw Error('LEGACY_FENCE_ANCHOR_MISSING');
   return replace(f,anchor,anchor+`\n  _requireLegacySnapshotMaintenance_("${name}");`);
  });
 }
 s+='\n'+fs.readFileSync(new URL('./maintenance-join.gs.txt',import.meta.url),'utf8');
 new vm.Script(s);
 return s;
}
