import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const H=s=>createHash('sha256').update(s).digest('hex');
const read=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');
const fetchCode=read('../src/web/features/settings/settings_fetch.js'),netCode=read('../src/web/features/settings/settings_net.js'),webCode=read('../src/web/features/settings/operating_display734.js'),standalone=read('./snapshot-appdata/existing-app-display-standalone734.gs.txt');
const take=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)+start.length));
const today='2026-12-31',stored='2026-12-30',legacy='fixture-legacy',projection='fixture-projection';
const value={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',date:stored,generation:13,latest:{date:stored,count:1,cost:10,value:12,pnl:2},history:[{date:stored,count:1,cost:10,value:12,pnl:2}],positions:[[stored,'000001','Fixture',1,10,10,12,12,2,20,'NH_CLOSE']],accountRows:[{account:'Fixture',code:'000001',name:'Fixture',qty:1,cost:10,price:12,value:12,pnl:2}],trades:[],dividends:[]};
const hash=H(JSON.stringify(value));
const route=s=>s===legacy?projection:'';
test('managed route quick refresh and historical request cannot fall back to old restore or price Writer',async()=>{
 const code=take(fetchCode,'async function quickFetchByDate()','function getDateStr(daysAgo)');
 for(const date of [today,stored]){
  let projectionReads=0,legacyReads=0,restores=0,status='';const input={value:date},button={querySelector:()=>({}),setAttribute(){},removeAttribute(){}};
  const c=vm.createContext({_fullPortfolioUpdateInProgress:false,_manualPriceRefreshInFlight:false,$el:id=>id==='quickDateInput'?input:button,_resetParallelPriceStatus(){},getDateStr:()=>today,
   _operatingProjectionRoute734:route,GSHEET_API_URL:legacy,_refreshOperatingDisplay734:async()=>{projectionReads++;return date===stored},_operatingHistory734:()=>[{date:stored,evalAmt:12,costAmt:10,pnl:2}],
   _readPortfolioMaintenanceStatus:()=>{legacyReads++;throw Error('old')},loadSettings:()=>{restores++;throw Error('old')},fetchFromGsheet:()=>{legacyReads++;throw Error('old')},setStatusLabel:s=>status=s});
  vm.runInContext(code,c);await c.quickFetchByDate();
  assert.equal(projectionReads,1);assert.equal(restores+legacyReads,0);
  assert.match(status,date===today?/기존 금융 경로를 실행하지 않습니다/:/저장 평가 12원/);
  assert.equal(input.value,today);
 }
});
test('managed startup and polling never enter legacy code after failure, ordinary unrelated target preserved',async()=>{
 const c=vm.createContext({GSHEET_API_URL:legacy,_operatingProjectionRoute734:route,_fullPortfolioUpdateInProgress:false,_manualPriceRefreshInFlight:false,
  _refreshOperatingDisplay734:async()=>false,document:{hidden:false},setStatusLabel(){},$el:()=>{throw Error('legacy');}});
 vm.runInContext(take(fetchCode,'async function autoLoadPrices()','// 현재가 polling은'),c);
 vm.runInContext(take(fetchCode,'async function pollCurrentPrices()','async function refreshCurrentPricesOnly()'),c);
 assert.equal(await c.autoLoadPrices(),'FAILED');assert.equal(await c.pollCurrentPrices(),false);
});
test('managed network boundary blocks price and writes prior to learned fence; live quote goes only to fixed projection',async()=>{
 let calls=0;const c=vm.createContext({URLSearchParams,GSHEET_API_URL:legacy,_operatingProjectionRoute734:route,getGsheetAccessToken:()=> 'fixture-token-123456789',requestJsonWithPolicy:async()=>{calls++;return {status:'ok'}}});
 vm.runInContext(take(netCode,'const _issue734LegacyReadTargets_','function saveGsheetUrl'),c);
 vm.runInContext(take(webCode,'function _makeC3OperatingTransportFence734_','if(typeof requestGsheetFormJson'),c);
 c.testRoute=route;
 vm.runInContext("const fenced=_makeC3OperatingTransportFence734_({route:testRoute,current:()=>GSHEET_API_URL,token:getGsheetAccessToken,legacyRead:_issue734LegacyReadPolicy_,form:requestGsheetFormJson,action:requestGsheetActionJson,request:requestJsonWithPolicy});requestGsheetFormJson=fenced.form;requestGsheetActionJson=fenced.action",c);
 for(const [target,action,params] of [[legacy,'getPrices',{codes:'000001',persist:'0'}],[legacy,'getPrices',{codes:'000001',persist:'1'}],[legacy,'syncTrades',{}],[projection,'getPrices',{codes:'000001'}],[projection,'syncTrades',{}]]){
  assert.equal((await c.requestGsheetFormJson(action,params,{targetUrl:target})).errorCode,'LEGACY_READ_ONLY');
 }
 assert.equal(calls,0);
 assert.equal((await c.requestGsheetFormJson('getOperatingProjection734',{}, {targetUrl:projection})).status,'ok');
 assert.equal((await c.requestGsheetFormJson('getOperatingLiveQuotes734',{codes:'["000001"]',generation:13},{targetUrl:projection})).status,'ok');assert.equal(calls,2);
});
test('authenticated conditional server: 12 unchanged reads, one full copy, no repeated NH binding/capability',()=>{
 const w=vm.createContext({});vm.runInContext(standalone,w);
 let headers=0,chunks=0,binding=0,capability=0,provider=0,body=JSON.stringify(value),digest=H(body);
 const token='synthetic-token-0000000000',req={action:['getOperatingProjection734'],accessToken:[token]},io={hash:H,tokenHash:()=>H(token),readHeader:()=>{headers++;return ['PORTFOLIO734_DISPLAY_ONLY',13,digest,1,stored]},readChunks:()=>{chunks++;return ['v1:'+body]},
  bridgeVerified:()=>{binding++;return true},nhCapability:()=>{capability++;return true},readNh:()=>{provider++;throw Error('no call')}};
 const a=w._displayApiWithNhCandidate734_(req,io);assert.equal(a.status,'ok');assert.equal(a.projectionSha,digest);
 for(let i=0;i<11;i++){const b=w._displayApiWithNhCandidate734_({...req,knownSha:[digest]},io);assert.equal(b.notModified,true);assert.equal(b.projection,undefined);}
 assert.deepEqual({headers,chunks,binding,capability,provider},{headers:13,chunks:1,binding:1,capability:1,provider:0});
 const old=headers;assert.equal(w._displayApi734_({...req,accessToken:['wrong-token-000000000'],knownSha:[digest]},io).errorCode,'AUTH_REQUIRED');assert.equal(w._displayApi734_({...req,knownSha:['invalid']},io).errorCode,'AUTH_REQUIRED');assert.equal(headers,old);
 body=JSON.stringify({...value,dividends:[{code:'000001'}]});digest=H(body);const changed=w._displayApiWithNhCandidate734_({...req,knownSha:[a.projectionSha]},io);
 assert.equal(changed.status,'ok');assert.equal(changed.notModified,undefined);assert.equal(changed.projection.dividends.length,1);assert.equal(chunks,2);
});
test('actual PWA negotiates conditional capability, manual/full audit, wrong digest fails closed, no local fallback',async()=>{
 let now=Date.parse(today+'T10:00:00+09:00'),conn=1,requests=[],status='',wrong=false,full=0;const qi={value:today},button={dataset:{},querySelector:()=>null,setAttribute(){}};
 class Clock extends Date{static now(){return now;}}
 const c=vm.createContext({Date:Clock,GSHEET_API_URL:'',getGsheetConnectionGeneration:()=>conn,getGsheetAccessToken:()=> 'fixture-token-123456789',getDateStr:()=>today,$el:id=>id==='quickDateInput'?qi:null,
  refreshAll(){},setStatusLabel:s=>status=s,requestGsheetFormJson:async(_a,p)=>{requests.push(p);if(p.knownSha)return {status:'ok',notModified:true,projectionSha:wrong?'b'.repeat(64):hash,generation:13,date:stored,capabilities:{conditionalProjection:true}};full++;return {status:'ok',projection:value,projectionSha:hash,capabilities:{conditionalProjection:true,nhLiveRead:true}}}});
 vm.runInContext(webCode,c);vm.runInContext('GSHEET_API_URL=_OPERATING_PROJECTION_LEGACY734',c);
 assert.equal(c._operatingDisplayRows734().length,0);assert.equal(await c._refreshOperatingDisplay734(),true);
 for(let i=0;i<9;i++){now+=60000;assert.equal(await c._refreshOperatingDisplay734(),true);}
 assert.equal(full,1);assert.equal(requests.filter(p=>p.knownSha===hash).length,9);
 now+=60000;assert.equal(await c._refreshOperatingDisplay734(),true);assert.equal(full,2);
 assert.equal(await c._refreshOperatingDisplay734({manual:true}),true);assert.equal(full,3);
 wrong=true;now+=1000;assert.equal(await c._refreshOperatingDisplay734(),true);assert.match(status,/이전 확인값/);
 conn++;wrong=false;assert.equal(await c._refreshOperatingDisplay734(),true);assert.equal(full,4);
});

test('manual refresh coalesces in-flight conditional update then performs one full read',async()=>{
 let now=Date.parse(today+'T10:00:00+09:00'),release,full=0,conditional=0;
 class Clock extends Date{static now(){return now;}}
 const c=vm.createContext({Date:Clock,GSHEET_API_URL:'',getGsheetConnectionGeneration:()=>1,getGsheetAccessToken:()=> 'fixture-token-123456789',getDateStr:()=>today,$el:()=>null,refreshAll(){},setStatusLabel(){},
  requestGsheetFormJson:async(_a,p)=>{if(p.knownSha){conditional++;return new Promise(r=>release=()=>r({status:'ok',notModified:true,projectionSha:hash,generation:13,date:stored}));}full++;return {status:'ok',projection:value,projectionSha:hash,capabilities:{conditionalProjection:true}};}});
 vm.runInContext(webCode,c);vm.runInContext('GSHEET_API_URL=_OPERATING_PROJECTION_LEGACY734',c);
 assert.equal(await c._refreshOperatingDisplay734(),true);now+=60000;
 const auto=c._refreshOperatingDisplay734(),manual1=c._refreshOperatingDisplay734({manual:true}),manual2=c._refreshOperatingDisplay734({manual:true});
 assert.equal(conditional,1);assert.equal(full,1);release();assert.equal(await auto,true);assert.equal(await manual1,true);assert.equal(await manual2,true);assert.equal(full,2);
});
