import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {composeReadAndCoreWrite} from './read-route-join.mjs';
function inject(h,name,anchor,patch){
 const a=h.indexOf('function '+name+'('),b=h.indexOf('\nfunction ',a+1);
 if(a<0||b<=a)throw Error('DIRECT_MUTATOR_UNLOCATED');
 const fn=h.slice(a,b);
 if(fn.split(anchor).length!==2)throw Error('DIRECT_MUTATOR_ANCHOR_DRIFT');
 return h.slice(0,a)+fn.replace(anchor,patch+anchor)+h.slice(b);
}
export function composeDirectMutators(){
 let {source}=composeReadAndCoreWrite();
 source=inject(source,'_updateTodaySnapshotSource',
 '  var sh = ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);',
 `  var appStorage = _openAppDataSnapshotWriterForExecution_();
  if (!appStorage) throw Error('SNAPSHOT_MUTATOR_MODE_UNVERIFIED');
  if (appStorage.mode === 'APP_DATA') return _saveAppDataPriceSource_(appStorage, dateStr, sourceByCode);
  if (appStorage.mode !== 'LEGACY') throw Error('SNAPSHOT_MUTATOR_MODE_UNVERIFIED');
`);
 source=inject(source,'_upsertFundImportSnapshotRow',
 '  if (!sheet || sheet.getLastRow() < 2)',
 `  var appStorage = _openAppDataSnapshotWriterForExecution_();
  if (!appStorage) throw Error('SNAPSHOT_MUTATOR_MODE_UNVERIFIED');
  if (appStorage.mode === 'APP_DATA') return _upsertAppDataFundImport_(appStorage, value, fundRow);
  if (appStorage.mode !== 'LEGACY') throw Error('SNAPSHOT_MUTATOR_MODE_UNVERIFIED');
`);
 source+='\n'+readFileSync(new URL('./direct-mutator-join.gs.txt',import.meta.url),'utf8');
 new vm.Script(source);
 return source;
}
