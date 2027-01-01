import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const ctx=vm.createContext({get ScriptApp(){throw Error('LIVE SCRIPT');},get Drive(){throw Error('LIVE DRIVE');},get UrlFetchApp(){throw Error('LIVE URL');}});
for(const f of ['confirmed-input-manifest','trigger-binding','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-schedule','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),ctx);
const plan=clone(vm.runInContext('CONFIRMED_REGULAR_SCHEDULES_',ctx)).concat({handler:'runConfirmedPortableBackup2230',hour:22,minute:30});
function fixture(){
 const now=Date.parse('2026-12-29T17:00:00+09:00'),identity={epoch:'fixtureEpoch',projectId:'fixtureProject',cloudAppId:'fixtureApp'};
 const regular=plan.map((p,i)=>({handler:p.handler,uid:'fixture-u'+i,eventType:'CLOCK',source:''}));
 const control={handler:'ownerRefreshSingleWriterClock734',uid:'fixture-control',eventType:'CLOCK',source:''};
 const cfg={...identity,identity:'fixture-owner',triggers:Object.fromEntries(regular.map(t=>[t.handler,{uid:t.uid,eventType:t.eventType,source:t.source}]))};
 const renewal={...identity,uid:control.uid},inventory=[...regular,control];
 let actual=inventory,registry=cfg.triggers,verified=null,clock=now,authority=true,hints=[],pending=false,actualPending=false,mayStart=true;
 const count={inventory:0,activation:0,fence:0,authority:0,recovery:0,queue:0};
 const io={scope:'C734_SCHEDULE_FIXTURE_ONLY',hash,now:()=>clock,runNonce:()=>'fixture-nonce',listOwnerTriggers(){count.inventory++;return clone(actual);},
  readRegistry:()=>clone(registry),readRenewalRegistry:()=>clone(renewal),readVerifiedActivation(){count.activation++;return clone(verified);},
  verifyExistingExclusionAndControl(){count.fence++;return authority;},readDueHints:()=>clone(hints),readPendingHint:()=>pending,mayStart:()=>mayStart,
  readCurrentAuthority(){count.authority++;return {pending:actualPending,source:{manifestSha:hash('source')},head:{id:'head'}};},
  recoverPending(){count.recovery++;return {outcome:'FIXTURE_RECOVERY'};},
  runDateQueue(date,bound,a,budget){count.queue++;assert.equal(budget,2);assert.equal(bound.triggerUid,regular[0].uid);return {actions:[{key:date+'a'},{key:date+'b'}]};}};
 const migration=ctx._prepareConfirmedC734ScheduleMigration_(cfg,inventory,renewal,io);
 const activation={scope:'C734_SCHEDULE_REHEARSAL_ONLY',ownerReviewed:true,baselineSha:migration.baselineSha,targetSha:migration.targetSha,
  policySha:hash('policy'),controlSha:hash('control'),sourceConsumerSha:hash('consumer'),notBefore:now-1,expiresAt:now+3600000,rebindings:clone(migration.requiredRebindings)};
 actual=clone(migration.targetInventory);registry=clone(migration.targetCfg.triggers);verified=clone(activation);
 const event={triggerUid:regular[0].uid};
 return {cfg,inventory,renewal,migration,activation,event,io,count,now,pre:(i=inventory,r=renewal)=>ctx._prepareConfirmedC734ScheduleMigration_(cfg,i,r,io),
  gate:(a=activation,e=event)=>ctx._confirmConfirmedC734Dispatcher_(migration,a,e,io),
  run:()=>ctx._runConfirmedC734ScheduledRehearsal_(migration,activation,event,io),setActual:v=>actual=v,setVerified:v=>verified=v,setClock:v=>clock=v,
  setAuthority:v=>authority=v,setHints:v=>hints=v,setPending:v=>pending=v,setActualPending:v=>actualPending=v,setBudget:v=>mayStart=v};
}
test('C migration real legacy inventory checker 8 regular + renewal -> existing hourly/backup/renewal, no UID fabrication',()=>{
 const q=fixture(),m=q.migration;assert.equal(m.removed.length,6);assert.equal(m.retained.length,3);
 assert.deepEqual(clone(m.retained.map(x=>x.uid)).sort(),['fixture-control','fixture-u0','fixture-u7']);
 assert.equal(m.runtimeEnabled,false);assert.equal(m.rollback.deletedUidsReusable,false);assert.equal(m.rollback.recreate.length,6);
});
test('C migration rejects duplicate/unknown/missing clock and mixed epoch control',()=>{
 const q=fixture();assert.throws(()=>q.pre(q.inventory.slice(0,8)),/CONTROL_CLOCK/);
 assert.throws(()=>q.pre([...q.inventory.slice(0,8),{...q.inventory[8],uid:q.inventory[0].uid}]),/CONTROL_CLOCK/);
 assert.throws(()=>q.pre(q.inventory,{...q.renewal,epoch:'other'}),/CONFIG/);
 assert.throws(()=>q.pre(q.inventory.map((v,i)=>i===2?{...v,handler:'unknown'}:v)),/OWNER_SCHEDULE_INVENTORY/);
});
test('C clock requires exact retained actual event, rejects removed route and old approval',()=>{
 const q=fixture();assert.equal(q.gate().handler,'runPendingTradeSnapshotRebuild');
 assert.throws(()=>q.gate(q.activation,{triggerUid:q.inventory[1].uid}),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
 assert.throws(()=>q.gate({...q.activation,targetSha:q.migration.baselineSha}),/APPROVAL/);
 q.setActual(q.inventory);assert.throws(()=>q.gate(),/INVENTORY/);
});
test('C clock refuses partial rebind, expired or unverified active policy, and lost exclusion',()=>{
 const q=fixture();assert.throws(()=>q.gate({...q.activation,rebindings:[]}),/APPROVAL/);
 q.setVerified(null);assert.throws(()=>q.gate(),/AUTHORITY/);
 q.setVerified(q.activation);q.setAuthority(false);assert.throws(()=>q.gate(),/AUTHORITY/);
 q.setAuthority(true);q.setClock(q.activation.expiresAt);assert.throws(()=>q.gate(),/APPROVAL/);
});
test('C idle 12 synthetic hourly wakes no financial reads, calls or policy graph; independent backup and renewal not removed',()=>{
 const q=fixture();q.setHints([{date:'2026-12-29',nextDue:q.now+7200000}]);
 for(let i=0;i<12;i++)assert.equal(q.run().outcome,'IDLE');
 assert.deepEqual(q.count,{inventory:12,activation:0,fence:0,authority:0,recovery:0,queue:0});
});
test('C single dispatch selects oldest due date and global two-action cap, no multi-date fanout',()=>{
 const q=fixture();q.setHints([{date:'2026-12-29',nextDue:q.now-5},{date:'2026-12-24',nextDue:q.now-4},{date:'2026-12-28',nextDue:q.now-7}]);
 const r=q.run();assert.equal(r.date,'2026-12-28');assert.equal(r.actions,2);assert.equal(q.count.queue,1);assert.equal(q.count.authority,1);
});
test('C actual pending recovery priority even if local hint stale, never dispatch provider alongside recovery',()=>{
 const q=fixture();q.setHints([{date:'2026-12-29',nextDue:q.now}]);q.setActualPending(true);
 assert.equal(q.run().outcome,'PENDING_PRIORITY');assert.equal(q.count.recovery,1);assert.equal(q.count.queue,0);
});
test('C unknown pending checked; malformed hints, budget exhaustion and revoked authority hold',()=>{
 const q=fixture();q.setHints(null);assert.equal(q.run().outcome,'LOCAL_INDEX_HELD');q.setHints([]);
 q.setPending(null);q.setActualPending(true);q.setBudget(false);assert.equal(q.run().outcome,'BUDGET_DEFERRED');
 q.setBudget(true);q.setVerified(null);assert.equal(q.run().outcome,'AUTHORITY_HELD');assert.equal(q.count.authority,0);
 q.setVerified(q.activation);assert.equal(q.run().outcome,'PENDING_PRIORITY');
});
import {queueFixture} from './confirmed-c-process734-dispatch-display.test.mjs';
test('C actual existing date queue due reader reflects persisted claims and replay, no stale hint starvation',()=>{
 const q=queueFixture(),day='2026-12-29',p={source:q.req.expectedSource,pending:false};
 const ports=ctx._makeConfirmedC734QueueSchedulePorts_({policySha:q.req.policySha,dates:[day]},{[day]:q.d},
  {scope:'C734_SCHEDULE_FIXTURE_ONLY',readLocalAuthorityPointer:()=>clone(p)});
 assert.equal(ports.readDueHints().length,1);assert.equal(ports.readPendingHint(),false);
 const bound={policySha:q.req.policySha,consumerSha:q.req.consumerSha,route:q.req.route,triggerUid:q.req.triggerUid},a={source:p.source};
 assert.equal(ports.runDateQueue(day,bound,a,2).actions.length,2);
 assert.equal(ports.readDueHints().length,1);
 assert.equal(ports.runDateQueue(day,bound,a,2).actions.length,2);
 assert.equal(ports.readDueHints().length,0);
 assert.equal(q.counts().collects,2);assert.equal(q.counts().replays,2);
 p.pending=true;assert.equal(ports.readPendingHint(),null);
});
import {fixture as versionedFixture} from './confirmed-c-process734-finalization.test.mjs';
test('C source-complete evaluation lane calls real versioned engine once, separate from source jobs and EOD',()=>{
 const q=fixture(),f=versionedFixture(),day='2026-12-29';
 q.activation.policySha=f.body.policySha;q.setVerified(q.activation);
 q.io.readCurrentAuthority=()=>clone(f.authority.inspect());
 q.io.readEvaluationDueHints=()=>[{date:day,nextDue:q.now}];
 let runs=0;q.io.runVersionedEvaluation=(date,bound,a)=>{assert.equal(date,day);assert.equal(bound.policySha,f.body.policySha);assert.deepEqual(a.source,f.req.expectedSource);runs++;return f.run();};
 q.setHints([{date:'2026-12-28',nextDue:q.now+1000}]);
 const r=q.run();assert.equal(r.outcome,'VERSIONED_EVALUATION_DISPATCHED');assert.equal(r.result.outcome,'VERSIONED_EVALUATION_READBACK');
 assert.equal(r.eodVerified,false);assert.equal(r.result.eodVerified,false);
 assert.equal(runs,1);assert.equal(q.count.queue,0);
});
test('C pending recovery continues before due versioned evaluation, budget exhaustion holds',()=>{
 const q=fixture();q.io.readEvaluationDueHints=()=>[{date:'2026-12-29',nextDue:q.now}];
 q.io.runVersionedEvaluation=()=>{throw Error('not allowed');};
 q.setActualPending(true);assert.equal(q.run().outcome,'PENDING_PRIORITY');
 q.setActualPending(false);q.setBudget(false);assert.equal(q.run().outcome,'BUDGET_DEFERRED');
});

function c15(vmCtx=ctx){
 const q=fixture();q.cfg.packageSha=hash('pkg');const d={handler:'runConfirmedC15Dispatcher734',uid:'new-dispatch',eventType:'CLOCK',source:''};
 const p=vmCtx._confirmedC15Plan734_(q.cfg,q.inventory,q.renewal,d,hash);
 const date='2026-12-29',start=Date.parse(date+'T00:00:00+09:00'),min=60000;
 const s={head:hash('head'),sourceSha:hash('source'),active:hash('active'),activation:hash('act'),
  approval:hash('approval'),registrySha:p.targetSha,consumerSha:hash('consumer'),changeVersion:1,
  controlSha:hash('ctrl'),expiresAt:start+1485*min,pending:false,renewalVerified:true,raw:null};
 const a={mode:'CONFIRMED',ownerApproved:true,ref:s.approval,active:s.active,activation:s.activation,triggerUid:d.uid,
  approvedAt:start-1,notBefore:start,expiresAt:s.expiresAt,policySha:hash('policy'),consumerSha:s.consumerSha,
  baselineSha:p.baselineSha,targetSha:p.targetSha,verified:Object.fromEntries(p.dependencies.map(k=>[k,true])),lanes:p.lanes};
 const counters={local:0,remote:0,lanes:0,sets:0},m={clock:start+600*min,lock:true,available:true,
  inventory:clone(p.target),fence:true,resolved:true,fail:'',mode:'',provider:false};
 const task=(n,begin,end,day=date)=>({date,runDay:day,lane:p.lanes[n],planSha:hash('plan'),jobSha:hash('job'+n),
  earliest:start+begin*min,deadline:start+end*min,expiresAt:s.expiresAt,costMs:60000,state:'DUE',authorized:true});
 let tasks=[],index;
 const proof=()=>({complete:true,policySha:a.policySha,sourceSha:s.sourceSha,shardsSha:hash(JSON.stringify(tasks)),
  revision:1,uncertain:false,auditAt:s.expiresAt,restoreVerified:m.restore!==false,pointerSha:index.pointers(s),
  noActiveClaim:m.resolved,journalResolved:m.resolved,authorizedRebuild:true,generationFloor:0,
  tasks:clone(tasks),successorProviderVerified:m.provider});
 const io={hash,bytes:Buffer.byteLength,now:()=>m.clock,runNonce:()=>'nonce',listOwnerTriggers:()=>m.inventory,
  readRegistry:()=>Object.fromEntries(p.target.filter(t=>t.uid!==q.renewal.uid).map(t=>[t.handler,t])),readVerifiedOwnerApproval(){counters.remote++;return a;},
  batch(){counters.local++;return clone(s);},tryLock(fn){if(!m.lock)return null;m.beforeLock?.();return fn();},
  set(k,v){counters.sets++;if(m.fail==='before')throw Error('before');s.raw=v;if(m.fail==='ack')throw Error('ack');},
  readVerifiedWork:proof,readVerifiedReconciliation:proof,mayStart:()=>m.available,verifyCurrentFence:()=>m.fence,
  dispatchApprovedLane(run,t,claim,enter){
   assert.equal(claim.dispatchPhase,'PREPARED');if(!enter())return;
   assert.equal(run.triggerUid,d.uid);assert.equal(run.handler,d.handler);counters.lanes++;
   if(m.mode==='crash'){m.resolved=false;throw Error('unknown');}
   tasks=tasks.filter(v=>v.jobSha!==t.jobSha);
   if(m.mode==='lost')throw Error('lost');
  }};
 index=vmCtx._makeConfirmedC15Adapter734_(q.cfg,p,io);
 const event={triggerUid:d.uid};
 return {p,q,d,s,m,a,counters,task,proof,io,index,event,setTasks:rows=>tasks=rows,at:n=>m.clock=start+n*min,
  seed:(...rows)=>{tasks=rows;return index.reconcile(event).outcome;},
  run:(e=event)=>index.wake(e).outcome,recover:()=>index.reconcile(event).outcome};
}
test('C15 single local idle batch, no remote calls and no shard scan for 12 wakes',()=>{
 const x=c15();x.seed(x.task(1,1140,1200));
 const old={...x.counters};
 for(let i=0;i<12;i++){x.at(600+i*15);assert.equal(x.index.scheduled(x.event).outcome,'IDLE');}
 assert.deepEqual(x.counters,{...old,local:old.local+12});assert.equal(x.counters.lanes,0);
 for(const k of ['head','active','activation','approval','consumerSha','sourceSha','changeVersion']){
  const v=x.s[k];x.s[k]=k==='changeVersion'?2:hash('change');assert.equal(x.run(),'RECONCILE_REQUIRED');x.s[k]=v;
 }
 x.s.pending=true;assert.equal(x.run(),'AUTHORITY_HELD');x.s.pending=false;
 x.s.raw+='!';assert.equal(x.run(),'RECONCILE_REQUIRED');
});
test('C15 exact clock lanes, watchdog, backup priority, no old UID or duplicate callback',()=>{
 for(const [n,minute] of [[0,60],[1,1140],[2,525],[3,1230],[4,1330],[5,1390],[6,1440]]){
  const x=c15();x.at(minute-1);x.seed(x.task(n,minute,minute+30,n===6?'2026-12-30':undefined));
  assert.equal(x.run(),'IDLE');x.at(minute);
  assert.equal(x.run({triggerUid:'fixture-u0'}),'UID_HELD');
  x.m.available=false;assert.equal(x.run(),'DEADLINE_OR_BACKUP_HELD');x.m.available=true;
  x.m.fail='ack';assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.run(),'IDLE');assert.equal(x.counters.lanes,1);
 }
});
test('C15 rechecks actual inventory and owner binding, rejects partial transition and restore gaps',()=>{
 const x=c15(),p=x.p;
 assert.equal(p.inventory(x.q.inventory),'ORIGINAL');assert.equal(p.inventory(x.q.inventory.concat(x.d)),'SHADOW_ONLY');
 assert.equal(p.inventory(p.target.slice(1)),'HOLD');assert.equal(p.inventory(p.target.concat(x.d)),'HOLD');
 assert.equal(p.restore.length,7);assert.equal(p.reuseDeletedUid,false);
 x.seed(x.task(0,599,660));x.m.inventory.pop();assert.throws(()=>x.run(),/INVENTORY/);
 x.m.inventory=p.target;x.a.verified.RENEWAL=false;assert.throws(()=>x.run(),/APPROVAL/);
 x.a.verified.RENEWAL=true;x.m.restore=false;assert.throws(()=>x.run(),/RECONCILE/);
 assert.equal(x.counters.lanes,0);
});
test('C15 claim dirty before work, lost replies require verified reconciliation; no blind retry',()=>{
 for(const mode of ['crash','lost']){
  const x=c15();x.seed(x.task(0,599,660));x.m.mode=mode;
  assert.equal(x.run(),'RECONCILE_REQUIRED');assert.equal(x.run(),'RECONCILE_REQUIRED');
  assert.equal(x.recover(),mode==='lost'?'INDEX_VERIFIED':'RECONCILE_HELD');
  assert.equal(x.run(),mode==='lost'?'IDLE':'RECONCILE_REQUIRED');assert.equal(x.counters.lanes,1);
 }
 const x=c15();x.seed(x.task(0,599,660));x.m.fail='before';
 assert.throws(()=>x.run(),/CAS_UNCERTAIN/);assert.equal(x.counters.lanes,0);
 x.m.fail='';x.m.beforeLock=()=>x.s.controlSha=hash('renewed');assert.equal(x.run(),'CAS_HELD');
 x.m.beforeLock=null;x.m.fence=false;assert.equal(x.run(),'CLAIM_HELD');assert.equal(x.counters.lanes,0);
});
test('C15 23:59 exclusion, 00:14 recovery or repeated conflict misses deadline and stops at expiry',()=>{
 for(const blocked of [false,true]){
  const x=c15();x.at(1439);x.seed(x.task(6,1440,1470,'2026-12-30'));x.m.lock=false;
  assert.equal(x.run(),'IDLE');x.at(1454);x.m.lock=!blocked;
  assert.equal(x.run(),blocked?'CAS_HELD':'INDEX_VERIFIED');
  x.at(1469);assert.equal(x.run(),blocked?'DEADLINE_OR_BACKUP_HELD':'IDLE');
  x.at(1485);assert.equal(x.run(),'AUTHORITY_HELD');assert.equal(x.counters.lanes,blocked?0:1);
 }
});
test('C15 held on stale receipt, corrupt exact source, duplicate, provider gap and expired approval',()=>{
 const x=c15(),t=x.task(0,599,660);
 assert.throws(()=>x.seed(t,t),/UNVERIFIED/);
 assert.throws(()=>x.seed({...t,state:'READBACK_VERIFIED',receiptDate:t.date,receiptSha:hash('r'),receiptSourceSha:hash('old')}),/UNVERIFIED/);
 assert.throws(()=>x.seed({...t,date:'2026-12-30'}),/UNVERIFIED/);
 x.seed({...t,state:'STALE'});assert.equal(x.run(),'INDEX_VERIFIED');
 const y=c15(),jan=Date.parse('2027-01-04T09:00:00+09:00');
 y.m.clock=jan;y.s.expiresAt=y.a.expiresAt=jan+3600000;
 y.seed({...t,date:'2027-01-04',runDay:'2027-01-04',earliest:jan,deadline:jan+1800000,expiresAt:y.a.expiresAt});
 assert.equal(y.run(),'PROVIDER_HELD');assert.equal(y.counters.lanes,0);
});
test('C15 control distinguishes 31 minute guard and 26 minute renewal, never suppresses refresh',()=>{
 const now=Date.parse('2026-12-29T18:44:00+09:00');let calls=0;
 for(const [left,reason] of [[32,'LIGHT_ELIGIBLE'],[31,'GUARD_FULL'],[26,'RENEWAL_WINDOW']]){
  const until=now+left*60000;
  let measured;ctx._measureConfirmedC15Lease734_({now:()=>now,readLocalLease:()=>({controlUntil:until,fenceUntil:until,exclusionUntil:until,
   pending:false,verifiedAt:now,samePointers:true}),metric:v=>measured=v.reason},()=>{calls++;return {outcome:'CHECK'};});assert.equal(measured,reason);
 }
 assert.equal(calls,3);
});
test('C15 dirty before shard changes, stale generation, recovery and long contention',()=>{
 const x=c15();x.seed(x.task(0,599,850));
 for(let i=0;i<12;i++){x.at(600+i*15);x.m.lock=false;assert.equal(x.index.scheduled(x.event).outcome,'CAS_HELD');}
 assert.equal(x.counters.lanes,0);x.m.lock=true;
 const gen=JSON.parse(x.s.raw).body.generation;
 assert.equal(x.index.beginChange(gen-1,hash('edit')),null);
 assert.equal(x.index.beginChange(gen,hash('edit')).state,'DIRTY');
 assert.equal(x.index.beginChange(gen,hash('edit')),null);
 x.m.resolved=false;assert.equal(x.index.scheduled(x.event).outcome,'RECONCILE_HELD');
 x.m.resolved=true;x.s.changeVersion++;
 assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 assert.equal(x.index.scheduled(x.event).outcome,'IDLE');
});
test('C15 70 dates stay bounded and 71st fails before mutation; control telemetry cannot suppress refresh',()=>{
 const x=c15(),days=Array.from({length:71},(_,i)=>({...x.task(0,620,660),date:new Date(Date.UTC(2026,11,29-i)).toISOString().slice(0,10)}));
 x.seed(...days.slice(0,70));assert.equal(JSON.parse(x.s.raw).body.view.count,70);assert.ok(Buffer.byteLength(x.s.raw)<8192);
 const original=x.s.raw;assert.throws(()=>x.seed(...days),/UNVERIFIED/);assert.equal(x.s.raw,original);
 assert.equal(ctx._measureConfirmedC15Lease734_({now:()=>0,readLocalLease(){throw Error('meter');}},()=>42),42);
});

test('C15 GAS projection vs old 70-shard loop, one script-properties snapshot per idle wake',()=>{
 const x=c15(),dates=Array.from({length:70},(_,i)=>new Date(Date.UTC(2026,11,29-i)).toISOString().slice(0,10));
 let scans=0,reads=0;
 const old=ctx._makeConfirmedC734QueueSchedulePorts_({policySha:x.a.policySha,dates},
  Object.fromEntries(dates.map(day=>[day,{scheduleHint(){scans++;return {nextDue:null};}}])),
  {scope:'C734_SCHEDULE_FIXTURE_ONLY',readLocalAuthorityPointer:()=>({source:{manifestSha:x.s.sourceSha},pending:false})});
 x.seed(...dates.map(date=>({...x.task(0,900,910),date})));
 const root='confirmed_install_'+x.q.cfg.epoch+'_',input='confirmed_input_v1_'+x.q.cfg.epoch+'_',props={};
 const set=(k,v)=>props[k]=JSON.stringify(v),reg={...x.q.cfg,triggers:x.io.readRegistry()};
 set('confirmed_install_config_v1',reg);set(input+'head',x.s.head);
 set(root+'market_source_plan_ref',{sha:hash('active')});x.s.active={sha:hash('active')};
 x.a.active=x.s.active;set(root+'rolling_domestic_activation_'+x.s.active.sha,x.s.activation);
 set(root+'control_ref',{sha:x.s.controlSha});set(root+'renew_uid_734',x.q.renewal);
 set(root+'renew_receipt_734',{outcome:'RENEWED',triggerVerified:true,mode:'CONFIRMED',operatingSchedules:2,
  controlSha:x.s.controlSha,sourceGeneration:15,expiresAt:x.s.expiresAt});
 set(root+'c15_owner_approval_ref',x.s.approval);
 set(root+'c15_projection_v1',{...x.s,sourceGeneration:15,headSha:hash(ctx._confirmedInputCanonical_(x.s.head)),
  registryDigest:hash(ctx._confirmedInputCanonical_(reg.triggers)),targetSha:x.p.targetSha});
 x.recover();props[root+'c15_due_v1']=x.s.raw;
 const g=vm.createContext({Date:{now:x.io.now},Utilities:{newBlob:s=>({getBytes:()=>Buffer.from(s)})},
  PropertiesService:{getScriptProperties:()=>({getProperties(){reads++;return clone(props);}})},
  _snapshotGasOwnerTriggerInventory_(){throw Error('idle inventory');},_confirmedInputCanonical_:ctx._confirmedInputCanonical_});
 vm.runInContext(readFileSync(new URL('./confirmed-c-process734-c15.gs.txt',import.meta.url),'utf8'),g);
 const ports=g._confirmedC15GasPorts734_(x.q.cfg,x.p,{hash});
 const dispatch=g._makeConfirmedC15Adapter734_(x.q.cfg,x.p,ports);
 for(let i=0;i<12;i++){x.at(600+i*15);old.readDueHints();assert.equal(dispatch.scheduled(x.event).outcome,'IDLE');}
 assert.equal(scans,840);assert.equal(reads,12);
 set(input+'head',hash('changed'));assert.equal(dispatch.scheduled(x.event).outcome,'AUTHORITY_HELD');
});

test('C15 rollback inventory after partial removal and lost recreation acknowledgement never reuses an old UID',()=>{
 const {q,p,d}=c15(),remaining=q.inventory.slice(1).concat(d);
 const step=p.rollback(remaining);assert.equal(step.state,'RESTORE_MISSING');assert.equal(step.missing.length,1);
 const fresh={...q.inventory[0],uid:'recreated-clock'};
 const next=p.rollback(remaining.concat(fresh));assert.equal(next.state,'RETIRE_DISPATCHER');assert.equal(next.missing.length,0);
 assert.notEqual(next.readbackSha,step.readbackSha);
 const final=p.rollback(q.inventory.slice(1).concat(fresh));assert.equal(final.state,'FRESH_BINDING_REQUIRED');
 assert.equal(final.writesOpen,false);assert.equal(p.rollback(remaining.concat(d)).state,'HOLD');
 assert.equal(p.rollback(q.inventory.slice(1).concat({...fresh,uid:d.uid})).state,'HOLD');
});
test('C15 23:59 busy history requires verified next-window link to resume once at 00:14',()=>{
 const x=c15();x.at(1439);
 const late={...x.task(5,1390,1440),costMs:20000};
 x.seed(late);x.m.lock=false;assert.equal(x.index.scheduled(x.event).outcome,'CAS_HELD');
 const previous=JSON.parse(x.s.raw).body.view.next[4],next=x.task(6,1440,1470,'2026-12-30');
 x.at(1454);x.m.lock=true;x.setTasks([next]);
 assert.equal(x.index.scheduled(x.event).outcome,'MISSED_WINDOW_HELD');assert.equal(x.counters.lanes,0);
 x.io.readVerifiedReconciliation=()=>({...x.proof(),missed:{previous,jobSha:next.jobSha,verified:true}});
 assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 assert.equal(x.index.scheduled(x.event).outcome,'IDLE');
});

test('C15 approved early close, NAV and KMB use actual policy selectors without a fixed legacy floor',()=>{
 const g=vm.createContext({});
 for(const file of ['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+file+'.gs.txt',import.meta.url),'utf8'),g);
 const day='2026-12-29',now=Date.parse(day+'T16:30:00+09:00'),hex=hash('h'),cfg={epoch:'fake'},x=c15();
 const earlyCloseObservation={verified:true,releaseEvidenceSha:hex,earliestAt:now-100,latestAt:now+600000};
 const active={eligible:true,expiresAt:now+5000000,planRef:{sha:hex},plan:{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,rollingApproval:true,
  notBefore:now-36000000,expiresAt:now+5000000,jobs:[{kind:'CLOSE',handler:x.p.lanes[1],runDayStatus:'OPEN',targetDate:day,runDate:day,
   session:{date:day,market:'KRX',status:'OPEN',verified:true,evidenceSha:hex},nhUnadjustedReviewed:true,nhContractSha:hex,calendarEvidenceSha:hex,earlyCloseObservation},
   {kind:'NAV',handler:x.p.lanes[2],runDate:day,runDayStatus:'OPEN',from:'2026-12-28',to:'2026-12-28',code:'F00002',
    providerOpenDates:[day],navRetryOnHourly:true,navObservationThrough:'2026-12-30',earlyInboxRoutes:[x.p.lanes[0]]}]}};
 let status='OPEN';
 g._readScheduledRollingKmbPolicy734_=()=>({provider:'KMB_MAR_2026',policySha:hex,expiresAt:active.expiresAt,days:[{runDate:day,calendarStatus:status}]});
 const env={get:()=>null,hash,now:()=>now};
 for(const [n,route,provider] of [[1,'EARLY_CLOSE','NH_REGULAR_CLOSE'],[2,'EARLY_NAV','KOFIA_OFFICIAL_DISPLAY'],[4,'EARLY_KMB','KMB_MAR_2026']]){
  const x=c15(),begin=n===2?480:990,end=begin+20;
  const w={...x.task(n,begin,end),route,provider,planSha:hex,fxPolicySha:hex,releaseRef:{sha:hex},code:'F00002'};
  if(n===2)w.date='2026-12-28';
  w.expiresAt=w.deadline;
  const a={expiresAt:active.expiresAt,windows:[w]},t={...w,windowSha:hash(g._confirmedInputCanonical_(w)),releaseSha:hex};
  const at=t.earliest;env.now=()=>at;
  g._readJointCashRecord734_=()=>({official:true,ownerReviewed:true,jobSha:t.jobSha,date:t.date,code:w.code,
   planSha:hex,observedAt:at,rawSha:hex,provider,evidenceSha:hex});
  x.at(begin);assert.equal(x.seed(t),'INDEX_VERIFIED');
  assert.equal(g._confirmedC15Route734_(env,cfg,t,active,a).handler,x.p.lanes[0]);
  assert.equal(g._confirmedC15Route734_(env,cfg,t,active,{...a,windows:[]}),null);
  assert.equal(g._confirmedC15Route734_(env,cfg,{...t,releaseSha:hash('bad')},active,a),null);
  assert.throws(()=>x.seed({...t,windowSha:null}),/UNVERIFIED/);
  if(n===4){status='CLOSED';assert.equal(g._confirmedC15Route734_(env,cfg,t,active,a),null);}
 }
});
test('C15 physical trigger retains its UID and cannot leak a logical route outside the reviewed call',()=>{
 const x=c15(),g=vm.createContext({}),registry=x.io.readRegistry(),cfg={...x.q.cfg,triggers:registry};
 for(const file of ['trigger-binding','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+file+'.gs.txt',import.meta.url),'utf8'),g);
 const call=(event,lane)=>g._confirmExistingSnapshotTrigger_(cfg,event,lane,x.io);
 const physical=call(x.event,x.d.handler),lane=x.p.lanes[0];
 g._ownerRunScheduledMarketSourceGas734_=(route,event)=>{
  assert.equal(event,x.event);const b=call(event,lane);
  assert.equal(b.handler,x.d.handler);assert.equal(b.triggerUid,x.d.uid);assert.equal(g._confirmedC15Role734_(b),lane);
  assert.throws(()=>call({...event},lane),/NOT_REGISTERED/);assert.throws(()=>call(event,x.p.lanes[1]),/LOGICAL_BINDING/);
  throw Error('stop');
 };
 assert.throws(()=>g._dispatchConfirmedC15Owner734_(cfg,x.event,physical,{handler:lane,mode:'REVIEWED_EARLY_CLOSE_ONLY'},
  {state:'DIRTY',runId:physical.runId},()=>true,{}),/stop/);
 assert.throws(()=>call(x.event,lane),/NOT_REGISTERED/);
});
test('C15 pending scheduled event performs one admission and only pending readback',()=>{
 const x=c15();x.seed(x.task(0,599,660));x.s.pending=true;let reads=0;
 x.io.pendingReadback=()=>{reads++;return 'PENDING_UNCERTAIN';};
 assert.equal(x.index.scheduled(x.event).outcome,'PENDING_UNCERTAIN');assert.equal(x.counters.lanes,0);assert.equal(reads,1);
});

test('C15 actual GAS entry builds projection, validates immutable records, consumes one clock and leaves backup separate',()=>{
 const x=c15(),cfg={...x.q.cfg,triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))},root='confirmed_install_'+cfg.epoch+'_';
 const props={},files={},set=(k,v)=>props[root+k]=JSON.stringify(v),now=x.io.now();
 const records=(kind,data)=>{
  const {epoch,projectId,cloudAppId,packageSha}=cfg;
  const text=JSON.stringify({epoch,projectId,cloudAppId,packageSha,kind,...data}),sha=hash(text);
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';files[sha]={name,text};return {sha,id:sha,name};
 };
 const canon=ctx._confirmedInputCanonical_,ref=k=>({sha:hash(k)}),source={sourceGeneration:15,manifestSha:hash('state')},head={revision:3};
 const registryRef=records('c15-registry-734',{cfg:x.q.cfg,original:x.q.inventory,renewal:x.q.renewal,dispatcher:x.d});
 const active=ref('plan'),activation=ref('act'),policyRef=ref('policy'),expiresAt=x.a.expiresAt;
 const w={...x.task(0,590,650),route:'REGULAR',fullRole:true},job={...w,windowSha:hash(canon(w))};
 const workRef=records('c15-work-734',{policySha:policyRef.sha,source,ownerReviewed:true,targetSha:x.p.targetSha,
  tasks:[job],auditAt:expiresAt,expiresAt,revision:1,rebuildApproved:true,generationFloor:0});
 const restoreRef=records('c15-restore-734',{ownerReviewed:true,targetSha:x.p.targetSha,source,backupReadback:true,rawVerified:true,restoreReadOnly:true});
 const approval=records('c15-approval-734',{...x.a,registryRef,active,activation,policyRef,windows:[w],workRef,restoreRef,
  projectionApproved:true,revision:1,scope:'C15_EXACT_SCHEDULE_734',approvalReceipt:'issue734-comment-123'});
 const common={expiresAt,targetSha:x.p.targetSha,c15ApprovalSha:approval.sha,ownerReviewed:true};
 const control=records('control',{mode:'CONFIRMED',expiresAt,c15ApprovalSha:approval.sha,c15RegistrySha:registryRef.sha,c15TargetSha:x.p.targetSha,c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('exclude'),
  readinessRef:records('readiness',{...common,logicalLanes:x.p.lanes}),
  scheduleApprovalRef:records('schedule-approval',{...common,approved:true,backupEnabled:true,
   fenceReceiptSha:hash('fence'),plan:[{handler:x.d.handler,everyMinutes:15},x.p.backup]})});
 set('control_ref',control);set('renew_uid_734',x.q.renewal);set('c15_registry_ref',registryRef);set('c15_work_ref',workRef);
 set('c15_owner_approval_ref',approval);set('market_source_plan_ref',active);set('rolling_domestic_activation_'+active.sha,activation);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:15,expiresAt});
 props.confirmed_install_config_v1=JSON.stringify(cfg);props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 let lanes=0,reads=0,batches=0;
 const env={hash,now:()=>now,get:k=>props[k]??null,set:(k,v)=>props[k]=v,readAppData:r=>{reads++;return files[r.id];}};
 const ports={cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,
  legacyExcluded:true,exclusionReceiptSha:hash('exclude'),fenceReceiptSha:hash('fence')})},operatingIo:{scheduledBackupHoldReason:()=>null}};
 const gas=vm.createContext({Date:class extends Date{static now(){return now;}},ScriptApp:{getScriptId:()=>cfg.projectId},
  PropertiesService:{getScriptProperties:()=>({getProperty:env.get,setProperty:env.set,getProperties(){batches++;return clone(props);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>String(reads),newBlob:t=>({getBytes:()=>Buffer.from(t)})}});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-regular-operations',
  'trigger-binding','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),gas);
 Object.assign(gas,{_snapshotGasOwnerTriggerInventory_:()=>x.p.target,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>ports,_confirmedInputGasPort_:()=>({lock:f=>f(),getPending:()=>null,getHead:()=>head}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false,source,head})}),
  _rollingPublicationConsumerSha734_:()=>x.s.consumerSha,_readActiveRollingDomesticPlan734_:()=>({eligible:true,planRef:active,
   activationRef:activation,policyRef,expiresAt,plan:{notBefore:now-5000}}),
  _confirmedInstalledTrigger_(h,e){assert.equal(h,x.p.lanes[0]);assert.equal(e,x.event);
   const b=gas._confirmExistingSnapshotTrigger_(cfg,e,h,x.io);assert.equal(b.triggerUid,x.d.uid);lanes++;return {outcome:'UNCHANGED'};}});
 const run=()=>gas.runConfirmedC15Dispatcher734(x.event).outcome;
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,1);
 const prior=reads,n=batches;assert.equal(run(),'IDLE');assert.equal(batches,n+1);assert.equal(reads,prior);assert.equal(lanes,1);
 set('c15_change_epoch','next');files[workRef.id].text+=' ';assert.throws(run,/DIGEST/);assert.equal(lanes,1);
});

for(const early of [false,true,'C'])test('C15 actual returned '+(early==='C'?'C independent cooldown':early?'source partial budget':'regular budget')+' deferral remains due then resumes exactly once',()=>{
 const x=c15(),cfg={...x.q.cfg,triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))},root='confirmed_install_'+cfg.epoch+'_';
 const props={},files={},set=(k,v)=>props[root+k]=JSON.stringify(v);let now=x.io.now();
 const records=(kind,data)=>{
  const {epoch,projectId,cloudAppId,packageSha}=cfg;
  const text=JSON.stringify({epoch,projectId,cloudAppId,packageSha,kind,...data}),sha=hash(text);
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';files[sha]={name,text};return {sha,id:sha,name};
 };
 const canon=ctx._confirmedInputCanonical_,ref=k=>({sha:hash(k)}),source={sourceGeneration:15,manifestSha:hash('state')},head={revision:3};
 const registryRef=records('c15-registry-734',{cfg:x.q.cfg,original:x.q.inventory,renewal:x.q.renewal,dispatcher:x.d});
 const active=ref('plan'),activation=ref('act'),policyRef=ref('policy'),expiresAt=x.a.expiresAt;
 const w={...x.task(early?2:0,590,650),route:early==='C'?'C_MARKET_DATE':early?'EARLY_NAV':'REGULAR',fullRole:!early},job={...w,windowSha:hash(canon(w))};
 const w2={...x.task(0,595,650),route:'C_DISPLAY',fullRole:false},job2={...w2,windowSha:hash(canon(w2))};
 const windows=early==='C'?[w,w2]:[w],tasks=early==='C'?[job,job2]:[job];
 const workRef=records('c15-work-734',{policySha:policyRef.sha,source,ownerReviewed:true,targetSha:x.p.targetSha,
  tasks,auditAt:expiresAt,expiresAt,revision:1,rebuildApproved:true,generationFloor:0});
 const restoreRef=records('c15-restore-734',{ownerReviewed:true,targetSha:x.p.targetSha,source,backupReadback:true,rawVerified:true,restoreReadOnly:true});
 const approval=records('c15-approval-734',{...x.a,registryRef,active,activation,policyRef,windows,workRef,restoreRef,
  projectionApproved:true,revision:1,scope:'C15_EXACT_SCHEDULE_734',approvalReceipt:'issue734-comment-123'});
 const common={expiresAt,targetSha:x.p.targetSha,c15ApprovalSha:approval.sha,ownerReviewed:true};
 const control=records('control',{mode:'CONFIRMED',expiresAt,c15ApprovalSha:approval.sha,c15RegistrySha:registryRef.sha,c15TargetSha:x.p.targetSha,c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('exclude'),
  readinessRef:records('readiness',{...common,logicalLanes:x.p.lanes}),
  scheduleApprovalRef:records('schedule-approval',{...common,approved:true,backupEnabled:true,
   fenceReceiptSha:hash('fence'),plan:[{handler:x.d.handler,everyMinutes:15},x.p.backup]})});
 set('control_ref',control);set('renew_uid_734',x.q.renewal);set('c15_registry_ref',registryRef);set('c15_work_ref',workRef);
 set('c15_owner_approval_ref',approval);set('market_source_plan_ref',active);set('rolling_domestic_activation_'+active.sha,activation);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:15,expiresAt});
 props.confirmed_install_config_v1=JSON.stringify(cfg);props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 let lanes=0,reads=0,batches=0,display=0;
 const env={hash,now:()=>now,get:k=>props[k]??null,set:(k,v)=>props[k]=v,readAppData:r=>{reads++;return files[r.id];}};
 const ports={cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,
  legacyExcluded:true,exclusionReceiptSha:hash('exclude'),fenceReceiptSha:hash('fence')})},operatingIo:{scheduledBackupHoldReason:()=>null}};
 const gas=vm.createContext({Date:class extends Date{static now(){return now;}},ScriptApp:{getScriptId:()=>cfg.projectId},
  PropertiesService:{getScriptProperties:()=>({getProperty:env.get,setProperty:env.set,getProperties(){batches++;return clone(props);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>String(reads),newBlob:t=>({getBytes:()=>Buffer.from(t)})}});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-regular-operations',
  'trigger-binding','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),gas);
 Object.assign(gas,{_snapshotGasOwnerTriggerInventory_:()=>x.p.target,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>ports,_confirmedInputGasPort_:()=>({lock:f=>f(),getPending:()=>null,getHead:()=>head}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false,source,head})}),
  _rollingPublicationConsumerSha734_:()=>x.s.consumerSha,_readActiveRollingDomesticPlan734_:()=>({eligible:true,planRef:active,
   activationRef:activation,policyRef,expiresAt,plan:{notBefore:now-5000}}),
  _confirmedInstalledTrigger_(h,e){assert.equal(h,x.p.lanes[0]);assert.equal(e,x.event);
   const b=gas._confirmExistingSnapshotTrigger_(cfg,e,h,x.io);assert.equal(b.triggerUid,x.d.uid);lanes++;return lanes===1?{outcome:'SCHEDULED_BUDGET_DEFERRED',automaticResumeRequired:true}:{outcome:'UNCHANGED'};}});
 if(early){
  const navJobs=[{code:'F00001',date:w.date,jobSha:hash('nav-1')},{code:'F00002',date:w.date,jobSha:hash('nav-2')}];
  // Exact source route is covered separately by the real two-fund admission;
  // this fixture isolates the owner entry's continuation/ACK behavior.
  gas._confirmedC15Route734_=(env,cfg,t)=>t.route==='C_DISPLAY'?{handler:x.p.lanes[0],mode:'C_DISPLAY',targetDate:t.date}:
   early==='C'?{handler:x.p.lanes[2],mode:'C_MARKET_DATE',sourceKind:'NAV',targetDate:t.date,navCodes:['F00001','F00002'],navJobs}:
   {handler:x.p.lanes[0],mode:'REVIEWED_INBOX_ONLY',navJobs};
  gas._ownerRefreshExistingAppDisplay734_=()=>{display++;return {outcome:'DISPLAY_COPY_VERIFIED'};};
  gas._ownerRunScheduledMarketSourceGas734_=(r,e)=>{
   assert.equal(e,x.event);if(early==='C')assert.equal(r,x.p.lanes[2]);else assert.equal(r.mode,'REVIEWED_INBOX_ONLY');lanes++;
   const jobs=navJobs.map(j=>({jobSha:j.jobSha,outcome:'SOURCE_ONLY',receiptSha:hash('receipt'+j.code)}));
   const replays=navJobs.map(j=>({jobSha:j.jobSha,outcome:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:hash('replay'+j.code),
     dateExtracts:[{kind:'nav',sourceDate:j.date,rowsSha:hash('rows'+j.code),ref:{sha:hash('extract'+j.code)}}]}));
   return lanes===1?{outcome:'SOURCE_COLLECTION_PARTIAL_UNVERIFIED',failureStage:'EXECUTION_BUDGET',confirmed:false,
    sourceEvidenceVerified:false,jobs:jobs.slice(0,1),replays:replays.slice(0,1)}:{outcome:'SOURCE_COLLECTION_CHECKED',jobs,replays};
  };
 }
 const run=()=>gas.runConfirmedC15Dispatcher734(x.event).outcome;
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,1);
 const deferred=JSON.parse(props[root+'c15_clock_ack']);
 assert.deepEqual(deferred.positions,[]);assert.equal(deferred.deferred.position,0);
 if(early==='C'){
  assert.deepEqual(deferred.cooldowns,[[0,now+900000]]);
  assert.equal(run(),'INDEX_VERIFIED');assert.equal(display,1);assert.equal(lanes,1);
  assert.equal(run(),'IDLE');assert.equal(lanes,1);
  now+=900000;
 }
 assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,2);
 const ack=JSON.parse(props[root+'c15_clock_ack']);assert.deepEqual(ack.positions,early==='C'?[1,0]:[0]);assert.equal(ack.deferred,undefined);
 const prior=reads,n=batches;assert.equal(run(),'IDLE');assert.equal(batches,n+1);assert.equal(reads,prior);assert.equal(lanes,2);
 console.log('FIX: explicit returned deferral retained, next real wake executes once, following wake idle');
});

test('C15 unapproved changed source remains held after projection',()=>{
 const x=c15(),cfg={...x.q.cfg,triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))},root='confirmed_install_'+cfg.epoch+'_';
 const props={},files={},set=(k,v)=>props[root+k]=JSON.stringify(v),now=x.io.now();
 const records=(kind,data)=>{
  const {epoch,projectId,cloudAppId,packageSha}=cfg;
  const text=JSON.stringify({epoch,projectId,cloudAppId,packageSha,kind,...data}),sha=hash(text);
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';files[sha]={name,text};return {sha,id:sha,name};
 };
 const canon=ctx._confirmedInputCanonical_,ref=k=>({sha:hash(k)}),source={sourceGeneration:15,manifestSha:hash('state')},head={revision:3};
 const registryRef=records('c15-registry-734',{cfg:x.q.cfg,original:x.q.inventory,renewal:x.q.renewal,dispatcher:x.d});
 const active=ref('plan'),activation=ref('act'),policyRef=ref('policy'),expiresAt=x.a.expiresAt;
 const w={...x.task(0,590,650),route:'REGULAR',fullRole:true},job={...w,windowSha:hash(canon(w))};
 const workRef=records('c15-work-734',{policySha:policyRef.sha,source,ownerReviewed:true,targetSha:x.p.targetSha,
  tasks:[job],auditAt:expiresAt,expiresAt,revision:1,rebuildApproved:true,generationFloor:0});
 const restoreRef=records('c15-restore-734',{ownerReviewed:true,targetSha:x.p.targetSha,source,backupReadback:true,rawVerified:true,restoreReadOnly:true});
 const approval=records('c15-approval-734',{...x.a,registryRef,active,activation,policyRef,windows:[w],workRef,restoreRef,
  projectionApproved:true,revision:1,scope:'C15_EXACT_SCHEDULE_734',approvalReceipt:'issue734-comment-123'});
 const common={expiresAt,targetSha:x.p.targetSha,c15ApprovalSha:approval.sha,ownerReviewed:true};
 const control=records('control',{mode:'CONFIRMED',expiresAt,c15ApprovalSha:approval.sha,c15RegistrySha:registryRef.sha,c15TargetSha:x.p.targetSha,c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('exclude'),
  readinessRef:records('readiness',{...common,logicalLanes:x.p.lanes}),
  scheduleApprovalRef:records('schedule-approval',{...common,approved:true,backupEnabled:true,
   fenceReceiptSha:hash('fence'),plan:[{handler:x.d.handler,everyMinutes:15},x.p.backup]})});
 set('control_ref',control);set('renew_uid_734',x.q.renewal);set('c15_registry_ref',registryRef);set('c15_work_ref',workRef);
 set('c15_owner_approval_ref',approval);set('market_source_plan_ref',active);set('rolling_domestic_activation_'+active.sha,activation);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:15,expiresAt});
 props.confirmed_install_config_v1=JSON.stringify(cfg);props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 let lanes=0,reads=0,batches=0;
 const env={hash,now:()=>now,get:k=>props[k]??null,set:(k,v)=>props[k]=v,readAppData:r=>{reads++;return files[r.id];}};
 const ports={cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,
  legacyExcluded:true,exclusionReceiptSha:hash('exclude'),fenceReceiptSha:hash('fence')})},operatingIo:{scheduledBackupHoldReason:()=>null}};
 const gas=vm.createContext({Date:class extends Date{static now(){return now;}},ScriptApp:{getScriptId:()=>cfg.projectId},
  PropertiesService:{getScriptProperties:()=>({getProperty:env.get,setProperty:env.set,getProperties(){batches++;return clone(props);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>String(reads),newBlob:t=>({getBytes:()=>Buffer.from(t)})}});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-regular-operations',
  'trigger-binding','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),gas);
 Object.assign(gas,{_snapshotGasOwnerTriggerInventory_:()=>x.p.target,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>ports,_confirmedInputGasPort_:()=>({lock:f=>f(),getPending:()=>null,getHead:()=>head}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false,source,head})}),
  _rollingPublicationConsumerSha734_:()=>x.s.consumerSha,_readActiveRollingDomesticPlan734_:()=>({eligible:true,planRef:active,
   activationRef:activation,policyRef,expiresAt,plan:{notBefore:now-5000}}),
  _confirmedInstalledTrigger_(h,e){assert.equal(h,x.p.lanes[0]);assert.equal(e,x.event);
   const b=gas._confirmExistingSnapshotTrigger_(cfg,e,h,x.io);assert.equal(b.triggerUid,x.d.uid);lanes++;return {outcome:'UNCHANGED'};}});
 const run=()=>gas.runConfirmedC15Dispatcher734(x.event).outcome;
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,1);
 const prior=reads,n=batches;assert.equal(run(),'IDLE');assert.equal(batches,n+1);assert.equal(reads,prior);assert.equal(lanes,1);
 // A successful independent producer advances the authoritative source/head.
 const beforeSource=source.sourceGeneration;
 source.sourceGeneration=beforeSource+1;source.manifestSha=hash('next-state');
 head.revision++;props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:source.sourceGeneration,expiresAt});
 set('c15_change_epoch','producer-commit');
 assert.equal(run(),'PROJECTION_READBACK');
 assert.throws(run,/C15_SOURCE_CONTINUITY/);
 assert.equal(lanes,1);
 console.log('HELD: unapproved source generation',beforeSource,'->',source.sourceGeneration,'projection refresh succeeds but next scheduled wake C15_SOURCE_CONTINUITY; no lane resumes');
});

test('C15 exact grant survives two verified producer commits plus returned deferral',()=>{
 const x=c15(),cfg={...x.q.cfg,triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))},root='confirmed_install_'+cfg.epoch+'_';
 const props={},files={},set=(k,v)=>props[root+k]=JSON.stringify(v);let now=x.io.now();
 const records=(kind,data)=>{
  const {epoch,projectId,cloudAppId,packageSha}=cfg;
  const text=JSON.stringify({epoch,projectId,cloudAppId,packageSha,kind,...data}),sha=hash(text);
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';files[sha]={name,text};return {sha,id:sha,name};
 };
 const canon=ctx._confirmedInputCanonical_,ref=k=>({sha:hash(k)});
 for(const name of ['independent-writer-gate','confirmed-input-authority','confirmed-calculation-coordinator'])
  vm.runInContext(readFileSync(new URL('./'+name+'.gs.txt',import.meta.url),'utf8'),ctx);
 cfg.maxObjectBytes=200000;cfg.credentialSha=hash('synthetic-credential');
 let head=null,pending=null,locked=false,seq=0;
 const data=new Map(),key='confirmed_input_v1_'+cfg.epoch+'_head',pk='confirmed_input_v1_'+cfg.epoch+'_pending';
 const input={hash,bytes:Buffer.byteLength,lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  getHead:()=>clone(head),getPending:()=>clone(pending),
  setHead(v){assert(locked);head=clone(v);props[key]=JSON.stringify(head);},
  setPending(v){assert(locked);pending=clone(v);if(v===null)delete props[pk];else props[pk]=JSON.stringify(v);},
  createObject(name,text){assert(locked);const id='synthetic_object_'+(++seq);data.set(id,{id,name,text});return {id,name};},
  readObject(r){assert(locked);return data.get(r.id);}};
 const authority=ctx._makeConfirmedInputAuthority_(input,cfg),date='2026-12-29',inputs={};
 for(const n of ['ledger','nav','fundUnits','closingPrices','fx','referenceData']){
  const d=[{code:'SYNTHETIC',value:11,kind:n}];
  inputs[n]={revision:'r1',schema:'v1',origin:'synthetic',asOf:date,
   marketDates:{KRX:n==='closingPrices'?date:null,US:n==='closingPrices'?'2026-12-28':null,FX:n==='fx'?date:null},
   confirmed:true,contentSha:hash(canon(d)),data:d};
 }
 let bundle={generation:1,calculationVersion:'calc-v1',inputs};
 const source=ctx._confirmedInputManifest_(bundle,hash).source;
 const rows=[[date,'SYNTHETIC','TRIAL',1,10,10,11,11,1,0,'TEST','']];
 const snapshot={schema:1,epoch:cfg.epoch,generation:1,digest:hash(JSON.stringify(rows)),source,rows,journal:[]};
 authority.initialize(bundle,snapshot);const seed=clone(head);
 function advance(name){
  const old=authority.inspect().source,next=clone(bundle);next.generation++;
  next.inputs[name].data[0].value++;next.inputs[name].revision='r'+next.generation;
  next.inputs[name].contentSha=hash(canon(next.inputs[name].data));
  authority.publishInputs(next,old);bundle=next;
  set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:next.generation,expiresAt});
  set('c15_change_epoch','producer-'+next.generation);
 }
 const registryRef=records('c15-registry-734',{cfg:x.q.cfg,original:x.q.inventory,renewal:x.q.renewal,dispatcher:x.d});
 const active=ref('plan'),activation=ref('act'),policyRef=ref('policy'),expiresAt=x.a.expiresAt;
 const windows=[{...x.task(0,590,610),route:'REGULAR',fullRole:true},
  {...x.task(0,615,628),jobSha:hash('job-2'),route:'REGULAR',fullRole:true},
  {...x.task(0,630,650),jobSha:hash('job-3'),route:'REGULAR',fullRole:true}];
 const jobs=windows.map(w=>({...w,windowSha:hash(canon(w))}));
 const workRef=records('c15-work-734',{policySha:policyRef.sha,source,ownerReviewed:true,targetSha:x.p.targetSha,
  tasks:jobs,auditAt:expiresAt,expiresAt,revision:1,rebuildApproved:true,generationFloor:0});
 const restoreRef=records('c15-restore-734',{ownerReviewed:true,targetSha:x.p.targetSha,source,backupReadback:true,rawVerified:true,restoreReadOnly:true,head:seed,seed,snapshotDigest:snapshot.digest,journalSha:hash(canon([]))});
 const approval=records('c15-approval-734',{...x.a,registryRef,active,activation,policyRef,windows,workRef,restoreRef,sourceContinuityApproved:true,
  projectionApproved:true,revision:1,scope:'C15_EXACT_SCHEDULE_734',approvalReceipt:'issue734-comment-123'});
 const common={expiresAt,targetSha:x.p.targetSha,c15ApprovalSha:approval.sha,ownerReviewed:true};
 const control=records('control',{mode:'CONFIRMED',expiresAt,c15ApprovalSha:approval.sha,c15RegistrySha:registryRef.sha,c15TargetSha:x.p.targetSha,c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('exclude'),
  readinessRef:records('readiness',{...common,logicalLanes:x.p.lanes}),
  scheduleApprovalRef:records('schedule-approval',{...common,approved:true,backupEnabled:true,
   fenceReceiptSha:hash('fence'),plan:[{handler:x.d.handler,everyMinutes:15},x.p.backup]})});
 set('control_ref',control);set('renew_uid_734',x.q.renewal);set('c15_registry_ref',registryRef);set('c15_work_ref',workRef);
 set('c15_owner_approval_ref',approval);set('market_source_plan_ref',active);set('rolling_domestic_activation_'+active.sha,activation);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:1,expiresAt});
 props.confirmed_install_config_v1=JSON.stringify(cfg);props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 let lanes=0,reads=0,batches=0;
 const env={hash,now:()=>now,get:k=>props[k]??null,set:(k,v)=>props[k]=v,readAppData:r=>{reads++;return files[r.id];}};
 const ports={cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,
  legacyExcluded:true,exclusionReceiptSha:hash('exclude'),fenceReceiptSha:hash('fence')})},operatingIo:{scheduledBackupHoldReason:()=>null}};
 const gas=vm.createContext({Date:class extends Date{static now(){return now;}},ScriptApp:{getScriptId:()=>cfg.projectId},
  PropertiesService:{getScriptProperties:()=>({getProperty:env.get,setProperty:env.set,getProperties(){batches++;return clone(props);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>String(reads),newBlob:t=>({getBytes:()=>Buffer.from(t)})}});
 for(const n of ['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-regular-operations',
  'trigger-binding','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),gas);
 Object.assign(gas,{_snapshotGasOwnerTriggerInventory_:()=>x.p.target,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>ports,_confirmedInputGasPort_:()=>input,
  _makeConfirmedInputAuthority_:()=>authority,
  _rollingPublicationConsumerSha734_:()=>x.s.consumerSha,_readActiveRollingDomesticPlan734_:()=>({eligible:true,planRef:active,
   activationRef:activation,policyRef,expiresAt,plan:{notBefore:now-5000}}),
  _confirmedInstalledTrigger_(h,e){assert.equal(h,x.p.lanes[0]);assert.equal(e,x.event);
   const b=gas._confirmExistingSnapshotTrigger_(cfg,e,h,x.io);assert.equal(b.triggerUid,x.d.uid);lanes++;return lanes===1?{outcome:'SCHEDULED_BUDGET_DEFERRED',automaticResumeRequired:true}:{outcome:'UNCHANGED'};}});
 const run=()=>gas.runConfirmedC15Dispatcher734(x.event).outcome;
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,1);
 const retryAck=JSON.parse(props[root+'c15_clock_ack']);assert.deepEqual(retryAck.positions,[]);assert.equal(retryAck.deferred.position,0);
 advance('nav');x.at(605);now=x.io.now();
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,2);
 const prior=reads,n=batches;assert.equal(run(),'IDLE');assert.equal(batches,n+1);assert.equal(reads,prior);assert.equal(lanes,2);
 x.at(615);now=x.io.now();assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,3);
 advance('fx');x.at(630);now=x.io.now();
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,4);
 assert.equal(run(),'IDLE');assert.equal(lanes,4);
 assert.equal(authority.inspect().source.sourceGeneration,3);
 assert.equal(JSON.parse(props[root+'c15_clock_ack']).positions.length,3);
 const grant=JSON.parse(files[approval.id].text);
 assert.equal(grant.sourceContinuityApproved,true);assert.deepEqual(JSON.parse(files[restoreRef.id].text).source,clone(source));
 console.log('VERIFIED: generation 1→2→3, three slots completed once after one explicit returned deferral, approved baseline restore unchanged');
});

for(const linked of [true,false])test('C15 actual entry expired deferral '+(linked?'approved successor resumes':'unapproved successor held'),()=>{
 const x=c15(),cfg={...x.q.cfg,triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))},root='confirmed_install_'+cfg.epoch+'_';
 const props={},files={},set=(k,v)=>props[root+k]=JSON.stringify(v);let now=x.io.now();
 const records=(kind,data)=>{
  const {epoch,projectId,cloudAppId,packageSha}=cfg;
  const text=JSON.stringify({epoch,projectId,cloudAppId,packageSha,kind,...data}),sha=hash(text);
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';files[sha]={name,text};return {sha,id:sha,name};
 };
 const canon=ctx._confirmedInputCanonical_,ref=k=>({sha:hash(k)}),source={sourceGeneration:15,manifestSha:hash('state')},head={revision:3};
 const registryRef=records('c15-registry-734',{cfg:x.q.cfg,original:x.q.inventory,renewal:x.q.renewal,dispatcher:x.d});
 const active=ref('plan'),activation=ref('act'),policyRef=ref('policy'),expiresAt=x.a.expiresAt;
 const w={...x.task(0,590,610),route:'REGULAR',fullRole:true,obligationSha:hash('same obligation')},job={...w,windowSha:hash(canon(w))};
 const w2={...x.task(0,615,650),jobSha:hash('next slot'),route:'REGULAR',fullRole:true,obligationSha:w.obligationSha,
  supersedesWindowSha:linked?job.windowSha:hash('foreign window')},job2={...w2,windowSha:hash(canon(w2))};
 const workRef=records('c15-work-734',{policySha:policyRef.sha,source,ownerReviewed:true,targetSha:x.p.targetSha,
  tasks:[job,job2],auditAt:expiresAt,expiresAt,revision:1,rebuildApproved:true,generationFloor:0});
 const restoreRef=records('c15-restore-734',{ownerReviewed:true,targetSha:x.p.targetSha,source,backupReadback:true,rawVerified:true,restoreReadOnly:true});
 const approval=records('c15-approval-734',{...x.a,registryRef,active,activation,policyRef,windows:[w,w2],workRef,restoreRef,
  projectionApproved:true,revision:1,scope:'C15_EXACT_SCHEDULE_734',approvalReceipt:'issue734-comment-123'});
 const common={expiresAt,targetSha:x.p.targetSha,c15ApprovalSha:approval.sha,ownerReviewed:true};
 const control=records('control',{mode:'CONFIRMED',expiresAt,c15ApprovalSha:approval.sha,c15RegistrySha:registryRef.sha,c15TargetSha:x.p.targetSha,c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('exclude'),
  readinessRef:records('readiness',{...common,logicalLanes:x.p.lanes}),
  scheduleApprovalRef:records('schedule-approval',{...common,approved:true,backupEnabled:true,
   fenceReceiptSha:hash('fence'),plan:[{handler:x.d.handler,everyMinutes:15},x.p.backup]})});
 set('control_ref',control);set('renew_uid_734',x.q.renewal);set('c15_registry_ref',registryRef);set('c15_work_ref',workRef);
 set('c15_owner_approval_ref',approval);set('market_source_plan_ref',active);set('rolling_domestic_activation_'+active.sha,activation);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:15,expiresAt});
 props.confirmed_install_config_v1=JSON.stringify(cfg);props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 let lanes=0,reads=0,batches=0;
 const env={hash,now:()=>now,get:k=>props[k]??null,set:(k,v)=>props[k]=v,readAppData:r=>{reads++;return files[r.id];}};
 const ports={cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,
  legacyExcluded:true,exclusionReceiptSha:hash('exclude'),fenceReceiptSha:hash('fence')})},operatingIo:{scheduledBackupHoldReason:()=>null}};
 const gas=vm.createContext({Date:class extends Date{static now(){return now;}},ScriptApp:{getScriptId:()=>cfg.projectId},
  PropertiesService:{getScriptProperties:()=>({getProperty:env.get,setProperty:env.set,getProperties(){batches++;return clone(props);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>String(reads),newBlob:t=>({getBytes:()=>Buffer.from(t)})}});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-regular-operations',
  'trigger-binding','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),gas);
 Object.assign(gas,{_snapshotGasOwnerTriggerInventory_:()=>x.p.target,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>ports,_confirmedInputGasPort_:()=>({lock:f=>f(),getPending:()=>null,getHead:()=>head}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false,source,head})}),
  _rollingPublicationConsumerSha734_:()=>x.s.consumerSha,_readActiveRollingDomesticPlan734_:()=>({eligible:true,planRef:active,
   activationRef:activation,policyRef,expiresAt,plan:{notBefore:now-5000}}),
  _confirmedInstalledTrigger_(h,e){assert.equal(h,x.p.lanes[0]);assert.equal(e,x.event);
   const b=gas._confirmExistingSnapshotTrigger_(cfg,e,h,x.io);assert.equal(b.triggerUid,x.d.uid);lanes++;return lanes===1?{outcome:'SCHEDULED_BUDGET_DEFERRED',automaticResumeRequired:true}:{outcome:'UNCHANGED'};}});
 const run=()=>gas.runConfirmedC15Dispatcher734(x.event).outcome;
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,1);
 const deferred=JSON.parse(props[root+'c15_clock_ack']);assert.deepEqual(deferred.positions,[]);assert.equal(deferred.deferred.position,0);
 x.at(615);now=x.io.now();
 if(!linked){
  assert.equal(run(),'MISSED_WINDOW_HELD');assert.equal(lanes,1);
  assert.equal(JSON.parse(props[root+'c15_clock_ack']).retired,undefined);
  return;
 }
 assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,2);
 const ack=JSON.parse(props[root+'c15_clock_ack']);assert.deepEqual(ack.positions,[1]);assert.equal(ack.deferred,undefined);
 assert.equal(ack.retired.length,1);assert.equal(ack.retired[0].from,0);assert.equal(ack.retired[0].to,1);
 const prior=reads,n=batches;assert.equal(run(),'IDLE');assert.equal(batches,n+1);assert.equal(reads,prior);assert.equal(lanes,2);
});

for(const linked of [true,false])test('C15 actual 23:59→00:14 expired deferral '+(linked?'approved successor resumes':'unapproved successor held'),()=>{
 const x=c15();x.at(1439);const cfg={...x.q.cfg,triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))},root='confirmed_install_'+cfg.epoch+'_';
 const props={},files={},set=(k,v)=>props[root+k]=JSON.stringify(v);let now=x.io.now();
 const records=(kind,data)=>{
  const {epoch,projectId,cloudAppId,packageSha}=cfg;
  const text=JSON.stringify({epoch,projectId,cloudAppId,packageSha,kind,...data}),sha=hash(text);
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';files[sha]={name,text};return {sha,id:sha,name};
 };
 const canon=ctx._confirmedInputCanonical_,ref=k=>({sha:hash(k)}),source={sourceGeneration:15,manifestSha:hash('state')},head={revision:3};
 const registryRef=records('c15-registry-734',{cfg:x.q.cfg,original:x.q.inventory,renewal:x.q.renewal,dispatcher:x.d});
 const active=ref('plan'),activation=ref('act'),policyRef=ref('policy'),expiresAt=x.a.expiresAt;
 const w={...x.task(5,1390,1440),route:'REGULAR',fullRole:true,costMs:15000,obligationSha:hash('same obligation')},job={...w,windowSha:hash(canon(w))};
 const w2={...x.task(6,1440,1470,'2026-12-30'),jobSha:hash('next slot'),route:'REGULAR',fullRole:true,obligationSha:w.obligationSha,
  supersedesWindowSha:linked?job.windowSha:hash('foreign window')},job2={...w2,windowSha:hash(canon(w2))};
 const workRef=records('c15-work-734',{policySha:policyRef.sha,source,ownerReviewed:true,targetSha:x.p.targetSha,
  tasks:[job,job2],auditAt:expiresAt,expiresAt,revision:1,rebuildApproved:true,generationFloor:0});
 const restoreRef=records('c15-restore-734',{ownerReviewed:true,targetSha:x.p.targetSha,source,backupReadback:true,rawVerified:true,restoreReadOnly:true});
 const approval=records('c15-approval-734',{...x.a,registryRef,active,activation,policyRef,windows:[w,w2],workRef,restoreRef,
  projectionApproved:true,revision:1,scope:'C15_EXACT_SCHEDULE_734',approvalReceipt:'issue734-comment-123'});
 const common={expiresAt,targetSha:x.p.targetSha,c15ApprovalSha:approval.sha,ownerReviewed:true};
 const control=records('control',{mode:'CONFIRMED',expiresAt,c15ApprovalSha:approval.sha,c15RegistrySha:registryRef.sha,c15TargetSha:x.p.targetSha,c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('exclude'),
  readinessRef:records('readiness',{...common,logicalLanes:x.p.lanes}),
  scheduleApprovalRef:records('schedule-approval',{...common,approved:true,backupEnabled:true,
   fenceReceiptSha:hash('fence'),plan:[{handler:x.d.handler,everyMinutes:15},x.p.backup]})});
 set('control_ref',control);set('renew_uid_734',x.q.renewal);set('c15_registry_ref',registryRef);set('c15_work_ref',workRef);
 set('c15_owner_approval_ref',approval);set('market_source_plan_ref',active);set('rolling_domestic_activation_'+active.sha,activation);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:15,expiresAt});
 props.confirmed_install_config_v1=JSON.stringify(cfg);props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 let lanes=0,reads=0,batches=0;
 const env={hash,now:()=>now,get:k=>props[k]??null,set:(k,v)=>props[k]=v,readAppData:r=>{reads++;return files[r.id];}};
 const ports={cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,
  legacyExcluded:true,exclusionReceiptSha:hash('exclude'),fenceReceiptSha:hash('fence')})},operatingIo:{scheduledBackupHoldReason:()=>null}};
 const gas=vm.createContext({Date:class extends Date{static now(){return now;}},ScriptApp:{getScriptId:()=>cfg.projectId},
  PropertiesService:{getScriptProperties:()=>({getProperty:env.get,setProperty:env.set,getProperties(){batches++;return clone(props);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>String(reads),newBlob:t=>({getBytes:()=>Buffer.from(t)})}});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-regular-operations',
  'trigger-binding','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),gas);
 Object.assign(gas,{_snapshotGasOwnerTriggerInventory_:()=>x.p.target,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>ports,_confirmedInputGasPort_:()=>({lock:f=>f(),getPending:()=>null,getHead:()=>head}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false,source,head})}),
  _rollingPublicationConsumerSha734_:()=>x.s.consumerSha,_readActiveRollingDomesticPlan734_:()=>({eligible:true,planRef:active,
   activationRef:activation,policyRef,expiresAt,plan:{notBefore:now-5000}}),
  _selectJointRollingDueDate734_:()=>({date:'2026-12-29'}),
  _confirmedInstalledTrigger_(h,e){assert.equal(h,x.p.lanes[lanes===0?5:6]);assert.equal(e,x.event);
   const b=gas._confirmExistingSnapshotTrigger_(cfg,e,h,x.io);assert.equal(b.triggerUid,x.d.uid);lanes++;return lanes===1?{outcome:'SCHEDULED_BUDGET_DEFERRED',automaticResumeRequired:true}:{outcome:'UNCHANGED'};}});
 const run=()=>gas.runConfirmedC15Dispatcher734(x.event).outcome;
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,1);
 const deferred=JSON.parse(props[root+'c15_clock_ack']);assert.deepEqual(deferred.positions,[]);assert.equal(deferred.deferred.position,0);
 x.at(1454);now=x.io.now();
 if(!linked){
  assert.equal(run(),'MISSED_WINDOW_HELD');assert.equal(lanes,1);
  assert.equal(JSON.parse(props[root+'c15_clock_ack']).retired,undefined);
  return;
 }
 assert.equal(run(),'RENEWAL_PRIORITY');assert.equal(lanes,1);
 // At exactly 31 min the candidate yields; the verified lease refresh
 // is independent of the outstanding approved successor window.
 set('renew_receipt_734',{...JSON.parse(props[root+'renew_receipt_734']),expiresAt:expiresAt+60000});
 assert.equal(run(),'INDEX_VERIFIED');assert.equal(lanes,2);
 const ack=JSON.parse(props[root+'c15_clock_ack']);assert.deepEqual(ack.positions,[1]);assert.equal(ack.deferred,undefined);
 assert.equal(ack.retired.length,1);assert.equal(ack.retired[0].from,0);assert.equal(ack.retired[0].to,1);
 const prior=reads,n=batches;assert.equal(run(),'IDLE');assert.equal(batches,n+1);assert.equal(reads,prior);assert.equal(lanes,2);
});

test('C15 actual entry unidentified return never advances to approved successor',()=>{
 const linked=true;
 const x=c15(),cfg={...x.q.cfg,triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))},root='confirmed_install_'+cfg.epoch+'_';
 const props={},files={},set=(k,v)=>props[root+k]=JSON.stringify(v);let now=x.io.now();
 const records=(kind,data)=>{
  const {epoch,projectId,cloudAppId,packageSha}=cfg;
  const text=JSON.stringify({epoch,projectId,cloudAppId,packageSha,kind,...data}),sha=hash(text);
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';files[sha]={name,text};return {sha,id:sha,name};
 };
 const canon=ctx._confirmedInputCanonical_,ref=k=>({sha:hash(k)}),source={sourceGeneration:15,manifestSha:hash('state')},head={revision:3};
 const registryRef=records('c15-registry-734',{cfg:x.q.cfg,original:x.q.inventory,renewal:x.q.renewal,dispatcher:x.d});
 const active=ref('plan'),activation=ref('act'),policyRef=ref('policy'),expiresAt=x.a.expiresAt;
 const w={...x.task(0,590,610),route:'REGULAR',fullRole:true,obligationSha:hash('same obligation')},job={...w,windowSha:hash(canon(w))};
 const w2={...x.task(0,615,650),jobSha:hash('next slot'),route:'REGULAR',fullRole:true,obligationSha:w.obligationSha,
  supersedesWindowSha:linked?job.windowSha:hash('foreign window')},job2={...w2,windowSha:hash(canon(w2))};
 const workRef=records('c15-work-734',{policySha:policyRef.sha,source,ownerReviewed:true,targetSha:x.p.targetSha,
  tasks:[job,job2],auditAt:expiresAt,expiresAt,revision:1,rebuildApproved:true,generationFloor:0});
 const restoreRef=records('c15-restore-734',{ownerReviewed:true,targetSha:x.p.targetSha,source,backupReadback:true,rawVerified:true,restoreReadOnly:true});
 const approval=records('c15-approval-734',{...x.a,registryRef,active,activation,policyRef,windows:[w,w2],workRef,restoreRef,
  projectionApproved:true,revision:1,scope:'C15_EXACT_SCHEDULE_734',approvalReceipt:'issue734-comment-123'});
 const common={expiresAt,targetSha:x.p.targetSha,c15ApprovalSha:approval.sha,ownerReviewed:true};
 const control=records('control',{mode:'CONFIRMED',expiresAt,c15ApprovalSha:approval.sha,c15RegistrySha:registryRef.sha,c15TargetSha:x.p.targetSha,c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('exclude'),
  readinessRef:records('readiness',{...common,logicalLanes:x.p.lanes}),
  scheduleApprovalRef:records('schedule-approval',{...common,approved:true,backupEnabled:true,
   fenceReceiptSha:hash('fence'),plan:[{handler:x.d.handler,everyMinutes:15},x.p.backup]})});
 set('control_ref',control);set('renew_uid_734',x.q.renewal);set('c15_registry_ref',registryRef);set('c15_work_ref',workRef);
 set('c15_owner_approval_ref',approval);set('market_source_plan_ref',active);set('rolling_domestic_activation_'+active.sha,activation);
 set('renew_receipt_734',{triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED',operatingSchedules:2,controlSha:control.sha,sourceGeneration:15,expiresAt});
 props.confirmed_install_config_v1=JSON.stringify(cfg);props['confirmed_input_v1_'+cfg.epoch+'_head']=JSON.stringify(head);
 let lanes=0,reads=0,batches=0;
 const env={hash,now:()=>now,get:k=>props[k]??null,set:(k,v)=>props[k]=v,readAppData:r=>{reads++;return files[r.id];}};
 const ports={cfg,ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,
  legacyExcluded:true,exclusionReceiptSha:hash('exclude'),fenceReceiptSha:hash('fence')})},operatingIo:{scheduledBackupHoldReason:()=>null}};
 const gas=vm.createContext({Date:class extends Date{static now(){return now;}},ScriptApp:{getScriptId:()=>cfg.projectId},
  PropertiesService:{getScriptProperties:()=>({getProperty:env.get,setProperty:env.set,getProperties(){batches++;return clone(props);}})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{getUuid:()=>String(reads),newBlob:t=>({getBytes:()=>Buffer.from(t)})}});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-regular-operations',
  'trigger-binding','confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),gas);
 Object.assign(gas,{_snapshotGasOwnerTriggerInventory_:()=>x.p.target,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>ports,_confirmedInputGasPort_:()=>({lock:f=>f(),getPending:()=>null,getHead:()=>head}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false,source,head})}),
  _rollingPublicationConsumerSha734_:()=>x.s.consumerSha,_readActiveRollingDomesticPlan734_:()=>({eligible:true,planRef:active,
   activationRef:activation,policyRef,expiresAt,plan:{notBefore:now-5000}}),
  _confirmedInstalledTrigger_(h,e){assert.equal(h,x.p.lanes[0]);assert.equal(e,x.event);
   const b=gas._confirmExistingSnapshotTrigger_(cfg,e,h,x.io);assert.equal(b.triggerUid,x.d.uid);lanes++;throw Error('MOCK_LOST_WRITER_RESPONSE');}});
 const run=()=>gas.runConfirmedC15Dispatcher734(x.event).outcome;
 assert.equal(run(),'PROJECTION_READBACK');assert.equal(run(),'RECONCILE_REQUIRED');assert.equal(lanes,1);
 x.at(615);now=x.io.now();
 assert.equal(run(),'RECONCILE_HELD');assert.equal(lanes,1);
 assert.equal(props[root+'c15_clock_ack'],undefined);
});

test('C15 batches the actual two approved NAV sources by exact day; no singleton or wider-date dispatch',()=>{
 const g=vm.createContext({}),x=c15(),day='2026-12-29',target='2026-12-28',now=Date.parse(day+'T16:30:00+09:00'),h=hash('plan');
 for(const f of ['confirmed-input-manifest','confirmed-source-publication','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const codes=['F00001','F00002'],navJobs=codes.map(code=>({kind:'NAV',handler:x.p.lanes[2],runDayStatus:'OPEN',runDate:day,
  from:target,to:target,code,navObservationThrough:'2027-01-04',providerOpenDates:[day],navRetryOnHourly:false,earlyInboxRoutes:[]}));
 const active={eligible:true,planRef:{sha:h},expiresAt:now+3600000,plan:{notBefore:now-3600000,rollingApproval:true,jobs:navJobs}};
 const batch=codes.map(code=>({code,releaseRef:{sha:hash(code)}}));
 const w={...x.task(2,990,1030),date:target,route:'EARLY_NAV',provider:'KOFIA_OFFICIAL_DISPLAY',planSha:h,navBatch:batch};
 w.expiresAt=w.deadline;
 const a={expiresAt:active.expiresAt,windows:[w]},job={...w,windowSha:hash(g._confirmedInputCanonical_(w)),releaseSha:hash(g._confirmedInputCanonical_(batch))};
 let admitted=codes.map(code=>({code,targetDate:target,handler:x.p.lanes[0]})),witness=[],badRelease=false;
 g._readReviewedEarlyNavInboxScope734_=()=>({past:admitted,witness,publicationAuthorized:false});
 g._readJointCashRecord734_=(env,cfg,ref)=>({ownerReviewed:true,official:!badRelease,date:target,jobSha:w.jobSha,planSha:h,
  code:batch.find(b=>b.releaseRef.sha===ref.sha)?.code,provider:w.provider,observedAt:now-1,rawSha:hash('raw')});
 const env={get:()=>null,hash,now:()=>now},cfg={epoch:'fake'};
 const run=()=>g._confirmedC15Route734_(env,cfg,job,active,a);
 const route=run();assert.equal(route.mode,'REVIEWED_INBOX_ONLY');assert.deepEqual(Array.from(route.navJobs,x=>x.code),codes);
 admitted=admitted.slice(0,1);assert.equal(run(),null);
 admitted=codes.map(code=>({code,targetDate:target,handler:x.p.lanes[0]}));witness=[{code:'F00001'}];assert.equal(run(),null);
 witness=[];badRelease=true;assert.equal(run(),null);
 badRelease=false;assert.equal(g._confirmedC15Route734_(env,cfg,{...job,releaseSha:hash('wrong')},active,a),null);
});

test('C15 NAV clock does not ACK a returned negative, partial, unrelated or unverified replay; exact retained completion only',()=>{
 const g=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const date='2026-12-28',source={sourceGeneration:15,manifestSha:hash('source')},active={planRef:{sha:hash('plan')}},cfg={epoch:'fixture'};
 const navJobs=['F00001','F00002'].map(code=>({code,date,jobSha:hash(code)})),route={mode:'REVIEWED_INBOX_ONLY',navJobs};
 const result={outcome:'SOURCE_COLLECTION_CHECKED',jobs:navJobs.map(j=>({jobSha:j.jobSha,outcome:'SOURCE_ONLY',receiptSha:hash('r'+j.code)})),
  replays:navJobs.map(j=>({jobSha:j.jobSha,outcome:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:hash('p'+j.code),
   dateExtracts:[{ref:{sha:hash('e'+j.code)},kind:'nav',sourceDate:date,rowsSha:hash('rows'+j.code)}]}))};
 const map=new Map(),root='confirmed_install_fixture_',env={get:k=>map.get(k)??null,hash};
 const run=r=>g._confirmedC15NavBatchReadback734_(env,cfg,active,route,r,source);
 assert.equal(run(result),true);assert.equal(run({...result,jobs:[{...result.jobs[0],outcome:'PROVIDER_UNAVAILABLE'},result.jobs[1]]}),false);
 assert.equal(run({...result,replays:result.replays.slice(0,1)}),false);
 assert.equal(run({...result,jobs:[...result.jobs,{jobSha:hash('unrelated')}]}),false);
 const partial={...result,jobs:result.jobs.slice(0,1),replays:result.replays.slice(0,1)};
 assert.equal(run(partial),false);
 const j=navJobs[1],rs=hash('retained-receipt'),ps=hash('retained-replay');
 map.set(root+'market_source_'+j.jobSha,JSON.stringify({sha:rs}));
 map.set(root+'market_replay_'+j.jobSha,JSON.stringify({sha:ps}));
 let stale=false;
 g._readJointCashRecord734_=(e,c,r,k)=>k==='market-source-result'?{outcome:'SOURCE_ONLY',scope:'SOURCE_COLLECTION_ONLY',confirmed:false,
  sourceEvidenceVerified:false,planSha:active.planRef.sha,jobSha:j.jobSha,job:{kind:'NAV',code:j.code,from:date,to:date},receiptSha:rs,
  source:stale?{sourceGeneration:14}:source}:{jobSha:j.jobSha,receiptSha:rs,source};
 g._ownerIssueMarketDateExtracts734_=(e)=>{assert.throws(()=>e.create(),/READ_ONLY/);return [{kind:'nav',sourceDate:date}];};
 assert.equal(run(partial),true);stale=true;assert.equal(run(partial),false);
});

test('C15 first-cutover pack enumerates exact old-to-new registry, immutable rollback and work without approval or mutation',()=>{
 const x=c15(),{q,p,d}=x,src={sourceGeneration:15},head={revision:38},now=x.io.now();
 const ref=n=>({sha:hash(n),id:'fixture-'+n,name:n}),live={now,ownerVerified:true,singleWriter:true,pending:false,
  controlMode:'CONFIRMED',oldRegistryReadback:true,oldControlReadback:true,oldScheduleReadback:true,newUidInert:true,
  actualInventory:q.inventory.concat(d),controlRef:ref('control'),scheduleRef:ref('schedule'),readinessRef:ref('readiness'),
  head,source:src,active:{eligible:true,planRef:ref('plan'),policyRef:ref('policy'),activationRef:ref('activation'),
   consumerSha:hash('consumer'),expiresAt:Date.parse('2026-12-31T00:00:00+09:00')},
  restore:{head,source:src,seed:{revision:1},snapshotDigest:hash('snapshot'),journalSha:hash('journal'),
   backupReadback:true,restoreReadOnly:true,rawVerified:true}};
 const base=Date.parse('2026-12-30T00:00:00+09:00'),windows=
  [[0,60],[1,1140],[2,525],[3,1230],[4,1330],[5,1390],[6,0]].map(([i,min])=>({...x.task(i,0,30),
   date:'2026-12-30',runDay:'2026-12-30',earliest:base+min*60000,deadline:base+(min+30)*60000,expiresAt:live.active.expiresAt,
   route:'REGULAR',fullRole:true,planSha:live.active.planRef.sha}));
 live.reviewedWindowSetSha=hash(ctx._confirmedInputCanonical_(windows));
 live.cutoverFence={state:'CONTROL_POINTER_CLOSED',writesOpen:false,currentControlRef:null,noInFlightWriter:true,pending:false,
  archiveReadback:true,archivedControlRef:live.controlRef,head,source:src,observedAt:now-1000};
 const args=[q.cfg,q.inventory,q.renewal,d],run=(l=live,w=windows)=>ctx._prepareConfirmedC15TransitionPack734_(...args,l,w,hash);
 const pack=run();assert.equal(pack.outcome,'C15_TRANSITION_PROPOSAL_ONLY');
 assert.equal(pack.retire.length,7);assert.equal(pack.retain.length,2);assert.equal(Object.keys(pack.targetCfg.triggers).length,2);
 assert.equal(pack.logicalLanes.length,7);assert.equal(pack.triggerMutationAuthorized,false);assert.equal(pack.approval.ownerApproved,false);
 assert.equal(pack.work.ownerReviewed,false);assert.equal(pack.restore.ownerReviewed,false);assert.equal(pack.rollback.backupReadback,false);
 assert.equal(pack.work.tasks[0].windowSha,hash(ctx._confirmedInputCanonical_(windows[0])));
 const typed=[{...windows[0],route:'C_DISPLAY',operation:'C_DISPLAY',fullRole:false,obligationSha:hash('display-obligation')}];
 const typedLive={...live,operationMode:'C_ONLY',reviewedWindowSetSha:hash(ctx._confirmedInputCanonical_(typed))};
 const typedPack=run(typedLive,typed);assert.equal(typedPack.approval.operationMode,'C_ONLY');
 assert.equal(typedPack.approval.ownerApproved,false);assert.equal(typedPack.coverageRequired.length,13);
 assert.throws(()=>run({...typedLive,reviewedWindowSetSha:live.reviewedWindowSetSha},windows),/C15_CUTOVER_WINDOWS/);

 for(const change of [{pending:true},{newUidInert:false},{actualInventory:p.target},{restore:{...live.restore,rawVerified:false}},
  {restore:{...live.restore,head:{revision:37}}}])assert.throws(()=>run({...live,...change}),/C15_CUTOVER/);
 for(const change of [{currentControlRef:live.controlRef},{writesOpen:true},{noInFlightWriter:false},
  {archiveReadback:false},{observedAt:now-300001},{head:{revision:37}}])
  assert.throws(()=>run({...live,cutoverFence:{...live.cutoverFence,...change}}),/C15_CUTOVER_FENCE/);
 assert.throws(()=>run({...live,cutoverFence:undefined}),/C15_CUTOVER_FENCE/);
 // Real legacy renewal rejects adding a dispatcher to the open inventory.
 const regular=plan;
 assert.throws(()=>ctx._ownerCheckScheduleInventory1680_(q.cfg,q.inventory.filter(t=>t.uid!==q.renewal.uid).concat(d),regular),/OWNER_SCHEDULE_INVENTORY/);
 assert.throws(()=>run(live,windows.slice(1)),/C15_CUTOVER_WINDOWS/);
 const changed=[{...windows[0],planSha:hash('other')},...windows.slice(1)];
 assert.throws(()=>run({...live,reviewedWindowSetSha:hash(ctx._confirmedInputCanonical_(changed))},changed),/C15_CUTOVER_WINDOW/);
 const dup=[...windows,...windows];assert.throws(()=>run({...live,reviewedWindowSetSha:hash(ctx._confirmedInputCanonical_(dup))},dup),/C15_WORK_UNVERIFIED/);
});

test('C15 returned source budget stop resumes; uncertain receipts and cross-batch results remain held',()=>{
 const route={mode:'REVIEWED_INBOX_ONLY',navJobs:[{jobSha:hash('a')},{jobSha:hash('b')}]},run=r=>ctx._confirmedC15ReturnedDeferral734_(route,r);
 const result={outcome:'SOURCE_COLLECTION_PARTIAL_UNVERIFIED',failureStage:'EXECUTION_BUDGET',confirmed:false,sourceEvidenceVerified:false,
  jobs:[{jobSha:hash('a'),outcome:'SOURCE_ONLY',receiptSha:hash('receipt')}],replays:[{jobSha:hash('a'),outcome:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:hash('replay')}]};
 assert.equal(run(result),true);
 assert.equal(run({...result,outcome:'SCHEDULED_BUDGET_DEFERRED',jobs:[],replays:[]}),true);
 for(const stage of ['RECEIPT_WRITE','SOURCE_READBACK','PROVIDER_COLLECTION','NAV_ATTEMPT_IN_FLIGHT_OR_RECEIPT_DRIFT'])
  assert.equal(run({...result,failureStage:stage}),false);
 assert.equal(run({...result,jobs:[{jobSha:hash('unrelated')}]}),false);
 assert.equal(run({...result,replays:[{jobSha:hash('a'),outcome:'RAW_REPLAY_UNVERIFIED'}]}),false);
 assert.equal(run({...result,confirmed:true}),false);
 assert.equal(run({...result,jobs:[...result.jobs,...result.jobs]}),false);
 assert.equal(run({...result,replays:[...result.replays,...result.replays]}),false);
});
test('C15 shadow physical callback is inert on original registry, even with due work; wrong mixed registry fails closed',()=>{
 const x=c15(),g=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperties:()=>({confirmed_install_config_v1:JSON.stringify(cfg)})})},
  ScriptApp:{getScriptId:()=>x.q.cfg.projectId}});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 let cfg=x.q.cfg;
 // No GAS owner env, storage writer or network is provided: any attempt fails.
 assert.equal(g.runConfirmedC15Dispatcher734(x.event).outcome,'C15_SHADOW_INERT');
 cfg={...cfg,triggers:{...cfg.triggers,rogue:{uid:'rogue'}}};
 assert.throws(()=>g.runConfirmedC15Dispatcher734(x.event),/C15_UID/);
 cfg={...x.q.cfg,triggers:Object.fromEntries(x.p.target.filter(t=>t.uid!==x.q.renewal.uid).map(t=>[t.handler,t]))};
 assert.throws(()=>g.runConfirmedC15Dispatcher734({triggerUid:'old-uid'}),/C15_UID/);
});

test('C typed date tasks use one direct operation, never the old full clock; C_ONLY rejects REGULAR',()=>{
 const x=c15(),g=vm.createContext({}),date='2026-12-28',today='2026-12-29',h=hash('active');
 for(const f of ['confirmed-input-manifest','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const cfg=x.q.cfg,event=x.event,run={handler:x.d.handler,triggerUid:x.d.uid,runId:'r'},claim={runId:'r',state:'DIRTY'};
 const env={now:x.io.now,hash},active={eligible:true,planRef:{sha:h},plan:{notBefore:x.io.now()-1000},expiresAt:x.a.expiresAt};
 let old=0,joint=0,evals=0;
 g._confirmedInstalledTrigger_=()=>{old++;throw Error('LEGACY');};
 g._ownerExecuteJointScheduledCashGas734_=(handler,e,manual)=>{assert.equal(manual,undefined);assert.equal(g._confirmedC15ExactTask734_(e,handler,'C_JOINT_DATE'),date);joint++;return {date};};
 g._confirmedInstalledEntry_=()=>({handleTrigger(handler,e){assert.equal(g._confirmedC15ExactTask734_(e,handler,'C_EVALUATE_DATE'),date);evals++;return {date};}});
 for(const mode of ['C_JOINT_DATE','C_EVALUATE_DATE']){
  const w={...x.task(0,590,650),date,runDay:today,route:mode,operation:mode,obligationSha:hash(mode),planSha:h,fullRole:false};
  const job={...w,windowSha:hash(g._confirmedInputCanonical_(w))};
  const a={expiresAt:active.expiresAt,windows:[w],operationMode:'C_ONLY'};
  const route=g._confirmedC15Route734_(env,cfg,job,active,a);
  assert.equal(route.targetDate,date);assert.equal(route.mode,mode);
  assert.equal(g._dispatchConfirmedC15Owner734_(cfg,event,run,route,claim,()=>true,{}).date,date);
  assert.equal(g._confirmedC15ExactTask734_(event,route.handler,mode),null);
  assert.equal(g._confirmedC15Route734_(env,cfg,{...job,date:'2026-12-27'},active,a),null);
 }
 const w={...x.task(0,590,650),route:'REGULAR',planSha:h,fullRole:true},job={...w,windowSha:hash(g._confirmedInputCanonical_(w))};
 assert.equal(g._confirmedC15Route734_(env,cfg,job,active,{expiresAt:active.expiresAt,windows:[w],operationMode:'C_ONLY'}),null);
 assert.equal(old,0);assert.equal(joint,1);assert.equal(evals,1);
});

test('C exact evaluation enters the actual operating entry and rejects a different pending date before Writer',()=>{
 const x=c15(),g=vm.createContext({}),cfg={...x.q.cfg,release:hash('release'),
  triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))};
 for(const f of ['confirmed-input-manifest','trigger-binding','confirmed-operating-entry','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 vm.runInContext("const CONFIRMED_PORTFOLIO_HANDLER_ROLE_={runPendingTradeSnapshotRebuild:'CALCULATE_IMPACT_DATE'};",g);
 const target='2026-12-28',source={sourceGeneration:15,manifestSha:hash('state')},checkpoint=[cfg.epoch,24,hash('snapshot'),15,source.manifestSha];
 let pending='2026-12-27',writes=0,old=0;
 const runtime={readForDevice:()=>({currentInput:source,checkpoint}),readScheduledImpactView:()=>({view:{currentInput:source,checkpoint},impact:{source,checkpoint,nextDate:pending,
  readiness:pending?{date:pending,source,confirmed:true,readinessSha:hash('ready')}:null}}),readMutationImpact(){throw Error('duplicate impact read');},
  runForDevice(){throw Error('DEVICE');},runForHandler(h,r){assert.equal(r.date,target);writes++;return {calculationExecuted:true};}};
 const io={withExecutionLease:f=>f(),readControl:()=>({mode:'CONFIRMED',epoch:cfg.epoch,release:cfg.release,writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0}),
  resolveTarget(){throw Error('unexpected resolver');},readOwnerCredential:()=>'fixture',listOwnerTriggers:()=>x.p.target,now:x.io.now,hash,runNonce:()=>'nonce',handleObservation(){throw Error('observation');}};
 const entry=g._makeConfirmedOperatingEntry_(runtime,cfg,io);
 g._confirmedInstalledEntry_=()=>entry;g._confirmedInstalledTrigger_=()=>{old++;throw Error('LEGACY');};
 const event=x.event,run={handler:x.d.handler,triggerUid:x.d.uid,runId:'r'},claim={runId:'r',state:'DIRTY'};
 const call=()=>g._dispatchConfirmedC15Owner734_(cfg,event,run,{handler:x.p.lanes[0],mode:'C_EVALUATE_DATE',targetDate:target},claim,()=>true,{});
 assert.equal(call().outcome,'C15_EXACT_DATE_WAIT');assert.equal(writes,0);
 pending=null;assert.equal(call().outcome,'C15_EXACT_DATE_WAIT');assert.equal(writes,0);
 pending=target;assert.equal(call().calculationExecuted,true);assert.equal(writes,1);assert.equal(old,0);
});

test('C exact evaluation lost acknowledgement uses only same-date same-source saved receipt',()=>{
 const g=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const date='2026-12-28',cfg={epoch:'fixture'},source={sourceGeneration:15,manifestSha:hash('source')},
  live={head:{revision:38},source,snapshotDigest:hash('snapshot')},rows=[[date,'A','fixture']],id=g._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',date,source,hash);
 const r={eventId:id,dates:[date],source,batchSha:hash(JSON.stringify([{date,rows}])),payloadSha:hash('payload'),beforeDigest:hash('before'),afterDigest:hash('after'),generation:24,outcome:'PERSISTED'};
 let journal=[r],current=live.head,actualRows=rows;
 const authority={io:{lock:f=>f(),getPending:()=>null,getHead:()=>current,readState:()=>({journal,generation:24,rows:actualRows,digest:live.snapshotDigest})}};
 const input={getPending:()=>null,getHead:()=>current};
 const run=()=>g._confirmedC15VerifiedEvaluation734_({hash},cfg,authority,{date},live,input);
 assert.equal(run(),hash(g._confirmedInputCanonical_(r)));
 journal=[];assert.equal(run(),null);
 journal=[{...r,dates:['2026-12-27']}];assert.throws(run,/C15_EVAL_RECEIPT/);
 journal=[r];actualRows=[];assert.throws(run,/C15_EVAL_RECEIPT/);
 actualRows=rows;current={revision:39};assert.throws(run,/C15_EVAL_DRIFT/);
});

test('C source and optional maintenance direct lanes never call the old full-clock wrapper',()=>{
 const x=c15(),g=vm.createContext({}),today='2026-12-29',target='2026-12-28',h=hash('plan');
 for(const f of ['confirmed-input-manifest','confirmed-c-process734-c15-owner'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const event=x.event,run={handler:x.d.handler,triggerUid:x.d.uid,runId:'r'},claim={runId:'r',state:'DIRTY'},cfg=x.q.cfg;
 let old=0,calls=[];
 g._confirmedInstalledTrigger_=()=>{old++;throw Error('LEGACY');};
 g._ownerRunScheduledMarketSourceGas734_=(handler,e)=>{const q=g._confirmedC15ExactSource734_(e,handler);assert.equal(q.date,target);assert.equal(q.kind,'NAV');assert.deepEqual(Array.from(q.codes),['F00002']);calls.push('market');return {};};
 g._ownerRunScheduledKmbFxGas734_=()=>{calls.push('fx');return {};};
 g._ownerMaintainNhMorningSessionGas734_=()=>{calls.push('nh');return {};};
 g._ownerRefreshExistingAppDisplay734_=()=>{calls.push('display');return {};};
 g._ownerRunScheduledSeibroMonthlyGas734_=()=>{calls.push('dividend');return {};};
 g._confirmedInstalledEntry_=()=>({handleTrigger(){calls.push('history');return {};}});
 const env={now:x.io.now,hash},active={eligible:true,planRef:{sha:h},plan:{notBefore:x.io.now()-1000},expiresAt:x.a.expiresAt};
 g._scheduledMarketJobs734_=()=>[{kind:'NAV',code:'F00002',from:target,to:target,runDayStatus:'OPEN'}];
 const w={...x.task(2,590,650),date:target,runDay:today,route:'C_MARKET_DATE',operation:'C_MARKET_DATE',sourceKind:'NAV',navCodes:['F00002'],obligationSha:hash('nav'),planSha:h,fullRole:false};
 const a={expiresAt:active.expiresAt,windows:[w],operationMode:'C_ONLY'},job={...w,windowSha:hash(g._confirmedInputCanonical_(w))};
 const r=g._confirmedC15Route734_(env,cfg,job,active,a);assert.equal(r.mode,'C_MARKET_DATE');
 const invoke=route=>g._dispatchConfirmedC15Owner734_(cfg,event,run,route,claim,()=>true,{});
 invoke(r);assert.equal(g._confirmedC15ExactSource734_(event,r.handler),null);
 for(const [mode,lane] of [['C_FX_DATE',4],['C_NH_SESSION',0],['C_DISPLAY',0],['C_DIVIDEND',0],['C_HISTORY_DATE',5]])invoke({handler:x.p.lanes[lane],mode,targetDate:today});
 assert.deepEqual(calls,['market','fx','nh','display','dividend','history']);assert.equal(old,0);
 assert.equal(g._confirmedC15CloseReplay734_({mode:'C_MARKET_DATE',targetDate:today},{outcome:'SOURCE_COLLECTION_CHECKED',jobs:[],replays:[]}),false);
 const closing={outcome:'SOURCE_COLLECTION_CHECKED',jobs:[{outcome:'SOURCE_ONLY',jobSha:hash('close'),receiptSha:hash('receipt')}],
  replays:[{outcome:'VERIFIED_RAW_REPLAY_ONLY',jobSha:hash('close'),receiptSha:hash('proof'),dateExtracts:[{kind:'closingPrices',sourceDate:today,ref:{sha:hash('x')},rowsSha:hash('row')}]}]};
 assert.equal(g._confirmedC15CloseReplay734_({mode:'C_MARKET_DATE',targetDate:today},closing),true);
 assert.equal(g._confirmedC15CloseReplay734_({mode:'C_MARKET_DATE',targetDate:target},closing),false);
});

test('2027 exact stored-input C successor admits evaluation only, never an unreviewed new provider',()=>{
 const g=vm.createContext({}),x=c15(),today='2027-01-02',now=Date.parse(today+'T09:00:00+09:00'),end=now+3600000;
 for(const f of ['confirmed-input-manifest','confirmed-c-process734-c15-owner'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const active={eligible:true,planRef:{sha:hash('plan')},policyRef:{sha:hash('policy')},activationRef:{sha:hash('activation')},plan:{notBefore:now-1000},expiresAt:end};
 const w={...x.task(0,0,60),date:'2026-12-31',runDay:today,earliest:now-1000,deadline:end,expiresAt:end,route:'C_EVALUATE_DATE',operation:'C_EVALUATE_DATE',
  fullRole:false,obligationSha:hash('obligation'),planSha:active.planRef.sha};
 const job={...w,windowSha:hash(g._confirmedInputCanonical_(w))};
 const a={expiresAt:end,windows:[w],operationMode:'C_ONLY',consumerSha:hash('consumer'),storedSuccessorRef:{sha:hash('successor')}};
 let proof={scope:'C15_STORED_INPUT_ONLY_2027',ownerReviewed:true,approved:true,providerCollectionAuthorized:false,consumerSha:a.consumerSha,
  planRef:active.planRef,policyRef:active.policyRef,activationRef:active.activationRef,notBefore:now-1000,expiresAt:end,windows:[
   {windowSha:job.windowSha,jobSha:job.jobSha,date:job.date,runDay:today,operation:job.route}]};
 g._readJointCashRecord734_=()=>proof;const env={hash,now:()=>now},cfg=x.q.cfg;
 assert.equal(g._confirmedC15Route734_(env,cfg,job,active,a).mode,'C_EVALUATE_DATE');
 assert.equal(g._confirmedC15Route734_(env,cfg,job,active,{...a,storedSuccessorRef:null}),null);
 const previous=proof;proof={...previous,providerCollectionAuthorized:true};assert.equal(g._confirmedC15Route734_(env,cfg,job,active,a),null);
 proof={...previous,activationRef:{sha:hash('other')}};assert.equal(g._confirmedC15Route734_(env,cfg,job,active,a),null);
 proof=previous;assert.equal(g._confirmedC15StoredSuccessor734_(env,cfg,{...job,route:'C_FX_DATE'},active,a),false);
 assert.equal(g._confirmedC15StoredSuccessor734_(env,cfg,{...job,route:'C_MARKET_DATE'},active,a),false);
});

test('C FX and dividend completion require durable proof, not a returned pointer or slot claim',()=>{
 const g=vm.createContext({});for(const f of ['confirmed-input-manifest','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const cfg={epoch:'fixture'},root='confirmed_install_fixture_',date='2026-12-29',ref={sha:hash('raw')},fxPolicySha=hash('policy'),rawBytes=Buffer.from('fixture');
 const route={mode:'C_FX_DATE',targetDate:date,fxPolicySha},result={outcome:'KMB_JOINT_RAW_RETAINED',linked:false,rawRef:ref};
 const source={sourceGeneration:15},dateProofRef={sha:hash('calendar')},pin={date,rawRef:ref,observedSource:source,policyRef:{sha:fxPolicySha},dateProofRef};
 const props=new Map(),env={get:k=>props.get(k)??null},key=root+'joint_auto_kmb_'+date;
 g._readJointCashRecord734_=()=>({target:date,scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',calendarEvidenceSha:dateProofRef.sha,
  expectedSource:source,base64:rawBytes.toString('base64'),responseBytes:rawBytes.length,rawSha:hash(rawBytes)});
 g._dec18KmbGasCodec734_=()=>({decodeRaw:s=>Buffer.from(s,'base64'),hashBytes:hash});
 const run=()=>g._confirmedC15MaintenanceAck734_(env,cfg,route,result);
 assert.equal(run(),false);props.set(key,JSON.stringify(pin));assert.equal(run(),false);
 props.set(root+'backup_standalone_'+ref.sha,JSON.stringify(ref));assert.equal(run(),true);
 props.set(key,JSON.stringify({...pin,policyRef:{sha:hash('wrong')}}));assert.equal(run(),false);
 const dividend={mode:'C_DIVIDEND'};
 assert.equal(g._confirmedC15MaintenanceAck734_(env,cfg,dividend,{outcome:'ALREADY_ATTEMPTED',historyWritten:false}),false);
 assert.equal(g._confirmedC15MaintenanceAck734_(env,cfg,dividend,{outcome:'REVIEW_REQUIRED',historyWritten:false,evidenceRef:{sha:hash('missing')}}),false);
 assert.equal(g._confirmedC15MaintenanceAck734_(env,cfg,dividend,{outcome:'REVIEW_REQUIRED',historyWritten:false,evidenceRef:ref}),true);
});

test('C-only commit stages exact 9→3 while fenced; lost deletion ACK resumes only remaining UIDs',()=>{
 const x=c15(),gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const {p,q,d}=x,head={revision:38},source={sourceGeneration:15},ref=k=>({sha:hash(k)}),operationSha=hash('installer');
 const targetCfg={...q.cfg,triggers:Object.fromEntries(p.target.filter(t=>t.uid!==q.renewal.uid).map(t=>[t.handler,{uid:t.uid,eventType:'CLOCK',source:''}]))};
 const grant={scope:'C15_FENCED_C_ONLY_COMMIT_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:x.io.now()-1,expiresAt:x.io.now()+3600000,
  operationSha,oldCfg:q.cfg,targetCfg,original:q.inventory,renewal:q.renewal,dispatcher:d,fenceRef:ref('fence'),approvalRef:ref('approval'),
  oldControlRef:ref('old'),targetControlRef:ref('new'),head,source,baselineSha:p.baselineSha,targetSha:p.targetSha,retire:q.inventory.filter(t=>!p.target.some(r=>r.uid===t.uid))};
 let cfg=q.cfg,control=null,inventory=q.inventory.concat(d),pending=false,deleted=[],staged=0,opened=0,ready=true,lose=true,intent=null,currentHead=head;
 const io={hash,now:x.io.now,operationSha,withOwnerLock:f=>f(),snapshot:()=>({cfg,controlRef:control,head:currentHead,source,pending,inventory:clone(inventory)}),
  prepareIntent(g,p,i){intent=i;},readCommitted(g,p,i){return same(intent,i)&&same(control,g.targetControlRef)&&same(cfg,targetCfg)&&inventory.length===3;},
  fenceStillCurrent:()=>true,verifyTarget:()=>ready,pinsReadback:()=>staged===1,readbackTarget:()=>staged===1&&same(control,grant.targetControlRef),
  removeTrigger(t){assert.equal(control,null);deleted.push(t.uid);inventory=inventory.filter(r=>r.uid!==t.uid);if(lose){lose=false;throw Error('lost deletion ACK');}},
  stagePins(){assert.equal(control,null);assert.equal(inventory.length,3);cfg=targetCfg;staged=1;},openControl(){assert.equal(staged,1);assert.equal(control,null);control=grant.targetControlRef;opened++;}};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),run=()=>gctx._confirmedC15CommitCutover734_(io,grant);
 ready=false;assert.throws(run,/TARGET_AUTHORITY/);assert.equal(deleted.length,0);
 ready=true;pending=true;assert.throws(run,/BASELINE/);assert.equal(deleted.length,0);pending=false;
 assert.throws(run,/lost deletion ACK/);assert.equal(deleted.length,1);assert.equal(control,null);
 assert.equal(run().outcome,'C15_COMMITTED_READBACK');assert.equal(deleted.length,7);assert.equal(new Set(deleted).size,7);assert.equal(opened,1);
 // A real C wake may advance HEAD, even if the installer lost its response.
 currentHead={revision:39};pending=true;x.m.clock=grant.expiresAt+1;
 assert.equal(run().outcome,'C15_ALREADY_COMMITTED_READBACK');assert.equal(opened,1);assert.equal(inventory.length,3);
 const held=intent;intent=null;assert.throws(run,/GRANT/);intent=held;
 assert.deepEqual(inventory.map(t=>t.uid).sort(),p.target.map(t=>t.uid).sort());
});

test('C cutover fence before inert creation; lost create ACK never creates second dispatcher',()=>{
 const x=c15(),gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const {p,q,d}=x,head={revision:38},source={sourceGeneration:15},ref=k=>({sha:hash(k)}),operationSha=hash('fence-installer');
 const grant={scope:'C15_FENCE_SHADOW_ONLY_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:x.io.now()-1,expiresAt:x.io.now()+3600000,
  operationSha,oldCfg:q.cfg,original:q.inventory,renewal:q.renewal,oldControlRef:ref('old'),restoreRef:ref('restore'),head,source,baselineSha:p.baselineSha};
 let control=grant.oldControlRef,inventory=clone(q.inventory),archived=false,attempt=false,creates=0,closed=0,backup=true,lose=true;
 const io={hash,now:x.io.now,operationSha,withOwnerLock:f=>f(),snapshot:()=>({cfg:q.cfg,controlRef:control,head,source,pending:false,inventory:clone(inventory)}),
  verifyBaseline:()=>backup,archiveAndClose(){archived=true;control=null;closed++;},archiveReadback:()=>archived&&control===null,
  attemptRecorded:()=>attempt,recordAttempt(){assert.equal(control,null);attempt=true;},
  createShadow(){assert.equal(control,null);creates++;inventory.push(d);if(lose){lose=false;throw Error('lost create ACK');}},
  recordFence:()=>ref('fence'),fenceReadback:()=>true};
 const run=()=>gctx._confirmedC15FenceShadow734_(io,grant);
 backup=false;assert.throws(run,/OLD_CONTROL/);assert.equal(closed,0);assert.equal(creates,0);
 backup=true;assert.throws(run,/lost create ACK/);assert.equal(closed,1);assert.equal(creates,1);assert.equal(control,null);
 assert.equal(run().outcome,'C15_FENCED_SHADOW_READBACK');assert.equal(creates,1);assert.equal(inventory.length,10);
 inventory=inventory.filter(t=>t.uid!==d.uid);assert.throws(run,/CREATE_UNCERTAIN/);assert.equal(creates,1);
});

test('C15 shadow failure before trigger creation: same grant held, fresh exact recovery retries once',()=>{
 const x=c15(),gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const {p,q,d}=x,head={revision:38},source={sourceGeneration:16},ref=k=>({sha:hash(k)}),operationSha=hash('stage');
 const prior={scope:'C15_FENCE_SHADOW_ONLY_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:x.io.now()-1,expiresAt:x.io.now()+3600000,
  operationSha,oldCfg:q.cfg,original:q.inventory,renewal:q.renewal,oldControlRef:ref('old'),restoreRef:ref('restore'),head,source,baselineSha:p.baselineSha};
 const c=gctx._confirmedInputCanonical_,same=(a,b)=>c(a)===c(b);let control=prior.oldControlRef,inventory=clone(q.inventory),attempt=null,creates=0,recovery=null;
 const snapshot=()=>({cfg:q.cfg,controlRef:control,head,source,pending:false,inventory:clone(inventory)});
 const io={hash,now:x.io.now,operationSha,withOwnerLock:f=>f(),snapshot,verifyBaseline:()=>true,archiveAndClose(){control=null;},
  archiveReadback:()=>control===null,attemptRecorded:g=>same(attempt,g),previousAttempt:()=>attempt,
  verifyRecovery:(g,s,kind)=>gctx._confirmedC15RecoveryRecord734_(recovery,attempt,g,s,kind,hash,x.io.now()),
  recordAttempt(g){attempt=g;},createShadow(){creates++;if(creates===1)throw Error('provider before creation');inventory.push(d);},
  recordFence:()=>ref('fence'),fenceReadback:()=>true};
 assert.throws(()=>gctx._confirmedC15FenceShadow734_(io,prior),/provider before creation/);
 assert.equal(creates,1);assert.throws(()=>gctx._confirmedC15FenceShadow734_(io,prior),/CREATE_UNCERTAIN/);
 const next={...prior,approvalReceipt:'issue734-comment-124',approvedAt:x.io.now(),expiresAt:x.io.now()+3600000};
 recovery={scope:'C15_EXACT_RECOVERY_734',action:'SHADOW_RETRY',ownerReviewed:true,ownerApproved:true,noInFlightWriter:true,
  observedAt:x.io.now(),approvalReceipt:next.approvalReceipt,snapshotSha:hash(c(snapshot()))};
 const bad={...recovery,snapshotSha:hash('wrong')};const valid=recovery;recovery=bad;
 assert.throws(()=>gctx._confirmedC15FenceShadow734_(io,next),/RECOVERY_REQUIRED/);assert.equal(creates,1);
 recovery=valid;assert.equal(gctx._confirmedC15FenceShadow734_(io,next).outcome,'C15_FENCED_SHADOW_READBACK');
 assert.equal(creates,2);assert.equal(inventory.filter(t=>t.handler===d.handler).length,1);
 assert.equal(gctx._confirmedC15FenceShadow734_(io,next).outcome,'C15_FENCED_SHADOW_READBACK');assert.equal(creates,2);
 const adopted={...next,approvalReceipt:'issue734-comment-125'};
 recovery={...valid,action:'SHADOW_ADOPT',approvalReceipt:adopted.approvalReceipt,observedDispatcher:d,snapshotSha:hash(c(snapshot()))};
 assert.equal(gctx._confirmedC15FenceShadow734_(io,adopted).outcome,'C15_FENCED_SHADOW_READBACK');assert.equal(creates,2);

});
test('C15 expired partial commit needs fresh exact recovery, same old grant never mutates',()=>{
 const x=c15(),gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const {p,q,d}=x,head={revision:38},source={sourceGeneration:16},ref=k=>({sha:hash(k)}),operationSha=hash('commit');
 const targetCfg={...q.cfg,triggers:Object.fromEntries(p.target.filter(t=>t.uid!==q.renewal.uid).map(({handler,...v})=>[handler,v]))};
 const prior={scope:'C15_FENCED_C_ONLY_COMMIT_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:x.io.now()-1,expiresAt:x.io.now()+3600000,
  operationSha,oldCfg:q.cfg,targetCfg,original:q.inventory,renewal:q.renewal,dispatcher:d,fenceRef:ref('fence'),approvalRef:ref('approval'),
  oldControlRef:ref('old'),targetControlRef:ref('new'),head,source,baselineSha:p.baselineSha,targetSha:p.targetSha,retire:q.inventory.filter(t=>!p.target.some(r=>r.uid===t.uid)),
  originalPlanRef:ref('plan'),originalActivationRef:ref('original-act'),originalPolicyRef:ref('policy'),originalApprovalExpiresAt:x.io.now()+7200000,activePlanRef:ref('plan'),
  policyRef:ref('policy'),activationRef:ref('activation'),registryRef:ref('registry'),workRef:ref('work'),coverageRef:ref('coverage'),successorRef:ref('successor'),priorPins:{}};
 const c=gctx._confirmedInputCanonical_,same=(a,b)=>c(a)===c(b);let control=null,cfg=q.cfg,inventory=q.inventory.concat(d),attempt=null,intent=null,recovery=null,removed=[];
 const snapshot=()=>({cfg,controlRef:control,head,source,pending:false,inventory:clone(inventory)});
 const io={hash,now:x.io.now,operationSha,withOwnerLock:f=>f(),snapshot,fenceStillCurrent:()=>true,verifyTarget:()=>true,
  prepareIntent(g,p,i,s){if(attempt&&!same(attempt,g)&&!gctx._confirmedC15RecoveryRecord734_(recovery,attempt,g,s,'COMMIT_RESUME',hash,x.io.now()))throw Error('RECOVERY_REQUIRED');attempt=g;intent=i;},
  readCommitted(g,p,i){return same(intent,i)&&same(control,g.targetControlRef)&&same(cfg,targetCfg)&&inventory.length===3;},
  removeTrigger(t){removed.push(t.uid);inventory=inventory.filter(r=>r.uid!==t.uid);if(removed.length===1)x.m.clock=prior.expiresAt;},
  stagePins(){cfg=targetCfg;},pinsReadback:()=>same(cfg,targetCfg),openControl(g){control=g.targetControlRef;}};
 assert.throws(()=>gctx._confirmedC15CommitCutover734_(io,prior),/C15_COMMIT_FENCE/);
 assert.throws(()=>gctx._confirmedC15CommitCutover734_(io,prior),/C15_COMMIT_GRANT/);assert.equal(removed.length,1);
 const next={...prior,approvalReceipt:'issue734-comment-124',approvedAt:x.io.now(),expiresAt:x.io.now()+600000};
 recovery={scope:'C15_EXACT_RECOVERY_734',action:'COMMIT_RESUME',ownerReviewed:true,ownerApproved:true,noInFlightWriter:true,
  observedAt:x.io.now(),approvalReceipt:next.approvalReceipt,snapshotSha:hash(c(snapshot()))};
 const run=g=>gctx._confirmedC15CommitCutover734_(io,g);
 const bad={...next,originalApprovalExpiresAt:prior.originalApprovalExpiresAt+1};assert.throws(()=>run(bad),/RECOVERY_REQUIRED/);
 assert.equal(removed.length,1);assert.equal(run(next).outcome,'C15_COMMITTED_READBACK');assert.equal(removed.length,7);
 assert.equal(new Set(removed).size,7);assert.equal(inventory.length,3);assert.equal(run(next).outcome,'C15_ALREADY_COMMITTED_READBACK');
});
test('C15 complete work graph checks exact tasks, expiry and no legacy full role before cutover',()=>{
 const x=c15(),gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const c=gctx._confirmedInputCanonical_,source={sourceGeneration:16},v={...x.task(0,610,650),route:'C_DISPLAY',operation:'C_DISPLAY',fullRole:false,obligationSha:hash('ob')},
  a={operationMode:'C_ONLY',projectionApproved:true,sourceContinuityApproved:true,revision:1,policySha:hash('policy'),active:{sha:v.planSha},expiresAt:v.expiresAt,windows:[v]},
  w={source,revision:1,policySha:a.policySha,targetSha:x.p.targetSha,ownerReviewed:true,rebuildApproved:true,expiresAt:v.expiresAt,auditAt:v.expiresAt,
  tasks:[{...v,windowSha:hash(c(v))}]};
 const run=(ap=a,work=w)=>gctx._confirmedC15CutoverWork734_(x.p,ap,work,source,x.io.now(),hash);
 assert.equal(run(),true);
 assert.equal(run(a,{...w,tasks:[{...w.tasks[0],date:'2026-12-28'}]}),false);
 assert.equal(run({...a,operationMode:'REGULAR'},w),false);
 assert.equal(run({...a,sourceContinuityApproved:false},w),false);
 assert.equal(run(a,{...w,source:{sourceGeneration:15}}),false);
});

test('C15 owner metadata issuance is bound to exact reviewed recipe; replay reuses evidence, not pointers',()=>{
 const x=c15(),gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const h=v=>hash(gctx._confirmedInputCanonical_(v)),source={sourceGeneration:16},head={revision:38},cfg=x.q.cfg;
 const snapshot={cfg,head,source,pending:false,controlRef:null,inventory:x.q.inventory};
 const recipe=[{key:'registry',kind:'c15-registry-734',body:{targetSha:x.p.targetSha}},
  {key:'approval',kind:'c15-approval-734',body:{ownerApproved:true,approvalReceipt:'issue734-comment-123',registryRef:{$c15Ref:'registry'},expiresAt:x.io.now()+600000}}];
 const permit={scope:'C15_EXACT_METADATA_ISSUANCE_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:x.io.now()-1,
  expiresAt:x.io.now()+300000,approvedUntil:x.io.now()+3600000,operationSha:hash('issuer'),snapshotSha:h(snapshot),recipeSha:h(recipe),head,source};
 const records=new Map();let created=0,allow=true;
 const io={hash,now:x.io.now,operationSha:permit.operationSha,withOwnerLock:f=>f(),snapshot:()=>snapshot,verifyOriginalApproval:()=>allow,
  find:name=>records.has(name)?[{id:records.get(name).id,name}]:[],create(name,body){created++;const id='fixture-'+created;records.set(name,{id,body});return {id};},
  read:r=>JSON.parse(records.get(r.name).body)};
 let r=gctx._confirmedC15IssueMetadata734_(io,cfg,permit,recipe);assert.equal(r.issuedCount,2);assert.equal(created,2);assert.equal(r.controlChanged,false);
 assert.deepEqual(clone(gctx._confirmedC15IssueMetadata734_(io,cfg,permit,recipe)),clone(r));assert.equal(created,2);
 const bad=[{key:'financial',kind:'publication',body:{}}];
 assert.throws(()=>gctx._confirmedC15IssueMetadata734_(io,cfg,{...permit,recipeSha:h(bad)},bad),/KIND/);
 const fake=[{key:'restore',kind:'c15-restore-734',body:{rawVerified:true}}];
 assert.throws(()=>gctx._confirmedC15IssueMetadata734_(io,cfg,{...permit,recipeSha:h(fake)},fake),/KIND/);
 allow=false;assert.throws(()=>gctx._confirmedC15IssueMetadata734_(io,cfg,permit,recipe),/BASELINE/);assert.equal(created,2);
});

test('C15 metadata 13-duty issuance uses two complete authority reads, guards every record, rejects late drift',()=>{
 const x=c15(),g=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const h=v=>hash(g._confirmedInputCanonical_(v)),cfg=x.q.cfg,head={revision:40},source={sourceGeneration:16};
 const snap={cfg,head,source,pending:false,controlRef:null,inventory:x.q.inventory};
 const recipe=Array.from({length:13},(_,i)=>({key:'duty'+i,kind:'c15-duty-evidence-734',body:{duty:i}}));
 const permit={scope:'C15_EXACT_METADATA_ISSUANCE_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',
  approvedAt:x.io.now()-1,expiresAt:x.io.now()+300000,approvedUntil:x.io.now()+3600000,operationSha:hash('issuer'),snapshotSha:h(snap),recipeSha:h(recipe),head,source};
 let full=0,fast=0,created=0,readback=0,allow=true,corrupt=false,driftAt=0;
 const records=new Map(),io={hash,now:x.io.now,operationSha:permit.operationSha,verifiedDutyRecipeSha:permit.recipeSha,
  withOwnerLock:f=>f(),snapshot:()=>{full++;return corrupt&&full>1?{...snap,source:{sourceGeneration:17}}:snap;},
  verifyOriginalApproval:()=>allow,find:name=>records.has(name)?[{id:records.get(name).id,name}]:[],
  create(name,body){created++;const id='fixture-'+created;records.set(name,{id,body});return {id};},
  read:r=>{readback++;return JSON.parse(records.get(r.name).body);}};
 const run=()=>g._confirmedC15IssueMetadata734_(io,cfg,permit,recipe);
 assert.equal(run().issuedCount,13);assert.equal(full,15);assert.equal(created,13);assert.equal(readback,13);
 full=fast=readback=0;io.guardSnapshot=(s,p)=>{fast++;assert.deepEqual(clone(s),clone(snap));assert.equal(p,permit);return !driftAt||fast<driftAt;};
 assert.equal(run().issuedCount,13);assert.equal(full,2);assert.equal(fast,14);assert.equal(created,13);assert.equal(readback,13);
 full=fast=readback=0;driftAt=7;assert.throws(run,/DRIFT/);assert.equal(readback,6);assert.equal(full,1);
 full=fast=readback=0;driftAt=0;corrupt=true;assert.throws(run,/DRIFT/);assert.equal(full,2);
 full=fast=readback=0;corrupt=false;driftAt=14;assert.throws(run,/DRIFT/);assert.equal(readback,13);
 full=fast=readback=0;driftAt=0;const guard=io.guardSnapshot;io.guardSnapshot=(s,p)=>{const ok=guard(s,p);if(fast===14)allow=false;return ok;};
 assert.throws(run,/DRIFT/);assert.equal(created,13);
});

test('C15 explicitly authorized abort restores old pointer only before any old UID retirement',()=>{
 const x=c15(),gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const {q,d}=x,head={revision:38},source={sourceGeneration:16},oldControlRef={sha:hash('old')};
 const g={scope:'C15_ABORT_BEFORE_RETIREMENT_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:x.io.now()-1,
  expiresAt:x.io.now()+3600000,operationSha:hash('abort'),oldControlRef,oldCfg:q.cfg,original:q.inventory,dispatcher:d,head,source};
 let inventory=q.inventory.concat(d),control=null,removed=0,opened=0,verified=true;
 const io={now:x.io.now,operationSha:g.operationSha,withOwnerLock:f=>f(),snapshot:()=>({cfg:q.cfg,head,source,pending:false,inventory:clone(inventory),controlRef:control}),
  verifyOriginal:()=>verified,removeShadow(t){removed++;inventory=inventory.filter(r=>r.uid!==t.uid);},openOriginal(){control=oldControlRef;opened++;}};
 const run=()=>gctx._confirmedC15AbortBeforeRetirement734_(io,g);
 const full=inventory;inventory=inventory.slice(1);assert.throws(run,/BASELINE/);assert.equal(removed,0);
 inventory=full;verified=false;assert.throws(run,/AUTHORITY/);assert.equal(removed,0);
 verified=true;assert.equal(run().outcome,'C15_ABORT_RESTORED_ORIGINAL_READBACK');assert.equal(removed,1);assert.equal(opened,1);
 assert.equal(run().outcome,'C15_ABORT_ALREADY_READBACK');assert.equal(opened,1);
});

test('C15 independent reviewed successor holds drift and resumes exact fenced metadata without legacy clock',()=>{
 const x=c15(),head={revision:38},source={sourceGeneration:16},ref=k=>({sha:hash(k)}),op=hash('successor'),c=ctx._confirmedInputCanonical_,same=(a,b)=>c(a)===c(b);
 const g={scope:'C15_REVIEWED_SUCCESSOR_734',ownerApproved:true,providerCollectionAuthorized:false,approvalReceipt:'issue734-comment-123',
  approvedAt:x.io.now()-1000,notBefore:x.io.now(),expiresAt:x.io.now()+120000,operationSha:op,
  before:{control:ref('old'),plan:ref('old-plan'),approval:ref('old-approval')},
  after:{control:ref('new'),plan:ref('new-plan'),approval:ref('new-approval')},controlKey:'control',head,source,inventory:x.p.target,targetSha:x.p.targetSha};
 let pins=clone(g.before),intent=null,pending=false,actualHead=head,verify=true,writes=0,finish=0,loss=true;
 const io={hash,now:x.io.now,operationSha:op,withOwnerLock:f=>f(),readIntent:()=>intent,
  snapshot:()=>({pins:clone(pins),head:actualHead,source,pending,inventory:x.p.target}),verifyCurrent:()=>true,verifyNext:()=>verify,
  readCommitted:()=>same(pins,g.after),recordIntent:m=>{intent=m;},writePins(grant){writes++;pins.control=null;pins.plan=grant.after.plan;
   if(loss){loss=false;throw Error('lost staged response');}pins=clone(grant.after);},
  finish(){finish++;}};
 const run=(grant=g)=>ctx._confirmedC15SuccessorSwitch734_(io,grant);
 actualHead={revision:39};assert.equal(run().outcome,'C15_SUCCESSOR_BASELINE_CHANGED');assert.equal(writes,0);actualHead=head;
 verify=false;assert.throws(()=>run(),/NEXT_GRAPH/);assert.equal(writes,0);verify=true;
 assert.throws(()=>run({...g,providerCollectionAuthorized:true}),/GRANT/);assert.equal(writes,0);
 assert.throws(()=>run(),/lost staged response/);assert.equal(pins.control,null);assert.equal(writes,1);
 assert.equal(run().outcome,'C15_SUCCESSOR_COMMITTED_READBACK');assert.equal(writes,2);assert.equal(finish,1);
 x.m.clock=g.expiresAt+1;actualHead={revision:40};assert.equal(run().outcome,'C15_SUCCESSOR_ALREADY_READBACK');
 assert.equal(writes,2);assert.equal(finish,2);
});

test('C15 continuity-derived successor changes only reviewed metadata, retains live publication/backup/exclusion',()=>{
 const x=c15(),r=k=>({sha:hash(k)}),now=x.io.now();
 const ctl={mode:'CONFIRMED',routeActive:true,writesOpen:true,expiresAt:now+300000,c15TargetSha:x.p.targetSha,
  c15ApprovalSha:hash('old'),c15ExpiresAt:now+600000,publicationRef:r('latest-16'),seedRef:r('seed'),backupPolicyRef:r('backup'),
  fenceRef:r('latest-fence'),exclusionRef:r('latest-exclusion'),scheduleApprovalRef:r('schedule'),readinessRef:r('ready')};
 const schedule={targetSha:x.p.targetSha,c15ApprovalSha:hash('old'),expiresAt:now+300000,plan:x.p.target},
  ready={targetSha:x.p.targetSha,c15ApprovalSha:hash('old'),expiresAt:now+300000,entries:[{date:'2026-12-29',source:'latest-source'}]};
 const a={operationMode:'C_ONLY',ownerApproved:true,targetSha:x.p.targetSha,expiresAt:now+900000};
 const v=ctx._confirmedC15DeriveSuccessorControl734_(ctl,schedule,ready,r('new'),a,now);
 for(const k of ['publicationRef','seedRef','backupPolicyRef','fenceRef','exclusionRef'])assert.deepEqual(clone(v.control[k]),clone(ctl[k]));
 assert.equal(v.control.c15ApprovalSha,r('new').sha);assert.equal(v.control.expiresAt,ctl.expiresAt);assert.equal(v.control.c15ExpiresAt,a.expiresAt);
 assert.deepEqual(clone(v.ready.entries),clone(ready.entries));assert.deepEqual(clone(v.schedule.plan),clone(schedule.plan));
 assert.throws(()=>ctx._confirmedC15DeriveSuccessorControl734_(ctl,schedule,ready,r('new'),{...a,ownerApproved:false},now),/DERIVATION/);
});

test('C15 fresh successor recovery cannot alter the original continuity anchor or effective pins',()=>{
 const x=c15(),c=ctx._confirmedInputCanonical_,h=v=>hash(c(v)),now=x.io.now(),ref=k=>({sha:hash(k)}),head={revision:39},source={sourceGeneration:17};
 const before={control:ref('old'),plan:ref('old-plan')},after={control:ref('new'),plan:ref('new-plan')};
 const prior={before,after,head,source,targetSha:x.p.targetSha,inventory:x.p.target,controlKey:'control',nextPlanRef:after.plan,
  allowVerifiedContinuityRebase:true,restoreAnchor:{head:{revision:38},source:{sourceGeneration:16}},approvalReceipt:'issue734-comment-123',approvedAt:now-60000};
 const snapshot={head,source,pending:false,inventory:x.p.target,pins:{control:null,plan:after.plan}};
 const next={...prior,approvalReceipt:'issue734-comment-124',approvedAt:now};
 const proof={scope:'C15_SUCCESSOR_EXACT_RECOVERY_734',ownerReviewed:true,ownerApproved:true,noInFlightWriter:true,observedAt:now,
  approvalReceipt:next.approvalReceipt,snapshotSha:h(snapshot)};
 const run=g=>ctx._confirmedC15SuccessorRecovery734_(proof,prior,g,snapshot,now,hash);
 assert.equal(run(next),true);
 assert.equal(run({...next,restoreAnchor:{head,source}}),false);
 assert.equal(run({...next,after:{...after,control:ref('wrong')}}),false);
 assert.equal(run({...next,allowVerifiedContinuityRebase:false}),false);
});

test('C15 real joint PERSISTED journal is resumable evaluation, never terminal or a second source publication',()=>{
 const g=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-source-publication','confirmed-c-process734-c15-owner'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const date='2026-12-28',cfg={epoch:'fixture'},job={date},c=g._confirmedInputCanonical_,before={sourceGeneration:15,manifestSha:hash('before')},
  source={sourceGeneration:16,manifestSha:hash('next')},rows=[[date,'A','fixture']],live={source,pending:false};
 const j={state:'PERSISTED',publicationSha:hash('pub'),intent:{date,expectedSource:before,nextSource:source,
  policySha:hash('policy'),reviewSha:hash('review'),evidenceSha:hash('evidence'),controlSha:hash('control'),impacts:[{date,rowsSha:hash(c(rows))}]}};
 let journal=j;
 const env={hash,now:()=>1000,get:()=>JSON.stringify(journal)},authority={io:{lock:f=>f(),readState:()=>({rows})}};
 assert.equal(g._confirmedC15VerifiedTask734_(env,cfg,authority,job,source),null);
 assert.equal(g._confirmedC15JointProgress734_(env,cfg,job,live,{outcome:'PERSISTED_EVALUATION_REQUIRED',date,publicationSha:j.publicationSha}),true);
 assert.equal(g._confirmedC15JointProgress734_(env,cfg,job,{...live,source:before}),false);
 assert.equal(g._confirmedC15JointProgress734_(env,cfg,job,live,{outcome:'PERSISTED_EVALUATION_REQUIRED',date,publicationSha:hash('wrong')}),false);
 journal={...j,state:'STARTED'};assert.equal(g._confirmedC15VerifiedTask734_(env,cfg,authority,job,source),null);assert.equal(g._confirmedC15JointProgress734_(env,cfg,job,live),false);
 journal={...j,state:'VERIFIED_READBACK',verifiedAt:999};assert.equal(g._confirmedC15VerifiedTask734_(env,cfg,authority,job,source),j.publicationSha);
 journal={...j,intent:{...j.intent,reviewSha:'invalid'}};assert.throws(()=>g._confirmedC15VerifiedTask734_(env,cfg,authority,job,source),/JOURNAL_UNCERTAIN/);
});

test('C15 explicitly reviewed finite current approval allows expiry HOLD without inventing a successor or provider grant',()=>{
 const gctx=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-c15','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),gctx);
 const now=Date.parse('2026-12-29T22:42:00+09:00'),end=Date.parse('2027-01-05T00:00:00+09:00'),ref=x=>({sha:hash(x)});
 const plan={targetSha:hash('C15 target')},active={planRef:ref('plan'),policyRef:ref('policy'),activationRef:ref('activation'),expiresAt:end};
 const grant={expiryHoldRef:ref('hold'),approvalReceipt:'issue734-comment-123',workRef:ref('work'),approvalRef:ref('approval'),originalApprovalExpiresAt:end};
 const a={expiresAt:end,consumerSha:hash('consumer')},work={tasks:[
  {route:'C_MARKET_DATE',runDay:'2026-12-30',deadline:end-1,expiresAt:end},
  {route:'C_EVALUATE_DATE',runDay:'2027-01-04',deadline:end-1,expiresAt:end}]};
 const hold={scope:'C15_EXISTING_APPROVAL_EXPIRY_HOLD_734',ownerApproved:true,ownerReviewed:true,
  providerCollectionAuthorized:false,approvalReceipt:grant.approvalReceipt,targetSha:plan.targetSha,consumerSha:a.consumerSha,
  workRef:grant.workRef,approvalRef:grant.approvalRef,planRef:active.planRef,policyRef:active.policyRef,activationRef:active.activationRef,
  reviewedAt:now-1,expiresAt:end,holdAt:end,afterExpiry:'HOLD_NO_PROVIDER_OR_WRITER'};
 const run=(e=hold,g=grant,approval=a,ac=active,w=work,t=now)=>gctx._confirmedC15ExpiryHold734_(e,g,approval,ac,w,plan,t);
 assert.equal(run(),true);
 for(const change of [{ownerApproved:false},{ownerReviewed:false},{providerCollectionAuthorized:true},{approvalReceipt:'another'},
  {holdAt:end+1},{expiresAt:end+1},{targetSha:hash('wrong')},{consumerSha:hash('wrong')},{activationRef:ref('wrong')},{afterExpiry:'RUN'}])
  assert.equal(run({...hold,...change}),false,JSON.stringify(change));
 assert.equal(run(hold,{...grant,successorRef:ref('unapproved')}),false);
 assert.equal(run(hold,{...grant,expiryHoldRef:null}),false);
 assert.equal(run(hold,grant,a,{...active,expiresAt:end-1}),false);
 assert.equal(run(hold,grant,a,active,{tasks:[{...work.tasks[1],route:'C_MARKET_DATE'}]}),false);
 assert.equal(run(hold,grant,a,active,{tasks:[{...work.tasks[0],deadline:end+1}]}),false);
 assert.equal(run(hold,grant,a,active,work,end),false);
});

test('C15 exact expired hold suppresses remote and financial work; stale approval cannot suppress a different grant',()=>{
 const x=c15(),cfg={...x.q.cfg,triggers:Object.fromEntries(x.p.target.filter(t=>t.uid!==x.q.renewal.uid).map(t=>[t.handler,t]))};
 const root='confirmed_install_'+cfg.epoch+'_',hold=hash('hold'),approval=hash('approval');
 const props={confirmed_install_config_v1:JSON.stringify(cfg),[root+'c15_expiry_hold_ref']:JSON.stringify({sha:hold}),
  [root+'c15_expiry_hold_at']:'1',[root+'c15_expiry_hold_approval_sha']:JSON.stringify(approval),
  [root+'c15_owner_approval_ref']:JSON.stringify({sha:approval})};
 const g=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...props})})},
  ScriptApp:{getScriptId:()=>cfg.projectId}});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 assert.equal(g.runConfirmedC15Dispatcher734(x.event).outcome,'C15_EXISTING_APPROVAL_EXPIRED_HOLD');
 props['confirmed_input_v1_'+cfg.epoch+'_pending']='{}';
 assert.equal(g.runConfirmedC15Dispatcher734(x.event).pending,true);
 props[root+'c15_owner_approval_ref']=JSON.stringify({sha:hash('new approval')});
 assert.throws(()=>g.runConfirmedC15Dispatcher734(x.event),/_ownerControlRecordGasEnv1680_/);
 props[root+'c15_owner_approval_ref']=JSON.stringify({sha:approval});
 props[root+'c15_successor_ref']=JSON.stringify({sha:hash('separately reviewed successor')});
 assert.throws(()=>g.runConfirmedC15Dispatcher734(x.event),/_ownerControlRecordGasEnv1680_/);
});

test('C15 provisioning: independent 13-duty readback, no implicit January authority, real shadow binding and exact manifest',()=>{
 const {p,q,d}=c15(),g=vm.createContext({});
 const load=f=>vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-source-publication',
  'confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner'])load(f);
 const at=(date,time)=>Date.parse(date+'T'+time+':00+09:00');
 const today='2026-12-30',day='2026-12-31',now=at(today,'06:08'),env={hash,now:()=>now},until=now+600000,expiresAt=at('2027-01-05','00:00');
 const source={manifestSha:hash('source'),seq:16},head={revision:40},consumerSha=hash('mixed');
 const store=new Map(),add=(v,k)=>{const sha=hash(JSON.stringify(v));store.set(sha,{v,k});return {sha};};
 const read=(ref,k)=>{const b=store.get(ref.sha);assert.equal(b.k,k);return b.v;};
 const planRef=add({jobs:1}),policyRef=add({policy:1}),activationRef=add({consumerSha:hash('before')},'rolling-domestic-activation-734');
 const jobs=[{kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDate:day,
  from:'2026-12-28',to:'2026-12-28',code:'F00002',runDayStatus:'OPEN'}];
 const active={eligible:true,planRef,policyRef,activationRef,expiresAt,plan:{notBefore:now-1,jobs,rollingApproval:{calendarRef:add({calendar:1})}}};
 const schedule={fenceReceiptSha:hash('fence'),ownerReviewed:true,approved:true,backupEnabled:true,plan,expiresAt},ready={expiresAt,ownerReviewed:true,
  entries:[...p.lanes.filter(x=>!x.includes('Watchdog')),'DEVICE'].map(route=>({source,route,date:route==='DEVICE'?'2026-12-28':today,confirmed:true,readinessSha:hash(route),...(route==='DEVICE'?{reviewExpiresAt:at(today,'00:01')+47809}:{})}))};
 const oldControlRef=add({fenceRef:{sha:hash('fence')},fenceReceiptSha:hash('fence'),exclusionReceiptSha:hash('excl'),exclusionRef:{sha:hash('excl')},mode:'CONFIRMED',writesOpen:true,routeActive:true,expiresAt,scheduleApprovalRef:add(schedule,'schedule-approval'),
  readinessRef:add(ready,'readiness')},'control');
 const restoreRef=add({source},'c15-restore-734'),pins={market_source_plan_ref:planRef,renew_uid_734:q.renewal,rolling_domestic_staged_plan_ref:planRef};
 const snap={cfg:q.cfg,inventory:q.inventory,controlRef:oldControlRef,source,head,pending:false};
 const io={snapshot:()=>clone(snap),read,ptr:k=>pins[k],active:()=>active,consumer:()=>consumerSha,restore:(r)=>r.source===source,
  receipt:s=>['JOINT','EVALUATE'].includes(s.name)?hash('verified'):null};
 const slot=(name,date,runDay,lane='runPendingTradeSnapshotRebuild',start='10:00',end='11:00')=>
  ({name,date,runDay,lane,earliest:at(runDay,start),deadline:at(runDay,end),costMs:15000});
 const slots=[slot('DISPLAY',day,day),slot('NH_SESSION',day,day),
  slot('FX',day,day,'runPortfolioCloseBackfill2210','22:10','23:00'),slot('JOINT','2026-12-24',day),slot('EVALUATE','2026-12-24',day),
  slot('MARKET_CLOSE',day,day,'runDailyPortfolioClose1900','19:00','20:00'),
  {...slot('NAV','2026-12-28',day,'runPortfolioMorningKrxBackfill0845'),navCodes:['F00002']},
  slot('HISTORY','2026-12-29',day,'runPortfolioHistoricalBackfill0010','00:00','00:30')];
 const r={scope:'C15_EXACT_PROVISION_REVIEW_734',ownerApproved:true,sourceContinuityApproved:true,retainedRestoreApproved:true,
  projectionApproved:true,rebuildApproved:true,expiryHoldApproved:true,approvedAt:now,approvalReceipt:'issue734-comment-123',
  oldControlRef,restoreRef,source,head,consumerSha,expiresAt,until,auditAt:expiresAt,baselineSha:p.baselineSha,revision:1,slots,
  originalPlanRef:planRef,originalPolicyRef:policyRef,originalActivationRef:activationRef,rollbackControlRef:oldControlRef,rollbackCfg:q.cfg,evidence:{}};
 g._readScheduledRollingKmbPolicy734_=()=>null;
 const compile=()=>g._confirmedC15CompileWindows734_(env,q.cfg,active,r,io.receipt);
 const graph=compile();assert.equal(graph.tasks.length,4);assert.equal(graph.holds.length,5);
 assert.equal(graph.holds.filter(x=>x.name==='DIVIDEND').length,1);
 assert.equal(graph.holds.find(x=>x.name==='DIVIDEND').reason,'NOT_DUE_BEFORE_APPROVAL_EXPIRY');
 assert.equal(graph.holds.find(x=>x.name==='DIVIDEND').date,'2027-01-05');
 assert.equal(graph.tasks.some(x=>x.route==='C_DIVIDEND'),false);
 slots.push(slot('DIVIDEND','2027-01-01','2027-01-01'));assert.throws(compile,/DIVIDEND_CALENDAR/);slots.pop();
 const expiredDevice=ready.entries.find(e=>e.route==='DEVICE'),beforeDevice=clone(expiredDevice);
 assert.equal(g._ownerCheckCurrentReadiness734_(ready,source,q.cfg,now).usableCount,6);
 assert.equal(g._ownerCheckCurrentReadiness734_(ready,source,q.cfg,now).currentCount,7);
 const extended=at('2027-01-05','12:00');
 active.expiresAt=extended;r.expiresAt=extended;r.auditAt=extended;
 assert.throws(compile,/DIVIDEND_UNCOVERED/);
 slots.push(slot('DIVIDEND','2027-01-05','2027-01-05','runPendingTradeSnapshotRebuild','10:00','11:00'));
 assert.ok(compile().holds.some(x=>x.name==='DIVIDEND'&&x.reason==='NO_SUCCESSOR_AUTHORITY'));
 slots.pop();active.expiresAt=expiresAt;r.expiresAt=expiresAt;r.auditAt=expiresAt;
 assert.ok(graph.tasks.some(t=>t.sourceKind==='NAV'));assert.ok(!graph.tasks.some(t=>t.sourceKind==='CLOSE'));
 slots.push(slots[0]);assert.throws(compile,/DUPLICATE/);slots.pop();
 for(const [name,windowShas] of Object.entries(graph.duties)){
  const disposition=({PLAN_SUCCESSION:'VERIFIED_EXPIRY_HOLD',PENDING_RECOVERY:'VERIFIED_RECOVERY',OWNER_RENEWAL:'RETAINED_INDEPENDENT_CLOCK',
   INDEPENDENT_BACKUP:'RETAINED_INDEPENDENT_CLOCK'})[name]||(windowShas.length?'EXACT_REVIEWED_WORK':'VERIFIED_CALENDAR_HOLD');
  r.evidence[name]=add({name,scope:'C15_INDEPENDENT_DUTY_REVIEW_734',windowShas,disposition,expiresAt,reviewedAt:now,ownerReviewed:true,
   planRef,policyRef,calendarRef:active.plan.rollingApproval.calendarRef,source,head,consumerSha,baselineSha:p.baselineSha,
   controlRef:oldControlRef,restoreRef,holds:graph.holds.filter(v=>v.name===name)},'c15-duty-review-734');
 }
 const refs={},reviewRef=add(r,'c15-provision-review-734'),run=()=>g._confirmedC15Provision734_(env,q.cfg,reviewRef,refs,io);
 for(const [obj,key,value] of [[snap,'pending',true],[r,'ownerApproved',false],[r,'consumerSha',hash('wrong')],[r,'until',now],
  [r.evidence,'FX',r.evidence.NAV],[io,'restore',()=>false],[snap,'head',{revision:41}]]){
  const prev=obj[key];obj[key]=value;assert.throws(run,/C15_PACKAGE/);obj[key]=prev;
 }
 // Same entry point as the owner. External GAS services are isolated,
 // while the compiler, inventory, readiness and recipe code remain real.
 const gasEnv={...env,projectId:()=>q.cfg.projectId,get:k=>JSON.stringify(k==='confirmed_install_config_v1'?q.cfg:
  k.endsWith('_control_ref')?snap.controlRef:pins[k.slice(('confirmed_install_'+q.cfg.epoch+'_').length)]??null)};
 Object.assign(g,{_ownerControlRecordGasEnv1680_:()=>gasEnv,_confirmedInputGasPort_:()=>({}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({source,head,pending:snap.pending})}),
  _readJointCashRecord734_:(_env,_cfg,ref,k)=>read(ref,k),_snapshotGasOwnerTriggerInventory_:()=>clone(snap.inventory),
  _rollingPublicationConsumerSha734_:io.consumer,_readActiveRollingDomesticPlan734_:io.active,
  _confirmedC15TransitionRestore734_:()=>true,_makeConfirmedInstalledOwnerPorts_:()=>({}),
  _jointScheduledProcessStatus734_:()=>({journalState:'VERIFIED_READBACK'}),
  _confirmedC15VerifiedTask734_:()=>hash('verified')});
 pins['joint_market734_2026-12-24']={};
 const fromGas=()=>g._ownerPrepareC15ProvisionGas734_(reviewRef,refs);
 // Real pre-fence preparation can produce all 13 exact duty drafts
 // without pretending that an owner attestation or immutable ref exists.
 const {ownerApproved,approvedAt,approvalReceipt,evidence,...unsigned}=r;
 const draft={...unsigned,scope:'C15_DRAFT_REVIEW_ONLY_734'};
 const preview=()=>g._ownerPrepareC15ProvisionGas734_(null,{},draft);
 const pre=preview();assert.equal(pre.stage,'PREVIEW_ONLY');assert.equal(pre.dutyDrafts.length,13);
 assert.deepEqual(clone(expiredDevice),beforeDevice);
 assert.equal(pre.dutyDrafts.find(d=>d.name==='DIVIDEND').disposition,'VERIFIED_CALENDAR_HOLD');
 for(const deadline of [now-1,now+1,until-1]){
  const route=ready.entries.find(e=>e.route!=='DEVICE');
  route.reviewExpiresAt=deadline;assert.throws(preview,/CONTROL_BINDING/);delete route.reviewExpiresAt;
 }
 assert.equal(preview().draftGraphSha,pre.draftGraphSha);
 assert.equal(pre.ownerApproved,false);assert.equal(pre.ownerReviewRequired,true);
 assert.equal(pre.permitRequest,undefined);assert.equal(pre.recipe,undefined);
 assert.equal(pre.financialWrites,0);assert.equal(pre.remainingMs,until-now);
 assert.deepEqual(clone(pre.tasks),clone(graph.tasks));
 for(const duty of pre.dutyDrafts){
  assert.equal(duty.ownerReviewed,undefined);assert.equal(duty.reviewedAt,undefined);
  const {ownerReviewed:approved,reviewedAt:stamp,...expected}=read(r.evidence[duty.name],'c15-duty-review-734');
  assert.deepEqual(clone(duty),clone(expected));
 }
 assert.throws(()=>g._ownerPrepareC15ProvisionGas734_(reviewRef,{},draft),/PREVIEW_SCOPE/);
 assert.throws(()=>g._ownerPrepareC15ProvisionGas734_(null,{approval:activationRef},draft),/PREVIEW_SCOPE/);
 assert.throws(()=>g._ownerPrepareC15ProvisionGas734_(null,{}, {...draft,ownerApproved:true}),/PREVIEW_SCOPE/);
 assert.throws(()=>g._ownerPrepareC15ProvisionGas734_(null,{}, {...draft,evidence:r.evidence}),/PREVIEW_SCOPE/);
 const before=snap.controlRef;snap.controlRef=null;assert.throws(preview,/PREVIEW_DRIFT/);snap.controlRef=before;
 // The proposal never creates records. After an exact immutable permit,
 // a single real issuer invocation registers 13 reviewed duties + review,
 // still before the control is fenced. Actual pointers are unchanged.
 const proposal={approvedAt:now,approvalReceipt:'issue734-comment-456'};
 const proposed=g._ownerPrepareC15ProvisionGas734_(null,{},draft,proposal);
 assert.equal(proposed.ownerApproved,false);assert.equal(proposed.reviewRecipe.length,14);
 assert.equal(proposed.reviewPermitRequest.stage,'PREFENCE_REVIEW');
 assert.equal(proposed.reviewPermitRequest.ownerApproved,undefined);
 const drafts=proposed.reviewRecipe.slice(0,13);assert.ok(drafts.every(d=>d.body.ownerReviewed&&d.body.reviewedAt===now));
 const finalRecipe=proposed.reviewRecipe[13];assert.equal(finalRecipe.key,'review');
 const approved={...proposed.reviewPermitRequest,scope:'C15_EXACT_METADATA_ISSUANCE_734',ownerApproved:true};
 const permitRef=add(approved,'c15-metadata-permit-734'),createdFiles=new Map();let writes=0;
 pins['rolling_domestic_activation_'+planRef.sha]=activationRef;
 Object.assign(gasEnv,{withUserLock:fn=>fn(),find:n=>createdFiles.has(n)?[createdFiles.get(n)]:[],
  create:(name,body)=>{writes++;const v=JSON.parse(body),r=add(v,v.kind),id=r.sha;createdFiles.set(name,{id});return {id};}});
 g._confirmedInputGasPort_=()=>({getHead:()=>snap.head,getPending:()=>snap.pending?{}:null});
 const submit=(ref=permitRef,recipe=proposed.reviewRecipe)=>g._ownerIssueC15CutoverMetadataGas734_(ref,recipe);
 assert.throws(()=>submit(add({...approved,ownerApproved:false},'c15-metadata-permit-734')),/REVIEW_PERMIT/);
 assert.throws(()=>submit(add({...approved,draftGraphSha:hash('different')},'c15-metadata-permit-734')),/REVIEW_DRIFT/);
 const altered=clone(proposed.reviewRecipe);altered[0].body.ownerReviewed=false;assert.throws(()=>submit(permitRef,altered),/REVIEW_DRIFT/);
 assert.equal(writes,0);
 const issued=submit();assert.equal(issued.issuedCount,14);assert.equal(writes,14);
 assert.equal(issued.financialWrites,0);assert.equal(issued.controlChanged,false);assert.equal(issued.triggerChanged,false);
 assert.deepEqual(clone(snap.controlRef),clone(oldControlRef));assert.equal(snap.inventory.length,9);
 assert.deepEqual(clone(submit()),clone(issued));assert.equal(writes,14);
 // Exercise the real GAS adapter's pin guard, not merely a synthetic
 // guard callback. Drift after the first record readback must fail closed.
 const readRecord=g._readJointCashRecord734_;
 for(const [obj,key,changed] of [[pins,'market_source_plan_ref',policyRef],[pins,'rolling_domestic_staged_plan_ref',policyRef],
  [pins,'rolling_domestic_activation_'+planRef.sha,policyRef],[snap,'pending',true],[snap,'head',{revision:41}],
  [snap,'controlRef',null],[snap,'inventory',q.inventory.slice(1)]]){
  const original=obj[key];let fired=false;
  g._readJointCashRecord734_=(env,cfg,ref,kind)=>{const v=readRecord(env,cfg,ref,kind);
   if(kind==='c15-duty-review-734'&&!fired){fired=true;obj[key]=changed;}return v;};
  assert.throws(submit,/DRIFT/);assert.equal(fired,true);assert.equal(writes,14);
  obj[key]=original;g._readJointCashRecord734_=readRecord;
 }
 const actualReview=read(issued.refs.review,'c15-provision-review-734');assert.equal(actualReview.approvalReceipt,proposal.approvalReceipt);
 assert.equal(Object.keys(actualReview.evidence).length,13);
 assert.equal(g._ownerPrepareC15ProvisionGas734_(issued.refs.review,{}).stage,'FENCE');
 // An unbound generic metadata permit cannot issue a reviewed duty.
 const bare={...approved,reviewDraft:undefined};delete bare.reviewDraft;
 assert.throws(()=>g._confirmedC15IssueMetadata734_({hash,now:x=>now,snapshot:io.snapshot,withOwnerLock:f=>f(),
  operationSha:approved.operationSha,verifyOriginalApproval:()=>true},q.cfg,bare,proposed.reviewRecipe),/KIND/);
 // A verified target also suppresses its source recovery. Use a distinct
 // historical date to exercise the missing NAV path independently.
 const issue=stage=>{
  const pack=run();assert.equal(pack.stage,stage);assert.deepEqual(clone(fromGas()),clone(pack));assert.deepEqual(pack,run());
  const permit={...pack.permitRequest,scope:'C15_EXACT_METADATA_ISSUANCE_734',ownerApproved:true};
  const files=new Map(),adapter={...env,operationSha:permit.operationSha,withOwnerLock:fn=>fn(),snapshot:io.snapshot,verifyOriginalApproval:()=>true,
   find:n=>files.has(n)?[files.get(n)]:[],create:(n,b)=>{const v=JSON.parse(b),id=add(v,v.kind).sha;files.set(n,{id});return {id}},read};
  const send=()=>g._confirmedC15IssueMetadata734_(adapter,q.cfg,permit,pack.recipe);
  if(stage==='INDEPENDENT_READBACK'){assert.throws(send,/KIND/);adapter.verifiedDutyRecipeSha=permit.recipeSha;}
  const out=send();assert.equal(out.financialWrites,0);assert.deepEqual(send(),out);Object.assign(refs,out.refs);
 };
 issue('FENCE');snap.controlRef=null;assert.throws(run);
 pins['control_ref_closed_'+oldControlRef.sha]=oldControlRef;
 pins.c15_cutover_fence_ref=add({dispatcher:d,targetSha:p.targetSha,archivedControlRef:oldControlRef,head,source,expiresAt:until,
  fenceGrantRef:refs.fenceGrant},'c15-cutover-fence-734');
 snap.inventory=[...q.inventory,d];
 for(const phase of ['BIND','APPROVAL','CONTROL_INPUTS','INDEPENDENT_READBACK','COVERAGE','COMMIT'])issue(phase);
 const commit=read(refs.commit,'c15-cutover-commit-734');assert.equal(commit.retire.length,7);
 const a=read(refs.approval,'c15-approval-734'),w=read(refs.work,'c15-work-734');
 assert.ok(g._confirmedC15ExpiryHold734_(read(refs.hold,'c15-plan-expiry-hold-734'),commit,a,{...active,activationRef:refs.activation},w,p,now));
 assert.equal(read(refs.coverage,'c15-operation-coverage-734').duties.length,13);
 assert.deepEqual(clone(read(refs.ready,'readiness').entries.find(e=>e.route==='DEVICE')),beforeDevice);
 assert.equal(a.verified.READINESS,true);
 const saved=refs.work;refs.work=refs.registry;assert.throws(run);refs.work=saved;
});

test('C15 selected mixed source: load exact declarations together, preserve stricter seed guard and leave unrelated code alone',()=>{
 const rows=JSON.parse(readFileSync(new URL('./confirmed-c15-install734.json',import.meta.url)));
 const followup=JSON.parse(readFileSync(new URL('./confirmed-c15-navui-followup734.json',import.meta.url)));
 const maintenance=JSON.parse(readFileSync(new URL('./confirmed-c15-maintenance-recovery734.json',import.meta.url)));
 const flow=JSON.parse(readFileSync(new URL('./confirmed-c15-flow734.json',import.meta.url)));assert.equal(new Set(flow.map(r=>r[1])).size,7);
 assert.equal(new Set(maintenance.map(r=>r[1])).size,5);
 assert.equal(new Set(rows.map(r=>r[1])).size,32);
 assert.equal(new Set(followup.map(r=>r[1])).size,6);
 const phase=JSON.parse(readFileSync(new URL('./confirmed-c15-phase-budget734.json',import.meta.url)));assert.equal(phase.length,9);
 const latest=(f,n,base)=>{const d=phase.find(x=>x[0]===f&&x[1]===n);if(d)assert.equal(d[2],base,n+' phase anchor');return d?.[3]||base;};
 const mixed=vm.createContext({}),files=new Map();
 for(const [f,n,prior,next] of rows){
  if(f.startsWith('owner-writer-renewal'))continue; // #1701 is an external patch anchor
  if(!files.has(f)){
   const file=vm.createContext({});vm.runInContext(readFileSync(new URL('./'+f,import.meta.url),'utf8'),file);
   files.set(f,file);
  }
  const code=String(files.get(f)[n]),delta=followup.find(x=>x[0]===f&&x[1]===n),maint=maintenance.find(x=>x[0]===f&&x[1]===n);if(delta)assert.equal(delta[2],next,n+' installed anchor');if(maint)assert.equal(maint[2],delta?.[3]||next,n+' previous candidate anchor');const revised=flow.find(x=>x[0]===f&&x[1]===n);if(revised)assert.equal(revised[2],maint?.[3]||delta?.[3]||next,n+' flow anchor');assert.equal(hash(code),latest(f,n,revised?.[3]||maint?.[3]||delta?.[3]||next),n);assert.notEqual(prior,next);
  vm.runInContext(code,mixed);
 }
 for(const [f,n,prior,next] of followup){if(!files.has(f)){const file=vm.createContext({});vm.runInContext(readFileSync(new URL('./'+f,import.meta.url),'utf8'),file);files.set(f,file)}const revised=flow.find(x=>x[0]===f&&x[1]===n);if(revised)assert.equal(revised[2],next,n+' flow anchor');assert.equal(hash(String(files.get(f)[n])),latest(f,n,revised?.[3]||next),n);assert.notEqual(prior,next,n)}
 for(const [f,n,prior,next] of maintenance){if(!files.has(f)){const file=vm.createContext({});vm.runInContext(readFileSync(new URL('./'+f,import.meta.url),'utf8'),file);files.set(f,file)}const revised=flow.find(x=>x[0]===f&&x[1]===n);if(revised)assert.equal(revised[2],next,n+' flow anchor');assert.equal(hash(String(files.get(f)[n])),latest(f,n,revised?.[3]||next),n);assert.notEqual(prior,next,n)}
 for(const [f,n,prior,next] of flow){if(!files.has(f)){const file=vm.createContext({});vm.runInContext(readFileSync(new URL('./'+f,import.meta.url),'utf8'),file);files.set(f,file)}assert.equal(hash(String(files.get(f)[n])),latest(f,n,next),n);assert.notEqual(prior,next,n);vm.runInContext(String(files.get(f)[n]),mixed)}
 for(const [f,n,prior,next] of phase){assert.equal(hash(String(files.get(f)[n])),next,n);assert.notEqual(prior,next,n);vm.runInContext(String(files.get(f)[n]),mixed)}
 for(const n of ['_makeConfirmedInstalledOwnerPorts_','_makeConfirmedOperatingEntry_','_ownerRecoverExpiredControl734_','_confirmedC15Provision734_'])
  assert.equal(typeof mixed[n],'function');
 assert.match(String(mixed._ownerRecoverExpiredControl734_),/old.fenceReceiptSha!==old.fenceRef.sha\|\|next.fenceReceiptSha!==next.fenceRef.sha/);
 assert.throws(()=>mixed._makeConfirmedInstalledOwnerPorts_({get:()=>null}),/MISSING_RECORD/);
});

test('C15 readiness retains policy origin and demands both source readback and exact policy review',()=>{
 const policyRef={sha:hash('policy')},ref={sha:hash('source-review')},env={now:()=>20};
 const ready={approvalOrigin:'JOINT_CASH_SCHEDULED_OWNER_POLICY',ownerReviewed:false,sourceReviewRef:ref,
  policyApproval:{policyRef,acceptedAt:15},expiresAt:30};
 const r={reviewedReadinessPolicies:[{origin:ready.approvalOrigin,policyRef}]};
 let checks=0;
 const g=vm.createContext({_verifyDec18PolicyRecord734_:()=>{checks++;return true;},
  _readJointCashRecord734_:(_env,_cfg,rr,k)=>{assert.equal(k,'publication-review');assert.equal(rr,ref);return {...ready,sourceEvidenceVerified:true};}});
 for(const f of ['confirmed-input-manifest','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const check=(v=ready,a=r)=>g._confirmedC15ReviewedReadiness734_(env,{},v,a);
 assert.equal(check(),true);assert.equal(checks,2);assert.equal(ready.ownerReviewed,false);
 assert.equal(check(ready,{}),false);assert.equal(check({...ready,ownerReviewed:true}),false);
 assert.equal(check({...ready,expiresAt:20}),false);
 assert.equal(check({...ready,policyApproval:{...ready.policyApproval,policyRef:{sha:hash('other')}}}),false);
 g._verifyDec18PolicyRecord734_=()=>false;assert.equal(check(),false);
});

test('C15 residual exact coverage: two NAV codes cannot collapse into one slot',()=>{
 const g=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-source-publication','confirmed-c-process734-c15',
  'confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const at=(date,hm)=>Date.parse(date+'T'+hm+':00+09:00'),day=n=>'2026-12-'+n;
 const now=at(day(29),"17:00"),expiresAt=at('2027-01-05','00:00'),env={hash,now:()=>now};
 const morning='runPortfolioMorningKrxBackfill0845',close='runDailyPortfolioClose1900';
 const nav=(code,date,d,through=d)=>({kind:'NAV',code,from:day(date),to:day(date),handler:morning,runDayStatus:'OPEN',
  runDate:day(d),navObservationThrough:day(through),providerOpenDates:Array.from({length:through-d+1},(_,i)=>day(d+i))});
 const codes=['F00001','F00002'],active={eligible:true,expiresAt,planRef:{sha:hash('plan')},policyRef:{sha:hash('policy')},
  plan:{notBefore:at(day(15),'00:00'),rollingApproval:{},jobs:codes.map(k=>nav(k,29,30))}};
 const slot=(date,d,navCodes)=>({name:'NAV',date:day(date),runDay:day(d),lane:morning,navCodes,
  earliest:at(day(d),'08:45'),deadline:at(day(d),'22:00'),costMs:20000});
 const review={expiresAt,auditAt:expiresAt,revision:1,source:{seq:16},slots:[slot(29,30,[codes[1]])]};
 const run=(read=()=>null)=>g._confirmedC15CompileWindows734_(env,{},active,review,read);
 assert.throws(()=>run(),/C15_PACKAGE_UNCOVERED/);
 review.slots[0].navCodes=codes;
 assert.equal(run().tasks.length,1);

 // Synthetic schedule with 33 distinct jobs. Only the published shape of
 // the last three days is known; no live calendar or prices are copied.
 const session=d=>({kind:'CLOSE',runDate:day(d),handler:close,runDayStatus:'OPEN',targetDate:day(d)});
 const closed=(d,kind)=>({kind,handler:kind==='CLOSE'?close:morning,runDate:day(d),runDayStatus:'CLOSED'});
 active.plan.jobs=[
  ...[15,16,17,18,21,22].flatMap(d=>[session(d),...codes.map(k=>nav(k,d-1,d))]),
  ...[19,20].flatMap(d=>[closed(d,'CLOSE'),closed(d,'NAV')]),
  ...codes.flatMap(k=>[nav(k,24,29,30),nav(k,28,29,31),nav(k,29,30,31),nav(k,30,31)]),
  session(29),session(30),closed(31,'CLOSE')];
 assert.equal(new Set(active.plan.jobs.map(x=>hash(JSON.stringify(x)))).size,33);
 const schedule=(d,lane,name,start,end)=>({name,date:day(d),runDay:day(d),lane,earliest:at(day(d),start),deadline:at(day(d),end),costMs:20000});
 const market=d=>schedule(d,close,'MARKET_CLOSE','19:00','23:59');
 const fx=d=>schedule(d,'runPortfolioCloseBackfill2210','FX','22:10','23:50');
 const kmb={provider:'KMB_MAR_2026',policySha:hash('fx'),observationScope:'EXACT_DATED_MAR_SOURCE_ONLY_734',expiresAt:at(day(31),'00:00')};
 g._readScheduledRollingKmbPolicy734_=()=>kmb;g._rollingKmbDay734_=()=>({body:{calendarStatus:'OPEN'}});
 review.fxPolicySha=kmb.policySha;
 review.slots=[slot(24,29,codes),slot(24,30,codes),slot(29,30,codes),slot(29,31,codes),slot(30,31,codes),
  market(29),market(30),fx(30),fx(31)];
 const proof=s=>s.date===day(28)?{...s,source:review.source,sha:hash('28-current'),kind:'JOINT_READBACK'}:null;
 const calls=[],graph=run(s=>{calls.push(s);return proof(s);});
 assert.equal(graph.obligations.length,18);
 assert.equal(graph.obligations.filter(x=>x.proof).length,6);
 assert.equal(graph.obligations.filter(x=>x.windows.length===1).length,12);
 assert.equal(calls.filter(s=>s.date===day(28)).length,2);
 assert.equal(graph.tasks.length,8);
 assert.equal(graph.tasks.filter(t=>t.route==='C_FX_DATE').length,1);
 assert.ok(graph.holds.some(x=>x.name==='FX'&&x.runDay===day(31)&&x.reason==='FX_POLICY_OR_CALENDAR'));
 assert.ok(graph.holds.some(x=>x.name==='MARKET_CLOSE'&&x.runDay===day(31)&&x.reason==='CALENDAR_CLOSED'));
 assert.deepEqual([...graph.tasks.filter(t=>t.runDay===day(31)).map(t=>t.date)],[day(29),day(30)]);
 assert.throws(()=>run(),/UNCOVERED/);
 for(const bad of [{code:'F00002'},{date:day(29)},{source:{seq:15}},{planSha:hash('other')}]){
  assert.throws(()=>run(s=>proof(s)?{...proof(s),...bad}:null),/MARKET_RECEIPT/);
 }
 for(const i of [0,1,2,3,4,5,6]){
  const saved=review.slots.splice(i,1)[0];assert.throws(()=>run(proof),/UNCOVERED/);review.slots.splice(i,0,saved);
 }
 const morningSlot=review.slots[0];
 morningSlot.earliest=at(day(29),'07:00');
 const early=run(proof).tasks.find(t=>t.date===day(24)&&t.runDay===day(29)&&t.sourceKind==='NAV');
 assert.equal(early.earlyRecovery734,true);assert.equal(early.earliest,at(day(29),'07:00'));
 morningSlot.earliest=at(day(29),'05:59');assert.throws(()=>run(proof),/EARLY_NAV_RECOVERY_WINDOW/);
 morningSlot.earliest=at(day(29),'08:45');
 const partial=run(s=>s.date===day(29)&&s.code===codes[0]?{...s,source:review.source,sha:hash('verified-nav'),kind:'EXACT_REPLAY'}:proof(s));
 assert.ok(partial.tasks.filter(t=>t.date===day(29)&&t.sourceKind==='NAV').every(t=>t.navCodes.join()===codes[1]));
 review.slots[0].deadline=at(day(29),'16:01');assert.throws(()=>run(proof),/UNCOVERED/);
 // Exercise the actual owner read-only adapter, without materializing a
 // fence or calling a supplier. Stop at the compiler boundary for this check.
 const journal={intent:{reviewRef:{sha:hash('review')},reviewSha:hash('review'),evidenceSha:hash('evidence')}};
 const pins={joint_market734_20261228:journal,market_source_plan_ref:active.planRef};
 const cfg={epoch:'synthetic',projectId:'isolated'},root='confirmed_install_synthetic_';
 const gasEnv={...env,projectId:()=>cfg.projectId,get:k=>JSON.stringify(k==='confirmed_install_config_v1'?cfg:
  pins[k.slice(root.length).replaceAll('-','')]??null)};
 const lanes=codes.map(kind=>({kind,planSha:active.planRef.sha}));
 const policyApproval={date:day(28),sourceKind:'JOINT_CASH',lane:'YEAR_END_734',nextSource:review.source,jointEvidenceRef:{sha:hash('evidence')}};
 let count=0;
 Object.assign(g,{_ownerControlRecordGasEnv1680_:()=>gasEnv,_confirmedInputGasPort_:()=>({}),_makeConfirmedInputAuthority_:()=>({}),
  _confirmedC15Provision734_:(env,cfg,ref,refs,io)=>run(s=>io.receipt(s,{source:review.source})),
  _jointScheduledProcessStatus734_:()=>({journalState:'VERIFIED_READBACK'}),_verifyJointCashRecord734_:()=>true,
  _confirmedC15VerifiedTask734_:()=>{count++;return hash('joint');},
  _readJointCashRecord734_:(_env,_cfg,_ref,kind)=>kind==='market-source-plan'?active.plan:
   kind==='publication-review'?{policyApproval}:{sourceObservation:{domestic:lanes}}});
 // Only NAV remains in this fixture. Future CLOSE would require committed inputs.
 active.plan.jobs=active.plan.jobs.filter(j=>j.kind==='NAV');
 review.slots=review.slots.filter(x=>x.name==='NAV');
 review.slots[0].deadline=at(day(29),'22:00');
 const fromOwner=()=>g._ownerPrepareC15ProvisionGas734_({});
 assert.equal(fromOwner().obligations.filter(x=>x.proof).length,6);
 assert.equal(count,1);
 const originalClock=env.now;
 env.now=()=>at(day(30),'00:00');
 const next=run(proof);assert.equal(next.obligations.length,12);
 assert.ok(next.obligations.every(x=>x.runDay!==day(29)));
 env.now=originalClock;
 lanes.pop();assert.throws(fromOwner,/JOINT_MEMBER/);
 policyApproval.nextSource={seq:15};assert.throws(fromOwner,/JOINT_SCOPE/);
});

test('C15 historical terminal: actual authority rollback, exact reviewed generation links and 39-row append receipts',()=>{
 const g=vm.createContext({});
 for(const f of ['independent-writer-gate','confirmed-input-manifest','confirmed-input-authority','confirmed-source-publication',
   'confirmed-regular-operations','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const c=g._confirmedInputCanonical_,h=x=>hash(c(x)),digest=x=>hash(JSON.stringify(x));
 const cfg={epoch:'history-fixture-only',projectId:'synthetic',cloudAppId:'app',packageSha:hash('pkg'),maxObjectBytes:1000000};
 const now=Date.parse('2026-12-30T01:00:00+09:00'),expiresAt=now+86400000;
 const root='confirmed_install_'+cfg.epoch+'_',dates=['2026-12-23','2026-12-24','2026-12-28'],planSha=hash('active-plan');
 const planRef={sha:planSha},policyRef={sha:hash('policy')},draftSha=hash('draft'),calendarSha=hash('calendar'),sessionSha=hash('session');
 const suppliers=Object.fromEntries(['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'].map(k=>
  [k,{firstObservationDate:dates[0],lastObservationDate:'2026-12-30',calendarEvidenceSha:calendarSha}]));
 const policy={body:{planShas:[planSha],draftSha,expiresAt:now-1,fxPolicySha:hash('fx'),
  draft:{targets:dates.map(date=>({date,suppliers,closeSessionSha:sessionSha}))}}};
 // Only the owner policy store and platform I/O are synthetic. The actual
 // observation, record, manifest, rollback and snapshot verifiers run below.
 g._jointYearEndPolicy734_=(_env,_cfg,ref,at,active)=>{
  assert.equal(active,false);assert.equal(ref.sha,policyRef.sha);assert.ok(at<policy.body.expiresAt);return policy;
 };
 function build(fault=''){
  const files=new Map(),pins={[root+'market_source_plan_ref']:planRef},objects=new Map(),counts={rollback:0};
  const env={hash,now:()=>now,projectId:()=>cfg.projectId,get:k=>JSON.stringify(k==='confirmed_install_config_v1'?cfg:pins[k]??null),
   readAppData:r=>files.get(r.sha)};
  function put(kind,value){
   const text=JSON.stringify({...cfg,kind,...value}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';
   files.set(sha,{text,name});return {name,sha,id:sha};
  }
  function object(kind,value){
   const seq=value.generation,text=JSON.stringify({kind,value,seq,epoch:cfg.epoch}),sha=hash(text),
    name='portfolio-confirmed-'+cfg.epoch+'-'+kind+'-'+seq+'-'+sha+'.json';
   objects.set(sha,{name,text});return {id:sha,seq,sha,name};
  }
  const bundles={},src={};
  for(const generation of [1,13,14,15,16]){
   const inputs={};
   for(const name of ['ledger','nav','closingPrices','referenceData','fx','fundUnits']){
    const data=[[name,generation]],asOf='2026-12-28';
    inputs[name]={origin:'fixture',confirmed:true,asOf,revision:'r'+generation,schema:'s1',marketDates:{KRX:asOf,US:asOf,FX:asOf},data,contentSha:h(data)};
   }
   const bundle={generation,calculationVersion:'fixture',inputs};
   src[generation]=g._confirmedInputManifest_(bundle,hash).source;bundles[generation]=bundle;
  }
  const rows=[],journal=[],state={epoch:cfg.epoch,schema:1,generation:1,digest:digest([]),rows,journal,source:src[1]};
  const seed={epoch:cfg.epoch,revision:1,input:object('input',bundles[1]),snapshot:object('snapshot',state)};
  for(let i=1;i<=24;i++){
   const n=i-22,date=n<0?'2026-11-'+String(i).padStart(2,'0'):dates[n];
   const source=src[n<0?1:n+14],generation=i+1,beforeDigest=state.digest;
   const group=Array.from({length:n<0?1:39},(_,k)=>[date,'S'+k,'fixture',1,2,3,4,5,6,7,'TEST','']);
   const batch=[{date,rows:group}],eventId=g._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',date,source,hash);
   rows.push(...group);Object.assign(state,{source,generation,digest:digest(rows)});
   journal.push({source,generation,eventId,beforeDigest,afterDigest:state.digest,outcome:'PERSISTED',dates:[date],batchSha:digest(batch),
    payloadSha:digest([cfg.epoch,eventId,generation-1,beforeDigest,source,batch])});
   if(n<0)continue;
   const expectedSource=n===1&&fault==='chain'?{...src[14],manifestSha:hash('other')}:src[n+13];
   const impacts=[{date,rowsSha:h(group)}],obs={observedAt:now-5000,calendarSha,rawSha:hash('raw')};
   const domestic=['closingPrices','F00001','F00002'].map(kind=>({...obs,kind,planSha,sessionSha}));
   if(fault==='member'&&n===1)domestic[1].kind='F00002';
   if(fault==='plan'&&n===1)domestic[1].planSha=hash('wrong');
   const data={date},evidence={date},controlSha=hash('ctl'+n);
   const common={date,policyRef,controlSha,nextSource:source,impactSha:h(impacts),candidateSha:hash(date),draftSha,extractRefs:[],
    dataSha:h(data),evidenceSha:h(evidence)};
   const jointEvidenceRef=put('joint-cash-evidence-734',{...common,source:expectedSource,proofs:{a:1,b:2,c:3,d:4,e:5,f:6},
    sourceObservation:{domestic,fx:{...obs,policySha:policy.body.fxPolicySha}}});
   const targets=[{route:'DEVICE',date,confirmed:true,source,reviewSha:jointEvidenceRef.sha}];
   const policyApproval={...common,acceptedAt:now-2000,sourceKind:'JOINT_CASH',lane:'YEAR_END_734',expectedSource,jointEvidenceRef,
    planSha,targetsSha:h(targets)};
   const reviewRef=put('publication-review',{ownerReviewed:false,sourceEvidenceVerified:true,approvalOrigin:'JOINT_CASH_SCHEDULED_OWNER_POLICY',
    data,evidence,expectedSource,policyApproval,expiresAt:now-1,targets});
   pins[root+'joint_market734_'+date]={state:'VERIFIED_READBACK',verifiedAt:now-1000,publicationSha:hash('pub'+date),
    intent:{date,reviewRef,reviewSha:reviewRef.sha,controlSha,policySha:policyRef.sha,evidenceSha:jointEvidenceRef.sha,
     expectedSource,nextSource:source,impacts}};
  }
  const middle=root+'joint_market734_'+dates[1];
  if(fault==='missing')delete pins[middle];
  if(fault==='unfinished')pins[root+'joint_market734_'+dates[2]].state='PERSISTED';
  if(fault==='date')pins[middle].intent.date=dates[0];
  if(fault==='review')pins[middle].intent.reviewSha=hash('other');
  if(fault==='rows')pins[middle].intent.impacts[0].rowsSha=hash('changed');
  if(fault==='duplicate')journal[20].dates=[dates[1]];
  if(fault==='event')journal[22].eventId='prefix'+journal[22].eventId;
  if(fault==='payload')journal[22].payloadSha=hash('wrong');
  if(fault==='digest')journal[22].beforeDigest=hash('broken');
  const head={epoch:cfg.epoch,revision:40,input:object('input',bundles[16]),snapshot:object('snapshot',state)};
  const port={hash,lock:fn=>fn(),getPending:()=>null,getHead:()=>head,bytes:s=>s.length,readObject:r=>objects.get(r.sha)};
  for(const k of ['setPending','setHead','createObject'])port[k]=()=>assert.fail('unexpected write');
  const real=g._makeConfirmedInputAuthority_(port,cfg),live=real.inspect();
  const authority={...real,inspectRollback:(...args)=>{counts.rollback++;return real.inspectRollback(...args);}};
  const restore={head,source:live.source,seed,snapshotDigest:state.digest,journalSha:h(journal)};
  const ctx=g._confirmedC15Historical734_(env,cfg,port,authority,restore,live,planSha);
  return {ctx,env,port,authority,live,restore,pins,counts};
 }
 const f=build();
 assert.equal(f.live.snapshotGeneration,25);
 const current=date=>g._confirmedC15VerifiedTask734_(f.env,cfg,f.authority,{date},f.live.source);
 assert.deepEqual(dates.map(d=>!!current(d)),[false,false,true]);
 assert.equal(f.ctx.lookup(dates[1]).sha,hash('pub'+dates[1]));
 assert.equal(f.ctx.lookup(dates[0]).sha,hash('pub'+dates[0]));
 assert.equal(f.counts.rollback,1);
 for(const d of [dates[2],'2026-12-29','2026-12-30'])assert.equal(f.ctx.lookup(d),null);
 for(const x of ['chain','missing','unfinished','date','member','plan','rows','duplicate','payload','digest','event','review'])
  assert.throws(()=>build(x).ctx.lookup(dates[0]),/C15_HISTORY|JOINT_CASH_PUBLICATION|ROLLBACK_JOURNAL/,x);
 // Exercise the private provisioning receipt callback and the actual work
 // reconciliation function. Replace only service and admission boundaries.
 const x=build(),active={planRef,policyRef,eligible:true,expiresAt,plan:{rollingApproval:{},notBefore:now-86400000,jobs:[]}};
 const runDay='2026-12-30',lane='runPortfolioMorningKrxBackfill0845',slots=[];
 for(const date of [...dates,'2026-12-29']){
  for(const code of ['F00001','F00002'])active.plan.jobs.push({kind:'NAV',handler:lane,code,from:date,to:date,runDate:runDay,runDayStatus:'OPEN'});
 }
 slots.push({name:'NAV',date:'2026-12-29',runDay,lane,navCodes:['F00001','F00002'],earliest:now+8*3600000,deadline:now+12*3600000,costMs:30000});
 const restore={...x.restore,ownerReviewed:true,backupReadback:true,restoreReadOnly:true,rawVerified:true,targetSha:hash('target')};
 const oldMake=g._makeConfirmedInputAuthority_,oldRead=g._readJointCashRecord734_;
 Object.assign(g,{_ownerControlRecordGasEnv1680_:()=>x.env,_confirmedInputGasPort_:()=>x.port,
  _makeConfirmedInputAuthority_:()=>x.authority,_makeConfirmedInstalledOwnerPorts_:()=>({}),_snapshotGasOwnerTriggerInventory_:()=>[],
  _confirmedC15Provision734_:(env,cfg,ref,refs,io)=>{
   const s=io.snapshot();
   assert.equal(io.restore(restore,s,{originalPlanRef:planRef,oldControlRef:null}),true);
   const graph=g._confirmedC15CompileWindows734_(env,cfg,active,{slots,source:s.source,revision:1,auditAt:expiresAt,expiresAt},q=>io.receipt(q,s));
   io.snapshot();return graph;
  }});
 const graph=g._ownerPrepareC15ProvisionGas734_({});
 assert.deepEqual([...graph.tasks.map(t=>t.date)],['2026-12-29']);
 assert.equal(graph.obligations.filter(o=>o.proof).length,6);
 assert.deepEqual([...graph.obligations.filter(o=>o.verifiedGeneration===16).map(o=>o.originalGeneration)],[14,14,15,15]);
 const windows=['C_JOINT_DATE','C_EVALUATE_DATE','C_HISTORY_DATE','C_MARKET_DATE'].flatMap(route=>
  [...dates.slice(0,2),'2026-12-29','2026-12-30'].map(date=>({route,date,lane,earliest:now-1,runDay,jobSha:h([route,date]),planSha,
   obligationSha:h([date,route]),state:'WAITING'})));
 const plan={targetSha:restore.targetSha},workRef={sha:hash('work')},controlRef={sha:hash('control')};
 const approval={active:planRef,windows,workRef,policySha:policyRef.sha,expiresAt,restoreRef:{sha:hash('restore')},sourceContinuityApproved:true};
 const work={tasks:windows.map(w=>({...w,windowSha:h(w)})),source:x.live.source,targetSha:plan.targetSha,
  policySha:approval.policySha,expiresAt,auditAt:expiresAt,ownerReviewed:true};
 x.pins[root+'c15_work_ref']=workRef;x.pins[root+'control_ref']=controlRef;
 Object.assign(g,{_confirmedC15OwnerState734_:()=>({plan,approval,controlSha:controlRef.sha}),
  _readJointCashRecord734_:(env,cfg,r,k)=>k==='c15-work-734'?work:k==='c15-restore-734'?restore:oldRead(env,cfg,r,k),
  _confirmedC15GasPorts734_:(_cfg,_p,io)=>({...io,batch:()=>({head:x.live.head,sourceSha:h(x.live.source),raw:null})}),
  _makeConfirmedC15Adapter734_:(_cfg,_p,io)=>({pointers:()=>'same',scheduled(){io.readVerifiedOwnerApproval();return io.readVerifiedReconciliation({});}})});
 const result=g._runConfirmedC15Owner734_({},cfg,plan,x.env,{});
 assert.equal(result.tasks.filter(t=>t.state==='READBACK_VERIFIED').length,8);
 assert.ok(result.tasks.every(t=>t.state===(dates.includes(t.date)?'READBACK_VERIFIED':'WAITING')));
 g._makeConfirmedInputAuthority_=oldMake;
 f.pins[root+'joint_market734_'+dates[1]].verifiedAt++;assert.throws(f.ctx.stable,/HISTORY_PIN/);
});

test('C15 prior-day NAV recovery: reviewed 07:00 window opens at 07:21, no same-day, missing scope or stale authority',()=>{
 const g=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-source-publication','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const runDay='2026-12-30',date='2026-12-29',at=hm=>Date.parse(runDay+'T'+hm+':00+09:00'),now=at('07:21'),lane='runPortfolioMorningKrxBackfill0845',codes=['F00001','F00002'];
 const active={eligible:true,planRef:{sha:hash('plan')},policyRef:{sha:hash('policy')},expiresAt:at('21:45'),plan:{notBefore:at('06:00'),rollingApproval:{},jobs:codes.map(code=>({kind:'NAV',handler:lane,code,from:date,to:date,runDate:runDay,runDayStatus:'OPEN',navObservationThrough:runDay,providerOpenDates:[runDay]}))}};
 const canon=g._confirmedInputCanonical_,review={expiresAt:active.expiresAt,auditAt:active.expiresAt,revision:1,source:{seq:16}};
 review.slots=[{name:'NAV',date,runDay,lane,navCodes:codes,earliest:at('07:00'),deadline:at('21:45'),costMs:30000}];
 const env={hash,now:()=>now},pack=g._confirmedC15CompileWindows734_(env,{},active,review,()=>null),job=pack.tasks[0],a={...review,windows:pack.windows};
 assert.equal(job.earlyRecovery734,true);
 assert.equal(g._confirmedC15Route734_(env,{},job,active,a).mode,'C_MARKET_DATE');
 assert.equal(g._confirmedC15Route734_({...env,now:()=>at('06:59')},{},job,active,a),null);
 assert.equal(g._confirmedC15Route734_(env,{}, {...job,earlyRecovery734:false},active,a),null);
 assert.equal(g._confirmedC15Route734_(env,{},job,{...active,eligible:false},a),null);
 const fake={...job,date:runDay};assert.equal(g._confirmedC15Route734_(env,{},fake,active,a),null);
 assert.equal(g._confirmedC15Route734_(env,{},job,active,{...a,windows:[]}),null);
 assert.equal(job.windowSha,hash(canon(pack.windows[0])));
});

test('DIRTY maintenance recovery matches exact old proof, only after maximum execution life, without acknowledging or dropping job',()=>{
 const c=ctx._confirmedInputCanonical_,h=x=>hash(c(x)),now=Date.parse('2026-12-30T09:16:16+09:00'),deadline=Date.parse('2026-12-30T11:00:00+09:00');
 const sourceSha=hash('source16'),pointerSha=hash('pins'),t={date:'2026-12-30',lane:'runPendingTradeSnapshotRebuild',route:'C_NH_SESSION',operation:'C_NH_SESSION',fullRole:false,windowSha:hash('window'),obligationSha:hash('obligation'),jobSha:hash('nh'),planSha:hash('plan'),deadline};
 const id=h([t.date,t.lane,t.planSha,t.jobSha,sourceSha]);
 const old={state:'DIRTY',runId:hash('run'),job:id,pointerSha,view:{sourceSha,next:[now-600000,deadline,0,t.date,id]},claimedAt:now-600000,expiresAt:deadline};
 const clock={positions:[],retired:[]},s={sourceSha,pointerSha,pending:false,renewalVerified:true,expiresAt:deadline};
 const f=(o=old,j=t,k=clock,p=s,n=now)=>ctx._confirmedC15MaintenanceRecovery734_(o,j,1,k,p,n,hash,c);
 assert.deepEqual(clone(f()),{position:1,claimSha:h(old),retryAt:now+900000,route:'C_NH_SESSION'});
 assert.equal(f({...old,claimedAt:now-419999}),null);assert.equal(f({...old,runId:null}),null);assert.equal(f({...old,job:hash('other')}),null);
 for(const route of ['C_MARKET_DATE','C_JOINT_DATE','C_EVALUATE_DATE','C_HISTORY_DATE','C_FX_DATE','C_DIVIDEND','REGULAR'])assert.equal(f(old,{...t,route,operation:route}),null);
 assert.equal(f(old,t,{...clock,positions:[1]}),null);assert.equal(f(old,t,{...clock,retired:[{from:1}]}),null);
 assert.equal(f(old,t,clock,{...s,pending:true}),null);assert.equal(f(old,t,clock,{...s,pointerSha:hash('changed')}),null);assert.equal(f(old,t,clock,{...s,sourceSha:hash('new-source')}),null);assert.equal(f(old,t,clock,{...s,renewalVerified:false}),null);assert.equal(f(old,t,clock,s,deadline),null);
 assert.equal(ctx._confirmedC15ReturnedDeferral734_({mode:'C_NH_SESSION'},null),true);
 assert.equal(ctx._confirmedC15ReturnedDeferral734_({mode:'C_NH_SESSION'},{status:'held',reason:'NH_MORNING_UNCERTAIN'}),true);
 assert.equal(ctx._confirmedC15ReturnedDeferral734_({mode:'C_NH_SESSION'},{status:'held',reason:'UNEXPECTED'}),false);
 assert.equal(ctx._confirmedC15ReturnedDeferral734_({mode:'C_DISPLAY'},{outcome:'DISPLAY_COPY_NOT_CONFIGURED'}),true);
 assert.equal(ctx._confirmedC15ReturnedDeferral734_({mode:'C_JOINT_DATE'},null),false);
});

test('C15 reconciliation cannot clear maintenance claim without exact commit; after deferral other due dates can proceed',()=>{
 const x=c15();x.seed(x.task(0,599,660));x.m.mode='crash';assert.equal(x.run(),'RECONCILE_REQUIRED');
 const dirty=x.s.raw;const base=x.io.readVerifiedReconciliation;
 x.m.resolved=true;x.io.readVerifiedReconciliation=()=>({...base(),maintenanceRecovery:{position:0,route:'C_NH_SESSION',claimSha:hash(dirty),retryAt:x.m.clock+900000}});
 x.io.commitMaintenanceRecovery=()=>null;assert.equal(x.recover(),'MAINTENANCE_RECOVERY_HELD');assert.equal(x.s.raw,dirty);assert.equal(x.counters.lanes,1);
 let committed=0;x.io.commitMaintenanceRecovery=()=>{committed++;return clone(x.s)};
 x.setTasks([{...x.task(0,599,660),date:'2026-12-28',jobSha:hash('other-date')}]);assert.equal(x.recover(),'INDEX_VERIFIED');assert.equal(committed,1);assert.equal(x.counters.lanes,1);x.m.mode='';assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.counters.lanes,2);
});

test('C15 flow: actual CONFIRMED_PORT_BUSY at read-only admission retries once from fresh state, never reruns financial lane',()=>{
 for(const failures of [1,2]){
  const x=c15();x.seed(x.task(0,599,660));let attempts=0,orig=x.io.readVerifiedOwnerApproval;
  x.io.readVerifiedOwnerApproval=(...a)=>{if(++attempts<=failures){x.m.clock+=21000;throw Error('CONFIRMED_PORT_BUSY');}return orig(...a)};
  assert.equal(x.index.scheduled(x.event).outcome,failures===1?'INDEX_VERIFIED':'ADMISSION_BUSY_DEFERRED');
  assert.equal(x.counters.lanes,failures===1?1:0);assert.equal(JSON.parse(x.s.raw).body.state,'CLEAN');
 }
 const x=c15();x.seed(x.task(0,599,660));let n=0,orig=x.io.readVerifiedOwnerApproval;
 x.io.readVerifiedOwnerApproval=(...a)=>{if(++n===2)throw Error('CONFIRMED_PORT_BUSY');return orig(...a)};
 assert.equal(x.index.scheduled(x.event).outcome,'RECONCILE_REQUIRED');assert.equal(x.counters.lanes,1);
});
test('C15 flow: busy after exact claim but before provider cancels only unstarted claim with new generation',()=>{
 const x=c15();x.seed(x.task(0,599,660));let old=JSON.parse(x.s.raw).body;
 x.io.verifyCurrentFence=()=>{throw Error('CONFIRMED_PORT_BUSY')};
 assert.equal(x.run(),'ADMISSION_BUSY_DEFERRED');assert.equal(x.counters.lanes,0);
 const clean=JSON.parse(x.s.raw).body;assert.equal(clean.state,'CLEAN');assert.equal(clean.generation,old.generation+2);assert.deepEqual(clean.view,old.view);
 const y=c15();y.seed(y.task(0,599,660));y.io.verifyCurrentFence=()=>{y.s.controlSha=hash('drift');throw Error('CONFIRMED_PORT_BUSY')};
 assert.equal(y.run(),'CLAIM_HELD');assert.equal(JSON.parse(y.s.raw).body.state,'DIRTY');assert.equal(y.counters.lanes,0);
});
function flowTask(x,route,n,day='2026-12-29',begin=599,end=660){
 return {...x.task(0,begin,end),date:day,jobSha:hash('flow-job'+n),route,operation:route,fullRole:false,windowSha:hash('flow-window'+n),obligationSha:hash('flow-obligation'+n)};
}
function enableFlow(x){
 const base=x.proof;x.io.readVerifiedWork=()=>({...base(),separateMaintenance:true});
 x.io.readVerifiedReconciliation=x.io.readVerifiedWork;
 return x;
}
test('C15 flow: financially due work takes priority over earlier maintenance and unknown NH cannot set financial DIRTY',()=>{
 const x=enableFlow(c15()),maint=flowTask(x,'C_NH_SESSION',1,'2026-12-29',598,660),fin=flowTask(x,'C_MARKET_DATE',2);
 x.io.verifyRoute=()=>true;x.setTasks([maint,fin]);assert.equal(x.recover(),'INDEX_VERIFIED');
 let v=JSON.parse(x.s.raw).body.view;assert.equal(v.count,1);assert.equal(v.maintenanceCount,1);
 assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 x.io.verifyRoute=()=>true;x.io.claimMaintenance=()=>true;x.io.dispatchMaintenanceLane=()=>{throw Error('unknown token response')};
 assert.equal(x.index.scheduled(x.event).outcome,'MAINTENANCE_UNCERTAIN');
 assert.equal(JSON.parse(x.s.raw).body.state,'CLEAN');assert.equal(x.counters.lanes,1);
 x.setTasks([{...maint,c15MaintenanceStatus:'CLAIMED'},flowTask(x,'C_JOINT_DATE',3)]);
 assert.equal(x.recover(),'INDEX_VERIFIED');v=JSON.parse(x.s.raw).body.view;assert.equal(v.maintenanceHeld,1);assert.equal(v.maintenanceNext,null);
 assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,2);
});
test('C15 flow: expired and corrupt maintenance is never reported complete, financial missing stays visible',()=>{
 const x=enableFlow(c15());x.setTasks([flowTask(x,'C_DISPLAY',1,'2026-12-29',500,590), {...flowTask(x,'C_NH_SESSION',2),c15MaintenanceStatus:'INVALID'},flowTask(x,'C_EVALUATE_DATE',3)]);
 assert.equal(x.recover(),'INDEX_VERIFIED');const v=JSON.parse(x.s.raw).body.view;assert.equal(v.count,1);assert.equal(v.maintenanceMissed,1);assert.equal(v.maintenanceHeld,1);
 for(const route of ['REGULAR','C_DIVIDEND','C_FX_DATE','C_MARKET_DATE','C_JOINT_DATE','C_EVALUATE_DATE','C_HISTORY_DATE'])
  assert.equal(ctx._confirmedC15Nonfinancial734_(flowTask(x,route,9)),false,route);
 assert.equal(ctx._confirmedC15Nonfinancial734_({...flowTask(x,'C_DISPLAY',9),fullRole:true}),false);
});
test('C15 flow: sidecar digest, exact window and lost status are independently guarded',()=>{
 const c=ctx._confirmedInputCanonical_,b={version:1,status:'CLAIMED',route:'C_NH_SESSION',windowSha:hash('w'),obligationSha:hash('o'),job:hash('j'),runId:hash('r'),pointerSha:hash('p'),at:100,deadline:200};
 const raw=JSON.stringify({body:b,sha:hash(c(b))});
 assert.equal(ctx._confirmedC15MaintenanceStatus734_(raw,b.route,hash,c).status,'CLAIMED');
 assert.equal(ctx._confirmedC15MaintenanceStatus734_(raw,'C_DISPLAY',hash,c).invalid,true);
 assert.equal(ctx._confirmedC15MaintenanceStatus734_(raw.replace('CLAIMED','VERIFIED'),b.route,hash,c).invalid,true);
 assert.equal(ctx._confirmedC15MaintenanceStatus734_(null,b.route,hash,c),null);
 assert.equal(ctx._confirmedC15MaintenanceStatus734_('{bad',b.route,hash,c).invalid,true);
});
test('C15 flow: only verified same-date source, joint, evaluation chain in one shared callback, max three',()=>{
 const x=enableFlow(c15());let reads=0,base=x.io.readVerifiedWork;x.io.readVerifiedWork=()=>{reads++;return base()};x.io.readVerifiedReconciliation=x.io.readVerifiedWork;
 x.io.verifyRoute=()=>true;x.io.completedForChain=()=>true;
 x.setTasks([flowTask(x,'C_MARKET_DATE',1,'2026-12-29',598),flowTask(x,'C_JOINT_DATE',2,'2026-12-29',599),flowTask(x,'C_EVALUATE_DATE',3,'2026-12-29',600),flowTask(x,'C_HISTORY_DATE',4,'2026-12-29',601)]);
 assert.equal(x.recover(),'INDEX_VERIFIED');x.at(605);reads=0;
 assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,3);
 assert.equal(reads,4,'one initial work plus one per terminal stage; clean proof reused for next stage instead of 6 reads');
 assert.equal(JSON.parse(x.s.raw).body.view.count,1);
});
test('C15 flow: returned deferral, unrelated date, and unavailable budget do not chain',()=>{
 for(const mode of ['deferral','other','budget']){
  const x=enableFlow(c15());x.io.verifyRoute=()=>true;x.io.completedForChain=()=>mode!=='deferral';
  x.setTasks([flowTask(x,'C_MARKET_DATE',1,'2026-12-29',598),flowTask(x,'C_JOINT_DATE',2,mode==='other'?'2026-12-28':'2026-12-29',599)]);
  assert.equal(x.recover(),'INDEX_VERIFIED');if(mode==='budget'){const f=x.io.dispatchApprovedLane;x.io.dispatchApprovedLane=(...a)=>{f(...a);x.m.available=false}}
  assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,1,mode);
 }
});

test('C15 flow owner wiring: sidecar claims independently, terminal evidence retained, unknown and failed readback not retried',()=>{
 for(const mode of ['verified','deferred','unknown','lost-write']){
  const g=vm.createContext({console:{info(){}},_confirmedInputCanonical_:ctx._confirmedInputCanonical_});
  for(const f of ['confirmed-c-process734-c15','confirmed-c-process734-c15-owner'])
   vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
  const c=ctx._confirmedInputCanonical_,h=v=>hash(c(v)),cfg={epoch:'fixture'},root='confirmed_install_fixture_',key=root+'c15_due_v1';
  const now=Date.parse('2026-12-30T09:49:51+09:00'),deadline=now+3600000,head={rev:40},source={sourceGeneration:16,manifestSha:hash('source')},props=new Map(),writes=[];
  const win={route:'C_NH_SESSION',operation:'C_NH_SESSION',fullRole:false,date:'2026-12-30',runDay:'2026-12-30',lane:'runPendingTradeSnapshotRebuild',jobSha:hash('job'),planSha:hash('plan'),obligationSha:hash('obligation'),earliest:now-1000,deadline,expiresAt:deadline,costMs:40000,authorized:true,state:'DUE'};
  const task={...win,windowSha:h(win)},a={ref:{sha:hash('approval')},workRef:{sha:hash('work')},active:{sha:hash('active')},policySha:hash('policy'),windows:[win],expiresAt:deadline,restoreRef:{sha:hash('restore')}};
  const plan={targetSha:hash('target')},work={source,targetSha:plan.targetSha,policySha:a.policySha,expiresAt:deadline,auditAt:deadline,revision:1,ownerReviewed:true,tasks:[task]},restore={source,head,ownerReviewed:true,backupReadback:true,restoreReadOnly:true},controlSha=hash('control'),pointerSha=hash('pointer');
  const state={head,source,pending:false},input={getHead:()=>head,getPending:()=>null,lock:fn=>fn()};
  const raw=c({body:{state:'CLEAN',generation:20},sha:hash('queue')});props.set(key,raw);props.set(root+'c15_work_ref',c(a.workRef));props.set(root+'control_ref',c({sha:controlSha}));
  const k=root+'c15_maintenance_C_NH_SESSION',ak=root+'c15_clock_ack',env={now:()=>now,hash,get:k=>props.get(k)??null,set(k,v){assert.ok([ak,root+'c15_maintenance_C_NH_SESSION'].includes(k));writes.push(k);if(mode!=='lost-write'||k!==ak)props.set(k,v);}};
  let calls=0;
  const batch=()=>({raw:props.get(key),head,sourceSha:h(source),pending:false,renewalVerified:true,approval:a.ref,controlSha,expiresAt:deadline,maintenance:{C_NH_SESSION:props.get(k)??null,C_DISPLAY:null}});
  Object.assign(g,{_confirmedInputGasPort_:()=>input,_makeConfirmedInputAuthority_:()=>({inspect:()=>state}),_snapshotGasOwnerTriggerInventory_:()=>[],
   _confirmedC15OwnerState734_:()=>({plan,approval:a,active:{},controlSha,controlUntil:deadline}),
   _readJointCashRecord734_:(_,__,r,kind)=>kind==='c15-work-734'?work:restore,
   _confirmedC15RestoreModeAllowed734_:()=>true,_confirmedC15Historical734_:()=>({lookup:()=>null,stable(){}}),
   _confirmedC15GasPorts734_:(_cfg,_plan,owner)=>({...owner,batch,tryLock:fn=>fn(),bytes:Buffer.byteLength}),
   _confirmedC15Route734_:()=>({mode:'C_NH_SESSION'}),
   _dispatchConfirmedC15Owner734_:(_cfg,_event,_run,_route,_claim,live)=>{assert.equal(live(),true);calls++;if(mode==='unknown')throw Error('uncertain');return mode==='deferred'?{status:'held',reason:'NH_MORNING_HELD'}:{status:'ok'}},
   _makeConfirmedC15Adapter734_:(_cfg,_plan,io)=>({pointers:()=>pointerSha,scheduled(){
    io.readVerifiedOwnerApproval();assert.equal(io.readVerifiedWork({}).separateMaintenance,true);
    const run={runId:hash('run')},claim={version:1,status:'CLAIMED',route:win.route,windowSha:task.windowSha,obligationSha:win.obligationSha,job:hash('exact'),runId:run.runId,pointerSha,at:now,deadline};
    assert.equal(io.claimMaintenance(batch(),task,claim),true);
    if(mode==='unknown')assert.throws(()=>io.dispatchMaintenanceLane(run,task,claim),/uncertain/);else io.dispatchMaintenanceLane(run,task,claim);
    assert.equal(io.claimMaintenance(batch(),task,claim),false);
    assert.equal(props.get(key),raw);
    return io.readVerifiedWork({});
   }})});
  const result=g._runConfirmedC15Owner734_({},cfg,plan,env,{operatingIo:{scheduledBackupHoldReason:()=>null}});
  assert.equal(calls,1);
  const status=JSON.parse(props.get(k)).body.status;
  assert.equal(status,mode==='verified'?'VERIFIED':mode==='deferred'?'DEFERRED':'CLAIMED',mode);
  assert.equal(props.has(ak),mode==='verified',mode);
  if(mode==='verified'){assert.deepEqual(JSON.parse(props.get(ak)).positions,[0]);assert.equal(result.tasks.length,0);}
  else {assert.equal(result.tasks[0].c15MaintenanceStatus,status);assert.equal(result.tasks[0].state,'DUE');}
  assert.equal(writes.filter(x=>x===key).length,0);
 }
});
import './confirmed-c15-consumer-rebind734.test.mjs';

test('C15 63s admission / 300s joint envelope: only absent-journal phase can start, never bypass inner budget',()=>{
 const make=()=>{const x=c15(),t={...x.task(0,599,660),route:'C_JOINT_DATE',operation:'C_JOINT_DATE',fullRole:false,costMs:300000,
  windowSha:hash('joint-window'),obligationSha:hash('joint-duty')};x.io.verifyRoute=()=>true;x.seed(t);return {x,t};};
 for(const [journal,expected] of [[null,'INDEX_VERIFIED'],['{"state":"STARTED"}','DEADLINE_OR_BACKUP_HELD'],['{"state":"PERSISTED"}','DEADLINE_OR_BACKUP_HELD'],[undefined,'DEADLINE_OR_BACKUP_HELD']]){
  const {x}=make();x.io.phaseBudget=t=>ctx._confirmedC15PhaseBudget734_(t,journal);
  assert.equal(x.index.wake(x.event,false,x.m.clock-63000).outcome,expected);assert.equal(x.counters.lanes,journal===null?1:0);
 }
 const {x,t}=make();assert.equal(ctx._confirmedC15PhaseBudget734_({...t,fullRole:true},null),300000);
 assert.equal(ctx._confirmedC15PhaseBudget734_({...t,operation:'REGULAR'},null),300000);
 assert.equal(ctx._confirmedC15PhaseBudget734_({...t,costMs:250000},null),250000);
 x.io.phaseBudget=t=>ctx._confirmedC15PhaseBudget734_(t,null);x.m.available=false;
 assert.equal(x.index.wake(x.event,false,x.m.clock-63000).outcome,'DEADLINE_OR_BACKUP_HELD');assert.equal(x.counters.lanes,0);
});
test('C15 phase gate uses exact deadline, approval, live control, and original invocation budget',()=>{
 const gate=ctx._confirmedC15ScopedBudget734_,n=1000;let calls=0;const global=()=>{calls++;return true;};
 assert.equal(gate(n,120000,200000,200000,200000,global),true);
 for(const [d,a,c] of [[121000,200000,200000],[200000,121000,200000],[200000,200000,121000],[200000,undefined,200000]])
  assert.equal(gate(n,120000,d,a,c,global),false);
 assert.equal(calls,1);assert.equal(gate(n,120000,200000,200000,200000,()=>false),false);
});
test('C15 due exact source precedes same-date joint, never future or expired or another date',()=>{
 const make=()=>{const x=c15(),joint={...x.task(0,590,660),route:'C_JOINT_DATE',operation:'C_JOINT_DATE',fullRole:false,costMs:300000,
  windowSha:hash('joint'),obligationSha:hash('jd')},source={...x.task(2,598,670),route:'C_MARKET_DATE',sourceKind:'NAV',fullRole:false,
  windowSha:hash('nav'),obligationSha:hash('nd')};x.io.verifyRoute=()=>true;return {x,joint,source};};
 for(const order of [false,true]){const {x,joint,source}=make();x.seed(...(order?[source,joint]:[joint,source]));
  assert.equal(JSON.parse(x.s.raw).body.view.next[2],2);assert.equal(x.run(),'INDEX_VERIFIED');
  assert.equal(JSON.parse(x.s.raw).body.view.next[2],0);assert.equal(x.counters.lanes,1);}
 for(const change of [s=>({...s,earliest:s.earliest+600000}),s=>({...s,deadline:s.earliest+120000}),s=>({...s,date:'2026-12-28'}),s=>({...s,fullRole:true})]){
  const {x,joint,source}=make();x.seed(joint,change(source));
  assert.equal(JSON.parse(x.s.raw).body.view.next[2],0);
 }
});
test('C15 renewal guard yields only due work and preserves pending readback priority',()=>{
 const x=c15();x.seed(x.task(0,599,660));x.s.renewalUntil=x.m.clock+31*60000;
 const remote=x.counters.remote;assert.equal(x.run(),'RENEWAL_PRIORITY');assert.equal(x.counters.remote,remote);assert.equal(x.counters.lanes,0);
 x.s.renewalUntil=x.m.clock+32*60000;assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 x.s.renewalUntil=x.m.clock+1000;assert.equal(x.run(),'IDLE');
 const y=c15();y.seed(y.task(0,599,660));y.s.pending=true;y.s.renewalUntil=y.m.clock+1000;
 y.io.pendingReadback=()=>'PENDING_READBACK_TEST';assert.equal(y.run(),'PENDING_READBACK_TEST');
 const z=c15();z.seed(z.task(0,599,660));z.m.mode='crash';assert.equal(z.run(),'RECONCILE_REQUIRED');
 z.s.renewalUntil=z.m.clock+1000;assert.equal(z.index.scheduled(z.event).outcome,'RECONCILE_HELD');
 assert.equal(z.counters.lanes,1);z.m.resolved=true;assert.equal(z.index.scheduled(z.event).outcome,'RENEWAL_PRIORITY');
 assert.equal(JSON.parse(z.s.raw).body.state,'CLEAN');assert.equal(z.counters.lanes,1);
});
test('C15 evidence-held log exposes only bounded known categories, not raw source data',()=>{
 const f=ctx._confirmedC15HeldEvidence734_;
 assert.equal(f({outcome:'VERIFIED_READBACK'}),undefined);
 assert.deepEqual(clone(f({outcome:'JOINT_CASH_EVIDENCE_HELD',missing:[{kind:'F00001',reason:'SOURCE_RECEIPT_MISSING',raw:'PRIVATE'},
  {kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'},{kind:'F00001',reason:'SOURCE_RECEIPT_MISSING'},{kind:'PRIVATE',reason:'TOKEN123'}]})),
  [{kind:'F00001',reason:'SOURCE_RECEIPT_MISSING'},{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'},{kind:'OTHER',reason:'UNCLASSIFIED'}]);
 assert.deepEqual(clone(f({outcome:'JOINT_CASH_EVIDENCE_HELD',reason:'YEAR_END_OBSERVATION_SCOPE_UNVERIFIED'})),[{kind:'OTHER',reason:'YEAR_END_OBSERVATION_SCOPE_UNVERIFIED'}]);
});

test('C15 entry protocol: PREPARED is not execution; late old callback loses CAS after verified reconciliation',()=>{
 const x=c15();x.seed(x.task(0,599,660));let late;
 x.io.dispatchApprovedLane=(r,t,claim,enter)=>{assert.equal(claim.dispatchPhase,'PREPARED');late=enter;};
 assert.equal(x.run(),'CLAIM_HELD');const prepared=JSON.parse(x.s.raw).body;
 assert.equal(prepared.dispatchPhase,'PREPARED');assert.equal(x.counters.lanes,0);
 const first=late;
 assert.equal(x.recover(),'INDEX_VERIFIED');
 assert.equal(first(),null);assert.equal(x.counters.lanes,0);
 x.io.dispatchApprovedLane=(r,t,claim,enter)=>{const entered=enter();assert.equal(entered.dispatchPhase,'ENTERED');assert.equal(entered.generation,claim.generation+1);x.counters.lanes++;x.setTasks([]);};
 assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);assert.equal(x.run(),'IDLE');
});
test('C15 entry protocol: control drift before entry cannot call router, ENTERED uncertainty is held',()=>{
 const x=c15();x.seed(x.task(0,599,660));x.io.verifyCurrentFence=()=>{x.s.controlSha=hash('renewed');throw Error('C15_OWNER_DRIFT');};
 assert.equal(x.run(),'CLAIM_HELD');assert.equal(JSON.parse(x.s.raw).body.dispatchPhase,'PREPARED');assert.equal(x.counters.lanes,0);
 x.io.verifyCurrentFence=()=>true;assert.equal(x.recover(),'INDEX_VERIFIED');
 x.io.dispatchApprovedLane=(r,t,claim,enter)=>{assert.ok(enter());x.counters.lanes++;x.m.resolved=false;throw Error('lost');};
 assert.equal(x.run(),'RECONCILE_REQUIRED');assert.equal(JSON.parse(x.s.raw).body.dispatchPhase,'ENTERED');
 assert.equal(x.index.scheduled(x.event).outcome,'RECONCILE_HELD');assert.equal(x.counters.lanes,1);
});
test('C15 entry protocol: second CAS conflict and unknown entry write never invoke a route twice',()=>{
 for(const lost of [false,true]){
  const x=c15();x.seed(x.task(0,599,660));
  x.io.dispatchApprovedLane=(r,t,claim,enter)=>{if(lost){const orig=x.io.set;x.io.set=(k,v)=>{orig(k,v);x.s.controlSha=hash('during-entry');};}else x.m.lock=false;
   if(enter())x.counters.lanes++;
  };
  assert.equal(x.run(),'CLAIM_HELD');assert.equal(x.counters.lanes,0);
  assert.equal(JSON.parse(x.s.raw).body.dispatchPhase,lost?'ENTERED':'PREPARED');
 }
});

test('C15 read-phase drift: fresh admission once; continued drift or post-entry uncertainty never re-invokes work',()=>{
 for(const code of ['C15_WORK_DRIFT','C15_OWNER_DRIFT']){
  for(const persistent of [false,true]){
   const x=c15();x.seed(x.task(0,599,660));let calls=0;
   const work=x.io.readVerifiedWork;x.io.readVerifiedWork=()=>{if(++calls===1||persistent)throw Error(code);return work();};
   assert.equal(x.index.scheduled(x.event).outcome,persistent?'READ_STATE_DRIFT_DEFERRED':'INDEX_VERIFIED');
   assert.equal(calls,2);assert.equal(x.counters.lanes,persistent?0:1);
  }
  const x=c15();x.seed(x.task(0,599,660));let reads=0;
  x.io.readVerifiedReconciliation=()=>{reads++;throw Error(code);};
  assert.equal(x.index.scheduled(x.event).outcome,'RECONCILE_REQUIRED');assert.equal(reads,1);assert.equal(x.counters.lanes,1);
 }
});

// Separate candidate VM: preserve previously installed declarations and historic manifest tests.
const dep=vm.createContext({});
for(const f of ['confirmed-input-manifest','trigger-binding','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-schedule','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c15-dependency734'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),dep);
test('C15 exact dependency: earlier evaluation cannot consume a callback before joint, both tasks stay committed',()=>{
 const x=enableFlow(c15(dep)),evaluation=flowTask(x,'C_EVALUATE_DATE',1,'2026-12-29',590,660),
  joint=flowTask(x,'C_JOINT_DATE',2,'2026-12-29',599,660);
 x.io.verifyRoute=()=>true;
 for(const order of [[evaluation,joint],[joint,evaluation]]){
  const proof={...x.io.readVerifiedWork(),tasks:order};
  const view=dep._confirmedC15Index734_(x.p,proof,x.m.clock,hash);
  assert.equal(view.next[4],hash(ctx._confirmedInputCanonical_([joint.date,joint.lane,joint.planSha,joint.jobSha,proof.sourceSha])));
  assert.equal(view.tasksSha,hash(ctx._confirmedInputCanonical_(order)));
 }
 x.seed(evaluation,joint);
 assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.counters.lanes,2);
});
test('C15 exact dependency: joint cooldown/future window preserves obligation without blocking other date',()=>{
 const x=enableFlow(c15(dep)),evaluation=flowTask(x,'C_EVALUATE_DATE',1,'2026-12-29',590,660),
  joint={...flowTask(x,'C_JOINT_DATE',2,'2026-12-29',599,660),c15RetryAt:x.m.clock+600000},
  other=flowTask(x,'C_EVALUATE_DATE',3,'2026-12-28',598,660);
 x.io.verifyRoute=()=>true;x.seed(evaluation,joint,other);
 assert.equal(JSON.parse(x.s.raw).body.view.next[3],other.date);
 assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 assert.equal(x.run(),'IDLE');assert.equal(x.counters.lanes,1);
 x.at(610);assert.equal(x.run(),'INDEX_VERIFIED');assert.equal(x.counters.lanes,2);
});
test('C15 exact dependency: prior verified receipt and independent plan do not suppress evaluation; invalid work still fails',()=>{
 const x=enableFlow(c15(dep)),evaluation=flowTask(x,'C_EVALUATE_DATE',1,'2026-12-29',590,660),
  joint=flowTask(x,'C_JOINT_DATE',2,'2026-12-29',599,660);
 const view=rows=>dep._confirmedC15Index734_(x.p,{...x.io.readVerifiedWork(),tasks:rows},x.m.clock,hash);
 const id=hash(ctx._confirmedInputCanonical_([evaluation.date,evaluation.lane,evaluation.planSha,evaluation.jobSha,x.s.sourceSha]));
 assert.equal(view([evaluation,{...joint,planSha:hash('different')}]).next[4],id);
 assert.equal(view([evaluation,{...joint,state:'READBACK_VERIFIED',receiptDate:joint.date,receiptSha:hash('receipt'),receiptSourceSha:x.s.sourceSha}]).next[4],id);
 assert.throws(()=>view([{...evaluation,authorized:false},joint]),/C15_WORK_UNVERIFIED/);
 assert.throws(()=>view([evaluation,{...joint,state:'READBACK_VERIFIED',receiptDate:'2026-12-28'}]),/C15_WORK_UNVERIFIED/);
});

test('C15 dependency candidate returns bounded no-target versus different-date reasons without Writer',()=>{
 const x=c15(),g=vm.createContext({}),cfg={...x.q.cfg,release:hash('release'),
  triggers:Object.fromEntries(Object.entries(x.io.readRegistry()).map(([k,{handler,...v}])=>[k,v]))};
 for(const f of ['confirmed-input-manifest','trigger-binding','confirmed-operating-entry','confirmed-c-process734-c15-owner'])
  vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 vm.runInContext(readFileSync(new URL('./confirmed-c15-dependency734.gs.txt',import.meta.url),'utf8'),g);
 vm.runInContext("const CONFIRMED_PORTFOLIO_HANDLER_ROLE_={runPendingTradeSnapshotRebuild:'CALCULATE_IMPACT_DATE'};",g);
 const target='2026-12-28',source={sourceGeneration:15,manifestSha:hash('state')},checkpoint=[cfg.epoch,24,hash('snapshot'),15,source.manifestSha];
 let pending='2026-12-27',writes=0,old=0;
 const runtime={readForDevice:()=>({currentInput:source,checkpoint}),readScheduledImpactView:()=>({view:{currentInput:source,checkpoint},impact:{source,checkpoint,nextDate:pending,
  readiness:pending?{date:pending,source,confirmed:true,readinessSha:hash('ready')}:null}}),readMutationImpact(){throw Error('duplicate impact read');},
  runForDevice(){throw Error('DEVICE');},runForHandler(h,r){assert.equal(r.date,target);writes++;return {calculationExecuted:true};}};
 const io={withExecutionLease:f=>f(),readControl:()=>({mode:'CONFIRMED',epoch:cfg.epoch,release:cfg.release,writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0}),
  resolveTarget(){throw Error('unexpected resolver');},readOwnerCredential:()=>'fixture',listOwnerTriggers:()=>x.p.target,now:x.io.now,hash,runNonce:()=>'nonce',handleObservation(){throw Error('observation');}};
 const entry=g._makeConfirmedOperatingEntry_(runtime,cfg,io);
 g._confirmedInstalledEntry_=()=>entry;g._confirmedInstalledTrigger_=()=>{old++;throw Error('LEGACY');};
 const event=x.event,run={handler:x.d.handler,triggerUid:x.d.uid,runId:'r'},claim={runId:'r',state:'DIRTY'};
 const call=()=>g._dispatchConfirmedC15Owner734_(cfg,event,run,{handler:x.p.lanes[0],mode:'C_EVALUATE_DATE',targetDate:target},claim,()=>true,{});
 {const v=call();assert.equal(v.outcome,'C15_EXACT_DATE_WAIT');assert.equal(v.reason,'OTHER_EVALUATION_DATE_PENDING');assert.equal(writes,0);}
 pending=null;{const v=call();assert.equal(v.outcome,'C15_EXACT_DATE_WAIT');assert.equal(v.reason,'NO_REVIEWED_EVALUATION_TARGET');assert.equal(writes,0);}
 const plan={dates:[target],source},drained={checkpoint,source,pendingCount:0,verifiedCount:1,nextDate:null};
 runtime.readObservationProgress=()=>drained;
 io.nextObservation=()=>plan;io.completeObservation=()=>{throw Error('must not write observation');};
 assert.equal(call().reason,'OBSERVATION_ALREADY_DRAINED');assert.equal(writes,0);
 io.nextObservation=()=>null;io.readPublishedImpact=()=>plan;
 assert.equal(call().reason,'PUBLICATION_ALREADY_DRAINED');assert.equal(writes,0);
 pending=target;assert.equal(call().calculationExecuted,true);assert.equal(writes,1);assert.equal(old,0);
});

test('C15 exact dependency manifest binds three named declarations to unchanged historic baseline',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./confirmed-c15-dependency734.json',import.meta.url),'utf8'));
 const isolated=vm.createContext({});
 for(const f of ['confirmed-c-process734-c15','confirmed-operating-entry','confirmed-c-process734-c15-owner'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),isolated);
 assert.equal(manifest.baseCommit,'896e3f9a1f852365a93b318cc4fc319f67f5c743');
 assert.equal(manifest.installed,false);assert.equal(manifest.declarations.length,3);
 const before=Object.fromEntries(Object.entries(isolated).filter(([,v])=>typeof v==='function').map(([n,v])=>[n,hash(String(v))]));
 vm.runInContext(readFileSync(new URL('./confirmed-c15-dependency734.gs.txt',import.meta.url),'utf8'),isolated);
 for(const r of manifest.declarations){assert.equal(before[r.name],r.before);assert.equal(hash(String(isolated[r.name])),r.after);assert.notEqual(r.before,r.after);}
 const after=Object.fromEntries(Object.entries(isolated).filter(([,v])=>typeof v==='function').map(([n,v])=>[n,hash(String(v))]));
 assert.deepEqual(Object.keys(after).filter(n=>before[n]!==after[n]).sort(),manifest.declarations.map(r=>r.name).sort());
});

test('C15 prior-impact exception: only a pinned joint pre-journal wait can unblock the direct same-date check',()=>{
 const x=enableFlow(c15()),evaluation=flowTask(x,'C_EVALUATE_DATE',1,'2026-12-29',590,660),
  joint={...flowTask(x,'C_JOINT_DATE',2,'2026-12-29',599,660),c15RetryAt:x.m.clock+600000};
 const proof={...x.io.readVerifiedWork(),tasks:[evaluation,joint]},id=hash(ctx._confirmedInputCanonical_([evaluation.date,evaluation.lane,evaluation.planSha,evaluation.jobSha,x.s.sourceSha]));
 assert.equal(dep._confirmedC15Index734_(x.p,proof,x.m.clock,hash).next[0],joint.c15RetryAt);
 const priorImpactWait={reason:'JOINT_CASH_WAIT_PREVIOUS_IMPACT',windowSha:joint.windowSha,date:joint.date,runDay:joint.runDay,planSha:joint.planSha};
 assert.equal(dep._confirmedC15Index734_(x.p,{...proof,priorImpactWait},x.m.clock,hash).next[4],id);
 for(const change of [{date:'2026-12-28'},{windowSha:hash('wrong')},{reason:'JOINT_CASH_EVIDENCE_HELD'},{planSha:hash('wrong')}])
  assert.throws(()=>dep._confirmedC15Index734_(x.p,{...proof,priorImpactWait:{...priorImpactWait,...change}},x.m.clock,hash),/C15_WORK_UNVERIFIED/);
});
test('C15 owner projection derives prior-impact exception only from live exact no-write evidence',()=>{
 for(const scenario of ['valid','head-drift','source-drift','journal','archive','other-reason']){
  const g=vm.createContext({console:{info(){}},_confirmedInputCanonical_:ctx._confirmedInputCanonical_});
  for(const f of ['confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c15-dependency734'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
  const c=ctx._confirmedInputCanonical_,h=v=>hash(c(v)),cfg={epoch:'fixture'},root='confirmed_install_fixture_',key=root+'c15_due_v1';
  const now=Date.parse('2026-12-30T19:23:00+09:00'),deadline=now+3600000,head={rev:40},source={sourceGeneration:16,manifestSha:hash('source')},props=new Map();
  const w=route=>({route,operation:route,fullRole:false,date:'2026-12-29',runDay:'2026-12-30',lane:'runPendingTradeSnapshotRebuild',jobSha:hash(route),planSha:hash('plan'),obligationSha:hash('o'+route),earliest:now-10000,deadline,expiresAt:deadline,costMs:40000,authorized:true,state:'DUE'});
  const windows=[w('C_JOINT_DATE'),w('C_EVALUATE_DATE')],tasks=windows.map(x=>({...x,windowSha:h(x)})),a={ref:{sha:hash('approval')},workRef:{sha:hash('work')},active:{sha:hash('active')},policySha:hash('policy'),windows,expiresAt:deadline,restoreRef:{sha:hash('restore')}};
  const plan={targetSha:hash('target')},work={source,targetSha:plan.targetSha,policySha:a.policySha,expiresAt:deadline,auditAt:deadline,revision:1,ownerReviewed:true,tasks},restore={source,head,ownerReviewed:true,backupReadback:true,restoreReadOnly:true},controlSha=hash('control'),pointerSha=hash('pointer');
  const state={head,source,pending:false},input={getHead:()=>head,getPending:()=>null,lock:fn=>fn()};
  const raw=c({body:{state:'CLEAN',generation:20},sha:hash('queue')});props.set(key,raw);props.set(root+'c15_work_ref',c(a.workRef));props.set(root+'control_ref',c({sha:controlSha}));
  const deferred={position:0,claimSha:hash('claim'),headSha:scenario==='head-drift'?hash('wrong'):h(head),sourceSha:scenario==='source-drift'?hash('wrong'):h(source),sourceGeneration:16,returnedBeforeJournal:scenario==='other-reason'?'JOINT_CASH_HELD_INDEPENDENT_WRITE_UNCERTAIN':'JOINT_CASH_WAIT_PREVIOUS_IMPACT'};
  const ack={workSha:a.workRef.sha,positions:[],lastClaim:null,deferred,cooldowns:[[0,now+900000]]};
  props.set(root+'c15_clock_ack',c({...ack,sha:h(ack)}));
  if(scenario==='journal')props.set(root+'joint_market734_2026-12-29',c({state:'STARTED'}));if(scenario==='archive')props.set(root+'archive_day_2026-12-29_save',c({state:'STARTED'}));
  const env={now:()=>now,hash,get:k=>props.get(k)??null,set(){assert.fail('no writes')}};
  const batch=()=>({raw:props.get(key),head,sourceSha:h(source),pending:false,renewalVerified:true,approval:a.ref,controlSha,expiresAt:deadline,maintenance:{}});
  Object.assign(g,{_confirmedInputGasPort_:()=>input,_makeConfirmedInputAuthority_:()=>({inspect:()=>state}),_snapshotGasOwnerTriggerInventory_:()=>[],
   _confirmedC15OwnerState734_:()=>({plan,approval:a,active:{},controlSha,controlUntil:deadline}),
   _readJointCashRecord734_:(_,__,r,kind)=>kind==='c15-work-734'?work:restore,
   _confirmedC15RestoreModeAllowed734_:()=>true,_confirmedC15Historical734_:()=>({lookup:()=>null,stable(){}}),
   _confirmedC15GasPorts734_:(_cfg,_plan,owner)=>({...owner,batch,tryLock:fn=>fn(),bytes:Buffer.byteLength}),
   _confirmedC15VerifiedTask734_:()=>null,_confirmedC15VerifiedEvaluation734_:()=>null,
   _makeConfirmedC15Adapter734_:(_cfg,_plan,io)=>({pointers:()=>pointerSha,scheduled(){io.readVerifiedOwnerApproval();return io.readVerifiedWork({});}})});
  const result=g._runConfirmedC15Owner734_({},cfg,plan,env,{operatingIo:{scheduledBackupHoldReason:()=>null}});
  assert.equal(!!result.priorImpactWait,scenario==='valid',scenario);
  assert.equal(result.shardsSha,h(scenario==='valid'?[a.workRef,result.tasks,result.priorImpactWait]:[a.workRef,result.tasks]));
 }
});

import './confirmed-c15-market-valuation734.test.mjs';

import './confirmed-c15-predecessor-receipt734.test.mjs';

import "./confirmed-c15-evidence-sweep734.test.mjs";

function sourceFrontierFixture(poll=false){
 const isolated=vm.createContext({});
 for(const n of ['confirmed-input-manifest','trigger-binding','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-schedule','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c15-dependency734','confirmed-c15-source-frontier734'])vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),isolated);
 if(poll)vm.runInContext(readFileSync(new URL('./confirmed-c15-reviewed-source-poll734.gs.txt',import.meta.url),'utf8'),isolated);
 const x=c15(isolated),verified=x.io.readVerifiedWork;
 x.io.readVerifiedWork=x.io.readVerifiedReconciliation=()=>({...verified(),separateMaintenance:true});
 x.io.verifyRoute=()=>true;
 const task=(base,route,sourceKind,day)=>({...base,jobSha:hash(route+sourceKind+day),date:day,route,sourceKind,fullRole:false,windowSha:hash('window'+route+sourceKind+day),obligationSha:hash('obligation'+route+sourceKind+day)});
 const expired=task(x.task(0,600,610),'C_JOINT_DATE',null,'2026-12-28'),fx=task(x.task(4,1330,1380),'C_FX_DATE','FX','2026-12-29'),
 later=task(x.task(0,1340,1390),'C_JOINT_DATE',null,'2026-12-29');
 return {...x,expired,fx,later,isolated};
}
test('C15 separated source frontier: older missed joint obligation does not block exact currently approved FX receipt',()=>{
 const x=sourceFrontierFixture();
 x.at(599);assert.equal(x.seed(x.expired,x.fx,x.later),'INDEX_VERIFIED');x.at(1331);
 assert.equal(x.recover(),'INDEX_VERIFIED');
 const view=JSON.parse(x.s.raw).body.view;assert.equal(view.sourceWhileMissed,true);assert.equal(view.missedCount,1);assert.equal(view.oldestMissed[3],'2026-12-28');assert.equal(view.next[3],'2026-12-29');assert.equal(view.count,2);
 assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 const after=JSON.parse(x.s.raw).body.view;assert.equal(after.oldestMissed[3],'2026-12-28');assert.equal(after.missedCount,1);
 assert.ok(x.proof().tasks.some(t=>t.jobSha===x.expired.jobSha&&t.state!=='READBACK_VERIFIED'));
 x.at(1341);assert.equal(x.recover(),'MISSED_WINDOW_HELD');assert.equal(x.counters.lanes,1);
});
test('C15 missed is never silently erased or bypassed for later publication, missing proof, dirty claim, expired source',()=>{
 for(const mode of ['later-joint','missing-old','dirty','expired-source','wrong-lane']){
  const x=sourceFrontierFixture();x.at(599);x.seed(x.expired,x.fx,x.later);
  if(mode==='missing-old')x.setTasks([x.fx,x.later]);
  if(mode==='later-joint')x.setTasks([x.expired,x.later]);
  if(mode==='expired-source')x.setTasks([x.expired,{...x.fx,deadline:x.fx.earliest+3*60000},x.later]);
  if(mode==='wrong-lane')x.setTasks([x.expired,{...x.fx,route:'C_EVALUATE_DATE'},x.later]);
  if(mode==='dirty'){let r=JSON.parse(x.s.raw).body;r.state='DIRTY';r.job=r.view.next[4];x.s.raw=ctx._confirmedInputCanonical_({body:r,sha:hash(ctx._confirmedInputCanonical_(r))});x.m.resolved=false;}
  x.at(1345);
  assert.ok(['MISSED_WINDOW_HELD','RECONCILE_HELD'].includes(x.recover()),mode);
  assert.equal(x.counters.lanes,0,mode);
 }
});

import "./confirmed-c15-date-readiness734.test.mjs";
test('C15 source frontier exact 4-declaration mixed selection preserves installed evidence sweep and old source code',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./confirmed-c15-source-frontier734.json',import.meta.url),'utf8')),a=vm.createContext({}),b=vm.createContext({});
 for(const name of ['confirmed-input-manifest','confirmed-input-authority','confirmed-source-publication','confirmed-portable-backup','confirmed-c-process734-c15','confirmed-operating-entry','confirmed-c-process734-c15-owner','confirmed-c15-dependency734','confirmed-c15-market-valuation734','confirmed-c15-predecessor-receipt734','confirmed-c15-evidence-sweep734'])for(const g of [a,b])vm.runInContext(readFileSync(new URL('./'+name+'.gs.txt',import.meta.url),'utf8'),g);
 vm.runInContext(readFileSync(new URL('./confirmed-c15-source-frontier734.gs.txt',import.meta.url),'utf8'),b);const oldFx=hash(String(a._readC15RetainedPredecessorFx734_));
 for(const row of manifest.declarations){assert.equal(a[row.name]?hash(String(a[row.name])):null,row.before);assert.equal(hash(String(b[row.name])),row.after);vm.runInContext(String(b[row.name]),a)}
 assert.equal(manifest.declarations.length,4);assert.equal(hash(String(a._readC15RetainedPredecessorFx734_)),oldFx);assert.equal(typeof a._c15CompileDateReadiness734_,'undefined');
});


import "./confirmed-c15-reviewed-source-poll734.test.mjs";
import "./confirmed-c15-recovery-window734.test.mjs";
test('C15 installed adapter shape admits explicitly reviewed early NAV source-only while old publication remains missed',()=>{
 const x=sourceFrontierFixture(true),expired={...x.expired,earliest:x.task(0,400,410).earliest,deadline:x.task(0,400,410).deadline},
  nav={...x.task(2,420,540),route:'C_MARKET_DATE',sourceKind:'NAV',sameDayNavPoll734:true,navCodes:['F00001','F00002'],fullRole:false,windowSha:hash('navw'),obligationSha:hash('navo')};
 x.at(399);assert.equal(x.seed(expired,nav,x.later),'INDEX_VERIFIED');x.at(421);
 assert.equal(x.recover(),'INDEX_VERIFIED');assert.equal(JSON.parse(x.s.raw).body.view.sourceWhileMissed,true);
 assert.equal(x.index.scheduled(x.event).outcome,'INDEX_VERIFIED');assert.equal(x.counters.lanes,1);
 const after=JSON.parse(x.s.raw).body.view;assert.equal(after.missedCount,1);assert.equal(after.oldestMissed[3],expired.date);
 assert.ok(x.proof().tasks.some(t=>t.jobSha===expired.jobSha&&t.state!=='READBACK_VERIFIED'));
});
test('C15 real adapter still refuses a verified-release-shaped source when actual route rejects',()=>{
 const x=sourceFrontierFixture(true),expired={...x.expired,earliest:x.task(0,400,410).earliest,deadline:x.task(0,400,410).deadline},
  nav={...x.task(2,420,540),route:'EARLY_NAV',sourceKind:'NAV',releaseSha:hash('release'),fullRole:false,windowSha:hash('navw'),obligationSha:hash('navo')};
 x.io.verifyRoute=()=>false;x.at(399);assert.equal(x.seed(expired,nav,x.later),'INDEX_VERIFIED');x.at(421);
 assert.equal(x.recover(),'INDEX_VERIFIED');assert.equal(x.index.scheduled(x.event).outcome,'ROUTE_HELD');assert.equal(x.counters.lanes,0);
});
test('C15 combined six-declaration candidate advances exactly from installed evidence-sweep baseline, no intermediate install',()=>{
 const manifest=JSON.parse(readFileSync(new URL('./confirmed-c15-source-redesign734.json',import.meta.url),'utf8')),a=vm.createContext({}),b=vm.createContext({});
 const base=['confirmed-input-manifest','confirmed-input-authority','confirmed-source-publication','confirmed-portable-backup','confirmed-c-process734-c15','confirmed-operating-entry','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner','confirmed-c15-dependency734','confirmed-c15-market-valuation734','confirmed-c15-predecessor-receipt734','confirmed-c15-evidence-sweep734'];
 for(const n of base)for(const g of [a,b])vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),g);
 for(const n of ['confirmed-c15-source-frontier734','confirmed-c15-reviewed-source-poll734'])vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),b);
 const fx=hash(String(a._readC15RetainedPredecessorFx734_)),source=hash(String(a._runIndependentScheduledSource734_));
 assert.equal(manifest.declarations.length,6);
 for(const row of manifest.declarations){assert.equal(a[row.name]?hash(String(a[row.name])):null,row.before,row.name);assert.equal(hash(String(b[row.name])),row.after,row.name);vm.runInContext(String(b[row.name]),a)}
 assert.equal(hash(String(a._readC15RetainedPredecessorFx734_)),fx);assert.equal(hash(String(a._runIndependentScheduledSource734_)),source);
 assert.equal(typeof a._c15CompileDateReadiness734_,'undefined');assert.equal(typeof a._c15ProposeExactRecoveryWindows734_,'undefined');
});

import './confirmed-c2-state-machine734.test.mjs';

import './confirmed-c2-persistence734.test.mjs';
import './confirmed-c2-raw-frontier734.test.mjs';

test('unified C15 renewal alone retains pointer, changed inputs require authenticated reconciliation before dispatch',()=>{
 const x=c15();x.seed(x.task(1,1140,1200));x.at(610);
 const raw=x.s.raw;x.s.controlSha=hash('renewed');
 assert.equal(x.run(),'IDLE');assert.equal(x.s.raw,raw);
 x.s.inputPins=hash('clock changed');
 assert.equal(x.run(),'RECONCILE_REQUIRED');
 x.m.restore=false;
 assert.throws(()=>x.index.scheduled(x.event),/C15_RECONCILE/);assert.equal(x.s.raw,raw);
 x.m.restore=true;
 assert.equal(x.index.scheduled(x.event).outcome,'IDLE');
 assert.notEqual(x.s.raw,raw);assert.equal(x.counters.lanes,0);
});
