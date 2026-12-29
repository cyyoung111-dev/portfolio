import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {buildConfirmedInstallation,confirmedModules} from './confirmed-installation-package.mjs';
const wrapper=readFileSync(new URL('./confirmed-installation-entry.gs.txt',import.meta.url),'utf8');
function fixture({bound=true,project='fixture'}={}){
 let opened=0,owner=0,trigger=[],triggerError=null,triggerResult;
 const cfg={projectId:'fixture'};
 const ctx=vm.createContext({
  HtmlService:{createHtmlOutput:s=>({addMetaTag(name,content){assert.equal(name,'viewport');assert.equal(content,'width=device-width, initial-scale=1');return this;},setTitle:()=>s})},
  ScriptApp:{getScriptId:()=>project},ContentService:{MimeType:{JSON:'JSON'},createTextOutput:s=>({setMimeType:()=>s})},
  _openConfirmedPortfolioGasRuntime_:()=>{opened++;return {}},
  _makeConfirmedOperatingEntry_:()=>({handleHttp:e=>({ok:true,result:e}),handleTrigger:(n,e)=>{trigger.push([n,e]);if(triggerError)throw triggerError;return triggerResult===undefined?n:triggerResult}}),
  _openConfirmedOwnerInstallationGas_:()=>{owner++;return {}}
 });
 if(bound)ctx._confirmedInstalledOwnerPorts_=()=>({cfg,operatingIo:{},ownerIo:{}});
 vm.runInContext(wrapper,ctx);
 return {ctx,opened:()=>opened,owner:()=>owner,trigger,setTriggerError:e=>{triggerError=e;},setTriggerResult:r=>{triggerResult=r;}};
}
test('GET is always no-write; missing or wrong project adapter fails closed',()=>{
 for(const opt of [{bound:false},{project:'wrong'}]){
  const f=fixture(opt);assert.equal(JSON.parse(f.ctx.doGet()).error,'POST_REQUIRED');
  assert.equal(JSON.parse(f.ctx.doPost({})).error,'CONFIRMED_ENTRY_UNVERIFIED');
  assert.throws(()=>f.ctx.runPendingTradeSnapshotRebuild({}),/INSTALLATION_UNBOUND/);
  assert.equal(f.opened(),0);assert.equal(f.owner(),0);
 }
});
test('all ten handlers forward exact name and event; only private owner path opens owner authority',()=>{
 const f=fixture(),names=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010','runDeferredFundAfterPortfolioCloseFailure','runPortfolioCloseWatchdog2030','handleSnapshotIntegritySheetEdit','handleSnapshotIntegritySheetChange'];
 const e={triggerUid:'fixture'};
 for(const n of names)assert.equal(f.ctx[n](e),n);
 assert.deepEqual(f.trigger.map(([n,event])=>[n,event.triggerUid]),names.map(n=>[n,'fixture']));
 assert.equal(JSON.parse(f.ctx.doPost(e)).ok,true);assert.equal(f.owner(),0);
 f.ctx._confirmedInstalledOwnerSeed_();assert.equal(f.owner(),1);
});
test('package requires explicit owner adapter and produces deterministic exact code/manifest fingerprint, without install',()=>{
 assert.throws(()=>buildConfirmedInstallation(),/OWNER_ADAPTER_REQUIRED/);
 assert.throws(()=>buildConfirmedInstallation({ownerAdapterSource:'function unrelated(){}'}),/OWNER_FACTORY_REQUIRED/);
 const adapter='function _confirmedInstalledOwnerPorts_(){throw Error("UNBOUND_FIXTURE");}';
 const a=buildConfirmedInstallation({ownerAdapterSource:adapter}),b=buildConfirmedInstallation({ownerAdapterSource:adapter+'\n'});
 assert.equal(confirmedModules.length,18);assert.equal(a.inventory.length,19);assert.ok(confirmedModules.includes('confirmed-owner-seibro-dividend734'));
 assert.equal(a.packageSha,buildConfirmedInstallation({ownerAdapterSource:adapter}).packageSha);
 assert.notEqual(a.packageSha,b.packageSha);
 assert.equal(a.installed,false);assert.equal(a.authorized,false);assert.equal(a.productionWrites,0);
 const m=JSON.parse(a.files[1].source);assert.equal(m.webapp.access,'MYSELF');
 assert.equal(m.oauthScopes.some(x=>x.includes('spreadsheets')),false);
 assert.equal(m.oauthScopes.includes('https://www.googleapis.com/auth/drive.file'),false);
 const optional=buildConfirmedInstallation({ownerAdapterSource:adapter,approvedPrivateDriveFileBackup:true});
 assert.equal(JSON.parse(optional.files[1].source).oauthScopes.includes('https://www.googleapis.com/auth/drive.file'),true);
 assert.equal(optional.authorized,false);
});

test('explicit owner UI shell does not open runtime; RPC uses same JSON parser and fails closed',()=>{
 const f=fixture(),page=f.ctx.doGet({queryString:'view=portfolio',parameters:{view:['portfolio']}});
 assert.match(page,/내 자산 포트폴리오/);assert.match(page,/id="portfolioCards"/);assert.match(page,/id="portfolioAccount"/);assert.equal(f.opened(),0);
 assert.equal(JSON.parse(f.ctx.doGet({queryString:'view=portfolio&other=1',parameters:{view:['portfolio'],other:['1']}})).error,'POST_REQUIRED');
 const body=JSON.stringify({action:'readSourcePage'});
 const result=f.ctx.confirmedDeviceCommand(body);
 assert.equal(result.ok,true);assert.equal(result.result.postData.contents,body);assert.equal(result.result.postData.type,'application/json');
 assert.equal(f.ctx.confirmedDeviceCommand('x'.repeat(4097)).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 assert.equal(fixture({bound:false}).ctx.confirmedDeviceCommand(body).error,'CONFIRMED_ENTRY_UNVERIFIED');
 assert.equal(f.owner(),0);
});
test('client code parses and immutable mutation request retains exact checkpoint, row and key',()=>{
 const f=fixture(),html=f.ctx._confirmedDeviceHtml_(),client=html.split('<script>')[1].split('</script>')[0];
 new vm.Script(client);
 const core=client.slice(0,client.indexOf('let auth=null'))+'\n({canonicalRow,mutationCommand})';
 const p=vm.runInNewContext(core,{}),row=['2026-12-10','buy','','Domestic','005930','2','100','주식','','0','','','','fixture-trade'];
 const canonical=p.canonicalRow('ledger',row);assert.equal(canonical[5],2);assert.equal(canonical[4],'005930');
 assert.equal(canonical[11],'');assert.throws(()=>p.canonicalRow('ledger',row.map((v,i)=>i===5?'bad':v)),/INVALID_NUMBER/);
 const checkpoint=['epoch',1,'hash',1,'manifest'],req=p.mutationCommand({epoch:'epoch',credential:'fixture'},'ledger',checkpoint,'2026-12-10',canonical,null,'event-id');
 checkpoint[1]=2;canonical[5]=99;assert.equal(req.checkpoint[1],1);assert.equal(req.row[5],2);assert.equal(req.eventId,'event-id');
 assert.doesNotMatch(client,/localStorage|sessionStorage|fetch\s*\(/);
});

test('uncertain device response retains the original event even if next request is paused',async()=>{
 const html=fixture().ctx._confirmedDeviceHtml_(),client=html.split('<script>')[1].split('</script>')[0];
 const start=client.indexOf('async function transmit()'),end=client.indexOf("$('googleConnect').onclick",start);
 assert.ok(start>=0&&end>start,'transmit fragment boundary');
 const fragment=client.slice(start,end);
 let attempts=0,cleared=0;
 const ctx={pending:{eventId:'fixture-event'},pendingUncertain:false,busy:false,
  rpc:async()=>{if(++attempts===1)throw Error('lost');return {ok:false,error:'CONFIRMED_ENTRY_SAVES_PAUSED'};},
  message(){},controls(){},clearList(){cleared++;}};
 const run=vm.runInNewContext(fragment+'\n(async()=>{await transmit();await transmit();return {pending,pendingUncertain,busy};})',ctx);
 const state=await run();assert.equal(state.pending.eventId,'fixture-event');assert.equal(state.pendingUncertain,true);
 assert.equal(cleared,0);assert.equal(attempts,2);
});

test('prepared view does not dispatch operating runtime',()=>{
 const f=fixture(),page=f.ctx.doGet({queryString:'view=prepared',parameters:{view:['prepared']}});
 assert.match(page,/읽기 전용/);assert.match(page,/운영 미전환/);assert.equal(f.opened(),0);
 new vm.Script(page.split('<script>')[1].split('</script>')[0]);
 assert.equal(JSON.parse(f.ctx.doGet({queryString:'view=prepared&extra=1',parameters:{view:['prepared'],extra:['1']}})).error,'POST_REQUIRED');
 assert.equal(f.ctx.confirmedPreparedPreview('{}').ok,false);assert.equal(f.opened(),0);
});

test('owner session health does not expand default scope and dedicated shell is read only',()=>{
 const adapter='function _confirmedInstalledOwnerPorts_(){throw Error("UNBOUND_FIXTURE");}';
 const build=opts=>JSON.parse(buildConfirmedInstallation({ownerAdapterSource:adapter,...opts}).files[1].source);
 assert.equal(build({}).oauthScopes.includes('https://www.googleapis.com/auth/userinfo.email'),false);
 assert.equal(build({approvedOwnerSessionHealth:true}).oauthScopes.includes('https://www.googleapis.com/auth/userinfo.email'),true);
 const f=fixture(),page=f.ctx.doGet({queryString:'view=connect',parameters:{view:['connect']}});
 assert.match(page,/기기 연결 확인/);assert.equal(f.opened(),0);
 new vm.Script(page.split('<script>')[1].split('</script>')[0]);
 assert.doesNotMatch(page,/localStorage|sessionStorage/);
 assert.equal(f.ctx.confirmedOwnerStagedHealth734('{}').ok,false);
});
test('owner-only one-use challenge binds device, control and session; no operational action',()=>{
 const f=fixture(),run=f.ctx._confirmedOwnerStagedHealth734_,cache=new Map();
 let active='owner@example.invalid',effective=active,session='session-1',now=1000,mode='STAGED',writesOpen=false,controlSha='a'.repeat(64),reads=0,nonce=0;
 const p={cfg:{epoch:'test-epoch',release:'test-release'},operatingIo:{withExecutionLease:fn=>fn(),
  readControl:()=>({mode,writesOpen,epoch:'test-epoch',release:'test-release',legacyWriteDisabled:true,exclusionScope:'DESTINATION_AUTHORITY',activeDestinationLegacyWriters:0}),
  hash:x=>createHash('sha256').update(x).digest('hex'),now:()=>now,readOwnerCredential:()=>'test-private-only'}};
 const ports={activeEmail:()=>active,effectiveEmail:()=>effective,userKey:()=>session,controlRef:()=>({sha:controlSha}),
  nonce:()=>String(++nonce).padStart(32,'0'),cachePut:(k,v)=>cache.set(k,v),cacheGet:k=>cache.get(k)??null,cacheRemove:k=>cache.delete(k),
  runtime:()=>({readForDevice(auth){reads++;assert.equal(auth.credential,'test-private-only');return {lastCommitInputMatchesCurrent:true,currentInput:{manifestSha:'b'.repeat(64),sourceGeneration:1},rows:[['private']]};}})};
 const challenge=()=>run(p,ports,{action:'challenge',device:'PC'}).challenge;
 const verify=(c,device='PC')=>run(p,ports,{action:'verify',device,challenge:c});
 const deny=fn=>assert.throws(fn,/OWNER_STAGED_HEALTH_UNAVAILABLE/);
 let c=challenge();deny(()=>verify(c,'ANDROID'));const v=verify(c);
 assert.equal(v.mode,'STAGED');assert.equal(v.sourceGeneration,1);assert.equal(v.writesOpen,false);assert.equal(reads,1);
 assert.equal('rows' in v,false);assert.equal('credential' in v,false);deny(()=>verify(c));
 active='';deny(challenge);active='other@example.invalid';deny(challenge);active=effective;
 c=challenge();now+=91000;deny(()=>verify(c));c=challenge();session='session-2';deny(()=>verify(c));session='session-1';
 c=challenge();controlSha='c'.repeat(64);deny(()=>verify(c));mode='CONFIRMED';deny(challenge);mode='STAGED';writesOpen=true;deny(challenge);
 deny(()=>run(p,ports,{action:'mutateSource',device:'PC'}));assert.equal(reads,1);
});

test('dashboard sums only stored snapshot rows by date; missing dividend/FX attribution never become zero',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-operating-entry.gs.txt',import.meta.url),'utf8'),ctx);
 const row=(d,c,cost,value)=>[d,c,c,1,cost,cost,value,value,value-cost,0,'KRX',''];
 const rows=[row('2026-12-10','A',100,130),row('2026-12-09','A',100,110),row('2026-12-10','B',100,80)];
 const v={checkpoint:['e',1,'s',2,'m'],lastCommitInputMatchesCurrent:false,rows};
 const d=ctx._confirmedDashboardView_(v);
 assert.equal(d.latest.date,'2026-12-10');assert.equal(d.latest.cost,200);assert.equal(d.latest.value,210);
 assert.equal(d.latest.pnl,10);assert.equal(d.positions.length,2);assert.equal(d.history.length,2);
 assert.equal(d.history[0].pnl,10);assert.equal(d.dividendAvailable,false);assert.equal(d.fxAttributionAvailable,false);
 assert.equal(d.lastCommitInputMatchesCurrent,false);assert.equal(d.scope,'STORED_SNAPSHOT_ONLY');
 assert.throws(()=>ctx._confirmedDashboardView_({...v,rows:[...rows,rows[0]]}),/DASHBOARD_INVALID/);
 const broken=rows[0].slice();broken[8]=999;
 assert.throws(()=>ctx._confirmedDashboardView_({...v,rows:[broken]}),/DASHBOARD_INVALID/);
 assert.equal(ctx._confirmedDashboardView_({...v,rows:[]}).latest,null);
 const shuffled=[rows.at(-1),...rows.slice(0,-1)];
 const latest=ctx._confirmedDashboardView_({...v,rows:shuffled});
 assert.deepEqual(JSON.parse(JSON.stringify(latest.positions)),shuffled.filter(r=>r[0]===latest.latest.date));
 const runtime=readFileSync(new URL('./confirmed-portfolio-runtime.gs.txt',import.meta.url),'utf8');
 const reduced=vm.runInNewContext(runtime+'\n_confirmedLatestStoredRows734_',{})(shuffled);
 assert.deepEqual(JSON.parse(JSON.stringify(reduced)),{date:latest.latest.date,rows:shuffled.filter(r=>r[0]===latest.latest.date)});
 
});
test('dashboard uses same authenticated RPC and presents unknown dividend/FX explicitly',()=>{
 const f=fixture(),html=f.ctx._confirmedDeviceHtml_();
 const client=html.split('<script>')[1].split('</script>')[0];
 new vm.Script(client);
 assert.match(client,/action:'readDashboard',\.\.\.auth/);
 assert.match(html,/원천 미연결/);
 assert.match(client,/lastCommitInputMatchesCurrent/);
 assert.match(client,/action:'readAttributionHistory'/);
 assert.match(client,/미확인 구간 연결하지 않음/);
 assert.doesNotMatch(client,/localStorage|sessionStorage|fetch\s*\(/);
});

test('keyless production UI selects separate RPC and preserves mutation identity',()=>{
 const f=fixture(),html=f.ctx._confirmedDeviceHtml_(),client=html.split('<script>')[1].split('</script>')[0];
 new vm.Script(client);assert.match(html,/Google 계정으로 연결/);assert.match(client,/confirmedOwnerOperatingCommand734/);
 const p=vm.runInNewContext(client.slice(0,client.indexOf('let auth=null'))+'\n({mutationCommand})',{});
 const req=p.mutationCommand({ownerSession:true},'ledger',['e',1,'s',1,'m'],'2026-12-10',['row'],null,'event');
 assert.equal(req.ownerSession,true);assert.equal(req.eventId,'event');assert.equal('credential' in req,false);assert.equal('epoch' in req,false);
 assert.doesNotMatch(client,/localStorage|sessionStorage/);
});
test('private production identity requires exact approved owner and active/effective account match',()=>{
 const f=fixture(),hash=x=>createHash('sha256').update(x).digest('hex');
 let active='owner@example.invalid',effective=active,key='session',expected=hash(active);
 const p={cfg:{epoch:'test'},operatingIo:{hash}};
 const ports={activeEmail:()=>active,effectiveEmail:()=>effective,userKey:()=>key,binding:()=>expected};
 const check=()=>f.ctx._confirmedOwnerOperatingIdentity734_(p,ports);
 assert.equal(check(),true);expected=null;assert.equal(check(),false);expected=hash(active);
 active='other@example.invalid';effective=active;assert.equal(check(),false);
 active='owner@example.invalid';assert.equal(check(),false);effective=active;key='';assert.equal(check(),false);
 assert.equal(f.ctx.confirmedOwnerOperatingCommand734('{}').ok,false);
});
test('owner production dispatch keeps existing control, exact action, auth and write gates',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-operating-entry.gs.txt',import.meta.url),'utf8'),ctx);
 const cfg={epoch:'e',release:'a'.repeat(64),identity:'owner',triggers:{}};
 let mode='CONFIRMED',open=true,allow=true,excluded=true,reads=0,writes=0,credentialReads=0,leased=false;
 const source={sourceGeneration:1,manifestSha:'b'.repeat(64)};
 const view={rows:[],checkpoint:['e',1,'s',1,'m'],currentInput:source,lastCommitInputMatchesCurrent:true};
 const runtime={readForDevice(a){assert.equal(a.credential,'server-only');return view;},
  readSourcePage(a){assert.equal(a.credential,'server-only');assert.equal(a.epoch,'e');reads++;return {rows:[]};},
  mutateForDevice(a){assert.equal(a.credential,'server-only');writes++;return {receipt:{eventId:a.eventId}};},runForDevice(){},runForHandler(){}};
 const io={withExecutionLease:fn=>{leased=true;try{return fn();}finally{leased=false;}},
  readControl:()=>({mode,epoch:cfg.epoch,release:cfg.release,writesOpen:open,legacyWriteDisabled:excluded,activeLegacyWriters:0}),
  readOwnerCredential:()=>{assert.equal(leased,true);credentialReads++;return 'server-only';},resolveTarget(){},listOwnerTriggers(){},now(){},hash(){},runNonce(){},handleObservation(){}};
 const e=ctx._makeConfirmedOperatingEntry_(runtime,cfg,io);
 const send=(command,session=true)=>e.handleHttp({postData:{type:'application/json',contents:JSON.stringify(command)}},session?()=>{assert.equal(leased,true);return allow;}:undefined);
 const read={action:'readSourcePage',checkpoint:null,kind:'ledger',limit:20,offset:0};
 const mutation={action:'mutateSource',checkpoint:view.checkpoint,date:'2026-12-10',eventId:'id',expectedRowSha:null,kind:'ledger',row:[]};
 assert.equal(send(read).ok,true);assert.equal(send({action:'readDashboard'}).result.scope,'STORED_SNAPSHOT_ONLY');
 assert.equal(send({action:'readDividendHistory'}).result.available,false);
 assert.equal(send({action:'readDividendHistory',epoch:'e',credential:'server-only'},false).error,'CONFIRMED_ENTRY_OWNER_SESSION_DENIED');
 assert.equal(send(mutation).result.receipt.eventId,'id');assert.equal(writes,1);
 allow=false;assert.equal(send(read).error,'CONFIRMED_ENTRY_OWNER_SESSION_DENIED');allow=true;
 mode='STAGED';assert.equal(send(read).error,'CONFIRMED_ENTRY_ROUTE_UNAVAILABLE');mode='CONFIRMED';
 open=false;assert.equal(send(mutation).error,'CONFIRMED_ENTRY_SAVES_PAUSED');open=true;
 excluded=false;assert.equal(send(mutation).error,'CONFIRMED_ENTRY_SAVES_PAUSED');excluded=true;
 assert.equal(send({...read,credential:'injected'}).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 assert.equal(send({action:'read'}).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 assert.equal(send(read,false).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 assert.equal(reads,1);assert.equal(writes,1);assert.ok(credentialReads>=3);
});

test('scheduled source collection survives only the explicit not-ready calculation rejection',()=>{
 const f=fixture(),e={triggerUid:'fixture'},seen=[];
 f.ctx._ownerRunScheduledMarketSourceGas734_=(n,event)=>{seen.push([n,event.triggerUid]);return {outcome:'SOURCE_COLLECTION_CHECKED'};};
 const name='runDailyPortfolioClose1900';
 assert.equal(f.ctx[name](e).marketSource.outcome,'SOURCE_COLLECTION_CHECKED');
 const notReady=new Error('CONFIRMED_ENTRY_SOURCE_NOT_READY');
 f.setTriggerError(notReady);
 for(const n of [name,'runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210']){
  assert.throws(()=>f.ctx[n](e),err=>err===notReady);
 }
 assert.equal(seen.length,4);
 assert.throws(()=>f.ctx.runPendingTradeSnapshotRebuild(e),err=>err===notReady);
 assert.equal(seen.length,4);
 for(const message of ['CONFIRMED_ENTRY_SAVES_PAUSED','CONFIRMED_ENTRY_PUBLICATION_PENDING','UNVERIFIED_WRITE']){
  const err=new Error(message);f.setTriggerError(err);
  assert.throws(()=>f.ctx[name](e),x=>x===err);
 }
 assert.equal(seen.length,4);
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{throw Error('provider failure');};
 f.setTriggerError(notReady);assert.throws(()=>f.ctx[name](e),err=>err===notReady);
 f.setTriggerError(null);assert.equal(f.ctx[name](e).marketSource.outcome,'SOURCE_COLLECTION_UNVERIFIED');
});

test('installed owner missing current-source target permits source collection but invalid review does not',()=>{
 const f=fixture(),e={triggerUid:'fixture'},name='runPortfolioMorningKrxBackfill0845';let collected=0;
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{collected++;return {outcome:'SOURCE_COLLECTION_CHECKED'};};
 for(const message of ['CONFIRMED_PORT_READINESS_NO_TARGET','CONFIRMED_PORT_READINESS','CONFIRMED_PORT_RECEIPT_READBACK']){
  const err=new Error(message);f.setTriggerError(err);assert.throws(()=>f.ctx[name](e),x=>x===err);
 }
 assert.equal(collected,1);
});

test('dashboard uses one verified capture, keeps stored rows on valuation drift, and still checks credentials',()=>{
 const date='2026-12-14',src={sourceGeneration:5,manifestSha:'b'.repeat(64)},
  row=[date,'005930','Fixture',1,100,100,120,120,20,0.2,'KRX',''];
 const head={source:src,snapshotSource:src,rows:[row]};
 const inputs=['ledger','nav','fundUnits','closingPrices','fx','referenceData'];
 let captures=0,calculates=0,auth=true,exact=true;
 const ctx=vm.createContext({CONFIRMED_INPUT_NAMES_:inputs,_confirmedInputCanonical_:JSON.stringify,
  _confirmedJobCheckpoint_:()=>['e',1,'s',5,'m'],
  _makeConfirmedInputAuthority_:()=>({io:{}}),_makeConfirmedCalculationCoordinator_:()=>({}),
  _makeConfirmedFinancialCalculator_:()=>()=>{calculates++;return {confirmed:true,rows:exact?[row]:[],attribution:{date,complete:true}};},
  _makeConfirmedInputSnapshotWriter_:()=>({
   dispatch(){throw Error('DASHBOARD_DOUBLE_READ');},
   capture(){throw Error('DASHBOARD_WRONG_CAPTURE');},
   captureDashboard(req){if(req.credential!=='key'||!auth)throw Error('INDEPENDENT_WRITER_AUTH_DENIED');captures++;
    return {head,manifest:{},bundle:{calculationVersion:'v',inputs:Object.fromEntries(inputs.map(k=>[k,{data:[]}]))}};}
  })});
 vm.runInContext(['confirmed-portfolio-runtime','confirmed-operating-entry'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
 const cfg={epoch:'e',release:'a'.repeat(64),identity:'owner',triggers:{}},runtime=ctx._makeConfirmedPortfolioRuntime_({},cfg);
 const e=ctx._makeConfirmedOperatingEntry_(runtime,cfg,{withExecutionLease:f=>f(),readControl:()=>({
  epoch:'e',release:cfg.release,mode:'CONFIRMED',writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0
 }),readOwnerCredential(){return 'key';},resolveTarget(){},listOwnerTriggers(){},now(){},hash(){},runNonce(){},handleObservation(){}});
 const run=()=>e.handleHttp({postData:{type:'application/json',contents:JSON.stringify({action:'readDashboard',epoch:'e',credential:'key'})}});
 const first=run();assert.equal(first.result.latest.date,date);assert.equal(first.result.fxAttributionAvailable,true);
 assert.equal(captures,1);assert.equal(calculates,1);
 exact=false;const drift=run();assert.equal(drift.result.latest.date,date);assert.equal(drift.result.fxAttributionAvailable,false);
 head.snapshotSource={...src,sourceGeneration:4};const stale=run();
 assert.equal(stale.result.latest.date,date);assert.equal(stale.result.fxAttributionAvailable,false);
 assert.equal(captures,3);assert.equal(calculates,2);
 auth=false;assert.equal(run().error,'INDEPENDENT_WRITER_AUTH_DENIED');assert.equal(captures,3);
});

test('mobile stored evaluation labels distinguish connection, loading and valuation dates; stale attribution is not rendered',()=>{
 const html=fixture().ctx._confirmedDeviceHtml_(),client=html.split('<script>')[1].split('</script>')[0];
 new vm.Script(client);
 assert.doesNotMatch(html,/운영 전환 이후 조회 가능합니다/);
 assert.match(html,/연결한 후 평가내역을 조회하십시오/);
 assert.match(client,/운영 전환 중 · 평가 조회 보류/);
 assert.match(client,/저장된 평가내역 조회 중/);
 assert.match(client,/최근 저장 평가일/);
 assert.match(client,/실시간 시세 아님/);
 const start=client.indexOf('function dashboardAttributionForDate('),end=client.indexOf('function showDashboard(',start);
 assert.ok(start>=0&&end>start);
 const select=vm.runInNewContext(client.slice(start,end)+'\ndashboardAttributionForDate',{});
 const current={date:'2026-12-11',positions:[{code:'A',pricePnl:1}]};
 assert.equal(select({fxAttribution:current},'2026-12-11'),current);
 assert.equal(select({fxAttribution:current},'2026-12-10'),null);
 assert.equal(select({},'2026-12-11'),null);
 assert.match(client,/const attribution=dashboardAttributionForDate\(d,n.date\)/);
 assert.match(client,/if\(!byCode.has\(p.code\)\)byCode.set\(p.code,p\)/);
});

test('dashboard failure diagnostics are fixed-stage, preserve response and never expose raw errors',()=>{
 const logs=[],secret='synthetic-secret-not-for-logs';
 const ctx=vm.createContext({console:{warn:s=>logs.push(s)},_confirmedInputCanonical_:JSON.stringify});
 vm.runInContext(readFileSync(new URL('./confirmed-operating-entry.gs.txt',import.meta.url),'utf8'),ctx);
 const cfg={epoch:'e',release:'a'.repeat(64),identity:'owner',triggers:{}};
 let fail='LEASE';
 const runtime={readForDevice(){throw Error(secret);},runForDevice(){},runForHandler(){},
  readDashboardForDevice(){if(fail==='CAPTURE')throw Error(secret);return {view:{rows:null},attribution:null};}};
 const entry=ctx._makeConfirmedOperatingEntry_(runtime,cfg,{
  withExecutionLease(fn){if(fail==='LEASE')throw Error(secret);return fn();},
  readControl(){if(fail==='CONTROL')throw Error(secret);return {mode:'CONFIRMED',epoch:'e',release:cfg.release};},
  readOwnerCredential(){return 'key';},resolveTarget(){},listOwnerTriggers(){},now(){},hash(){},runNonce(){},handleObservation(){}
 });
 const run=action=>entry.handleHttp({postData:{type:'application/json',contents:JSON.stringify({action,epoch:'e',credential:'key'})}});
 for(const phase of ['LEASE','CONTROL','CAPTURE']){
  fail=phase;assert.equal(run('readDashboard').error,'CONFIRMED_ENTRY_UNVERIFIED');
 }
 assert.deepEqual(logs,['CONFIRMED_DASHBOARD_UNVERIFIED:LEASE','CONFIRMED_DASHBOARD_UNVERIFIED:CONTROL','CONFIRMED_DASHBOARD_UNVERIFIED:CAPTURE']);
 fail='LEASE';assert.equal(run('read').error,'CONFIRMED_ENTRY_UNVERIFIED');assert.equal(logs.length,3);
 assert.ok(logs.every(s=>!s.includes(secret)));
 ctx.console.warn=()=>{throw Error('logging failed')};
 assert.equal(run('readDashboard').error,'CONFIRMED_ENTRY_UNVERIFIED');
});

test('existing owner clock selects pilot or rolling domestic consumer once, without retry or new trigger',()=>{
 const f=fixture(),e={triggerUid:'fixture'},calls=[];
 let now=Date.parse('2026-12-18T19:00:00+09:00'),fail=false;
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx._ownerRunScheduledMarketSourceGas734_=(n,event)=>{assert.equal(event.triggerUid,e.triggerUid);calls.push('collect:'+n);return {outcome:'SOURCE_COLLECTION_CHECKED'};};
 f.ctx._ownerPublishDec18MarketGas734_=(n,c)=>{assert.equal(c.outcome,'SOURCE_COLLECTION_CHECKED');calls.push('pilot:'+n);return {outcome:'PILOT_PERSISTED'};};
 f.ctx._ownerPublishRollingMarketGas734_=(n,c)=>{assert.equal(c.outcome,'SOURCE_COLLECTION_CHECKED');calls.push('rolling:'+n);if(fail)throw Error('uncertain');return {outcome:'ROLLING_PERSISTED',calculationRequired:true};};
 const close='runDailyPortfolioClose1900',nav='runPortfolioMorningKrxBackfill0845',fx='runPortfolioCloseBackfill2210';
 assert.equal(f.ctx[close](e).marketSource.pilotPublication.outcome,'PILOT_PERSISTED');
 now=Date.parse('2026-12-21T08:45:00+09:00');
 assert.equal(f.ctx[nav](e).marketSource.rollingPublication.outcome,'ROLLING_PERSISTED');
 assert.equal(f.ctx[fx](e).marketSource.rollingPublication,undefined);
 fail=true;
 assert.equal(f.ctx[close](e).marketSource.rollingPublication.outcome,'ROLLING_PUBLICATION_HELD_OR_UNCERTAIN');
 assert.deepEqual(calls,['collect:'+close,'pilot:'+close,'collect:'+nav,'rolling:'+nav,'collect:'+fx,'collect:'+close,'rolling:'+close]);
 f.ctx._ownerPublishRollingMarketGas734_=undefined;
 assert.equal(f.ctx[close](e).marketSource.rollingPublication.outcome,'ROLLING_CONSUMER_UNBOUND');
 // Explicit not-ready calculation rejection may still collect, but it
 // cannot become a successful evaluation receipt.
 const err=Error('CONFIRMED_ENTRY_SOURCE_NOT_READY');f.setTriggerError(err);
 assert.throws(()=>f.ctx[nav](e),x=>x===err);
});

test('existing registered trigger maintains rolling plan before collection and observes completed impact without rerunning',()=>{
 const f=fixture(),e={triggerUid:'fixture'},calls=[];
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-21T08:45:00+09:00');}};
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=(n,event)=>{calls.push('maintain:'+n);assert.equal(event.triggerUid,e.triggerUid);return {outcome:'SELECTED_READBACK'};};
 f.ctx._ownerRunScheduledMarketSourceGas734_=n=>{calls.push('collect:'+n);return {outcome:'SOURCE_COLLECTION_CHECKED'};};
 const nav='runPortfolioMorningKrxBackfill0845';
 assert.equal(f.ctx[nav](e).rollingPlanMaintenance.outcome,'SELECTED_READBACK');
 assert.deepEqual(calls,['maintain:'+nav,'collect:'+nav]);
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>{throw Error('uncertain');};
 assert.equal(f.ctx[nav](e).marketSource.outcome,'ROLLING_TRANSITION_UNCERTAIN');
 assert.equal(calls.length,2);
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=undefined;
 f.ctx._confirmedInstalledEntry_=()=>({handleTrigger:()=>({publicationImpact:{completed:true,publicationSha:'x'}})});
 f.ctx._ownerConfirmRollingImpactGas734_=(n,event,r)=>{assert.equal(r.publicationImpact.publicationSha,'x');calls.push('readback');return {outcome:'ROLLING_IMPACT_VERIFIED_READBACK'};};
 assert.equal(f.ctx.runPendingTradeSnapshotRebuild(e).rollingImpactReadback.outcome,'ROLLING_IMPACT_VERIFIED_READBACK');
 assert.equal(calls.at(-1),'readback');
});

test('unverified NAV calendar remains explicitly held without invoking publication',()=>{
 const f=fixture(),e={triggerUid:'fixture'};
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-21T08:45:00+09:00');}};
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>({outcome:'NAV_CALENDAR_UNVERIFIED',jobs:[]});
 f.ctx._ownerPublishRollingMarketGas734_=()=>{throw Error('MUST_NOT_PUBLISH');};
 assert.equal(f.ctx.runPortfolioMorningKrxBackfill0845(e).marketSource.outcome,'NAV_CALENDAR_UNVERIFIED');
 assert.equal(f.ctx.runPortfolioMorningKrxBackfill0845(e).marketSource.rollingPublication,undefined);
});

test('history reason summary accumulates loaded dates, distinguishes all unknowns and never renders raw reason strings',()=>{
 const client=fixture().ctx._confirmedDeviceHtml_().split('<script>')[1].split('</script>')[0];
 new vm.Script(client);
 const a=client.indexOf('function attributionReasonSummary('),b=client.indexOf('function drawAttributionHistory(',a);
 assert.ok(a>=0&&b>a);
 const summarize=vm.runInNewContext(client.slice(a,b)+'\nattributionReasonSummary',{});
 const rows=[
  {date:'2026-12-12',status:'STORED_ROWS_NOT_REPRODUCED',reason:'PRICE_UNVERIFIED'},
  {date:'2026-12-09',status:'STORED_ROWS_NOT_REPRODUCED',reason:'PRICE_UNVERIFIED'},
  {date:'2026-12-10',status:'ACQUISITION_BASIS_UNVERIFIED',reason:'ACQUISITION_BASIS_UNVERIFIED'},
  {date:'2026-12-08',status:'STORED_ROWS_NOT_REPRODUCED',reason:'PRIVATE_RAW_ERROR'},
  {date:'2026-12-07',status:'STORED_ROWS_NOT_REPRODUCED'},
  {date:'2026-12-06',status:'REPRODUCED_CURRENT_INPUT',reason:'VERIFIED'}
 ];
 const summary=JSON.parse(JSON.stringify(summarize(rows)));
 assert.deepEqual(summary.map(r=>r.count),[2,1,2]);
 assert.deepEqual(summary[0].dates,['2026-12-09','2026-12-12']);
 assert.equal(summary.reduce((n,r)=>n+r.count,0),5);
 assert.doesNotMatch(JSON.stringify(summary),/PRIVATE_RAW_ERROR/);
 assert.match(client,/const reasons=attributionReasonSummary\(rows\)/);
 assert.match(client,/summary.textContent='미확인 원인 '/);
 assert.match(client,/if\(!good.length\)return/);
});

test('historical field summary counts dates and mismatching rows without double counting unrelated fields',()=>{
 const client=fixture().ctx._confirmedDeviceHtml_().split('<script>')[1].split('</script>')[0];new vm.Script(client);
 const a=client.indexOf('function attributionFieldSummary('),b=client.indexOf('function drawAttributionHistory(',a);assert.ok(a>=0&&b>a);
 const summarize=vm.runInNewContext(client.slice(a,b)+'\nattributionFieldSummary',{});
 const rows=[{date:'2026-12-06',reason:'STORED_FINANCIAL_FIELDS_MISMATCH',fieldCounts:{0:1,2:3,4:2}},{date:'2026-12-05',reason:'STORED_FINANCIAL_FIELDS_MISMATCH',fieldCounts:{2:2,5:1}},{date:'2026-12-04',reason:'VERIFIED',fieldCounts:{2:99}}];
 const result=JSON.parse(JSON.stringify(summarize(rows)));assert.deepEqual(result.map(r=>[r.label,r.count,r.rows]),[['수량',1,1],['취득원가',2,5],['평가금액',1,2],['평가손익',1,1]]);assert.deepEqual(result[1].dates,['2026-12-05','2026-12-06']);
 assert.match(client,/최근 페이지 RPC/);assert.match(client,/drawAttributionHistory\(d.total,timing\)/);
});

test('exact owner read routes perform one control check per execution lease while writes and health keep their gates',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-operating-entry.gs.txt',import.meta.url),'utf8'),ctx);
 const cfg={epoch:'e',release:'a'.repeat(64),identity:'owner',triggers:{}};
 let leased=false,controlReads=0,credentialReads=0,reads=0,writes=0,combinedReads=0,allowed=true,mode='CONFIRMED',open=true,excluded=true;
 const view={rows:[],checkpoint:['e',1,'s',1,'m'],currentInput:{sourceGeneration:1,manifestSha:'b'.repeat(64)},lastCommitInputMatchesCurrent:true};
 const checkAuth=req=>{assert.equal(leased,true);assert.equal(req.epoch,cfg.epoch);assert.equal(req.credential,'server-only');};
 const runtime={readForDevice(req){checkAuth(req);return view;},readDashboardForDevice(req){checkAuth(req);reads++;return {view,attribution:null};},
  readDashboardWithHistoryForDevice(req){checkAuth(req);combinedReads++;return {view,attribution:null,firstHistory:{checkpoint:view.checkpoint,offset:0,history:[]}};},
  readSourcePage(req){checkAuth(req);reads++;return {rows:[]};},readAttributionHistory(req){checkAuth(req);reads++;return {history:[]};},
  mutateForDevice(req){checkAuth(req);writes++;return {receipt:{eventId:req.eventId}};},runForDevice(){},runForHandler(){}};
 const io={withExecutionLease(fn){assert.equal(leased,false);leased=true;try{return fn();}finally{leased=false;}},
  readControl(){assert.equal(leased,true);controlReads++;return {mode,epoch:cfg.epoch,release:cfg.release,writesOpen:open,legacyWriteDisabled:excluded,activeLegacyWriters:0};},
  readOwnerCredential(){assert.equal(leased,true);credentialReads++;return 'server-only';},resolveTarget(){},listOwnerTriggers(){},now(){},hash(){},runNonce(){},handleObservation(){}};
 const entry=ctx._makeConfirmedOperatingEntry_(runtime,cfg,io);
 const send=(command,owner=true)=>entry.handleHttp({postData:{type:'application/json',contents:JSON.stringify(command)}},owner?()=>{assert.equal(leased,true);return allowed;}:undefined);
 const commands=[{action:'readDashboard'},{action:'readSourcePage',checkpoint:null,kind:'ledger',offset:0,limit:20},
  {action:'readAttributionHistory',checkpoint:view.checkpoint,offset:0,limit:30}];
 for(const command of commands){
  const before=controlReads;assert.equal(send(command).ok,true);assert.equal(controlReads-before,1);
  const direct=controlReads;assert.equal(send({...command,epoch:'e',credential:'server-only'},false).ok,true);assert.equal(controlReads-direct,1);
 }
 assert.equal(reads,6);assert.equal(credentialReads,3);
 const combined={action:'readDashboardWithHistory'},controlBefore=controlReads;
 const result=send(combined);
 assert.equal(result.ok,true);assert.equal(result.result.firstHistory.offset,0);
 assert.deepEqual([...result.result.firstHistory.checkpoint],view.checkpoint);
 assert.equal(controlReads-controlBefore,1);assert.equal(combinedReads,1);
 assert.equal(send({...combined,epoch:'e',credential:'server-only'},false).error,'CONFIRMED_ENTRY_OWNER_SESSION_DENIED');
 assert.equal(send({...combined,checkpoint:view.checkpoint}).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 allowed=false;assert.equal(send(combined).error,'CONFIRMED_ENTRY_OWNER_SESSION_DENIED');allowed=true;
 mode='STAGED';assert.equal(send(combined).error,'CONFIRMED_ENTRY_ROUTE_UNAVAILABLE');mode='CONFIRMED';
 assert.equal(combinedReads,1);
 const health=controlReads;assert.equal(send({action:'readActivationHealth'}).ok,true);assert.equal(controlReads-health,2);
 const dividend=controlReads;assert.equal(send({action:'readDividendHistory'}).ok,true);assert.equal(controlReads-dividend,2);
 const mutation={action:'mutateSource',checkpoint:view.checkpoint,date:'2026-12-10',eventId:'fixture-write',expectedRowSha:null,kind:'ledger',row:[]};
 const write=controlReads;assert.equal(send(mutation).ok,true);assert.equal(controlReads-write,3);assert.equal(writes,1);
 open=false;assert.equal(send(mutation).error,'CONFIRMED_ENTRY_SAVES_PAUSED');open=true;
 excluded=false;assert.equal(send(mutation).error,'CONFIRMED_ENTRY_SAVES_PAUSED');excluded=true;
 const count=reads,credentials=credentialReads;
 mode='STAGED';for(const command of commands)assert.equal(send(command).error,'CONFIRMED_ENTRY_ROUTE_UNAVAILABLE');
 assert.equal(credentialReads,credentials);mode='CONFIRMED';
 allowed=false;assert.equal(send(commands[0]).error,'CONFIRMED_ENTRY_OWNER_SESSION_DENIED');allowed=true;
 assert.equal(send({...commands[1],credential:'injected'}).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 assert.equal(reads,count);assert.equal(writes,1);
});

test('v36 owner landing uses one dashboard read, defers ledger, and keeps all existing guards',async()=>{
 const html=fixture().ctx._confirmedDeviceHtml_();
 const client=html.split('<script>')[1].split('</script>')[0];
const cp=['ep',15,'old',6,'manifest'], next=['ep',16,'new',7,'manifest2'];
const ph=()=>({scope:'STORED_SNAPSHOT_ONLY',history:[{date:'2026-12-11',pnl:5}],positions:[['2026-12-11','T','Test',1,10,10,15,15,5,.5,'fixture']],latest:{date:'2026-12-11',count:1,cost:10,value:15,pnl:5},checkpoint:cp,lastCommitInputMatchesCurrent:true});
function uiFixture(source=client){
 const log=[],nodes=new Map(),answers={},timers=new Map();let seq=0;
 class E{constructor(){this.children=[];this.disabled=false;this.value='';this.textContent=''}append(...v){this.children.push(...v)}replaceChildren(...v){this.children=v;this.textContent=''}setAttribute(){}querySelectorAll(){return []}}
 const get=id=>{if(!nodes.has(id))nodes.set(id,new E());return nodes.get(id)};
 get('kind').value='ledger';
 const call=(lane,body,ok,fail)=>{const q=JSON.parse(body);log.push([lane,q]);queueMicrotask(()=>{const v=answers[q.action];if(v instanceof Error)fail(v);else if(typeof v==='function'){const result=v(q,ok);if(result!==undefined)ok(result);}else ok(v);});};
 const run={withSuccessHandler(ok){return{withFailureHandler(fail){return{confirmedOwnerOperatingCommand734(b){call('owner',b,ok,fail)},confirmedDeviceCommand(b){call('direct',b,ok,fail)}}}}}};
 const ctx=vm.createContext({document:{getElementById:get,createElement:()=>new E(),createElementNS:()=>new E()},google:{script:{run}},crypto:{randomUUID:()=>'fixture-canonical-event'},Intl,confirm:()=>false,setTimeout:(fn,ms)=>{assert.equal(ms,90000);const id=++seq;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(source,ctx);
 answers.readDashboard={ok:true,result:ph()};
 answers.readSourcePage={ok:true,result:{checkpoint:cp,rows:[],total:0,nextOffset:null}};
 answers.readAttributionHistory=q=>({ok:true,result:{scope:'REPRODUCED_STORED_DATES_ONLY',checkpoint:cp,total:2,offset:q.offset,nextOffset:q.offset===0?1:null,history:[{date:q.offset===0?'2026-12-11':'2026-12-10',status:'REPRODUCED_CURRENT_INPUT',pricePnl:3,fxPnl:2}]}});
 const idle=()=>new Promise(r=>setImmediate(r)),click=async id=>{await get(id).onclick();await idle()},actions=()=>log.map(x=>x[1].action);
 return {get,answers,click,idle,actions,log,expire:()=>{for(const [id,fn] of timers){timers.delete(id);fn();}},timerCount:()=>timers.size};
}

 let n=0,f=uiFixture();const ck=()=>n++;
 assert(f.get('save').disabled&&f.get('attributionMore').disabled);await f.click('googleConnect');assert.deepEqual(f.actions(),['readDashboard']);assert(!f.get('attributionMore').disabled&&f.get('save').disabled&&f.get('registerInstrument').disabled);ck();
 await f.click('attributionMore');assert.deepEqual(f.actions(),['readDashboard','readAttributionHistory']);assert(f.get('attributionStatus').textContent.includes('분리 확인 1일'));ck();
 await f.click('refresh');assert.deepEqual(f.actions(),['readDashboard','readAttributionHistory','readSourcePage']);assert(!f.get('save').disabled&&!f.get('registerInstrument').disabled&&!f.get('attributionMore').disabled);ck();
 await f.click('attributionMore');assert(f.get('attributionMore').disabled&&f.get('attributionStatus').textContent.includes('분리 확인 2일'));ck();
 f=uiFixture();await f.click('googleConnect');f.answers.readSourcePage={ok:true,result:{checkpoint:next,rows:[],total:0,nextOffset:null}};await f.click('refresh');assert(f.get('attributionMore').disabled&&f.get('dashGraph').children.length===0);ck();
 f=uiFixture();f.answers.readDashboard={ok:false,error:'CONFIRMED_ENTRY_ROUTE_UNAVAILABLE'};f.answers.readActivationHealth={ok:true,result:{mode:'STAGED',writesOpen:false}};await f.click('googleConnect');assert.deepEqual(f.actions(),['readDashboard','readActivationHealth']);assert(f.get('save').disabled&&f.get('dashboard').disabled&&f.get('attributionMore').disabled);ck();
 f=uiFixture();f.answers.readDashboard={ok:false,error:'CONFIRMED_ENTRY_OWNER_SESSION_DENIED'};await f.click('googleConnect');assert(f.get('dashboard').disabled&&f.get('save').disabled&&f.get('status').textContent.includes('연결 실패'));ck();
 f=uiFixture();f.get('epoch').value='ep';f.get('credential').value='key';await f.click('connect');assert.deepEqual(f.actions(),['readSourcePage']);assert.equal(f.log[0][0],'direct');assert(!f.get('save').disabled&&f.get('attributionMore').disabled);ck();
 f=uiFixture();const g1=f.get('googleConnect').onclick(),g2=f.get('googleConnect').onclick();await Promise.all([g1,g2]);assert.deepEqual(f.actions(),['readDashboard']);await f.click('disconnect');assert(f.get('dashboard').disabled&&f.get('save').disabled&&f.get('attributionMore').disabled);ck();
 f=uiFixture();await f.click('googleConnect');f.answers.readSourcePage=new Error('fixture');await f.click('refresh');assert(f.get('save').disabled&&f.get('attributionMore').disabled&&!f.get('dashboard').disabled);assert(f.get('dashGraph').children.length>0&&f.get('dashStatus').textContent.includes('원천 조회 미확인'));ck();
 assert.equal(n,10);
 f=uiFixture();await f.click('googleConnect');
 assert(!f.get('dashboardWithHistory').disabled);
 f.answers.readDashboardWithHistory={ok:true,result:{...ph(),firstHistory:f.answers.readAttributionHistory({offset:0}).result}};
 await f.click('dashboardWithHistory');
 assert.deepEqual(f.actions(),['readDashboard','readDashboardWithHistory']);
 assert(f.get('attributionStatus').textContent.includes('분리 확인 1일'));
 await f.click('attributionMore');
 assert.equal(f.log.at(-1)[1].offset,1);
 assert.deepEqual(f.log.at(-1)[1].checkpoint,cp);
 assert(f.get('attributionStatus').textContent.includes('분리 확인 2일'));
 f.answers.readDashboardWithHistory={ok:true,result:{...ph(),firstHistory:{...f.answers.readAttributionHistory({offset:0}).result,checkpoint:next}}};
 await f.click('dashboardWithHistory');
 assert(f.get('dashStatus').textContent.includes('1종목'));
 assert(f.get('attributionStatus').textContent.includes('미확인'));
 assert(!f.get('attributionMore').disabled);
 f.answers.readDashboardWithHistory={ok:true,result:{...ph(),firstHistory:null}};
 await f.click('dashboardWithHistory');
 assert(f.get('dashStatus').textContent.includes('1종목'));
 assert(f.get('attributionStatus').textContent.includes('미확인'));
 // Mixed-version deployment: explicit unsupported read uses one basic read,
 // keeps manual history reachable, and does not repeat unsupported calls.
 for(const error of ['CONFIRMED_ENTRY_BAD_REQUEST','CONFIRMED_ENTRY_SOURCE_PAGE_UNBOUND']){
  f=uiFixture();await f.click('googleConnect');f.answers.readDashboardWithHistory={ok:false,error};
  await f.click('dashboardWithHistory');
  assert.deepEqual(f.actions(),['readDashboard','readDashboardWithHistory','readDashboard']);
  assert(f.get('dashboardWithHistory').disabled&&!f.get('attributionMore').disabled);
  assert(f.get('dashStatus').textContent.includes('1종목')&&f.get('attributionStatus').textContent.includes('통합 조회 미지원'));
  await f.click('dashboardWithHistory');assert.equal(f.actions().length,3);
  await f.click('attributionMore');assert.equal(f.actions().at(-1),'readAttributionHistory');
  assert(f.get('attributionStatus').textContent.includes('분리 확인 1일'));
  await f.click('disconnect');await f.click('googleConnect');assert(!f.get('dashboardWithHistory').disabled);
 }
 for(const error of ['CONFIRMED_ENTRY_OWNER_SESSION_DENIED','CONFIRMED_ENTRY_ROUTE_UNAVAILABLE','CONFIRMED_ENTRY_UNVERIFIED']){
  f=uiFixture();await f.click('googleConnect');f.answers.readDashboardWithHistory={ok:false,error};
  await f.click('dashboardWithHistory');assert.deepEqual(f.actions(),['readDashboard','readDashboardWithHistory']);
  assert.equal(f.get('dashGraph').children.length,0);
 }
 f=uiFixture();await f.click('googleConnect');const verifiedBeforeMalformed=f.get('dashSummary').textContent;
 f.answers.readDashboard={ok:true,result:{...ph(),history:[{date:'2026-12-11',pnl:'malformed'}]}};await f.click('dashboard');
 assert.equal(f.get('dashSummary').textContent,verifiedBeforeMalformed);
 assert(f.get('dashStatus').textContent.includes('응답 형식 불일치')&&f.get('attributionMore').disabled);
 assert.deepEqual(f.actions(),['readDashboard','readDashboard']);
 f.answers.readDashboard={ok:true,result:{...ph(),history:[]}};await f.click('dashboard');
 assert(f.get('dashGraph').textContent.includes('표시할 저장 손익 이력')&&f.get('portfolioCards').children.some(card=>card.children.some(value=>value.textContent==='15원'))&&!f.get('attributionMore').disabled);

 f=uiFixture();f.answers.readDashboard={ok:true,result:{...ph(),sourceOverview734:{scope:'CAPTURED_INPUT_DATES_ONLY',storedDate:'2026-12-11',krx:'2026-12-12',fx:'2026-12-12',usRequired:false,us:null,nav:[{code:'F00001',date:'2026-12-11'}]}}};await f.click('googleConnect');
 const rendered=e=>[e.textContent,...e.children.flatMap(rendered)].join(' ');
 assert.match(f.get('dashStatus').textContent,/2026-12-12 저장 평가 대기.*NAV 저장일 차이 1종목/);
 assert.match(rendered(f.get('dashSummary')),/F00001 NAV 원천 저장일 2026-12-11/);assert.match(rendered(f.get('dashSummary')),/미국 직접보유 없음/);
 assert(!rendered(f.get('dashSummary')).includes('평가액 15원'));
 assert.equal(f.get('dashPositions').children[0].children[0].children[0].children.length,4);
 assert.deepEqual(f.actions(),['readDashboard']);
 assert.match(html,/min-height:44px/);
 f=uiFixture();await f.click('googleConnect');f.answers.readDashboardWithHistory=new Error('offline');await f.click('dashboardWithHistory');
 assert.deepEqual(f.actions(),['readDashboard','readDashboardWithHistory']);assert(f.get('dashStatus').textContent.includes('이번 조회 미확인'));
 f=uiFixture();await f.click('googleConnect');f.answers.readDashboardWithHistory=()=>undefined;
 const combinedWaiting=f.get('dashboardWithHistory').onclick();await f.idle();f.expire();await combinedWaiting;
 assert.deepEqual(f.actions(),['readDashboard','readDashboardWithHistory']);assert(f.get('dashStatus').textContent.includes('시간 초과'));
 f=uiFixture();await f.click('googleConnect');f.answers.readDashboardWithHistory={ok:false,error:'CONFIRMED_ENTRY_BAD_REQUEST'};
 f.answers.readDashboard={ok:false,error:'CONFIRMED_ENTRY_OWNER_SESSION_DENIED'};await f.click('dashboardWithHistory');
 assert.equal(f.get('dashGraph').children.length,0);assert(f.get('attributionMore').disabled);
 // Preserve only a previously verified snapshot on a refresh transport failure.
 f=uiFixture();await f.click('googleConnect');const previous=f.get('dashSummary').textContent;
 f.answers.readDashboard=new Error('offline');await f.click('dashboard');
 assert.equal(f.get('dashSummary').textContent,previous);assert(f.get('dashStatus').textContent.includes('2026-12-11')&&f.get('dashStatus').textContent.includes('이번 조회 미확인'));
 assert(f.get('attributionMore').disabled&&!f.get('dashboard').disabled);
 let late;f.answers.readDashboard=(_q,ok)=>{late=ok;};const waiting=f.get('dashboard').onclick();await f.idle();
 assert(f.get('dashGraph').children.length>0&&f.get('dashboard').disabled);f.expire();await waiting;
 assert(f.get('dashStatus').textContent.includes('시간 초과'));assert.equal(f.timerCount(),0);
 late({ok:true,result:{...ph(),latest:{...ph().latest,date:'2026-12-12'}}});await f.idle();
 assert(f.get('dashStatus').textContent.includes('2026-12-11'));
 f.answers.readDashboard={ok:true,result:ph()};await f.click('dashboard');assert(!f.get('attributionMore').disabled&&f.get('dashStatus').textContent.includes('1종목'));
 f.answers.readDashboard=new Error('offline');await f.click('dashboard');
 f.answers.readSourcePage={ok:true,result:{checkpoint:next,rows:[],total:0,nextOffset:null}};await f.click('refresh');assert.equal(f.get('dashGraph').children.length,0);
 f.answers.readDashboard={ok:true,result:ph()};await f.click('dashboard');
 f.answers.readDashboard={ok:false,error:'CONFIRMED_ENTRY_OWNER_SESSION_DENIED'};await f.click('dashboard');assert.equal(f.get('dashGraph').children.length,0);
 f.answers.readDashboard=new Error('offline');await f.click('dashboard');assert.equal(f.get('dashGraph').children.length,0);
 await f.click('disconnect');assert.equal(f.get('dashSummary').textContent,'');
 f=uiFixture();f.answers.readDashboard=()=>undefined;const connecting=f.get('googleConnect').onclick();await f.idle();f.expire();await connecting;
 assert(f.get('dashboard').disabled&&f.get('dashStatus').textContent.includes('DASHBOARD_READ_TIMEOUT'));
 f=uiFixture();await f.click('googleConnect');f.answers.readAttributionHistory=()=>undefined;
 const historyWaiting=f.get('attributionMore').onclick();await f.idle();f.expire();await historyWaiting;
 assert(f.get('attributionMore').disabled&&!f.get('dashboard').disabled&&f.get('dashGraph').children.length>0);

 // A hanging source page or dividend read must not lock every view forever.
 // A previous evaluation is not cleared by an unrelated transport failure,
 // and late responses never restore a stale write checkpoint.
 f=uiFixture();await f.click('googleConnect');let lateSource;
 f.answers.readSourcePage=(_q,ok)=>{lateSource=ok;};
 const sourceWaiting=f.get('refresh').onclick();await f.idle();assert(f.get('dashboard').disabled);
 f.expire();await sourceWaiting;
 assert(f.get('dashboard').disabled===false&&f.get('save').disabled&&f.get('attributionMore').disabled);
 assert(f.get('dashGraph').children.length>0&&f.get('status').textContent.includes('시간 초과'));
 lateSource({ok:true,result:{checkpoint:next,rows:[],total:0,nextOffset:null}});await f.idle();
 assert(f.get('save').disabled&&f.get('dashGraph').children.length>0);
 f.answers.readSourcePage={ok:false,error:'CONFIRMED_ENTRY_OWNER_SESSION_DENIED'};
 await f.click('refresh');assert(f.get('dashGraph').children.length===0&&f.get('save').disabled);
 f=uiFixture();await f.click('googleConnect');let lateDividend;
 f.answers.readDividendHistory=(_q,ok)=>{lateDividend=ok;};
 const dividendWaiting=f.get('dividendHistory').onclick();await f.idle();f.expire();await dividendWaiting;
 assert(!f.get('dashboard').disabled&&!f.get('dividendHistory').disabled);
 assert(f.get('dividendStatus').textContent.includes('시간 초과')&&f.get('dashGraph').children.length>0);
 lateDividend({ok:true,result:{scope:'PER_SHARE_DISTRIBUTION_ONLY',actualCashAvailable:false,available:false}});await f.idle();
 assert(f.get('dividendStatus').textContent.includes('시간 초과'));
 f=uiFixture();f.get('epoch').value='ep';f.get('credential').value='key';await f.click('connect');
 assert(f.get('dashboardWithHistory').disabled);
});

test('22:10 FX admission is independent of the evaluation target but never retries an uncertain write',()=>{
 const f=fixture(),event={triggerUid:'fixture'},fx='runPortfolioCloseBackfill2210',calls=[];
 f.ctx._ownerRunScheduledKmbFxGas734_=(handler,e)=>{
  assert.equal(handler,fx);assert.equal(e,event);calls.push(handler);return {outcome:'FX_DATE_PROOF_REQUIRED'};
 };
 assert.equal(f.ctx[fx](event).kmbSource.outcome,'FX_DATE_PROOF_REQUIRED');
 assert.equal(calls.length,1);
 for(const reason of ['CONFIRMED_ENTRY_SOURCE_NOT_READY','CONFIRMED_PORT_READINESS_NO_TARGET']){
  const err=Error(reason);f.setTriggerError(err);
  assert.throws(()=>f.ctx[fx](event),x=>x===err);
 }
 assert.equal(calls.length,3);
 for(const reason of ['PUBLISH_UNCERTAIN','CONFIRMED_WRITER_AUTH_DENIED']){
  const err=Error(reason);f.setTriggerError(err);
  assert.throws(()=>f.ctx[fx](event),x=>x===err);
 }
 const err=Error('CONFIRMED_ENTRY_SOURCE_NOT_READY');f.setTriggerError(err);
 assert.throws(()=>f.ctx.runDailyPortfolioClose1900(event),x=>x===err);
 assert.equal(calls.length,3);
 f.ctx._ownerRunScheduledKmbFxGas734_=()=>{throw Error('FX_UNCERTAIN');};
 assert.throws(()=>f.ctx[fx](event),x=>x===err);
});

test('scheduled phase summary preserves outcomes and failures without leaking private source data or adding calls',()=>{
 const f=fixture(),logs=[],e={triggerUid:'private-trigger-id'},fx='runPortfolioCloseBackfill2210';
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 let collected=0,fxCalls=0;
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{collected++;return {outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'SOURCE_ONLY',receiptSha:'private-sha'},{outcome:'private-data'}],rows:['secret']};};
 f.ctx._ownerPublishDec18MarketGas734_=()=>({outcome:'PILOT_NOT_READY',reason:'private-error'});
 f.ctx._ownerRunScheduledKmbFxGas734_=()=>{fxCalls++;return {outcome:'KMB_PILOT_SOURCE_CHECKED',rawRef:{id:'private-file'},pilotPublication:{outcome:'PILOT_PERSISTED',rows:['private-rows']}};};
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-14T22:10:00+09:00');}};
 const result=f.ctx[fx](e);
 assert.equal(result.kmbSource.rawRef.id,'private-file');
 assert.equal(logs.length,1);assert.equal(logs[0].calculation,'RETURNED');
 assert.equal(logs[0].marketCollection,'SOURCE_COLLECTION_CHECKED');
 assert.deepEqual(logs[0].marketJobs,['SOURCE_ONLY','OTHER_OUTCOME']);
 assert.equal(logs[0].marketPublication,'PILOT_NOT_READY');
 assert.equal(logs[0].fxPublication,'PILOT_PERSISTED');
 assert.equal(logs[0].finishedAt,'2026-12-14T13:10:00.000Z');
 const notReady=Error('CONFIRMED_ENTRY_SOURCE_NOT_READY');f.setTriggerError(notReady);
 assert.throws(()=>f.ctx[fx](e),x=>x===notReady);
 assert.equal(logs[1].calculation,'NOT_READY');assert.equal(logs[1].fxPublication,'PILOT_PERSISTED');
 const unknown=Error('private-error');f.setTriggerError(unknown);
 assert.throws(()=>f.ctx[fx](e),x=>x===unknown);assert.equal(logs[2].calculation,'FAILED');
 assert.equal(logs[2].fxCollection,'NOT_REPORTED');assert.equal(collected,2);assert.equal(fxCalls,2);
 assert.doesNotMatch(JSON.stringify(logs),/private|secret/);
 f.setTriggerError(null);f.ctx.console.log=()=>{throw Error('logger failed');};
 assert.equal(f.ctx[fx](e).kmbSource.outcome,'KMB_PILOT_SOURCE_CHECKED');
 assert.equal(collected,3);assert.equal(fxCalls,3);
});

test('owner attribution outer timings distinguish lease, control and runtime without extra reads or changing failures',()=>{
 const src=readFileSync(new URL('./confirmed-installation-entry.gs.txt',import.meta.url),'utf8');
 const i=src.indexOf('function _confirmedOwnerOperatingIdentity734_(');
 assert.ok(i>=0);
 let clock=1000,auth=0,controls=0,creds=0,reads=0,allowed=true,fail=false,leased=false;
 const advance=n=>{clock+=n;};
 class Clock extends Date{static now(){return clock;}}
 const cfg={epoch:'fixture',identity:'owner',release:'a'.repeat(64),triggers:{}};
 const runtime={readForDevice(){return {rows:[],checkpoint:[]};},runForDevice(){},runForHandler(){},
  readAttributionHistory(){reads++;advance(2119);if(fail)throw Error('private body');return {scope:'REPRODUCED_STORED_DATES_ONLY',history:[]};}};
 const io={withExecutionLease(fn){advance(700);leased=true;try{return fn();}finally{leased=false;advance(11);}},
  readControl(){assert.equal(leased,true);controls++;advance(1700);return {mode:'CONFIRMED',epoch:cfg.epoch,release:cfg.release};},
  readOwnerCredential(){assert.equal(leased,true);creds++;advance(5);return 'server-key';},resolveTarget(){},listOwnerTriggers(){},now(){},runNonce(){},handleObservation(){},
  hash(){auth++;advance(7);return cfg.release;}};
 const c=vm.createContext({Date:Clock,_confirmedInputCanonical_:JSON.stringify,
  _confirmedInstalledPorts_:()=>{advance(13);return {cfg,operatingIo:io};},
  _openConfirmedPortfolioGasRuntime_:()=>{advance(17);return runtime;},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>cfg.release})},
  Session:{getActiveUser:()=>({getEmail:()=>allowed?'owner@example.test':''}),getEffectiveUser:()=>({getEmail:()=> 'owner@example.test'}),getTemporaryActiveUserKey:()=> 'fixture'}});
 vm.runInContext(readFileSync(new URL('./confirmed-operating-entry.gs.txt',import.meta.url),'utf8')+'\n'+src.slice(i),c);
 const command=JSON.stringify({action:'readAttributionHistory',checkpoint:['fixture',1,'a',1,'b'],limit:30,offset:0});
 const run=()=>c.confirmedOwnerOperatingCommand734(command);
 const a=run();assert.equal(a.ok,true);const o=a.result.outerTimingMs;
 assert.equal(o.ports,13);assert.equal(o.preAuth,7);assert.equal(o.bind,17);assert.equal(o.leaseWait,700);
 assert.equal(o.ownerAuth,7);assert.equal(o.control,1700);assert.equal(o.request,5);assert.equal(o.runtime,2119);assert.equal(o.leaseReturn,11);
 assert.equal(o.total,Object.entries(o).filter(([k])=>k!=='total').reduce((n,[,v])=>n+v,0));
 assert.deepEqual([auth,controls,creds,reads],[2,1,1,1]);
 fail=true;const b=run();assert.equal(b.ok,false);assert.equal(b.error,'CONFIRMED_ENTRY_UNVERIFIED');assert.equal(b.result,undefined);
 allowed=false;assert.equal(run().error,'CONFIRMED_ENTRY_OWNER_SESSION_DENIED');assert.equal(reads,2);
 const client=fixture().ctx._confirmedDeviceHtml_().split('<script>')[1].split('</script>')[0];
 new vm.Script(client);assert.match(client,/outerTimingMs/);assert.match(client,/운영 제어/);
});

test('scheduled collection distinguishes safe failure codes and replay status without retry or private error leakage',()=>{
 const f=fixture(),logs=[],e={triggerUid:'secret-trigger'};
 const name='runPortfolioMorningKrxBackfill0845';
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-15T08:45:00+09:00');}};
 let calls=0,pubs=0,error='CONFIRMED_PORT_BUSY';
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{calls++;if(error)throw Error(error);
  return {outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'SOURCE_ONLY',receiptSha:'secret-ref'}],
   replays:[{outcome:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:'secret-ref'},{outcome:'RAW_REPLAY_UNVERIFIED'},{outcome:'secret-status'}]};};
 f.ctx._ownerPublishDec18MarketGas734_=()=>{pubs++;return {outcome:'PILOT_NOT_READY'};};
 for(const [message,code] of [
  ['CONFIRMED_PORT_BUSY','LOCK:CONFIRMED_PORT_BUSY'],
  ['INPUT_AUTHORITY_BUSY','LOCK:INPUT_AUTHORITY_BUSY'],
  ['INDEPENDENT_SCHEDULED_SOURCE_SOURCE_DRIFT','INPUT:INDEPENDENT_SCHEDULED_SOURCE_SOURCE_DRIFT'],
  ['INDEPENDENT_SOURCE_PLAN_DRIFT','PLAN:INDEPENDENT_SOURCE_PLAN_DRIFT'],
  ['INDEPENDENT_NAV_RAW_READBACK','EVIDENCE:INDEPENDENT_NAV_RAW_READBACK'],
  ['INDEPENDENT_SOURCE_CREATE','STORAGE:INDEPENDENT_SOURCE_CREATE'],
  ['INDEPENDENT_SCHEDULED_SOURCE_CALENDAR','CALENDAR:INDEPENDENT_SCHEDULED_SOURCE_CALENDAR'],
  ['INDEPENDENT_SOURCE_PAUSED','CONTROL:INDEPENDENT_SOURCE_PAUSED'],
  ['secret-provider-body','UNCLASSIFIED'],
  ['CONFIRMED_PORT_BUSY:secret-data','UNCLASSIFIED']
 ]){
  error=message;
  const result=f.ctx[name](e);
  assert.equal(result.marketSource.outcome,'SOURCE_COLLECTION_UNVERIFIED');
  assert.equal(logs.at(-1).marketCollectionFailure,code);
  assert.equal(logs.at(-1).marketPublication,'NOT_REPORTED');
 }
 assert.equal(calls,10);assert.equal(pubs,0);
 error=null;f.ctx[name](e);
 assert.equal(calls,11);assert.equal(pubs,1);
 assert.deepEqual(logs.at(-1).marketReplays,['VERIFIED_RAW_REPLAY_ONLY','RAW_REPLAY_UNVERIFIED','OTHER_OUTCOME']);
 assert.equal(logs.at(-1).marketCollectionFailure,'NOT_REPORTED');
 assert.doesNotMatch(JSON.stringify(logs),/secret/);
});

test('partially collected source jobs retain evidence and never call independent publication',()=>{
 const f=fixture(),logs=[],name='runPortfolioMorningKrxBackfill0845',e={triggerUid:'private-trigger'};
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-17T08:45:00+09:00');}};
 let calls=0,pubs=0,stage='RECEIPT_WRITE';
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{calls++;return {outcome:'SOURCE_COLLECTION_PARTIAL_UNVERIFIED',
  jobs:[{outcome:'SOURCE_ONLY',receiptSha:'private-ref'}],replays:[{outcome:'VERIFIED_RAW_REPLAY_ONLY'}],failureStage:stage};};
 f.ctx._ownerPublishDec18MarketGas734_=()=>{pubs++;throw Error('unexpected publication');};
 f.ctx[name](e);assert.equal(calls,1);assert.equal(pubs,0);
 const l=logs.at(-1);assert.equal(l.marketCollection,'SOURCE_COLLECTION_PARTIAL_UNVERIFIED');
 assert.equal(l.marketCollectionFailureStage,'RECEIPT_WRITE');
 assert.deepEqual(l.marketJobs,['SOURCE_ONLY']);assert.deepEqual(l.marketReplays,['VERIFIED_RAW_REPLAY_ONLY']);
 assert.equal(l.marketPublication,'NOT_REPORTED');assert.doesNotMatch(JSON.stringify(logs),/private/);
 stage='private-body';f.ctx[name](e);assert.equal(logs.at(-1).marketCollectionFailureStage,'NOT_REPORTED');
 assert.equal(pubs,0);
});

test('scheduled phase summary retains bounded plan continuity without authority or another call',()=>{
 const f=fixture(),logs=[],name='runPortfolioMorningKrxBackfill0845',e={triggerUid:'private-trigger'};
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 const now=Date.parse('2026-12-16T08:45:00+09:00');
 f.ctx.Date=class extends Date{static now(){return now;}};
 const c={checkedAt:now,planExpiresAt:now+86400000,planExpired:false,policyExpiresAt:now+86400000*2,
  policyStatus:'ACTIVE',successorStatus:'ACTIVATION_REVIEW_REQUIRED',publicationAuthorized:false,
  policyRenewalDue:true,nextAction:'REVIEW_SUCCESSOR_POLICY'};
 let maintenance={outcome:'ROLLING_SUCCESSOR_STAGED',continuity:{...c,approvalRef:'private-ref'}},calls=0;
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>{calls++;return maintenance;};
 f.ctx[name](e);
 assert.equal(logs.at(-1).planMaintenance,'ROLLING_SUCCESSOR_STAGED');
 assert.deepEqual(logs.at(-1).planContinuity,c);
 assert.doesNotMatch(JSON.stringify(logs),/private/);
 maintenance={outcome:'ROLLING_CURRENT_SELECTED'};f.ctx[name](e);
 assert.equal(logs.at(-1).planContinuity,null);
 maintenance={outcome:'ROLLING_SUCCESSOR_NOT_CONFIGURED',continuity:{...c,planExpiresAt:now,planExpired:true,
  policyExpiresAt:null,policyStatus:'UNVERIFIED',successorStatus:'NOT_CONFIGURED',policyRenewalDue:false,nextAction:'VERIFY_POLICY'}};
 f.ctx[name](e);assert.equal(logs.at(-1).planContinuity.planExpired,true);
 assert.equal(logs.at(-1).planContinuity.publicationAuthorized,false);
 for(const patch of [{nextAction:'private-data'},{publicationAuthorized:true},{checkedAt:'private-time'},{planExpired:true}]){
  maintenance={outcome:'ROLLING_SUCCESSOR_STAGED',continuity:{...c,...patch}};
  f.ctx[name](e);assert.equal(logs.at(-1).planContinuity,null);
 }
 assert.equal(calls,7);assert.equal(logs.length,7);
 assert.doesNotMatch(JSON.stringify(logs),/private/);
});

test('two historical recovery clocks expose only exact already-readback snapshot evidence',()=>{
 const f=fixture(),logs=[],e={triggerUid:'private-trigger'};
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 const names=['runPortfolioHistoricalBackfill0010','runPortfolioHistoricalBackfill2240'];
 const sha=x=>createHash('sha256').update(x).digest('hex');
 const id='job-'+sha('job'),source={sourceGeneration:6,manifestSha:sha('source')},date='2026-12-15';
 const r={eventId:id,payloadSha:sha('payload'),generation:21,source,dates:[date],
  beforeDigest:sha('before'),afterDigest:sha('after'),batchSha:sha('batch'),outcome:'PERSISTED'};
 const j={eventId:id,receipt:r,reused:false,receiptIsCurrent:true,refreshRequired:true,
  checkpoint:['private-epoch',21,r.afterDigest,6,source.manifestSha]};
 const result={calculationExecuted:true,job:j,privateBody:'private-body'};
 const expected={date,outcome:'PERSISTED',readbackVerified:true,reused:false,receiptIsCurrent:true,
  sourceGeneration:6,sourceManifestSha:source.manifestSha,snapshotGeneration:21,snapshotDigest:r.afterDigest,
  batchSha:r.batchSha,observedSnapshotGeneration:21,retirementAuthorized:false};
 f.setTriggerResult(result);
 for(const n of names){assert.equal(f.ctx[n](e).job,j);assert.equal(logs.at(-1).handler,n);assert.deepEqual(logs.at(-1).recoveryProof,expected);}
 assert.equal(f.trigger.length,2);assert.equal(logs.length,2);
 assert.doesNotMatch(JSON.stringify(logs),/private|secret/);
 assert.doesNotMatch(JSON.stringify(logs),new RegExp(id));
 // Current unchanged is a real readback, not a newly changed financial value.
 const unchanged={...r,outcome:'UNCHANGED',beforeDigest:r.afterDigest};
 f.setTriggerResult({calculationExecuted:true,job:{...j,receipt:unchanged,reused:true}});
 f.ctx[names[0]](e);assert.deepEqual(logs.at(-1).recoveryProof,{...expected,outcome:'UNCHANGED',reused:true});
 // Historical replay may prove an older receipt exists but is not current.
 f.setTriggerResult({calculationExecuted:true,job:{...j,reused:true,receiptIsCurrent:false,
  checkpoint:['private-epoch',22,sha('later'),6,source.manifestSha]}});
 f.ctx[names[1]](e);assert.deepEqual(logs.at(-1).recoveryProof,{...expected,reused:true,receiptIsCurrent:false,observedSnapshotGeneration:22});
 // No financial action is authorized by this evidence and no other clock
 // emits historical recovery evidence, even if its result has a receipt.
 f.setTriggerResult(result);f.ctx.runDailyPortfolioClose1900(e);
 assert.equal(Object.hasOwn(logs.at(-1),'recoveryProof'),false);
 assert.equal(f.trigger.length,5);
});

test('historical recovery evidence rejects malformed, stale or unverifiable results and logs failures without retry',()=>{
 const f=fixture(),logs=[],e={triggerUid:'private-trigger'},n='runPortfolioHistoricalBackfill2240';
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 const hex='a'.repeat(64),other='b'.repeat(64),id='job-'+hex;
 const receipt={eventId:id,payloadSha:hex,generation:2,source:{sourceGeneration:1,manifestSha:hex},
  dates:['2026-12-15'],beforeDigest:other,afterDigest:hex,batchSha:hex,outcome:'PERSISTED'};
 const job={eventId:id,receipt,reused:false,receiptIsCurrent:true,refreshRequired:true,checkpoint:['private',2,hex,1,hex]};
 const cases=[
  {calculationExecuted:false,job},{calculationExecuted:true},{calculationExecuted:true,job:{...job,receipt:{...receipt,dates:['2026-02-30']}}},
  {calculationExecuted:true,job:{...job,receipt:{...receipt,dates:['2026-12-15','2026-12-16']}}},
  {calculationExecuted:true,job:{...job,receipt:{...receipt,batchSha:'private'}}},
  {calculationExecuted:true,job:{...job,receipt:{...receipt,eventId:'job-'+other}}},
  {calculationExecuted:true,job:{...job,receipt:{...receipt,outcome:'UNCHANGED'}}},
  {calculationExecuted:true,job:{...job,checkpoint:['private',2,other,1,hex]}},
  {calculationExecuted:true,job:{...job,checkpoint:['private',3,other,1,hex],receiptIsCurrent:false}},
  {calculationExecuted:true,job:{...job,checkpoint:['private',2,hex,2,hex]}},
  {calculationExecuted:true,job:{...job,checkpoint:['private',2,hex,1,other]}},
  {calculationExecuted:true,job:{...job,receiptIsCurrent:false}},
  {calculationExecuted:true,job:{...job,refreshRequired:false}}];
 for(const v of cases){f.setTriggerResult(v);f.ctx[n](e);assert.equal(logs.at(-1).recoveryProof,null);}
 for(const message of ['CONFIRMED_ENTRY_SOURCE_NOT_READY','UNKNOWN_PRIVATE_ERROR']){
  const err=Error(message);f.setTriggerError(err);
  assert.throws(()=>f.ctx[n](e),x=>x===err);assert.equal(logs.at(-1).recoveryProof,null);
 }
 assert.deepEqual(logs.slice(-2).map(x=>x.calculation),['NOT_READY','FAILED']);
 assert.equal(f.trigger.length,cases.length+2);assert.equal(logs.length,cases.length+2);
 assert.doesNotMatch(JSON.stringify(logs),/private/i);
});

test('scheduled joint failures identify stage, preserve existing KMB result and never retry or disclose exceptions',()=>{
 const f=fixture(),logs=[],name='runPortfolioMorningKrxBackfill0845',event={triggerUid:'private-trigger'};
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-16T08:45:00+09:00');}};
 let kmbCalls=0,publishCalls=0,kmbError=null,pubError=null,pubOutcome='JOINT_CASH_HELD_PENDING';
 f.ctx._ownerCollectJointMorningKmbGas734_=()=>{kmbCalls++;if(kmbError)throw Error(kmbError);return {outcome:'KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED',rawRef:'private-ref'};};
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{publishCalls++;if(pubError)throw Error(pubError);return {outcome:pubOutcome};};
 const run=()=>{f.ctx[name](event);return logs.at(-1);};
 kmbError='JOINT_MORNING_KMB734_FENCE';
 let log=run();assert.equal(log.jointFailureStage,'KMB_COLLECTION');assert.equal(log.jointFailureCode,kmbError);
 assert.equal(log.jointMorningKmb,'NOT_REPORTED');assert.equal(publishCalls,0);
 kmbError=null;pubError='JOINT_CASH_RECOVERY_INTENT';
 log=run();assert.equal(log.jointFailureStage,'PUBLICATION');assert.equal(log.jointFailureCode,pubError);
 assert.equal(log.jointMorningKmb,'KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED');assert.equal(log.jointProof,null);
 for(const err of ['JOINT_PRIVATE_SECRET','JOINT_CASH_COMMIT:private','private:CONFIRMED_PORT_BUSY']){
  pubError=err;log=run();assert.equal(log.jointFailureCode,'UNCLASSIFIED');
 }
 pubError='CONFIRMED_PORT_BUSY';log=run();assert.equal(log.jointFailureCode,'LOCK:CONFIRMED_PORT_BUSY');
 pubError=null;log=run();assert.equal(log.jointPublication,'JOINT_CASH_HELD_PENDING');
 assert.equal(log.jointFailureStage,'NOT_REPORTED');assert.equal(log.jointFailureCode,'NOT_REPORTED');
 assert.equal(kmbCalls,7);assert.equal(publishCalls,6);
 assert.doesNotMatch(JSON.stringify(logs),/private|SECRET/);
 f.setTriggerError(Error('CONFIRMED_ENTRY_SOURCE_NOT_READY'));pubError='JOINT_CASH_IMPACT';
 assert.throws(()=>f.ctx[name](event),/CONFIRMED_ENTRY_SOURCE_NOT_READY/);
 log=logs.at(-1);assert.equal(log.calculation,'NOT_READY');assert.equal(log.jointMorningKmb,'KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED');
 assert.equal(log.jointFailureCode,'JOINT_CASH_IMPACT');assert.equal(log.jointProof,null);
 assert.equal(kmbCalls,8);assert.equal(publishCalls,7);
});


test('joint publication held evidence and exact new failure codes are visible without exposing raw provider details',()=>{
 const f=fixture(),logs=[],name='runPortfolioMorningKrxBackfill0845',event={triggerUid:'private-trigger'};
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 let error=null;
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{
  if(error)throw Error(error);
  return {outcome:'JOINT_CASH_EVIDENCE_HELD',date:'2026-12-15',missing:[
   {kind:'fx',reason:'NO_RETAINED_FX_RECEIPT',raw:'SECRET'},
   {kind:'F00001',reason:'SOURCE_RECEIPT_MISSING'},
   {kind:'private-kind',reason:'private-reason'}]};
 };
 f.ctx[name](event);
 const hold=logs.at(-1).jointHold;
 assert.deepEqual(hold,{date:'2026-12-15',missing:[{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'},
  {kind:'F00001',reason:'SOURCE_RECEIPT_MISSING'},{kind:'UNKNOWN',reason:'UNCLASSIFIED'}],reason:null});
 for(const code of ['JOINT_CASH_POLICY734_PIN_DRIFT','JOINT_CASH_STAGE_LEASE','JOINT_SCHEDULED_ARTIFACT734_BACKUP_INDEX',
  'JOINT_SCHEDULED_CANDIDATE734_FENCE','JOINT_SCHEDULED_OUTCOME734_COMMIT_READBACK','JOINT_DOMESTIC_COVERAGE734_EXTRACT']){
  error=code;f.ctx[name](event);assert.equal(logs.at(-1).jointFailureCode,code);
  assert.equal(logs.at(-1).jointHold,null);
 }
 error='JOINT_CASH_POLICY734_SECRET';f.ctx[name](event);
 assert.equal(logs.at(-1).jointFailureCode,'UNCLASSIFIED');
 assert.doesNotMatch(JSON.stringify(logs),/private|SECRET/);
});

test('rolling plan diagnostics distinguish policy, review, activation and uncertain outcomes without changing collection or FX gates',()=>{
 const f=fixture(),logs=[],event={triggerUid:'private-trigger'},name='runPortfolioMorningKrxBackfill0845';
 let now=Date.parse('2026-12-16T08:45:00+09:00'),calls=0,collect=0,fx=0,err=null,outcome='POLICY_EXPIRED';
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx.console={log:s=>logs.push(JSON.parse(s))};
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>{calls++;if(err)throw Error(err);return {outcome};};
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{collect++;return {outcome:'SOURCE_COLLECTION_CHECKED'};};
 f.ctx._ownerRunScheduledKmbFxGas734_=()=>{fx++;return {outcome:'KMB_ROLLING_SOURCE_CHECKED'};};
 const run=(handler=name)=>{f.ctx[handler](event);return logs.at(-1);};
 for(const state of ['POLICY_EXPIRED','POLICY_REVOKED','POLICY_NOT_CONFIGURED','CALENDAR_NOT_CONFIGURED','PLAN_APPROVAL_NOT_CONFIGURED','ACTIVATION_NOT_CONFIGURED','NOT_ELIGIBLE','CURRENT_PLAN_NOT_EXPIRED','ALREADY_SELECTED']){
  outcome=state;let log=run();assert.equal(log.planMaintenance,state);assert.equal(log.planMaintenanceFailure,'NOT_REPORTED');
 }
 outcome='private-state';assert.equal(run().planMaintenance,'OTHER_OUTCOME');
 for(const code of ['ROLLING_MAINTAIN_LIVE_DRIFT','ROLLING_DOMESTIC_POLICY_POINTER_DRIFT','ROLLING_DOMESTIC_REVIEW_WINDOW','ROLLING_DOMESTIC_STAGE_APPROVAL','ROLLING_DOMESTIC_ACTIVATE_LIVE_READINESS']){
  err=code;let log=run();assert.equal(log.planMaintenance,'ROLLING_TRANSITION_HELD_OR_UNCERTAIN');assert.equal(log.planMaintenanceFailure,code);
  assert.equal(log.marketCollection,'SOURCE_COLLECTION_CHECKED');assert.equal(log.planContinuity,null);
 }
 assert.equal(calls,15);assert.equal(collect,15);
 now=Date.parse('2026-12-19T08:45:00+09:00');err='ROLLING_DOMESTIC_STAGE_APPROVAL:private';
 let log=run();assert.equal(log.planMaintenanceFailure,'UNCLASSIFIED');assert.equal(log.marketCollection,'ROLLING_TRANSITION_UNCERTAIN');assert.equal(collect,15);
 log=run('runPortfolioCloseBackfill2210');assert.equal(log.marketCollection,'SOURCE_COLLECTION_CHECKED');assert.equal(log.fxCollection,'KMB_ROLLING_SOURCE_CHECKED');
 assert.equal(collect,16);assert.equal(fx,1);assert.equal(calls,17);assert.doesNotMatch(JSON.stringify(logs),/private/);
});

test('12/18 archived recovery dependencies and private editor entry are packaged without adding OAuth scopes or routes',()=>{
 const p=buildConfirmedInstallation({ownerAdapterSource:'function _confirmedInstalledOwnerPorts_(){throw Error("UNBOUND_FIXTURE");}'});
 const ctx=vm.createContext({});vm.runInContext(p.files[0].source,ctx);
 for(const name of ['_ownerRunConfirmedArchiveDec18Gas734_','_runConfirmedArchivedDecember18_734_','_archiveDayCandidate734_',
  '_archiveDayEvidencePorts734_','_archiveDayJointPorts734_','_decodeKmbXls734_','_verifyJointHistoricalKmb734_'])
  assert.equal(typeof ctx[name],'function',name);
 assert.doesNotMatch(ctx.doGet.toString()+ctx.doPost.toString()+ctx.confirmedDeviceCommand.toString(),/ArchiveDec18|ArchivedDecember18/);
 assert.throws(()=>ctx._ownerRunConfirmedArchiveDec18Gas734_('invalid'),/ARCHIVE_OWNER_SCOPE/);
 assert.equal(p.productionWrites,0);
});

test('editor archive entry is fixed to 12/18 preflight and logs no proof payload',()=>{
 const f=fixture(),logs=[],seen=[];
 f.ctx.console={info:s=>logs.push(JSON.parse(s))};
 f.ctx._ownerRunConfirmedArchiveDec18Gas734_=stage=>{seen.push(stage);return {status:'READY',proof:'private'};};
 assert.equal(f.ctx._ownerPreflightConfirmedArchiveDec18Gas734_('save').status,'READY');
 assert.deepEqual(seen,['preflight']);
 assert.deepEqual(logs,[{kind:'CONFIRMED_ARCHIVE_PREFLIGHT',date:'2026-12-18',status:'READY'}]);
 f.ctx._ownerRunConfirmedArchiveDec18Gas734_=stage=>{assert.equal(stage,'preflight');return {status:'ALREADY_SAVED'};};
 f.ctx._ownerPreflightConfirmedArchiveDec18Gas734_();
 assert.equal(logs.at(-1).status,'ALREADY_SAVED');
});

test('a slow close defers after the completed phase without retrying, inventing a receipt, or running market publication',()=>{
 const f=fixture(),logs=[],calls=[];
 let now=Date.parse('2026-12-21T19:39:58+09:00');
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx.console={info:s=>logs.push(JSON.parse(s)),log:s=>logs.push(JSON.parse(s))};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(){calls.push('entry');now+=295000;return {calculationExecuted:true};}});
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>{calls.push('plan');};
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{calls.push('source');};
 f.ctx._ownerPublishRollingMarketGas734_=()=>{calls.push('publish');};
 const report=f.ctx.runDailyPortfolioClose1900({triggerUid:'do-not-log'});
 assert.deepEqual(calls,['entry']);
 assert.equal(report.marketSource.outcome,'SCHEDULED_BUDGET_DEFERRED');
 assert.equal(logs.at(-1).marketCollection,'SCHEDULED_BUDGET_DEFERRED');
 assert.equal(logs.at(-1).jointProof,null);
 assert.equal(logs.some(x=>x.phase==='CLOCK_ENTRY'&&x.status==='STARTED'&&x.runDay==='2026-12-21'),true);
 assert.equal(logs.some(x=>x.phase==='CLOCK_ENTRY'&&x.status==='RETURNED'&&x.elapsedMs===295000),true);
 assert.doesNotMatch(JSON.stringify(logs),/do-not-log/);
});

test('retained source completes before a deferral; unknown rolling publication never re-enters the writer',()=>{
 const f=fixture(),logs=[],calls=[];
 let now=Date.parse('2026-12-21T19:39:58+09:00');
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx.console={info:s=>logs.push(JSON.parse(s)),log:s=>logs.push(JSON.parse(s))};
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{calls.push('source');now+=215000;return {outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'SOURCE_ONLY'}]};};
 f.ctx._ownerPublishRollingMarketGas734_=()=>{calls.push('publish');throw Error('private-write-outcome');};
 const e={triggerUid:'fixture'},n='runDailyPortfolioClose1900';
 const out=f.ctx[n](e);
 assert.equal(out.marketSource.rollingPublication.outcome,'SCHEDULED_BUDGET_DEFERRED');
 assert.deepEqual(calls,['source']);
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{calls.push('source');return {outcome:'SOURCE_COLLECTION_CHECKED'};};
 assert.equal(f.ctx[n](e).marketSource.rollingPublication.outcome,'ROLLING_PUBLICATION_HELD_OR_UNCERTAIN');
 assert.deepEqual(calls,['source','source','publish']);
 assert.doesNotMatch(JSON.stringify(logs),/private-write-outcome/);
});

test('authenticated regular close prioritizes exact source once, then evaluates only with remaining budget',()=>{
 const f=fixture(),events=[],logs=[],ev={triggerUid:'fixture'},route='runDailyPortfolioClose1900';
 let now=Date.parse('2026-12-22T19:10:00+09:00'),collectionMs=20_000,publication='JOINT_CASH_EXCLUSIVE';
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx.console={info:s=>logs.push(JSON.parse(s)),log:s=>logs.push(JSON.parse(s))};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(name,e,b){
  assert.equal(name,route);assert.equal(e,ev);events.push(b.preferCloseSource?'auth':'evaluate');
  return b.preferCloseSource?{outcome:'SCHEDULED_SOURCE_FIRST',calculationExecuted:false}:{calculationExecuted:true};
 }});
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>{events.push('maintain');return {outcome:'ROLLING_CURRENT_SELECTED'};};
 f.ctx._ownerRunScheduledMarketSourceGas734_=(name,e,manual)=>{assert.equal(name,route);assert.equal(e,ev);assert.equal(manual,undefined);events.push('collect');now+=collectionMs;return {outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'SOURCE_ONLY'}]};};
 f.ctx._ownerPublishRollingMarketGas734_=()=>{events.push('publish');if(publication==='THROW')throw Error('uncertain');return {outcome:publication};};
 let result=f.ctx[route](ev);
 assert.deepEqual(events,['auth','maintain','collect','publish','evaluate']);assert.equal(result.calculationExecuted,true);
 events.length=0;collectionMs=255_000;result=f.ctx[route](ev);
 assert.deepEqual(events,['auth','maintain','collect']);assert.equal(result.calculationExecuted,false);
 assert.equal(result.marketSource.rollingPublication.outcome,'SCHEDULED_BUDGET_DEFERRED');
 events.length=0;collectionMs=20_000;publication='THROW';result=f.ctx[route](ev);
 assert.deepEqual(events,['auth','maintain','collect','publish']);assert.equal(result.calculationExecuted,false);
 assert.equal(result.marketSource.rollingPublication.outcome,'ROLLING_PUBLICATION_HELD_OR_UNCERTAIN');
 events.length=0;
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(){events.push('auth-rejected');throw Error('CONFIRMED_ENTRY_SAVES_PAUSED');}});
 assert.throws(()=>f.ctx[route](ev),/SAVES_PAUSED/);assert.deepEqual(events,['auth-rejected']);
 assert.doesNotMatch(JSON.stringify(logs),/uncertain|fixture/);
});

test('authenticated NAV, FX and hourly dependencies run before generic evaluation, once per actual event',()=>{
 const routes={runPortfolioMorningKrxBackfill0845:'NAV',runPortfolioCloseBackfill2210:'FX',runPendingTradeSnapshotRebuild:'JOINT_RECOVERY'};
 for(const [route,kind] of Object.entries(routes)){
  const f=fixture(),events=[],logs=[],ev={triggerUid:'private-id'};let now=Date.parse('2026-12-22T09:00:00+09:00');
  f.ctx.Date=class extends Date{static now(){return now;}};
  f.ctx.console={info:s=>logs.push(JSON.parse(s)),log:s=>logs.push(JSON.parse(s))};
  f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,e,b){assert.equal(n,route);assert.equal(e,ev);
   events.push(b.preferDependency?'auth':'evaluate');return b.preferDependency?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:kind,calculationExecuted:false}:{calculationExecuted:true};}});
  f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>{events.push('plan');return {outcome:'ROLLING_CURRENT_SELECTED'};};
  f.ctx._ownerRunScheduledMarketSourceGas734_=(n,e,manual)=>{assert.equal(n,route);assert.equal(e,ev);assert.equal(manual,undefined);events.push('source');now+=10000;return {outcome:'SOURCE_COLLECTION_CHECKED'};};
  f.ctx._ownerPublishRollingMarketGas734_=()=>{events.push('rolling');return {outcome:'JOINT_CASH_EXCLUSIVE'};};
  f.ctx._ownerRunScheduledKmbFxGas734_=(n,e)=>{assert.equal(n,route);assert.equal(e,ev);events.push('fx');return {outcome:'KMB_JOINT_RAW_RETAINED'};};
  f.ctx._ownerCollectJointMorningKmbGas734_=(n,e)=>{assert.equal(n,'runPortfolioMorningKrxBackfill0845');assert.equal(e,ev);events.push('morning-kmb');return {outcome:'KMB_ALREADY_RETAINED'};};
  f.ctx._ownerExecuteJointScheduledCashGas734_=(n,e,manual,b)=>{assert.equal(n,route);assert.equal(e,ev);assert.equal(manual,undefined);assert.equal(typeof b.mayStart,'function');events.push('joint');return null;};
  const out=f.ctx[route](ev);
  assert.equal(out.calculationExecuted,true);
  assert.deepEqual(events,kind==='NAV'?['auth','plan','source','rolling','morning-kmb','joint','evaluate']:
   kind==='FX'?['auth','fx','plan','source','evaluate']:['auth','joint','evaluate','plan']);
  assert.doesNotMatch(JSON.stringify(logs),/private-id/);
 }
});

test('dependency budget, verified joint receipt and uncertain write never enter a second generic Writer',()=>{
 const f=fixture(),ev={triggerUid:'fixture'},nav='runPortfolioMorningKrxBackfill0845',hour='runPendingTradeSnapshotRebuild',fx='runPortfolioCloseBackfill2210';
 let now=Date.parse('2026-12-22T09:00:00+09:00'),events=[],jointOutcome=null,advanceSource=0,fxOutcome='KMB_JOINT_RAW_RETAINED';
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,e,b){events.push(b.preferDependency?'auth':'evaluate');return b.preferDependency?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:b.preferDependency,calculationExecuted:false}:{calculationExecuted:true};}});
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{events.push('source');now+=advanceSource;return {outcome:'SOURCE_COLLECTION_CHECKED'};};
 f.ctx._ownerPublishRollingMarketGas734_=()=>{events.push('rolling');return {outcome:'JOINT_CASH_EXCLUSIVE'};};
 f.ctx._ownerRunScheduledKmbFxGas734_=()=>{events.push('fx');return {outcome:fxOutcome};};
 f.ctx._ownerCollectJointMorningKmbGas734_=()=>{events.push('morning-kmb');return null;};
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{events.push('joint');return jointOutcome&&{outcome:jointOutcome,publicationSha:'a'.repeat(64),dates:['2026-12-21']};};
 advanceSource=230000;
 let out=f.ctx[nav](ev);assert.deepEqual(events,['auth','source']);assert.equal(out.marketSource.rollingPublication.outcome,'SCHEDULED_BUDGET_DEFERRED');assert.equal(out.calculationExecuted,false);
 advanceSource=0;
 for(const status of ['PERSISTED_EVALUATION_REQUIRED','WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION','IMPACT_PARTIAL','COMMITTED_IMPACT_APPROVAL_REQUIRED','JOINT_CASH_HELD_PENDING']){
  events=[];jointOutcome=status;out=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint']);assert.equal(out.jointPublication.outcome,status);assert.equal(out.calculationExecuted,false);
 }
 events=[];jointOutcome='VERIFIED_READBACK';out=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint']);assert.equal(out.calculationExecuted,true);assert.equal(out.jointPublication.outcome,'VERIFIED_READBACK');
 events=[];jointOutcome='PERSISTED_EVALUATION_REQUIRED';out=f.ctx[nav](ev);assert.deepEqual(events,['auth','source','rolling','morning-kmb','joint']);assert.equal(out.calculationExecuted,false);
 events=[];fxOutcome='FX_RECOVERY_REQUIRED';out=f.ctx[fx](ev);assert.deepEqual(events,['auth','fx']);assert.equal(out.calculationExecuted,false);
 events=[];f.ctx._ownerRunScheduledKmbFxGas734_=()=>{events.push('fx');return {outcome:'KMB_ROLLING_SOURCE_CHECKED',rollingFxPublication:{outcome:'PILOT_ALREADY_ATTEMPTED',state:'STARTED'}};};out=f.ctx[fx](ev);assert.deepEqual(events,['auth','fx']);assert.equal(out.calculationExecuted,false);
 events=[];f.ctx._ownerRunScheduledKmbFxGas734_=()=>{events.push('fx');throw Error('uncertain');};out=f.ctx[fx](ev);assert.deepEqual(events,['auth','fx']);assert.equal(out.kmbSource.outcome,'FX_HELD_OR_UNCERTAIN');
 events=[];f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(){events.push('invalid');throw Error('CONFIRMED_ENTRY_SAVES_PAUSED');}});
 assert.throws(()=>f.ctx[nav](ev),/SAVES_PAUSED/);assert.deepEqual(events,['invalid']);
});

test('hourly dividend source is after financial work, skips unsafe journal and other dates, and logs only bounded status',()=>{
 const f=fixture(),ev={triggerUid:'fixture'},hour='runPendingTradeSnapshotRebuild';
 let now=Date.parse('2027-01-05T10:30:00+09:00'),events=[],joint=null,slow=0;
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,e,b){events.push(b.preferDependency?'auth':'evaluate');now+=b.preferDependency?0:slow;return b.preferDependency?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:b.preferDependency,calculationExecuted:false}:{calculationExecuted:true};}});
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{events.push('joint');return joint&&{outcome:joint};};
 f.ctx._ownerRunScheduledSeibroMonthlyGas734_=(h,e,b)=>{events.push('dividend');assert.equal(h,hour);assert.equal(e,ev);return {outcome:'PREPARED_NOT_STORED',historyWritten:false};};
 let out=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint','evaluate','dividend']);assert.equal(out.dividendSource.historyWritten,false);
 events=[];joint='WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION';out=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint']);assert.equal(out.dividendSource,undefined);
 events=[];joint=null;slow=230000;out=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint','evaluate']);assert.equal(out.dividendSource.outcome,'DIVIDEND_BUDGET_DEFERRED');
 events=[];slow=0;now=Date.parse('2027-01-06T10:30:00+09:00');out=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint','evaluate']);assert.equal(out.dividendSource,undefined);
});

test('owner account projection uses captured current ledger and exact latest stored receipts only',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-portfolio-runtime.gs.txt',import.meta.url),'utf8'),ctx);
 const date='2026-12-22',cp=['epoch',1,'hash',13,'manifest'];
 const r=(code,name,qty,cost,price)=>[date,code,name,qty,0,cost,price,qty*price,qty*price-cost,0,'NH_CLOSE',''];
 const rows=[r('005930','Domestic',3,300,120),r('000660','Other',1,200,250)];
 const trade=(kind,account,code,qty,price)=>['2026-12-01',kind,account,code,code,qty,price,'주식','',''];
 const ledger=[trade('buy','A','005930',1,100),trade('buy','B','005930',2,100),trade('buy','A','000660',1,190)];
 const cap={head:{rows},bundle:{inputs:{ledger:{data:ledger},referenceData:{data:{codeRows:[['005930','Domestic','주식','반도체'],['000660','Other','주식','반도체']]}}}}};
 const view={checkpoint:cp,lastCommitInputMatchesCurrent:true};
 const p=ctx._confirmedDashboardPortfolioProjection734_(cap,view);
 assert.deepEqual(JSON.parse(JSON.stringify(p.verifiedCodes)),['005930']);
 assert.deepEqual(JSON.parse(JSON.stringify(p.unverifiedCodes)),['000660']);
 assert.equal(p.accountRows.length,2);assert.equal(p.accountRows.reduce((s,x)=>s+x.value,0),360);
 assert.equal(p.accountRows.reduce((s,x)=>s+x.cost,0),300);
 assert.equal(p.metadata[0].sector,'반도체');
 assert.equal(ctx._confirmedDashboardPortfolioProjection734_(cap,{...view,lastCommitInputMatchesCurrent:false}),null);
 const malformed={...cap,bundle:{inputs:{...cap.bundle.inputs,ledger:{data:[...ledger,trade('sell','C','005930',1,100)]}}}};
 assert.equal(ctx._confirmedDashboardPortfolioProjection734_(malformed,view).accountRows.length,0);
});

test('hourly retained close replay is after joint recovery, before evaluation, and never reports a save when waiting',()=>{
 const f=fixture(),hour='runPendingTradeSnapshotRebuild',ev={triggerUid:'registered-hour'},events=[],logs=[];
 let now=Date.parse('2026-12-23T20:00:00+09:00'),joint='JOINT_CASH_AWAITING_APPROVED_NAV_DATE',raw='SOURCE_COLLECTION_CHECKED',badRaw=false;
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx.console={info:s=>logs.push(JSON.parse(s)),log:s=>logs.push(JSON.parse(s))};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,e,b){assert.equal(n,hour);assert.equal(e,ev);events.push(b.preferDependency?'auth':'evaluate');return b.preferDependency?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:b.preferDependency,calculationExecuted:false}:{outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET',calculationExecuted:false};}});
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{events.push('joint');return {outcome:joint};};
 f.ctx._ownerResumeRetainedCloseRaw734_=(n,e,b)=>{assert.equal(n,hour);assert.equal(e,ev);assert.equal(typeof b.mayStart,'function');events.push('retained-raw');return {outcome:raw,jobs:[{outcome:'SOURCE_ALREADY_COLLECTED'}],replays:[{outcome:badRaw?'RAW_REPLAY_UNVERIFIED':'VERIFIED_RAW_REPLAY_ONLY'}]};};
 f.ctx._ownerRefreshExistingAppDisplay734_=()=>{events.push('display-overlay');return {outcome:'DISPLAY_COPY_UNCHANGED',date:'2026-12-22'};};
 let out=f.ctx[hour](ev);
 assert.deepEqual(events,['auth','joint','retained-raw','evaluate','display-overlay']);assert.equal(out.calculationExecuted,false);
 assert.equal(out.outcome,'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET');assert.equal(out.marketSource.replays[0].outcome,'VERIFIED_RAW_REPLAY_ONLY');
 assert.equal(logs.findLast(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY').calculation,'AWAITING_REVIEWED_TARGET');
 events.length=0;joint='WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION';out=f.ctx[hour](ev);
 assert.deepEqual(events,['auth','joint']);assert.equal(out.calculationExecuted,false);
 events.length=0;joint='JOINT_CASH_EVIDENCE_HELD';badRaw=true;out=f.ctx[hour](ev);
 assert.deepEqual(events,['auth','joint','retained-raw']);assert.equal(out.calculationExecuted,false);
 events.length=0;badRaw=false;raw='SOURCE_COLLECTION_PARTIAL_UNVERIFIED';out=f.ctx[hour](ev);
 assert.deepEqual(events,['auth','joint','retained-raw']);assert.equal(out.calculationExecuted,false);
 events.length=0;raw='SOURCE_COLLECTION_CHECKED';now=Date.parse('2026-12-24T09:00:00+09:00');out=f.ctx[hour](ev);
 assert.deepEqual(events,['auth','joint','evaluate','display-overlay']);
 assert.doesNotMatch(JSON.stringify(logs),/registered-hour|NO_COPY_ON_WAIT/);
});

test('exact retained close receipt uses only RAW reader ports; absence and drift never fetch or write financial data',()=>{
 const now=Date.parse('2026-12-23T20:00:00+09:00'),day='2026-12-23';
 const hash=x=>createHash('sha256').update(String(x)).digest('hex');
 const cfg={epoch:'fixture',projectId:'project',cloudAppId:'cloud',packageSha:hash('package')};
 const root='confirmed_install_'+cfg.epoch+'_',files=new Map(),props=new Map(),source={sourceGeneration:13,manifestSha:hash('source')};
 const id=(n)=>'fixture_file_'+String(n).padStart(8,'0');
 const env={hash,now:()=>now,get:k=>props.has(k)?props.get(k):null,set:(k,v)=>props.set(k,v),
  readAppData:r=>files.get(r.id),find:name=>[...files].filter(([,f])=>f.name===name).map(([id])=>({id})),
  create(name,text){const k=id(files.size+1);files.set(k,{name,text});return {id:k};},withUserLock:fn=>fn()};
 const put=(kind,data)=>{const text=JSON.stringify({...data,...cfg,kind}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';
  return {...env.create(name,text),name,sha};};
 const job={kind:'CLOSE',runDate:day,targetDate:day,runDayStatus:'OPEN',session:{date:day,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')},nhUnadjustedReviewed:true,nhContractSha:hash('contract'),calendarEvidenceSha:hash('calendar')};
 const plan={scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true},planRef={sha:hash('plan')},activationRef={sha:hash('activation')};
 const codes=['000001'],spec={kind:'CLOSE',date:day,codes,sessionSha:job.session.evidenceSha,nhContractSha:job.nhContractSha};
 const key=hash(JSON.stringify(spec)),receiptKey=root+'market_source_'+key,replayKey=root+'market_replay_'+key;
 const receipt=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',jobSha:key,planSha:planRef.sha,source,job:spec,observedAt:now-1000,outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false});
 let rawReads=0,extractions=0,provider=0,ready=true,pending=false,validReceipt=true,drift=false;
 const ctx=vm.createContext({_confirmedInputCanonical_:JSON.stringify,
  _confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _ownerControlRecordGasEnv1680_:()=>env,_confirmExistingSnapshotTrigger_:(c,e,h)=>{assert.equal(h,'runPendingTradeSnapshotRebuild');if(e.triggerUid!=='actual')throw Error('FENCE');},
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending}),io:{lock:fn=>fn(),readCommittedInputs:()=>({})}}),_confirmedInputGasPort_:()=>({}),
  _readActiveRollingDomesticPlan734_:()=>({eligible:ready,planRef,activationRef,plan}),
  _rollingPublicationConsumerSha734_:()=>hash('original-consumer'),_scheduledMarketJobs734_:(p,h,d)=>{assert.equal(h,'runDailyPortfolioClose1900');assert.equal(d,day);return [job];},
  _confirmedInputManifest_:()=>({source}),_independentDomesticCloseCodes734_:()=>codes,
  _sameScheduledSourceReceipt734_:(r,e)=>validReceipt&&r.jobSha===e.jobSha&&r.planSha===e.planSha&&r.receiptSha===receipt.sha,
  _ownerIndependentMarketGasIo734_:()=>({hash,hashBytes:hash,readPrivateRaw(){rawReads++;return 'raw';},decodeRaw:x=>x,fetch(){provider++;throw Error('PROVIDER');},post(){provider++;throw Error('PROVIDER');}}),
  _replayScheduledMarketResult734_:(p,r,j,io,rolling)=>{assert.equal(rolling,true);assert.deepEqual(Object.keys(io).sort(),['decodeRaw','hash','hashBytes','readPrivateRaw']);io.readPrivateRaw();
   const extracts=[{kind:'closingPrices',sourceDate:day}];if(drift)props.delete(receiptKey);
   return {scope:'VERIFIED_RAW_REPLAY_ONLY',source,receiptSha:r.receiptSha,jobSha:key,extracts,reviewSha:hash(JSON.stringify({source,receiptSha:r.receiptSha,extracts})),publicationAuthorized:false};},
  _ownerIssueMarketDateExtracts734_:()=>{extractions++;return [{kind:'closingPrices',sourceDate:day}];}});
 vm.runInContext(readFileSync(new URL('./owner-close-retained-raw-resume734.gs.txt',import.meta.url),'utf8'),ctx);
 const run=(uid='actual',budget={mayStart:()=>true})=>ctx._ownerResumeRetainedCloseRaw734_('runPendingTradeSnapshotRebuild',{triggerUid:uid},budget);
 assert.throws(()=>run('wrong'),/FENCE/);assert.equal(run().outcome,'SOURCE_REPLAY_AWAITING_MATCHED_RECEIPT');assert.equal(files.size,1);
 props.set(receiptKey,JSON.stringify(receipt));validReceipt=false;assert.equal(run().outcome,'SOURCE_REPLAY_AWAITING_MATCHED_RECEIPT');validReceipt=true;
 assert.equal(run('actual',{mayStart:()=>false}).outcome,'SCHEDULED_BUDGET_DEFERRED');
 pending=true;assert.throws(()=>run(),/INPUT_PENDING/);pending=false;
 ready=false;assert.equal(run().outcome,'SOURCE_REPLAY_AWAITING_MATCHED_RECEIPT');ready=true;
 drift=true;assert.throws(()=>run(),/DRIFT/);assert.equal(props.has(replayKey),false);drift=false;props.set(receiptKey,JSON.stringify(receipt));assert.equal(files.size,1);
 let result=run();assert.equal(result.replays[0].outcome,'VERIFIED_RAW_REPLAY_ONLY');assert.equal(result.sourceEvidenceVerified,false);assert.equal(files.size,2);
 const pointer=props.get(replayKey);result=run();assert.equal(result.replays[0].outcome,'VERIFIED_RAW_REPLAY_ONLY');assert.equal(props.get(replayKey),pointer);assert.equal(files.size,2);
 assert.equal(rawReads,2);assert.equal(extractions,2);assert.equal(provider,0);
});

test('regular FX and NAV wait admission is exact and never converts a dependency hold into evaluation success',()=>{
 const f=fixture(),fx='runPortfolioCloseBackfill2210',nav='runPortfolioMorningKrxBackfill0845',e={triggerUid:'private-id'},logs=[];
 let status='FX_SOURCE_ROW_UNVERIFIED',joint='JOINT_CASH_AWAITING_APPROVED_NAV_DATE',job='NO_PUBLISHED_ROWS',market='NO_REVIEWED_SOURCE_JOB',calls=[],marker;
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-23T22:17:10+09:00');}};
 f.ctx.console={info:s=>logs.push(JSON.parse(s)),log:s=>logs.push(JSON.parse(s))};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,event,b){
  assert.equal(event,e);calls.push(b.preferDependency?'auth':'eval');
  if(b.preferDependency)return {outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:b.preferDependency,calculationExecuted:false};
  marker=b.reviewedTargetWait;
  return {outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET',calculationExecuted:false,publication:{outcome:'NO_LINKED_PUBLICATION'}};
 }});
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>{calls.push('plan');return {outcome:'ROLLING_CURRENT_SELECTED'};};
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>{calls.push('source');return {outcome:market,jobs:market==='SOURCE_COLLECTION_CHECKED'?[{outcome:job}]:[]};};
 f.ctx._ownerPublishRollingMarketGas734_=()=>({outcome:'JOINT_CASH_EXCLUSIVE'});
 f.ctx._ownerRunScheduledKmbFxGas734_=()=>{calls.push('fx');return {outcome:status};};
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>({outcome:joint});
 f.ctx._ownerRefreshExistingAppDisplay734_=()=>{throw Error('NO_COPY_ON_WAIT');};
 for(const wait of ['FX_SOURCE_ROW_UNVERIFIED','FX_CLOSED','FX_CLOSED_NO_ROW','KMB_JOINT_RAW_RETAINED']){
  calls=[];marker=null;status=wait;
  const r=f.ctx[fx](e);assert.equal(r.calculationExecuted,false);assert.equal(marker,'FX');
  assert.deepEqual(calls,['auth','fx','plan','source','eval']);
  const a=logs.findLast(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY');
  assert.equal(a.fxCollection,wait);assert.equal(a.linkedPublication,'NO_LINKED_PUBLICATION');assert.equal(a.calculation,'AWAITING_REVIEWED_TARGET');
 }
 for(const hold of ['CALENDAR_CONFLICT','EXISTING_RATE_CONFLICT','EXISTING_OVERLAP_UNVERIFIED','SEED_NOT_VERIFIED','FX_CATCHUP_INCOMPLETE','FX_CATCHUP_RANGE_REVIEW_REQUIRED','FX_NO_POLICY','FX_DATE_PROOF_REQUIRED','FX_HELD_OR_UNCERTAIN','FX_INPUT_COMMIT_PENDING','FX_RECOVERY_REQUIRED','unknown-private']){
  calls=[];marker=null;status=hold;
  const r=f.ctx[fx](e);assert.equal(r.outcome,'SCHEDULED_DEPENDENCY_HELD');assert.equal(marker,null);
  assert.deepEqual(calls,['auth','fx']);assert.equal(r.calculationExecuted,false);
  assert.equal(logs.findLast(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY').fxCollection,hold==='unknown-private'?'OTHER_OUTCOME':hold);
 }
 market='SOURCE_COLLECTION_CHECKED';status='FX_SOURCE_ROW_UNVERIFIED';calls=[];
 f.ctx[fx](e);assert.equal(marker,undefined);
 calls=[];marker=null;f.ctx[nav](e);assert.equal(marker,'NAV');
 joint='JOINT_CASH_EVIDENCE_HELD';marker=null;f.ctx[nav](e);assert.equal(marker,undefined);
 joint='JOINT_CASH_AWAITING_APPROVED_NAV_DATE';job='PROVIDER_UNAVAILABLE';marker=null;f.ctx[nav](e);assert.equal(marker,undefined);
 assert.doesNotMatch(JSON.stringify(logs),/private-id|unknown-private|NO_COPY_ON_WAIT/);
});

test('exact regular missing target is a wait only under authenticated dependency and complete current impact readbacks',()=>{
 const fx='runPortfolioCloseBackfill2210',nav='runPortfolioMorningKrxBackfill0845',close='runDailyPortfolioClose1900',cfg={epoch:'e',release:'a'.repeat(64),identity:'owner',triggers:{}};
 const source={sourceGeneration:13,manifestSha:'b'.repeat(64)},checkpoint=['e',1,'s',13,'m'];
 const view={rows:[],checkpoint,currentInput:source,lastCommitInputMatchesCurrent:true};
 const ctx=vm.createContext({_confirmedInputCanonical_:JSON.stringify,CONFIRMED_PORTFOLIO_HANDLER_ROLE_:{[fx]:'CALCULATE_PENDING_KRX_DATE',[nav]:'CALCULATE_PENDING_KRX_DATE',[close]:'CALCULATE_PENDING_KRX_DATE'},
  _confirmExistingSnapshotTrigger_:(c,e,n)=>{if(e.triggerUid!=='registered')throw Error('UNREGISTERED_TRIGGER');return {triggerKind:'CLOCK'};}});
 vm.runInContext(readFileSync(new URL('./confirmed-operating-entry.gs.txt',import.meta.url),'utf8'),ctx);
 let publication='NO_LINKED_PUBLICATION',error='CONFIRMED_PORT_READINESS_NO_TARGET',pending=0,observation=null,linked=null,progress=0,drift=false,writes=0,open=true;
 const exact=()=>({checkpoint,source:drift?{sourceGeneration:12}:source});
 const io={withExecutionLease:f=>f(),readControl:()=>({mode:'CONFIRMED',epoch:'e',release:cfg.release,writesOpen:open,legacyWriteDisabled:true,activeLegacyWriters:0}),
  readOwnerCredential:()=> 'owner',resolveTarget(){if(error)throw Error(error);return {date:'2026-12-23',source,confirmed:true,readinessSha:'a'.repeat(64)};},
  listOwnerTriggers(){},now(){},hash(){},runNonce(){},handleObservation(){},
  publishLinkedInputs:()=>({outcome:publication}),nextObservation:()=>observation,
  readPublishedImpact:(s,audit)=>{assert.equal(audit,true);return linked;}};
 const runtime={readForDevice:()=>view,runForDevice(){throw Error('WRONG_ROUTE');},mutateForDevice(){},readSourcePage(){},
  runForHandler(){writes++;return {calculationExecuted:true};},
  readMutationImpact:()=>({...exact(),pendingCount:pending,nextDate:pending?'2026-12-22':null}),
  readObservationProgress:()=>({...exact(),pendingCount:progress})};
 const entry=ctx._makeConfirmedOperatingEntry_(runtime,cfg,io);
 const run=(handler=fx,marker='FX',event={triggerUid:'registered'},prefer=null)=>entry.handleTrigger(handler,event,{preferDependency:prefer,preferCloseSource:false,reviewedTargetWait:marker,mayStart:()=>true});
 for(const [route,marker] of [[fx,'FX'],[nav,'NAV'],[close,'CLOSE']]){
  assert.equal(run(route,marker).outcome,'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET');
  assert.equal(run(route,marker).calculationExecuted,false);
 }
 assert.throws(()=>run(fx,'NAV'),/NO_TARGET/);assert.throws(()=>run(nav,'FX'),/NO_TARGET/);
 assert.throws(()=>run(fx,undefined,{triggerUid:'unregistered'}),/UNREGISTERED_TRIGGER/);
 for(const mode of ['EXPIRED_PUBLICATION','PERSISTED','WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION','STALE_OR_PREVIOUSLY_APPLIED_PUBLICATION']){
  publication=mode;assert.throws(()=>run(),/NO_TARGET/);
 }
 publication='STALE_OR_PREVIOUSLY_APPLIED_PUBLICATION';linked={dates:['2026-12-22']};
 assert.equal(run().outcome,'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET');progress=1;
 assert.throws(()=>run(),/NO_TARGET/);progress=0;linked=null;publication='NO_LINKED_PUBLICATION';
 pending=1;assert.throws(()=>run(),/NO_TARGET/);pending=0;
 observation={runId:'pending'};assert.throws(()=>run(),/NO_TARGET/);observation=null;
 drift=true;assert.throws(()=>run(),/NO_TARGET/);drift=false;
 view.lastCommitInputMatchesCurrent=false;assert.throws(()=>run(),/NO_TARGET/);view.lastCommitInputMatchesCurrent=true;
 error='CONFIRMED_PORT_READINESS';assert.throws(()=>run(),/CONFIRMED_PORT_READINESS/);
 open=false;assert.throws(()=>run(),/SAVES_PAUSED/);open=true;
 assert.equal(writes,0);error=null;assert.equal(run().calculationExecuted,true);assert.equal(writes,1);
});


test('historical missing-target clocks distinguish an approved waiting date from verified completed dates without a write',()=>{
 const date='2026-12-23',prior='2026-12-22',sha='a'.repeat(64);
 const now=Date.parse('2026-12-24T06:52:00+09:00'),source={sourceGeneration:13,manifestSha:sha},checkpoint=['fixture',22,sha,13,sha];
 function build(opt={}){
  const f=fixture(),logs=[],calls={lease:0,trigger:0,selected:0};
  const window={rolling:true,ref:{sha},body:{expiresAt:opt.expired?now-1:now+86400000,
   draft:{targets:[{date:prior},{date}]},scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',unstartedRetryScope:'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY'}};
  const saved=new Set(opt.all?[prior,date]:[prior]),rows=[...saved].map(d=>[d,'fixture']);
  const journal=[...saved].map(d=>({dates:[d]}));
  if(opt.partial)rows.push([date,'partial']);
  const view={checkpoint,rows,currentInput:source,lastCommitInputMatchesCurrent:true};
  const snapshot={generation:22,digest:opt.badSnapshot?'b'.repeat(64):sha,source,rows,journal};
  const env={now:()=>now,get:k=>['control_ref','market_source_plan_ref','joint_rolling_policy_refs'].some(x=>k.endsWith(x))?'{}':null};
  const control={ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true};
  const ports={cfg:{epoch:'e'},ownerIo:{readOwnerControl:()=>control},operatingIo:{
   withScheduledExecutionLease:fn=>{calls.lease++;return fn();},readOwnerCredential:()=>'',nextObservation:()=>opt.observation?{}:null,
   readPublishedImpact:()=>opt.impact?{}:null}};
  const before={pending:false,source};
  Object.assign(f.ctx,{
   console:{log:s=>logs.push(JSON.parse(s))},Date:class extends Date{static now(){return now;}},
   _confirmedInstalledPorts_:()=>ports,_ownerControlRecordGasEnv1680_:()=>env,_confirmedInputCanonical_:JSON.stringify,
   _confirmExistingSnapshotTrigger_:()=>{calls.trigger++;if(opt.badTrigger)throw Error('TRIGGER');},
   _makeConfirmedInputAuthority_:()=>({inspect:()=>before,io:{lock:fn=>fn(),readState:()=>snapshot}}),_confirmedInputGasPort_:()=>({}),
   _openConfirmedPortfolioGasRuntime_:()=>({readForDevice:()=>view,readMutationImpact:()=>({source,checkpoint,pendingCount:opt.mutation?1:0,nextDate:opt.mutation?date:null})}),
   _readJointCashRecord734_:()=>({ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:true,jobs:[]}),
   _jointRollingAdmittedPolicies734_:()=>[window],_jointRollingJobWithinPlan734_:()=>true,
   _jointRollingSavedProof734_:(_e,_c,d)=>saved.has(d),_verifiedRetainedJointTerminal734_:()=>false,
   _jointOutstandingCashDates734_:()=>opt.outstanding?[date]:[],_jointUnstartedRetryAllowed734_:()=>!opt.invalidRetry,
   _selectJointRollingDueDate734_:()=>{calls.selected++;return opt.badDue?{date:prior}:{date,policy:window};}
  });
  f.setTriggerError(Error('CONFIRMED_PORT_READINESS_NO_TARGET'));
  return {f,logs,calls};
 }
 for(const name of ['runPortfolioHistoricalBackfill0010','runPortfolioHistoricalBackfill2240']){
  const waiting=build(),out=waiting.f.ctx[name]({triggerUid:'fixture'});
  assert.equal(out.calculationExecuted,false);assert.equal(out.outcome,'SCHEDULED_HISTORY_AWAITING_REVIEWED_TARGET');
  assert.equal(JSON.stringify(out.pendingDates),JSON.stringify([date]));assert.equal(out.verifiedCount,1);
  assert.equal(waiting.logs.at(-1).calculation,'AWAITING_REVIEWED_HISTORY_TARGET');
  assert.equal(waiting.logs.at(-1).recoveryProof,null);assert.equal(waiting.calls.selected,1);
  assert.equal(waiting.f.trigger.length,1);
  const done=build({all:true}),completed=done.f.ctx[name]({triggerUid:'fixture'});
  assert.equal(completed.outcome,'SCHEDULED_HISTORY_NO_PENDING_TARGET');assert.equal(completed.calculationExecuted,false);
  assert.equal(completed.verifiedCount,2);assert.equal(done.calls.selected,0);
  assert.equal(done.logs.at(-1).calculation,'NO_PENDING_HISTORY_TARGET');assert.equal(done.logs.at(-1).recoveryProof,null);
  for(const key of ['partial','expired','badSnapshot','observation','impact','mutation','outstanding','invalidRetry','badDue','badTrigger']){
   const held=build({[key]:true});assert.throws(()=>held.f.ctx[name]({triggerUid:'fixture'}),/READINESS_NO_TARGET/);
   assert.equal(held.logs.at(-1).calculation,'NOT_READY');assert.equal(held.f.trigger.length,1);
  }
 }
 const other=build();
 assert.equal(other.f.ctx._confirmedHistoricalRecoveryStatus734_('runDailyPortfolioClose1900',{}),null);
 assert.equal(other.calls.lease,0);
});

test('incomplete verified NAV collection preserves independent KMB observation; uncertain RAW or Writer never retries',()=>{
 const f=fixture(),ev={triggerUid:'fixture'},events=[],logs=[],nav='runPortfolioMorningKrxBackfill0845',hour='runPendingTradeSnapshotRebuild';
 let rolling='ROLLING_BATCH_INCOMPLETE',replay='VERIFIED_RAW_REPLAY_ONLY',joint='JOINT_CASH_EVIDENCE_HELD',missing='NO_RETAINED_FX_RECEIPT';
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-24T09:00:00+09:00');}};
 f.ctx.console={info:s=>logs.push(JSON.parse(s)),log:s=>logs.push(JSON.parse(s))};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,e,b){events.push(b.preferDependency?'auth':'evaluate');return b.preferDependency?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:b.preferDependency,calculationExecuted:false}:{calculationExecuted:true};}});
 f.ctx._ownerMaintainRollingDomesticPlanGas734_=()=>({outcome:'ROLLING_CURRENT_SELECTED'});
 f.ctx._ownerRunScheduledMarketSourceGas734_=()=>({outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'PROVIDER_UNAVAILABLE'},{outcome:'SOURCE_ONLY'}],replays:[{outcome:replay}]});
 f.ctx._ownerPublishRollingMarketGas734_=()=>({outcome:rolling});
 f.ctx._ownerCollectJointMorningKmbGas734_=(n,e,d)=>{assert.equal(e,ev);assert.equal(d,n===hour?'2026-12-23':undefined);events.push('kmb');return {outcome:'KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED'};};
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{events.push('joint');return {outcome:joint,date:'2026-12-23',missing:[{kind:'fx',reason:missing}]};};
 let r=f.ctx[nav](ev);assert.deepEqual(events,['auth','kmb']);assert.equal(r.calculationExecuted,false);
 assert.equal(logs.findLast(l=>l.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY').jointMorningKmb,'KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED');
 events.length=0;replay='RAW_REPLAY_UNVERIFIED';r=f.ctx[nav](ev);assert.deepEqual(events,['auth']);assert.equal(r.calculationExecuted,false);
 events.length=0;replay='VERIFIED_RAW_REPLAY_ONLY';rolling='ROLLING_PUBLICATION_HELD_OR_UNCERTAIN';r=f.ctx[nav](ev);assert.deepEqual(events,['auth']);assert.equal(r.calculationExecuted,false);
 events.length=0;r=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint','kmb']);assert.equal(r.calculationExecuted,false);
 events.length=0;joint='WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION';r=f.ctx[hour](ev);assert.deepEqual(events,['auth','joint']);assert.equal(r.calculationExecuted,false);
 events.length=0;joint='JOINT_CASH_EVIDENCE_HELD';missing='EXISTING_RATE_CONFLICT';r=f.ctx[hour](ev);assert.ok(!events.includes('kmb'));
});


test('verified hourly joint evidence wait refreshes provisional view without another write or uncertain replay',()=>{
 const f=fixture(),hour='runPendingTradeSnapshotRebuild',ev={triggerUid:'fixture'},events=[];
 let joint='JOINT_CASH_EVIDENCE_HELD',kmb='KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED',now=Date.parse('2026-12-24T09:00:00+09:00');
 f.ctx.Date=class extends Date{static now(){return now;}};
 f.ctx.console={info(){},log(){}};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,e,b){assert.equal(e,ev);events.push(b.preferDependency?'auth':'evaluate');return b.preferDependency?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:b.preferDependency,calculationExecuted:false}:{outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET',calculationExecuted:false};}});
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{events.push('joint');return {outcome:joint,date:'2026-12-23',missing:[{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]};};
 f.ctx._ownerCollectJointMorningKmbGas734_=()=>{events.push('kmb');return {outcome:kmb};};
 f.ctx._ownerRefreshExistingAppDisplay734_=()=>{events.push('display');return {outcome:'DISPLAY_COPY_VERIFIED'};};
 let r=f.ctx[hour](ev);assert.equal(r.calculationExecuted,false);assert.deepEqual(events,['auth','joint','kmb','display']);
 events.length=0;kmb='FX_HELD_OR_UNCERTAIN';r=f.ctx[hour](ev);assert.equal(r.calculationExecuted,false);assert.deepEqual(events,['auth','joint','kmb']);
 events.length=0;joint='WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION';r=f.ctx[hour](ev);assert.equal(r.calculationExecuted,false);assert.deepEqual(events,['auth','joint']);
 events.length=0;joint='JOINT_CASH_EVIDENCE_HELD';kmb='KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED';
 f.ctx._ownerCollectJointMorningKmbGas734_=()=>{events.push('kmb');now+=250000;return {outcome:kmb};};
 r=f.ctx[hour](ev);assert.equal(r.calculationExecuted,false);assert.deepEqual(events,['auth','joint','kmb']);
});

test('owner transaction receipt refresh is read-only; authenticated impact route cannot be invoked as a public command',async()=>{
 const html=fixture().ctx._confirmedDeviceHtml_(),client=html.split('<script>')[1].split('</script>')[0];new vm.Script(client);
 assert.match(client,/values\[13\]=newEventId\(\)/);assert.match(client,/refreshConfirmedLedgerReceipt\(verifiedReceipt\)/);
 assert.match(client,/querySelectorAll\('input,select'\)/);
 const ctx=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-operating-entry.gs.txt',import.meta.url),'utf8'),ctx);
 const cfg={epoch:'e',release:'a'.repeat(64),identity:'owner',triggers:{}};let reads=0,writes=0,lease=false;
 const runtime={readForDevice(){return {};},readMutationImpact(req){assert.equal(lease,true);assert.equal(req.credential,'server-key');assert.equal(req.verifyNext,undefined);reads++;return {scope:'EXISTING_SNAPSHOT_DATES_ONLY',source:{sourceGeneration:3},pendingCount:2};},mutateForDevice(){writes++;},runForDevice(){writes++;},runForHandler(){writes++;}};
 const io={withExecutionLease(fn){lease=true;try{return fn();}finally{lease=false;}},
  readControl(){return {mode:'CONFIRMED',epoch:'e',release:cfg.release,writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0};},
  readOwnerCredential(){return 'server-key';},resolveTarget(){},listOwnerTriggers(){},now(){},hash(){},runNonce(){},handleObservation(){}};
 const entry=ctx._makeConfirmedOperatingEntry_(runtime,cfg,io);
 const req={postData:{type:'application/json',contents:JSON.stringify({action:'readMutationImpact'})}};
 assert.equal(entry.handleHttp(req,()=>true).result.pendingCount,2);
 assert.equal(entry.handleHttp(req,()=>false).ok,false);
 assert.equal(entry.handleHttp({postData:{type:'application/json',contents:JSON.stringify({action:'readMutationImpact',epoch:'e',credential:'server-key'})}}).ok,false);
 assert.equal(entry.handleHttp({postData:{type:'application/json',contents:JSON.stringify({action:'readMutationImpact',verifyNext:true})}},()=>true).ok,false);
 assert.equal(reads,1);assert.equal(writes,0);
 const a=client.indexOf('async function refreshConfirmedLedgerReceipt('),b=client.indexOf("$('googleConnect').onclick",a);
 let message='',calls=0;const v=vm.createContext({checkpoint:['e',1,'d',3,'m'],busy:false,controls(){},message:s=>message=s,page:async first=>{assert.equal(first,true);calls++;},dashboardRead:async req=>{assert.equal(req.action,'readMutationImpact');return {ok:true,result:{scope:'EXISTING_SNAPSHOT_DATES_ONLY',source:{sourceGeneration:3},pendingCount:2}}}});
 vm.runInContext(client.slice(a,b),v);await v.refreshConfirmedLedgerReceipt({generation:3,impactFrom:'2026-12-23'});assert.match(message,/2일 자동 재계산 대기/);assert.equal(calls,1);
 v.dashboardRead=async()=>{throw Error('transport')};await v.refreshConfirmedLedgerReceipt({generation:3,impactFrom:'2026-12-23'});assert.match(message,/재전송하지 말고/);assert.equal(calls,2);
});

test('hourly missing NAV uses exact source-only retry, without a duplicate Writer or mixed FX lane',()=>{
 const f=fixture(),hour='runPendingTradeSnapshotRebuild',e={triggerUid:'fixture'},events=[];
 let outcome='JOINT_CASH_EVIDENCE_HELD',retry='SOURCE_COLLECTION_CHECKED';
 f.ctx.Date=class extends Date{static now(){return Date.parse('2026-12-24T10:00:00+09:00');}};
 f.ctx.console={info(){},log(){}};
 f.ctx._makeConfirmedOperatingEntry_=()=>({handleTrigger(n,ev,b){assert.equal(ev,e);events.push(b.preferDependency?'auth':'evaluate');return b.preferDependency?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:b.preferDependency,calculationExecuted:false}:{outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET',calculationExecuted:false};}});
 f.ctx._ownerExecuteJointScheduledCashGas734_=()=>{events.push('joint');return {outcome,date:'2026-12-23',missing:[{kind:'F00001',reason:'PROVIDER_UNAVAILABLE'}]};};
 f.ctx._ownerRunScheduledMarketSourceGas734_=(n,ev,manual,budget,date)=>{assert.equal(n,hour);assert.equal(ev,e);assert.equal(manual,undefined);assert.equal(date,'2026-12-23');events.push('nav');return {outcome:retry,jobs:[],replays:[]};};
 let r=f.ctx[hour](e);assert.deepEqual(events,['auth','joint','nav']);assert.equal(r.calculationExecuted,false);
 events.length=0;outcome='WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION';r=f.ctx[hour](e);assert.deepEqual(events,['auth','joint']);assert.equal(r.calculationExecuted,false);
 events.length=0;outcome='JOINT_CASH_EVIDENCE_HELD';retry='NO_REVIEWED_SOURCE_JOB';r=f.ctx[hour](e);assert.deepEqual(events,['auth','joint','nav','evaluate']);assert.equal(r.calculationExecuted,false);
});

test('scheduled joint classification retains the known recovery codes without leaking arbitrary payloads',()=>{
 const {ctx}=fixture();
 for(const code of ['JOINT_CASH_SNAPSHOT_DRIFT','CONFIRMED_JOB_COMMIT_READBACK','CONFIRMED_RUNTIME_OBSERVATION_RECEIPT','SNAPSHOT_TRIGGER_OWNER_UNVERIFIED','INPUT_AUTHORITY_BACKUP_DRIFT','INDEPENDENT_WRITER_STALE_HEAD'])
  assert.equal(ctx._confirmedScheduledJointFailure734_({message:code}),code);
 for(const code of ['CONFIRMED_JOB_COMMIT_READBACK:secret','JOINT_PRIVATE_ABC','secret:CONFIRMED_RUNTIME_OBSERVATION_RECEIPT'])
  assert.equal(ctx._confirmedScheduledJointFailure734_({message:code}),'UNCLASSIFIED');
});
