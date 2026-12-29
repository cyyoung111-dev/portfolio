import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixture as coreFixture} from './confirmed-c-process734-candidate.test.mjs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE');},get ScriptApp(){throw Error('LIVE');},
 get Drive(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');},get PropertiesService(){throw Error('LIVE');}});
vm.runInContext(['independent-writer-gate','trigger-binding','confirmed-input-manifest','confirmed-input-authority',
 'confirmed-calculation-coordinator','confirmed-financial-calculator','confirmed-source-publication',
 'confirmed-portable-backup','confirmed-installed-owner-ports','confirmed-c-process734-candidate','confirmed-c-process734-shadow-bridge'].map(load).join('\n'),ctx);
const digest=v=>hash(ctx._confirmedInputCanonical_(v));
const DAY='2026-12-29',dateAt=Date.parse(DAY+'T17:00:00+09:00'),midnight=Date.parse(DAY+'T00:00:00+09:00')+86400000;

function bridgeFixture(){
 const f=coreFixture(),credential='synthetic-independent-credential-734';
 const cfg={...f.cfg,projectId:'fixture_project_734_id',cloudAppId:'fixture_cloud_734_id',maxObjectBytes:1000000,
  credentialSha:hash(credential),legacyCredentialSha:hash('synthetic-legacy-credential-734')};
 cfg.identity=cfg.cloudAppId;cfg.release=cfg.packageSha;cfg.triggers={'fixture-route':{uid:'fixture-clock',eventType:'CLOCK',source:''}};
 const identity={epoch:cfg.epoch,projectId:cfg.projectId,cloudAppId:cfg.cloudAppId,packageSha:cfg.packageSha};
 const body=clone(f.body),bundle=clone(f.bundle);bundle.generation=1;
 const source=clone(ctx._confirmedInputManifest_(bundle,hash)).source;
 Object.assign(body,identity);
 let head=null,pending=null,locked=false,ownerLocked=false,count=0,objectReads=0,objectWrites=0,ownerReads=0,now=dateAt;
 const records=new Map(),objects=new Map(),props=new Map(),archiveFiles=new Map();
 const port={hash,bytes:s=>Buffer.byteLength(s),lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  getHead:()=>clone(head),getPending:()=>clone(pending),
  setHead(v){assert.ok(locked);head=clone(v);objectWrites++;},setPending(v){assert.ok(locked);pending=clone(v);objectWrites++;},
  createObject(name,text){assert.ok(locked);const id='fixture-object-'+(++count).toString().padStart(8,'0');objects.set(id,{name,text});objectWrites++;return {name,id};},
  readObject(r){assert.ok(locked);objectReads++;return objects.get(r.id);}};
 const a=ctx._makeConfirmedInputAuthority_(port,cfg),calculator=ctx._makeConfirmedFinancialCalculator_();
 const input=ctx._confirmedInputManifest_(bundle,hash);
 const rows=clone(calculator({date:DAY,kind:'DAILY_CLOSE',calculationVersion:bundle.calculationVersion,manifest:input.manifest,
  inputs:Object.fromEntries(Object.entries(bundle.inputs).map(([k,v])=>[k,v.data]))}).rows);
 const seed=clone(a.initialize(bundle,{schema:1,epoch:cfg.epoch,generation:1,digest:hash(JSON.stringify(rows)),source,rows,journal:[]}).head||a.inspect().head);
 const w=ctx._makeConfirmedInputSnapshotWriter_(a.io,cfg),coordinator=ctx._makeConfirmedCalculationCoordinator_(w,hash,calculator);
 const execute=(date=DAY)=>coordinator.run({credential,epoch:cfg.epoch,kind:'DAILY_CLOSE',date,expectedSource:source});
 // Establish a real journal using the existing isolated authority, not a
 // fictitious verified receipt. All subsequent bridge operations are read-only.
 const commit=clone(execute());
 const otherReceipt=()=>{const state=a.io.lock(()=>a.io.readState()),date='2026-12-28',other=rows.map(r=>[date,...r.slice(1)]);
  return w.dispatch({action:'save',credential,epoch:cfg.epoch,eventId:ctx._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',date,source,hash),
   expectedGeneration:state.generation,expectedDigest:state.digest,source,batch:[{date,rows:other,confirmed:true}]});};
 const root='confirmed_install_'+cfg.epoch+'_',legacyFile='fixture-legacy-source-file';
 const prefix='portfolio-owner-'+cfg.epoch+'-';
 const put=(kind,b)=>{
  const text=JSON.stringify({...b,...identity,kind}),sha=hash(text),ref={id:'fixture-record-'+sha.slice(0,16),name:prefix+kind+'-'+sha+'.json',sha};
  records.set(ref.id,{name:ref.name,text});return ref;
 };
 const env={now:()=>now,hash,projectId:()=>cfg.projectId,get:k=>props.get(k)??null,
  readAppData:r=>{ownerReads++;return records.get(r.id);},
  withUserLock(fn){assert.equal(ownerLocked,false);ownerLocked=true;try{return fn();}finally{ownerLocked=false;}}};
 props.set('confirmed_install_config_v1',JSON.stringify(cfg));props.set(root+'legacy_source_file_id',legacyFile);
 const expiry=midnight+3600000;
 const fenceRef=put('fence',{ownerReviewed:true,sourceFrozen:true,sourceRestrictionVerified:true,sourceFileIdSha:hash(legacyFile),sourceVersion:'42',
  sourceLockEvidenceSha:hash('lock-evidence'),observedAt:dateAt-60000,expiresAt:expiry});
 const exclusionRef=put('exclusion',{ownerReviewed:true,legacyExcluded:true,exclusionScope:'DESTINATION_AUTHORITY',
  sourceFenceSha:fenceRef.sha,activeDestinationLegacyWriters:0,destinationAppIsolated:true,legacyCredentialRejected:true,
  legacyIngressClosed:true,externalWritersBlocked:true,isolationEvidenceSha:hash('isolation'),ingressEvidenceSha:hash('ingress'),expiresAt:expiry});
 const controlRef=put('control',{ownerReviewed:true,mode:'CONFIRMED',writesOpen:true,routeActive:true,expiresAt:expiry,
  fenceReceiptSha:fenceRef.sha,exclusionReceiptSha:exclusionRef.sha,fenceRef,exclusionRef});
 props.set(root+'control_ref',JSON.stringify(controlRef));
 Object.assign(body,{externalExclusionSha:exclusionRef.sha,sourceFileIdSha:hash(legacyFile),sourceVersion:'42',expiresAt:expiry});
 let version='42',frozen=true,triggerUid='fixture-clock',owned=true,stale=false,closeIndex=null,evidenceHook=null;
 let receipts=f.receipts.map(r=>({...clone(r),source}));
 const adapter={date:DAY,handler:'fixture-route',event:{triggerUid:'fixture-clock'},credential,
  readPolicy:()=>({sha:digest(body),version:1,body:clone(body)}),readPolicyPin:()=>({sha:digest(body),version:1}),
  readLockObservation:()=>({observedAt:stale?now-300001:now,metadata:{id:legacyFile,ownedByMe:owned,trashed:false,
   mimeType:'application/vnd.google-apps.spreadsheet',version,contentRestrictions:[{readOnly:frozen}]} }),
  listOwnerTriggers:()=>[{handler:'fixture-route',uid:triggerUid,eventType:'CLOCK',source:''}],nonce:()=> 'synthetic-nonce',
  readVerifiedEvidence:()=>{if(evidenceHook)evidenceHook();return clone(receipts);},
  readCloseoutIndex:()=>closeIndex?clone(closeIndex):null,backupRead:r=>archiveFiles.get(r.id)};
 function make(){const bridge=ctx._makeConfirmedC734ShadowBridge_(cfg,env,port,adapter);return ctx._makeConfirmedCProcess734Candidate_(cfg,bridge.io);}
 function durable(){
  adapter.admissionMode='DURABLE_SHADOW_ONLY';
  const ref=put('c734-durable-shadow-approval',{scope:'C734_DURABLE_SHADOW_ONLY',ownerReviewed:true,approvalReceiptSha:body.approvalReceiptSha,
   policySha:digest(body),route:adapter.handler,triggerUid:adapter.event.triggerUid,notBefore:body.notBefore,expiresAt:expiry,
   fenceRef,exclusionRef,fenceReceiptSha:fenceRef.sha,exclusionReceiptSha:exclusionRef.sha});
  props.set(root+'c734_durable_shadow_ref',JSON.stringify(ref));props.delete(root+'control_ref');
 }
 function req(){return {date:DAY,policySha:digest(body),consumerSha:body.consumerSha,route:'fixture-route',triggerUid:'fixture-clock',expectedSource:source};}
 function seal(){
  now=midnight-5*60000;
  const current=a.inspect(),archive=clone(a.exportBackup(seed,current.head)),archiveRef={id:'fixture-backup-archive-734',name:'portfolio-backup-'+cfg.epoch+'-'+archive.archiveSha+'.json',sha:archive.archiveSha};
  archiveFiles.set(archiveRef.id,{name:archiveRef.name,text:JSON.stringify(archive)});
  closeIndex={date:DAY,source,capturedAt:now,archiveRef,inputObjectSha:current.head.input.sha};
  const key=root+'joint_auto_closeout_'+DAY+'_continuity';
  const anchor={...identity,date:DAY,state:'TRACKING',archiveSha:archive.archiveSha,inputObjectSha:current.head.input.sha,source,
   startedAt:now,lastAt:now,lastControlSha:controlRef.sha,coveredThrough:expiry,witnessSha:hash('anchor')};
  props.set(key,JSON.stringify(anchor));now=midnight+60000;
  const next=ctx._advanceJointCloseoutContinuity734_(env,cfg,anchor,{...identity,at:now,expiresAt:expiry,outcome:'UNCHANGED_NOT_DUE',
   mode:'CONFIRMED',triggerVerified:true,source,inputObjectSha:current.head.input.sha,controlSha:controlRef.sha,previousControlSha:controlRef.sha});
  props.set(key,JSON.stringify(next));
 }
 return {cfg,env,port,adapter,body,source,props,records,archiveFiles,objects,root,controlRef,seed,a,commit,rows,req,make,seal,execute,durable,otherReceipt,
  counts:()=>({objectReads,objectWrites,ownerReads}),reset:()=>{objectReads=0;ownerReads=0;},setVersion:x=>version=x,setFrozen:x=>frozen=x,
  setUid:x=>triggerUid=x,setOwned:x=>owned=x,setStale:x=>stale=x,setNow:x=>now=x,
  hookEvidence:f=>evidenceHook=f,pending:x=>pending=x};
}
test('C shadow bridge reads actual immutable input/snapshot and exact real writer receipt, no new write or calculation',()=>{
 const f=bridgeFixture(),before=f.counts().objectWrites;f.reset();
 const p=f.make().evaluate(f.req());
 assert.equal(p.outcome,'SOURCE_CONFIRMED_READBACK_SHADOW');assert.equal(p.rowsSha,digest(f.rows));assert.equal(p.calculated,false);
 assert.equal(p.financialWrite,false);assert.equal(f.counts().objectWrites,before);
 assert.equal(f.counts().objectReads,2,'capture verifies one input and one snapshot only; pointer guarded later');
});
test('existing real trigger, source freeze/version and exact owner control pin reject drift',()=>{
 for(const change of [f=>f.setVersion('43'),f=>f.setFrozen(false),f=>f.setUid('wrong'),f=>f.setOwned(false),f=>f.setStale(true),
  f=>f.props.delete(f.root+'control_ref')]){
  const f=bridgeFixture(),before=f.counts().objectWrites;change(f);
  assert.throws(()=>f.make().evaluate(f.req()),/DRIFT|LOCK_OBSERVATION|TRIGGER|MISSING|REF/);
  assert.equal(f.counts().objectWrites,before);
 }
});
test('pending or actual head drift held using the original authority lock and no writer',()=>{
 const f=bridgeFixture();f.pending({uncertain:true});assert.throws(()=>f.make().evaluate(f.req()),/PENDING/);
 const g=bridgeFixture(),before=g.counts().objectWrites;g.hookEvidence(()=>g.pending({uncertain:true}));
 assert.throws(()=>g.make().evaluate(g.req()),/HEAD_DRIFT/);assert.equal(g.counts().objectWrites,before);
});
test('real backup export/read-only restore and real midnight reducer produce exact EOD shadow only',()=>{
 const f=bridgeFixture();f.seal();const before=f.counts().objectWrites;
 const p=f.make().evaluate(f.req());assert.equal(p.outcome,'EOD_VERIFIED_SHADOW');assert.equal(p.eodVerified,true);
 assert.equal(p.financialWrite,false);assert.equal(f.counts().objectWrites,before);
 const key=f.root+'joint_auto_closeout_'+DAY+'_continuity',v=JSON.parse(f.props.get(key));
 f.props.set(key,JSON.stringify({...v,state:'TRACKING'}));
 assert.equal(f.make().evaluate(f.req()).outcome,'SOURCE_CONFIRMED_READBACK_SHADOW');
});
test('actual external financial archive tamper cannot become an EOD proof',()=>{
 const f=bridgeFixture();f.seal();const stored=[...f.archiveFiles.values()][0],a=JSON.parse(stored.text);
 a.payload.objects[0].text+='tampered';stored.text=JSON.stringify(a);
 assert.throws(()=>f.make().evaluate(f.req()),/CONFIRMED_BACKUP_ARCHIVE_HASH/);
});

function rawFixture(){
 const f=bridgeFixture(),core=f.make(),cfg=f.cfg,source=f.source,records=new Map(),outside=new Map();
 const put=(kind,v)=>{
  const body=kind==='market-raw'?{epoch:cfg.epoch,projectId:cfg.projectId,...v}:{epoch:cfg.epoch,projectId:cfg.projectId,cloudAppId:cfg.cloudAppId,packageSha:cfg.packageSha,...v,kind};
  const text=JSON.stringify(body),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';
  const ref={id:'fixture-'+sha.slice(0,16),sha,name};records.set(ref.id,{name,text});return ref;
 };
 const bytes=Buffer.from('synthetic official input bytes'),raw=put('market-raw',{meta:{rawSha:hash(bytes)},base64:bytes.toString('base64')});
 const job={kind:'CLOSE',date:DAY},jobSha=digest(job);
 const receipt=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,confirmed:false,
  sourceEvidenceVerified:false,result:{retained:[{ref:JSON.stringify(raw),rawSha:hash(bytes)}]}});
 const codec={roots:[receipt],pendingMarketReceipts:[{jobSha,ref:receipt}],hash,
  hashBase64:b=>hash(Buffer.from(b,'base64')),read:r=>records.get(r.id),resolveMarketReceipt:(k,d)=>k===jobSha&&d===receipt.sha?receipt:null,assertStable:()=>{}};
 const backup={create(name,text){const ref={id:'outside-'+hash(name).slice(0,16),name};outside.set(ref.id,{name,text,ref});return ref;},
  read(r){const a=outside.get(r.id);return a?{name:a.name,text:a.text}:null;}};
 const financialArchiveSha=hash('synthetic finance archive'),saved=ctx._saveConfirmedPortableEvidence734_(cfg,financialArchiveSha,{source},backup,codec);
 const manifest=[...outside.values()].find(x=>x.name.endsWith(saved.manifestSha+'.json')),m=JSON.parse(manifest.text);
 const payload={schema:'portfolio-evidence-set-v1',epoch:cfg.epoch,source,financialArchiveSha,
  members:[{sha:saved.manifestSha,ref:manifest.ref}],requiredReceipts:[{jobSha,ref:receipt}],readOnly:true};
 const set={payload,sha:digest(payload)};
 const inventory=m.payload.refs.map((x,i)=>({sha:x.original.sha,sequence:i+1,externalId:x.archived.id,externalVersion:'1',externalVersionVerified:true}));
 const target={epoch:cfg.epoch,projectId:cfg.projectId,cloudAppId:cfg.cloudAppId,packageSha:cfg.packageSha,
  storePolicySha:hash('private backup policy'),watermark:inventory.length,inventorySha:digest(inventory.map(x=>[x.sequence,x.sha])),
  source,financialArchiveSha,requiredReceiptShas:[receipt.sha]};
 const receipts=inventory.map(x=>core.rawReadback(target,x,{id:x.externalId,version:'1',afterVersion:'1',text:outside.get(x.externalId).text,storePolicySha:target.storePolicySha}));
 records.clear(); // independent restore must not access original AppData
 const restore=()=>ctx._verifyC734RawRestoreShadow_(cfg,target,inventory,receipts,set,backup,{...codec,read(){throw Error('LIVE_ORIGINAL_FORBIDDEN');}},core);
 return {f,core,target,inventory,receipts,set,outside,restore,raw};
}
test('actual existing portable evidence-set restore covers the C watermark without original raw reads or writes',()=>{
 const f=rawFixture(),p=f.restore();
 assert.equal(p.outcome,'RESTORE_SHADOW_VERIFIED');assert.equal(p.restoreVerified,true);assert.equal(p.backupComplete,false);
 assert.equal(p.coveredObjects,f.inventory.length);assert.equal(p.financialWrite,false);
 const raw=f.inventory.find(x=>x.sha===f.raw.sha);f.outside.get(raw.externalId).text+='corrupt';
 assert.throws(f.restore,/EVIDENCE_RESTORE|EVIDENCE_HASH/);
});
test('verified object bytes absent from restored manifest cannot falsely complete C watermark',()=>{
 const f=rawFixture(),text='independently copied but not in evidence set',item={sha:hash(text),sequence:f.inventory.length+1,externalId:'fixture-extra-raw',externalVersion:'1',externalVersionVerified:true};
 f.inventory.push(item);f.target.watermark++;f.target.inventorySha=digest(f.inventory.map(x=>[x.sequence,x.sha]));
 f.receipts.push(f.core.rawReadback(f.target,item,{id:item.externalId,version:'1',afterVersion:'1',text,storePolicySha:f.target.storePolicySha}));
 assert.throws(f.restore,/C734_RAW_RESTORE_COVERAGE/);
});
test('restore cannot switch archive, source, receipt graph or incomplete object coverage',()=>{
 const f=rawFixture();f.receipts.pop();assert.equal(f.restore().outcome,'OBJECTS_PENDING');
 for(const change of [f=>f.target.financialArchiveSha=hash('wrong archive'),f=>f.target.source={...f.target.source,sourceGeneration:99},
   f=>f.target.requiredReceiptShas=[]]){
  const g=rawFixture();change(g);assert.throws(g.restore,/C734_RAW_RESTORE_TARGET/);
 }
});
test('durable C shadow uses separately scoped reviewed proof without any rolling control pointer, never grants a write',()=>{
 const f=bridgeFixture();f.durable();const before=f.counts().objectWrites;
 const p=f.make().evaluate(f.req());
 assert.equal(p.outcome,'SOURCE_CONFIRMED_READBACK_SHADOW');assert.equal(p.calculated,false);
 assert.equal(p.financialWrite,false);assert.equal(p.publicationAuthorized,false);
 assert.equal(f.props.get(f.root+'control_ref'),undefined);assert.equal(f.counts().objectWrites,before);
 // The candidate does not manufacture C end-of-day proof from a previous
 // generation of rolling control, even after midnight.
 f.setNow(midnight+60000);
 assert.equal(f.make().evaluate(f.req()).outcome,'SOURCE_CONFIRMED_READBACK_SHADOW');
});
test('durable C shadow policy expiry, stale source observation, and revoked proof pointer fail closed',()=>{
 for(const change of [f=>f.setVersion('43'),f=>f.setStale(true),f=>f.props.delete(f.root+'c734_durable_shadow_ref')]){
  const f=bridgeFixture();f.durable();change(f);
  assert.throws(()=>f.make().evaluate(f.req()),/LIVE_FENCE_DRIFT|LOCK_OBSERVATION|REF/);
 }
 const f=bridgeFixture();f.durable();f.setNow(f.body.expiresAt);assert.equal(f.make().evaluate(f.req()).outcome,'POLICY_HELD');
});
test('an actual historical receipt after another date commit is not current readback',()=>{
 const f=bridgeFixture();f.otherReceipt();const before=f.counts().objectWrites;
 const p=f.make().evaluate(f.req());assert.equal(p.outcome,'SOURCE_CONFIRMED_PREVIEW');assert.equal(p.calculated,true);
 assert.equal(p.rowsSha,digest(f.rows));assert.equal(f.counts().objectWrites,before);
});
