import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {composePcMobileQueryProcess} from './prepare-pc-mobile-query-process.mjs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';

const original=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):prepareCloseQueueRelease().candidate;
const {web:fetch,gas:candidate,deploymentAuthorized}=composePcMobileQueryProcess(
  original,process.argv[3]?fs.readFileSync(process.argv[3],'utf8'):undefined);
assert.equal(deploymentAuthorized,false);
const net=fs.readFileSync('src/web/features/settings/settings_net.js','utf8');
const client=net.slice(net.indexOf('function _recordLookupPerf'),net.indexOf('function saveGsheetUrl'))
  + '\n' + net.slice(net.indexOf('function getGsheetAccessToken'),net.indexOf('function saveGsheetAccessToken'))
  + '\n' + fetch.slice(fetch.indexOf('function _needsServerOnlyPriceLookup()'),fetch.indexOf('function startPricePolling()'))
  + '\n' + fetch.slice(fetch.indexOf('function _priceStatusLayout('),fetch.indexOf('function _pricePortfolioSummary('));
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
  let gen=22, epoch=5, tokenReads=0, postCount=0;
  const traffic=[],statuses=[],intent=[],provider=[];
  const todayFmt=(_d,_zone,fmt)=>fmt==="yyyyMMdd"?TODAY.replaceAll("-",""):TODAY;
  const gas=vm.createContext({
    Logger:{log:()=>{}}, Utilities:{formatDate:todayFmt},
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
        return null;
      },
      setProperty(){propertyWrites++;throw new Error('unexpected property write');},
      deleteProperty(){propertyWrites++;throw new Error('unexpected property delete');}
    })},
    LockService:{getUserLock:()=>({tryLock:()=>!opts.busyQuote,releaseLock(){}}),getScriptLock:()=>({tryLock(){return !opts.lockBusy&&++lock===1;},
      releaseLock(){lock--;},hasLock(){return false;},waitLock(){throw new Error('unexpected long lock');}})},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:x=>({setMimeType:()=>JSON.parse(x)})},
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName(sheet){
      const hold=sheet===gas.CONFIG.SHEET_HOLD;
      assert.ok(hold||sheet===gas.CONFIG.SHEET_PH);
      if(!hold&&opts.missingHistory)return null;
      const current=hold?(opts.holdings??holdings):(opts.prices??prices);
      return {getLastRow:()=>!hold&&opts.historyLimit?100002:current.length+1,getLastColumn:()=>hold?7:5,
        getRange(r,c,n,w){assert.ok(!lock,'read should not hold the shared lock');
          assert.equal(r,2);assert.equal(c,1);assert.equal(n,current.length); assert.equal(w,hold?7:5);
          return {getValues(){reads++;if (hold&&++holdingsReads>1) {
            if(opts.holdingsRace)return current.slice(0,-2);
            if(opts.orderChange)return [...current].reverse();
          } return current;},setValues(){sheetWrites++;throw new Error('unexpected sheet write');}};
        }};
    }})}
  });
  vm.runInContext(opts.old?original:candidate,gas);
  gas._nhEnabled_=()=>true;
  gas._nhCredentials_=()=>({key:'fixture-nh-key',secret:'fixture-nh-secret'});
  gas._nhTokenScope_=()=> 'scope';
  gas._nhValidTokenRecord_=()=>opts.noQuoteAuth?null:{token:'fixture-bearer'};
  gas._nhAccessToken_=()=>assert.fail('auth token issue forbidden');
  gas._nhForgetToken_=()=>assert.fail('auth mutation forbidden');
  gas._nhPost_=()=>assert.fail('normal provider fallback forbidden');
  gas.getCodeItems=()=>[
    {code:'005930',currency:'KRW',market:'KRX'}, {code:'VT',currency:'USD',market:'NYSE'},
    {code:'F00001',currency:'KRW',market:'KRX'}, {code:'SOLD',currency:'USD',market:'NYSE'}];
  gas.Utilities.sleep=()=>{};
  gas.CacheService={getScriptCache:()=>({get:()=>null,put(){}})};
  gas._nhUsMaster_=()=>({VT:'VT'});
  gas._nhJson_=(u,options)=>{
    provider.push(u);
    assert.match(u,/https:\/\/api\.nhplug\.com:8443\/(krstock|gbstock)\/quote\//);
    assert.equal(options.headers.Authorization,'Bearer fixture-bearer');
    if(opts.quoteFailure)throw new Error('NH_HTTP_429');
    const symbol=JSON.parse(options.payload).Input_0.iem_cd;
    assert.ok(['005930','VT'].includes(symbol));
    return {Output_0:symbol==='VT'?{iem_cd:symbol,trdprc:'140.21',trade_date:'20261207'}:{iem_cd:symbol,stck_prpr:'64000'}};
  };
  const button={disabled:false,setAttribute(){},removeAttribute(){},querySelector(){return {textContent:''}}};
  const full={disabled:!!opts.restoring},dateInput={value:opts.date||DAY};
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
    getDateStr:()=>TODAY,document:{hidden:false},window:{},
    lsGet:(k,def)=>k==='gsheet_access_token'?(opts.clientToken??token):def,
    lsSave:noWrite,lsRemove:noWrite,refreshAll:noWrite,
    autoLoadPrices:function(){},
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
      const body=post?gas.doPost(e):gas.doGet(e);
      if(opts.connectionChange===(post?'post':'get'))++gen;
      if(post&&opts.epochChange)browser._gsSettingsLoadEpoch=++epoch;
      if(post&&opts.hide)browser.document.hidden=true;
      if(post&&opts.changedDay)dateInput.value='2026-12-03';
      return {ok:true,json:async()=>post&&opts.changeResponse?opts.changeResponse(body):body};
    }
  });
  vm.runInContext(client,browser);
  return {gas,run:()=>vm.runInContext('refreshCurrentPricesOnly()',browser),
    invoke:(fields)=>gas.doPost({postData:{contents:new URLSearchParams(fields).toString()}}),
    counts:()=>({propertyWrites,sheetWrites,reads,postCount,lock}), statuses,traffic,intent,provider,journal,button,full,retained:()=>browser.autoLoadPrices.confirmedManualStoredPriceView};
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

for(const state of [{restoring:true,clean:true},{restoring:true,dirty:true},{dirty:true}]) {
  // Shared browser entry point; these are state tests, not physical-device tests.
  await check({date:TODAY,...state},true,(r,m)=>{
    assert.match(m,/NH 조회값 2건/);
    assert.match(m,/005930 · 64,000 KRW · 거래소 시각 미확인/);
    assert.match(m,/VT · 140.21 USD · 거래일 2026-12-07/);
    assert.match(m,/평가 재계산·저장 없음/);
    assert.doesNotMatch(m,/SOLD|fixture-bearer/);
    assert.equal(r.provider.length,2);assert.equal(r.full.disabled,!!state.restoring);
    assert.ok(r.retained());assert.equal(r.intent.length,0);
    assert.equal(new URLSearchParams(r.traffic[1].body).get('quotePreview'),'1');
  });
}
await check({},true,(r,m)=>{success(r,m);assert.equal(r.provider.length,0);});
for(const variant of [{quoteFailure:true},{noQuoteAuth:true},{busyQuote:true}]) {
  await check({date:TODAY,...variant},true,(r,m)=>{
    assert.match(m,/서버 저장값/); assert.doesNotMatch(m,/NH 조회값/);
    assert.ok(r.provider.length<=1);
  });
}
for(const gate of ['active','draining','writer-race']) {
  await check({date:TODAY,gate},false,(r,m)=>assert.doesNotMatch(m,/NH 조회값|64,000/));
}
await check({date:TODAY,changedDay:true},false,(r,m)=>assert.doesNotMatch(m,/64,000/));
await check({date:TODAY,epochChange:true},false,(r,m)=>assert.doesNotMatch(m,/64,000/));
await check({date:TODAY,clean:true},true,r=>{assert.deepEqual(r.intent,['live']);assert.equal(r.traffic.length,0);});
await check({date:TODAY,old:true},false,r=>assert.equal(r.counts().postCount,0));
{
  const r=rig();
  const base={action:'readStoredPriceLookup',date:DAY,accessToken:token};
  assert.equal(r.invoke({...base,quotePreview:'1'}).errorCode,'INVALID_DATE');
  assert.equal(r.invoke({...base,persist:'1'}).errorCode,'INVALID_REQUEST');
  assert.equal(r.invoke({...base,codes:'VT'}).errorCode,'INVALID_REQUEST');
  assert.equal(r.counts().reads,0);
  cases+=3;
}
{
  const r=rig({date:TODAY,restoring:true});
  assert.deepEqual(await Promise.all([r.run(),r.run()]),[true,true]);
  assert.equal(r.counts().postCount,1);assert.equal(r.full.disabled,true);
  cases++;
}
for(const corrupt of [
  q=>({...q,code:'<img>'}),q=>({...q,marketDay:'2026-12-09'}),
  q=>({...q,observedAt:'2026-01-01T00:00:00.000Z'}),
  q=>({...q,price:-99})
]) {
  await check({date:TODAY,changeResponse:d=>({...d,quotes:[corrupt(d.quotes[0])]})},true,(r,m)=>assert.doesNotMatch(m,/64,000|<img>/));
}
console.log('PC_MOBILE_QUERY_PROCESS_PASS cases='+cases+' productionCalls=0 financialWrites=0');
