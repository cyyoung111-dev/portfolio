import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import YAML from 'yaml';
import {composeGas9306NavRefreshPreview} from './compose-gas9306-nav-refresh-preview.mjs';
import {assertGasReleaseReady,assertGas9306Prerequisites,assertIssue507ManualReleasePermission} from './deploy-gas.mjs';

const {candidate,manifest}=composeGas9306NavRefreshPreview();
new vm.Script(candidate);
assertGasReleaseReady(candidate);
assert.equal(manifest.version,'9.306');
assert.throws(()=>assertIssue507ManualReleasePermission({version:'9.306',eventName:'push',approved9306:true}),/MANUAL_RELEASE_REQUIRED/);
assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({version:'9.306',eventName:'workflow_dispatch',approved9306:true}));
assert.throws(()=>assertGas9306Prerequisites({version:'9.306',publishedVersion:'9.305'}),/SAME_RUN/);
assert.throws(()=>assertGas9306Prerequisites({version:'9.306',publishedVersion:'9.304',liveIdleVerified:true}),/PUBLISHED_9305/);

const wf=YAML.parse(fs.readFileSync('.github/workflows/gas-deploy.yml','utf8'));
const inputs=wf.on.workflow_dispatch.inputs;
assert.deepEqual(Object.keys(inputs),['operation']);
assert.equal(inputs.operation.default,'진단만');
assert.deepEqual(inputs.operation.options,['진단만','9.314 실제 배포','ES 9.315 사전검증','ES 9.315 배포·조회 1회','ES 9.316 응답판정 배포·조회 1회','ES 9.317 시각진단 배포·조회 1회','ES 9.318 시각형식 배포 (NH 조회 없음)']);
assert.equal(inputs.operation.type,'choice');
assert.equal(inputs.operation.required,true);
const job=wf.jobs.deploy,steps=job.steps;
const inventoryLive=steps.find(s=>s.name==='Require clean full GAS deployment inventory before real deploy');
const inventoryDry=steps.find(s=>s.name==='Require clean full GAS deployment inventory on 9.314 dry-run');
const preflight=steps.find(s=>s.id==='gas9314_gate');
const deploy=steps.find(s=>s.name==='Deploy GAS');
const post=steps.find(s=>s.name==='Verify deployed NH read-only route without issuing a token');
assert(inventoryLive&&inventoryDry&&preflight&&deploy&&post);
assert.equal(inventoryDry.run,inventoryLive.run);
assert.equal(preflight.run,'node scripts/gas9298-release-readonly.mjs pre 9.314');
assert.equal(preflight['continue-on-error'],undefined);
assert(steps.indexOf(inventoryLive)<steps.indexOf(preflight)&&steps.indexOf(inventoryDry)<steps.indexOf(preflight)&&steps.indexOf(preflight)<steps.indexOf(deploy)&&steps.indexOf(deploy)<steps.indexOf(post));
assert.match(job.env.GAS_9314_RELEASE_APPROVAL,/workflow_dispatch.*inputs\.operation == '9\.314 실제 배포'/);
assert.match(job.env.GAS_DEPLOY_DRY_RUN,/workflow_dispatch.*inputs\.operation == '진단만'/);
assert.match(job.env.GAS_9314_NH,/inputs\.operation == '진단만'.*inputs\.operation == '9\.314 실제 배포'/);
assert.match(job.concurrency.group,/inputs\.operation == '진단만'/);
assert.equal(job.env.GAS_9304_RELEASE_APPROVAL,'false');
assert.equal(job.env.GAS_9304_NH_DIAGNOSTIC,'false');
assert.match(deploy.env.GAS_9314_LIVE_PREFLIGHT_VERIFIED,/gas9314_gate/);
assert.match(post.if,/GAS_9314_RELEASE_APPROVAL == 'true'/);
assert.match(post.run,/9\.314/);
assert.ok(!steps.some(s=>String(s.run||'').includes('audit-kb-nav-postflight-readonly')));
assert.match(steps.find(s=>s.name==='Activate NH current prices after real GAS deployment').if,/GAS_9314_NH != 'true'/);

const start=candidate.indexOf('function _refreshFundValuations(');
const source=candidate.slice(start,candidate.indexOf('\n}',start)+2);
const date='2026-11-20',code='F00002',stock='005930';
function simulate({existing=true,partial=false,storedUnits=2000,manual=false,collector=true,conflict=false}={}){
 const nav=[date,code,'Fund',100,date,storedUnits,200,'','KB'];
 const sameDayPrice=[date,code,'Fund',190,'','FUND_NAV_CARRY'];
 const stockRow=[date,stock,'Stock',1,200,200,230,230,30,15,'PRICE_HISTORY',''];
 const fundRow=[date,code,'Fund',1,100,100,190,190,90,90,manual?'MANUAL':'FUND_NAV_CARRY',''];
 const existingRows=existing?(partial?[fundRow]:[stockRow,fundRow]):[];
 const config={code,name:'Fund',provider:'KB',units:2000};
 const writes=[];
 const sheetsNow={
  NAV:{getLastRow:()=>2,getRange:()=>({getValues:()=>[nav.slice()]})},
  PH:{getLastRow:()=>2,getRange:(row,col,count,width)=>({
   getValues:()=>[sameDayPrice.slice()],
   setValues:rows=>writes.push({type:'price',row,col,count,width,rows}),
   setNumberFormat:()=>{}
  })}
 };
 const select=(first,second)=>{
  const rows=new Map(first.map(row=>[row[1],row]));
  second.forEach(row=>{if(rows.get(row[1])?.[10]!=='MANUAL')rows.set(row[1],row);});
  return [...rows.values()];
 };
 const runtime={
  CONFIG:{SHEET_PH:'PH',SHEET_TRADES:'TRADES'},FUND_NAV_SHEET:'NAV',
  FUND_PROVIDERS:{KB:{source:'FUNETF'}},today:()=>date,
  _fundDate:d=>d,_fundDateOffset:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),
  _readFundUnits:()=>[config],_fundUnitsAtDate:()=>config,
  _normalizeDate:d=>d,_fundNavExpectedPublicationDate:()=>true,
  _storedFundNavRows:()=>[{date,nav:100}],
  _fundDailyValues:()=>[{code,date,name:'Fund',sourceDate:date,nav:100,evalAmt:200,units:2000,provider:'KB'}],
  _fundValueNeedsProcessing:()=>true,_fundConfiguredCodeForPriceRow:row=>row[1],
  _preferFundRepresentativeRow:()=>true,
  _fundDerivedState:()=>({sheet:sheetsNow.PH,prices:[sameDayPrice.slice()],priceKeys:{[date+'|'+code]:sameDayPrice.slice()},snapshotKeys:{}}),
  _fundRecoveryDiagnosticStart:()=>{},_fundRecoveryDiagnosticFinish:()=>{},
  LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
  _backupSheetBeforeWrite:()=>({}),_markSnapshotBackupStatus:()=>{},_cleanupCurrentSystemBackup:()=>{},
  _setCodeColumnText:()=>{},_normalizeCodeRows:rows=>rows,_verifyWrittenRange:()=>{},
  _touchSnapshotIntegritySourceRevision:()=>{},_readSnapshotRowsByDate:()=>existingRows,
  _filterSnapshotRowsByFundLifecycle:rows=>rows,
  _buildSnapshotRowsFromTradeAndPriceHistory:()=>{writes.push({type:'whole-date-build'});return [stockRow];},
  _mergeSnapshotRowsSafely:select,
  calcHoldingsAtDate:()=>({fund:{code,costAmt:100},stock:{code:stock,costAmt:200}}),
  _applyFundUnitLifecycleToSnapshotHoldings:()=>{},
  _snapshotRewritePlan:()=>({unsafe:conflict?[{classification:'MANUAL_PROTECTED',reason:'duplicate'}]:[],duplicateGroups:[],needsRewrite:true}),
  writeSnapshotRows:(ss,day,rows,overwrite,manualKeys,configs,allowEmpty,onlyCode)=>writes.push({type:'snapshot',day,rows,onlyCode}),
  _snapshotBackupOperationId:'',_settleSnapshotBackupOperation:()=>{},
  Utilities:{getUuid:()=>''},SpreadsheetApp:{flush:()=>{}},
  ss:{getSheetByName:name=>sheetsNow[name]||null},date,code,collector
 };
 const invoke=()=>vm.runInNewContext(source+'\n_refreshFundValuations(ss,date,date,code,true,null,collector?1:undefined,undefined,collector)',runtime);
 return {invoke,writes,stockRow};
}
const ordinary=simulate();
assert.equal(ordinary.invoke().snapshots,1);
assert.deepEqual(ordinary.writes.map(w=>w.type),['price','snapshot']);
const [price,snap]=ordinary.writes;
assert.equal(price.count,1);
assert.equal(snap.day,date);
assert.equal(snap.onlyCode,code);
assert.deepEqual(JSON.parse(JSON.stringify(snap.rows.find(r=>r[1]===stock))),ordinary.stockRow);
assert.equal(snap.rows.find(r=>r[1]===code)[7],200);
for(const opts of [{partial:true},{conflict:true}]){
 const blocked=simulate(opts);
 assert.equal(blocked.invoke().snapshots,0);
 assert(!blocked.writes.some(w=>w.type==='snapshot'||w.type==='whole-date-build'));
}
const protectedManual=simulate({manual:true});
protectedManual.invoke();
assert.equal(protectedManual.writes.find(w=>w.type==='snapshot').rows.find(r=>r[1]===code)[7],190);
const navChanged=simulate({storedUnits:999});
assert.throws(navChanged.invoke,/FUND_DERIVED_STORED_NAV_UNVERIFIED/);
assert.equal(navChanged.writes.length,0);
for(const opts of [{existing:false},{collector:false}]){
 const full=simulate(opts);
 full.invoke();
 assert(full.writes.some(w=>w.type==='whole-date-build'));
}
function gasFunction(name,runtime){
 const begin=candidate.indexOf('function '+name+'(');
 assert(begin>=0);
 return vm.runInNewContext(candidate.slice(begin,candidate.indexOf('\n}',begin)+2)+'\n'+name,
  {Date,...runtime});
}
const normalizeDate=value=>value instanceof Date?value.toISOString().slice(0,10):String(value).slice(0,10);
const verifyPrice=gasFunction('_verifyWrittenRange',{_normalizeDate:normalizeDate,SpreadsheetApp:{flush(){}}});
const timestamp='2026-11-20T00:12:13.123Z';
const expectedPrice=[date,code,'Fund',200,timestamp,'FUND_NAV'];
const sheetResponse=amount=>({getRange:()=>({getValues:()=>[[new Date(date),code,'Fund',amount,new Date(timestamp),'FUND_NAV']]})});
assert.doesNotThrow(()=>verifyPrice(sheetResponse(200),2,1,[expectedPrice],'PRICE_VERIFY',true));
assert.throws(()=>verifyPrice(sheetResponse(201),2,1,[expectedPrice],'PRICE_VERIFY',true),/PRICE_VERIFY/);

const otherSnapshot=[new Date(date),stock,'Stock',1,200,200,230,230,30,15,'PRICE_HISTORY',''];
const oldFundSnapshot=[new Date(date),code,'Fund',1,100,100,190,190,90,90,'FUND_NAV_CARRY',''];
const changedFundSnapshot=[date,code,'Fund',1,100,100,200,200,100,100,'FUND_NAV',''];
const rows=[otherSnapshot,oldFundSnapshot];
const touchedRows=[];
const sheet={
 getLastRow:()=>rows.length+1,
 getRange:(first,_col,count,width)=>({
  getValues:()=>rows.slice(first-2,first-2+count).map(row=>row.slice(0,width)),
  getFormulas:()=>Array.from({length:count},()=>Array(width).fill('')),
  setValues:values=>{touchedRows.push(first);rows.splice(first-2,count,...values);}
 })
};
const writeDate=gasFunction('_writeSnapshotDateScoped_',{
 _normalizeDate:normalizeDate,_snapshotIntegrityKey:row=>row[1],
 _snapshotComparableSignature:row=>JSON.stringify([normalizeDate(row[0]),...row.slice(1,11)]),
 _readRawSnapshotRowsByDate:()=>rows,_normalizeCodeRows:r=>r,_setCodeColumnText:()=>{},
 SpreadsheetApp:{flush(){}}
});
writeDate({},sheet,date,rows.slice(),[[date,...otherSnapshot.slice(1)],changedFundSnapshot],12,code);
assert.deepEqual(touchedRows,[3]);
assert.equal(rows[0],otherSnapshot);
assert.equal(rows[1][7],200);

console.log('GAS 9.306 NAV refresh scope, manual row, NAV source and release gate checks passed');


// 9.308 exact-source successor preview: real writer + physical-date scoped
// writer, with full backup mocked (not skipped), no private calls or writes.
const {composeGas9308ScopedSnapshotReadPreview}=await import('./compose-gas9308-scoped-snapshot-read-preview.mjs');
const scopedPreview=composeGas9308ScopedSnapshotReadPreview();
assert.equal(assertGasReleaseReady(scopedPreview.parent),'9.308');
assert.throws(()=>assertGasReleaseReady(scopedPreview.candidate),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
new vm.Script(scopedPreview.candidate);
const getFn=(s,n)=>{
 const a=s.indexOf('function '+n+'('),b=s.indexOf('\n}',a);
 assert(a>=0&&b>a,n);return s.slice(a,b+2);
};
const functionNames=[...scopedPreview.parent.matchAll(/^function ([A-Za-z_$][\w$]*)\s*\(/gm)].map(m=>m[1]);
assert.deepEqual(functionNames.filter(n=>getFn(scopedPreview.parent,n)!==getFn(scopedPreview.candidate,n)),['writeSnapshotRows']);
function exerciseScopedSnapshot(source,{only=code,noChange=false,nonTargetChange=false,missing=false,changedScan=false,failWrite=false}={}){
 const oldDate='2026-11-19',futureDate='2026-11-21';
 const other=[date,stock,'Stock',1,200,200,230,230,30,15,'MANUAL',''];
 const fund=[date,code,'Fund',1,100,100,190,190,90,90,'FUND_NAV_CARRY',''];
 const replacement=[date,code,'Fund',1,100,100,200,200,100,100,'FUND_NAV',''];
 // Noncontiguous target dates and a later unrelated row must retain slots.
 const data=Array.from({length:200},()=>[oldDate,stock,'Stock',1,100,100,200,200,100,100,'NH','']);
 data[20]=other.slice();data[160]=fund.slice();data[199][0]=futureDate;
 if(missing){data[20][0]=oldDate;data[160][0]=oldDate;}
 const original=JSON.parse(JSON.stringify(data));
 let reads=0,backups=0,revision=0,scans=0,attempts=0;
 const touched=[];
 const sh={
  getLastRow:()=>data.length+1,getLastColumn:()=>12,getMaxRows:()=>data.length+1,
  getRange:(first,col,height,width)=>({
   getValues:()=>{
    reads+=height*width;
    const out=data.slice(first-2,first-2+height).map(row=>row.slice(col-1,col-1+width));
    if(width===1)scans++;
    if(changedScan&&scans&&width===12&&first===22)out[0][0]=oldDate;
    return out;
   },
   getFormulas:()=>Array.from({length:height},()=>Array(width).fill('')),
   setValues:rows=>{
    assert.equal(backups,1,'full backup before existing-date write');
    touched.push(first);data.splice(first-2,rows.length,...rows.map(r=>Array.from(r)));
    if(failWrite&&attempts++===0)throw Error('simulated lost write ACK');
   }
  })
 };
 const sig=r=>JSON.stringify(Array.from(r).slice(0,11));
 const ctx=vm.createContext({
  _issue507GateInside_:true,CONFIG:{SHEET_SNAPSHOT:'SNAP'},
  LockService:{getScriptLock:()=>({hasLock:()=>true,waitLock(){},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({setProperty(){}})},
  Logger:{log(){}},SpreadsheetApp:{flush(){}},_snapshotBackupOperationId:'',
  _normalizeDate:x=>String(x||'').slice(0,10),_cleanCode:x=>String(x||''),
  _isFundCode:x=>/^F\d{5}$/.test(x),_dedupeSnapshotRows:r=>r,
  _readFundUnits:()=>[],_filterSnapshotRowsByFundLifecycle:r=>r,
  _classifyRawSnapshotDuplicateGroups:()=>[],
  _mergeSnapshotRowsSafely:(_old,incoming)=>incoming,
  _snapshotIntegrityKey:r=>r[1],_snapshotRowsSignature:r=>JSON.stringify(r.map(sig).sort()),
  _snapshotComparableSignature:sig,
  _backupSnapshotBeforeWrite:()=>{backups++;return {name:'MOCK'};},
  _markSnapshotBackupStatus(){},_cleanupCurrentSystemBackup:()=>null,
  _touchSnapshotIntegritySourceRevision:()=>{revision++;},
  _normalizeCodeRows:r=>r,_setCodeColumnText(){},
  _readRawSnapshotRowsByDate:(_ss,d)=>data.filter(r=>r[0]===d)
 });
 vm.runInContext(getFn(source,'writeSnapshotRows')+'\n'+getFn(source,'_writeSnapshotDateScoped_'),ctx);
 const nextOther=other.slice();if(nonTargetChange){nextOther[7]=999;}
 let error=null;
 try{ctx.writeSnapshotRows({getSheetByName:()=>sh},date,
  [nextOther,noChange?fund:replacement],true,null,[],false,only);}
 catch(e){error=e.message;}
 return {data,original,reads,backups,revision,scans,touched,error};
}
const oldScoped=exerciseScopedSnapshot(scopedPreview.parent);
const newScoped=exerciseScopedSnapshot(scopedPreview.candidate);
assert.equal(oldScoped.error,null);
assert.equal(newScoped.error,null);
assert.deepEqual(newScoped.data,oldScoped.data);
assert.deepEqual(newScoped.touched,[162]);
assert.equal(newScoped.backups,1);
assert.equal(newScoped.revision,1);
assert.equal(newScoped.data[160][7],200);
assert.equal(newScoped.reads,oldScoped.reads-200*12+200+2*12);
assert.equal(newScoped.scans,1);
assert.deepEqual(newScoped.data[20],newScoped.original[20],'manual stock preserved');
assert.deepEqual(newScoped.data[199],newScoped.original[199],'outside date preserved');
const unchangedScoped=exerciseScopedSnapshot(scopedPreview.candidate,{noChange:true});
assert.equal(unchangedScoped.error,null);assert.equal(unchangedScoped.backups,0);
assert.deepEqual(unchangedScoped.data,unchangedScoped.original);
const otherChanged=exerciseScopedSnapshot(scopedPreview.candidate,{nonTargetChange:true});
assert.match(otherChanged.error,/FUND_SNAPSHOT_OUTSIDE_TARGET_UNVERIFIED/);
assert.deepEqual(otherChanged.data,otherChanged.original);
const missingScoped=exerciseScopedSnapshot(scopedPreview.candidate,{missing:true});
assert.match(missingScoped.error,/FUND_SNAPSHOT_TARGET_DATE_MISSING/);assert.equal(missingScoped.backups,0);
const raced=exerciseScopedSnapshot(scopedPreview.candidate,{changedScan:true});
assert.match(raced.error,/FUND_SNAPSHOT_DATE_SCAN_CHANGED/);assert.equal(raced.backups,0);
const rolled=exerciseScopedSnapshot(scopedPreview.candidate,{failWrite:true});
assert.match(rolled.error,/simulated lost write ACK/);
assert.deepEqual(rolled.data,rolled.original);
const fullOld=exerciseScopedSnapshot(scopedPreview.parent,{only:''});
const fullNew=exerciseScopedSnapshot(scopedPreview.candidate,{only:''});
assert.deepEqual(fullNew,fullOld,'unscoped writer unchanged');
console.log(JSON.stringify({kind:'GAS9308_SCOPED_SNAPSHOT_READ_PREVIEW_PASS',
 oldReadCells:oldScoped.reads,newReadCells:newScoped.reads,backupCopies:newScoped.backups,
 cases:['noncontiguous','manual_preserved','no_op','outside_target_blocked','missing_date','date_race','rollback','legacy_unchanged'],
 productionDeploymentApproved:false,financialWrites:0}));


// 9.309 combined candidate: exercise the exact composed backup functions.
// Test transport semantics in isolation, not actual Google service latency.
const {composeGas9309FundSnapshotPreview}=await import('./compose-gas9309-fund-snapshot-preview.mjs');
const templatePreview=composeGas9309FundSnapshotPreview();
assert.equal(templatePreview.manifest.version,'9.309');
assert.equal(templatePreview.manifest.productionDeploymentApproved,false);
assert.equal(templatePreview.manifest.candidateGitBlob,'e0e495d2fb5c00e5c628c6610d7b08d3408067fe');
assert.equal(assertGasReleaseReady(templatePreview.candidate),'9.309');
assert.throws(()=>assertGasReleaseReady(templatePreview.candidate+'\n// unreviewed mutation'),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
assert.throws(()=>assertIssue507ManualReleasePermission({version:'9.309',eventName:'push',approved9309:true}),/GAS_9309_EXPLICIT_MANUAL_RELEASE_REQUIRED/);
assert.throws(()=>assertIssue507ManualReleasePermission({version:'9.309',eventName:'workflow_dispatch'}),/GAS_9309_EXPLICIT_MANUAL_RELEASE_REQUIRED/);
assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({version:'9.309',eventName:'workflow_dispatch',approved9309:true}));
assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({version:'9.309',eventName:'workflow_dispatch',dryRun:true}));
new vm.Script(templatePreview.candidate);
function exerciseTemplateBackup({candidate=templatePreview.candidate,template=true,capacity=1000000,failInsert=false,drift=false,empty=false,failTrim=false}={}){
 const calls=[],registry=[],tabs=[],props=new Map();
 const source={
  getName:()=> 'SNAP',getLastRow:()=>17612,getLastColumn:()=>12,
  getMaxRows:()=>50000,getMaxColumns:()=>12,
  getRange:()=>({copyTo:target=>{calls.push('copyTo');target.copy();}})
 };
 function backup(name,options){
  const templated=options?.template===source;
  let copied=templated&&!empty,rows=templated?50000:1000,cols=templated?12:26;
  const tab={name,getName:()=>name,getLastRow:()=>copied?17612:0,
   getLastColumn:()=>copied?12:0,getMaxRows:()=>rows,getMaxColumns:()=>cols,
   deleteColumns:(_start,n)=>{calls.push('deleteColumns');cols-=n;},
   insertRowsAfter:(_at,n)=>{calls.push('insertRowsAfter');rows+=n;},
   deleteRows:(_at,n)=>{calls.push('deleteRows');if(failTrim)throw Error('TRIM_TIMEOUT');rows-=n;},
   getRange:()=>({copy:()=>{copied=true;}})
  };
  tabs.push(tab);return tab;
 }
 const ss={
  getSheetByName:n=>tabs.find(t=>t.name===n)||null,
  insertSheet:(n,options)=>{
   calls.push(options?.template===source?'templateInsert':'legacyInsert');
   const tab=backup(n,options);
   if(failInsert)throw Error('INSERT_ACK_LOST');
   return tab;
  }
 };
 const ctx=vm.createContext({
  CONFIG:{SHEET_SNAPSHOT:'SNAP',TIMEZONE:'Asia/Seoul'},
  _issue507GateInside_:true,SNAPSHOT_REPAIR_STATE_KEY:'repair',SYSTEM_BACKUP_SIGNATURE_VERSION:2,
  _snapshotBackupOperationId:'',
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,
   setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})},
  _readSystemBackupRegistry:()=>[],_registerSystemBackup:r=>registry.push(r),
  _sheetContentSignature:s=>s===source?'MATCH':drift?'DRIFT':'MATCH',
  _fundSheetCapacity:()=>capacity===null?null:{remainingCells:capacity},
  _cleanupSystemBackups:()=>{throw Error('UNEXPECTED_CLEANUP');},
  _codeColumnForSheet:()=>0,_setCodeColumnText:()=>{},
  Utilities:{formatDate:()=> '20261202_090000',getUuid:()=> 'abcdef-test'},
  SpreadsheetApp:{flush:()=>calls.push('flush')},Logger:{log:()=>{}}
 });
 vm.runInContext(getFn(candidate,'_backupSnapshotBeforeWrite')+'\n'+getFn(candidate,'_backupSheetBeforeWrite'),ctx);
 let result,error=null;
 try{result=ctx._backupSnapshotBeforeWrite(ss,source,template);}catch(e){error=e.message;}
 return {calls,registry,tabs,result,error};
}
const templateOk=exerciseTemplateBackup();
assert.equal(templateOk.error,null);
assert.deepEqual(templateOk.calls,['templateInsert','deleteRows','flush']);
assert.equal(templateOk.result.signature,templateOk.result.sourceSignature);
assert.equal(templateOk.registry.length,1);
assert.equal(templateOk.tabs[0].getMaxRows(),17612);
for(const opts of [{capacity:null},{capacity:599999}]){
 const rejected=exerciseTemplateBackup(opts);
 assert.match(rejected.error,/FUND_SNAPSHOT_TEMPLATE_CAPACITY_/);
 assert.equal(rejected.tabs.length,0);assert.equal(rejected.registry.length,0);
}
for(const opts of [{failInsert:true},{drift:true},{empty:true},{failTrim:true}]){
 const rejected=exerciseTemplateBackup(opts);
 assert.ok(rejected.error);assert.equal(rejected.registry.length,0);
 assert.equal(rejected.calls.filter(c=>c==='templateInsert').length,1);
 assert.ok(!rejected.calls.includes('legacyInsert'),'no fallback after uncertain copy');
}
const legacyBackup=exerciseTemplateBackup({template:false});
assert.equal(legacyBackup.error,null);
assert.deepEqual(legacyBackup.calls,['legacyInsert','deleteColumns','insertRowsAfter','copyTo','deleteRows','flush'].filter(c=>c!=='deleteRows'));
assert.equal(legacyBackup.registry.length,1);
const combinedWrite=exerciseScopedSnapshot(templatePreview.candidate);
assert.equal(combinedWrite.error,null);
assert.deepEqual(combinedWrite.data,newScoped.data);
assert.equal(combinedWrite.backups,1);
assert.deepEqual(combinedWrite.touched,[162]);
console.log(JSON.stringify({kind:'GAS9309_TEMPLATE_BACKUP_PREVIEW_PASS',candidate:templatePreview.manifest.candidateGitBlob,
 tested:['template','full-grid-capacity','lost-ack','hash-drift','empty-copy','trim-timeout','legacy','scoped-writer'],
 productionDeploymentApproved:false,financialWrites:0}));

{
 const {composeGas9310Operations}=await import('./compose-gas9310-operations.mjs');
 const {runInNewContext}=await import('node:vm');
 const source=composeGas9310Operations();
 assert.equal(exerciseTemplateBackup({candidate:source}).error,null);
 for(const failure of [{failInsert:true},{drift:true},{empty:true},{failTrim:true}]){
   const result=exerciseTemplateBackup({candidate:source,...failure});
   assert.ok(result.error);assert.equal(result.registry.length,0);
   assert.equal(result.calls.filter(c=>c==='templateInsert').length,1);
 }
 assert.deepEqual(exerciseScopedSnapshot(source).data,newScoped.data);
 const night=getFn(source,'_nhProxyNightReference_');
 assert(night.includes('LockService.getUserLock()')&&!night.includes('LockService.getScriptLock()'));
 const router=source.slice(source.indexOf('function doPost('),source.indexOf('function _dispatchPortfolioPost_'));
 const calls=[];
 const ctx={_issue507GateInside_:false,
   _dispatchPortfolioPost_:params=>{calls.push(['dispatch',params.action]);return params.action;},
   _issue507GateInvoke_:(name,fn,self,args)=>{calls.push(['gate',name]);return fn.apply(self,args);}};
 runInNewContext(router,ctx);
 const send=body=>ctx.doPost({postData:{contents:body}});
 for(const action of ['getNhAuthStatusProxy','getNhCmeQuoteProbe']){
   calls.length=0;assert.equal(send('action='+action),action);
   assert.deepEqual(calls,[['dispatch',action]]);assert.equal(ctx._issue507GateInside_,false);
 }
 for(const action of ['saveNhConfig','getPrices','importFundNav','refreshFundValuations']){
   calls.length=0;assert.equal(send('action=getNhCmeQuoteProbe&action='+action),action);
   assert.deepEqual(calls,[['gate','doPost'],['dispatch',action]]);
 }
 ctx._dispatchPortfolioPost_=()=>{throw Error('read failure');};
 assert.throws(()=>send('action=getNhCmeQuoteProbe'),/read failure/);
 assert.equal(ctx._issue507GateInside_,false);
 console.log('PASS 9.310 exact reader dispatch, writer accounting and error cleanup');
}
