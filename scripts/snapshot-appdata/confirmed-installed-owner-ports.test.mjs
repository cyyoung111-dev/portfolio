import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const ctx=vm.createContext({});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-owner-publication-link','confirmed-owner-staged-readiness','confirmed-owner-kmb-collector','confirmed-owner-fx-publication734','confirmed-owner-release-rebind734','confirmed-portable-backup'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
function fixture(context=ctx){
 const cfg={epoch:'synthetic-adapter-1211',projectId:'fixture_project_123456789',cloudAppId:'fixture_cloud_app_123456789',packageSha:hash('pkg'),release:hash('pkg'),identity:'fixture_cloud_app_123456789',credentialSha:hash('fixture-credential'),legacyCredentialSha:hash('old'),maxObjectBytes:5000000,triggers:{}};
 const prefix='confirmed_install_'+cfg.epoch+'_',props=new Map([['confirmed_install_config_v1',JSON.stringify(cfg)]]),files=new Map();
 const id='fixture_approval_123456789';let now=1000,locked=false,seq=0;
 const put=(kind,v)=>{const text=JSON.stringify({epoch:cfg.epoch,projectId:cfg.projectId,cloudAppId:cfg.cloudAppId,packageSha:cfg.packageSha,kind,...v}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',id='fixture_object_'+(++seq)+'_123456789';files.set(id,{name,text});return {id,name,sha}};
 const exclusion=put('exclusion',{ownerReviewed:true,legacyExcluded:true,activeLegacyWriters:0,expiresAt:2000});
 const fence=put('fence',{ownerReviewed:true,sourceFrozen:true,expiresAt:2000});
 const seed=put('seed',{ownerReviewed:true,fenceReceiptSha:fence.sha,rawBaselineSha:hash('raw'),quarantineSha:hash('q'),sourceReceiptSha:hash('src'),quarantineApprovalSha:hash('qa'),sourceEvidenceVerified:true,quarantineApproved:true,data:{},evidence:{},rows:[]});
 const control={ownerReviewed:true,mode:'STAGED',routeActive:false,writesOpen:false,expiresAt:2000,exclusionRef:exclusion,fenceRef:fence,exclusionReceiptSha:exclusion.sha,fenceReceiptSha:fence.sha,seedRef:seed};
 function setControl(){props.set(prefix+'control_ref',JSON.stringify(put('control',control)));}
 setControl();
 const env={projectId:()=>cfg.projectId,hash,now:()=>now,nonce:()=> 'nonce',get:k=>props.get(k)??null,set:(k,v)=>props.set(k,v),remove:k=>props.delete(k),
 withUserLock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}},listOwnerTriggers:()=>[],readAppData:ref=>files.get(ref.id),
 findAppData:name=>[...files.entries()].filter(([,v])=>v.name===name).map(([id,v])=>({id,name:v.name})),
 createAppData(name,text){const id='fixture_issued_'+(++seq)+'_123456789';files.set(id,{name,text});return {id,name};}};
 const p=context._makeConfirmedInstalledOwnerPorts_(env);
 return {p,cfg,props,prefix,id,files,control,put,setControl,env,expire:()=>{now=2000}};
}
test('backup capture preserves current and next activation approvals and stage references without writes',()=>{
 const f=fixture(),active=f.put('market-source-plan',{}),next=f.put('market-source-plan',{}),
  stage=f.put('rolling-domestic-plan-approval-734',{}),currentApproval=f.put('rolling-domestic-activation-734',{}),
  nextApproval=f.put('rolling-domestic-activation-734',{nextPlanRef:next});
 for(const [key,ref] of Object.entries({market_source_plan_ref:active,rolling_domestic_staged_plan_ref:next,
  rolling_domestic_plan_approval_ref:stage,rolling_domestic_activation_ref:nextApproval,
  ['rolling_domestic_activation_'+active.sha]:currentApproval}))f.props.set(f.prefix+key,JSON.stringify(ref));
 const before=JSON.stringify([...f.props]),count=f.files.size;
 const capture=f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.readBackupEvidenceCapture());
 assert.deepEqual(Array.from(capture.roots,r=>r.sha).sort(),[active,next,stage,currentApproval,nextApproval].map(r=>r.sha).sort());
 assert.equal(JSON.stringify([...f.props]),before);assert.equal(f.files.size,count);
});
test('owner adapter refuses wrong project, absent evidence, expired receipts, and tampered AppData',()=>{
 let f=fixture();assert.throws(()=>ctx._makeConfirmedInstalledOwnerPorts_({...f.env,projectId:()=> 'wrong'}),/CONFIG/);
 const read=()=>f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.readOwnerControl());
 assert.equal(read().routeActive,false);assert.throws(()=>f.p.ownerIo.readOwnerControl(),/LEASE/);
 const ref=JSON.parse(f.props.get(f.prefix+'control_ref'));f.files.get(ref.id).text+=' ';assert.throws(read,/RECEIPT_READBACK/);
 f=fixture();f.expire();assert.throws(read,/CONTROL/);
 f=fixture();f.props.delete(f.prefix+'control_ref');assert.throws(read,/MISSING_RECORD/);
});
test('separate owner approval is bound and single use; invalid binding does not consume',()=>{
 const f=fixture(),binding={a:1},digest=hash(ctx._confirmedInputCanonical_(binding)),key=f.prefix+'approval_'+f.id;
 f.props.set(key,JSON.stringify({approved:true,epoch:f.cfg.epoch,packageSha:f.cfg.packageSha,bindingSha:digest,purpose:'INITIAL_CONFIRMED_SEED',expiresAt:2000}));
 const verify=(b,d)=>f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.verifyOwnerApproval(f.id,b,d));
 assert.throws(()=>verify({a:2},digest),/APPROVAL/);assert.ok(f.props.has(key));
 assert.equal(verify(binding,digest).approved,true);assert.equal(f.props.has(key),false);assert.throws(()=>verify(binding,digest),/MISSING_RECORD/);
});
test('readiness is pinned to exact source and unique target; observation stays durable and pending',()=>{
 const f=fixture(),source={manifestSha:hash('source'),sourceGeneration:1},date='2026-12-10';
 f.control.readinessRef=f.put('readiness',{ownerReviewed:true,expiresAt:2000,entries:[{route:'DEVICE',date,source,confirmed:true,readinessSha:hash('r')}]});
 f.setControl();const io=f.p.operatingIo;
 io.withExecutionLease(()=>{assert.equal(io.resolveTarget('DEVICE',date,source).date,date);assert.throws(()=>io.resolveTarget('DEVICE',date,{...source,sourceGeneration:2}),/READINESS/);
 const b={runId:hash('event'),handler:'handleSnapshotIntegritySheetEdit'};assert.equal(io.handleObservation(b,'REGISTER_IMPACT',{}).queued,true);assert.equal(io.handleObservation(b,'REGISTER_IMPACT',{}).replayed,true);
 assert.equal(JSON.parse(f.props.get(f.prefix+'observation_'+b.runId)).status,'PENDING_TARGET_RESOLUTION');});
});

function navFixture(){
 const f=fixture(),row=['2026-12-10','F00001','Fund',1250,'2026-12-10',1000,1250,'','HANWHA_2045_CRPE'];
 const sourceRef=f.put('nav-source',{ownerReviewed:true,confirmed:true,sourceType:'OFFICIAL_FILE',
  rawSha:hash('fixture-original-official-file'),normalizedSha:hash(ctx._confirmedInputCanonical_([row])),
  provider:'fixture-provider',instrumentId:'fixture-class',parserVersion:'fixture-parser-v1',collectedAt:900,rows:[row]});
 f.control.mode='CONFIRMED';f.control.writesOpen=true;f.control.routeActive=true;
 f.control.navCatalogRef=f.put('nav-catalog',{ownerReviewed:true,fenceReceiptSha:f.control.fenceReceiptSha,expiresAt:2000,entries:[{row,sourceRef}]});
 f.setControl();
 const request={payloadSha:hash('request-one'),source:{manifestSha:hash('manifest-one'),sourceGeneration:1},
  row,expectedRowSha:null,date:'2026-12-10'};
 const verify=r=>f.p.operatingIo.withExecutionLease(()=>f.p.operatingIo.verifyNavMutation(r));
 return {...f,row,sourceRef,request,verify};
}
test('reviewed NAV extract issues distinct durable request receipts; same request reuses exact bytes',()=>{
 const f=navFixture(),n=f.files.size;
 const a=f.verify(f.request);assert.equal(a.confirmed,true);assert.equal(f.files.size,n+1);
 assert.equal(f.verify(f.request).receiptSha,a.receiptSha);assert.equal(f.files.size,n+1);
 const b=f.verify({...f.request,payloadSha:hash('request-two'),source:{manifestSha:hash('manifest-two'),sourceGeneration:2}});
 assert.notEqual(b.receiptSha,a.receiptSha);assert.equal(f.files.size,n+2);
 const issued=[...f.files.values()].filter(x=>x.name.includes('nav-mutation-issued'));
 assert.equal(issued.length,2);assert.equal(JSON.parse(issued[0].text).sourceRef.sha,f.sourceRef.sha);
});
test('NAV evidence mismatch, duplicate evidence, tampered official extract and paused control fail without issuance',()=>{
 let f=navFixture(),n=f.files.size;
 assert.throws(()=>f.verify({...f.request,row:f.row.map((v,i)=>i===3?1300:v)}),/NAV_MUTATION_EVIDENCE/);assert.equal(f.files.size,n);
 f.files.get(f.sourceRef.id).text+=' ';assert.throws(()=>f.verify(f.request),/RECEIPT_READBACK/);assert.equal(f.files.size,n);
 f=navFixture();f.control.writesOpen=false;f.setControl();n=f.files.size;
 assert.throws(()=>f.verify(f.request),/NAV_MUTATION_EVIDENCE/);assert.equal(f.files.size,n);
 f=navFixture();f.control.navCatalogRef=f.put('nav-catalog',{ownerReviewed:true,fenceReceiptSha:f.control.fenceReceiptSha,expiresAt:2000,
 entries:[{row:f.row,sourceRef:f.sourceRef},{row:f.row,sourceRef:f.sourceRef}]});f.setControl();n=f.files.size;
 assert.throws(()=>f.verify(f.request),/NAV_MUTATION_EVIDENCE/);assert.equal(f.files.size,n);
});

test('reviewed observation queue only accepts exact source and completion proof; retains pending and terminal records',()=>{
 const f=fixture(),io=f.p.operatingIo,source={manifestSha:hash('source'),sourceGeneration:2};
 f.control.mode='CONFIRMED';f.control.writesOpen=true;f.control.routeActive=true;
 const b={runId:hash('observe'),handler:'handleSnapshotIntegritySheetEdit',startedAt:1000};
 const key=f.prefix+'observation_'+b.runId;
 io.withExecutionLease(()=>io.handleObservation(b,'REGISTER_IMPACT',{}));
 const item={runId:b.runId,observationSha:hash(ctx._confirmedInputCanonical_(JSON.parse(f.props.get(key)))),
  resolutionSha:hash('reviewed-target'),source,dates:['2026-12-10','2026-12-09']};
 f.control.observationCatalogRef=f.put('observation-resolution',{ownerReviewed:true,fenceReceiptSha:f.control.fenceReceiptSha,
  expiresAt:2000,entries:[item]});f.setControl();
 io.withExecutionLease(()=>{
  assert.equal(io.nextObservation({...source,sourceGeneration:3}),null);
  const p=io.nextObservation(source);assert.equal(p.dates[0],'2026-12-09');
  const progress={source,dates:p.dates,pendingCount:1,verifiedCount:1,receiptsSha:hash('one')};
  assert.throws(()=>io.completeObservation(p,progress),/OBSERVATION_COMPLETION/);
  assert.equal(JSON.parse(f.props.get(key)).status,'PENDING_TARGET_RESOLUTION');
  const done=io.completeObservation(p,{...progress,pendingCount:0,verifiedCount:2,receiptsSha:hash('both')});
  assert.equal(done.completed,true);assert.equal(io.nextObservation(source),null);
  assert.equal(JSON.parse(f.props.get(key)).status,'COMPLETED');
 });
});

test('prepared baseline can be read without legacy control; mutation and drift fail closed',()=>{
 const f=fixture(),rows=[['2026-12-10','005930','fixture',1,100,100,110,110,10,10,'TEST','']];
 const text=JSON.stringify({rows}),ref={id:'fixture_prepared_123456789',name:'portfolio-prepared-fixture.json',sha:hash(text)};
 f.files.set(ref.id,{name:ref.name,text});
 const preview=f.put('preview',{ownerReviewed:true,mode:'PREPARED_NOT_ACTIVE',baselineSha:hash('baseline'),capturedAt:'2026-12-11T15:41:25+09:00',rowCount:1,quarantineCount:0,rowsRef:ref,rowsField:'rows'});
 f.props.set(f.prefix+'preview_ref',JSON.stringify(preview));f.props.delete(f.prefix+'control_ref');
 const req={epoch:f.cfg.epoch,credential:'fixture-credential',offset:0,limit:20,previewSha:null};
 const before=JSON.stringify([...f.props]),size=f.files.size,result=f.p.ownerIo.readPreparedPreview(req);
 assert.equal(result.mode,'PREPARED_NOT_ACTIVE');assert.equal(result.writesOpen,false);assert.equal(result.routeActive,false);
 assert.equal(result.rows[0][1],'005930');assert.equal(result.total,1);
 assert.equal(JSON.stringify([...f.props]),before);assert.equal(f.files.size,size);
 assert.throws(()=>f.p.ownerIo.readPreparedPreview({...req,credential:'old'}),/PREVIEW_REQUEST/);
 assert.throws(()=>f.p.ownerIo.readPreparedPreview({...req,action:'mutateSource'}),/PREVIEW_REQUEST/);
 assert.throws(()=>f.p.ownerIo.readPreparedPreview({...req,previewSha:hash('changed')}),/PREVIEW_CHANGED/);
 assert.throws(()=>f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.readOwnerControl()),/MISSING_RECORD/);
 f.files.get(ref.id).text+=' ';assert.throws(()=>f.p.ownerIo.readPreparedPreview(req),/PREVIEW_READBACK/);
});

test('destination authority exclusion preserves UNKNOWN history without claiming all legacy processes stopped',()=>{
 const f=fixture(),hex=hash('evidence');
 const fence=f.put('fence',{ownerReviewed:true,sourceFrozen:true,sourceRestrictionVerified:true,sourceLockEvidenceSha:hex,expiresAt:2000});
 const proof={ownerReviewed:true,legacyExcluded:true,exclusionScope:'DESTINATION_AUTHORITY',activeLegacyWriters:null,
  activeDestinationLegacyWriters:0,destinationAppIsolated:true,legacyCredentialRejected:true,legacyIngressClosed:true,
  externalWritersBlocked:true,sourceFenceSha:fence.sha,isolationEvidenceSha:hex,ingressEvidenceSha:hex,expiresAt:2000};
 f.control.fenceRef=fence;f.control.fenceReceiptSha=fence.sha;
 function bind(overrides={}){const x=f.put('exclusion',{...proof,...overrides});f.control.exclusionRef=x;f.control.exclusionReceiptSha=x.sha;f.setControl();}
 bind();
 const read=()=>f.p.operatingIo.withExecutionLease(()=>f.p.operatingIo.readControl());
 const c=read();assert.equal(c.exclusionScope,'DESTINATION_AUTHORITY');assert.equal(c.activeLegacyWriters,null);
 assert.equal(c.activeDestinationLegacyWriters,0);assert.equal(c.legacyWriteDisabled,true);
 for(const bad of [{activeDestinationLegacyWriters:1},{legacyIngressClosed:false},{externalWritersBlocked:false},
   {legacyCredentialRejected:false},{destinationAppIsolated:false},{sourceFenceSha:hash('wrong')},{isolationEvidenceSha:''},
   {ingressEvidenceSha:''},{expiresAt:1000},{exclusionScope:'UNKNOWN'}]){
  bind(bad);assert.throws(read,/EXTERNAL_EVIDENCE/);
 }
 bind();const unlocked=f.put('fence',{ownerReviewed:true,sourceFrozen:true,sourceRestrictionVerified:false,sourceLockEvidenceSha:hex,expiresAt:2000});
 f.control.fenceRef=unlocked;f.control.fenceReceiptSha=unlocked.sha;
 bind({sourceFenceSha:unlocked.sha});assert.throws(read,/EXTERNAL_EVIDENCE/);
});

function publicationLinkFixture(){
 const f=fixture(),date='2026-12-10',later='2026-12-11';
 const schemas={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',
  closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const data={ledger:[],nav:[],fundUnits:[],closingPrices:[[date,'005930','fixture',100,'','KRX']],fx:[[date,'USD',1400,'fixture','MAR']],referenceData:{codeRows:[['005930','fixture','주식','','KRW','KR']],settings:{}}};
 const evidence=Object.fromEntries(Object.entries(data).map(([n,v])=>[n,{schema:schemas[n],revision:'r1',origin:'fixture',asOf:date,marketDates:{KRX:date,US:date,FX:date},confirmed:true,contentSha:hash(ctx._confirmedInputCanonical_(v))}]));
 const prior=ctx._prepareConfirmedSourcePublication_(data,evidence,null,hash);
 const nextData=JSON.parse(JSON.stringify(data)),nextEvidence=JSON.parse(JSON.stringify(evidence));
 nextData.closingPrices.push([later,'005930','fixture',101,'','KRX']);
 nextEvidence.closingPrices={...nextEvidence.closingPrices,revision:'r2',asOf:later,marketDates:{KRX:later,US:date,FX:date},contentSha:hash(ctx._confirmedInputCanonical_(nextData.closingPrices))};
 const next=ctx._prepareConfirmedSourcePublication_(nextData,nextEvidence,prior.bundle,hash);
 f.control.mode='CONFIRMED';f.control.writesOpen=true;f.control.routeActive=true;
 const oldReady={route:'DEVICE',date,source:prior.source,confirmed:true,readinessSha:hash('old')};
 f.control.readinessRef=f.put('readiness',{ownerReviewed:true,expiresAt:2000,entries:[oldReady]});f.setControl();
 const pointer=()=>JSON.parse(f.props.get(f.prefix+'control_ref')),expected=pointer();
 const pub={ownerReviewed:true,sourceEvidenceVerified:true,fenceReceiptSha:f.control.fenceReceiptSha,expiresAt:1900,
  expectedSource:prior.source,data:nextData,evidence:nextEvidence,targetDates:[later]};
 const ready={ownerReviewed:true,expiresAt:1900,entries:[oldReady,{route:'DEVICE',date:later,source:next.source,confirmed:true,readinessSha:hash('new')}]};
 const refs=()=>({publicationRef:f.put('publication',pub),readinessRef:f.put('readiness',ready)});
 const env={...f.env,find:f.env.findAppData,create:f.env.createAppData};
 let pending=false;
 const authority={inspect:()=>({source:prior.source,pending}),io:{lock:fn=>fn(),readCommittedInputs:()=>prior.bundle}};
 return {...f,prior,next,pub,ready,refs,pointer,expected,env,authority,setPending:()=>{pending=true},
  link:(r,e=expected)=>ctx._ownerAttachPublication1680_(env,authority,e,r)};
}
test('reviewed publication and generation readiness attach without changing fence, lease, or writer state',()=>{
 const f=publicationLinkFixture(),refs=f.refs(),result=f.link(refs);
 assert.equal(result.linked,true);assert.equal(result.expiresAt,2000);
 assert.equal(result.nextSource.manifestSha,f.next.source.manifestSha);
 const after=JSON.parse(f.files.get(f.pointer().id).text);
 const before=JSON.parse(f.files.get(f.expected.id).text);
 assert.deepEqual(after,{...before,...refs});
 f.p.operatingIo.withExecutionLease(()=>{
  assert.equal(f.p.operatingIo.resolveTarget('DEVICE','2026-12-10',f.prior.source).date,'2026-12-10');
  assert.equal(f.p.operatingIo.resolveTarget('DEVICE','2026-12-11',f.next.source).date,'2026-12-11');
 });
 assert.throws(()=>f.link(refs),/STALE_POINTER/);
});
test('publication attach refuses stale source, pending authority, unreviewed or ambiguous targets, and expired/extended lease',()=>{
 for(const [mutate,error] of [
  [f=>{f.pub.expectedSource=f.next.source},/STALE_SOURCE/],
  [f=>f.setPending(),/PENDING/],
  [f=>{f.ready.entries[1].confirmed=false},/READINESS/],
  [f=>{f.ready.entries.push(f.ready.entries[1])},/AMBIGUOUS_TARGET/],
  [f=>{f.ready.entries.pop()},/NEXT_READINESS/],
  [f=>{f.pub.expiresAt=2100},/LEASE/],
  [f=>{f.ready.expiresAt=1000},/LEASE/],
  [f=>{f.pub.fenceReceiptSha=hash('wrong')},/LEASE/]
 ]){
  const f=publicationLinkFixture();mutate(f);
  assert.throws(()=>f.link(f.refs()),error);
  assert.deepEqual(f.pointer(),f.expected);
 }
});

function reviewedIssueFixture(){
 const f=publicationLinkFixture();
 const review={...f.pub,targets:[{route:'DEVICE',date:'2026-12-11',source:f.next.source,confirmed:true,reviewSha:hash('verified-target')}]};
 let calls=0;
 const calc=({date,manifest,inputs})=>{calls++;assert.equal(date,'2026-12-11');
  assert.equal(manifest.generation,2);assert.equal(inputs.closingPrices[1][3],101);
  return {confirmed:true,rows:[[date,'005930','fixture',1,100,100,101,101,1,1,'KRX','']]};};
 const ref=()=>f.put('publication-review',review);
 const issue=(r=ref(),calculate=calc)=>ctx._ownerIssueReviewedPublication1680_(f.env,f.authority,f.expected,r,calculate);
 return {...f,review,ref,issue,calls:()=>calls};
}
test('one owner operation issues immutable verified publication and readiness then links through v5 without renewing lease',()=>{
 const f=reviewedIssueFixture(),r=f.ref(),before=f.pointer(),out=f.issue(r);
 assert.equal(out.outcome,'LINKED');assert.equal(out.linked,true);assert.equal(f.calls(),1);
 assert.notDeepEqual(f.pointer(),before);assert.equal(out.expiresAt,2000);
 const pub=JSON.parse(f.files.get(out.publicationRef.id).text),ready=JSON.parse(f.files.get(out.readinessRef.id).text);
 assert.equal(pub.sourceReviewRef.sha,r.sha);assert.equal(ready.sourceReviewRef.sha,r.sha);
 assert.equal(pub.expiresAt,1900);assert.deepEqual(pub.targetDates,['2026-12-11']);
 assert.equal(ready.entries.length,2);assert.equal(ready.entries[1].source.manifestSha,f.next.source.manifestSha);
 assert.equal(f.authority.inspect().source.manifestSha,f.prior.source.manifestSha);
});
test('review bridge never links unverified, stale, tampered, expired or failed calculation input',()=>{
 for(const [mutate,error] of [
  [f=>{f.review.sourceEvidenceVerified=false},/REVIEW/],
  [f=>{f.review.expectedSource=f.next.source},/STALE_SOURCE/],
  [f=>{f.review.targets[0].source=f.prior.source},/TARGET/],
  [f=>{f.review.targets[0].reviewSha=''},/TARGET/],
  [f=>{f.review.targets.push(f.review.targets[0])},/AMBIGUOUS_TARGET/],
  [f=>{f.review.expiresAt=2100},/REVIEW/],
  [f=>{f.review.data.closingPrices[1][3]++},/EVIDENCE_MISMATCH/]
 ]){
  const f=reviewedIssueFixture();mutate(f);assert.throws(()=>f.issue(),error);
  assert.deepEqual(f.pointer(),f.expected);
 }
 let f=reviewedIssueFixture(),r=f.ref();f.files.get(r.id).text+=' ';
 assert.throws(()=>f.issue(r),/DIGEST/);assert.deepEqual(f.pointer(),f.expected);
 f=reviewedIssueFixture();assert.throws(()=>f.issue(f.ref(),()=>{throw Error('MISSING_CONFIRMED_PRICE')}),/MISSING_CONFIRMED_PRICE/);
 assert.deepEqual(f.pointer(),f.expected);
});

function stagedReadinessFixture(){
 const f=publicationLinkFixture(),date='2026-12-10';
 const data=Object.fromEntries(Object.entries(f.prior.bundle.inputs).map(([k,v])=>[k,v.data]));
 const evidence=Object.fromEntries(Object.entries(f.prior.bundle.inputs).map(([k,{data,...v}])=>[k,v]));
 const plan=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845',
  'runPortfolioCloseWatchdog2030','runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240',
  'runPortfolioHistoricalBackfill0010','runConfirmedPortableBackup2230'].map(handler=>({handler}));
 f.control.mode='STAGED';f.control.writesOpen=false;f.control.routeActive=false;
 f.control.seedRef=f.put('seed',{ownerReviewed:true,fenceReceiptSha:f.control.fenceReceiptSha,
  rawBaselineSha:hash('raw'),quarantineSha:hash('q'),sourceReceiptSha:hash('src'),quarantineApprovalSha:hash('qa'),
  sourceEvidenceVerified:true,quarantineApproved:true,data,evidence,rows:[]});
 f.control.scheduleApprovalRef=f.put('schedule-approval',{ownerReviewed:true,approved:true,
  fenceReceiptSha:f.control.fenceReceiptSha,expiresAt:2000,plan,backupEnabled:true});
 f.setControl();const expected=f.pointer();
 const authority={...f.authority,inspect:()=>({...f.authority.inspect(),head:{revision:1}})};
 const reviewed={ownerReviewed:true,target:date,closed:[],expiresAt:3000};
 const collect=(target,fx)=>{assert.equal(target,date);assert.equal(fx[0][2],1400);
  return {target,status:'UNCHANGED_EXACT_MATCH',write:false,rawSha:hash('raw-xls'),responseBytes:512,
   rows:[['일자','매매기준율'],['2026/12/10',1400]],observedAt:new Date(1000).toISOString()};};
 const calculate=({date,manifest,inputs})=>{assert.equal(date,'2026-12-10');assert.equal(manifest.generation,1);
  assert.equal(inputs.fx[0][2],1400);return {confirmed:true,rows:[[date,'005930','fixture',1,100,100,100,100,0,0,'KRX','']]};};
 const prepare=(p=reviewed,c=collect,calc=calculate)=>ctx._ownerPrepareStagedReadiness734_(f.env,f.p,authority,expected,p,c,calc);
 return {...f,expected,reviewed,collect,calculate,prepare};
}
test('STAGED approved seed and KMB overlap derive seven route proofs without publishing or changing pointer',()=>{
 const f=stagedReadinessFixture(),size=f.files.size,props=JSON.stringify([...f.props]);
 const result=f.prepare();
 assert.equal(result.scope,'APPROVED_SEED_SIX_INPUTS_AND_LIVE_KMB_OVERLAP_ONLY');
 assert.equal(result.readiness.entries.length,7);assert.equal(new Set(result.readiness.entries.map(e=>e.readinessSha)).size,7);
 assert.ok(result.readiness.entries.every(e=>e.date==='2026-12-10'&&e.source.sourceGeneration===1));
 assert.equal(result.writesOpen,false);assert.equal(result.routeActive,false);
 assert.equal(f.files.size,size);assert.equal(JSON.stringify([...f.props]),props);
});
test('STAGED readiness refuses unreviewed date, KMB mismatch, failed calculation, pending or changed pointer',()=>{
 const f=stagedReadinessFixture();
 assert.throws(()=>f.prepare({...f.reviewed,target:'2026-12-11'}),/INPUT/);
 assert.throws(()=>f.prepare(f.reviewed,()=>({status:'EXISTING_RATE_CONFLICT'})),/FX_READBACK/);
 assert.throws(()=>f.prepare(f.reviewed,f.collect,()=>({confirmed:false})),/CALCULATION/);
 f.setPending();assert.throws(()=>f.prepare(),/GENERATION/);
 const g=stagedReadinessFixture();g.setControl();assert.throws(()=>g.prepare(),/INPUT/);
});

function fxGapFixture734(){
 const f=publicationLinkFixture(),data=Object.fromEntries(Object.entries(f.prior.bundle.inputs).map(([k,v])=>[k,v.data]));
 const evidence=Object.fromEntries(Object.entries(f.prior.bundle.inputs).map(([k,{data,...v}])=>[k,v]));
 data.fx=[['2026-12-04','USD',1400,'KMB','MAR_2026']];
 evidence.fx={...evidence.fx,marketDates:{...evidence.fx.marketDates,FX:'2026-12-04'},contentSha:hash(ctx._confirmedInputCanonical_(data.fx))};
 const prior=ctx._prepareConfirmedSourcePublication_(data,evidence,null,hash);
 const fx={target:'2026-12-10',first:'2026-11-27',status:'REVIEW_PREVIOUS_GAP',firstUnverified:'2026-12-07',write:false,
  rawSha:hash('fixture XLS'),responseBytes:6144,rows:[['일자','매매기준율'],['2026/12/04',1400],['2026/12/07',1401],['2026/12/08',1402],['2026/12/09',1403],['2026/12/10',1404]]};
 const calculate=({date,inputs})=>{const rate=inputs.fx.filter(r=>r[0]<=date).at(-1)[2],v=rate*2;
  return {confirmed:true,rows:[[date,'VT','fixture',2,1000,2000,rate,v,v-2000,0,'TEST','']]};};
 const review=()=>ctx._ownerReviewCutoverFxGap734_(data,evidence,prior.bundle,fx,[],hash,calculate);
 return {data,evidence,prior,fx,calculate,review};
}
test('four-day KMB gap is sequentially proven and actual valuation impacts are bound to unpublished next manifest',()=>{
 const f=fxGapFixture734(),before=JSON.stringify(f.data),r=f.review();
 assert.equal(r.review.added.length,4);assert.deepEqual(Array.from(r.review.impacts,x=>x.valueDelta),[2,4,6,8]);
 assert.deepEqual(Array.from(r.review.impacts,x=>x.pnlDelta),[2,4,6,8]);
 assert.equal(r.review.expectedSource.sourceGeneration,1);assert.equal(r.review.nextSource.sourceGeneration,2);
 assert.equal(r.reviewSha,hash(ctx._confirmedInputCanonical_(r.review)));
 assert.equal(JSON.stringify(f.data),before);assert.equal(r.data.fx.length,5);
});
test('cutover FX gap fails closed on missing day, overlap conflict, wrong boundary or calculator error',()=>{
 let f=fxGapFixture734();f.fx.rows.splice(3,1);assert.throws(f.review,/DAY_2026-12-08/);
 f=fxGapFixture734();f.fx.rows[1][1]=1399;assert.throws(f.review,/DAY_2026-12-07/);
 f=fxGapFixture734();f.data.fx[0][0]='2026-12-03';assert.throws(f.review,/BOUNDARY/);
 f=fxGapFixture734();assert.throws(()=>ctx._ownerReviewCutoverFxGap734_(f.data,f.evidence,f.prior.bundle,f.fx,[],hash,()=>({confirmed:false})),/CALCULATION/);
});

test('reviewed FX gap links immutable review for existing publisher without changing generation or control',()=>{
 const g=fxGapFixture734(),f=publicationLinkFixture(),review=g.review(),source=g.prior.source;
 const handlers=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845',
  'runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010'];
 const cfg={...f.cfg,triggers:Object.fromEntries(handlers.concat(['runPortfolioCloseWatchdog2030','runConfirmedPortableBackup2230']).map(h=>[h,{}]))};
 f.control.readinessRef=f.put('readiness',{ownerReviewed:true,expiresAt:2000,entries:handlers.map(route=>({route,date:'2026-12-10',source,confirmed:true,readinessSha:hash(route)}))});
 f.setControl();const expected=f.pointer(),before=JSON.stringify([...f.props]),size=f.files.size;
 const authority={inspect:()=>({source,pending:false}),io:{lock:fn=>fn(),readCommittedInputs:()=>g.prior.bundle}};
 const owner={cfg,ownerIo:f.p.ownerIo};
 const approval={ownerReviewed:true,reviewSha:review.reviewSha,rawSha:g.fx.rawSha,closed:[],expiresAt:1900};
 let called=0;
 const link=(e,r)=>{called++;assert.deepEqual(JSON.parse(JSON.stringify(e)),expected);
  const v=JSON.parse(f.files.get(r.id).text);assert.equal(v.fxGapReviewSha,review.reviewSha);
  assert.equal(v.targets.length,10);assert.equal(v.data.fx.length,5);
  assert.equal(v.expectedSource.sourceGeneration,1);assert.equal(v.targets[0].source.sourceGeneration,2);
  return {linked:true};};
 const run=a=>ctx._ownerLinkReviewedCutoverFx734_(f.env,owner,authority,expected,a,g.fx,g.calculate,link);
 assert.throws(()=>run({...approval,reviewSha:hash('wrong')}),/REVIEW_CHANGED/);assert.equal(f.files.size,size);
 assert.equal(run(approval).linked,true);assert.equal(called,1);assert.equal(f.files.size,size+1);
 assert.equal(JSON.stringify([...f.props]),before);
});

test('published impact exposes only exact reviewed current generation DEVICE dates',()=>{
 const f=reviewedIssueFixture(),ref=f.ref(),result=f.issue(ref),io=f.p.operatingIo;
 assert.equal(io.withExecutionLease(()=>io.readPublishedImpact(f.prior.source)),null);
 const p=io.withExecutionLease(()=>io.readPublishedImpact(f.next.source));
 assert.equal(p.publicationSha,result.publicationRef.sha);
 assert.equal(p.sourceReviewSha,ref.sha);
 assert.deepEqual(Array.from(p.dates),['2026-12-11']);
 assert.equal(io.withExecutionLease(()=>io.readPublishedImpact({...f.next.source,manifestSha:hash('wrong')})),null);
 f.expire();assert.throws(()=>io.withExecutionLease(()=>io.readPublishedImpact(f.next.source)),/CONTROL/);
});
test('hourly handler drains reviewed publication dates and stops after journal completion',()=>{
 const c=vm.createContext({});
 vm.runInContext(['confirmed-input-manifest','trigger-binding','confirmed-operating-entry'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n')+
  "\nconst CONFIRMED_PORTFOLIO_HANDLER_ROLE_={runPendingTradeSnapshotRebuild:'CALCULATE_IMPACT_DATE'};",c);
 const handler='runPendingTradeSnapshotRebuild',dates=['2026-12-07','2026-12-08','2026-12-09','2026-12-10'];
 const source={sourceGeneration:2,manifestSha:hash('source')},checkpoint=['epoch',1,hash('rows'),2,source.manifestSha];
 const plan={source,dates,publicationSha:hash('publication')},done=[];
 const runtime={readForDevice:()=>({currentInput:source,checkpoint}),runForDevice(){throw Error('unexpected device invocation')},
  readMutationImpact:()=>({source,checkpoint,nextDate:null}),
  readObservationProgress:()=>({source,checkpoint,pendingCount:dates.length-done.length,nextDate:dates[done.length]||null,verifiedCount:done.length}),
  runForHandler:(h,req)=>{assert.equal(h,handler);assert.equal(req.date,dates[done.length]);done.push(req.date);return {calculationExecuted:true};}};
 const cfg={epoch:'epoch',release:hash('release'),identity:'fixture',triggers:{[handler]:{uid:'123',eventType:'CLOCK'}}};
 const io={withExecutionLease:fn=>fn(),readControl:()=>({mode:'CONFIRMED',epoch:cfg.epoch,release:cfg.release,writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0}),
  readOwnerCredential:()=> 'fixture',listOwnerTriggers:()=>[{uid:'123',handler,eventType:'CLOCK',source:''}],
  now:()=>1000,hash,runNonce:()=> 'nonce',handleObservation(){},readPublishedImpact:()=>plan,
  resolveTarget:(route,date,s)=>{assert.equal(route,'DEVICE');assert.equal(s,source);return {date,source,confirmed:true,readinessSha:hash(date)};}};
 const entry=c._makeConfirmedOperatingEntry_(runtime,cfg,io);
 const marks=[],budget=(limit)=>({mayStart:ms=>ms<=limit,trace:(...m)=>marks.push(m)});
 const deferred=entry.handleTrigger(handler,{triggerUid:'123'},budget(50000));
 assert.equal(deferred.outcome,'SCHEDULED_BUDGET_DEFERRED');assert.equal(deferred.phase,'EVALUATION_INPUT');
 assert.equal(done.length,0);
 let budgetCalls=0;
 const saved=entry.handleTrigger(handler,{triggerUid:'123'},{mayStart:()=>++budgetCalls<=2,trace:(...m)=>marks.push(m)});
 assert.equal(saved.readbackDeferred,true);assert.equal(saved.publicationImpact,undefined);
 assert.deepEqual(done,[dates[0]]);
 for(let i=1;i<4;i++){const result=entry.handleTrigger(handler,{triggerUid:'123'});assert.equal(result.publicationImpact.pendingCount,3-i);}
 assert.deepEqual(marks,[['EVALUATION_INPUT','DEFERRED'],['EVALUATION_INPUT','STARTED'],['EVALUATION_INPUT','RETURNED'],
  ['EVALUATION_SAVE','STARTED'],['EVALUATION_SAVE','RETURNED'],['EVALUATION_READBACK','DEFERRED']]);
 const terminal=entry.handleTrigger(handler,{triggerUid:'123'});
 assert.equal(terminal.calculationExecuted,false);assert.equal(terminal.publicationImpact.completed,true);
 assert.deepEqual(done,dates);
 assert.throws(()=>entry.handleTrigger(handler,{triggerUid:'wrong'}),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
});

test('operating lease renewal preserves exact publication expiry and cannot revive expired reviewed dates',()=>{
 const f=reviewedIssueFixture(),fileId='fixture_source_123456789';
 f.props.set(f.prefix+'legacy_source_file_id',fileId);
 const fence=f.put('fence',{ownerReviewed:true,sourceFrozen:true,expiresAt:2000,sourceFileIdSha:hash(fileId),sourceVersion:'1',observedAt:900});
 f.control.fenceRef=fence;f.control.fenceReceiptSha=fence.sha;
 const seed=JSON.parse(f.files.get(f.control.seedRef.id).text);
 f.control.seedRef=f.put('seed',{...seed,fenceReceiptSha:fence.sha});f.setControl();
 const review={...f.review,fenceReceiptSha:fence.sha};
 const ref=f.put('publication-review',review);
 const out=ctx._ownerIssueReviewedPublication1680_(f.env,f.authority,f.pointer(),ref,()=>({confirmed:true,rows:[['fixture']]}));
 const old=f.pointer(),pub=JSON.parse(f.files.get(out.publicationRef.id).text),ready=JSON.parse(f.files.get(out.readinessRef.id).text);
 assert.equal(ready.expiresAt,2000);assert.equal(ready.entries[1].reviewExpiresAt,1900);
 const p={expiresAt:3000,lockObservation:{metadata:{id:fileId,ownedByMe:true,trashed:false,mimeType:'application/vnd.google-apps.spreadsheet',version:'1',contentRestrictions:[{readOnly:true}]},observedAt:1000},
  exclusion:{ownerReviewed:true,legacyExcluded:true,activeLegacyWriters:0,expiresAt:3000},
  records:{publicationRef:pub,readinessRef:{...ready,expiresAt:3000}}};
 assert.throws(()=>ctx._ownerRefreshFromManagement1680_(f.env,old,{...p,records:{...p.records,publicationRef:{...pub,expiresAt:3000}}}),/PUBLICATION_REVIEW_DRIFT/);
 assert.throws(()=>ctx._ownerRefreshFromManagement1680_(f.env,old,{...p,records:{...p.records,readinessRef:{...p.records.readinessRef,entries:ready.entries.map(e=>({...e,reviewExpiresAt:3000}))}}}),/REVIEWED_READINESS_DRIFT/);
 assert.deepEqual(f.pointer(),old);
 // Observe only preflight reads, not independent issue/CAS readbacks.
 let priorReads=0,startedIssuing=false,swapped=false;
 const pre=new Map(),post=new Map();
 const originalRead=f.env.readAppData,originalFind=f.env.find,originalSet=f.env.set;
 const instrumented={...f.env,readAppData(r){
  if(!startedIssuing&&r.id===out.publicationRef.id)priorReads++;
  const counts=swapped?post:pre;counts.set(r.id,(counts.get(r.id)||0)+1);
  return originalRead(r);
 },find(name){startedIssuing=true;return originalFind(name);},
 set(k,v){const result=originalSet(k,v);if(k===f.prefix+'control_ref')swapped=true;return result;}};
 const renewed=ctx._ownerRefreshFromManagement1680_(instrumented,old,p);
 assert.equal(priorReads,1);assert.equal(startedIssuing,true);
 assert.equal(renewed.expiresAt,3000);assert.equal(renewed.writesOpen,true);
 const c=JSON.parse(f.files.get(f.pointer().id).text),after=JSON.parse(f.files.get(c.publicationRef.id).text);
 // Each new immutable record is read on issue and once in candidate check;
 // post-CAS must obtain a fresh provider body, not the pre-CAS cache.
 assert.equal(swapped,true);
 for(const r of [f.pointer(),c.fenceRef,c.exclusionRef]){
  assert.equal(pre.get(r.id),2);assert.equal(post.get(r.id),1);
 }
 assert.equal(after.expiresAt,1900);assert.equal(after.sourceReviewRef.sha,ref.sha);assert.equal(after.fenceReceiptSha,c.fenceReceiptSha);
 f.expire();
 f.p.ownerIo.withVerifiedReadFence(()=>{
  assert.equal(f.p.ownerIo.readOwnerControl().newWritersOpen,true);
  assert.equal(f.p.ownerIo.readLinkedPublication().expired,true);
  assert.equal(f.p.operatingIo.resolveTarget('DEVICE','2026-12-10',f.prior.source).date,'2026-12-10');
  assert.throws(()=>f.p.operatingIo.resolveTarget('DEVICE','2026-12-11',f.next.source),/READINESS/);
  assert.equal(f.p.operatingIo.readPublishedImpact(f.next.source),null);
 });
});
test('renewal readiness counts exact current source routes and multiple fixed DEVICE dates, not pending next source',()=>{
 const h=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010'];
 const cfg={triggers:Object.fromEntries(h.concat(['runPortfolioCloseWatchdog2030','runConfirmedPortableBackup2230']).map(x=>[x,{}]))};
 const a={sourceGeneration:1,manifestSha:hash('a')},b={sourceGeneration:2,manifestSha:hash('b')};
 const build=(source,dates,expiry)=>h.map(route=>({route,date:dates.at(-1),source,confirmed:true,readinessSha:hash(route)})).concat(dates.map(date=>({route:'DEVICE',date,source,confirmed:true,readinessSha:hash(date)}))).map(e=>expiry?{...e,reviewExpiresAt:expiry}:e);
 const entries=build(a,['2026-12-10']).concat(build(b,['2026-12-07','2026-12-08','2026-12-09','2026-12-10'],1900));
 assert.equal(ctx._ownerCheckCurrentReadiness734_({entries},a,cfg,1000).currentCount,7);
 assert.equal(ctx._ownerCheckCurrentReadiness734_({entries},b,cfg,1000).currentCount,10);
 assert.equal(ctx._ownerCheckCurrentReadiness734_({entries},b,cfg,2000).usableCount,0);
 assert.throws(()=>ctx._ownerCheckCurrentReadiness734_({entries:entries.concat(entries.at(-1))},b,cfg,1000),/CURRENT_READINESS/);
});

test('explicit absolute review expiry may exceed operating lease without extending control',()=>{
 const f=reviewedIssueFixture();
 f.review.expiresAt=5000;f.review.independentReviewExpiry=true;
 const out=f.issue(),c=JSON.parse(f.files.get(f.pointer().id).text);
 const pub=JSON.parse(f.files.get(c.publicationRef.id).text),ready=JSON.parse(f.files.get(c.readinessRef.id).text);
 assert.equal(out.expiresAt,2000);assert.equal(pub.expiresAt,5000);
 assert.equal(ready.expiresAt,2000);assert.equal(ready.entries[1].reviewExpiresAt,5000);
 f.expire();
 assert.throws(()=>f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.readLinkedPublication()),/CONTROL/);
});

test('independent actual operating approval separates six regular routes from finite historical DEVICE dates',()=>{
 const f=reviewedIssueFixture(),date='2026-12-11';
 const handlers=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010'].sort();
 // Fixture config is persisted separately; recreate owner adapter after adding routes.
 f.cfg.triggers=Object.fromEntries(handlers.concat(['runPortfolioCloseWatchdog2030','runConfirmedPortableBackup2230']).map(h=>[h,{}]));
 f.props.set('confirmed_install_config_v1',JSON.stringify(f.cfg));
 const rows=[[date,'005930','fixture',1,100,100,101,101,1,1,'KRX','']];
 f.review.targets=f.review.targets.concat([{route:'DEVICE',date:'2026-12-10',source:f.next.source,confirmed:true,reviewSha:hash('historical')}],
  handlers.map(route=>({route,date,source:f.next.source,confirmed:true,reviewSha:hash(route)})));
 const proof={ownerReviewed:true,sourceEvidenceVerified:true,scope:'EXACT_SOURCE_DATE_REGULAR_ROUTE_LEASE_REBIND',
  expiresAt:1500,source:f.next.source,date,routes:handlers,
  rowsSha:hash(ctx._confirmedInputCanonical_(rows)),sourceEvidenceSha:hash(ctx._confirmedInputCanonical_(f.review.evidence)),collectionEvidenceSha:hash('independent collection receipt')};
 f.review.operatingReadinessRef=f.put('operating-readiness-review',proof);
 const calc=()=>({confirmed:true,rows});
 const wrong=f.put('operating-readiness-review',{...proof,rowsSha:hash('wrong')});
 const ref=f.review.operatingReadinessRef;f.review.operatingReadinessRef=wrong;
 assert.throws(()=>f.issue(f.ref(),calc),/OPERATING_ROWS/);
 assert.deepEqual(f.pointer(),f.expected);
 f.review.operatingReadinessRef=ref;
 const out=f.issue(f.ref(),calc),ready=JSON.parse(f.files.get(out.readinessRef.id).text);
 const pub=JSON.parse(f.files.get(out.publicationRef.id).text);
 assert.equal(ready.entries.filter(e=>e.operatingReviewRef).length,6);
 assert.equal(ready.entries.filter(e=>e.reviewExpiresAt===1900).length,2);
 assert.equal(ctx._ownerCheckCurrentReadiness734_(ready,f.next.source,f.cfg,1950).usableCount,6);
 const drift={...ready,entries:ready.entries.map(e=>e.operatingReviewRef?{...e,date:'2026-12-12'}:e)};
 assert.throws(()=>ctx._ownerCheckReviewedPublicationReadiness734_(ready,drift,pub,f.review,f.cfg,1950,proof,hash),/READINESS_DRIFT/);
 assert.equal(ctx._ownerCheckReviewedPublicationReadiness734_(ready,{...ready,expiresAt:3000},pub,f.review,f.cfg,1950,proof,hash).reviewExpired,true);
 assert.throws(()=>ctx._ownerCheckIndependentOperatingReview734_({...proof,expiresAt:1000},f.review,f.cfg,hash,1000,true),/INDEPENDENT_OPERATING_REVIEW/);
 assert.throws(()=>ctx._ownerCheckIndependentOperatingReview734_({...proof,source:f.prior.source},f.review,f.cfg,hash,1000,true),/INDEPENDENT_OPERATING_REVIEW/);
});

test('private SEIBRO distribution history never modifies financial control and never reports cash receipt',()=>{
 const f=fixture();f.control.mode='CONFIRMED';f.control.routeActive=true;f.control.writesOpen=true;f.setControl();
 const io=f.p.operatingIo,read=()=>io.withExecutionLease(()=>io.readDividendHistory());
 const before=f.props.get(f.prefix+'control_ref');
 assert.equal(read().available,false);
 const rows=[['005930','KR7005930003','fixture','2026-11-30','2026-12-02',123,'2026-12-03 09:00:00','SEIBRO']];
 const proof={ownerReviewed:true,sourceEvidenceVerified:true,scope:'SEIBRO_PER_SHARE_DISTRIBUTION_ONLY',sourceReceiptSha:hash('actual fixture receipt'),capturedAt:900,rows,rowsSha:hash(ctx._confirmedInputCanonical_(rows))};
 const bind=p=>f.props.set(f.prefix+'dividend_history_ref',JSON.stringify(f.put('dividend-history',p)));
 bind(proof);const d=read();assert.equal(d.available,true);assert.equal(d.rowCount,1);assert.equal(d.rows[0].perShareKrw,123);assert.equal(d.actualCashAvailable,false);assert.equal(f.props.get(f.prefix+'control_ref'),before);
 assert.throws(()=>io.readDividendHistory(),/LEASE/);
 bind({...proof,rowsSha:hash('wrong')});assert.throws(read,/DIVIDEND_EVIDENCE/);
 bind({...proof,rows:rows.concat(rows),rowsSha:hash(ctx._confirmedInputCanonical_(rows.concat(rows)))});assert.throws(read,/DIVIDEND_DUPLICATE/);
 bind(proof);f.control.mode='STAGED';f.control.routeActive=false;f.control.writesOpen=false;f.setControl();assert.throws(read,/DIVIDEND_ROUTE/);
});

test('scheduled user lock tolerates a slow renewal before entry and never repeats an entered body',()=>{
 let attempts=0,ran=0,released=0;
 const lock={tryLock(ms){assert.equal(ms,30000);return ++attempts===2;},releaseLock(){released++;}};
 assert.equal(ctx._withConfirmedScheduledUserLock734_(lock,()=>{ran++;return 'ok';}),'ok');
 assert.equal(attempts,2);assert.equal(ran,1);assert.equal(released,1);
 attempts=0;assert.throws(()=>ctx._withConfirmedScheduledUserLock734_(lock,()=>{ran++;throw Error('WRITE_UNCERTAIN');}),/WRITE_UNCERTAIN/);
 assert.equal(attempts,2);assert.equal(ran,2);assert.equal(released,2);
 attempts=0;assert.throws(()=>ctx._withConfirmedScheduledUserLock734_({tryLock(){attempts++;return false;},releaseLock(){assert.fail('not acquired');}},()=>assert.fail('must not run')),/CONFIRMED_PORT_BUSY/);
 assert.equal(attempts,3);
 const f=fixture();let scheduled=0;
 const p=ctx._makeConfirmedInstalledOwnerPorts_({...f.env,withScheduledUserLock(fn){scheduled++;return f.env.withUserLock(fn);}});
 assert.equal(p.operatingIo.withScheduledExecutionLease(()=>p.operatingIo.readControl().mode),'STAGED');
 assert.equal(scheduled,1);
 p.operatingIo.withExecutionLease(()=>p.operatingIo.readControl());assert.equal(scheduled,1);
});

test('release preparation rebinds completed publication and regular routes without changing live pointers or approvals',()=>{
 const f=reviewedIssueFixture(),date='2026-12-11';
 const handlers=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010'].sort();
 f.cfg.triggers=Object.fromEntries(handlers.concat(['runPortfolioCloseWatchdog2030','runConfirmedPortableBackup2230']).map(h=>[h,{}]));
 f.props.set('confirmed_install_config_v1',JSON.stringify(f.cfg));
 f.props.set(f.prefix+'credential','fixture-credential');
 f.control.scheduleApprovalRef=f.put('schedule-approval',{ownerReviewed:true,expiresAt:2000,plan:[],approved:true,backupEnabled:true,fenceReceiptSha:f.control.fenceReceiptSha});
 f.control.backupPolicyRef=f.put('backup-policy',{ownerReviewed:true,expiresAt:2000,fenceReceiptSha:f.control.fenceReceiptSha});
 f.setControl();
 const rows=[[date,'005930','fixture',1,100,100,101,101,1,1,'KRX','']];
 const calculate=()=>({confirmed:true,rows});
 f.review.targets=f.review.targets.concat(handlers.map(route=>({route,date,source:f.next.source,confirmed:true,reviewSha:hash(route)})));
 f.review.operatingReadinessRef=f.put('operating-readiness-review',{ownerReviewed:true,sourceEvidenceVerified:true,scope:'EXACT_SOURCE_DATE_REGULAR_ROUTE_LEASE_REBIND',expiresAt:1500,source:f.next.source,date,routes:handlers,rowsSha:hash(ctx._confirmedInputCanonical_(rows)),sourceEvidenceSha:hash(ctx._confirmedInputCanonical_(f.review.evidence)),collectionEvidenceSha:hash('collection')});
 ctx._ownerIssueReviewedPublication1680_(f.env,f.authority,f.pointer(),f.ref(),calculate);
 const expectedControl=f.pointer(),original=JSON.stringify([...f.props]),source=f.next.source,checkpoint=['a','b','c',2,'d'];
 const authority={inspect:()=>({source,pending:false}),io:{lock:fn=>fn(),readCommittedInputs:()=>f.next.bundle}};
 const runtime={readForDevice:()=>({currentInput:source,checkpoint}),readObservationProgress:()=>({source,checkpoint,pendingCount:0,verifiedCount:1})};
 const request={oldPackageSha:f.cfg.packageSha,newPackageSha:hash('new-release'),expectedControl,expectedSource:source};
 const plan=JSON.parse(JSON.stringify(ctx._ownerPrepareReleaseRebind734_(f.env,request,authority,runtime,calculate)));
 assert.equal(plan.outcome,'PREPARED_NOT_ACTIVE');assert.equal(plan.activated,false);assert.equal(plan.expiresAt,2000);assert.equal(plan.publicationExpiresAt,1900);
 assert.equal(JSON.stringify([...f.props]),original);
 assert.equal(JSON.parse(plan.nextProperties.confirmed_install_config_v1).release,request.newPackageSha);
 assert.equal(JSON.parse(f.files.get(plan.newControlRef.id).text).packageSha,request.newPackageSha);
 assert.throws(()=>ctx._ownerPrepareReleaseRebind734_(f.env,request,authority,{...runtime,readObservationProgress:()=>({source,checkpoint,pendingCount:1,verifiedCount:0})},calculate),/IMPACT_PENDING/);
});

test('owner resolver distinguishes absent current-source readiness from ambiguous or invalid review',()=>{
 const f=fixture(),io=f.p.operatingIo,source={manifestSha:hash('current'),sourceGeneration:4},date='2026-12-11';
 const entry={route:'runDailyPortfolioClose1900',date,source,confirmed:true,readinessSha:hash('review')};
 const set=entries=>{f.control.readinessRef=f.put('readiness',{ownerReviewed:true,expiresAt:2000,entries});f.setControl();};
 const read=()=>io.withExecutionLease(()=>io.resolveTarget({handler:entry.route},null,source));
 set([{...entry,source:{...source,sourceGeneration:3}}]);
 assert.throws(read,e=>e.message==='CONFIRMED_PORT_READINESS_NO_TARGET');
 set([entry]);assert.equal(read().date,date);
 for(const entries of [[entry,entry],[{...entry,confirmed:false}],[{...entry,reviewExpiresAt:999}]]){
  set(entries);assert.throws(read,e=>e.message==='CONFIRMED_PORT_READINESS');
 }
});

test('KMB link checks the shared live publication before decoding; preview does not compete with NAV and close',()=>{
 const f=fixture(),source={manifestSha:hash('current'),sourceGeneration:5};
 f.control.mode='CONFIRMED';f.control.routeActive=true;f.control.writesOpen=true;
 f.control.publicationRef=f.put('publication',{ownerReviewed:true,sourceEvidenceVerified:true,
  fenceReceiptSha:f.control.fenceReceiptSha,expiresAt:1900,expectedSource:source,data:{},evidence:{},targetDates:['2026-12-11']});
 f.setControl();
 const expected=JSON.parse(f.props.get(f.prefix+'control_ref'));
 const request={ownerReviewed:true,calendarEvidenceSha:hash('fx-calendar'),expiresAt:1850,closed:[],expectedSource:source};
 const authority={inspect:()=>({pending:false,source})};
 const link=()=>assert.fail('must not link');
 const run=(owner,review,io={})=>ctx._ownerPrepareAndLinkKmbFx734_(f.env,owner,authority,expected,request,null,review,io,link);
 const before=f.files.size;
 assert.throws(()=>run(f.p,{}),/OWNER_KMB_FX_PUBLICATION_ALREADY_LINKED/);
 assert.throws(()=>run(f.p,null),/OWNER_KMB_FX_REFERENCE/);
 const override=readLinkedPublication=>({...f.p,ownerIo:{...f.p.ownerIo,readLinkedPublication}});
 assert.throws(()=>run(override(()=>null),{}),/OWNER_KMB_FX_PUBLICATION_STATE/);
 assert.throws(()=>run(override(()=>({receiptSha:hash('other'),expectedSource:source})),{}),/OWNER_KMB_FX_PUBLICATION_STATE/);
 assert.throws(()=>run(override(()=>({receiptSha:f.control.publicationRef.sha,expectedSource:source,expired:true})),{}),/OWNER_KMB_FX_REFERENCE/);
 const previous={...source,sourceGeneration:4};
 const committed=override(()=>({receiptSha:f.control.publicationRef.sha,expectedSource:previous}));
 assert.throws(()=>run(committed,{}),/OWNER_KMB_FX_PRIOR_IMPACT_UNVERIFIED/);
 assert.throws(()=>run(committed,{},{verifyPriorImpact:()=>{throw Error('DEC18_PREVIOUS_IMPACT_PENDING')}}),/DEC18_PREVIOUS_IMPACT_PENDING/);
 assert.throws(()=>run(committed,{},{verifyPriorImpact:()=>({source:previous,publicationSha:f.control.publicationRef.sha,dates:['2026-12-11']})}),/OWNER_KMB_FX_PRIOR_IMPACT_UNVERIFIED/);
 assert.throws(()=>run(committed,{},{verifyPriorImpact:()=>({source,publicationSha:hash('other'),dates:['2026-12-11']})}),/OWNER_KMB_FX_PRIOR_IMPACT_UNVERIFIED/);
 assert.throws(()=>run(committed,{},{verifyPriorImpact:()=>({source,publicationSha:f.control.publicationRef.sha,dates:['2026-12-11']})}),/OWNER_KMB_FX_REFERENCE/);
 assert.throws(()=>run(committed,null),/OWNER_KMB_FX_REFERENCE/);
 assert.equal(f.files.size,before);
 assert.equal(JSON.parse(f.props.get(f.prefix+'control_ref')).sha,expected.sha);
});

test('734 hybrid AppData read preserves original media bytes and uses one body transport',()=>{
 const ref={id:'fixture_object_123456789',name:'control.json'};
 const raw=' { "z": 1, "a": 2 }\n';
 const calls=[];
 const result=ctx._ownerReadAppDataMetadata734_(ref,(id,opts)=>{
  calls.push('metadata');assert.equal(id,ref.id);assert.equal(opts.fields,'id,name,spaces');
  return {...ref,spaces:['appDataFolder']};
 },path=>{calls.push('body');assert.equal(path,'/drive/v3/files/'+ref.id+'?alt=media');return raw;},'BAD');
 assert.equal(result.text,raw);assert.equal(hash(result.text),hash(raw));assert.deepEqual(calls,['metadata','body']);
});
test('734 hybrid AppData read fails closed before body on invalid metadata or service error',()=>{
 const ref={id:'fixture_object_123456789',name:'control.json'};
 let bodyCalls=0;
 const body=()=>{bodyCalls++;return '{}'};
 for(const metadata of [()=>null,()=>({...ref,id:'wrong',spaces:['appDataFolder']}),()=>({...ref,name:'wrong',spaces:['appDataFolder']}),()=>({...ref,spaces:['drive']}),()=>({...ref,spaces:null}),()=>{throw Error('QUOTA')}])
  assert.throws(()=>ctx._ownerReadAppDataMetadata734_(ref,metadata,body,'BAD'),/BAD|QUOTA/);
 assert.throws(()=>ctx._ownerReadAppDataMetadata734_({...ref,id:'../bad'},()=>{throw Error('unexpected')},body,'BAD'),/BAD/);
 assert.equal(bodyCalls,0);
});
test('734 hybrid AppData read rejects parsed body and never retries',()=>{
 const ref={id:'fixture_object_123456789',name:'control.json'};let calls=0;
 const metadata=()=>({...ref,spaces:['appDataFolder']});
 assert.throws(()=>ctx._ownerReadAppDataMetadata734_(ref,metadata,()=>{calls++;return {a:1}},'BAD'),/BAD/);
 assert.throws(()=>ctx._ownerReadAppDataMetadata734_(ref,metadata,()=>{calls++;throw Error('QUOTA')},'BAD'),/QUOTA/);
 assert.equal(calls,2);
});

test('owner control AppData lookup and creation use Advanced Drive while raw readback stays REST',()=>{
 const id='fixture_appdata_123456789',name='portfolio-owner-fixture-control-'+hash('fixture')+'.json';
 const body='{"label":"한글","value":1}';
 let creates=0,lists=0,reads=0,mode='ok',stored=null;
 const context=vm.createContext({
  PropertiesService:{getScriptProperties:()=>({})},
  ScriptApp:{getOAuthToken:()=> 'mock'},
  Utilities:{newBlob:(s,type,n)=>({s,type,n})},
  Drive:{Files:{
   list(o){lists++;assert.equal(o.spaces,'appDataFolder');assert.equal(o.q,"name = '"+name+"' and trashed = false");
    if(mode==='partial')return {files:[],nextPageToken:'more'};
    return {files:stored?[{id,name,spaces:['appDataFolder']}]:[]};},
   create(m,b,o){creates++;assert.equal(m.name,name);assert.equal(m.parents[0],'appDataFolder');assert.equal(m.mimeType,'application/json');
    assert.equal(b.s,body);assert.equal(b.type,'application/json');assert.equal(o.fields,'id,name,spaces');
    if(mode==='uncertain')throw Error('provider uncertain');
    stored=b.s;return {id,name,spaces:[mode==='wrong'?'drive':'appDataFolder']};},
   get(i,o){assert.equal(i,id);assert.equal(o.fields,'id,name,spaces');return {id,name,spaces:['appDataFolder']};}
  }},
  UrlFetchApp:{fetch(url,opt){reads++;assert.equal(opt.method,'get');assert.equal(url,'https://www.googleapis.com/drive/v3/files/'+id+'?alt=media');
    return {getResponseCode:()=>200,getContentText:()=>stored};}}
 });
 vm.runInContext(readFileSync(new URL('./confirmed-installed-owner-ports.gs.txt',import.meta.url),'utf8'),context);
 const env=context._ownerControlRecordGasEnv1680_();
 assert.equal(env.find(name).length,0);
 assert.equal(env.create(name,body).id,id);
 assert.equal(env.find(name).length,1);
 assert.equal(env.readAppData({id,name,sha:hash(body)}).text,body);
 assert.equal(lists,2);assert.equal(creates,1);assert.equal(reads,1);
 mode='partial';assert.throws(()=>env.find(name),/OWNER_STAGE_LOOKUP/);
 mode='wrong';assert.throws(()=>env.create(name,body),/OWNER_STAGE_CREATE_UNCERTAIN/);
 mode='uncertain';assert.throws(()=>env.create(name,body),/provider uncertain/);
 assert.equal(creates,3);assert.equal(reads,1);
});

test('stage owner environment supplies real trigger and backup ports without reacquiring the held user lock',()=>{
 const f=fixture(),folderId='fixture_backup_folder_123456789',uid='fixture-clock',handler='runPortfolioMorningKrxBackfill0845';
 f.cfg.triggers[handler]={uid,eventType:'CLOCK'};
 f.props.set('confirmed_install_config_v1',JSON.stringify(f.cfg));
 f.control.mode='CONFIRMED';f.control.routeActive=true;f.control.writesOpen=true;
 f.control.backupPolicyRef=f.put('backup-policy',{ownerReviewed:true,approved:true,fenceReceiptSha:f.control.fenceReceiptSha,
  store:'OWNER_PRIVATE_DRIVE_FILE',folderId,seed:{epoch:f.cfg.epoch,revision:1},expiresAt:2000,retention:'KEEP_ALL_UNTIL_OWNER_REVIEW'});
 f.setControl();
 let lock=false,locks=0,unlocks=0,inventory=0,network=0,mutations=0;
 const props={getProperty:k=>f.props.get(k)??null,getProperties:()=>Object.fromEntries(f.props),
  setProperty(){mutations++;throw Error('unexpected write');},deleteProperty(){mutations++;throw Error('unexpected delete');}};
 const context=vm.createContext({
  Date:class extends Date{static now(){return 1000;}},
  PropertiesService:{getScriptProperties:()=>props},
  ScriptApp:{getScriptId:()=>f.cfg.projectId,getOAuthToken:()=> 'fixture-token',getProjectTriggers(){inventory++;
   return [{getUniqueId:()=>uid,getHandlerFunction:()=>handler,getEventType:()=> 'CLOCK',getTriggerSourceId:()=>null}];}},
  Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'UTF8'},
   computeDigest:(_alg,s)=>[...createHash('sha256').update(s).digest()],getUuid:()=> 'fixture-nonce',formatDate:()=> '2026-12-17'},
  LockService:{getUserLock:()=>({tryLock(ms){assert.equal(ms,5000);assert.equal(lock,false);lock=true;locks++;return true;},
   releaseLock(){assert.equal(lock,true);lock=false;unlocks++;}})},
  UrlFetchApp:{fetch(url,opt){network++;assert.equal(opt.method,'get');
   assert(url.startsWith('https://www.googleapis.com/drive/v3/files/'+folderId+'?fields='));
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id:folderId,mimeType:'application/vnd.google-apps.folder',
    ownedByMe:true,shared:false,trashed:false,spaces:['drive']})};}}
 });
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','trigger-binding','confirmed-installed-owner-ports']
  .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),context);
 const env=context._ownerControlRecordGasEnv1680_();
 assert.equal(network,0);assert.equal(inventory,0);assert.equal(locks,0);
 for(const k of ['listOwnerTriggers','nonce','today','openExternalBackup','hashBase64','readAppData','find','create'])
  assert.equal(typeof env[k],'function',k);
 assert.equal(typeof env.withScheduledUserLock,'undefined');
 env.withUserLock(()=>{
  // The publication/maintenance path passes the same already-held lock through.
  const ports=context._makeConfirmedInstalledOwnerPorts_({...env,withUserLock:fn=>fn(),readAppData:f.env.readAppData});
  ports.ownerIo.withVerifiedReadFence(()=>{
   assert.equal(ports.ownerIo.readOwnerControl().routeActive,true);
   const io=ports.operatingIo;
   const proof=context._confirmExistingSnapshotTrigger_(f.cfg,{triggerUid:uid},handler,{listOwnerTriggers:io.listOwnerTriggers,now:io.now,hash:io.hash,runNonce:io.runNonce});
   assert.equal(proof.handler,handler);
   assert.throws(()=>context._confirmExistingSnapshotTrigger_(f.cfg,{triggerUid:'wrong'},handler,{listOwnerTriggers:io.listOwnerTriggers,now:io.now,hash:io.hash,runNonce:io.runNonce}),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
   const backup=ports.ownerIo.openExternalBackup(ports.ownerIo.readBackupPolicy());
   assert.equal(typeof backup.read,'function');
  });
 });
 assert.equal(locks,1);assert.equal(unlocks,1);assert.equal(inventory,1);assert.equal(network,1);assert.equal(mutations,0);
});

test('uncertain post-CAS control read is reconciled read-only, without restoring or rewriting the pointer',()=>{
 const f=reviewedIssueFixture(),fileId='fixture_source_123456789';
 f.props.set(f.prefix+'legacy_source_file_id',fileId);
 const fence=f.put('fence',{ownerReviewed:true,sourceFrozen:true,expiresAt:2000,sourceFileIdSha:hash(fileId),sourceVersion:'1',observedAt:900});
 f.control.fenceRef=fence;f.control.fenceReceiptSha=fence.sha;
 const seed=JSON.parse(f.files.get(f.control.seedRef.id).text);
 f.control.seedRef=f.put('seed',{...seed,fenceReceiptSha:fence.sha});f.setControl();
 const review={...f.review,fenceReceiptSha:fence.sha};
 const ref=f.put('publication-review',review);
 const out=ctx._ownerIssueReviewedPublication1680_(f.env,f.authority,f.pointer(),ref,()=>({confirmed:true,rows:[['fixture']]}));
 const old=f.pointer(),pub=JSON.parse(f.files.get(out.publicationRef.id).text),ready=JSON.parse(f.files.get(out.readinessRef.id).text);
 const p={expiresAt:3000,lockObservation:{metadata:{id:fileId,ownedByMe:true,trashed:false,mimeType:'application/vnd.google-apps.spreadsheet',version:'1',contentRestrictions:[{readOnly:true}]},observedAt:1000},
  exclusion:{ownerReviewed:true,legacyExcluded:true,activeLegacyWriters:0,expiresAt:3000},
  records:{publicationRef:pub,readinessRef:{...ready,expiresAt:3000}}};
 let writes=0,blocked=false;
 const env={...f.env,set(k,v){f.env.set(k,v);if(k===f.prefix+'control_ref'){writes++;blocked=true;}},
  readAppData(r){if(blocked)throw Error('synthetic quota');return f.env.readAppData(r);}};
 assert.throws(()=>ctx._ownerRefreshFromManagement1680_(env,old,p),/synthetic quota/);
 const committed=f.pointer();assert.notDeepEqual(committed,old);assert.equal(writes,1);
 assert.throws(()=>ctx._ownerInspectCommittedControl1680_(env,committed),/synthetic quota/);
 assert.throws(()=>ctx._ownerInspectCommittedControl1680_(env,old),/STALE_POINTER/);
 blocked=false;
 const verified=ctx._ownerInspectCommittedControl1680_(env,committed);
 assert.equal(verified.verified,true);assert.equal(verified.expiresAt,3000);assert.equal(verified.controlSha,committed.sha);
 assert.equal(writes,1);assert.deepEqual(f.pointer(),committed);
 f.files.get(committed.id).text+=' ';
 assert.throws(()=>ctx._ownerInspectCommittedControl1680_(env,committed),/DIGEST/);
 assert.equal(writes,1);
});

test('linked publication reads each exact immutable body once per call without sharing reads across operations',()=>{
 const f=reviewedIssueFixture(),out=f.issue(),reads=[];
 const ports=ctx._makeConfirmedInstalledOwnerPorts_({...f.env,readAppData(r){reads.push(r.id);return f.env.readAppData(r);}});
 const c=JSON.parse(f.files.get(f.pointer().id).text);
 const ids=[f.pointer().id,c.exclusionRef.id,c.fenceRef.id,out.publicationRef.id];
 const result=ports.ownerIo.withVerifiedReadFence(()=>ports.ownerIo.readLinkedPublication());
 assert.equal(result.receiptSha,out.publicationRef.sha);
 assert.deepEqual(reads,ids);
 const result2=ports.ownerIo.withVerifiedReadFence(()=>ports.ownerIo.readVerifiedPublication());
 assert.deepEqual(JSON.parse(JSON.stringify(result2)),JSON.parse(JSON.stringify(result)));
 assert.deepEqual(reads,ids.concat(ids));
});
test('linked publication rejects pointer drift and expired control without using stale verified bodies',()=>{
 for(const mode of ['drift','expiry','tamper']){
  const f=reviewedIssueFixture(),out=f.issue();
  const ports=ctx._makeConfirmedInstalledOwnerPorts_({...f.env,readAppData(r){
   const v=f.env.readAppData(r);
   if(r.id===out.publicationRef.id){
    if(mode==='drift')f.props.set(f.prefix+'control_ref',JSON.stringify(f.expected));
    if(mode==='expiry')f.expire();
    if(mode==='tamper')return {...v,text:v.text+' '};
   }
   return v;
  }});
  // For an already-expired publication the existing expired response remains
  // non-authorizing. To exercise the control expiry guard while publication
  // is still valid, use pointer drift and tamper below; expiry returns expired.
  if(mode==='expiry'){
   assert.equal(ports.ownerIo.withVerifiedReadFence(()=>ports.ownerIo.readLinkedPublication()).expired,true);
  }else assert.throws(()=>ports.ownerIo.withVerifiedReadFence(()=>ports.ownerIo.readLinkedPublication()),
   mode==='drift'?/PUBLICATION_CONTROL_DRIFT/:/RECEIPT_READBACK/);
 }
});

test('renewal hint permits only a non-authorizing skip for an exact fully verified local binding before due time',()=>{
 const ref={id:'fixture_control_123456789',name:'portfolio-owner-fixture-control.json',sha:hash('control')};
 const live={controlRef:ref,eventVerified:true,pending:false,triggerUid:'123',localContextSha:hash('local')};
 const hint={kind:'WRITER_FULL_CHECK_HINT_V1',verified:true,mode:'CONFIRMED',writesOpen:true,routeActive:true,
  triggerVerified:true,pending:false,controlRef:{...ref},triggerUid:'123',localContextSha:live.localContextSha,
  verifiedAt:1000,expiresAt:46000,dueLeadMs:26000};
 const check=(l=live,h=hint,n=19999,d=26000)=>ctx._ownerWriterNotDueHint734_(l,h,n,d);
 const skipped=check();
 assert.equal(skipped.outcome,'SKIPPED_NOT_DUE');assert.equal(skipped.healthVerified,false);assert.equal(skipped.writeAuthorized,false);
 for(const [l,h,n,d] of [
  [live,hint,20000,26000],[live,hint,46000,26000],[live,hint,999,26000],
  [live,hint,19999,25999],[live,null,19999,26000],
  [{...live,eventVerified:false},hint,19999,26000],
  [{...live,pending:true},hint,19999,26000],
  [{...live,triggerUid:'124'},hint,19999,26000],
  [{...live,localContextSha:hash('changed')},hint,19999,26000],
  [{...live,controlRef:{...ref,id:'fixture_control_987654321'}},hint,19999,26000],
  [{...live,controlRef:{...ref,name:'wrong'}},hint,19999,26000],
  [{...live,controlRef:{...ref,sha:hash('different')}},hint,19999,26000],
  [live,{...hint,verified:false},19999,26000],
  [live,{...hint,mode:'STAGED'},19999,26000],
  [live,{...hint,triggerVerified:false},19999,26000],
  [live,{...hint,writesOpen:false},19999,26000],
  [live,{...hint,routeActive:false},19999,26000],
  [live,{...hint,pending:true},19999,26000]
 ])assert.equal(check(l,h,n,d).outcome,'FULL_CHECK_REQUIRED');
});

test('isolated envelope codec preserves original UTF-8 bytes and rejects altered or ambiguous media',()=>{
 const io={utf8Encode:s=>Buffer.from(s,'utf8'),utf8Decode:b=>Buffer.from(b).toString('utf8'),
  hashBytes:b=>createHash('sha256').update(b).digest('hex'),
  base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:s=>Buffer.from(s,'base64')};
 const raw='{"kind":"issue734-transport-probe","label":"한글","n":1}'+ '\n',sha=hash(raw);
 const codec=ctx._ownerAppDataEnvelopeCodec734_(io,1024),envelope=JSON.parse(JSON.stringify(codec.encode(raw,sha)));
 assert.equal(envelope.payloadBytes,59);assert.equal(sha,'ee71bf9360651feac061a25c66826eae9e92e5b47fe60d31fd29624dac19c487');
 assert.equal(codec.decode(envelope,sha),raw);
 for(const m of [null,[],raw,{...envelope,extra:true},{...envelope,format:'other'},
  {...envelope,payloadSha256:hash('other')},{...envelope,payloadBytes:60},
  {...envelope,payloadBase64:envelope.payloadBase64.replace(/^./,'A')},
  {...envelope,payloadBase64:envelope.payloadBase64+'='}])
  assert.throws(()=>codec.decode(m,sha),/ENVELOPE_UNVERIFIED/);
 assert.throws(()=>codec.decode(envelope,hash('other')),/ENVELOPE_UNVERIFIED/);
 assert.throws(()=>ctx._ownerAppDataEnvelopeCodec734_(io,58).decode(envelope,sha),/ENVELOPE_UNVERIFIED/);
 const invalid=Buffer.from([255]);
 assert.throws(()=>codec.decode({format:envelope.format,payloadBytes:1,payloadBase64:invalid.toString('base64'),
  payloadSha256:io.hashBytes(invalid)},io.hashBytes(invalid)),/ENVELOPE_UNVERIFIED/);
 const ref={id:'fixture_envelope_123456789',name:'fixture-envelope.json',sha,transport:'BASE64_ENVELOPE_V1'};
 const meta={id:ref.id,name:ref.name,spaces:['appDataFolder'],appProperties:{portfolioTransport:ref.transport}};
 let reads=0;
 const media=(id,opts)=>{assert.equal(id,ref.id);assert.equal(opts.alt,'media');reads++;return envelope;};
 const read=(r,m=meta)=>ctx._ownerReadAppDataEnvelopeCandidate734_(r,()=>m,media,codec);
 assert.equal(read(ref).text,raw);assert.equal(reads,1);
 for(const m of [{...meta,name:'wrong'},{...meta,id:'wrong'},{...meta,spaces:['drive']},{...meta,appProperties:{}}])
  assert.throws(()=>read(ref,m),/ENVELOPE_REFERENCE/);
 assert.throws(()=>read({...ref,transport:undefined}),/ENVELOPE_REFERENCE/);
 assert.equal(reads,1);
});

test('nine-record envelope staging retains original pointer and refuses invalid graph before creating copies',()=>{
 const f=fixture();
 const cfg=f.cfg,records=[];
 const add=(kind,v)=>{const ref=f.put(kind,v);records.push({kind,ref});return ref;};
 const fence=add('fence',{}),exclusion=add('exclusion',{}),scheduleApprovalRef=add('schedule-approval',{}),
  backupPolicyRef=add('backup-policy',{}),readinessRef=add('readiness',{});
 const operatingReadinessRef=add('operating-readiness-review',{});
 const sourceReviewRef=add('publication-review',{operatingReadinessRef});
 const publicationRef=add('publication',{sourceReviewRef});
 const expected=add('control',{fenceRef:fence,exclusionRef:exclusion,scheduleApprovalRef,backupPolicyRef,readinessRef,publicationRef,expiresAt:1});
 const key=f.prefix+'control_ref';
 f.props.set(key,JSON.stringify(expected));
 const codec=ctx._ownerAppDataEnvelopeCodec734_({
  utf8Encode:s=>Buffer.from(s),utf8Decode:b=>Buffer.from(b).toString('utf8'),
  hashBytes:b=>createHash('sha256').update(b).digest('hex'),base64Encode:b=>Buffer.from(b).toString('base64'),
  base64Decode:s=>Buffer.from(s,'base64')},2000000);
 const copies=new Map();let creates=0;
 const env={...f.env,readRaw:r=>f.files.get(r.id),findEnvelope:n=>copies.has(n)?[copies.get(n)]:[],
  createEnvelope(n,media){const r={id:'fixture_envelope_'+(++creates)+'_123456789',name:n,media};copies.set(n,r);return r;},
  readEnvelope:r=>copies.get(r.name).media};
 const before=f.props.get(key);
 const bad=records.map(r=>r.kind==='fence'?{...r,ref:{...r.ref,sha:hash('wrong')}}:r);
 assert.throws(()=>ctx._ownerStageEnvelopeCopies734_(env,cfg,expected,bad,codec),/REFERENCE/);
 assert.equal(creates,0);
 const result=ctx._ownerStageEnvelopeCopies734_(env,cfg,expected,records,codec);
 assert.equal(result.outcome,'COPIES_STAGED_NOT_ACTIVE');assert.equal(result.count,9);assert.equal(result.writesAuthorized,false);
 assert.equal(creates,9);assert.equal(f.props.get(key),before);
 assert.equal(ctx._ownerStageEnvelopeCopies734_(env,cfg,expected,records,codec).count,9);
 assert.equal(creates,9);assert.equal(f.props.get(key),before);
});

function expiredRecoveryFixture734(changeEntries=()=>{},seedOptions=null){
 const f=fixture(),k=f.prefix+'control_ref',now=2000;
 f.expire();
 for(let i=0;i<6;i++)f.cfg.triggers['fixtureRegular'+i]={};
 f.props.set('confirmed_install_config_v1',JSON.stringify(f.cfg));
 const source={manifestSha:hash('manifest'),sourceGeneration:5},version='55135',sourceFileIdSha=hash('legacy');
 const oldFence=f.put('fence',{sourceFileIdSha,sourceVersion:version,observedAt:800});
 const seed=seedOptions?{ownerReviewed:true,approved:true,fenceReceiptSha:oldFence.sha,
  sourceReceiptSha:hash('source'),rawBaselineSha:hash('baseline'),data:{ledger:[['immutable']]},
  evidence:{ledger:{confirmed:true}},expiresAt:1800}:null;
 const oldSeed=seed?f.put('seed',seed):null;
 const old=f.put('control',{mode:'CONFIRMED',routeActive:true,writesOpen:true,expiresAt:1900,
  fenceRef:oldFence,fenceReceiptSha:seedOptions?.oldFenceReceiptSha??oldFence.sha,
  exclusionRef:f.put('exclusion',{}),publicationRef:f.put('publication',{expiresAt:1800}),
  ...(oldSeed?{seedRef:oldSeed}:{})});
 const fence=f.put('fence',{ownerReviewed:true,sourceFrozen:true,sourceRestrictionVerified:true,sourceLockEvidenceSha:hash('new-lock'),
  sourceFileIdSha,sourceVersion:version,observedAt:1950,expiresAt:3000});
 const x=f.put('exclusion',{ownerReviewed:true,legacyExcluded:true,exclusionScope:'DESTINATION_AUTHORITY',activeLegacyWriters:null,
  activeDestinationLegacyWriters:0,destinationAppIsolated:true,legacyCredentialRejected:true,legacyIngressClosed:true,
  externalWritersBlocked:true,sourceFenceSha:fence.sha,isolationEvidenceSha:hash('isolation'),ingressEvidenceSha:hash('ingress'),expiresAt:3000});
 const permit={ownerReviewed:true,approved:true,fenceReceiptSha:fence.sha,expiresAt:3000};
 const schedule=f.put('schedule-approval',permit),backup=f.put('backup-policy',permit);
 const entries=[...Object.keys(f.cfg.triggers),'DEVICE'].map(route=>({route,date:'2026-12-13',source,confirmed:true,readinessSha:hash(route)}));
 changeEntries(entries);
 const ready=f.put('readiness',{...permit,entries});
 const nextSeed=seed&&!seedOptions.omit?f.put('seed',{...seed,fenceReceiptSha:fence.sha,...seedOptions.patch}):null;
 const next=f.put('control',{...permit,mode:'CONFIRMED',routeActive:true,writesOpen:true,
  fenceRef:fence,exclusionRef:x,exclusionReceiptSha:x.sha,scheduleApprovalRef:schedule,backupPolicyRef:backup,readinessRef:ready,
  ...(nextSeed?{seedRef:nextSeed}:{})});
 f.props.set(k,JSON.stringify(old));
 const evidence={observedAt:now,pending:false,source,headSha:hash('head'),frozen:true,sourceFileIdSha,sourceVersion:version,
  fenceEvidenceSha:hash('new-lock'),exclusionVerified:true,exclusionSha:x.sha,scheduleSha:schedule.sha,operatingSchedules:8,
  writerCount:1,triggerVerified:true,triggerUid:'1234',backupVerified:true,backupSha:backup.sha,readinessSha:ready.sha};
 const binding={expected:old,candidate:next,source,headSha:evidence.headSha,triggerUid:'1234',fenceEvidenceSha:evidence.fenceEvidenceSha,
  exclusionSha:x.sha,scheduleSha:schedule.sha,backupSha:backup.sha,readinessSha:ready.sha};
 const bindingSha=hash(ctx._confirmedInputCanonical_(binding)),ak=k+'_expired_recovery_approval_'+bindingSha;
 f.props.set(ak,JSON.stringify({purpose:'EXPIRED_OWNER_CONTROL_RECOVERY_V1',approved:true,bindingSha,epoch:f.cfg.epoch,packageSha:f.cfg.packageSha,expiresAt:2500}));
 f.env.commitGuard=fn=>fn();
 return {...f,k,ak,old,next,oldSeed,nextSeed,evidence,run:(observe=()=>evidence,env=f.env)=>ctx._ownerRecoverExpiredControl734_(env,old,next,observe)};
}
test('expired control recovery binds fresh evidence and consumes approval, does not claim natural renewal',()=>{
 const f=expiredRecoveryFixture734();const out=f.run();
 assert.equal(out.outcome,'RECOVERED');assert.equal(out.verified,true);assert.equal(out.naturalRenewalVerified,false);
 assert.equal(JSON.parse(f.props.get(f.k)).sha,f.next.sha);assert.equal(f.props.has(f.ak),false);
 assert.throws(()=>f.run(),/POINTER/);
});
test('expired recovery refuses unverifiable evidence, tampered original, missing approval and source drift',()=>{
 for(const patch of [{pending:true},{writerCount:2},{triggerVerified:false},{frozen:false},
  {backupVerified:false},{observedAt:2001},{scheduleSha:hash('different')}]){
  const f=expiredRecoveryFixture734();
  assert.throws(()=>f.run(()=>({...f.evidence,...patch})),/LIVE_EVIDENCE/);
  assert.equal(JSON.parse(f.props.get(f.k)).sha,f.old.sha);assert.ok(f.props.has(f.ak));
 }
 const a=expiredRecoveryFixture734();a.files.get(a.old.id).text+=' ';
 assert.throws(()=>a.run(),/DIGEST/);assert.ok(a.props.has(a.ak));
 const b=expiredRecoveryFixture734();b.props.delete(b.ak);
 assert.throws(()=>b.run(),/APPROVAL/);assert.equal(JSON.parse(b.props.get(b.k)).sha,b.old.sha);
 const c=expiredRecoveryFixture734();let n=0;
 assert.throws(()=>c.run(()=>++n===1?c.evidence:{...c.evidence,headSha:hash('drift')}),/PRECOMMIT_DRIFT/);
 assert.equal(JSON.parse(c.props.get(c.k)).sha,c.old.sha);assert.ok(c.props.has(c.ak));
});
test('post-CAS verification problems never restore or retry the pointer',()=>{
 const f=expiredRecoveryFixture734();let committed=false,writes=0;
 const env={...f.env,set(k,v){f.env.set(k,v);if(k===f.k){committed=true;writes++;}},readAppData(r){
  if(committed&&r.id===f.next.id)throw Error('provider unavailable');
  return f.env.readAppData(r);
 }};
 assert.throws(()=>f.run(()=>f.evidence,env),/COMMIT_UNCERTAIN_READ_ONLY_RECONCILIATION/);
 assert.equal(writes,1);assert.equal(JSON.parse(f.props.get(f.k)).sha,f.next.sha);assert.equal(f.props.has(f.ak),false);
});

test('extra current DEVICE dates cannot mask an expired regular route',()=>{
 const f=expiredRecoveryFixture734(entries=>{
  for(const e of entries)e.reviewExpiresAt=2900;
  entries[0].reviewExpiresAt=1999;
  entries.push({...entries.at(-1),date:'2026-12-14'});
 });
 assert.throws(()=>f.run(),/READINESS_EXPIRED/);
 assert.ok(f.props.has(f.ak));assert.equal(JSON.parse(f.props.get(f.k)).sha,f.old.sha);
});

test('expired recovery requires authority commit lock and performs final observation and pointer write within it',()=>{
 const f=expiredRecoveryFixture734();let guarded=false,observations=0,writes=0;
 const env={...f.env,commitGuard(fn){guarded=true;try{return fn();}finally{guarded=false;}},
  set(k,v){if(k===f.k){assert.equal(guarded,true);writes++;}f.env.set(k,v);}};
 const out=f.run(()=>{assert.equal(guarded,++observations===2);return f.evidence;},env);
 assert.equal(out.verified,true);assert.equal(writes,1);assert.equal(guarded,false);
 const b=expiredRecoveryFixture734();
 assert.throws(()=>b.run(()=>b.evidence,{...b.env,commitGuard:undefined}),/PORTS/);
 assert.throws(()=>b.run(()=>b.evidence,{...b.env,commitGuard(){throw Error('AUTHORITY_BUSY');}}),/AUTHORITY_BUSY/);
 assert.equal(JSON.parse(b.props.get(b.k)).sha,b.old.sha);assert.ok(b.props.has(b.ak));
});

test('control transport preserves legacy reference names, distinguishes provider marker and never falls back after envelope error',()=>{
 const raw='{"kind":"control","label":"한글"}',sha=hash(raw),ref={id:'fixture_appdata_123456789',name:'portfolio-owner-fixture-epoch-123-control-'+sha+'.json',sha};
 const codec=ctx._ownerAppDataEnvelopeCodec734_({
  utf8Encode:s=>Buffer.from(s),utf8Decode:b=>Buffer.from(b).toString('utf8'),hashBytes:b=>createHash('sha256').update(b).digest('hex'),
  base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:s=>Buffer.from(s,'base64')},1024);
 const value=codec.encode(raw,sha),meta={...ref,spaces:['appDataFolder']};
 let rest=0,advanced=0,marker,body=value;
 const read=(r=ref)=>ctx._ownerReadAppDataMetadata734_(r,(id,o)=>{
  assert.equal(o.fields,'id,name,spaces,appProperties');
  return {...meta,appProperties:marker===undefined?{}:{portfolioTransport:marker}};
 },()=>{rest++;return raw;},'BAD',{codec:()=>codec,media:()=>{advanced++;return body;}});
 assert.equal(read().text,raw);assert.equal(rest,1);assert.equal(advanced,0);
 marker='BASE64_ENVELOPE_V1';assert.equal(read().text,raw);assert.equal(advanced,1);assert.equal(rest,1);
 body={...value,payloadBytes:value.payloadBytes+1};
 assert.throws(()=>read(),/ENVELOPE_UNVERIFIED/);assert.equal(rest,1);assert.equal(advanced,2);
 marker='unknown';assert.throws(()=>read(),/BAD/);assert.equal(advanced,2);
 marker='BASE64_ENVELOPE_V1';assert.throws(()=>read({...ref,sha:hash('different')}),/BAD/);assert.equal(rest,1);
 assert.equal(ctx._ownerControlEnvelopeName734_('portfolio-owner-fixture-epoch-123-publication-'+sha+'.json'),null);
});

test('expired production-shaped seed allows only the fresh fence binding to change',()=>{
 const f=expiredRecoveryFixture734(()=>{},{});
 const before=f.files.get(f.oldSeed.id).text;
 assert.notEqual(f.oldSeed.sha,f.nextSeed.sha);
 assert.equal(f.run().outcome,'RECOVERED');
 assert.equal(f.files.get(f.oldSeed.id).text,before);
 for(const patch of [{data:{ledger:[['changed']]}},{sourceReceiptSha:hash('other')},
  {expiresAt:3000},{evidence:{ledger:{confirmed:false}}},{fenceReceiptSha:hash('wrong')}]) {
  const a=expiredRecoveryFixture734(()=>{},{patch});
  assert.throws(()=>a.run(),/SEED_REBIND|DEPENDENCY/);
  assert.ok(a.props.has(a.ak));assert.equal(JSON.parse(a.props.get(a.k)).sha,a.old.sha);
 }
 const wrongFence=expiredRecoveryFixture734(()=>{},{oldFenceReceiptSha:hash('wrong old control fence')});
 let observed=0;
 assert.throws(()=>wrongFence.run(()=>{observed++;return wrongFence.evidence;}),/SEED_REBIND/);
 assert.equal(observed,0);assert.ok(wrongFence.props.has(wrongFence.ak));
 assert.equal(JSON.parse(wrongFence.props.get(wrongFence.k)).sha,wrongFence.old.sha);
 const b=expiredRecoveryFixture734(()=>{},{omit:true});
 assert.throws(()=>b.run(),/SEED_REBIND/);
 assert.ok(b.props.has(b.ak));assert.equal(JSON.parse(b.props.get(b.k)).sha,b.old.sha);
 const c=expiredRecoveryFixture734(()=>{},{});
 c.files.get(c.oldSeed.id).text+=' ';
 assert.throws(()=>c.run(),/DIGEST/);
 assert.ok(c.props.has(c.ak));assert.equal(JSON.parse(c.props.get(c.k)).sha,c.old.sha);
});

test('historical recovery audit preserves detached publication permission and requires exact owner pin',()=>{
 const f=reviewedIssueFixture(),out=f.issue(),prior=JSON.parse(f.files.get(f.pointer().id).text);
 const old=f.put('control',{...prior,expiresAt:1000});
 // Historical publication is expired at the new live clock; keep both original objects.
 const pub=JSON.parse(f.files.get(out.publicationRef.id).text);
 const histPub=f.put('publication',{...pub,expiresAt:900});
 const predecessor=f.put('control',{...prior,expiresAt:1000,publicationRef:histPub});
 const live={...prior};delete live.publicationRef;
 f.props.set(f.prefix+'control_ref',JSON.stringify(f.put('control',live)));
 const headSha=hash('current-head'),pin={ownerReviewed:true,scope:'COMMITTED_IMPACT_AUDIT_ONLY',
  predecessorRef:predecessor,headSha,source:f.next.source,publicationSha:histPub.sha,
  sourceReviewSha:pub.sourceReviewRef.sha,dates:['2026-12-11'],expiresAt:1800};
 const io=f.p.operatingIo,key=f.prefix+'pilot734_recovered_impact_ref';
 const audit=(sha=headSha)=>io.withExecutionLease(()=>io.readRecoveredImpactAudit(f.next.source,sha));
 assert.equal(audit(),null);
 f.props.set(key,JSON.stringify(f.put('recovered-impact-audit',pin)));
 const before=JSON.stringify([...f.props]);
 assert.equal(audit().publicationSha,histPub.sha);
 assert.equal(io.withExecutionLease(()=>io.readPublishedImpact(f.next.source,true)),null);
 assert.equal(JSON.stringify([...f.props]),before);
 assert.throws(()=>audit(hash('other-head')),/RECOVERED_IMPACT_PIN/);
 for(const patch of [{ownerReviewed:false},{expiresAt:1000},{publicationSha:old.sha},{dates:['2026-12-10']}]) {
  f.props.set(key,JSON.stringify(f.put('recovered-impact-audit',{...pin,...patch})));
  assert.throws(()=>audit(),/RECOVERED_IMPACT_/);
 }
});

function dividendBindFixture734(patch={}){
 const f=fixture();f.control.mode='CONFIRMED';f.control.routeActive=true;f.control.writesOpen=true;f.setControl();
 const scope='SEIBRO_PER_SHARE_DISTRIBUTION_ONLY',key=f.prefix+'dividend_history_ref';
 const source={manifestSha:hash('current source'),sourceGeneration:5};
 const priorRows=[['458730','KR7458730009','fixture','2026-10-30','2026-11-03',220,'2026-11-03 09:30:00','SEIBRO']];
 const proof={ownerReviewed:true,sourceEvidenceVerified:true,scope,capturedAt:900,sourceReceiptSha:hash('prior evidence')};
 const prior=f.put('dividend-history',{...proof,rows:priorRows,rowsSha:hash(ctx._confirmedInputCanonical_(priorRows))});
 f.props.set(key,JSON.stringify(prior));
 const rows=patch.rows||priorRows.concat([['458730','KR7458730009','fixture','2026-11-30','2026-12-03',230,'2026-12-03 09:30:00','SEIBRO']]);
 const rowsSha=hash(ctx._confirmedInputCanonical_(rows));
 const review=f.put('dividend-refresh-review',{ownerReviewed:true,sourceEvidenceVerified:true,scope:'SEIBRO_APPEND_ONLY',
  previousRef:prior,source,registeredMasterSha:hash('master'),collectionEvidenceSha:hash('raw proofs'),
  rowsSha,capturedAt:950,expiresAt:1800,...patch.review});
 const next=f.put('dividend-history',{...proof,rows,rowsSha,capturedAt:950,sourceReceiptSha:review.sha,...patch.next});
 const authority={inspect:()=>({source,pending:false,head:{generation:13}})};
 const run=(env=f.env,a=authority)=>ctx._ownerBindReviewedDividendHistory734_(env,a,prior,next,review);
 return {...f,prior,priorRows,next,review,key,run,authority};
}
test('reviewed dividend append changes only its independent pointer and keeps old immutable history',()=>{
 const f=dividendBindFixture734(),before=new Map(f.props),size=f.files.size;
 const out=f.run();
 assert.equal(out.outcome,'DIVIDEND_HISTORY_BOUND');assert.equal(out.addedCount,1);assert.equal(out.rowCount,2);
 assert.equal(out.actualCashAvailable,false);assert.equal(f.files.size,size);
 assert.equal(JSON.parse(f.props.get(f.key)).sha,f.next.sha);
 for(const [k,v] of before)if(k!==f.key)assert.equal(f.props.get(k),v);
 assert.ok(f.files.has(f.prior.id));assert.throws(()=>f.run(),/POINTER/);
});
test('dividend bind rejects changed old rows, no additions, duplicate events and unreviewed proof',()=>{
 const orig=dividendBindFixture734().priorRows;
 for(const patch of [{rows:orig},{rows:[orig[0].map((v,i)=>i===5?221:v),orig[0]]},
  {rows:orig.concat(orig)},{review:{ownerReviewed:false}},{review:{expiresAt:1000}},
  {review:{source:{manifestSha:hash('wrong'),sourceGeneration:5}}},{next:{sourceReceiptSha:hash('wrong')}}]){
  const f=dividendBindFixture734(patch);
  assert.throws(()=>f.run(),/REVIEW_OR_APPEND|DIVIDEND_DUPLICATE/);
  assert.equal(JSON.parse(f.props.get(f.key)).sha,f.prior.sha);
 }
});
test('dividend bind detects source drift and uncertain post-write readback without rollback',()=>{
 const f=dividendBindFixture734();let n=0;
 assert.throws(()=>f.run(f.env,{inspect:()=>({...f.authority.inspect(),head:{generation:++n}})}),/DRIFT/);
 assert.equal(JSON.parse(f.props.get(f.key)).sha,f.prior.sha);
 const g=dividendBindFixture734();let writes=0,committed=false;
 const env={...g.env,set(k,v){g.env.set(k,v);if(k===g.key){writes++;committed=true;}},
  readAppData(r){if(committed&&r.id===g.next.id)throw Error('provider error');return g.env.readAppData(r);}};
 assert.throws(()=>g.run(env),/COMMIT_UNCERTAIN_READ_ONLY_RECONCILIATION/);
 assert.equal(writes,1);assert.equal(JSON.parse(g.props.get(g.key)).sha,g.next.sha);
});

test('monthly source, reviewed append and independent backup restore remain linked without walking old approvals',()=>{
 const f=fixture(),canon=ctx._confirmedInputCanonical_, key=f.prefix+'dividend_history_ref';
 f.control.mode='CONFIRMED';f.control.routeActive=true;f.control.writesOpen=true;f.setControl();
 const source={manifestSha:hash('confirmed test source'),sourceGeneration:5},masterSha=hash('synthetic master');
 const row=['458730','KR7458730009','fixture','2026-10-30','2026-11-03',220,'2026-11-03 09:30:00','SEIBRO'],
  rows=[row,['458730','KR7458730009','fixture','2026-11-30','2026-12-03',230,'2026-12-03 09:30:00','SEIBRO']],
  rowsSha=hash(canon(rows)),previousRowsSha=hash(canon([row]));
 const proof={ownerReviewed:true,sourceEvidenceVerified:true,scope:'SEIBRO_PER_SHARE_DISTRIBUTION_ONLY'};
 const oldReview=f.put('dividend-refresh-review',{fixtureOlderOnly:true});
 const prior=f.put('dividend-history',{...proof,rows:[row],rowsSha:previousRowsSha,capturedAt:900,
  sourceReceiptSha:oldReview.sha,appendReviewRef:oldReview});
 f.props.set(key,JSON.stringify(prior));
 const policy=f.put('dividend-monthly-policy',{scope:'SEIBRO_MONTHLY_READ_ONLY',ownerReviewed:true,sourceEvidenceVerified:true,
  registeredMasterSha:masterSha,readOnly:true});
 const execution=f.put('dividend-monthly-execution',{scope:'SEIBRO_MONTHLY_SOURCE_ONLY',ownerReviewed:true,sourceRetentionApproved:true,
  legacyEtfExcluded:true,legacyEtfExclusionEvidenceSha:hash('legacy exclusion'),policyRef:policy});
 const bytes=Buffer.from('synthetic retained response'),rawSha=hash(bytes),candidateRowsSha=hash('parsed month'),
  identity={code:'458730',isin:'KR7458730009'},from='2026-11-01',to='2026-12-05';
 const collection=f.put('dividend-monthly-source',{scope:'SEIBRO_MONTHLY_SOURCE_ONLY',dividendProvenanceVersion:1,
  executionBindingRef:execution,policyRef:policy,executionBindingSha:execution.sha,policySha:policy.sha,source,previousHistoryRef:prior,
  previousRowsSha,registeredMasterSha:masterSha,status:'PREPARED_NOT_STORED',capturedAt:950,targetCount:1,addedCount:1,
  candidateRowsSha:rowsSha,results:[{...identity,from,to,rawSha,candidateRowsSha}],
  sources:[{identity,from,to,rawSha,rowsSha:candidateRowsSha,responseBytes:bytes.length,base64:bytes.toString('base64')}]});
 const reviewValue={ownerReviewed:true,sourceEvidenceVerified:true,scope:'SEIBRO_APPEND_ONLY',previousRef:prior,source,
  registeredMasterSha:masterSha,collectionEvidenceSha:collection.sha,monthlySourceRef:collection,rowsSha,capturedAt:950,expiresAt:1800};
 const review=f.put('dividend-refresh-review',reviewValue);
 const history=r=>f.put('dividend-history',{...proof,rows,rowsSha,capturedAt:950,sourceReceiptSha:r.sha,appendReviewRef:r});
 const next=history(review),pin=f.prefix+'backup_standalone_'+collection.sha,
  authority={inspect:()=>({source,pending:false,head:{generation:13}})};
 const bind=(r,h)=>ctx._ownerBindReviewedDividendHistory734_(f.env,authority,prior,h,r);
 assert.throws(()=>bind(review,next),/MONTHLY_EVIDENCE_UNPINNED/);
 f.props.set(pin,JSON.stringify(collection));
 const casual={...reviewValue};delete casual.monthlySourceRef;
 const withoutProvenance=f.put('dividend-refresh-review',casual);
 const shaOnly=f.put('dividend-history',{...proof,rows,rowsSha,capturedAt:950,sourceReceiptSha:withoutProvenance.sha});
 assert.throws(()=>bind(withoutProvenance,shaOnly),/MONTHLY_REFERENCES/);
 const mismatch=f.put('dividend-refresh-review',{...reviewValue,registeredMasterSha:hash('wrong master')});
 assert.throws(()=>bind(mismatch,history(mismatch)),/DIVIDEND_APPEND/);
 assert.equal(JSON.parse(f.props.get(key)).sha,prior.sha);
 assert.equal(bind(review,next).outcome,'DIVIDEND_HISTORY_BOUND');
 const active=JSON.parse(f.props.get(key)),outside=new Map();
 const liveRead=r=>{if(r.sha===oldReview.sha)throw Error('historical approval should not be read');return f.files.get(r.id);};
 const io={roots:[active],hash,hashBase64:b=>hash(Buffer.from(b,'base64')),read:liveRead,resolveMarketReceipt:()=>null,assertStable(){}};
 const store={create(name,text){const known=outside.get(name);if(known){assert.equal(known.text,text);return known.ref;}
  const ref={id:'outside-'+hash(name).slice(0,20),name};outside.set(name,{ref,text});return ref;},
  read:r=>{const file=outside.get(r.name);return file&&{name:r.name,text:file.text};}};
 const archiveSha=hash('financial fixture'),save=()=>ctx._saveConfirmedPortableEvidence734_(f.cfg,archiveSha,{source},store,io);
 assert.throws(()=>ctx._confirmedPortableEvidencePlan734_(f.cfg,[history(mismatch)],io),/DIVIDEND_APPEND/);
 const saved=save();assert.equal(saved.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(saved.objects,6);
 const copies=outside.size;assert.equal(save().manifestSha,saved.manifestSha);assert.equal(outside.size,copies);
 const manifest=JSON.parse([...outside.values()].find(x=>x.ref.name.endsWith(saved.manifestSha+'.json')).text);
 const restore=v=>ctx._openConfirmedPortableEvidence734_(f.cfg,v,store,{...io,read(){throw Error('live read forbidden');}});
 assert.deepEqual(Array.from(restore(manifest).objects,x=>x.ref.sha).sort(),[next,review,collection,prior,policy,execution].map(x=>x.sha).sort());
 for(const remove of [review,collection,policy,prior]){
  const v=JSON.parse(JSON.stringify(manifest));delete v.payload.approvalGraphVersion;
  v.payload.refs=v.payload.refs.filter(x=>x.original.sha!==remove.sha);
  v.sha=hash(canon(v.payload));assert.throws(()=>restore(v),/CONFIRMED_EVIDENCE/);
 }
 const counterfeit=JSON.parse(JSON.stringify(manifest));
 counterfeit.payload.refs.find(x=>x.original.sha===next.sha).previousDividendSnapshot=true;
 counterfeit.sha=hash(canon(counterfeit.payload));assert.throws(()=>restore(counterfeit),/CONFIRMED_EVIDENCE_RESTORE/);
});

test('historical approval is private, exact, write-fenced, expires, and consumed only once',()=>{
 const f=fixture(),p=f.p.ownerIo,plan={scope:'OWNER_REVIEWED_HISTORICAL_SNAPSHOT_ONLY',dates:['2026-12-10'],checkpoint:['fixture']},
  digest=hash(ctx._confirmedInputCanonical_(plan)),key=f.prefix+'approval_'+f.id;
 const make=purpose=>f.props.set(key,JSON.stringify({approved:true,epoch:f.cfg.epoch,packageSha:f.cfg.packageSha,bindingSha:digest,purpose,expiresAt:1900}));
 const verify=(v=plan,d=digest)=>p.withVerifiedReadFence(()=>p.verifyHistoricalCorrectionApproval(f.id,v,d));
 make('HISTORICAL_SNAPSHOT_ONLY');
 assert.throws(()=>verify(),/CORRECTION_APPROVAL/);assert.ok(f.props.has(key));
 f.control.mode='CONFIRMED';f.control.routeActive=true;f.control.writesOpen=true;f.setControl();
 assert.throws(()=>p.verifyHistoricalCorrectionApproval(f.id,plan,digest),/LEASE/);
 assert.throws(()=>verify({...plan,dates:['2026-12-11']}),/CORRECTION_APPROVAL/);
 make('INITIAL_CONFIRMED_SEED');assert.throws(()=>verify(),/CORRECTION_APPROVAL/);assert.ok(f.props.has(key));
 make('HISTORICAL_SNAPSHOT_ONLY');assert.equal(verify(),true);assert.equal(f.props.has(key),false);
 assert.throws(()=>verify(),/MISSING_RECORD/);
 make('HISTORICAL_SNAPSHOT_ONLY');f.expire();assert.throws(()=>verify(),/CONTROL/);assert.ok(f.props.has(key));
});

test('backup inventory retains superseded same-job receipts and standalone source receipts',()=>{
 const prefix='confirmed_install_fixture_',jobSha=hash('job'),oldSha=hash('old'),newSha=hash('new'),fxSha=hash('fx');
 const old={sha:oldSha},next={sha:newSha},fx={sha:fxSha};
 const all={
  [prefix+'market_source_'+jobSha]:JSON.stringify(next),
  [prefix+'backup_market_receipt_'+oldSha]:JSON.stringify({jobSha,ref:old}),
  [prefix+'backup_standalone_'+fxSha]:JSON.stringify(fx),
  [prefix+'unrelated']:'not json'
 };
 const got=JSON.parse(JSON.stringify(ctx._confirmedBackupCollectionPointers734_(all,prefix)));
 assert.deepEqual(got,[{jobSha,ref:next},{jobSha:fxSha,ref:fx},{jobSha,ref:old}]);
 all[prefix+'backup_market_receipt_'+oldSha]=JSON.stringify({jobSha,ref:next});
 assert.throws(()=>ctx._confirmedBackupCollectionPointers734_(all,prefix),/EVIDENCE_COLLECTION_POINTER/);
});

test('backup resolves exact superseded receipt from captured pins before expensive discovery',()=>{
 const job=hash('job'),other=hash('other'),oldSha=hash('old'),newSha=hash('new'),missingSha=hash('missing');
 const ref=(sha,id)=>({sha,id,name:'portfolio-owner-fixture-epoch-market-source-result-'+sha+'.json'});
 const old=ref(oldSha,'old-file-identifier'),next=ref(newSha,'new-file-identifier'),found=ref(missingSha,'found-file-identifier');
 let currentReads=0,searches=[];
 const readCurrent=j=>{currentReads++;return j===job?next:null;};
 const find=s=>{searches.push(s);return s===missingSha?found:null;};
 const pending=[{jobSha:job,ref:next},{jobSha:job,ref:old},{jobSha:job,ref:old}];
 const resolve=ctx._confirmedBackupMarketReceiptResolver734_(pending,readCurrent,find);
 assert.equal(resolve(job,newSha),next);
 assert.equal(resolve(job,oldSha),old);
 assert.equal(resolve(job,oldSha),old);
 assert.deepEqual(searches,[]);
 assert.equal(resolve(other,oldSha),null);
 assert.equal(resolve(job,missingSha),found);
 assert.deepEqual(searches,[oldSha,missingSha]);
 assert.equal(currentReads,5);
 const conflicting=ctx._confirmedBackupMarketReceiptResolver734_([...pending,
  {jobSha:job,ref:ref(oldSha,'different-file-identifier')}],readCurrent,find);
 assert.throws(()=>conflicting(job,oldSha),/EVIDENCE_COLLECTION_POINTER/);
 assert.deepEqual(searches,[oldSha,missingSha]);
});

test('source-first signal requires the real evening clock and verified operating control',()=>{
 const c=vm.createContext({});
 const name='runDailyPortfolioClose1900',other='runPendingTradeSnapshotRebuild',nav='runPortfolioMorningKrxBackfill0845',fx='runPortfolioCloseBackfill2210';
 vm.runInContext(['confirmed-input-manifest','trigger-binding','confirmed-operating-entry'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n')+
  '\nconst CONFIRMED_PORTFOLIO_HANDLER_ROLE_={runDailyPortfolioClose1900:"CALCULATE_TARGET",runPendingTradeSnapshotRebuild:"CALCULATE_IMPACT_DATE",runPortfolioMorningKrxBackfill0845:"CALCULATE_PENDING_KRX_DATE",runPortfolioCloseBackfill2210:"CALCULATE_PENDING_KRX_DATE"};',c);
 let reads=0,writes=0,open=true;
 const cfg={epoch:'epoch',release:hash('release'),identity:'fixture',triggers:{[name]:{uid:'123',eventType:'CLOCK'},[other]:{uid:'456',eventType:'CLOCK'},[nav]:{uid:'789',eventType:'CLOCK'},[fx]:{uid:'012',eventType:'CLOCK'}}};
 const runtime={readForDevice:()=>{reads++;throw Error('READ_NOT_EXPECTED');},runForDevice(){writes++;},runForHandler(){writes++;}};
 const io={withExecutionLease:fn=>fn(),readControl:()=>({mode:'CONFIRMED',epoch:cfg.epoch,release:cfg.release,writesOpen:open,legacyWriteDisabled:true,activeLegacyWriters:0}),
  readOwnerCredential:()=> 'fixture',listOwnerTriggers:()=>[{uid:'123',handler:name,eventType:'CLOCK',source:''},{uid:'456',handler:other,eventType:'CLOCK',source:''},{uid:'789',handler:nav,eventType:'CLOCK',source:''},{uid:'012',handler:fx,eventType:'CLOCK',source:''}],
  now:()=>1000,hash,runNonce:()=> 'nonce',handleObservation(){},resolveTarget(){throw Error('NO_TARGET');}};
 const entry=c._makeConfirmedOperatingEntry_(runtime,cfg,io),budget={preferCloseSource:true,mayStart:()=>true};
 assert.equal(entry.handleTrigger(name,{triggerUid:'123'},budget).outcome,'SCHEDULED_SOURCE_FIRST');
 assert.equal(reads,0);assert.equal(writes,0);
 assert.throws(()=>entry.handleTrigger(name,{triggerUid:'456'},budget),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
 open=false;assert.throws(()=>entry.handleTrigger(name,{triggerUid:'123'},budget),/SAVES_PAUSED/);open=true;
 assert.throws(()=>entry.handleTrigger(other,{triggerUid:'456'},budget),/READ_NOT_EXPECTED/);
 assert.equal(reads,1);assert.equal(writes,0);
 const recoveryBudget={preferDependency:'JOINT_RECOVERY',mayStart:()=>true};
 assert.equal(entry.handleTrigger(other,{triggerUid:'456'},recoveryBudget).outcome,'SCHEDULED_DEPENDENCY_FIRST');
 for(const [route,uid,priority] of [[nav,'789','NAV'],[fx,'012','FX']]){
  const b={preferDependency:priority,mayStart:()=>true};
  assert.equal(entry.handleTrigger(route,{triggerUid:uid},b).dependency,priority);
  assert.throws(()=>entry.handleTrigger(route,{triggerUid:'456'},b),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
 }
 assert.equal(reads,1);assert.equal(writes,0);
 assert.throws(()=>entry.handleTrigger(other,{triggerUid:'123'},recoveryBudget),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
 open=false;assert.throws(()=>entry.handleTrigger(other,{triggerUid:'456'},recoveryBudget),/SAVES_PAUSED/);open=true;
 assert.throws(()=>entry.handleTrigger(name,{triggerUid:'123'},recoveryBudget),/READ_NOT_EXPECTED/);
 assert.equal(reads,2);assert.equal(writes,0);
});

test('hourly no reviewed evaluation target is an honest wait; malformed readiness still fails',()=>{
 const c=vm.createContext({});const hour='runPendingTradeSnapshotRebuild',close='runDailyPortfolioClose1900';
 vm.runInContext(['confirmed-input-manifest','trigger-binding','confirmed-operating-entry'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n')+
  '\nconst CONFIRMED_PORTFOLIO_HANDLER_ROLE_={runPendingTradeSnapshotRebuild:"CALCULATE_IMPACT_DATE",runDailyPortfolioClose1900:"CALCULATE_TARGET"};',c);
 const source={sourceGeneration:13,manifestSha:hash('source')},checkpoint=['epoch',1,hash('rows'),13,source.manifestSha];
 let error='CONFIRMED_PORT_READINESS_NO_TARGET',writes=0;
 const runtime={readForDevice:()=>({currentInput:source,checkpoint}),readMutationImpact:()=>({source,checkpoint,nextDate:null}),runForDevice(){writes++;throw Error('UNEXPECTED_DEVICE_WRITE');},runForHandler(){writes++;}};
 const cfg={epoch:'epoch',release:hash('release'),identity:'fixture',triggers:{[hour]:{uid:'123',eventType:'CLOCK'},[close]:{uid:'456',eventType:'CLOCK'}}};
 const io={withExecutionLease:fn=>fn(),readControl:()=>({mode:'CONFIRMED',epoch:cfg.epoch,release:cfg.release,writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0}),
  readOwnerCredential:()=> 'fixture',listOwnerTriggers:()=>[{uid:'123',handler:hour,eventType:'CLOCK',source:''},{uid:'456',handler:close,eventType:'CLOCK',source:''}],
  now:()=>1000,hash,runNonce:()=> 'nonce',handleObservation(){},resolveTarget(){throw Error(error);}};
 const entry=c._makeConfirmedOperatingEntry_(runtime,cfg,io);
 const result=entry.handleTrigger(hour,{triggerUid:'123'});
 assert.equal(result.outcome,'SCHEDULED_NO_REVIEWED_EVALUATION_TARGET');assert.equal(result.calculationExecuted,false);assert.equal(writes,0);
 assert.throws(()=>entry.handleTrigger(close,{triggerUid:'456'}),/READINESS_NO_TARGET/);
 error='CONFIRMED_PORT_READINESS';assert.throws(()=>entry.handleTrigger(hour,{triggerUid:'123'}),/READINESS/);
 assert.equal(writes,0);
});

// The actual GAS private Drive adapter, not a mocked backup.read contract.
// No external connection. Version sequence represents metadata observations
// around exact media reads; a POST result can independently be uncertain.
function versionDriftDriveFixture734(opts={}){
 const folder='fixture_backup_folder_123456789',id='fixture_backup_object_123456789',text=opts.text??JSON.stringify({value:'exact source RAW'});
 const name=opts.name??'portfolio-evidence-object-fixture-epoch-'+hash(text)+'.json';
 let time=1000,exists=opts.exists!==false,creates=0,media=0,metas=0,folders=0,lists=0;
 const versions=opts.versions??['1','2','2','2'];
 const context=vm.createContext({
  Date:class extends Date{static now(){return time}},
  PropertiesService:{getScriptProperties:()=>({})},
  ScriptApp:{getOAuthToken:()=> 'mock'},
  Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'UTF8'},
   computeDigest:(_alg,s)=>[...createHash('sha256').update(s).digest()],getUuid:()=> 'fixture-uuid'},
  UrlFetchApp:{fetch(url,opt){
   time+=10;
   const path=url.replace('https://www.googleapis.com','');
   let value;
   if(path.startsWith('/drive/v3/files/'+folder+'?fields=')){
    folders++;value={id:folder,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:opts.folderDrift===true&&metas>=2,trashed:false,spaces:['drive']};
   }else if(path.startsWith('/drive/v3/files/'+id+'?fields=')){
    metas++;value={id,name:opts.identityDrift===true&&metas===3?'different-file':name,ownedByMe:true,
     shared:opts.fileSharedDrift===true&&metas===3,trashed:false,parents:[folder],spaces:['drive'],version:versions[Math.min(metas-1,versions.length-1)]};
   }else if(path==='/drive/v3/files/'+id+'?alt=media'){
    media++;return {getResponseCode:()=>200,getContentText:()=>opts.media?.[media-1]??text};
   }else if(path.startsWith('/drive/v3/files?')){
    lists++;value={files:exists?[{id,name}]:[]};
   }else if(path.startsWith('/upload/drive/v3/files?')){
    assert.equal(opt.method,'post');creates++;exists=true;
    if(opts.uncertainCreate)throw Error('SYNTHETIC_CREATE_UNCERTAIN');
    value={id,name};
   }else throw Error('UNEXPECTED_PROVIDER_PATH');
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(value)};
  }}
 });
 vm.runInContext(['confirmed-input-manifest','confirmed-installed-owner-ports'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),context);
 const store=context._confirmedInstalledOwnerGasEnv734_().openExternalBackup({folderId:folder});
 const attempts=[],events=[];let guardCalls=0;
 const control={begin(elapsed){attempts.push(elapsed);return opts.permission??'ALLOW';},
  canContinue(){guardCalls++;return opts.guardAt===undefined||guardCalls<opts.guardAt;},
  record(status,elapsed){events.push({status,elapsed});}};
 return {store,text,name,id,control,attempts,events,stats:()=>({creates,media,metas,folders,lists,guardCalls})};
}
test('versionDrift734 old versioned read reproduces ROOT_COPY hold; bounded recheck accepts only stable exact external version',()=>{
 const before=versionDriftDriveFixture734();
 assert.throws(()=>before.store.createVersionedEvidence(before.name,before.text),/CONFIRMED_BACKUP_VERSION_DRIFT/);
 assert.equal(before.stats().media,1);assert.equal(before.stats().creates,0);
 const f=versionDriftDriveFixture734(),result=f.store.createVersionedEvidence(f.name,f.text,f.control);
 assert.equal(result.stored.version,'2');assert.equal(result.stored.text,f.text);assert.equal(result.ref.id,f.id);
 assert.equal(f.stats().media,2);assert.equal(f.stats().metas,4);
 assert.equal(f.stats().creates,0);assert.equal(f.stats().lists,1);
 assert.equal(f.attempts.length,1);assert.deepEqual(f.events,[{status:'STABLE',elapsed:40}]);
 const unchanged=versionDriftDriveFixture734({versions:['1','1']});
 assert.equal(unchanged.store.createVersionedEvidence(unchanged.name,unchanged.text,unchanged.control).stored.version,'1');
 assert.equal(unchanged.stats().media,1);assert.equal(unchanged.attempts.length,0);
 console.log('RAW_VERSION_DRIFT734',JSON.stringify({old:before.stats(),stable:f.stats(),unchanged:unchanged.stats()}));
});
test('versionDrift734 acknowledged creation is not repeated; uncertain creation is never retried',()=>{
 const f=versionDriftDriveFixture734({exists:false});
 assert.equal(f.store.createVersionedEvidence(f.name,f.text,f.control).stored.version,'2');
 assert.equal(f.stats().creates,1);assert.equal(f.stats().media,2);
 const uncertain=versionDriftDriveFixture734({exists:false,uncertainCreate:true});
 assert.throws(()=>uncertain.store.createVersionedEvidence(uncertain.name,uncertain.text,uncertain.control),/SYNTHETIC_CREATE_UNCERTAIN/);
 assert.equal(uncertain.stats().creates,1);assert.equal(uncertain.stats().media,0);assert.equal(uncertain.attempts.length,0);
});
test('versionDrift734 unstable or invalid version, changed bytes, file and folder identity are never accepted',()=>{
 for(const [opts,code,count] of [
  [{versions:['1','2','2','3']},'CONFIRMED_BACKUP_VERSION_DRIFT',2],
  [{versions:['1','bad']},'CONFIRMED_BACKUP_VERSION_DRIFT',1],
  [{media:['changed-first']},'CONFIRMED_BACKUP_CONFLICT',1],
  [{media:[undefined,'changed-second']},'CONFIRMED_BACKUP_CONFLICT',2],
  [{identityDrift:true},'CONFIRMED_BACKUP_FILE_UNVERIFIED',1],
  [{fileSharedDrift:true},'CONFIRMED_BACKUP_FILE_UNVERIFIED',1],
  [{folderDrift:true},'CONFIRMED_BACKUP_FOLDER_UNVERIFIED',1]
 ]){
  const f=versionDriftDriveFixture734(opts);
  assert.throws(()=>f.store.createVersionedEvidence(f.name,f.text,f.control),new RegExp(code));
  assert.equal(f.stats().media,count,JSON.stringify(opts));assert.equal(f.stats().creates,0);
  assert.ok(f.attempts.length<=1);
 }
 const bad=versionDriftDriveFixture734({name:'portfolio-evidence-object-fixture-epoch-'+hash('different')+'.json'});
 assert.throws(()=>bad.store.createVersionedEvidence(bad.name,bad.text,bad.control),/CONFIRMED_BACKUP_EVIDENCE_HASH/);
 assert.equal(bad.stats().media,0);
 // The exported read helper cannot be tricked into using a byte string
 // which does not bind the named immutable SHA.
 assert.throws(()=>bad.store.read({id:bad.id,name:bad.name},true,bad.text,bad.control),/CONFIRMED_BACKUP_EVIDENCE_HASH/);
 assert.equal(bad.stats().media,1);assert.equal(bad.attempts.length,0);
});
test('versionDrift734 insufficient time and global retry limit defer before another media read',()=>{
 for(const mode of ['BUDGET','LIMIT']){
  const f=versionDriftDriveFixture734({permission:mode});
  assert.throws(()=>f.store.createVersionedEvidence(f.name,f.text,f.control),e=>e.message==='CONFIRMED_BACKUP_VERSION_DRIFT_DEFERRED'&&e.confirmedVersionReadDisposition734===mode);
  assert.equal(f.stats().media,1);assert.equal(f.stats().creates,0);
 }
 const f=versionDriftDriveFixture734({guardAt:3});
 assert.throws(()=>f.store.createVersionedEvidence(f.name,f.text,f.control),e=>e.message==='CONFIRMED_BACKUP_VERSION_DRIFT_DEFERRED'&&e.confirmedVersionReadDisposition734==='BUDGET');
 assert.equal(f.stats().media,1);assert.equal(f.stats().creates,0);assert.equal(f.attempts.length,1);
});
test('versionDrift734 exact canonical manifest envelope uses same ID and stable version without bypassing hash',()=>{
 const payload={schema:'portfolio-evidence-manifest-v1',epoch:'fixture-epoch',refs:[]},sha=hash(ctx._confirmedInputCanonical_(payload)),
  text=JSON.stringify({payload,sha}),name='portfolio-evidence-manifest-fixture-epoch-'+sha+'.json';
 const f=versionDriftDriveFixture734({name,text});
 const result=f.store.createVersionedEvidence(name,text,f.control);
 assert.equal(result.stored.version,'2');assert.equal(result.stored.text,text);assert.equal(f.stats().media,2);
 const wrong=versionDriftDriveFixture734({name,text:JSON.stringify({payload:{...payload,refs:['changed']},sha})});
 assert.throws(()=>wrong.store.createVersionedEvidence(name,wrong.text,wrong.control),/CONFIRMED_BACKUP_EVIDENCE_HASH/);
 assert.equal(wrong.stats().media,0);
});

test('scheduled lock retry observes remaining budget and never starts or repeats a timed-out body',()=>{
 let attempts=0,ran=0,released=0,available=145000;
 const lock={tryLock(ms){assert.equal(ms,30000);attempts++;available-=ms;return false;},releaseLock(){released++;}};
 assert.throws(()=>ctx._withConfirmedScheduledUserLock734_(lock,()=>ran++,{mayStart:ms=>available>=ms}),/CONFIRMED_SCHEDULE_LOCK_BUDGET_DEFERRED/);
 assert.deepEqual([attempts,ran,released],[1,0,0]);
 available=250000;const ok={tryLock(ms){attempts++;available-=ms;return true;},releaseLock(){released++;}};
 assert.throws(()=>ctx._withConfirmedScheduledUserLock734_(ok,()=>{ran++;throw Error('WRITE_UNCERTAIN')},{mayStart:ms=>available>=ms}),/WRITE_UNCERTAIN/);
 assert.deepEqual([attempts,ran,released],[2,1,1]);
});
test('private backup clock window is owner-fenced, compare-owned, expiring, and optional admission only',()=>{
 const f=fixture();let now=Date.parse('2026-12-29T23:00:00+09:00');
 const handler='runConfirmedPortableBackup2230',uid='fixture_backup_clock',r1=hash('run1'),r2=hash('run2');
 f.cfg.triggers[handler]={uid,eventType:'CLOCK'};f.props.set('confirmed_install_config_v1',JSON.stringify(f.cfg));
 const p=ctx._makeConfirmedInstalledOwnerPorts_({...f.env,now:()=>now}),io=p.ownerIo,op=p.operatingIo;
 const binding=runId=>({handler,triggerKind:'CLOCK',triggerUid:uid,identity:f.cfg.identity,runId});
 const key=f.prefix+'backup_clock_window_v1';
 assert.equal(op.scheduledBackupHoldReason(),null);
 assert.throws(()=>io.beginScheduledBackupWindow(binding(r1),now),/LEASE/);
 assert.throws(()=>io.withVerifiedReadFence(()=>io.beginScheduledBackupWindow({...binding(r1),triggerUid:'forged'},now)),/BACKUP_CLOCK_WINDOW/);
 assert.equal(f.props.has(key),false);
 assert.equal(io.withVerifiedReadFence(()=>io.beginScheduledBackupWindow(binding(r1),now)),r1);
 assert.equal(op.scheduledBackupHoldReason(),'BACKUP_IN_PROGRESS');
 assert.throws(()=>io.withVerifiedReadFence(()=>io.beginScheduledBackupWindow(binding(r2),now)),/BACKUP_CLOCK_BUSY/);
 assert.equal(io.finishScheduledBackupWindow(r2),false);assert.equal(JSON.parse(f.props.get(key)).runId,r1);
 now+=375000;assert.equal(op.scheduledBackupHoldReason(),null);
 assert.equal(io.withVerifiedReadFence(()=>io.beginScheduledBackupWindow(binding(r2),now)),r2);
 assert.equal(io.finishScheduledBackupWindow(r1),false);assert.equal(io.finishScheduledBackupWindow(r2),true);assert.equal(f.props.has(key),false);
 now=Date.parse('2026-12-30T22:09:00+09:00');assert.equal(op.scheduledBackupHoldReason(),'BACKUP_PRIORITY_WINDOW');
 now=Date.parse('2026-12-30T22:52:00+09:00');assert.equal(op.scheduledBackupHoldReason(),null);
 f.props.set(key,'damaged');assert.equal(op.scheduledBackupHoldReason(),'BACKUP_STATE_UNVERIFIED');
 assert.throws(()=>io.withVerifiedReadFence(()=>io.beginScheduledBackupWindow(binding(r2),now)),/BACKUP_CLOCK_WINDOW/);
 assert.equal(f.props.get(key),'damaged');
});

test('734 absorption scoped readiness uses one catalog, rejects lease, ambiguous, changed or expired control',()=>{
 const binding={handler:'runPortfolioHistoricalBackfill0010',triggerKind:'CLOCK'};
 for(const mode of ['hit','duplicate','drift','expiry','wrongSource']){
  const f=fixture(),io=f.p.operatingIo,source={manifestSha:hash('exact'),sourceGeneration:5};
  const row={source,date:'2026-12-30',route:binding.handler,readinessSha:hash('review'),confirmed:true};
  f.control.readinessRef=f.put('readiness',{ownerReviewed:true,expiresAt:2000,entries:mode==='duplicate'?[row,row]:[row]});
  f.setControl();
  let reads=0,scoped;
  const read=f.env.readAppData;
  f.env.readAppData=ref=>{reads++;return read(ref);};
  io.withExecutionLease(()=>{
   scoped=io.historyCandidate(binding);
   if(mode==='duplicate'){assert.equal(scoped.candidate,null);assert.throws(()=>scoped.confirm(source),/READINESS/);return;}
   if(mode==='drift')f.setControl();
   if(mode==='expiry')f.expire();
   if(mode==='hit'){
    assert.equal(scoped.confirm(source).date,row.date);assert.equal(reads,4);
    assert.equal(io.resolveTarget(binding,null,source).date,row.date);assert.equal(reads,8);
   }else if(mode==='wrongSource')assert.throws(()=>scoped.confirm({...source,sourceGeneration:6}),/NO_TARGET/);
   else assert.throws(()=>scoped.confirm(source),/MIDNIGHT_CONTROL_DRIFT/);
  });
  if(scoped)assert.throws(()=>scoped.confirm(source),/LEASE/);
 }
});

vm.runInContext(['confirmed-regular-operations','confirmed-c-process734-c15'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
test('C15 real owner publication produces readiness for all six logical routes and preserves exact schedule binding',()=>{
 const f=reviewedIssueFixture(),date='2026-12-11',handlers=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010'].sort();
 f.cfg.triggers={runConfirmedC15Dispatcher734:{uid:'new',eventType:'CLOCK',source:''},runConfirmedPortableBackup2230:{uid:'oldbackup',eventType:'CLOCK',source:''}};
 f.props.set('confirmed_install_config_v1',JSON.stringify(f.cfg));
 const lanes=JSON.parse(JSON.stringify(vm.runInContext('CONFIRMED_REGULAR_SCHEDULES_.map(t=>t.handler)',ctx)));
 const binding={targetSha:hash('target'),c15ApprovalSha:hash('approval'),logicalLanes:lanes};
 Object.assign(f.control,{c15TargetSha:binding.targetSha,c15ApprovalSha:binding.c15ApprovalSha,c15RegistrySha:hash('registry'),c15ExpiresAt:1950});
 const old=JSON.parse(f.files.get(f.control.readinessRef.id).text);
 f.control.readinessRef=f.put('readiness',{...old,...binding});f.setControl();
 const rows=[[date,'005930','fixture',1,100,100,101,101,1,1,'KRX','']];
 f.review.targets=f.review.targets.concat(handlers.map(route=>({route,date,source:f.next.source,confirmed:true,reviewSha:hash(route)})));
 const proof={ownerReviewed:true,sourceEvidenceVerified:true,scope:'EXACT_SOURCE_DATE_REGULAR_ROUTE_LEASE_REBIND',
  expiresAt:1500,source:f.next.source,date,routes:handlers,rowsSha:hash(ctx._confirmedInputCanonical_(rows)),
  sourceEvidenceSha:hash(ctx._confirmedInputCanonical_(f.review.evidence)),collectionEvidenceSha:hash('independent collection receipt')};
 f.review.operatingReadinessRef=f.put('operating-readiness-review',proof);
 const out=ctx._ownerIssueReviewedPublication1680_(f.env,f.authority,f.pointer(),f.ref(),()=>({confirmed:true,rows}));
 assert.equal(out.linked,true);
 const ready=JSON.parse(f.files.get(out.readinessRef.id).text);
 assert.deepEqual(ready.entries.filter(e=>e.operatingReviewRef).map(e=>e.route).sort(),handlers);
 assert.equal(ready.targetSha,binding.targetSha);assert.equal(ready.c15ApprovalSha,binding.c15ApprovalSha);assert.deepEqual(ready.logicalLanes,lanes);
 assert.equal(ctx._ownerCheckCurrentReadiness734_(ready,f.next.source,f.cfg,1950).usableCount,6);
 assert.throws(()=>ctx._confirmedC15ReadinessFields734_(f.cfg,{...ready,c15ApprovalSha:hash('different')},f.control),/C15_READINESS_BINDING/);
 assert.throws(()=>ctx._confirmedC15LogicalRegularRoutes734_({...f.cfg,triggers:{...f.cfg.triggers,foreign:{uid:'x'}}}),/C15_REGULAR_ROUTE_REGISTRY/);
 const batch={outcome:'PREPARED_NOT_LINKED',prepared:{nextSource:f.next.source,reviewSha:hash('review'),impacts:[{date,rowsSha:hash('rows')}]}};
 const targets=JSON.parse(JSON.stringify(ctx._rollingPublicationTargets734_(f.cfg,batch)));
 assert.deepEqual(targets.filter(t=>t.route!=='DEVICE').map(t=>t.route).sort(),handlers);
 assert(!targets.some(t=>t.route==='runConfirmedC15Dispatcher734'));
});

function canonicalOwnerContext734(){
 const g=vm.createContext({});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-owner-publication-link','confirmed-owner-staged-readiness','confirmed-owner-kmb-collector','confirmed-owner-fx-publication734','confirmed-owner-release-rebind734','confirmed-portable-backup','confirmed-c46-common-lineage734'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),g);
 return g;
}
test('common owner capture deduplicates active and staged plan references without excluding a different actual plan',()=>{
 const g=canonicalOwnerContext734(),f=fixture(g),active=f.put('market-source-plan',{}),next=f.put('market-source-plan',{candidate:true});
 assert.equal(f.p.ownerIo.evidenceRegistryVersion,'COMMON_REFERENCE_CALENDAR_V1');
 for(const [k,r] of Object.entries({market_source_plan_ref:active,rolling_domestic_staged_plan_ref:active}))f.props.set(f.prefix+k,JSON.stringify(r));
 const before=JSON.stringify([...f.props]),count=f.files.size;
 const read=()=>f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.readBackupEvidenceCapture());
 assert.deepEqual(Array.from(read().roots,r=>r.sha),[active.sha]);
 assert.equal(JSON.stringify([...f.props]),before);assert.equal(f.files.size,count);
 f.props.set(f.prefix+'rolling_domestic_staged_plan_ref',JSON.stringify(next));
 assert.deepEqual(Array.from(read().roots,r=>r.sha),[active.sha,next.sha]);
 f.props.set(f.prefix+'rolling_domestic_staged_plan_ref',JSON.stringify({...active,id:next.id}));
 assert.throws(read,/REFERENCE_COLLISION/);
});
test('common owner capture reads each approved calendar target, not hardcoded historical date exceptions',()=>{
 const g=canonicalOwnerContext734(),f=fixture(g),c=g._confirmedInputCanonical_,target='2026-12-29',future='2027-01-04';
 const draft={scope:'JOINT_YEAR_END_CONTINUITY_DRAFT_734',calendarEvidenceSha:hash('legacy calendar'),targets:[{date:target}]};
 const fixed=f.put('joint-year-end-policy-734',{scope:'JOINT_YEAR_END_EXACT_SCHEDULED_734',ownerApproved:true,draft,draftSha:hash(c(draft))});
 const provider=g._jointRollingFxProvider734_(future),calendarEvidenceSha=hash('rolling day'),lanes=['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST',provider];
 const rd={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:future,periodEnd:future,calendarEvidenceSha:hash('rolling calendar'),
  calendarDays:[{date:future,status:'OPEN',evidenceSha:calendarEvidenceSha}],
  targets:[{date:future,window:'ROLLING_SUCCESSOR',closeSessionSha:hash('close'),suppliers:Object.fromEntries(lanes.map(k=>[k,{calendarEvidenceSha,firstObservationDate:future,lastObservationDate:future}]))}]};
 const rolling=f.put('joint-year-end-policy-734',{scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',ownerApproved:true,draft:rd,draftSha:hash(c(rd))});
 const legacyObs=f.put('joint-cash-kmb-observation-734',{date:target}),newObs=f.put('joint-cash-kmb-observation-734',{date:future}),other=f.put('joint-cash-kmb-observation-734',{date:'2026-12-18'});
 f.props.set(f.prefix+'joint_year_end_policy_ref',JSON.stringify(fixed));
 f.props.set(f.prefix+'joint_rolling_policy_refs',JSON.stringify([rolling,rolling]));
 for(const [d,r] of [[target,legacyObs],[future,newObs],['2026-12-18',other]])f.props.set(f.prefix+'joint_auto_kmb_'+d,JSON.stringify({yearEndObservation:true,morningObservationRef:r}));
 const get=f.env.get,queries=[];f.env.get=k=>{if(k.includes('joint_auto_kmb_'))queries.push(k);return get(k);};
 const before=JSON.stringify([...f.props]),count=f.files.size,capture=f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.readBackupEvidenceCapture());
 assert.deepEqual(Array.from(capture.roots,r=>r.sha).sort(),[fixed,rolling,legacyObs,newObs].map(r=>r.sha).sort());
 assert.deepEqual(queries.sort(),[f.prefix+'joint_auto_kmb_'+target,f.prefix+'joint_auto_kmb_'+future].sort());
 assert.equal(JSON.stringify([...f.props]),before);assert.equal(f.files.size,count);assert.ok(f.props.has(f.prefix+'joint_auto_kmb_2026-12-18'));
 const invalid=f.put('joint-year-end-policy-734',{scope:'JOINT_YEAR_END_EXACT_SCHEDULED_734',ownerApproved:true,draft,draftSha:hash('wrong')});
 f.props.set(f.prefix+'joint_year_end_policy_ref',JSON.stringify(invalid));
 assert.throws(()=>f.p.ownerIo.withVerifiedReadFence(()=>f.p.ownerIo.readBackupEvidenceCapture()),/CALENDAR_DRAFT/);
});
