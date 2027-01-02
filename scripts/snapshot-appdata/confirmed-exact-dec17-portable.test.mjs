import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';

const date='2026-12-17', previous='2026-12-16', lane='EXACT_DEC17_ARCHIVE_REPLAY_734';
const epoch='offline-exact-dec17-backup';
const digest=x=>createHash('sha256').update(x).digest('hex');
const cfg={epoch,projectId:'offline-project',cloudAppId:'offline-owner',packageSha:digest('package')};
const source={sourceGeneration:9,manifestSha:digest('current')};
const oldSource={sourceGeneration:8,manifestSha:digest('old')},nextSource={sourceGeneration:10,manifestSha:digest('next')};
const acceptedAt=Date.parse('2026-12-18T18:20:00+09:00');
const fakeRaw=JSON.stringify({list:[{wkdate:date,price:'1793.31'}]}).padEnd(1084);
const sourceSha='759d274072027226cf17dd2a7c945b38b5e11d9f30e16f55de3685136021d283';
const rawSha='80c909f12349e91ccb1494afe05e0251a078e867cddbe7c64c72c2110cf609ec';
const clone=x=>JSON.parse(JSON.stringify(x));

function fixture(edit={}){
 const ctx=vm.createContext({});
 for(const file of ['confirmed-input-manifest','confirmed-portable-backup']){
  vm.runInContext(readFileSync(new URL('./'+file+'.gs.txt',import.meta.url),'utf8'),ctx);
 }
 if(new URL(import.meta.url).searchParams.has('operatingPortable')) {
  const overlay=readFileSync(new URL('./confirmed-portable-backup-operating-dec17.gs.txt',import.meta.url),'utf8');
  assert.doesNotMatch(overlay,/joint-year-end|YEAR_END|yearEndGraph/);
  const bytes=Array.from(overlay.matchAll(/^function (\w+)\([^\n]*\)\{\n[\s\S]*?^\}/gm),x=>x[0]);
  assert.equal(bytes.length,5);
  const fnv=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0');};
  assert.deepEqual(bytes.map(fnv),["76cb091d","f5e1c22b","d7f49e1e","7bfb5b5f","262ebc5a"]);
  vm.runInContext(overlay,ctx);
 }
 const c=ctx._confirmedInputCanonical_, hash=x=>x===fakeRaw?rawSha:digest(x), h=x=>hash(c(x));
 const objects=new Map(), archiveFiles=new Map();
 let ids=0, writes=0;
 function record(kind,fields,forced=null){
  const value={...cfg,kind,...fields},text=JSON.stringify(value),sha=forced??hash(text);
  if(forced)ctx.syntheticExpectedHash={text,sha};
  const name='portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json';
  const ref={id:'offline-immutable-object-'+String(++ids),name,sha};
  objects.set(ref.id,{name,text,ref});
  return ref;
 }
 const ioHash=x=>x===ctx.syntheticExpectedHash?.text?ctx.syntheticExpectedHash.sha:hash(x);
 const policy=record('joint-cash-policy-734',{scope:'EXACT_SCHEDULED_KRX_NAV_KMB_JOINT_734',ownerApproved:true,
  expiresAt:acceptedAt+3e6,pilotRef:record('unattended-policy-734',{})});
 const job={kind:'NAV',code:'F00001',from:date,to:date};
 const marketJobs=[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:date,targetDate:date,runDayStatus:'OPEN',
  session:{date,verified:true},calendarEvidenceSha:hash('decision calendar')},
  ...['F00001','F00002'].map(code=>({...job,code,handler:'runPortfolioMorningKrxBackfill0845',runDate:'2026-12-18',
   runDayStatus:'OPEN',closed:[],calendarEvidenceSha:hash('nav calendar '+code)}))];
 const plan=record('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:acceptedAt+90000,jobs:marketJobs});
 // Use the exact byte-addressed immutable shape, but no actual portfolio records.
 const replace=(r,v)=>{
  const object=objects.get(r.id);
  const text=JSON.stringify({...JSON.parse(object.text),...v});
  r.sha=hash(text);r.name=r.name.replace(/-[a-f\d]{64}\.json$/,'-'+r.sha+'.json');
  objects.set(r.id,{name:r.name,text,ref:r});
 };
 replace(policy,{planSha:plan.sha});
 const failed=record('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',outcome:'PROVIDER_UNAVAILABLE',
  confirmed:false,sourceEvidenceVerified:false,job,jobSha:h(job),planSha:plan.sha,source,
  observedAt:Date.parse('2026-12-18T08:45:00+09:00'),result:{outcome:'PROVIDER_UNAVAILABLE'},...edit.failed});
 const hanwha=record('retained-hanwha-dec17-original-raw-734',{
  scope:'RETAINED_PUBLIC_RAW_ONLY_NO_PUBLICATION_734',provider:'HANWHA_2045_CRPE',classId:'008942',targetDate:date,
  sourceUrl:'https://www.hanwhafund.co.kr/api/fund/dailyPrice',raw:fakeRaw,rawSha,
  publicationAuthorized:false,sourceEvidenceVerified:false,...edit.hanwha},sourceSha);
 // This one test-local hash alias models the previously pinned verified public Hanwha bytes.
 // All synthetic receipt edges, publication digests and archive hashes remain real SHA-256.
 const closeRows=[[date,'synthetic']],kbRows=[[date,'F00002','synthetic',1400,date,1,1400,'','KB_VALUE_ST']];
 // Model a successful replay's actual retained RAW edge, not just its receipt metadata.
 const retained=(label,rows)=>{const bytes=Buffer.from(JSON.stringify({synthetic:label,rows})),rawSha=hash(bytes);
  const ref=record('market-raw',{meta:{rawSha},base64:bytes.toString('base64')});return [{ref:JSON.stringify(ref),rawSha}];};
 const closeResult=record('market-source-result',{planSha:plan.sha,source:edit.oldClose?oldSource:source,jobSha:hash('close job'),job:{kind:'CLOSE',date},result:{retained:edit.omitCloseRaw?[]:retained('CLOSE',closeRows)}});
 const kbResult=record('market-source-result',{planSha:plan.sha,source,jobSha:hash('kb job'),job:{kind:'NAV',code:'F00002'},result:{retained:edit.omitKbRaw?[]:retained('NAV',kbRows)}});
 function fromReplay(result,jobSha,kind,provider,rows){
  const extract={kind,provider,sourceDate:date,rows,rowsSha:h(rows)};
  const replayRef=record('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,
   source,jobSha,receiptSha:result.sha,extracts:[extract]});
  return record('market-date-extract',{scope:'VERIFIED_RAW_REPLAY_EXTRACT_ONLY',publicationAuthorized:false,
   source,replayRef,sourceReceiptSha:result.sha,jobSha,extract});
 }
 const closeRef=edit.oldClose?closeResult:fromReplay(closeResult,hash('close job'),'closingPrices','NH_REGULAR_CLOSE',closeRows);
 const kbExtract=fromReplay(kbResult,hash('kb job'),'nav','KB_VALUE_ST',kbRows);
 const fxBytes=Buffer.from('synthetic official-provider envelope');
 const fx=record('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',target:date,expectedSource:source,
  rawSha:hash(fxBytes),base64:fxBytes.toString('base64'),calendarEvidenceSha:hash('calendar'),
  observedAt:'2026-12-17T23:40:00.000Z'});
 const fxObservation=record('joint-cash-kmb-observation-734',{policyRef:policy,planRef:plan,rawRef:fx,
  scope:'EXACT_KMB_MAR_NEXT_BUSINESS_DAY_OBSERVATION',date,observationDate:'2026-12-18',observedCalendarDay:'2026-12-18',
  rawSha:hash(fxBytes),calendarSha:hash('calendar'),observedAt:'2026-12-17T23:40:00.000Z',source,
  ratePublicationClaim:'OBSERVED_OFFICIAL_ROW_NOT_EXACT_RELEASE_TIMESTAMP',...edit.fxObservation});
 const data={closingPrices:closeRows,fundUnits:[['synthetic units']],fx:[[date,'USD',1000]],
  ledger:[['synthetic ledger']],nav:[[date,'F00001','synthetic',1793.31,date,1,1793.31,'','HANWHA_2045_CRPE'],
  ...kbRows],referenceData:{synthetic:true}};
 const nonMarket=['ledger','fundUnits','referenceData'];
 const parts=Object.fromEntries(nonMarket.map(k=>[k,{asOf:previous,sha:h(data[k])}]));
 const oldBundle={inputs:Object.fromEntries(nonMarket.map(k=>[k,{asOf:previous,contentSha:parts[k].sha,data:data[k]}]))};
 ctx._confirmedInputManifest_=()=>({source:oldSource});
 const text=JSON.stringify({epoch,kind:'input',value:oldBundle});
 const inputRef={id:'offline-input-object-8',name:'old-input.json',sha:hash(text)};
 const archivedPayload={schema:1,epoch,current:{epoch,input:inputRef},evidence:{pending:false},objects:[{ref:inputRef,text}]};
 const archiveSha=h(archivedPayload),archiveRef={id:'offline-private-archive-8',sha:archiveSha,name:'portfolio-backup-'+epoch+'-'+archiveSha+'.json'};
 archiveFiles.set(archiveRef.id,{name:archiveRef.name,text:JSON.stringify({archiveSha,payload:archivedPayload})});
 const predecessorRows=[[previous,'synthetic precedent']];
 const predecessor={date:previous,expectedSource:oldSource,nextSource:source,publicationSha:hash('prior publication'),rowsSha:h(predecessorRows)};
 const archiveBasis={date,archiveRef,inputRef:edit.inputRef?{...inputRef,...edit.inputRef}:inputRef,planRef:plan,predecessor,
  inputs:nonMarket.map(k=>[k,parts[k].sha,parts[k].sha])};
 const controlSha=hash('control');
 const anchor={date,mode:lane,previousDate:previous,archiveBasisSha:h(archiveBasis),publicationSha:predecessor.publicationSha,
  predecessorRowsSha:predecessor.rowsSha,currentSource:source,oldSource,controlSha,archiveSha,planSha:plan.sha};
 const continuity={mode:lane,date,verified:true,source,archiveSha,controlSha,proofSha:h(anchor),...edit.continuity};
 const closeoutArchive={date,capturedAt:Date.parse(date+'T00:02:00+09:00'),archiveRef,inputObjectSha:inputRef.sha,
  source,originalSource:oldSource,sourceRebinding:anchor,archiveBasis,components:parts};
 const references={closingPrices:[closeRef],fx:[fx,fxObservation],nav:[hanwha,kbExtract]};
 // The production older receipt path hashes the same original source, receipt
 // and extracts for both verified replays. No derivative extract is invented.
 const oldReplaySha=h({source:oldSource,receiptSha:closeResult.sha,extracts:[{kind:'closingPrices',provider:'NH_REGULAR_CLOSE',sourceDate:date,receiptSha:closeResult.sha,rows:closeRows,rowsSha:h(closeRows),identical:[]}]});
 const bindings={closingPrices:[{...anchor,kind:'closingPrices',
  ...(edit.oldClose?(edit.omitOriginalReplay?{}:{originalReplaySha:oldReplaySha}):{basis:'EXISTING_CURRENT_GENERATION_EXACT_EXTRACT'}),
  originalReceiptSha:closeResult.sha,replaySha:edit.oldClose?oldReplaySha:h(data.closingPrices),...edit.closeBinding}],
  fx:[{...anchor,kind:'fx',basis:'EXISTING_CURRENT_GENERATION_EXACT_RECEIPT',originalReceiptSha:fx.sha,replaySha:h(data.fx)}],
  nav:[{...anchor,kind:'F00001',originalReceiptSha:hanwha.sha,rejectedScheduledReceiptSha:failed.sha,rejectedScheduledReceiptRef:failed,
   replaySha:h(data.nav.slice(0,1)),...edit.navBinding}]};
 const proofs={}, evidence={};
 for(const kind of Object.keys(data)){
  const unchanged=nonMarket.includes(kind),refs=references[kind]||[archiveRef];
  const rebinding=bindings[kind]||[{...anchor,kind,originalReceiptSha:archiveRef.sha,replaySha:h([anchor.archiveBasisSha,parts[kind].sha])}];
  const proofSha=h({kind,date,source,refs,rebinding,...(unchanged?{continuitySha:continuity.proofSha}:{})});
  proofs[kind]={kind,date,refs,rebinding,status:unchanged?'UNCHANGED_VERIFIED':'CHANGED_VERIFIED',proofSha};
  evidence[kind]={asOf:date,revision:'joint-scheduled:'+proofSha,contentSha:h(data[kind])};
 }
 const candidateSha=h({date,source,controlSha,proofs,continuitySha:continuity.proofSha});
 const impactSha=hash('synthetic impact'),at=edit.freshManual?Date.parse('2026-12-20T14:02:00+09:00'):acceptedAt,expiresAt=at+8e5;
 const archiveBinding=edit.freshManual?{financialBasisSha:hash('synthetic basis'),
  backupSealRef:{id:'offline-seal-record-01',name:'synthetic historical seal',sha:hash('old seal')},
  backupManifestRef:{id:'external-manifest-record-01',name:'synthetic manifest',sha:hash('old manifest')},
  financialArchiveRef:{id:'external-archive-record-01',name:'synthetic financial archive',sha:hash('old archive')}}:{};
 const newPolicy=edit.freshManual?record('joint-dec17-manual-publication-policy-734',{
  scope:'OWNER_EXACT_DEC17_MANUAL_PUBLICATION_734',manualOnly:true,ownerApproved:true,approvalReceipt:'issue734-comment-1234567',
  date,approvedAt:at-1e4,expiresAt,planRef:plan,planSha:plan.sha,expectedSource:source,controlSha,candidateSha,impactSha,
  ...archiveBinding,...edit.freshPolicy}):policy;
 const approval=record('joint-dec17-execution-approval-734',{
  date,scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_WRITE_734',ownerApproved:true,approvalReceipt:'issue734-comment-1234567',
  approvedAt:at-1e4,expiresAt,policySha:newPolicy.sha,controlSha,candidateSha,impactSha,expectedSource:source,...archiveBinding,...edit.approval});
 const extractRefs=Object.values(references).flat(),dataSha=h(data),evidenceSha=h(evidence);
 const evidenceRef=record('joint-cash-evidence-734',{date,policyRef:newPolicy,controlSha,source,nextSource,...(edit.preAdmission?{reviewOnlyPreview:true}:{acceptedAt:at,executionApprovalRef:approval}),
  candidateSha,impactSha,proofs,continuity,closeoutArchive,extractRefs,dataSha,evidenceSha});
 const targets=[{date,route:'DEVICE',source:nextSource,confirmed:true,reviewSha:evidenceRef.sha}];
 const binding={lane,sourceKind:'JOINT_CASH',date,archiveProofSha:continuity.proofSha,expectedSource:source,nextSource,
  planSha:plan.sha,policyRef:newPolicy,jointEvidenceRef:evidenceRef,controlSha,candidateSha,impactSha,
  extractRefs,dataSha,evidenceSha,...(edit.preAdmission?{}:{targetsSha:h(targets)})};
 const review=record(edit.preAdmission?'joint-dec17-review-only-seal-734':'publication-review',{
  data,evidence,expectedSource:source,expiresAt,
  ...(edit.preAdmission?{scope:'EXACT_DEC17_INDEPENDENT_BACKUP_ONLY_734',publicationAuthorized:false,sealedAt:acceptedAt,previewBinding:binding}:
   {targets,ownerReviewed:false,sourceEvidenceVerified:true,approvalOrigin:'JOINT_CASH_SCHEDULED_OWNER_POLICY',policyApproval:{...binding,acceptedAt:at,executionApprovalRef:approval,...(edit.freshManual?{archiveSealRefs:{manifest:archiveBinding.backupManifestRef,financial:archiveBinding.financialArchiveRef}}:{})}})});
 const io={hash:ioHash,hashBase64:x=>hash(Buffer.from(x,'base64')),assertStable(){},
  roots:[review],read:r=>objects.get(r.id),resolveMarketReceipt:(jobSha,sha)=>jobSha===hash('kb job')&&sha===kbResult.sha?kbResult:jobSha===hash('close job')&&sha===closeResult.sha?closeResult:null};
 const backup={create(name,text){const id='offline-backup-object-'+(++writes);
  archiveFiles.set(id,{name,text});return {id,name};},read:r=>archiveFiles.get(r.id)};
 const currentArchivePayload={synthetic:true,source,rows:predecessorRows},currentArchiveSha=h(currentArchivePayload);
 const financial={id:'offline-current-financial-9',name:'portfolio-backup-'+epoch+'-'+currentArchiveSha+'.json',sha:currentArchiveSha};
 archiveFiles.set(financial.id,{name:financial.name,text:JSON.stringify({archiveSha:currentArchiveSha,payload:currentArchivePayload})});
 const write=()=>ctx._writeConfirmedPortableEvidencePlan734_(cfg,edit.preAdmission?financial.sha:hash('damaged-day future archive'),
  {source:edit.preAdmission?source:nextSource},backup,io,
  ctx._confirmedPortableEvidencePlan734_(cfg,io.roots,io));
 const read=manifest=>ctx._openConfirmedPortableEvidence734_(cfg,manifest,backup,io);
 return {ctx,io,backup,write,read,archiveFiles,failed,approval,hanwha,review,evidenceRef,
  financial,currentArchivePayload,predecessorRows,record,writes:()=>writes,manifest:()=>JSON.parse(backup.read(write().ref).text),archiveRef};
}

test('offline exact Dec17 graph round-trip keeps all evidence without midnight or financial writes',()=>{
 const f=fixture(),manifest=f.manifest(),after=f.writes(),r=f.read(manifest);
 assert.equal(r.complete,true);assert.equal(r.readOnly,true);
 assert.equal(f.writes(),after);
 const get=x=>r.objects.find(a=>a.ref.sha===x.sha);
 assert.match(get(f.failed).text,/PROVIDER_UNAVAILABLE/);
 assert.match(get(f.hanwha).text,/RETAINED_PUBLIC_RAW_ONLY_NO_PUBLICATION/);
 assert.match(get(f.approval).text,/OWNER_EXACT_DEC17_ARCHIVE_REPLAY_WRITE_734/);
 assert.ok(!get(f.evidenceRef).text.includes('coveredThrough'));
});

if(!new URL(import.meta.url).searchParams.has('operatingPortable'))test('exact Dec17 replay without retained CLOSE or KB RAW is incomplete, not verified',()=>{
 for(const edit of [{omitCloseRaw:true},{omitKbRaw:true}]){const f=fixture(edit),manifest=f.manifest(),r=f.read(manifest);
  assert.equal(r.complete,false);assert.equal(r.missing.length,1);assert.equal(r.replayMissing.length,1);
 }
});

test('resumable root cycle restores its exact historical financial archive and publishes only a verified checkpoint',()=>{
 const f=fixture(),c=f.ctx._confirmedInputCanonical_;let financialReads=0,checkpoint=null,published=0;
 const backup={...f.backup,read(ref){if(ref.id===f.archiveRef.id)financialReads++;return f.backup.read(ref);},
  createVerified(name,text){const ref=f.backup.create(name,text);return {ref,stored:f.backup.read(ref)};},verifyEvidenceVersions:()=>true};
 const io={...f.io,pendingMarketReceipts:[],admissionLimit:0,checkpointRef:null,publishCheckpoint(ref){checkpoint=ref;published++;}};
 const execute=()=>f.ctx._runConfirmedPortableEvidenceCycle734_(cfg,f.financial.sha,{source:nextSource},backup,io);
 const r=execute();
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.externalReadback,true);assert.equal(r.missingSources,0);
 assert.equal(financialReads,1,'write and set restore must reuse the exact byte-verified historical archive within the run');
 assert.equal(published,1);assert.equal(checkpoint.sha,r.setSha);
 const saved=JSON.parse(backup.read(checkpoint).text);
 assert.equal(digest(c(saved.payload)),saved.sha);
 assert.equal(f.ctx._openConfirmedPortableEvidenceSet734_(cfg,saved,backup,f.io).complete,true);
 const damaged=f.archiveFiles.get(f.archiveRef.id);damaged.text+='x';
 assert.throws(execute,/JSON|BACKUP|Unexpected/);
 assert.equal(published,1,'a changed archive in a later run must never advance checkpoint');
});

test('fresh manual publication graph restores against immutable historical market evidence, not the expired pilot',()=>{
 const f=fixture({freshManual:true}),opened=f.read(f.manifest());
 assert.equal(opened.complete,true);
 assert.equal(opened.readOnly,true);
 for(const edits of [{freshPolicy:{manualOnly:false}},{freshPolicy:{impactSha:digest('different impact')}},
  {approval:{backupManifestRef:{sha:digest('substitute')}}}]){
  const bad=fixture({freshManual:true,...edits});
  assert.throws(bad.write,/MANUAL_PUBLICATION_POLICY|APPROVAL_GRAPH/);
  assert.equal(bad.writes(),0);
 }
});

test('unverified scope, expiry, failed observation, wrong archive ref, and fabricated midnight are rejected before writing',()=>{
 for(const [edit,code] of [
  [{approval:{ownerApproved:false}},/APPROVAL/],
  [{approval:{expiresAt:acceptedAt}},/APPROVAL/],
  [{failed:{outcome:'SUCCESS'}},/HANWHA_OR_FAILED_OBSERVATION/],
  [{hanwha:{sourceEvidenceVerified:true}},/HANWHA_DEC17_RAW/],
  [{fxObservation:{rawSha:digest('different RAW')}},/FX_OBSERVATION/],
  [{continuity:{coveredThrough:acceptedAt}},/REVIEW|ARCHIVE_BINDING/],
  [{inputRef:{id:'swapped-same-byte-id'}},/ARCHIVE/]
 ]){
  const f=fixture(edit);
  assert.throws(f.write,code);
  assert.equal(f.writes(),0);
 }
});

test('restore cannot downgrade verification by omitting the optional old manifest marker or a required proof',()=>{
 const f=fixture(),original=f.manifest(),c=f.ctx._confirmedInputCanonical_;
 for(const missing of [f.failed,f.hanwha,f.approval]){
  const test=clone(original);delete test.payload.approvalGraphVersion;
  test.payload.refs=test.payload.refs.filter(x=>x.original.sha!==missing.sha);
  test.sha=digest(c(test.payload));
  assert.throws(()=>f.read(test),/RESTORE|BACKUP_GRAPH/);
 }
 const damaged=f.archiveFiles.get(f.archiveRef.id);
 damaged.text+='x';
 assert.throws(()=>f.read(original),/JSON|BACKUP/);
});

test('exact route may preserve the verified older close receipt instead of inventing a current extract',()=>{
 for(const options of [{oldClose:true},{oldClose:true,preAdmission:true}]){
  const f=fixture(options);
  assert.equal(f.read(f.manifest()).complete,true);
 }
});

test('older close dual replay binding rejects a missing, malformed, or mismatched digest',()=>{
 for(const edit of [{omitOriginalReplay:true},{closeBinding:{originalReplaySha:'invalid'}},
  {closeBinding:{originalReplaySha:digest('changed original replay')}},{closeBinding:{replaySha:digest('changed second replay')}}]){
  const f=fixture({oldClose:true,preAdmission:true,...edit});
  assert.throws(()=>f.manifest(),/GRAPH_(OLD_CLOSE_REPLAY_BINDING|MARKET_RECEIPT)/);
 }
});

test('old replay metadata is prohibited on the current close extract and on other kinds',()=>{
 for(const edit of [{closeBinding:{originalReplaySha:digest('current must not bind old replay')}},
  {oldClose:true,navBinding:{originalReplaySha:digest('wrong component')}}]){
  const f=fixture({preAdmission:true,...edit});
  assert.throws(()=>f.manifest(),/GRAPH_OLD_CLOSE_REPLAY_BINDING/);
 }
});

function preAdmission(){
 const fixtureState=fixture({preAdmission:true});
 const f=fixtureState,view=f.write(),manifestRef={...view.ref,sha:view.result.manifestSha};
 vm.runInContext(readFileSync(new URL('./confirmed-exact-dec17-admission-preview.gs.txt',import.meta.url),'utf8'),f.ctx);
 // Exercise the real portable evidence re-reader, including independent old
 // archive bytes. The pre-existing financial restore materialization is injected
 // here to keep all synthetic private ledger fields out of the fixture.
 f.ctx._openConfirmedPortableBackup_=(a,hash)=>{
  assert.equal(hash(f.ctx._confirmedInputCanonical_(a.payload)),a.archiveSha);
  return {archiveSha:a.archiveSha,readOnly:true,head:{revision:20},evidence:{current:{source:a.payload.source}},
   snapshot:{source:a.payload.source,rows:a.payload.rows}};
 };
 const review=JSON.parse(f.io.read(f.review).text),e=JSON.parse(f.io.read(f.evidenceRef).text);
 const candidate={archiveSupplementPreviewOnly:true,publicationAuthorized:false,date,source:e.source,nextSource:e.nextSource,
  proofs:e.proofs,continuity:e.continuity,closeoutArchive:e.closeoutArchive,controlSha:e.controlSha,
  evidenceSha:e.candidateSha,impactSha:e.impactSha,data:review.data,evidence:review.evidence};
 const policySha=review.previewBinding.policyRef.sha;
 assert.ok(!f.read(JSON.parse(f.backup.read(manifestRef).text)).objects.some(o=>o.ref.sha===f.approval.sha));
 const approvedRef=f.record('joint-dec17-execution-approval-734',{scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_WRITE_734',ownerApproved:true,
  approvalReceipt:'issue734-comment-12345678',date,expectedSource:source,controlSha:candidate.controlSha,candidateSha:candidate.evidenceSha,
  impactSha:candidate.impactSha,policySha,backupSealRef:f.review,backupManifestRef:manifestRef,approvedAt:acceptedAt+100,expiresAt:acceptedAt+500000});
 const req={scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_734',date,mode:'EXECUTE',expectedSource:candidate.source,
  controlSha:candidate.controlSha,evidenceSha:candidate.evidenceSha,impactSha:candidate.impactSha,policySha,executionApprovalRef:approvedRef};
 const refs={manifest:manifestRef,financial:f.financial};
 const io={...f.io,readOwnerApproval:f.io.read,inspect:()=>({head:{revision:20},pending:false,singleWriter:true,priorAttempt:'NOT_STARTED',source,controlSha:req.controlSha}),
  now:()=>acceptedAt+1000};
 const run=()=>f.ctx._inspectExactDec17ArchivedAdmission734_(cfg,req,candidate,refs,f.backup,io);
 return {f,req,candidate,refs,io,run};
}

test('sealed review-only proof matches exact separate approval and current pre-publication archive without writes',()=>{
 const p=preAdmission(),writes=p.f.writes(),r=p.run();
 assert.equal(r.outcome,'JOINT_DEC17_ARCHIVED_PRECHECK_VERIFIED_NO_WRITE');
 assert.equal(r.executionApprovalSha,p.req.executionApprovalRef.sha);
 assert.equal(r.writerInvoked,false);assert.equal(r.financialWrite,false);
 assert.equal(p.f.writes(),writes);
});

test('pre-admission rejects expiry, intervening Writer, remapped candidate and missing reviewed archive',()=>{
 for(const modify of [
  p=>p.io.now=()=>acceptedAt+9e5,
  p=>{let n=0;const original=p.io.inspect;p.io.inspect=()=>({...original(),priorAttempt:n++?'UNCERTAIN':'NOT_STARTED'});},
  p=>p.candidate.nextSource={sourceGeneration:11,manifestSha:digest('wrong generation')},
  p=>p.f.archiveFiles.delete(p.refs.financial.id),
  p=>p.req.executionApprovalRef={...p.req.executionApprovalRef,id:'wrong-owner-opaque-id'},
  p=>p.f.ctx._openConfirmedPortableBackup_=()=>({archiveSha:p.refs.financial.sha,readOnly:true,head:{revision:20},evidence:{current:{source}},snapshot:{source,rows:[[previous,'not actually read back']]}}),
  p=>p.req.mode='INSPECT'
 ]){
  const p=preAdmission();const writes=p.f.writes();modify(p);
  const r=p.run();assert.equal(r.outcome,'JOINT_DEC17_BACKUP_NOT_ADMITTED_NO_WRITE');assert.equal(r.writerInvoked,false);
  assert.equal(p.f.writes(),writes);
 }
});

test('separate immutable approval cannot precede seal or bind a substituted seal/manifest',()=>{
 for(const mutation of [
  {approvedAt:acceptedAt-1},
  {backupSealRef:{id:'different-immutable-seal',sha:digest('different seal')}},
  {backupManifestRef:{id:'different-independent-manifest',sha:digest('different manifest')}}
 ]){
  const p=preAdmission(),original=JSON.parse(p.f.io.read(p.req.executionApprovalRef).text);
  p.req.executionApprovalRef=p.f.record('joint-dec17-execution-approval-734',{...original,...mutation});
  const r=p.run();
  assert.equal(r.reason,'SEPARATE_OWNER_APPROVAL_BINDING');assert.equal(r.writerInvoked,false);
 }
});

function sealRuntime(){
 const p=preAdmission(),{f,candidate,refs}=p;
 vm.runInContext(readFileSync(new URL('./confirmed-exact-dec17-seal-runtime.gs.txt',import.meta.url),'utf8'),f.ctx);
 // Reuse the actual source evidence collector, portable serializer and restore
 // against synthetic private storage. The human authorization is synthetic only.
 const props=new Map(),hash=f.io.hash,h=f.ctx._confirmedInputCanonical_;
 const env={hash,now:()=>acceptedAt,projectId:()=>cfg.projectId,get:k=>props.get(k)??null,set:(k,v)=>props.set(k,v)};
 const policy={ref:JSON.parse(f.io.read(f.review).text).previewBinding.policyRef,body:{expiresAt:acceptedAt+3e6}};
 policy.body.planSha=candidate.closeoutArchive.archiveBasis.planRef.sha;
 const req={scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_734',mode:'PREPARE_SEAL',date,expectedSource:source,
  controlSha:candidate.controlSha,policySha:policy.ref.sha,evidenceSha:candidate.evidenceSha,impactSha:candidate.impactSha,backupOnlyReceipt:'issue734-comment-7654321'};
 const head={revision:20};
 const inspect=()=>({head,source,ownerVerified:true,pending:false,singleWriter:true,priorAttempt:'NOT_STARTED',controlSha:candidate.controlSha});
 const ports={inspect,readPredecessorRows:()=>f.predecessorRows,issue:f.record,
  backupCurrent:actual=>{assert.deepEqual(actual,head);return {archiveSha:f.financial.sha,ref:f.financial,
   head,evidence:{current:{source}},backupReadback:true,restoreReadOnly:true};},
  backupEvidence:(sealRef,sha,head,assertStable)=>{
   const io={...f.io,assertStable};
   return f.ctx._writeConfirmedPortableEvidencePlan734_(cfg,sha,head,f.backup,io,
    f.ctx._confirmedPortableEvidencePlan734_(cfg,[sealRef],io));
  },
  readSealed(refs){
   const m=JSON.parse(f.backup.read(refs.manifest).text),restored=f.read(m);
   assert.equal(restored.readOnly,true);assert.equal(restored.financialArchiveSha,refs.financial.sha);
   const financial=JSON.parse(f.backup.read(refs.financial).text);
   assert.equal(financial.archiveSha,refs.financial.sha);
   const seal=restored.objects.map(x=>({ref:x.ref,v:JSON.parse(x.text)})).find(x=>x.v.kind==='joint-dec17-review-only-seal-734');
   return {verified:true,sealRef:seal.ref,candidateSha:seal.v.previewBinding.candidateSha,impactSha:seal.v.previewBinding.impactSha,
    expectedSource:seal.v.previewBinding.expectedSource};
  }};
 return {p,f,candidate,env,policy,req,ports,props,run:()=>f.ctx._prepareExactDec17SealBackup734_(env,cfg,req,candidate,policy,ports)};
}

test('explicit owner-only prepare writes one verified backup seal, with no targets, approval, or financial Writer',()=>{
 const s=sealRuntime(),initial=s.f.writes(),r=s.run(),after=s.f.writes();
 assert.equal(r.outcome,'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE');assert.equal(r.financialWrite,false);
 assert.equal(r.writerInvoked,false);assert.ok(after>initial);
 const seal=JSON.parse(s.f.io.read(r.sealRef).text);
 assert.equal(seal.publicationAuthorized,false);assert.equal(seal.targets,undefined);assert.equal(seal.previewBinding.executionApprovalRef,undefined);
 assert.equal(s.run().reused,true);assert.equal(s.f.writes(),after);
 const active=[...s.props.keys()];assert.equal(active.length,1);assert.match(active[0],/joint_dec17_backup_only_/);
});

test('owner prepare refuses wrong project, mismatching predecessor and existing Writer before backup writes',()=>{
 for(const change of [
  s=>s.env.projectId=()=> 'wrong',
  s=>s.ports.readPredecessorRows=()=>[[previous,'wrong actual rows']],
  s=>{const o=s.ports.inspect;s.ports.inspect=()=>({...o(),priorAttempt:'UNCERTAIN'});},
  s=>s.req.mode='EXECUTE',
  s=>s.req.backupOnlyReceipt='none'
 ]){
  const s=sealRuntime(),writes=s.f.writes();change(s);
  assert.throws(s.run,/SEAL_(SCOPE|PREDECESSOR|OWNER_FENCE)/);assert.equal(s.props.size,0);assert.equal(s.f.writes(),writes);
 }
});

test('backup-only ambiguous or revoked readback cannot be repeated or admitted',()=>{
 const s=sealRuntime(),backupEvidence=s.ports.backupEvidence;s.ports.backupEvidence=(...args)=>{backupEvidence(...args);throw Error('UNCERTAIN_EXTERNAL_CREATE');};
 assert.throws(s.run,/UNCERTAIN_EXTERNAL_CREATE/);
 const after=s.f.writes();
 assert.equal(s.run().reason,'BACKUP_ATTEMPT_ALREADY_PRESENT');assert.equal(s.f.writes(),after);
 const t=sealRuntime(),r=t.run();
 t.f.archiveFiles.delete(r.refs.manifest.id);
 assert.throws(t.run);assert.equal(t.props.size,1);
});

function strandedOldGraph(){
 const s=sealRuntime(),invoke=s.ports.backupEvidence;
 let oldSeal=null,currentBackupCalls=0;
 const backupCurrent=s.ports.backupCurrent;
 s.ports.backupCurrent=h=>{currentBackupCalls++;return backupCurrent(h);};
 s.ports.backupEvidence=(seal)=>{oldSeal=seal;throw Error('JOINT_DEC17_BACKUP_GRAPH_REBINDING');};
 assert.throws(s.run,/GRAPH_REBINDING/);
 const [key]=s.props.keys(),prior=s.props.get(key),receipt=s.req.backupOnlyReceipt;
 s.ports.backupEvidence=invoke;
 s.ports.readRecord=(ref,kind)=>{
  const body=JSON.parse(s.f.io.read(ref).text);
  assert.equal(body.kind,kind);
  return body;
 };
 s.ports.readArchivedCurrent=(ref,head)=>{
  assert.deepEqual(ref,s.f.financial);
  assert.equal(ref.sha,JSON.parse(s.f.backup.read(ref).text).archiveSha);
  return backupCurrent(head);
 };
 s.ports.verifyResumeClosure=ref=>{
  const plan=s.f.ctx._confirmedPortableEvidencePlan734_(cfg,[ref],s.f.io);
  assert.equal(plan.missing.length,0);
  s.f.ctx._assertExactDec17PortableGraph734_(cfg,plan.objects.map(o=>({ref:o.ref,kind:o.kind,v:JSON.parse(o.text)})),s.env.hash);
 };
 s.req.backupOnlyReceipt='issue734-comment-8765432';
 s.req.resume={failure:'JOINT_DEC17_BACKUP_GRAPH_REBINDING',failureReceipt:'issue734-comment-7837798244',
  previousBackupOnlyReceipt:receipt,startedSha:s.env.hash(prior),originalSealRef:oldSeal,financialRef:s.f.financial,inspectOnly:false};
 return {s,key,prior,backupCalls:()=>currentBackupCalls};
}

test('read-only reconciliation and one distinct resume reuse exact previous current archive and immutable old evidence',()=>{
 const {s,key,prior,backupCalls}=strandedOldGraph(),before=s.f.writes(),issued=s.ports.issue;
 const start=JSON.parse(prior);
 const expectedOld=JSON.parse(s.f.io.read(s.req.resume.originalSealRef).text).previewBinding.jointEvidenceRef;
 s.ports.issue=(kind,v)=>{assert.equal(kind,'joint-dec17-review-only-seal-734');return issued(kind,v);};
 s.req.resume.inspectOnly=true;
 assert.equal(s.run().outcome,'JOINT_DEC17_BACKUP_RESUME_INPUTS_VERIFIED_NO_WRITE');
 assert.equal(s.props.size,1);assert.equal(s.f.writes(),before);
 s.req.resume.inspectOnly=false;
 const result=s.run();assert.equal(result.outcome,'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE');
 assert.equal(result.sealedAt,start.sealedAt);assert.equal(result.expiresAt,start.expiresAt);
 assert.equal(s.props.get(key),prior);assert.equal(s.props.size,2);assert.equal(backupCalls(),1);
 assert.deepEqual(JSON.parse(s.f.io.read(result.sealRef).text).previewBinding.jointEvidenceRef,expectedOld);
 assert.deepEqual(JSON.parse(s.f.io.read(result.sealRef).text).resume,clone(result.resume));
 const after=s.f.writes();assert.equal(s.run().reused,true);assert.equal(s.f.writes(),after);
});

test('recovery rejects wrong owner link, journal digest, archive, closure, or current Writer before writing',()=>{
 for(const change of [
  s=>s.req.resume.failureReceipt='issue734-comment-1234567',
  s=>s.req.backupOnlyReceipt=s.req.resume.previousBackupOnlyReceipt,
  s=>s.req.resume.startedSha=digest('tamper'),
  s=>s.req.resume.financialRef={},
  s=>s.req.resume.originalSealRef={},
  s=>s.ports.verifyResumeClosure=()=>{throw Error('broken closure');}
 ]){
  const {s}=strandedOldGraph(),n=s.f.writes();change(s);
  assert.match(s.run().reason,/RESUME/);assert.equal(s.f.writes(),n);assert.equal(s.props.size,1);
 }
 const {s}=strandedOldGraph(),n=s.f.writes(),inspect=s.ports.inspect;
 s.ports.inspect=()=>({...inspect(),priorAttempt:'UNCERTAIN'});
 assert.throws(s.run,/OWNER_FENCE/);assert.equal(s.f.writes(),n);assert.equal(s.props.size,1);
});

test('expired prior lease cannot be reused without explicit renewal; ambiguous successor cannot be run again',()=>{
 const {s,key,prior}=strandedOldGraph(),start=JSON.parse(prior),end=start.expiresAt+1;
 s.env.now=()=>end;
 s.policy.body.expiresAt=end+600000;
 assert.equal(s.run().reason,'RESUME_ORIGINAL_LEASE_EXPIRED');assert.equal(s.props.size,1);
 s.req.resume.allowNewLease=true;
 const backup=s.ports.backupEvidence;
 s.ports.backupEvidence=(...a)=>{backup(...a);throw Error('uncertain new manifest');};
 assert.throws(s.run,/uncertain new manifest/);
 const after=s.f.writes(),marker=JSON.parse(s.props.get(key+'_resume'));
 assert.equal(s.props.get(key),prior);assert.equal(marker.resume.renewed,true);assert.equal(marker.sealedAt,end);
 assert.equal(s.run().reason,'BACKUP_ATTEMPT_ALREADY_PRESENT');assert.equal(s.f.writes(),after);
 s.req.backupOnlyReceipt='issue734-comment-9898989';
 assert.equal(s.run().reason,'BACKUP_ATTEMPT_ALREADY_PRESENT');assert.equal(s.f.writes(),after);
});

test('authorized one-pass discovery uses only the original receipt, immutable body, and current archive',()=>{
 const {s,key,prior}=strandedOldGraph(),originalSealRef=s.req.resume.originalSealRef,financialRef=s.req.resume.financialRef;
 const original=JSON.parse(s.f.io.read(originalSealRef).text),joint=original.previewBinding.jointEvidenceRef;
 const expected=[['joint-cash-evidence-734',joint],['joint-dec17-review-only-seal-734',originalSealRef]];
 let calls=0;
 s.ports.findIssued=(kind,fields)=>{
  const [k,ref]=expected[calls++%2],real=JSON.parse(s.f.io.read(ref).text);
  assert.equal(kind,k);
  assert.deepEqual(Object.keys(fields),Object.keys(real).filter(x=>![...Object.keys(cfg),'kind'].includes(x)));
  for(const [x,v] of Object.entries(fields))assert.deepEqual(clone(v),real[x]);
  return ref;
 };
 const actualRead=s.ports.readArchivedCurrent;
 s.ports.readArchivedCurrent=(ref,head)=>{assert.equal(ref,undefined);return actualRead(financialRef,head);};
 delete s.req.resume.originalSealRef;delete s.req.resume.financialRef;delete s.req.resume.startedSha;
 s.req.resume.inspectOnly=true;
 const before=s.f.writes();
 const read=s.run();
 assert.equal(read.outcome,'JOINT_DEC17_BACKUP_RESUME_INPUTS_VERIFIED_NO_WRITE');
 assert.equal(read.startedSha,s.env.hash(prior));assert.equal(s.f.writes(),before);assert.equal(s.props.size,1);
 s.req.resume.inspectOnly=false;
 assert.equal(s.run().resume.originalSealRef.sha,originalSealRef.sha);
 assert.equal(s.props.get(key),prior);assert.equal(calls,4);
});

test('installed lookup of immutable older AppData and private archive rejects no match, duplicates and claimed alternate IDs/bytes',()=>{
 const s=sealRuntime(),hash=s.env.hash,folderId='verified-offline-policy-folder',seed={revision:1},head={revision:20};
 const scope='joint-dec17-review-only-seal-734',fields={data:{source},publicationAuthorized:false};
 const text=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 const at=text.indexOf('function _readJointCashRecord734_'),end=text.indexOf('// Approval is a separate immutable owner record',at);
 vm.runInContext(text.slice(at,end),s.f.ctx);
 const expected={...fields,...cfg,kind:scope};
 const body=JSON.stringify(expected),sha=hash(body),name='portfolio-owner-'+epoch+'-'+scope+'-'+sha+'.json';
 const record={id:'offline-appdata-exact-id',name};
 const backupText=s.f.backup.read(s.f.financial).text,archive=JSON.parse(backupText),financial={...s.f.financial};
 const drive={id:financial.id,name:financial.name};let appMatches=[record],files=[drive],archiveReads=0,bytes=backupText;
 s.env.find=n=>{assert.equal(n,name);return appMatches;};
 s.env.readAppData=r=>{assert.equal(r.id,record.id);return {name,text:body};};
 s.f.ctx.Drive={Files:{list(opts){assert.equal(opts.spaces,'drive');
  assert.equal(opts.q,"'"+folderId+"' in parents and name = '"+financial.name+"' and trashed = false");
  return {files};
 }}};
 const backup={read:r=>{assert.equal(r.id,financial.id);archiveReads++;return {name:r.name,text:bytes};}};
 const authority={exportBackup(actualSeed,actualHead){assert.equal(actualSeed,seed);assert.equal(actualHead,head);return archive;}};
 const ports=s.f.ctx._makeExactDec17SealBackupPorts734_(s.env,cfg,authority,{sha:s.req.controlSha},backup,fn=>fn(),{
  readBackupPolicy:()=>({folderId,seed})
 });
 assert.equal(ports.findIssued(scope,fields).sha,sha);
 for(const bad of [[],[record,record]]){
  appMatches=bad;assert.throws(()=>ports.findIssued(scope,fields),/APPDATA_LOOKUP/);
 }
 assert.equal(ports.readArchivedCurrent(undefined,head).ref.id,financial.id);
 for(const bad of [[],[drive,drive]]){
  files=bad;assert.throws(()=>ports.readArchivedCurrent(undefined,head),/ARCHIVE_AMBIGUOUS/);
 }
 assert.equal(archiveReads,1);
 files=[drive];bytes+=' ';
 assert.throws(()=>ports.readArchivedCurrent(undefined,head),/ARCHIVE_MISMATCH/);
 assert.throws(()=>ports.readArchivedCurrent({...financial,id:'substitute'},head));
});

test('unmodified global exact request guard continues to reject PREPARE_SEAL on the old operating pilot',()=>{
 const sourceText=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 const guard=sourceText.slice(sourceText.indexOf('function _assertManualJointDec17Request734_'),sourceText.indexOf('function _ownerResumeExactDec17JointGas734_'));
 const s=sealRuntime();vm.runInContext(guard,s.f.ctx);
 assert.throws(()=>s.f.ctx._assertManualJointDec17Request734_(s.req,acceptedAt,{pending:false,source},{sha:s.req.controlSha},s.policy),/OWNER_SCOPE/);
});

test('installed adapter exports through the owner backup policy revision-one seed, never the current head as seed',()=>{
 const s=sealRuntime(),seed={epoch,revision:1},head={epoch,revision:20},expected={sha:s.req.controlSha};
 let invoked=0,policyReads=0;
 s.f.ctx._saveConfirmedPortableBackup_=(authority,actualSeed,actualHead,store,hash)=>{
  assert.equal(authority,source);assert.equal(actualSeed,seed);assert.equal(actualHead,head);
  assert.equal(store,s.f.backup);assert.equal(hash,s.env.hash);
  invoked++;
  return {backupReadback:true,restoreReadOnly:true};
 };
 const adapter=s.f.ctx._makeExactDec17SealBackupPorts734_(s.env,cfg,source,expected,s.f.backup,fn=>fn(),{
  readBackupPolicy(){policyReads++;return {folderId:'previously-approved-private',seed};}
 });
 assert.equal(adapter.backupCurrent(head).backupReadback,true);
 assert.equal(invoked,1);assert.equal(policyReads,2);
});

test('runtime authenticates the established EXECUTE transport scope and independently requires WRITE scope in the archived approval',()=>{
 const p=preAdmission(),expected={sha:p.req.controlSha},head={revision:20};
 vm.runInContext(readFileSync(new URL('./confirmed-exact-dec17-seal-runtime.gs.txt',import.meta.url),'utf8'),p.f.ctx);
 let phase='PRECLAIM';
 const env={hash:p.io.hash,hashBase64:p.io.hashBase64,now:p.io.now,readAppData:p.f.io.read,
  get:k=>k.endsWith('control_ref')?JSON.stringify(expected):phase==='MATCHED'?JSON.stringify({state:'STARTED',
   intent:{reviewSha:digest('exact existing claim'),expectedSource:source,controlSha:expected.sha}}):null};
 const authority={inspect:()=>({source,head,pending:false})};
 const ports={ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true})}};
 const verify=(req=p.req,review=null)=>p.f.ctx._verifyExactDec17ExternalSealGas734_(env,cfg,authority,expected,ports,p.f.backup,req,p.candidate,p.refs,review);
 assert.equal(verify().outcome,'JOINT_DEC17_ARCHIVED_PRECHECK_VERIFIED_NO_WRITE');
 assert.equal(verify().candidateSha,p.candidate.evidenceSha);assert.equal(verify().impactSha,p.candidate.impactSha);
 assert.equal(verify({...p.req,scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_WRITE_734'}),null);
 phase='MATCHED';
 assert.equal(verify(p.req,{sha:digest('wrong previously claimed review')}),null);
 assert.equal(verify(p.req,{sha:digest('exact existing claim')}).writerInvoked,false);
 phase='PRECLAIM';
 const original=JSON.parse(p.f.io.read(p.req.executionApprovalRef).text);
 const bad=p.f.record('joint-dec17-execution-approval-734',{...original,scope:p.req.scope});
 assert.equal(verify({...p.req,executionApprovalRef:bad}),null);
});

function rebindLeaseFixture(s,ctl) {
 const x=s.candidate,h=v=>s.env.hash(s.f.ctx._confirmedInputCanonical_(v));
 x.controlSha=ctl;
 const a=x.closeoutArchive.sourceRebinding;
 a.controlSha=ctl;
 x.continuity.controlSha=ctl;
 x.continuity.proofSha=h(a);
 for(const [kind,p] of Object.entries(x.proofs)){
  for(const w of p.rebinding||[])w.controlSha=ctl;
  p.proofSha=h({kind,date,source:x.source,refs:p.refs,...(p.rebinding?.length?{rebinding:p.rebinding}:{}),
   ...(['ledger','fundUnits','referenceData'].includes(kind)?{continuitySha:x.continuity.proofSha}:{})});
  x.evidence[kind].revision='joint-scheduled:'+p.proofSha;
  x.evidence[kind].contentSha=h(x.data[kind]);
 }
 x.impacts=[{date,rowsSha:h([[date,'synthetic calculation']])}];
 x.impactSha=h(x.impacts);
 x.evidenceSha=h({date,source:x.source,controlSha:ctl,proofs:x.proofs,continuitySha:x.continuity.proofSha});
}
function stableBasisFixture(){
 const s=sealRuntime(),old=s.req.controlSha;
 rebindLeaseFixture(s,old);
 s.req.financialBasisSha=s.f.ctx._exactDec17FinancialBasis734_(s.candidate,s.env.hash);
 assert.match(s.req.financialBasisSha,/^[a-f0-9]{64}$/);
 s.req.evidenceSha=s.candidate.evidenceSha;
 s.req.impactSha=s.candidate.impactSha;
 const make=s.ports.backupCurrent;
 s.ports.backupCurrent=()=>{throw Error('DUPLICATE_FINANCIAL_ARCHIVE');};
 s.ports.readArchivedCurrent=(ref,head)=>{assert.equal(ref,undefined);return make(head);};
 return s;
}

test('an approved backup-only financial basis survives a lease refresh and reuses the exact existing financial archive',()=>{
 const s=stableBasisFixture(),prev=s.req.evidenceSha;
 const renewed=digest('normal Writer lease refresh');
 rebindLeaseFixture(s,renewed);
 assert.notEqual(s.candidate.evidenceSha,prev);
 assert.notEqual(s.candidate.controlSha,s.req.controlSha);
 assert.equal(s.f.ctx._exactDec17FinancialBasis734_(s.candidate,s.env.hash),s.req.financialBasisSha);
 const result=s.run();
 assert.equal(result.outcome,'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE');
 assert.equal(result.financialWrite,false);
 assert.equal(result.writerInvoked,false);
 assert.equal(result.controlSha,renewed);
 assert.equal(result.candidateSha,s.candidate.evidenceSha);
 assert.equal(result.refs.financial.id,s.f.financial.id);
 assert.equal(result.reusedFinancialArchive,true);
 assert.match([...s.props.keys()][0],/joint_dec17_backup_basis_/);
 const writes=s.f.writes();
 assert.equal(s.run().reused,true);
 rebindLeaseFixture(s,digest('another renewal'));
 assert.equal(s.run().reason,'VERIFIED_BACKUP_RETAINED_CURRENT_WRITER_ADMISSION_REQUIRED');
 assert.equal(s.f.writes(),writes);
});

test('changed economic content, receipt, predecessor, impact, or expired policy cannot use a prior financial basis',()=>{
 for(const change of [
  s=>{s.candidate.data.referenceData.synthetic=false; rebindLeaseFixture(s,s.req.controlSha);},
  s=>{s.candidate.proofs.nav.refs[0].sha=digest('different approved receipt');rebindLeaseFixture(s,s.req.controlSha);},
  s=>{s.candidate.closeoutArchive.sourceRebinding.predecessorRowsSha=digest('different restored rows');rebindLeaseFixture(s,s.req.controlSha);},
  s=>{s.req.impactSha=digest('different impacts');},
  s=>{s.req.mode='EXECUTE';},
  s=>{s.req.resume={inspectOnly:true};}
 ]){
  const s=stableBasisFixture(),writes=s.f.writes();change(s);
  assert.equal(s.run().reason,'FINANCIAL_BASIS_OR_ARCHIVE_REUSE_UNVERIFIED');
  assert.equal(s.props.size,0);assert.equal(s.f.writes(),writes);
 }
 const s=stableBasisFixture(),writes=s.f.writes();s.env.now=()=>s.policy.body.expiresAt;
 assert.throws(s.run,/SEAL_LEASE/);assert.equal(s.f.writes(),writes);
});

test('separated path holds before any mutation on an unavailable archive, live drift, or a legacy attempt',()=>{
 for(const [change,reason] of [
  [s=>{s.ports.readArchivedCurrent=()=>{throw Error('missing or ambiguous');};},'EXACT_EXISTING_FINANCIAL_ARCHIVE_UNVERIFIED'],
  [s=>{const read=s.ports.readArchivedCurrent;s.ports.readArchivedCurrent=(...args)=>({...read(...args),head:{revision:19}});},'EXACT_EXISTING_FINANCIAL_ARCHIVE_UNVERIFIED'],
  [s=>{s.props.set('confirmed_install_'+cfg.epoch+'_joint_dec17_backup_only_'+s.candidate.evidenceSha,JSON.stringify({status:'BACKUP_ONLY_STARTED'}));},'LEGACY_BACKUP_ATTEMPT_REQUIRES_RECONCILIATION']
 ]){
  const s=stableBasisFixture(),writes=s.f.writes();change(s);
  const previous=[...s.props.entries()];
  assert.equal(s.run().reason,reason);assert.equal(s.f.writes(),writes);assert.deepEqual([...s.props.entries()],previous);
 }
 const s=stableBasisFixture(),inspect=s.ports.inspect,archive=s.ports.readArchivedCurrent;
 let shifted=false;
 s.ports.inspect=()=>({...inspect(),...(shifted?{controlSha:digest('pointer changed during readback')}: {})});
 s.ports.readArchivedCurrent=(...args)=>{shifted=true;return archive(...args);};
 assert.throws(s.run,/SEAL_OWNER_FENCE/);assert.equal(s.props.size,0);
});

test('recovery-only policy archives and restores the already-issued partial seal after control renewal without duplicates',()=>{
 const s=stableBasisFixture(),h=s.f.ctx._confirmedInputCanonical_,actualWrite=s.ports.backupEvidence;
 const kind='joint-dec17-backup-recovery-policy-734',oldReceipt=s.req.backupOnlyReceipt;
 const planRef=s.candidate.closeoutArchive.archiveBasis.planRef;
 const permit={scope:'OWNER_EXACT_DEC17_BACKUP_RECOVERY_734',date,mode:'PREPARE_SEAL',ownerApproved:true,
  approvalReceipt:oldReceipt,approvedAt:acceptedAt-1000,expiresAt:acceptedAt+300000,planRef,expectedSource:source,
  financialBasisSha:s.req.financialBasisSha,impactSha:s.req.impactSha};
 s.policy.ref=s.f.record(kind,permit);s.policy.body={...permit,planSha:planRef.sha};s.req.policySha=s.policy.ref.sha;
 let oldSeal=null;
 s.ports.backupEvidence=(ref)=>{oldSeal=ref;throw Error('CONFIRMED_EVIDENCE_KIND');};
 assert.throws(s.run,/CONFIRMED_EVIDENCE_KIND/);
 const [key]=s.props.keys(),started=s.props.get(key);
 s.f.ctx._readJointCashRecord734_=(env,config,ref,kind)=>{
  const f=s.f.io.read(ref),v=JSON.parse(f.text);
  assert.equal(v.kind,kind);assert.equal(s.env.hash(f.text),ref.sha);return v;
 };
 const beforeLocator=s.f.writes(),listed={...oldSeal,spaces:['appDataFolder']};
 const scan=(prefix,from,to)=>{
  assert.ok(listed.name.startsWith(prefix));assert.ok(from<to);return {files:[listed]};
 };
 const found=s.f.ctx._locatePartialDec17SealRef734_(s.env,cfg,s.req.financialBasisSha,oldReceipt,scan);
 assert.equal(found.outcome,'JOINT_DEC17_PARTIAL_SEAL_REF_VERIFIED_NO_WRITE');
 assert.equal(found.partialSealRef.sha,oldSeal.sha);
 assert.equal(found.partialStartedSha,digest(started));
 assert.equal(s.f.ctx._locatePartialDec17SealRef734_(s.env,cfg,s.req.financialBasisSha,oldReceipt,
  ()=>({files:[listed,listed]})).reason,'UNIQUE_SEAL_REQUIRED');
 assert.equal(s.f.writes(),beforeLocator);
 s.ports.backupEvidence=actualWrite;
 s.ports.readRecord=(ref,k)=>{const v=JSON.parse(s.f.io.read(ref).text);assert.equal(v.kind,k);return v;};
 s.ports.verifyResumeClosure=ref=>{
  const plan=s.f.ctx._confirmedPortableEvidencePlan734_(cfg,[ref],s.f.io);
  assert.equal(plan.missing.length,0);
  s.f.ctx._assertExactDec17PortableGraph734_(cfg,plan.objects.map(o=>({ref:o.ref,kind:o.kind,v:JSON.parse(o.text)})),s.env.hash);
 };
 const archive=s.ports.readArchivedCurrent,read=s.ports.readSealed;
 s.ports.readArchivedCurrent=(...args)=>archive(...args);
 s.ports.readSealed=(refs,historicalOnly)=>{assert.equal(historicalOnly,true);return read(refs);};
 s.ports.issue=()=>{throw Error('DUPLICATE_IMMUTABLE_SOURCE');};
 s.env.now=()=>acceptedAt+600000;
 const renew=digest('renewed Writer control binds the current read only');
 rebindLeaseFixture(s,renew);
 const newReceipt='issue734-comment-7877444448',fresh={...permit,approvalReceipt:newReceipt,approvedAt:acceptedAt+599000,
  expiresAt:acceptedAt+900000,partialSealRef:oldSeal,partialStartedSha:digest(started)};
 s.policy.ref=s.f.record(kind,fresh);s.policy.body={...fresh,planSha:planRef.sha};
 s.req.policySha=s.policy.ref.sha;s.req.backupOnlyReceipt=newReceipt;
 // Runtime read fence follows the current authority, not the archived clock.
 const previousInspect=s.ports.inspect;
 s.ports.inspect=()=>({...previousInspect(),controlSha:renew});
 const writes=s.f.writes();
 s.policy.body.partialStartedSha=digest('not the same attempt');
 assert.equal(s.run().reason,'PARTIAL_START_WITNESS_UNVERIFIED');
 assert.equal(s.f.writes(),writes);assert.equal(s.props.get(key),started);
 s.policy.body.partialStartedSha=digest(started);
 const result=s.run();
 assert.equal(result.outcome,'JOINT_DEC17_ARCHIVED_BACKUP_COMPLETED_NO_FINANCIAL_WRITE');
 assert.equal(result.requiresFreshPublicationAdmission,true);
 assert.equal(result.financialWrite,false);assert.equal(result.writerInvoked,false);
 assert.equal(result.sealRef.sha,oldSeal.sha);
 assert.equal(result.refs.financial.sha,s.f.financial.sha);
 assert.equal(s.props.get(key),started);
 const after=s.f.writes();
 assert.equal(s.run().reused,true);
 assert.equal(s.f.writes(),after);
 const archived=s.ports.readRecord(oldSeal,'joint-dec17-review-only-seal-734');
 assert.equal(archived.publicationAuthorized,false);
 assert.throws(()=>s.f.ctx._confirmedBackupApprovalEdges734_(cfg,'publication-review',{
   approvalOrigin:'JOINT_CASH_SCHEDULED_OWNER_POLICY',policyApproval:{...archived.previewBinding,lane}}));
 assert.notEqual(h(s.candidate.source),h(s.candidate.nextSource));
 // The execution seal is expired; its archive is still readable with a live
 // INSPECT window. Success never grants publication.
 const preflight=(manifest=result.refs.manifest.sha,expiry=acceptedAt+900000)=>s.f.ctx._inspectExactDec17CompletedArchive734_(
  s.env,cfg,s.candidate,manifest,expiry,s.ports);
 const snapshot=[...s.props.entries()];
 s.ports.readArchivedCurrent=(ref,head)=>{assert.equal(ref.sha,result.refs.financial.sha);return archive(undefined,head);};
 s.env.set=()=>{throw Error('PREFLIGHT_WRITE');};
 s.ports.backupEvidence=()=>{throw Error('PREFLIGHT_BACKUP_WRITE');};
 s.ports.backupCurrent=s.ports.backupEvidence;
 const checked=preflight();
 assert.equal(checked.outcome,'JOINT_DEC17_ARCHIVED_PUBLICATION_PREFLIGHT_VERIFIED_NO_WRITE',checked.reason);
 assert.equal(checked.publicationAuthorized,false);
 assert.equal(checked.financialWrite,false);
 assert.equal(checked.writerInvoked,false);
 assert.equal(checked.controlSha,renew);
 assert.equal(preflight(digest('other manifest')).reason,'COMPLETED_BACKUP_BINDING');
 assert.equal(preflight(undefined,acceptedAt+600000).reason,'PREVIEW_SCOPE');
 const inspect=s.ports.inspect;
 s.ports.inspect=()=>({...inspect(),pending:true});
 assert.equal(preflight().reason,'CURRENT_CANDIDATE_OR_WRITER');
 let reads=0;
 s.ports.inspect=()=>({...inspect(),controlSha:++reads===1?renew:digest('changed mid-check')});
 assert.equal(preflight().reason,'LIVE_STATE_CHANGED');
 s.ports.inspect=inspect;
 const liveRows=s.ports.readPredecessorRows;
 s.ports.readPredecessorRows=()=>[[previous,'altered row']];
 assert.equal(preflight().reason,'PREDECESSOR_ROWS');
 s.ports.readPredecessorRows=liveRows;
 vm.runInContext(readFileSync(new URL('./confirmed-exact-dec17-publication-binding.gs.txt',import.meta.url),'utf8'),s.f.ctx);
 s.env.projectId=()=>cfg.projectId;
 s.ports.readRecordBySha=(sha,key)=>{
  assert.equal(sha,s.policy.ref.sha);
  return s.ports.readRecord(s.policy.ref,key);
 };
 const approval={scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_WRITE_734',date,ownerApproved:true,
  approvalReceipt:'issue734-comment-7880009999',approvedAt:Date.parse('2026-12-20T13:38:00+09:00'),
  expiresAt:Date.parse('2026-12-20T13:58:00+09:00'),manifestSha:result.refs.manifest.sha,
  financialBasisSha:s.req.financialBasisSha,impactSha:s.req.impactSha,expectedSource:source};
 s.env.now=()=>approval.approvedAt+500;
 const bind=(r=approval)=>s.f.ctx._bindExactDec17FreshPublicationApproval734_(s.env,cfg,s.candidate,r,s.ports);
 const bound=bind();
 assert.equal(bound.outcome,'JOINT_DEC17_FRESH_PUBLICATION_APPROVAL_BOUND_NOT_ISSUED',bound.reason);
 assert.equal(bound.approval.backupSealRef.sha,oldSeal.sha);
 assert.equal(bound.approval.backupManifestRef.sha,result.refs.manifest.sha);
 assert.equal(bound.approval.controlSha,renew);
 assert.equal(bound.financialWrite,false);
 assert.equal(bound.writerInvoked,false);
 const policyBody=s.f.ctx._makeDec17FreshManualPolicy734_(bound.approval,planRef);
 const intact=(p=policyBody,ap=bound.approval,at=approval.approvedAt+500)=>s.f.ctx._checkDec17FreshManualPolicy734_(p,ap,at);
 assert.equal(intact(),true);
 assert.equal(intact({...policyBody,manualOnly:false}),false);
 assert.equal(intact({...policyBody,expectedSource:oldSource}),false);
 assert.equal(intact(policyBody,bound.approval,approval.expiresAt),false);
 assert.equal(intact(policyBody,{...bound.approval,impactSha:digest('different impact')}),false);
 const manualPolicyRef=s.f.record('joint-dec17-manual-publication-policy-734',policyBody);
 assert.equal(s.f.ctx._confirmedPortableEvidenceKind734_(cfg,manualPolicyRef),'joint-dec17-manual-publication-policy-734');
 assert.equal(s.f.ctx._confirmedBackupApprovalEdges734_(cfg,'joint-dec17-manual-publication-policy-734',policyBody)[0].sha,planRef.sha);

 const verify=(record)=>s.f.ctx._matchExactDec17FreshPublicationApproval734_(s.env,cfg,s.candidate,approval,record,s.ports);
 assert.equal(verify(bound.approval),true);
 assert.equal(verify({...bound.approval,candidateSha:digest('stale')}),false);
 assert.equal(bind({...approval,approvalReceipt:oldReceipt}).reason,'SEPARATE_PUBLICATION_APPROVAL_REQUIRED');
 assert.equal(bind({...approval,approvalReceipt:newReceipt}).reason,'SEPARATE_PUBLICATION_APPROVAL_REQUIRED');
 assert.equal(bind({...approval,scope:permit.scope}).reason,'FRESH_PUBLICATION_REQUEST');
 assert.equal(bind({...approval,expiresAt:approval.expiresAt+1}).reason,'FRESH_PUBLICATION_REQUEST');
 assert.equal(bind({...approval,manifestSha:digest('different archive')}).reason,'COMPLETED_BACKUP_BINDING');
 assert.equal(bind({...approval,expectedSource:oldSource}).reason,'FRESH_PUBLICATION_REQUEST');
 // The editor issuer wires the tested binder to immutable records, while
 // keeping execution separate. Run against an isolated in-memory owner port.
 const issued=[];
 const ctx=s.f.ctx,root='confirmed_install_'+cfg.epoch+'_',expected={sha:renew};
 const liveEnv={...s.env,now:()=>s.env.now(),get:k=>k==='confirmed_install_config_v1'?JSON.stringify(cfg):
  k===root+'control_ref'?JSON.stringify(expected):
  k===root+'market_source_plan_ref'?assert.fail('must not read the scheduled plan'):s.env.get(k),withUserLock:fn=>fn()};
 ctx._ownerControlRecordGasEnv1680_=()=>liveEnv;
 ctx._makeConfirmedInstalledOwnerPorts_=()=>({ownerIo:{withVerifiedReadFence:fn=>fn(),
  readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true}),
  openExternalBackup:()=>s.f.backup,readBackupPolicy:()=>({})}});
 ctx._makeConfirmedInputAuthority_=()=>({});ctx._confirmedInputGasPort_=()=>({});
 let builds=0;
 ctx._prepareJointScheduledLiveCandidate734_=(_e,_cfg,_a,x,d,_backup,_review,policy)=>{
  builds++;
  assert.equal(x.sha,expected.sha);assert.equal(d,date);
  assert.equal(policy.exactDec17ArchiveReplay,true);
  const scope=policy.dec17PublicationArchiveRead;
  assert.equal(scope.scope,'OWNER_EXACT_DEC17_PUBLICATION_ARCHIVE_READ_734');
  assert.deepEqual(clone(scope.planRef),clone(planRef));
  assert.deepEqual(clone(scope.expectedSource),clone(source));
  assert.equal(scope.expiresAt,approval.expiresAt);
  assert.equal(ctx._qualifyDec17PublicationArchiveRead734_(liveEnv,cfg,scope),true);
  assert.equal(ctx._qualifyDec17PublicationArchiveRead734_(liveEnv,cfg,{...scope,financialBasisSha:digest('altered basis')}),false);
  assert.ok(s.env.now()>acceptedAt+90000);
  return s.candidate;
 };
 ctx._jointDuePilotCashDates734_=()=>assert.fail('archived issuance must not use the scheduled pilot selector');
 ctx._makeDec17FreshPublicationPorts734_=()=>s.ports;
 ctx._issueJointCashRecord734_=(_e,_cfg,kind,fields)=>{issued.push(kind);return s.f.record(kind,fields);};
 const actualIssued=ctx._ownerIssueDec17FreshPublicationGas734_(approval);
 assert.equal(actualIssued.outcome,'JOINT_DEC17_MANUAL_PUBLICATION_APPROVAL_ISSUED_NOT_EXECUTED',actualIssued.reason);
 assert.equal(actualIssued.writerInvoked,false);
 assert.deepEqual(issued,['joint-dec17-manual-publication-policy-734','joint-dec17-execution-approval-734']);
 assert.equal(actualIssued.executionRequest.mode,'EXECUTE');
 assert.equal(actualIssued.executionRequest.sealRefs.manifest.sha,result.refs.manifest.sha);
 assert.equal(ctx._ownerIssueDec17FreshPublicationGas734_({...approval,approvalReceipt:newReceipt}).reason,'SEPARATE_PUBLICATION_APPROVAL_REQUIRED');
 assert.equal(ctx._ownerIssueDec17FreshPublicationGas734_({...approval,planRef}).reason,'FRESH_PUBLICATION_REQUEST');
 assert.equal(ctx._ownerIssueDec17FreshPublicationGas734_({...approval,manifestSha:digest('other archive')}).reason,'COMPLETED_BACKUP_BINDING');
 const readOriginal=s.ports.readRecord;
 s.ports.readRecord=(ref,kind)=>{
  const v=readOriginal(ref,kind);
  return kind==='joint-cash-evidence-734'?{...v,closeoutArchive:{archiveBasis:{planRef:{...planRef,sha:digest('wrong historical plan')}}}}:v;
 };
 assert.equal(ctx._ownerIssueDec17FreshPublicationGas734_(approval).reason,'ARCHIVED_MARKET_PLAN_BINDING');
 s.ports.readRecord=readOriginal;
 s.env.now=()=>approval.expiresAt;
 assert.equal(ctx._ownerIssueDec17FreshPublicationGas734_(approval).reason,'FRESH_PUBLICATION_REQUEST');
 assert.equal(builds,1);
 assert.equal(issued.length,2);
 assert.equal(verify(bound.approval),false);

 assert.deepEqual([...s.props.entries()],snapshot);
 assert.equal(s.f.writes(),after);

});

if(!new URL(import.meta.url).searchParams.has('operatingPortable'))test('common lineage overlay retains strict preexisting direct archive graph without new witness or date exemption',()=>{
 const f=fixture();vm.runInContext(readFileSync(new URL('./confirmed-c46-common-lineage734.gs.txt',import.meta.url),'utf8'),f.ctx);
 const manifest=f.manifest(),after=f.writes(),r=f.read(manifest);
 assert.equal(r.complete,true);assert.equal(r.readOnly,true);assert.equal(f.writes(),after);
 assert.equal(manifest.payload.lineageWitnesses,undefined);
 assert.ok(r.objects.some(x=>x.ref.sha===f.evidenceRef.sha));
});

test('common native financial archive version check reads only exact private Drive metadata',()=>{
 const folder='offline-private-folder-12345',id='offline-original-archive-12345',sha=digest('archive'),name='portfolio-backup-'+epoch+'-'+sha+'.json';
 let version='7',shared=false;const calls=[];
 const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({})},ScriptApp:{getOAuthToken:()=> 'offline-token'},
  UrlFetchApp:{fetch:(url,opts)=>{calls.push(url);assert.equal(opts.method,'get');assert.ok(!url.includes('alt=media'));
   const path=url.split('?')[0],x=path.endsWith('/'+folder)?{id:folder,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,spaces:['drive']}:
    {id,name,parents:[folder],ownedByMe:true,shared,trashed:false,spaces:['drive'],version};
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(x)};}}});
 vm.runInContext(readFileSync(new URL('./confirmed-c46-common-lineage734.gs.txt',import.meta.url),'utf8'),ctx);
 const port=ctx._confirmedInstalledOwnerGasEnv734_().openExternalBackup({folderId:folder}),ref={id,name,sha,version:'7'};
 assert.equal(port.verifyFinancialArchiveVersion(ref),true);assert.equal(calls.length,2);
 version='8';assert.equal(port.verifyFinancialArchiveVersion(ref),false);assert.equal(calls.length,3);
 assert.equal(port.verifyFinancialArchiveVersion({...ref,sha:digest('other')}),false);assert.equal(calls.length,3);
 shared=true;assert.throws(()=>port.verifyFinancialArchiveVersion(ref),/FILE_UNVERIFIED/);
});
