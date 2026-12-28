import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('FORBIDDEN_SHEET');},
 get UrlFetchApp(){throw Error('FORBIDDEN_NETWORK');},get PropertiesService(){throw Error('FORBIDDEN_PROPERTIES');},
 get ScriptApp(){throw Error('FORBIDDEN_TRIGGER');}});
for(const name of ['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734',
 'confirmed-twap-readiness-candidate734','confirmed-twap-scheduled-adapter-candidate734','confirmed-twap-owner-store-candidate734'])
 vm.runInContext(readFileSync(new URL('./'+name+'.gs.txt',import.meta.url),'utf8'),ctx);
const hash=x=>createHash('sha256').update(x).digest('hex'),canon=ctx._confirmedInputCanonical_,H=x=>hash(canon(x));
const clean=x=>JSON.parse(JSON.stringify(x)),at=x=>Date.parse(x+'+09:00'),d='2027-01-04',start=at(d+'T09:00:00'),end=at(d+'T23:00:00');
const policy={scope:'TWAP_READINESS_CANDIDATE_734',provider:'KMB_TWAP_2027',method:'TWAP',currency:'USD/KRW',sourceId:'FIXTURE_ONLY',
 sourceContractSha:hash('source contract'),calendarSha:hash('calendar'),start:d,end:d,expiresAt:end+3600000,days:[
 {effectiveDate:d,status:'OPEN',fixingDate:'2026-12-31',fixingTime:'16:00',fixingEvidenceSha:hash('fix'),dayEvidenceSha:hash(d),
  observeFrom:start,observeThrough:end}]};
const cc={epoch:'fixture_epoch_734',projectId:'test-project',cloudAppId:'test-app',packageSha:hash('package')};
const cfg={...cc,scope:'OFFLINE_TWAP_OWNER_STORE_CANDIDATE_734',maxObjectBytes:8000000};
const scope={ownerScopeSha:H(cc),policySha:H(policy),sourceContractSha:policy.sourceContractSha,planSha:hash('plan')};
const r0={sourceId:'FIXTURE_ONLY',method:'TWAP',currency:'USD/KRW',effectiveDate:d,fixingDate:'2026-12-31',fixingTime:'16:00',publicationDate:d,rate:1401};
function rig(maxObjectBytes=cfg.maxObjectBytes){
 const props=new Map(),files=new Map(),term=new Set(),counts={create:0,rawCreate:0,inventoryCreate:0,observe:0,set:0};
 let now=start,lock=false,seq=0;
 const opt={rawCreateError:null,setHeadErrorAt:0,headSets:0,metadataDrift:false,duplicate:false,wrongSpace:false,
  large:false,rawCorrupt:false,rawVersionMissing:false,terminalBadProof:false};
 const env={projectId:()=>cc.projectId,hash,now:()=>now,
  get:k=>props.get(k)??null,set(k,v){assert.ok(lock);counts.set++;props.set(k,v);
   if(k.endsWith('_head')&&++opt.headSets===opt.setHeadErrorAt)throw Error('property response lost');},
  find(name){assert.ok(lock);const hits=[...files.values()].filter(f=>f.name===name).map(f=>({id:f.id,name:f.name,spaces:['appDataFolder']}));
   return opt.duplicate&&hits.length&&name.includes('-raw-')?[...hits,{...hits[0],id:'duplicate_fixture_item'}]:hits;},
  create(name,text){assert.ok(lock);counts.create++;
   const raw=name.includes('-raw-');if(raw)counts.rawCreate++;else counts.inventoryCreate++;
   if(raw&&opt.rawCreateError==='before')throw Error('no create');
   const f={id:'fixture_appdata_'+(++seq).toString().padStart(8,'0'),name,text,version:'1'};
   files.set(f.id,f);if(raw&&opt.rawCreateError==='after')throw Error('lost create response');
   return {id:f.id,name:f.name,spaces:['appDataFolder']};
  },
  readAppData(ref){assert.ok(lock);const f=files.get(ref.id);if(!f)throw Error('missing');
   const raw=f.name.includes('-raw-');
   if(raw&&opt.metadataDrift)f.version=String(+f.version+1);
   return {name:f.name,text:raw&&opt.rawCorrupt?'tampered':f.text};}};
 const ports={assertFence:()=>lock,
  readMetadata(id){assert.ok(lock);const f=files.get(id);if(!f)throw Error('missing');
   const raw=f.name.includes('-raw-');
   return {id,name:f.name,trashed:false,spaces:raw&&opt.wrongSpace?['drive']:['appDataFolder'],
    version:raw&&opt.rawVersionMissing?null:f.version};},
  encodeBytes:b=>Buffer.from(b).toString('base64'),decodeBytes:s=>Buffer.from(s,'base64'),hashBytes:hash,byteLength:s=>Buffer.byteLength(s),
  terminalAttemptProof(t){if(!term.has(t.id))return null;
   const p={attemptId:t.id,notInFlight:true,checkedThrough:now,version:hash('terminal-'+t.id)};
   return {...p,verified:true,proofSha:opt.terminalBadProof?hash('bad'):H(p)};}};
 const fence=fn=>{assert.equal(lock,false);lock=true;try{return fn();}finally{lock=false;}};
 let store=ctx._makeTwappedOwnerStoreCandidate734_({...cfg,maxObjectBytes},env,ports);
 const a={...scope,ownerVerified:true,routeActive:true,legacyExcluded:true,eventVerified:true,rawOnly:true,pending:false,uniquePolicy:true,
  controlSha:hash('control'),scheduleSha:hash('schedule'),sourceSha:hash('source'),headSha:hash('head'),validUntil:end+3600000};
 const run=(extra={})=>{
  const io={now:env.now,hash,hashBytes:hash,decode:b=>JSON.parse(Buffer.from(b).toString('utf8')),
   withFence:fence,readAdmission:q=>({...a,exactTarget:q.expectedDate}),...store,
   mayStart:()=>true,observe(){assert.equal(lock,false);counts.observe++;
    return {status:'RAW',httpStatus:200,bytes:Buffer.from(JSON.stringify([{...r0,...(opt.large?{padding:'x'.repeat(7000)}:{})}]))};}};
  return clean(ctx._runTwappedScheduledAdapterCandidate734_({scope:'OFFLINE_TWAP_SCHEDULED_ADAPTER_CANDIDATE_734',
   handler:'runPortfolioMorningKrxBackfill0845',event:{fixture:true},policy,...extra},io));
 };
 return {run,opt,counts,props,files,term,now:v=>{now=v;},fence,scope,restart:()=>{store=ctx._makeTwappedOwnerStoreCandidate734_({...cfg,maxObjectBytes},env,ports);},
   inventory:()=>clean(fence(()=>store.readInventory(scope))),evidence:()=>clean(fence(()=>store.inspectEvidence(scope))),store:()=>store};
}
test('owner-style immutable storage serializes raw, attempts, revision pointers and restores across fresh adapter',()=>{
 const f=rig();const r=f.run();assert.equal(r.outcome,'RAW_STORED_VERIFIED');assert.equal(f.counts.rawCreate,1);assert.equal(f.counts.inventoryCreate,2);
 assert.equal(f.inventory().revision,2);assert.equal(f.inventory().checkpoints[0].state,'RETAINED');
 f.restart();assert.equal(f.run({inspectOnly:true}).verified,1);const e=f.evidence();
 assert.equal(e.evidence.length,1);assert.equal(e.missing.length,0);assert.equal(e.backupCompleted,false);
 assert.equal(e.productionEnabled,false);assert.equal(f.counts.observe,1);assert.equal(f.counts.rawCreate,1);
});
test('lost actual owner-style raw create response after persistence is recovered from intent exact name',()=>{
 const f=rig();f.opt.rawCreateError='after';assert.equal(f.run().outcome,'RAW_WRITE_UNCERTAIN');
 assert.equal(f.inventory().checkpoints[0].state,'STARTED');
 const pending=f.evidence();assert.equal(pending.pendingEvidence.length,1);assert.deepEqual(pending.unresolved,[d]);assert.equal(pending.evidence.length,0);
 assert.equal(pending.intents.length,1);assert.ok(pending.headPointerSha);f.restart();f.opt.rawCreateError=null;
 assert.equal(f.run().outcome,'RAW_RESUMED_VERIFIED');assert.equal(f.counts.observe,1);assert.equal(f.counts.rawCreate,1);
});
test('uncertain raw create before persistence does not repeat without qualified terminal evidence',()=>{
 const f=rig();f.opt.rawCreateError='before';assert.equal(f.run().outcome,'RAW_WRITE_UNCERTAIN');
 const cp=f.inventory().checkpoints[0];f.restart();f.opt.rawCreateError=null;
 assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');assert.equal(f.counts.rawCreate,1);
 f.now(start+420000);f.term.add(cp.attempt.id);f.opt.terminalBadProof=true;
 assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');f.opt.terminalBadProof=false;
 assert.equal(f.run().outcome,'VERIFIED_ABSENCE_RETRY');
 f.now(start+420000+3600000);assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');
 assert.equal(f.counts.rawCreate,2);assert.notEqual(f.inventory().checkpoints[0].attempt.id,cp.attempt.id);
});
test('property write response lost on STARTED: never fetch, durable marker is read after restart',()=>{
 const f=rig();f.opt.setHeadErrorAt=1;assert.equal(f.run().outcome,'START_WRITE_UNCERTAIN');assert.equal(f.counts.observe,0);
 f.restart();assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');assert.equal(f.counts.observe,0);
});
test('property write response lost on final pointer: exact verified raw not refetched',()=>{
 const f=rig();f.opt.setHeadErrorAt=2;assert.equal(f.run().outcome,'CHECKPOINT_WRITE_UNCERTAIN');
 f.restart();assert.equal(f.run({inspectOnly:true}).verified,1);assert.equal(f.counts.observe,1);assert.equal(f.counts.rawCreate,1);
});
test('version drift, missing metadata and duplicate exact names do not certify durable evidence',()=>{
 for(const property of ['metadataDrift','rawVersionMissing','duplicate','wrongSpace']){
  const f=rig();f.opt[property]=true;assert.equal(f.run().outcome,'RAW_WRITE_UNCERTAIN',property);
  assert.equal(f.run({inspectOnly:true}).verified,0);assert.equal(f.counts.observe,1);
 }
});
test('retained object corruption is exposed by both read-only preview and evidence inventory',()=>{
 const f=rig();assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');
 f.opt.rawCorrupt=true;
 assert.equal(f.run({inspectOnly:true}).verified,0);assert.deepEqual(f.evidence().missing,[d]);
 assert.equal(f.evidence().backupCompleted,false);assert.equal(f.counts.observe,1);
});
test('stable version and digest are checked before CAS, stale scope is rejected',()=>{
 const f=rig(),old=f.inventory();
 assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');const before=f.counts.set;
 const r=f.fence(()=>f.store().casInventory(scope,{revision:old.revision,version:old.version,digest:old.digest},{revision:1,checkpoints:[]}));
 assert.equal(r.status,'CONFLICT');assert.equal(f.counts.set,before);
 assert.throws(()=>f.fence(()=>f.store().readInventory({...scope,ownerScopeSha:hash('another owner')})));
 assert.throws(()=>f.store().readInventory(scope));
});
test('oversized raw envelope becomes explicit held state without create or repeated provider request',()=>{
 const f=rig(4096);f.opt.large=true;const r=f.run();
 assert.equal(r.outcome,'SOURCE_REVIEW_REQUIRED');assert.equal(r.reason,'RAW_SIZE_LIMIT');assert.equal(f.counts.rawCreate,0);
 assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');assert.equal(f.counts.observe,1);
});
test('read only inventory has no raw or property write; source contract remains disabled',()=>{
 const f=rig();assert.equal(f.run({inspectOnly:true}).verified,0);assert.equal(f.counts.create+f.counts.set+f.counts.observe,0);
 assert.equal(ctx._kmbSourceContract734_('KMB_TWAP_2027'),null);
});

test('missing retained attempt marker cannot be presented as complete backup or verified raw',()=>{
 const f=rig();assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');
 const key=[...f.props.keys()].find(k=>k.includes('_attempt_'));f.props.delete(key);
 assert.equal(f.run({inspectOnly:true}).verified,0);assert.deepEqual(f.evidence().missing,[d]);
 assert.equal(f.evidence().backupCompleted,false);assert.equal(f.counts.observe,1);
});
