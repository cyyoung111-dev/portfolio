import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const file=f=>readFileSync(new URL('./'+f,import.meta.url),'utf8');
const moduleText=file('confirmed-c15-consumer-rebind734.gs.txt');
const repeatModule=file('confirmed-c15-repeat-rebind734.gs.txt');
function fixture(review=null,priorClockRaw=null,mode='normal',alter=()=>{}){
 const x=vm.createContext({});
 for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports',
  'confirmed-source-publication','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner'])
  vm.runInContext(file(f+'.gs.txt'),x);
 vm.runInContext(alter.repeat?repeatModule:moduleText,x);
 const h=o=>hash(x._confirmedInputCanonical_(o)),now=review?Date.parse(alter.legacy?"2026-12-30T17:25:00+09:00":"2026-12-30T10:40:22+09:00"):1800000000000,expiresAt=now+3600000;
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
 let snapshot,prior;
 if(mode==='audit'||mode==='storage'){
  live.source.manifestSha=hash('source16');
  live.head.input={seq:16};live.head.snapshot={seq:25};
  snapshot={generation:25,source:structuredClone(live.source),rows:[],journal:Array.from({length:24},()=>({dates:['2026-12-28']})),digest:hash('[]')};
  prior={generation:16,inputs:{closingPrices:{marketDates:{KRX:'2026-12-28'},data:[]}}};
  auth.io={lock:input.lock,readState:()=>snapshot,readCommittedInputs:()=>prior};
 }
 const active={sha:hash('active')},policyRef={sha:hash('policy')},old=hash('old'),next=hash('new');
 const common={expiresAt,ownerReviewed:true,targetSha:plan.targetSha};
 const stamp={ownerApproved:true,approvedAt:now-5000,approvalReceipt:'issue734-comment-123',consumerSha:old,expiresAt};
 const activation=put('rolling-domestic-activation-734',{...stamp,nextPlanRef:active});
 const registryRef=put('c15-registry-734',b),windows=[{deadline:now-100},{deadline:now+10000}];
 if(alter.cleanStage)windows[1].deadline=now+1800000;
 if(review)windows[0]={...windows[0],route:'C_MARKET_DATE',jobSha:hash('prior-job'),date:'2026-12-29',lane:plan.lanes[1],planSha:active.sha};
 if(review)windows[1]={deadline:now+1800000,earliest:now-600000,expiresAt,runDay:'2026-12-30',date:'2026-12-29',
  jobSha:hash('job'),lane:'runPendingTradeSnapshotRebuild',operation:'C_JOINT_DATE',obligationSha:hash('duty'),fullRole:false,authorized:true,costMs:1000,state:'DUE',route:'C_JOINT_DATE',planSha:active.sha};
 if(mode==='audit'&&(alter.display||alter.expired))windows.push({...windows[1],date:'2026-12-30',route:'C_DISPLAY',operation:'C_DISPLAY',
  obligationSha:hash('display-duty'),jobSha:hash('display'),earliest:now-5000});
 if(alter.legacy){
  const t=windows[1];Object.assign(t,{route:'C_EVALUATE_DATE',operation:'C_EVALUATE_DATE',earliest:Date.parse('2026-12-30T08:45:00+09:00')});
  windows.splice(1,0,...Array.from({length:6},(_,i)=>({...t,jobSha:hash('prior'+i),deadline:now-1000,earliest:now-600000,obligationSha:hash('prior-duty'+i)})));
 }
 if(alter.expired)Object.assign(windows[2],{operation:'C_NH_SESSION',route:'C_NH_SESSION',earliest:now-3600000,deadline:now+600000});
 const workRef=put('c15-work-734',{...common,auditAt:expiresAt,revision:1,source:live.source,policySha:policyRef.sha,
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
 const j={kind:'NAV',code:'F00002',from:'2026-12-29',to:'2026-12-29',runDate:'2026-12-30',
  handler:'runPortfolioMorningKrxBackfill0845',runDayStatus:'OPEN',closed:[],navCalendarEvidenceSha:hash('calendar'),navObservationThrough:'2026-12-31'};
 if(priorClockRaw===true){const q={workSha:workRef.sha,positions:[0],lastClaim:hash('prior'),cooldowns:[[1,now-400000]]};priorClockRaw=x._confirmedInputCanonical_({...q,sha:h(q)});}
 if(review){
  const nav={...stamp,notBefore:stamp.approvedAt,scope:'EXACT_NAV_INBOX_OBSERVATION_ONLY_734',
   planRef:active,policyRef,activationRef:activation,entries:[{code:j.code,targetDate:j.to,source:'KOFIA_OFFICIAL_DISPLAY',
    routes:['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900'],providerOpenDates:['2026-12-30','2026-12-31'],
    navCalendarEvidenceSha:j.navCalendarEvidenceSha,providerCalendarEvidenceSha:hash('provider')}]};
  const t=windows[alter.legacy?7:1],job=h([t.date,t.lane,t.planSha,t.jobSha,h(live.source)]);
  const body={version:1,state:'DIRTY',generation:3,runId:hash('scheduled'),claimedAt:alter.legacy?1798608007194:now-300000,expiresAt,job,
   pointerSha:hash('pre-dispatch'),view:{revision:1,next:[t.earliest,t.deadline,plan.lanes.indexOf(t.lane),t.date,job],sourceSha:h(live.source),policySha:policyRef.sha}};
  const ack={workSha:workRef.sha,positions:[0],lastClaim:hash('prior'),cooldowns:[[1,now+600000]],
   deferred:{position:1,claimSha:h(body),headSha:h(live.head),sourceSha:h(live.source),sourceGeneration:16}};
  set('renew_receipt_734',{triggerVerified:true,operatingSchedules:2,mode:'CONFIRMED',outcome:'RENEWED',
   controlSha:control.sha,sourceGeneration:16,expiresAt});
  review({nav,body,ack,set,live,j});
  set('rolling_nav_inbox_observation_ref',put('rolling-nav-inbox-observation-734',nav));
  const prior={workSha:workRef.sha,positions:[0],lastClaim:hash('prior')};
  const pins=['rolling_nav_inbox_observation_ref','c15_work_ref','c15_change_epoch','c15_registry_ref','c15_guard_ref'].map(k=>env.get(root+k));
  if(mode==='audit'||mode==='storage'){
   delete ack.deferred;delete ack.cooldowns;
   if(alter.expired){
    ack.deferred={position:2,claimSha:hash('NH'),sourceGeneration:16,sourceSha:h(live.source),headSha:h(live.head)};
    ack.cooldowns=[[2,now-1200000]];
   }
   if(alter.legacy){
    ack.positions=[0,1,2,3,4,5];ack.deferred={position:6,claimSha:hash('old-joint'),headSha:h(live.head),sourceSha:h(live.source),sourceGeneration:16};
    ack.cooldowns=[[7,1798607151043]];
   }
   priorClockRaw=JSON.stringify({...ack,sha:h(ack)});
  }
  if(body.pointerSha===hash('pre-dispatch'))body.pointerSha=h([plan.targetSha,live.head,h(live.source),active,activation,approvalRef,old,plan.targetSha,3,
   h([...pins,priorClockRaw??x._confirmedInputCanonical_({...prior,sha:h(prior)})])]);
  if(ack.deferred&&!ack.skipBinding&&!alter.expired&&!alter.legacy)ack.deferred.claimSha=h(body);
  set('c15_due_v1',{body,sha:h(body)});set('c15_clock_ack',{...ack,sha:h(ack)});
 }
 if(alter.cleanStage){
  const body={version:1,state:'CLEAN',generation:4};set('c15_due_v1',{body,sha:h(body)});
  set('renew_receipt_734',{triggerVerified:true,operatingSchedules:2,mode:'CONFIRMED',outcome:'RENEWED',controlSha:control.sha,sourceGeneration:16,expiresAt});
 }
 Object.assign(x,{_snapshotGasOwnerTriggerInventory_:()=>physical,_rollingPublicationConsumerSha734_:()=>old,
  _makeConfirmedInstalledOwnerPorts_:()=>({ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({
   ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true,exclusionReceiptSha:hash('e'),fenceReceiptSha:hash('f')})}}),
  _readActiveRollingDomesticPlan734_:(e,cfg,sha)=>{
   const r=JSON.parse(e.get(root+'rolling_domestic_activation_'+active.sha));
   return {outcome:"ACTIVE_PLAN_VERIFIED",plan:{notBefore:now-600000,rollingApproval:{},jobs:[j]},eligible:get(r).consumerSha===sha,planRef:active,activationRef:r,policyRef,expiresAt};
  }});
 let proof=null,clockFence=alter.clockMode?hash('exact-installed-clock-guards'):null;
 const invoke=(phase,grant,idle)=>x._confirmedC15Rebind734_(env,cfg,input,auth,phase,grant,idle,hash('op'),priorClockRaw,proof,clockFence);
 if(mode==='inspect')return invoke('INSPECT');
 if(mode==='audit'||mode==='storage'){
  alter({live,snapshot,prior,set,read,auth,input,h,x,cfg});
  proof=alter.legacy?'LEGACY_PREENTRY_20261230':'SAVED_RESULT';
  if(mode==='storage')return invoke('INSPECT');
 }
 const proposal=invoke('PREVIEW'),grant=put('c15-consumer-rebind-734',{...proposal,retainExpiredObservationOnly:mode==='retain'||!!alter.expired,scope:'C15_CONSUMER_ONLY_734',
  consumerSha:next,approvedAt:now,expiresAt:now+(alter.longClock?600000:100000),ownerApproved:true,approvalReceipt:'issue734-comment-456',clockHoldApproved:!!alter.clockMode,...(alter.cleanStage?{cleanStageApproved:true}:{})});
 const call=(phase,opts={})=>invoke(phase,grant,put('c15-owner-idle-734',{ownerReviewed:true,phase,grantRef:grant,
  activeExecutions:0,remainingMs:{stage:1000,fence:500,editReadback:2000,open:500,rollback:2000,margin:1000},observedAt:now,safeUntil:now+10000,inventorySha:h(physical),intentRef:read('c15_consumer_rebind_734'),...opts}));
 return {call,invoke,grant,changeClockFence:v=>clockFence=v,x,read,set,get,env,put,cfg,plan,auth,dispatcher,active,policyRef,j,live,physical,input,old,next,control,workRef,windows,expiresAt,now,root};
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
 const phase=JSON.parse(file('confirmed-c15-phase-budget734.json'));
 assert.equal(rows.length,11);
 const ctx=vm.createContext({});
 for(const src of new Set(rows.map(r=>r[0])))vm.runInContext(file(src),ctx);
 for(const [,name,prior,sha] of rows){
  const delta=phase.find(r=>r[1]===name);if(delta)assert.equal(delta[2],sha);
  assert.equal(hash(String(ctx[name]).replace(/\r\n/g,'\n')),delta?.[3]||sha);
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
const navKey='rolling_nav_inbox_observation_ref',dueKey='c15_due_v1',ackKey='c15_clock_ack';
test('승계 경계 · 두 경로의 관측 범위와 DIRTY 및 ACK 불변',()=>{
 const f=fixture(()=>{}),ref=f.read(navKey),prior=f.get(ref),due=f.read(dueKey),ack=f.read(ackKey);
 f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(f.call('OPEN').outcome,'C15_REBOUND_READBACK');
 const n=f.get(f.read(navKey));
 assert.deepEqual(n.entries,prior.entries);assert.equal(n.expiresAt,prior.expiresAt);assert.deepEqual(n.previousObservationRef,ref);
 assert.equal(n.consumerSha,f.next);assert.deepEqual(n.activationRef,f.get(f.read('c15_owner_approval_ref')).activation);
 assert.deepEqual(f.read(dueKey),due);assert.deepEqual(f.read(ackKey),ack);
});
for(const [label,mutate] of Object.entries({
 '일자 불일치':({nav})=>nav.entries[0].targetDate='2026-12-28',
 '공급자 휴일':({nav})=>nav.entries[0].providerOpenDates=['2026-12-27'],
 '기간 만료':({nav})=>nav.expiresAt=nav.notBefore,
 '이전 activation':({nav})=>nav.activationRef={sha:hash('other')},
 '경로 확대':({nav})=>nav.entries[0].routes.push('writer'),
 'claim 증거 부재':({ack})=>delete ack.deferred,
 'ACK 위치 중복':({ack})=>ack.positions.push(1),
 '다른 claim':({ack})=>{ack.skipBinding=true;ack.deferred.claimSha=hash('other');},
 '실행 전후 지문 불일치':({body})=>body.pointerSha=hash('changed-head'),
 '세대 변경':({ack})=>ack.deferred.sourceGeneration--,
 'HEAD 변경':({ack})=>ack.deferred.headSha=hash('other'),
 '다른 날짜':({body})=>body.view.next[3]='2026-12-28',
 '실행 시각 이상':({body})=>body.claimedAt=body.expiresAt,
 '갱신 영수증 누락':({set})=>set('renew_receipt_734',null),
 '공동발행 기록 존재':({set})=>set('joint_market734_2026-12-29',{state:'PREPARED'}),
 '미결':({live})=>live.pending=true
}))test('승계 경계 · '+label,()=>assert.throws(()=>fixture(mutate),/REBIND_|EARLY_NAV_INBOX734_/));
test('승계 경계 · 부분 반영 후 기존 관측 승인과 ACK 원복',()=>{
 const f=fixture(()=>{}),old=f.read(navKey),ack=f.read(ackKey);
 f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 const set=f.env.set;f.env.set=(k,v)=>{set(k,v);if(k.endsWith(navKey))throw Error('LOST');};
 assert.throws(()=>f.call('OPEN'),/LOST/);assert.equal(f.read('control_ref'),null);
 f.env.set=set;f.x._rollingPublicationConsumerSha734_=()=>f.old;
 assert.equal(f.call('ROLLBACK').outcome,'C15_ROLLBACK_READBACK');assert.deepEqual(f.read(navKey),old);
 assert.deepEqual(f.read(ackKey),ack);assert.equal(f.read(dueKey).body.state,'DIRTY');
});
test('승계 경계 · 중간 저널 발생 시 개방 차단',()=>{
 const f=fixture(()=>{});f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 f.set('joint_market734_2026-12-29',{state:'PENDING'});
 assert.throws(()=>f.call('OPEN'),/GRANT|JOINT/);assert.equal(f.read('control_ref'),null);
});
test('승계 경계 · 이전 cooldown 보관본과 기존 작업창의 다음 재개 시각',()=>{
 const f=fixture(()=>{},true);f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 f.call('OPEN');
 const ack=f.read(ackKey),w=f.get(f.workRef),t=w.tasks[1],due=f.read(dueKey).body;
 const a=f.get(f.read('c15_owner_approval_ref'));
 const view=f.x._confirmedC15Index734_({lanes:a.lanes},{complete:true,uncertain:false,auditAt:w.expiresAt,
  revision:w.revision,shardsSha:hash('fixture'),sourceSha:due.view.sourceSha,policySha:w.policySha,
  tasks:[{...t,c15RetryAt:ack.cooldowns[0][1]}]},f.now,hash);
 assert.equal(view.next[0],f.now+600000);assert.equal(view.next[1],t.deadline);assert.equal(view.next[4],due.job);
});

function historical({nav,j}){
 const end=Date.parse('2026-12-30T00:00:00+09:00');
 nav.approvedAt=nav.notBefore=end-7200000;nav.expiresAt=end;
 j.from=j.to=nav.entries[0].targetDate='2026-12-28';j.runDate='2026-12-29';
 nav.entries[0].providerOpenDates=['2026-12-29'];
}
test('수명 분리 · 만료 관측과 과거 maintenance 보류의 독립 판정',()=>{
 const r=fixture(o=>{historical(o);o.ack.skipBinding=true;o.ack.deferred.position=13;},null,'inspect');
 assert.equal(r.nav,'EXPIRED_HISTORY');assert.equal(r.matchingDeferred,false);assert.equal(r.matchingPosition,false);
 assert.equal(r.journal,'ABSENT');assert.equal(r.eligible,false);assert.match(r.execution,/JOINT_CLAIM/);
 assert.equal(r.navPins.some(x=>x.resultPin||x.replayPin),false);
});
test('수명 분리 · 만료 승인 재사용 금지 및 원래 포인터 유지',()=>{
 const f=fixture(historical,null,'retain'),ref=f.read(navKey),old=f.get(ref);
 f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 f.call('OPEN');
 assert.deepEqual(f.read(navKey),ref);assert.deepEqual(f.get(ref),old);
 const a=f.get(f.read('c15_owner_approval_ref'));
 assert.deepEqual(a.retiredObservationRef,ref);assert.notEqual(a.activation.sha,old.activationRef.sha);
 const {x,env,cfg,active,j}=f,h=v=>hash(x._confirmedInputCanonical_(v));
 const grant={eligible:true,planRef:active,expiresAt:f.expiresAt,plan:{notBefore:f.now-10000,rollingApproval:{},jobs:[j]}};
 const release={ownerReviewed:true,official:true,provider:'KOFIA_OFFICIAL_DISPLAY',date:j.to,jobSha:hash('nav'),
  planSha:active.sha,code:j.code,rawSha:hash('raw'),observedAt:f.now};
 const releaseRef=f.put('c15-release-734',release);
 const win={provider:release.provider,code:j.code,releaseRef,jobSha:release.jobSha,planSha:active.sha,date:j.to,
  runDay:'2026-12-30',lane:j.handler,route:'EARLY_NAV',earliest:f.now-1,deadline:f.now+10000,expiresAt:f.expiresAt,costMs:1000};
 const route=()=>x._confirmedC15Route734_(env,cfg,{...win,windowSha:h(win),releaseSha:releaseRef.sha},grant,{...a,windows:[win]});
 assert.equal(route(),null);
 Object.assign(j,{providerOpenDates:['2026-12-30'],earlyInboxRoutes:['runPendingTradeSnapshotRebuild'],navRetryOnHourly:true});
 assert.equal(route()?.mode,'REVIEWED_INBOX_ONLY');
 f.set(navKey,{...ref,sha:hash('other')});assert.throws(route,/REFERENCE/);
});
test('수명 분리 · 만료 보존 별도 동의 없으면 제어 보존',()=>{
 const f=fixture(historical);assert.throws(()=>f.call('FENCE'),/NAV_RETIREMENT/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('수명 분리 · 과거 승인 자체가 깨졌으면 만료만으로 우회 금지',()=>{
 const r=fixture(o=>{historical(o);o.nav.entries[0].source='UNKNOWN';},null,'inspect');
 assert.match(r.nav,/ENTRY/);assert.equal(r.execution,'VERIFIED_RETURN');
});
test('수명 분리 · 아직 유효하면 기존 관측만 재결속',()=>{
 const f=fixture(()=>{}),old=f.read(navKey);
 f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;f.call('OPEN');
 assert.equal(f.get(f.read('c15_owner_approval_ref')).retiredObservationRef,null);
 assert.equal(f.get(f.read(navKey)).previousObservationRef.sha,old.sha);
});
for(const [label,opts] of [['실측 누락',{remainingMs:null}],['잔여 시간 부족',{safeUntil:Date.parse('2026-12-30T10:40:25+09:00')}],
 ['15분 grant를 물리 시간으로 대체',{safeUntil:Date.parse('2026-12-30T10:55:22+09:00')}]]){
 test('수명 분리 · '+label,()=>{
  const f=fixture(historical,null,'retain');
  assert.throws(()=>f.call('FENCE',opts),/WINDOW/);assert.equal(f.read('control_ref').sha,f.control.sha);
 });
}
test('수명 분리 · 별도 원천 저널 진행 중',()=>{
 const r=fixture(o=>{historical(o);o.set('rolling734_2026-12-29_runDailyPortfolioClose1900',{state:'STARTED'});},null,'inspect');
 assert.match(r.execution,/SIDE_EFFECT/);
});
test('수명 분리 · 부분 반영 뒤 이전 승인과 원문으로 복귀',()=>{
 const f=fixture(historical,null,'retain'),ref=f.read(navKey);
 f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 const set=f.env.set;f.env.set=(k,v)=>{set(k,v);if(k.endsWith('c15_owner_approval_ref'))throw Error('ACK');};
 assert.throws(()=>f.call('OPEN'),/ACK/);f.env.set=set;
 f.x._rollingPublicationConsumerSha734_=()=>f.old;f.call('ROLLBACK');
 assert.deepEqual(f.read(navKey),ref);assert.equal(f.read('control_ref').sha,f.control.sha);
});

function reviewedClaim(alter){
 return fixture(()=>{},null,'audit',alter);
}
function scheduledAudit(f,intervene=()=>{},outcome='JOINT_CASH_WAIT_PREVIOUS_IMPACT'){
 const {x,env,cfg,read,set,plan,dispatcher,live,root}=f;
 const staged=f.call('STAGE');
 assert.equal(staged.outcome,'STAGED_NOT_FENCED');assert.equal(read('control_ref').sha,f.control.sha);
 f.call('FENCE',{intentRef:staged.intent});x._rollingPublicationConsumerSha734_=()=>f.next;
 f.call('OPEN');
 const calls=[],ports={...x._makeConfirmedInstalledOwnerPorts_(),operatingIo:{scheduledBackupHoldReason:()=>null}};
 const readOwner=x._confirmedC15OwnerState734_;
 Object.assign(x,{
  _confirmedInputGasPort_:()=>f.input,_makeConfirmedInputAuthority_:()=>f.auth,
  _confirmedC15Historical734_:()=>({lookup:()=>null,stable:()=>true}),
  _confirmedC15VerifiedTask734_:()=>null,
  _confirmExistingSnapshotTrigger_:(c,e,name)=>({handler:name,triggerUid:e.triggerUid,runId:hash('natural'+calls.length)}),
  _dispatchConfirmedC15Owner734_:(c,e,r,route,claim,live,budget,enter)=>{
   const result=typeof outcome==='function'?outcome():outcome;if(result==='PREENTRY')return {outcome:'C15_PREENTRY_HELD'};
   if(enter&&!enter())return {outcome:'C15_PREENTRY_HELD'};calls.push(route.mode);return {outcome:result};},
  _confirmedC15GasPorts734_:(c,p,io)=>({...io,now:env.now,bytes:s=>s.length,listOwnerTriggers:()=>f.physical,
   readRegistry:()=>cfg.triggers,tryLock(fn){intervene(f);return fn();},set:env.set,
   batch(k){
    const a=f.get(read('c15_owner_approval_ref'));
    return {head:live.head,sourceSha:hash(x._confirmedInputCanonical_(live.source)),pending:live.pending,
     maintenance:{C_DISPLAY:env.get(root+"c15_maintenance_C_DISPLAY")},raw:env.get(k),controlSha:read('control_ref').sha,renewalVerified:true,active:a.active,activation:a.activation,
     approval:read('c15_owner_approval_ref'),registrySha:a.targetSha,consumerSha:a.consumerSha,expiresAt:a.expiresAt,
     changeVersion:a.revision,inputPins:hash(env.get(root+ackKey))};
   }})
 });
 return {calls,wake:()=>x._runConfirmedC15Owner734_({triggerUid:dispatcher.uid},cfg,plan,env,ports)};
}
test('저장판정 · 동일 원천 미저장만 동일 회차 재검증, 원래 청구와 ACK 보존',()=>{
 const f=reviewedClaim(),claim=f.read(dueKey),clock=f.read(ackKey),natural=scheduledAudit(f);
 natural.wake();natural.wake();assert.deepEqual(natural.calls,['C_JOINT_DATE']);
 const cert=f.get(f.read('c15_owner_approval_ref')).jointRecovery;
 assert.deepEqual(cert.claim,claim.body);assert.deepEqual(cert.clock,clock);
 assert.equal(cert.result,'UNSAVED');assert.match(cert.eventId,/^job-/);
 assert.equal(f.read(ackKey).deferred.returnedBeforeJournal,'JOINT_CASH_WAIT_PREVIOUS_IMPACT');
});
for(const [name,mutate] of Object.entries({
 '저널 존재':({set})=>set('joint_market734_2026-12-29',{state:'STARTED'}),
 '미결':({input})=>input.getPending=()=>({}),
 '원천 세대 변경':({live})=>live.source.sourceGeneration++,
 '현재 입력 변경':({prior})=>prior.inputs.closingPrices.marketDates.KRX='2026-12-29',
 '동일일 행만 있음':({snapshot})=>snapshot.rows.push(['2026-12-29']),
 '독립 저장':({snapshot})=>snapshot.journal[23].dates=['2026-12-29'],
 '스냅샷 세대 변경':({snapshot})=>snapshot.generation++,
 '보관 동의':({set})=>set('archive_day_2026-12-29_consent',{}),
 '보관 발행':({set})=>set('archive_day_2026-12-29_publish',{}),
 '보관 저장':({set})=>set('archive_day_2026-12-29_save',{}),
 '다른 스냅샷':({snapshot})=>snapshot.source.sourceGeneration--,
 '잠금 경합':({auth})=>auth.io.lock=()=>{throw Error('BUSY')}
}))test('저장판정 · '+name,()=>assert.throws(()=>reviewedClaim(mutate),/REBIND_|C15_|BUSY/));
test('저장판정 · 자연 재조정 CAS 직전 신규 저널 차단',()=>{
 const f=reviewedClaim(),old=f.read(dueKey),natural=scheduledAudit(f,()=>f.set('joint_market734_2026-12-29',{state:'STARTED'}));
 assert.equal(natural.wake().outcome,'CAS_HELD');assert.deepEqual(f.read(dueKey),old);assert.deepEqual(natural.calls,[]);
});
test('저장판정 · 다음 실행 불명확 반환은 DIRTY 유지',()=>{
 const f=reviewedClaim(),natural=scheduledAudit(f,()=>{},'UNKNOWN');
 natural.wake();natural.wake();assert.equal(f.read(dueKey).body.state,'DIRTY');
 assert.equal(f.read(ackKey).deferred,undefined);assert.equal(natural.calls.length,1);
});
test('저장판정 · 확인되지 않은 STAGE와 FENCE 사이 원천 변경',()=>{
 const f=reviewedClaim();
 const prepared=f.call('STAGE');
 f.set('joint_auto_kmb_2026-12-29',{changed:true});
 assert.throws(()=>f.call('FENCE',{intentRef:prepared.intent}),/REBIND_/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('저장판정 · 첫 정규 재조정 이전 실제 저널 생성',()=>{
 const f=reviewedClaim(),n=scheduledAudit(f),old=f.read(dueKey);
 f.set('joint_market734_2026-12-29',{state:'STARTED'});
 assert.throws(()=>n.wake(),/RESULT_DRIFT/);
 assert.deepEqual(f.read(dueKey),old);assert.equal(n.calls.length,0);
});
test('저장판정 · 기존 공동발행 코어의 선행 저널과 평가 응답 유실 후 독립 재조회',()=>{
 const f=reviewedClaim(),date='2026-12-29',publicationSha=hash('publication');
 const expectedSource={manifestSha:hash('start'),sourceGeneration:16},nextSource={manifestSha:hash('end'),sourceGeneration:17};
 const j={date,expectedSource,nextSource,controlSha:hash('control'),policySha:hash('policy'),reviewSha:hash('review'),
  evidenceSha:hash('evidence'),impacts:[{date,rowsSha:hash('rows')}]};
 let journal=null,published=0,evaluated=0,lost=true,readStarted=false;
 const io={readJournal(){if(journal?.state==='STARTED')readStarted=true;return journal;},
  writeJournal(x){if(!lost)journal=x;},now:f.env.now,
  inspect:()=>({source:published?nextSource:expectedSource,pending:false,singleWriter:true,controlSha:j.controlSha}),
  budget:{scheduled:true},verifyAdmission:()=>true,
  publish(){assert.equal(readStarted,true);assert.equal(journal.state,'STARTED');published++;},
  inspectCommit:()=>({source:nextSource,reviewSha:j.reviewSha,publicationSha,dates:[date],verified:true}),
  evaluate(){assert.equal(journal.state,'PERSISTED');evaluated++;throw Error('RESPONSE_LOST');},
  readImpact:()=>({verified:true,source:nextSource,publicationSha,checks:[{date,state:evaluated?'VERIFIED':'PENDING',rowsSha:j.impacts[0].rowsSha}]})};
 const run=()=>f.x._runJointScheduledOutcome734_(date,j,io);
 assert.throws(run,/JOURNAL_UNCERTAIN/);assert.equal(published,0);lost=false;
 assert.equal(run().outcome,'PERSISTED_EVALUATION_REQUIRED');
 assert.equal(run().outcome,'VERIFIED_READBACK');assert.equal(run().outcome,'ALREADY_VERIFIED');
 assert.equal(published,1);assert.equal(evaluated,1);
});

test('저장판정 · 불확실 공동발행 보존 중 독립 조회만 허용',()=>{
 const f=reviewedClaim(Object.assign(()=>{},{display:true})),n=scheduledAudit(f,()=>{},'UNKNOWN');
 n.wake();const old=f.read(dueKey);
 assert.equal(n.wake().outcome,'JOINT_HELD_MAINTENANCE_ONLY');
 assert.deepEqual(f.read(dueKey),old);assert.deepEqual(n.calls,['C_JOINT_DATE','C_DISPLAY']);
});
test('저장판정 · 재조정 이후 두 번째 CAS에서 보관 승인 경합',()=>{
 let count=0;
 const f=reviewedClaim(),n=scheduledAudit(f,()=>{if(++count===2)f.set('archive_day_2026-12-29_publish',{});});
 assert.equal(n.wake().outcome,'CLAIM_HELD');assert.equal(n.calls.length,0);
});
function inspectStorage(state,change=()=>{}){
 return fixture(()=>{},null,'storage',({set,read,snapshot,live,h,prior,x,cfg})=>{
  const date='2026-12-29',rows=[[date]],expectedSource={sourceGeneration:15,manifestSha:hash('previous')};
  const nextSource=live.source,dirty=read(dueKey);
  dirty.body.view.sourceSha=h(expectedSource);
  dirty.body.job=dirty.body.view.next[4]=h([date,'runPendingTradeSnapshotRebuild',read('market_source_plan_ref').sha,hash('job'),h(expectedSource)]);
  dirty.sha=h(dirty.body);set(dueKey,dirty);
  const reviewSha=hash('review'),j={state,publicationSha:hash('pub'),intent:{date,expectedSource,nextSource,
   reviewSha,reviewRef:{sha:reviewSha},controlSha:hash('c'),policySha:hash('p'),evidenceSha:hash('e'),
   impacts:[{date,rowsSha:h(rows)}]}};
  if(state==='VERIFIED_READBACK'){
   snapshot.source=nextSource;snapshot.rows=rows;
   snapshot.journal[23]={eventId:x._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',date,nextSource,hash),
    dates:[date],source:nextSource,outcome:'PERSISTED',batchSha:hash(JSON.stringify([{date,rows}]))};
  }
  change(j,snapshot);set('joint_market734_'+date,j);
 }).storage.result;
}
test('저장판정 · 정확일 완결은 기존 재조회 경로로만',()=>assert.equal(inspectStorage('VERIFIED_READBACK'),'VERIFY_EXISTING'));
test('저장판정 · 부분 저장은 기존 영수증 복구로만',()=>assert.equal(inspectStorage('PERSISTED'),'RECOVER_EXISTING'));
test('저장판정 · 타 날짜 영수증 거절',()=>assert.equal(inspectStorage('VERIFIED_READBACK',(j,s)=>s.journal[23].dates=['2026-12-28']),'JOURNAL_HOLD'));
test('저장판정 · 저장 후 행 불일치',()=>assert.equal(inspectStorage('VERIFIED_READBACK',(j,s)=>s.rows.push(['2026-12-29'])),'JOURNAL_HOLD'));

test('저장판정 · 과거 NH 보류와 만료 NAV가 함께 있어도 저장 결과만 사용',()=>{
 const f=fixture(historical,null,'audit',Object.assign(()=>{},{expired:true}));
 const ref=f.read(navKey),clock=f.read(ackKey),claim=f.read(dueKey);
 const n=scheduledAudit(f);
 assert.deepEqual(f.read(navKey),ref);
 const a=f.get(f.read('c15_owner_approval_ref'));
 assert.deepEqual(a.retiredObservationRef,ref);assert.deepEqual(a.jointRecovery.clock,clock);
 assert.deepEqual(a.jointRecovery.claim,claim.body);
 n.wake();assert.deepEqual(n.calls,['C_JOINT_DATE']);
});

test('경량 전환 · STAGE 유휴 증빙 없이 불변 그래프만 준비, 제어/금융/ACK 무변경',()=>{
 const f=reviewedClaim(),before=f.read('control_ref'),due=f.read(dueKey),ack=f.read(ackKey);
 let mutations=0;f.env.set=()=>{mutations++;throw Error('POINTER_WRITE');};
 f.env.remove=()=>{mutations++;throw Error('POINTER_REMOVE');};
 const r=f.invoke('STAGE',f.grant,null);
 assert.equal(r.outcome,'STAGED_NOT_FENCED');assert.equal(mutations,0);
 assert.deepEqual(f.read('control_ref'),before);assert.deepEqual(f.read(dueKey),due);assert.deepEqual(f.read(ackKey),ack);
 assert.equal(f.read('c15_consumer_rebind_734'),null);
});
test('경량 전환 · FENCE/OPEN 불변 발급·검색 반복 0, 기존 결과 그대로 재결속',()=>{
 const f=reviewedClaim(),prepared=f.invoke('STAGE',f.grant,null);
 let searches=0,creates=0;const find=f.env.find,create=f.env.create;
 f.env.find=(name)=>{if(!name.includes('c15-owner-idle-734'))searches++;return find(name);};
 f.env.create=(name,text)=>{if(!name.includes('c15-owner-idle-734'))creates++;return create(name,text);};
 f.call('FENCE',{intentRef:prepared.intent});f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(f.call('OPEN').outcome,'C15_REBOUND_READBACK');
 assert.equal(searches,0);assert.equal(creates,0);
 assert.equal(f.get(f.read('c15_owner_approval_ref')).jointRecovery.result,'UNSAVED');
});
test('경량 전환 · 다른 grant의 STAGE 영수증이나 불일치 seal 거절',()=>{
 const f=reviewedClaim(),r=f.invoke('STAGE',f.grant,null);
 const record=f.get(r.intent),fake=f.put('c15-rebind-intent-734',{...record,afterSha:hash('foreign')});
 assert.throws(()=>f.call('FENCE',{intentRef:fake}),/STAGE_SEAL/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('경량 전환 · STAGE 준비 중 제어 변경 시 제어를 다시 닫지 않음',()=>{
 const f=reviewedClaim(),create=f.env.create;
 f.env.create=(name,text)=>{const r=create(name,text);if(name.includes('c15-rebind-intent-734'))f.set('c15_clock_ack',{changed:true});return r;};
 assert.throws(()=>f.invoke('STAGE',f.grant,null),/CLAIM_DRIFT|STAGE_DRIFT/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('경량 전환 · 실제 FENCE의 전체 실측 여유 조건은 여전히 필수',()=>{
 const f=reviewedClaim(),r=f.invoke('STAGE',f.grant,null);
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent,remainingMs:null}),/WINDOW/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('경량 전환 · STAGE 이후 만료 grant 재사용 거부',()=>{
 const f=reviewedClaim(),r=f.invoke('STAGE',f.grant,null);f.env.now=()=>f.now+100000;
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent}),/GRANT/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});

const clockFixture=()=>reviewedClaim(Object.assign(()=>{},{clockMode:true}));
test('제어 폐쇄 정비 · 5분 물리창과 승인/최악원복 전체 시간 분리',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 assert.equal(f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000}).outcome,'FENCED');
 assert.equal(f.read('control_ref'),null);
 // Existing clock wake is an authority hold, not a finance route or claim.
 const io={hash,now:f.env.now,bytes:s=>s.length,batch:()=>({pending:false,renewalVerified:false}),
  set:()=>assert.fail('wrote a claim with control closed'),readVerifiedOwnerApproval:()=>assert.fail('remote admission'),
  dispatchApprovedLane:()=>assert.fail('financial dispatch')};
 const adapter=f.x._makeConfirmedC15Adapter734_(f.cfg,f.plan,io);
 assert.equal(adapter.scheduled({triggerUid:f.dispatcher.uid}).outcome,'AUTHORITY_HELD');
 f.env.now=()=>f.now+4000;f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(f.call('OPEN',{observedAt:f.now+4000,safeUntil:f.now+6500}).outcome,'C15_REBOUND_READBACK');
 assert.equal(f.get(f.read('c15_owner_approval_ref')).consumerSha,f.next);
});
test('제어 폐쇄 정비 · 명시 승인 미사용 시 기존 물리 전체 예산 유지',()=>{
 const f=reviewedClaim(),r=f.invoke('STAGE',f.grant,null);
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000}),/WINDOW/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('제어 폐쇄 정비 · 실제 진입 지문 불일치 즉시 거절',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 f.changeClockFence(hash('changed guards'));
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000}),/CLOCK_FENCE/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('제어 폐쇄 정비 · 승인 시간 안의 최악 원복 예산은 여전히 필수',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000,
  remainingMs:{fence:500,editReadback:95000,open:500,rollback:5000,margin:1000}}),/WINDOW/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('제어 폐쇄 정비 · 여전히 실행 중이면 FENCE 금지',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000,activeExecutions:1}),/DRIFT/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('제어 폐쇄 정비 · 길어진 실제 새 단계에서 시간 만료는 제어를 열지 않음',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000});
 f.x._rollingPublicationConsumerSha734_=()=>f.next;f.env.now=()=>f.now+100000;
 assert.throws(()=>f.call('OPEN',{observedAt:f.now+100000,safeUntil:f.now+103000}),/GRANT/);
 assert.equal(f.read('control_ref'),null);
});
test('제어 폐쇄 정비 · 중간 신규 금융 또는 백업 포인터 변경 시 개방 금지',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000});
 f.x._rollingPublicationConsumerSha734_=()=>f.next;f.set('backup_clock_window_v1',{active:true});
 assert.throws(()=>f.call('OPEN'),/BUSY/);assert.equal(f.read('control_ref'),null);
});

test('제어 폐쇄 정비 · 합성 5분 초과 변경/복구 예산, 한 차례 정규 호출 후 개방',()=>{
 const f=reviewedClaim(Object.assign(()=>{},{clockMode:true,longClock:true})),r=f.invoke('STAGE',f.grant,null);
 const remainingMs={fence:5000,editReadback:320000,open:5000,rollback:100000,margin:5000};
 assert.equal(f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+15000,remainingMs}).outcome,'FENCED');
 const before=f.read(dueKey),ack=f.read(ackKey);
 f.env.now=()=>f.now+330000;
 const io={hash,now:f.env.now,bytes:s=>s.length,batch:()=>({pending:false,renewalVerified:false}),
  set:()=>assert.fail('wrote a claim'),readVerifiedOwnerApproval:()=>assert.fail('remote admission'),
  dispatchApprovedLane:()=>assert.fail('Writer')};
 assert.equal(f.x._makeConfirmedC15Adapter734_(f.cfg,f.plan,io).scheduled({triggerUid:f.dispatcher.uid}).outcome,'AUTHORITY_HELD');
 f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(f.call('OPEN',{observedAt:f.now+330000,safeUntil:f.now+350000,remainingMs}).outcome,'C15_REBOUND_READBACK');
 assert.deepEqual(f.read(dueKey),before);assert.deepEqual(f.read(ackKey),ack);
});
test('제어 폐쇄 정비 · 백업 진입은 제어 부재 시 파일/금융 검사 전 중단',()=>{
 const f=clockFixture();let external=0;
 const io={now:f.env.now,withScheduledBackupReadFence:fn=>fn(),
  readOwnerControl:()=>{throw Error('CONFIRMED_PORT_MISSING_RECORD');},
  readBackupPolicy:()=>{external++;throw Error('UNEXPECTED');},
  openExternalBackup:()=>{external++;throw Error('UNEXPECTED');}};
 assert.throws(()=>f.x._runConfirmedScheduledBackup_(f.cfg,io,{inspect:()=>{external++;throw Error('UNEXPECTED');}},{}),/MISSING_RECORD/);
 assert.equal(external,0);
});
test('제어 폐쇄 정비 · 물리 관측 유효창 자체는 최대 5분 그대로',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+301000}),/WINDOW/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('제어 폐쇄 정비 · 승인 만료를 계획/백업 마감 뒤로 설정하면 준비 거절',()=>{
 const f=clockFixture(),g=f.put('c15-consumer-rebind-734',{...f.get(f.grant),maintenanceUntil:f.now+500});
 assert.throws(()=>f.invoke('STAGE',g,null),/CLOCK_FENCE/);
 assert.equal(f.read('control_ref').sha,f.control.sha);
});
test('제어 폐쇄 정비 · 부분 반영 응답 유실 후 새 물리창에서 정확 원복',()=>{
 const f=clockFixture(),r=f.invoke('STAGE',f.grant,null);
 f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+2000});
 f.env.now=()=>f.now+4000;f.x._rollingPublicationConsumerSha734_=()=>f.next;
 const set=f.env.set;f.env.set=(k,v)=>{set(k,v);if(k.endsWith('c15_owner_approval_ref'))throw Error('ACK');};
 assert.throws(()=>f.call('OPEN',{observedAt:f.now+4000,safeUntil:f.now+6500}),/ACK/);
 f.env.set=set;f.x._rollingPublicationConsumerSha734_=()=>f.old;f.env.now=()=>f.now+12000;
 assert.equal(f.call('ROLLBACK',{observedAt:f.now+12000,safeUntil:f.now+22000}).outcome,'C15_ROLLBACK_READBACK');
 assert.equal(f.read('control_ref').sha,f.control.sha);
});

const repeatFixture=(extra={})=>fixture(null,null,'normal',Object.assign(()=>{},{repeat:true,...extra}));
const rebindMarker='c15_consumer_rebind_734',terminalKey='c15_consumer_rebind_terminal_734';
const advanceGrant=(f,sha,opts={})=>{
 const oldTime=f.env.now();f.env.now=()=>oldTime+1;
 const proposal=f.invoke('PREVIEW');
 const grant=f.put('c15-consumer-rebind-734',{...proposal,scope:'C15_CONSUMER_ONLY_734',consumerSha:sha,
   approvedAt:f.env.now(),expiresAt:f.env.now()+100000,ownerApproved:true,approvalReceipt:'issue734-comment-789',...opts});
 const call=(phase,extra={})=>f.invoke(phase,grant,f.put('c15-owner-idle-734',{ownerReviewed:true,phase,grantRef:grant,
  activeExecutions:0,remainingMs:{stage:1000,fence:500,editReadback:2000,open:500,rollback:2000,margin:1000},
  observedAt:f.env.now(),safeUntil:f.env.now()+10000,inventorySha:proposal.inventorySha,intentRef:f.read(rebindMarker),...extra}));
 return {proposal,grant,call};
};
test('반복 전환 · 이전 완료 및 원복 영수증을 유지하며 두 번째 독립 승인 적용',()=>{
 for(const forward of [true,false]){
  const f=repeatFixture();f.call('FENCE');const first=f.read(rebindMarker);
  if(forward)f.x._rollingPublicationConsumerSha734_=()=>f.next;
  f.call(forward?'OPEN':'ROLLBACK');
  const terminal=f.read(terminalKey);
  assert.equal(terminal.body.outcome,forward?'COMMITTED':'ROLLED_BACK');
  const third=hash('third'),n=advanceGrant(f,third);
  assert.deepEqual(structuredClone(n.proposal.predecessorRef),first);
  assert.equal(n.proposal.predecessorOutcome,terminal.body.outcome);
  n.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>third;
  assert.equal(n.call('OPEN').outcome,'C15_REBOUND_READBACK');
  assert.deepEqual(f.get(f.read(rebindMarker)).predecessorRef,first);
  assert.deepEqual(f.get(f.read(rebindMarker)).predecessorTerminal,terminal);
  assert.equal(f.get(f.read('c15_owner_approval_ref')).consumerSha,third);
 }
});
test('반복 전환 · 기존 운영의 영수증 이전 완료 marker도 실제 활성 결속으로 분류',()=>{
 const f=repeatFixture();f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;f.call('OPEN');
 f.env.remove(f.root+terminalKey); // synthetic legacy writer, not an operational action
 const oldMarker=f.read(rebindMarker),n=advanceGrant(f,hash('third'));
 assert.equal(n.proposal.predecessorOutcome,'COMMITTED');
 assert.deepEqual(structuredClone(n.proposal.predecessorRef),oldMarker);
 assert.equal(n.proposal.predecessorTerminal,null);
});
test('반복 전환 · 열린 제어가 없거나 이전 terminal이 손상되면 새 승인 불가',()=>{
 const f=repeatFixture();f.call('FENCE');
 assert.throws(()=>f.invoke('PREVIEW'));
 f.x._rollingPublicationConsumerSha734_=()=>f.next;f.call('OPEN');
 const t=f.read(terminalKey);f.set(terminalKey,{...t,sha:hash('wrong')});
 assert.throws(()=>f.invoke('PREVIEW'),/PRIOR_TERMINAL_RECEIPT/);
});
test('반복 전환 · 종결 영수증 쓰기 응답 유실 후 동일 OPEN 재시도는 추가 쓰기 없음',()=>{
 const f=repeatFixture();f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;
 const set=f.env.set;f.env.set=(k,v)=>{set(k,v);if(k.endsWith(terminalKey))throw Error('TERMINAL_ACK');};
 assert.throws(()=>f.call('OPEN'),/TERMINAL_ACK/);
 assert.ok(f.read('control_ref'));assert.ok(f.read(terminalKey));
 f.env.set=()=>assert.fail('duplicate pointer or terminal write');
 assert.equal(f.call('OPEN').outcome,'ALREADY_OPEN');
});
test('반복 전환 · 승인과 다른 이전 영수증이 들어오면 제어 폐쇄 금지',()=>{
 const f=repeatFixture();f.call('FENCE');f.x._rollingPublicationConsumerSha734_=()=>f.next;f.call('OPEN');
 const n=advanceGrant(f,hash('third')),c=f.read('control_ref');
 f.set(terminalKey,{body:{intentRef:{sha:hash('foreign')}},sha:hash('foreign')});
 assert.throws(()=>n.call('FENCE'),/PRIOR_TERMINAL_RECEIPT|PREDECESSOR_DRIFT/);
 assert.deepEqual(f.read('control_ref'),c);
});
test('CLEAN 전환 · 불변 준비와 물리 유휴 창 분리, 전체 예산 425초 유지',()=>{
 const f=repeatFixture({cleanStage:true,clockMode:true,longClock:true});
 const before=f.read('control_ref'),due=f.read('c15_due_v1'),ack=f.read('c15_clock_ack');
 const r=f.invoke('STAGE',f.grant,null);
 assert.equal(r.outcome,'STAGED_NOT_FENCED');
 assert.deepEqual(f.read('control_ref'),before);assert.equal(f.read(rebindMarker),null);
 const remainingMs={fence:5000,editReadback:310000,open:5000,rollback:100000,margin:5000};
 assert.equal(f.call('FENCE',{intentRef:r.intent,safeUntil:f.now+15000,remainingMs}).outcome,'FENCED');
 f.env.now=()=>f.now+330000;f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(f.call('OPEN',{observedAt:f.now+330000,safeUntil:f.now+350000,remainingMs}).outcome,'C15_REBOUND_READBACK');
 assert.deepEqual(f.read('c15_due_v1'),due);assert.deepEqual(f.read('c15_clock_ack'),ack);
});
test('CLEAN 전환 · 명시 승인/현재 연장 증빙/봉인 중 하나라도 없으면 폐쇄 금지',()=>{
 const f=repeatFixture({cleanStage:true,clockMode:true,longClock:true});
 const r=f.invoke('STAGE',f.grant,null),c=f.read('control_ref');
 const g=f.put('c15-consumer-rebind-734',{...f.get(f.grant),cleanStageApproved:false});
 assert.throws(()=>f.invoke('STAGE',g,null));
 assert.throws(()=>f.call('FENCE',{intentRef:{sha:hash('fake')}}));
 f.set('renew_receipt_734',{triggerVerified:false});
 assert.throws(()=>f.call('FENCE',{intentRef:r.intent}),/CLEAN_STAGE/);
 assert.deepEqual(f.read('control_ref'),c);
});

test('반복 전환 · 새 임시 owner 모듈과 9개 선언 지문 고정',()=>{
 const m=JSON.parse(file('confirmed-c15-repeat-rebind734.json')),ctx=vm.createContext({});
 vm.runInContext(repeatModule,ctx);
 assert.equal(hash(repeatModule),m.moduleSha);
 assert.equal(hash(String(ctx._ownerRebindC15ConsumerGas734_)),m.bootstrapSha);
 assert.equal(hash(String(ctx._confirmedC15Rebind734_)),m.coreSha);
 assert.equal(hash(String(ctx._ownerStagePreparedC15AndFenceGas734_)),m.stageFenceSha);
 assert.deepEqual(m.declarations,JSON.parse(file('confirmed-c15-phase-budget734.json')));
});

test('실운영 구조 합성 · 이전 완료 marker + CLEAN 분리 전환을 함께 검증',()=>{
 const f=repeatFixture({cleanStage:true,clockMode:true,longClock:true});
 const r=f.invoke('STAGE',f.grant,null);
 f.call('FENCE',{intentRef:r.intent});f.x._rollingPublicationConsumerSha734_=()=>f.next;f.call('OPEN');
 f.env.remove(f.root+terminalKey); // simulate legacy terminal marker
 f.set('renew_receipt_734',{triggerVerified:true,operatingSchedules:2,mode:'CONFIRMED',outcome:'RENEWED',
   controlSha:f.read('control_ref').sha,sourceGeneration:16,expiresAt:f.expiresAt});
 const prior=f.read(rebindMarker),third=hash('third');
 f.env.now=()=>f.now+1;const p=f.invoke('PREVIEW');
 assert.equal(p.predecessorOutcome,'COMMITTED');assert.equal(p.cleanStageEligible,true);
 const n=advanceGrant(f,third,{cleanStageApproved:true,clockHoldApproved:true,expiresAt:f.now+600000});
 const next=f.invoke('STAGE',n.grant,null);assert.deepEqual(f.read(rebindMarker),prior);
 assert.equal(n.call('FENCE',{intentRef:next.intent}).outcome,'FENCED');
 f.x._rollingPublicationConsumerSha734_=()=>third;
 assert.equal(n.call('OPEN').outcome,'C15_REBOUND_READBACK');
 assert.deepEqual(f.get(f.read(rebindMarker)).predecessorRef,prior);
 assert.equal(f.read(terminalKey).body.outcome,'COMMITTED');
});

function legacyEntry(alter=()=>{}){
 return fixture(()=>{},null,'audit',Object.assign(alter,{repeat:true,legacy:true}));
}
test('C15 legacy pre-entry: exact historical missing evaluation, existing prior cooldown retained; no fabricated ACK',()=>{
 const f=legacyEntry(),before=f.read(dueKey),clock=f.read(ackKey),cert=f.get(f.grant).recovery;
 assert.equal(cert.recoveryKind,'LEGACY_PREENTRY_20261230');assert.equal(cert.position,7);
 assert.equal(cert.logRef,'issue734-comment-8212022735');assert.equal(cert.claim.claimedAt,1798608007194);
 assert.deepEqual(cert.clock,clock);assert.deepEqual(cert.claim,before.body);
 assert.deepEqual(clock.cooldowns,[[7,1798607151043]]);assert.equal(clock.positions.includes(7),false);
 const n=scheduledAudit(f,()=>{},'UNKNOWN');
 n.wake();assert.deepEqual(n.calls,['C_EVALUATE_DATE']);assert.equal(f.read(dueKey).body.dispatchPhase,'ENTERED');
 n.wake();assert.equal(n.calls.length,1);assert.deepEqual(f.read(ackKey),clock);
});
test('C15 legacy pre-entry: changed claim or partial saved snapshot never grants retry',()=>{
 for(const mutate of [
  ({read,set,h})=>{const d=read(dueKey);d.body.claimedAt++;d.sha=h(d.body);set(dueKey,d);},
  ({snapshot})=>snapshot.rows.push(['2026-12-29']),
  ({snapshot})=>snapshot.journal[23].dates=['2026-12-29'],
  ({set})=>set('archive_day_2026-12-29_save',{}),
  ({read,set,h})=>{const d=read(dueKey);d.body.dispatchPhase='ENTERED';d.sha=h(d.body);set(dueKey,d);}
 ])assert.throws(()=>legacyEntry(mutate),/REBIND_/);
});
test('C15 phase protocol: real owner work safely reprojects an exact PREPARED claim with no acknowledgement',()=>{
 const f=reviewedClaim(),clock=f.read(ackKey);let attempts=0;
 const n=scheduledAudit(f,()=>{},()=>++attempts===1?'PREENTRY':'UNKNOWN');
 assert.equal(n.wake().outcome,'CLAIM_HELD');assert.equal(f.read(dueKey).body.dispatchPhase,'PREPARED');
 assert.equal(n.calls.length,0);assert.deepEqual(f.read(ackKey),clock);
 assert.equal(n.wake().outcome,'RECONCILE_HELD');assert.equal(f.read(dueKey).body.dispatchPhase,'ENTERED');
 assert.deepEqual(n.calls,['C_JOINT_DATE']);assert.deepEqual(f.read(ackKey),clock);
 n.wake();assert.equal(n.calls.length,1);
});

const preparedBudget={fence:35000,editReadback:220000,open:65000,openVerify:45000,openCommit:20000,
 rollback:100000,rollbackRestore:70000,rollbackControl:30000,margin:5000};
const originalReadbackShas=['5a90727a4f0121aada821d0f22611a2f78ddb174d11a46ebcc811bed6c9ba99d',
 '4b9195c856ba37fb1d7c913b3a7c3fd70bf279adc533f9a3f71c5963a044773d',
 '39d4037af794f9544b33d5c2de4a65fe655253c283da79062e1636f0061d59fd'];
function preparedTransition(f=repeatFixture({cleanStage:true,clockMode:true,longClock:true})){
 const before=f.read('control_ref'),marker=f.read(rebindMarker);
 const draft=f.invoke('PREPARE',f.next,null);
 assert.equal(draft.outcome,'PREPARED_NO_AUTHORITY');assert.equal(draft.publicationAuthorized,false);
 assert.deepEqual(f.read('control_ref'),before);assert.deepEqual(f.read(rebindMarker),marker);
 f.env.now=()=>f.now+1000;
 const grant=f.put('c15-consumer-rebind-734',{...draft.proposal,preparedRef:draft.ref,scope:'C15_CONSUMER_ONLY_734',
   consumerSha:f.next,approvedAt:f.env.now(),expiresAt:f.now+600000,ownerApproved:true,approvalReceipt:'issue734-comment-1820',
   cleanStageApproved:draft.proposal.cleanStageEligible,retainExpiredObservationOnly:!!draft.proposal.retiredObservationRef,clockHoldApproved:true,phaseBudget:preparedBudget});
 const bind=(phase,opts={})=>f.invoke(phase,grant,f.put('c15-owner-idle-734',{ownerReviewed:true,phase,grantRef:grant,
   activeExecutions:0,remainingMs:preparedBudget,originalReadbackShas,
   observedAt:f.env.now(),safeUntil:f.env.now()+300000,inventorySha:draft.proposal.inventorySha,intentRef:f.read(rebindMarker),...opts}));
 return {f,draft,grant,bind};
}
test('분리 PREPARE · 최종 승인 전 금융/제어/미결 변화 없음, 후보/시간/증빙 결속',()=>{
 const f=repeatFixture({cleanStage:true,clockMode:true,longClock:true}),changes=[];
 const orig=f.env.set;f.env.set=(k,v)=>{changes.push(k);orig(k,v);};
 const x=preparedTransition(f);assert.deepEqual(changes,[]);
 assert.equal(f.get(x.draft.ref).ownerApproved,false);
 assert.throws(()=>f.invoke('FENCE',x.draft.ref,null));
 assert.equal(x.draft.expiresAt-x.draft.preparedAt<=1200000,true);
 assert.ok(f.read('control_ref'));
});
test('분리 PREPARE · 준비 후 실제 새 승인, STAGE 1회, FENCE 중복 원격 검증 0, OPEN 전체 검증 1회',()=>{
 const x=preparedTransition(),{f,grant,bind}=x;
 let validations=0;const verify=f.x._confirmedC15OwnerState734_;f.x._confirmedC15OwnerState734_=(...args)=>{validations++;return verify(...args);};
 const r=f.invoke('STAGE',grant,null);assert.equal(r.outcome,'STAGED_NOT_FENCED');assert.equal(validations,1);
 assert.equal(bind('FENCE',{intentRef:r.intent}).outcome,'FENCED');assert.equal(validations,1);
 f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(bind('OPEN').outcome,'C15_REBOUND_READBACK');assert.equal(validations,2);
 assert.equal(f.read(terminalKey).body.outcome,'COMMITTED');
});
test('분리 PREPARE · legacy 실제 미수행 증빙을 재검증하고 FENCE에 재사용, ACK 불변',()=>{
 const f=legacyEntry(Object.assign(()=>{},{clockMode:true,longClock:true})),{grant,bind}=preparedTransition(f);
 const due=f.read(dueKey),ack=f.read(ackKey);
 const r=f.invoke('STAGE',grant,null);assert.equal(r.outcome,'STAGED_NOT_FENCED');
 assert.equal(bind('FENCE',{intentRef:r.intent}).outcome,'FENCED');
 f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.equal(bind('OPEN').outcome,'C15_REBOUND_READBACK');assert.deepEqual(f.read(dueKey),due);assert.deepEqual(f.read(ackKey),ack);
});
for(const [label,mutate] of Object.entries({
 'HEAD 변경':f=>f.live.head.revision++,
 '미결 변경':f=>f.input.getPending=()=>({}),
 '갱신 증빙 실패':f=>f.set('renew_receipt_734',{triggerVerified:false}),
 '활성 승인 변경':f=>f.set('c15_owner_approval_ref',{sha:hash('different')}),
 '준비 봉인 변경':(f,r)=>{const b=f.get(r.intent);const corrupt=f.put('c15-rebind-intent-734',{...b,stageProofSha:hash('wrong')});return {intentRef:corrupt};}
}))test('분리 FENCE · '+label+' 시 제어 유지',()=>{
 const {f,grant,bind}=preparedTransition(),r=f.invoke('STAGE',grant,null),control=f.read('control_ref');
 const opts=mutate(f,r)||{};assert.throws(()=>bind('FENCE',{intentRef:r.intent,...opts}));assert.deepEqual(f.read('control_ref'),control);
});
test('분리 PREPARE · 승인 이전 준비 또는 변경 후보/만료 중 하나라도 불일치하면 거절',()=>{
 for(const mutate of [
  (f,d,g)=>({...g,approvedAt:d.preparedAt-1}),
  (f,d,g)=>({...g,consumerSha:hash('foreign')}),
  (f,d,g)=>({...g,expiresAt:d.expiresAt+1}),
  (f,d,g)=>({...g,preparedRef:{...d.ref,sha:hash('foreign')}})
 ]){
  const {f,draft,grant}=preparedTransition(),before=f.read('control_ref');
  const bad=f.put('c15-consumer-rebind-734',mutate(f,draft,f.get(grant)));
  assert.throws(()=>f.invoke('STAGE',bad,null));assert.deepEqual(f.read('control_ref'),before);
 }
});
test('분리 OPEN · 전체 170초 예산 선점 후 완료한 45초 중복 차감 없이 commit/원복 125초 보유',()=>{
 const {f,grant,bind}=preparedTransition(),r=f.invoke('STAGE',grant,null);
 bind('FENCE',{intentRef:r.intent});f.x._rollingPublicationConsumerSha734_=()=>f.next;
 let now=f.now+420000;f.env.now=()=>now;
 const verify=f.x._confirmedC15OwnerState734_;f.x._confirmedC15OwnerState734_=(...args)=>{const v=verify(...args);now+=45000;return v;};
 const remainingMs=preparedBudget;
 assert.equal(bind('OPEN',{remainingMs,observedAt:now,safeUntil:now+140000}).outcome,'C15_REBOUND_READBACK');
 assert.equal(f.read(terminalKey).body.outcome,'COMMITTED');
});
test('분리 OPEN · 검증 후 원복 예산 미충족이면 제어를 닫은 채 유지',()=>{
 const {f,grant,bind}=preparedTransition(),r=f.invoke('STAGE',grant,null);
 bind('FENCE',{intentRef:r.intent});f.x._rollingPublicationConsumerSha734_=()=>f.next;
 let now=f.now+420000;f.env.now=()=>now;
 const verify=f.x._confirmedC15OwnerState734_;f.x._confirmedC15OwnerState734_=(...args)=>{const v=verify(...args);now+=60000;return v;};
 const remainingMs=preparedBudget;
 assert.throws(()=>bind('OPEN',{remainingMs,observedAt:now,safeUntil:now+160000}),/REBIND_WINDOW/);
 assert.equal(f.read('control_ref'),null);
});

test('분리 예산 · 승인된 전체 425초 계획을 FENCE/OPEN/원복 중 임의 축소 금지',()=>{
 const {f,grant,bind}=preparedTransition(),r=f.invoke('STAGE',grant,null);
 assert.throws(()=>bind('FENCE',{intentRef:r.intent,remainingMs:{...preparedBudget,editReadback:1000}}),/PHASE_BUDGET/);
 assert.ok(f.read('control_ref'));
 bind('FENCE',{intentRef:r.intent});f.x._rollingPublicationConsumerSha734_=()=>f.next;
 assert.throws(()=>bind('OPEN',{remainingMs:{...preparedBudget,rollback:30000,rollbackRestore:1000,rollbackControl:29000}}),/PHASE_BUDGET/);
 assert.equal(f.read('control_ref'),null);
});
test('분리 원복 · 설치 원문 SHA 3/3 확인 후 남은 제어 원복 예산만 사용, 승계·미결 불변',()=>{
 const {f,grant,bind}=preparedTransition(),r=f.invoke('STAGE',grant,null);
 bind('FENCE',{intentRef:r.intent});
 f.env.now=()=>f.now+540000;
 assert.throws(()=>bind('ROLLBACK',{originalReadbackShas:['wrong']}),/ROLLBACK_SOURCE_WITNESS/);
 assert.equal(f.read('control_ref'),null);
 assert.equal(bind('ROLLBACK').outcome,'C15_ROLLBACK_READBACK');
 assert.equal(f.read(terminalKey).body.outcome,'ROLLED_BACK');
});
test('분리 통합 실행 · 실제 STAGE 영수증을 같은 승인/유휴 증빙에 결속해 FENCE, 준비 중 시간 초과면 닫지 않음',()=>{
 for(const delayed of [false,true]){
  const {f,grant}=preparedTransition(),calls=[];
  let now=f.env.now();f.env.now=()=>now;
  Object.assign(f.x,{_ownerControlRecordGasEnv1680_:()=>f.env,_ownerRebindC15ConsumerGas734_:(phase,g,idle)=>{
   calls.push(phase);const out=f.invoke(phase,g,idle);
   if(phase==='STAGE'&&delayed)now+=121000;return out;
  }});
  const obs={grantRef:grant,ownerReviewed:true,phase:'FENCE',activeExecutions:0,
   inventorySha:f.get(grant).inventorySha,observedAt:now,safeUntil:now+300000,remainingMs:preparedBudget};
  const result=f.x._ownerStagePreparedC15AndFenceGas734_(grant,obs);
  assert.equal(result.outcome,delayed?'STAGED_WAITING_FENCE':'FENCED');
  assert.deepEqual(calls,delayed?['STAGE']:['STAGE','FENCE']);
  assert.equal(f.read('control_ref')===null,!delayed);
 }
});
test('분리 통합 실행 · 외부 intent·가짜 유휴·전체 425초+준비 여유 부족이면 STAGE 시작 금지',()=>{
 for(const patch of [{intentRef:{sha:hash('fake')}},{activeExecutions:1},{safeUntil:0}]){
  const {f,grant}=preparedTransition();
  Object.assign(f.x,{_ownerControlRecordGasEnv1680_:()=>f.env,_ownerRebindC15ConsumerGas734_:()=>assert.fail('unexpected stage')});
  const now=f.env.now(),obs={grantRef:grant,ownerReviewed:true,phase:'FENCE',activeExecutions:0,
    inventorySha:f.get(grant).inventorySha,observedAt:now,safeUntil:now+300000,remainingMs:preparedBudget,...patch};
  assert.throws(()=>f.x._ownerStagePreparedC15AndFenceGas734_(grant,obs),/REBIND_COMBINED_/);
  assert.ok(f.read('control_ref'));
 }
});
