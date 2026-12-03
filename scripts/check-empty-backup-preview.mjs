import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';
import {composeEmptyBackupMenuPreview} from './compose-empty-backup-menu-preview.mjs';

const baseline=composeGas9318EsClockFormat(), gas=composeEmptyBackupMenuPreview();
const fragment=readFileSync(new URL('./gas-empty-backup-preview-fragment.gs',import.meta.url),'utf8');
const menuLine="\n      .addItem('오래된 빈 백업 미리보기 (삭제 없음)', 'showEmptyBackupTabsPreview')";
assert.equal(gas.slice(0,-(fragment.length+1)).replace(menuLine,''),baseline);
assert.throws(()=>composeEmptyBackupMenuPreview(baseline+' '),/REVIEW_BASELINE_CHANGED/);
const now=Date.parse('2026-12-03T16:00:00+09:00');
const backup=(suffix='0a0a0a',date='20261126_160000',base='스냅샷')=>base+'_백업_'+date+'_'+suffix;
const registry='system_backup_registry_v1', gate='issue507_writer_gate_v1';
const f=(name)=>{const start=gas.indexOf('function '+name+'(');assert.ok(start>=0);return gas.slice(start,gas.indexOf('\n}',start)+2)};
let next=0;
function tab(name,o={}){
  return {name,id:++next,o,getName:()=>name,getSheetId(){return this.id},
    isSheetHidden:()=>!!o.hidden,getLastRow:()=>o.lastRow??(o.formula?1:0),getLastColumn:()=>o.lastColumn??(o.formula?1:0),
    getMaxRows:()=>o.rows??1000,getMaxColumns:()=>26,getCharts:()=>o.charts??[],
    getPivotTables:()=>o.pivots??[],getProtections:()=>o.protected?[{}]:[],
    getConditionalFormatRules:()=>o.format?[{}]:[],
    getRange(r,c,h,w) {assert.equal(r,1);assert.equal(c,1);return {
      getFormulas:()=>[[o.formula??'']],isPartOfMerge:()=>!!o.merge,
      getNotes(){assert.equal(h,1000);assert.equal(w,26);if(o.error)throw Error('unavailable');o.onRead?.();return [[o.note??'']]},
      getDataValidations:()=>[[o.validation?{}:null]],
    }},
  };
}
function fixture({extra=[],properties={},names=[],gateState={mode:'OPEN',active:{}},absent=[]}={}){
  const alerts=[],forbidden=()=>{throw Error('preview must not write')}, p={...properties};
  const active=new Map(Object.entries(p));
  const sheets=['스냅샷','가격이력','펀드기준가격'].filter(x=>!absent.includes(x)).map(x=>tab(x)).concat(extra);
  const ss={getSheets:()=>sheets,getNamedRanges:()=>names.map(sheet=>({getRange:()=>({getSheet:()=>sheet})})),deleteSheet:forbidden,insertSheet:forbidden};
  const props={getProperty:key=>active.get(key)??null,setProperty:forbidden,deleteProperty:forbidden};
  const ctx=createContext({
    CONFIG:{SHEET_SNAPSHOT:'스냅샷',SHEET_PH:'가격이력'},FUND_NAV_SHEET:'펀드기준가격',SYSTEM_BACKUP_KEEP_BY_SOURCE:{스냅샷:0,가격이력:0,펀드기준가격:0},
    SYSTEM_BACKUP_REGISTRY_KEY:registry,_snapshotBackupOperationId:'',PORTFOLIO_FUND_LEASE_KEY:'fundLease',PORTFOLIO_CLOSE_BACKFILL_LEASE_KEY:'backfillLease',
    TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'tradePending',SNAPSHOT_REPAIR_STATE_KEY:'snapshotRepair',_isGasReferencedSheet:()=>false,
    _issue507GateRead_:()=>gateState,Date:class extends Date{static now(){return now}},
    SpreadsheetApp:{ProtectionType:{RANGE:'range',SHEET:'sheet'},getUi:()=>({alert:x=>alerts.push(x)})},
    getss:()=>ss,PropertiesService:{getScriptProperties:()=>props},
  });
  runInContext(['_backupSourceFromSystemName','_previewEmptyBackupTabs_','showEmptyBackupTabsPreview'].map(f).join('\n'),ctx);
  return {run:()=>JSON.parse(JSON.stringify(ctx.showEmptyBackupTabsPreview())),alerts,active};
}
let checked=0;
function check(options,{status='OK',count=0}={}){
  const {run,alerts}=fixture(options),result=run();
  assert.equal(result.status,status);
  assert.equal(result.candidates.length,count);
  assert.equal(result.estimatedCells,26000*count);
  assert.equal(result.deletionAllowed,false);
  assert.match(alerts[0],/삭제 없음/);
  checked++;
}
const ordinary=tab(backup()), endOfDay=tab(backup('a0a0a0','20261126_160001'));
check({extra:[ordinary,endOfDay]},{count:1});
check({extra:[ordinary],absent:['스냅샷']});
for(const flag of [{hidden:true},{lastRow:1,lastColumn:1},{formula:'=""'},{note:'review'},{validation:true},{merge:true},{protected:true},{format:true},{rows:999}]) {
  check({extra:[tab(backup(),flag)]});
}
for(const name of [backup('aaaaaa','20261131_160000'),backup('aaaaaa','20261126_250000'),backup('aaaaaa','20261120_000000','설정'),'스냅샷_수동복구전']) {
  check({extra:[tab(name)]});
}
check({extra:[ordinary],names:[ordinary]});
check({extra:[ordinary,tab('관련 통계',{formula:"=INDIRECT(\"'"+ordinary.name+"'!A1\")"})]});
check({extra:[ordinary,tab('관련 차트',{charts:[{getRanges:()=>[{getSheet:()=>ordinary}]}]})]});
check({extra:[ordinary,tab('관련 피벗',{pivots:[{getSourceDataRange:()=>({getSheet:()=>ordinary})}]})]});
for(const status of ['CREATED','WRITE_FAILED','COMPLETED']){
  check({extra:[ordinary],properties:{[registry]:JSON.stringify([{name:ordinary.name,status}])}});
}
check({extra:[ordinary],properties:{[registry]:'malformed'}},{status:'EVIDENCE_UNAVAILABLE'});
check({extra:[ordinary],properties:{[registry]:'{}'}},{status:'REGISTRY_UNVERIFIED'});
check({extra:[ordinary],properties:{[registry]:JSON.stringify([{name:ordinary.name},{name:ordinary.name}])}},{status:'REGISTRY_UNVERIFIED'});
check({extra:[ordinary],gateState:{mode:'OPEN',active:{x:{}}}},{status:'WRITER_BUSY'});
check({extra:[ordinary],gateState:{mode:'DRAINING',active:{}}},{status:'WRITER_BUSY'});
for(const [key,value] of Object.entries({fundLease:'{}',backfillLease:'{}',tradePending:'x',snapshotRepair:'{"done":false}',portfolio_close_stage:'FUND'})){
  check({extra:[ordinary],properties:{[key]:value}},{status:'WRITER_BUSY'});
}
check({extra:[ordinary,tab(backup('000001'),{error:true})]},{status:'EVIDENCE_UNAVAILABLE'});
check({extra:[ordinary,tab('oversized',{lastRow:100001,lastColumn:15})]},{status:'SCAN_LIMIT'});
{
  let state;
  const candidate=tab(backup(),{onRead:()=>state.set(gate,'CHANGED')});
  const fixtureResult=fixture({extra:[candidate],properties:{[gate]:'BEFORE'}});
  state=fixtureResult.active;
  const report=fixtureResult.run();
  assert.equal(report.status,'STATE_CHANGED');
  assert.deepEqual(report.candidates,[]);
  checked++;
}
assert.match(gas,/addItem\('오래된 빈 백업 미리보기 \(삭제 없음\)', 'showEmptyBackupTabsPreview'\)/);
assert.doesNotMatch(f('_previewEmptyBackupTabs_')+f('showEmptyBackupTabsPreview'),/\b(?:deleteSheet|setProperty|insertSheet|maintainSystemBackups|setValues)\s*\(/);
console.log('EMPTY_BACKUP_PREVIEW_PASS cases='+checked);
