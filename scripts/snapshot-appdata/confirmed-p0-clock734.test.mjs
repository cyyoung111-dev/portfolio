import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const hash=s=>createHash('sha256').update(s).digest('hex');
function setup(){
 const c=vm.createContext({});
 for(const n of ['independent-writer-gate','confirmed-input-manifest','confirmed-calculation-coordinator','confirmed-source-publication','confirmed-installation-entry','confirmed-portfolio-runtime','confirmed-operating-entry','trigger-binding'])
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
for(const expire of [false,true])test('hourly locked capture and final time budget '+expire,()=>{
 const c=setup(),epoch='test',handler='runPendingTradeSnapshotRebuild',release=hash('rel'),credential='a'.repeat(40);
 const cfg={epoch,credentialSha:hash(credential),legacyCredentialSha:hash('old'),release,identity:'clock',triggers:{[handler]:{uid:'id',eventType:'CLOCK'}}};
 const source=c._confirmedInputManifest_(bundle,hash).source;
 let reads=0,controls=0,runs=0;
 c._makeConfirmedInputAuthority_=()=>({io:{hash,lock:f=>f(),readState:()=>({schema:1,epoch,generation:1,digest:hash('[]'),source,journal:[],rows:[]}),
 readCommittedInputs:()=>{reads++;return bundle;},publish:()=>assert.fail()}});
 c._makeConfirmedFinancialCalculator_=()=>()=>assert.fail();
 const runtime=c._makeConfirmedPortfolioRuntime_({hash},cfg);
 const entry=c._makeConfirmedOperatingEntry_({...runtime,runForHandler(){runs++;return {calculationExecuted:true};}},cfg,{
 withExecutionLease:f=>f(),readControl(){controls++;return {epoch,release,mode:'CONFIRMED',writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0};},
 resolveTarget:()=>({date,source,confirmed:true,readinessSha:hash('ready')}),readOwnerCredential:()=>credential,
 listOwnerTriggers:()=>[{uid:'id',eventType:'CLOCK',handler}],now:()=>now,hash,runNonce:()=>1,handleObservation:()=>assert.fail()});
 const result=entry.handleTrigger(handler,{triggerUid:'id'},{mayStart:()=>!expire||controls<2});
 assert.equal(runs,expire?0:1);assert.equal(reads,1);
 if(expire)assert.equal(result.outcome,'SCHEDULED_BUDGET_DEFERRED');
 assert.equal('view' in runtime.readMutationImpact({epoch,credential}),false);
});
test('joint clock budget deferral does not signal a failed dependency or retry',()=>{
 const c=setup();let calls=0,joint=0;
 c.Date=class extends Date{static now(){return now;}};
 c._confirmedInstalledEntry_=()=>({handleTrigger(){calls++;return {outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'};}});
 c._ownerExecuteJointScheduledCashGas734_=()=>{joint++;return {outcome:'SCHEDULED_BUDGET_DEFERRED'};};
 const r=c._confirmedInstalledTrigger_('runPendingTradeSnapshotRebuild',{});
 assert.equal(calls,1);assert.equal(joint,1);assert.equal(r.outcome,'SCHEDULED_BUDGET_DEFERRED');
});

for(const [offset,mode,expected,calls] of [
 [7739,'NO_REVIEWED_SOURCE_JOB','NO_REVIEWED_SOURCE_JOB',2],
 [7740,'NO_REVIEWED_SOURCE_JOB','BUDGET_SKIPPED',2],
 [7739,null,'NO_ROUTE',2],
 [7739,'SOURCE_COLLECTION_CHECKED','SOURCE_COLLECTION_CHECKED',1],
 [7739,'private-value','OTHER_OUTCOME',1]
])test('hourly NAV at 182261ms + '+offset+'ms reports '+expected+' without changing admission',()=>{
 const c=setup(),events=[];let t=now,entries=0,nav=0,joint=0;
 c.console={info:s=>events.push(JSON.parse(s)),log:s=>events.push(JSON.parse(s))};
 c.Date=class extends Date{static now(){return t;}};
 c._ownerMaintainRollingDomesticPlanGas734_=undefined;
 c._ownerAdvanceDec18PlanGas734_=undefined;
 c._confirmedInstalledEntry_=()=>({handleTrigger(){
  if(!entries++){t+=offset;return {outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'};}
  t+=31807;return {outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET'};
 }});
 c._ownerExecuteJointScheduledCashGas734_=()=>{joint++;t+=182261;return {
  outcome:'JOINT_CASH_EVIDENCE_HELD',date:'2026-12-24',missing:[{kind:'F00001',reason:'NO_PUBLISHED_ROWS'}]};};
 c._ownerRunScheduledMarketSourceGas734_=()=>{nav++;t+=16825;return mode?{outcome:mode,jobs:[]}:null;};
 c._confirmedInstalledTrigger_('runPendingTradeSnapshotRebuild',{});
 assert.equal(joint,1);assert.equal(entries,calls);assert.equal(nav,offset===7740?0:1);
 assert.equal(events.find(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY').hourlyNavRetry,expected);
 assert.equal(events.some(x=>x.phase==='JOINT_NAV_SOURCE_RETRY'&&x.status==='DEFERRED'),offset===7740);
 assert.ok(!JSON.stringify(events).includes('private-value'));
});
test('hourly joint telemetry isolates lock, journal and selection before a held target',()=>{
 const c=setup(),events=[];
 c._ownerControlRecordGasEnv1680_=()=>({get:k=>k==='confirmed_install_config_v1'?JSON.stringify({projectId:'p',epoch:'e'}):'[]',
  projectId:()=>'p',now:()=>now,withUserLock:f=>f()});
 c._jointCashPolicy734_=()=>null;c._jointOutstandingCashDates734_=()=>[];
 c._selectJointRollingDueDate734_=()=>({outcome:'JOINT_CASH_AWAITING_APPROVED_NAV_DATE'});
 const run=trace=>c._ownerExecuteJointScheduledCashGas734_('runPendingTradeSnapshotRebuild',{},undefined,{trace});
 assert.equal(run((k,s)=>events.push(k+' '+s)).outcome,'JOINT_CASH_AWAITING_APPROVED_NAV_DATE');
 assert.deepEqual(events,['JOINT_LOCK_WAIT','JOINT_JOURNALS','JOINT_TARGET'].flatMap(k=>[k+' STARTED',k+' RETURNED']));
 assert.equal(run(()=>{throw Error('logger');}).outcome,'JOINT_CASH_AWAITING_APPROVED_NAV_DATE');
});
test('NAV held still checks FX and reports separate domestic and FX phases',()=>{
 const c=setup(),events=[],d='2026-12-24',source={n:1};
 c._confirmedInputManifest_=()=>({source});
 const r=c._prepareJointScheduledCashCandidate734_({now:()=>now,jointMark734:(k,s)=>events.push(k+' '+s)}, {},{},d,null,
  {inspect:()=>({source,pending:false,singleWriter:true,controlSha:hash('ctrl'),snapshotDates:[],priorAttempt:'NOT_STARTED'}),
   calculate(){assert.fail();},verifyCloseoutContinuity(){assert.fail();}},
  ()=>({date:d,source,missing:[{kind:'F00001'}]}),()=>({date:d,source,missing:[{kind:'fx'}]}));
 assert.equal(r.outcome,'HELD');assert.equal(r.missing.length,2);
 assert.deepEqual(events,['JOINT_DOMESTIC','JOINT_FX_CLOSEOUT'].flatMap(k=>[k+' STARTED',k+' RETURNED']));
});
test('one plan read per domestic pass, uncached live checks, altered bytes and policy drift rejected',()=>{
 const c=setup(),source={n:1},text='{"kind":"market-source-plan"}',ref={id:'plan',name:'plan',sha:hash(text)},
  policy={rolling:true,body:{planRefs:[ref],expiresAt:now+1000}},d='2026-12-24';
 let reads=0,live=0,fences=0,bad=false,drift=false;
 const env={hash,now:()=>now,readAppData:r=>{if(r.id!=='plan'){live++;return null;}reads++;return {name:r.name,text:bad?'changed':text};}};
 c._confirmedInputManifest_=()=>({source});
 c._jointYearEndPolicy734_=e=>{assert.equal(e,env);return ++fences%2===0&&drift?{...policy,changed:true}:policy;};
 c._jointRollingTargetPlans734_=e=>{e.readAppData(ref);return {closingPrices:ref,F00001:ref,F00002:ref};};
 c._readJointScheduledDomesticCoverage734_=(e,cfg,p,date,rows,archive)=>{
  assert.equal(e.readAppData({...archive.planRef}).text,text);e.readAppData({...ref,id:'other'});
  return {date,source,refs:[],missing:[]};
 };
 const run=()=>c._readJointRollingDomesticCoverage734_(env,{},{},d,true,policy);
 run();run();assert.deepEqual([reads,live,fences],[2,6,4]);
 drift=true;assert.throws(run,/JOINT_ROLLING_POLICY_DRIFT/);
 drift=false;bad=true;assert.throws(run,/JOINT_CASH_EVIDENCE_DIGEST/);
});

function heldHourly734(){
 const c=setup(),d='2026-12-24',source={n:14},events=[],counts={fx:0,nav:0,artifacts:0,pointer:0};
 const state={domestic:false,pointer:'retained',wrong:false};
 c.Date=class extends Date{static now(){return now;}};
 c.console={info:s=>events.push(JSON.parse(s)),log:s=>events.push(JSON.parse(s))};
 c._confirmedInputManifest_=()=>({source});
 const env={now:()=>now,hourlyRolling734:true,jointMark734:(phase,status)=>events.push({phase,status}),
  get(k){assert.equal(k,'confirmed_install_e_joint_auto_kmb_'+d);counts.pointer++;return state.pointer;}};
 const candidate=()=>c._prepareJointScheduledCashCandidate734_(env,{epoch:'e'},{},d,null,
  {inspect:()=>({source,pending:false,singleWriter:true,controlSha:hash('ctrl'),snapshotDates:[],priorAttempt:'NOT_STARTED'}),
   calculate(){assert.fail('unexpected calculation');},verifyCloseoutContinuity(){assert.fail();}},
  ()=>({date:d,source:state.wrong?{n:15}:source,missing:state.domestic?[]:[{kind:'F00002',reason:'PROVIDER_UNAVAILABLE'}]}),
  ()=>{counts.artifacts++;return {date:d,source,missing:[{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]};});
 c._ownerExecuteJointScheduledCashGas734_=()=>{
  const r=candidate();assert.equal(r.publicationAuthorized,false);assert.equal(r.outcome,'HELD');
  return {...r,outcome:'JOINT_CASH_EVIDENCE_HELD'};
 };
 c._ownerMaintainRollingDomesticPlanGas734_=undefined;c._ownerAdvanceDec18PlanGas734_=undefined;
 c._confirmedInstalledEntry_=()=>({handleTrigger(n,e,b){return b.preferDependency?
  {outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'}:{outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET'};}});
 c._ownerCollectJointMorningKmbGas734_=(n,e,date)=>{assert.equal(date,d);counts.fx++;return {outcome:'KMB_WAIT_PENDING_SOURCE'};};
 c._ownerRunScheduledMarketSourceGas734_=(n,e,m,b,date)=>{
  assert.equal(date,d);counts.nav++;return {outcome:'NO_REVIEWED_SOURCE_JOB',jobs:[]};
 };
 const run=()=>{events.length=0;c._confirmedInstalledTrigger_('runPendingTradeSnapshotRebuild',{});
  return events.find(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY');};
 return {run,candidate,state,counts,events,c};
}
test('12/24 KB unavailable with retained FX skips detailed artifacts and preserves no-job summary',()=>{
 const f=heldHourly734(),s=f.run();
 assert.equal(s.hourlyNavRetry,'NO_REVIEWED_SOURCE_JOB');assert.equal(s.marketCollection,'NO_REVIEWED_SOURCE_JOB');
 assert.equal(s.jointFxCloseout,'SKIPPED_DOMESTIC_HELD');
 assert.equal(s.jointHold.date,'2026-12-24');assert.equal(s.jointHold.missing[0].kind,'F00002');
 assert.deepEqual(f.counts,{fx:0,nav:1,artifacts:0,pointer:1});
 assert.ok(f.events.some(x=>x.phase==='JOINT_FX_CLOSEOUT'&&x.status==='SKIPPED_DOMESTIC_HELD'));
});
test('simultaneous NAV/FX gap retains independent FX priority and resumes full checks once domestic is ready',()=>{
 const f=heldHourly734();f.state.pointer=null;
 const both=f.run();assert.equal(both.hourlyNavRetry,'DEFERRED_FOR_FX');assert.equal(both.jointHold.missing.length,2);
 assert.deepEqual(f.counts,{fx:1,nav:0,artifacts:0,pointer:1});
 f.state.domestic=true;
 const fx=f.run();assert.equal(fx.jointFxCloseout,undefined);assert.equal(fx.jointHold.missing.length,1);
 assert.deepEqual(f.counts,{fx:2,nav:0,artifacts:1,pointer:1});
});
test('domestic source drift stops before even a pointer hint',()=>{
 const f=heldHourly734();f.state.wrong=true;
 assert.throws(f.candidate,/CANDIDATE734_SOURCE/);assert.equal(f.counts.pointer,0);assert.equal(f.counts.artifacts,0);
});
test('absent NAV adapter and missing approved job remain distinguishable',()=>{
 const f=heldHourly734();f.c._ownerRunScheduledMarketSourceGas734_=undefined;
 const s=f.run();assert.equal(s.hourlyNavRetry,'NO_ROUTE');assert.equal(s.marketCollection,'NO_ROUTE');assert.equal(f.counts.nav,0);
});

function earlyClock734(close=false){
 const c=setup(),calls=[],events=[],name=close?'runDailyPortfolioClose1900':'runPendingTradeSnapshotRebuild';
 let t=now,entries=0;
 c.Date=class extends Date{static now(){return t;}};
 c.console={info:s=>events.push(JSON.parse(s)),log:s=>events.push(JSON.parse(s))};
 c._ownerControlRecordGasEnv1680_=()=>({});
 c._ownerMaintainRollingDomesticPlanGas734_=undefined;c._ownerAdvanceDec18PlanGas734_=undefined;
 c._confirmedInstalledEntry_=()=>({handleTrigger(){
  if(entries++) {calls.push('evaluation');return {outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET'};}
  return close?{outcome:'SCHEDULED_SOURCE_FIRST'}:{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'};
 }});
 c._ownerRunScheduledMarketSourceGas734_=(h,event,manual,b,target)=>{
  const inbox=h?.mode==='REVIEWED_INBOX_ONLY';
  assert.equal(inbox?h.handler:h,name);assert.equal(manual,undefined);
  calls.push(inbox?'inbox':'close');t+=17000;
  return {outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'SOURCE_ONLY'}],replays:[{outcome:'VERIFIED_RAW_REPLAY_ONLY'}]};
 };
 c._ownerPublishRollingMarketGas734_=()=>({outcome:'JOINT_CASH_EXCLUSIVE'});
 c._ownerExecuteJointScheduledCashGas734_=()=>{calls.push('joint');return {outcome:'VERIFIED_READBACK'};};
 return {c,calls,events,run:()=>c._confirmedInstalledTrigger_(name,{})};
}
test('earlyInbox734 hourly prefetch precedes a single joint readback without generic second evaluation',()=>{
 const f=earlyClock734();assert.equal(f.run().outcome,'VERIFIED_READBACK');
 assert.deepEqual(f.calls,['inbox','joint']);
 assert.equal(f.events.find(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY').earlyNavReplays[0],'VERIFIED_RAW_REPLAY_ONLY');
});
test('earlyInbox734 1900 separates closed source and inbox without authorizing a joint Writer',()=>{
 const f=earlyClock734(true);f.run();assert.deepEqual(f.calls,['close','inbox','evaluation']);
 const g=earlyClock734(true);g.c._ownerPublishRollingMarketGas734_=()=>{throw Error('uncertain');};
 g.run();assert.deepEqual(g.calls,['close']);
});
test('earlyInbox734 uncertain replay cannot reach joint Writer',()=>{
 const f=earlyClock734();f.c._ownerRunScheduledMarketSourceGas734_=()=>({outcome:'SOURCE_COLLECTION_CHECKED',replays:[{outcome:'RAW_REPLAY_UNVERIFIED'}]});
 assert.equal(f.run().outcome,'SCHEDULED_DEPENDENCY_HELD');assert.deepEqual(f.calls,[]);
});

// Clock budget applies to the actual historical/watchdog handlers, regardless
// of their misleading historic names. No production environment is accessed.
for(const handler of ['runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010','runPortfolioCloseWatchdog2030']){
 test('all regular clock roles share bounded admission: '+handler,()=>{
  const c=setup(),calls=[],events=[];let t=now,elapsed=335000;
  c.Date=class extends Date{static now(){return t;}};
  c.console={info:s=>events.push(JSON.parse(s)),log:s=>events.push(JSON.parse(s))};
  c._confirmedInstalledEntry_=()=>({handleTrigger(n,e,b){calls.push('entry');assert.equal(typeof b.mayStart,'function');t+=elapsed;return {outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET'};}});
  c._ownerMaintainRollingDomesticPlanGas734_=()=>{calls.push('plan');return {outcome:'TEST_ONLY'};};
  c._ownerAdvanceDec18PlanGas734_=()=>{calls.push('transition');return {outcome:'TEST_ONLY'};};
  c._confirmedInstalledTrigger_(handler,{});
  assert.deepEqual(calls,['entry']);
  if(handler==='runPortfolioHistoricalBackfill2240')assert.ok(events.some(x=>x.phase==='PLAN_TRANSITION'&&x.status==='DEFERRED'));
  t=now;elapsed=90000;calls.length=0;c._confirmedInstalledTrigger_(handler,{});
  assert.deepEqual(calls,handler==='runPortfolioHistoricalBackfill2240'?['entry','plan','transition']:['entry']);
 });
}
test('authenticated optional clock defers during backup and naturally resumes once it is clear',()=>{
 const c=setup(),handler='runPortfolioCloseWatchdog2030',epoch='test',release=hash('release'),clockUID='clock';
 const cfg={epoch,release,identity:'identity',triggers:{[handler]:{uid:clockUID,eventType:'CLOCK'}}};
 let hold='BACKUP_IN_PROGRESS',work=0,locks=0;const events=[];
 const runtime={readForDevice:()=>assert.fail('no evaluation'),runForDevice:()=>assert.fail(),runForHandler:()=>assert.fail()};
 const io={withExecutionLease:fn=>fn(),withScheduledExecutionLease(fn,b){locks++;assert.equal(typeof b.mayStart,'function');return fn();},
  readControl:()=>({epoch,release,mode:'CONFIRMED',writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0}),
  resolveTarget:()=>assert.fail(),readOwnerCredential:()=>assert.fail(),listOwnerTriggers:()=>[{uid:clockUID,handler,eventType:'CLOCK',source:''}],
  now:()=>now,hash,runNonce:()=>locks,handleObservation(){work++;return {queued:true};},scheduledBackupHoldReason:()=>hold};
 const entry=c._makeConfirmedOperatingEntry_(runtime,cfg,io),budget=()=>({mayStart:()=>true,trace:(p,s)=>events.push([p,s])});
 const b=budget(),r=entry.handleTrigger(handler,{triggerUid:clockUID},b);
 assert.equal(r.outcome,'SCHEDULED_BUDGET_DEFERRED');assert.equal(r.resumeReason,'BACKUP_IN_PROGRESS');assert.equal(r.automaticResumeRequired,true);assert.equal(work,0);
 assert.throws(()=>entry.handleTrigger(handler,{triggerUid:'fake'},budget()),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
 hold=null;assert.equal(b.backupHoldReason(),null);assert.equal(entry.handleTrigger(handler,{triggerUid:clockUID},budget()).result.queued,true);
 assert.equal(work,1);assert.deepEqual(events,[['BACKUP_PRIORITY','DEFERRED']]);
});
test('pre-body lock budget deferral is not authenticated or a successful calculation; real body failure is preserved',()=>{
 const c=setup(),handler='runPendingTradeSnapshotRebuild',cfg={epoch:'test',release:hash('rel'),identity:'clock',triggers:{}};
 let reason='CONFIRMED_SCHEDULE_LOCK_BUDGET_DEFERRED';
 const entry=c._makeConfirmedOperatingEntry_({readForDevice(){},runForDevice(){},runForHandler(){}},cfg,{
  withExecutionLease:f=>f(),withScheduledExecutionLease(){throw Error(reason);},readControl(){assert.fail();},resolveTarget(){},readOwnerCredential(){},
  listOwnerTriggers(){assert.fail();},now:()=>now,hash,runNonce:()=>1,handleObservation(){assert.fail();}});
 const r=entry.handleTrigger(handler,{}, {mayStart:()=>true});
 assert.equal(r.outcome,'SCHEDULED_BUDGET_DEFERRED');assert.equal(r.resumeReason,'TIME_BUDGET_LOCK');assert.equal(r.clockVerified,false);assert.equal(r.calculationExecuted,false);
 reason='CONFIRMED_PORT_BUSY';assert.throws(()=>entry.handleTrigger(handler,{}, {mayStart:()=>true}),/CONFIRMED_PORT_BUSY/);
 reason='WRITE_UNCERTAIN';assert.throws(()=>entry.handleTrigger(handler,{}, {mayStart:()=>true}),/WRITE_UNCERTAIN/);
});

test('mandatory source clocks retain authenticated admission despite optional backup priority',()=>{
 const c=setup(),epoch='test',release=hash('release'),handlers=['runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210'];
 const cfg={epoch,release,identity:'identity',triggers:Object.fromEntries(handlers.map(h=>[h,{uid:h,eventType:'CLOCK'}]))};
 const io={withExecutionLease:f=>f(),readControl:()=>({epoch,release,mode:'CONFIRMED',writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0}),
  resolveTarget:()=>assert.fail(),readOwnerCredential:()=>assert.fail(),listOwnerTriggers:()=>handlers.map(h=>({uid:h,handler:h,eventType:'CLOCK',source:''})),
  now:()=>now,hash,runNonce:()=>1,handleObservation:()=>assert.fail(),scheduledBackupHoldReason:()=>assert.fail('mandatory source clock is independent of optional guard')};
 const entry=c._makeConfirmedOperatingEntry_({readForDevice(){assert.fail();},runForDevice(){assert.fail();},runForHandler(){assert.fail();}},cfg,io);
 for(const [h,b,outcome] of [[handlers[0],{preferCloseSource:true},'SCHEDULED_SOURCE_FIRST'],[handlers[1],{preferDependency:'NAV'},'SCHEDULED_DEPENDENCY_FIRST'],[handlers[2],{preferDependency:'FX'},'SCHEDULED_DEPENDENCY_FIRST']])
  assert.equal(entry.handleTrigger(h,{triggerUid:h},{...b,mayStart:()=>true}).outcome,outcome);
});
test('watchdog with insufficient remaining budget never queues, and entered errors cannot be reclassified as pre-lock deferral',()=>{
 const c=setup(),handler='runPortfolioCloseWatchdog2030',epoch='test',release=hash('rel'),cfg={epoch,release,identity:'id',triggers:{[handler]:{uid:'id',eventType:'CLOCK'}}};
 let badBody=false,queued=0;
 const io={withExecutionLease:f=>f(),readControl(){if(badBody)throw Error('CONFIRMED_SCHEDULE_LOCK_BUDGET_DEFERRED');return {epoch,release,mode:'CONFIRMED',writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0};},
  resolveTarget(){},readOwnerCredential(){},listOwnerTriggers:()=>[{uid:'id',handler,eventType:'CLOCK',source:''}],now:()=>now,hash,runNonce:()=>1,handleObservation(){queued++;}};
 const entry=c._makeConfirmedOperatingEntry_({readForDevice(){},runForDevice(){},runForHandler(){}},cfg,io);
 const r=entry.handleTrigger(handler,{triggerUid:'id'},{mayStart:()=>false});
 assert.equal(r.phase,'OBSERVATION_QUEUE');assert.equal(r.automaticResumeRequired,true);assert.equal(queued,0);
 badBody=true;assert.throws(()=>entry.handleTrigger(handler,{triggerUid:'id'},{mayStart:()=>true}),/CONFIRMED_SCHEDULE_LOCK_BUDGET_DEFERRED/);
});

test('hourly negative NAV receipt preflight rechecks real pointers; positive/change/pending bypass shortcut',()=>{
 const c=setup(),cfg={epoch:'fixture',projectId:'project',cloudAppId:'app',packageSha:hash('pkg')},root='confirmed_install_fixture_';
 const d='2026-12-24',source={sourceGeneration:14,manifestSha:hash('source14')},st={source,pending:false};
 const props=new Map(),files=new Map(),day='2026-12-28',at=Date.parse(day+'T00:00:00+09:00')+60000;
 let time=now,reads=0,drift=false;
 const put=(kind,v)=>{const text=JSON.stringify({...cfg,kind,...v}),sha=hash(text),ref={id:'fixture-'+sha.slice(0,20),name:'portfolio-owner-fixture-'+kind+'-'+sha+'.json',sha};
  files.set(ref.id,{name:ref.name,text});return ref;};
 const key=code=>root+'market_source_'+hash(c._confirmedInputCanonical_({kind:'NAV',code,from:d,to:d}));
 const env={now:()=>time,hash,get:k=>props.get(k)??null,readAppData(ref){reads++;if(drift){drift=false;props.set(root+'control_ref','new-control');}return files.get(ref.id);},
  set(){assert.fail('no writes');},create(){assert.fail('no creates');}};
 const jobs=['F00001','F00002'].map(code=>({kind:'NAV',code,from:d,to:d,runDate:day,runDayStatus:'OPEN',handler:'runPortfolioMorningKrxBackfill0845',closed:[]}));
 const plan=put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:true,notBefore:at-86400000,expiresAt:now+86400000,jobs});
 const selected={date:d,policy:{rolling:true,yearEnd:true,body:{expiresAt:now+86400000,planShas:[plan.sha]}},navPlanRefs:{F00001:plan,F00002:plan}};
 function receipt(code,outcome,patch={}){const job={kind:'NAV',code,from:d,to:d},jobSha=hash(c._confirmedInputCanonical_(job));
  props.set(key(code),JSON.stringify(put('market-source-result',{planSha:plan.sha,source,job,jobSha,scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,
   observedAt:at,outcome,result:{outcome},...patch}))); }
 const run=()=>c._jointHourlyNavReceiptHold734_(env,cfg,selected,st);
 assert.deepEqual(JSON.parse(JSON.stringify(run().missing)),[{kind:'F00001',reason:'SOURCE_RECEIPT_MISSING'},{kind:'F00002',reason:'SOURCE_RECEIPT_MISSING'},{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]);assert.equal(reads,0);
 props.set(root+'joint_auto_kmb_'+d,'existing-pointer-not-verified');
 receipt('F00001','SOURCE_ONLY');receipt('F00002','PROVIDER_UNAVAILABLE');
 assert.deepEqual(JSON.parse(JSON.stringify(run().missing)),[{kind:'F00002',reason:'PROVIDER_UNAVAILABLE'}]);assert.equal(reads,3);
 receipt('F00002','SOURCE_ONLY');assert.equal(run(),null,'newly positive pointer immediately bypasses hold');
 receipt('F00002','NO_PUBLISHED_ROWS');assert.equal(run().missing[0].reason,'NO_PUBLISHED_ROWS');
 receipt('F00002','PROVIDER_UNAVAILABLE',{source:{...source,sourceGeneration:13}});assert.equal(run(),null,'wrong generation needs full replay verification');
 receipt('F00002','PROVIDER_UNAVAILABLE');drift=true;assert.equal(run(),null,'control pointer drift must fall back');
 props.set(root+'joint_market734_'+d,'{"state":"STARTED"}');assert.equal(run(),null,'existing journal never skipped');
 props.delete(root+'joint_market734_'+d);st.pending=true;assert.equal(run(),null);st.pending=false;
 time=selected.policy.body.expiresAt;assert.equal(run(),null,'expiry is not a renewed admission');
});

test('reviewed early close source-only plan: exact release window, one attempt, normal receipt reuse and no unapproved route',()=>{
 const c=setup(),cfg={epoch:'e',projectId:'p',cloudAppId:'a',packageSha:hash('pkg')},d='2026-12-28';
 const at=x=>Date.parse(d+'T'+x+':00+09:00'),base={date:d,status:'OPEN',calendarEvidenceSha:hash('calendar'),
  session:{date:d,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')},
  nhUnadjustedReviewed:true,nhContractSha:hash('NH exact'),navStatus:'UNVERIFIED'};
 const option={verified:true,earliestAt:at('16:00'),latestAt:at('18:30'),releaseEvidenceSha:hash('reviewed release original')};
 const mk=r=>c._prepareRollingDomesticPlan734_(cfg,{from:d,to:d},[r],hash);
 assert.throws(()=>mk({...base,earlyCloseObservation:{...option,earliestAt:at('15:30')}}),/EARLY_CLOSE_SCOPE/);
 assert.throws(()=>mk({...base,earlyCloseObservation:{...option,latestAt:at('19:00')}}),/EARLY_CLOSE_SCOPE/);
 assert.throws(()=>mk({...base,earlyCloseObservation:{...option,verified:false}}),/EARLY_CLOSE_SCOPE/);
 assert.throws(()=>mk({...base,status:'CLOSED',earlyCloseObservation:option}),/EARLY_CLOSE_SCOPE/);
 const candidate=mk({...base,earlyCloseObservation:option});
 assert.notEqual(candidate.candidateSha,mk(base).candidateSha);
 let plan={...candidate.plan,ownerReviewed:true,rollingApproval:true,receiptSha:hash('plan')},clock=at('15:59'),receipt=null,claims=0,calls=0,saves=0,allow=true,response='SOURCE_ONLY';
 c._independentDomesticCloseCodes734_=()=>['005930'];
 const io={hash,now:()=>clock,readPlan:()=>plan,readPrior:()=>bundle,readReceipt:()=>receipt,
  claimEarlyCloseAttempt(){claims++;return allow;},collectClose(r,j){calls++;assert.equal(r.date,d);assert.equal(j.handler,'runDailyPortfolioClose1900');return {outcome:response,confirmed:false,sourceEvidenceVerified:false};},
  collectNav(){assert.fail('NAV not part of this lane');},saveReceipt(key,v){saves++;receipt={...v,receiptSha:hash('r'+saves)};return receipt.receiptSha;}};
 const run=()=>c._runIndependentScheduledSource734_({today:d,handler:'runPendingTradeSnapshotRebuild',earlyCloseOnly:true},io);
 assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');assert.equal(calls,0);
 clock=at('16:59');plan={...mk(base).plan,ownerReviewed:true,rollingApproval:true,receiptSha:hash('plan')};
 assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');assert.equal(calls,0);
 plan={...candidate.plan,ownerReviewed:true,rollingApproval:true,receiptSha:hash('plan')};
 assert.equal(run().jobs[0].outcome,'SOURCE_ONLY');assert.equal(receipt.observationRoute,'runPendingTradeSnapshotRebuild');assert.equal(receipt.earlyCloseEvidenceSha,option.releaseEvidenceSha);
 assert.deepEqual([claims,calls,saves],[1,1,1]);
 assert.equal(run().jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');assert.deepEqual([claims,calls,saves],[1,1,1]);
 clock=at('19:30');assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');assert.equal(c._runIndependentScheduledSource734_({today:d,handler:'runDailyPortfolioClose1900'},io).jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');assert.equal(calls,1);
 clock=at('17:59');receipt=null;allow=false;assert.equal(run().jobs[0].outcome,'EARLY_CLOSE_WAIT_REGULAR');assert.equal(calls,1);
 allow=true;response='PROVIDER_UNAVAILABLE';assert.equal(run().jobs[0].outcome,response);assert.equal(calls,2);
 assert.equal(run().jobs[0].outcome,'EARLY_CLOSE_WAIT_REGULAR');assert.equal(calls,2);
 assert.throws(()=>c._runIndependentScheduledSource734_({today:d,handler:'runDailyPortfolioClose1900',earlyCloseOnly:true},io),/EARLY_CLOSE_SCOPE/);
});

test('fresh exact NAV receipt rechecks joint once while unverified/unchanged/short budget cannot',()=>{
 for(const flavor of ['fresh','missing-replay','unchanged','short','persisted']){
  const c=setup(),events=[];let t=now,joints=0,entry=0,source=0;
  c.Date=class extends Date{static now(){return t;}};
  c.console={info:x=>events.push(JSON.parse(x)),log:x=>events.push(JSON.parse(x))};
  c._confirmedInstalledEntry_=()=>({handleTrigger(){entry++;return {outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'};}});
  c._ownerExecuteJointScheduledCashGas734_=()=>{joints++;t+=flavor==='short'?145000:3000;return joints===1?
   {outcome:'JOINT_CASH_EVIDENCE_HELD',date:'2026-12-24',missing:[{kind:'F00002',reason:'PROVIDER_UNAVAILABLE'}]}:
   flavor==='persisted'?{outcome:'PERSISTED_EVALUATION_REQUIRED'}:{outcome:'VERIFIED_READBACK',publicationSha:hash('pub'),dates:['2026-12-24']};};
  c._ownerRunScheduledMarketSourceGas734_=(handler)=>{if(typeof handler!=='string')return null;source++;return {outcome:'SOURCE_COLLECTION_CHECKED',
   jobs:[{jobSha:'j',outcome:flavor==='unchanged'?'SOURCE_ALREADY_COLLECTED':'SOURCE_ONLY'}],
   replays:flavor==='missing-replay'?[]:[{jobSha:'j',outcome:'VERIFIED_RAW_REPLAY_ONLY',reused:flavor==='unchanged'}]};};
  const r=c._confirmedInstalledTrigger_('runPendingTradeSnapshotRebuild',{});
  assert.equal(entry,1);assert.equal(source,1);assert.equal(joints,['fresh','persisted'].includes(flavor)?2:1,flavor);
  assert.equal(r.outcome,flavor==='fresh'?'VERIFIED_READBACK':'SCHEDULED_DEPENDENCY_HELD');
  const summary=events.find(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY');
  assert.equal(summary.jointAfterSource,['fresh','persisted'].includes(flavor)?'NAV_RECEIPT_RECHECK':flavor==='short'?'DEFERRED_TIME_BUDGET':undefined);
 }
});

test('new verified joint source commit may evaluate and verify in same natural clock only with independent budget',()=>{
 const c=setup(),d='2026-12-24',from={sourceGeneration:13,manifestSha:hash('from')},to={sourceGeneration:14,manifestSha:hash('to')},
 intent={date:d,expectedSource:from,nextSource:to,reviewSha:hash('review'),evidenceSha:hash('evidence'),controlSha:hash('control'),policySha:hash('policy'),impacts:[{date:d,rowsSha:hash('row')}]};
 for(const budgetEnough of [false,true]){
  let journal=null,live=from,publishes=0,evals=0,done=false;
  const receipt={verified:true,source:to,reviewSha:intent.reviewSha,publicationSha:hash('pub'),dates:[d]};
  const io={budget:{scheduled:true,allowInlineJointEvaluation:true,mayStart:ms=>ms!==195000||budgetEnough},
   readJournal:()=>journal,writeJournal:x=>{journal=x;},inspect:()=>({pending:false,singleWriter:true,source:live,controlSha:intent.controlSha}),
   inspectCommit:()=>receipt,verifyAdmission:()=>true,canEvaluate:()=>true,
   publish(){publishes++;live=to;},readImpact:()=>({verified:true,source:to,publicationSha:receipt.publicationSha,checks:[{date:d,state:done?'VERIFIED':'PENDING',...(done?{rowsSha:intent.impacts[0].rowsSha}:{})}]}),
   evaluate(){evals++;done=true;},now:()=>now};
  const r=c._runJointScheduledOutcome734_(d,intent,io);
  assert.equal(r.outcome,budgetEnough?'VERIFIED_READBACK':'PERSISTED_EVALUATION_REQUIRED');
  assert.equal(publishes,1);assert.equal(evals,budgetEnough?1:0);
  assert.equal(journal.state,budgetEnough?'VERIFIED_READBACK':'PERSISTED');
  assert.equal(c._runJointScheduledOutcome734_(d,null,io).outcome,budgetEnough?'ALREADY_VERIFIED':'VERIFIED_READBACK');
  assert.equal(publishes,1);assert.equal(evals,1);
 }
});

test('hourly early close runs only on safe clock; verified replay enables normal private display, no direct publication',()=>{
 for(const flavor of ['ready','uncertain','before','after','budget']){
  const c=setup(),logs=[],calls=[];let n=0,t=Date.parse('2026-12-28T'+(flavor==='before'?'15:59':flavor==='after'?'19:01':'16:59')+':00+09:00');
  c.Date=class extends Date{static now(){return t;}};
  c.console={info:x=>logs.push(JSON.parse(x)),log:x=>logs.push(JSON.parse(x))};
  c._confirmedInstalledEntry_=()=>({handleTrigger(){n++;return n===1?{outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'}:{outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET'};}});
  c._ownerExecuteJointScheduledCashGas734_=()=>{if(flavor==='budget')t+=140000;return {outcome:flavor==='uncertain'?'WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION':'JOINT_CASH_AWAITING_APPROVED_NAV_DATE'};};
  c._ownerRunScheduledMarketSourceGas734_=mode=>{calls.push(mode.mode);return mode.mode==='REVIEWED_EARLY_CLOSE_ONLY'?{outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{jobSha:'j',outcome:'SOURCE_ONLY'}],replays:[{jobSha:'j',outcome:'VERIFIED_RAW_REPLAY_ONLY'}]}:null;};
  c._ownerRefreshExistingAppDisplay734_=()=>({outcome:'DISPLAY_COPY_VERIFIED',date:'2026-12-28'});
  c._confirmedInstalledTrigger_('runPendingTradeSnapshotRebuild',{});
  assert.equal(calls.filter(x=>x==='REVIEWED_EARLY_CLOSE_ONLY').length,flavor==='ready'?1:0,flavor);
  if(flavor==='ready')assert.equal(logs.find(x=>x.kind==='CONFIRMED_SCHEDULED_PHASE_SUMMARY').earlyClose,'SOURCE_COLLECTION_CHECKED');
  if(flavor==='uncertain')assert.equal(logs.some(x=>x.kind==='CONFIRMED_DISPLAY_COPY'),false);
 }
});

test('exact new FX receipt immediately rechecks same date only when NAV is not also missing',()=>{
 for(const flavor of ['fx-only','mixed','wrong-date','unverified']){
  const c=setup(),events=[];let j=0,fx=0,nav=0;
  c.Date=class extends Date{static now(){return now;}};
  c.console={info:x=>events.push(JSON.parse(x)),log:x=>events.push(JSON.parse(x))};
  c._confirmedInstalledEntry_=()=>({handleTrigger(){return {outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'};}});
  c._ownerExecuteJointScheduledCashGas734_=()=>++j===1?{outcome:'JOINT_CASH_EVIDENCE_HELD',date:'2026-12-24',
   missing:[{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'},...(flavor==='mixed'?[{kind:'F00002',reason:'NO_PUBLISHED_ROWS'}]:[])]}:{outcome:'VERIFIED_READBACK'};
  c._ownerRunScheduledMarketSourceGas734_=h=>{if(typeof h==='string')nav++;return null;};
  c._ownerCollectJointMorningKmbGas734_=()=>{fx++;return {outcome:flavor==='unverified'?'KMB_AWAITING_OFFICIAL_PUBLICATION':'KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED',targetDate:flavor==='wrong-date'?'2026-12-23':'2026-12-24'};};
  c._confirmedInstalledTrigger_('runPendingTradeSnapshotRebuild',{});
  assert.equal(j,flavor==='fx-only'?2:1);assert.equal(fx,1);assert.equal(nav,0);
 }
});

test('normal close with exact early retained receipt can wait, uncertain inbox and mismatched replay never skip a required stage',()=>{
 for(const flavor of ['retained','mismatch','uncertain']){
  const c=setup(),clock=Date.parse('2026-12-28T19:39:00+09:00'),events=[];let calls=0,marker;
  c.Date=class extends Date{static now(){return clock;}};
  c.console={info:x=>events.push(JSON.parse(x)),log:x=>events.push(JSON.parse(x))};
  c._confirmedInstalledEntry_=()=>({handleTrigger(h,e,budget){calls++;if(calls===1)return {outcome:'SCHEDULED_SOURCE_FIRST'};
   marker=budget.reviewedTargetWait;return {outcome:'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET'};}});
  c._ownerMaintainRollingDomesticPlanGas734_=()=>({outcome:'ROLLING_CURRENT_SELECTED'});
  c._ownerControlRecordGasEnv1680_=()=>assert.fail('clock wrapper only');
  c._ownerPublishRollingMarketGas734_=()=>({outcome:'JOINT_CASH_EXCLUSIVE'});
  c._ownerRunScheduledMarketSourceGas734_=h=>typeof h==='string'?{outcome:'SOURCE_COLLECTION_CHECKED',
   jobs:[{jobSha:'j',outcome:'SOURCE_ALREADY_COLLECTED',earlyCloseRetained:true}],replays:[{jobSha:flavor==='mismatch'?'other':'j',outcome:'VERIFIED_RAW_REPLAY_ONLY'}]}:
   flavor==='uncertain'?{outcome:'SOURCE_COLLECTION_UNVERIFIED'}:{outcome:'NO_REVIEWED_SOURCE_JOB'};
  c._confirmedInstalledTrigger_('runDailyPortfolioClose1900',{});
  assert.equal(calls,flavor==='uncertain'?1:2);
  assert.equal(marker,flavor==='retained'?'CLOSE':undefined);
 }
});

function conflict734(mode='conflict',elapsed=65139){
 const f=heldHourly734(),c=f.c,day='2026-12-28',start=Date.parse('2026-12-29T10:59:08+09:00');
 let clock=start;
 const calls=[];
 c._confirmedInstalledPorts_=()=>({cfg:{},ownerIo:{withVerifiedReadFence:fn=>fn()}});
 c._confirmedInputGasPort_=()=>({lock(fn){if(mode==='lateLock')throw Error('BUSY');return fn();},
  getPending:()=>mode==='latePending'?{revision:1}:null});
 c.Date=class extends Date{static now(){return clock;}};
 c._confirmedInstalledEntry_=()=>({handleTrigger(n,e,b){
  calls.push('entry');
  if(mode==='backup')b.backupHoldReason=()=>calls.includes('fx')?'BACKUP_IN_PROGRESS':null;
  return {outcome:'SCHEDULED_DEPENDENCY_FIRST',dependency:'JOINT_RECOVERY'};
 }});
 c._ownerExecuteJointScheduledCashGas734_=()=>{
  calls.push('joint');clock+=elapsed-21404;
  return {outcome:'JOINT_CASH_EVIDENCE_HELD',date:day,fxCloseoutSkipped:true,missing:[
   {kind:'closingPrices',reason:'SOURCE_OR_PLAN_REPLAY_REQUIRED'},{kind:'F00001',reason:'SOURCE_OR_PLAN_REPLAY_REQUIRED'},
   ...(mode==='noNav'?[]:[{kind:'F00002',reason:'SOURCE_RECEIPT_MISSING'}]),{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]};
 };
 c._ownerCollectJointMorningKmbGas734_=(name,event,target)=>{
  calls.push('fx');clock+=21404;
  if(mode==='busy')throw Error('OWNER_STAGE_BUSY');
  return {outcome:mode==='pending'?'KMB_WAIT_PENDING_SOURCE':mode==='verified'?'KMB_PRIOR_DAY_OFFICIAL_RAW_VERIFIED':
   mode==='unknown'?'FX_HELD_OR_UNCERTAIN':mode==='unpublished'?'KMB_AWAITING_OFFICIAL_PUBLICATION':mode==='closed'?'FX_CLOSED_NO_ROW':mode==='gap'?'FX_CATCHUP_INCOMPLETE':mode==='rateConflict'?'EXISTING_RATE_CONFLICT':'CALENDAR_CONFLICT',
   targetDate:mode==='wrongDay'?'2026-12-24':target,linked:mode==='linked',...(mode==='extra'?{rawRef:{}}:{})};
 };
 c._ownerRunScheduledMarketSourceGas734_=(name,event,manual,b,target)=>{
  calls.push('nav:'+target);
  if(mode==='noJob')return {outcome:'NO_REVIEWED_SOURCE_JOB',jobs:[]};
  if(mode==='navError')throw Error('LOCK');
  return {outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'SOURCE_ONLY',jobSha:'nav'}],
   replays:[{jobSha:'nav',outcome:'VERIFIED_RAW_REPLAY_ONLY',reused:false}]};
 };
 return {calls,run:f.run,c};
}
test('734 calendar conflict yields once to approved exact hourly NAV and keeps publication held',()=>{
 for(const mode of ['conflict','noJob','navError']){
  const f=conflict734(mode),s=f.run();
  assert.deepEqual(f.calls,['entry','joint','fx','nav:2026-12-28']);
  assert.equal(s.jointMorningKmb,'CALENDAR_CONFLICT');
  assert.equal(s.hourlyNavRetry,mode==='conflict'?'SOURCE_COLLECTION_CHECKED':mode==='noJob'?'NO_REVIEWED_SOURCE_JOB':'SOURCE_COLLECTION_UNVERIFIED');
 }
});
test('734 independently eligible NAV is not starved by exact nonpublishing FX waits or verified source retention',()=>{
 for(const mode of ['unpublished','closed','gap','rateConflict','verified']){
  const f=conflict734(mode),s=f.run();
  assert.deepEqual(f.calls,['entry','joint','fx','nav:2026-12-28'],mode);
  assert.equal(s.hourlyNavRetry,'SOURCE_COLLECTION_CHECKED',mode);
  assert.equal(s.jointPublication,'JOINT_CASH_EVIDENCE_HELD',mode);
  assert.equal(s.sourceDependency.fxState,{unpublished:'NOT_PUBLISHED',closed:'CLOSED_NO_ROW',gap:'PREVIOUS_GAP_HELD',rateConflict:'INPUT_CONFLICT',verified:'RAW_VERIFIED'}[mode]);
  assert.equal(s.sourceDependency.sourceOnly,true);
  assert.equal(s.sourceDependency.otherHeld,true);
 }
});
test('734 common dependency decision fails closed across source date, pending, unknown and missing target combinations',()=>{
 const c=setup(),day='2026-12-29',at=Date.parse(day+'T10:59:00+09:00'),target='2026-12-28';
 const held={outcome:'JOINT_CASH_EVIDENCE_HELD',date:target,fxCloseoutSkipped:true,missing:[{kind:'F00002',reason:'SOURCE_RECEIPT_MISSING'},{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]};
 const safe={outcome:'KMB_AWAITING_OFFICIAL_PUBLICATION',targetDate:target,linked:false};
 for(const [joint,fx,runDay] of [[held,{...safe,targetDate:'2026-12-24'},day],[held,{...safe,linked:true},day],
  [held,{...safe,extra:'unverified'},day],[held,{...safe,outcome:'FX_HELD_OR_UNCERTAIN'},day],[held,{outcome:'KMB_WAIT_PENDING_SOURCE'},day],
  [held,{outcome:'SCHEDULED_BUDGET_DEFERRED'},day],[held,safe,'2026-12-28'],[{...held,fxCloseoutSkipped:false},safe,day],
  [{...held,date:'2026-12-32'},safe,day],[{...held,missing:[{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]},safe,day],
  [{...held,outcome:'JOINT_CASH_HELD_OR_UNCERTAIN'},safe,day]])
  assert.equal(c._confirmedHourlyDependency734_(joint,fx,runDay,at).sourceOnly,false);
 assert.equal(c._confirmedHourlyDependency734_(held,safe,day,at).sourceOnly,true);
});
test('734 calendar conflict does not bypass pending, uncertain, date, lock or budget gates',()=>{
 for(const mode of ['busy','pending','latePending','lateLock','unknown','wrongDay','linked','extra','noNav','backup','time']){
  const f=conflict734(mode,mode==='time'?190001:65139),s=f.run();
  assert.deepEqual(f.calls,['entry','joint','fx'],mode);
  if(mode==='latePending')assert.equal(s.hourlyNavRetry,'PENDING_WRITE_HELD');
  if(mode==='lateLock')assert.equal(s.hourlyNavRetry,'FENCE_UNVERIFIED');
 }
});
test('734 independent source receipts resume through the next natural joint entry, without a generic or duplicate Writer',()=>{
 const f=conflict734('unpublished'),c=f.c;let retained=false,fxRetained=false,jointReads=0,writes=0;
 c._ownerExecuteJointScheduledCashGas734_=()=>{
  f.calls.push('joint');jointReads++;
  if(retained&&fxRetained){writes++;return {outcome:'VERIFIED_READBACK',readbackVerified:true};}
  return {outcome:'JOINT_CASH_EVIDENCE_HELD',date:'2026-12-28',fxCloseoutSkipped:true,missing:[
   {kind:'F00002',reason:'SOURCE_RECEIPT_MISSING'},{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]};
 };
 const source=c._ownerRunScheduledMarketSourceGas734_;
 c._ownerRunScheduledMarketSourceGas734_=(...args)=>{const r=source(...args);retained=true;return r;};
 const first=f.run();assert.equal(first.jointPublication,'JOINT_CASH_EVIDENCE_HELD');assert.equal(writes,0);
 assert.deepEqual(f.calls,['entry','joint','fx','nav:2026-12-28']);
 // Separate exact FX evidence becomes available before the next natural clock.
 fxRetained=true;f.calls.length=0;
 const second=f.run();assert.equal(second.jointPublication,'VERIFIED_READBACK');assert.equal(jointReads,2);assert.equal(writes,1);
 assert.deepEqual(f.calls,['entry','joint']);
});
test('734 calendar conflict preserves real hourly supplier opt-in, exact day and provider calendar',()=>{
 const f=conflict734(),h='runPendingTradeSnapshotRebuild',today='2026-12-29',target='2026-12-28';
 const job={kind:'NAV',code:'F00002',handler:'runPortfolioMorningKrxBackfill0845',runDate:today,runDayStatus:'OPEN',
  navRetryOnHourly:true,navObservationThrough:today,providerOpenDates:[today],from:target,to:target};
 const jobs=[job,{...job,navRetryOnHourly:false},{...job,providerOpenDates:[]},{...job,kind:'CLOSE'},
  {...job,from:today,to:today,sameDayObservation:false}];
 assert.equal(f.c._scheduledMarketJobs734_({jobs},h,today).length,0);
 const selected=f.c._scheduledMarketJobs734_({jobs,rollingApproval:{}},h,today);
 assert.equal(selected.length,1);assert.equal(selected[0],job);
 for(let i=0;i<3;i++)f.run();
 assert.equal(f.calls.filter(s=>s==='nav:'+target).length,3);
 assert.equal(f.calls.filter(s=>s==='joint').length,3);
});
test('734 calendar conflict reports earliest date and side without quoting provider or stored values',()=>{
 const c=setup(),events=[];
 vm.runInContext(readFileSync(new URL('./confirmed-owner-kmb-collector.gs.txt',import.meta.url),'utf8'),c);
 c.Utilities={formatDate:()=> '2026-12-29'};c.console={info:s=>events.push(JSON.parse(s))};
 const target='2026-12-28',first='2026-12-21',closed=['2026-12-25'],header=['일자','매매기준율'];
 for(const side of ['EXISTING','PROVIDER','BOTH']){
  const old=side==='PROVIDER'?[]:[['2026-12-25','USD',1234.56,'synthetic','MAR']];
  const rows=side==='EXISTING'?[header]:[header,['2026/12/25',1234.56]];
  const plan=c._planKmbMarCatchup734_(target,old,rows,first,closed,'2026-12-29');
  assert.equal(plan.write,false);assert.equal(plan.status,'CALENDAR_CONFLICT');
  c._ownerCollectKmbMar734_=()=>plan;
  assert.equal(c._ownerCollectKmbDatedMar734_(target,old,closed,()=>assert.fail()).status,'CALENDAR_CONFLICT');
  assert.deepEqual(events.pop(),{kind:'KMB_MAR_CALENDAR_CONFLICT',target,date:closed[0],count:1,side,targetClosed:false});
 }
});
