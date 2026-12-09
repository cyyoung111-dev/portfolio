import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const sha='34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
const header=['날짜','종목코드','종목명','수량','매수단가','매수원금','평가단가','평가금액','손익','수익률(%)','평가단가소스','저장일시'];
const anchored=[
 ['_collectDailySnapshotDates','ss.getSheetByName(sheetName)',1],
 ['_buildSnapshotRangeReadContext','ss.getSheetByName(name)',1],
 ['_collectTradeSnapshotWorkerDates_','ss.getSheetByName(spec[0])',2],
 ['_collectTradeSnapshotWorkerDates_','ss.getSheetByName(meta[0])',1]
];
const direct=['handleGetHistory','handleGetHistoryDetail','_readRawSnapshotRowsByDate',
 '_readSnapshotRowsByDate','_latestConfirmedSnapshotDate','runPendingTradeSnapshotRebuild','writeSnapshotRows'];
// Review only: this composer is callable only from a local Node VM. It does
// not expose a deployment artifact or contain any production file identifier.
function compose(source){
 if(createHash('sha256').update(source).digest('hex')!==sha)throw Error('SNAPSHOT_WORKER_SOURCE_DRIFT');
 const edits=new Map();
 function inFunction(name,before,after,count){
   const start=source.indexOf('\nfunction '+name+'(');
   assert.notEqual(start,-1,name);
   const next=source.indexOf('\nfunction ',start+1), end=next<0?source.length:next;
   const key=start+':'+end;
   let body=edits.get(key)?.body??source.slice(start,end);
   assert.equal(body.split(before).length-1,count,name+': '+before);
   body=body.replaceAll(before,after);
   edits.set(key,{start,end,body});
 }
 for(const name of direct)inFunction(name,'ss.getSheetByName(CONFIG.SHEET_SNAPSHOT)',
   '__snapshotReviewSheet_(ss, CONFIG.SHEET_SNAPSHOT)',1);
 for(const [name,access,count] of anchored)inFunction(name,access,
   '__snapshotReviewSheet_(ss, '+access.slice('ss.getSheetByName('.length,-1)+')',count);
 inFunction('_buildSnapshotRangeReadContext','ss: { getSheetByName: sheetView }',
   'ss: __snapshotReviewView_({ getSheetByName: sheetView })',1);
 inFunction('_collectTradeSnapshotWorkerDates_','JSON.stringify([from,to,day,revision,shape])',
   'JSON.stringify([from,to,day,revision,shape,__snapshotReviewIdentity_()])',1);
 // Missing target never creates or repairs the original workbook.
 const oldCreate=[
  'if (!sh) {',
  '      if (!newRows.length) return;',
  '      sh = ss.insertSheet(CONFIG.SHEET_SNAPSHOT);',
  '      _setCodeColumnText(sh, 2);',
  "      sh.getRange(1,1,1,colSize).setValues(header);",
  "      sh.getRange(1,1,1,colSize).setBackground('#0d1117').setFontColor('#94a3b8').setFontWeight('bold');",
  '      if (newRows.length > 0) sh.getRange(2, 1, newRows.length, colSize).setValues(_normalizeCodeRows(newRows, 1));',
  '      if (newRows.length > 0) _touchSnapshotIntegritySourceRevision({ date: normDate });',
  '      return;',
  '    }'
 ].join('\n');
 inFunction('writeSnapshotRows',oldCreate,"if (!sh) throw Error('SNAPSHOT_TARGET_UNAVAILABLE');",1);
 // Existing-date writes need independent evidence, not a reused backup of
 // the legacy tab. Never add these backups to the original cleanup registry.
 inFunction('writeSnapshotRows','snapshotBackupRecord = _backupSnapshotBeforeWrite(ss, sh, scopedFundRead === true);',
   '__snapshotReviewBackup_(ss, sh, normDate);',1);
 // The deployed v376 transport throws a bare admission error; the review
 // maps only a blocked snapshot save to a structured response. It never
 // bypasses the gate for writes or exposes permission proof to the browser.
 inFunction('doPost',"return _issue507GateInvoke_('doPost', _dispatchPortfolioPost_, this, [params]);",[
   "try { return _issue507GateInvoke_('doPost', _dispatchPortfolioPost_, this, [params]); }",
   "    catch (error) {",
   "      if (params.action !== 'saveSnapshot' || String(error.message) !== 'GATE_MAINTENANCE') throw error;",
   "      _issue507GateInside_ = true;",
   "      try {",
   "        if (!String(PropertiesService.getScriptProperties().getProperty('access_token') || '').trim() || !_isAuthorizedRequest(params)) return jsonError('인증 실패');",
   "        return jsonError('점검 중 · 저장과 전체 동기화를 잠시 멈췄습니다', {code:'GATE_MAINTENANCE'});",
   "      } finally { _issue507GateInside_ = false; }",
   "    }"
 ].join('\n'),1);
 return [...edits.values()].sort((a,b)=>b.start-a.start)
   .reduce((out,e)=>out.slice(0,e.start)+e.body+out.slice(e.end),source);
}

// Node review only; proof of the control flow, not Google permissions, latency,
// retention, or runtime exclusivity. Native Sheet.copyTo accepts another book.
function requireCopiedPreimage({original, sheet, backupBook, runId, day, props, flush}) {
 if(!backupBook || !/^[a-zA-Z0-9_-]+$/.test(runId) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    new Set([original.getId(),sheet.getParent().getId(),backupBook.getId()]).size!==3)
    throw Error('SNAPSHOT_CROSS_WORKBOOK_BACKUP_UNVERIFIED');
 const key='snapshot_review_backup_v1|'+sheet.getParent().getId()+'|'+sheet.getSheetId()+'|'+day+'|'+runId;
 // No duplicate external calls after an uncertain copy or before recovery.
 if(props.getProperty(key))throw Error('SNAPSHOT_BACKUP_RECEIPT_EXISTS');
 const image=sh=>{
   const rows=sh.getLastRow(),cols=sh.getLastColumn();
   assert.ok(rows>1&&cols===12,'SNAPSHOT_BACKUP_SHAPE');
   const range=sh.getRange(1,1,rows,cols), values=range.getValues(), forms=range.getFormulas();
   assert.ok([values,forms].every(x=>x.length===rows&&x.every(r=>r.length===cols)),'SNAPSHOT_BACKUP_INCOMPLETE');
   return createHash('sha256').update(JSON.stringify([rows,cols,values,forms])).digest('hex');
 };
 const pre=image(sheet);
 props.setProperty(key,JSON.stringify({state:'COPY_PENDING',target:backupBook.getId(),pre}));
 const copy=sheet.copyTo(backupBook);
 flush();
 const id=copy.getSheetId(), observed=backupBook.getSheetById(id);
 if(!observed||observed.getSheetId()!==id||observed.getParent().getId()!==backupBook.getId()||
    image(observed)!==pre||image(sheet)!==pre)throw Error('SNAPSHOT_BACKUP_READBACK_MISMATCH');
 props.setProperty(key,JSON.stringify({state:'VERIFIED',target:backupBook.getId(),id,pre}));
}
function startReview(source, cfg={}){
 const day='2026-10-01', oldDay='2026-09-30', old=[oldDay,'005930','Fixture',1,1,1,8,8,7,700,'KRX',''];
 const planned=[day,'005930','Fixture',1,1,1,10,10,9,900,'KRX',''];
 const raw=[[...header],[...old]];
 const edits=[], legacyCalls=[], sourceRead=[], backupAttempts=[];
 const storage=cfg.storage??new Map();
 let lock=false, now=Date.now(), sequence=0;
 const ids={original:'fixture-original',active:'fixture-snapshot',sheet:54};
 const sourceId=cfg.sourceId??ids.original;
 const original={getId:()=>sourceId,getSheetByName(name){
   if(name==='스냅샷'){legacyCalls.push(name);throw Error('LEGACY_SNAPSHOT_TOUCHED');}
   sourceRead.push(name);return null;
 }};
 const view=new WeakSet();
 const sheet={
  getSheetId:()=>cfg.sheetId??ids.sheet,getName:()=>cfg.title??'스냅샷',
  getParent:()=>({getId:()=>ids.active}),
  copyTo(book){
   backupAttempts.push(book.getId());
   const cells=raw.map(r=>[...r]);
   if(cfg.backup==='bad')cells[1][3]=999;
   const sh={getSheetId:()=>950,getParent:()=>book,getLastRow:()=>cells.length,
    getLastColumn:()=>12,getRange:()=>({getValues:()=>cells,
     getFormulas:()=>cells.map(()=>Array(12).fill(''))})};
   copies.set(950,sh);
   if(cfg.backup==='ackLost')throw Error('COPY_ACK_LOST');
   return sh;
  },
  getLastRow:()=>raw.length,getLastColumn:()=>12,getMaxRows:()=>9999,
  getRange(r,c,h,w){return {
   getValues:()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>raw[r-1+i]?.[c-1+j]??'')),
   getFormulas:()=>Array.from({length:h},()=>Array(w).fill('')),
   setValues(rows){edits.push({r,c,rows:JSON.parse(JSON.stringify(rows))});
    rows.forEach((row,i)=>{raw[r-1+i]??=Array(12).fill('');row.forEach((value,j)=>{raw[r-1+i][c-1+j]=value;});});}
  };}};
 if(cfg.badHeader)raw[0][0]='wrong';
 const props={getProperty:k=>storage.get(k)??null,setProperty:(k,v)=>storage.set(k,v),
  deleteProperty:k=>storage.delete(k),getProperties:()=>Object.fromEntries(storage)};
 const copies=new Map();
 const backupBook=cfg.backup?{getId:()=>cfg.backup==='same'?ids.active:'fixture-private-backup',
  getSheetById:i=>copies.get(i)}:null;
 const identity=()=>JSON.stringify([ids.active,ids.sheet]);
 let proved=false;
 const context=vm.createContext({
   Date:class extends Date{static now(){return now;}},Logger:{log(){}},SpreadsheetApp:{flush(){},getActiveSpreadsheet:()=>original},
   PropertiesService:{getScriptProperties:()=>props},
   LockService:{getScriptLock:()=>({tryLock(){if(lock)return false;lock=true;return true;},
    hasLock:()=>lock,waitLock(){assert.equal(lock,false);lock=true;},releaseLock(){lock=false;}})},
   Utilities:{getUuid:()=> 'fixture-run-'+(++sequence),DigestAlgorithm:{SHA_256:'SHA-256'},
    computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest())},
   __snapshotReviewIdentity_:identity,
   __snapshotReviewBackup_:(book,sh,t)=>requireCopiedPreimage({
    original:book,sheet:sh,backupBook,runId:'fixture-operation',day:t,props,flush(){}}),
   __snapshotReviewView_:v=>{view.add(v);return v;},
   __snapshotReviewSheet_:(ss,name)=>{
    if(name!=='스냅샷'||view.has(ss))return ss.getSheetByName(name);
    if(ss.getId()!==ids.original||ids.original===ids.active||
       cfg.openDocumentId&&cfg.openDocumentId!==ids.active||
       sheet.getSheetId()!==ids.sheet||sheet.getName()!=='스냅샷')throw Error('SNAPSHOT_BINDING_MISMATCH');
    if(!proved){
     assert.deepEqual(sheet.getRange(1,1,1,12).getValues()[0],header,'SNAPSHOT_HEADER_MISMATCH');
     proved=true;
    }
    return sheet;
   }
 });
 vm.runInContext(compose(source),context);
 // Gate/journal isolation is a different CI suite. The provider below supplies
 // a fake ledger calculation; the real worker, date scan, writer, scoped
 // write/readback and browser history handlers all run from v376.
 context._issue507GateInside_=true;
 context._markSnapshotBackupStatus=()=>{};
 Object.assign(context,{
  today:()=> '2026-12-09',jsonOk:x=>({status:'ok',...x}),jsonError:(e,extra)=>({status:'error',message:e,...extra}),
  _tradeLedgerWriteUnverified_:()=>false,
  _detectExternalTradeLedgerChanges_:ss=>{assert.equal(ss,original);return {state:'STABLE'};},
  _readFundUnits:ss=>{assert.equal(ss,original);return [];},
  _setCodeColumnText:sh=>{assert.equal(sh,sheet);},
  _touchSnapshotIntegritySourceRevision:()=>{},
  _recordPortfolioSyncSnapshotCompletion_:ss=>{assert.equal(ss,original);},
  _getSnapshotIntegritySourceRevision:()=>0,
  _snapshotIntegrityDateRevisions:()=>({}),
  _currentNonTradeSnapshotHoldingNames:()=>({}),
  _readSettingsMap:()=>({}),
  _buildSnapshotRowsFromTradeAndPriceHistory:(ss,t)=>{assert.equal(ss,original);assert.equal(t,day);return [[...planned]];},
  _diagnoseTradeSnapshotWorkerDate_:(ss,t)=>{
   const captured=context._buildSnapshotRangeReadContext(ss,{});
   const scoped=context._readRawSnapshotRowsByDate(captured.ss,t);
   return {status:scoped.length?'VALID':'PARTIAL',storedRows:scoped,expectedRows:[planned],
    expectedRowCount:1,storedRowCount:scoped.length,duplicateKeys:[],sourceDataErrors:[]};
  }
 });
 return {context,day,oldDay,planned,raw,edits,legacyCalls,sourceRead,storage,original,sheet,backupAttempts,advance:ms=>{now+=ms;}};
}
function verifyManualSave(source){
 const f=startReview(source,{backup:'valid'});
 const c=f.context, props=f.storage;
 const origLookup=f.original.getSheetByName;
 const trade=[f.oldDay,'buy','fixture','Fixture','005930',1,1,'주식','','',''];
 f.original.getSheetByName=name=>name===c.CONFIG.SHEET_TRADES?{
   getLastRow:()=>2,getLastColumn:()=>11,getRange:()=>({getValues:()=>[[...trade]]})
 }:origLookup(name);
 c.getCodeItems=ss=>{assert.equal(ss,f.original);return [{name:'Fixture',code:'005930'}];};
 props.set('access_token','fixture-token');
 const invoke=(date=f.day,qty=1,token='fixture-token',price=10)=>{
  // Same URL-encoded body accepted by the deployed saveSnapshot handler.
  const data=encodeURIComponent(JSON.stringify([{code:'005930',name:'Fixture',qty,
    costAmt:1,evalAmt:price,pnl:price-1,pct:(price-1)*100,source:'MANUAL'}]));
  return c.doPost({postData:{contents:new URLSearchParams({action:'saveSnapshot',date,data,accessToken:token}).toString()}});
 };
 const status=()=>c.doGet({parameter:{action:'getWriterGateStatus',accessToken:'fixture-token'}});
 // Real GAS admission, authentication, ledger validation, scoped writer and
 // readback, not mocks of the handlers. Local-only gate rollout is synthetic.
 c._issue507GateInside_=false;
 assert.equal(invoke(f.day,1,'invalid').status,'error');
 assert.equal(f.edits.length,0);
 assert.match(invoke(f.day,2).message,/원장 수량/);
 assert.equal(f.edits.length,0);
 const saved=invoke(); assert.equal(saved.status,'ok',JSON.stringify(saved));
 assert.equal(f.edits.length,1);
 assert.equal(c.handleGetHistoryDetail(f.day).items[0].evalAmt,10);
 const releaseId=vm.runInContext('ISSUE507_GATE_RELEASE_ID',c);
 const gate='issue507_writer_gate_v1';
 props.set('issue507_writer_gate_rollout_v1',JSON.stringify({
  releaseId,oldDeploymentsDisabled:true,externalWritersBlocked:true,editorsBlocked:true,
  verifiedAt:vm.runInContext('Date.now()',c),legacyDrainEvidence:{kind:'EXECUTIONS_UI',
   scope:'ALL_PROJECT_ACTORS_AND_VERSIONS',terminalOnly:true,reference:'fixture only'}
 }));
 assert.equal(c.issue507BeginWriterDrain_().mode,'DRAINING');
 assert.equal(status().writerGate.mode,'DRAINING');
 assert.equal(invoke().code,'GATE_MAINTENANCE');
 assert.equal(invoke(f.day,1,'invalid').code,undefined);
 assert.throws(()=>c.runPendingTradeSnapshotRebuild(),/GATE_MAINTENANCE/);
 props.delete('access_token');
 assert.equal(invoke().code,undefined);
 props.set('access_token','fixture-token');
 assert.throws(()=>c.issue507ResumeWriters_(),/GATE_NOT_DRAINED/);
 assert.equal(f.edits.length,1);
 f.advance(420001);
 assert.equal(c.issue507WriterDrainStatus_().activeCount,0);
 assert.equal(invoke().code,'GATE_MAINTENANCE');
 assert.equal(c.issue507ResumeWriters_().mode,'OPEN');
 assert.equal(status().writerGate.mode,'OPEN');
 // A same-value save after reopening must not duplicate the original row.
 assert.equal(invoke().status,'ok');
 assert.equal(f.edits.length,1);
 const next='2026-10-02';
 assert.equal(invoke(next).status,'ok');
 assert.equal(f.edits.length,2);
 assert.equal(c.handleGetHistoryDetail(next).items[0].evalAmt,10);
 assert.equal(f.legacyCalls.length,0);
 assert.equal(Object.keys(JSON.parse(props.get(gate)).active).length,0);
}
export function runSeparateSnapshotWorkerReview(source){
 const f=startReview(source);
 // Force one newly known day without using a real ledger or computing any
 // private holdings. Simulated prices/date seeds use the original context.
 const prior=f.original.getSheetByName;
 f.original.getSheetByName=name=>{
   if(name===f.context.CONFIG.SHEET_PH)return {
     getLastRow:()=>2,getLastColumn:()=>6,getRange:()=>({getValues:()=>[[f.day]]})
   };
   return prior(name);
 };
 f.storage.set(f.context.TRADE_SNAPSHOT_REBUILD_PENDING_KEY,JSON.stringify({from:f.day}));
 assert.equal(f.context.handleGetHistoryDetail(f.day).items.length,0);
 const scanned=f.context._collectTradeSnapshotWorkerDates_(f.original,f.day,f.day,Date.now()+30000);
 assert.deepEqual(Object.keys(scanned.dates),[f.day]);
 // Latest stored date is the previous day. Let the fixture represent a target
 // already admitted by the production queue without changing that queue policy.
 f.context._latestConfirmedSnapshotDate=ss=>{assert.equal(ss,f.original);
  assert.ok(f.context.__snapshotReviewSheet_(ss,'스냅샷').getLastRow()>=2);return f.day;};
 const result=f.context.runPendingTradeSnapshotRebuild();
 assert.equal(result.status,'COMPLETED',JSON.stringify(result));
 assert.equal(result.processed,1);
 assert.equal(f.edits.length,1);
 assert.deepEqual(f.edits[0].rows,[f.planned]);
 assert.equal(f.context.handleGetHistoryDetail(f.day).items[0].evalAmt,10);
 assert.equal(f.context.handleGetHistory(f.oldDay,f.day).snapshots.length,2);
 assert.equal(f.context._readRawSnapshotRowsByDate(f.original,f.oldDay).length,1);
 assert.equal(f.legacyCalls.length,0);
 assert.ok(f.sourceRead.includes(f.context.FUND_NAV_SHEET));
 // Re-running cannot duplicate a successful write. A changed existing
 // date requires a cross-workbook recovery copy; it must stay untouched.
 assert.equal(f.context.runPendingTradeSnapshotRebuild().status,'IDLE');
 f.storage.set(f.context.TRADE_SNAPSHOT_REBUILD_PENDING_KEY,JSON.stringify({from:f.day}));
 assert.equal(f.context.runPendingTradeSnapshotRebuild().status,'COMPLETED');
 assert.equal(f.edits.length,1);
 assert.throws(()=>f.context.writeSnapshotRows(f.original,f.day,
   [[...f.planned.slice(0,7),11,...f.planned.slice(8)]],true),/CROSS_WORKBOOK_BACKUP_UNVERIFIED/);
 assert.equal(f.edits.length,1);
 for(const cfg of [{sourceId:'wrong'},{openDocumentId:'wrong'},{sheetId:2},{title:'wrong'},{badHeader:true}]){
   const g=startReview(source,cfg);
   assert.equal(g.context.handleGetHistory(f.oldDay,f.day).status,'error');
   assert.throws(()=>g.context.writeSnapshotRows(g.original,f.day,[g.planned],true),/SNAPSHOT_/);
   assert.equal(g.edits.length,0);
   assert.equal(g.legacyCalls.length,0);
 }
 const replacement=[...f.planned]; replacement[7]=11;
 for (const mode of ['valid','bad','ackLost','same']){
   const g=startReview(source,{backup:mode});
   g.context.writeSnapshotRows(g.original,g.day,[g.planned],true);
   const update=()=>g.context.writeSnapshotRows(g.original,g.day,[replacement],true);
   if(mode==='valid'){
     update();
     assert.equal(g.edits.length,2);
     assert.equal(g.context.handleGetHistoryDetail(g.day).items[0].evalAmt,11);
   }else{
     assert.throws(update,/SNAPSHOT_|ACK_LOST/);
     assert.equal(g.edits.length,1);
     assert.equal(g.context.handleGetHistoryDetail(g.day).items[0].evalAmt,10);
     if(mode!=='same')assert.throws(update,/SNAPSHOT_BACKUP_RECEIPT_EXISTS/);
   }
   assert.equal(g.backupAttempts.length,mode==='same'?0:1);
   assert.equal(g.legacyCalls.length,0);
 }
 // An old checkpoint must not follow a different storage identity even when
 // date, revision and dimensions are unchanged.
 const resume=startReview(source);
 const key='trade_snapshot_date_scan_v1';
 resume.storage.set(key,JSON.stringify({identity:'legacy',pass:12}));
 assert.equal(resume.context._collectTradeSnapshotWorkerDates_(resume.original,
   f.oldDay,f.day,0).complete,false);
 assert.equal(JSON.parse(resume.storage.get(key)).pass,0);
 assert.match(JSON.parse(resume.storage.get(key)).identity,/fixture-snapshot/);
 assert.throws(()=>startReview(source+'\n'),/SOURCE_DRIFT/);
 verifyManualSave(source);
 return {tests:'worker/history handoff, append and update, independent backup, lost ACK, mismatch, checkpoint invalidation, authenticated manual save, drain/resume',
  liveWrites:0,productionReady:false};
}
