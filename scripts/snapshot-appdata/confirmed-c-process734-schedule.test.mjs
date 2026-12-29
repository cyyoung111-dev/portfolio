import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const ctx=vm.createContext({get ScriptApp(){throw Error('LIVE SCRIPT');},get Drive(){throw Error('LIVE DRIVE');},get UrlFetchApp(){throw Error('LIVE URL');}});
for(const f of ['confirmed-input-manifest','trigger-binding','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-schedule'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),ctx);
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
