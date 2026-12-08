import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {composePcMobilePartialProofReview} from './compose-pc-mobile-partial-proof-review.mjs';
import {composePcMobileRouteIsolationReview as isolate} from './compose-pc-mobile-route-isolation-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

const ordinary=composePcMobilePartialProofReview();
const writer='https://writer.invalid/exec', origin='https://reader.invalid', key='isolated-fixture-377';
const input=isolate({base:ordinary,binding:{writer,origin,key,workbook:'fixture-workbook',endpoint:origin+'/portfolio/read/'+key}});
const bundle={...input,candidate:input.gas};
assert.throws(()=>assertGasReleaseReady(bundle.candidate),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
const net=fs.readFileSync('src/web/features/settings/settings_net.js','utf8');
const sync=fs.readFileSync('src/web/features/settings/settings_sync.js','utf8');
const slice=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert(x>=0&&y>x);return s.slice(x,y);};
const origCanon=sync.match(/function _tradeV2BrowserCanonical\(t\) \{[\s\S]*?\n\}/)[0];
const origDigest=sync.match(/async function _tradeV2BrowserSha256\(value\) \{[\s\S]*?\n\}/)[0];
const origTicker=sync.match(/function _tradeV2NormalizeCode\([^)]*\) \{[\s\S]*?\n\}/)[0];
const client=slice(net,'function _recordLookupPerf','function saveGsheetUrl')+
  slice(net,'function getGsheetAccessToken','function saveGsheetAccessToken')+
  slice(bundle.webPrice,'const _portfolioIsolatedReadPin','async function _showServerStoredPriceLookup')+
  origCanon+'\n'+origDigest+'\n'+origTicker+'\n'+
  slice(bundle.webReceipt,'let _partialStoredPricePreviewBusy','async function diagnosePortfolioReceiptsReadOnly');
const DATE='2026-12-08', EARLIER='2026-12-07', token='only-a-fake-token';
const head=['날짜','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형','메모','비율','단주정산','외화단가','매입환율','거래ID'];
const t={id:'tr_fixture0001',date:EARLIER,tradeType:'매수',acct:'LOCAL_ONLY',name:'FIXTURE',code:'VT',qty:2,price:100,assetType:'ETF'};
const f={...t,id:'tr_fixture0002',code:'F00001',assetType:'펀드'};
const row=v=>[v.date,v.tradeType,v.acct,v.name,v.code,v.qty,v.price,v.assetType,'','','','','',v.id];
const shash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function make(opts={}){
  let changes=0,reads=0,locks=0,admissions=0,proofNumber=0,seq=0,gen=1;
  const traffic=[], responses=[], appended=[];
  const el={raw:'',set textContent(v){this.raw=v;appended.length=0;},appendChild(x){appended.push(x);}};
  const local={target:writer,epoch:'e1',trades:[t,f],holdings:[t,f]};
  const rec={attempted:true,completed:false,action:opts.legacy?'syncTrades':'syncTradesV2',id:'fixture-receipt-0001',params:{
    data:JSON.stringify(opts.localMismatch?[t]:[t,f]),tradeLedgerProtocolVersion:'2',intents:'[]',expectedLedgerRevision:'a'.repeat(64)}};
  const config={getProperty(k){
    if(k==='access_token')return opts.noAuth?'':token;
    if(k==='issue507_writer_gate_v1')return JSON.stringify({
      releaseId:gas.ISSUE507_GATE_RELEASE_ID,mode:opts.draining?'DRAINING':'OPEN',
      active:opts.active?{other:{name:'writer',startedAt:1}}:{},completed:[],finished:seq,barrierAt:1});
    if(k==='trade_ledger_write_unverified_v1'&&opts.writeUnverified)return 'WRITING';
    return null;
  },setProperty(){changes++;throw Error('property write');}};
  const sheet=(table,kind)=>({getLastRow:()=>kind==='ledger'&&opts.tooMany?2002:table.length,
    getLastColumn:()=>table[0].length,
    getRange(start,c,n,w){return {getValues(){
      reads++;
      const out=structuredClone(table.slice(start-1,start-1+n));
      if(kind==='ledger'&&opts.duringRead)seq++;
      if(kind==='ledger'&&opts.mutateRevision&&proofNumber>1)out[1][13]='tr_changed001';
      return out.map(r=>r.slice(c-1,c-1+w));
    },setValues(){changes++;throw Error('sheet write');}};}
  });
  const gas=vm.createContext({
    Utilities:{formatDate:()=>DATE,DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(_,str)=>Array.from(createHash('sha256').update(str).digest())},
    Logger:{log(){}},PropertiesService:{getScriptProperties:()=>config},
    LockService:{getScriptLock:()=>({tryLock(){if(opts.lockBusy)return false;locks++;return true;},releaseLock(){locks--;}})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:String=>({setMimeType:()=>Object.defineProperty(JSON.parse(String),'getContent',{value:()=>String})})},
    SpreadsheetApp:{openById:id=>({getId:()=>id,getSheetByName(n){
      if(n===gas.CONFIG.SHEET_TRADES){
        const rr=opts.duplicateIds?[row(t),row({...f,id:t.id})]:opts.mutateContent?[row({...t,qty:3}),row(f)]:[row(t),row(f)];
        return sheet([opts.badHeader?head.map(x=>x==='거래ID'?'wrong':x):head,...rr],'ledger');
      }
      if(n===gas.CONFIG.SHEET_HOLD)return sheet([Array(7).fill('header'),['VT','n',1,'',0,'ETF',''],['F00001','f',1,'',0,'펀드',''],['BRK-B','z',1,'',0,'ETF','']]);
      if(n===gas.CONFIG.SHEET_PH)return sheet([Array(5).fill('header'),[EARLIER,'VT','n',150,''],[EARLIER,'F00001','f',32000,''],[EARLIER,'BRK-B','z',500,'']]);
      throw Error('unexpected sheet');
    }})}
  });
  vm.runInContext(bundle.candidate,gas);
  const invoke=gas._issue507GateInvoke_;
  gas._issue507GateInvoke_=function(...a){
    if(a[0]==='doPost'){admissions++;throw Error('ordinary writer gate');}
    return invoke.apply(this,a);
  };
  // Receipt route is already exercised with its exact store/hash/lock in
  // check-pc-mobile-combined-review. Exercise admission here with a synthetic
  // receipt responder, while ledger proof + price routes use exact GAS logic.
  gas.handleTradeV2ReceiptReadOnly_=(p,only)=>{assert.equal(only,true);return {getContent:()=>JSON.stringify({
    status:'ok',kind:p.kind,operationId:p.operationId,receiptState:opts.notPartial?'COMPLETE':'PARTIAL'})};};
  gas.handleGetPortfolioSyncReceipt=(p,only)=>gas.handleTradeV2ReceiptReadOnly_(p,only);
  gas.handleGetTrades=()=>assert.fail('generic ledger read called');
  const doc={hidden:false,getElementById:()=>el,createElement:()=>({textContent:'',children:[],appendChild(x){this.children.push(x);}})};
  const browser=vm.createContext({
    crypto:webcrypto,TextEncoder,URLSearchParams,AbortController,setTimeout,clearTimeout,
    GSHEET_API_URL:local.target,_gsSettingsLoadEpoch:2,document:doc,
    getGsheetConnectionGeneration:()=>gen,isGsheetConnectionCurrent:(u,g)=>u===local.target&&g===gen,
    getDateStr:()=>DATE,_readPortfolioRecoveryReceipts:()=>({[local.target]:{one:rec}}),_getPortfolioRemoteDirty:()=>local,
    lsGet:()=>opts.noToken?'':token,lsSave:()=>assert.fail('local write'),window:{},
    fetch:async(u,c)=>{
      assert.ok(!u.includes(token));
      assert.equal(new URL(u).origin,origin); assert.equal(c.redirect,'error');
      const post=c.method==='POST',q=new URL(u).searchParams,body=new URLSearchParams(c.body);
      const action=(post?body:q).get('action');traffic.push(action);
      if(action==='readPortfolioLedgerDigest')proofNumber++;
      const state=post?gas.doPost({postData:{contents:c.body}}):gas.doGet({
        parameter:Object.fromEntries(q),parameters:Object.fromEntries([...q.keys()].map(k=>[k,q.getAll(k)]))});
      if(opts.oldMarker&&!post)delete state.ledgerProofAvailable;
      if(opts.changeLocal&&action==='readStoredPriceLookup')local.epoch='different';
      if(opts.changeGeneration&&action==='readStoredPriceLookup')gen++;
      if(opts.hide&&action==='readStoredPriceLookup')doc.hidden=true;
      responses.push([action,state]);return {ok:true,json:async()=>state};
    }});
  vm.runInContext(client,browser);
  return {gas,el,traffic,responses,appended,stats:()=>[changes,admissions,locks,reads],
    run:()=>vm.runInContext('previewPartialPortfolioStoredPricesReadOnly()',browser),
    invoke: args=>gas.doPost({postData:{contents:new URLSearchParams([...args,['deploymentKey',key]]).toString()}})};
}
let tests=0;
for(const opts of [{},{legacy:true}]){
  const q=make(opts);await q.run();tests++;
  assert.match(q.el.raw,/저장값 2건/);
  assert.match(JSON.stringify(q.appended),/VT · 150/);assert.match(JSON.stringify(q.appended),/F00001 · 32,000/);
  assert.doesNotMatch(JSON.stringify(q.appended),/BRK-B|LOCAL_ONLY/);
  assert.equal(q.traffic.filter(x=>x==='readPortfolioLedgerDigest').length,2);
  assert.equal(q.traffic.filter(x=>x==='getPortfolioSyncReceipt').length,2);
  assert.deepEqual(q.stats().slice(0,3),[0,0,0]);
  const reply=q.responses.find(([action])=>action==='readPortfolioLedgerDigest')[1];
  assert.deepEqual(Object.keys(reply).sort(),['ledgerProof','ledgerRevision','priceReadProtocol','projection','status','routeProtocol','deploymentKey'].sort());
}
for(const opts of [
  {noToken:true},{noAuth:true},{oldMarker:true},{lockBusy:true},{active:true},{draining:true},
  {writeUnverified:true},{badHeader:true},{tooMany:true},{duplicateIds:true},{localMismatch:true},
  {mutateContent:true},{duringRead:true},{legacy:true,mutateRevision:true},{notPartial:true},
  {changeLocal:true},{changeGeneration:true},{hide:true}
]){
  const q=make(opts);await q.run();tests++;
  assert.match(q.el.raw,/확인하지 못했습니다/);assert.equal(q.appended.length,0);
  assert.deepEqual(q.stats().slice(0,3),[0,0,0]);
  if(opts.oldMarker)assert.deepEqual(q.traffic,['capabilities']);
  if(opts.noToken||opts.localMismatch)assert.equal(q.traffic.length,0);
}
{
  const q=make(),a=[['action','readPortfolioLedgerDigest'],['accessToken',token],['expectedDigest',shash([])],['projection','withIds']];
  for(const field of [['projection','noIds'],['all','1'],['persist','1']]){
    assert.equal(q.invoke([...a,field]).errorCode,'INVALID_REQUEST');tests++;
  }
  assert.equal(q.gas.doGet({parameter:{action:'readPortfolioLedgerDigest'}}).errorCode,'READ_ROUTE_UNAVAILABLE');tests++;
  assert.deepEqual(q.stats(),[0,0,0,0]);
}
console.log('PC_MOBILE_PINNED_PARTIAL_PROOF_PASS cases='+tests+' financeWrites=0 ordinaryAdmissions=0');
