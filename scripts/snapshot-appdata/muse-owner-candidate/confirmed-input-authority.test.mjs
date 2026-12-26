import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const epoch='confirmed-authority-fixture',project='confirmed_authority_project_123456789',date='2026-12-10';
const credential='synthetic-authority-new-credential-'.repeat(2);
const cfg={epoch,projectId:project,maxObjectBytes:100000,credentialSha:sha(credential),legacyCredentialSha:sha('synthetic-old-credential-'.repeat(2))};
const row=n=>[date,'SYNTHETIC','TRIAL',1,10,10,n,n,n-10,0,'TEST',''];
function fixture(options={}){
 const props=new Map([['unrelated','keep']]),files=new Map();let locked=false,creates=0,loseCreate=false,loseHead=false,loseAt=0,mediaReads=0,hashCalls=0;const mediaReadsById=new Map();
 const headKey='confirmed_input_v1_'+epoch+'_head',pendingKey='confirmed_input_v1_'+epoch+'_pending';
 const ctx=vm.createContext({
  ScriptApp:{getScriptId:()=>project,getOAuthToken:()=> 'mock-token'},
  Utilities:{DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},computeDigest:(_a,s)=>{hashCalls++;return Array.from(Buffer.from(sha(s),'hex'));},
    newBlob:s=>({getBytes:()=>Buffer.from(s)}),getUuid:randomUUID},
  PropertiesService:{getScriptProperties:()=>({
   getProperty:k=>props.get(k)??null,setProperty(k,v){assert.equal(locked,true);props.set(k,v);
    if(k===headKey&&loseHead){loseHead=false;throw Error('lost head response');}},
   deleteProperty(k){assert.equal(locked,true);props.delete(k);}
  })},
  LockService:{getScriptLock:()=>({tryLock(){assert.equal(locked,false);locked=true;return true;},releaseLock(){locked=false;}})},
  Drive:{Files:{get(id,opt){
   assert.equal(locked,true);assert.equal(opt.fields,'id,name,spaces');
   const f=files.get(id);assert.ok(f);return {id:f.id,name:f.name,spaces:['appDataFolder']};
  }}},
  UrlFetchApp:{fetch(url,opt){
   assert.equal(locked,true);assert.equal(opt.followRedirects,false);assert.equal(opt.headers.Authorization,'Bearer mock-token');
   const u=new URL(url);assert.equal(u.origin,'https://www.googleapis.com');let data;
   const meta=f=>({id:f.id,name:f.name,spaces:['appDataFolder']});
   if(opt.method==='post'){
    assert.equal(u.pathname,'/upload/drive/v3/files');assert.ok(props.has(pendingKey));
    const parts=opt.payload.split('\r\n'),m=JSON.parse(parts[3]);
    assert.deepEqual(m.parents,['appDataFolder']);assert.match(m.name,/^portfolio-confirmed-/);
    const id='confirmed_fixture_object_'+(++creates),f={id,name:m.name,text:parts[7]};files.set(id,f);
    if(loseCreate||creates===loseAt){loseCreate=false;loseAt=0;throw Error('unknown object result');}data=JSON.stringify(meta(f));
   }else if(u.pathname==='/drive/v3/files'){
    assert.equal(opt.method,'get');assert.equal(u.searchParams.get('spaces'),'appDataFolder');
    const q=u.searchParams.get('q'),name=q.match(/^name = '([^']+)' and trashed = false$/)?.[1];assert.ok(name);
    data=JSON.stringify({files:[...files.values()].filter(f=>f.name===name).map(meta),incompleteSearch:false});
   }else{
    assert.equal(opt.method,'get');const f=files.get(u.pathname.split('/').at(-1));assert.ok(f);
    assert.equal(u.searchParams.get('alt'),'media','metadata must not use UrlFetch');
    mediaReads++;mediaReadsById.set(f.id,(mediaReadsById.get(f.id)||0)+1);
    data=f.text;
   }
   return {getResponseCode:()=>200,getContentText:()=>data};
  }}
 });
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-input-authority','confirmed-calculation-coordinator'].map(load).join('\n'),ctx);
 const canonical=x=>ctx._confirmedInputCanonical_(x);
 const manifest=x=>clone(ctx._confirmedInputManifest_(x,sha)).source;
 const authority=ctx._makeConfirmedInputAuthority_(ctx._confirmedInputGasPort_(cfg),{...cfg,...options});
 const writer=ctx._makeConfirmedInputSnapshotWriter_(authority.io,cfg);
 const inputs={};
 for(const n of ['ledger','nav','fundUnits','closingPrices','fx','referenceData']){
  const data=[{code:'SYNTHETIC',value:11,kind:n}];
  inputs[n]={revision:'r1',schema:'v1',origin:'synthetic',asOf:date,
   marketDates:{KRX:n==='closingPrices'?date:null,US:n==='closingPrices'?'2026-12-09':null,FX:n==='fx'?date:null},
   confirmed:true,contentSha:sha(canonical(data)),data};
 }
 const bundle={generation:1,calculationVersion:'calc-v1',inputs};
 const rows=[row(11)],snapshot={schema:1,epoch,generation:1,digest:sha(JSON.stringify(rows)),source:manifest(bundle),rows,journal:[]};
 const initialize=()=>authority.initialize(bundle,snapshot);
 const revise=(b,name)=>{const n=clone(b);n.generation++;n.inputs[name].revision='r'+n.generation;
  n.inputs[name].data[0].value++;n.inputs[name].contentSha=sha(canonical(n.inputs[name].data));return n;};
 const capture=()=>clone(writer.capture({action:'read',credential,epoch}));
 const save=(head,eventId,n)=>({action:'save',credential,epoch,eventId,expectedGeneration:head.generation,
  expectedDigest:head.digest,source:head.source,batch:[{date,confirmed:true,rows:[row(n)]}]});
 return {authority,writer,initialize,bundle,snapshot,manifest,revise,capture,save,props,files,ctx,
  head:()=>JSON.parse(props.get(headKey)||'null'),count:()=>creates,mediaReads:()=>mediaReads,hashCalls:()=>hashCalls,readsOf:id=>mediaReadsById.get(id)||0,
  loseCreate:()=>{loseCreate=true;},loseCreateAt:n=>{loseAt=n;},loseHead:()=>{loseHead=true;}};
}
test('one master pointer binds actual AppData input and snapshot objects; source change invalidates stale calculation',()=>{
 const f=fixture();f.initialize();const initial=f.head(),start=f.capture();
 assert.equal(f.count(),2);assert.equal(initial.revision,1);
 const next=f.revise(f.bundle,'nav');f.authority.publishInputs(next,start.head.source);
 const afterInput=f.head();assert.equal(afterInput.revision,2);assert.deepEqual(afterInput.snapshot,initial.snapshot);
 assert.equal(f.count(),3);assert.equal(f.authority.publishInputs(next,start.head.source).outcome,'UNCHANGED');assert.equal(f.count(),3);
 const stale=f.save(start.head,'stale',12);
 assert.throws(()=>f.writer.dispatch(stale),/SOURCE_CHANGED/);assert.deepEqual(f.head(),afterInput);
 const captured=f.capture(),req=f.save(captured.head,'job-current',12),receipt=clone(f.writer.dispatch(req));
 assert.equal(receipt.generation,2);assert.deepEqual(f.head().input,afterInput.input);
 assert.equal(f.head().revision,3);assert.equal(f.count(),4);
 assert.deepEqual(clone(f.writer.dispatch(req)),receipt);assert.equal(f.count(),4);
 assert.equal(f.authority.inspect().pending,false);assert.equal(f.files.size,4);assert.equal(f.props.get('unrelated'),'keep');
});
test('unknown create retains old combined pointer and stops both writers without duplicate create',()=>{
 const f=fixture();f.initialize();const initial=f.head(),start=f.capture();
 f.loseCreate();const req=f.save(start.head,'unknown',12);
 assert.throws(()=>f.writer.dispatch(req),/unknown object result/);assert.deepEqual(f.head(),initial);
 assert.equal(f.capture().head.generation,1);assert.equal(f.authority.inspect().pending,true);
 assert.throws(()=>f.writer.dispatch(req),/PENDING_UNCERTAIN/);
 assert.throws(()=>f.authority.publishInputs(f.revise(f.bundle,'fx'),start.head.source),/PENDING_UNCERTAIN/);
 assert.equal(f.count(),3);assert.deepEqual(f.head(),initial);
});
test('lost master-pointer acknowledgement preserves committed receipt, next source update clears verified pending',()=>{
 const f=fixture();f.initialize();const start=f.capture(),req=f.save(start.head,'lost',12);
 f.loseHead();assert.throws(()=>f.writer.dispatch(req),/lost head response/);
 assert.equal(f.capture().head.generation,2);assert.equal(f.authority.inspect().pending,true);
 assert.equal(f.writer.dispatch(req).generation,2);assert.equal(f.count(),3);
 const next=f.revise(f.bundle,'fundUnits');
 f.authority.publishInputs(next,start.head.source);assert.equal(f.authority.inspect().pending,false);
 assert.equal(f.count(),4);assert.equal(f.capture().head.generation,2);
});
test('wrong project and corrupted input bytes fail closed; no financial or unrelated data operations',()=>{
 const f=fixture();assert.throws(()=>f.ctx._confirmedInputGasPort_({...cfg,projectId:'other_project_1234567890123'}),/WRONG_PROJECT/);
 f.initialize();const start=f.capture(),h=f.head();f.files.get(h.input.id).text+=' ';
 assert.throws(()=>f.capture(),/OBJECT_READBACK/);
 assert.throws(()=>f.writer.dispatch(f.save(start.head,'corrupt',12)),/OBJECT_READBACK/);
 assert.throws(()=>f.authority.publishInputs(f.revise(f.bundle,'ledger'),start.head.source),/OBJECT_READBACK/);
 assert.deepEqual(f.head(),h);assert.equal(f.count(),2);assert.equal(f.props.get('unrelated'),'keep');
});

test('invalid seed is rejected before pending intent or object creation; valid initialization still works',()=>{
 const cases=[
  [s=>{s.rows.push(clone(s.rows[0]));},/DUPLICATE_ROW/],
  [s=>{s.rows[0][0]='2026-02-30';},/ROWS/],
  [s=>{delete s.rows[0][5];},/ROWS/],
  [s=>{s.schema=2;},/SNAPSHOT_UNVERIFIED/],
  [s=>{s.journal.push({eventId:'bad'});},/SNAPSHOT_UNVERIFIED/],
  [s=>{s.epoch='wrong';},/SNAPSHOT_UNVERIFIED/],
  [s=>{s.source.manifestSha='0'.repeat(64);},/SEED_MISMATCH/]
 ];
 for(const [mutate,error] of cases){
  const f=fixture(),bad=clone(f.snapshot);mutate(bad);bad.digest=sha(JSON.stringify(bad.rows));
  assert.throws(()=>f.authority.initialize(f.bundle,bad),error);
  assert.equal(f.count(),0);assert.equal(f.files.size,0);assert.equal(f.head(),null);
  assert.deepEqual([...f.props.entries()],[['unrelated','keep']]);
  f.initialize();assert.equal(f.count(),2);assert.equal(f.capture().head.generation,1);
 }
});

const job=(origin='PC')=>({credential,epoch,kind:'DAILY_CLOSE',date,origin});
function coordinator(f,calculator){
 return f.ctx._makeConfirmedCalculationCoordinator_(f.writer,sha,calculator);
}
test('same confirmed daily job on PC, scheduler and mobile uses one calculation and one receipt',()=>{
 const f=fixture();f.initialize();let calculations=0;
 const c=coordinator(f,args=>{
  calculations++;assert.equal(args.calculationVersion,'calc-v1');
  assert.equal(Object.keys(args.inputs).length,6);assert.equal(Object.isFrozen(args.inputs.ledger),true);
  assert.equal(args.inputs.nav[0].value,11);return {rows:[row(12)],confirmed:true};
 });
 const before=f.count(),first=clone(c.run(job('SCHEDULER'))),second=clone(c.run(job('PC'))),third=clone(c.run(job('ANDROID')));
 assert.equal(first.reused,false);assert.equal(second.reused,true);assert.equal(third.reused,true);
 assert.deepEqual(second.receipt,first.receipt);assert.deepEqual(third.receipt,first.receipt);
 assert.equal(calculations,1);assert.equal(f.count(),before+1);assert.equal(first.receiptIsCurrent,true);
 assert.equal(third.refreshRequired,true);
 // Historical receipt does not imply the latest snapshot is the one it wrote.
 const later=f.save(f.capture().head,'other-job',13);f.writer.dispatch(later);
 const old=clone(c.run(job('PC')));assert.equal(old.reused,true);assert.equal(old.receiptIsCurrent,false);
 assert.equal(old.checkpoint[1],3);assert.equal(calculations,1);
});
test('changed FX invalidates prior checkpoint and creates a different work key, without stale calculation',()=>{
 const f=fixture();f.initialize();let calculations=0;
 const c=coordinator(f,args=>{calculations++;return {rows:[row(args.inputs.fx[0].value+1)],confirmed:true};});
 const first=clone(c.run(job())),head=f.capture().head;
 f.authority.publishInputs(f.revise(f.bundle,'fx'),head.source);
 const before=f.count();
 assert.throws(()=>c.run({...job('ANDROID'),checkpoint:first.checkpoint}),/STALE_CHECKPOINT/);
 assert.equal(calculations,1);assert.equal(f.count(),before);
 const next=clone(c.run(job('ANDROID')));assert.notEqual(next.eventId,first.eventId);
 assert.equal(next.checkpoint[3],2);assert.equal(calculations,2);assert.equal(f.count(),before+1);
});
test('concurrent same-job calculation accepts only identical batch; changed batch remains a conflict',()=>{
 for(const identical of [true,false]){
  const f=fixture();f.initialize();let calls=0;
  const inner=coordinator(f,()=>({rows:[row(12)],confirmed:true}));
  const outer=coordinator(f,()=>{calls++;inner.run(job('SCHEDULER'));return {rows:[row(identical?12:13)],confirmed:true};});
  if(identical)assert.equal(outer.run(job('PC')).receipt.generation,2);
  else assert.throws(()=>outer.run(job('PC')),/EVENT_REUSED/);
  assert.equal(calls,1);assert.equal(f.count(),3);assert.equal(f.capture().head.rows[0][6],12);
 }
});
test('authorization and calculation boundaries fail closed; uncertain create is not retried',()=>{
 const f=fixture();f.initialize();let calls=0;
 const c=coordinator(f,()=>{calls++;return {rows:[row(12)],confirmed:true};});
 assert.throws(()=>c.run({...job(),credential:'synthetic-old-credential-'.repeat(2)}),/AUTH_DENIED/);
 assert.equal(calls,0);assert.equal(f.count(),2);
 const wrong=coordinator(f,()=>({rows:[['2026-12-09',...row(12).slice(1)]],confirmed:true}));
 assert.throws(()=>wrong.run(job()),/OUTSIDE_DATE/);assert.equal(f.count(),2);
 f.loseCreate();assert.throws(()=>c.run(job()),/unknown object result/);
 assert.equal(calls,1);assert.equal(f.count(),3);assert.equal(f.authority.inspect().pending,true);
 assert.equal(f.capture().head.generation,1);
});

test('rollback witness verifies both seed and current references without modifying either',()=>{
 const f=fixture();f.initialize();const seed=f.head(),n=f.count();
 const evidence=clone(f.authority.inspectRollback(seed,seed));
 assert.equal(evidence.decision,'ROUTE_ONLY_CANDIDATE');assert.equal(evidence.routeChanged,false);
 assert.equal(evidence.ownerDrainRequired,true);assert.equal(evidence.pending,false);
 assert.deepEqual(evidence.seed,evidence.current);assert.equal(f.count(),n);
 const before=f.capture(),next=f.revise(f.bundle,'fx');
 f.authority.publishInputs(next,before.head.source);
 const now=f.head(),changed=clone(f.authority.inspectRollback(seed,now));
 assert.equal(changed.decision,'RECONCILE_REQUIRED');assert.equal(changed.inputChanged,true);
 assert.equal(changed.snapshotChanged,false);assert.equal(changed.current.journalCount,0);
 assert.throws(()=>f.authority.inspectRollback(seed,seed),/ROLLBACK_HEAD_MISMATCH/);
 const current=f.capture();f.writer.dispatch(f.save(current.head,'first-new-save',12));
 const final=f.head(),saved=clone(f.authority.inspectRollback(seed,final));
 assert.equal(saved.inputChanged,true);assert.equal(saved.snapshotChanged,true);
 assert.equal(saved.current.journalCount,1);assert.equal(saved.current.snapshotDigest,f.capture().head.digest);
 assert.equal(f.count(),4);assert.deepEqual(f.head(),final);assert.equal(f.authority.inspect().pending,false);
});
test('rollback witness blocks uncertain writes, corrupted predecessor and stale expected head',()=>{
 const f=fixture();f.initialize();const seed=f.head(),cap=f.capture();
 f.loseCreate();assert.throws(()=>f.writer.dispatch(f.save(cap.head,'unknown-rollback',12)),/unknown object result/);
 assert.throws(()=>f.authority.inspectRollback(seed,seed),/ROLLBACK_PENDING/);
 assert.equal(f.count(),3);assert.deepEqual(f.head(),seed);
 const g=fixture();g.initialize();const old=g.head(),c=g.capture();
 g.writer.dispatch(g.save(c.head,'new-save',12));const latest=g.head();
 assert.throws(()=>g.authority.inspectRollback(old,old),/ROLLBACK_HEAD_MISMATCH/);
 g.files.get(old.input.id).text+=' ';
 assert.throws(()=>g.authority.inspectRollback(old,latest),/OBJECT_READBACK/);
 assert.deepEqual(g.head(),latest);assert.equal(g.count(),3);
});

test('first unknown create preserves pending and missing object; recovery cannot create or clear it',()=>{
 const f=fixture();f.loseCreate();
 assert.throws(()=>f.initialize(),/unknown object result/);
 const proof=clone(f.authority.inspectInitializationRecovery());
 assert.equal(proof.decision,'HOLD_UNCERTAIN');assert.deepEqual(proof.missing,['snapshot']);
 assert.equal(f.head(),null);assert.equal(f.count(),1);
 assert.throws(()=>f.authority.recoverInitialization(proof.evidenceSha),/INITIAL_RECOVERY_BLOCKED/);
 assert.throws(()=>f.initialize(),/ALREADY_INITIALIZED/);assert.equal(f.count(),1);
 assert.ok(f.props.has('confirmed_input_v1_'+epoch+'_pending'));
});
test('second unknown create reconnects verified exact pair only after pinned owner recovery request',()=>{
 const f=fixture();f.loseCreateAt(2);
 assert.throws(()=>f.initialize(),/unknown object result/);
 const proof=clone(f.authority.inspectInitializationRecovery());
 assert.equal(proof.decision,'RECONNECT_CANDIDATE');assert.equal(f.head(),null);assert.equal(f.count(),2);
 assert.throws(()=>f.authority.recoverInitialization('0'.repeat(64)),/INITIAL_EVIDENCE_CHANGED/);
 assert.equal(f.head(),null);assert.equal(f.count(),2);
 const result=clone(f.authority.recoverInitialization(proof.evidenceSha));
 assert.equal(result.outcome,'INITIAL_RECOVERED');assert.deepEqual(f.head(),proof.candidate);
 assert.equal(f.count(),2);assert.equal(f.authority.inspect().pending,false);
 assert.deepEqual(f.capture().bundle,f.bundle);
});
test('initial lost head acknowledgement recovers committed pair without a new object',()=>{
 const f=fixture();f.loseHead();assert.throws(()=>f.initialize(),/lost head response/);
 const h=f.head(),proof=clone(f.authority.inspectInitializationRecovery());
 assert.equal(proof.decision,'COMMITTED_PENDING');assert.deepEqual(proof.candidate,h);
 assert.equal(f.authority.recoverInitialization(proof.evidenceSha).pending,false);
 assert.deepEqual(f.head(),h);assert.equal(f.count(),2);
});
test('duplicate initial object, corrupt bytes and pending drift stop recovery',()=>{
 const f=fixture();f.loseCreateAt(2);assert.throws(()=>f.initialize(),/unknown object result/);
 const proof=clone(f.authority.inspectInitializationRecovery()),original=f.files.get(proof.candidate.input.id);
 const dup={...original,id:'confirmed_duplicate_object_1'};f.files.set(dup.id,dup);
 assert.throws(()=>f.authority.inspectInitializationRecovery(),/INITIAL_OBJECT_AMBIGUOUS/);
 f.files.delete(dup.id);original.text+=' ';
 assert.throws(()=>f.authority.recoverInitialization(proof.evidenceSha),/OBJECT_READBACK/);
 assert.equal(f.head(),null);assert.equal(f.count(),2);
});

test('authority persists one domestic reference append and rejects scope changes or erased registration metadata',()=>{
 const f=fixture(),b=clone(f.bundle);
 const baseline=['005930','Fixture original','주식','','KRW','KR'];
 const r=['000001','Fixture new','ETF','','KRW','KR'];
 const canonical=f.ctx._confirmedInputCanonical_;
 b.inputs.referenceData.data={codeRows:[baseline],settings:{preserve:'fixture'}};
 b.inputs.referenceData.contentSha=sha(canonical(b.inputs.referenceData.data));
 const before=f.manifest(b);
 f.authority.initialize(b,{...f.snapshot,source:before});
 const next=clone(b);next.generation++;
 const v=next.inputs.referenceData,payload=sha('instrument-payload');
 v.data.codeRows.push(r);
 v.data.registrationJournal734=[{eventId:'fixture-owner-register-event',payloadSha:payload,generation:2,kind:'referenceData',rowKey:r[0],rowSha:sha(canonical(r))}];
 v.revision='owner-code-sha256:'+payload;v.contentSha=sha(canonical(v.data));
 const over=clone(next);over.inputs.fx.revision='changed-elsewhere';
 assert.throws(()=>f.authority.publishInputs(over,before),/REGISTRATION_SCOPE/);
 const saved=f.authority.publishInputs(next,before);assert.equal(saved.outcome,'PERSISTED');
 const stale=clone(next);stale.generation++;
 stale.inputs.referenceData.data=clone(b.inputs.referenceData.data);
 stale.inputs.referenceData.contentSha=sha(canonical(stale.inputs.referenceData.data));
 assert.throws(()=>f.authority.publishInputs(stale,saved.source),/REGISTRATION_JOURNAL_DRIFT/);
 assert.equal(f.capture().bundle.inputs.referenceData.data.registrationJournal734.length,1);
});

test('portable export reads each immutable object once, preserves exact schema and restores read-only',()=>{
 const f=fixture();f.initialize();const seed=f.head();
 vm.runInContext(load('confirmed-portable-backup'),f.ctx);
 function check(expected,distinct){
  const before=f.mediaReads(),writes=f.count(),props=JSON.stringify([...f.props]);
  const archive=clone(f.authority.exportBackup(seed,expected));
  assert.equal(f.mediaReads()-before,distinct);
  assert.equal(f.count(),writes);assert.equal(JSON.stringify([...f.props]),props);
  assert.equal(archive.payload.schema,1);assert.equal(archive.payload.objects.length,distinct);
  assert.deepEqual(archive.payload.evidence,clone(f.authority.inspectRollback(seed,expected)));
  for(const item of archive.payload.objects){
   assert.equal(item.text,f.files.get(item.ref.id).text);assert.equal(sha(item.text),item.ref.sha);
  }
  const restored=clone(f.ctx._openConfirmedPortableBackup_(archive,sha));
  assert.deepEqual(restored.head,expected);assert.equal(restored.readOnly,true);
  assert.equal(restored.archiveSha,archive.archiveSha);
  return archive;
 }
 check(seed,2);
 f.authority.publishInputs(f.revise(f.bundle,'fx'),f.manifest(f.bundle));
 check(f.head(),3);
 const cap=f.capture();f.writer.dispatch(f.save(cap.head,'backup-after-publication',12));
 const current=f.head(),archive=check(current,4);
 // Repeated exports are deterministic, not a persistent stale cache.
 assert.deepEqual(check(current,4),archive);
 f.files.get(current.input.id).text+=' ';
 assert.throws(()=>f.authority.exportBackup(seed,current),/OBJECT_READBACK/);
 assert.deepEqual(f.head(),current);
});

test('input publication reuses one authenticated prior bundle but retains independent candidate and committed readback',()=>{
 const f=fixture();f.initialize();const old=f.head(),source=f.manifest(f.bundle);
 const next=f.revise(f.bundle,'fx'),oldReads=f.readsOf(old.input.id),snapshotReads=f.readsOf(old.snapshot.id);
 const before=f.mediaReads(),creates=f.count();
 const r=clone(f.authority.publishInputs(next,source)),current=f.head();
 assert.equal(r.outcome,'PERSISTED');assert.deepEqual(r.source,f.manifest(next));
 assert.equal(f.count(),creates+1);
 assert.equal(f.readsOf(old.input.id)-oldReads,1);
 assert.equal(f.readsOf(current.input.id),3); // created bytes, candidate, committed
 assert.equal(f.readsOf(old.snapshot.id)-snapshotReads,2);
 assert.equal(f.mediaReads()-before,6);
 assert.deepEqual(current.snapshot,old.snapshot);
 const n=f.mediaReads();
 assert.equal(f.authority.publishInputs(next,source).outcome,'UNCHANGED');
 assert.equal(f.mediaReads()-n,1);
 assert.equal(f.count(),creates+1);
 // No cross-publication cache; corrupt stored bytes fail on the next call.
 const future=f.revise(next,'fx');f.files.get(current.input.id).text+=' ';
 assert.throws(()=>f.authority.publishInputs(future,r.source),/OBJECT_READBACK/);
 assert.deepEqual(f.head(),current);assert.equal(f.count(),creates+1);
});

test('confirmed input metadata failure stops before REST media without fallback',()=>{
 const f=fixture(),port=f.ctx._confirmedInputGasPort_(cfg);
 const ref={id:'confirmed_fixture_object_123',name:'portfolio-confirmed-'+epoch+'-input-1-'+sha('fixture')+'.json'};
 let bodyCalls=0;
 f.ctx.UrlFetchApp.fetch=()=>{bodyCalls++;throw Error('unexpected REST');};
 f.ctx.Drive.Files.get=()=>{throw Error('metadata unavailable');};
 assert.throws(()=>port.lock(()=>port.readObject(ref)),/metadata unavailable/);
 f.ctx.Drive.Files.get=()=>({id:ref.id,name:ref.name,spaces:['drive']});
 assert.throws(()=>port.lock(()=>port.readObject(ref)),/INPUT_AUTHORITY_OBJECT_IDENTITY/);
 assert.equal(bodyCalls,0);
});

test('dashboard reuses only the same locked verified input; read equivalence, hash reduction and new generation',()=>{
 const f=fixture();f.initialize();
 const req={action:'read',credential,epoch},head=f.head();
 const measure=fn=>{const h=f.hashCalls(),r=f.mediaReads(),result=clone(fn());return {result,hashes:f.hashCalls()-h,reads:f.mediaReads()-r};};
 const normal=measure(()=>f.writer.capture(req)),fast=measure(()=>f.writer.captureDashboard(req));
 assert.deepEqual(fast.result,normal.result);assert.equal(fast.reads,2);assert.equal(normal.reads,2);
 assert.ok(fast.hashes<normal.hashes);
 assert.deepEqual(f.head(),head);assert.equal(f.count(),2);
 const {readVerifiedInputForDashboard,...oldIo}=f.authority.io;
 const fallback=f.ctx._makeConfirmedInputSnapshotWriter_(oldIo,cfg);
 assert.deepEqual(clone(fallback.captureDashboard(req)),normal.result);
 assert.throws(()=>f.authority.io.readVerifiedInputForDashboard(),/LOCK_REQUIRED/);
 assert.throws(()=>f.writer.captureDashboard({...req,action:'save'}),/READ_REQUIRED/);
 assert.throws(()=>f.writer.captureDashboard({...req,credential:'invalid'}),/AUTH_DENIED/);
 const next=f.revise(f.bundle,'nav');f.authority.publishInputs(next,normal.result.head.source);
 const updated=measure(()=>f.writer.captureDashboard(req));
 assert.equal(updated.result.bundle.generation,2);assert.deepEqual(updated.result,clone(f.writer.capture(req)));
 assert.equal(updated.reads,2);
 assert.deepEqual(clone(f.writer.captureState(req)).bundle,updated.result.bundle);
});
test('optimized dashboard rejects damaged input and snapshot objects identically to standard capture',()=>{
 const req={action:'read',credential,epoch};
 for(const kind of ['input','snapshot']){
  const f=fixture();f.initialize();const head=f.head();
  f.files.get(head[kind].id).text+=' ';
  assert.throws(()=>f.writer.capture(req),/OBJECT_READBACK/);
  assert.throws(()=>f.writer.captureDashboard(req),/OBJECT_READBACK/);
  assert.deepEqual(f.head(),head);assert.equal(f.count(),2);
 }
});
test('dashboard cannot bypass component digest even if outer input object is rehashed',()=>{
 const f=fixture();f.initialize();const head=f.head(),old=head.input;
 const file=f.files.get(old.id),obj=JSON.parse(file.text);
 obj.value.inputs.nav.data[0].value+=1;
 const text=JSON.stringify(obj),digest=sha(text),name='portfolio-confirmed-'+epoch+'-input-'+old.seq+'-'+digest+'.json';
 file.text=text;file.name=name;head.input={...old,sha:digest,name};
 f.props.set('confirmed_input_v1_'+epoch+'_head',JSON.stringify(head));
 const req={action:'read',credential,epoch};
 assert.throws(()=>f.writer.capture(req));
 assert.throws(()=>f.writer.captureDashboard(req));
 assert.deepEqual(f.head(),head);assert.equal(f.count(),2);
});

test('fresh verified read bundle is detached from provider and other captures; fallback stays defensive',()=>{
 const f=fixture();f.initialize();const req={action:'read',credential,epoch};const first=f.writer.captureDashboard(req),expected=clone(first);
 first.bundle.inputs.nav.data[0].value+=1;
 assert.deepEqual(clone(f.writer.captureDashboard(req)),expected);
 const old=f.authority.io.readVerifiedInputForDashboard;
 let shared;const io={...f.authority.io,readVerifiedInputForDashboard(){if(!shared){shared=old();delete shared.freshBundle;}return shared;}};
 const fallback=f.ctx._makeConfirmedInputSnapshotWriter_(io,cfg),v=fallback.captureDashboard(req);v.bundle.inputs.nav.data[0].value+=2;
 assert.deepEqual(clone(fallback.captureDashboard(req)),expected);assert.equal(f.count(),2);
});

test('dashboard removes exactly one repeated snapshot digest while preserving locked read and write verification',()=>{
 const f=fixture();f.initialize();
 const req={action:'read',credential,epoch};
 const {readVerifiedStateForDashboard,...older}=f.authority.io;
 const fallback=f.ctx._makeConfirmedInputSnapshotWriter_(older,cfg);
 const measure=fn=>{const h=f.hashCalls(),r=f.mediaReads(),v=clone(fn());return {v,hashes:f.hashCalls()-h,reads:f.mediaReads()-r};};
 const old=measure(()=>fallback.captureDashboard(req)),fast=measure(()=>f.writer.captureDashboard(req));
 assert.deepEqual(fast.v,old.v);assert.equal(old.hashes-fast.hashes,1);
 assert.equal(old.reads,2);assert.equal(fast.reads,2);assert.equal(f.count(),2);
 assert.throws(()=>f.authority.io.readVerifiedStateForDashboard(),/LOCK_REQUIRED/);
 const v=f.writer.captureDashboard(req);v.head.rows[0][7]=999;
 assert.deepEqual(clone(f.writer.captureDashboard(req)),fast.v);
 const denied=()=>f.writer.captureDashboard({...req,credential:'invalid'});
 const reads=f.mediaReads();assert.throws(denied,/AUTH_DENIED/);assert.equal(f.mediaReads(),reads);
 // A markerless older adapter must still reject unverified snapshot rows.
 const unsafe=f.ctx._makeConfirmedInputSnapshotWriter_({...f.authority.io,readVerifiedStateForDashboard(){
  const x=readVerifiedStateForDashboard();delete x.freshState;x.state.rows[0][7]=999;return x;
 }},cfg);
 assert.throws(()=>unsafe.captureDashboard(req),/STATE_UNVERIFIED/);
 // Even correctly sealed outer bytes cannot bypass the internal row digest.
 const head=f.head(),oldRef=head.snapshot,file=f.files.get(oldRef.id),obj=JSON.parse(file.text);
 obj.value.rows[0][7]=999;
 const body=JSON.stringify(obj),digest=sha(body),name='portfolio-confirmed-'+epoch+'-snapshot-'+oldRef.seq+'-'+digest+'.json';
 file.text=body;file.name=name;head.snapshot={...oldRef,sha:digest,name};
 f.props.set('confirmed_input_v1_'+epoch+'_head',JSON.stringify(head));
 assert.throws(()=>f.writer.captureDashboard(req),/SNAPSHOT_UNVERIFIED/);
 assert.throws(()=>f.writer.capture(req),/SNAPSHOT_UNVERIFIED/);
 assert.throws(()=>f.writer.dispatch(f.save(fast.v.head,'no-unverified-write',12)),/SNAPSHOT_UNVERIFIED/);
 assert.equal(f.count(),2);
});

test('combined dashboard uses one authenticated source/snapshot pair and the same history projection',()=>{
 const f=fixture();f.initialize();
 vm.runInContext(['confirmed-financial-calculator','confirmed-portfolio-runtime'].map(load).join('\n'),f.ctx);
 const runtime=f.ctx._makeConfirmedPortfolioRuntime_(f.ctx._confirmedInputGasPort_(cfg),cfg);
 const auth={credential,epoch};
 const base=f.mediaReads(), view=runtime.readDashboardForDevice(auth);
 const page=runtime.readAttributionHistory({...auth,checkpoint:view.view.checkpoint,offset:0,limit:30});
 assert.equal(f.mediaReads()-base,4);
 const before=f.mediaReads(), seq=f.head(), result=runtime.readDashboardWithHistoryForDevice(auth);
 assert.equal(f.mediaReads()-before,2);
 assert.deepEqual(clone(result.view),clone(view.view));
 assert.deepEqual(clone(result.attribution),clone(view.attribution));
 const stable=({timingMs,...rest})=>clone(rest);
 assert.deepEqual(stable(result.firstHistory),stable(page));
 assert.deepEqual(f.head(),seq);assert.equal(f.count(),2);
 const guard=f.mediaReads();
 assert.throws(()=>runtime.readDashboardWithHistoryForDevice({...auth,credential:'invalid'}),/AUTH_DENIED/);
 assert.equal(f.mediaReads(),guard);
 assert.throws(()=>runtime.readAttributionHistory({...auth,checkpoint:[epoch,7,'old',1,'old'],offset:1,limit:30}),/ATTRIBUTION_STALE/);
 const object=f.files.get(seq.input.id),saved=object.text;
 object.text=saved+' ';
 assert.throws(()=>runtime.readDashboardWithHistoryForDevice(auth),/OBJECT_READBACK/);
 object.text=saved;
 assert.deepEqual(f.head(),seq);assert.equal(f.count(),2);
});

// The original 25 tests run with the rollout flag disabled. The six new
// tests exercise exact replay in the same mocked GAS/Drive adapter.
const resume={exactPendingResume734:true};
test('exact replay recovers saved snapshot after create response loss without duplicate create',()=>{
 const f=fixture(resume);f.initialize();const old=f.head(),start=f.capture(),req=f.save(start.head,'resume-snapshot',12);
 f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
 assert.deepEqual(f.head(),old);assert.equal(f.count(),3);
 assert.equal(f.writer.dispatch(req).generation,2);assert.equal(f.count(),3);
 assert.equal(f.authority.inspect().pending,false);assert.equal(f.head().revision,2);
 assert.equal(f.writer.dispatch(req).generation,2);assert.equal(f.count(),3);
});
test('exact replay recovers immutable source input after response loss without duplicate create',()=>{
 const f=fixture(resume);f.initialize();const start=f.capture(),next=f.revise(f.bundle,'fx');f.loseCreate();
 assert.throws(()=>f.authority.publishInputs(next,start.head.source),/unknown object result/);
 assert.equal(f.count(),3);assert.equal(f.authority.publishInputs(next,start.head.source).outcome,'PERSISTED');
 assert.equal(f.count(),3);assert.equal(f.authority.inspect().pending,false);
 assert.equal(f.authority.publishInputs(next,start.head.source).outcome,'UNCHANGED');
});
test('different request and cross-writer attempt preserve original pending intent',()=>{
 const f=fixture(resume);f.initialize();const old=f.head(),start=f.capture(),req=f.save(start.head,'resume-snapshot',12);
 f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
 assert.throws(()=>f.writer.dispatch(f.save(start.head,'changed',13)),/PENDING_UNCERTAIN/);
 assert.throws(()=>f.authority.publishInputs(f.revise(f.bundle,'fx'),start.head.source),/PENDING_UNCERTAIN/);
 assert.equal(f.count(),3);assert.deepEqual(f.head(),old);
 assert.equal(f.writer.dispatch(req).generation,2);
});
test('missing or duplicate exact object leaves pending, no create and no pointer publication',()=>{
 for(const mode of ['missing','duplicate']){
  const f=fixture(resume);f.initialize();const old=f.head(),start=f.capture(),req=f.save(start.head,'resume-object',12);
  f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
  const entry=[...f.files.values()].find(x=>!Object.values(old).some(r=>r?.id===x.id));
  if(mode==='missing')f.files.delete(entry.id);else f.files.set('confirmed_fixture_duplicate_1',{...entry,id:'confirmed_fixture_duplicate_1'});
  assert.throws(()=>f.writer.dispatch(req),/PENDING_OBJECT_UNVERIFIED/);
  assert.equal(f.count(),3);assert.deepEqual(f.head(),old);assert.equal(f.authority.inspect().pending,true);
 }
});
test('corrupt bytes or old unbound pending format are not recovered',()=>{
 for(const mode of ['corrupt','old']){
  const f=fixture(resume);f.initialize();const old=f.head(),start=f.capture(),req=f.save(start.head,'resume-object',12);
  f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
  if(mode==='corrupt'){
   const entry=[...f.files.values()].find(x=>!Object.values(old).some(r=>r?.id===x.id));entry.text+=' ';
  }else{
   const k='confirmed_input_v1_'+epoch+'_pending',p=JSON.parse(f.props.get(k));delete p.priorHead;delete p.resumeSchema;f.props.set(k,JSON.stringify(p));
  }
  assert.throws(()=>f.writer.dispatch(req),mode==='corrupt'?/OBJECT_READBACK/:/PENDING_UNCERTAIN/);
  assert.equal(f.count(),3);assert.deepEqual(f.head(),old);
 }
});
test('response loss during recovered master-pointer publication remains idempotent',()=>{
 const f=fixture(resume);f.initialize();const start=f.capture(),req=f.save(start.head,'resume-head',12);
 f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
 f.loseHead();assert.throws(()=>f.writer.dispatch(req),/lost head response/);
 assert.equal(f.writer.dispatch(req).generation,2);assert.equal(f.count(),3);
 f.authority.publishInputs(f.revise(f.bundle,'fx'),start.head.source);
 assert.equal(f.authority.inspect().pending,false);assert.equal(f.count(),4);
});

function scheduledFixture(f,req,opts={}){
 vm.runInContext(readFileSync(new URL('../muse-review-control.gs.txt',import.meta.url),'utf8')+'\n'+load('trigger-binding')+'\n'+load('muse-scheduled-recovery-entry'),f.ctx);
 const handler='runPendingTradeSnapshotRebuild',uid='fixture-trigger-123',trigger={id:uid,handler,eventType:'CLOCK',timezone:'Asia/Seoul',frequency:'interval',intervalMinutes:60};
 const expected={repositoryHead:'a'.repeat(40),writerCodeSha:'b'.repeat(64),deploymentId:'fixture',writerEpoch:epoch,writerGeneration:2,webBundleVersion:'candidate',fileVersions:{'a':'1'},triggers:[trigger]};
 const observed={...clone(expected),codeReadbackVerified:true,triggerSpecVerified:true,legacyWriterExcluded:true};
 let normal=0,replays=0,lease=false,authReads=0;
 const entry={handleTrigger(){assert.equal(lease,false);normal++;return {outcome:'NORMAL'};},handleHttp(){return {outcome:'READ_ONLY'};}};
 const io={
  authority:f.authority,listOwnerTriggers:()=>[{uid,handler,eventType:'CLOCK',source:''}],now:()=>1000,hash:sha,runNonce:()=> 'fixture-nonce',
  withOwnerLease:fn=>{assert(!lease);lease=true;try{return fn();}finally{lease=false;}},
  readOwnerControl:()=>{authReads++;return {ownerVerified:true,routeActive:true,newWritersOpen:opts.controlDrift?authReads===1:true,legacyExcluded:true};},
  readApprovedReplay:(intent,binding)=>{assert(lease);assert.equal(binding.triggerUid,uid);return opts.noApproval?null:{verified:true,evidenceSha:intent.evidenceSha,kind:intent.kind,expiresAt:opts.expired?999:2000,request:req};},
  replayApproved:approval=>{assert(lease);replays++;const receipt=f.writer.dispatch(approval.request);assert.ok(receipt.generation>=2);return {outcome:'SNAPSHOT_RECEIPT_VERIFIED'};}
 };
 const bound=f.ctx._makeMuseScheduledRecoveryEntry734_(entry,expected,()=>opts.badManifest?{...observed,writerCodeSha:'c'.repeat(64)}:observed,{...cfg,exactPendingResume734:true,identity:'fixture',triggers:{[handler]:{uid,eventType:'CLOCK',source:''}}},io);
 return {run:(event={triggerUid:uid},budget={mayStart:()=>true})=>bound.handleTrigger(handler,event,budget),http:()=>bound.handleHttp({}),normal:()=>normal,replays:()=>replays};
}
test('actual authority and registered clock integrate exact replay; next clock resumes normal entry',()=>{
 const f=fixture(resume);f.initialize();const req=f.save(f.capture().head,'scheduled-exact',12);
 f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
 const s=scheduledFixture(f,req);
 assert.equal(s.run().outcome,'EXACT_PENDING_REPLAY_VERIFIED');assert.equal(s.normal(),0);assert.equal(s.replays(),1);assert.equal(f.count(),3);
 assert.equal(s.run().outcome,'NORMAL');assert.equal(s.normal(),1);assert.equal(s.replays(),1);assert.equal(f.count(),3);
});
test('real pointer acknowledgement loss is reconciled without writer replay',()=>{
 const f=fixture(resume);f.initialize();const req=f.save(f.capture().head,'scheduled-head',12);
 f.loseHead();assert.throws(()=>f.writer.dispatch(req),/lost head response/);
 const s=scheduledFixture(f,req);assert.equal(s.run().outcome,'COMMITTED_PENDING_RECONCILED');
 assert.equal(s.replays(),0);assert.equal(f.count(),3);assert.equal(f.authority.inspect().pending,false);
});
test('budget, trigger identity, owner manifest, and expired or missing approval all hold with zero replay',()=>{
 for(const opts of [{noApproval:true},{expired:true},{badManifest:true},{controlDrift:true}]){
  const f=fixture(resume);f.initialize();const req=f.save(f.capture().head,'scheduled-denial',12);
  f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
  const s=scheduledFixture(f,req,opts);assert.equal(s.run().outcome,'RECOVERY_HELD');
  assert.equal(f.authority.inspect().pending,true);assert.equal(s.replays(),0);assert.equal(s.normal(),0);assert.equal(f.count(),3);
 }
 const f=fixture(resume);f.initialize();const req=f.save(f.capture().head,'scheduled-denial',12);f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
 const s=scheduledFixture(f,req);assert.equal(s.run({triggerUid:'wrong'}).outcome,'RECOVERY_HELD');
 assert.equal(s.run(undefined,{mayStart:()=>false}).outcome,'RECOVERY_HELD');assert.equal(s.replays(),0);assert.equal(s.http().outcome,'READ_ONLY');
});
test('wrong requested replay with trusted-shaped approval cannot create or replace original intent',()=>{
 const f=fixture(resume);f.initialize();const start=f.capture(),req=f.save(start.head,'scheduled-exact',12);
 f.loseCreate();assert.throws(()=>f.writer.dispatch(req),/unknown object result/);
 const s=scheduledFixture(f,f.save(start.head,'different',13));assert.equal(s.run().outcome,'RECOVERY_HELD');
 assert.equal(f.count(),3);assert.equal(f.authority.inspect().pending,true);assert.equal(s.normal(),0);
});
