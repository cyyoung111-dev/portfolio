import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {previewFixture} from './confirmed-c-process734-early-preview.test.mjs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE');},get Drive(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');},get PropertiesService(){throw Error('LIVE');}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-input-authority','confirmed-financial-calculator',
 'confirmed-calculation-coordinator','confirmed-source-publication','confirmed-portable-backup','confirmed-c-process734-finalization','confirmed-c-process734-seal'].map(load).join('\n'),ctx);
const digest=v=>hash(ctx._confirmedInputCanonical_(v)),DAY='2026-12-29',PREV='2026-12-28',now=Date.parse(DAY+'T17:00:00+09:00');
export function fixture(){
 const x=previewFixture(),f=x.f,b=x.b,credential='synthetic-c-fixture-owner-credential-0123456789',
  cfg={...f.cfg,maxObjectBytes:1000000,credentialSha:hash(credential),legacyCredentialSha:hash('legacy fixture credential')};
 b.generation=1;f.refresh();const src=f.actual().source;x.domestic.source=src;x.artifacts.source=src;x.fx.proof.historicalSource=src;
 let head=null,pending=null,locked=false,seq=0,creates=0,headWrites=0,lossAt=null,createLossAt=null,createFailAt=null,stopAt=null,clock=now;
 const files=new Map(),journals=new Map();
 const port={scope:'C734_FINANCIAL_FIXTURE_ONLY',hash,bytes:Buffer.byteLength,
  lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  getHead:()=>clone(head),getPending:()=>clone(pending),setPending(v){assert.ok(locked);pending=clone(v);},
  setHead(v){assert.ok(locked);head=clone(v);headWrites++;if(lossAt===headWrites){lossAt=null;throw Error('lost pointer response');}},
  createObject(name,text){assert.ok(locked);creates++;if(createFailAt===creates)throw Error('missing create');const id='fixture-confirmed-'+String(++seq).padStart(10,'0');files.set(id,{name,text});if(createLossAt===creates)throw Error('lost create response');return {id,name};},
  findObjects:name=>[...files].filter(([,v])=>v.name===name).map(([id,v])=>({id,name:v.name})),readObject:r=>files.get(r.id)};
 const authority=ctx._makeConfirmedInputAuthority_(port,cfg),initial=ctx._confirmedInputManifest_(b,hash);
 const rows=clone(ctx._makeConfirmedFinancialCalculator_()({kind:'DAILY_CLOSE',date:PREV,calculationVersion:b.calculationVersion,
  manifest:initial.manifest,inputs:Object.fromEntries(Object.entries(b.inputs).map(([k,v])=>[k,v.data]))}).rows);
 const seed=clone(authority.initialize(b,{schema:1,epoch:cfg.epoch,generation:1,rows,journal:[],source:src,digest:hash(JSON.stringify(rows))}));
 f.live.headSha=digest(seed);
 const preview=x.run();assert.equal(preview.outcome,'SOURCE_CONFIRMED_UNPUBLISHED_PREVIEW');
 const data={},evidence={};for(const [k,v] of Object.entries(preview.candidateBundle.inputs)){const {data:d,...p}=v;data[k]=d;evidence[k]=p;}
 const publication={receiptSha:hash('separately verified owner publication fixture'),expectedSource:src,data,evidence,targetDates:[DAY]};
 const controlSha=hash('owner fixture fence'),body={scope:'C734_VERSIONED_EVALUATION_SHADOW_ONLY',ownerReviewed:true,semantics:'VERSIONED_EVALUATION_NOT_EOD',
  date:DAY,policySha:f.req().policySha,controlSha,previewKey:preview.previewKey,rowsSha:preview.rowsSha,
  storedRowsSha:digest(preview.rows.slice().sort((a,b)=>a[1].localeCompare(b[1]))),batchSha:hash(JSON.stringify([{date:DAY,rows:preview.rows}])),
  publicationReceiptSha:publication.receiptSha,publicationBodySha:digest({data,evidence,targetDates:[DAY]}),
  capturedHeadSha:preview.capturedHeadSha,expectedSource:src,nextSource:preview.candidateSource,approvedAt:now-1000,expiresAt:now+3600000};
 let active=true,fence=true,verifiedReads=0,publicationReads=0,linked=true,inline=true,loseSnapshotReadback=false;
 const review=()=>active?{body:clone(body),sha:digest(body)}:null;
 const io={scope:'C734_VERSIONED_REHEARSAL_ONLY',credential,now:()=>clock,readApproval:review,
  readVerifiedPublication(){publicationReads++;return clone(publication);},
  readLinkedReceipt(j){if(!linked)return null;return {verified:true,receiptSha:publication.receiptSha,reviewSha:j.reviewSha,
   expectedSource:src,nextSource:preview.candidateSource,dates:[DAY]};},
  inspectFence:()=>({ownerVerified:fence,singleWriter:fence,controlSha}),withVerifiedReadFence:fn=>{assert.ok(fence);return fn();},
  verifyPublicationWriteAuthority(){assert.ok(fence);verifiedReads++;},
  readJournal:k=>clone(journals.get(k)??null),writeJournal(k,v){journals.set(k,clone(v));if(v.state===stopAt)throw Error('lost journal response');},
  mayStart:ms=>inline||ms!==195000};
 const req={date:DAY,expectedSource:src,nextSource:preview.candidateSource};
 const make=()=>ctx._makeConfirmedC734VersionedRehearsal_(cfg,port,io);
 const recovery=ctx._makeConfirmedC734PendingRecovery_(cfg,port,authority);
 return {cfg,x,f,b,authority,recovery,preview,src,body,publication,io,req,seed,rows,files,journals,head:()=>clone(head),
  snapshot:()=>authority.io.lock(()=>clone(authority.io.readState())),run:(p=preview)=>clone(make().run(req,p)),
  writes:()=>({creates,headWrites,verifiedReads,publicationReads}),setApproval:v=>active=v,setFence:v=>fence=v,setInline:v=>inline=v,
  stopAt:v=>stopAt=v,setLinked:v=>linked=v,lossAt:v=>lossAt=v,createLossAt:v=>createLossAt=v,createFailAt:v=>createFailAt=v,advance:v=>clock=v};
}
test('C rehearsal uses actual source publisher + existing joint state + exact Writer readback, no EOD or production claim',()=>{
 const q=fixture(),before=q.writes(),r=q.run();
 assert.equal(r.outcome,'VERSIONED_EVALUATION_READBACK');assert.equal(r.eodVerified,false);assert.equal(r.productionFinancialWrite,false);
 assert.deepEqual(r.calculations,{validated:1,reused:1,fresh:0});
 const snap=q.snapshot();assert.equal(snap.source.manifestSha,q.preview.candidateSource.manifestSha);
 assert.deepEqual(snap.rows.filter(x=>x[0]===PREV),q.rows);
 assert.deepEqual(snap.rows.filter(x=>x[0]===DAY),q.preview.rows);
 assert.equal(snap.journal.length,1);assert.equal(q.writes().headWrites-before.headWrites,2);
 assert.equal(q.run().outcome,'VERSIONED_EVALUATION_READBACK');assert.equal(q.writes().headWrites-before.headWrites,2);
});
test('approval absent, stale head or altered preview/receipt cannot enter financial Writer',()=>{
 const a=fixture(),n=a.writes();a.setApproval(false);assert.equal(a.run().outcome,'AWAITING_SEPARATE_VERSIONED_APPROVAL');assert.deepEqual(a.writes(),n);
 const b=fixture();b.setFence(false);assert.equal(b.run().outcome,'ADMISSION_HELD');assert.equal(b.writes().headWrites,1);
 const c=fixture();c.preview.rows[0][7]++;assert.throws(c.run,/PREVIEW_BINDING/);assert.equal(c.writes().headWrites,1);
 const d=fixture();d.publication.receiptSha=hash('not reviewed receipt');assert.throws(d.run,/PUBLICATION_BINDING/);assert.equal(d.writes().headWrites,1);
});
test('budgeted source commit then next wake resumes evaluation without re-publishing; expired approval holds evaluation only',()=>{
 const q=fixture();q.setInline(false);const before=q.writes(),a=q.run();assert.equal(a.outcome,'PERSISTED_EVALUATION_REQUIRED');
 assert.equal(q.snapshot().rows.filter(x=>x[0]===DAY).length,0);assert.equal(q.writes().headWrites-before.headWrites,1);
 q.setApproval(false);assert.equal(q.run(null).outcome,'COMMITTED_IMPACT_APPROVAL_REQUIRED');assert.equal(q.writes().headWrites-before.headWrites,1);
 q.setApproval(true);q.setInline(true);
 const r=q.run(null);assert.equal(r.outcome,'VERSIONED_EVALUATION_READBACK');assert.deepEqual(r.calculations,{validated:0,reused:0,fresh:1});
 assert.equal(q.writes().headWrites-before.headWrites,2);assert.equal(q.snapshot().journal.length,1);
});
test('lost journal response after verified source commit resumes from existing actual source and no second publication',()=>{
 const q=fixture();q.stopAt('PERSISTED');assert.throws(q.run,/lost journal response/);q.stopAt(null);
 assert.equal(q.authority.inspect().source.manifestSha,q.preview.candidateSource.manifestSha);assert.equal(q.writes().headWrites,2);
 assert.equal(q.run(null).outcome,'VERSIONED_EVALUATION_READBACK');assert.equal(q.writes().headWrites,3);
 assert.equal(q.snapshot().journal.length,1);
});
test('lost actual input or snapshot head acknowledgement recovers exact committed pending without second Writer',()=>{
 for(const loss of [2,3]){
  const q=fixture();q.lossAt(loss);assert.throws(q.run,/lost pointer response/);const before=q.writes();
  assert.equal(q.authority.inspect().pending,true);
  assert.equal(q.recovery.inspect(DAY).decision,'COMMITTED_PENDING_VERIFIED');
  const r=q.run(null);assert.equal(r.outcome,'VERSIONED_EVALUATION_READBACK');assert.equal(q.authority.inspect().pending,false);
  assert.equal(q.writes().headWrites,3);assert.equal(q.snapshot().journal.length,1);
  assert.equal(q.writes().headWrites-before.headWrites,loss===2?1:0);
 }
});
test('uncommitted pointer or expired approval never clears pending or calls Writer',()=>{
 const q=fixture();q.lossAt(2);assert.throws(q.run,/lost pointer response/);const before=q.writes();
 q.setApproval(false);assert.equal(q.run(null).outcome,'PENDING_READ_ONLY_RECONCILIATION');assert.equal(q.authority.inspect().pending,true);
 assert.deepEqual(q.writes(),before);
 const p=q.recovery.inspect(DAY);assert.throws(()=>q.recovery.recover(DAY,hash('wrong')),/PENDING_RECOVERY_EVIDENCE/);
 assert.equal(q.authority.inspect().pending,true);
});
test('original source version readback never claims EOD; existing independent financial backup restores exact saved state',()=>{
 const q=fixture(),r=q.run();assert.equal(r.eodVerified,false);const h=q.authority.inspect().head;
 const an=clone(q.authority.exportBackup(q.seed,h));const restored=ctx._openConfirmedPortableBackup_(an,hash);
 assert.equal(restored.readOnly,true);assert.equal(restored.routeChanged,false);
 assert.equal(restored.bundle.generation,q.preview.candidateSource.sourceGeneration);
 assert.deepEqual(clone(restored.snapshot.rows),q.snapshot().rows);
});
test('saved version becomes historical, and old pending valuation is not evaluated, after actual source advances',()=>{
 for(const inline of [true,false]){
  const q=fixture();q.setInline(inline);const r=q.run();
  assert.equal(r.outcome,inline?'VERSIONED_EVALUATION_READBACK':'PERSISTED_EVALUATION_REQUIRED');
  const old=q.authority.inspect().source,b=q.authority.io.lock(()=>clone(q.authority.io.readCommittedInputs()));
  b.generation++;b.inputs.fx.revision='fixture-next';b.inputs.fx.data.push(['2026-12-28','EUR',1500,'synthetic','MAR']);
  b.inputs.fx.contentSha=digest(b.inputs.fx.data);
  q.authority.publishInputs(b,old);const before=q.writes();
  assert.equal(q.run(null).outcome,inline?'HISTORICAL_RECEIPT_NOT_CURRENT':'IMPACT_SOURCE_CHANGED_REVIEW_REQUIRED');
  assert.deepEqual(q.writes(),before);
 }
});
test('exact immutable object created before lost acknowledgement reconnects without a second object or provider write',()=>{
 for(const loss of [3,4]){
  const q=fixture();q.createLossAt(loss);assert.throws(q.run,/lost create response/);
  const p=q.recovery.inspect(DAY);assert.equal(p.decision,'UNCOMMITTED_OBJECT_VERIFIED');
  const before=q.writes();assert.equal(q.run(null).outcome,'VERSIONED_EVALUATION_READBACK');
  assert.equal(q.writes().creates,4);assert.equal(q.writes().creates-before.creates,loss===3?1:0);
  assert.equal(q.writes().headWrites,3);assert.equal(q.snapshot().journal.length,1);
 }
});
test('missing uncommitted object or changed approval cannot reconnect or create anything',()=>{
 const q=fixture();q.createFailAt(3);assert.throws(q.run,/missing create/);const n=q.writes();
 assert.equal(q.recovery.inspect(DAY).decision,'HOLD_UNCERTAIN');
 assert.equal(q.run(null).outcome,'PENDING_READ_ONLY_RECONCILIATION');assert.deepEqual(q.writes(),n);
 const r=fixture();r.createLossAt(3);assert.throws(r.run,/lost create response/);r.setApproval(false);
 assert.equal(r.run(null).outcome,'PENDING_READ_ONLY_RECONCILIATION');assert.equal(r.writes().headWrites,1);
});
function sealFixture(){
 const q=fixture(),r=q.run(),live=clone(q.authority.inspect()),archive=clone(q.authority.exportBackup(q.seed,live.head));
 const midnight=Date.parse(DAY+'T00:00:00+09:00')+86400000,capturedAt=midnight-5400000,at=midnight+60000;
 const ref={sha:archive.archiveSha,name:'portfolio-backup-'+q.cfg.epoch+'-'+archive.archiveSha+'.json',id:'fixture-independent-archive'};
 let ctl={ownerVerified:true,singleWriter:true,legacyExcluded:true,regime:'EXISTING_CONTINUOUS_CONTROL',controlSha:hash('next control'),expiresAt:at+3600000};
 const oldControl=hash('old control'),index={date:DAY,capturedAt,source:live.source,inputObjectSha:live.head.input.sha,archiveRef:ref};
 const review={scope:'C734_EXISTING_CONTROL_SEAL_REHEARSAL',date:DAY,rowsSha:r.rowsSha,expectedSource:live.source,
  evaluationKey:ctx._confirmedInputWorkKey_(q.cfg.epoch,'DAILY_CLOSE',DAY,live.source,hash),
  batchSha:q.snapshot().journal[0].batchSha,policySha:hash('seal policy'),approvalSha:hash('seal approval')};
 let clock=at,active={sha:review.approvalSha,policySha:review.policySha},back=clone(archive),idx=clone(index),allowed=true;
 const identity=Object.fromEntries(['epoch','projectId','cloudAppId','packageSha'].map(k=>[k,q.cfg[k]]));
 const base={...identity,date:DAY,state:'TRACKING',archiveSha:ref.sha,inputObjectSha:index.inputObjectSha,
  source:live.source,startedAt:capturedAt,lastAt:capturedAt,coveredThrough:midnight+30000,lastControlSha:oldControl,witnessSha:hash('seed')};
 const env={scope:'C734_EXISTING_CLOSEOUT_FIXTURE_ONLY',hash,now:()=>clock,projectId:()=>q.cfg.projectId,
  verifyReviewedSeal:x=>allowed&&x.approvalSha===review.approvalSha,readVerifiedControl:()=>clone(ctl),readVerifiedSealApproval:()=>clone(active),
  readCloseoutIndex:()=>clone(idx),get(k){
   if(k.endsWith('_control_ref'))return JSON.stringify({sha:ctl.controlSha});
   if(k.endsWith('_continuity'))return JSON.stringify(pin);
   return null;
  }};
 // Existing function must witness an unbroken lease across midnight.
 const witness={...identity,at:midnight+1000,expiresAt:ctl.expiresAt,source:live.source,inputObjectSha:index.inputObjectSha,
  previousControlSha:oldControl,controlSha:ctl.controlSha,triggerVerified:true,outcome:'RENEWED',mode:'CONFIRMED'};
 let pin=clone(ctx._advanceJointCloseoutContinuity734_(env,q.cfg,base,witness));
 const backup={scope:'C734_INDEPENDENT_FIXTURE_ONLY',read:()=>({name:ref.name,text:JSON.stringify(back)})};
 return {q,review,env,backup,live,base,witness,midnight,run:()=>ctx._verifyConfirmedC734StoredCloseout_(q.cfg,env,q.authority,review,backup),
  setClock:v=>clock=v,setControl:v=>ctl={...ctl,...v},setPin:v=>pin=v,setBackup:v=>back=v,setIndex:v=>idx=v,setApproval:v=>active=v,setAllowed:v=>allowed=v};
}
test('C existing independent financial archive and original continuous midnight gate certify exact saved version only',()=>{
 const s=sealFixture(),before=s.q.writes(),r=s.run();assert.equal(r.outcome,'EXACT_STORED_CLOSEOUT_REHEARSAL_VERIFIED');
 assert.equal(r.eodVerified,true);assert.equal(r.productionEodVerified,false);assert.equal(r.restoreReadOnly,true);
 assert.deepEqual(s.q.writes(),before);
});
test('C prior versioned save does not become final before boundary or with missing original continuous proof',()=>{
 const s=sealFixture();s.setClock(s.midnight-1);assert.equal(s.run().outcome,'MIDNIGHT_NOT_REACHED');
 s.setClock(s.midnight+60000);s.setPin(s.base);assert.equal(s.run().outcome,'CONTINUITY_HELD');
 assert.throws(()=>ctx._advanceJointCloseoutContinuity734_(s.env,s.q.cfg,{...s.base,coveredThrough:s.midnight},s.witness),/CONTINUITY_GAP/);
});
test('C new durable policy cannot borrow old continuity, changed approval or digest cannot seal',()=>{
 const s=sealFixture();s.setControl({regime:'DURABLE_CANDIDATE'});assert.equal(s.run().outcome,'CURRENT_AUTHORITY_HELD');
 s.setControl({regime:'EXISTING_CONTINUOUS_CONTROL'});s.setApproval({sha:hash('changed')});assert.equal(s.run().outcome,'CURRENT_AUTHORITY_HELD');
 const t=sealFixture();t.review.rowsSha=hash('wrong');assert.equal(t.run().outcome,'EVALUATION_RECEIPT_HELD');
 const u=sealFixture();u.setBackup({archiveSha:hash('wrong')});assert.equal(u.run().outcome,'ARCHIVE_READBACK_HELD');
});
