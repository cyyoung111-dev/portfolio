import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {buildConfirmedInstallation,confirmedModules} from './confirmed-installation-package.mjs';
const wrapper=readFileSync(new URL('./confirmed-installation-entry.gs.txt',import.meta.url),'utf8');
function fixture({bound=true,project='fixture'}={}){
 let opened=0,owner=0,trigger=[];
 const cfg={projectId:'fixture'};
 const ctx=vm.createContext({
  HtmlService:{createHtmlOutput:s=>({setTitle:()=>s})},
  ScriptApp:{getScriptId:()=>project},ContentService:{MimeType:{JSON:'JSON'},createTextOutput:s=>({setMimeType:()=>s})},
  _openConfirmedPortfolioGasRuntime_:()=>{opened++;return {}},
  _makeConfirmedOperatingEntry_:()=>({handleHttp:e=>({ok:true,result:e}),handleTrigger:(n,e)=>{trigger.push([n,e]);return n}}),
  _openConfirmedOwnerInstallationGas_:()=>{owner++;return {}}
 });
 if(bound)ctx._confirmedInstalledOwnerPorts_=()=>({cfg,operatingIo:{},ownerIo:{}});
 vm.runInContext(wrapper,ctx);
 return {ctx,opened:()=>opened,owner:()=>owner,trigger};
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
 assert.equal(confirmedModules.length,14);assert.equal(a.inventory.length,15);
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
 assert.match(page,/독립 포트폴리오/);assert.equal(f.opened(),0);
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
 const fragment=client.slice(client.indexOf('async function transmit()'),client.indexOf("$(\'connect\').onclick"));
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
