// Combined replay using the original price fixture and exact production UI functions.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assertGasReleaseReady} from './deploy-gas.mjs';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {preparePcMobileStoredPriceRead} from './prepare-pc-mobile-stored-price-read.mjs';
import {preparePcMobileCombinedReview} from './prepare-pc-mobile-combined-review.mjs';

const {candidate,rollback:original,webPrice,webReceipt,manifest}=preparePcMobileCombinedReview();
const priceOnly=preparePcMobileStoredPriceRead(original).candidate;
assert.throws(()=>assertGasReleaseReady(candidate),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
assert.equal(manifest.deployAuthorized,false);
assert.equal(manifest.saveStateResolved,false);
const net=fs.readFileSync('src/web/features/settings/settings_net.js','utf8');
// v378 browser guard: exact output of reviewed 5c7a5263 generator on a4ef2a36c15271953376604fe699ea0b7c301da3.
// Owner-session PWA mode adds only an isolated launcher and three early
// read-only transport guards. Preserve the historical reviewed legacy source
// by reconstructing it byte-for-byte, and exercise the actual current client below.
const ownerStart=net.indexOf('// Issue #734: the legacy GitHub Pages client');
const ownerEnd=net.indexOf('// Local, bounded, privacy-safe timing diagnostics.');
const ownerGuard="  if (typeof window !== 'undefined' && window.PortfolioOwnerReadMode?.isActive() === true)\n    return { status:'error', errorCode:'OWNER_OPERATING_READ_ONLY', message:'독립 운영 조회 모드에서 기존 GAS 요청을 보내지 않습니다.' };\n";
assert.ok(ownerStart>=0&&ownerEnd>ownerStart,'owner mode source bounds');
assert.equal(net.split(ownerGuard).length,4,'owner mode exact transport guards');
const directReadLine='  if(p.action==="getOperatingProjection734")return method==="POST";\n';
assert.equal(net.split(directReadLine).length,2,'display route is POST-only and uniquely allowed');
const helper=net.slice(net.indexOf('function _issue734IsLegacyReadTarget_'),net.indexOf('function _issue734LegacyReadPolicy_'));
assert.match(helper,/_operatingProjectionRoute734/,'new per-request route guard');
const lowLevelFence=net.slice(net.indexOf('  const requestBase=String(url)'),net.indexOf('  const timeoutMs',net.indexOf('  const requestBase=String(url)')));
assert.match(lowLevelFence,/_issue734LegacyReadPolicy_/,'validate actual wire action');
const priorNet=net.replace(lowLevelFence,'').replace(helper,'').replaceAll('_issue734IsLegacyReadTarget_(targetUrl) &&','_issue734LegacyReadTargets_.has(targetUrl) &&')
 .replaceAll(/^\s*if\(typeof _invalidateHistoryConnection734_===.*_invalidateHistoryConnection734_\(\);\n/gm,'')
 .replace("  if(typeof _bindOperatingLegacyRead734_==='function')_bindOperatingLegacyRead734_();\n",'');
assert.equal(gitBlob(priorNet),'15c0dfc01514a95854a86ec10ed4af76ad5fb4e9','legacy transport outside approved changes');
const reviewedNet=(priorNet.slice(0,ownerStart)+priorNet.slice(ownerEnd)).replaceAll(ownerGuard,'').replace(directReadLine,'');
assert.equal(gitBlob(reviewedNet),'6494155ddf241f02b346f456b9c54d7c4da4723a','reviewed legacy transport source drift');
assert.equal(gitBlob(net),'9301f2af6ce9d89e2b726d3949e433c38f801f23','reviewed original-app transport source drift');
const fetch=webPrice;
assert.equal(gitBlob(candidate),manifest.candidate);
const client=net.slice(net.indexOf('function _recordLookupPerf'),net.indexOf('function saveGsheetUrl'))
  + '\n' + net.slice(net.indexOf('function getGsheetAccessToken'),net.indexOf('function saveGsheetAccessToken'))
  + '\n' + fetch.slice(fetch.indexOf('function _needsServerOnlyPriceLookup()'),fetch.indexOf('function startPricePolling()'))
  + '\n' + fetch.slice(fetch.indexOf('function _priceStatusLayout('),fetch.indexOf('function _pricePortfolioSummary('));
const receiptClient=webReceipt.slice(webReceipt.indexOf('async function previewPartialPortfolioStoredPricesReadOnly()'),
  webReceipt.indexOf('let _pcFailedTradeReceiptRepairBusy='));
const DAY='2026-12-04', TODAY='2026-12-08', token='fixture-token-never-persisted';
const makeHold=(code,qty=1,type='주식')=>[code,'NAME_NOT_IN_RESPONSE',qty,'',9000000,type,'ACCOUNT_NOT_IN_RESPONSE'];
const quote=(date,code,price,manual='')=>[date,code,'',price,manual];
const holdings=[makeHold('A005930'),makeHold('VT',3,'ETF'),makeHold('F00001',1,'펀드'),
  makeHold('F00088',1,'펀드'),makeHold('BRK.B'),makeHold('BRK-B'),makeHold('SOLD',0)];
const prices=[quote('2026-11-27','005930',1),quote('2026-11-28','005930',50000),
  quote('2026-12-03','005930',62000),quote('2026-12-03','A005930',63000,'manual'),
  quote(DAY,'VT',141.52),quote(DAY,'F00001',101000),quote(DAY,'F00088',99),
  quote(DAY,'BRK.B',500),quote(DAY,'BRK-B',501),quote('2026-12-05','VT',9999),quote(DAY,'SOLD',999),
  quote(DAY,'UNSAVED',9999),quote(DAY,'BAD',42),quote('2026-02-30','VT',1234)];
function rig(opts={}) {
  let propertyWrites=0, sheetWrites=0, reads=0, holdingsReads=0, gateReads=0, lock=0;
  const receiptStatus={textContent:''}, legacyStatus={textContent:''};
  const kind=opts.kind||'syncTradesV2',requestId='fixture-receipt-id-00001';
  const held=[makeHold('VT',3)];
  const heldData=JSON.stringify(held.map(([code,name,qty,,costAmt,assetType,acct])=>({code,name,qty,costAmt,assetType,acct})));
  const recordParams=Object.freeze({data:kind==='syncHoldings'?heldData:'[]',tradeLedgerProtocolVersion:'2',intents:'[]',expectedLedgerRevision:'a'.repeat(64),
    ...(opts.taintedJournal?{accessToken:'wrong',action:'saveSettings',includePartialReason:'0'}:{})});
  const localReceipt=Object.freeze({[requestId]:Object.freeze({
    attempted:true,completed:false,action:kind,id:requestId,params:opts.malformedReceiptParams===undefined?recordParams:opts.malformedReceiptParams})});
  let serverReceiptReads=0, admissions=0, legacyReads=0;
  let gen=22, epoch=5, tokenReads=0, postCount=0;
  const traffic=[],statuses=[],intent=[];
  const todayFmt=()=>TODAY;
  const gas=vm.createContext({
    Logger:{log:()=>{}}, Utilities:{formatDate:todayFmt,
      DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(_alg,value)=>[...createHash('sha256').update(String(value)).digest()]
    },
    PropertiesService:{getScriptProperties:()=>({
      getProperty(k){
        if(k==='access_token')return opts.noServerToken?'':(opts.rotateAuth&&++tokenReads>=2?'rotated':token);
        if(k==='issue507_writer_gate_v1'){
          gateReads++;
          if(opts.gate==='missing')return null;
          if(opts.gate==='invalid')return 'not json';
          const active=opts.gate==='active'?{'synthetic-01':{name:'writer',startedAt:1}}:{};
          return JSON.stringify({releaseId:gas.ISSUE507_GATE_RELEASE_ID,mode:opts.gate==='draining'?'DRAINING':'OPEN',
            active,completed:[],finished:opts.gate==='writer-race'&&gateReads>1?1:0,barrierAt:1});
        }
        if(k===gas.TRADE_SNAPSHOT_REBUILD_PENDING_KEY&&opts.pendingReceipt)
          return JSON.stringify({from:DAY,updatedAt:DAY+'T00:00:00.000Z'});
        if(k===gas._fixtureReceiptKey){
          serverReceiptReads++;
          if(opts.missingReceipt)return null;
          return JSON.stringify(gas._fixtureReceipt);
        }
        return null;
      },
      setProperty(){propertyWrites++;throw new Error('unexpected property write');},
      deleteProperty(){propertyWrites++;throw new Error('unexpected property delete');}
    })},
    LockService:{getScriptLock:()=>({tryLock(){return !opts.lockBusy&&++lock===1;},
      releaseLock(){lock--;},hasLock(){return false;},waitLock(){throw new Error('unexpected long lock');}})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:x=>({setMimeType:()=>Object.defineProperty(JSON.parse(x),'getContent',{value:()=>x})})},
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getId:()=> 'fixture-portfolio', getSheetByName(sheet){
      if(sheet===gas.CONFIG.SHEET_TRADES) {
        assert.ok(lock,'receipt-protected ledger read must hold the script lock');
        return {getLastRow:()=>1,getLastColumn:()=>14};
      }
      const hold=sheet===gas.CONFIG.SHEET_HOLD;
      assert.ok(hold||sheet===gas.CONFIG.SHEET_PH);
      if(!hold&&opts.missingHistory)return null;
      if(hold&&opts.noHeldSheet) return null;
      const current=hold?(opts.holdings??(kind==='syncHoldings'?held:holdings)):(opts.prices??prices);
      return {getLastRow:()=>!hold&&opts.historyLimit?100002:current.length+1,getLastColumn:()=>hold?7:5,
        getRange(r,c,n,w){assert.equal(lock>0,hold&&kind==='syncHoldings','holdings receipt reads under lock; price reads outside lock');
          assert.equal(r,2);assert.equal(c,1);assert.equal(n,current.length); assert.equal(w,hold?7:5);
          return {getValues(){reads++;if (hold&&++holdingsReads>1) {
            if(opts.holdingsRace)return current.slice(0,-2);
            if(opts.orderChange)return [...current].reverse();
          } return current;},setValues(){sheetWrites++;throw new Error('unexpected sheet write');}};
        }};
    }})}
  });
  vm.runInContext(opts.old?original:opts.priceOnly?priceOnly:candidate,gas);
  if(!opts.old){
    // Use the real receipt key and fingerprint generators for the fixture.
    gas._issue507GateInside_=true;
    const input=kind==='syncTradesV2'?gas._tradeV2ReceiptInput_({...recordParams,operationId:requestId})
      : gas._portfolioSyncReceiptInput_(kind,requestId,recordParams.data,'','');
    gas._issue507GateInside_=false;
    gas._fixtureReceiptKey=input.key;
    gas._fixtureReceipt={operationId:requestId,id:requestId,kind,sourceId:'fixture-portfolio',
      requestHash:input.requestHash,contentHash:opts.badContentHash?'wrong':input.contentHash, targetRevision:input.targetRevision,
      state:opts.recordState||(kind==='syncHoldings'?'COMPLETE':'PARTIAL'),...(opts.wrongWorkbook?{sourceId:'another-sheet'}:{}),at:DAY+'T00:00:00.000Z'};
  }
  const issue=gas._issue507GateInvoke_;
  gas._issue507GateInvoke_=function(...args){
    // The old capability route is already read-only, but generic POST is forbidden.
    if(args[0]==='doPost'){admissions++;throw new Error('unexpected ordinary POST');}
    return issue.apply(this,args);
  };
  const button={disabled:false,setAttribute(){},removeAttribute(){},querySelector(){return {textContent:''}}};
  const full={disabled:false},dateInput={value:opts.date||DAY};
  const journal=Object.freeze({trade:'unsaved',qty:999});
  const noWrite=()=>assert.fail('local storage or valuation changed');
  const browser=vm.createContext({
    Date,URLSearchParams,AbortController,setTimeout,clearTimeout,
    GSHEET_API_URL:'https://example.invalid/exec',_gsSettingsLoadEpoch:epoch,
    _gsBootRestored:opts.clean||opts.dirty||opts.pendingEmpty||false,_gsPortfolioRestoreRequired:false,
    getGsheetConnectionGeneration:()=>gen,
    isGsheetConnectionCurrent:(u,g)=>u==='https://example.invalid/exec'&&g===gen,
    $el:id=>id==='quickPriceBtn'?button:id==='quickFetchBtn'?full:dateInput,
    _getPortfolioRemoteDirty:()=>opts.dirty?journal:null,_getPendingExplicitEmptyTradeSync:()=>opts.pendingEmpty?journal:null,
    getDateStr:()=>TODAY,document:{hidden:false,getElementById:id=>id==='portfolioReceiptDiagnosis'?receiptStatus:id==='portfolioPartialStoredPriceStatus'?legacyStatus:null},window:{},
    _readPortfolioRecoveryReceipts:()=>({'https://example.invalid/exec':localReceipt}),
    _readPartialPortfolioTradeReceiptLedger_:()=>{legacyReads++;throw new Error('legacy ledger followup forbidden');},
    lsGet:(k,def)=>k==='gsheet_access_token'?(opts.clientToken??token):def,
    lsSave:noWrite,lsRemove:noWrite,refreshAll:noWrite,
    pollCurrentPrices:async()=>{intent.push('live');return true;},
    setStatusLabel:(msg,style)=>statuses.push({msg,style}),
    fetch:async (url, config)=>{
      const post=config.method==='POST';
      if(post)postCount++;
      traffic.push({url,post,body:config.body});
      assert.ok(!url.includes(token), 'credential in URL');
      const search=new URL(url).searchParams;
      const e={parameter:Object.fromEntries(search),
        parameters:Object.fromEntries([...search.keys()].map(k=>[k,search.getAll(k)])),
        ...(post?{postData:{contents:config.body}}:{})};
      const body=post?gas.doPost(e):(opts.fakeMarker??gas.doGet(e));
      if(opts.connectionChange===(post?'post':'get'))++gen;
      if((post&&opts.epochChange)||(!post&&opts.epochChangeOnGet))browser._gsSettingsLoadEpoch=++epoch;
      if(post&&opts.hide)browser.document.hidden=true;
      if(post&&opts.changedDay)dateInput.value='2026-12-03';
      return {ok:true,json:async()=>post&&opts.changeResponse?opts.changeResponse(body):body};
    }
  });
  vm.runInContext(client+'\n'+receiptClient,browser);
  return {gas,localReceipt,legacyStatus,runLegacy:()=>vm.runInContext('previewPartialPortfolioStoredPricesReadOnly()',browser),receiptStatus,requestId,recordParams,runReceipt:()=>vm.runInContext('diagnosePortfolioReceiptsReadOnly()',browser),run:()=>vm.runInContext('refreshCurrentPricesOnly()',browser),
    invoke:(fields)=>gas.doPost({postData:{contents:new URLSearchParams(fields).toString()}}),
    counts:()=>({propertyWrites,sheetWrites,reads,postCount,lock,admissions,legacyReads,serverReceiptReads}), statuses,traffic,intent,journal,button};
}
let cases=0;
async function check(opts,expected,out){
  const r=rig(opts);const before=JSON.stringify(r.journal);
  assert.equal(await r.run(),expected);
  assert.equal(JSON.stringify(r.journal),before);
  assert.equal(r.counts().propertyWrites,0);assert.equal(r.counts().sheetWrites,0);
  assert.equal(r.counts().lock,0);assert.equal(r.button.disabled,false);
  out?.(r,r.statuses.at(-1)?.msg??'');cases++;
}
const success=(r,msg)=>{
  assert.match(msg,/서버 저장값 5\/5건/);
  assert.match(msg,/005930 · 63,000 · 기준일 2026-12-03/);
  assert.match(msg,/펀드 · 저장 총 평가액\(NAV 아님\)/);
  assert.match(msg,/BRK.B · 500/);assert.match(msg,/BRK-B · 501/);
  assert.doesNotMatch(msg,/F00088|SOLD|UNSAVED|ACCOUNT|9999|62,000/);
  assert.equal(r.counts().reads,3);
  assert.deepEqual(r.traffic.map(x=>x.post),[false,true]);
  assert.equal(new URLSearchParams(r.traffic[1].body).get('accessToken'),token);
};
await check({},true,success);
await check({dirty:true},true,success);
await check({pendingEmpty:true},true,success);
await check({orderChange:true},true,success);
await check({old:true},false,(r,m)=>{assert.match(m,/아직 적용되지/);assert.equal(r.counts().postCount,0);});
await check({noServerToken:true},false,(r,m)=>{assert.match(m,/접속 인증/);assert.equal(r.counts().reads,0);});
await check({clientToken:''},false,(r,m)=>{assert.match(m,/접속 인증/);assert.equal(r.traffic.length,0);});
await check({clientToken:'invalid-token'},false,(r,m)=>{assert.match(m,/접속 인증/);assert.equal(r.counts().reads,0);});
await check({rotateAuth:true},false,(r,m)=>assert.match(m,/접속 인증/));
for(const gate of ['missing','invalid','draining','active','writer-race'])
  await check({gate},false,(r,m)=>{assert.match(m,/저장값 확인 대기/);assert.doesNotMatch(m,/63,000/);if(gate!=='writer-race')assert.equal(r.counts().reads,0);});
await check({lockBusy:true},false,(r,m)=>assert.match(m,/저장값 확인 대기/));
await check({holdingsRace:true},false,(r,m)=>assert.match(m,/저장값 확인 대기/));
await check({date:'2026-02-30'},false,(r,m)=>{assert.match(m,/조회 날짜/);assert.equal(r.traffic.length,0);});
await check({date:'2026-12-09'},false,(r,m)=>{assert.match(m,/조회 날짜/);assert.equal(r.traffic.length,0);});
await check({changedDay:true},false,(r,m)=>assert.match(m,/조회 조건/));
await check({epochChange:true},false,r=>assert.equal(r.counts().postCount,1));
await check({hide:true},false,(r,m)=>assert.match(m,/조회 조건/));
await check({connectionChange:'get'},false,r=>assert.equal(r.counts().postCount,0));
await check({connectionChange:'post'},false,r=>assert.equal(r.counts().postCount,1));
await check({changeResponse:d=>({...d,date:'2026-12-01'})},false,(r,m)=>assert.doesNotMatch(m,/63,000/));
await check({changeResponse:d=>({...d,rows:[{...d.rows[0],code:'<script>'}]})},false,(r,m)=>assert.doesNotMatch(m,/<script>/));
await check({changeResponse:d=>({...d,rows:[d.rows[0],d.rows[0]]})},false,(r,m)=>assert.doesNotMatch(m,/63,000/));
await check({missingHistory:true},false,(r,m)=>assert.match(m,/확인 불가/));
await check({historyLimit:true},false,(r,m)=>assert.match(m,/범위 한도/));
await check({prices:[]},false,(r,m)=>assert.match(m,/서버 저장값 없음/));
await check({prices:[...prices,quote(DAY,'VT',99),quote('2026-12-03','VT',111)]},true,(r,m)=>{
  assert.match(m,/서버 저장값 4\/5건/);assert.doesNotMatch(m,/VT ·/);
});
await check({holdings:[...holdings,makeHold('VT',1,'펀드')]},true,(r,m)=>{
  assert.match(m,/서버 저장값 4\/4건/);assert.doesNotMatch(m,/VT ·/);
});
await check({clean:true,date:TODAY},true,r=>{assert.deepEqual(r.intent,['live']);assert.equal(r.traffic.length,0);});
{
  const r=rig();
  const pending=r.run(),duplicate=r.run();
  assert.deepEqual(await Promise.all([pending,duplicate]),[true,true]);
  assert.equal(r.counts().postCount,1);
  cases++;
}
{
  const r=rig();
  const fields=[['action','readStoredPriceLookup'],['date',DAY],['accessToken',token]];
  for(const extra of [['date',TODAY],['persist','1'],['codes','VT'],['__proto__','foo']]){
    assert.equal(r.invoke([...fields,extra]).errorCode,'INVALID_REQUEST');cases++;
  }
  assert.equal(r.gas.doGet({parameter:{action:'readStoredPriceLookup',accessToken:token}}).errorCode,'POST_ONLY');
  assert.equal(r.counts().propertyWrites,0);
  assert.equal(r.counts().reads,0);cases++;
  // Ordinary writer continues through existing admission and dispatch.
  r.gas._issue507GateInvoke_=(n,fn,self,args)=>{assert.equal(n,'doPost');return fn.apply(self,args);};
  r.gas._isAuthorizedRequest=()=>true;
  r.gas.handleSaveSettings=()=>({writerSentinel:true});
  assert.equal(r.invoke({action:'saveSettings',data:'{}',accessToken:token}).writerSentinel,true);
  cases++;
}
let receipts=0;
async function proveReceipt(opts,text,actions,{thenCheckPrice=false}={}) {
  const r=rig(opts),before=JSON.stringify(r.localReceipt);
  await r.runReceipt();
  assert.match(r.receiptStatus.textContent,text);
  assert.doesNotMatch(r.receiptStatus.textContent,/fixture-receipt|fixture-token|example\.invalid/);
  assert.deepEqual(r.traffic.map(x=>x.post?new URLSearchParams(x.body).get('action'):'capability'),actions);
  for(const q of r.traffic) if(q.post) {
    assert.equal(new URLSearchParams(q.body).getAll('action').length,1);
    assert.equal(new URLSearchParams(q.body).getAll('includePartialReason').length,1);
    assert.ok(!q.url.includes(r.requestId));
  }
  if(thenCheckPrice)assert.equal(await r.run(),true);
  assert.equal(JSON.stringify(r.localReceipt),before);
  const c=r.counts();
  for(const k of ['propertyWrites','sheetWrites','lock','admissions','legacyReads'])assert.equal(c[k],0,k);
  receipts++;
}
const query=['capability','getPortfolioSyncReceipt'];
await proveReceipt({kind:'syncTradesV2',pendingReceipt:true,dirty:true},/스냅샷 재계산 대기/,query,{thenCheckPrice:true});
await proveReceipt({kind:'syncTrades',pendingReceipt:true},/스냅샷 재계산 대기/,query,{thenCheckPrice:true});
for(const kind of ['syncTrades','syncTradesV2']) {
  await proveReceipt({kind},/재계산 완료 기록 미확인/,query);
}
await proveReceipt({taintedJournal:true,pendingReceipt:true},/스냅샷 재계산 대기/,query);
for (const [opts,label] of [
  [{dirty:true},/보유자료 저장: 완료 확인/],
  [{holdings:[makeHold('VT',2)]},/서버 자료 변경 감지/],
  [{wrongWorkbook:true},/저장 기록 충돌/],
  [{badContentHash:true},/저장 기록 충돌/],
  [{missingReceipt:true},/서버 기록 없음/],
  [{noHeldSheet:true},/상태 확인 불가/],
  [{recordState:'PARTIAL'},/상태 확인 불가/],
  [{recordState:'STARTED'},/상태 확인 불가/],
  [{clientToken:'wrong'},/조회 결과 확인 불가/],
  [{gate:'active'},/처리 중/],[{lockBusy:true},/처리 중/],
  [{epochChange:true},/로컬 상태가 변경/],
  [{changeResponse:b=>({...b,operationId:'fake'})},/조회 결과 확인 불가/]
]) await proveReceipt({kind:'syncHoldings',...opts},label,query);
await proveReceipt({kind:'syncHoldings',epochChangeOnGet:true},/로컬 상태가 변경/,['capability']);
{
  const h=rig({kind:'syncHoldings'}), params=[['action','getPortfolioSyncReceipt'],['includePartialReason','1'],
    ['kind','syncHoldings'],['operationId',h.requestId],['accessToken',token]];
  for (const fields of [
    [...params,['data','[]'],['data',h.recordParams.data]],
    [...params,['data','[]'],['unexpected','value']],
    [...params,['data','[null]']],
    [...params,['data',JSON.stringify('a'.repeat(250001))]]
  ]) {
    assert.equal(h.invoke(fields).errorCode,'INVALID_REQUEST');
    receipts++;
  }
  assert.equal(h.counts().serverReceiptReads,0);
  assert.equal(h.counts().admissions,0);
}
const receiptOnly={status:'ok',priceReadProtocol:'portfolio-stored-price-read-v1',available:true,receiptReasonAvailable:true};
await proveReceipt({kind:'syncHoldings',fakeMarker:receiptOnly},/읽기 전용 진단 미지원/,['capability']);
{
  const legacy=rig({dirty:true});
  await legacy.runLegacy();
  assert.match(legacy.legacyStatus.textContent,/거래원장 일치를 안전하게 검증할 수 없어/);
  assert.deepEqual(legacy.traffic,[]);
  assert.match(webReceipt,/<button type="button" disabled class="btn-purple-sm">서버 저장값 보기 · 검증 대기<\/button>/);
}
await proveReceipt({old:true},/지원을?하지 않는 서버|지원하지 않는 서버/,['capability']);
await proveReceipt({priceOnly:true},/지원하지 않는 서버/,['capability']);
await proveReceipt({connectionChange:'get'},/연결이 변경/,['capability']);
await proveReceipt({missingReceipt:true},/서버 기록 없음/,query);
await proveReceipt({clientToken:'wrong'},/조회 결과 확인 불가/,query);
await proveReceipt({clientToken:''},/접속 인증 정보가 없어/,[]);
for(const malformedReceiptParams of [null,'fake',[],123]) {
  await proveReceipt({malformedReceiptParams},/확인이 필요한 저장 기록이 없습니다/,[]);
}
for (const fakeMarker of [
  {status:'ok',priceReadProtocol:'portfolio-stored-price-read-v1',available:false,receiptReasonAvailable:true},
  {status:'ok',priceReadProtocol:'forged',available:true,receiptReasonAvailable:true},
  {status:'ok',priceReadProtocol:'portfolio-stored-price-read-v1',available:true,receiptReasonAvailable:'true'}
]) {
  await proveReceipt({fakeMarker},/지원하지 않는 서버/,['capability']);
}
await proveReceipt({noServerToken:true},/조회 결과 확인 불가/,query);
for(const opts of [{gate:'active'},{gate:'draining'},{gate:'missing'},{gate:'invalid'},{lockBusy:true}]){
  await proveReceipt(opts,/처리 중/,query);
}
{
  const r=rig(),rec=[['action','getPortfolioSyncReceipt'],['kind','syncTradesV2'],['includePartialReason','1'],
    ['operationId',r.requestId],['accessToken',token],...Object.entries(r.recordParams)];
  // Duplicate keys fail closed inside the read route; no ordinary writer admission.
  for (const field of [['operationId','another-receipt-id'],['accessToken',token],['includePartialReason','1']]){
    assert.equal(r.invoke([...rec,field]).errorCode,'INVALID_REQUEST');
    receipts++;
  }
  assert.equal(r.counts().propertyWrites,0);
  assert.equal(r.counts().admissions,0);
  assert.equal(r.counts().serverReceiptReads,0);
  // Legacy inquiries still take the ordinary admission path by contract.
  for (const flag of ['', '2']) {
    assert.throws(()=>r.invoke([...rec.filter(([key])=>key!=='includePartialReason'),
      ['includePartialReason',flag]]),/unexpected ordinary POST/);
    receipts++;
  }
  assert.equal(r.counts().admissions,2);
  assert.equal(r.counts().serverReceiptReads,0);
}
console.log('PC_MOBILE_COMBINED_READ_PASS priceCases='+cases+' receiptCases='+receipts+' liveCalls=0 financialWrites=0');
