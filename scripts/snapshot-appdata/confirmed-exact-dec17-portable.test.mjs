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
 const plan=record('market-source-plan',{jobs:[{...job,handler:'runPortfolioMorningKrxBackfill0845',runDate:'2026-12-18',runDayStatus:'OPEN'}]});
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
 const closeResult=record('market-source-result',{planSha:plan.sha,source:edit.oldClose?oldSource:source,jobSha:hash('close job'),job:{kind:'CLOSE',date}});
 const kbResult=record('market-source-result',{planSha:plan.sha,source,jobSha:hash('kb job'),job:{kind:'NAV',code:'F00002'}});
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
 const predecessor={date:previous,expectedSource:oldSource,nextSource:source,publicationSha:hash('prior publication'),rowsSha:hash('prior rows')};
 const archiveBasis={date,archiveRef,inputRef:edit.inputRef?{...inputRef,...edit.inputRef}:inputRef,planRef:plan,predecessor,
  inputs:nonMarket.map(k=>[k,parts[k].sha,parts[k].sha])};
 const controlSha=hash('control');
 const anchor={date,mode:lane,previousDate:previous,archiveBasisSha:h(archiveBasis),publicationSha:predecessor.publicationSha,
  predecessorRowsSha:predecessor.rowsSha,currentSource:source,oldSource,controlSha,archiveSha,planSha:plan.sha};
 const continuity={mode:lane,date,verified:true,source,archiveSha,controlSha,proofSha:h(anchor),...edit.continuity};
 const closeoutArchive={date,capturedAt:Date.parse(date+'T00:02:00+09:00'),archiveRef,inputObjectSha:inputRef.sha,
  source,originalSource:oldSource,sourceRebinding:anchor,archiveBasis,components:parts};
 const references={closingPrices:[closeRef],fx:[fx,fxObservation],nav:[hanwha,kbExtract]};
 const bindings={closingPrices:[{...anchor,kind:'closingPrices',...(edit.oldClose?{}:{basis:'EXISTING_CURRENT_GENERATION_EXACT_EXTRACT'}),originalReceiptSha:closeResult.sha,replaySha:h(data.closingPrices)}],
  fx:[{...anchor,kind:'fx',basis:'EXISTING_CURRENT_GENERATION_EXACT_RECEIPT',originalReceiptSha:fx.sha,replaySha:h(data.fx)}],
  nav:[{...anchor,kind:'F00001',originalReceiptSha:hanwha.sha,rejectedScheduledReceiptSha:failed.sha,rejectedScheduledReceiptRef:failed,
   replaySha:h(data.nav.slice(0,1))}]};
 const proofs={}, evidence={};
 for(const kind of Object.keys(data)){
  const unchanged=nonMarket.includes(kind),refs=references[kind]||[archiveRef];
  const rebinding=bindings[kind]||[{...anchor,kind,originalReceiptSha:archiveRef.sha,replaySha:h([anchor.archiveBasisSha,parts[kind].sha])}];
  const proofSha=h({kind,date,source,refs,rebinding,...(unchanged?{continuitySha:continuity.proofSha}:{})});
  proofs[kind]={kind,date,refs,rebinding,status:unchanged?'UNCHANGED_VERIFIED':'CHANGED_VERIFIED',proofSha};
  evidence[kind]={asOf:date,revision:'joint-scheduled:'+proofSha,contentSha:h(data[kind])};
 }
 const candidateSha=h({date,source,controlSha,proofs,continuitySha:continuity.proofSha});
 const impactSha=hash('synthetic impact'),expiresAt=acceptedAt+8e5;
 const approval=record('joint-dec17-execution-approval-734',{
  date,scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_WRITE_734',ownerApproved:true,approvalReceipt:'issue734-comment-1234567',
  approvedAt:acceptedAt-1e4,expiresAt,policySha:policy.sha,controlSha,candidateSha,impactSha,expectedSource:source,...edit.approval});
 const extractRefs=Object.values(references).flat(),dataSha=h(data),evidenceSha=h(evidence);
 const evidenceRef=record('joint-cash-evidence-734',{date,policyRef:policy,controlSha,source,nextSource,acceptedAt,
  candidateSha,impactSha,proofs,continuity,closeoutArchive,extractRefs,dataSha,evidenceSha,executionApprovalRef:approval});
 const targets=[{date,route:'DEVICE',source:nextSource,confirmed:true,reviewSha:evidenceRef.sha}];
 const review=record('publication-review',{ownerReviewed:false,sourceEvidenceVerified:true,approvalOrigin:'JOINT_CASH_SCHEDULED_OWNER_POLICY',
  data,evidence,targets,expectedSource:source,expiresAt,
  policyApproval:{lane,sourceKind:'JOINT_CASH',date,archiveProofSha:continuity.proofSha,expectedSource:source,nextSource,acceptedAt,
   planSha:plan.sha,policyRef:policy,executionApprovalRef:approval,jointEvidenceRef:evidenceRef,controlSha,candidateSha,impactSha,
   extractRefs,dataSha,evidenceSha,targetsSha:h(targets)}});
 const io={hash:ioHash,hashBase64:x=>hash(Buffer.from(x,'base64')),assertStable(){},
  roots:[review],read:r=>objects.get(r.id),resolveMarketReceipt:(jobSha,sha)=>jobSha===hash('kb job')&&sha===kbResult.sha?kbResult:jobSha===hash('close job')&&sha===closeResult.sha?closeResult:null};
 const backup={create(name,text){const id='offline-backup-object-'+(++writes);
  archiveFiles.set(id,{name,text});return {id,name};},read:r=>archiveFiles.get(r.id)};
 const write=()=>ctx._writeConfirmedPortableEvidencePlan734_(cfg,hash('damaged-day future archive'),{source:nextSource},backup,io,
  ctx._confirmedPortableEvidencePlan734_(cfg,io.roots,io));
 const read=manifest=>ctx._openConfirmedPortableEvidence734_(cfg,manifest,backup,io);
 return {ctx,io,backup,write,read,archiveFiles,failed,approval,hanwha,review,evidenceRef,
  writes:()=>writes,manifest:()=>JSON.parse(backup.read(write().ref).text),archiveRef};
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
 const f=fixture({oldClose:true});
 assert.equal(f.read(f.manifest()).complete,true);
});
