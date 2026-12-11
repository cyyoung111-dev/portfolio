import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {buildConfirmedInstallation,confirmedModules} from './confirmed-installation-package.mjs';
const wrapper=readFileSync(new URL('./confirmed-installation-entry.gs.txt',import.meta.url),'utf8');
function fixture({bound=true,project='fixture'}={}){
 let opened=0,owner=0,trigger=[];
 const cfg={projectId:'fixture'};
 const ctx=vm.createContext({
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
 assert.equal(confirmedModules.length,13);assert.equal(a.inventory.length,14);
 assert.equal(a.packageSha,buildConfirmedInstallation({ownerAdapterSource:adapter}).packageSha);
 assert.notEqual(a.packageSha,b.packageSha);
 assert.equal(a.installed,false);assert.equal(a.authorized,false);assert.equal(a.productionWrites,0);
 const m=JSON.parse(a.files[1].source);assert.equal(m.webapp.access,'MYSELF');
 assert.equal(m.oauthScopes.some(x=>x.includes('spreadsheets')),false);
});
