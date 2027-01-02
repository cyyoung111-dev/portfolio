import {isolateGasBusinessLogic} from './gas-business-fixture.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';

const baseline=process.argv.includes('--baseline');
const read=file=>baseline && ['features/settings/settings.js','features/settings/settings_fetch.js','domain/portfolio/data.js','features/management/mgmt_editor.js'].includes(file)
  ? execFileSync('git',['show',`origin/main:src/web/${file}`],{encoding:'utf8'})
  : fs.readFileSync('src/web/'+file,'utf8');
const manifest=JSON.parse(fs.readFileSync('src/web/script-manifest.json','utf8'));
function setup() {
  const noop=()=>{};
  const element={style:{setProperty:noop},dataset:{},classList:{add:noop,remove:noop,toggle:noop,contains:()=>false},
    addEventListener:noop,querySelector:()=>null,querySelectorAll:()=>[],setAttribute:noop,getAttribute:()=>null,appendChild:noop};
  const storage=new Map();
  let writes=0,requests=0;
  const ctx=vm.createContext({console:{log:noop,warn:noop,error:noop},alert:noop,setTimeout:noop,clearTimeout:noop,setInterval:noop,clearInterval:noop,
    URL,URLSearchParams,AbortController,requestAnimationFrame:noop,
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>element,
      documentElement:element,body:element,addEventListener:noop},
    navigator:{},location:{search:'',hostname:'localhost'},getComputedStyle:()=>({getPropertyValue:()=>''}),
    matchMedia:()=>({matches:false,addEventListener:noop}),addEventListener:noop,
    fetch:()=>{throw Error('live network forbidden');}});
  ctx.window=ctx;
  // Load the actual classic-script dependency order, excluding automatic page startup.
  for(const file of manifest.localDeferredScripts.filter(f=>f!=='app/bootstrap.js')) {
    vm.runInContext(read(file),ctx,{filename:file});
  }
  const response={status:'ok',settings:{ACCT_COLORS:{},ACCT_ORDER:['전체'],SECTOR_COLORS:{},
    fundDirect:{},EDITABLE_PRICES:[{name:'테스트',code:'005930',sector:'기타',assetType:'주식'}],
    DIVDATA:{},LOAN:{},REAL_ESTATE:{},LOAN_SCHEDULE:[],RE_VALUE_HIST:[],SAVED_PRICES:{'005930':100},
    SAVED_PRICE_DATES:{'005930':'2026-10-07'},ACCT_TAX_TYPES:{},APP_FONT:'system',ACCOUNTS_MASTER:[]},
    codes:[],trades:[],holdings:[],portfolioReadStatus:{tradesOk:true,holdingsOk:true},codeMasterSourceId:'TEST_SOURCE',gasVersion:'9.195'};
  // Preserve the already loaded classic-script transport for isolated read tests.
  const realTransport={requestGsheetActionJson:ctx.requestGsheetActionJson,requestGsheetFormJson:ctx.requestGsheetFormJson};
  ctx.requestGsheetActionJson=async()=>{requests++;return response;};
  ctx.requestGsheetFormJson=async()=>{writes++;throw Error('mutation forbidden');};
  vm.runInContext("GSHEET_API_URL='https://script.google.com/macros/s/test/exec'",ctx);
  return {ctx,response,storage,realTransport,get requests(){return requests;},get writes(){return writes;}};
}
let h=setup();
h.ctx.applyFont=()=>{throw new ReferenceError('private_token_value is not defined');};
assert.equal(await h.ctx.loadSettings(),false);
const requestsBeforeDiagnosis=h.requests;
assert.equal(await h.ctx._diagnoseGsheetGetSettings(),'테마·계좌 설정 적용 · ReferenceError',
  'a successful getSettings retry must not erase the real restore exception');
assert.equal(h.requests,requestsBeforeDiagnosis,'diagnosis reuses the actual failure without a new request');
assert.equal(h.writes,0);
assert.equal(vm.runInContext('_gsBootRestored',h.ctx),false);
assert.ok(!h.ctx.getGsheetSettingsLoadFailure().includes('private_token_value'));
h.ctx.applyFont=()=>{};
assert.equal(await h.ctx.loadSettings(),true,'retry after local exception must recover');
assert.equal(h.ctx.getGsheetSettingsLoadFailure(),'');
assert.equal(h.writes,0);
assert.equal(vm.runInContext("STOCK_CODE['테스트']",h.ctx),'005930','leading zeros preserved');

// The failed initial Settings bootstrap may offer a read-only real-estate
// fallback. Recomputing a local monthly loan must not bypass the normal GAS
// restore gate and POST that unverified cache back to the financial workbook.
{
  const x=setup();
  const actions=[];
  x.ctx.loadSettings=async()=>false;
  x.ctx.loadDividendSettings=async()=>{actions.push('readDiv');return true;};
  x.ctx.loadRealEstateSettings=async()=>{actions.push('readRealEstate');return true;};
  x.ctx.syncLoanFromSchedule=()=>{actions.push('recalculateLocalLoan');return true;};
  x.ctx.persistRealEstateSettings=async()=>{actions.push('POST_UNVERIFIED_LOAN');return true;};
  x.ctx.refreshAll=()=>{};
  assert.equal(await x.ctx.bootstrapGsheetSettings(),false);
  assert.deepEqual(actions,['readDiv','readRealEstate','recalculateLocalLoan']);
  assert.equal(x.writes,0);
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),false);
  assert.equal(vm.runInContext('_gsBootPromise',x.ctx),null);
}
// The first mobile bootstrap (without an explicit force flag) must not silently
// accept a partial getBootstrap ledger as an authoritative empty portfolio.
for (const failed of ['tradesOk','holdingsOk']) {
  const x=setup();
  x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
  x.response.portfolioReadStatus[failed]=false;
  const calls=[];
  x.ctx.requestGsheetActionJson=async action=>{
    calls.push(action);
    return action==='getBootstrap'?x.response:{status:'error',errorCode:'SERVER_ERROR'};
  };
  const before=[...x.storage];
  assert.equal(await x.ctx.loadSettings(),false,
    'initial bootstrap must fail closed on '+failed);
  assert.deepEqual(calls,['getBootstrap',failed==='tradesOk'?'getTrades':'getHoldings'],
    'only the failed financial subread may retry');
  assert.match(x.ctx.getGsheetSettingsLoadFailure(),
    new RegExp(failed==='tradesOk'?'TRADES_READ_FAILED':'HOLDINGS_READ_FAILED'));
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),false);
  assert.equal(x.writes,0,'partial read cannot create financial writes');
  assert.deepEqual([...x.storage],before,'partial read preserves local original');
}
// A first-load mobile fallback to legacy getSettings must not claim a
// successful restore when getTrades or getHoldings fails. Both reads are
// required before any remote Settings overwrite or empty-ledger acceptance.
for(const failedAction of ['getTrades','getHoldings']) {
  const x=setup(),calls=[];
  x.ctx.requestGsheetActionJson=async action=>{
    calls.push(action);
    if(action==='getBootstrap') return {status:'error',errorCode:'UNKNOWN_ACTION'};
    if(action==='getSettings') return {status:'ok',settings:x.response.settings};
    if(action===failedAction)return {status:'error',errorCode:'CLIENT_TIMEOUT'};
    if(action==='getTrades')return {status:'ok',trades:[]};
    if(action==='getHoldings')return {status:'ok',holdings:[]};
    throw Error('unexpected action '+action);
  };
  const before=[...x.storage];
  assert.equal(await x.ctx.loadSettings(),false,'legacy first-load '+failedAction+' must fail closed');
  assert.deepEqual(calls,['getBootstrap','getSettings','getTrades','getHoldings']);
  assert.match(x.ctx.getGsheetSettingsLoadFailure(),
    new RegExp(failedAction==='getTrades'?'TRADES_READ_FAILED':'HOLDINGS_READ_FAILED'));
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),false);
  assert.equal(vm.runInContext('rawTrades.length',x.ctx),0);
  assert.deepEqual([...x.storage],before,'failed legacy financial read cannot mutate local storage');
  assert.equal(x.writes,0,'failed legacy read cannot POST financial payloads');
}
// Definite Bootstrap failures must not trigger a second 10s+ getSettings
// request. Legacy UNKNOWN_ACTION still uses the compatibility fallback above.
for (const failureCode of [
  'CLIENT_TIMEOUT', 'INVALID_RESPONSE', 'SERVER_ERROR',
  'HTTP_401', 'HTTP_403', 'HTTP_429'
]) {
  const x=setup(), calls=[];
  x.ctx.requestGsheetActionJson=async action=>{
    calls.push(action);
    return {status:'error',errorCode:failureCode};
  };
  assert.equal(await x.ctx.loadSettings(),false,'Bootstrap '+failureCode+' must fail closed');
  assert.deepEqual(calls,['getBootstrap'],'no redundant getSettings after '+failureCode);
  assert.match(x.ctx.getGsheetSettingsLoadFailure(),new RegExp(failureCode));
  assert.equal(x.writes,0,'failed Bootstrap never writes financial state');
}
{
  const x=setup(),calls=[];
  x.ctx.requestGsheetActionJson=async action=>{
    calls.push(action);
    return {status:'error',message:'인증 실패'};
  };
  assert.equal(await x.ctx.loadSettings(),false);
  assert.deepEqual(calls,['getBootstrap'],'auth rejection must not downgrade to legacy');
  assert.match(x.ctx.getGsheetSettingsLoadFailure(),/GAS_AUTH_REJECTED/);
  assert.equal(x.writes,0);
}
// A partially successful Bootstrap can be recovered with exactly one
// authenticated read-only GET per failed financial subread. Never echo a
// successfully restored ledger back to GAS or create a dirty journal.
for (const failed of ['tradesOk','holdingsOk']) {
  const x=setup();
  x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
  x.response.portfolioReadStatus[failed]=false;
  const calls=[];
  const trade={date:'2026-10-07',tradeType:'buy',acct:'일반',
    name:'테스트',code:'005930',qty:2,price:100,assetType:'주식'};
  const holding={acct:'일반',name:'테스트',code:'005930',qty:2,
    costAmt:200,assetType:'주식'};
  x.response.trades=failed==='tradesOk'?[...[]]:[trade];
  x.response.holdings=failed==='holdingsOk'?[...[]]:[holding];
  x.ctx.requestGsheetActionJson=async (action,params,options)=>{
    calls.push(action);
    if(action==='getBootstrap')return x.response;
    assert.equal(options.retry,0,'financial subread must not do repeated writes/requests');
    assert.equal(options.timeoutMs,20000);
    assert.equal(options.preserveError,true);
    return action==='getTrades'?{status:'ok',trades:[trade]}
      :action==='getHoldings'?{status:'ok',holdings:[holding]}
      :{status:'error'};
  };
  let saveCalls=[];
  const originalSave=x.ctx.saveHoldings;
  x.ctx.saveHoldings=(opts)=>{saveCalls.push(opts);return originalSave(opts);};
  assert.equal(await x.ctx.loadSettings(),true,
    'a separately verified subread should restore the first mobile session');
  assert.deepEqual(calls,['getBootstrap',failed==='tradesOk'?'getTrades':'getHoldings']);
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),true);
  assert.equal(vm.runInContext('rawTrades.length',x.ctx),1);
  assert.ok(saveCalls.some(opts=>opts?.skipGsheet===true),
    'remote financial restore must be local-only, never GAS writeback');
  assert.equal(x.writes,0);
  assert.equal(x.ctx._getPortfolioRemoteDirty(),null);
}
// #734: v9.294 Bootstrap advertises protocol 0 if only its trades subread
// fails. An independently successful getTrades GET may return the 14-column
// ledger and a valid revision. It must restore BOTH the data and the v2 CAS
// capability, never allow a silent 13-column/legacy syncTrades fallback.
for(const mode of ['valid-v2','bad-revision','missing-id','downgrade']) {
 const x=setup(),actions=[];
 const target=vm.runInContext('GSHEET_API_URL',x.ctx);
 x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
 x.response.portfolioReadStatus.tradesOk=false;
 x.response.tradeLedgerProtocolVersion=0;
 x.response.ledgerRevision='';
 x.response.trades=[];
 const trade={id:'tr_partialV2_000001',date:'2026-10-07',tradeType:'buy',
  acct:'일반',name:'테스트',code:'005930',qty:2,price:100,
  assetType:'주식',memo:'',ratio:0,fractionalCash:0};
 const fallback={
  status:'ok',tradeLedgerProtocolVersion:mode==='downgrade'?0:2,
  ledgerRevision:mode==='bad-revision'?'bad-revision':'a'.repeat(64),
  trades:mode==='missing-id'?[{...trade,id:''}]:[trade]
 };
 // A previously pinned v2 target must not be downgraded by a partial GET.
 if(mode==='downgrade')x.ctx._tradeLedgerV2RequiredTargets={[target]:true};
 x.ctx.requestGsheetActionJson=async action=>{
  actions.push(action);
  if(action==='getBootstrap')return x.response;
  if(action==='getTrades')return fallback;
  throw Error('unexpected extra read or mutation '+action);
 };
 const loaded=await x.ctx.loadSettings();
 assert.equal(loaded,mode==='valid-v2','partial v2 recovery '+mode);
 assert.deepEqual(actions,['getBootstrap','getTrades'],
  'bounded single fallback GET; no remote write '+mode);
 assert.equal(x.writes,0,'never mutate production finance in a restore');
 if(mode==='valid-v2'){
  assert.equal(x.ctx._tradeLedgerV2RequiredTargets[target],true);
  const base=x.ctx._tradeLedgerV2BaselineTargets[target];
  assert.equal(base?.protocol,2);
  assert.equal(base?.revision,'a'.repeat(64));
  assert.deepEqual(Array.from(base.trades.map(t=>t.id)),[trade.id]);
  assert.equal(vm.runInContext('rawTrades.length',x.ctx),1);
  assert.equal(x.ctx._getPortfolioRemoteDirty(),null);
 }else{
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),false);
  assert.equal(vm.runInContext('rawTrades.length',x.ctx),0);
  assert.match(x.ctx.getGsheetSettingsLoadFailure(),
   /TRADE_V2_FALLBACK_(?:REVISION|PROTOCOL)_UNVERIFIED/);
  assert.equal(x.ctx._tradeLedgerV2BaselineTargets?.[target],undefined);
 }
}
// Apps Script denies a bad token with JSON HTTP 200; do not misreport it as
// missing stock codes or a generic invalid Settings payload.
{
  const x=setup();
  x.ctx.requestGsheetActionJson=async()=>({status:'error',message:'인증 실패'});
  assert.equal(await x.ctx.loadSettings(),false);
  assert.match(x.ctx.getGsheetSettingsLoadFailure(),/GAS_AUTH_REJECTED/);
  assert.equal(x.writes,0);
}
for(const failed of ['tradesOk','holdingsOk']) {
  h=setup();h.response.portfolioReadStatus[failed]=false;
  const calls=[];
  h.ctx.requestGsheetActionJson=async action=>{
    calls.push(action);
    return action==='getBootstrap'?h.response:{status:'error',errorCode:'CLIENT_TIMEOUT'};
  };
  const before=[...h.storage];
  assert.equal(await h.ctx.loadSettings(null,{forcePortfolioRestore:true}),false);
  assert.deepEqual(calls,['getBootstrap',failed==='tradesOk'?'getTrades':'getHoldings']);
  assert.match(h.ctx.getGsheetSettingsLoadFailure(),new RegExp(failed==='tradesOk'?'TRADES_READ_FAILED':'HOLDINGS_READ_FAILED'));
  assert.deepEqual([...h.storage],before,'forced read failure must precede local settings application');
  assert.equal(h.writes,0);
  assert.equal(vm.runInContext('_gsPortfolioRestoreRequired',h.ctx),true);
}
h=setup();
h.ctx.requestGsheetActionJson=async(action,params,options)=>{
  assert.equal(options.preserveError,true);
  return {status:'error',errorCode:'CLIENT_TIMEOUT',message:'private response body'};
};
assert.equal(await h.ctx.loadSettings(),false);
assert.equal(await h.ctx._diagnoseGsheetGetSettings(),'설정 응답 · CLIENT_TIMEOUT');
assert.equal(h.writes,0);

h=setup();
let finish;
h.ctx.requestGsheetActionJson=()=>new Promise(resolve=>{finish=resolve;});
const oldLoad=h.ctx.loadSettings();
h.ctx.saveGsheetUrl('https://script.google.com/macros/s/other/exec');
h.ctx.requestGsheetActionJson=async()=>h.response;
assert.equal(await h.ctx.loadSettings(),true);
finish({status:'error',message:'old failure'});
assert.equal(await oldLoad,false);
assert.equal(h.ctx.getGsheetSettingsLoadFailure(),'','stale completion cannot overwrite a newer success');
assert.equal(h.writes,0);

// Exercise actual request transport: token reads use POST without invoking a write action.
h=setup();
h.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
vm.runInContext(`EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'});
  _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100});
  _markPortfolioRemoteDirty();`,h.ctx);
let syncFailed=true;
h.ctx.requestGsheetFormJson=async(action)=>action==='syncTrades' && syncFailed
  ? {status:'error',saveState:'failed',message:'syncTrades 실패: 거래이력 쓰기 후 검증 실패'}
  : {status:'ok',saveState:'success'};
assert.equal(await h.ctx.loadSettings(),false,'dirty ledger verification failure blocks Bootstrap completion');
assert.equal(await h.ctx._diagnoseGsheetGetSettings(),'미동기화 거래·보유 확인 · TRADES_SAVE_FAILED · PORTFOLIO_SYNC_FAILED');
assert.ok(h.ctx._getPortfolioRemoteDirty(),'failed pending payload must remain retryable');
assert.equal(vm.runInContext('_gsBootRestored',h.ctx),false);
assert.equal(vm.runInContext("rawTrades[0].code",h.ctx),'005930');
syncFailed=false;
assert.equal(await h.ctx.loadSettings(),true,'successful source verification permits Bootstrap retry');
assert.equal(h.ctx._getPortfolioRemoteDirty(),null);
assert.equal(h.ctx.getGsheetSettingsLoadFailure(),'');

// Exercise actual request transport: token reads use POST without invoking a write action.
h=setup();
h.ctx.setTimeout=()=>0;
h.ctx.fetch=async(url,options)=>{
  assert.equal(options.method,'POST');
  const body=new URLSearchParams(options.body);
  assert.equal(body.get('action'),'getSettings');
  assert.equal(body.get('accessToken'),'fixture-token');
  return {ok:true,json:async()=>h.response};
};
h.ctx.saveGsheetAccessToken('fixture-token');
Object.assign(h.ctx,h.realTransport);
assert.equal((await h.ctx.requestGsheetActionJson('getSettings',{},{})).status,'ok');
assert.equal(h.writes,0);



// Candidate credentials must be probed without replacing a working token,
// then re-validated against the full authoritative ledger before price writes.
{
  const x=setup();
  x.ctx.setTimeout=()=>0;
  // The default harness blocks all form calls; explicitly restore the
  // production read-only transport to exercise a candidate token probe.
  x.ctx.requestGsheetFormJson=x.realTransport.requestGsheetFormJson;
  // Probe uses the real form transport. Bootstrap uses a complete synthetic
  // server response; no production calls or mutation are permitted in CI.
  x.ctx.requestGsheetActionJson=async()=>x.response;
  const oldToken='existing-private-token';
  x.ctx.saveGsheetAccessToken(oldToken);
  x.ctx.fetch=async(_url,opts)=>{
    const body=new URLSearchParams(opts.body);
    assert.equal(body.get('action'),'getSettings');
    assert.equal(body.get('accessToken'),'candidate-private-token');
    assert.equal(x.ctx.getGsheetAccessToken(),oldToken,'candidate must not be persisted by the probe');
    return {ok:true,json:async()=>x.response};
  };
  assert.equal((await x.ctx.requestGsheetFormJson('getSettings',{},{
    accessTokenOverride:'candidate-private-token'
  })).status,'ok');
  assert.equal(x.ctx.getGsheetAccessToken(),oldToken);
  assert.equal(await x.ctx.loadSettings(),true);
  const before=x.ctx.getGsheetConnectionGeneration();
  x.ctx.saveGsheetAccessToken('candidate-private-token');
  assert.equal(x.ctx.getGsheetConnectionGeneration(),before+1);
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),false);
  assert.equal(vm.runInContext('_gsPortfolioRestoreRequired',x.ctx),true);
  assert.equal(x.writes,0);
  assert.equal(await x.ctx.bootstrapGsheetSettings(),true);
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),true);
  x.ctx.saveGsheetAccessToken('candidate-private-token');
  assert.equal(x.ctx.getGsheetConnectionGeneration(),before+1,'unchanged credential is a no-op');
  x.ctx.saveGsheetAccessToken('');
  assert.equal(x.ctx.getGsheetConnectionGeneration(),before+2,'clearing auth invalidates prior restore');
  assert.equal(vm.runInContext('_gsBootRestored',x.ctx),false);
  assert.equal(x.writes,0);
}
// Failed or stale browser token verification must preserve the old credential
// and must not treat getSettings success alone as financial-ledger recovery.
for (const outcome of ['denied','accepted','changed-connection']) {
  const x=setup();
  const input={value:'new-private-token-1234567890'};
  const status={textContent:'',style:{}};
  // $el is a lexical const in core_storage.js; mock its DOM dependency.
  x.ctx.document.getElementById=id=>id==='gsheetAccessTokenInput'?input:
    id==='gsheetAccessTokenStatus'?status:null;
  x.ctx.showToast=()=>{};
  x.ctx.renderView=()=>{};
  x.ctx.saveGsheetAccessToken('old-private-token-123456789');
  const before=x.ctx.getGsheetConnectionGeneration();
  let called=0;
  x.ctx.requestGsheetFormJson=async(action,params,opts)=>{
    assert.equal(action,'getSettings');
    assert.equal(opts.accessTokenOverride,input.value);
    assert.equal(x.ctx.getGsheetAccessToken(),'old-private-token-123456789');
    called++;
    if (outcome==='changed-connection') x.ctx.saveGsheetUrl('https://script.google.com/macros/s/new-target/exec');
    return outcome==='denied'?{status:'error',message:'인증 실패'}:
      {status:'ok',settings:x.response.settings};
  };
  await x.ctx.saveGsheetAccessTokenFromUI();
  assert.equal(called,1);
  if (outcome!=='accepted') {
    assert.equal(x.ctx.getGsheetAccessToken(),'old-private-token-123456789');
    assert.ok(!x.ctx.getGsheetAccessToken().includes('new-private'));
    assert.equal(x.ctx.getGsheetConnectionGeneration(),before+(outcome==='changed-connection'?1:0));
    assert.equal(x.writes,0);
  } else {
    assert.equal(x.ctx.getGsheetAccessToken(),'new-private-token-1234567890');
    assert.equal(vm.runInContext('_gsBootRestored',x.ctx),true,
      'successful probe must be followed by full authoritative bootstrap');
    assert.equal(vm.runInContext('_gsPortfolioRestoreRequired',x.ctx),false);
    assert.equal(x.writes,0);
  }
}

// Production bootstrap: remote code master is available before local master
// application, so a pinned dirty payload should not create false unmatched logs.
h=setup();
h.response.codes=[{code:'005930',name:'테스트',type:'주식',sector:'기타'}];
vm.runInContext(`EDITABLE_PRICES.length=0; _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100});
  _markPortfolioRemoteDirty();`,h.ctx);
let remoteTrades=[],issueWrites=0;
h.ctx.requestGsheetFormJson=async(action,params)=>{
  if(action==='syncTrades')remoteTrades=JSON.parse(params.data);
  if(action==='saveSyncIssues')issueWrites++;
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(),true,'same Bootstrap response master validates early trade retry');
assert.equal(remoteTrades.length,1,'complete trade list submitted');
assert.equal(remoteTrades[0].code,'005930','canonical server code with leading zero');
assert.equal(issueWrites,0,'known trade should not create spurious unmatched issue logs');
assert.equal(h.ctx._getPortfolioRemoteDirty(),null,'verified retry clears its dirty marker');

// Cross-connection master conflict: the exact same server code must win
// over the stale, differently coded local name while retrying this target.
h=setup();
h.response.codes=[{code:'005930',name:'테스트',type:'주식'}];
vm.runInContext(`EDITABLE_PRICES.push({name:'테스트',code:'000660',assetType:'주식'});
  _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100});
  _markPortfolioRemoteDirty();`,h.ctx);
let conflictPayload=null;
h.ctx.requestGsheetFormJson=async(action,params)=>{
  if(action==='syncTrades')conflictPayload=JSON.parse(params.data);
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(),true);
assert.equal(conflictPayload?.[0]?.code,'005930','stale local stock master cannot rewrite server-confirmed code');

// Server master disagrees with the local un-restored ledger: fail closed before
// overwriting any source trades, while preserving the retryable dirty payload.
h=setup();
h.response.codes=[{code:'005930',name:'테스트',type:'주식'}];
vm.runInContext(`EDITABLE_PRICES.length=0; _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'미등록',code:'999999',qty:1,price:100});
  rawHoldings.push({name:'미등록',code:'999999',qty:1,cost:100,acct:'계좌'});
  _markPortfolioRemoteDirty();`,h.ctx);
let unsafeTradePosts=0,unsafeHoldingsPosts=0;
h.ctx.requestGsheetFormJson=async(action)=>{
  if(action==='syncTrades')unsafeTradePosts++;
  if(action==='syncHoldings')unsafeHoldingsPosts++;
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(),false,'unmatched trade blocks authoritative retry');
assert.equal(unsafeTradePosts,0,'unknown trade may not overwrite server ledger');
assert.equal(unsafeHoldingsPosts,0,'failed master preflight must also block parallel holdings write');
assert.ok(h.ctx._getPortfolioRemoteDirty(),'failed master validation retains dirty source');
assert.equal(h.ctx.getGsheetSettingsLoadFailure(),'미동기화 거래·보유 확인 · MASTER_VALIDATION_FAILED · PORTFOLIO_SYNC_FAILED');
// Same-name-but-different-code is NOT proof of identity: block a silent
// reassignment when the original trade code is unknown to the server master.
h=setup();
h.response.codes=[{code:'005930',name:'테스트',type:'주식'}];
vm.runInContext(`EDITABLE_PRICES.length=0; _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'999999',qty:1,price:100});
  _markPortfolioRemoteDirty();`,h.ctx);
let mismatchedCodePosts=0;
h.ctx.requestGsheetFormJson=async(action)=>{
  if(action==='syncTrades')mismatchedCodePosts++;
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(),false,'same-name mismatched code cannot be silently replaced');
assert.equal(mismatchedCodePosts,0);
assert.ok(h.ctx._getPortfolioRemoteDirty(),'unknown-code trade remains retryable');

// A malformed pinned source row must not be dropped while the rest of the
// dirty ledger is saved as if it were complete.
h=setup();
h.response.codes=[{code:'005930',name:'테스트',type:'주식'}];
vm.runInContext(`EDITABLE_PRICES.length=0; _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100},
    {date:'',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100});
  rawHoldings.push({name:'테스트',code:'005930',qty:1,cost:100,acct:'계좌'});
  _markPortfolioRemoteDirty();`,h.ctx);
let filteredLedgerPosts=0,filteredHoldingsPosts=0;
h.ctx.requestGsheetFormJson=async(action)=>{
  if(action==='syncTrades')filteredLedgerPosts++;
  if(action==='syncHoldings')filteredHoldingsPosts++;
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(),false,'malformed dirty source fails closed');
assert.equal(filteredLedgerPosts,0,'filtered dirty source must never overwrite remote');
assert.equal(filteredHoldingsPosts,0,'malformed trade blocks parallel holdings write');
assert.ok(h.ctx._getPortfolioRemoteDirty(),'incomplete retry retains exact original dirty source');

// Codeless funds/TDFs are represented in same-connection Settings, not
// getCodeItems(). They must remain retryable without authorizing other stocks.
for (const fundSource of ['EDITABLE_PRICES','fundDirect']) {
  h=setup();
  h.response.codes=[{code:'005930',name:'테스트',type:'주식'}];
  if (fundSource === 'EDITABLE_PRICES') {
    h.response.settings.EDITABLE_PRICES.push({name:'코드없는 펀드',code:'',assetType:'펀드'});
  } else {
    h.response.settings.fundDirect={'코드없는 펀드':{type:'TDF',cost:1000}};
  }
  vm.runInContext(`EDITABLE_PRICES.length=0; _invalidateEPIndex();
    rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'연금',name:'코드없는 펀드',code:'',assetType:'펀드',qty:1,price:1000});
    _markPortfolioRemoteDirty();`,h.ctx);
  let fundSaved=null, fundIssueCount=0;
  h.ctx.requestGsheetFormJson=async(action,params)=>{
    if(action==='syncTrades')fundSaved=JSON.parse(params.data);
    if(action==='saveSyncIssues')fundIssueCount++;
    return {status:'ok',saveState:'success'};
  };
  let restoredException='';
  h.ctx.console.warn=(...args)=>{for(const part of args)if(part?.message)restoredException=String(part.message);};
  const codelessResult = await h.ctx.loadSettings();
  assert.equal(codelessResult,true,`${fundSource}: codeless fund must not deadlock restore · ${h.ctx.getGsheetSettingsLoadFailure()} · ${restoredException}`);
  assert.equal(fundSaved?.length,1);
  assert.equal(fundSaved?.[0]?.code,'','codeless fund remains codeless');
  assert.equal(fundSaved?.[0]?.name,'코드없는 펀드');
  assert.equal(fundIssueCount,0,'validated same-server codeless fund creates no unmatched logs');
  assert.equal(h.ctx._getPortfolioRemoteDirty(),null,'verified codeless fund clears dirty state');
}

// getCodeItems intentionally excludes no-code TDF/direct-fund master entries.
// They must remain restorable without a fabricated KRX stock code.
h=setup();
h.response.codes=[];
h.response.settings.EDITABLE_PRICES=[{name:'직접 TDF',code:'',assetType:'TDF'},{name:'직접 펀드',code:'',assetType:'펀드'}];
vm.runInContext(`EDITABLE_PRICES.length=0; _invalidateEPIndex();
  STOCK_CODE['직접 TDF']='005930';
  rawTrades.push(
    {date:'2026-10-07',tradeType:'buy',acct:'연금',name:'직접 TDF',code:'',assetType:'TDF',qty:1,price:100},
    {date:'2026-10-07',tradeType:'buy',acct:'연금',name:'직접 펀드',code:'',assetType:'펀드',qty:1,price:100});
  _markPortfolioRemoteDirty();`,h.ctx);
let fundOnlyTradePosts=0,fundOnlyIssues=0,fundOnlyRows=null;
h.ctx.requestGsheetFormJson=async(action,params)=>{
  if(action==='syncTrades'){fundOnlyTradePosts++;fundOnlyRows=JSON.parse(params.data);}
  if(action==='saveSyncIssues')fundOnlyIssues++;
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(),true,'code-less fund/TDF dirty trades must remain restorable');
assert.equal(fundOnlyTradePosts,1,'funds restored through one sync');
assert.deepEqual(fundOnlyRows.map(r=>r.code),['',''],'stale local stock code cannot leak into direct fund');
assert.deepEqual(fundOnlyRows.map(r=>r.assetType),['TDF','펀드']);
assert.equal(fundOnlyIssues,0,'valid code-less fund/TDF must not create unmatched issues');
assert.equal(h.ctx._getPortfolioRemoteDirty(),null,'fund restore clears dirty after success');

// A code-bearing trade cannot claim the direct-fund exemption, even if its
// assetType says TDF; neither holdings nor trades should be posted.
h=setup();
h.response.codes=[];
vm.runInContext(`EDITABLE_PRICES.length=0; _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'연금',name:'위장 펀드',code:'999999',assetType:'TDF',qty:1,price:100});
  rawHoldings.push({name:'위장 펀드',code:'999999',qty:1,cost:100,acct:'연금'});
  _markPortfolioRemoteDirty();`,h.ctx);
let forgedPosts=[];
h.ctx.requestGsheetFormJson=async(action)=>{forgedPosts.push(action);return {status:'ok',saveState:'success'};};
assert.equal(await h.ctx.loadSettings(),false,'unknown coded asset fails master preflight');
assert.ok(!forgedPosts.includes('syncTrades')&&!forgedPosts.includes('syncHoldings'));
assert.ok(h.ctx._getPortfolioRemoteDirty(),'coded trade remains retryable');

// Codex PR #493 P1: legacy GAS getBootstrap fallback cannot authorize dirty
// trades against this connection's master, even if stale local names match.
h=setup();
vm.runInContext(`EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'});
  _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100});
  rawHoldings.push({name:'테스트',code:'005930',qty:1,cost:100,acct:'계좌'});
  _markPortfolioRemoteDirty();`,h.ctx);
const seenLegacyActions=[];
h.ctx.requestGsheetActionJson=async action=>{
  seenLegacyActions.push(action);
  return action==='getBootstrap'
    ?{status:'error',errorCode:'UNKNOWN_ACTION'}:{...h.response,codes:undefined};
};
let legacyWrites=0;
h.ctx.requestGsheetFormJson=async action=>{
  if(action==='syncTrades'||action==='syncHoldings')legacyWrites++;
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(),false,
  'legacy GAS must not write source dirty ledger before authenticated master proof');
assert.deepEqual(seenLegacyActions,['getBootstrap','getSettings']);
assert.equal(legacyWrites,0,'legacy fallback must block both trade and holdings writes');
assert.match(h.ctx.getGsheetSettingsLoadFailure(),/RESTORE_MASTER_UNAVAILABLE/);
assert.ok(h.ctx._getPortfolioRemoteDirty(),'legacy block preserves dirty payload for upgraded GAS retry');
assert.equal(vm.runInContext('_gsBootRestored',h.ctx),false);
const restoreSource = read('features/settings/settings.js');
const loopStart = restoreSource.indexOf('for (let lateAttempt = 0; lateAttempt < 6; lateAttempt++)');
const lateMasterGuard = restoreSource.indexOf('if ((latePending || lateDirty) && !Array.isArray(bootstrapMasterForRetry))',loopStart);
const pendingWriterCall = restoreSource.indexOf('const latePendingResult = await _retryPendingExplicitEmptyTradeSync(',loopStart);
assert.ok(loopStart > 0 && lateMasterGuard > loopStart && pendingWriterCall > lateMasterGuard,
  'late pending + dirty master guard must precede any retry writer');

// Regression: pending + dirty created AFTER getBootstrap starts but BEFORE
// legacy getSettings resolves must not execute the pending writer first.
// The writer would otherwise POST syncHoldings/syncTrades/saveSettings using
// stale browser master before late-dirty guard rejects the restore.
h=setup();
let releaseBootstrap;
const legacyLateActions=[];
h.ctx.requestGsheetActionJson=async action=>{
  if(action==='getBootstrap')return new Promise(resolve=>{releaseBootstrap=resolve;});
  legacyLateActions.push(action);
  if(action==='getSettings')return {...h.response,codes:undefined};
  if(action==='getTrades')return {status:'ok',trades:[]};
  if(action==='getHoldings')return {status:'ok',holdings:[]};
  return {status:'error',errorCode:'UNKNOWN_ACTION'};
};
h.ctx.requestGsheetFormJson=async action=>{
  legacyLateActions.push(action);
  return {status:'ok',saveState:'success'};
};
const inFlightLegacyRestore=h.ctx.loadSettings(null,{forcePortfolioRestore:true});
assert.equal(typeof releaseBootstrap,'function');
vm.runInContext(`
  EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'});
  _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',
    name:'테스트',code:'005930',qty:1,price:100});
  rawHoldings.push({name:'테스트',code:'005930',qty:1,cost:100,acct:'계좌'});
  _setPendingExplicitEmptyTradeSync({target:GSHEET_API_URL,from:'user-delete'});
  _markPortfolioRemoteDirty();
`,h.ctx);
assert.ok(h.ctx._getPendingExplicitEmptyTradeSync(),'late pending setup');
assert.ok(h.ctx._getPortfolioRemoteDirty(),'late dirty setup');
releaseBootstrap({status:'error',errorCode:'UNKNOWN_ACTION'});
assert.equal(await inFlightLegacyRestore,false,
  'legacy getSettings with late pending/dirty must fail closed');
for(const action of ['syncHoldings','syncTrades','saveSettings'])
  assert.ok(!legacyLateActions.includes(action),
    'late pending must not perform '+action+' before pinned master check');
assert.match(h.ctx.getGsheetSettingsLoadFailure(),/RESTORE_MASTER_UNAVAILABLE/);
assert.ok(h.ctx._getPendingExplicitEmptyTradeSync(),'retryable late pending retained');
assert.ok(h.ctx._getPortfolioRemoteDirty(),'retryable late dirty retained');
assert.equal(vm.runInContext('rawTrades.length',h.ctx),1,
  'local new trade survives refused legacy pull');
assert.equal(vm.runInContext('_gsBootRestored',h.ctx),false);

// A pending deletion at load start also cannot sync its holdings/trades
// before an upgraded Bootstrap proves the active connection's master.
h=setup();
vm.runInContext(`_setPendingExplicitEmptyTradeSync({target:GSHEET_API_URL,from:'user-delete'});`,h.ctx);
const noMasterWrites=[];
h.ctx.requestGsheetActionJson=async action=>action==='getBootstrap'
  ?{status:'error',errorCode:'UNKNOWN_ACTION'}:{...h.response,codes:undefined};
h.ctx.requestGsheetFormJson=async action=>{
  noMasterWrites.push(action);
  return {status:'ok',saveState:'success'};
};
assert.equal(await h.ctx.loadSettings(null,{forcePortfolioRestore:true}),false);
assert.equal(noMasterWrites.length,0,'initial pending on legacy must not write');
assert.ok(h.ctx._getPendingExplicitEmptyTradeSync(),'initial pending preserved');
assert.match(h.ctx.getGsheetSettingsLoadFailure(),/RESTORE_MASTER_UNAVAILABLE/);



// Full-payload preflight: empty trades must not authorize unrelated holdings or funds.
for (const scenario of [
  {name:'holdings only, unknown code',payload:"rawHoldings.push({name:'이전 종목',code:'999999',qty:1,cost:100,acct:'일반'});"},
  {name:'holdings code/name mismatch',payload:"rawHoldings.push({name:'이전 종목',code:'005930',qty:1,cost:100,acct:'일반'});"},
  {name:'valid trade but unrelated holding',payload:"rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'테스트',code:'005930',qty:1,price:100}); rawHoldings.push({name:'이전 종목',code:'999999',qty:1,cost:100,acct:'일반'});"},
  {name:'fundDirect only, not on server',payload:"fundDirect['이전 TDF']={type:'TDF',cost:1000};"},
  {name:'valid trade but unrelated direct fund',payload:"rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'테스트',code:'005930',qty:1,price:100}); fundDirect['이전 TDF']={type:'TDF',cost:1000};"},
  {name:'forged code-less TDF holding',payload:"rawHoldings.push({name:'이전 TDF',code:'',assetType:'TDF',qty:1,cost:100,acct:'연금'});"},
]) {
  h=setup(); h.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
  vm.runInContext(scenario.payload+" _markPortfolioRemoteDirty();",h.ctx);
  const posted=[];
  h.ctx.requestGsheetFormJson=async action=>{posted.push(action);return {status:'ok',saveState:'success'};};
  assert.equal(await h.ctx.loadSettings(),false,scenario.name+' must fail closed');
  assert.ok(!posted.some(action=>['syncHoldings','syncTrades','saveSettings'].includes(action)),
    scenario.name+' must not write either remote payload');
  assert.ok(h.ctx._getPortfolioRemoteDirty(),scenario.name+' must preserve dirty source');
}
for (const scenario of [
  {name:'known stock holdings, no trades',payload:"rawHoldings.push({name:'테스트',code:'005930',qty:1,cost:100,acct:'일반'});"},
  {name:'known direct fund',serverFund:{'직접 TDF':{type:'TDF',cost:1000}},
    payload:"fundDirect['직접 TDF']={type:'TDF',cost:1200};"},
  {name:'known code-less fund holding',serverEP:{name:'직접 펀드',code:'',assetType:'펀드'},
    payload:"rawHoldings.push({name:'직접 펀드',code:'',assetType:'펀드',qty:1,cost:100,acct:'연금'});"},
]) {
  h=setup(); h.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
  if (scenario.serverFund) h.response.settings.fundDirect=scenario.serverFund;
  if (scenario.serverEP) h.response.settings.EDITABLE_PRICES.push(scenario.serverEP);
  vm.runInContext(scenario.payload+" _markPortfolioRemoteDirty();",h.ctx);
  const posted=[];
  h.ctx.requestGsheetFormJson=async action=>{posted.push(action);return {status:'ok',saveState:'success',synced:1};};
  assert.equal(await h.ctx.loadSettings(),true,scenario.name+' should recover');
  assert.ok(posted.includes('syncHoldings'),scenario.name+' must write verified holdings');
  assert.ok(posted.includes('saveSettings'),scenario.name+' must write verified settings');
  assert.equal(h.ctx._getPortfolioRemoteDirty(),null);
}
// Pending recovery uses a separate writer; direct-fund validation must precede it.
h=setup();
vm.runInContext("rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'테스트',code:'005930',qty:1,price:100}); fundDirect['이전 TDF']={type:'TDF',cost:1000}; _setPendingExplicitEmptyTradeSync({from:'2026-10-07',target:GSHEET_API_URL});",h.ctx);
const preflightPendingPosts=[];
h.ctx.requestGsheetFormJson=async action=>{preflightPendingPosts.push(action);return {status:'ok',saveState:'success'};};
assert.equal(await h.ctx._retryPendingExplicitEmptyTradeSync({
  targetUrl:'https://script.google.com/macros/s/test/exec',allowDuringRestore:true,
  preferCurrentPortfolio:true,masterCodesOverride:[{code:'005930',name:'테스트',type:'주식'}]
}),false,'pending current recovery must block stale fundDirect');
assert.equal(preflightPendingPosts.length,0,'pending preflight blocks all writes');
assert.ok(h.ctx._getPendingExplicitEmptyTradeSync(),'pending source is retained on failure');



// P1 self-review: missing holding code must come from pinned server master,
// not a previous connection's EDITABLE_PRICES/STOCK_CODE before settings apply.
h=setup();
h.response.codes=[{name:'테스트',code:'005930',type:'ETF'}];
vm.runInContext("EDITABLE_PRICES.length=0; EDITABLE_PRICES.push({name:'테스트',code:'999999',assetType:'주식'}); _invalidateEPIndex(); STOCK_CODE['테스트']='999999'; rawHoldings.push({name:'테스트',code:'',qty:1,cost:100,acct:'일반'}); _markPortfolioRemoteDirty();",h.ctx);
let pinnedHoldingPayload=null;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  if(action==='syncHoldings') pinnedHoldingPayload=JSON.parse(params.data);
  return {status:'ok',saveState:'success',synced:1};
};
assert.equal(await h.ctx.loadSettings(),true,'same-Bootstrap holding code must recover');
assert.equal(pinnedHoldingPayload?.[0]?.code,'005930','do not import prior-connection stock code');
assert.equal(pinnedHoldingPayload?.[0]?.assetType,'ETF','do not import prior-connection stock type');


// Codex P1: one valid code and an unrelated name MUST NOT authorize a trade.
// This was previously re-labeled by syncTradesToGsheet after preflight.
h=setup();
h.response.codes=[{name:'새 연결 종목',code:'005930',type:'주식'}];
vm.runInContext("rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'이전 연결 종목',code:'005930',qty:1,price:100}); _markPortfolioRemoteDirty();",h.ctx);
const mismatchPosts=[];
h.ctx.requestGsheetFormJson=async action=>{mismatchPosts.push(action);return {status:'ok',saveState:'success'};};
assert.equal(await h.ctx.loadSettings(),false,'same code with a different stock name must fail');
assert.ok(!mismatchPosts.some(action=>['syncHoldings','syncTrades','saveSettings','syncCodes'].includes(action)),
  'mismatched code-name pair cannot trigger any remote write');
assert.ok(h.ctx._getPortfolioRemoteDirty(),'mismatched transaction retained');

// A hard browser termination between code sheet A->B flush and failed
// Settings response leaves ONLY the local replacement journal, not a separate
// repair debt. Bootstrap must promote the confirmed pair before restoring A.
h=setup();
h.response.codes=[{name:'B',code:'222222',type:'주식',sector:'기타',currency:'KRW',market:'KR'}];
h.response.settings.EDITABLE_PRICES=[{name:'A',code:'111111',assetType:'주식',sector:'기타',targetWeight:37}];
vm.runInContext(`_pendingSameTargetCodeAdditions[GSHEET_API_URL]=[
  {sourceId:'TEST_SOURCE',name:'B',code:'222222',replaces:{name:'A',code:'111111'}}];
  lsSave(PORTFOLIO_PENDING_CODE_ADDITIONS_KEY,_pendingSameTargetCodeAdditions);`,h.ctx);
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0,
  'journal-only crash scenario begins without explicit Settings debt');
const crashActions=[];
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  crashActions.push(action);
  assert.equal(action,'syncCodes');
  assert.equal(params.forceSettingsRebase,'1');
  assert.equal(JSON.parse(params.settingsReplacements)[0].previousName,'A');
  h.response.settings.EDITABLE_PRICES=[{name:'B',code:'222222',assetType:'주식',
    sector:'기타',currency:'KRW',market:'KR',targetWeight:37}];
  return {status:'ok',updated:0};
};
assert.equal(await h.ctx.loadSettings(),true,'crash journal must repair Settings before stale Bootstrap');
assert.deepEqual(crashActions,['syncCodes'],'no append or normal mutation after journal promotion');
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='B'&&ep.targetWeight===37)",h.ctx),true);
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='A')",h.ctx),false);
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0);
h=setup();
h.response.codes=[{name:'B',code:'222222',type:'주식',sector:'기타',currency:'KRW',market:'KR'}];
h.response.settings.EDITABLE_PRICES=[{name:'A',code:'111111',assetType:'주식',targetWeight:37}];
vm.runInContext(`_pendingSameTargetCodeAdditions[GSHEET_API_URL]=[
  {sourceId:'TEST_SOURCE',name:'B',code:'222222',replaces:{name:'A',code:'111111'}}];`,h.ctx);
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async()=>({status:'error',errorCode:'CODE_SYNC_SETTINGS_FAILED'});
assert.equal(await h.ctx.loadSettings(),false,'failed repair must block stale Settings bootstrap');
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),1,
  'newly promoted proof survives failed repair');
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),1,
  'original journal survives until verified Settings readback');
console.log('✅ 브라우저 강제 종료 후 교체 journal 단독 보유 시 Settings 선복구·실패 보존 VM 통과');

// Legacy metadataOnly debt from an earlier browser used arbitrary first A.
// B's metadata was committed, Settings write failed, then a different tab
// deleted unrelated A from Codes AND Settings. Bootstrap must use the CURRENT full master B under CAS
// and may not insist that A is still present.
h=setup();
h.response.codes=[{name:'B',code:'222222',type:'주식',sector:'헬스케어',currency:'KRW',market:'KR'}];
h.response.settings.EDITABLE_PRICES=[
  {name:'B',code:'222222',assetType:'주식',sector:'기타',targetWeight:37}
];
vm.runInContext(`_rememberSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE',[
  {previousName:'A',previousCode:'111111',name:'A',code:'111111',metadataOnly:true}])`,h.ctx);
const metadataPosts=[];
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  metadataPosts.push(action);
  assert.equal(action,'syncCodes');
  assert.equal(params.forceSettingsRebase,'1');
  assert.equal(JSON.parse(params.settingsReplacements).length,1,
    'stale unrelated A metadata marker is forwarded with its own identity');
  assert.equal(JSON.parse(params.settingsReplacements)[0].metadataOnly,true);
  assert.deepEqual(Object.keys(JSON.parse(params.codes)),['B'],
    'canonical CAS excludes deleted A');
  h.response.settings.EDITABLE_PRICES=[
    {name:'B',code:'222222',assetType:'주식',sector:'헬스케어',
      currency:'KRW',market:'KR',targetWeight:37}
  ];
  return {status:'ok',updated:0};
};
assert.equal(await h.ctx.loadSettings(),true,
  'Bootstrap recovers previous metadataOnly debt despite unrelated A deletion');
assert.deepEqual(metadataPosts,['syncCodes']);
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='B'&&ep.sector==='헬스케어'&&ep.targetWeight===37)",h.ctx),true);
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='A'&&ep.code==='111111')",h.ctx),false);
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0);
console.log('✅ 오래된 무관 첫 행 metadataOnly 복구 부채가 삭제된 후에도 Bootstrap 수리 정상 통과');

// Codex P2: A->B was committed, but another tab legitimately deleted B
// before Settings migrated A. The pinned full master now has neither pair.
// Recover using current authoritative master (no phantom B replacement),
// prune stale A while retaining unrelated funds and LOAN, and clear debt.
h=setup();
h.response.codes=[{name:'C',code:'333333',type:'주식',sector:'기타',currency:'KRW',market:'KR'}];
h.response.settings.EDITABLE_PRICES=[
  {name:'A',code:'111111',assetType:'주식',sector:'기타',targetWeight:37},
  {name:'C',code:'333333',assetType:'주식',sector:'기타',targetWeight:20},
  {name:'펀드 미코드',code:'',assetType:'펀드',targetWeight:43}
];
h.response.settings.LOAN={balance:357000000};
vm.runInContext(`_rememberSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE',[
  {previousName:'A',previousCode:'111111',name:'B',code:'222222'}])`,h.ctx);
const deletedTargetPosts=[];
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  deletedTargetPosts.push(action);
  assert.equal(action,'syncCodes');
  assert.equal(params.forceSettingsRebase,'1');
  assert.deepEqual(Object.keys(JSON.parse(params.codes)),['C'],
    'authoritative current master cannot resurrect deleted B');
  assert.equal(JSON.parse(params.settingsReplacements).length,1);
  assert.equal(JSON.parse(params.settingsReplacements)[0].retired,true,
    'A->B target deletion must carry explicit tombstone, not blank provenance');
  h.response.settings.EDITABLE_PRICES=[
    {name:'C',code:'333333',assetType:'주식',sector:'기타',targetWeight:20},
    {name:'펀드 미코드',code:'',assetType:'펀드',targetWeight:43}
  ];
  return {status:'ok',updated:0};
};
assert.equal(await h.ctx.loadSettings(),true,
  'legitimate later deletion of B must not deadlock bootstrap forever');
assert.deepEqual(deletedTargetPosts,['syncCodes']);
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='A'||ep.name==='B')",h.ctx),false);
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='C'&&ep.targetWeight===20)",h.ctx),true);
assert.equal(h.response.settings.LOAN.balance,357000000);
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0);
console.log('✅ 교체 대상 B 후속 삭제 시 stale A 제거·현재 C/대출/펀드 보호 및 Bootstrap 부채 해제');

// The same absence must NEVER license an arbitrary colliding successor:
// if any old/new name or code survives with a DIFFERENT pair, refuse.
h=setup();
h.response.codes=[{name:'B',code:'999999',type:'주식',sector:'기타',currency:'KRW',market:'KR'}];
h.response.settings.EDITABLE_PRICES=[{name:'A',code:'111111',targetWeight:37}];
vm.runInContext(`_rememberSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE',[
  {previousName:'A',previousCode:'111111',name:'B',code:'222222'}])`,h.ctx);
let aliasWrites=0;
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async()=>{aliasWrites++;return {status:'ok'}};
assert.equal(await h.ctx.loadSettings(),false,'ambiguous reused target alias must fail closed');
assert.equal(aliasWrites,0,'do not overwrite Settings with ambiguous collision');
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),1);

// Name-only and code-only successful replacement must remain recoverable.
h=setup();
const classify=(debts,codes)=>vm.runInContext(
  '_classifyPinnedCodeSettingsRepairDebt('+JSON.stringify(debts)+','+JSON.stringify(codes)+')',h.ctx);
const nameOnly={previousName:'A',previousCode:'111111',name:'B',code:'111111'};
const codeOnly={previousName:'A',previousCode:'111111',name:'A',code:'222222'};
assert.equal(classify([nameOnly],[{name:'B',code:'111111'}]).length,1);
assert.equal(classify([codeOnly],[{name:'A',code:'222222'}]).length,1);
assert.equal(classify([codeOnly],[{name:'X',code:'111111'}]),null);
assert.equal(classify([nameOnly],[{name:'A',code:'111111'}]),null);
console.log('✅ 이름만·코드만 변경/별칭 충돌 원본 CAS 분류 회귀 통과');

// Settings-only repair debt must run on a clean Bootstrap with NO trades,
// holdings or pending code additions, before stale Settings can restore A.
h=setup();
h.response.codes=[{name:'B',code:'222222',type:'주식',sector:'기타',currency:'KRW',market:'KR'}];
h.response.settings.EDITABLE_PRICES=[{name:'A',code:'111111',assetType:'주식',sector:'기타',targetWeight:37}];
vm.runInContext(`_rememberSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE',[
  {previousName:'A',previousCode:'111111',name:'B',code:'222222'}])`,h.ctx);
const settingsRepairActions=[];
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  settingsRepairActions.push(action);
  assert.equal(action,'syncCodes','clean Bootstrap must perform Settings-only repair');
  assert.equal(params.forceSettingsRebase,'1');
  assert.equal(JSON.parse(params.replacements).length,0);
  assert.equal(JSON.parse(params.settingsReplacements)[0].previousName,'A');
  h.response.settings.EDITABLE_PRICES=[{name:'B',code:'222222',assetType:'주식',
    sector:'기타',currency:'KRW',market:'KR',targetWeight:37}];
  return {status:'ok',updated:0};
};
assert.equal(await h.ctx.loadSettings(),true,'clean Bootstrap retries saved Settings debt');
assert.deepEqual(settingsRepairActions,['syncCodes']);
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='B'&&ep.code==='222222'&&ep.targetWeight===37)",h.ctx),true,
  'Bootstrap must apply re-fetched Settings B, not the stale A payload');
assert.equal(vm.runInContext("EDITABLE_PRICES.some(ep=>ep.name==='A')",h.ctx),false);
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0);

h=setup();
h.response.codes=[{name:'B',code:'222222',type:'주식',sector:'기타',currency:'KRW',market:'KR'}];
h.response.settings.EDITABLE_PRICES=[{name:'A',code:'111111',assetType:'주식',sector:'기타',targetWeight:37}];
vm.runInContext(`_rememberSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE',[
  {previousName:'A',previousCode:'111111',name:'B',code:'222222'}])`,h.ctx);
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async()=>({status:'error',errorCode:'CODE_SYNC_SETTINGS_FAILED'});
assert.equal(await h.ctx.loadSettings(),false,
  'failed debt repair must block applying stale A / claiming Bootstrap success');
assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),1,
  'failed repair evidence survives reloading');
console.log('✅ 일반 Bootstrap의 Settings 복구 선처리·최신 설정 재조회·실패 차단 VM 통과');

// Codex P1: a code added through an authorized stock-edit session on the
// SAME target survives reload even if the original syncCodes POST failed.
h=setup();
h.response.codes=[{name:'기존 종목',code:'000660',type:'주식'}];
h.response.settings.EDITABLE_PRICES=[{name:'기존 종목',code:'000660',assetType:'주식'}];
assert.equal(await h.ctx.loadSettings(),true,'first Bootstrap establishes provenance');
vm.runInContext(`EDITABLE_PRICES.push({name:'신규 종목',code:'005930',assetType:'주식',sector:'반도체'});
  _invalidateEPIndex();
  rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'신규 종목',code:'005930',qty:1,price:100,acct:'일반'});
  rawHoldings.push({name:'신규 종목',code:'005930',qty:1,cost:100,acct:'일반'});
  if (!_recordSameTargetLocalCodeAddition({name:'신규 종목',code:'005930',assetType:'주식',sector:'반도체'},captureStockMasterEditSession())) throw Error('record rejected');
  _markPortfolioRemoteDirty();`,h.ctx);
const addedActions=[];
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  addedActions.push(action);
  if(action==='syncCodesAppendOnly') {
    const posted=JSON.parse(params.codes);
    assert.deepEqual(Object.keys(posted),['신규 종목'],'recovery uploads only proven missing code');
    assert.equal(posted['신규 종목'].code,'005930');
    h.response.codes.push({name:'신규 종목',code:'005930',type:'주식'});
  }
  return {status:'ok',saveState:'success',synced:1};
};
assert.equal(await h.ctx.loadSettings(null,{forcePortfolioRestore:true}),true,
  'proven same-target missing code must be read back before dirty write');
assert.equal(addedActions[0],'syncCodesAppendOnly','code master recovery must precede holdings/trades');
assert.ok(addedActions.includes('syncTrades'),'verified new trade must recover');
assert.equal(h.ctx._getPortfolioRemoteDirty(),null,'dirty source clears only on success');


// Codex P2: Code-only append does not persist Settings. A committed C row
// with failed HTTP acknowledgment must retain durable journal until CAS.
for (const fault of ['none','lost-ack','failed-settings']) {
  h=setup();
  h.response.codes=[{name:'A',code:'000660',type:'주식',sector:'기타',currency:'KRW',market:''}];
  h.response.settings.EDITABLE_PRICES=[{name:'A',code:'000660',assetType:'주식',sector:'기타',targetWeight:37,notes:'A memo'}];
  assert.equal(await h.ctx.loadSettings(),true);
  vm.runInContext(`const newC={name:'C',code:'005930',assetType:'주식',
    sector:'반도체',targetWeight:25,notes:'C memo'};
    EDITABLE_PRICES.push(newC);_invalidateEPIndex();
    if(!_recordSameTargetLocalCodeAddition(newC,captureStockMasterEditSession())) throw Error('journal failed');`,h.ctx);
  const actions=[];
  let failCAS=fault==='failed-settings';
  h.ctx.requestGsheetActionJson=async action=>action==='getCodeList'
    ? {status:'ok',codes:h.response.codes.map(x=>({...x})),codeMasterSourceId:'TEST_SOURCE'}
    : h.response;
  h.ctx.requestGsheetFormJson=async(action,p)=>{
    actions.push(action);
    if(action==='syncCodesAppendOnly'){
      assert.equal(JSON.parse(p.codes).C.code,'005930');
      h.response.codes.push({name:'C',code:'005930',type:'주식',sector:'반도체',currency:'KRW',market:''});
      return fault==='lost-ack'?null:{status:'ok',appended:true};
    }
    if(action==='syncCodes'){
      assert.equal(p.forceSettingsRebase,'1','must use Settings-only CAS');
      const proof=JSON.parse(p.settingsReplacements);
      assert.equal(proof.length,1);
      assert.equal(proof[0].metadataOnly,true);
      assert.equal(proof[0].name,'C');
      assert.equal(proof[0].userFields.targetWeight,25);
      assert.equal(proof[0].userFields.notes,'C memo');
      if(failCAS)return {status:'error',errorCode:'CODE_SYNC_SETTINGS_FAILED'};
      h.response.settings.EDITABLE_PRICES.push({name:'C',code:'005930',assetType:'주식',
        sector:'반도체',targetWeight:25,notes:'C memo'});
      return {status:'ok',updated:0};
    }
    throw Error('unexpected Bootstrap mutation '+action);
  };
  const first=await h.ctx.loadSettings();
  if(fault==='none')assert.equal(first,true,'first Bootstrap must settle Settings after append');
  else {
    assert.equal(first,false,'partial Codes/Settings write cannot finish Bootstrap');
    assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),1,
      'journal retained on failed or interrupted append');
    failCAS=false;
    assert.equal(await h.ctx.loadSettings(),true,'subsequent Bootstrap recovers exact committed C');
  }
  assert.equal(actions.filter(x=>x==='syncCodesAppendOnly').length,1,'never append C twice');
  assert.equal(h.response.codes.filter(x=>x.name==='C').length,1);
  assert.equal(h.response.settings.EDITABLE_PRICES.find(x=>x.name==='A').targetWeight,37);
  assert.equal(h.response.settings.EDITABLE_PRICES.find(x=>x.name==='C')?.targetWeight,25);
  assert.equal(vm.runInContext("EDITABLE_PRICES.some(x=>x.name==='C'&&x.targetWeight===25&&x.notes==='C memo')",h.ctx),true);
  assert.equal(vm.runInContext("_getSameTargetCodeSettingsRepairs(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0);
  assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL,'TEST_SOURCE').length",h.ctx),0);
}
console.log('✅ 신규 append-only Codes 성공 후 Settings CAS와 readback, ACK 유실 및 장애 재시도');

// A code registered on sheet A must not authorize any mutation on sheet B.
h=setup();
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext(`_recordSameTargetLocalCodeAddition({name:'신규 종목',code:'005930',assetType:'주식'},captureStockMasterEditSession());
  saveGsheetUrl('https://script.google.com/macros/s/other/exec');
  rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'신규 종목',code:'005930',qty:1,price:100});
  _markPortfolioRemoteDirty();`,h.ctx);
let crossWrites=0;
h.ctx.requestGsheetFormJson=async ()=>{crossWrites++;return {status:'ok',saveState:'success'};};
assert.equal(await h.ctx.loadSettings(),false,'sheet A journal cannot authorize sheet B');
assert.equal(crossWrites,0,'no cross-target code or ledger mutation');
assert.ok(h.ctx._getPortfolioRemoteDirty(),'cross-target dirty source preserved');

// A remote Settings master on the SAME target can also prove a code whose
// code-sheet update failed after the Settings update was acknowledged.
h=setup();
h.response.codes=[{name:'기존 종목',code:'000660',type:'주식'}];
h.response.settings.EDITABLE_PRICES=[{name:'기존 종목',code:'000660',assetType:'주식'},
  {name:'서버 설정 신규',code:'005930',assetType:'주식',sector:'반도체'}];
vm.runInContext("rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'서버 설정 신규',code:'005930',qty:1,price:100}); _markPortfolioRemoteDirty();",h.ctx);
const sameTargetPosts=[];
h.ctx.requestGsheetActionJson=async action=>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  sameTargetPosts.push(action);
  if(action==='syncCodesAppendOnly')h.response.codes.push({name:'서버 설정 신규',code:'005930',type:'주식'});
  return {status:'ok',saveState:'success',synced:1};
};
assert.equal(await h.ctx.loadSettings(),true,'same-server Settings supports code repair');
assert.equal(sameTargetPosts[0],'syncCodesAppendOnly');
assert.ok(sameTargetPosts.includes('syncTrades'));


// Self-review: a newly registered, as-yet untraded code must be durable.
h=setup();
h.response.codes=[{name:'기존 종목',code:'000660',type:'주식'}];
h.response.settings.EDITABLE_PRICES=[{name:'기존 종목',code:'000660',assetType:'주식'}];
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext("EDITABLE_PRICES.push({name:'미거래 신규',code:'005930',assetType:'주식',targetWeight:26,notes:'미거래 보존'}); _recordSameTargetLocalCodeAddition(EDITABLE_PRICES[EDITABLE_PRICES.length-1],captureStockMasterEditSession()); _markPortfolioRemoteDirty();",h.ctx);
const noTradeWrites=[];
h.ctx.requestGsheetActionJson=async action =>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  noTradeWrites.push(action);
  if (action==='syncCodesAppendOnly') {
    assert.deepEqual(Object.keys(JSON.parse(params.codes)),['미거래 신규']);
    h.response.codes.push({name:'미거래 신규',code:'005930',type:'주식'});
  } else if (action==='syncCodes') {
    const proof=JSON.parse(params.settingsReplacements);
    assert.equal(params.forceSettingsRebase,'1');
    assert.equal(proof[0].name,'미거래 신규');
    assert.equal(proof[0].userFields.targetWeight,26);
    h.response.settings.EDITABLE_PRICES.push({name:'미거래 신규',code:'005930',
      assetType:'주식',targetWeight:26,notes:'미거래 보존'});
  }
  return {status:'ok',saveState:'success',synced:1};
};
assert.equal(await h.ctx.loadSettings(null,{forcePortfolioRestore:true}),true);
assert.equal(noTradeWrites[0],'syncCodesAppendOnly','code-only journal must repair before other writes');
assert.equal(vm.runInContext("EDITABLE_PRICES.some(x=>x.name==='미거래 신규'&&x.code==='005930'&&x.targetWeight===26&&x.notes==='미거래 보존')",h.ctx),true,
  'untraded stock and user fields must remain in UI master');
assert.deepEqual(noTradeWrites.slice(0,2),['syncCodesAppendOnly','syncCodes'],
  'append-only Codes requires separate Settings CAS');
assert.equal(h.ctx._getPortfolioRemoteDirty(),null);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity).length",h.ctx),0,'verified journal cleared');

// Registration without a dirty ledger still needs replay.
h=setup();
h.response.codes=[{name:'기존 종목',code:'000660',type:'주식'}];
h.response.settings.EDITABLE_PRICES=[{name:'기존 종목',code:'000660',assetType:'주식'}];
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext("_recordSameTargetLocalCodeAddition({name:'독립 신규',code:'005930',assetType:'ETF'},captureStockMasterEditSession())",h.ctx);
const codeOnlyWrites=[];
h.ctx.requestGsheetActionJson=async action =>
  action==='getCodeList' ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
h.ctx.requestGsheetFormJson=async(action,params)=>{
  codeOnlyWrites.push(action);
  if(action==='syncCodesAppendOnly')h.response.codes.push({name:'독립 신규',code:'005930',type:'ETF'});
  if(action==='syncCodes') {
    assert.equal(params.forceSettingsRebase,'1');
    assert.equal(JSON.parse(params.settingsReplacements)[0].name,'독립 신규');
    h.response.settings.EDITABLE_PRICES.push({name:'독립 신규',code:'005930',assetType:'ETF'});
  }
  return {status:'ok',saveState:'success',synced:1};
};
assert.equal(await h.ctx.loadSettings(),true);
assert.deepEqual(codeOnlyWrites,['syncCodesAppendOnly','syncCodes'],
  'journal-only recovery must write Settings but not unrelated ledger');
assert.equal(vm.runInContext("EDITABLE_PRICES.some(x=>x.name==='독립 신규'&&x.code==='005930')",h.ctx),true);

// Explicit deletion never re-adds the removed stock.
h=setup();
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext("_recordSameTargetLocalCodeAddition({name:'삭제 종목',code:'005930',assetType:'주식'},captureStockMasterEditSession()); _forgetSameTargetLocalCodeAddition('삭제 종목','005930');",h.ctx);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity).length",h.ctx),0);
assert.match(fs.readFileSync('src/web/features/master/stock/mgmt_stock.js','utf8'),
  /_forgetSameTargetLocalCodeAddition\(\s*snapItem\.name\s*,\s*snapItem\.code\s*,\s*undefined\s*,\s*editSession\?\.sourceId\s*\)/,
  'real stock delete handler must clear ONLY the originating workbook journal');

// Confirmation is mandatory: syncCodes success followed by read error must
// retain the registration journal and prevent any portfolio write.
h=setup();
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext("_recordSameTargetLocalCodeAddition({name:'미확인 신규',code:'005930',assetType:'주식'},captureStockMasterEditSession()); _markPortfolioRemoteDirty();",h.ctx);
const unverifiedWrites=[];
h.ctx.requestGsheetActionJson=async action=>action==='getCodeList'
  ? {status:'error',error:'read failed'} : h.response;
h.ctx.requestGsheetFormJson=async action=>{
  unverifiedWrites.push(action);
  return {status:'ok',saveState:'success',synced:1};
};
assert.equal(await h.ctx.loadSettings(),false);
assert.deepEqual(unverifiedWrites,['syncCodesAppendOnly'],'failed readback must stop ledger mutations');
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity).length",h.ctx),1);
assert.ok(h.ctx._getPortfolioRemoteDirty());



// A GAS URL can be rebound to another spreadsheet without changing its /exec
// URL. Old local stock registration MUST NOT authorize a write to the new SS_ID.
h=setup();
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext("EDITABLE_PRICES.push({name:'이전 워크북 신규',code:'000660',assetType:'주식'}); _recordSameTargetLocalCodeAddition({name:'이전 워크북 신규',code:'000660',assetType:'주식'},captureStockMasterEditSession()); rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'이전 워크북 신규',code:'000660',qty:1,price:100}); _markPortfolioRemoteDirty();",h.ctx);
h.response.codeMasterSourceId='OTHER_WORKBOOK';
let changedWorkbookWrites=0;
h.ctx.requestGsheetFormJson=async ()=>{changedWorkbookWrites++;return {status:'ok'};};
assert.equal(await h.ctx.loadSettings(null,{forcePortfolioRestore:true}),false,
  'SS_ID change on the same GAS URL must refuse stale journal');
assert.equal(changedWorkbookWrites,0);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, 'TEST_SOURCE').length",h.ctx),1,'old source record stays isolated');

// Once normal syncCodes is ACKed and read back from the SAME source, retire
// only the exact confirmed same-workbook local registration.
h=setup();
h.response.codes=[{name:'테스트',code:'005930',type:'주식',sector:'기타'}];
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext("EDITABLE_PRICES.push({name:'정상 동기화',code:'000660',assetType:'주식'}); _recordSameTargetLocalCodeAddition({name:'정상 동기화',code:'000660',assetType:'주식'},captureStockMasterEditSession())",h.ctx);
h.ctx.requestGsheetFormJson=async (action,params)=>{
  if(action==='syncCodes'){
    const req=JSON.parse(params.codes);
    assert.equal(params.expectedSourceId,'TEST_SOURCE');
    assert.deepEqual(JSON.parse(params.expectedCodes).map(x=>x.name),['테스트']);
    h.response.codes.push({name:'정상 동기화',code:req['정상 동기화'].code,type:'주식'});
  }
  return {status:'ok',synced:1};
};
assert.equal((await h.ctx.syncCodesToGsheet())?.status,'ok');
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity).length",h.ctx),0,'ordinary sync ACK should clear same-target journal');

// Codex P2: two edits within the 1200 ms debounce must compose all the way
// to the authoritative original A/1, never append C/3 beside old A/1.
h=setup();
h.response.codes=[{name:'원본A',code:'111111',type:'주식',sector:'기타'}];
h.response.settings.EDITABLE_PRICES=[{name:'원본A',code:'111111',assetType:'주식',sector:'기타'}];
assert.equal(await h.ctx.loadSettings(),true);
assert.equal(vm.runInContext(`
  EDITABLE_PRICES[0].name='중간B';EDITABLE_PRICES[0].code='222222';
  _recordSameTargetLocalCodeAddition({name:'중간B',code:'222222',
    assetType:'주식',replaces:{name:'원본A',code:'111111'}},captureStockMasterEditSession())
`,h.ctx),true);
assert.equal(vm.runInContext(`
  EDITABLE_PRICES[0].name='최종C';EDITABLE_PRICES[0].code='333333';
  _recordSameTargetLocalCodeAddition({name:'최종C',code:'333333',
    assetType:'주식',replaces:{name:'중간B',code:'222222'}},captureStockMasterEditSession())
`,h.ctx),true);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity).length",h.ctx),1);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity)[0].replaces.name",h.ctx),'원본A');
let chainedPosts=0;
h.ctx.requestGsheetFormJson=async (action,params)=>{
  assert.equal(action,'syncCodes');
  chainedPosts++;
  const before=JSON.parse(params.expectedCodes);
  const repl=JSON.parse(params.replacements);
  assert.equal(before.length,1);
  assert.equal(before[0].name,'원본A');
  assert.deepEqual(repl,[{previousName:'원본A',previousCode:'111111',name:'최종C',code:'333333'}]);
  h.response.codes=[{name:'최종C',code:'333333',type:'주식',sector:'기타'}];
  return {status:'ok',updated:1};
};
assert.equal((await h.ctx.syncCodesToGsheet())?.status,'ok');
assert.equal(chainedPosts,1);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity).length",h.ctx),0,
  'composed replacement cleared only after verified code master readback');

// A tampered or stranded replacement cannot be reclassified as a new asset.
h=setup();
h.response.codes=[{name:'원본A',code:'111111',type:'주식',sector:'기타'}];
h.response.settings.EDITABLE_PRICES=[{name:'원본A',code:'111111',assetType:'주식',sector:'기타'}];
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext(`
  EDITABLE_PRICES[0].name='유령C';EDITABLE_PRICES[0].code='333333';
  _recordSameTargetLocalCodeAddition({name:'유령C',code:'333333',
    assetType:'주식',replaces:{name:'없는B',code:'222222'}},captureStockMasterEditSession())
`,h.ctx);
let invalidReplacementPosts=0;
h.ctx.requestGsheetFormJson=async ()=>{invalidReplacementPosts++;return {status:'ok'};};
assert.equal(await h.ctx.syncCodesToGsheet(),null,
  'missing original source row is fail-closed and cannot append as a new asset');
assert.equal(invalidReplacementPosts,0);

// Reversing an uncommitted rename back to the authoritative original clears
// its provenance journal; no obsolete intermediate pair is left authorized.
h=setup();
h.response.codes=[{name:'원본A',code:'111111',type:'주식',sector:'기타'}];
h.response.settings.EDITABLE_PRICES=[{name:'원본A',code:'111111',assetType:'주식'}];
assert.equal(await h.ctx.loadSettings(),true);
assert.equal(vm.runInContext(`
  _recordSameTargetLocalCodeAddition({name:'중간B',code:'222222',
    replaces:{name:'원본A',code:'111111'}},captureStockMasterEditSession());
  _recordSameTargetLocalCodeAddition({name:'원본A',code:'111111',
    replaces:{name:'중간B',code:'222222'}},captureStockMasterEditSession())
`,h.ctx),true);
assert.equal(vm.runInContext("_getSameTargetLocalCodeAdditions(GSHEET_API_URL, _gsCodeMasterSourceIdentity).length",h.ctx),0);

// Codex P1: duplicate names/codes in one server master cannot be validated,
// even if the transaction itself refers to one of the duplicate entries.
h=setup();
const sampleTrade={date:'2026-10-07',tradeType:'buy',name:'A',code:'222222',qty:1,price:100};
assert.equal(h.ctx.isPinnedRestoreTradeMasterComplete([sampleTrade],[
  {name:'A',code:'111111'},{name:'A',code:'222222'}]),false,
  'same name with two server codes is ambiguous');
assert.equal(h.ctx.isPinnedRestoreTradeMasterComplete([sampleTrade],[
  {name:'A',code:'222222'},{name:'B',code:'222222'}]),false,
  'same code with two server names is ambiguous');

// Execute the ACTUAL GAS CAS handler under a mock script lock, not only a
// browser stub. Another browser's conflicting update must be detected before
// any append or existing-row mutation.
const gasSrc=isolateGasBusinessLogic(fs.readFileSync('src/gas/apps_script.gs','utf8'));
const normStart=gasSrc.indexOf('function _portfolioNormalizeCodeMasterSnapshot_(');
const appendStart=gasSrc.indexOf('function handleSyncCodesAppendOnly(');
const appendEnd=gasSrc.indexOf('function handleSyncCodes(',appendStart);
assert.ok(normStart>=0 && appendStart>normStart && appendEnd>appendStart);
let serverCodes=[{name:'A',code:'111111',type:'주식',sector:'',currency:'KRW',market:''}];
const gasWrites=[];
const mockSheet={
  getLastRow:()=>serverCodes.length+1,getLastColumn:()=>6,
  getRange:(r,c,n,m)=>({setValues:rows=>{
    assert.equal(c,1);assert.equal(m,6);
    assert.equal(r,serverCodes.length+2,'CAS must append rather than update existing');
    for(const v of rows){
      serverCodes.push({code:v[0],name:v[1],type:v[2],
        sector:v[3],currency:v[4]||'KRW',market:v[5]});
      gasWrites.push(v);
    }
  }})
};
let lockDepth=0;
const gasCtx=vm.createContext({
  JSON,Object,Array,String,LockService:{getScriptLock:()=>({
    waitLock:()=>{lockDepth++;},releaseLock:()=>{lockDepth--;}
  })},getss:()=>({getSheetByName:()=>mockSheet}),
  _portfolioCodeMasterSourceIdentity_:()=> 'TEST_SOURCE',
  // Narrow CAS-only VM has no pending delete; preserve that precondition.
  _settlePendingCodeDeleteLocked_:()=>({pending:false}),
  _cleanCode:code=>String(code||'').trim(),
  _parseJsonParam:value=>JSON.parse(value),
  _parseArrayParam:value=>{const v=JSON.parse(value);if(!Array.isArray(v))throw Error('array expected');return v;},
  getCodeItems:()=>serverCodes.map(x=>({...x})),
  CONFIG:{SHEET_CODES:'종목코드'},_setCodeColumnText:()=>{},
  _touchSnapshotIntegritySourceRevision:()=>{},
  SpreadsheetApp:{flush:()=>{}},
  jsonOk:payload=>({status:'ok',...payload}),
  jsonError:(message,payload)=>({status:'error',message,...payload})
});
vm.runInContext(
  gasSrc.slice(normStart,gasSrc.indexOf('/**',normStart))+
  '\n'+gasSrc.slice(appendStart,appendEnd),gasCtx);
const casRequest=JSON.stringify({'신규':{code:'005930',type:'주식'}});
const casExpected=encodeURIComponent(JSON.stringify(serverCodes));
let casResult=gasCtx.handleSyncCodesAppendOnly(casRequest,casExpected,'OTHER_WORKBOOK');
assert.equal(casResult.errorCode,'CODE_MASTER_SOURCE_CHANGED');
assert.equal(gasWrites.length,0);
serverCodes.push({name:'신규',code:'005930',type:'주식',sector:'',currency:'KRW',market:''});
casResult=gasCtx.handleSyncCodesAppendOnly(casRequest,casExpected,'TEST_SOURCE');
assert.equal(casResult.errorCode,'CODE_MASTER_CHANGED','concurrent insert must invalidate CAS');
assert.equal(gasWrites.length,0,'never rewrite another writer’s row');
serverCodes.pop();
casResult=gasCtx.handleSyncCodesAppendOnly(casRequest,casExpected,'TEST_SOURCE');
assert.equal(casResult.status,'ok','unchanged source and master permit append');
assert.equal(gasWrites.length,1);
assert.equal(serverCodes[0].name,'A','existing mapping unchanged');
assert.equal(serverCodes[1].name,'신규');
assert.equal(lockDepth,0,'script lock must be released on all paths');
const serializedCodeWriterStart=gasSrc.indexOf('function handleSyncCodes(codesParam, expectedSourceId, expectedCodesParam, replacementsParam, forceSettingsRebase, settingsReplacementsParam) {');
assert.ok(serializedCodeWriterStart>=0 && gasSrc.slice(serializedCodeWriterStart,serializedCodeWriterStart+1700)
  .includes('var lock = LockService.getScriptLock(), locked = false;'),
  'normal code edits must continue to serialize with append-only CAS even with scoped helper');



// Codex P1: A's delayed sync may not read B's master or POST to old target A.
h=setup();
h.response.codes=[{name:'A 종목',code:'000660',type:'주식'}];
h.response.settings.EDITABLE_PRICES=[{name:'A 종목',code:'000660',assetType:'주식'}];
assert.equal(await h.ctx.loadSettings(),true);
let releaseFirstSync;
const firstSyncPending=new Promise(resolve=>{releaseFirstSync=resolve;});
const generationPosts=[];
h.ctx.requestGsheetFormJson=async (action,params,opts)=>{
  if(action!=='syncCodes') throw Error('unexpected queued action: '+action);
  generationPosts.push({url:opts.targetUrl,codes:JSON.parse(params.codes)});
  if(generationPosts.length===1) await firstSyncPending;
  return {status:'ok',synced:1};
};
const firstCodeSync=h.ctx.syncCodesToGsheet();
for(let tick=0;tick<12&&!generationPosts.length;tick++) await Promise.resolve();
assert.equal(generationPosts.length,1,'first POST must have started on A');
const staleCodeSync=h.ctx.syncCodesToGsheet();
vm.runInContext("saveGsheetUrl('https://script.google.com/macros/s/another-sheet/exec')",h.ctx);
h.response.codes=[{name:'B 종목',code:'005930',type:'주식'}];
h.response.settings.EDITABLE_PRICES=[{name:'B 종목',code:'005930',assetType:'주식'}];
assert.equal(await h.ctx.loadSettings(null,{forcePortfolioRestore:true}),true,
  'B bootstrap must finish before queued A sync is released');
releaseFirstSync();
assert.equal(await firstCodeSync,null,'in-flight old A write cannot confirm B master readback');
assert.equal(await staleCodeSync,null,'queued operation from earlier generation canceled');
assert.equal(generationPosts.length,1,'no B master may be POSTed to old target A');
assert.deepEqual(Object.keys(generationPosts[0].codes),['A 종목'],
  'in-flight operation uses frozen A payload');


// Independent defense: even if a GAS URL is repointed to another spreadsheet
// without changing URL/generation, normal syncCodes must reject the workbook
// fingerprint before touching any cell.
const normalStart=gasSrc.indexOf('function handleSyncCodes(codesParam, expectedSourceId, expectedCodesParam, replacementsParam, forceSettingsRebase, settingsReplacementsParam)');
const normalEnd=gasSrc.indexOf('function _repairKnownCodeColumns(',normalStart);
assert.ok(normalStart>appendStart && normalEnd>normalStart);
vm.runInContext(gasSrc.slice(normalStart,normalEnd),gasCtx);
let unexpectedNormalCodeMutation=0;
const originalGetss=gasCtx.getss;
gasCtx.getss=()=>({getSheetByName:()=>{
  unexpectedNormalCodeMutation++;
  throw Error('no code sheet should be opened for mismatched workbook');
}});
const staleNormal=gasCtx.handleSyncCodes(JSON.stringify({
  '이전 종목':{code:'123456',type:'주식'}
}),'OTHER_WORKBOOK');
assert.equal(staleNormal.errorCode,'CODE_SYNC_SOURCE_CHANGED');
assert.equal(unexpectedNormalCodeMutation,0);
assert.equal(lockDepth,0,'normal sync lock released after source rejection');
gasCtx.getss=originalGetss;

// Revision proof must be supplied for EVERY normal sync, including legacy
// clients and same-workbook stale tabs. None may open/mutate the code sheet.
const legacyNormal=gasCtx.handleSyncCodes(JSON.stringify({'A':{code:'123456'}}),'TEST_SOURCE');
assert.equal(legacyNormal.errorCode,'CODE_SYNC_REVISION_REQUIRED');
const snapshotBeforeDelete=serverCodes.map(item=>({...item}));
serverCodes.pop(); // Another tab has deleted '신규' after the old tab captured it.
const staleRevisionNormal=gasCtx.handleSyncCodes(JSON.stringify({
  '신규':{code:'005930',type:'주식'}
}),'TEST_SOURCE',JSON.stringify(snapshotBeforeDelete));
assert.equal(staleRevisionNormal.errorCode,'CODE_SYNC_MASTER_CHANGED',
  'stale master cannot resurrect remotely deleted code');
assert.equal(serverCodes.length,1);
serverCodes.push(snapshotBeforeDelete[1]);
assert.equal(unexpectedNormalCodeMutation,0,'CAS-rejected normal sync cannot touch code sheet');

// Review P2: a normal syncCodes POST already in flight must settle BEFORE
// the explicit server-side removal, even if the user deletes the local master
// row while the first POST is still waiting for the network.
h=setup();
h.response.settings.EDITABLE_PRICES=[];
assert.equal(await h.ctx.loadSettings(),true);
vm.runInContext("EDITABLE_PRICES.push({name:'경합 신규',code:'000660',assetType:'주식'}); _recordSameTargetLocalCodeAddition({name:'경합 신규',code:'000660',assetType:'주식'},captureStockMasterEditSession())",h.ctx);
let completeFirstPost;
const slowFirstPost=new Promise(resolve=>{completeFirstPost=resolve;});
const deletionActions=[];
h.ctx.requestGsheetFormJson=async (action,params)=>{
  deletionActions.push(action);
  if (action==='syncCodes') {
    await slowFirstPost;
    h.response.codes.push({name:'경합 신규',code:'000660',type:'주식'});
    return {status:'ok',synced:1};
  }
  if (action==='deleteUnreferencedCode') {
    const deleteRequest=JSON.parse(params.data);
    assert.equal(deleteRequest.expectedSourceId,'TEST_SOURCE');
    assert.deepEqual(deleteRequest.expectedCodes.map(item=>item.name),['경합 신규']);
    h.response.codes=h.response.codes.filter(ep=>ep.name!=='경합 신규');
    return {status:'ok',deleted:1};
  }
  throw Error('unexpected action '+action);
};
h.ctx.requestGsheetActionJson=async action=>action==='getCodeList'
  ? {status:'ok',codes:h.response.codes,codeMasterSourceId:'TEST_SOURCE'} : h.response;
const normalInFlight=h.ctx.syncCodesToGsheet();
// Drain the two queue microtasks so the first fetch has ACTUALLY started;
// deleting before a queued task starts is a different (easier) scenario.
for (let step=0; step<12 && !deletionActions.length; step++) await Promise.resolve();
assert.equal(deletionActions[0],'syncCodes','the prior code POST must be in flight');
vm.runInContext("EDITABLE_PRICES.splice(EDITABLE_PRICES.findIndex(x=>x.name==='경합 신규'),1); _forgetSameTargetLocalCodeAddition('경합 신규','000660');",h.ctx);
const deleteAfterPost=h.ctx.deleteStockMasterCodeAfterPendingWrites(
  {name:'경합 신규',code:'000660'},h.ctx.captureStockMasterEditSession());
assert.deepEqual(deletionActions,['syncCodes'],'delete must not overtake in-flight code write');
completeFirstPost();
assert.equal((await normalInFlight)?.status,'ok');
assert.equal(await deleteAfterPost,true);
assert.deepEqual(deletionActions,['syncCodes','deleteUnreferencedCode']);
assert.equal(vm.runInContext("_gsheetCodeList.length",h.ctx),0,
  'verified server delete must rebase local code-master revision');
vm.runInContext("EDITABLE_PRICES.push({name:'경합 신규',code:'000660',assetType:'주식'})",h.ctx);
const staleResend=await h.ctx.syncCodesToGsheet();
assert.equal(staleResend,null,'deleted code cannot reappear without newly verified UI provenance');
assert.deepEqual(deletionActions,['syncCodes','deleteUnreferencedCode']);
vm.runInContext("EDITABLE_PRICES.splice(EDITABLE_PRICES.findIndex(x=>x.name==='경합 신규'),1); EDITABLE_PRICES.push({name:'후속 신규',code:'005930',assetType:'주식'}); _recordSameTargetLocalCodeAddition({name:'후속 신규',code:'005930',assetType:'주식'},captureStockMasterEditSession())",h.ctx);
h.ctx.requestGsheetFormJson=async (action,params)=>{
  assert.equal(action,'syncCodes');
  assert.deepEqual(JSON.parse(params.expectedCodes),[],
    'newly verified post-delete empty master is the next valid CAS base');
  const rows=JSON.parse(params.codes);
  h.response.codes.push({name:'후속 신규',code:rows['후속 신규'].code,type:'주식'});
  return {status:'ok',synced:1};
};
assert.equal((await h.ctx.syncCodesToGsheet())?.status,'ok',
  'intentional new code can sync against fresh post-delete revision');
assert.ok(fs.readFileSync('src/web/features/master/stock/mgmt_stock.js','utf8').includes(
  'deleteStockMasterCodeAfterPendingWrites(snapItem, editSession)'),
  'actual stock delete handler must queue remote deletion');

// Execute the real GAS deletion guard with and without a referenced ledger.
// This handler shares the exact lock with append-only and regular syncCodes.
const deleteStart=gasSrc.indexOf('function handleDeleteUnreferencedCode(');
assert.ok(deleteStart>appendStart && deleteStart<appendEnd);
let serverTradeRows=[];
let deletedServerSettings={EDITABLE_PRICES:[{name:'신규',code:'005930'}]};
gasCtx.handleGetTrades=()=>({getContent:()=>JSON.stringify({status:'ok',trades:serverTradeRows})});
gasCtx.handleGetHoldings=()=>({getContent:()=>JSON.stringify({status:'ok',holdings:[]})});
gasCtx._readSettingsMap=()=>deletedServerSettings;
// A stock deletion must touch only EDITABLE_PRICES' single value cell:
 // the all-key writer is forbidden here (LOAN/fund data may be enormous).
gasCtx._writeSettingsMap=()=>{throw Error('global Settings rewrite forbidden in deletion');};
const isolatedSettingsSheet={
  getLastRow:()=>2,
  getRange:(row,col,length,width)=>({
    getValues:()=>[['EDITABLE_PRICES']],
    getValue:()=>JSON.stringify(deletedServerSettings.EDITABLE_PRICES),
    setValue:value=>{deletedServerSettings.EDITABLE_PRICES=JSON.parse(value)},
    clearContent:()=>{throw Error('global clear forbidden');}
  })
};
gasCtx.CONFIG.SHEET_SETTINGS='settings';
gasCtx.getss=()=>({getSheetByName:name=>name==='settings'?isolatedSettingsSheet:mockSheet});
mockSheet.getRange=(row,col,length,width)=>({
  getValues:()=>width===2 && length===serverCodes.length
    ? serverCodes.map(x=>[x.code,x.name])
    : [serverCodes[row-2] ? [
        serverCodes[row-2].code,serverCodes[row-2].name,
        serverCodes[row-2].type,serverCodes[row-2].sector,
        serverCodes[row-2].currency,serverCodes[row-2].market
      ] : []],
  setValues:()=>{throw Error('delete must never re-upsert')}
});
const pendingDeleteProps={};
gasCtx.PropertiesService={getScriptProperties:()=>({
  getProperty:key=>pendingDeleteProps[key]||null,
  setProperty:(key,value)=>{pendingDeleteProps[key]=String(value)},
  deleteProperty:key=>{delete pendingDeleteProps[key]}
})};
const editOnlyHelperStart=gasSrc.indexOf('function _writeCodeDeleteEditablesOnly_(');
const editOnlyHelperEnd=gasSrc.indexOf('// Crash-safe transaction marker.',editOnlyHelperStart);
assert.ok(editOnlyHelperStart>0&&editOnlyHelperEnd>editOnlyHelperStart);
vm.runInContext(gasSrc.slice(editOnlyHelperStart,editOnlyHelperEnd),gasCtx);
const deletionHelperStart=gasSrc.indexOf('var CODE_DELETE_TXN_KEY_');
const deletionHelperEnd=gasSrc.indexOf('// 스프레드시트 소유자가',deletionHelperStart);
assert.ok(deletionHelperStart>0 && deletionHelperEnd>deletionHelperStart);
vm.runInContext(gasSrc.slice(deletionHelperStart,deletionHelperEnd),gasCtx);
mockSheet.deleteRow=row=>{assert.equal(row,3);serverCodes.splice(row-2,1);};
vm.runInContext(gasSrc.slice(deleteStart,gasSrc.indexOf('function handleSyncCodes(',deleteStart)),gasCtx);
let serverDelete=gasCtx.handleDeleteUnreferencedCode(JSON.stringify({
  name:'신규',code:'005930',expectedSourceId:'OTHER_WORKBOOK',expectedCodes:serverCodes}));
assert.equal(serverDelete.errorCode,'CODE_DELETE_SOURCE_CHANGED');
assert.equal(serverCodes.length,2);
serverTradeRows=[{name:'신규',code:'005930',date:'2026-10-07'}];
serverDelete=gasCtx.handleDeleteUnreferencedCode(JSON.stringify({
  name:'신규',code:'005930',expectedSourceId:'TEST_SOURCE',expectedCodes:serverCodes}));
assert.equal(serverDelete.errorCode,'CODE_DELETE_REFERENCED');
assert.equal(serverCodes.length,2);
serverTradeRows=[];

// Full-master deletion CAS rejects an edit of sector/currency with unchanged identity.
const originalServerCodes=serverCodes.map(x=>({...x}));
const staleExpected=serverCodes.map(x=>({...x}));
serverCodes[1].sector='신규 수정 섹터';
const beforeStaleDelete=serverCodes.length;
let staleDelete=gasCtx.handleDeleteUnreferencedCode(JSON.stringify({
  name:'신규',code:'005930',expectedSourceId:'TEST_SOURCE',expectedCodes:staleExpected
}));
assert.equal(staleDelete.errorCode,'CODE_DELETE_MASTER_CHANGED');
assert.equal(serverCodes.length,beforeStaleDelete,'metadata change must block stale deletion');
serverCodes[1].sector=originalServerCodes[1].sector;

serverDelete=gasCtx.handleDeleteUnreferencedCode(JSON.stringify({
  name:'신규',code:'005930',expectedSourceId:'TEST_SOURCE',expectedCodes:serverCodes}));
assert.equal(serverDelete.status,'ok');
assert.equal(serverCodes.length,1,'safe delete must remove only exact code row');
assert.equal(deletedServerSettings.EDITABLE_PRICES.length,0,'authoritative Settings also pruned');
assert.equal(lockDepth,0);


// Actual GAS holdings handler and deletion share ScriptLock. A stale other
// browser must not recreate a coded holding after code-master deletion.
const holdingsStart=gasSrc.indexOf('function handleSyncHoldings(');
const holdingsEnd=gasSrc.indexOf('function handleSyncTrades(',holdingsStart);
assert.ok(holdingsStart>0 && holdingsEnd>holdingsStart);
const ledgerGuardStart=gasSrc.indexOf('function _portfolioLedgerMasterConflict_(');
assert.ok(ledgerGuardStart>0 && ledgerGuardStart<holdingsStart);
vm.runInContext(gasSrc.slice(ledgerGuardStart,holdingsEnd),gasCtx);
let holdRowWrites=0;
const holdMock={
  clearContents:()=>{holdRowWrites++;},
  setColumnWidth:()=>{},
  getRange:()=>({setValues:()=>{holdRowWrites++;},
    setBackground:()=>({setFontColor:()=>({setFontWeight:()=>{}})})})
};
const restoreGetss=gasCtx.getss;
gasCtx.CONFIG.SHEET_HOLD='보유현황';
gasCtx.getss=()=>({getSheetByName:name=>name==='보유현황'?holdMock:mockSheet});
gasCtx._normalizeCodeRows=rows=>rows;
const orphanHolding=gasCtx.handleSyncHoldings(JSON.stringify([{
  name:'신규',code:'005930',qty:1,costAmt:100,assetType:'주식'
}]));
assert.equal(orphanHolding.errorCode,'HOLDINGS_CODE_MASTER_CONFLICT',
  'other browser cannot re-create holdings of removed code');
assert.equal(holdRowWrites,0,'orphan guard must precede all holdings writes');
const uncodedStock=gasCtx.handleSyncHoldings(JSON.stringify([{
  name:'A',code:'',qty:1,costAmt:100,assetType:'주식'
}]));
assert.equal(uncodedStock.errorCode,'HOLDINGS_CODE_MASTER_CONFLICT',
  'code-less stock may NEVER use the direct-fund exemption');
assert.equal(holdRowWrites,0,'uncoded stock must fail before clearing holdings');
assert.equal(gasCtx._portfolioLedgerMasterConflict_([
  {name:'신규',code:'005930',assetType:'주식'}
],serverCodes), 'CODE_MASTER_MISMATCH',
  'a stale trade inserted after deletion must not be persisted');
assert.equal(gasCtx._portfolioLedgerMasterConflict_([
  {name:'무코드',code:'',assetType:'주식'}
],serverCodes), 'UNCODED_NONFUND');
assert.equal(gasCtx._portfolioLedgerMasterConflict_([
  {name:'직접 펀드',code:'',assetType:'TDF'}
],serverCodes), '', 'code-less direct fund transactions remain permitted');
assert.ok(gasSrc.includes("var masterConflict = _portfolioLedgerMasterConflict_(trades, getCodeItems(ss, true));"),
  'real transaction handler must validate current master under the script lock');
const cleanHoldings=gasCtx.handleSyncHoldings(JSON.stringify([{
  name:'A',code:'111111',qty:2,costAmt:200,assetType:'주식'
}]));
assert.equal(cleanHoldings.status,'ok');
assert.ok(holdRowWrites>0,'valid holding still syncs');
assert.equal(lockDepth,0,'holdings lock released on both conflict/success');
gasCtx.getss=restoreGetss;
// The prior deletion completed: mock its confirmed surviving master A with
// an EXACT stored Settings A. The stale browser below still submits removed
// 신규/005930, which the save must drop without resurrecting it.
deletedServerSettings.EDITABLE_PRICES=[{name:'A',code:'111111',assetType:'주식',targetWeight:37}];
// The normal Settings API intentionally uses the generic writer. The
// destructive-writer guard belongs ONLY to the deletion transaction; restore
// the general API fixture after isolated delete safety checks.
gasCtx._writeSettingsMap=settings=>{deletedServerSettings=settings;return true;};


// Stale Settings may not reinsert a code removed by a different tab, even
// though both writers use the same lock: coded entries derive from the sheet.
const settingStart=gasSrc.indexOf('function handleSaveSettings(');
const settingEnd=gasSrc.indexOf('function handleGetSettings(',settingStart);
assert.ok(settingStart>0 && settingEnd>settingStart);
vm.runInContext(gasSrc.slice(settingStart,settingEnd),gasCtx);
const staleSettings=gasCtx.handleSaveSettings(JSON.stringify({
  EDITABLE_PRICES:[
    {name:'A',code:'111111',assetType:'주식'},
    {name:'신규',code:'005930',assetType:'주식'}
  ],
  APP_THEME:'dark'
}));
assert.equal(staleSettings.status,'ok');
assert.equal(deletedServerSettings.EDITABLE_PRICES.length,1,
  'stale Settings must not resurrect a deleted coded item');
assert.equal(deletedServerSettings.EDITABLE_PRICES[0].code,'111111');
assert.equal(deletedServerSettings.APP_THEME,'dark','unrelated settings still save');
assert.equal(lockDepth,0,'Settings code projection shares and releases master lock');

// Exercise a real atomic simultaneous name+code edit against a single mocked
// sheet. It must update the ORIGINAL row, not append another server identity,
// and mirror the new code/name into Settings for subsequent Bootstrap loads.
const renameRows=[['111111','옛이름','주식','기타','','']];
let renameAppends=0, renameSettings={
  EDITABLE_PRICES:[{name:'옛이름',code:'111111',assetType:'주식',sector:'기타'}]
};
const renameSheet={
  getLastRow:()=>renameRows.length+1,
  getLastColumn:()=>6,
  getRange:(row,col,length,width)=>({
    getValues:()=>renameRows.map(x=>x.slice()),
    setValues:values=>{
      if (row===renameRows.length+2 && col===1) {
        renameAppends++;
        values.forEach(v=>renameRows.push(v.slice()));
        return;
      }
      values.forEach((v,i)=>{renameRows[row+i-2][col-1]=v[0];});
    }
  })
};
const renameCtx=vm.createContext({
  JSON,Object,Array,String,
  LockService:{getScriptLock:()=>({waitLock:()=>{lockDepth++},releaseLock:()=>{lockDepth--}})},
  // This test slices only the normal code-master writer, with no pending
  // deletion marker in its isolated workbook fixture.
  _settlePendingCodeDeleteLocked_:()=>({pending:false}),
  getss:()=>({getSheetByName:()=>renameSheet}),
  _portfolioCodeMasterSourceIdentity_:()=> 'TEST_SOURCE',
  _cleanCode:code=>String(code||'').trim(),
  _parseArrayParam:val=>{const x=JSON.parse(val);if(!Array.isArray(x))throw Error('invalid');return x},
  _readSettingsMap:()=>renameSettings,
  _writeCodeSyncEditablesOnly_:(ss,previous,desired)=>{
    assert.equal(JSON.stringify(previous),JSON.stringify(renameSettings.EDITABLE_PRICES));
    renameSettings.EDITABLE_PRICES=desired.map(row=>({...row}));
    return true;
  },
  getCodeItems:()=>renameRows.map(x=>({code:x[0],name:x[1],type:x[2],sector:x[3],currency:x[4]||'KRW',market:x[5]})),
  _setCodeColumnText:()=>{},_touchSnapshotIntegritySourceRevision:()=>{},
  _repairKnownCodeColumns:()=>[],CONFIG:{SHEET_CODES:'종목코드'},
  SpreadsheetApp:{flush:()=>{}},
  jsonOk:payload=>({status:'ok',...payload}),
  jsonError:(message,payload)=>({status:'error',message,...payload})
});
vm.runInContext(
  gasSrc.slice(normStart,gasSrc.indexOf('/**',normStart))+
  '\n'+gasSrc.slice(normalStart,normalEnd),renameCtx);
const replaceOld=renameCtx.getCodeItems();
const renameResult=renameCtx.handleSyncCodes(JSON.stringify({
  '새이름':{code:'222222',type:'ETF',sector:'해외',currency:'USD',market:'US'}
}),'TEST_SOURCE',JSON.stringify(replaceOld),JSON.stringify([{
  previousName:'옛이름',previousCode:'111111',name:'새이름',code:'222222'
}]));
assert.equal(renameResult.status,'ok','explicit full-pair rename succeeds');
assert.equal(renameAppends,0,'old row must be replaced, never appended');
assert.equal(renameRows.length,1);
assert.deepEqual(renameRows[0],['222222','새이름','ETF','해외','USD','US']);
assert.equal(renameSettings.EDITABLE_PRICES[0].name,'새이름');
assert.equal(renameSettings.EDITABLE_PRICES[0].code,'222222');
assert.equal(lockDepth,0);
// One-field edits are also atomic replacements and can form a chain before
// the next client debounce; the retained name/code is not a collision.
let oneFieldOld=renameCtx.getCodeItems();
let onlyNameResult=renameCtx.handleSyncCodes(JSON.stringify({
  '이름만변경':{code:'222222',type:'ETF',sector:'해외',currency:'USD',market:'US'}
}),'TEST_SOURCE',JSON.stringify(oneFieldOld),JSON.stringify([{
  previousName:'새이름',previousCode:'222222',name:'이름만변경',code:'222222'
}]));
assert.equal(onlyNameResult.status,'ok');
assert.equal(renameRows.length,1);
assert.equal(renameSettings.EDITABLE_PRICES[0].name,'이름만변경');
oneFieldOld=renameCtx.getCodeItems();
let onlyCodeResult=renameCtx.handleSyncCodes(JSON.stringify({
  '이름만변경':{code:'333333',type:'ETF',sector:'해외',currency:'USD',market:'US'}
}),'TEST_SOURCE',JSON.stringify(oneFieldOld),JSON.stringify([{
  previousName:'이름만변경',previousCode:'222222',name:'이름만변경',code:'333333'
}]));
assert.equal(onlyCodeResult.status,'ok');
assert.equal(renameRows.length,1);
assert.equal(renameSettings.EDITABLE_PRICES[0].code,'333333');
assert.equal(renameAppends,0);
assert.equal(lockDepth,0);

// Ensure actual UI edit handler captures a source-pinned replacement and
// normal sync submits the expected explicit replacement to the server.
assert.match(fs.readFileSync('src/web/features/master/stock/mgmt_stock.js','utf8'),
  /_recordSameTargetLocalCodeAddition\(\{[\s\S]*?name:newName,code:newCode[\s\S]*?replaces:originalMasterIdentity/,
  'stock editor must durably journal source-pinned replacement BEFORE any local mutations');
assert.ok(fs.readFileSync('src/web/features/settings/settings_sync.js','utf8').includes(
  'replacements:JSON.stringify(replacements)'));

console.log('✅ 복원 전 서버 기초정보 매칭·불일치 전송 차단·dirty 재시도 계약 통과');

// Produce actual browser-facing trade rows using the production GAS reader:
// it adds ratio, fractionalCash, and fund even for an ordinary buy.
const tradesStart=gasSrc.indexOf('function handleGetTrades(');
const tradesEnd=gasSrc.indexOf('function handleGetHoldings(',tradesStart);
assert.ok(tradesStart>=0 && tradesEnd>tradesStart,'production trade reader found');
const tradeRows=[
  ['2026-10-07','buy','계좌','테스트','005930',2,100,'주식','','',''],
  ['2026-10-08','split','계좌','테스트','005930',2,0,'주식','분할',2,0.5],
  ['2026-10-09','buy','연금','연금펀드','',1,1000,'펀드','','','']
];
const actualTradeCtx=vm.createContext({
  CONFIG:{SHEET_TRADES:'Trades',TIMEZONE:'Asia/Seoul'},
  getss:()=>({getSheetByName:name=>name==='Trades'?{
    getLastRow:()=>tradeRows.length+1,getLastColumn:()=>11,
    getRange:()=>({getValues:()=>tradeRows})
  }:null}),
  jsonOk:body=>({getContent:()=>JSON.stringify({status:'ok',...body})}),
  jsonError:message=>({getContent:()=>JSON.stringify({status:'error',message})})
});
vm.runInContext(gasSrc.slice(tradesStart,tradesEnd),actualTradeCtx);
const gasRead=JSON.parse(actualTradeCtx.handleGetTrades().getContent());
assert.equal(gasRead.status,'ok');
assert.equal(gasRead.trades.length,3);
assert.deepEqual(gasRead.trades.map(t=>[t.ratio,t.fractionalCash,t.fund]),
  [[0,0,false],[2,0.5,false],[0,0,true]],
  'production GAS reader emits default ratio/cash and derived fund');
// A local journal omitting the derived GAS-only fields is still comparable,
// while stock splits and fractional cash must match exactly.
{
  const x=setup(),t=gasRead.trades;
  const ordinary={...t[0]};delete ordinary.ratio;delete ordinary.fractionalCash;delete ordinary.fund;
  assert.equal(JSON.stringify(x.ctx._legacyTradeTuple(ordinary)),
    JSON.stringify(x.ctx._legacyTradeTuple(t[0])),
    'default GAS-only trade fields compare as zero/derived boolean');
  assert.equal(JSON.stringify(x.ctx._legacyTradeTuple({...t[1],fund:undefined})), 'null',
    'explicit nonboolean fund is not silently accepted');
  assert.notEqual(JSON.stringify(x.ctx._legacyTradeTuple({...t[1],ratio:3})),
    JSON.stringify(x.ctx._legacyTradeTuple(t[1])),
    'split-ratio mismatch must be rejected');
  assert.notEqual(JSON.stringify(x.ctx._legacyTradeTuple({...t[1],fractionalCash:3})),
    JSON.stringify(x.ctx._legacyTradeTuple(t[1])),
    'fractional cash mismatch must be rejected');
  assert.equal(JSON.stringify(x.ctx._legacyTradeTuple({...t[2],fund:false})), 'null',
    'fund-identity contradiction is not auto-archived');
  assert.equal(JSON.stringify(x.ctx._legacyTradeTuple({...t[2],fund:undefined})), 'null');
  const fundLocal={...t[2]};delete fundLocal.fund;
  assert.equal(JSON.stringify(x.ctx._legacyTradeTuple(fundLocal)),
    JSON.stringify(x.ctx._legacyTradeTuple(t[2])),
    'GAS derived fund=true is recognized for local fund trades');
  assert.equal(x.writes,0);
}

// Legacy mobile journal is an unknown-outcome write, not an auth failure.
// Recovery must never resend trades/holdings; only a complete, second
// read-only match plus durable on-device backup permits explicit archiving.
for (const mode of ['match','match-coded','server-diff','partial-read','source-changed','backup-failed',
  'account-mismatch','code-mismatch','fx-unverifiable']) {
  const x=setup();
  const trade={date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',
    code:'005930',qty:2,price:100,assetType:'주식',memo:''};
  x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
  x.response.settings.ACCOUNTS_MASTER=[{id:'account-001',displayName:'계좌'}];
  x.response.trades=[{...trade,ratio:0,fractionalCash:0,fund:false}];
  x.response.holdings=[{code:'005930',name:'테스트',qty:2,costAmt:200,
    assetType:'주식',acct:'계좌'}];
  vm.runInContext("ACCOUNTS_MASTER.push({id:'account-001',displayName:'계좌'});rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',accountId:'account-001',name:'테스트',code:'005930',qty:2,price:100,assetType:'주식',memo:''});syncHoldingsFromTrades();",x.ctx);
  assert.equal(vm.runInContext('rawHoldings[0].code',x.ctx),'005930');
  const legacyCodeless=mode!=='match-coded';
  if(legacyCodeless) vm.runInContext('delete rawHoldings[0].code;',x.ctx);
  vm.runInContext("_markPortfolioRemoteDirty();const j=_getPortfolioRemoteDirty();j.receiptProtocol=0;j.legacyUntracked=true;_persistPortfolioRemoteDirtyMap();",x.ctx);
  assert.equal(x.ctx._getPortfolioRemoteDirty().holdings[0].code,legacyCodeless?undefined:'005930');
  x.ctx.confirm=()=>true;
  let calls=0;
  x.ctx.requestGsheetActionJson=async action=>{
    assert.equal(action,'getBootstrap');
    calls++;
    if(mode==='source-changed' && calls===2) return {...x.response,codeMasterSourceId:'NEW_SOURCE'};
    return x.response;
  };
  if(mode==='server-diff') x.response.trades=[{...trade,qty:3}];
  if(mode==='partial-read') x.response.portfolioReadStatus.holdingsOk=false;
  if(mode==='account-mismatch') x.response.settings.ACCOUNTS_MASTER=[{id:'account-001',displayName:'다른계좌'}];
  if(mode==='code-mismatch') x.response.codes=[{name:'테스트',code:'000660',type:'주식'}];
  if(mode==='fx-unverifiable') vm.runInContext("j.trades[0].priceRaw=15;_persistPortfolioRemoteDirtyMap();",x.ctx);
  const before=JSON.stringify(x.ctx._getPortfolioRemoteDirty());
  const matched=await x.ctx.diagnoseLegacyJournal();
  assert.equal(matched,!['server-diff','partial-read','account-mismatch','code-mismatch','fx-unverifiable'].includes(mode));
  const expectedBlock={
    'server-diff':'TRADE_ROWS_DIFFER',
    'partial-read':'SERVER_BOOTSTRAP_INCOMPLETE',
    'account-mismatch':'TRADE_ROWS_INVALID',
    'code-mismatch':'HOLDING_TRADE_CODE_MISMATCH',
    'fx-unverifiable':'TRADE_ROWS_INVALID'
  }[mode];
  const statusText=vm.runInContext('_legacyReviewStatus',x.ctx);
  if(expectedBlock) {
    assert.ok(statusText.includes('대조 실패: '+expectedBlock),mode);
    assert.ok(!statusText.includes('테스트') && !statusText.includes('account-001'),
      'mismatch report must not disclose stock/account identifiers');
  }
  assert.equal(x.writes,0);
  if(mode==='backup-failed') {
    const previous=x.ctx.localStorage.setItem;
    x.ctx.localStorage.setItem=(key,value)=>{if(key==='portfolio_verified_legacy_journal_archive_v1')throw Error('quota');return previous(key,value);};
  }
  const expectArchive=mode==='match'||mode==='match-coded';
  assert.equal(await x.ctx.archiveMatchedLegacyJournal(),expectArchive);
  assert.equal(x.writes,0,'legacy comparison must never POST financial data');
  if(expectArchive) {
    assert.equal(calls,2,'recovery must compare again before archiving');
    assert.equal(x.ctx._getPortfolioRemoteDirty(),null);
    const target=JSON.parse(before).target;
    const archive=JSON.parse(x.storage.get('portfolio_verified_legacy_journal_archive_v1'))[target];
    assert.equal(archive.journal.epoch,JSON.parse(before).epoch);
    assert.equal(vm.runInContext('_gsPortfolioRestoreRequired',x.ctx),true);
    assert.equal(vm.runInContext('_gsBootRestored',x.ctx),false);
  } else {
    assert.equal(JSON.stringify(x.ctx._getPortfolioRemoteDirty()),before,
      'unconfirmed ledger must survive mismatch, source change and backup failure');
  }
}
// Two-account holdings from the real trade reducer are grouped by NAME by
// production GAS syncHoldings; exact server match must not be rejected.
for (const scenario of ['match','late-entered','exact-cost-new','exact-cost-old','exact-cost-mixed','same-day-swapped','account-order','cost-diff','master-code','account-id','asset-type','partial-read']) {
  const x=setup();
  const trades=[
    {date:'2026-10-07',tradeType:'buy',acct:'일반',accountId:'acct-A',
      name:'테스트',code:'005930',qty:2,price:100,assetType:'주식',memo:''},
    {date:'2026-10-08',tradeType:'buy',acct:'ISA',accountId:'acct-B',
      name:'테스트',code:'005930',qty:3,price:120,assetType:'주식',memo:''}
  ];
  if(scenario.startsWith('exact-cost-')) {trades[0].price=100.25; trades[1].price=120.2;}
  x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
  x.response.settings.ACCOUNTS_MASTER=[
    {id:'acct-A',displayName:'일반'},{id:'acct-B',displayName:'ISA'}
  ];
  if(scenario==='same-day-swapped') trades[1].date='2026-10-07';
  x.response.trades=trades.map(({accountId,...t})=>({
    ...t,ratio:0,fractionalCash:0,fund:false
  }));
  if(scenario==='same-day-swapped') x.response.trades.reverse();
  x.response.holdings=[{code:'005930',name:'테스트',qty:5,
    costAmt:scenario==='exact-cost-new'?562:scenario==='exact-cost-mixed'?561:560,
    assetType:'주식',acct:'일반,ISA'}];
  vm.runInContext(
    "ACCOUNTS_MASTER.push({id:'acct-A',displayName:'일반'},"
    +" {id:'acct-B',displayName:'ISA'});"
    +"rawTrades.push(..."+JSON.stringify(scenario==='late-entered'?[...trades].reverse():trades)+");"
    +"syncHoldingsFromTrades();rawHoldings.forEach(h=>delete h.code);_markPortfolioRemoteDirty();"
    +"const multiJournal=_getPortfolioRemoteDirty();"
    +"multiJournal.receiptProtocol=0;multiJournal.legacyUntracked=true;"
    +"_persistPortfolioRemoteDirtyMap();",x.ctx);
  assert.equal(vm.runInContext('rawHoldings.length',x.ctx),2);
  assert.equal(vm.runInContext('rawHoldings.every(h=>!h.code)',x.ctx),true);
  if(scenario==='account-order')x.response.holdings[0].acct='ISA,일반';
  if(scenario==='cost-diff')x.response.holdings[0].costAmt=561;
  if(scenario==='master-code')x.response.codes[0].code='000660';
  if(scenario==='account-id')x.response.settings.ACCOUNTS_MASTER[1].displayName='기타';
  if(scenario==='asset-type')x.response.codes[0].type='ETF';
  if(scenario==='partial-read')x.response.portfolioReadStatus.tradesOk=false;
  x.ctx.requestGsheetActionJson=async action=>{
    assert.equal(action,'getBootstrap','comparison must remain read-only');
    return x.response;
  };
  x.ctx.confirm=()=>true;
  const initial=JSON.stringify(x.ctx._getPortfolioRemoteDirty());
  const matched=await x.ctx.diagnoseLegacyJournal();
  const expectedMatch=['match','late-entered','exact-cost-new','exact-cost-old'].includes(scenario);
  assert.equal(matched,expectedMatch,scenario);
  const category={
    'same-day-swapped':'TRADE_ROWS_DIFFER',
    'account-order':'HOLDING_ROWS_DIFFER',
    'cost-diff':'HOLDING_ROWS_DIFFER',
    'exact-cost-mixed':'HOLDING_ROWS_DIFFER',
    'master-code':'HOLDING_TRADE_CODE_MISMATCH',
    'account-id':'TRADE_ROWS_INVALID',
    'asset-type':'HOLDING_ASSET_TYPE_MISMATCH',
    'partial-read':'SERVER_BOOTSTRAP_INCOMPLETE'
  }[scenario];
  const currentText=vm.runInContext('_legacyReviewStatus',x.ctx);
  if(category) assert.ok(currentText.includes('대조 실패: '+category),scenario+': '+currentText);
  assert.equal(await x.ctx.archiveMatchedLegacyJournal(),expectedMatch,scenario);
  if(expectedMatch){
    assert.equal(x.ctx._getPortfolioRemoteDirty(),null,
      'verified multi-account journal archived without remote write');
    assert.equal(vm.runInContext('_gsPortfolioRestoreRequired',x.ctx),true);
  }else{
    assert.equal(JSON.stringify(x.ctx._getPortfolioRemoteDirty()),initial,
      'nonmatching account/cost/code/type/partial read must preserve journal');
  }
  assert.equal(x.writes,0,'all recovery paths forbid remote financial writes');
}
console.log('✅ 다계좌 동일종목 합산·원가·계좌순서 GAS 동등성, 불일치 차단·쓰기 0 통과');

console.log('✅ 모바일 구형 원장: 읽기 전용 비교·서버 불일치/부분읽기/출처변경 차단·로컬 백업 readback·원격 쓰기 0 통과');

console.log('✅ Bootstrap 실패 단계 보존·재시도·강제 읽기 보호·세대 경합·인증 요청 회귀 통과');

// The actual Update button must reach the journal-aware restore, not strand
// empty memory while a recoverable pending payload lives in localStorage.
function quickFixture(f) {
  const status=[],seen=[],date={value:'2026-10-25'},label={textContent:'업데이트'};
  const button={disabled:false,setAttribute(){},removeAttribute(){},querySelector:()=>label};
  f.ctx.document.getElementById=id=>id==='quickDateInput'?date:id==='quickFetchBtn'?button:null;
  f.ctx.setStatusLabel=(message,state)=>status.push({message,state});
  f.ctx.refreshAll=()=>{};f.ctx.getDateStr=()=> '2026-10-25';
  f.ctx.fetchFromGsheet=async()=>{seen.push(vm.runInContext('rawTrades.map(t=>t.qty)',f.ctx));return {'테스트':150};};
  for(const name of ['updateDateBadge','savePriceCache'])f.ctx[name]=()=>{};
  for(const name of ['_pricePortfolioSummary','_priceDiagSummary','_priceLookupSummary'])f.ctx[name]=()=>'';
  f.ctx._priceStatusLayout=(primary,meta)=>primary+meta;
  return{status,seen,button};
}
{
 h=setup();h.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
 vm.runInContext("rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:3,price:100}); _markPortfolioRemoteDirty(); rawTrades.length=0; rawHoldings.length=0;",h.ctx);
 const posted=[];
 h.ctx.requestGsheetFormJson=async(action,data)=>{posted.push({action,data});return{status:'ok',saveState:'success'};};
 const q=quickFixture(h);await h.ctx.quickFetchByDate();
 assert.equal(h.ctx._getPortfolioRemoteDirty(),null,'Update must actually retry pending sync');
 assert.equal(vm.runInContext('rawTrades[0].qty',h.ctx),3,'latest local edit survives authoritative pull');
 assert.ok(posted.some(p=>p.action==='syncTrades'&&JSON.parse(p.data.data)[0].qty===3));
 assert.equal(q.seen.length,1);assert.equal(q.button.disabled,false);
}
// A failed full sync must display a known prior price or an honest unknown.
for(const specimen of [
 {date:null,price:null,tag:null,expected:'가격 확인 불가'},
 {date:'2026.10.24',price:150,tag:'2026.10.24 종가',expected:'2026.10.24 기존 종가'},
 {date:'2026.10.25',price:150,tag:'실시간',expected:'2026.10.25 기존 가격'},
 {date:'2026.10.25',price:0,tag:'실시간',expected:'가격 확인 불가'},
 {date:'2026.10.26',price:150,tag:'실시간',expected:'가격 확인 불가'},
 {date:'2026.02.31',price:150,tag:'종가',expected:'가격 확인 불가'}
]){
 h=setup();
 const q=quickFixture(h),badge={style:{display:'none'},textContent:''};
 const read=h.ctx.document.getElementById;
 h.ctx.document.getElementById=id=>id==='dateBadge'?badge:read(id);
 h.ctx.loadSettings=async()=>true;
 h.ctx.fetchFromGsheet=async()=>null;
 vm.runInContext('rawTrades.push({qty:1}); lastUpdated='+JSON.stringify(specimen.date)+
  '; savedPrices.demo='+JSON.stringify(specimen.price)+'; savedPriceDates.demo='+JSON.stringify(specimen.tag),h.ctx);
 await h.ctx.quickFetchByDate();
 assert.match(q.status.at(-1).message,/가격 조회 결과 없음/);
 assert.equal(badge.style.display,'inline-block');
 assert.equal(badge.textContent,specimen.expected);
 assert.equal(h.writes,0,'badge fallback must not write');
 // The same browser can recover; the success branch must keep its newly
 // matched price state rather than overwrite it with the fallback label.
 h.ctx.fetchFromGsheet=async()=>({demo:151});
 h.ctx.updateDateBadge=(date,live)=>{badge.textContent=date+(live?' 실시간':' 종가')};
 await h.ctx.quickFetchByDate();
 assert.equal(badge.textContent,'2026.10.25 실시간');
 assert.equal(h.writes,0);
}
for(const mode of ['ok','read-failed','backup-failed']) {
 h=setup();h.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
 h.response.trades=[{date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:2,price:100}];
 h.response.holdings=[{acct:'계좌',name:'테스트',code:'005930',qty:2,costAmt:200,assetType:'주식'}];
 h.response.settings.ACCOUNTS_MASTER=[{name:'계좌'}];
 vm.runInContext('_markPortfolioRemoteDirty()',h.ctx);
 const dirty=JSON.stringify(h.ctx._getPortfolioRemoteDirty());
 if(mode==='read-failed'){
  h.response.portfolioReadStatus.holdingsOk=false;
  h.ctx.requestGsheetActionJson=async action=>
   action==='getBootstrap'?h.response:{status:'error',errorCode:'SERVER_ERROR'};
 }
 if(mode==='backup-failed')h.ctx.localStorage.setItem=(k,v)=>{if(k==='portfolio_empty_dirty_restore_archive_v1')throw Error('quota');h.storage.set(k,v);};
 const q=quickFixture(h);
 const fullUpdateTimings=[];
 h.ctx._recordLookupPerf=(stage,ms,result='ok')=>{
   if(stage==='load.full-update')fullUpdateTimings.push({ms,result});
 };
 await h.ctx.quickFetchByDate();
 assert.equal(fullUpdateTimings.at(-1)?.result,mode==='ok'?'ok':'error',
   'actual full-update telemetry must not count failed restore as successful');
 assert.equal(h.writes,0,'empty generic dirty must never delete remote ledger, holdings or fundDirect');
 if(mode==='ok') {
  assert.equal(vm.runInContext('rawTrades.length',h.ctx),1);assert.equal(vm.runInContext('rawHoldings.length',h.ctx),1);
  assert.equal(vm.runInContext('rawHoldings[0].acct',h.ctx),'계좌');
  assert.equal(vm.runInContext('rawHoldings.reduce((sum,h)=>sum+h.qty*h.cost,0)',h.ctx),200,'restored acquisition basis must match server source');
  assert.equal(h.ctx._getPortfolioRemoteDirty(),null);assert.equal(q.seen.length,1);
  const backup=JSON.parse(h.storage.get('portfolio_empty_dirty_restore_archive_v1'));
  const entry=Object.values(backup)[0];assert.equal(entry.epoch,JSON.parse(dirty).epoch);
 } else {
  assert.equal(JSON.stringify(h.ctx._getPortfolioRemoteDirty()),dirty,'failure retains original pending record');
  assert.equal(q.seen.length,0,'restore failure must not masquerade as missing market prices');
  assert.match(q.status.at(-1).message,/로컬 미전송 자료 보존/);
  assert.doesNotMatch(q.status.at(-1).message,/주말\/공휴일/);
  assert.equal(vm.runInContext('rawTrades.length',h.ctx),0,'read/backup preflight fails before portfolio application');
  if(mode==='backup-failed') {
   h.ctx.localStorage.setItem=(k,v)=>h.storage.set(k,v);
   await h.ctx.quickFetchByDate();
   assert.equal(h.ctx._getPortfolioRemoteDirty(),null,'retry after backup space recovers must succeed');
   assert.equal(q.seen.length,1);
  }
 }
 assert.equal(q.button.disabled,false);
}
{
 h=setup();h.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
 vm.runInContext("rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'테스트',code:'005930',qty:3,price:100}); _markPortfolioRemoteDirty(); rawTrades.length=0;",h.ctx);
 h.ctx.requestGsheetFormJson=async()=>({status:'error',saveState:'failed'});
 const before=JSON.stringify(h.ctx._getPortfolioRemoteDirty()),q=quickFixture(h);
 await h.ctx.quickFetchByDate();assert.equal(q.seen.length,0);
 const expectedDirty=JSON.parse(before);expectedDirty.legacyUntracked=true;
 assert.equal(JSON.stringify(h.ctx._getPortfolioRemoteDirty()),JSON.stringify(expectedDirty));
 assert.equal(vm.runInContext('rawTrades[0].qty',h.ctx),3);
 assert.match(q.status.at(-1).message,/PORTFOLIO_SYNC_FAILED/);
}
{
 h=setup();vm.runInContext("_markPortfolioRemoteDirty(); _setPendingExplicitEmptyTradeSync({from:'2026-10-07',target:GSHEET_API_URL})",h.ctx);
 assert.equal(h.ctx._canRestoreEmptyPortfolioDirty(h.ctx._getPortfolioRemoteDirty()),false,'explicit deletion intent is never archived as an empty marker');
 assert.ok(h.ctx._getPendingExplicitEmptyTradeSync());
}
console.log('✅ 실제 업데이트: pending 재시도·빈 기록 백업 후 원격 복원·읽기/백업/쓰기 실패 보호·명시 삭제 보존');

// API status belongs to the authoritative Settings response, not the real-estate subset.
for (const configured of [true, false]) {
  const f=setup();
  f.response.settings.apiKeyStatus={publicDataApiKeyConfigured:configured,krxAuthKeyConfigured:configured,
    requestAuthenticationEnabled:true,toss:{clientIdConfigured:configured,secretConfigured:configured,clientIdMasked:'te••st'}};
  assert.equal(await f.ctx.loadSettings(),true);
  assert.equal(f.ctx.GAS_API_KEY_STATUS?.publicDataApiKeyConfigured,configured,'Bootstrap restores API status');
  assert.equal(f.ctx.GAS_API_KEY_STATUS?.toss.secretConfigured,configured);
  const status=f.ctx.GAS_API_KEY_STATUS;
  f.ctx.requestGsheetActionJson=async()=>({status:'ok',settings:{LOAN:{},REAL_ESTATE:{},LOAN_SCHEDULE:[],RE_VALUE_HIST:[]}});
  assert.equal(await f.ctx.loadRealEstateSettings(),true);
  assert.equal(f.ctx.GAS_API_KEY_STATUS,status,'real-estate subset cannot erase authoritative API status');
  assert.equal(f.writes,0);
  assert.ok(![...f.storage.keys()].some(k=>k.includes('api_key') || k.includes('auth_key')),'no API secrets persisted');
}
{
  const f=setup();
  f.ctx.requestGsheetActionJson=async action=>action==='getBootstrap'?{status:'error'}
    :action==='getTrades'?{status:'ok',trades:[]}
    :action==='getHoldings'?{status:'ok',holdings:[]}
    :{status:'ok',settings:{...f.response.settings,apiKeyStatus:{publicDataApiKeyConfigured:true,krxAuthKeyConfigured:true}},gasVersion:'9.282'};
  assert.equal(await f.ctx.loadSettings(),true);
  assert.equal(f.ctx.GAS_API_KEY_STATUS.publicDataApiKeyConfigured,true,'legacy getSettings also restores status');
}
console.log('✅ 실제 Settings/Bootstrap API 키 상태 복원·부동산 부분조회 보존·비밀키 비저장 회귀 통과');

// Transport failures must be actionable without exposing URLs or token-bearing errors.
{
  const transport=setup();
  transport.ctx.fetch=async()=>{throw new Error('private_token_value');};
  const failed=await transport.ctx.requestJsonWithPolicy('https://example.invalid',{
    preserveError:true,retry:0,action:'getAutomationStatus'
  });
  assert.equal(failed.errorCode,'SERVER_ERROR');
  assert.ok(!JSON.stringify(failed).includes('private_token_value'));
  transport.ctx.fetch=async()=>({ok:true,json:async()=>{throw new SyntaxError('private_token_value');}});
  const invalid=await transport.ctx.requestJsonWithPolicy('https://example.invalid',{preserveError:true});
  assert.equal(invalid.errorCode,'INVALID_RESPONSE');
  transport.ctx.fetch=async()=>{const e=new Error('private_token_value');e.name='AbortError';throw e;};
  const timeout=await transport.ctx.requestJsonWithPolicy('https://example.invalid',{preserveError:true});
  assert.equal(timeout.errorCode,'CLIENT_TIMEOUT');
}

// A transient HTTP 500 may still recover on the configured bounded retry.
{
  const x=setup();
  // The generic VM fixture suppresses timers; this test needs a real retry tick.
  x.ctx.setTimeout=setTimeout;
  x.ctx.clearTimeout=clearTimeout;
  let attempts=0;
  x.ctx.fetch=async()=>{
    attempts++;
    return attempts===1 ? {ok:false,status:500} :
      {ok:true,json:async()=>({status:'ok',settings:{}})};
  };
  const result=await x.ctx.requestJsonWithPolicy('https://example.invalid',{
    preserveError:true,retry:1,delayMs:0,action:'getBootstrap'
  });
  assert.equal(result.status,'ok');
  assert.equal(attempts,2,'transient 5xx keeps its existing recovery retry');
  assert.equal(x.writes,0);
}

// Mobile 401/403/429 must remain distinguishable without logging URL or tokens.
for (const [http,code] of [[401,'HTTP_401'],[403,'HTTP_403'],[429,'HTTP_429']]) {
  const x=setup();
  let attempts=0;
  x.ctx.fetch=async()=>{attempts++;return {ok:false,status:http};};
  const result=await x.ctx.requestJsonWithPolicy('https://example.invalid/?secret=hidden',{
    preserveError:true,retry:2,action:'getBootstrap'
  });
  assert.equal(result.errorCode,code);
  assert.equal(attempts,1,'terminal '+http+' must not waste GAS retries');
  assert.ok(!JSON.stringify(result).includes('hidden'));
  x.ctx.requestGsheetActionJson=async()=>({status:'error',errorCode:code});
  assert.equal(await x.ctx.loadSettings(),false);
  assert.match(x.ctx.getGsheetSettingsLoadFailure(),new RegExp(code));
  assert.equal(x.writes,0);
}

// A failed bootstrap must not produce a false "missing codes/close" failure.
// It must not send any getPrices/getPriceHistory request before restoration.
{
  const x=setup(),statuses=[];
  let priceRequests=0;
  x.ctx.setStatusLabel=(html,type)=>statuses.push({html,type});
  x.ctx.updateDateBadge=()=>{};
  x.ctx.refreshAll=()=>{};
  x.ctx.fetchFromGsheet=async()=>{priceRequests++;return null;};
  x.ctx.getGsheetSettingsLoadFailure=()=>'<private-token> · HTTP_401';
  vm.runInContext('_gsBootRestored=false; _gsPortfolioRestoreRequired=true',x.ctx);
  await x.ctx.autoLoadPrices();
  assert.equal(priceRequests,0,'unverified portfolio must not query prices/history');
  assert.equal(statuses.at(-1).type,'warn');
  assert.match(statuses.at(-1).html,/GAS 전체 복원 미완료/);
  assert.match(statuses.at(-1).html,/HTTP_401/);
  assert.ok(!statuses.at(-1).html.includes('<private-token>'),
    'restore status must escape untrusted diagnostic markup');
}

const historySource=fs.readFileSync('src/web/views/views_history.js','utf8');
assert.match(historySource,/pendingBootstrap[\s\S]*await pendingBootstrap[\s\S]*recoverMissingStockMasterReadOnly\(\)/,
  'stock master fallback must wait for pending full bootstrap before read-only fetch');
assert.match(historySource,/getGsheetSettingsLoadFailure/,
  'read-only master recovery must show restore failure instead of blaming codes');

// 복원 중 보유 저장 확인 전 거래 저장을 시작하지 않고, 실패 시 로컬 journal을 보존한다.
for (const outcome of ['ok','error']) {
  const x=setup();
  x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
  vm.runInContext(`EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'}); _invalidateEPIndex(); rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100}); rawHoldings.push({name:'테스트',code:'005930',acct:'계좌',qty:1,cost:100}); _markPortfolioRemoteDirty();`,x.ctx);
  let release;const calls=[];
  x.ctx.requestGsheetFormJson=async(action,params,options)=>{
    calls.push(action);
    if(action==='syncHoldings') { assert.equal(options.timeoutMs,60000);assert.equal(options.retry,0);return await new Promise(resolve=>{release=resolve}); }
    return {status:'ok',saveState:'success'};
  };
  const task=x.ctx.loadSettings(null,{forcePortfolioRestore:true});
  for(let n=0;n<100&&!release;n++) await new Promise(resolve=>setImmediate(resolve));
  assert.ok(release,'holdings request must start');
  assert.ok(!calls.includes('syncTrades'),'거래 저장은 보유 저장 응답보다 먼저 시작하면 안 됨');
  release(outcome==='ok'?{status:'ok'}:{status:'error'});
  const result=await task;
  if(outcome==='error') { assert.equal(result,false);assert.ok(!calls.includes('syncTrades'));assert.ok(x.ctx._getPortfolioRemoteDirty()); }
  else assert.ok(calls.includes('syncTrades'),'보유 저장 성공 후 거래 저장을 진행해야 함');
}
console.log('보유·거래 복구 순서 및 실패 시 journal 보존 검증 통과');

// 응답 시간 초과는 서버 저장 실패로 확정하지 않고 단계별 미확인 상태로 보존한다.
for (const failedAction of ['syncHoldings','syncTrades']) {
 const x=setup();x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
 vm.runInContext(`EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'}); _invalidateEPIndex(); rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100}); rawHoldings.push({name:'테스트',code:'005930',acct:'계좌',qty:1,cost:100}); _markPortfolioRemoteDirty();`,x.ctx);
 const calls=[];x.ctx.requestGsheetFormJson=async(action,_params,options)=>{calls.push(action);if(action==='syncHoldings'||action==='syncTrades'){assert.equal(options.timeoutMs,60000);assert.equal(options.retry,0);}return action===failedAction?{status:'error',errorCode:'CLIENT_TIMEOUT'}:{status:'ok',saveState:'success'};};
 assert.equal(await x.ctx.loadSettings(null,{forcePortfolioRestore:true}),false);
 assert.match(x.ctx.getGsheetSettingsLoadFailure(),failedAction==='syncHoldings'?/HOLDINGS_SAVE_TIMEOUT/:/TRADES_SAVE_TIMEOUT/);
 assert.ok(x.ctx._getPortfolioRemoteDirty(),'응답 미확인 시 미전송 자료 유지');
 if(failedAction==='syncHoldings')assert.ok(!calls.includes('syncTrades'));
}
console.log('거래·보유 응답 시간 초과 구분 및 미전송 자료 보존 검증 통과');

// 신규 서버 완료 기록 계약과 legacy 식별정보 없는 기록의 안전한 분리.
for (const legacy of [false,true]) {
 const x=setup();
 vm.runInContext(`EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'}); _invalidateEPIndex(); rawTrades.push({date:'2026-10-07',tradeType:'buy',acct:'계좌',name:'테스트',code:'005930',qty:1,price:100}); rawHoldings.push({name:'테스트',code:'005930',acct:'계좌',qty:1,cost:100}); _markPortfolioRemoteDirty();`,x.ctx);
 const target=vm.runInContext('GSHEET_API_URL',x.ctx);
 x.ctx._portfolioReceiptTargets={[target]:true};
 if(legacy)vm.runInContext('delete _portfolioRemoteDirtyByTarget[GSHEET_API_URL].receiptProtocol',x.ctx);
 const receipts=new Map(),writes=[],failures=[];
 x.ctx.requestGsheetFormJson=async(action,p)=>{
   if(action==='getPortfolioSyncReceipt')return {status:'ok',kind:p.kind,operationId:p.operationId,receiptState:receipts.has(p.operationId)?'COMPLETE':'NOT_FOUND'};
   if(action==='syncHoldings'||action==='syncTrades'){writes.push(action);assert.ok(p.operationId);receipts.set(p.operationId,true);return {status:'error',errorCode:'CLIENT_TIMEOUT'};}
   return {status:'ok'};
 };
 x.ctx.saveSettings=async()=>true;
 const ok=await x.ctx._retryPortfolioRemoteDirtySync({allowDuringRestore:true,masterCodesOverride:[{name:'테스트',code:'005930',type:'주식'}],onFailure:c=>failures.push(c)});
 if(legacy){assert.equal(ok,false);assert.deepEqual(writes,[]);assert.deepEqual(failures,['LEGACY_SAVE_UNCONFIRMED']);assert.ok(x.ctx._getPortfolioRemoteDirty());}
 else {assert.equal(ok,true);assert.deepEqual(writes,['syncHoldings','syncTrades']);assert.equal(x.ctx._getPortfolioRemoteDirty(),null);}
}
console.log('신규 완료 기록 ACK 유실 복구와 legacy 무전송 보류 통합 검사 통과');

{
 const x=setup();x.response.codes=[{name:'테스트',code:'005930',type:'주식'}];
 vm.runInContext(`EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'}); _invalidateEPIndex(); rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'테스트',code:'005930',qty:1,price:100}); _markPortfolioRemoteDirty();`,x.ctx);
 x.ctx.requestGsheetFormJson=async()=>({status:'error',errorCode:'CLIENT_TIMEOUT'});
 assert.equal(await x.ctx.loadSettings(),false);
 assert.equal(x.ctx._getPortfolioRemoteDirty().legacyUntracked,true);
 const target=vm.runInContext('GSHEET_API_URL',x.ctx);x.ctx._portfolioReceiptTargets={[target]:true};
 let writes=0;x.ctx.requestGsheetFormJson=async()=>{writes++;throw Error('no write permitted')};
 assert.equal(await x.ctx._retryPortfolioRemoteDirtySync({allowDuringRestore:true,masterCodesOverride:x.response.codes}),false);
 assert.equal(writes,0,'server upgrade must not turn an untracked timeout into a new write');
}

// 서버가 이전 버전으로 돌아가도 미확인 요청을 구형 저장 경로로 재전송하지 않는다.
{
 const x=setup();
 vm.runInContext(`rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'테스트',code:'005930',qty:1,price:100}); _markPortfolioRemoteDirty();`,x.ctx);
 const target=vm.runInContext('GSHEET_API_URL',x.ctx);
 x.ctx.localStorage.setItem('portfolio_recovery_receipts_v1',JSON.stringify({[target]:{syncTrades:{attempted:true,completed:false,id:'unconfirmed_fixture_01'}}}));
 let writes=0;x.ctx.requestGsheetFormJson=async()=>{writes++;throw Error('write forbidden')};
 assert.equal(await x.ctx._retryPortfolioRemoteDirtySync({}),false);assert.equal(writes,0);assert.ok(x.ctx._getPortfolioRemoteDirty());
}

// The user's Android screenshot contained 40 read-only emergency stock codes,
// while the overall GAS bootstrap remained unverified. A stock-tab "resync"
// must NEVER upload this partial browser cache as Settings, codes or ledgers.
for (const restored of [false,true]) {
  const x=setup(),calls=[];
  vm.runInContext(`_gsBootRestored=false; _gsPortfolioRestoreRequired=true;
    EDITABLE_PRICES.push({name:'서버 임시 복원',code:'005930',assetType:'주식'});`,x.ctx);
  x.ctx.loadSettings=async (_progress,opts)=>{
    calls.push(['restore',opts?.forcePortfolioRestore===true]);
    return restored;
  };
  x.ctx.getGsheetSettingsLoadFailure=()=> '거래·보유 읽기 확인 · TRADES_READ_FAILED';
  x.ctx.saveSettings=async()=>{calls.push(['saveSettings']);return true;};
  x.ctx.syncCodesToGsheet=async()=>{calls.push(['syncCodes']);return true;};
  x.ctx.syncHoldingsToGsheet=async()=>{calls.push(['syncHoldings']);return true;};
  x.ctx.syncTradesToGsheet=async()=>{calls.push(['syncTrades']);return true;};
  x.ctx.refreshAll=()=>{};
  x.ctx.buildStockMgmt=()=>{};
  x.ctx.buildSectorMgmt=()=>{};
  x.ctx.buildAcctMgmt=()=>{};
  x.ctx.showToast=()=>{};
  await x.ctx.manualSyncByTab('stocks');
  assert.deepEqual(calls,[['restore',true]],'40 read-only codes cannot authorize any Settings/ledger upload');
  const state=vm.runInContext('TAB_SYNC_STATUS.stocks',x.ctx);
  assert.equal(state.state,restored?'ok':'fail');
  if (!restored) assert.match(state.msg,/TRADES_READ_FAILED/,'manual resync must retain the actionable failure stage');
  assert.equal(x.writes,0);
}
// The asset-panel resync must also never push local cache before confirmation.
{
  const x=setup(),calls=[];
  vm.runInContext('_gsBootRestored=false; _gsPortfolioRestoreRequired=true',x.ctx);
  x.ctx.persistRealEstateSettings=async()=>{calls.push('persistRealEstateSettings');return true;};
  x.ctx.showToast=()=>{};
  await x.ctx.manualSyncByTab('asset');
  assert.deepEqual(calls,[]);
  assert.equal(vm.runInContext('TAB_SYNC_STATUS.asset.state',x.ctx),'fail');
}
// Preserve the pre-existing upload action for a *verified* connected browser.
{
  const x=setup(),calls=[];
  vm.runInContext("_gsBootRestored=true; _gsPortfolioRestoreRequired=false; EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'});",x.ctx);
  for(const key of ['saveSettings','syncCodesToGsheet','syncHoldingsToGsheet','syncTradesToGsheet'])
    x.ctx[key]=async()=>{calls.push(key);return key==='saveSettings'
      ? true : {status:'ok',saveState:'success'};};
  x.ctx.refreshAll=()=>{};
  x.ctx.buildStockMgmt=()=>{};
  x.ctx.buildSectorMgmt=()=>{};
  x.ctx.buildAcctMgmt=()=>{};
  x.ctx.showToast=()=>{};
  await x.ctx.manualSyncByTab('stocks');
  assert.deepEqual(calls,['saveSettings','syncCodesToGsheet','syncHoldingsToGsheet','syncTradesToGsheet']);
  assert.equal(vm.runInContext('TAB_SYNC_STATUS.stocks.state',x.ctx),'ok');
}
// A stock-tab manual sync must not show success after only one successful
// stage; especially a trade/Snapshot PARTIAL response must retain failure.
for (const failure of [
  {stage:'saveSettings',result:false,count:1},
  {stage:'syncCodesToGsheet',result:null,count:2},
  {stage:'syncHoldingsToGsheet',result:{status:'error'},count:3},
  {stage:'syncTradesToGsheet',result:{status:'ok',saveState:'partial'},count:4}
]) {
  const x=setup(),calls=[],toasts=[];
  vm.runInContext("_gsBootRestored=true; _gsPortfolioRestoreRequired=false; EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'});",x.ctx);
  for (const key of ['saveSettings','syncCodesToGsheet','syncHoldingsToGsheet','syncTradesToGsheet']) {
    x.ctx[key]=async()=>{
      calls.push(key);
      if (key===failure.stage) return failure.result;
      return key==='saveSettings' ? true : {status:'ok',saveState:'success'};
    };
  }
  x.ctx.refreshAll=()=>{throw Error('failed sync cannot refresh as success');};
  x.ctx.buildStockMgmt=()=>{};
  x.ctx.buildSectorMgmt=()=>{};
  x.ctx.buildAcctMgmt=()=>{};
  x.ctx.showToast=(message,kind)=>toasts.push([message,kind]);
  await x.ctx.manualSyncByTab('stocks');
  assert.equal(calls.length,failure.count,failure.stage+': stop after failed step');
  assert.equal(vm.runInContext('TAB_SYNC_STATUS.stocks.state',x.ctx),'fail',
    failure.stage+': incomplete workbook must not display success');
  assert.deepEqual(toasts,[['종목·보유 동기화 미확인','error']]);
}
// Codex #912: a verified all-sold portfolio has legitimate empty holdings,
// but its remaining historical trade ledger still needs Snapshot sync.
{
  const x=setup(),calls=[];
  vm.runInContext(`_gsBootRestored=true; _gsPortfolioRestoreRequired=false;
    EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'});
    rawTrades.push({date:'2026-10-07',tradeType:'buy',name:'테스트',code:'005930',qty:1,price:100});
    rawTrades.push({date:'2026-10-08',tradeType:'sell',name:'테스트',code:'005930',qty:1,price:120});
    rawHoldings.length=0;
    Object.keys(fundDirect).forEach(k=>delete fundDirect[k]);`,x.ctx);
  x.ctx.isGsheetPortfolioWriteReady=()=>true;
  let forbiddenWrites=0;
  x.ctx.requestGsheetFormJson=async()=>{forbiddenWrites++;throw Error('empty holdings must never be uploaded');};
  const actualHoldings=x.ctx.syncHoldingsToGsheet;
  const skip=await actualHoldings({reportEmptySkip:true});
  assert.equal(skip?.status,'skipped');
  assert.equal(skip?.reason,'EMPTY_HOLDINGS_PROTECTED');
  assert.equal(forbiddenWrites,0,'no remote delete should be attempted by a guarded no-op');
  x.ctx.saveSettings=async()=>{calls.push('settings');return true;};
  x.ctx.syncCodesToGsheet=async()=>{calls.push('codes');return {status:'ok'};};
  x.ctx.syncHoldingsToGsheet=async opts=>{
    calls.push('holdings');
    return actualHoldings(opts);
  };
  x.ctx.syncTradesToGsheet=async()=>{
    calls.push('trades');
    return {status:'ok',saveState:'success'};
  };
  x.ctx.refreshAll=()=>{};
  x.ctx.buildStockMgmt=()=>{};
  x.ctx.buildSectorMgmt=()=>{};
  x.ctx.buildAcctMgmt=()=>{};
  x.ctx.showToast=()=>{};
  await x.ctx.manualSyncByTab('stocks');
  assert.deepEqual(calls,['settings','codes','holdings','trades'],
    'safe empty holdings skip must not suppress historical trade/Snapshot sync');
  assert.equal(vm.runInContext('TAB_SYNC_STATUS.stocks.state',x.ctx),'ok');
  assert.equal(forbiddenWrites,0);
}
// A generic null response, or a skipped response without any trade history,
// is not proof of a valid empty-holdings no-op.
for(const emptyTradeHistory of [false,true]) {
  const x=setup(),calls=[];
  vm.runInContext(`_gsBootRestored=true; _gsPortfolioRestoreRequired=false;
    EDITABLE_PRICES.push({name:'테스트',code:'005930',assetType:'주식'});`,x.ctx);
  if (!emptyTradeHistory) vm.runInContext(
    "rawTrades.push({date:'2026-10-07',tradeType:'sell',name:'테스트',code:'005930',qty:1,price:100})",x.ctx);
  x.ctx.saveSettings=async()=>true;
  x.ctx.syncCodesToGsheet=async()=>({status:'ok'});
  x.ctx.syncHoldingsToGsheet=async()=>emptyTradeHistory
    ? {status:'skipped',reason:'EMPTY_HOLDINGS_PROTECTED'} : null;
  x.ctx.syncTradesToGsheet=async()=>{calls.push('trades');return {status:'ok'};};
  x.ctx.showToast=()=>{};
  await x.ctx.manualSyncByTab('stocks');
  assert.deepEqual(calls,[],'unproven no-op cannot authorize a ledger write');
  assert.equal(vm.runInContext('TAB_SYNC_STATUS.stocks.state',x.ctx),'fail');
}
console.log('PASS: stock/asset resync blocks provisional codes and local writes until GAS restore is verified');



// PC #734 regression: a stranded sync receipt must never manufacture a +538
// profit or present acquisition-price fallback as a verified market valuation.
{
  const sys=fs.readFileSync('src/web/views/views_system.js','utf8');
  const table=fs.readFileSync('src/web/shared/table/views_table.js','utf8');
  const cells=new Map(['s-total','s-total-sub','s-cost','s-pnl','s-pnl-pct','s-net',
    's-net-sub','s-realestate','s-realestate-sub','loan-summary-bal',
    'loan-summary-sub'].map(id=>[id,{textContent:'',innerHTML:'',className:'',style:{}}]));
  const view=vm.createContext({
    GSHEET_API_URL:'https://fixture.invalid/exec',
    getGsheetSettingsLoadFailure:()=> '미동기화 거래·보유 확인 · SYNC_RECEIPT_FAILED · PORTFOLIO_SYNC_FAILED',
    _gsPortfolioRestoreRequired:true,
    rows:[{acct:'ISA',type:'ETF',name:'test',code:'123456',fund:false,qty:5,cost:80,
      costAmt:400,price:100,evalAmt:500,pnl:100,pct:25,currency:'KRW'}],
    LOAN:{balance:20,annualRate:4.4,remainingMonths:10},
    REAL_ESTATE:{currentValue:1000,purchasePrice:600,name:'test property'},
    $el:id=>cells.get(id)||null,
    fmt:x=>String(x),fmtW:x=>String(x),pColor:()=> 'green',
    pSign:x=>x>=0?'+':'-',getTableState:()=>({filters:{},sortCol:null,sortDir:'asc'}),
    applyFiltersAndSort:data=>data,_escapeHtml:x=>String(x),SECTOR_COLORS:{},ACCT_COLORS:{},
    window:{},fetch:()=>{throw Error('network forbidden');}
  });
  vm.runInContext(sys.slice(0,sys.indexOf('const TAB_DEFAULTS')),view);
  vm.runInContext(table,view);
  view.renderSummary();
  assert.equal(cells.get('s-cost').textContent,'400',
    'local purchase cost remains available for inspection');
  assert.equal(cells.get('s-total').textContent,'평가 확인 필요');
  assert.equal(cells.get('s-pnl').textContent,'—');
  assert.equal(cells.get('s-pnl-pct').textContent,'—');
  assert.equal(cells.get('s-net').textContent,'평가 확인 필요');
  assert.match(cells.get('s-net-sub').textContent,/순자산 계산 보류/);
  const pending=view.buildTableInnerCore(view.rows,'accts',null);
  assert.match(pending,/미검증/);
  assert.match(pending,/가격·평가액·손익 표시 보류/);
  assert.doesNotMatch(pending,/\+100\s*\(/,
    'total P&L from cost fallback must not be shown as an actual return');
  view.getGsheetSettingsLoadFailure=()=> '';
  view._gsPortfolioRestoreRequired=false;
  view.renderSummary();
  assert.equal(cells.get('s-total').textContent,'500',
    'verified restoration unblocks normal valuation');
  assert.equal(cells.get('s-pnl-pct').innerHTML.includes('25.0%'),true);
  const restored=view.buildTableInnerCore(view.rows,'accts',null);
  assert.doesNotMatch(restored,/가격·평가액·손익 표시 보류/);
  assert.match(restored,/평가 <b>500<\/b>/);
  console.log(JSON.stringify({kind:'ISSUE734_PC_UNVERIFIED_VALUATION_PASS',
    falseProfitSuppressed:true,localCostRetained:true,normalDisplayRestored:true,
    sourceWrites:0,remoteCalls:0}));
}


// External integration view must distinguish automated GAS status from
// the current device's stranded financial receipt; no writes or raw data.
{
  const history = fs.readFileSync('src/web/views/views_history.js','utf8');
  const getTopFunction = (signature) => {
    const start = history.indexOf(signature);
    if (start < 0) throw Error('missing receipt diagnostic function: '+signature);
    const end = history.indexOf('\n}\n',start);
    if (end < 0) throw Error('unterminated receipt diagnostic function');
    return history.slice(start,end+2);
  };
  const local = getTopFunction('function _portfolioLocalReceiptSummary() {');
  const remote = getTopFunction('async function diagnosePortfolioReceiptsReadOnly() {');
  const status = {textContent:''};
  const url = 'https://fixture.invalid/exec';
  const dirty = {trades:[{name:'SENSITIVE_LEDGER'}],holdings:[{name:'SENSITIVE_HOLD'}],
    receiptProtocol:1,receiptScope:'test-scope',legacyUntracked:false};
  const record = {action:'syncHoldings',id:'pr_mock_receipt',scope:'test-scope',
    attempted:true,completed:false,params:{data:'SENSITIVE_LEDGER'}};
  let calls = 0, serverState = 'FAILED';
  const ctx = vm.createContext({
    GSHEET_API_URL:url,
    getGsheetSettingsLoadFailure:()=> '미동기화 거래·보유 확인 · SYNC_RECEIPT_FAILED · PORTFOLIO_SYNC_FAILED',
    _getPortfolioRemoteDirty:()=>dirty,
    _readPortfolioRecoveryReceipts:()=>({[url]:{syncHoldings:record}}),
    document:{getElementById:id=>id==='portfolioReceiptDiagnosis'?status:null},
    getGsheetConnectionGeneration:()=>1,
    isGsheetConnectionCurrent:(target,g)=>target===url&&g===1,
    requestGsheetFormJson:async(action,params,opts)=>{
      calls++;
      assert.equal(action,'getPortfolioSyncReceipt',
        'receipt diagnostic may NEVER submit a financial save action');
      assert.equal(opts.retry,0);
      assert.equal(params.kind,record.action);
      assert.equal(params.operationId,'pr_mock_receipt');
      return serverState==='BUSY' ? {status:'ok',receiptState:'BUSY'} : {status:'ok',kind:record.action,operationId:'pr_mock_receipt',receiptState:serverState};
    }
  });
  vm.runInContext(local+'\n'+remote,ctx);
  const summary = ctx._portfolioLocalReceiptSummary();
  assert.equal(summary.pending,true);
  assert.equal(summary.trades,1);
  assert.equal(summary.holdings,1);
  assert.equal(summary.attempted,1);
  assert.equal(summary.unconfirmed,1);
  assert.match(summary.reason,/SYNC_RECEIPT_FAILED/);
  assert.doesNotMatch(JSON.stringify(summary),/SENSITIVE_LEDGER|fixture\.invalid|pr_mock_receipt/);
  await ctx.diagnosePortfolioReceiptsReadOnly();
  assert.equal(calls,1);
  assert.match(status.textContent,/보유자료 저장: 실패 기록\(자료 대조 필요\)/);
  assert.match(status.textContent,/원본 변경 없음/);
  assert.doesNotMatch(status.textContent,/SENSITIVE_LEDGER|fixture\.invalid|pr_mock_receipt/);
  for (const [state,label] of [['BUSY','처리 중'],['UNKNOWN','상태 확인 불가'],
    ['CONFLICT','저장 기록 충돌'],['COMPLETE','완료 확인']]) {
    serverState=state;
    await ctx.diagnosePortfolioReceiptsReadOnly();
    assert.match(status.textContent,new RegExp('보유자료 저장: '+label),
      'server receipt state must not be hidden by UNAVAILABLE');
  }
  // A terminal v2 failure is a recorded status, not proof that 338
  // financial trades were deleted. Show a clear label without raw action codes.
  record.action='syncTradesV2';
  serverState='FAILED';
  await ctx.diagnosePortfolioReceiptsReadOnly();
  assert.match(status.textContent,/거래원장 저장: 실패 기록\(자료 대조 필요\)/);
  assert.doesNotMatch(status.textContent,/syncTradesV2: FAILED|영수증|SENSITIVE_LEDGER/);
  assert.match(history,/서버 저장 결과 확인 · 읽기 전용/);
  assert.ok(history.includes('저장 시도 <b>${d.attempted}</b>건'));
  ctx._readPortfolioRecoveryReceipts=()=>({[url]:{}});
  await ctx.diagnosePortfolioReceiptsReadOnly();
  assert.equal(calls,6,'no pending record must not probe or write');
  assert.match(status.textContent,/PC에 미동기화 자료가 있으나 서버 저장 기록을 확인할 수 없습니다/);
  ctx._getPortfolioRemoteDirty=()=>null;
  await ctx.diagnosePortfolioReceiptsReadOnly();
  assert.equal(calls,6,'no dirty data and no pending records must not trigger an API call');
  assert.match(status.textContent,/확인이 필요한 저장 기록이 없습니다/);
  const eventCode=fs.readFileSync('src/web/app/event_delegation.js','utf8');
  assert.match(eventCode,/portfolio-receipt-readonly.*diagnosePortfolioReceiptsReadOnly/);
  assert.match(history,/PC 거래·보유 복원 진단 · 읽기 전용/);
  console.log(JSON.stringify({kind:'ISSUE734_PC_RECEIPT_DIAGNOSTIC_PASS',
    reportedLocalCounts:true,serverReceiptReadOnly:true,sensitiveFieldsOmitted:true,
    remoteReads:6,financeWrites:0}));
}


// #734 Terminal FAILED v2 recovery: only an exact, twice-verified
// server == attempted == PC ledger may update this device's receipt marker.
// No server write, manual price fill, journal deletion, or mobile state touch.
{
  const {createHash}=await import('node:crypto');
  const syncSource=fs.readFileSync('src/web/features/settings/settings_sync.js','utf8');
  const helper=(startText)=>{
    const i=syncSource.indexOf(startText);
    assert(i>=0,'production reconciliation helper missing '+startText);
    const j=syncSource.indexOf('\n}\n',i);
    assert(j>i);
    return syncSource.slice(i,j+2);
  };
  const digest=async value=>createHash('sha256')
    .update(JSON.stringify(value)).digest('hex');
  const url='https://fixture.invalid/exec';
  const tradeRows=[{
    id:'tr_test001',date:'2026-11-02',tradeType:'buy',acct:'ISA',
    name:'fixture-ETF',code:'123456',qty:10,price:100,assetType:'ETF'
  },{
    id:'tr_test002',date:'2026-11-03',tradeType:'sell',acct:'ISA',
    name:'fixture-ETF',code:'123456',qty:2,price:110,assetType:'ETF'
  }];
  const clone=x=>JSON.parse(JSON.stringify(x));
  const canonicalItems=tradeRows.map(t=>[
    t.id,t.date,t.tradeType,t.acct,t.name,t.code,t.qty,t.price,
    t.assetType,'','','','',''
  ]);
  const revision=await digest(canonicalItems);
  const freshReceipt=()=>({
    action:'syncTradesV2',id:'pr_fixture_v2_failed',attempted:true,
    completed:false,scope:'scope-original',params:{
      data:JSON.stringify(tradeRows),intents:'[]',
      tradeLedgerProtocolVersion:'2',expectedLedgerRevision:'a'.repeat(64)
    }
  });
  const setup=()=>{
    const records={[url]:{syncTradesV2:freshReceipt(),syncHoldings:{
      action:'syncHoldings',attempted:true,completed:true,id:'pr_finished'
    }}};
    const storage=new Map([['portfolio_recovery_receipts_v1',clone(records)]]);
    const calls=[],ctx=vm.createContext({
      GSHEET_API_URL:url,rawTrades:clone(tradeRows),
      getGsheetConnectionGeneration:()=>1,
      isGsheetConnectionCurrent:(target,generation)=>target===url&&generation===1,
      _getPortfolioRemoteDirty:()=>null,
      _getPendingExplicitEmptyTradeSync:()=>null,
      _isPortfolioRemoteSyncPending:()=>false,
      _readPortfolioRecoveryReceipts:()=>clone(storage.get('portfolio_recovery_receipts_v1')),
      _savePortfolioRecoveryReceipts:next=>{
        storage.set('portfolio_recovery_receipts_v1',clone(next));return true;
      },
      lsGet:(key,defaultValue)=>storage.has(key)?clone(storage.get(key)):defaultValue,
      lsSave:(key,value)=>{storage.set(key,clone(value));return true;},
      _tradeV2BrowserSha256:digest,
      requestGsheetFormJson:async(action,input)=>{
        calls.push(action);
        assert.equal(action,'getPortfolioSyncReceipt','must not write financial server');
        assert.equal(input.operationId,'pr_fixture_v2_failed');
        return {status:'ok',kind:'syncTradesV2',
          operationId:input.operationId,receiptState:ctx._remoteReceiptState||'FAILED'};
      },
      requestGsheetActionJson:async(action)=>{
        calls.push(action);
        assert.equal(action,'getTrades','must not write financial server');
        const rows=clone(ctx._remoteRows||tradeRows);
        const hash=await digest(rows.map(t=>[
          t.id,t.date,t.tradeType,t.acct,t.name,t.code,t.qty,t.price,
          t.assetType,'','','','',''
        ]));
        return {status:'ok',tradeLedgerProtocolVersion:2,
          ledgerRevision:hash,trades:rows};
      }
    });
    vm.runInContext(
      helper('function _tradeV2NormalizeCode(')+'\n'+
      helper('function _tradeV2BrowserCanonical(')+'\n'+
      helper('async function _reconcileFailedTradeV2ReceiptWithoutRemoteWrite('),ctx);
    return {ctx,storage,calls};
  };
  const good=setup();
  const result=await good.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url});
  assert.equal(result.ok,true);
  assert.equal(result.code,'MATCHED_FAILED_RECEIPT_RECONCILED_LOCAL_ONLY');
  assert.equal(result.remoteWrites,0);
  assert.deepEqual(good.calls,[
    'getPortfolioSyncReceipt','getTrades','getTrades','getPortfolioSyncReceipt'
  ],'strict two readbacks and receipt proof, no POST sync operation');
  const archived=good.storage.get('pf_v6_failed_trade_v2_recovery_archive')[url];
  assert.equal(archived.priorReceipt.completed,false,'original failed receipt retained');
  assert.equal(archived.verifiedRevision,revision);
  const marker=good.storage.get('portfolio_recovery_receipts_v1')[url].syncTradesV2;
  assert.equal(marker.completed,true);
  assert.equal(marker.readbackConfirmedRevision,revision);
  assert.equal(good.storage.get('portfolio_recovery_receipts_v1')[url].syncHoldings.completed,true);
  const changed=setup();
  changed.ctx._remoteRows=[{...tradeRows[0],qty:9},tradeRows[1]];
  assert.equal((await changed.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'SERVER_AND_PC_LEDGER_DIFFER');
  assert.equal(changed.storage.has('pf_v6_failed_trade_v2_recovery_archive'),false);
  assert.equal(changed.storage.get('portfolio_recovery_receipts_v1')[url].syncTradesV2.completed,false);
  const dirty=setup();
  dirty.ctx._getPortfolioRemoteDirty=()=>({trades:tradeRows});
  assert.equal((await dirty.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'DIRTY_JOURNAL_FORMAT_UNVERIFIED');
  assert.equal(dirty.calls.length,0,'invalid dirty journal must never be replayed');
  // Real PC has full dirty journal despite the failed v2 receipt. A dirty
  // marker must not cause permanent block IF all trade, holding and direct
  // fund source records match independently verified GAS authoritative reads.
  const prepareDirty=()=>{
    const f=setup();
    const holdings=[{name:'fixture-ETF',code:'123456',acct:'ISA',
      qty:8,cost:100,costAmt:800,assetType:'ETF'}];
    const funds={'direct-fund':{cost:200,eval:210,type:'TDF'}};
    let journal={target:url,epoch:1,receiptProtocol:1,
      receiptScope:'task-fixture',legacyUntracked:false,tradeV2DeleteIds:[],
      trades:clone(tradeRows),holdings:clone(holdings),fundDirect:clone(funds)};
    f.ctx.rawHoldings=clone(holdings);
    f.ctx.fundDirect=clone(funds);
    f.ctx._getPortfolioRemoteDirty=()=>journal;
    f.ctx._isPortfolioRemoteSyncPending=()=>!!journal;
    f.ctx._clearPortfolioRemoteDirty=(epoch,target)=>{
      assert.equal(epoch,1);assert.equal(target,url);
      journal=null;return true;
    };
    f.ctx._remoteHoldings=[
      {name:'fixture-ETF',qty:8,costAmt:800},
      {name:'direct-fund',qty:1,costAmt:200}
    ];
    f.ctx._remoteFunds=clone(funds);
    f.ctx.requestGsheetActionJson=async(action)=>{
      f.calls.push(action);
      assert.ok(['getTrades','getHoldings','getSettings'].includes(action),
        'must never write to financial server');
      if(action==='getHoldings')return {
        status:'ok',holdings:clone(f.ctx._remoteHoldings)
      };
      if(action==='getSettings')return {
        status:'ok',settings:{fundDirect:clone(f.ctx._remoteFunds)}
      };
      const rows=clone(f.ctx._remoteRows||tradeRows);
      return {status:'ok',tradeLedgerProtocolVersion:2,
        ledgerRevision:await digest(rows.map(t=>[
          t.id,t.date,t.tradeType,t.acct,t.name,t.code,t.qty,t.price,
          t.assetType,'','','','',''
        ])),trades:rows};
    };
    return f;
  };
  const verifiedDirty=prepareDirty();
  const dirtyResult=await verifiedDirty.ctx
    ._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url});
  assert.equal(dirtyResult.ok,true);
  assert.equal(dirtyResult.remoteWrites,0);
  assert.equal(verifiedDirty.ctx._getPortfolioRemoteDirty(),null);
  assert.deepEqual(verifiedDirty.calls,[
    'getPortfolioSyncReceipt',
    'getTrades','getHoldings','getSettings',
    'getTrades','getHoldings','getSettings',
    'getPortfolioSyncReceipt'
  ]);
  const dirtyArchive=verifiedDirty.storage
    .get('pf_v6_failed_trade_v2_recovery_archive')[url];
  assert.equal(dirtyArchive.priorDirtyJournal.trades.length,2);
  assert.equal(dirtyArchive.priorDirtyJournal.holdings.length,1);
  assert.equal(dirtyArchive.priorDirtyJournal.fundDirect['direct-fund'].cost,200);
  // Interrupted local-only cleanup must be resumable from durable archive
  // without ever uploading a trade, suppressing a real unsent change or
  // treating the terminal receipt alone as enough proof.
  const interrupted=prepareDirty();
  const goodClear=interrupted.ctx._clearPortfolioRemoteDirty;
  let failOnce=true;
  interrupted.ctx._clearPortfolioRemoteDirty=(epoch,target)=>{
    if(failOnce){failOnce=false;return false;}
    return goodClear(epoch,target);
  };
  const firstAttempt=await interrupted.ctx
    ._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url});
  assert.equal(firstAttempt.code,'VERIFIED_DIRTY_JOURNAL_ARCHIVED_BUT_NOT_CLEARED');
  assert.equal(interrupted.storage.get('portfolio_recovery_receipts_v1')[url]
    .syncTradesV2.completed,true);
  assert(interrupted.storage.get('pf_v6_failed_trade_v2_recovery_archive')[url]
    .priorDirtyJournal);
  const nextAttempt=await interrupted.ctx
    ._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url});
  assert.equal(nextAttempt.ok,true);
  assert.equal(nextAttempt.code,'ARCHIVED_DIRTY_JOURNAL_CLEANUP_RESUMED');
  assert.equal(interrupted.ctx._getPortfolioRemoteDirty(),null);
  assert(interrupted.calls.every(action=>
    ['getPortfolioSyncReceipt','getTrades','getHoldings','getSettings'].includes(action)));
  const tampered=prepareDirty();
  const tamperedClear=tampered.ctx._clearPortfolioRemoteDirty;
  tampered.ctx._clearPortfolioRemoteDirty=()=>false;
  assert.equal((await tampered.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'VERIFIED_DIRTY_JOURNAL_ARCHIVED_BUT_NOT_CLEARED');
  const archiveEntry=tampered.storage
    .get('pf_v6_failed_trade_v2_recovery_archive');
  archiveEntry[url].priorDirtyJournal.holdings[0].costAmt=999;
  tampered.storage.set('pf_v6_failed_trade_v2_recovery_archive',archiveEntry);
  tampered.ctx._clearPortfolioRemoteDirty=tamperedClear;
  assert.equal((await tampered.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'ARCHIVED_DIRTY_RECOVERY_PROOF_MISMATCH');
  assert.notEqual(tampered.ctx._getPortfolioRemoteDirty(),null);
  const timedOut=prepareDirty();
  const timedOutRead=timedOut.ctx.requestGsheetActionJson;
  timedOut.ctx.requestGsheetActionJson=async (action,params,opts)=>{
    if(action==='getTrades') {
      assert.equal(opts.timeoutMs,60000,'slow full ledger must have a 60s read-only timeout');
      assert.equal(opts.retry,0,'never auto-retry a stateful operation');
      return {status:'error',errorCode:'CLIENT_TIMEOUT'};
    }
    return timedOutRead(action,params,opts);
  };
  assert.equal((await timedOut.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'SERVER_TRADES_TIMEOUT');
  assert.notEqual(timedOut.ctx._getPortfolioRemoteDirty(),null);
  assert.equal(timedOut.storage.has('pf_v6_failed_trade_v2_recovery_archive'),false);
  const schemaBad=prepareDirty();
  const oldSchemaRead=schemaBad.ctx.requestGsheetActionJson;
  schemaBad.ctx.requestGsheetActionJson=async (action,params,opts)=>{
    if(action==='getTrades')return {status:'ok',tradeLedgerProtocolVersion:2,
      ledgerRevision:'bad',trades:clone(tradeRows)};
    return oldSchemaRead(action,params,opts);
  };
  assert.equal((await schemaBad.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'SERVER_TRADES_SCHEMA_UNVERIFIED');
  assert.notEqual(schemaBad.ctx._getPortfolioRemoteDirty(),null);
  const hashBad=prepareDirty();
  const oldHashRead=hashBad.ctx.requestGsheetActionJson;
  hashBad.ctx.requestGsheetActionJson=async(action,params,opts)=>{
    if(action==='getTrades')return {status:'ok',tradeLedgerProtocolVersion:2,
      ledgerRevision:'0'.repeat(64),trades:clone(tradeRows)};
    return oldHashRead(action,params,opts);
  };
  assert.equal((await hashBad.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'SERVER_TRADES_HASH_MISMATCH');
  assert.notEqual(hashBad.ctx._getPortfolioRemoteDirty(),null);
  const authBad=prepareDirty();
  const oldAuthRead=authBad.ctx.requestGsheetActionJson;
  authBad.ctx.requestGsheetActionJson=async(action,params,opts)=>
    action==='getTrades'
    ?{status:'error',errorCode:'HTTP_403'}
    :oldAuthRead(action,params,opts);
  assert.equal((await authBad.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'SERVER_TRADES_AUTH_REJECTED');
  assert.notEqual(authBad.ctx._getPortfolioRemoteDirty(),null);
  const wrongHoldings=prepareDirty();
  wrongHoldings.ctx._remoteHoldings[0].costAmt=900;
  assert.equal((await wrongHoldings.ctx
    ._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url})).code,
    'SERVER_AND_PC_HOLDINGS_DIFFER');
  assert.notEqual(wrongHoldings.ctx._getPortfolioRemoteDirty(),null);
  assert.equal(wrongHoldings.storage.has('pf_v6_failed_trade_v2_recovery_archive'),false);
  const wrongFunds=prepareDirty();
  wrongFunds.ctx._remoteFunds['direct-fund'].cost=300;
  assert.equal((await wrongFunds.ctx
    ._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url})).code,
    'SERVER_AND_PC_FUND_SETTINGS_DIFFER');
  assert.notEqual(wrongFunds.ctx._getPortfolioRemoteDirty(),null);
  const localJournalMismatch=prepareDirty();
  localJournalMismatch.ctx.rawHoldings[0].costAmt=900;
  assert.equal((await localJournalMismatch.ctx
    ._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url})).code,
    'DIRTY_SNAPSHOT_DIFFERS_FROM_PC_OR_RECEIPT');
  assert.equal(localJournalMismatch.calls.length,0);
  const pendingDelete=prepareDirty();
  pendingDelete.ctx._getPortfolioRemoteDirty().tradeV2DeleteIds=['tr_deleted'];
  assert.equal((await pendingDelete.ctx
    ._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({targetUrl:url})).code,
    'PENDING_TRADE_DELETE_INTENT');
  assert.equal(pendingDelete.calls.length,0);
  const local=setup();
  local.ctx.rawTrades=[{...tradeRows[0],qty:9},tradeRows[1]];
  assert.equal((await local.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'LOCAL_UNSENT_CHANGE_DIFFERS_FROM_FAILED_RECEIPT');
  assert.equal(local.calls.length,0);
  const noProof=setup();
  noProof.ctx._remoteReceiptState='CONFLICT';
  assert.equal((await noProof.ctx._reconcileFailedTradeV2ReceiptWithoutRemoteWrite({
    targetUrl:url})).code,'SERVER_RECEIPT_NOT_STABLE_FAILED');
  assert.equal(noProof.storage.has('pf_v6_failed_trade_v2_recovery_archive'),false);
  const eventSource=fs.readFileSync('src/web/app/event_delegation.js','utf8');
  const viewSource=fs.readFileSync('src/web/views/views_history.js','utf8');
  assert.match(eventSource,/portfolio-receipt-reconcile.*reconcileFailedTradeReceiptFromUI/);
  assert.match(viewSource,/PC·서버 자료 대조 후 안전 복원/);
  console.log(JSON.stringify({kind:'ISSUE734_PC_FAILED_V2_LOCAL_RECONCILIATION_PASS',
    successAfterTwoReadbacks:true,mismatchBlocked:true,dirtyBlocked:true,
    fullDirtyVerifiedAndArchived:true,interruptedCleanupResumed:true,
    archiveTamperingBlocksResume:true,readbackFailureCodesVerified:true,
    longerReadOnlyTimeoutVerified:true,holdingsAndFundMismatchBlocked:true,
    originalReceiptArchived:true,serverWrites:0,mobileWrites:0}));
}


// Regression: user mobile price update reported "보유 63건" even though
// trade-ledger replay had 61 positive account/holding groups including two
// direct funds. A dashboard count must not add those same funds again.
{
  const source = fs.readFileSync('src/web/features/settings/settings_fetch.js','utf8');
  const start = source.indexOf('function _pricePortfolioSummary() {');
  const end = source.indexOf('\n}',start);
  assert(start>=0&&end>start,'status summary function missing');
  const code=source.slice(start,end+2);
  const rows=[
    {name:'한화 LIFEPLUS TDF 2045'},
    {name:'KB 밸류포커스 (주식)'},
    ...Array.from({length:59},(_,i)=>({name:'주식 '+i}))
  ];
  const initial={rawTrades:Array.from({length:338},()=>({})),
    rawHoldings:rows,
    fundDirect:{
      '한화 LIFEPLUS TDF 2045':{cost:1,eval:2},
      'KB 밸류포커스 (주식)':{cost:1,eval:2}
    },
    window:{_gsheetMissingCodes:[]},_escapeHtml:x=>String(x)};
  const ctx=vm.createContext(initial);
  vm.runInContext(code,ctx);
  const html=ctx._pricePortfolioSummary();
  assert.match(html,/거래 338건/);
  assert.match(html,/보유 61건/,'already-held funds cannot be counted twice');
  assert.doesNotMatch(html,/보유 63건/);
  ctx.rawHoldings=[{name:'국내주식'}];
  assert.match(ctx._pricePortfolioSummary(),/보유 3건/,
    'legacy separate funds still count if they are not in rawHoldings');
  ctx.fundDirect={};
  assert.match(ctx._pricePortfolioSummary(),/보유 1건/);
  ctx.rawHoldings=[];
  assert.match(ctx._pricePortfolioSummary(),/보유 0건/);
  assert.equal(initial.rawTrades.length,338);
  assert.equal(rows.length,61,'do not change underlying positions');
  console.log(JSON.stringify({kind:'MOBILE_HOLDINGS_COUNT_NO_DOUBLE_FUNDS_PASS',
    rawHoldings:61,fundEntries:2,displayedCount:61,financeWrites:0}));
}
