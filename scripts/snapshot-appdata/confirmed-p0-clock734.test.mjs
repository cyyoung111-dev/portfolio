import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const hash=s=>createHash('sha256').update(s).digest('hex');
function setup(){
 const c=vm.createContext({});
 for(const n of ['independent-writer-gate','confirmed-input-manifest','confirmed-calculation-coordinator','confirmed-source-publication','confirmed-installation-entry'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),c);
 return c;
}
const date='2026-12-28',now=Date.parse(date+'T01:00:00Z');
const bundle={generation:1,calculationVersion:'test',inputs:Object.fromEntries(['ledger','nav','fundUnits','closingPrices','fx','referenceData'].map(k=>[k,{revision:'r',schema:'v1',origin:'test',asOf:date,marketDates:{KRX:date,US:date,FX:date},confirmed:true,contentSha:hash('[]'),data:[]}]))};
test('same scheduled source and date reuse authenticated receipt in one locked read; reject drift',()=>{
 const c=setup(),credential='a'.repeat(40),epoch='test',kind='DAILY_CLOSE',digest=hash('[]');
 const source=c._confirmedInputManifest_(bundle,hash).source,eventId=c._confirmedInputWorkKey_(epoch,kind,date,source,hash);
 const receipt={eventId,dates:[date],generation:2,source,afterDigest:digest,beforeDigest:digest,batchSha:digest,payloadSha:digest,outcome:'UNCHANGED'};
 let reads=0,calculations=0,writes=0;
 const writer=c._makeConfirmedInputSnapshotWriter_({hash,lock:f=>f(),readState:()=>({schema:1,epoch,generation:2,digest,source,journal:[receipt],rows:[]}),
 readCommittedInputs:()=>{reads++;return bundle;},publish:()=>writes++},{epoch,credentialSha:hash(credential),legacyCredentialSha:hash('old')});
 const co=c._makeConfirmedCalculationCoordinator_(writer,hash,()=>calculations++);
 const req={credential,epoch,kind,date,expectedSource:source,checkpoint:[epoch,2,digest,1,source.manifestSha]};
 assert.equal(co.run(req).reused,true);assert.equal(reads,1);
 assert.throws(()=>co.run({...req,expectedSource:{...source,manifestSha:hash('different')}}),/SOURCE_NOT_READY/);
 assert.throws(()=>co.run({...req,credential:'b'.repeat(40)}),/AUTH_DENIED/);
 assert.equal(calculations,0);assert.equal(writes,0);
});
test('NAV stops after two eligible targets and preserves final receipt check',()=>{
 const c=setup(),handler='runPortfolioMorningKrxBackfill0845',jobs=[21,22,23,24].map(n=>({handler,kind:'NAV',code:'F00001',runDate:date,from:'2026-12-'+n,to:'2026-12-'+n,navObservationThrough:date,calendarEvidenceSha:hash('cal'),runDayStatus:'OPEN',closed:[]}));
 let reads=0;
 c._runIndependentScheduledSource734_({handler,today:date},{hash,now:()=>now,readPlan:()=>({jobs,ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('plan'),expiresAt:now+1000,rollingApproval:true}),readPrior:()=>bundle,readReceipt:()=>{reads++;return null;},saveReceipt(){},collectClose(){},collectNav(){},mayStartProvider:()=>false});
 assert.equal(reads,3);
});
for(const close of [true,false])test(close?'unverified close never enters publisher':'deferred FX publication never advances to next evaluation',()=>{
 const c=setup();let calls=0,pubs=0,collections=0;
 c.Date=class extends Date{static now(){return now;}};
 c._ownerMaintainRollingDomesticPlanGas734_=()=>null;
 c._confirmedInstalledEntry_=()=>({handleTrigger(){calls++;return close?{outcome:'SCHEDULED_SOURCE_FIRST'}:{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'FX'};}});
 c._ownerRunScheduledMarketSourceGas734_=()=>{collections++;return {outcome:'SOURCE_COLLECTION_UNVERIFIED'};};
 c._ownerPublishRollingMarketGas734_=()=>{pubs++;};
 c._ownerRunScheduledKmbFxGas734_=()=>({outcome:'KMB_ROLLING_SOURCE_CHECKED',rollingFxPublication:{outcome:'SCHEDULED_BUDGET_DEFERRED'}});
 const r=c._confirmedInstalledTrigger_(close?'runDailyPortfolioClose1900':'runPortfolioCloseBackfill2210',{});
 assert.equal(collections,close?1:0);assert.equal(pubs,0);assert.equal(calls,1);if(!close)assert.equal(r.outcome,'SCHEDULED_BUDGET_DEFERRED');
});
