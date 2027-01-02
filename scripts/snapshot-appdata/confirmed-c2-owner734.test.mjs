import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
import crypto from 'node:crypto'
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),read=f=>fs.readFileSync(new URL('./'+f,import.meta.url),'utf8')
const modules=['confirmed-input-manifest','trigger-binding','confirmed-source-publication','confirmed-regular-operations',
 'confirmed-portable-backup','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c15-market-valuation734',
 'confirmed-c15-evidence-sweep734','confirmed-c15-dependency734','confirmed-c15-source-frontier734','confirmed-c15-reviewed-source-poll734','confirmed-c2-legacy-fence734','confirmed-c2-owner734']
const scripts=modules.map(f=>new vm.Script(read(f+'.gs.txt'),{filename:f}))
const day='2026-12-30',past='2026-12-29',start=Date.parse(day+'T07:30:00+09:00'),midnight=Date.parse('2026-12-31T00:00:00+09:00')
const handler='runConfirmedC15Dispatcher734',morning='runPortfolioMorningKrxBackfill0845',hourly='runPendingTradeSnapshotRebuild'
function fixture({shortNav=false,guardDays=0,mar=false,dates:givenDates,nav=true,closed=false,asOf=day,legacyPhase=null,legacyArchive=false,futureScope=false,financeRecovery=false,laterWindow=false,terminalRebind=false,deferredLegacy=false}={}){
 const day=asOf,past=new Date(Date.parse(day)-86400000).toISOString().slice(0,10),start=Date.parse(day+'T07:30:00+09:00'),midnight=Date.parse(day+'T23:59:59+09:00'),dates=givenDates||[day]
 const x=vm.createContext({console:{info(){},log(){}}});for(const sc of scripts)sc.runInContext(x)
 const c=x._confirmedInputCanonical_,h=a=>hash(c(a)),b={},files={},calls={batch:0,read:0,inspect:0,source:0,writer:0},t={now:start}
 const inv=[handler,'runConfirmedPortableBackup2230','ownerRefreshSingleWriterClock734'].map((handler,i)=>({uid:'uid'+i,handler,eventType:'CLOCK',source:''}))
 const cfg={epoch:'synthetic_test734',projectId:'project',cloudAppId:'cloud',identity:'test',packageSha:h(0),
  triggers:Object.fromEntries(inv.slice(0,2).map(({handler,...v})=>[handler,v]))}
 const root='confirmed_install_'+cfg.epoch+'_',ns=root+'c2_',put=(k,v)=>b[root+k]=JSON.stringify(v),props={
  getProperties(){calls.batch++;return {...b}},getProperty:k=>b[k]??null,setProperty(k,v){b[k]=v},deleteProperty(k){delete b[k]}}
 b.confirmed_install_config_v1=c(cfg)
 const env={hash,now:()=>t.now,projectId:()=>cfg.projectId,get:props.getProperty,withUserLock:f=>f(),
  find:name=>files[name]?[files[name]]:[],create:(name,text)=>files[name]={name,text,id:hash(name)},
  readAppData(ref){calls.read++;return files[ref.name]}}
 const issue=(k,o)=>x._issueJointCashRecord734_(env,cfg,k,o)
 const inputs={}
 for(const [k,data] of Object.entries({ledger:[],nav:[],fundUnits:[],fx:[],referenceData:{codeRows:[['000123','','ETF','','KRW','KR']]},closingPrices:[[past,'000123',0,0,0,'']]})){
  inputs[k]={schema:'test',revision:'1',origin:'test',asOf:past,marketDates:{KRX:past,US:null,FX:past},confirmed:true,data,contentSha:h(data)}
 }
 const bundle={generation:16,calculationVersion:'1',inputs},source=x._confirmedInputManifest_(bundle,hash).source
 const live={source,head:{revision:40,input:{seq:16},snapshot:{seq:25}},pending:false,snapshotGeneration:25}
 const state={rows:[],journal:[],digest:h('state'),generation:25}
 const port={lock:f=>f(),getHead:()=>live.head,getPending:()=>live.pending?{epoch:cfg.epoch}:null}
 const auth={inspect(){calls.inspect++;return structuredClone(live)},io:{lock:f=>f(),readCommittedInputs:()=>bundle,readState:()=>state},
  inspectRollback:()=>({pending:false,routeChanged:false,current:{...live,snapshotDigest:h(1),journalSha:h(2)}})}
 const planRef={sha:h('plan')},targetSha=h(inv),policySha=h('policy'),policyRef=issue('backup-policy',{expiresAt:midnight+guardDays*86400000}),
  controlRef=issue('control',{mode:'CONFIRMED',backupPolicyRef:policyRef,exclusionRef:issue('exclusion',{expiresAt:midnight+guardDays*86400000}),fenceRef:issue('fence',{expiresAt:midnight+guardDays*86400000})}),controlSha=controlRef.sha
 const win=(date,route,runDay)=>({date,route,operation:route,runDay,jobSha:h([date,route]),planSha:planRef.sha,authorized:true,
  costMs:60000,earliest:laterWindow&&runDay===day?start+14400000:Date.parse(runDay+'T06:00:00+09:00'),deadline:Date.parse(runDay+'T23:59:00+09:00'),
  expiresAt:midnight,fullRole:false,obligationSha:h([date,route]),lane:hourly})
 const windows=dates.map(d=>win(d,'C_JOINT_DATE',d))
 if(nav)windows.push({...win(day,'C_MARKET_DATE',day),...(shortNav?{deadline:midnight-3600000}:{}),lane:morning,sourceKind:'NAV',sameDayNavPoll734:true,navCodes:['F00002']})
 const oldFx={...win(past,'C_FX_DATE',past),lane:'runPortfolioCloseBackfill2210',fxPolicySha:h('mar')}
 if(mar)windows.push(oldFx)
 const workRef=issue('c15-work-734',{ownerReviewed:true,targetSha,policySha,source,expiresAt:midnight,auditAt:midnight,
  tasks:windows.map(w=>({...w,windowSha:h(w)}))})
 const restoreRef=issue('c15-restore-734',{source,head:live.head,ownerReviewed:true,backupReadback:true,restoreReadOnly:true,
  rawVerified:true,targetSha,seed:{},snapshotDigest:h(1),journalSha:h(2)})
 const a={sourceContinuityApproved:true,ownerApproved:true,windows,expiresAt:midnight,activation:{sha:h('act')},workRef,policySha,targetSha,
  active:planRef,policyRef:{sha:policySha},consumerSha:h('consumer'),registryRef:{sha:h('registry')},restoreRef,ref:{sha:h('a')}}
 const jobs=[{kind:'NAV',runDate:day,handler:morning,runDayStatus:'OPEN',providerOpenDates:closed?[]:[day],closed:[],
  sameDayObservation:true,navRetryOnCloseBackfill:true,providerCalendarEvidenceSha:h('provider-calendar'),navCalendarEvidenceSha:h('nav-calendar'),navObservationThrough:new Date(Date.parse(day)+86400000).toISOString().slice(0,10),from:day,to:day,code:'F00002'}]
 const owner={approval:a,controlSha,controlUntil:midnight,plan:{target:inv,targetSha},active:{eligible:true,planRef,
  plan:{jobs,rollingApproval:true,notBefore:futureScope?Date.parse(day+'T05:59:00+09:00'):start-1000},expiresAt:midnight}}
 const body={version:1,state:legacyPhase?'DIRTY':'CLEAN',generation:1,
  ...(legacyPhase?{dispatchPhase:legacyPhase,claimedAt:start-400000,view:{sourceSha:h(source)},job:h([windows[0].date,windows[0].lane,windows[0].planSha,windows[0].jobSha,h(source)])}:{})}
 const lease={outcome:'RENEWED',triggerVerified:true,mode:'CONFIRMED',operatingSchedules:2,controlSha,sourceGeneration:16,expiresAt:midnight}
 put('renew_uid_734',inv[2]);put('renew_receipt_734',lease)
 put('rolling_domestic_activation_'+planRef.sha,a.activation)
 b['confirmed_input_v1_'+cfg.epoch+'_head']=c(live.head)
 put('c15_projection_v1',{approvalSha:a.ref.sha,consumerSha:a.consumerSha,registryDigest:h(cfg.triggers),targetSha,headSha:h(live.head),sourceSha:h(source),sourceGeneration:16,changeVersion:1,expiresAt:midnight})
 put('control_ref',controlRef);put('c15_due_v1',{body,sha:h(body)});put('c15_work_ref',workRef)
 put('c15_owner_approval_ref',a.ref);put('c15_registry_ref',a.registryRef)
 put('joint_auto_kmb_'+day,{date:day});put('market_source_plan_ref',planRef)
 const ports={ownerIo:{listOwnerTriggers:()=>inv,hash,now:env.now,runNonce:()=>String(calls.inspect)},operatingIo:{scheduledBackupHoldReason:()=>false}}
 // Isolate external identity, authority and provider boundaries. Real trigger,
 // exact route, journal, canonical records, CAS and snapshot readback run here.
 Object.assign(x,{ScriptApp:{getScriptId:env.projectId},PropertiesService:{getScriptProperties:()=>props},
  _ownerControlRecordGasEnv1680_:()=>env,_confirmedInputGasPort_:()=>port,_confirmedInstalledPorts_:()=>ports,
  _confirmedC15OwnerState734_:()=>owner,_makeConfirmedInputAuthority_:()=>auth,_snapshotGasOwnerTriggerInventory_:()=>inv,
  _confirmedC15VerifyContinuity734_:(_p,_a,_c,r,v)=>v.source.sourceGeneration===r.source.sourceGeneration+1,_selectJointRollingDueDate734_:(_e,_c,_today,_retry,_archive,exact)=>({date:financeRecovery?exact:day,policy:{rolling:true,ref:{sha:h('joint-policy')}}}),
  _ownerRunScheduledMarketSourceGas734_(handler,event){
   assert.equal(x._confirmedC15ExactSource734_(event,handler).date,day);calls.source++
   return {outcome:'NOT_PUBLISHED'}
  },
  _jointHourlyNavReceiptHold734_:()=>null,
  _retryJointInitialAuthority734_(){calls.writer++
   return {date:day,outcome:'JOINT_CASH_EVIDENCE_HELD'}
  }})
 if(terminalRebind){
  const act='rolling_domestic_activation_'+planRef.sha,after={[act]:a.activation,control_ref:controlRef,c15_owner_approval_ref:a.ref},
   before={[act]:{sha:h('old-act')},control_ref:{sha:h('old-control')},c15_owner_approval_ref:{sha:h('old-approval')}}
  const grantRef=issue('c15-consumer-rebind-734',{scope:'C15_CONSUMER_ONLY_734',ownerApproved:true,approvalReceipt:'issue734-comment-1234567890',
   consumerSha:a.consumerSha,previousConsumerSha:h('old-consumer'),approvedAt:start-2000,expiresAt:start+1000,before})
  a.rebindGrantRef=grantRef
  const mark=issue('c15-rebind-intent-734',{grantRef,after})
  const receipt={version:1,intentRef:mark,grantRef,outcome:'COMMITTED',targetSha:h(after),controlRef,approvalRef:a.ref,observedAt:start-1000}
  put('c15_consumer_rebind_734',mark);put('c15_consumer_rebind_terminal_734',{body:receipt,sha:h(receipt)})
 }
 if(deferredLegacy){
  const deferred={position:0,claimSha:h('returned-dirty-claim'),headSha:h(live.head),sourceSha:h(live.source),sourceGeneration:16}
  const clock={workSha:workRef.sha,positions:[],retired:[],cooldowns:[[0,start-1000]],deferred}
  put('c15_clock_ack',{...clock,sha:h(clock)})
 }
 const transition=(ref,undo=false)=>x._c2Transition734_(env,cfg,props,port,ports,ref,undo)
 if(legacyArchive)put('archive_day_'+day+'_consent',{state:'STARTED'});
 if(financeRecovery)put('joint_auto_kmb_'+past,{date:past});
 const m=transition(),fw={...win(day,'C_MARKET_DATE',day),lane:morning,sourceKind:'NAV',navCodes:['F00002'],providerJobShas:jobs.map(h)},fr={...win(past,'C_JOINT_DATE',day),...(shortNav?{date:windows[0].date,jobSha:windows[0].jobSha,obligationSha:windows[0].obligationSha,deadline:midnight-3600000}:{}),supersedesWindowSha:h(windows[0])};
 const retryFx={...oldFx,lane:hourly,runDay:day,earliest:start,deadline:midnight-60000,provider:'KMB_MAR_2026',
  calendarSha:h('mar'),jointPolicySha:h('joint'),supersedesWindowSha:h(oldFx)}
 const grant=issue('c2-grant-734',{scope:'C2_EXACT_DATED_OBLIGATIONS_734',ownerApproved:true,approvalReceipt:'issue734-comment-1111111111',
  routeTransitionApproved:true,routeTransitionScope:'C2_ROUTE_POINTER_ONLY_734',preEffectRollbackApproved:true,legacyDrainReviewed:true,legacyDrainObservedAt:start,rawResume:true,backupStorePolicySha:policyRef.sha,approvedAt:start,notBefore:start,expiresAt:midnight,exact:m.exact,consumerSha:a.consumerSha,codeSha:m.codeSha,migrationSha:m.migrationSha,legacyRebindTerminalSha:m.rebindTerminalSha,legacyDeferredSha:m.deferred?.sha??null,
  ...(mar===true?{fxRecoveryScope:{scope:'C2_EXACT_KMB_MORNING_RECOVERY_734',ownerReviewed:true,providerCollectionAuthorized:true,
   financialPublicationAuthorized:false,planRef,activationRef:a.activation,policyRef:a.policyRef,consumerSha:a.consumerSha,
   windows:[{...retryFx,windowSha:h(retryFx)}]}}:{}),
  ...(legacyPhase?{legacyMigrationApproved:true,legacyClaimSha:m.legacy.claimSha}:{}),...(legacyArchive?{allowUnresolvedFinance:true}:{}),...(futureScope?{domesticSourceScope:{scope:'C2_EXACT_DOMESTIC_SOURCE_ONLY_734',ownerReviewed:true,providerCollectionAuthorized:true,financialPublicationAuthorized:false,planRef,activationRef:a.activation,policyRef:a.policyRef,consumerSha:a.consumerSha,windows:[{...fw,windowSha:h(fw)}]}}:{}),...(financeRecovery?{financeRecoveryScope:{scope:'C2_EXACT_FINANCE_RECOVERY_734',ownerReviewed:true,financialPublicationAuthorized:true,providerCollectionAuthorized:false,planRef,activationRef:a.activation,policyRef:a.policyRef,consumerSha:a.consumerSha,jointPolicySha:h('joint-policy'),windows:[{...fr,windowSha:h(fr)}]}}:{})})
 const router=transition(grant).change.after
 put('c2_route',router)
 const store=x._c2Store734_(env,cfg,props,port)
 const wake=()=>x.runConfirmedC15Dispatcher734({triggerUid:'uid0'})
 function save(phase='VERIFIED_READBACK',renew=true,exact=day){
  const nextSource={manifestSha:h(17),sourceGeneration:17},rows=[[exact,1]]
  const intent={date:exact,expectedSource:source,nextSource,policySha,reviewSha:h('r'),evidenceSha:h('e'),controlSha,
   impacts:[{date:exact,rowsSha:h(rows)}]}
  put('joint_market734_'+exact,{state:phase,intent,publicationSha:h('pub'),verifiedAt:t.now})
  if(phase==='STARTED')return
  live.source=nextSource;if(renew)put('renew_receipt_734',{...lease,sourceGeneration:17})
  if(phase!=='VERIFIED_READBACK')return
  state.rows=rows;state.journal=[{source:nextSource,dates:[exact],generation:25,batchSha:hash(JSON.stringify([{date:exact,rows}])),
   eventId:x._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',exact,nextSource,hash),outcome:'PERSISTED',payloadSha:h(1),beforeDigest:h(2),afterDigest:h(3)}]
 }
 return {x,env,cfg,ports,auth,policyRef,b,root,ns,props,port,calls,t,issue,put,h,store,wake,owner,live,save,state,transition,grant,m,day,start,midnight}
}
test('real physical entry, previous window missed, same-day early approved NAV still polls',()=>{
 const f=fixture({dates:[past,day]}),r=f.wake()
 assert.equal(r.lanes.source,'UNPUBLISHED');assert.equal(r.lanes.finance,'EXACT_SUCCESSOR_REQUIRED')
 f.t.now+=900000;f.wake();assert.equal(f.calls.source,1)
 f.t.now+=900000;f.wake();assert.equal(f.calls.source,2)
})
test('holiday and expired grants cannot acquire provider access',()=>{
 const f=fixture({closed:true});f.wake();assert.equal(f.calls.source,0)
 f.t.now=midnight;f.wake();assert.equal(f.calls.source,0)
})
test('journal persisted then verified after lost response, no second publication',()=>{
 const f=fixture({nav:false})
 f.x._retryJointInitialAuthority734_=()=>{f.calls.writer++;f.save('PERSISTED');throw Error('lost')}
 assert.equal(f.wake().lanes.finance,'RECONCILE_REQUIRED')
 f.t.now+=900000;assert.equal(f.wake().lanes.finance,'COMMITTED')
 f.save();assert.equal(f.wake().lanes.finance,'VERIFIED');assert.equal(f.calls.writer,1)
})
test('readback mismatch never acknowledges',()=>{
 const f=fixture({nav:false});f.x._retryJointInitialAuthority734_=()=>{f.save();f.state.rows=[];return {}}
 f.wake();assert.equal(f.store.load(f.store.take('finance')).phase,'WRITE_UNCERTAIN')
})
test('12 empty wakes use one local batch each',()=>{
 const f=fixture({nav:false,dates:[day]});delete f.b[f.root+'joint_auto_kmb_'+day]
 for(const l of ['source','finance','raw'])f.store.publish(f.store.take(l),{phase:'CLEAN'},midnight,midnight)
 const c={...f.calls}
 for(let i=0;i<12;i++)assert.equal(f.wake().outcome,'C2_IDLE')
 assert.deepEqual(f.calls,{...c,batch:c.batch+12})
})
function rawFixture(options){
 const f=fixture(options),{x,h,store,env,cfg,live,issue}=f,ext=new Map(),roots=[]
 function add(i){roots.push(issue('market-raw',{base64:Buffer.from('row'+i).toString('base64'),meta:{rawSha:hash('row'+i)}}))}
 for(let i=0;i<27;i++)add(i)
 let creates=0
 const backup={
  createVersionedEvidence(name,text){
   if(!ext.has(name)){ext.set(name,{name,text,version:'1'});if(name.includes('-object-'))creates++}
   assert.equal(ext.get(name).text,text)
   return {ref:{id:hash(name),name},stored:ext.get(name)}
  },
  read:r=>ext.get(r.name),
  verifyEvidenceVersions:files=>files.every(({ref,version})=>ext.get(ref.name)?.version===version)
 }
 const io={roots,controlChanged:()=>false,hash,hashBase64:s=>hash(Buffer.from(s,'base64')),read:env.readAppData,assertStable(){},
  backupStorePolicySha:f.policyRef.sha,deadline:start+330000}
 const step=()=>x._c2RawStep734_(env,cfg,store,store.take('raw'),h('archive'),live,backup,io,midnight)
 return {...f,step,backup,io,ext,add,creates:()=>creates}
}
test('27 objects with real portable restore, new arrival and version change',()=>{
 const f=rawFixture()
 assert.deepEqual([f.step().groups,f.step().groups,f.step().groups],[12,24,27])
 assert.equal(f.creates(),27);assert.equal(f.step().copies,0)
 f.add(28);assert.equal(f.step().copies,1);assert.equal(f.creates(),28)
 f.ext.values().next().value.version='2'
 assert.equal(f.step().kind,'C2_RAW_VERSION_DRIFT')
 const steps=[f.step(),f.step(),f.step()]
 assert.equal(steps.at(-1).restoreVerified,true);assert.equal(steps.reduce((n,s)=>n+s.copies,0),1);assert.equal(f.creates(),28)
})
test('interrupted external response, changed capture, restore tamper fail closed',()=>{
 const f=rawFixture(),write=f.backup.createVersionedEvidence
 f.backup.createVersionedEvidence=(...args)=>{write(...args);throw Error('lost')}
 assert.throws(f.step,/lost/);assert.equal(f.creates(),1)
 assert.equal(f.step().kind,'C2_RAW_BUSY');f.t.now+=380000;f.io.deadline+=380000;f.backup.createVersionedEvidence=write
 f.io.controlChanged=()=>true;assert.throws(f.step,/DRIFT/)
 f.io.controlChanged=()=>false;assert.equal(f.step().groups,12);assert.equal(f.creates(),12)
 f.backup.read=()=>({name:'wrong',text:'bad'});assert.throws(f.step,/RESTORE/)
 assert.notEqual(f.store.load(f.store.take('raw')).phase,'RESTORED')
})
test('control and competing CAS cannot overwrite, lost setter ACK read back exactly',()=>{
 const f=fixture(),{store,props,put}=f,s=store.take('source')
 const set=props.setProperty;props.setProperty=(...a)=>{set(...a);throw Error('lost')}
 const next=store.publish(s,{phase:'READY'},start,midnight)
 assert.throws(()=>store.publish(s,{phase:'READY'},start,midnight),/CAS/)
 put('control_ref',{sha:f.h('drift')})
 assert.throws(()=>store.publish(next,{phase:'READY'},start,midnight),/CAS/)
})
test('pre-switch reverse image only before head movement, UID and lock',()=>{
 const f=fixture()
 assert.equal(f.transition(f.grant,true).change.after,null)
 assert.throws(()=>f.x.runConfirmedC15Dispatcher734({triggerUid:'bad'}),/UID/)
 f.env.withUserLock=()=>{throw Error('busy')};f.wake();assert.equal(f.calls.writer,0)
 f.env.withUserLock=g=>g();f.wake();assert.throws(()=>f.transition(f.grant,true),/RECONCILE/)
})
test('archive side receipts and ambiguous STARTED never issue a second claim',()=>{
 for(const key of ['consent','publish','save']){
  const f=fixture();f.put('archive_day_'+day+'_'+key,{state:'STARTED'})
  assert.equal(f.wake().lanes.finance,'ARCHIVE_HELD');assert.equal(f.calls.writer,0)
 }
 const f=fixture();f.save('STARTED');f.wake();assert.equal(f.calls.writer,0)
})
test('denied, transient, holiday, unpublished have separate retry semantics',()=>{
 const f=fixture()
 for(const [code,status,delay] of [[403,'DENIED',null],[401,'DENIED',null],[429,'RATE_LIMIT',7200000],[503,'TRANSIENT',3600000],['CLOSED','CLOSED',null],['UNPUBLISHED','UNPUBLISHED',1200000]]){
  const result=f.x._c2SourceResult734_(null,null,null,{}, {status:code},null)
  assert.equal(result[0],status);assert.equal(result[1],delay)
 }
})
test('physical backup verifies finance first then resumes RAW from the C dispatcher',()=>{
 const f=rawFixture(),{x,cfg,ports,live,io,backup,h}=f
 const owner=Object.assign(ports.ownerIo,{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),
  readBackupPolicy:()=>({seed:{}}),openExternalBackup:()=>backup,readBackupEvidenceCapture:()=>io})
 x._saveConfirmedPortableBackup_=()=>({head:live.head,backupReadback:true,restoreReadOnly:true,archiveSha:h('archive')})
 x.console={log(){},info(){}}
 const receipt=x._runConfirmedScheduledBackup_(cfg,owner,f.auth,{triggerUid:'uid1'})
 assert.equal(receipt.backupReadback,true);assert.equal(f.creates(),12)
 f.t.now+=910000
 assert.equal(f.wake().lanes.raw.groups,24)
 f.t.now+=910000
 assert.equal(f.wake().lanes.raw.restoreVerified,true);assert.equal(f.creates(),27)
})
test('archive fallback disabled on C2 even if policy expires inside admission',()=>{
 const f=fixture({nav:false});let archives=0
 f.x._retryJointInitialAuthority734_=()=>({outcome:'JOINT_CASH_PREDECESSOR_POLICY_EXPIRED',date:day})
 f.x._ownerRunScheduledExpiredArchive734_=()=>{archives++}
 f.wake();assert.equal(archives,0);assert.equal(f.store.load(f.store.take('finance')).phase,'WRITE_UNCERTAIN')
})
test('pending, control change, and bad source pins cannot issue a new financial claim',()=>{
 for(const k of ['pending','renew','consumer']){
  const f=fixture()
  if(k==='pending')f.live.pending=true
  if(k==='renew')f.put('renew_receipt_734',{triggerVerified:false})
  if(k==='consumer')f.owner.approval.consumerSha=f.h(123)
  f.wake();assert.equal(f.calls.writer,0);assert.equal(f.calls.source,0)
 }
})
test('result returned before publication defers, exact successful snapshot re-read once',()=>{
 const f=fixture({nav:false})
 assert.equal(f.wake().lanes.finance,'WAIT')
 f.x._retryJointInitialAuthority734_=()=>{f.calls.writer++;f.save('VERIFIED_READBACK',false);return {date:day,outcome:'VERIFIED_READBACK'}}
 f.t.now+=910000
 f.wake();assert.equal(f.calls.writer,2)
 assert.equal(f.store.load(f.store.take('finance')).phase,'VERIFIED')
 f.t.now+=910000;f.wake();assert.equal(f.calls.writer,2)
})
test('FX authorization cannot convert a closed day, expiry or TWAP to MAR',()=>{
 const f=fixture(),{x,h,owner,env,cfg}=f
 const w={...owner.approval.windows[0],route:'C_FX_DATE',operation:'C_FX_DATE',lane:'runPortfolioCloseBackfill2210',fxPolicySha:h('fx')}
 const job={...w,windowSha:h(w)},review={...owner.approval,windows:[w]}
 const p={provider:'KMB_MAR_2026',observationScope:'EXACT_DATED_MAR_SOURCE_ONLY_734',policySha:h('fx'),expiresAt:midnight}
 let calendarStatus='OPEN'
 x._readScheduledRollingKmbPolicy734_=()=>p;x._rollingKmbDay734_=()=>({body:{calendarStatus}})
 const route=()=>x._confirmedC15Route734_(env,cfg,job,owner.active,review)
 assert.equal(route().mode,'C_FX_DATE');calendarStatus='CLOSED';assert.equal(route(),null)
 calendarStatus='OPEN';p.expiresAt=start;assert.equal(route(),null)
 p.expiresAt=midnight;p.provider='TWAP';assert.equal(route(),null)
})
test('manifest pins every candidate declaration and its required mixed overlay',()=>{
 const f=fixture(),manifest=JSON.parse(read('confirmed-c2-owner734.json'))
 const clean=vm.createContext({});for(const sc of scripts)sc.runInContext(clean)
 assert.equal(hash(read('confirmed-c2-owner734.gs.txt')),manifest.fileSha)
 for(const item of manifest.functions)assert.equal(hash(String(clean[item.name]).replace(/\r\n/g,'\n')),item.sha,item.name)
 for(const [name,dep] of Object.entries(manifest.dependencies))assert.equal(hash(String(clean[name]).replace(/\r\n/g,'\n')),dep.sha,name)
 assert.equal(f.calls.writer,0)
})
test('expired pre-entry claim can retire, entered unknown claim cannot',()=>{
 for(const phase of ['PREPARED','WRITE_UNCERTAIN']){
  const f=fixture({nav:false}),w=f.owner.approval.windows[0]
  const intent={key:f.h([f.h(w),w.obligationSha,w.date,w.route]),grant:f.store.take('finance').router.id,leaseEnd:start-1}
  f.store.publish(f.store.take('finance'),{phase,intent,entries:{}},start,midnight)
  assert.equal(f.wake().lanes.finance,phase==='PREPARED'?'PREPARED_RETIRED':'RECONCILE_ONLY')
  f.t.now+=900000;f.wake();assert.equal(f.calls.writer,phase==='PREPARED'?1:0)
 }
})
test('read-only migration preserves both dates and rejects stale permit after drift',()=>{
 const f=fixture({dates:[past,day]});delete f.b[f.ns+'route']
 const before=JSON.stringify(f.b),m=f.transition()
 assert.equal(m.dates.map(x=>x.date).join(','),[past,day].join(','))
 assert.equal(m.dates.every(d=>d.proof===null),true);assert.equal(JSON.stringify(f.b),before)
 f.put('archive_day_'+day+'_consent',{state:'STARTED'})
 assert.equal(f.transition().eligible,false);assert.throws(()=>f.transition(f.grant),/RECONCILE|GRANT|TRANSITION_DRIFT/)
})
test('root survives loss of budget and resumes before independent arrivals',()=>{
 const f=rawFixture(),read=f.io.read
 f.io.read=r=>{f.t.now+=45000;return read(r)}
 const one=f.step()
 assert.ok(one.groups>0&&one.groups<12);assert.equal(one.restoreVerified,false)
 f.add(99);f.io.deadline=f.t.now+330000;assert.ok(f.step().groups>one.groups)
})

test('2027 approved non-FX source proceeds while no 2027 FX contract is invented',()=>{
 const held=fixture({asOf:'2027-01-04'});held.wake();assert.equal(held.calls.source,0);
 const f=fixture({asOf:'2027-01-04',dates:['2026-12-31'],nav:false,futureScope:true});
 const r=f.wake();assert.equal(r.lanes.source,'UNPUBLISHED');assert.equal(f.calls.source,1);assert.equal(f.calls.writer,0);
 const grant=f.x._readJointCashRecord734_(f.env,f.cfg,f.grant,'c2-grant-734'),w=grant.domesticSourceScope.windows[0];
 assert.equal(f.x._c2ExactDomesticScope734_(f.env,f.cfg,f.owner.active,f.owner.approval,grant,{...w,route:'C_FX_DATE'}),null);
});
test('legacy prepared and uncertain entered claims are migrated independently; old entered finance cannot reissue',()=>{
 for(const phase of ['PREPARED','ENTERED']){
  const f=fixture({legacyPhase:phase,dates:[past,day]});
  const r=f.wake();assert.equal(r.lanes.source,'UNPUBLISHED');
  assert.equal(f.calls.source,1);assert.equal(f.calls.writer,0);
  assert.equal(r.lanes.finance,phase==='ENTERED'?'LEGACY_FINANCE_RECONCILE_ONLY':'EXACT_SUCCESSOR_REQUIRED');
  assert.equal(f.m.legacy.kind,phase==='ENTERED'?'FINANCE_UNCERTAIN':'PREPARED_UNENTERED');
  assert.equal(JSON.parse(f.b[f.root+'c15_due_v1']).body.state,'DIRTY');
 }
});
test('reviewed legacy uncertain archive permits independent source, never finance',()=>{
 const f=fixture({legacyArchive:true});assert.equal(f.m.eligible,false);assert.equal(f.m.sourceRawEligible,true);
 const r=f.wake();assert.equal(r.lanes.source,'UNPUBLISHED');assert.equal(r.lanes.finance,'LEGACY_FINANCE_RECONCILE_ONLY');assert.equal(f.calls.writer,0);
});
test('lost source response enters exact proof reconciliation with bounded retry rather than terminal UNKNOWN',()=>{
 const f=fixture();let attempts=0;f.x._ownerRunScheduledMarketSourceGas734_=()=>{attempts++;throw Error('lost')};
 assert.equal(f.wake().lanes.source,'RECONCILE_REQUIRED');
 f.t.now+=910000;assert.equal(f.wake().lanes.source,'SOURCE_RECONCILE');
 let state=f.store.load(f.store.take('source'));assert.equal(Object.values(state.entries)[0].state,'READBACK_REQUIRED');
 f.t.now+=1210000;f.x._ownerRunScheduledMarketSourceGas734_=()=>{attempts++;return {outcome:'NOT_PUBLISHED'}};
 assert.equal(f.wake().lanes.source,'UNPUBLISHED');assert.equal(attempts,2);
});
test('normal five-minute lease refresh changes CAS binding but not no-due scope, 12 local wakes',()=>{
 const f=fixture({nav:false});
 for(const l of ['source','finance','raw'])f.store.publish(f.store.take(l),{phase:'CLEAN'},f.start+7200000,f.start+300000,f.start+7200000);
 const initial=f.store.take('source').fence;const c={...f.calls};
 for(let i=0;i<12;i++){
  f.t.now+=250000;const lease=JSON.parse(f.b[f.root+'renew_receipt_734']);
  f.put('renew_receipt_734',{...lease,expiresAt:f.t.now+300000,outcome:i%2?'RENEWED':'UNCHANGED_NOT_DUE'});
  const projection=JSON.parse(f.b[f.root+'c15_projection_v1']);f.put('c15_projection_v1',{...projection,expiresAt:f.t.now+300000});
  assert.equal(f.wake().outcome,'C2_IDLE');
 }
 assert.deepEqual(f.calls,{...c,batch:c.batch+12});assert.notEqual(f.store.take('source').fence,initial);
});
test('fresh exact recovery scope replaces only prior elapsed attempt, with underlying policy unchanged',()=>{
 const f=fixture({dates:[past,day],nav:false,financeRecovery:true});
 const g=f.x._readJointCashRecord734_(f.env,f.cfg,f.grant,'c2-grant-734'),w=g.financeRecoveryScope.windows[0];
 const work=f.x._readJointCashRecord734_(f.env,f.cfg,f.owner.approval.workRef,'c15-work-734');
 assert.equal(f.x._c2ExactFinanceRecovery734_(f.env,f.cfg,f.owner.active,f.owner.approval,g,w,work).targetDate,past);
 assert.equal(f.x._c2ExactFinanceRecovery734_(f.env,f.cfg,f.owner.active,f.owner.approval,g,{...w,date:day},work),null);
 f.x._retryJointInitialAuthority734_=()=>{f.calls.writer++;return {date:past,outcome:'JOINT_CASH_EVIDENCE_HELD'}};
 const result=f.wake();assert.equal(result.lanes.finance,'WAIT');assert.equal(f.calls.writer,1);
 const other=fixture({dates:[past,day],nav:false,financeRecovery:true});
 other.x._selectJointRollingDueDate734_=()=>({date:past,policy:{rolling:true,ref:{sha:other.h('different-policy')}}});
 assert.ok(['EXACT_SUCCESSOR_REQUIRED','ROUTE_HELD'].includes(other.wake().lanes.finance));assert.equal(other.calls.writer,0);
});
test('lost NAV response reuses immutable market-source-result without impossible self receipt SHA',()=>{
 const f=fixture(),spec={kind:'NAV',code:'F00002',from:day,to:day},id=f.h(spec),source=f.live.source;
 const sourceReceipt=f.issue('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false,planSha:f.owner.active.planRef.sha,jobSha:id,job:spec,source,observedAt:f.start});
 const rows=[[day,'F00002','KB',100,day,'',0,'','KB_VALUE_ST']];
 const extract={kind:'nav',sourceDate:day,rawSha:f.h('raw'),receiptSha:sourceReceipt.sha,provider:'KB_VALUE_ST',confirmed:true,sourceEvidenceVerified:true,rows,rowsSha:f.h(rows)};
 const replay=f.issue('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,jobSha:id,receiptSha:sourceReceipt.sha,source,extracts:[extract],reviewSha:f.h({source,receiptSha:sourceReceipt.sha,extracts:[extract]})});
 f.put('market_source_'+id,sourceReceipt);f.put('market_replay_'+id,replay);
 f.x._ownerIssueMarketDateExtracts734_(f.env,f.cfg,replay,source);
 const route={handler:morning,mode:'C_MARKET_DATE',targetDate:day,sourceKind:'NAV',navCodes:['F00002'],navJobs:[{code:'F00002',date:day,jobSha:id}]};
 assert.equal(f.x._c2RetainedSource734_(f.env,f.cfg,f.auth,f.owner.active,route,source),true);
 f.put('market_replay_'+id,{...replay,sha:f.h('other')});assert.equal(f.x._c2RetainedSource734_(f.env,f.cfg,f.auth,f.owner.active,route,source),false);
});
test('3-hour no-work actual dispatcher replay with 36 ordinary control refreshes, bounded hourly audits',()=>{
 const f=fixture({nav:false,laterWindow:true});const initial=f.wake();
 assert.equal(initial.lanes.finance,'NO_DUE');assert.equal(f.store.take('finance').head.due,f.start+14400000);
 const before={...f.calls};let idle=0,checked=0;
 for(let i=1;i<=36;i++){
  f.t.now+=300000;const lease=JSON.parse(f.b[f.root+'renew_receipt_734']);f.put('renew_receipt_734',{...lease,expiresAt:f.t.now+420000,outcome:i%2?'RENEWED':'UNCHANGED_NOT_DUE'});
  if(i%3===0){const r=f.wake();if(r.outcome==='C2_IDLE')idle++;else checked++;}
 }
 assert.equal(idle+checked,12);assert.equal(f.calls.writer,0);assert.equal(f.calls.source,0);
 console.log('C2_REALISTIC_IDLE',JSON.stringify({wakes:12,leaseRenewals:36,idle,verifiedAuditWakes:checked,remoteImmutableReads:f.calls.read-before.read,authorityInspections:f.calls.inspect-before.inspect,providerCalls:0,writes:0}));assert.ok(idle>=8);
});
test('exact domestic close receipt and retained FX pin read back without a provider call',()=>{
 const f=fixture(),source=f.live.source,session={date:day,status:'OPEN',verified:true,evidenceSha:f.h('session')},contract=f.h('NH-contract');
 f.owner.active.plan.jobs.push({kind:'CLOSE',runDate:day,handler:'runDailyPortfolioClose1900',targetDate:day,runDayStatus:'OPEN',session,nhContractSha:contract,nhUnadjustedReviewed:true});
 const spec={kind:'CLOSE',date:day,codes:['000123'],sessionSha:session.evidenceSha,nhContractSha:contract},id=f.h(spec);
 const receipt=f.issue('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false,planSha:f.owner.active.planRef.sha,jobSha:id,job:spec,source,observedAt:f.start,result:{outcome:'SOURCE_ONLY'}});
 const rows=[[day,'000123',0,100,0,'NH_CLOSE']],extract={kind:'closingPrices',sourceDate:day,rawSha:f.h('rawClose'),receiptSha:receipt.sha,provider:'NH_REGULAR_CLOSE',confirmed:true,sourceEvidenceVerified:true,rows,rowsSha:f.h(rows)};
 const replay=f.issue('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,jobSha:id,receiptSha:receipt.sha,source,extracts:[extract],reviewSha:f.h({source,receiptSha:receipt.sha,extracts:[extract]})});
 f.put('market_source_'+id,receipt);f.put('market_replay_'+id,replay);f.x._ownerIssueMarketDateExtracts734_(f.env,f.cfg,replay,source);
 const route={handler:'runDailyPortfolioClose1900',mode:'C_MARKET_DATE',targetDate:day,sourceKind:'CLOSE'};
 assert.equal(f.x._c2RetainedSource734_(f.env,f.cfg,f.auth,f.owner.active,route,source),true);
 assert.equal(f.calls.source,0);
 const bytes=Buffer.from('synthetic official MAR'),calendar=f.h('FX-calendar'),fxPolicy=f.h('FX-policy');
 f.x._dec18KmbGasCodec734_=()=>({decodeRaw:s=>Buffer.from(s,'base64'),hashBytes:b=>hash(b)});
 const fx=f.issue('kmb-fx-source',{target:day,scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',calendarEvidenceSha:calendar,expectedSource:source,base64:bytes.toString('base64'),responseBytes:bytes.length,rawSha:hash(bytes)});
 f.put('joint_auto_kmb_'+day,{date:day,policyRef:{sha:fxPolicy},rawRef:fx,dateProofRef:{sha:calendar},observedSource:source});f.put('backup_standalone_'+fx.sha,fx);
 const fxRoute={mode:'C_FX_DATE',targetDate:day,fxPolicySha:fxPolicy};
 assert.equal(f.x._c2RetainedSource734_(f.env,f.cfg,f.auth,f.owner.active,fxRoute,source),true);
 assert.equal(f.x._c2RetainedSource734_(f.env,f.cfg,f.auth,f.owner.active,{...fxRoute,targetDate:past},source),false);assert.equal(f.calls.source,0);
});
test('one integrated selection installs all 29 declarations, not intermediate six-function deployment',()=>{
 const m=JSON.parse(read('confirmed-c2-owner734.json')),sel=m.integratedSelection;
 const base=vm.createContext({}),future=vm.createContext({});
 const baseModules=['confirmed-owner-kmb-collector','confirmed-input-manifest','trigger-binding','confirmed-source-publication','confirmed-regular-operations','confirmed-portable-backup','confirmed-c-process734-c15','confirmed-operating-entry','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner','confirmed-c15-dependency734','confirmed-c15-market-valuation734','confirmed-c15-predecessor-receipt734','confirmed-c15-evidence-sweep734'];
 for(const n of baseModules)for(const g of [base,future])vm.runInContext(read(n+'.gs.txt'),g);
 for(const n of ['confirmed-c15-source-frontier734','confirmed-c15-reviewed-source-poll734','confirmed-c2-legacy-fence734','confirmed-c2-owner734'])vm.runInContext(read(n+'.gs.txt'),future);
 // Actual server still has the original input authority port (no bounded generation lookup).
 const livePort=vm.createContext({});vm.runInContext(read('confirmed-input-authority.gs.txt'),livePort);
 vm.runInContext(String(livePort._confirmedInputGasPort_),base);
 assert.equal(sel.declarations.length,29);assert.equal(new Set(sel.declarations.map(x=>x.name)).size,29);
 for(const x of sel.declarations){
  assert.equal(base[x.name]?hash(String(base[x.name])):null,x.before,x.name);
  assert.equal(hash(String(future[x.name])),x.after,x.name);
  vm.runInContext(String(future[x.name]),base);
 }
 for(const x of sel.declarations)assert.equal(hash(String(base[x.name])),x.after,x.name);
 assert.equal(typeof base._c2Transition734_,'function');
 assert.equal(hash(String(base._runConfirmedC15Owner734_)),m.dependencies._runConfirmedC15Owner734_.sha);
});
test('semantic migration grant survives ordinary valid lease and control renewal; exact CAS still required',()=>{
 const f=fixture();delete f.b[f.ns+'route'];
 const initial=f.transition(),old=JSON.parse(f.b[f.root+'renew_receipt_734']),priorCtl=JSON.parse(f.b[f.root+'control_ref']);
 const original=f.x._readJointCashRecord734_(f.env,f.cfg,priorCtl,'control');
 const current=f.issue('control',{backupPolicyRef:original.backupPolicyRef,exclusionRef:original.exclusionRef,fenceRef:original.fenceRef,renewed:true});
 f.put('control_ref',current);f.owner.controlSha=current.sha;
 f.put('renew_receipt_734',{...old,controlSha:current.sha,expiresAt:f.start+600000});
 const p=JSON.parse(f.b[f.root+'c15_projection_v1']);f.put('c15_projection_v1',{...p,expiresAt:f.start+600000});
 const next=f.transition();assert.equal(next.migrationSha,initial.migrationSha);assert.notEqual(next.beforeSha,initial.beforeSha);
 assert.equal(f.transition(f.grant).eligible,true);
 const r=f.x._c2CommitRoute734_(f.env,f.cfg,f.props,f.port,f.ports,f.grant);assert.equal(r.outcome,'C2_ROUTE_COMMITTED_READBACK');assert.equal(r.financialWrites,0);
 const back=f.x._c2CommitRoute734_(f.env,f.cfg,f.props,f.port,f.ports,f.grant,true);assert.equal(back.outcome,'C2_ROUTE_ROLLED_BACK_READBACK');assert.equal(f.b[f.ns+'route'],undefined);
});
test('route transition refuses volatile drift between proof and lock, recovers lost setter response by exact readback',()=>{
 const f=fixture();delete f.b[f.ns+'route'];let called=false;
 f.env.withUserLock=body=>{if(!called){called=true;f.put('renew_receipt_734',{...JSON.parse(f.b[f.root+'renew_receipt_734']),expiresAt:f.start+600000});}return body()};
 assert.throws(()=>f.x._c2CommitRoute734_(f.env,f.cfg,f.props,f.port,f.ports,f.grant),/SWITCH_DRIFT/);assert.equal(f.b[f.ns+'route'],undefined);
 f.env.withUserLock=body=>body();const setter=f.props.setProperty;f.props.setProperty=(...a)=>{setter(...a);throw Error('lost')};
 assert.equal(f.x._c2CommitRoute734_(f.env,f.cfg,f.props,f.port,f.ports,f.grant).outcome,'C2_ROUTE_COMMITTED_READBACK');
 assert.equal(f.calls.writer,0);
});
test('old invocation holding pre-switch first batch cannot enter or change legacy due index after C2 pointer',()=>{
 const f=fixture(),oldBatch={...f.b};delete oldBatch[f.ns+'route'];
 f.x.Utilities={newBlob:s=>({getBytes:()=>Buffer.from(s)}),getUuid:()=> 'fixture'};
 f.x.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})};
 const io=f.x._confirmedC15GasPorts734_(f.cfg,f.owner.plan,{hash:f.env.hash,firstBatch:()=>oldBatch});
 assert.throws(()=>io.batch(f.root+'c15_due_v1'),/C15_ROUTE_RETIRED/);
 let entered=0;assert.equal(io.tryLock(()=>entered++),null);assert.equal(entered,0);
 const original=f.b[f.root+'c15_due_v1'];assert.throws(()=>io.set(f.root+'c15_due_v1','{}'),/C15_PROPERTY/);assert.equal(f.b[f.root+'c15_due_v1'],original);
});

test('actual CLEAN due with retained rebind terminal and deferred witness permits exact cutover without deleting evidence',()=>{
 const f=fixture({terminalRebind:true,deferredLegacy:true,nav:false})
 const old=f.b[f.root+'c15_clock_ack'],mark=f.b[f.root+'c15_consumer_rebind_734'],terminal=f.b[f.root+'c15_consumer_rebind_terminal_734']
 assert.equal(f.m.eligible,true);assert.equal(f.m.legacy.kind,'CLEAN')
 assert.equal(f.m.deferred.resolved,false);assert.equal(f.m.deferred.anchorVerified,true)
 assert.equal(f.m.rebindTerminalSha,JSON.parse(terminal).sha)
 assert.equal(f.transition(f.grant,true).change.after,null)
 f.wake()
 assert.equal(f.b[f.root+'c15_clock_ack'],old);assert.equal(f.b[f.root+'c15_consumer_rebind_734'],mark)
 assert.equal(f.b[f.root+'c15_consumer_rebind_terminal_734'],terminal)
 assert.equal(f.calls.writer,1)
})
test('missing, corrupt, wrong approval or altered rebind terminal fails closed',()=>{
 for(const mode of ['missing','corrupt','wrongApproval','wrongIntent']){
  const f=fixture({terminalRebind:true});delete f.b[f.ns+'route']
  const key=f.root+'c15_consumer_rebind_terminal_734',v=JSON.parse(f.b[key])
  if(mode==='missing')delete f.b[key]
  else {if(mode==='corrupt')v.sha=f.h('corrupt')
   if(mode==='wrongApproval'){v.body.approvalRef={sha:f.h('wrong')};v.sha=f.h(v.body)}
   if(mode==='wrongIntent'){v.body.intentRef={sha:f.h('wrong')};v.sha=f.h(v.body)}
   f.b[key]=JSON.stringify(v)}
  assert.throws(()=>f.transition(),/C2_MIGRATION_REBIND/);assert.equal(f.calls.writer,0)
 }
})
test('deferred marker is not a completion and a stale anchor or dirty claim cannot open new route',()=>{
 for(const mode of ['anchor','dirty','position','hash']){
  const f=fixture({deferredLegacy:true});delete f.b[f.ns+'route']
  const k=f.root+'c15_clock_ack',v=JSON.parse(f.b[k]);delete v.sha
  if(mode==='anchor')v.deferred.headSha=f.h('stale')
  if(mode==='position')v.deferred.position=1000
  if(mode==='hash')v.deferred.claimSha='wrong'
  f.b[k]=JSON.stringify({...v,sha:f.h(v)})
  if(mode==='dirty'){const d=JSON.parse(f.b[f.root+'c15_due_v1']).body;d.state='DIRTY';f.put('c15_due_v1',{body:d,sha:f.h(d)})}
  assert.throws(()=>f.transition(),/C2_MIGRATION_DEFERRED/);assert.equal(f.calls.writer,0)
 }
})
test('changing either historical marker after cutover invalidates grant, not an ACK',()=>{
 for(const mode of ['terminal','deferred']){
  const f=fixture({terminalRebind:true,deferredLegacy:true,nav:false})
  if(mode==='terminal'){const v=JSON.parse(f.b[f.root+'c15_consumer_rebind_terminal_734']);v.body.observedAt-=1;v.sha=f.h(v.body);f.put('c15_consumer_rebind_terminal_734',v)}
  else{const {sha,...v}=JSON.parse(f.b[f.root+'c15_clock_ack']);v.deferred.claimSha=f.h('another');f.put('c15_clock_ack',{...v,sha:f.h(v)})}
  f.wake();assert.equal(f.calls.writer,0)
 }
})

// Physical trigger, release, C2 lanes, KMB selector, exact calendar and witness
// validator are real. Mock immutable policy transport, owner and network only.
function recovery(change={},asOf=day){
 const f=fixture({mar:true,nav:false,dates:[past,day],asOf}),{x,h,live,start,midnight,owner,issue,put}=f
 const target=new Date(Date.parse(asOf)-86400000).toISOString().slice(0,10),planRef=owner.active.planRef
 const fxPolicyRef={sha:h('mar')},ref={sha:h('joint')}
 const supplier={firstObservationDate:asOf,lastObservationDate:asOf,calendarEvidenceSha:fxPolicyRef.sha}
 const p={yearEnd:true,rolling:true,ref,body:{scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',unstartedRetryScope:'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY',
  routes:[hourly],planRefs:[planRef],fxPolicyRef,notBefore:start,expiresAt:midnight,draft:{targets:[{date:target,suppliers:{KMB_MAR_2026:supplier}}]}}}
 const policy={policySha:fxPolicyRef.sha,provider:'KMB_MAR_2026',observationScope:'EXACT_DATED_MAR_SOURCE_ONLY_734',expiresAt:midnight,days:[{runDate:target,calendarStatus:'OPEN'}],...change}
 const bytes=Buffer.from('synthetic MAR response')
 vm.runInContext(read('confirmed-owner-fx-publication734.gs.txt'),x)
 const collect=x._ownerCollectReviewedKmbFx734_
 Object.assign(x,{_jointRollingAdmittedPolicies734_:()=>[p],_jointYearEndPolicy734_:()=>p,_jointRollingTargetPlans734_:()=>({closingPrices:planRef}),
  _verifyRollingKmbPolicyRef734_:()=>policy,_dec18KmbGasCodec734_:()=>({decodeRaw:s=>Buffer.from(s,'base64'),hashBytes:hash}),
  _jointCashPolicy734_:()=>null,_readActiveRollingDomesticPlan734_:()=>owner.active,_rollingPublicationConsumerSha734_:()=>owner.approval.consumerSha,
  Utilities:{formatDate:()=>asOf},UrlFetchApp:{fetch:()=>({getResponseCode:()=>f.response.httpStatus,getHeaders:()=>f.response.headers||{}})},
  _ownerCollectReviewedKmbFx734_(_env,_ports,_a,_control,request,_fetch,_encode,_hash,pin){
   assert.equal(request.target,target)
   f.calls.source++
   const transport=(_target,_existing,_closed,retain)=>{
    if(f.response?.httpStatus)return _fetch(target,[],[],()=>{})
    if(f.response)return {status:f.response.outcome}
    const meta={target,observedAt:new Date(f.t.now).toISOString(),first:past,rawSha:hash(bytes),responseBytes:bytes.length,sourceMode:'KMB_DATED_HTML_MAR_2026'}
    retain(bytes,meta);return {...meta,status:'APPEND_CANDIDATE_ONLY'}
   }
   const result=collect(_env,_ports,_a,_control,request,transport,b=>b.toString('base64'),_hash,pin)
   if(f.lost)throw Error('lost response')
   return result
  }})
 put('joint_rolling_policy_refs',[ref])
 f.env.set=f.props.setProperty
 f.ports.cfg=f.cfg
 Object.assign(f.ports.ownerIo,{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true})})
 Object.assign(f.ports.operatingIo,f.ports.ownerIo)
 return Object.assign(f,{p,supplier})
}
test('release v2: no legacy migration per due, one owner read per stable wake, live expiry still enforced',()=>{
 const f=fixture({nav:false,laterWindow:true,terminalRebind:true,deferredLegacy:true})
 let count=0
 assert.doesNotMatch(String(f.x._c2Owner734_),/_c2Migration734_/)
 f.x._confirmedC15OwnerState734_=()=>{count++;return f.owner}
 assert.equal(f.wake().lanes.finance,'NO_DUE');assert.equal(count,1)
 const r=JSON.parse(f.b[f.ns+'route']);assert.ok(Buffer.byteLength(JSON.stringify(r))<=8192)
 r.release.pins=f.h('forgery');f.put('c2_route',r)
 assert.equal(f.wake().lanes.source,'C2_GRANT');assert.equal(f.calls.writer,0)
})
test('release v2: old unstarted 29 finance does not block exact 29 FX recovery on 30 or trigger duplicate',()=>{
 const f=recovery()
 const a=f.wake();assert.equal(a.lanes.source,'VERIFIED');assert.equal(a.lanes.finance,'EXACT_SUCCESSOR_REQUIRED')
 f.wake();assert.equal(f.calls.source,1);assert.equal(f.calls.writer,0)
})
test('release v2: KMB lost response adopted from immutable witness and standalone readback',()=>{
 const f=recovery();f.lost=true;f.wake();f.t.now+=400000
 assert.equal(f.wake().lanes.source,'VERIFIED');assert.equal(f.calls.source,1)
})
test('release v2: supplier delay then publication, access denial and throttling do not trigger hot retries',()=>{
 for(const [response,expected] of [[{httpStatus:401},'DENIED'],[{httpStatus:403},'DENIED'],[{httpStatus:429},'RATE_LIMIT'],[{outcome:'KMB_AWAITING_OFFICIAL_PUBLICATION'},'UNPUBLISHED']]){
  const f=recovery();f.response=response;assert.equal(f.wake().lanes.source,expected);f.response=null
  f.t.now+=expected==='UNPUBLISHED'?1300000:7000000;f.wake();assert.equal(f.calls.source,expected==='UNPUBLISHED'?2:1)
 }
})
test('release v2: 30 FX on 31 requires unexpired explicit authority, valid calendar and exact date, no TWAP inference',()=>{
 for(const edit of [f=>f.supplier.firstObservationDate='2027-01-04',f=>f.p.body.routes=[],f=>f.p.body.expiresAt=f.start,f=>f.put('joint_auto_kmb_2026-12-30',{date:past}),f=>f.put('archive_day_2026-12-30_save',{state:'STARTED'}),f=>f.p.ref.sha=f.h('wrong')]){
  const f=recovery({},'2026-12-31');edit(f);f.wake();assert.equal(f.calls.source,0)
 }
 for(const change of [{expiresAt:start},{days:[{runDate:past,calendarStatus:'CLOSED'}]},{provider:'TWAP'}]){
  const f=recovery(change);f.wake();assert.equal(f.calls.source,0)
 }
 assert.throws(()=>recovery({},'2027-01-04'),/FX_SCOPE/)
 const f=recovery();f.t.now=midnight;f.wake();assert.equal(f.calls.source,0)
 const expired=fixture({asOf:'2027-01-04',nav:false,futureScope:true})
 expired.t.now=Date.parse('2027-01-05T00:00:00+09:00')
 expired.wake();assert.equal(expired.calls.source+expired.calls.writer,0)
})
test('release v2: missing successor scope records FX gap, does not award authority from elapsed window',()=>{
 const f=fixture({mar:'missing',nav:false});f.wake()
 const v=f.store.load(f.store.take('source'));assert.ok(Object.values(v.entries).some(x=>x.state==='EXACT_SOURCE_SCOPE_REQUIRED'));assert.equal(f.calls.source,0)
})
test('release v2: exact 30 source on 31 needs simulated in-force terms; no policy inference at expiry or changed clock',()=>{
 const f=recovery({},'2026-12-31');assert.equal(f.wake().lanes.source,'VERIFIED');assert.equal(f.calls.writer,0)
 const q=recovery({},'2026-12-31')
 q.put('renew_receipt_734',{...JSON.parse(q.b[q.root+'renew_receipt_734']),expiresAt:q.start})
 q.wake();assert.equal(q.calls.source+q.calls.writer,0)
 const r=recovery();r.lost=true;r.wake()
 const pin=JSON.parse(r.b[r.root+'joint_auto_kmb_'+past])
 r.put('joint_auto_kmb_'+past,{...pin,observedSource:{sourceGeneration:15}})
 r.t.now+=400000;assert.equal(r.wake().lanes.source,'SOURCE_RECONCILE')
 r.t.now+=1300000;r.wake();assert.equal(r.calls.source,1);assert.equal(r.calls.writer,0)
})
test('release v2: retry-after survives provider throttle, retry after delay only',()=>{
 const f=recovery();f.response={httpStatus:429,headers:{'Retry-After':new Date(f.start+9000000).toUTCString()}}
 assert.equal(f.wake().lanes.source,'RATE_LIMIT')
 f.response=null;f.t.now+=8000000;f.wake();assert.equal(f.calls.source,1)
 f.t.now+=1100000;assert.equal(f.wake().lanes.source,'VERIFIED');assert.equal(f.calls.source,2)
})

function succession(f,modify=()=>{},when=f.t.now+900000){
 const {x,env,cfg,b,root,ns,props,port,ports,h}=f
 const old=JSON.parse(b[ns+'route'])
 const g=x._readJointCashRecord734_(env,cfg,old.grantRef,'c2-grant-734')
 const next={...g,approvalReceipt:'issue734-comment-'+(2222222222+old.sequence),approvedAt:f.t.now,notBefore:when,
  handoff:{scope:'C2_EXACT_SUCCESSION_734',preserveAllHeads:true,previousRouteSha:h(old),previousGrantSha:old.grantRef.sha,previousGrantRef:old.grantRef,previousWorkRef:old.workRef,
   sequence:old.sequence+1,workRef:old.workRef,approvalRef:old.approvalRef}}
 modify(next)
 const ref=f.issue('c2-grant-734',next)
 return {old,next,ref,stage:()=>x._c2Succession734_(env,cfg,props,port,ports,{...b},ref,null)}
}
test('epoch: delayed NAV and 29/30 predecessor, partial RAW, normal renewal and exact heads survive two rotations',()=>{
 const f=rawFixture({dates:[past,day]})
 assert.equal(f.step().groups,12)
 f.wake()
 for(let seq=1;seq<=2;seq++){
  const a=succession(f),lanes=['source','finance','raw'],pins=()=>lanes.map(l=>f.b[f.ns+l])
  const before=pins();assert.ok(before.every(Boolean))
  assert.equal(a.stage().outcome,'C2_SUCCESSOR_STAGED')
  const lease=JSON.parse(f.b[f.root+'renew_receipt_734']);f.put('renew_receipt_734',{...lease,outcome:'UNCHANGED_NOT_DUE'})
  f.t.now=a.next.notBefore
  assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
  const route=f.store.take('raw').router
  assert.equal(route.id,a.old.id);assert.equal(route.sequence,seq);assert.equal(route.grantRef.sha,a.ref.sha)
  assert.deepEqual(pins(),before);assert.equal(f.calls.writer,0)
 }
 f.io.deadline=f.t.now+330000;assert.equal(f.step().groups,24);assert.equal(f.step().groups,27)
})
test('epoch: exact grant required even when the release and old C15 consumer match',()=>{
 for(const change of [g=>g.ownerApproved=false,g=>g.handoff.sequence++,g=>g.handoff.previousRouteSha='x',
  g=>g.expiresAt++,g=>g.codeSha='bad',g=>g.backupStorePolicySha='other',g=>g.approvalReceipt='issue734-comment-1111111111']){
  const f=fixture();assert.throws(()=>succession(f,change).stage());assert.equal(f.b[f.ns+'successor'],undefined)
 }
})
test('epoch: before 1/5 expiry ordinary wakes continue, no implicit grant after expiry',()=>{
 const f=fixture({asOf:'2027-01-04',nav:false,laterWindow:true})
 const s=succession(f);s.stage();assert.equal(f.wake().lanes.finance,'NO_DUE')
 f.t.now=Date.parse('2027-01-05T00:00:00+09:00')
 assert.throws(()=>f.wake(),/SUCCESSION_SCOPE/);assert.equal(f.calls.source+f.calls.writer,0)
})
test('epoch: prior prepared claim retires, uncertain entry only reads, raw and pending leases block adoption',()=>{
 for(const phase of ['PREPARED','WRITE_UNCERTAIN']){
  const f=fixture({nav:false}),w=f.owner.approval.windows[0],r=f.store.take('finance').router
  const intent={key:f.h([f.h(w),w.obligationSha,w.date,w.route]),grant:r.id,authoritySha:f.grant.sha,leaseEnd:start+1800000}
  const a=succession(f);a.stage()
  f.store.publish(f.store.take('finance'),{phase,intent,entries:{}},start,midnight)
  f.t.now=a.next.notBefore
  assert.equal(f.wake().outcome,'C2_SUCCESSION_BUSY')
  f.t.now=intent.leaseEnd
  assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
  assert.equal(f.wake().lanes.finance,phase==='PREPARED'?'PREPARED_RETIRED':'RECONCILE_ONLY')
  assert.equal(f.calls.writer,0)
 }
 const f=fixture(),s=succession(f);s.stage();f.live.pending=true;f.t.now=s.next.notBefore
 assert.throws(()=>f.wake(),/SUCCESSION_SCOPE/)
})
test('epoch: lost switch response adopted exactly once and stale batch cannot win CAS',()=>{
 for(const drift of [false,true]){
  const f=fixture({nav:false,laterWindow:true}),s=succession(f);s.stage();f.t.now=s.next.notBefore
  const set=f.props.setProperty;f.props.setProperty=(k,v)=>{set(k,v);throw Error('lost')}
  if(drift){
   f.env.withUserLock=fn=>{f.put('backup_clock_window_v1',{started:true});return fn()}
   assert.throws(()=>f.wake(),/SUCCESSION_CAS/);assert.equal(f.store.take('finance').router.sequence,0)
  }else{
   assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
   assert.equal(f.wake().lanes.finance,'NO_DUE');assert.equal(f.store.take('finance').router.sequence,1)
  }
 }
})
test('epoch: FX after approval handoff reuses retained evidence; no repeat or false 29/30 finance ACK',()=>{
 const f=recovery();f.wake();const s=succession(f);s.stage();f.t.now=s.next.notBefore
 assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
 assert.equal(f.wake().lanes.finance,'EXACT_SUCCESSOR_REQUIRED')
 assert.equal(f.calls.source,1);assert.equal(f.calls.writer,0)
})

test('epoch: C15 stored-only graph readback after 1/4, no index reinterpretation or provider inference',()=>{
 // Isolate the C15 authority boundary. No Google trigger or actual approval.
 const f=fixture({asOf:'2027-01-04',dates:[],nav:true,guardDays:1,shortNav:true})
 const {owner,h,issue,put,root,b,ns,x}=f
 const until=f.midnight+86400000,at=f.midnight-1800000
 const nextPlan={sha:h('next stored plan')},activation={sha:h('next activation')}
 const w={...owner.approval.windows[0],route:'C_HISTORY_DATE',operation:'C_HISTORY_DATE',lane:hourly,planSha:nextPlan.sha,
  runDay:'2027-01-05',earliest:f.midnight+1000,deadline:until-60000,expiresAt:until,obligationSha:h('stored history'),jobSha:h('stored')}
 delete w.navCodes;delete w.sourceKind;delete w.sameDayNavPoll734
 const workRef=issue('c15-work-734',{targetSha:owner.plan.targetSha,ownerReviewed:true,policySha:owner.approval.policySha,
  source:f.live.source,tasks:[{...w,windowSha:h(w)}],expiresAt:until})
 const a={...owner.approval,active:nextPlan,activation,workRef,windows:[w],expiresAt:until,storedSuccessorRef:{sha:h('stored permit')}}
 delete a.ref
 const approvalRef=issue('c15-approval-734',a)
 const after={[root+'c15_owner_approval_ref']:approvalRef,[root+'c15_work_ref']:workRef}
 const bridge=issue('c15-plan-successor-734',{scope:'C15_REVIEWED_SUCCESSOR_734',ownerApproved:true,
  providerCollectionAuthorized:false,notBefore:at,expiresAt:until,before:{[root+'c15_owner_approval_ref']:owner.approval.ref,
   [root+'c15_work_ref']:owner.approval.workRef},after})
 const original=h(owner.approval.windows[0])
 f.store.publish(f.store.take('source'),{phase:'READY',entries:{[original]:{state:'VERIFIED',basis:h(f.live.source)}}},until,f.midnight)
 const pin=b[ns+'source']
 put('c15_successor_ref',bridge);put('c15_successor_at',at)
 const s=succession(f,g=>{g.handoff={...g.handoff,workRef,approvalRef,c15Ref:bridge};g.expiresAt=until
  g.exact=h([approvalRef,workRef,a.activation,a.registryRef,a.restoreRef,a.consumerSha,a.expiresAt,[h(w)]])},at)
 const unresolved={...b}
 delete b[ns+'source']
 assert.throws(()=>s.stage(),/SUCCESSION_MISSING/)
 assert.equal(b[ns+'successor'],undefined)
 Object.assign(b,unresolved)
 s.stage();f.t.now=at
 let switched=0
 x._ownerRunConfirmedC15SuccessorGas734_=(_cfg,event,ref)=>{
  assert.equal(event.triggerUid,'uid0');assert.equal(ref.sha,bridge.sha);switched++
  delete b[root+'c15_successor_at'];put('c15_successor_intent',{grantRef:bridge,after})
  put('c15_owner_approval_ref',approvalRef);put('c15_work_ref',workRef);put('market_source_plan_ref',nextPlan)
  put('rolling_domestic_activation_'+nextPlan.sha,activation)
  owner.approval={...a,ref:approvalRef};owner.active={...owner.active,planRef:nextPlan,expiresAt:until};owner.controlUntil=until
  return {outcome:'C15_SUCCESSOR_COMMITTED_READBACK'}
 }
 assert.equal(f.wake().outcome,'C15_SUCCESSOR_COMMITTED_READBACK')
 f.t.now=f.midnight+900000
 assert.throws(()=>f.wake(),/AUTHORITY|GRANT/)
 put('c15_projection_v1',{...JSON.parse(b[root+'c15_projection_v1']),approvalSha:approvalRef.sha,expiresAt:until})
 put('renew_receipt_734',{...JSON.parse(b[root+'renew_receipt_734']),expiresAt:until})
 assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
 assert.equal(switched,1);assert.equal(b[ns+'source'],pin);assert.equal(f.calls.source+f.calls.writer,0)
 assert.equal(f.store.take('source').router.approvalRef.sha,approvalRef.sha)
})
test('epoch: verified journal readback never calls the single Writer twice across authority rotation',()=>{
 const f=fixture({nav:false})
 f.x._retryJointInitialAuthority734_=()=>{f.calls.writer++;f.save();throw Error('response lost')}
 f.wake();f.t.now+=900000
 assert.equal(f.wake().lanes.finance,'VERIFIED')
 const s=succession(f);s.stage();f.t.now=s.next.notBefore
 const old=f.b[f.ns+'finance'];assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
 assert.equal(f.b[f.ns+'finance'],old)
 f.wake();assert.equal(f.calls.writer,1)
})
test('epoch: RAW lease or archive side effect holds metadata before staging, no new authorization',()=>{
 for(const raw of [false,true]){
  const f=fixture({nav:false})
  if(raw)f.store.publish(f.store.take('raw'),{phase:'SEEDED',copyLease:f.start+1200000},f.start,f.midnight)
  else f.put('archive_day_'+day+'_publish',{state:'STARTED'})
  assert.equal(succession(f).stage().outcome,raw?'C2_SUCCESSION_BUSY':'C2_SUCCESSION_RECONCILE')
  assert.equal(f.b[f.ns+'successor'],undefined);assert.equal(f.calls.writer,0)
 }
})

// No substitute for the C15 switch, staging, intent, work verifier, stored
// permit, physical UID dispatcher or selector. Isolate the Apps Script
// services, external owner/active-plan verification and supplier transport.
function yearBoundary({single=false,omit=false,twap=false,unverified=false,truncate=false,calendarDrift=false,closed=false,financeRecovery=false}={}){
 const f=fixture({dates:single?[day]:[past,day],financeRecovery,nav:true,guardDays:11,asOf:"2026-12-31",shortNav:true})
 const {owner,x,env,root,props,b,put,h,issue,live,cfg}=f
 vm.runInContext(read('confirmed-c-process734-cutover-owner.gs.txt'),x)
 Object.assign(props,{setProperties:v=>Object.assign(b,v)})
 const clock=s=>Date.parse(s+'+09:00'),at=clock('2026-12-31T23:30:00'),end=clock('2027-01-10T00:00:00')
 const jan='2027-01-05',market='runDailyPortfolioClose1900'
 const activation={sha:h('new activation')},policyRef={sha:h('policy2')}
 const close={kind:'CLOSE',runDate:jan,targetDate:jan,handler:market,runDayStatus:closed?'CLOSED':'OPEN',session:{date:jan,market:'KRX',verified:true,status:'OPEN',evidenceSha:h('krx')},
  nhContractSha:h('nh'),nhUnadjustedReviewed:true,calendarEvidenceSha:h('calendar')}
 const nav={...owner.active.plan.jobs[0],runDate:jan,calendarEvidenceSha:h('nav calendar'),from:'2027-01-04',to:'2027-01-04',providerOpenDates:[jan],navObservationThrough:'2027-01-06'}

 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',notBefore:at,expiresAt:end,rollingApproval:true,jobs:[nav,close]}
 const planRef=issue('market-source-plan',plan)
 const active={eligible:true,planRef,activationRef:activation,policyRef,expiresAt:end,plan}
 const stored={...owner.approval.windows[0],planSha:planRef.sha,runDay:jan,date:'2027-01-04',state:'DUE',
  route:'C_HISTORY_DATE',operation:'C_HISTORY_DATE',jobSha:h('stored'),obligationSha:h('history'),
  earliest:clock(jan+'T20:00:00'),deadline:clock(jan+'T21:00:00'),expiresAt:end}
 const workRef=issue('c15-work-734',{ownerReviewed:true,rebuildApproved:true,revision:2,expiresAt:end,
  targetSha:owner.plan.targetSha,source:live.source,policySha:policyRef.sha,auditAt:end,tasks:[{...stored,windowSha:h(stored)}]})
 const storedSuccessorRef=issue('c15-stored-successor-734',{scope:'C15_STORED_INPUT_ONLY_2027',ownerReviewed:true,approved:true,
  providerCollectionAuthorized:false,consumerSha:owner.approval.consumerSha,planRef,activationRef:activation,policyRef,
  notBefore:at,expiresAt:end,windows:[{...stored,windowSha:h(stored)}]})
 const a={...owner.approval,operationMode:'C_ONLY',projectionApproved:true,revision:2,policySha:policyRef.sha,
  active:planRef,activation,policyRef,workRef,expiresAt:end,windows:[stored],storedSuccessorRef}
 delete a.ref
 const approvalRef=issue('c15-approval-734',a)
 const windows=[nav,close].map(j=>{
  const w={...stored,date:j.from||j.targetDate,operation:'C_MARKET_DATE',route:'C_MARKET_DATE',lane:j.handler,
   sourceKind:j.kind,jobSha:h(j),obligationSha:h([j.kind,jan]),providerJobShas:[h(j)],
   earliest:clock(jan+(j.kind==='NAV'?'T08:45:00':'T19:00:00')),deadline:clock(jan+(j.kind==='NAV'?'T12:00:00':'T22:00:00')),
   ...(j.kind==='NAV'?{navCodes:['F00002']}:{})}
  return {...w,windowSha:h(w)}
 })
 owner.plan.lanes=[hourly,morning,market];owner.approval.operationMode='C_ONLY';owner.active.policyRef=owner.approval.policyRef
 put('rolling_domestic_policy_ref',owner.approval.policyRef)
 const oldCtl=JSON.parse(b[root+'control_ref']),newCtl=issue('control',{...x._readJointCashRecord734_(env,cfg,oldCtl,'control'),c15ApprovalSha:approvalRef.sha})
 const ctrl=root+'control_ref',after={[ctrl]:newCtl,[root+'c15_owner_approval_ref']:approvalRef,[root+'c15_work_ref']:workRef,
  [root+'rolling_domestic_policy_ref']:policyRef,[root+'market_source_plan_ref']:planRef,[root+'rolling_domestic_activation_'+planRef.sha]:activation}
 const before=Object.fromEntries(Object.keys(after).map(k=>[k,JSON.parse(b[k]||'null')]))
 const inventory=x._snapshotGasOwnerTriggerInventory_().slice().sort((u,v)=>u.handler.localeCompare(v.handler))
 const nextOwner={...owner,approval:{...a,ref:approvalRef},active,controlUntil:end,controlSha:newCtl.sha}
 x._confirmedC15OwnerState734_=e=>JSON.parse(e.get(ctrl)).sha===newCtl.sha?nextOwner:owner
 x._makeConfirmedInstalledOwnerPorts_=()=>f.ports
 const operationSha=hash(String(x._ownerRunConfirmedC15SuccessorGas734_)+String(x._confirmedC15SuccessorSwitch734_)+String(x._confirmedC15SuccessorRecovery734_)+String(x._confirmedC15DeriveSuccessorControl734_))
 const bridge=issue('c15-plan-successor-734',{scope:'C15_REVIEWED_SUCCESSOR_734',ownerApproved:true,providerCollectionAuthorized:false,
  approvalReceipt:'issue734-comment-3333333333',approvedAt:f.start,notBefore:at,expiresAt:end,head:live.head,source:live.source,inventory,
  nextPlanRef:planRef,operationSha,controlKey:ctrl,targetSha:owner.plan.targetSha,before,after})
 const oldWork=x._readJointCashRecord734_(env,cfg,owner.approval.workRef,'c15-work-734')
 const prior=x._readJointCashRecord734_(env,cfg,f.grant,'c2-grant-734')
 const all=oldWork.tasks.concat(prior.financeRecoveryScope?.windows||[])
 const handoff=succession(f,g=>{
  Object.assign(g,{expiresAt:end,exact:h([approvalRef,workRef,activation,a.registryRef,a.restoreRef,a.consumerSha,end,[h(stored)]])})
  Object.assign(g.handoff,{workRef,approvalRef,c15Ref:bridge})
  if(!omit)g.handoff.carry={scope:'C2_PRESERVE_UNRESOLVED_734',windows:all.map(t=>t.windowSha).sort(),
   finance:all.filter(t=>t.route==='C_JOINT_DATE').map(t=>({date:t.date,route:t.route,planSha:t.planSha,restoreRef:a.restoreRef,windowSha:t.windowSha}))}
  delete g.financeRecoveryScope
  if(truncate)g.handoff.carry.finance.pop()
  if(calendarDrift){
   const {windowSha,...w}=windows[0];w.providerJobShas=[h('drift')];windows[0]={...w,windowSha:h(w)}
  }
  g.domesticSourceScope={scope:'C2_EXACT_DOMESTIC_SOURCE_ONLY_734',ownerReviewed:true,providerCollectionAuthorized:!unverified,
   financialPublicationAuthorized:false,planRef,activationRef:activation,policyRef,consumerSha:a.consumerSha,windows}
  if(twap)g.fxRecoveryScope={windows:[{...stored,route:'C_FX_DATE',provider:'KMB_TWAP_2027'}]}
 },at)
 const seen=[]
 // Real plan reader, calendar filtering, exact dispatcher and owner receipt path.
 const original=vm.createContext({});for(const sc of scripts)sc.runInContext(original)
 vm.runInContext(String(original._ownerRunScheduledMarketSourceGas734_),x)
 f.ports.cfg=cfg;env.set=props.setProperty
 Object.assign(f.ports.ownerIo,{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true})})
 Object.assign(f.ports.operatingIo,f.ports.ownerIo)
 Object.assign(x,{Utilities:{formatDate:()=>new Date(f.t.now+32400000).toISOString().slice(0,10)},
  _rollingPublicationConsumerSha734_:()=>a.consumerSha,_readActiveRollingDomesticPlan734_:()=>active,
  _ownerIndependentMarketGasIo734_:()=>({}),_readKofiaHanwhaDisclosureGas734_:()=>null,
  _ownerCollectIndependentNavRaw734_:req=>{seen.push([morning,req.to]);return {outcome:'NO_PUBLISHED_ROWS'}},
  _ownerCollectDomesticCloseUsingBoundIo734_:req=>{seen.push([market,req.date]);return {outcome:'PROVIDER_UNAVAILABLE'}}})
 const refresh=()=>{
  put('c15_projection_v1',{...JSON.parse(b[root+'c15_projection_v1']),approvalSha:approvalRef.sha,expiresAt:end})
  put('renew_receipt_734',{...JSON.parse(b[root+'renew_receipt_734']),controlSha:newCtl.sha,expiresAt:end})
 }
 assert.equal(x._ownerStageConfirmedC15SuccessorGas734_(bridge).outcome,'C15_SUCCESSOR_STAGED_ONLY')
 return Object.assign(f,{handoff,at,end,jan,clock,seen,refresh,market,all})
}
test('continuity: real C15 adapter plus separately authorized 2027 domestic jobs preserve unresolved financial dates',()=>{
 const f=yearBoundary()
 const stage=f.handoff.stage();assert.equal(stage.outcome,'C2_SUCCESSOR_STAGED')
 f.t.now=f.at
 assert.equal(f.wake().outcome,'C15_SUCCESSOR_COMMITTED_READBACK')
 f.refresh();f.t.now+=900000
 assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
 f.t.now=f.clock(f.jan+'T09:00:00')
 const first=f.wake()
 assert.equal(first.lanes.source,'UNPUBLISHED')
 assert.equal(first.lanes.finance,'PRIOR_FINANCE_UNRESOLVED')
 f.t.now=f.clock(f.jan+'T19:05:00');f.wake()
 assert.deepEqual(f.seen,[[morning,'2027-01-04'],[f.market,f.jan]])
 assert.equal(f.calls.writer,0)
})
test('continuity: no scope, changed calendar, dropped finance or TWAP cannot enter the bridge',()=>{
 for(const [edit,why] of [[{omit:true},/MISSING/],[{unverified:true},/DOMESTIC/],[{twap:true},/WORK/],[{calendarDrift:true},/DOMESTIC/],[{truncate:true},/DEBT/]]){
  const f=yearBoundary(edit)
  assert.throws(()=>f.handoff.stage(),why);assert.equal(f.b[f.ns+'successor'],undefined)
  assert.equal(f.calls.writer+f.seen.length,0)
 }
})
test('continuity: expired recovery, supplier denial, holiday, unpublished and no receipt are distinct from VERIFIED',()=>{
 for(const status of ['CLOSED','UNPUBLISHED','DENIED','TRANSIENT',null]){
  const f=yearBoundary({financeRecovery:true,closed:true}),nav=f.all.find(t=>t.route==='C_MARKET_DATE')
  if(status)f.store.publish(f.store.take('source'),{phase:'READY',entries:{[nav.windowSha]:{state:status,receipt:f.h(status)}}},f.start,f.midnight)
  const stage=f.handoff.stage()
  assert.equal(stage.dispositions[status||'ELAPSED_WITHOUT_RECEIPT'],1)
  assert.equal(stage.dispositions.FINANCE_READBACK_REQUIRED,3)
  assert.equal(stage.dispositions.VERIFIED,undefined)
  if(status==='CLOSED'){
   f.t.now=f.at;f.wake();f.refresh();f.t.now+=900000;f.wake()
   f.t.now=f.clock(f.jan+'T19:05:00');f.wake()
   assert.equal(f.seen.length,0)
  }
 }
})
test('continuity: ambiguous payment cannot cross the C15 control fence',()=>{
 for(const state of ['STARTED','PERSISTED','UNKNOWN']){
  const f=yearBoundary()
  f.put('joint_market734_'+past,{state})
  assert.equal(f.handoff.stage().outcome,'C2_SUCCESSION_RECONCILE')
  assert.equal(f.b[f.ns+'successor'],undefined);assert.equal(f.calls.writer,0)
 }
})
test('continuity: partial C15 metadata write resumes through real durable intent without duplicate provider work',()=>{
 const f=yearBoundary()
 f.handoff.stage();f.t.now=f.at
 const set=f.props.setProperties
 f.props.setProperties=batch=>{set(batch);throw Error('lost after staged pins')}
 assert.throws(()=>f.wake(),/lost after staged pins/)
 assert.equal(f.b[f.root+'control_ref'],undefined)
 assert.ok(f.b[f.root+'c15_successor_intent']);assert.equal(f.calls.writer+f.seen.length,0)
 f.props.setProperties=set
 assert.equal(f.wake().outcome,'C15_SUCCESSOR_COMMITTED_READBACK')
 f.refresh();f.t.now+=900000;assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
 assert.equal(f.calls.writer+f.seen.length,0)
})
test('continuity: later exact joint and evaluation evidence unblocks finance without reissuing old work',()=>{
 const f=yearBoundary({single:true})
 f.handoff.stage();f.t.now=f.at;f.wake();f.refresh();f.t.now+=900000
 assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
 assert.equal(f.wake().lanes.finance,'PRIOR_FINANCE_UNRESOLVED')
 f.save('VERIFIED_READBACK',false,day)
 f.put('renew_receipt_734',{...JSON.parse(f.b[f.root+'renew_receipt_734']),sourceGeneration:17})
 assert.equal(f.wake().lanes.finance,'NO_DUE')
 assert.equal(f.calls.writer,0)
})
test('continuity: next rotation cannot discard an earlier unresolved carry or classify an unknown pin as a receipt',()=>{
 const f=yearBoundary()
 const nav=f.all.find(t=>t.route==='C_MARKET_DATE')
 f.store.publish(f.store.take('source'),{phase:'READY',entries:{[nav.windowSha]:{state:'READBACK_REQUIRED'}}},f.start,f.midnight)
 assert.equal(f.handoff.stage().dispositions.UNCONFIRMED,1)
 f.t.now=f.at;f.wake();f.refresh();f.t.now+=900000;f.wake()
 const bad=succession(f,g=>{g.approvalReceipt='issue734-comment-9999999999';g.handoff.carry={scope:'C2_PRESERVE_UNRESOLVED_734',windows:[],finance:[]}})
 assert.throws(()=>bad.stage(),/SUCCESSION_DEBT/)
 const good=succession(f,g=>{g.handoff.carry={...f.handoff.next.handoff.carry,windows:[]}})
 assert.equal(good.stage().outcome,'C2_SUCCESSOR_STAGED')
 f.t.now=good.next.notBefore;assert.equal(f.wake().outcome,'C2_AUTHORITY_READBACK')
 assert.equal(f.wake().lanes.finance,'PRIOR_FINANCE_UNRESOLVED')
 assert.equal(f.calls.writer,0)
})

test('C46 compiled handoff carries fifteen elapsed occurrences through the year without treating ACK as a receipt',async()=>{
 const {commissionUnit}=await import('./confirmed-c46-commission734.mjs')
 const f=fixture({asOf:'2027-01-02'}),{x,cfg,env,b,owner,live,h,issue,put,root,t,calls}=f
 const {text}=commissionUnit(true);vm.runInContext(text,x)
 const inspect=x._ownerC46Runtime734_().inspectOutstanding
 const a=owner.approval,roles={DISPATCH:'uid0',BACKUP:'uid1',CONTROL:'uid2'}
 const basis={live:owner,a,roles,dueStatus:'CURRENT',transitionUntil:t.now+50000}
 const state={mode:'LEGACY',epoch:'test',candidateSha:h('candidate'),roles,claims:{},retainedPermit:{until:t.now-1}}
 const routes=['MARKET_DATE','MARKET_DATE','MARKET_DATE','MARKET_DATE','DISPLAY','FX_DATE','JOINT_DATE','EVALUATE_DATE','HISTORY_DATE','DISPLAY','JOINT_DATE','EVALUATE_DATE','HISTORY_DATE','NH_SESSION','HISTORY_DATE']
 a.windows=routes.map((s,i)=>{
  const date='2026-12-'+[30,29,29,30,30,30,29,29,29,31,30,30,30,30,29][i],route='C_'+s
  const k=[date,route,i===2||i===3?'NAV':'base']
  return {...a.windows[0],date,route,operation:route,jobSha:h(k),obligationSha:h(k),runDay:date,
   earliest:Date.parse(date)+i,deadline:Date.parse(date)+3600000+i}
 })
 a.workRef=issue('c15-work-734',{ownerReviewed:true,targetSha:a.targetSha,policySha:a.policySha,source:live.source,
  expiresAt:a.expiresAt,tasks:a.windows.map(w=>({...w,windowSha:h(w)}))})
 put('c15_work_ref',a.workRef);put('backup_evidence_checkpoint_v1',{sha:h('checkpoint')})
 const clock={positions:[4,1,0],workSha:a.workRef.sha,deferred:{position:6,claimSha:h('deferred'),sourceSha:h(live.source),headSha:h(live.head),sourceGeneration:16}}
 put('c15_clock_ack',{...clock,sha:h(clock)})
 delete b[root+"c2_route"]
 const reads=calls.read,run=()=>inspect(env,cfg,basis,state,b),start=performance.now(),p=run(),rows=p.body.groups.flatMap(g=>g.occurrences)
 console.log('synthetic C46 proposal',performance.now()-start,'ms, immutable reads',calls.read-reads)
 assert.equal(rows.length,15);assert.equal(rows.filter(r=>r.ack).length,3);assert.equal(rows.find(r=>r.deferred).position,6)
 assert.equal(p.body.groups.length,14);assert.equal(p.body.groups.filter(g=>g.proof).length,0)
 assert.deepEqual([...p.body.requiredDates],['2026-12-29','2026-12-30'])
 state.mode='DRAINING';assert.equal(run().sha,p.sha);state.mode='LEGACY';assert.equal(run().sha,p.sha)
 const c=x._confirmedInputCanonical_,next={...cfg,epoch:state.epoch,candidateSha:state.candidateSha,integration:'C46',commonConnection:true,roles}
 const routeKey='portfolio_c46_operating_route_v1'
 Object.assign(state,{schema:'C46_SINGLE_ROUTE_V1',binding:null,projectId:cfg.projectId,revision:7})
 b[routeKey]=c(state)
 const body={requiredDatesSha:h(p.body.requiredDates)},binding={proofSha:h(body),seedSha:h('seed'),preparedSha:h('prepared')}
 b['portfolio_c4_test_c45_index']=c({preflight:{body,proofSha:h(body)}})
 const rec={scope:'C46_REVIEWED_RELEASE_ONLY',ownerApproved:true,approvalReceipt:'isolated',approvedAt:t.now-1,until:basis.transitionUntil,
  config:next,binding,dispatchUid:'uid0',backupUid:'uid1',runtimeBodySha:hash(x._ownerC46Runtime734_.toString()),handoff:p,requiredDates:p.body.requiredDates}
 const publish=r=>put('c46_release_ref',issue('c46-release-734',r))
 for(const name of ['dependency-plan','independent-lanes','native'])vm.runInContext(read('confirmed-c46-'+name+'734.gs.txt'),x)
 Object.assign(x,{_c46LegacyBasis734_:()=>basis,Date:class extends Date{static now(){return env.now()}},Utilities:{newBlob:s=>({getBytes:()=>Buffer.from(s)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}})
 const store=x._c46NativeRouteStore734_(next,roles)
 const check=(action,u,s,k)=>store.pin(u)&&(action==='ROLLBACK'||x._c46CheckOutstanding734_(env,cfg,next,{},s,k,store))
 const reject=()=>{throw Error('no execution')}
 const route=x._makeC46OperatingRoute734_({...store,hash,verifyTransition:check,verifyClosed:reject,legacy:reject,candidate:reject,
  verifyRollback:()=>run().sha===p.sha,checkPrepared:k=>c(k)===c(binding)},next)
 for(const patch of [{requiredDates:[]},{runtimeBodySha:h('obsolete')},{until:t.now},{dispatchUid:'other'}]){
  publish({...rec,...patch});assert.equal(route.drain(binding,rec).status,'HELD')
 }
 publish(rec);assert.equal(route.drain(binding,rec).status,'DRAINING')
 assert.equal(route.activate(binding,rec).status,'ACTIVE')
 assert.equal(route.activate(binding,rec).status,'ACTIVE')
 assert.equal(route.rollback(binding,rec).status,'LEGACY')
 assert.equal(store.read().revision,10)
 for(const status of ['STARTED','PERSISTED','unknown']){
  put('joint_market734_'+past,{state:status});assert.throws(run,/UNCERTAIN/)
 }
 const rows29=[[past,1]];f.state.rows=rows29
 const j={state:'VERIFIED_READBACK',verifiedAt:t.now,publicationSha:h('publication'),intent:{date:past,expectedSource:{...live.source,sourceGeneration:15},nextSource:live.source,
  policySha:h(1),reviewSha:h(2),evidenceSha:h(3),controlSha:h(4),impacts:[{date:past,rowsSha:h(rows29)}]}}
 put('joint_market734_'+past,j);assert.throws(run,/READBACK/)
 f.state.journal=[{eventId:x._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',past,live.source,hash),dates:[past],source:live.source,
  batchSha:hash(JSON.stringify([{date:past,rows:rows29}])),payloadSha:h(1),beforeDigest:h(2),afterDigest:h(3),generation:25,outcome:'PERSISTED'}]
 assert.equal(run().body.groups.filter(g=>g.proof).length,2)
 f.state.rows=[];assert.throws(run,/READBACK/);delete b[root+'joint_market734_'+past]
 assert.throws(run,/DETACHED_RESULT/);f.state.journal=[]
 put('rolling734_'+past+'_runDailyPortfolioClose1900',{state:'STARTED'});assert.throws(run,/UNCERTAIN/)
 delete b[root+'rolling734_'+past+'_runDailyPortfolioClose1900']
 put('archive_day_'+past+'_save',{});assert.throws(run,/ARCHIVE/);delete b[root+'archive_day_'+past+'_save']
 live.pending=true;assert.throws(run,/EFFECT/);live.pending=false
 live.head.revision++;assert.throws(run,/RENEWAL/);live.head.revision--
 state.claims.BACKUP={};assert.throws(run,/FENCE/);state.claims={}
 basis.dueStatus='POINTER_MISMATCH';assert.throws(run,/FENCE/);basis.dueStatus='CURRENT'
 f.auth.inspectRollback=()=>({pending:true});assert.throws(run,/RESTORE/)
 assert.equal(calls.source+calls.writer,0)
})
for(const coldOnly of [false,true])test(coldOnly?'C46 cold baseline retains missed work without reference adapter':'C15 missed reference CAS preserves 15 occurrences through compiled C46 handoff',async()=>{
 const {commissionUnit,referenceUnit}=await import('./confirmed-c46-commission734.mjs')
 const f=fixture({asOf:'2027-01-02'}),{x,cfg,env,b,owner,live,h,issue,put,root,t,calls}=f
 const {text}=commissionUnit(true);vm.runInContext(text,x)
 const reference=referenceUnit()
 for(const d of reference.manifest.declarations)assert.equal(x[d.name]?hash(x[d.name].toString()):null,d.before)
 if(!coldOnly)vm.runInContext(reference.text,x)
 const inspect=x._ownerC46Runtime734_().inspectOutstanding
 const a=owner.approval,roles={DISPATCH:'uid0',BACKUP:'uid1',CONTROL:'uid2'}
 const state={mode:'LEGACY',epoch:'test',candidateSha:h('candidate'),roles,claims:{},retainedPermit:{until:t.now-1}}
 const routes=['MARKET_DATE','MARKET_DATE','MARKET_DATE','MARKET_DATE','DISPLAY','FX_DATE','JOINT_DATE','EVALUATE_DATE','HISTORY_DATE','DISPLAY','JOINT_DATE','EVALUATE_DATE','HISTORY_DATE','NH_SESSION','HISTORY_DATE']
 a.windows=routes.map((s,i)=>{
  const date='2026-12-'+[30,29,29,30,30,30,29,29,29,31,30,30,30,30,29][i],route='C_'+s
  const k=[date,route,i===2||i===3?'NAV':'base']
  return {...a.windows[0],date,route,operation:route,state:'DUE',jobSha:h([k,i]),obligationSha:h(k),runDay:date==='2026-12-29'?day:date,
   earliest:Date.parse(date==='2026-12-29'?day:date)+(i===6?0:100+i),deadline:i===6?Date.parse(day+'T21:45:00+09:00'):Date.parse(date==='2026-12-29'?day:date)+3600000+i}
 })
 a.workRef=issue('c15-work-734',{auditAt:a.expiresAt,revision:1,ownerReviewed:true,targetSha:a.targetSha,policySha:a.policySha,source:live.source,
  expiresAt:a.expiresAt,tasks:a.windows.map(w=>({...w,windowSha:h(w)}))})
 put('c15_work_ref',a.workRef);put('backup_evidence_checkpoint_v1',{sha:h('checkpoint')})
 const clock={positions:[4,1,0],workSha:a.workRef.sha,deferred:{position:6,claimSha:h('deferred'),sourceSha:h(live.source),headSha:h(live.head),sourceGeneration:16}}
 put('c15_clock_ack',{...clock,sha:h(clock)})
 delete b[root+"c2_route"]


 vm.runInContext(read('confirmed-c46-native734.gs.txt'),x)
 x.Date=class extends Date{static now(){return t.now}}
 x.Utilities={getUuid:()=>hash('nonce'),newBlob:s=>({getBytes:()=>Buffer.from(s)})}
 const lanes=vm.runInContext('CONFIRMED_REGULAR_SCHEDULES_.map(t=>t.handler)',x)
 const inventory=owner.plan.target.slice().sort((x,y)=>x.handler.localeCompare(y.handler))
 const baselineSha=h(42),dependencies=['RENEWAL','READINESS','CONSUMER','SOURCE_WINDOWS','EXCLUSION','BACKUP_RESTORE','MIDNIGHT']
 Object.assign(a,{operationMode:'C_ONLY',mode:'CONFIRMED',triggerUid:'uid0',baselineSha,approvedAt:t.now-30000,notBefore:t.now-20000,lanes,verified:Object.fromEntries(dependencies.map(k=>[k,true]))})
 put('c15_projection_v1',{...JSON.parse(b[root+'c15_projection_v1']),inventory,baselineSha})
 const io=x._confirmedC15GasPorts734_(cfg,owner.plan,{hash}),ad=x._makeConfirmedC15Adapter734_(cfg,owner.plan,io)
 const {deferred,...before}=clock
 b[root+'c15_clock_ack']=x._confirmedInputCanonical_({...before,sha:h(before)})
 const key=root+'c15_due_v1',st=io.batch(key),j=a.windows[6],id=h([j.date,j.lane,j.planSha,j.jobSha,st.sourceSha])
 put('c15_clock_ack',{...clock,sha:h(clock)})
 const body={version:1,state:'CLEAN',generation:36,expiresAt:a.expiresAt,pointerSha:ad.pointers(st),view:{auditAt:a.expiresAt,revision:1,sourceSha:st.sourceSha,count:2,maintenanceMissed:1,next:[j.earliest,j.deadline,lanes.indexOf(j.lane),j.date,id]}}
 put('c15_due_v1',{body,sha:h(body)})

 x.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}
 const nh=a.windows[13],session={version:1,route:nh.route,status:'VERIFIED',windowSha:h(nh),obligationSha:nh.obligationSha,
  job:h('job'),runId:h('run'),pointerSha:h('old'),at:nh.earliest,deadline:nh.deadline}
 put('c15_maintenance_C_NH_SESSION',{body:session,sha:h(session)})
 const route='portfolio_c46_operating_route_v1',c=x._confirmedInputCanonical_
 Object.assign(state,{revision:7,binding:null,projectId:cfg.projectId,schema:'C46_SINGLE_ROUTE_V1'})
 const inventorySeed=[],config={epoch:state.epoch,projectId:cfg.projectId,candidateSha:state.candidateSha,
  idBinding:{schema:'C46_FIXED_ID_V2',seedSha:h(inventorySeed)},verifierSha:h('inactive'),externalFolderId:'isolated'}
 const grant={schema:'C46_INACTIVE_GRANT_PROPOSAL_V1',scope:'C46_INACTIVE_RETAINED_ONLY',projectId:cfg.projectId,
  legacyEpoch:cfg.epoch,approvalSha:a.ref.sha,workSha:a.workRef.sha,registrySha:a.registryRef.sha,headSha:h(live.head),
  consumerSha:a.consumerSha,roles,config,inventory:inventorySeed,until:t.now-1,replaces:null}
 const prior=issue('c46-release-734',{...grant,proposalSha:h(grant),approvedAt:t.now-1000,ownerApproved:true,approvalReceipt:'issue734-comment-123'})
 put('c46_release_ref',prior)
 state.retainedRef={id:'synthetic',sha:h('index')}
 state.retainedPermit={from:t.now-1000,until:grant.until,releaseSha:prior.sha,purpose:'C46_RETAINED_CACHE_ONLY',
  scope:h(['C46_RETAINED_V1',cfg.projectId,cfg.epoch,state.epoch,state.candidateSha,config.verifierSha,config.idBinding])}
 b[route]=c(state)
 const run=()=>x.runConfirmedC15Dispatcher734({triggerUid:'uid0'}).outcome
 const basisNow=()=>x._c46LegacyBasis734_(env,cfg,f.ports,b)
 const idx=x._confirmedC15Index734_
 let view
 x._confirmedC15Index734_=(...args)=>view=idx(...args)
 assert.equal(run(),'MISSED_WINDOW_HELD')
 assert.equal(view.next[1],Date.parse(day+'T21:45:00+09:00'));assert.equal(view.count,2);assert.equal(view.maintenanceMissed,1)
 body.view=view
 put('c15_due_v1',{body,sha:h(body)})
 put('c15_change_epoch',2)
 const priorDue=b[key],oldClock=b[root+'c15_clock_ack']
 assert.equal(basisNow().dueStatus,'POINTER_MISMATCH')
 if(coldOnly){
  const baseline=()=>x._ownerC46Runtime734_().projectCold(env,cfg,basisNow(),state,b)
  const cold=baseline()
  assert.equal(cold.body.history.oldDue,priorDue)
  assert.equal(cold.body.history.work.tasks.length,15)
  assert.equal(cold.body.history.clock.positions.length,3)
  assert.equal(cold.body.history.clock.deferred.position,6)
  assert.equal(cold.body.pending.length,cold.body.handoff.body.groups.length)
  assert.equal(cold.body.executionAuthorized,false)
  assert.equal(cold.sha,baseline().sha)
  state.claims.DISPATCH={id:h(1)}
  assert.throws(baseline,/COLD_LIVE/)
  delete state.claims.DISPATCH
  assert.equal(cold.body.handoff.body.lineage.previousClockMatches,null)
  put('joint_market734_'+past,{state:'STARTED'})
  assert.throws(baseline,/UNCERTAIN/)
  assert.equal(b[key],priorDue);assert.equal(b[root+'c15_clock_ack'],oldClock)
  assert.equal(calls.writer,0)
  return
 }
 const review=inspect(env,cfg,basisNow(),state,b)
 assert.equal(review.body.lineage.previousClockMatches,false)
 assert.equal(review.body.referenceOnly,true);assert.equal(review.body.executionAuthorized,false)
 assert.equal(review.sha,inspect(env,cfg,basisNow(),state,b).sha)
 assert.throws(()=>inspect(env,cfg,basisNow(),{...state,candidateSha:h('different')},b),/NAMESPACE/)
 const changed={...body,view:{...body.view,tasksSha:h('changed')}}
 put('c15_due_v1',{body:changed,sha:h(changed)})
 assert.equal(run(),'MISSED_WINDOW_HELD')
 b[key]=priorDue
 put('joint_market734_'+past,{state:'STARTED'})
 assert.throws(run,/JOURNAL_UNCERTAIN/);assert.equal(b[key],priorDue);delete b[root+'joint_market734_'+past]
 assert.equal(run(),'MISSED_WINDOW_HELD');assert.equal(b[key],priorDue)
 delete b[root+'c15_change_epoch']
 assert.equal(inspect(env,cfg,basisNow(),state,b).body.lineage.previousClockMatches,true)
 const oldRestore=f.auth.inspectRollback
 f.auth.inspectRollback=()=>({pending:true})
 assert.equal(run(),'MISSED_WINDOW_HELD');assert.equal(b[key],priorDue)
 f.auth.inspectRollback=oldRestore
 b[route]=c({...state,claims:{DISPATCH:{id:h(7)}}})
 assert.equal(run(),'MISSED_WINDOW_HELD');assert.equal(b[key],priorDue);b[route]=c(state)
 let race=true
 x.LockService={getScriptLock:()=>({tryLock:()=>{if(race)put('c15_change_epoch',3);return true},releaseLock(){}})}
 assert.equal(run(),'CAS_HELD');assert.equal(b[key],priorDue);race=false;delete b[root+'c15_change_epoch']
 assert.equal(run(),'MISSED_REFERENCE_RECONCILED')
 assert.equal(JSON.parse(b[key]).body.referenceParent.sha,JSON.parse(priorDue).sha)
 assert.equal(basisNow().dueStatus,'CURRENT')
 const proposal=inspect(env,cfg,basisNow(),state,b)
 assert.equal(proposal.body.referenceOnly,false);assert.equal(proposal.body.executionAuthorized,false)
 assert.equal(proposal.body.groups.flatMap(g=>g.occurrences).length,15)
 assert.equal(b[root+'c15_clock_ack'],oldClock)
 const done=b[key]
 assert.equal(run(),'MISSED_WINDOW_HELD')
 assert.equal(b[key],done)
 assert.equal(calls.source+calls.writer,0)
})
