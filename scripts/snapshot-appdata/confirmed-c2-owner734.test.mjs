import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
import crypto from 'node:crypto'
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),read=f=>fs.readFileSync(new URL('./'+f,import.meta.url),'utf8')
const modules=['confirmed-input-manifest','trigger-binding','confirmed-source-publication','confirmed-regular-operations',
 'confirmed-portable-backup','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c15-market-valuation734',
 'confirmed-c15-evidence-sweep734','confirmed-c15-reviewed-source-poll734','confirmed-c2-owner734']
const scripts=modules.map(f=>new vm.Script(read(f+'.gs.txt'),{filename:f}))
const day='2026-12-30',past='2026-12-29',start=Date.parse(day+'T07:30:00+09:00'),midnight=Date.parse('2026-12-31T00:00:00+09:00')
const handler='runConfirmedC15Dispatcher734',morning='runPortfolioMorningKrxBackfill0845',hourly='runPendingTradeSnapshotRebuild'
function fixture({dates=[day],nav=true,closed=false}={}){
 const x=vm.createContext({console:{info(){},log(){}}});for(const sc of scripts)sc.runInContext(x)
 const c=x._confirmedInputCanonical_,h=a=>hash(c(a)),b={},files={},calls={batch:0,read:0,inspect:0,source:0,writer:0},t={now:start}
 const inv=[handler,'runConfirmedPortableBackup2230','ownerRefreshSingleWriterClock734'].map((handler,i)=>({uid:'uid'+i,handler,eventType:'CLOCK',source:''}))
 const cfg={epoch:'synthetic_test734',projectId:'project',cloudAppId:'cloud',identity:'test',packageSha:h(0),
  triggers:Object.fromEntries(inv.slice(0,2).map(({handler,...v})=>[handler,v]))}
 const root='confirmed_install_'+cfg.epoch+'_',ns=root+'c2_',put=(k,v)=>b[root+k]=JSON.stringify(v),props={
  getProperties(){calls.batch++;return {...b}},getProperty:k=>b[k]??null,setProperty(k,v){b[k]=v}}
 b.confirmed_install_config_v1=c(cfg)
 const env={hash,now:()=>t.now,projectId:()=>cfg.projectId,get:props.getProperty,withUserLock:f=>f(),
  find:name=>files[name]?[files[name]]:[],create:(name,text)=>files[name]={name,text,id:hash(name)},
  readAppData(ref){calls.read++;return files[ref.name]}}
 const issue=(k,o)=>x._issueJointCashRecord734_(env,cfg,k,o)
 const inputs={}
 for(const [k,data] of Object.entries({ledger:[],nav:[],fundUnits:[],fx:[],referenceData:{codeRows:[['123','','ETF','','KRW','KR']]},closingPrices:[[past,'123',0,0,0,'']]})){
  inputs[k]={schema:'test',revision:'1',origin:'test',asOf:past,marketDates:{KRX:past,US:null,FX:past},confirmed:true,data,contentSha:h(data)}
 }
 const bundle={generation:16,calculationVersion:'1',inputs},source=x._confirmedInputManifest_(bundle,hash).source
 const live={source,head:{revision:40,input:{seq:16},snapshot:{seq:25}},pending:false,snapshotGeneration:25}
 const state={rows:[],journal:[],digest:h('state'),generation:25}
 const port={lock:f=>f(),getHead:()=>live.head,getPending:()=>live.pending?{epoch:cfg.epoch}:null}
 const auth={inspect(){calls.inspect++;return structuredClone(live)},io:{lock:f=>f(),readCommittedInputs:()=>bundle,readState:()=>state},
  inspectRollback:()=>({pending:false,routeChanged:false,current:{...live,snapshotDigest:h(1),journalSha:h(2)}})}
 const planRef={sha:h('plan')},targetSha=h(inv),policySha=h('policy'),policyRef=issue('backup-policy',{expiresAt:midnight}),
  controlRef=issue('control',{backupPolicyRef:policyRef,exclusionRef:issue('exclusion',{expiresAt:midnight}),fenceRef:issue('fence',{expiresAt:midnight})}),controlSha=controlRef.sha
 const win=(date,route,runDay)=>({date,route,operation:route,runDay,jobSha:h([date,route]),planSha:planRef.sha,authorized:true,
  costMs:60000,earliest:Date.parse(runDay+'T06:00:00+09:00'),deadline:Date.parse(runDay+'T23:59:00+09:00'),
  expiresAt:midnight,fullRole:false,obligationSha:h([date,route]),lane:hourly})
 const windows=dates.map(d=>win(d,'C_JOINT_DATE',d))
 if(nav)windows.push({...win(day,'C_MARKET_DATE',day),lane:morning,sourceKind:'NAV',sameDayNavPoll734:true,navCodes:['F00002']})
 const workRef=issue('c15-work-734',{ownerReviewed:true,targetSha,policySha,source,expiresAt:midnight,auditAt:midnight,
  tasks:windows.map(w=>({...w,windowSha:h(w)}))})
 const restoreRef=issue('c15-restore-734',{source,head:live.head,ownerReviewed:true,backupReadback:true,restoreReadOnly:true,
  rawVerified:true,targetSha,seed:{},snapshotDigest:h(1),journalSha:h(2)})
 const a={sourceContinuityApproved:true,ownerApproved:true,windows,expiresAt:midnight,activation:{sha:h('act')},workRef,policySha,targetSha,
  active:planRef,policyRef:{sha:policySha},consumerSha:h('consumer'),registryRef:{sha:h('registry')},restoreRef,ref:{sha:h('a')}}
 const jobs=[{kind:'NAV',runDate:day,handler:morning,runDayStatus:'OPEN',providerOpenDates:closed?[]:[day],closed:[],
  sameDayObservation:true,navRetryOnCloseBackfill:true,navObservationThrough:'2026-12-31',from:day,to:day,code:'F00002'}]
 const owner={approval:a,controlSha,controlUntil:midnight,plan:{target:inv,targetSha},active:{eligible:true,planRef,
  plan:{jobs,rollingApproval:true,notBefore:start-1000},expiresAt:midnight}}
 const body={version:1,state:'CLEAN',generation:1}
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
  _confirmedC15VerifyContinuity734_:(_p,_a,_c,r,v)=>v.source.sourceGeneration===r.source.sourceGeneration+1,_selectJointRollingDueDate734_:()=>({date:day,policy:{rolling:true}}),
  _ownerRunScheduledMarketSourceGas734_(handler,event){
   assert.equal(x._confirmedC15ExactSource734_(event,handler).date,day);calls.source++
   return {outcome:'NOT_PUBLISHED'}
  },
  _jointHourlyNavReceiptHold734_:()=>null,
  _retryJointInitialAuthority734_(){calls.writer++
   return {date:day,outcome:'JOINT_CASH_EVIDENCE_HELD'}
  }})
 const transition=(ref,undo=false)=>x._c2Transition734_(env,cfg,props,port,ports,ref,undo)
 const m=transition(),grant=issue('c2-grant-734',{scope:'C2_EXACT_DATED_OBLIGATIONS_734',ownerApproved:true,approvalReceipt:'issue734-comment-1111111111',
  rawResume:true,backupStorePolicySha:policyRef.sha,approvedAt:start,notBefore:start,expiresAt:midnight,exact:m.exact,consumerSha:a.consumerSha,codeSha:m.codeSha,migrationSha:m.migrationSha})
 const router=transition(grant).change.after
 put('c2_route',router)
 const store=x._c2Store734_(env,cfg,props,port)
 const wake=()=>x.runConfirmedC15Dispatcher734({triggerUid:'uid0'})
 function save(phase='VERIFIED_READBACK',renew=true){
  const nextSource={manifestSha:h(17),sourceGeneration:17},rows=[[day,1]]
  const intent={date:day,expectedSource:source,nextSource,policySha,reviewSha:h('r'),evidenceSha:h('e'),controlSha,
   impacts:[{date:day,rowsSha:h(rows)}]}
  put('joint_market734_'+day,{state:phase,intent,publicationSha:h('pub'),verifiedAt:t.now})
  if(phase==='STARTED')return
  live.source=nextSource;if(renew)put('renew_receipt_734',{...lease,sourceGeneration:17})
  if(phase!=='VERIFIED_READBACK')return
  state.rows=rows;state.journal=[{source:nextSource,dates:[day],generation:25,batchSha:hash(JSON.stringify([{date:day,rows}])),
   eventId:x._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',day,nextSource,hash),outcome:'PERSISTED',payloadSha:h(1),beforeDigest:h(2),afterDigest:h(3)}]
 }
 return {x,env,cfg,ports,auth,policyRef,b,root,ns,props,port,calls,t,issue,put,h,store,wake,owner,live,save,state,transition,grant}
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
function rawFixture(){
 const f=fixture(),{x,h,store,env,cfg,live,issue}=f,ext=new Map(),roots=[]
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
  const intent={key:f.h([f.h(w),w.obligationSha,w.date,w.route]),grant:f.grant.sha,leaseEnd:start-1}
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
 assert.equal(f.transition().eligible,false);assert.throws(()=>f.transition(f.grant),/RECONCILE/)
})
test('root survives loss of budget and resumes before independent arrivals',()=>{
 const f=rawFixture(),read=f.io.read
 f.io.read=r=>{f.t.now+=45000;return read(r)}
 const one=f.step()
 assert.ok(one.groups>0&&one.groups<12);assert.equal(one.restoreVerified,false)
 f.add(99);f.io.deadline=f.t.now+330000;assert.ok(f.step().groups>one.groups)
})
