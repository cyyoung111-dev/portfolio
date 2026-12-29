import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const load=n=>readFileSync(new URL('./'+n, import.meta.url),'utf8');
const original=load('owner-writer-renewal734-operating-baseline.gs.txt');
const candidate=load('owner-writer-renewal734-lightweight-candidate.gs.txt');
const manifest=load('confirmed-input-manifest.gs.txt'),pub=load('confirmed-source-publication.gs.txt');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const stamp=x=>Date.parse(x+'+09:00'),MIN=60000,baseTime=stamp('2026-12-26T12:00:00');
const id={epoch:'fixture_epoch_734',projectId:'fixture_project_734',cloudAppId:'fixture_cloud_734',packageSha:hash('fixture package')};
const cfg={...id,triggers:{},maxObjectBytes:8000000};
const root='confirmed_install_'+cfg.epoch,cp=root+'_control_ref',tp=root+'_renew_uid_734',rp=root+'_renew_receipt_734',
 memoKey=root+'_renew_full_observation_734',configKey='confirmed_install_config_v1',folderKey='portfolio_ops_backup_folder_v1';
const triggerName='ownerRefreshSingleWriterClock734';
const src={sourceGeneration:14,manifestSha:hash('fixture source')};
const head={epoch:cfg.epoch,revision:36,input:{seq:14,sha:hash('fixture input')},snapshot:{seq:23,sha:hash('fixture snapshot')}};
function fixture(code=candidate,start=baseTime){
 let now=start,hh=clone(head),source=clone(src),pending=null,locked=false,onUnlock=null,metadataVersion='fixture-locked-version',genuineLock=true,
  failArchive=false,failMemo=false,failHeadRead=false,afterInspect=null,mutationDuringLight=null;
 const counts={reads:0,inspect:0,archive:0,renew:0,directFence:0,inventory:0,schedule:0,joint:0,headReads:0,markerWrites:0,receiptWrites:0};
 const records=new Map(),props=new Map(),logs=[];
 const inventory=[{handler:triggerName,uid:'fixture-renew-trigger',eventType:'CLOCK',source:null},
  ...Array.from({length:8},(_,i)=>({handler:'fixture_regular_'+i,uid:'fixture-uid-'+i,eventType:'CLOCK',source:null}))];
 const set=(k,v)=>props.set(k,JSON.stringify(v)),get=k=>props.has(k)?JSON.parse(props.get(k)):null;
 set(configKey,cfg);props.set(folderKey,'fixture-private-backup-folder');set(tp,{projectId:cfg.projectId,cloudAppId:cfg.cloudAppId,epoch:cfg.epoch,uid:'fixture-renew-trigger'});
 const issue=(kind,body)=>{
  const v={...id,kind,...body},text=JSON.stringify(v),sha=hash(text),ref={id:'fixture_object_'+sha.slice(0,16),name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',sha};
  records.set(ref.sha,{name:ref.name,text});return ref;
 };
 const read=ref=>JSON.parse(records.get(ref.sha).text);
 const makeControl=expiresAt=>{
  const fenceRef=issue('fence',{sourceVersion:metadataVersion,sourceFrozen:true,sourceRestrictionVerified:true,observedAt:now-1000,expiresAt});
  const exclusionRef=issue('exclusion',{ownerReviewed:true,legacyExcluded:true,exclusionScope:'DESTINATION_AUTHORITY',fenceReceiptSha:fenceRef.sha,sourceFenceSha:fenceRef.sha,activeDestinationLegacyWriters:0,destinationAppIsolated:true,legacyCredentialRejected:true,legacyIngressClosed:true,externalWritersBlocked:true,isolationEvidenceSha:hash('fixture isolation'),ingressEvidenceSha:hash('fixture ingress'),expiresAt});
  const scheduleApprovalRef=issue('schedule-approval',{ownerReviewed:true,expiresAt,plan:inventory.slice(1)});
  const backupPolicyRef=issue('backup-policy',{ownerReviewed:true,approved:true,expiresAt,folderId:props.get(folderKey),seed:{epoch:cfg.epoch,revision:1}});
  const readinessRef=issue('readiness',{ownerReviewed:true,expiresAt,entries:[{source:clone(source)}]});
  const r=issue('control',{mode:'CONFIRMED',writesOpen:true,routeActive:true,expiresAt,ownerReviewed:true,fenceRef,exclusionRef,
    fenceReceiptSha:fenceRef.sha,exclusionReceiptSha:exclusionRef.sha,scheduleApprovalRef,backupPolicyRef,readinessRef,initialBackupSha:hash('fixture initial')});
  set(cp,r);return r;
 };
 makeControl(now+45*MIN);
 const env={projectId:()=>cfg.projectId,now:()=>now,hash,get:k=>props.get(k)??null,
  set(k,v){if(k===memoKey){counts.markerWrites++;if(failMemo)throw Error('MEMO_WRITE_FAILURE');}
   if(k===rp)counts.receiptWrites++;props.set(k,v);},
  readAppData(r){counts.reads++;return records.get(r.sha);},
  withUserLock(fn){return fn();}};
 const port={lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;if(onUnlock){const hook=onUnlock;onUnlock=null;hook();}}},
  getHead(){assert.ok(locked);counts.headReads++;if(failHeadRead)throw Error('HEAD_READ_FAILURE');
   if(mutationDuringLight){const hook=mutationDuringLight;mutationDuringLight=null;hook();}
   return clone(hh);},getPending(){assert.ok(locked);return pending;}};
 class Clock extends Date {constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=vm.createContext({Date:Clock,console:{log:s=>logs.push(JSON.parse(s))},ScriptApp:{getScriptId:()=>cfg.projectId},
  _ownerControlRecordGasEnv1680_:()=>env,_confirmedInstalledPorts_:()=>({cfg}),
  _snapshotGasOwnerTriggerInventory_:()=>{counts.inventory++;return clone(inventory);},
  _ownerDirectLockObservation1680_:()=>{counts.directFence++;return {metadata:{version:metadataVersion,contentRestrictions:[{readOnly:genuineLock}]},observedAt:now};},
  _confirmedLegacyExclusionValid_:(x,f)=>x.fenceReceiptSha===f&&x.ownerReviewed===true,
  _ownerCheckScheduleInventory1680_:(_,actual,expected)=>{counts.schedule++;return {installed:actual.length,uidReadback:JSON.stringify(actual)===JSON.stringify(expected)};},
  _confirmedInputGasPort_:()=>port,
  _makeConfirmedInputAuthority_:()=>({inspect(){counts.inspect++;if(afterInspect){const h=afterInspect;afterInspect=null;h();}return {head:clone(hh),source:clone(source),snapshotGeneration:hh.snapshot.seq,pending:pending!==null};}}),
  _ownerCheckArchiveRenewalReadiness734_:()=>{counts.archive++;if(failArchive)throw Error('FIXTURE_ARCHIVE_FAILURE');},
  _ownerRefreshFromManagementGas1680_:(expected,p)=>{counts.renew++;assert.deepEqual(clone(expected),get(cp));const r=makeControl(p.expiresAt);
   return {verified:true,mode:'CONFIRMED',writesOpen:true,routeActive:true,controlSha:r.sha,expiresAt:p.expiresAt};},
  get SpreadsheetApp(){throw Error('LIVE_SHEET');},get UrlFetchApp(){throw Error('LIVE_NETWORK');},get PropertiesService(){throw Error('LIVE_PROPERTIES');}});
 vm.runInContext(manifest+'\n'+pub+'\n'+code,ctx);
 const realJoint=ctx._recordJointNaturalLeaseGas734_;
 ctx._recordJointNaturalLeaseGas734_=(...args)=>{counts.joint++;return realJoint(...args)};
 const tick=(offset=0,manual=false,event={triggerUid:'fixture-renew-trigger'})=>{now+=offset*MIN;return clone(ctx._ownerLease734Renew_(event,manual));};
 const control=()=>read(get(cp)),resetCounts=()=>Object.keys(counts).forEach(k=>counts[k]=0);
 return {ctx,counts,logs,tick,control,get,set,props,records,inventory,issue,read,makeControl,resetCounts,
  now:()=>now,advance:m=>now+=m*MIN,changeHead:()=>{hh.revision++;hh.snapshot.seq++;hh.snapshot.sha=hash('new snapshot '+hh.revision);},
  replaceHead:v=>hh=clone(v),head:()=>clone(hh),setPending:v=>pending=v,source:()=>clone(source),
  setLock:v=>genuineLock=v,setVersion:v=>metadataVersion=v,setArchiveFail:v=>failArchive=v,
  setMemoFail:v=>failMemo=v,setHeadReadFail:v=>failHeadRead=v,setAfterInspect:v=>afterInspect=v,
  setUnlock:v=>onUnlock=v,setLightRace:v=>mutationDuringLight=v};
}
test('exact captured baseline fingerprint and candidate only changes one GAS file entrypoint',()=>{
 let h=0x811c9dc5;for(let i=0;i<original.length;i++)h=Math.imul(h^original.charCodeAt(i),0x01000193);
 assert.equal(original.length,6674);assert.equal((h>>>0).toString(16),'9a9f00df');
 assert.match(candidate,/function ownerRefreshSingleWriterClock734\(e\)\{return _ownerLease734Renew_\(e,false\);\}/);
});
test('previous implementation repeatedly performs full archive/source read on not-due ticks',()=>{
 const a=fixture(original);a.tick();a.tick(5);a.tick(5);
 assert.equal(a.counts.inspect,3);assert.equal(a.counts.archive,3);assert.equal(a.counts.receiptWrites,3);
});
test('first tick still full; next two unchanged not-due ticks avoid exact source/backup full scans and never refresh receipt',()=>{
 const a=fixture(),first=a.tick(),r=a.get(rp),m=a.get(memoKey),control=a.get(cp);
 assert.equal(first.outcome,'UNCHANGED_NOT_DUE');assert.equal(m.kind,'OWNER_LEASE734_FULL_OBSERVATION_V1');
 a.resetCounts();for(let i=0;i<2;i++){
  let b=a.tick(5);assert.equal(b.outcome,'NOT_DUE_LIGHTWEIGHT');assert.equal(b.fullVerificationPerformed,false);
  assert.equal(b.renewed,false);assert.equal(b.receiptUnchanged,true);
 }
 assert.equal(a.counts.inspect,0);assert.equal(a.counts.archive,0);assert.equal(a.counts.renew,0);
 assert.equal(a.counts.receiptWrites,0);assert.equal(a.counts.markerWrites,0);
 assert.equal(a.counts.directFence,2);assert.equal(a.counts.inventory,2);
 assert.deepEqual(a.get(rp),r);assert.deepEqual(a.get(cp),control);assert.deepEqual(a.get(memoKey),m);
 assert.equal(a.counts.reads,6); // control, fence, exclusion every tick
});
test('full audit at age >12 min / near due; actual 26min renewal remains exactly original',()=>{
 const a=fixture();a.tick();a.tick(5);a.tick(5);
 assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 const b=a.tick(5);assert.equal(b.outcome,'RENEWED');assert.equal(a.counts.renew,1);
 assert.equal(a.get(rp).outcome,'RENEWED');assert.equal(a.control().expiresAt,a.now()+45*MIN);
 assert.equal(a.tick(5).outcome,'NOT_DUE_LIGHTWEIGHT');
});
test('manual, missing memo, expired or insufficient remaining lease do not defer',()=>{
 const a=fixture();a.tick();a.props.delete(memoKey);assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 const b=fixture();b.tick();assert.throws(()=>b.tick(5,true),/NO_LATER_REVIEWED_EXPIRY/);
 const c=fixture();c.tick();c.advance(46);assert.throws(()=>c.tick(),/NOT_CURRENT_CONFIRMED/);
 const d=fixture();d.tick();d.makeControl(d.now()+31*MIN);assert.equal(d.tick().outcome,'UNCHANGED_NOT_DUE');
});
test('current live lock and trigger identity still checked before lightweight path',()=>{
 const a=fixture();a.tick();a.setLock(false);assert.throws(()=>a.tick(5),/OLD_FENCE/);
 const b=fixture();b.tick();b.setVersion('wrong');assert.throws(()=>b.tick(5),/OLD_FENCE/);
 const c=fixture();c.tick();assert.throws(()=>c.tick(5,false,{triggerUid:'wrong'}),/EVENT/);
 const d=fixture();d.tick();d.inventory.push({...d.inventory[0]});assert.throws(()=>d.tick(5),/TRIGGER_BINDING/);
});
test('control/head/pending changes and inventory drift force original full verification',()=>{
 const a=fixture();a.tick();a.changeHead();assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');assert.equal(a.counts.inspect,2);
 const b=fixture();b.tick();b.setPending({fixture:true});assert.throws(()=>b.tick(5),/SOURCE_PENDING/);
 const c=fixture();c.tick();c.inventory[1].uid='changed';assert.throws(()=>c.tick(5),/DEPENDENCIES/);
 const d=fixture();d.tick();d.makeControl(d.now()+44*MIN);d.advance(5);assert.equal(d.tick().outcome,'UNCHANGED_NOT_DUE');
});
test('backup folder, runtime configuration and last receipt changes invalidate hint',()=>{
 const a=fixture();a.tick();a.props.set(folderKey,'unexpected');assert.throws(()=>a.tick(5),/DEPENDENCIES/);
 const b=fixture();b.tick();b.set(configKey,{...cfg,maxObjectBytes:1});assert.equal(b.tick(5).outcome,'UNCHANGED_NOT_DUE');
 const c=fixture();c.tick();c.set(rp,{...c.get(rp),sourceGeneration:15});assert.equal(c.tick(5).outcome,'UNCHANGED_NOT_DUE');
});
test('missing or malformed full memo and optional property failure fall back to full path',()=>{
 const a=fixture();a.tick();a.props.set(memoKey,'invalid');assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 const b=fixture();b.setMemoFail(true);assert.equal(b.tick().outcome,'UNCHANGED_NOT_DUE');assert.equal(b.tick(5).outcome,'UNCHANGED_NOT_DUE');
 assert.equal(b.counts.archive,2);
});
test('source pointer races in light port force full path, no financial mutation',()=>{
 const a=fixture();a.tick();a.setLightRace(()=>a.changeHead());
 assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');assert.equal(a.counts.inspect,2);assert.equal(a.counts.renew,0);
 const b=fixture();b.tick();b.setLightRace(()=>b.makeControl(b.now()+45*MIN));
 assert.throws(()=>b.tick(5),/NOT_DUE_RECEIPT_DRIFT/);assert.equal(b.counts.inspect,2);
});
test('failed full validation invalidates old hint even if original head returns',()=>{
 const a=fixture();a.tick();const h=a.head();a.changeHead();a.setArchiveFail(true);
 assert.throws(()=>a.tick(5),/FIXTURE_ARCHIVE_FAILURE/);
 a.replaceHead(h);a.setArchiveFail(false);assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 assert.equal(a.counts.archive,3);
});
test('cannot re-use hint when pointer changes during full inspection; old memo not refreshed',()=>{
 const a=fixture();a.tick();a.advance(15);a.setAfterInspect(()=>a.changeHead());
 assert.equal(a.tick().outcome,'UNCHANGED_NOT_DUE');
 assert.equal(typeof a.get(memoKey).headSha,'string');
});
test('midnight guard forces every tick full and reuses unchanged production continuity reducer',()=>{
 const a=fixture(candidate,stamp('2026-12-26T23:50:00'));
 const date='2026-12-26',key=root+'_joint_auto_closeout_'+date+'_continuity',c=a.control(),r=a.get(cp);
 const init={...id,date,state:'TRACKING',archiveSha:hash('archive'),inputObjectSha:head.input.sha,
  source:clone(src),startedAt:a.now()-5*MIN,lastAt:a.now()-5*MIN,lastControlSha:r.sha,coveredThrough:c.expiresAt,
  witnessSha:hash('start')};
 a.set(key,init);
 for(let i=0;i<4;i++){const x=a.tick(i?5:0);assert.equal(x.outcome,'UNCHANGED_NOT_DUE');}
 assert.equal(a.counts.inspect,4);assert.equal(a.counts.archive,4);
 const end=a.get(key);assert.equal(end.state,'MIDNIGHT_VERIFIED');assert.ok(end.observedThrough>=stamp('2026-12-27T00:00:00'));
 assert.equal(a.get(memoKey),null);
});
test('guard begins before 22:00 and extends through 01:05; no false continuity receipt',()=>{
 for(const str of ['2026-12-26T21:55:00','2026-12-26T22:00:00','2026-12-26T23:55:00','2026-12-27T00:55:00']){
  const a=fixture(candidate,stamp(str));a.tick();assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 }
});
test('manual call does not produce a lightweight outcome even with valid memo',()=>{
 const a=fixture();a.tick();a.advance(35);a.makeControl(a.now()+10*MIN);
 const r=a.tick(0,true);assert.equal(r.outcome,'RENEWED');assert.equal(r.triggerVerified,false);
});
test('24-hour 288-tick simulation compares actual baseline and candidate logic without network or finance',()=>{
 const baseline=fixture(original,stamp('2026-12-26T00:00:00')),light=fixture(candidate,stamp('2026-12-26T00:00:00'));
 let skipped=0;
 for(let i=0;i<288;i++){const a=baseline.tick(i?5:0),b=light.tick(i?5:0);
  if(b.outcome==='NOT_DUE_LIGHTWEIGHT')skipped++;
  else assert.equal(b.outcome,a.outcome);
  assert.equal(baseline.control().expiresAt,light.control().expiresAt);
 }
 assert.equal(baseline.counts.renew,light.counts.renew);assert.ok(skipped>0);
 assert.equal(baseline.counts.archive-light.counts.archive,skipped);
 assert.equal(baseline.counts.directFence,light.counts.directFence);
 console.log(JSON.stringify({syntheticTicks:288,skipped,baseline:baseline.counts,optimized:light.counts}));
});

test('renewal crossing midnight keeps production reducer and exact previous/next control lineage',()=>{
 const a=fixture(candidate,stamp('2026-12-26T23:45:00'));a.makeControl(a.now()+25*MIN);
 const date='2026-12-26',key=root+'_joint_auto_closeout_'+date+'_continuity',c=a.control(),r=a.get(cp);
 a.set(key,{...id,date,state:'TRACKING',archiveSha:hash('archive'),inputObjectSha:head.input.sha,source:clone(src),
  startedAt:a.now()-5*MIN,lastAt:a.now()-5*MIN,lastControlSha:r.sha,coveredThrough:c.expiresAt,witnessSha:hash('start')});
 const first=a.tick();assert.equal(first.outcome,'RENEWED');assert.notEqual(first.controlSha,r.sha);
 assert.equal(a.get(key).lastControlSha,first.controlSha);
 for(let i=0;i<3;i++)assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 assert.equal(a.get(key).state,'MIDNIGHT_VERIFIED');assert.equal(a.counts.renew,1);
});
test('full no-op receipt does not claim success after late head or control drift',()=>{
 const a=fixture();a.tick();a.advance(15);const old=a.get(rp);a.setAfterInspect(()=>{});a.setLightRace(()=>a.changeHead());
 assert.throws(()=>a.tick(),/NOT_DUE_RECEIPT_DRIFT/);assert.deepEqual(a.get(rp),old);
 const b=fixture();b.tick();b.advance(15);const oldB=b.get(rp);b.setLightRace(()=>b.makeControl(b.now()+45*MIN));
 assert.throws(()=>b.tick(),/NOT_DUE_RECEIPT_DRIFT/);assert.deepEqual(b.get(rp),oldB);
});
test('memo cannot claim source state from a future or unsigned-looking prior receipt',()=>{
 const a=fixture();a.tick();let m=a.get(memoKey);a.set(memoKey,{...m,verifiedAt:a.now()+MIN});
 assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 const b=fixture();b.tick();let r=b.get(rp);b.set(rp,{...r,triggerVerified:false});assert.equal(b.tick(5).outcome,'UNCHANGED_NOT_DUE');
});

test('backup destination drift during inspection cannot certify a new folder',()=>{
 const a=fixture(),folder=a.props.get(folderKey);
 a.setAfterInspect(()=>a.props.set(folderKey,'unverified-folder'));
 assert.throws(()=>a.tick(),/PRECOMMIT_DRIFT|NOT_DUE_RECEIPT_DRIFT/);
 assert.equal(a.counts.receiptWrites,0);
 assert.throws(()=>a.tick(5),/DEPENDENCIES/);
 a.props.set(folderKey,folder);
 assert.equal(a.tick(5).outcome,'UNCHANGED_NOT_DUE');
 assert.equal(a.tick(1).outcome,'NOT_DUE_LIGHTWEIGHT');
});
test('failed manual audit prevents deferral until a successful full retry',()=>{
 const a=fixture();a.tick();const prior=a.get(rp);
 a.setArchiveFail(true);
 assert.throws(()=>a.tick(1,true),/FIXTURE_ARCHIVE_FAILURE/);
 assert.deepEqual(a.get(rp),prior);
 assert.throws(()=>a.tick(1),/FIXTURE_ARCHIVE_FAILURE/);
 a.setArchiveFail(false);
 assert.equal(a.tick(1).outcome,'UNCHANGED_NOT_DUE');
 assert.equal(a.tick(1).outcome,'NOT_DUE_LIGHTWEIGHT');
});
test('due renewal stops before mutation on backup drift and retries once after restoration',()=>{
 const a=fixture(),folder=a.props.get(folderKey),before=a.get(cp);
 a.setAfterInspect(()=>a.props.set(folderKey,'changed'));
 assert.throws(()=>a.tick(20),/PRECOMMIT_DRIFT/);
 assert.equal(a.counts.renew,0);assert.deepEqual(a.get(cp),before);
 a.props.set(folderKey,folder);
 assert.equal(a.tick(5).outcome,'RENEWED');
 assert.equal(a.tick().outcome,'NOT_DUE_LIGHTWEIGHT');
 assert.equal(a.counts.renew,1);
});
test('a check crossing the 12-minute boundary during unlock must run in full',()=>{
 const a=fixture();a.tick();a.setUnlock(()=>a.advance(1));
 assert.equal(a.tick(12).outcome,'UNCHANGED_NOT_DUE');
 assert.equal(a.counts.archive,2);
});
