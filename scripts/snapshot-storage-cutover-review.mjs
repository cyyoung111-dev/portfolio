import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';

// Source and rewrite counts are intentional: a changed GAS release needs a new audit.
const digest=s=>createHash('sha256').update(s).digest('hex');
const pin='34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
const route='_activeSnapshotSheet_';
const direct=[
 'handleGetHistory','handleGetHistoryDetail','_tradeSnapshotRebuildFromSheetEdit',
 '_reconcileFundUnitDerivedRows','_fundDerivedState','_inspectPriceHistoryRepair',
 '_readRawSnapshotRowsByDate','_readSnapshotRowsByDate','_updateTodaySnapshotSource',
 'runPendingTradeSnapshotRebuild','_latestConfirmedSnapshotDate',
 '_getLatestLifecycleValidSnapshotDate','_getAutomationStatusData','checkDailyAutomationStatus',
 '_krxReadOnlyStoredCoverage_','_verifyCompletedKrxPendingDate_','_backfillExecute',
 'writeSnapshotRows','_cleanupSnapshotDuplicatesLocked','_seedRecentMissingKrxSnapshotDays_'
];
const dynamic=[
 ['_fundUnitsImpactEnd','sheetName',1],['_collectDailySnapshotDates','sheetName',1],
 ['_buildSnapshotRangeReadContext','name',1],
 ['_collectTradeSnapshotWorkerDates_','spec[0]',2],['_collectTradeSnapshotWorkerDates_','meta[0]',1],
 ['_runPendingKrxBackfillWithLease_','name',1],['_repairKnownCodeColumns','name',1]
];
const retired=['clearPriceAndSnapshotRows','handleRepairOct08FundSourceOnly','issue507F00001SnapshotRepair_'];
const schema=['날짜','종목코드','종목명','수량','매수단가','매수원금','평가단가','평가금액','손익','수익률(%)','평가단가소스','저장일시'];
const runtime=`
var _activeSnapshotBindingCache_=null, _activeSnapshotSheetCache_=null;
var _activeSnapshotViews_=new WeakSet();
function _activeSnapshotBinding_(ss) {
  if (!ss || typeof ss.getId!=='function') throw Error('SNAPSHOT_SOURCE_NOT_BOUND');
  if (!_activeSnapshotBindingCache_) {
    var cfg = null;
    try { cfg=JSON.parse(PropertiesService.getScriptProperties().getProperty('portfolio_active_snapshot_v1')||'null'); } catch(ignore) {}
    var id=/^[a-zA-Z0-9_-]{15,180}$/;
    if (!cfg || cfg.version!==1 || !id.test(cfg.ledgerId||'') || !id.test(cfg.storeId||'') ||
        !id.test(cfg.archiveId||'') || new Set([cfg.ledgerId,cfg.storeId,cfg.archiveId]).size!==3 ||
        !Number.isSafeInteger(cfg.gid) || cfg.gid<0 || ss.getId()!==cfg.ledgerId)
      throw Error('SNAPSHOT_BINDING_UNVERIFIED');
    _activeSnapshotBindingCache_=Object.freeze(cfg);
  }
  if (ss.getId()!==_activeSnapshotBindingCache_.ledgerId) throw Error('SNAPSHOT_SOURCE_NOT_BOUND');
  return _activeSnapshotBindingCache_;
}
function _activeSnapshotSheet_(ss,name) {
  if (name!==CONFIG.SHEET_SNAPSHOT || _activeSnapshotViews_.has(ss)) return ss.getSheetByName(name);
  var b=_activeSnapshotBinding_(ss);
  if (!_activeSnapshotSheetCache_) {
    var target=SpreadsheetApp.openById(b.storeId);
    if (!target || target.getId()!==b.storeId) throw Error('SNAPSHOT_WRONG_WORKBOOK');
    var sheet=target.getSheetById(b.gid);
    if (!sheet || sheet.getSheetId()!==b.gid || sheet.getName()!==CONFIG.SHEET_SNAPSHOT ||
        sheet.getParent().getId()!==b.storeId || sheet.getLastColumn()!==12 ||
        JSON.stringify(sheet.getRange(1,1,1,12).getValues()[0])!==${JSON.stringify(JSON.stringify(schema))})
      throw Error('SNAPSHOT_WRONG_LAYOUT');
    _activeSnapshotSheetCache_=sheet;
  }
  return _activeSnapshotSheetCache_;
}
function _activeSnapshotView_(view) { _activeSnapshotViews_.add(view); return view; }
function _activeSnapshotIdentity_(ss) {
  var b=_activeSnapshotBinding_(ss);
  return b.storeId+'|'+b.gid;
}
function _copyActiveSnapshotBackup_(ss,sheet) {
  var b=_activeSnapshotBinding_(ss), store=_activeSnapshotSheet_(ss,CONFIG.SHEET_SNAPSHOT);
  if (!sheet || sheet.getSheetId()!==store.getSheetId() || sheet.getParent().getId()!==b.storeId)
    throw Error('SNAPSHOT_WRONG_BACKUP_SOURCE');
  var lock=LockService.getScriptLock(), owned=lock.hasLock();
  if(!owned)lock.waitLock(30000);
  try {
    var archive=SpreadsheetApp.openById(b.archiveId), prop=PropertiesService.getScriptProperties();
    if (!archive || archive.getId()!==b.archiveId) throw Error('SNAPSHOT_WRONG_ARCHIVE');
    var key='portfolio_active_snapshot_backup_pending_v1', pre=_sheetContentSignature(sheet);
    // Unknown copy outcome retains the pending record and must be reconciled separately.
    if(prop.getProperty(key))throw Error('SNAPSHOT_BACKUP_PENDING_RECONCILIATION');
    var rowCount=sheet.getLastRow(), width=sheet.getLastColumn();
    var pending=JSON.stringify({archive:b.archiveId,source:b.storeId,gid:b.gid,pre:pre});
    prop.setProperty(key,pending);
    if(prop.getProperty(key)!==pending)throw Error('SNAPSHOT_BACKUP_JOURNAL_UNVERIFIED');
    var copied=sheet.copyTo(archive);
    SpreadsheetApp.flush();
    var reread=archive.getSheetById(copied.getSheetId());
    if (!reread || reread.getParent().getId()!==b.archiveId || reread.getLastRow()!==rowCount ||
        reread.getLastColumn()!==width || _sheetContentSignature(reread)!==pre || _sheetContentSignature(sheet)!==pre)
      throw Error('SNAPSHOT_ARCHIVE_READBACK_UNVERIFIED');
    var receipt=JSON.stringify({archive:b.archiveId,gid:reread.getSheetId(),pre:pre});
    prop.setProperty('portfolio_active_snapshot_backup_verified_v1',receipt);
    if(prop.getProperty('portfolio_active_snapshot_backup_verified_v1')!==receipt)
      throw Error('SNAPSHOT_ARCHIVE_RECEIPT_UNVERIFIED');
    prop.deleteProperty(key);
    if(prop.getProperty(key))throw Error('SNAPSHOT_BACKUP_CLOSE_UNVERIFIED');
    // Kept in the independent archive. Do not pass through old workbook's auto-cleanup registry.
    return {name:reread.getName(),signature:pre,sourceSignature:pre,source:CONFIG.SHEET_SNAPSHOT,systemGenerated:false};
  } finally { if(!owned)lock.releaseLock(); }
}
`;

export function composeSnapshotStorageCutoverReview(source,{statusCandidate}={}){
 assert.equal(createHash('sha256').update(source).digest('hex'),pin,'SNAPSHOT_SOURCE_DRIFT');
 const edits=new Map();
 function edit(name,before,after,count=1){
   const start=source.indexOf('\nfunction '+name+'(');
   assert.ok(start>0,name);
   const next=source.indexOf('\nfunction ',start+1),end=next<0?source.length:next;
   const body=edits.get(start)?.body??source.slice(start,end);
   assert.equal(body.split(before).length-1,count,name+': '+before);
   edits.set(start,{start,end,body:body.replaceAll(before,()=>after)});
 }
 direct.forEach(name=>edit(name,'ss.getSheetByName(CONFIG.SHEET_SNAPSHOT)',route+'(ss,CONFIG.SHEET_SNAPSHOT)'));
 dynamic.forEach(([name,arg,count])=>edit(name,'ss.getSheetByName('+arg+')',route+'(ss,'+arg+')',count));
 edit('_buildSnapshotRangeReadContext','ss: { getSheetByName: sheetView }','ss: _activeSnapshotView_({ getSheetByName: sheetView })');
 edit('_buildTradeBacklogReadContext_','discoverySs:view','discoverySs:_activeSnapshotView_(view)');
 edit('_collectTradeSnapshotWorkerDates_','JSON.stringify([from,to,day,revision,shape])','JSON.stringify([from,to,day,revision,shape,_activeSnapshotIdentity_(ss)])');
 edit('writeSnapshotRows','sh = ss.insertSheet(CONFIG.SHEET_SNAPSHOT);',"throw Error('SNAPSHOT_TARGET_UNAVAILABLE');");
 edit('_reconcileFundUnitDerivedRows',"if (!snap) { snap = ss.insertSheet(CONFIG.SHEET_SNAPSHOT); snap.appendRow(['날짜','종목코드','종목명','수량','매입단가','매입원금','평가단가','평가금액','손익','수익률','소스','저장일시']); }",
  "if (!snap) throw Error('SNAPSHOT_TARGET_UNAVAILABLE');");
 edit('_backupSheetBeforeWrite','sourceName = String(sourceName || sheet.getName());',
  'sourceName = String(sourceName || sheet.getName());\n  if (sourceName===CONFIG.SHEET_SNAPSHOT) return _copyActiveSnapshotBackup_(ss,sheet);');
 // Old maintenance records apply to historical backup tabs only. Retirement is
 // explicit; no global deletion or hard-coded historical repair is migrated.
 retired.forEach(name=>{
   const before='\nfunction '+name+'(';
   const loc=source.indexOf(before);
   assert.ok(loc>0);
   const declaration=source.slice(loc,source.indexOf('\n',loc+1));
   edit(name,declaration,declaration+"\n  throw Error('SNAPSHOT_LEGACY_MAINTENANCE_NOT_MIGRATED');");
 });
 edit('initSheet','specs.forEach(function(spec) {',
   'specs.forEach(function(spec) {\n    if (spec[0]===CONFIG.SHEET_SNAPSHOT) return;');
 edit('_compactFundImportTargetColumns','specs.forEach(function(spec) {',
   'specs.forEach(function(spec) {\n    if (spec.name===CONFIG.SHEET_SNAPSHOT) return;');
 edit('_ensureFundImportRowCapacity','var capacity = _fundSheetCapacity(ss);','var capacity = _fundSheetCapacity(sheet.getParent());');
 edit('_ensureFundImportRowCapacity','capacity = _fundSheetCapacity(ss);','capacity = _fundSheetCapacity(sheet.getParent());');
 edit('handlePrepareBackupCleanup','String(id) === String(source.getId())','String(id) === String(source.getId()) || String(id) === _activeSnapshotBinding_(source).storeId');
 edit('_cleanupCurrentSystemBackup','if (!record) return null;', "if (!record) return null;\n  if (record.source===CONFIG.SHEET_SNAPSHOT) return {deleted:false,reason:'SNAPSHOT_ARCHIVE_RETAINED'};");
 const code=[...edits.values()].sort((a,b)=>b.start-a.start)
   .reduce((out,e)=>out.slice(0,e.start)+e.body+out.slice(e.end),source);
 const head='function doPost(e) {\n';
 let combined=code;
 if(statusCandidate!==undefined){
   assert.equal(digest(statusCandidate),'b2581890c30a6822c69aeab7cbd83136e24b9dc994ef4adff655c1a7caa74979','STATUS_CANDIDATE_DRIFT');
   const at=source.indexOf(head)+head.length;
   const added=statusCandidate.length-source.length;
   assert.ok(at>=head.length&&added>0);
   assert.equal(statusCandidate.slice(0,at)+statusCandidate.slice(at+added),source);
   assert.equal(code.split(head).length,2);
   combined=code.replace(head,()=>head+statusCandidate.slice(at,at+added));
 }
 const composed=combined+'\n'+runtime;
 const compiled=new vm.Script(composed);
 return {compiled,source:composed,routedDirect:direct.length,blockedLegacy:retired.length,reviewOnly:true,deployAuthorized:false};
}

export function checkSnapshotStorageCutoverReview(source){
 const compiled=composeSnapshotStorageCutoverReview(source).compiled;
 const cfg={version:1,ledgerId:'fixture-ledger-source',storeId:'fixture-snapshot-target',archiveId:'fixture-private-archive',gid:0};
 function setup({broken,wrongSource,drift,ackLost,badHeader}={}){
   const kv=new Map([['portfolio_active_snapshot_v1',JSON.stringify({...cfg,...broken})]]), copies=new Map();
   const calls={legacy:0,copies:0,ledger:0,opens:[],writes:[]};
   const rows=[schema,['2026-10-01','005930','Fixture',1,1,1,10,10,9,900,'KRX','']];
   const archive={getId:()=>cfg.archiveId,getSheetById:id=>copies.get(id)};
   const original={getId:()=>wrongSource?'other-source-not-accepted':cfg.ledgerId,
    getSheetByName(name){if(name==='스냅샷'){calls.legacy++;throw Error('LEGACY_SNAPSHOT_USED');}calls.ledger++;return null;}};
   const workbook={getId:()=>cfg.storeId,getSheetById:id=>id===0?sheet:null};
   const make=(book,grid,gid)=>({getParent:()=>book,getSheetId:()=>gid,getName:()=>book===archive?'Fixture Copy':'스냅샷',
    getLastColumn:()=>12,getLastRow:()=>grid.length,getMaxRows:()=>1000,getRange:(r,c,n,m)=>({
      getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>grid[r-1+i]?.[c-1+j]??'')),
      getFormulas:()=>Array.from({length:n},()=>Array(m).fill('')),
      setValues(data){
        assert.notEqual(book,archive,'archive must not be edited after copying');
        calls.writes.push([r,c,n,m]);
        data.forEach((line,i)=>line.forEach((value,j)=>{grid[r-1+i]??=Array(12).fill('');grid[r-1+i][c-1+j]=value;}));
      }})});
   const sheet=make(workbook,badHeader?[[...schema.slice(1),'WRONG'],rows[1]]:rows,0);
   sheet.copyTo=b=>{
    assert.equal(b,archive);calls.copies++;
    const image=rows.map(r=>r.slice());
    if(drift)image[1][3]=777;
    const copy=make(archive,image,43);
    copies.set(43,copy);
    if(ackLost)throw Error('COPY_ACK_LOST');
    return copy;
   };
   const p={getProperty:k=>kv.get(k),setProperty:(k,v)=>kv.set(k,v),deleteProperty:k=>kv.delete(k)};
   const c=vm.createContext({PropertiesService:{getScriptProperties:()=>p},SpreadsheetApp:{
    openById:id=>{calls.opens.push(id);return id===cfg.storeId?workbook:id===cfg.archiveId?archive:null;},
    getActiveSpreadsheet:()=>original,flush(){}},
    LockService:{getScriptLock:()=>({hasLock:()=>true})},
    Logger:{log(){}}});
   compiled.runInContext(c);
   c._issue507GateInside_=true;
   c._sheetContentSignature=sh=>JSON.stringify(sh.getRange(1,1,sh.getLastRow(),12).getValues());
   c._touchSnapshotIntegritySourceRevision=()=>{};
   c._setCodeColumnText=sh=>{assert.equal(sh,sheet);};
   c._markSnapshotBackupStatus=()=>{};
   c._readFundUnits=ss=>{assert.equal(ss,original);return [];};
   c._getSnapshotIntegritySourceRevision=()=>0;
   c._snapshotIntegrityDateRevisions=()=>({});
   c.jsonOk=x=>({status:'ok',...x});
   c.jsonError=e=>({status:'error',message:e});
   return {c,original,sheet,calls,kv};
 }
 const f=setup();
 assert.equal(f.c.handleGetHistoryDetail('2026-10-01').items[0].evalAmt,10);
 assert.equal(f.c._readRawSnapshotRowsByDate(f.original,'2026-10-01').length,1);
 const save=setup();
 const lookup=save.original.getSheetByName, c=save.c;
 save.original.getSheetByName=name=>name===c.CONFIG.SHEET_TRADES?{
   getLastRow:()=>2,getLastColumn:()=>11,
   getRange:()=>({getValues:()=>[['2026-09-29','buy','fixture','Fixture','005930',1,1,'주식','','','']]})
 }:lookup(name);
 c.getCodeItems=ss=>{assert.equal(ss,save.original);return [{name:'Fixture',code:'005930'}];};
 const put=(date,n)=>c.handleSaveSnapshot(date,encodeURIComponent(JSON.stringify([{code:'005930',name:'Fixture',qty:1,costAmt:1,evalAmt:n,pnl:n-1,pct:(n-1)*100,source:'KRX'}])));
 const inserted=put('2026-10-02',12); assert.equal(inserted.status,'ok',JSON.stringify(inserted));
 assert.equal(c.handleGetHistoryDetail('2026-10-02').items[0].evalAmt,12);
 const changed=put('2026-10-01',15); assert.equal(changed.status,'ok',JSON.stringify(changed));
 assert.equal(c.handleGetHistoryDetail('2026-10-01').items[0].evalAmt,15);
 assert.equal(save.calls.copies,1);
 assert.equal(save.calls.legacy,0);
 const ctx=f.c._buildSnapshotRangeReadContext(f.original,{});
 assert.equal(f.c._readRawSnapshotRowsByDate(ctx.ss,'2026-10-01').length,1);
 assert.equal(f.c._tradeSnapshotRebuildFromSheetEdit(f.original,{dates:['2026-10-01']}),'2026-10-01');
 assert.equal(f.c._backupSheetBeforeWrite(f.original,f.sheet,'스냅샷').systemGenerated,false);
 assert.equal(f.c._cleanupCurrentSystemBackup(f.original,{source:'스냅샷'}).deleted,false);
 assert.equal(f.calls.legacy,0);
 assert.equal(f.calls.copies,1);
 assert.equal(f.c._updateTodaySnapshotSource(f.original,'2026-10-01',{'005930':'KRX_CONFIRMED_CLOSE'}),1);
 assert.deepEqual(f.calls.writes,[[2,11,1,2]]);
 assert.equal(f.c._activeSnapshotSheet_(f.original,'스냅샷').getRange(2,11,1,2).getValues()[0][0],'KRX_CONFIRMED_CLOSE');
 assert.equal(f.c._updateTodaySnapshotSource(f.original,'2026-10-01',{'005930':'KRX_CONFIRMED_CLOSE'}),0);
 assert.ok(f.calls.ledger>0);
 assert.deepEqual(f.calls.opens,[cfg.storeId,cfg.archiveId]);
 assert.equal(f.kv.has('portfolio_active_snapshot_backup_pending_v1'),false);
 for(const op of retired)assert.throws(()=>f.c[op](),/LEGACY_MAINTENANCE_NOT_MIGRATED/);
 for(const bad of [{badHeader:true},{wrongSource:true},{broken:{gid:12}},{broken:{archiveId:cfg.ledgerId}}]){
   const g=setup(bad);
   assert.equal(g.c.handleGetHistoryDetail('2026-10-01').status,'error');
   assert.equal(g.calls.legacy,0);
   assert.equal(g.calls.copies,0);
 }
 for(const bad of [{drift:true},{ackLost:true}]){
   const g=setup(bad),copy=()=>g.c._backupSheetBeforeWrite(g.original,g.sheet,'스냅샷');
   assert.throws(copy,/COPY_ACK_LOST|ARCHIVE_READBACK_UNVERIFIED/);
   assert.throws(copy,/PENDING_RECONCILIATION/);
   assert.equal(g.calls.copies,1);
   assert.equal(g.calls.legacy,0);
 }
 assert.throws(()=>composeSnapshotStorageCutoverReview(source+'\n'),/SNAPSHOT_SOURCE_DRIFT/);
 return {direct:direct.length,computed:dynamic.length,blocked:retired.length,productionWrites:0,deployAuthorized:false};
}

// Snapshot changes are different from the UI-only publisher: reverting HEAD
// after capture would leave the timer on the legacy workbook. Plan for both
// immutable production and editor HEAD to keep the same reviewed server code.
export function planSnapshotDualRuntimeReview({published,editor,version,statusCandidate}){
 if(typeof statusCandidate!=='string'||version!==376)throw Error('SNAPSHOT_RELEASE_PREIMAGE_REQUIRED');
 const files=a=>{
   assert.equal(a?.length,2);
   const manifest=a.find(f=>f.name==='appsscript'&&f.type==='JSON');
   const server=a.find(f=>f.type==='SERVER_JS'&&f.name!=='appsscript');
   assert.ok(manifest&&server);
   return {manifest,server};
 };
 const pub=files(published), head=files(editor);
 assert.equal(pub.server.name,head.server.name);
 assert.equal(pub.server.source.replace(/\r\n/g,'\n'),head.server.source.replace(/\r\n/g,'\n'));
 const pubManifest='d3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242';
 const headManifest='f0b8e6f169658e55e134b38c4d7567cb58fb7a5e9835856427e18996be4e33ed';
 assert.equal(fingerprintCanonicalManifest(pub.manifest.source),pubManifest);
 assert.equal(fingerprintCanonicalManifest(head.manifest.source),headManifest);
 const source=composeSnapshotStorageCutoverReview(pub.server.source.replace(/\r\n/g,'\n'),{statusCandidate}).source;
 return Object.freeze({baseVersion:version,serverSha:digest(source),pubManifest,headManifest,
  forVersioned:published.map(f=>f.type==='SERVER_JS'?{...f,source}:{...f}),
  forEditor:editor.map(f=>f.type==='SERVER_JS'?{...f,source}:{...f}),
  requiresMaintenance:true,deployAuthorized:false});
}

export function verifySnapshotDualRuntimeReview(plan,receipt,now){
 try{
  const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
  const scope=receipt.bindingSha;
  const check=(read,expected,kind)=>read.kind===kind&&read.sourceSha===plan.serverSha&&
    read.manifestSha===expected&&read.bindingSha===scope&&read.targetSha===receipt.targetSha&&
    read.projectSha===receipt.projectSha&&read.observedAt>=receipt.drainedAt&&
    Number.isSafeInteger(read.observedAt)&&read.observedAt<=now&&
    now-read.observedAt<=60000&&typeof read.evidence==='string'&&read.evidence.length>=8;
  if(!plan.requiresMaintenance||!hex(plan.serverSha)||!Number.isSafeInteger(now)||
     !hex(scope)||!hex(receipt.targetSha)||!hex(receipt.projectSha)||
     !Number.isSafeInteger(receipt.version)||receipt.version<=plan.baseVersion||
     receipt.activeVersion!==receipt.version||!Number.isSafeInteger(receipt.drainedAt)||
     receipt.gateMode!=='DRAINING'||receipt.activeWriters!==0||
     receipt.continuousFileLock!==true||receipt.backupVerified!==true||
     receipt.appNoticePaused!==true||receipt.writeIntents!==0||
     !check(receipt.editor,plan.headManifest,'EDITOR_HEAD')||
     !check(receipt.published,plan.pubManifest,'PUBLISHED_VERSIONED')||
     receipt.editor.evidence===receipt.published.evidence)return false;
  return true;
 }catch{return false;}
}

export function checkSnapshotDualRuntimeReview(){
 const h=c=>c.repeat(64),now=2e12;
 const plan={serverSha:h('a'),pubManifest:h('b'),headManifest:h('c'),baseVersion:376,requiresMaintenance:true};
 const common={sourceSha:plan.serverSha,bindingSha:h('d'),targetSha:h('e'),projectSha:h('f'),observedAt:now};
 const proof={bindingSha:common.bindingSha,targetSha:common.targetSha,projectSha:common.projectSha,
   version:377,activeVersion:377,drainedAt:now-200,gateMode:'DRAINING',activeWriters:0,
   continuousFileLock:true,backupVerified:true,appNoticePaused:true,writeIntents:0,
   editor:{...common,kind:'EDITOR_HEAD',manifestSha:plan.headManifest,evidence:'fixture-editor'},
   published:{...common,kind:'PUBLISHED_VERSIONED',manifestSha:plan.pubManifest,evidence:'fixture-web'}};
 assert.equal(verifySnapshotDualRuntimeReview(plan,proof,now),true);
 for(const patch of [{activeVersion:376},{gateMode:'OPEN'},{activeWriters:1},{continuousFileLock:false},
   {backupVerified:false},{appNoticePaused:false},{writeIntents:1},
   {editor:{...proof.editor,sourceSha:h('b')}},{editor:{...proof.editor,manifestSha:plan.pubManifest}},
   {editor:{...proof.editor,observedAt:now-201}},{editor:{...proof.editor,evidence:proof.published.evidence}},
   {published:{...proof.published,targetSha:h('a')}},{published:{...proof.published,projectSha:h('a')}},
   {published:{...proof.published,bindingSha:h('a')}}])
   assert.equal(verifySnapshotDualRuntimeReview(plan,{...proof,...patch},now),false);
 return {negativeCases:14,productionWrites:0};
}
