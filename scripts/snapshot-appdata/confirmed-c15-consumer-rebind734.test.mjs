import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const file=f=>readFileSync(new URL('./'+f,import.meta.url),'utf8');
const moduleText=file('confirmed-c15-consumer-rebind734.gs.txt');
function fixture(){
 const x=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports',
  'confirmed-source-publication','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner'])
  vm.runInContext(file(f+'.gs.txt'),x);
 vm.runInContext(moduleText,x);
 const h=o=>hash(x._confirmedInputCanonical_(o)),now=1800000000000,expiresAt=now+3600000;
 const id={epoch:'fixtureEpoch',projectId:'fixtureProject',cloudAppId:'fixtureCloud',packageSha:hash('fixture'),identity:'owner'};
 const clock=(handler,i)=>({handler,uid:'uid'+i,eventType:'CLOCK',source:''});
 const regular=[...vm.runInContext('CONFIRMED_REGULAR_SCHEDULES_',x),{handler:'runConfirmedPortableBackup2230'}].map((r,i)=>clock(r.handler,i));
 const triggers=rows=>Object.fromEntries(rows.map(({handler,...t})=>[handler,t]));
 const renewal={...id,uid:'uid8'},dispatcher=clock('runConfirmedC15Dispatcher734',9);
 const b={cfg:{...id,triggers:triggers(regular)},original:[...regular,clock('ownerRefreshSingleWriterClock734',8)],renewal,dispatcher};
 const plan=x._confirmedC15Plan734_(b.cfg,b.original,renewal,dispatcher,hash);
 const cfg={...id,triggers:triggers([regular[7],dispatcher])},physical=structuredClone(plan.target).sort((a,b)=>a.uid.localeCompare(b.uid));
 const root='confirmed_install_fixtureEpoch_',props=new Map(),files=new Map(),live={pending:false,head:{revision:40},source:{sourceGeneration:16}};
 const read=k=>JSON.parse(props.get(root+k)??null),set=(k,o)=>props.set(root+k,JSON.stringify(o));
 const env={get:k=>props.get(k)??null,hash,now:()=>now,set:(k,v)=>props.set(k,v),remove:k=>props.delete(k),
  find:name=>files.has(name)?[files.get(name)]:[],create(name,text){const r={name,text,id:hash(name)};files.set(name,r);return r;},
  readAppData:r=>files.get(r.name),projectId:()=>cfg.projectId,withUserLock:f=>f()};
 const put=(k,o)=>x._issueJointCashRecord734_(env,cfg,k,o),get=r=>JSON.parse(files.get(r.name).text);
 const input={lock:f=>f(),getPending:()=>null,getHead:()=>live.head};
 const auth={inspect:()=>live,inspectRollback:()=>({pending:false,routeChanged:false,current:{...live,snapshotDigest:hash('s'),journalSha:hash('j')}})};
 const active={sha:hash('active')},policyRef={sha:hash('policy')},old=hash('old'),next=hash('new');
 const common={expiresAt,ownerReviewed:true,targetSha:plan.targetSha};
 const stamp={ownerApproved:true,approvedAt:now-5000,approvalReceipt:'issue734-comment-123',consumerSha:old,expiresAt};
 const activation=put('rolling-domestic-activation-734',{...stamp,nextPlanRef:active});
 const registryRef=put('c15-registry-734',b),windows=[{deadline:now-100},{deadline:now+10000}];
 const workRef=put('c15-work-734',{...common,source:live.source,policySha:policyRef.sha,
  tasks:windows.map(w=>({...w,windowSha:h(w),expiresAt,runDay:'2026-12-30'}))});
 const restoreRef=put('c15-restore-734',{...common,source:live.source,head:live.head,seed:{},snapshotDigest:hash('s'),
  journalSha:hash('j'),backupReadback:true,restoreReadOnly:true,rawVerified:true});
 const approvalRef=put('c15-approval-734',{...common,...stamp,workRef,registryRef,restoreRef,windows,activation,active,
  policyRef,policySha:policyRef.sha,baselineSha:plan.baselineSha,triggerUid:dispatcher.uid,lanes:plan.lanes,
  verified:Object.fromEntries(plan.dependencies.map(k=>[k,true])),scope:'C15_EXACT_SCHEDULE_734',
  mode:'CONFIRMED',revision:3,projectionApproved:true,notBefore:now-5000});
 const bind={...common,c15ApprovalSha:approvalRef.sha};
 const scheduleApprovalRef=put('schedule-approval',{...bind,plan:[{handler:dispatcher.handler,everyMinutes:15},plan.backup],
  fenceReceiptSha:hash('f'),approved:true,backupEnabled:true});
 const readinessRef=put('readiness',{...bind,logicalLanes:plan.lanes});
 const control=put('control',{...bind,mode:'CONFIRMED',c15TargetSha:plan.targetSha,c15RegistrySha:registryRef.sha,
  c15ExpiresAt:expiresAt,exclusionReceiptSha:hash('e'),scheduleApprovalRef,readinessRef});
 const hold=put('c15-plan-expiry-hold-734',{...stamp,...common,approvalRef,workRef,planRef:active,activationRef:activation,
  policyRef,reviewedAt:now-5000,holdAt:expiresAt,scope:'C15_EXISTING_APPROVAL_EXPIRY_HOLD_734',
  providerCollectionAuthorized:false,afterExpiry:'HOLD_NO_PROVIDER_OR_WRITER'});
 props.set('confirmed_install_config_v1',JSON.stringify(cfg));
 for(const [k,val] of Object.entries({market_source_plan_ref:active,rolling_domestic_staged_plan_ref:active,
  ['rolling_domestic_activation_'+active.sha]:activation,c15_registry_ref:registryRef,c15_work_ref:workRef,
  c15_owner_approval_ref:approvalRef,c15_expiry_hold_ref:hold,c15_expiry_hold_at:expiresAt,c15_expiry_hold_approval_sha:approvalRef.sha,
  control_ref:control,renew_uid_734:renewal,c15_change_epoch:'uuid',c15_clock_ack:{past:1},
  c15_projection_v1:{headSha:h(live.head),sourceGeneration:16,sourceSha:h(live.source),registryDigest:h(cfg.triggers),
   changeVersion:3,targetSha:plan.targetSha,baselineSha:plan.baselineSha,consumerSha:old,expiresAt,inventory:plan.target,approvalSha:approvalRef.sha}}))set(k,val);
 props.set(root+'c15_change_epoch','raw-uuid');
 Object.assign(x,{_snapshotGasOwnerTriggerInventory_:()=>physical,_rollingPublicationConsumerSha734_:()=>old,
  _makeConfirmedInstalledOwnerPorts_:()=>({ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({
   ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true,exclusionReceiptSha:hash('e'),fenceReceiptSha:hash('f')})}}),
  _readActiveRollingDomesticPlan734_:(e,cfg,sha)=>{
   const r=JSON.parse(e.get(root+'rolling_domestic_activation_'+active.sha));
   return {eligible:get(r).consumerSha===sha,planRef:active,activationRef:r,policyRef,expiresAt};
  }});
 const invoke=(phase,grant,idle)=>x._confirmedC15Rebind734_(env,cfg,input,auth,phase,grant,idle,hash('op'));
 const proposal=invoke('PREVIEW'),grant=put('c15-consumer-rebind-734',{...proposal,scope:'C15_CONSUMER_ONLY_734',
  consumerSha:next,approvedAt:now,expiresAt:now+100000,ownerApproved:true,approvalReceipt:'issue734-comment-456'});
 const call=(phase,opts={})=>invoke(phase,grant,put('c15-owner-idle-734',{ownerReviewed:true,phase,grantRef:grant,
  activeExecutions:0,observedAt:now,safeUntil:now+10000,inventorySha:h(physical),intentRef:read('c15_consumer_rebind_734'),...opts}));
 return {call,x,read,set,get,env,live,physical,input,old,next,control,workRef,windows,expiresAt,now,root};
}
test('C15 실제 owner/renewal/hold 검증과 기존 완료 창 보존',()=>{
 const f=fixture();assert.equal(f.call('FENCE').outcome,'FENCED');assert.equal(f.read('control_ref'),null);
 assert.throws(()=>f.call('OPEN'),/GRANT/);
 f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(f.call('OPEN').outcome,'C15_REBOUND_READBACK');
 const a=f.get(f.read('c15_owner_approval_ref'));
 assert.deepEqual(a.windows,f.windows);assert.equal(a.expiresAt,f.expiresAt);assert.equal(a.consumerSha,f.next);
 assert.deepEqual(a.workRef,structuredClone(f.workRef));assert.equal(f.read('c15_clock_ack').past,1);
 assert.equal(f.call('OPEN').outcome,'ALREADY_OPEN');
});
for(const [name,mutate] of Object.entries({pending:f=>f.live.pending=true,uid:f=>f.physical.pop(),
 successor:f=>f.set('c15_successor_ref',{}),dirty:f=>f.set('c15_due_v1',{body:{state:'DIRTY'}}),
 source:f=>f.live.source.sourceGeneration++,lock:f=>f.input.lock=()=>{throw Error('BUSY');},
 expiry:f=>f.env.now=()=>f.now+100000,code:f=>f.x._rollingPublicationConsumerSha734_=()=>f.next,
 drift:f=>f.input.getPending=()=>({}),backup:f=>f.set('backup_clock_window_v1',{})})){
 test('기존 제어 보존 '+name,()=>{const f=fixture();mutate(f);assert.throws(()=>f.call('FENCE'));assert.deepEqual(f.read('control_ref'),structuredClone(f.control));});
}
test('물리 실행 중 승인 거절',()=>{const f=fixture();assert.throws(()=>f.call('FENCE',{activeExecutions:1}),/DRIFT/);});
for(const phase of ['OPEN','ROLLBACK'])test('부분 저장 응답 유실 '+phase,()=>{
 const f=fixture();f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 const set=f.env.set;f.env.set=(k,v)=>{set(k,v);if(k.endsWith('c15_owner_approval_ref'))throw Error('ACK');};
 assert.throws(()=>f.call('OPEN'),/ACK/);assert.equal(f.read('control_ref'),null);f.env.set=set;
 if(phase==='ROLLBACK')f.x._rollingPublicationConsumerSha734_=()=>f.old;
 assert.match(f.call(phase).outcome,/READBACK/);
 assert.equal(f.get(f.read('c15_owner_approval_ref')).consumerSha,phase==='OPEN'?f.next:f.old);
});
test('혼합 설치 원문 차단 및 신규 11 선언 지문 검사',()=>{
 const f=fixture(),x=f.x;
 Object.assign(x,{_ownerControlRecordGasEnv1680_:()=>f.env,_confirmedInputGasPort_:()=>f.input,_makeConfirmedInputAuthority_:()=>({})});
 assert.throws(()=>x._ownerRebindC15ConsumerGas734_('OPEN'),/REBIND_CODE/);
 const rows=JSON.parse(file('confirmed-c15-rebind734.json')).core;
 assert.equal(rows.length,11);
 const ctx=vm.createContext({});
 for(const src of new Set(rows.map(r=>r[0])))vm.runInContext(file(src),ctx);
 for(const [,name,prior,sha] of rows){
  assert.equal(hash(String(ctx[name]).replace(/\r\n/g,'\n')),sha);
  assert.ok(moduleText.includes(name)&&moduleText.includes(JSON.stringify(prior)+',"'+sha+'"'));
 }
});
test('최종 제어 응답 유실 후 readback만 허용',()=>{
 const f=fixture();f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 const set=f.env.set;f.env.set=(k,v)=>{set(k,v);if(k.endsWith('control_ref'))throw Error('ACK');};
 assert.throws(()=>f.call('OPEN'),/ACK/);
 f.env.set=()=>assert.fail('second write');assert.equal(f.call('OPEN').outcome,'ALREADY_OPEN');
 f.x._rollingPublicationConsumerSha734_=()=>f.old;assert.throws(()=>f.call('ROLLBACK'),/REBIND_OPEN/);
});
for(const [name,key] of [['별도 NAV 승인','rolling_nav_inbox_observation_ref'],['승계 intent','c15_successor_intent']])
 test(name+' 보존',()=>{const f=fixture();f.set(key,{sha:hash(key)});assert.throws(()=>f.call('FENCE'));});
test('외부 포인터 변경 시 제어 닫힘 유지',()=>{
 const f=fixture();f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 f.set('c15_owner_approval_ref',{sha:hash('unrelated')});
 assert.throws(()=>f.call('OPEN'),/FOREIGN/);assert.equal(f.read('control_ref'),null);
});
