import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {withSnapshotWorkerOperatingBudget} from './snapshot-worker-operating-budget.mjs';
import {fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';

// Source and rewrite counts are intentional: a changed GAS release needs a new audit.
const digest=s=>createHash('sha256').update(s).digest('hex');
export const snapshotOwnerOpsName='SnapshotMaintenanceOps';
export const snapshotOwnerOpsSha='a1acbf1052fef92ddee1589144c38edf6b827c5785bdc5c04dee29db23ac555b';
export function exactSnapshotOwnerOps(files) {
 const list=(files??[]).filter(f=>f.name===snapshotOwnerOpsName);
 assert.ok(list.length<=1&&list.every(f=>f.type==='SERVER_JS'&&typeof f.source==='string'&&
   digest(f.source.replace(/\r\n/g,'\n').trim())===snapshotOwnerOpsSha),'SNAPSHOT_OWNER_OPS_DRIFT');
 return list[0]??null;
}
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
function _snapshotRoutingSetting_() {
  if (!_activeSnapshotBindingCache_) {
    var raw=PropertiesService.getScriptProperties().getProperty('portfolio_active_snapshot_v1'), cfg=null;
    try { cfg=JSON.parse(raw||'null'); } catch(ignore) {}
    var id=/^[a-zA-Z0-9_-]{15,180}$/;
    if (!cfg || cfg.version!==1 || !id.test(cfg.ledgerId||'') ||
        !Number.isSafeInteger(cfg.generation)||cfg.generation<0||
        (cfg.mode!=='LEGACY'&&cfg.mode!=='DEDICATED'))
      throw Error('SNAPSHOT_BINDING_UNVERIFIED');
    if(cfg.mode==='LEGACY'&&(cfg.storeId!==undefined||cfg.archiveId!==undefined||cfg.gid!==undefined))
      throw Error('SNAPSHOT_STAGE_SETTING_INVALID');
    if(cfg.mode==='DEDICATED'&&(!id.test(cfg.storeId||'')||!id.test(cfg.archiveId||'')||
       new Set([cfg.ledgerId,cfg.storeId,cfg.archiveId]).size!==3||
       !Number.isSafeInteger(cfg.gid)||cfg.gid<0||cfg.generation===0))
      throw Error('SNAPSHOT_BINDING_UNVERIFIED');
    _activeSnapshotBindingCache_=Object.freeze(cfg);
  }
  return _activeSnapshotBindingCache_;
}
function _snapshotRoutingIsDedicated_() { return _snapshotRoutingSetting_().mode==='DEDICATED'; }
function _activeSnapshotBinding_(ss) {
  var cfg=_snapshotRoutingSetting_();
  if (!ss || typeof ss.getId!=='function'||ss.getId()!==cfg.ledgerId) throw Error('SNAPSHOT_SOURCE_NOT_BOUND');
  return cfg;
}
function _activeSnapshotSheet_(ss,name) {
  if (name!==CONFIG.SHEET_SNAPSHOT || _activeSnapshotViews_.has(ss)) return ss.getSheetByName(name);
  var b=_activeSnapshotBinding_(ss);
  if (b.mode==='LEGACY')return ss.getSheetByName(name);
  if (!_activeSnapshotSheetCache_) {
    var target=SpreadsheetApp.openById(b.storeId);
    if (!target || target.getId()!==b.storeId) throw Error('SNAPSHOT_WRONG_WORKBOOK');
    var sheet=target.getSheetById(b.gid);
    if (b.mode!=='DEDICATED'||!sheet||sheet.getSheetId()!==b.gid || sheet.getName()!==CONFIG.SHEET_SNAPSHOT ||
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
  return JSON.stringify([b.mode,b.generation,b.ledgerId,b.storeId||'',b.gid??'']);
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
 edit('writeSnapshotRows','sh = ss.insertSheet(CONFIG.SHEET_SNAPSHOT);',"if (_snapshotRoutingIsDedicated_()) throw Error('SNAPSHOT_TARGET_UNAVAILABLE');\n      sh = ss.insertSheet(CONFIG.SHEET_SNAPSHOT);");
 edit('_reconcileFundUnitDerivedRows',"if (!snap) { snap = ss.insertSheet(CONFIG.SHEET_SNAPSHOT); snap.appendRow(['날짜','종목코드','종목명','수량','매입단가','매입원금','평가단가','평가금액','손익','수익률','소스','저장일시']); }",
  "if (!snap && _snapshotRoutingIsDedicated_()) throw Error('SNAPSHOT_TARGET_UNAVAILABLE');\n      if (!snap) { snap = ss.insertSheet(CONFIG.SHEET_SNAPSHOT); snap.appendRow(['날짜','종목코드','종목명','수량','매입단가','매입원금','평가단가','평가금액','손익','수익률','소스','저장일시']); }");
 edit('_backupSheetBeforeWrite','sourceName = String(sourceName || sheet.getName());',
  'sourceName = String(sourceName || sheet.getName());\n  if (sourceName===CONFIG.SHEET_SNAPSHOT && _snapshotRoutingIsDedicated_()) return _copyActiveSnapshotBackup_(ss,sheet);');
 // Old maintenance records apply to historical backup tabs only. Retirement is
 // explicit; no global deletion or hard-coded historical repair is migrated.
 retired.forEach(name=>{
   const before='\nfunction '+name+'(';
   const loc=source.indexOf(before);
   assert.ok(loc>0);
   const declaration=source.slice(loc,source.indexOf('\n',loc+1));
   edit(name,declaration,declaration+"\n  if (_snapshotRoutingIsDedicated_()) throw Error('SNAPSHOT_LEGACY_MAINTENANCE_NOT_MIGRATED');");
 });
 edit('initSheet','specs.forEach(function(spec) {',
   'specs.forEach(function(spec) {\n    if (spec[0]===CONFIG.SHEET_SNAPSHOT && _snapshotRoutingIsDedicated_()) return;');
 edit('_compactFundImportTargetColumns','specs.forEach(function(spec) {',
   'specs.forEach(function(spec) {\n    if (spec.name===CONFIG.SHEET_SNAPSHOT && _snapshotRoutingIsDedicated_()) return;');
 edit('_ensureFundImportRowCapacity','var capacity = _fundSheetCapacity(ss);','var capacity = _fundSheetCapacity(sheet.getName()===CONFIG.SHEET_SNAPSHOT && _snapshotRoutingIsDedicated_()?sheet.getParent():ss);');
 edit('_ensureFundImportRowCapacity','capacity = _fundSheetCapacity(ss);','capacity = _fundSheetCapacity(sheet.getName()===CONFIG.SHEET_SNAPSHOT && _snapshotRoutingIsDedicated_()?sheet.getParent():ss);');
 edit('handlePrepareBackupCleanup','String(id) === String(source.getId())','String(id) === String(source.getId()) || String(id) === _activeSnapshotBinding_(source).storeId');
 edit('_cleanupCurrentSystemBackup','if (!record) return null;', "if (!record) return null;\n  if (record.source===CONFIG.SHEET_SNAPSHOT && _snapshotRoutingIsDedicated_()) return {deleted:false,reason:'SNAPSHOT_ARCHIVE_RETAINED'};");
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
 const cfg={version:1,mode:'DEDICATED',generation:1,ledgerId:'fixture-ledger-source',storeId:'fixture-snapshot-target',archiveId:'fixture-private-archive',gid:0};
 function setup({broken,wrongSource,drift,ackLost,badHeader,legacy=false,missing=false}={}){
   const current=legacy?{version:1,mode:'LEGACY',generation:0,ledgerId:cfg.ledgerId}:{...cfg,...broken};
   const kv=new Map(missing?[]:[['portfolio_active_snapshot_v1',JSON.stringify(current)]]), copies=new Map();
   const calls={legacy:0,copies:0,ledger:0,opens:[],writes:[]};
   const rows=[schema,['2026-10-01','005930','Fixture',1,1,1,10,10,9,900,'KRX','']];
   const archive={getId:()=>cfg.archiveId,getSheetById:id=>copies.get(id)};
   const original={getId:()=>wrongSource?'other-source-not-accepted':cfg.ledgerId,
    getSheetByName(name){if(name==='스냅샷'){calls.legacy++;if(legacy)return legacySheet;throw Error('LEGACY_SNAPSHOT_USED');}calls.ledger++;return null;}};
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
   const oldRow=rows[1].slice(); oldRow[7]=8;
   const legacySheet=make(original,[schema,oldRow],2);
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
 const installedButInactive=setup({legacy:true});
 assert.equal(installedButInactive.c.handleGetHistoryDetail('2026-10-01').items[0].evalAmt,8);
 assert.equal(installedButInactive.calls.opens.length,0);
 assert.ok(installedButInactive.calls.legacy>0);
 const lost=setup({missing:true});
 assert.equal(lost.c.handleGetHistoryDetail('2026-10-01').status,'error');
 assert.equal(lost.calls.legacy,0);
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
 // Keep the already verified owner controls present while HEAD is versioned.
 const owner=exactSnapshotOwnerOps(editor);
 assert.equal(exactSnapshotOwnerOps(published),null);
 const headBaseline=owner?editor.filter(f=>f!==owner):editor;
 const pub=files(published), head=files(headBaseline);
 assert.equal(pub.server.name,head.server.name);
 assert.equal(pub.server.source.replace(/\r\n/g,'\n'),head.server.source.replace(/\r\n/g,'\n'));
 const pubManifest='d3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242';
 const headManifest='f0b8e6f169658e55e134b38c4d7567cb58fb7a5e9835856427e18996be4e33ed';
 assert.equal(fingerprintCanonicalManifest(pub.manifest.source),pubManifest);
 assert.equal(fingerprintCanonicalManifest(head.manifest.source),headManifest);
 const source=composeSnapshotPromotionConsoleReview(pub.server.source.replace(/\r\n/g,'\n'),statusCandidate).source;
 const ownerFiles=owner?[{name:owner.name,type:owner.type,source:owner.source}]:[];
 // The operator file is not a client route. Neither doGet nor doPost delegates
 // to it; the pinned code must not refer to an operator entry point.
 if(owner)assert.ok(!/snapshotOps(?:Readiness|PauseLegacy|RecoverLegacy)|_snapshotOpsLegacyControl_/.test(source));
 return Object.freeze({baseVersion:version,serverSha:digest(source),pubManifest,headManifest,
  ownerOpsSha:owner?snapshotOwnerOpsSha:null,
  forVersioned:[...published.map(f=>f.type==='SERVER_JS'?{...f,source}:{...f}),...ownerFiles],
  forEditor:[...headBaseline.map(f=>f.type==='SERVER_JS'?{...f,source}:{...f}),...ownerFiles],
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

// Management-side review helper. An operator adapter must implement
// compareAndSet under the Apps Script lock and verify an active write pause.
// This module never reads a token, writes a property or resumes production.
export async function applyStagedSnapshotPointerReview({plan,receipt,readSetting,compareAndSet,expected,target,now}) {
 const id=/^[a-zA-Z0-9_-]{15,180}$/;
 const legacy={version:1,mode:'LEGACY',generation:expected?.generation,ledgerId:expected?.ledgerId};
 const next={version:1,mode:'DEDICATED',generation:legacy.generation+1,ledgerId:legacy.ledgerId,
  storeId:target?.storeId,archiveId:target?.archiveId,gid:target?.gid};
 const hashes={stage:digest(JSON.stringify(legacy)),destination:digest(JSON.stringify(next))};
 if(!Number.isSafeInteger(legacy.generation)||legacy.generation<0||
    !Number.isSafeInteger(next.generation)||!Number.isSafeInteger(next.gid)||next.gid<0||
    ![legacy.ledgerId,next.storeId,next.archiveId].every(x=>id.test(x??''))||
    new Set([legacy.ledgerId,next.storeId,next.archiveId]).size!==3||
    !verifySnapshotDualRuntimeReview(plan,receipt,now)||receipt.bindingSha!==hashes.stage||
    receipt.targetSha!==hashes.destination||typeof readSetting!=='function'||typeof compareAndSet!=='function')
   return {stage:'BLOCKED',pointerChanged:false,resumeAuthorized:false};
 const from=JSON.stringify(legacy),to=JSON.stringify(next);
 if(await readSetting()!==from)return {stage:'STALE',pointerChanged:false,resumeAuthorized:false};
 let attempted;
 try{attempted=await compareAndSet({expected:from,replacement:to,pausedAfter:receipt.drainedAt});}
 catch{return {stage:'UNSETTLED',pointerChanged:null,resumeAuthorized:false};}
 if(attempted===false)return {stage:'STALE',pointerChanged:false,resumeAuthorized:false};
 try{
  if(attempted!==true||await readSetting()!==to)
    return {stage:'UNSETTLED',pointerChanged:null,resumeAuthorized:false};
 }catch{return {stage:'UNSETTLED',pointerChanged:null,resumeAuthorized:false};}
 return {stage:'POINTER_CONFIRMED',pointerChanged:true,resumeAuthorized:false};
}

export async function checkStagedSnapshotPointerReview(){
 const h=s=>s.repeat(64), now=2e12+700000;
 const expected={version:1,mode:'LEGACY',generation:0,ledgerId:'fixture-ledger-staged'};
 const target={storeId:'fixture-dedicated-store',archiveId:'fixture-archive-store',gid:123};
 const from=JSON.stringify(expected);
 const to=JSON.stringify({version:1,mode:'DEDICATED',generation:1,ledgerId:expected.ledgerId,...target});
 const plan={serverSha:h('a'),pubManifest:h('b'),headManifest:h('c'),baseVersion:376,requiresMaintenance:true};
 const base={sourceSha:plan.serverSha,bindingSha:digest(from),targetSha:digest(to),projectSha:h('f'),observedAt:now};
 const receipt={bindingSha:base.bindingSha,targetSha:base.targetSha,projectSha:base.projectSha,
   version:377,activeVersion:377,drainedAt:now-1000,gateMode:'DRAINING',activeWriters:0,
   continuousFileLock:true,backupVerified:true,appNoticePaused:true,writeIntents:0,
   editor:{...base,kind:'EDITOR_HEAD',manifestSha:plan.headManifest,evidence:'fixture-editor'},
   published:{...base,kind:'PUBLISHED_VERSIONED',manifestSha:plan.pubManifest,evidence:'fixture-web'}};
 let value=from,calls=0;
 const apply=(settings={})=>applyStagedSnapshotPointerReview({plan,receipt,expected,target,now,
  readSetting:()=>value,compareAndSet:req=>{
    calls++;
    assert.equal(req.pausedAfter,receipt.drainedAt);
    if(value!==req.expected)return false;
    value=req.replacement;return true;
  },...settings});
 assert.equal((await apply({receipt:{...receipt,activeVersion:376}})).stage,'BLOCKED');
 assert.equal((await apply({target:{...target,storeId:target.archiveId}})).stage,'BLOCKED');
 assert.equal(calls,0);
 assert.deepEqual(await apply(),{stage:'POINTER_CONFIRMED',pointerChanged:true,resumeAuthorized:false});
 assert.equal(value,to);
 assert.equal((await apply()).stage,'STALE');
 assert.equal(calls,1);
 value=from;
 assert.equal((await apply({compareAndSet(){value=to;throw Error('ACK_LOST');}})).stage,'UNSETTLED');
 assert.equal((await apply()).stage,'STALE');
 assert.equal(calls,1);
 return {sharedPointerOnly:true,noAutomaticResume:true,productionWrites:0};
}

// Apps Script editor-only activation. No HTTP route, no Sheets writes, no
// credential access. The caller must first install both versions in LEGACY
// mode and independently enter the reviewed proof during the paused window.
const promotionConsole=String.raw`
function snapshotPromotePreparedStorage() {
  var lock=LockService.getScriptLock(), own=lock.hasLock();
  if(!own)lock.waitLock(30000);
  var previous=_issue507GateInside_;
  try {
    var p=PropertiesService.getScriptProperties(), key='portfolio_active_snapshot_v1',
        intentKey='portfolio_snapshot_promotion_intent_v1';
    var hash=function(value){
      return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value)
        .map(function(a){return ('0'+(a&255).toString(16)).slice(-2);}).join('');
    };
    var hex=function(v){return typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);};
    var id=function(v){return typeof v==='string'&&/^[a-zA-Z0-9_-]{15,180}$/.test(v);};
    var oldRaw=p.getProperty(key);
    var a=JSON.parse(p.getProperty('portfolio_snapshot_promotion_approval_v1')||'null');
    var active=String(Session.getActiveUser().getEmail()||'').trim().toLowerCase();
    var effective=String(Session.getEffectiveUser().getEmail()||'').trim().toLowerCase();
    if(!a||!active||active!==effective||hash(active)!==a.owner||
       !id(a.projectId)||ScriptApp.getScriptId()!==a.projectId||
       !hex(a.expectedSetting)||hash(oldRaw||'')!==a.expectedSetting||
       !hex(a.correctedSignature)||!hex(a.legacySignature)||
       a.rows!==283||!id(a.runId)||!Number.isSafeInteger(a.expiresAt)||
       Date.now()>=a.expiresAt||a.expiresAt-Date.now()>900000)
       throw Error('SNAPSHOT_PROMOTION_UNAPPROVED');
    if(p.getProperty(intentKey))throw Error('SNAPSHOT_PROMOTION_RESULT_UNSETTLED');
    var d=_issue507AssertDrain_(), expected=a.drainAt;
    if(d.barrierAt!==expected||d.activeCount!==0)
      throw Error('SNAPSHOT_PROMOTION_NOT_DRAINED');
    var current=JSON.parse(oldRaw);
    var target={version:1,mode:'DEDICATED',generation:current.generation+1,ledgerId:current.ledgerId,
      storeId:a.storeId,archiveId:a.archiveId,gid:a.gid};
    var next=JSON.stringify(target);
    if(current.mode!=='LEGACY'||current.version!==1||
       !Number.isSafeInteger(current.generation)||current.generation<0||
       !Number.isSafeInteger(target.generation)||!Number.isSafeInteger(a.gid)||a.gid<0||
       !Number.isSafeInteger(a.archiveGid)||a.archiveGid<0||
       ![target.ledgerId,target.storeId,target.archiveId].every(id)||
       new Set([target.ledgerId,target.storeId,target.archiveId]).size!==3||
       a.stageReadHead!==a.stageReadPublished||a.stageReadHead!==a.candidateSource||
       !hex(a.candidateSource)||a.targetSetting!==hash(next)||
       a.writePauseVerified!==true||a.appNoticeVerified!==true)
      throw Error('SNAPSHOT_PROMOTION_TARGET_UNVERIFIED');
    _issue507GateInside_=true;
    var currentBook=getss();
    if(currentBook.getId()!==target.ledgerId)throw Error('SNAPSHOT_PROMOTION_SOURCE_MISMATCH');
    var legacy=currentBook.getSheetByName(CONFIG.SHEET_SNAPSHOT);
    function open(bookId,gid){
      var book=SpreadsheetApp.openById(bookId);
      var tab=book&&book.getSheetById(gid);
      if(!book||book.getId()!==bookId||!tab||tab.getSheetId()!==gid||
        tab.getName()!==CONFIG.SHEET_SNAPSHOT||tab.getLastColumn()!==12||
        tab.getParent().getId()!==bookId)
        throw Error('SNAPSHOT_PROMOTION_TABLE_MISMATCH');
      return tab;
    }
    var corrected=open(target.storeId,a.gid), backup=open(target.archiveId,a.archiveGid);
    if(!legacy||_sheetContentSignature(legacy)!==a.legacySignature||
       _sheetContentSignature(corrected)!==a.correctedSignature||
       _sheetContentSignature(backup)!==a.correctedSignature)
      throw Error('SNAPSHOT_PROMOTION_DATA_MISMATCH');
    if(Date.now()>=a.expiresAt||p.getProperty(key)!==oldRaw||_issue507AssertDrain_().barrierAt!==expected)
       throw Error('SNAPSHOT_PROMOTION_PRECHECK_EXPIRED');
    var intent=JSON.stringify({run:a.runId,target:a.targetSetting,phase:'INTENT'});
    p.setProperty(intentKey,intent);
    if(p.getProperty(intentKey)!==intent)throw Error('SNAPSHOT_PROMOTION_INTENT_UNVERIFIED');
    p.setProperty(key,next);
    if(p.getProperty(key)!==next)throw Error('SNAPSHOT_PROMOTION_READBACK_UNVERIFIED');
    p.setProperty(intentKey,JSON.stringify({run:a.runId,target:a.targetSetting,phase:'POINTER_COMMITTED'}));
    return {stage:'POINTER_COMMITTED',gateMode:'DRAINING',financialWrites:0,resumeAllowed:false};
  } finally {
    _issue507GateInside_=previous;
    if(!own)lock.releaseLock();
  }
}
`;

const dedicatedResumeConsole=String.raw`
// Editor only. No HTTP route and no financial data write.
function snapshotResumePreparedStorage() {
  var lock=LockService.getScriptLock(), own=lock.hasLock();
  if(!own)lock.waitLock(30000);
  var previous=_issue507GateInside_;
  try{
    var p=PropertiesService.getScriptProperties();
    var hash=function(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value)
      .map(function(a){return ('0'+(a&255).toString(16)).slice(-2);}).join('');};
    var pointerKey='portfolio_active_snapshot_v1';
    var receiptKey='portfolio_snapshot_resume_receipt_v1';
    var journalKey='portfolio_snapshot_resume_intent_v1';
    var raw=p.getProperty(pointerKey), rawReceipt=p.getProperty(receiptKey);
    var current=JSON.parse(raw||'null');
    var evidence=JSON.parse(rawReceipt||'null');
    var intent=JSON.parse(p.getProperty('portfolio_snapshot_promotion_intent_v1')||'null');
    var active=String(Session.getActiveUser().getEmail()||'').trim().toLowerCase();
    var effective=String(Session.getEffectiveUser().getEmail()||'').trim().toLowerCase();
    var now=Date.now();
    if(!current||current.version!==1||current.mode!=='DEDICATED'||!Number.isSafeInteger(current.generation)||current.generation<1||
       !evidence||!active||active!==effective||hash(active)!==evidence.owner||
       evidence.project!==ScriptApp.getScriptId()||
       !intent||intent.phase!=='POINTER_COMMITTED'||intent.run!==evidence.run||
       intent.target!==hash(raw)||evidence.target!==intent.target||
       !/^[a-f0-9]{64}$/.test(evidence.correctedSignature||'')||
       evidence.webAndEditorVerified!==true||evidence.appShowsPaused!==true||
       evidence.dedicatedFileWritable!==true||evidence.previousFileLockRestored!==true||
       !Number.isSafeInteger(evidence.checkedAt)||evidence.checkedAt>now||now-evidence.checkedAt>60000)
       throw Error('SNAPSHOT_REOPEN_RECEIPT_UNVERIFIED');
    var d=_issue507AssertDrain_();
    if(d.barrierAt!==evidence.barrierAt||d.activeCount!==0||evidence.checkedAt<d.barrierAt)
       throw Error('SNAPSHOT_REOPEN_DRAIN_UNVERIFIED');
    var existing=JSON.parse(p.getProperty(journalKey)||'null');
    if(existing&&(existing.phase!=='OPEN_CONFIRMED'||existing.generation>=current.generation))
       throw Error('SNAPSHOT_REOPEN_PRIOR_RESULT_UNSETTLED');
    _issue507GateInside_=true;
    var root=getss();
    var destination=root&&_activeSnapshotSheet_(root,CONFIG.SHEET_SNAPSHOT);
    if(!root||root.getId()!==current.ledgerId||!destination||destination.getParent().getId()!==current.storeId||
       destination.getSheetId()!==current.gid||_sheetContentSignature(destination)!==evidence.correctedSignature)
       throw Error('SNAPSHOT_REOPEN_DESTINATION_CHANGED');
    if(p.getProperty(pointerKey)!==raw||p.getProperty(receiptKey)!==rawReceipt||
       _issue507AssertDrain_().barrierAt!==d.barrierAt||Date.now()-evidence.checkedAt>60000)
       throw Error('SNAPSHOT_REOPEN_PRECHECK_EXPIRED');
    var record={run:evidence.run,target:evidence.target,generation:current.generation,phase:'OPEN_PENDING'};
    p.setProperty(journalKey,JSON.stringify(record));
    if(p.getProperty(journalKey)!==JSON.stringify(record))throw Error('SNAPSHOT_REOPEN_INTENT_UNVERIFIED');
    issue507ResumeWriters_();
    if(_issue507GateRead_(p).mode!=='OPEN'||p.getProperty(pointerKey)!==raw)
       throw Error('SNAPSHOT_REOPEN_OUTCOME_UNVERIFIED');
    record.phase='OPEN_CONFIRMED';
    p.setProperty(journalKey,JSON.stringify(record));
    if(p.getProperty(journalKey)!==JSON.stringify(record))throw Error('SNAPSHOT_REOPEN_RECEIPT_UNVERIFIED');
    return {stage:'SNAPSHOT_OPEN_DEDICATED',generation:current.generation,financialWrites:0};
  } finally{_issue507GateInside_=previous;if(!own)lock.releaseLock();}
}
`;

export function composeSnapshotPromotionConsoleReview(source,statusCandidate){
 const cutover=composeSnapshotStorageCutoverReview(source,{statusCandidate});
 const code=withSnapshotWorkerOperatingBudget(cutover.source)+'\n'+promotionConsole+'\n'+dedicatedResumeConsole;
 return {compiled:new vm.Script(code),source:code,productionWrites:0,deployAuthorized:false};
}

export function checkSnapshotPromotionConsoleReview(source) {
 const {compiled}=composeSnapshotPromotionConsoleReview(source);
 const project='fixture-project-verified', who='fixture-user@example.invalid', now=2e12;
 const ledgerId='fixture-ledger-source',storeId='fixture-active-store',archiveId='fixture-archive-book';
 const base=JSON.stringify({version:1,mode:'LEGACY',generation:0,ledgerId});
 const next=JSON.stringify({version:1,mode:'DEDICATED',generation:1,ledgerId,storeId,archiveId,gid:21});
 const pointer='portfolio_active_snapshot_v1',approval='portfolio_snapshot_promotion_approval_v1';
 const approvalData={owner:digest(who),projectId:project,expectedSetting:digest(base),targetSetting:digest(next),
   rows:283,runId:'fixture-promote-001',expiresAt:now+600000,drainAt:now-480000,
   legacySignature:'c'.repeat(64),correctedSignature:'d'.repeat(64),
   candidateSource:'e'.repeat(64),stageReadHead:'e'.repeat(64),stageReadPublished:'e'.repeat(64),
   storeId,archiveId,gid:21,archiveGid:21,writePauseVerified:true,appNoticeVerified:true};
 function fixture({patch={},user=who,wrongBackup=false,notDrained=false,lost=false}={}){
  let writes=[],held=false;
  const entries=new Map([[pointer,base],[approval,JSON.stringify({...approvalData,...patch})]]);
  const original={getId:()=>ledgerId,getSheetByName:()=>({signature:approvalData.legacySignature})};
  const make=(id,signature)=>{const book={getId:()=>id,getSheetById:gid=>gid===21?tab:null};
    const tab={getName:()=> '스냅샷',getSheetId:()=>21,getLastColumn:()=>12,getParent:()=>book,signature};
    return book;};
  const target=make(storeId,approvalData.correctedSignature);
  const backup=make(archiveId,wrongBackup?'f'.repeat(64):approvalData.correctedSignature);
  const props={getProperty:k=>entries.get(k),setProperty(k,v){
    entries.set(k,v);writes.push(k);
    if(k===pointer&&lost)throw Error('FIXTURE_ACK_LOST');
  }};
  const c=vm.createContext({Date:class extends Date{static now(){return now;}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_,value)=>Array.from(createHash('sha256').update(value).digest())},
    PropertiesService:{getScriptProperties:()=>props},
    LockService:{getScriptLock:()=>({hasLock:()=>held,waitLock(){held=true;},releaseLock(){held=false;}})},
    Session:{getActiveUser:()=>({getEmail:()=>user}),getEffectiveUser:()=>({getEmail:()=>who})},
    ScriptApp:{getScriptId:()=>project}, SpreadsheetApp:{openById:id=>id===storeId?target:id===archiveId?backup:null}});
  compiled.runInContext(c);
  c.getss=()=>original;
  c._sheetContentSignature=sh=>sh.signature;
  c._issue507AssertDrain_=()=>{
    if(notDrained)throw Error('FIXTURE_NOT_DRAINED');
    return {activeCount:0,barrierAt:approvalData.drainAt};
  };
  return {run:()=>c.snapshotPromotePreparedStorage(),entries,writes};
 }
 const normal=fixture();
 const outcome=normal.run();
 assert.equal(outcome.stage,'POINTER_COMMITTED');
 assert.equal(outcome.gateMode,'DRAINING');
 assert.equal(outcome.resumeAllowed,false);
 assert.equal(normal.entries.get(pointer),next);
 assert.equal(normal.writes.filter(k=>k===pointer).length,1);
 assert.throws(normal.run,/SNAPSHOT_PROMOTION_UNAPPROVED|RESULT_UNSETTLED/);
 for(const [scenario,reason] of [[{user:'someone@example.invalid'},/UNAPPROVED/],
   [{patch:{stageReadHead:'a'.repeat(64)}},/TARGET_UNVERIFIED/],
   [{patch:{expiresAt:now}},/UNAPPROVED/],[{wrongBackup:true},/DATA_MISMATCH/],[{notDrained:true},/NOT_DRAINED/]]){
  const test=fixture(scenario);
  assert.throws(test.run,reason);
  assert.equal(test.writes.length,0);
  assert.equal(test.entries.get(pointer),base);
 }
 const lost=fixture({lost:true});
 assert.throws(lost.run,/ACK_LOST/);
 assert.throws(lost.run,/UNAPPROVED|RESULT_UNSETTLED/);
 assert.equal(lost.writes.filter(k=>k===pointer).length,1);
 const openKeys=['portfolio_snapshot_resume_receipt_v1','portfolio_snapshot_resume_intent_v1'];
 function reopened({wrong=false,lostAck=false,stale=false}={}){
  const entries=new Map([[pointer,next],['portfolio_snapshot_promotion_intent_v1',
   JSON.stringify({run:approvalData.runId,target:digest(next),phase:'POINTER_COMMITTED'})]]);
  const signature=approvalData.correctedSignature;
  entries.set(openKeys[0],JSON.stringify({run:approvalData.runId,project,owner:digest(who),
   target:digest(next),barrierAt:approvalData.drainAt,checkedAt:now-(stale?61000:500),
   correctedSignature:signature,webAndEditorVerified:true,appShowsPaused:true,
   dedicatedFileWritable:true,previousFileLockRestored:true}));
  let open=false, calls=0;
  const c=vm.createContext({Date:class extends Date{static now(){return now;}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_,value)=>Array.from(createHash('sha256').update(value).digest())},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>entries.get(k),setProperty:(k,v)=>entries.set(k,v)})},
    LockService:{getScriptLock:()=>({hasLock:()=>false,waitLock(){},releaseLock(){}})},
    Session:{getActiveUser:()=>({getEmail:()=>who}),getEffectiveUser:()=>({getEmail:()=>who})},
    ScriptApp:{getScriptId:()=>project}});
  compiled.runInContext(c);
  c.getss=()=>({getId:()=>ledgerId});
  c._activeSnapshotSheet_=()=>({getParent:()=>({getId:()=>wrong?ledgerId:storeId}),getSheetId:()=>21});
  c._sheetContentSignature=()=>signature;
  c._issue507AssertDrain_=()=>{if(open)throw Error('FIXTURE_NOT_DRAINED');
    return {activeCount:0,barrierAt:approvalData.drainAt};};
  c._issue507GateRead_=()=>({mode:open?'OPEN':'DRAINING'});
  c.issue507ResumeWriters_=()=>{calls++;open=true;if(lostAck)throw Error('FIXTURE_REOPEN_ACK_LOST');};
  return {invoke:()=>c.snapshotResumePreparedStorage(),count:()=>calls,entries};
 }
 const success=reopened();
 assert.equal(success.invoke().stage,'SNAPSHOT_OPEN_DEDICATED');
 assert.equal(success.count(),1);
 assert.equal(JSON.parse(success.entries.get(openKeys[1])).phase,'OPEN_CONFIRMED');
 for(const flags of [{wrong:true},{stale:true}]){
  const rejected=reopened(flags);assert.throws(rejected.invoke,/SNAPSHOT_REOPEN_/);assert.equal(rejected.count(),0);
 }
 const unclear=reopened({lostAck:true});assert.throws(unclear.invoke,/ACK_LOST/);assert.throws(unclear.invoke);
 assert.equal(unclear.count(),1);
 assert.equal(JSON.parse(unclear.entries.get(openKeys[1])).phase,'OPEN_PENDING');
 return {pointerWritesFixtureOnly:1,productionWrites:0};
}
