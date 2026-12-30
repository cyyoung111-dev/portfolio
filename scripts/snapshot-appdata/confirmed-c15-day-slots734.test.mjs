import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const hash=s=>createHash('sha256').update(s).digest('hex'),file=f=>readFileSync(new URL('./'+f,import.meta.url),'utf8');
const modules=['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c15-dependency734','confirmed-c15-market-valuation734','confirmed-c15-day-slots734'];
const scripts=modules.map(k=>new vm.Script(file(k+'.gs.txt'),{filename:k}));
function fixture(opts={}){
 const x=vm.createContext({});for(const f of scripts)f.runInContext(x);
 const cfg={epoch:'fixture-slot-734',projectId:'test',cloudAppId:'app',packageSha:hash('package')};
 const root='confirmed_install_'+cfg.epoch+'_',date='2026-12-30',next='2026-12-31',priorDay='2026-12-29';
 const at=t=>Date.parse(date+'T'+t+':00+09:00'),end=at('00:00')+86400000;
 const h=v=>hash(x._confirmedInputCanonical_(v)),files=new Map(),p=new Map(),ref=k=>({sha:hash(k)});
 const counter={domestic:0,provider:0,writer:0};
 let now=at('20:00');
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,get:k=>p.get(k)??null,readAppData:r=>files.get(r.name)};
 const put=(kind,body)=>{
  const text=JSON.stringify({...cfg,kind,...body}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';
  files.set(name,{name,text});return {id:sha,name,sha};
 };
 const set=(k,v)=>p.set(root+k,JSON.stringify(v)),receipt='issue734-comment-123456789';
 const nav='runPortfolioMorningKrxBackfill0845',hourly='runPendingTradeSnapshotRebuild',fxLane='runPortfolioCloseBackfill2210';
 const approval={ownerApproved:true,approvalReceipt:receipt,approvedAt:at('06:00')};
 const fxRef=put('rolling-kmb-policy',{...approval,provider:'KMB_MAR_2026',method:'MAR',currency:'USD',handler:fxLane,
  observationScope:'EXACT_DATED_MAR_SOURCE_ONLY_734',observationEvidenceSha:hash('obs'),start:date,end:date,expiresAt:end,
  calendarEvidenceSha:hash('fx'),days:[{runDate:date,calendarStatus:opts.closed?'CLOSED':'OPEN',calendarDayEvidenceSha:hash('d'),referenceDate:date,effectiveDate:date,effectiveDateProofSha:hash('proof')}]});
 const codes=['F00001','F00002'],krx=hash('krx'),session=hash('close');
 const planRef=put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{},
  notBefore:at('06:00'),expiresAt:end+86400000,jobs:[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',targetDate:date,runDate:date,runDayStatus:'OPEN',calendarEvidenceSha:krx,session:{evidenceSha:session}},
   ...codes.map(code=>({kind:'NAV',handler:nav,code,from:date,to:date,runDate:date,runDayStatus:'OPEN',sameDayObservation:!opts.late,
     navRetryOnCloseBackfill:true,navCalendarEvidenceSha:hash(code),navObservationThrough:next,providerOpenDates:opts.holiday?[next]:[date,next],closed:[]}))]});
 const supplier=(sha,last=date)=>({firstObservationDate:date,lastObservationDate:last,calendarEvidenceSha:sha});
 const draft={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:date,periodEnd:date,calendarEvidenceSha:krx,
  calendarDays:[{date,status:'OPEN',evidenceSha:krx}],targets:[{date,window:'ROLLING_SUCCESSOR',closeSessionSha:session,suppliers:{
   NH_REGULAR_CLOSE:supplier(krx),HANWHA_2045_CRPE:supplier(hash(codes[0]),next),KB_VALUE_ST:supplier(hash(codes[1]),next),KMB_MAR_2026:supplier(fxRef.sha)}}]};
 const policyRef=put('joint-year-end-policy-734',{...approval,scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',activationScope:'PROSPECTIVE_FIRST_CLOSE_734',
  notBefore:at(opts.after?'19:01':'06:00'),expiresAt:end+86400000,recoverThrough:end+86400000,recoveryScope:'EXACT_COMMITTED_IMPACT_ONLY',
  ...(!opts.noScope?{sameDayMarketScope:'EXACT_SAME_DAY_DOMESTIC_MARKET_734'}:{}),unstartedRetryScope:'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY',
  draft,draftSha:h(draft),planRefs:[planRef],planShas:[planRef.sha],fxPolicyRef:fxRef,fxPolicySha:fxRef.sha,routes:[nav,hourly]});
 set('joint_rolling_policy_refs',[policyRef]);set('market_source_plan_ref',planRef);
 const prior={generation:16,calculationVersion:'v1',inputs:{}};
 for(const k of ['ledger','nav','fundUnits','closingPrices','fx','referenceData']){
  const data=k==='referenceData'?{codeRows:[['005930','','','','KRW',opts.us?'US':'KR']]}:k==='closingPrices'?[[priorDay,'005930','KRW',100,'','NH_CLOSE']]:[];
  prior.inputs[k]={revision:'r1',schema:'s',origin:'fixture',asOf:priorDay,marketDates:{KRX:k==='closingPrices'?priorDay:null,US:k==='closingPrices'?priorDay:null,FX:k==='fx'?priorDay:null},confirmed:true,contentSha:h(data),data};
 }
 const source=x._confirmedInputManifest_(prior,hash).source,controlSha=hash('control');
 const windows=['C_MARKET_DATE','C_FX_DATE','C_JOINT_DATE','C_EVALUATE_DATE'].map((route,i)=>({route,date,fullRole:false,authorized:true,state:'WAITING',deadline:i===1?end:end+86400000,
  operation:route,lane:i===0?nav:i===1?fxLane:hourly,
  jobSha:hash('j'+i),obligationSha:hash('o'+i),planSha:planRef.sha,earliest:i===1?at('22:10'):end+31500000,
  expiresAt:end+86400000,costMs:30000,...(!i?{sourceKind:'NAV',navCodes:codes}:{})}));
 const a={...approval,ref:ref('approval'),consumerSha:hash('consumer'),workRef:ref('work'),policySha:hash('policy'),windows,
  active:planRef,activation:ref('activation'),targetSha:hash('target'),expiresAt:end+86400000};
 set('c15_owner_approval_ref',a.ref);set('c15_work_ref',a.workRef);set('control_ref',{sha:controlSha});
 const inventory=['ownerRefreshSingleWriterClock734','runConfirmedC15Dispatcher734','runConfirmedPortableBackup2230'].map((handler,i)=>({uid:'uid'+i,handler,eventType:'CLOCK'})),s={attempts:[],head:{revision:40},source,prior,controlSha,inventory,
  active:{eligible:true,planRef,activationRef:a.activation,plan:JSON.parse(files.get(planRef.name).text),expiresAt:a.expiresAt},
  approval:a,plan:{target:inventory,targetSha:a.targetSha,lanes:[hourly,nav,fxLane]},clock:{workSha:a.workRef.sha,positions:[]},due:{state:'CLEAN'},
  queueRaw:p.get(root+'joint_rolling_policy_refs'),restoreSha:hash('restore'),frontier:date,phase:'UNSTARTED',revision:1,pointer:null,
  lockHeld:true,pending:false,writerIdle:true,stable:true,backupBusy:false,archive:null,journal:null,independent:null,claim:null,successor:null,controlUntil:at('20:30')};
 const releases={};
 for(const code of [...codes,'FX'])if(!opts.unpublished){
  const provider=code==='FX'?'KMB_MAR_2026':'KOFIA_OFFICIAL_DISPLAY';
  releases[code]=put('c15-release-734',{ownerReviewed:true,official:true,planSha:planRef.sha,date,provider,code,rawSha:hash(code),observedAt:at(opts.future?'20:10':'19:45'),
    jobSha:h([date,windows[code==='FX'?1:0].obligationSha,code,planRef.sha])});
 }
 s.releases=releases;
 const grant={...approval,scope:'C15_EXACT_DAY_SUPPLEMENT_734',approvalReceipt:'issue734-comment-987654321',approvedAt:at('19:50'),notBefore:at('19:51'),
  expiresAt:at('21:30'),date,basis:x._c15DaySlotBasis734_(env,s),policyRef,fxPolicySha:fxRef.sha,originalWindows:windows.map(h)};
 // Only retained immutable data readers are simulated. Real queue, plans,
 // MAR policy, exact job filter, date selector, dependency index and route.
 x._readJointScheduledDomesticCoverage734_=(_e,_c,_p,d,_rows,_archive,[kind])=>{
  counter.domestic++;const ready=opts.ready||kind==='closingPrices'||opts.one&&kind===codes[0];
  return {source,date:d,refs:ready?[{kind,planRef,receiptRef:ref('receipt'),replayRef:ref('replay'),ref:ref('raw'),rowsSha:hash('rows')}]:[],
   missing:ready?[]:[{kind,reason:'SOURCE_RECEIPT_MISSING'}]};
 };
 if(opts.ready){
  const rawRef=put('kmb-fx-source',{target:date,scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',calendarEvidenceSha:hash('dateProof'),
   expectedSource:source,base64:'YWJj',responseBytes:3,rawSha:hash('abc')});
  set('joint_auto_kmb_'+date,{date,policyRef:fxRef,observedSource:source,rawRef,dateProofRef:ref('dateProof')});
  set('backup_standalone_'+rawRef.sha,rawRef);
  s.fxReceipt={outcome:'KMB_JOINT_RAW_RETAINED',linked:false,rawRef};
  x._dec18KmbGasCodec734_=()=>({decodeRaw:b=>Buffer.from(b,'base64'),hashBytes:hash});
  if(!opts.noBackup){
   const arch={date:priorDay,source,archiveRef:ref('archive'),inputObjectSha:hash('input'),capturedAt:at('18:00')-86400000};
   set('joint_auto_closeout_'+priorDay,arch);
   set('joint_auto_closeout_'+priorDay+'_continuity',{...cfg,date:priorDay,source,state:'MIDNIGHT_VERIFIED',archiveSha:arch.archiveRef.sha,
    inputObjectSha:arch.inputObjectSha,startedAt:arch.capturedAt,observedThrough:at('00:00'),coveredThrough:now,witnessSha:hash('seal')});
   x._verifyJointCloseoutArchive734_=(_cfg,v)=>({source,components:v.components,archiveSha:arch.archiveRef.sha});
  }
 }
 const run=()=>x._prepareC15DaySlots734_(env,cfg,s,put('c15-day-supplement-734',grant));
 const cas=(snap,t,op)=>x._c15DaySlotCas734_(env,cfg,snap,t,op);
 return {x,env,cfg,s,set,grant,run,cas,counter,h,advance:n=>now+=n};
}
test('prospective NAV and MAR through existing route gates',()=>{
 const f=fixture(),t=f.run();assert.equal(t.body.slots.length,3);
 for(const w of t.body.slots)assert.ok(f.x._confirmedC15Route734_(f.env,f.cfg,{...w,windowSha:f.h(w)},f.s.active,{...f.s.approval,windows:t.body.slots}),w.route);
});
test('verified sources only offer joint before evaluation',()=>{
 const f=fixture({ready:true}),t=f.run();assert.equal(t.body.slots.length,2);
 assert.equal(t.body.view.next[4],f.h(['2026-12-30','runPendingTradeSnapshotRebuild',f.s.active.planRef.sha,t.body.slots[0].jobSha,f.h(f.s.source)]));
 assert.equal(t.publicationAuthorized,false);
});
for(const [label,opts,expected] of [
 ['unpublished',{unpublished:true},'WAIT_OR_FALLBACK'],['future disclosure',{future:true},'WAIT_OR_FALLBACK'],
 ['missing same-day authority',{noScope:true},'SAME_DAY_POLICY_REQUIRED'],['NAV delayed',{late:true},'SAME_DAY_NAV_REQUIRED'],
 ['provider holiday despite KRX open',{holiday:true},'SAME_DAY_NAV_REQUIRED'],['US required',{us:true},'US_SCOPE_HELD'],
 ['missing archive',{ready:true,noBackup:true},'ARCHIVE_REQUIRED']]){
 test(label,()=>{const f=fixture(opts);assert.equal(f.run().outcome,expected);assert.equal(f.counter.writer+f.counter.provider,0);});
}
test('one fund retained, only the other and FX offered',()=>{
 const t=fixture({one:true}).run();assert.deepEqual(Array.from(t.body.slots.flatMap(w=>w.navCodes||[])),['F00002']);
});
test('same grant consumes later releases without earlier collection',()=>{
 const f=fixture(),refs=f.s.releases;f.s.releases={};
 assert.equal(f.run().outcome,'WAIT_OR_FALLBACK');f.s.releases=refs;
 const t=f.run();assert.equal(t.body.slots.length,3);assert.equal(f.counter.domestic,6);
});
test('no backdating after the first close admission cut-off',()=>assert.throws(()=>fixture({after:true}).run(),/POLICY_SCOPE/));
test('FX calendar closed',()=>assert.throws(()=>fixture({closed:true}).run(),/FX_POLICY/));
test('earlier unfinished financial date blocks publication',()=>{
 const f=fixture({ready:true});f.s.frontier='2026-12-29';f.grant.basis=f.x._c15DaySlotBasis734_(f.env,f.s);
 assert.equal(f.run().outcome,'PREDECESSOR_HELD');
});
for(const state of ['STARTED','PERSISTED','VERIFIED_READBACK','UNKNOWN']){
 test('journal '+state+' remains original',()=>{const f=fixture();f.set('joint_market734_2026-12-30',{state});
 assert.equal(f.run().outcome,'EXISTING_JOURNAL_ONLY');assert.equal(f.counter.domestic,0);});
}
for(const field of ['consent','publish','save']){
 test('archive '+field,()=>{const f=fixture();f.set('archive_day_2026-12-30_'+field,{});
 assert.equal(f.run().outcome,'EXISTING_RECOVERY_ONLY');});
}
for(const [k,v] of Object.entries({pending:true,backupBusy:true,writerIdle:false,claim:{},lockHeld:false,stable:false,successor:{},due:{state:'DIRTY'},phase:'STARTED'})){
 test('fence '+k,()=>{const f=fixture(),t=f.run();assert.throws(()=>f.cas({...f.s,[k]:v},t,'STAGE'),/BUSY/);});
}
test('lost acknowledgement reads same pointer; rollback preserves originals; no ABA',()=>{
 const f=fixture(),from=JSON.stringify(f.s),t=f.run(),after=f.cas(f.s,t,'STAGE');
 assert.equal(f.cas(after,t,'READBACK').outcome,'STAGED_ONLY');assert.equal(JSON.stringify(f.s),from);
 assert.throws(()=>f.cas(after,t,'STAGE'),/STALE/);
 const reverted=f.cas(after,t,'ROLLBACK');assert.equal(reverted.pointer,null);
 assert.equal(reverted.queueRaw,f.s.queueRaw);assert.deepEqual(reverted.clock,f.s.clock);
 assert.throws(()=>f.cas(reverted,t,'STAGE'),/STALE/);
});
test('same revision with changed source, renewal or ACK fails CAS',()=>{
 const f=fixture(),t=f.run();
 for(const change of [{source:{}},{controlSha:hash('renewed')},{clock:{...f.s.clock,positions:[0]}}])
  assert.throws(()=>f.cas({...f.s,...change},t,'STAGE'));
});
test('result arriving between prepare and stage',()=>{
 const f=fixture(),t=f.run();f.set('joint_market734_2026-12-30',{state:'STARTED'});
 assert.throws(()=>f.cas(f.s,t,'STAGE'),/RECHECK/);
});
test('expired control cannot be replaced by a valid daily grant',()=>{
 const f=fixture(),t=f.run();f.advance(1800000);assert.throws(()=>f.cas(f.s,t,'STAGE'),/BINDING/);
});
test('unapproved 2027 and yesterday',()=>{
 for(const d of ['2027-01-04','2026-12-29']){const f=fixture();f.grant.date=d;assert.throws(()=>f.run(),/DATE/);}
});
test('overlap remains rejected',()=>{
 const f=fixture();f.set('joint_rolling_policy_refs',[f.grant.policyRef,f.grant.policyRef]);assert.throws(()=>f.run(),/QUEUE/);
});
test('grant expiry and modified fallback list',()=>{
 const f=fixture();f.grant.expiresAt=0;assert.throws(()=>f.run(),/AUTHORITY/);
 const other=fixture();other.grant.originalWindows.pop();assert.throws(()=>other.run(),/SLOTS/);
});

test('admitted release attempted once per immutable slot',()=>{
 const f=fixture(),t=f.run();f.s.attempts=t.body.slots.map(w=>({slotSha:w.slotSha,status:'CLAIMED'}));
 assert.equal(f.run().outcome,'WAIT_OR_FALLBACK');
});
test('late journal stops withdrawal and readback',()=>{
 const f=fixture(),t=f.run(),s=f.cas(f.s,t,'STAGE');f.set('joint_market734_2026-12-30',{state:'PERSISTED'});
 for(const op of ['ROLLBACK','READBACK'])assert.throws(()=>f.cas(s,t,op),/RECHECK/);
});
test('duplicate physical UID cannot be carried over',()=>{
 const f=fixture();f.s.inventory[2].uid=f.s.inventory[1].uid;
 assert.throws(()=>f.run(),/UID/);
});
test('ACKed source window is not offered again',()=>{
 const f=fixture();f.s.clock.positions=[0];const r=f.run();
 assert.deepEqual(Array.from(r.body.slots,w=>w.route),['EARLY_KMB']);
});
test('corrupt FX response cannot substitute for the retained receipt',()=>{
 const f=fixture({ready:true});f.s.fxReceipt.rawRef.sha=hash('different');assert.throws(()=>f.run(),/FX_RECEIPT/);
});
test('three new private declarations and exact read-only dependency pins',()=>{
 const manifest=JSON.parse(file('confirmed-c15-day-slots734.json')),src=file(manifest.source),x=vm.createContext({});
 vm.runInContext(src,x);
 assert.equal(hash(src),manifest.fileSha256);
 assert.equal(Object.keys(x).length,3);
 for(const d of manifest.declarations){
  assert.equal(d.before,null);assert.equal(hash(String(x[d.name])),d.after);
  for(const dep of manifest.dependencies)assert.ok(!file(dep.path).includes('function '+d.name+'('));
 }
 for(const dep of manifest.dependencies)assert.equal(hash(file(dep.path)),dep.sha256);
 assert.doesNotMatch(src,/ScriptApp|UrlFetchApp|PropertiesService|\.setProperty\(|\.deleteProperty\(|\.publish\(|_ownerExecuteJointScheduledCashGas734_\(/);
});
