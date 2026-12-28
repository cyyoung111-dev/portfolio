import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const ctx=vm.createContext({});
vm.runInContext(['confirmed-input-manifest','confirmed-source-publication','confirmed-regular-operations'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
const clone=v=>JSON.parse(JSON.stringify(v));
function fixture(){
 const date='2026-12-10',data={ledger:[],nav:[],fundUnits:[['F00001','Fund','HANWHA_2045_CRPE','2026-01-01',2000,'']],closingPrices:[],fx:[],referenceData:{codeRows:[['F00001','Fund','펀드','','KRW','KRX']],settings:{}}};
 const schema={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const inputs=Object.fromEntries(Object.entries(data).map(([n,v])=>[n,{revision:'r1',schema:schema[n],origin:'synthetic',asOf:date,marketDates:{KRX:date,US:date,FX:date},confirmed:true,contentSha:hash(ctx._confirmedInputCanonical_(v)),data:v}]));
 const prior={generation:1,calculationVersion:'gas-history-source-954fd4ae-r2',inputs},rows=[{date,nav:1830.63}];
 const file={code:'F00001',provider:'HANWHA_2045_CRPE',classCode:'C-RPe',instrumentId:'008942',rows,rawSha:hash('synthetic raw'),receiptSha:hash('approved file'),normalizedSha:hash(ctx._confirmedInputCanonical_(rows)),expectedSource:ctx._confirmedInputManifest_(prior,hash).source,approvedCorrections:[]};
 return {prior,file,date};
}
test('official file supply calculates units/valuation from captured history and preserves other sources',()=>{
 const f=fixture(),p=ctx._prepareConfirmedOfficialNavFile_(f.prior,f.file,hash,f.date);
 assert.equal(p.outcome,'READY');assert.equal(p.prepared.bundle.generation,2);
 const row=p.data.nav[0];assert.equal(row[3],1830.63);assert.equal(row[5],2000);assert.equal(row[6],3661);
 assert.equal(p.prepared.bundle.inputs.ledger.contentSha,f.prior.inputs.ledger.contentSha);
 assert.equal(f.prior.inputs.nav.data.length,0);
 const current=p.prepared.bundle,file={...f.file,expectedSource:p.prepared.source};
 assert.equal(ctx._prepareConfirmedOfficialNavFile_(current,file,hash,f.date).outcome,'UNCHANGED');
 assert.throws(()=>ctx._prepareConfirmedOfficialNavFile_(f.prior,{...f.file,instrumentId:'AP399'},hash,f.date),/EVIDENCE/);
 const corrected=clone(file);corrected.rows[0].nav=1840;corrected.normalizedSha=hash(ctx._confirmedInputCanonical_(corrected.rows));
 assert.throws(()=>ctx._prepareConfirmedOfficialNavFile_(current,corrected,hash,f.date),/CORRECTION_APPROVAL/);
 const replacement=Array.from(row);replacement[3]=1840;replacement[6]=3680;
 corrected.approvedCorrections=[{date:f.date,oldRowSha:hash(ctx._confirmedInputCanonical_(row)),newRowSha:hash(ctx._confirmedInputCanonical_(replacement))}];
 assert.equal(ctx._prepareConfirmedOfficialNavFile_(current,corrected,hash,f.date).data.nav[0][6],3680);
});
test('regular schedule uses actual legacy times, binds exact inventory, refuses duplicates and partial retry',()=>{
 const plan=clone(ctx.CONFIRMED_REGULAR_SCHEDULES_??vm.runInContext('CONFIRMED_REGULAR_SCHEDULES_',ctx));
 const cfg={epoch:'synthetic-schedules',triggers:{}},records=[];let saved=null;
 const io={withVerifiedReadFence:fn=>fn(),readScheduleApproval:()=>({plan,backupEnabled:false})};
 const clock={inventory:()=>records.slice(),create(row){const t={uid:'uid-'+records.length,handler:row.handler,eventType:'CLOCK',source:''};records.push(t);return t;},persist:v=>{saved=v;}};
 assert.equal(plan.find(r=>r.handler.includes('2240')).hour,23);assert.equal(plan.find(r=>r.handler.includes('0010')).minute,30);
 assert.equal(ctx._installConfirmedRegularSchedules_(cfg,io,clock).installed,7);assert.equal(Object.keys(saved.triggers).length,7);
 assert.throws(()=>ctx._installConfirmedRegularSchedules_(cfg,io,clock),/NOT_EMPTY_OR_APPROVED/);
 const broken=[];saved=null;const bad={inventory:()=>broken,create(row){if(broken.length===1)throw Error('lost create');const t={uid:'uid',handler:row.handler,eventType:'CLOCK',source:''};broken.push(t);return t;},persist:v=>{saved=v;}};
 assert.throws(()=>ctx._installConfirmedRegularSchedules_(cfg,io,bad),/lost create/);
 assert.equal(saved,null);assert.throws(()=>ctx._installConfirmedRegularSchedules_(cfg,io,bad),/NOT_EMPTY_OR_APPROVED/);
});

test('destination authority evidence must bind actual fence and cannot rely on old process count alone',()=>{
 const sha=hash('source-fence'),proof={legacyExcluded:true,exclusionScope:'DESTINATION_AUTHORITY',activeLegacyWriters:null,
  activeDestinationLegacyWriters:0,destinationAppIsolated:true,legacyCredentialRejected:true,legacyIngressClosed:true,
  externalWritersBlocked:true,sourceFenceSha:sha,isolationEvidenceSha:hash('isolation'),ingressEvidenceSha:hash('ingress')};
 assert.equal(ctx._confirmedLegacyExclusionValid_(proof,sha),true);
 assert.equal(ctx._confirmedLegacyExclusionValid_({...proof,activeDestinationLegacyWriters:1},sha),false);
 assert.equal(ctx._confirmedLegacyExclusionValid_({...proof,legacyIngressClosed:false},sha),false);
 assert.equal(ctx._confirmedLegacyExclusionValid_(proof,hash('other')),false);
 assert.equal(ctx._confirmedLegacyExclusionValid_({legacyExcluded:true,activeLegacyWriters:null},sha),false);
 assert.equal(ctx._confirmedLegacyExclusionValid_({legacyExcluded:true,activeLegacyWriters:0},sha),true);
});

test('scheduled backup reports only verified archive evidence, never private bytes or IDs',()=>{
 const logs=[],ctx2=vm.createContext({console:{log:s=>logs.push(JSON.parse(s))}});
 vm.runInContext(['confirmed-input-manifest','confirmed-regular-operations'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx2);
 const head={head:{revision:9,id:'PRIVATE_FILE_ID'},source:{sourceGeneration:6,manifestSha:hash('source')},snapshotGeneration:4,pending:false};
 const result={head:clone(head.head),archiveSha:hash('archive'),backupReadback:true,restoreReadOnly:true,privateData:'PRIVATE_BACKUP_BYTES'};
 let calls=0,saveError=null;
 ctx2._confirmExistingSnapshotTrigger_=()=>{};
 ctx2._saveConfirmedPortableBackup_=(_authority,_seed,expected)=>{calls++;assert.deepEqual(clone(expected),head.head);if(saveError)throw saveError;return clone(result);};
 const io={withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),
  readBackupPolicy:()=>({seed:{}}),openExternalBackup:()=>({}),now:()=>Date.parse('2026-12-14T13:30:00Z'),hash};
 const invoke=()=>ctx2._runConfirmedScheduledBackup_({},io,{inspect:()=>clone(head)},{});
 const receipt=clone(invoke());
 assert.deepEqual(receipt,{kind:'CONFIRMED_PORTABLE_BACKUP_VERIFIED',finishedAt:'2026-12-14T13:30:00.000Z',
  archiveSha:result.archiveSha,headRevision:9,sourceGeneration:6,sourceManifestSha:head.source.manifestSha,
  snapshotGeneration:4,backupReadback:true,restoreReadOnly:true});
 assert.deepEqual(logs,[receipt]);assert.equal(calls,1);
 assert.doesNotMatch(JSON.stringify(logs),/PRIVATE_FILE_ID|PRIVATE_BACKUP_BYTES/);
 for(const k of ['backupReadback','restoreReadOnly']){
  result[k]=false;
  assert.throws(invoke,/BACKUP_RECEIPT_UNVERIFIED/);
  result[k]=true;
 }
 result.head.revision=10;assert.throws(invoke,/BACKUP_RECEIPT_UNVERIFIED/);result.head.revision=9;
 saveError=Error('CONFIRMED_BACKUP_EXTERNAL_READBACK');assert.throws(invoke,/BACKUP_EXTERNAL_READBACK/);
 saveError=null;head.pending=true;const before=calls;assert.throws(invoke,/BACKUP_PENDING/);assert.equal(calls,before);
 assert.equal(logs.length,1,'failed or uncertain backup must never emit success');
});

function evidenceFixture(){
 vm.runInContext(readFileSync(new URL('./confirmed-portable-backup.gs.txt',import.meta.url),'utf8'),ctx);
 const cfg={epoch:'fixture-evidence',projectId:'fixture-project',cloudAppId:'fixture-cloud',packageSha:hash('package')};
 const source={sourceGeneration:6,manifestSha:hash('source')},records=new Map(),outside=new Map();
 let created=0,stable=true,resolve=true,tail=0;
 const put=(kind,v)=>{
  const a=kind==='market-raw'?{epoch:cfg.epoch,projectId:cfg.projectId,...v}:{...cfg,...v,kind};
  const text=JSON.stringify(a),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';
  const ref={id:'fixture-'+sha.slice(0,16),sha,name};records.set(ref.id,{name,text});return ref;
 };
 const blob=Buffer.from('official source bytes'),raw=put('market-raw',{meta:{rawSha:hash(blob)},base64:blob.toString('base64')});
 const job=hash('job');
 const result=put('market-source-result',{result:{retained:[{ref:JSON.stringify(raw),rawSha:hash(blob)}]}});
 const replay=put('market-source-replay',{receiptSha:result.sha,jobSha:job});
 const extract=put('market-date-extract',{replayRef:replay});
 const policy=put('rolling-domestic-policy-734',{}),review=put('publication-review',{policyApproval:{policyRef:policy,extractRefs:[extract]}});
 const dividend=put('dividend-history',{rows:[[1,2]]});
 const io={roots:[review,dividend],hash,hashBase64:b=>hash(Buffer.from(b,'base64')),read:r=>records.get(r.id),
  resolveMarketReceipt:(k,d)=>resolve&&k===job&&d===result.sha?result:null,
  assertStable:()=>{tail++;if(!stable)throw Error('DATA_DRIFT');}};
 const store={create(name,text){const old=outside.get(name);
  if(old){assert.equal(old.text,text);return old.ref;}
  if(name.includes('-manifest-'))assert.ok(tail>=2);
  const ref={id:'outside-'+hash(name).slice(0,14),name};outside.set(name,{text,ref});created++;return ref;
 },read(r){const o=outside.get(r.name);return {name:r.name,text:o.text};}};
 const run=(archive=hash('finance'))=>ctx._saveConfirmedPortableEvidence734_(cfg,archive,{source},store,io);
 return {run,store,outside,records,created:()=>created,raw,put,io,cfg,change:()=>{stable=false;},unmap:()=>{resolve=false;}};
}
test('unselected domestic activation independently preserves its policy, calendar and both plans',()=>{
 const f=evidenceFixture(),policy=f.put('rolling-domestic-policy-734',{}),
  calendar=f.put('rolling-domestic-calendar-review-734',{}),old=f.put('market-source-plan',{}),
  approval=f.put('rolling-domestic-plan-approval-734',{policyRef:policy,calendarRef:calendar,expectedActivePlanRef:old}),
  next=f.put('market-source-plan',{rollingApproval:{policyRef:policy,calendarRef:calendar,approvalRef:approval}}),
  activation=f.put('rolling-domestic-activation-734',{policyRef:policy,calendarRef:calendar,expectedActivePlanRef:old,nextPlanRef:next});
 f.io.roots=[activation];
 const result=f.run(),manifest=JSON.parse([...f.outside.values()].find(x=>x.ref.name.endsWith(result.manifestSha+'.json')).text);
 assert.equal(result.objects,6);assert.equal(manifest.payload.approvalGraphVersion,1);
 f.records.clear();
 const restored=ctx._openConfirmedPortableEvidence734_(f.cfg,manifest,f.store,{...f.io,read(){throw Error('live source forbidden');}});
 assert.deepEqual(Array.from(restored.objects,r=>r.ref.sha).sort(),[activation,old,next,policy,calendar,approval].map(r=>r.sha).sort());
 const broken=clone(manifest);broken.payload.refs=broken.payload.refs.filter(r=>r.original.sha!==next.sha);
 broken.sha=hash(ctx._confirmedInputCanonical_(broken.payload));
 assert.throws(()=>ctx._openConfirmedPortableEvidence734_(f.cfg,broken,f.store,f.io),/EVIDENCE_RESTORE/);
 // Old manifests remain readable under their original contract.
 delete broken.payload.approvalGraphVersion;broken.sha=hash(ctx._confirmedInputCanonical_(broken.payload));
 assert.equal(ctx._openConfirmedPortableEvidence734_(f.cfg,broken,f.store,f.io).objects.length,5);
});
test('portable evidence preserves referenced RAW, policy and dividend files incrementally with exact readback',()=>{
 const f=evidenceFixture(),a=f.run();
 assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(a.objects,7);
 assert.equal(f.created(),8);assert.equal(f.run().manifestSha,a.manifestSha);assert.equal(f.created(),8);
 const m=f.run(hash('next core archive same covered source'));
 assert.notEqual(m.manifestSha,a.manifestSha);assert.equal(f.created(),9);
 const raw=[...f.outside.values()].find(v=>v.ref.name.endsWith(f.raw.sha+'.json'));
 assert.equal(hash(raw.text),f.raw.sha);assert.equal(a.readOnly,true);
 const saved=[...f.outside.values()].find(x=>x.ref.name.endsWith(a.manifestSha+'.json'));
 f.records.clear(); // External read-only recovery does not contact AppData.
 const restore=ctx._openConfirmedPortableEvidence734_(f.cfg,JSON.parse(saved.text),f.store,f.io);
 assert.equal(restore.objects.length,7);assert.equal(restore.complete,true);assert.equal(restore.routeChanged,false);
 assert.equal(hash(restore.objects.find(x=>x.ref.sha===f.raw.sha).text),f.raw.sha);
 f.outside.delete(raw.ref.name);
 assert.throws(()=>ctx._openConfirmedPortableEvidence734_(f.cfg,JSON.parse(saved.text),
  {read:r=>f.outside.has(r.name)?f.store.read(r):null},f.io),/EVIDENCE_RESTORE/);
});
test('portable evidence never resolves changed receipts as originals, archives good branches as partial, and stops unsafe input before writing',()=>{
 const f=evidenceFixture();f.unmap();const a=f.run();
 assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(a.missingSources,1);
 const bad=evidenceFixture();bad.records.get(bad.raw.id).text+=' ';
 assert.throws(()=>bad.run(),/EVIDENCE_HASH/);assert.equal(bad.created(),0);
 const secret=evidenceFixture();secret.io.roots.push(secret.put('market-source-plan',{password:'do not archive'}));
 assert.throws(()=>secret.run(),/EVIDENCE_CREDENTIAL/);assert.equal(secret.created(),0);
 const drift=evidenceFixture();drift.change();assert.throws(()=>drift.run(),/DATA_DRIFT/);assert.equal(drift.created(),0);
 const mismatch=evidenceFixture(),old=mismatch.store.read;
 mismatch.store.read=r=>({...old(r),text:'bad'});
 assert.throws(()=>mismatch.run(),/EVIDENCE_READBACK/);
 assert.equal([...mismatch.outside.keys()].some(k=>k.includes('-manifest-')),false);
});

test('portable evidence uncertainty does not replace the independently verified primary backup receipt',()=>{
 const logs=[],src=readFileSync(new URL('./confirmed-regular-operations.gs.txt',import.meta.url),'utf8');
 let locked=false,supplementAttempted=false;
 const sc=vm.createContext({_confirmedInputCanonical_:JSON.stringify,
  _confirmExistingSnapshotTrigger_:(_cfg,event,handler)=>{assert.equal(event.triggerUid,'existing-clock');assert.equal(handler,'runConfirmedPortableBackup2230');},
  _saveConfirmedPortableBackup_:(_authority,_seed,head)=>({head,archiveSha:hash('core'),backupReadback:true,restoreReadOnly:true}),
  _saveConfirmedPortableEvidence734_:()=>{assert.equal(locked,false);supplementAttempted=true;throw Error('fixture private evidence error');},
  console:{log:s=>logs.push(JSON.parse(s))}});
 vm.runInContext(src,sc);
 const io={withVerifiedReadFence:f=>{locked=true;try{return f();}finally{locked=false;}},readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),
  readBackupPolicy:()=>({seed:{}}),openExternalBackup:()=>({}),readBackupEvidenceCapture:()=>({roots:[]}),
  hash,now:()=>Date.parse('2026-12-14T22:30:00+09:00')};
 const h={head:{revision:20},source:{sourceGeneration:6,manifestSha:hash('source')},snapshotGeneration:15,pending:false};
 const r=sc._runConfirmedScheduledBackup_({},io,{inspect:()=>h},{triggerUid:'existing-clock'});
 assert.equal(r.kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');assert.equal(r.restoreReadOnly,true);assert.equal(supplementAttempted,true);
 assert.equal(logs[0].kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');
 assert.deepEqual(logs[1],{kind:'CONFIRMED_PORTABLE_EVIDENCE_HELD',sourceGeneration:6,phase:'SUPPLEMENT',failureCode:'UNCLASSIFIED'});
 io.readBackupEvidenceCapture=()=>{throw Error('CONFIRMED_PORT_BACKUP_EVIDENCE_POLICY');};
 supplementAttempted=false;
 assert.equal(sc._runConfirmedScheduledBackup_({},io,{inspect:()=>h},{triggerUid:'existing-clock'}).kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');
 assert.equal(supplementAttempted,false);
 assert.deepEqual(logs[3],{kind:'CONFIRMED_PORTABLE_EVIDENCE_HELD',sourceGeneration:6,phase:'CAPTURE',failureCode:'CONFIRMED_PORT_BACKUP_EVIDENCE_POLICY'});
 io.readBackupEvidenceCapture=()=>({roots:[]});
 sc._saveConfirmedPortableEvidence734_=()=>{throw Error('CONFIRMED_EVIDENCE_RAW_HASH');};
 sc._runConfirmedScheduledBackup_({},io,{inspect:()=>h},{triggerUid:'existing-clock'});
 assert.equal(logs[5].failureCode,'CONFIRMED_EVIDENCE_RAW_HASH');
 assert.equal(logs[5].phase,'SUPPLEMENT');
 sc._saveConfirmedPortableEvidence734_=()=>{throw Error('CONFIRMED_EVIDENCE_RAW_HASH:private-file');};
 sc._runConfirmedScheduledBackup_({},io,{inspect:()=>h},{triggerUid:'existing-clock'});
 assert.equal(logs[7].failureCode,'UNCLASSIFIED');
 assert.equal(logs.filter(v=>v.kind==='CONFIRMED_PORTABLE_BACKUP_VERIFIED').length,4);
 assert.doesNotMatch(JSON.stringify(logs),/private-file/);
 assert.ok(!JSON.stringify(logs).includes('private evidence error'));
});

test('scheduled backup retains existing evidence history even when the live pending inventory is empty',()=>{
 const logs=[],src=readFileSync(new URL('./confirmed-regular-operations.gs.txt',import.meta.url),'utf8');
 let cycles=0,legacy=0;
 const sc=vm.createContext({_confirmedInputCanonical_:JSON.stringify,
  _confirmExistingSnapshotTrigger_:()=>{},
  _saveConfirmedPortableBackup_:(_authority,_seed,head)=>({head,archiveSha:hash('core'),backupReadback:true,restoreReadOnly:true}),
  _runConfirmedPortableEvidenceCycle734_:(_cfg,_sha,_head,_store,io)=>{cycles++;assert.equal(io.pendingMarketReceipts.length,0);assert.ok(io.checkpointRef);return {kind:'cycle'};},
  _saveConfirmedPortableEvidence734_:()=>{legacy++;return {kind:'legacy'};},
  console:{log:s=>logs.push(JSON.parse(s))}});
 vm.runInContext(src,sc);
 let checkpointRef={id:'external-ref',name:'checkpoint',sha:hash('checkpoint')};
 const io={withVerifiedReadFence:f=>f(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),
  readBackupPolicy:()=>({seed:{}}),openExternalBackup:()=>({verifyEvidenceVersions:()=>true}),
  readBackupEvidenceCapture:()=>({roots:[],pendingMarketReceipts:[],checkpointRef,publishCheckpoint:()=>{}}),
  hash,now:()=>Date.parse('2026-12-15T22:30:00+09:00')};
 const h={head:{revision:20},source:{sourceGeneration:6,manifestSha:hash('source')},snapshotGeneration:15,pending:false};
 const run=()=>sc._runConfirmedScheduledBackup_({},io,{inspect:()=>h},{});
 assert.equal(run().kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');assert.equal(cycles,1);assert.equal(legacy,0);
 checkpointRef=null;run();assert.equal(cycles,1);assert.equal(legacy,1);
});
test('evidence limit counts unique objects rather than duplicate graph edges',()=>{
 const f=evidenceFixture(),roots=Array.from({length:88},(_,i)=>f.put('dividend-history',{rows:[[i]]}));
 f.io.roots=[...roots,roots[0],roots[87]];
 let reads=0;const read=f.io.read;f.io.read=r=>{reads++;return read(r);};
 const plan=ctx._confirmedPortableEvidencePlan734_(f.cfg,f.io.roots,f.io);
 assert.equal(plan.objects.length,88);assert.equal(reads,88);
 f.io.roots.push(f.put('dividend-history',{rows:[[88]]}));
 assert.throws(()=>ctx._confirmedPortableEvidencePlan734_(f.cfg,f.io.roots,f.io),/EVIDENCE_BOUND/);
 assert.equal(reads,176);assert.equal(f.created(),0);
 f.io.roots=[...roots,{...roots[0],id:'fixture-collision-123456789'}];
 assert.throws(()=>ctx._confirmedPortableEvidencePlan734_(f.cfg,f.io.roots,f.io),/EVIDENCE_COLLISION/);
});

test('pending verified RAW is backed up without claiming financial publication',()=>{
 const f=evidenceFixture(),job={kind:'NAV',code:'fixture'},jobSha=hash(ctx._confirmedInputCanonical_(job));
 const raw=f.put('market-raw',{meta:{rawSha:hash('unpublished')},base64:Buffer.from('unpublished').toString('base64')});
 const result=f.put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,confirmed:false,
  sourceEvidenceVerified:false,result:{retained:[{ref:JSON.stringify(raw),rawSha:hash('unpublished')}]}});
 f.io.pendingMarketReceipts=[{jobSha,ref:result}];
 const first=f.run();assert.equal(first.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(first.objects,9);
 const m=[...f.outside.values()].find(x=>x.ref.name.endsWith(first.manifestSha+'.json'));
 f.records.clear();
 const restore=ctx._openConfirmedPortableEvidence734_(f.cfg,JSON.parse(m.text),f.store,f.io);
 assert.equal(hash(restore.objects.find(x=>x.ref.sha===raw.sha).text),raw.sha);
 assert.equal(restore.routeChanged,false);
});
test('unpublished branch with corrupted RAW stays out and the published backup remains recoverable',()=>{
 const f=evidenceFixture(),job={kind:'CLOSE',date:'2026-12-14'},jobSha=hash(ctx._confirmedInputCanonical_(job));
 const raw=f.put('market-raw',{meta:{rawSha:hash('valid')},base64:Buffer.from('wrong').toString('base64')});
 const result=f.put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,confirmed:false,
  sourceEvidenceVerified:false,result:{retained:[{ref:JSON.stringify(raw),rawSha:hash('valid')}]}});
 f.io.pendingMarketReceipts=[{jobSha,ref:result}];
 const a=f.run();assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(a.objects,7);assert.equal(a.missingSources,1);
 assert.ok(![...f.outside.keys()].some(n=>n.endsWith(result.sha+'.json')||n.endsWith(raw.sha+'.json')));
});

test('unpublished receipt cannot displace previously covered evidence at the capacity boundary',()=>{
 const f=evidenceFixture(),job={kind:'NAV',code:'fixture'},jobSha=hash(ctx._confirmedInputCanonical_(job));
 f.io.roots=Array.from({length:87},(_,i)=>f.put('dividend-history',{rows:[[i]]}));
 const result=f.put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,confirmed:false,
  sourceEvidenceVerified:false,result:{retained:[{ref:JSON.stringify(f.raw),rawSha:hash('official source bytes')}]}});
 f.io.pendingMarketReceipts=[{jobSha,ref:result}];
 const a=f.run();assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(a.objects,87);assert.equal(a.missingSources,1);
 assert.ok(![...f.outside.keys()].some(n=>n.endsWith(result.sha+'.json')||n.endsWith(f.raw.sha+'.json')));
});

test('receipt RAW hash must bind to exact stored bytes even for already visited objects',()=>{
 const f=evidenceFixture(),job={kind:'NAV',code:'fixture'},jobSha=hash(ctx._confirmedInputCanonical_(job));
 const raw=f.put('market-raw',{meta:{rawSha:hash('actual')},base64:Buffer.from('actual').toString('base64')});
 const result=ref=>f.put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,confirmed:false,
  sourceEvidenceVerified:false,result:{retained:[{ref:JSON.stringify(ref),rawSha:hash('different')}]}}); 
 f.io.pendingMarketReceipts=[{jobSha,ref:result(raw)}];
 const a=f.run();assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(a.objects,7);
 assert.ok(![...f.outside.keys()].some(n=>n.endsWith(raw.sha+'.json')));
 f.io.pendingMarketReceipts=[{jobSha,ref:result(f.raw)}];
 const b=f.run();assert.equal(b.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(b.objects,7);
 assert.equal(b.missingSources,1);
 f.io.roots.push(result(raw));f.io.pendingMarketReceipts=[];
 assert.throws(()=>ctx._confirmedPortableEvidencePlan734_(f.cfg,f.io.roots,f.io),/EVIDENCE_RAW_BINDING/);
});

test('offline evidence recovery rejects missing or mismatched receipt RAW edges without live reads',()=>{
 const f=evidenceFixture(),first=f.run();
 const saved=[...f.outside.values()].find(x=>x.ref.name.endsWith(first.manifestSha+'.json'));
 const archive=JSON.parse(saved.text),rehash=p=>({payload:p,sha:hash(ctx._confirmedInputCanonical_(p))});
 const rawEntry=archive.payload.refs.find(x=>x.kind==='market-raw');
 const receiptEntry=archive.payload.refs.find(x=>x.kind==='market-source-result');
 const receipt=JSON.parse(f.store.read(receiptEntry.archived).text);
 // Simulate a legacy individually valid receipt with a different claimed RAW digest.
 receipt.result.retained[0].rawSha=hash('wrong receipt digest');
 const bad=f.put('market-source-result',receipt),badText=f.records.get(bad.id).text;
 const name='portfolio-evidence-object-'+f.cfg.epoch+'-'+bad.sha+'.json';
 const archived=f.store.create(name,badText);
 const mismatched=rehash({...archive.payload,refs:archive.payload.refs.map(x=>x===receiptEntry?{original:bad,kind:x.kind,archived}:x)});
 const missing=rehash({...archive.payload,refs:archive.payload.refs.filter(x=>x!==rawEntry)});
 f.records.clear();
 f.io.read=()=>{throw Error('LIVE_READ_FORBIDDEN');};
 let reads=0;const outside={read:r=>{reads++;return f.store.read(r);}};
 const good=ctx._openConfirmedPortableEvidence734_(f.cfg,archive,outside,f.io);
 assert.equal(good.complete,true);assert.equal(reads,archive.payload.refs.length);
 assert.throws(()=>ctx._openConfirmedPortableEvidence734_(f.cfg,missing,outside,f.io),/EVIDENCE_RESTORE/);
 assert.throws(()=>ctx._openConfirmedPortableEvidence734_(f.cfg,mismatched,outside,f.io),/EVIDENCE_RESTORE/);
});

test('external backup port reads new and reused media once and never overwrites a conflict',()=>{
 const src=readFileSync(new URL('./confirmed-installed-owner-ports.gs.txt',import.meta.url),'utf8');
 const start=src.indexOf(' function openExternalBackup(policy){'),end=src.indexOf(' const receiptName=',start);
 assert.ok(start>=0&&end>start);
 const folder='fixture-folder-123456',id='fixture-file-12345678',name='portfolio-backup-fixture-epoch-'+hash('x')+'.json';
 let record=null,media=0,posts=0,shared=false;
 const sc=vm.createContext({hash,Utilities:{getUuid:()=> 'uuid'},get(path){
  if(path.startsWith('/drive/v3/files/'+folder+'?'))return JSON.stringify({id:folder,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,spaces:['drive']});
  if(path.startsWith('/drive/v3/files?'))return JSON.stringify({files:record?[{id,name}]:[],incompleteSearch:false});
  if(path.endsWith('?alt=media')){media++;return record;}
  if(path.startsWith('/drive/v3/files/'+id+'?'))return JSON.stringify({id,name,parents:[folder],ownedByMe:true,shared,trashed:false,spaces:['drive']});
  throw Error('unexpected GET');
 },call(method){assert.equal(method,'post');posts++;record='exact';return JSON.stringify({id,name});}});
 const open=vm.runInContext(src.slice(start,end)+'\nopenExternalBackup',sc),store=open({folderId:folder});
 assert.equal(store.findFinancialArchive('fixture-epoch',hash('x')),null);assert.equal(posts,0);assert.equal(media,0);
 assert.equal(store.createVerified(name,'exact').stored.text,'exact');assert.equal(posts,1);assert.equal(media,1);
 const found=store.findFinancialArchive('fixture-epoch',hash('x'));assert.equal(found.id,id);assert.equal(found.name,name);assert.equal(found.sha,hash('x'));assert.equal(media,1);assert.equal(posts,1);
 assert.equal(store.createVerified(name,'exact').stored.text,'exact');assert.equal(posts,1);assert.equal(media,2);
 assert.throws(()=>store.createVerified(name,'different'),/BACKUP_CONFLICT/);assert.equal(posts,1);assert.equal(media,3);
 shared=true;assert.throws(()=>store.findFinancialArchive('fixture-epoch',hash('x')),/BACKUP_FILE_UNVERIFIED/);assert.throws(()=>store.createVerified(name,'exact'),/BACKUP_FILE_UNVERIFIED/);assert.equal(media,3);
});
test('supplement uses combined actual readback without second download or fallback after uncertainty',()=>{
 const f=evidenceFixture(),base=f.store;
 let combined=0,reads=0;
 const store={create(){throw Error('FALLBACK_FORBIDDEN');},read(){throw Error('DUPLICATE_READ');},
  createVerified(name,text){combined++;const ref=base.create(name,text);reads++;return {ref,stored:base.read(ref)};}};
 const a=ctx._saveConfirmedPortableEvidence734_(f.cfg,hash('finance'),{source:{sourceGeneration:6,manifestSha:hash('source')}},store,f.io);
 assert.equal(a.objects,7);assert.equal(combined,8);assert.equal(reads,8);
 store.createVerified=()=>null;
 assert.throws(()=>ctx._saveConfirmedPortableEvidence734_(f.cfg,hash('finance'),{source:{sourceGeneration:6,manifestSha:hash('source')}},store,f.io),/EVIDENCE_READBACK/);
});

test('external evidence batches exact existing names, rechecks misses and rejects ambiguous or unsafe reuse',()=>{
 const src=readFileSync(new URL('./confirmed-installed-owner-ports.gs.txt',import.meta.url),'utf8');
 const start=src.indexOf(' function openExternalBackup(policy){'),end=src.indexOf(' const receiptName=',start);
 const folder='fixture-folder-123456',epoch='fixture-evidence',files=new Map();
 const name=x=>'portfolio-evidence-object-'+epoch+'-'+hash(x)+'.json';
 const add=x=>{const ref={id:'fixture-file-'+hash(x).slice(0,18),name:name(x),text:x};files.set(ref.name,ref);return ref;};
 const existing=Array.from({length:8},(_,i)=>add('evidence-'+i));
 let lists=0,media=0,posts=0,ambiguous=false,shared=false;
 const sc=vm.createContext({hash,Utilities:{getUuid:()=> 'uuid'},get(path){
  if(path.startsWith('/drive/v3/files/'+folder+'?'))return JSON.stringify({id:folder,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,spaces:['drive']});
  if(path.startsWith('/drive/v3/files?')){
   lists++;
   const query=decodeURIComponent(path.split('&q=')[1]);
   const refs=[...files.values()].filter(f=>query.includes("name = '"+f.name+"'")).map(({id,name})=>({id,name}));
   if(ambiguous&&refs.length)refs.push(refs[0]);
   return JSON.stringify({files:refs,incompleteSearch:false});
  }
  const f=[...files.values()].find(f=>path.startsWith('/drive/v3/files/'+f.id+'?'));
  if(!f)throw Error('unexpected GET');
  if(path.endsWith('?alt=media')){media++;return f.text;}
  return JSON.stringify({id:f.id,name:f.name,parents:[folder],ownedByMe:true,shared,trashed:false,spaces:['drive']});
 },call(){posts++;throw Error('WRITE_FORBIDDEN');}});
 const open=vm.runInContext(src.slice(start,end)+'\nopenExternalBackup',sc),store=open({folderId:folder});
 store.prepareExistingEvidence(existing.map(x=>x.name));
 for(const f of existing)assert.equal(store.createVerified(f.name,f.text).stored.text,f.text);
 assert.equal(lists,1);assert.equal(media,8);assert.equal(posts,0);
 const missing=name('arrived-late');store.prepareExistingEvidence([missing]);add('arrived-late');
 assert.equal(store.createVerified(missing,'arrived-late').stored.text,'arrived-late');
 assert.equal(lists,3,'batch miss must query the exact name again');assert.equal(posts,0);
 ambiguous=true;assert.throws(()=>store.prepareExistingEvidence([existing[0].name]),/BACKUP_AMBIGUOUS/);ambiguous=false;
 store.prepareExistingEvidence([existing[0].name]);shared=true;
 assert.throws(()=>store.createVerified(existing[0].name,existing[0].text),/BACKUP_FILE_UNVERIFIED/);assert.equal(posts,0);
 assert.throws(()=>store.prepareExistingEvidence([existing[0].name,existing[0].name]),/EVIDENCE_LOOKUP/);
});
test('supplement groups object lookups without caching financial archive or manifest names',()=>{
 const f=evidenceFixture(),base=f.store,groups=[];
 f.io.roots.push(...Array.from({length:10},(_,i)=>f.put('dividend-history',{rows:[[i,1]]})));
 const store={...base,prepareExistingEvidence(names){groups.push([...names]);}};
 const r=ctx._saveConfirmedPortableEvidence734_(f.cfg,hash('finance'),{source:{sourceGeneration:6,manifestSha:hash('source')}},store,f.io);
 assert.equal(r.objects,17);
 assert.deepEqual(groups.map(g=>g.length),[8,8,1]);
 assert.equal(new Set(groups.flat()).size,17);
 assert.ok(groups.flat().every(n=>n.startsWith('portfolio-evidence-object-')));
 assert.equal(f.created(),18);
});

test('bounded evidence set independently restores overflow groups and exact required receipts',()=>{
 const f=evidenceFixture(),financial=hash('finance'),first=f.run(financial);
 const job={kind:'CLOSE',date:'2026-12-15'},jobSha=hash(ctx._confirmedInputCanonical_(job));
 const raw=f.put('market-raw',{meta:{rawSha:hash('overflow')},base64:Buffer.from('overflow').toString('base64')});
 const receipt=f.put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job,jobSha,confirmed:false,
  sourceEvidenceVerified:false,result:{retained:[{ref:JSON.stringify(raw),rawSha:hash('overflow')}]}}); 
 f.io.roots=[receipt];f.io.pendingMarketReceipts=[];
 const second=f.run(financial);
 const member=sha=>({sha,ref:[...f.outside.values()].find(x=>x.ref.name.endsWith(sha+'.json')).ref});
 const payload={schema:'portfolio-evidence-set-v1',epoch:f.cfg.epoch,source:{sourceGeneration:6,manifestSha:hash('source')},
  financialArchiveSha:financial,members:[member(first.manifestSha),member(second.manifestSha)],
  requiredReceipts:[{jobSha,ref:receipt}],readOnly:true};
 const seal=p=>({payload:p,sha:hash(ctx._confirmedInputCanonical_(p))});
 f.records.clear();f.io.read=()=>{throw Error('LIVE_READ_FORBIDDEN');};
 const run=p=>ctx._openConfirmedPortableEvidenceSet734_(f.cfg,seal(p),f.store,f.io);
 const ok=run(payload);assert.equal(ok.complete,true);assert.equal(ok.members,2);assert.equal(ok.objects,9);
 assert.equal(ok.coveredReceipts,1);assert.equal(ok.readOnly,true);
 const partial=run({...payload,members:[payload.members[0]]});assert.equal(partial.complete,false);
 assert.deepEqual(clone(partial.missing),[receipt.sha]);
 assert.throws(()=>run({...payload,financialArchiveSha:hash('other finance')}),/EVIDENCE_SET_RESTORE/);
 assert.throws(()=>run({...payload,members:[payload.members[0],payload.members[0]]}),/EVIDENCE_SET_RESTORE/);
 assert.throws(()=>run({...payload,requiredReceipts:[{jobSha:hash('wrong job'),ref:receipt}]}),/EVIDENCE_SET_RESTORE/);
 const externalRaw=[...f.outside.values()].find(x=>x.ref.name.endsWith(raw.sha+'.json'));
 f.outside.delete(externalRaw.ref.name);
 const checked={read:r=>f.outside.has(r.name)?f.store.read(r):null};
 assert.throws(()=>ctx._openConfirmedPortableEvidenceSet734_(f.cfg,seal(payload),checked,f.io),/EVIDENCE_RESTORE/);
});


function cycleFixture(){
 const f=evidenceFixture(),versions=new Map(),outsideReads=[];
 const versioned={
  ...f.store,
  createVerified(name,text){
   const ref=f.store.create(name,text);
   if(!versions.has(ref.id))versions.set(ref.id,'1');
   return {ref,stored:{...f.store.read(ref),version:versions.get(ref.id)}};
  },
  read(ref){outsideReads.push(ref.name);return f.store.read(ref);},
  verifyEvidenceVersions(items){return items.every(x=>f.outside.get(x.ref.name)?.ref.id===x.ref.id&&versions.get(x.ref.id)===x.version);}
 };
 let checkpoint=null,saveAllowed=true;
 const source={sourceGeneration:6,manifestSha:hash('source')};
 const run=(opts={})=>ctx._runConfirmedPortableEvidenceCycle734_(f.cfg,hash(opts.archive??'finance'),{source},versioned,
  {...f.io,checkpointRef:checkpoint,now:()=>opts.now??0,startedAt:0,publishCheckpoint(ref){
   if(!saveAllowed)throw Error('checkpoint interrupted');
   const stored=f.store.read(ref);assert.ok(stored);assert.ok(ref.name.endsWith(ref.sha+'.json'));
   checkpoint=ref;
  }});
 const add=(n,k)=>{
  const job={kind:k===1?'NAV':'CLOSE',testSequence:n},jobSha=hash(ctx._confirmedInputCanonical_(job));
  const retained=Array.from({length:k},(_,i)=>{
   const b=Buffer.from('fixture-raw-'+n+'-'+i),rawSha=hash(b);
   const raw=f.put('market-raw',{meta:{rawSha},base64:b.toString('base64')});
   return {ref:JSON.stringify(raw),rawSha};
  });
  const ref=f.put('market-source-result',{job,jobSha,scope:'SOURCE_COLLECTION_ONLY',confirmed:false,
   sourceEvidenceVerified:false,result:{retained}});
  return {jobSha,ref};
 };
 const budgetRun=(opts={})=>{
  const now=opts.nowFn||(()=>0),capture=()=>({...f.io,...opts.capture?.(),checkpointRef:checkpoint,publishCheckpoint(ref){
   if(!saveAllowed)throw Error('checkpoint interrupted');
   const stored=f.store.read(ref);assert.ok(stored);assert.ok(ref.name.endsWith(ref.sha+'.json'));checkpoint=ref;
   if(opts.onCheckpoint)opts.onCheckpoint(ref);
  }});
  return ctx._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash(opts.archive??'finance'),{source},versioned,
   {...capture(),now,startedAt:0,deadline:opts.deadline??330000,recapture:()=>opts.recapture?.(capture())??capture()});
 };
 return {...f,versioned,versions,run,budgetRun,add,outsideReads,checkpoint:()=>checkpoint,hold:()=>{saveAllowed=false;}};
}
test('verified split covers 52 current plus 38 new, is independently recoverable, and avoids rereading the previously backed-up receipt on the next archive',()=>{
 const f=cycleFixture();
 f.io.roots.push(...Array.from({length:45},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 const candidate=f.add(100,37);f.io.pendingMarketReceipts=[candidate];
 const first=f.run();
 assert.equal(first.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(first.members,2);assert.equal(first.objects,90);assert.equal(first.newVerifiedReceipts,1);
 const ref=f.checkpoint(),raw=f.store.read(ref),set=JSON.parse(raw.text);
 assert.equal(set.payload.members.length,2);assert.equal(set.payload.continuation.witnesses.length,1);
 const restored=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,{...f.io,read(){throw Error('original forbidden');}});
 assert.equal(restored.coveredReceipts,1);assert.equal(restored.objects,90);
 const originalRead=f.io.read;let seen=0;
 f.io.read=r=>{if(r.sha===candidate.ref.sha)seen++;return originalRead(r);};
 const next=f.run({archive:'changed financial archive'});assert.equal(next.previouslyVerifiedReceipts,1);
 assert.equal(next.newVerifiedReceipts,0);assert.equal(seen,0);assert.equal(next.members,1);
 // A version mismatch must not be treated as verified backup.
 const proof=set.payload.continuation.witnesses[0].files.find(x=>x.ref.name.includes('-object-'));
 f.versions.set(proof.ref.id,'2');
 const requeued=f.run();assert.equal(requeued.previouslyVerifiedReceipts,0);
 assert.equal(requeued.newVerifiedReceipts,1);assert.equal(seen>=1,true);
});
test('split backup reuses independently verified immutable objects across members and exact versions',()=>{
 const f=cycleFixture(),writes=[];
 const create=f.versioned.createVerified;
 f.versioned.createVerified=(name,text)=>{writes.push(name);return create(name,text);};
 f.io.roots.push(...Array.from({length:45},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 const candidate=f.add(405,37),receipt=JSON.parse(f.io.read(candidate.ref).text);
 const shared=JSON.parse(receipt.result.retained[0].ref);
 f.io.roots.push(shared);f.io.pendingMarketReceipts=[candidate];
 const name='portfolio-evidence-object-'+f.cfg.epoch+'-'+shared.sha+'.json';
 const originalRead=f.io.read;let sharedReads=0;
 f.io.read=r=>{if(r.sha===shared.sha)sharedReads++;return originalRead(r);};
 const first=f.run();
 assert.equal(first.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(first.members,2);assert.equal(first.reusedExternalObjects,1);
 assert.equal(first.sourceReadsReused,1);assert.equal(sharedReads,1);
 assert.equal(writes.filter(n=>n===name).length,1);
 const saved=JSON.parse(f.store.read(f.checkpoint()).text);
 assert.equal(ctx._openConfirmedPortableEvidenceSet734_(f.cfg,saved,f.versioned,{...f.io,
  read(){throw Error('live source forbidden');}}).complete,true);
 writes.length=0;
 const next=f.run({archive:'new head'});
 assert.equal(next.previouslyVerifiedReceipts,1);
 assert.equal(next.reusedExternalObjects,1);
 assert.equal(next.sourceReadsReused,0);assert.equal(sharedReads,2);
 assert.equal(writes.filter(n=>n===name).length,0);
 const sharedFile=f.outside.get(name);
 f.versions.set(sharedFile.ref.id,'2');
 writes.length=0;
 const fallback=f.run({archive:'newer head'});
 assert.equal(fallback.previouslyVerifiedReceipts,0);
 assert.equal(fallback.newVerifiedReceipts,1);
 assert.equal(writes.filter(n=>n===name).length,1);
});
test('external historical receipt index follows immutable prior sets without live pins or source reads',()=>{
 const f=cycleFixture(),old=f.add(901,1),newer=f.add(902,1);
 f.io.pendingMarketReceipts=[old];f.run();const first=f.checkpoint();
 f.io.pendingMarketReceipts=[newer];f.run({archive:'second'});const second=f.checkpoint();
 f.io.pendingMarketReceipts=[];f.run({archive:'third'});const third=f.checkpoint();
 const io={...f.io,read(){throw Error('live source forbidden');}};
 f.records.clear();
 const lookup=(r,target,limit=4,store=f.versioned)=>ctx._findConfirmedHistoricalEvidence734_(f.cfg,r,target,store,io,limit);
 const page=lookup(third,old,1);
 assert.equal(page.kind,'HISTORY_MORE');assert.deepEqual(clone(page.nextRef),clone(second));
 const found=lookup(page.nextRef,old);
 assert.equal(found.kind,'HISTORICAL_EVIDENCE_VERIFIED');assert.equal(found.setRef.sha,first.sha);
 assert.equal(found.financialArchiveSha,hash('finance'));assert.equal(found.setsChecked,2);
 assert.equal(lookup(third,newer).setRef.sha,second.sha);
 const absent={jobSha:hash('missing job'),ref:{...old.ref,sha:hash('missing'),name:'portfolio-owner-'+f.cfg.epoch+'-market-source-result-'+hash('missing')+'.json'}};
 assert.equal(lookup(third,absent).kind,'HISTORY_EXHAUSTED_NOT_FOUND');
 assert.throws(()=>lookup(first,{...old,jobSha:hash('wrong job')}),/EVIDENCE_HISTORY/);
 assert.throws(()=>lookup(third,old,9),/EVIDENCE_HISTORY/);
 const legacy=JSON.parse(f.store.read(first).text);delete legacy.payload.continuation.previousSetRef;
 legacy.sha=hash(ctx._confirmedInputCanonical_(legacy.payload));
 const legacyRef={...f.store.create('portfolio-evidence-set-'+f.cfg.epoch+'-'+legacy.sha+'.json',JSON.stringify(legacy)),sha:legacy.sha};
 assert.equal(lookup(legacyRef,absent).kind,'HISTORY_BOUNDARY_UNVERIFIED');
 assert.equal(lookup(legacyRef,old).kind,'HISTORICAL_EVIDENCE_VERIFIED');
 const tampered={read(r){const v=f.store.read(r);return r.id===second.id?{...v,text:v.text.replace('second','modified').replace(second.sha,hash('bad'))}:v;}};
 assert.throws(()=>lookup(third,old,4,tampered),/EVIDENCE_HISTORY/);
 const rawFile=[...f.outside.values()].find(x=>x.ref.name.includes('-object-')&&x.text.includes('fixture-raw-901')===false&&x.text.includes('market-source-result')&&x.text.includes(old.jobSha));
 assert.ok(rawFile);
 const broken={read(r){return r.id===rawFile.ref.id?null:f.store.read(r);}};
 assert.throws(()=>lookup(third,old,4,broken),/EVIDENCE_RESTORE/);
});
test('bounded continuation prioritizes new exact receipts, reports remaining candidates and does not advance an interrupted checkpoint',()=>{
 const f=cycleFixture(),r=Array.from({length:27},(_,i)=>f.add(i+1,1));
 f.io.pendingMarketReceipts=r;
 const first=f.run();assert.equal(first.newVerifiedReceipts,24);assert.equal(first.missingSources,3);
 const ptr=f.checkpoint();const next=f.add(200,1);f.io.pendingMarketReceipts.push(next);
 const second=f.run();assert.equal(second.previouslyVerifiedReceipts,24);
 assert.equal(second.newVerifiedReceipts,4);assert.equal(second.missingSources,0);
 const two=f.checkpoint();assert.notDeepEqual(two,ptr);
 const manifest=JSON.parse(f.store.read(two).text);
 assert.equal(manifest.payload.requiredReceipts.some(x=>x.ref.sha===next.ref.sha),true);
 f.hold();
 assert.throws(()=>f.run(),/interrupted/);assert.deepEqual(f.checkpoint(),two);
});
test('overflow deadlines leave the full branch pending; the intact checkpoint resumes it',()=>{
 const f=cycleFixture();
 f.io.roots.push(...Array.from({length:45},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 f.io.pendingMarketReceipts=[f.add(300,37)];
 const first=f.run({now:190000});assert.equal(first.members,1);assert.equal(first.missingSources,1);
 const second=f.run();assert.equal(second.members,2);assert.equal(second.missingSources,0);
});

test('real external backup adapter version-binds reuse while rejecting sharing, drift and duplicate names',()=>{
 const src=readFileSync(new URL('./confirmed-installed-owner-ports.gs.txt',import.meta.url),'utf8');
 const start=src.indexOf(' function openExternalBackup(policy){'),end=src.indexOf(' const receiptName=',start);
 const folder='fixture-folder-123456',epoch='fixture-evidence',body='fixture original',
  file={id:'fixture-file-12345678',name:'portfolio-evidence-object-'+epoch+'-'+hash(body)+'.json',
   parents:[folder],ownedByMe:true,shared:false,trashed:false,spaces:['drive'],version:'71'};
 let lists=0,media=0,ambiguous=false,drift=false;
 const sc=vm.createContext({hash,Utilities:{getUuid:()=> 'uuid'},get(path){
  if(path.startsWith('/drive/v3/files/'+folder+'?'))return JSON.stringify({id:folder,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,spaces:['drive']});
  if(path.startsWith('/drive/v3/files?')){
   lists++;const q=decodeURIComponent(path.split('&q=')[1]);assert.ok(q.includes("name = '"+file.name+"'"));
   return JSON.stringify({files:ambiguous?[file,file]:[file]});
  }
  assert.ok(path.startsWith('/drive/v3/files/'+file.id+'?'));
  if(path.endsWith('?alt=media')){media++;if(drift)file.version='72';return body;}
  return JSON.stringify(file);
 },call(){throw Error('WRITE_FORBIDDEN');}});
 const open=vm.runInContext(src.slice(start,end)+'\nopenExternalBackup',sc),port=open({folderId:folder});
 const ref={id:file.id,name:file.name};
 const witnessed=port.createVersionedEvidence(file.name,body);
 let proof=[{ref,version:witnessed.stored.version}];
 assert.equal(proof[0].version,'71');assert.equal(media,1);
 assert.equal(port.verifyEvidenceVersions(proof),true);assert.equal(lists,2);assert.equal(media,1);
 file.shared=true;assert.equal(port.verifyEvidenceVersions(proof),false);file.shared=false;
 ambiguous=true;assert.equal(port.verifyEvidenceVersions(proof),false);ambiguous=false;
 drift=true;assert.throws(()=>port.createVersionedEvidence(file.name,body),/VERSION_DRIFT/);
 let delta=null;
 assert.equal(port.verifyEvidenceVersions(proof,x=>delta=x),false);
 assert.deepEqual(clone(delta),[{ref,version:'72'}]);
 file.shared=true;assert.equal(port.verifyEvidenceVersions(proof,()=>assert.fail('private metadata required')),false);
});

test('continuous new arrivals keep eight older backlog slots available',()=>{
 const f=cycleFixture(),older=Array.from({length:34},(_,i)=>f.add(i+1,1));
 f.io.pendingMarketReceipts=older;
 f.run(); const previous=JSON.parse(f.store.read(f.checkpoint()).text);
 const first=new Set(previous.payload.requiredReceipts.map(x=>x.ref.sha));
 const next=Array.from({length:24},(_,i)=>f.add(400+i,1));
 f.io.pendingMarketReceipts=older.concat(next);const second=f.run();
 const set=JSON.parse(f.store.read(f.checkpoint()).text);
 const oldRemaining=new Set(older.filter(x=>!first.has(x.ref.sha)).map(x=>x.ref.sha));
 assert.equal(set.payload.requiredReceipts.filter(x=>oldRemaining.has(x.ref.sha)).length,8);
 assert.equal(second.missingSources,10);
});

test('more than 350 pinned receipts keep mandatory evidence and bounded fair continuation instead of holding all backups',()=>{
 const f=cycleFixture(),all=Array.from({length:351},(_,i)=>f.add(1000+i,1));
 f.io.pendingMarketReceipts=all;
 const first=f.run();
 assert.equal(first.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');
 assert.equal(first.newVerifiedReceipts,24);assert.equal(first.missingSources,327);
 const p1=JSON.parse(f.store.read(f.checkpoint()).text).payload;
 assert.equal(p1.requiredReceipts.length,24);assert.ok(p1.continuation.seen.length<=350);
 const order=all.slice().sort((a,b)=>(a.jobSha+':'+a.ref.sha).localeCompare(b.jobSha+':'+b.ref.sha));
 const expected=order[7].jobSha+':'+order[7].ref.sha;
 assert.equal(p1.continuation.cursor,expected);
 const mandatory=p1.members[0].ref;
 assert.ok(JSON.parse(f.store.read(mandatory).text).payload.refs.some(x=>x.kind==='dividend-history'));
 const second=f.run({archive:'next large inventory'});
 assert.equal(second.previouslyVerifiedReceipts,24);assert.equal(second.newVerifiedReceipts,24);
 assert.equal(second.missingSources,303);
 const p2=JSON.parse(f.store.read(f.checkpoint()).text).payload;
 assert.ok(p2.continuation.seen.length<=350);assert.notEqual(p2.continuation.cursor,expected);
 const old=new Set(p1.requiredReceipts.map(r=>r.ref.sha));
 assert.ok(p2.requiredReceipts.every(r=>!old.has(r.ref.sha)));
 assert.ok(p2.members.length<=2);
});

test('unpublished standalone FX and monthly dividend RAW join bounded evidence cycles without financial publication',()=>{
 const f=cycleFixture(),raw=Buffer.from('exact monthly source'),rawSha=hash(raw),rowsSha=hash('rows');
 const fx=f.put('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',rawSha,base64:raw.toString('base64')});
 const dividend=f.put('dividend-monthly-source',{scope:'SEIBRO_MONTHLY_SOURCE_ONLY',executionBindingSha:hash('bind'),
  policySha:hash('policy'),source:{manifestSha:hash('source')},previousHistoryRef:{sha:hash('prior')},
  registeredMasterSha:hash('master'),status:'PREPARED_NOT_STORED',capturedAt:1,targetCount:1,
  results:[{code:'123456',isin:'KR123',from:'2026-01-01',to:'2026-12-10',rawSha,candidateRowsSha:rowsSha}],
  sources:[{identity:{code:'123456',isin:'KR123'},from:'2026-01-01',to:'2026-12-10',rawSha,rowsSha,responseBytes:raw.length,base64:raw.toString('base64')}]});
 const props=new Map(),env={get:k=>props.get(k)??null,set:(k,v)=>props.set(k,v)};
 for(const ref of [fx,dividend,fx])ctx._confirmedPinStandaloneEvidence734_(env,f.cfg,ref);
 assert.equal(props.size,2);
 f.io.pendingMarketReceipts=[...props.values()].map(s=>{const ref=JSON.parse(s);return {ref,jobSha:ref.sha};});
 const first=f.run();assert.equal(first.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(first.newVerifiedReceipts,2);
 const set=JSON.parse(f.store.read(f.checkpoint()).text);
 const restored=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,{...f.io,read(){throw Error('live forbidden');}});
 assert.equal(restored.coveredReceipts,2);assert.equal(restored.complete,true);
 const next=f.run({archive:'next finance'});assert.equal(next.previouslyVerifiedReceipts,2);assert.equal(next.newVerifiedReceipts,0);
 const invalid=JSON.parse(f.records.get(dividend.id).text);
 invalid.sources[0].base64=Buffer.from('corrupt source').toString('base64');
 const corrupted=f.put('dividend-monthly-source',invalid);
 f.io.pendingMarketReceipts=[{ref:corrupted,jobSha:corrupted.sha}];
 const partial=f.run({archive:'bad raw'});assert.equal(partial.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');
 assert.equal(partial.newVerifiedReceipts,0);assert.equal(partial.missingSources,1);
 assert.throws(()=>ctx._confirmedPinStandaloneEvidence734_(env,f.cfg,f.raw),/EVIDENCE_PIN_KIND/);
 const key=[...props.keys()].find(k=>k.endsWith(fx.sha));props.set(key,JSON.stringify({...fx,id:'different-fixture-id'}));
 assert.throws(()=>ctx._confirmedPinStandaloneEvidence734_(env,f.cfg,fx),/EVIDENCE_PIN_CONFLICT/);
});

test('new monthly dividend provenance backs up original policy, execution and prior history once, independently restores and rejects missing graph',()=>{
 const f=evidenceFixture(),raw=Buffer.from('exact monthly bytes'),rawSha=hash(raw),rowsSha=hash('rows'),
  masterSha=hash('master'),priorRows=[['123456','KR123','fixture','2026-01-01','2026-01-03',12,'2026-01-04','SEIBRO']],
  previousRowsSha=hash(ctx._confirmedInputCanonical_(priorRows));
 const prior=f.put('dividend-history',{rows:priorRows,rowsSha:previousRowsSha});
 const policy=f.put('dividend-monthly-policy',{scope:'SEIBRO_MONTHLY_READ_ONLY',ownerReviewed:true,sourceEvidenceVerified:true,readOnly:true,registeredMasterSha:masterSha});
 const execution=f.put('dividend-monthly-execution',{scope:'SEIBRO_MONTHLY_SOURCE_ONLY',ownerReviewed:true,sourceRetentionApproved:true,legacyEtfExcluded:true,legacyEtfExclusionEvidenceSha:hash('excluded'),policyRef:policy});
 const source=f.put('dividend-monthly-source',{scope:'SEIBRO_MONTHLY_SOURCE_ONLY',dividendProvenanceVersion:1,executionBindingRef:execution,policyRef:policy,
  executionBindingSha:execution.sha,policySha:policy.sha,source:{manifestSha:hash('source')},previousHistoryRef:prior,previousRowsSha,
  registeredMasterSha:masterSha,status:'PREPARED_NOT_STORED',capturedAt:1,targetCount:1,
  results:[{code:'123456',isin:'KR123',from:'2026-01-01',to:'2026-12-10',rawSha,candidateRowsSha:rowsSha}],
  sources:[{identity:{code:'123456',isin:'KR123'},from:'2026-01-01',to:'2026-12-10',rawSha,rowsSha,responseBytes:raw.length,base64:raw.toString('base64')}]});
 f.io.roots=[source];const a=f.run();
 assert.equal(a.objects,4);assert.equal(f.created(),5);assert.equal(f.run().manifestSha,a.manifestSha);assert.equal(f.created(),5);
 const manifest=JSON.parse([...f.outside.values()].find(x=>x.ref.name.endsWith(a.manifestSha+'.json')).text);
 assert.equal(manifest.payload.approvalGraphVersion,1);
 f.records.clear();
 const restore=m=>ctx._openConfirmedPortableEvidence734_(f.cfg,m,f.store,{...f.io,read(){throw Error('live forbidden');}});
 assert.deepEqual(Array.from(restore(manifest).objects,x=>x.ref.sha).sort(),[source,execution,policy,prior].map(x=>x.sha).sort());
 const broken=clone(manifest);broken.payload.refs=broken.payload.refs.filter(x=>x.original.sha!==policy.sha);
 broken.sha=hash(ctx._confirmedInputCanonical_(broken.payload));
 assert.throws(()=>restore(broken),/EVIDENCE_RESTORE/);
 delete broken.payload.approvalGraphVersion;broken.sha=hash(ctx._confirmedInputCanonical_(broken.payload));
 assert.throws(()=>restore(broken),/EVIDENCE_RESTORE/);
});

test('year-end policy and late observation preserve distinct original and successor plans and source policies, even without graph marker',()=>{
 const f=evidenceFixture(),old=f.put('market-source-plan',{fixture:'original'}),next=f.put('market-source-plan',{fixture:'successor'}),
  pilot=f.put('unattended-policy-734',{}),original=f.put('joint-cash-policy-734',{pilotRef:pilot}),
  fx=f.put('rolling-kmb-policy',{}),bytes=Buffer.from('exact retained official bytes'),
  raw=f.put('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',base64:bytes.toString('base64'),rawSha:hash(bytes)});
 const policy=f.put('joint-year-end-policy-734',{scope:'JOINT_YEAR_END_EXACT_SCHEDULED_734',ownerApproved:true,
  planRefs:[next],planShas:[next.sha],fxPolicyRef:fx,fxPolicySha:fx.sha,
  carryClosePlanRef:old,carryClosePlanSha:old.sha,carryFxPolicyRef:original,carryFxPolicySha:original.sha,
  draft:{targets:[{date:'2026-12-18'}]}});
 const witness=f.put('joint-cash-kmb-observation-734',{scope:'EXACT_KMB_MAR_YEAR_END_OBSERVATION',
  jointPolicyRef:policy,policyRef:original,planRef:next,rawRef:raw});
 f.io.roots=[witness,policy];const result=f.run(),manifest=JSON.parse([...f.outside.values()].find(x=>x.ref.name.endsWith(result.manifestSha+'.json')).text);
 assert.equal(result.objects,8);assert.equal(manifest.payload.approvalGraphVersion,1);
 const before=f.created();assert.equal(f.run().manifestSha,result.manifestSha);assert.equal(f.created(),before);
 f.records.clear();const restore=x=>ctx._openConfirmedPortableEvidence734_(f.cfg,x,f.store,{...f.io,read(){throw Error('live forbidden');}});
 assert.equal(restore(manifest).objects.length,8);
 const bad=clone(manifest);bad.payload.refs=bad.payload.refs.filter(x=>x.original.sha!==old.sha);
 bad.sha=hash(ctx._confirmedInputCanonical_(bad.payload));assert.throws(()=>restore(bad),/EVIDENCE_RESTORE/);
 delete bad.payload.approvalGraphVersion;bad.sha=hash(ctx._confirmedInputCanonical_(bad.payload));
 assert.throws(()=>restore(bad),/EVIDENCE_RESTORE/);
});

test('split backup never substitutes primary bytes for a different source object identity',()=>{
 const f=cycleFixture();
 f.io.roots.push(...Array.from({length:45},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 const candidate=f.add(406,37),receipt=JSON.parse(f.io.read(candidate.ref).text);
 const shared=JSON.parse(receipt.result.retained[0].ref);
 f.io.roots.push(shared);
 receipt.result.retained[0].ref=JSON.stringify({...shared,id:'fixture-missing-source-id'});
 const wrong=f.put('market-source-result',receipt);
 f.io.pendingMarketReceipts=[{jobSha:candidate.jobSha,ref:wrong}];
 const result=f.run();
 assert.equal(result.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');
 assert.equal(result.sourceReadsReused,0);
 assert.equal(result.newVerifiedReceipts,0);
 const saved=JSON.parse(f.store.read(f.checkpoint()).text);
 const restored=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,saved,f.versioned,f.io);
 assert.ok(restored.missing.includes(wrong.sha));
});

test('regular budgeted RAW cycle persists root then exact small groups, preserves history, resumes backlog without rereading verified receipts',()=>{
 const f=cycleFixture(),pending=Array.from({length:5},(_,i)=>f.add(700+i,1)),points=[];
 f.io.pendingMarketReceipts=pending;
 let time=0;
 const r=f.budgetRun({nowFn:()=>time,onCheckpoint:ref=>{points.push(clone(ref));if(points.length===3)time=260000;}});
 assert.equal(r.resumeReason,'TIME_BUDGET');assert.equal(r.deferredByBudget,true);
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(r.checkpointedGroups,3);assert.equal(r.verifiedThisRun,4);assert.equal(r.missingSources,1);
 assert.equal(points.length,3);
 const sets=points.map(ref=>JSON.parse(f.store.read(ref).text).payload);
 assert.equal(sets[0].requiredReceipts.length,0);
 assert.equal(sets[0].continuation.seen.length,0);
 assert.equal(sets[1].requiredReceipts.length,2);assert.equal(sets[2].requiredReceipts.length,2);
 assert.deepEqual(clone(sets[1].continuation.previousSetRef),clone(points[0]));assert.deepEqual(clone(sets[2].continuation.previousSetRef),clone(points[1]));
 const verified=new Set(sets.slice(1).flatMap(x=>x.requiredReceipts.map(r=>r.ref.sha)));
 const original=f.io.read,seen=[];f.io.read=ref=>{seen.push(ref.sha);return original(ref);};
 const next=f.budgetRun({archive:'next scheduled backup'});
 assert.equal(next.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(next.missingSources,0);assert.equal(next.verifiedThisRun,1);
 assert.equal(seen.some(sha=>verified.has(sha)),false);
 for(const x of pending){
  const found=ctx._findConfirmedHistoricalEvidence734_(f.cfg,f.checkpoint(),x,f.versioned,{...f.io,read(){throw Error('original forbidden');}},8);
  assert.equal(found.kind,'HISTORICAL_EVIDENCE_VERIFIED');
 }
});

test('interrupted supplemental group preserves root checkpoint and never retries an uncertain write',()=>{
 const f=cycleFixture(),pending=[f.add(811,1),f.add(812,1)];f.io.pendingMarketReceipts=pending;
 const base=f.versioned.createVerified;let setCalls=0;
 f.versioned.createVerified=(name,text)=>{
  if(name.startsWith('portfolio-evidence-set-')&&++setCalls===2)throw Error('CONFIRMED_BACKUP_FILE_UNVERIFIED');
  return base(name,text);
 };
 const r=f.budgetRun();assert.equal(setCalls,2);assert.equal(r.checkpointedGroups,1);
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(r.supplementFailureCode,'CONFIRMED_BACKUP_FILE_UNVERIFIED');
 assert.equal(r.missingSources,2);
 const root=f.checkpoint(),stored=JSON.parse(f.store.read(root).text);
 assert.equal(stored.payload.requiredReceipts.length,0);
 assert.equal(ctx._openConfirmedPortableEvidenceSet734_(f.cfg,stored,f.versioned,f.io).complete,true);
 f.versioned.createVerified=base;
 const next=f.budgetRun({archive:'next scheduled'});assert.equal(next.missingSources,0);
 assert.equal(next.verifiedThisRun,2);assert.notEqual(f.checkpoint().sha,root.sha);
});

test('budget stop, exact current control recapture and pointer drift preserve only committed checkpoints',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=[f.add(825,1),f.add(826,1)];
 let time=0;
 const r=f.budgetRun({nowFn:()=>time,onCheckpoint:()=>{time=260000;}});
 assert.equal(r.checkpointedGroups,1);assert.equal(r.deferredByBudget,true);assert.equal(r.missingSources,2);
 const first=f.checkpoint();
 assert.throws(()=>f.budgetRun({deadline:80000}),/CONFIRMED_EVIDENCE_BUDGET_DEFERRED/);
 assert.deepEqual(clone(f.checkpoint()),clone(first));
 assert.throws(()=>f.budgetRun({recapture:x=>({...x,checkpointRef:null})}),/CONFIRMED_EVIDENCE_CHECKPOINT_DRIFT/);
 assert.deepEqual(clone(f.checkpoint()),clone(first));
 assert.equal(f.budgetRun().missingSources,0);
});

test('production scheduled backup passes elapsed budget and a new verified capture to the budgeted supplement once',()=>{
 const src=readFileSync(new URL('./confirmed-regular-operations.gs.txt',import.meta.url),'utf8'),logs=[];
 let now=1000,locked=false,captured=0,financial=0,budgeted=0;
 const h={head:{revision:34},source:{sourceGeneration:13,manifestSha:hash('source')},snapshotGeneration:22,pending:false};
 const sc=vm.createContext({_confirmedInputCanonical_:JSON.stringify,_confirmExistingSnapshotTrigger_:()=>{},
  _saveConfirmedPortableBackup_:(_a,_seed,head)=>{financial++;now=26000;return {head,archiveSha:hash('core'),backupReadback:true,restoreReadOnly:true};},
  _runConfirmedPortableEvidenceBudgetedCycle734_:(cfg,sha,head,store,io)=>{
   budgeted++;assert.equal(locked,false);assert.equal(io.deadline,331000);assert.equal(io.startedAt,26000);
   assert.equal(io.recapture().captureSequence,2);assert.equal(locked,false);
   return {kind:'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL',missingSources:2};
  },
  _runConfirmedPortableEvidenceCycle734_:()=>{throw Error('wrong route');},
  console:{log:s=>logs.push(JSON.parse(s))}});
 vm.runInContext(src,sc);
 const io={withVerifiedReadFence:f=>{assert.equal(locked,false);locked=true;try{return f();}finally{locked=false;}},
  readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),readBackupPolicy:()=>({seed:{}}),
  openExternalBackup:()=>({verifyEvidenceVersions:()=>true}),
  readBackupEvidenceCapture:()=>{assert.equal(locked,true);return {captureSequence:++captured,roots:[],pendingMarketReceipts:[{}],publishCheckpoint:()=>{}};},
  hash,now:()=>now};
 const result=sc._runConfirmedScheduledBackup_({},io,{inspect:()=>h},{});
 assert.equal(result.kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');assert.equal(financial,1);assert.equal(budgeted,1);
 assert.equal(logs[1].kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');
});

test('rolling joint-cash backup verifies a 12/23 midnight proof without expanding legacy date or source authority',()=>{
 const local=vm.createContext({});
 vm.runInContext(['confirmed-input-manifest','confirmed-portable-backup','confirmed-regular-operations'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),local);
 const c=local._confirmedInputCanonical_,cfg={epoch:'fixture-evidence',projectId:'fixture-project',cloudAppId:'fixture-cloud',packageSha:hash('package')};
 const date='2026-12-23',source={sourceGeneration:13,manifestSha:hash('source')},sha=hash('archive'),controlSha=hash('control'),proofSha=hash('continuity');
 const archiveRef={id:'fixture-archive-id',sha,name:'portfolio-backup-'+cfg.epoch+'-'+sha+'.json'},policySha=hash('policy');
 const policyRef={id:'fixture-policy-id',sha:policySha,name:'portfolio-owner-'+cfg.epoch+'-joint-year-end-policy-734-'+policySha+'.json'};
 const keys=['fundUnits','ledger','referenceData'],components=Object.fromEntries(keys.map(k=>[k,{sha:hash(k),asOf:date}]));
 const midnight=Date.parse(date+'T00:00:00+09:00')+86400000;
 const proofs=Object.fromEntries(keys.map(kind=>[kind,{kind,date,status:'UNCHANGED_VERIFIED',refs:[archiveRef],proofSha:hash(c({kind,date,source,refs:[archiveRef],continuitySha:proofSha}))}]));
 const v={kind:'joint-cash-evidence-734',date,source,controlSha,draftSha:hash('draft'),rollingPolicy:true,policyRef,proofs,
  closeoutArchive:{date,capturedAt:midnight-5400000,archiveRef,inputObjectSha:hash('input'),source,components},
  continuity:{date,verified:true,proofSha,archiveSha:sha,controlSha,source,coveredThrough:midnight+1000}};
 let externalReads=0;local._verifyJointCloseoutArchive734_=(_cfg,x,_backup,_hash,_prior,d,scheduled)=>{
  externalReads++;assert.equal(d,date);assert.equal(scheduled,true);assert.deepEqual(clone(x.expectedSource),source);assert.deepEqual(clone(x.components),components);
  return {archiveSha:sha,source};};
 const verify=x=>local._verifyJointCashBackupCloseout734_(cfg,x,{read(){throw Error('fixture must use independent archive verifier');}},hash);
 assert.equal(verify(v).date,date);assert.equal(externalReads,1);
 const legacy=clone(v);delete legacy.draftSha;delete legacy.rollingPolicy;
 assert.throws(()=>verify(legacy),/MIDNIGHT_OR_SOURCE_BINDING/);
 const wrong=clone(v);wrong.continuity.source.sourceGeneration=12;assert.throws(()=>verify(wrong),/MIDNIGHT_OR_SOURCE_BINDING/);
 const early=clone(v);early.continuity.coveredThrough=midnight-1;assert.throws(()=>verify(early),/MIDNIGHT_OR_SOURCE_BINDING/);
 const invalid=clone(v);invalid.date='2026-12-32';assert.throws(()=>verify(invalid),/MIDNIGHT_OR_SOURCE_BINDING/);
 const noLedger=clone(v);delete noLedger.closeoutArchive.components.ledger;assert.throws(()=>verify(noLedger),/MIDNIGHT_OR_SOURCE_BINDING/);
 const badProof=clone(v);badProof.proofs.ledger.proofSha=hash('wrong');assert.throws(()=>verify(badProof),/COMPONENT_DIGEST/);
 assert.equal(externalReads,1,'invalid proofs must stop before backup read');
 for(const code of ['JOINT_CASH_BACKUP734_MIDNIGHT_OR_SOURCE_BINDING','JOINT_CASH_BACKUP734_COMPONENT_BINDING','JOINT_CASH_BACKUP734_COMPONENT_DIGEST','JOINT_CASH_BACKUP734_EXTERNAL_ARCHIVE','CONFIRMED_JOINT_CLOSEOUT734_ARCHIVE_READ']){
  assert.equal(local._confirmedBackupEvidenceHeld734_('SUPPLEMENT',14,Error(code)).failureCode,code);
  assert.equal(local._confirmedBackupEvidenceHeld734_('SUPPLEMENT',14,Error(code+':private')).failureCode,'UNCLASSIFIED');
 }
});

test('backup held receipt reports only bounded stage and exact failure codes',()=>{
 const local=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-regular-operations.gs.txt',import.meta.url),'utf8'),local);
 const e=Error('CONFIRMED_JOINT_CLOSEOUT734_ARCHIVE_READ');e.confirmedEvidenceStage734='SET_RESTORE';
 assert.deepEqual(clone(local._confirmedBackupEvidenceHeld734_('SUPPLEMENT',14,e)),{kind:'CONFIRMED_PORTABLE_EVIDENCE_HELD',sourceGeneration:14,phase:'SUPPLEMENT',failureCode:e.message,stage:'SET_RESTORE'});
 const x=Error('private data never logged');x.confirmedEvidenceStage734='not allowed';assert.deepEqual(clone(local._confirmedBackupEvidenceHeld734_('SUPPLEMENT',14,x)),{kind:'CONFIRMED_PORTABLE_EVIDENCE_HELD',sourceGeneration:14,phase:'SUPPLEMENT',failureCode:'UNCLASSIFIED'});
});

test('scheduled 27 distinct receipts and 72 mandatory objects converge without repeating validated external roots',()=>{
 const f=cycleFixture(),inventory=Array.from({length:27},(_,i)=>f.add(7000+i,1));
 f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]}))); // 52/38 fixture baseline uses seven roots
 f.io.pendingMarketReceipts=inventory;
 let first=null,last=null,previous=0;const history=[];
 const writes=[],create=f.versioned.createVerified;
 f.versioned.createVerified=(name,text)=>{writes.push(name);return create(name,text);};
 for(let day=0;day<12;day++){
  writes.length=0;const r=f.budgetRun({archive:'scheduled-'+day});
  if(!first)first=r;
  assert.ok(r.durablyArchivedReceipts>=previous,'durable coverage is monotonic with unchanged source and valid versions');previous=r.durablyArchivedReceipts;
  assert.equal(r.inventoryReceipts,27);assert.equal(r.unbackedReceipts,r.missingSources);assert.equal(r.revalidationDue,0);
  assert.equal(r.rootObjects,72);assert.equal(r.rootCapacityRemaining,16);assert.equal(r.rootMissingSources,0);
  history.push({day:day+1,archived:r.durablyArchivedReceipts,missing:r.missingSources,versionsDue:r.revalidationDue});
  last=r;if(r.kind==='CONFIRMED_PORTABLE_EVIDENCE_VERIFIED')break;
 }
 assert.ok(last.verifiedThisRun>0);assert.equal(last.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(last.durablyArchivedReceipts,27);assert.equal(last.missingSources,0);
 assert.equal(last.automaticResumeRequired,false);
 const rootWrites=writes.filter(n=>n.includes('-object-'));assert.ok(rootWrites.length<72,'validated mandatory root is not recopied at every new archive');
 const lastSet=JSON.parse(f.store.read(f.checkpoint()).text);assert.ok(lastSet.payload.continuation.proofIndex.groups.length>=13);
 assert.ok(lastSet.payload.continuation.proofIndex.root);
 const all=JSON.stringify(lastSet.payload.continuation.proofIndex),legacy=JSON.stringify(lastSet.payload.continuation.witnesses);
 assert.ok(all.length<legacy.length,'shared root file references in compact index are deduplicated');
 console.log('RAW_27_CONVERGENCE',JSON.stringify(history));
 let late=f.budgetRun({archive:'budget-limited',nowFn:()=>220000});
 assert.ok(late.revalidationDue>0);assert.equal(late.missingSources,late.revalidationDue);
 assert.equal(late.durablyArchivedReceipts+late.revalidationDue,27);assert.equal(late.priorAudit.deferred,late.revalidationDue);
 assert.equal(late.coverageState,'ARCHIVED_REVALIDATION_PENDING');assert.equal(late.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(late.automaticResumeRequired,true);
 const end=f.budgetRun({archive:'next full budget'});assert.equal(end.missingSources,0);assert.equal(end.revalidationDue,0);assert.equal(end.verifiedThisRun,0);assert.equal(end.automaticResumeRequired,false);
});

test('proof index outgrows legacy sixteen groups without losing any of seventy archived receipts',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=Array.from({length:70},(_,i)=>f.add(7200+i,1));let r;
 for(let i=0;i<25;i++){r=f.budgetRun({archive:'large-'+i});if(r.kind==='CONFIRMED_PORTABLE_EVIDENCE_VERIFIED')break;}
 assert.equal(r.durablyArchivedReceipts,70);assert.equal(r.missingSources,0);assert.equal(r.revalidationDue,0);assert.equal(r.automaticResumeRequired,false);
 assert.ok(r.proofGroups>16);assert.ok(r.indexBytes<2000000);const set=JSON.parse(f.store.read(f.checkpoint()).text);
 assert.equal(set.payload.continuation.witnesses.length,16);assert.equal(set.payload.continuation.proofIndex.groups.length,r.proofGroups);
 const next=f.budgetRun({archive:'next seventy'});assert.equal(next.verifiedThisRun,0);assert.equal(next.missingSources,0);assert.equal(next.revalidationDue,0);
 // The current receipt population may be much larger than the bounded seen cursor.
 f.io.pendingMarketReceipts.push(...Array.from({length:281},(_,i)=>f.add(8000+i,1)));
 const more=f.budgetRun({archive:'351'});assert.equal(more.inventoryReceipts,351);assert.ok(more.durablyArchivedReceipts>=70);
 assert.equal(more.missingSources,351-more.durablyArchivedReceipts);assert.ok(more.indexBytes<2000000);
});

test('current version drift requeues exact receipt and an uncertain write never claims backup complete',()=>{
 const f=cycleFixture(),item=f.add(9100,1);f.io.pendingMarketReceipts=[item];assert.equal(f.budgetRun().missingSources,0);
 const prior=f.checkpoint(),set=JSON.parse(f.store.read(prior).text).payload,idx=set.continuation.proofIndex;
 const changed=idx.files.find(x=>x.ref.name.endsWith(item.ref.sha+'.json'));assert.ok(changed);f.versions.set(changed.ref.id,'2');
 const create=f.versioned.createVerified;f.versioned.createVerified=(name,text)=>{if(name===changed.ref.name)throw Error('CONFIRMED_BACKUP_FILE_UNVERIFIED');return create(name,text);};
 const held=f.budgetRun({archive:'changed'});assert.equal(held.durablyArchivedReceipts,0);assert.equal(held.missingSources,1);assert.equal(held.supplementFailureCode,'CONFIRMED_BACKUP_FILE_UNVERIFIED');assert.equal(held.automaticResumeRequired,true);
 f.versioned.createVerified=create;
 const resumed=f.budgetRun({archive:'resumed'});assert.equal(resumed.durablyArchivedReceipts,1);assert.equal(resumed.missingSources,0);assert.equal(resumed.revalidationDue,0);
});

test('first production empty receipt inventory still uses the budgeted root checkpoint path',()=>{
 const src=readFileSync(new URL('./confirmed-regular-operations.gs.txt',import.meta.url),'utf8');let called=0;
 const h={head:{revision:34},source:{sourceGeneration:13,manifestSha:hash('source')},snapshotGeneration:22,pending:false};
 const sc=vm.createContext({_confirmedInputCanonical_:JSON.stringify,_confirmExistingSnapshotTrigger_:()=>{},_saveConfirmedPortableBackup_:(_a,_s,head)=>({head,archiveSha:hash('core'),backupReadback:true,restoreReadOnly:true}),
 _runConfirmedPortableEvidenceBudgetedCycle734_:(_cfg,_sha,_h,_s,io)=>{called++;assert.equal(io.pendingMarketReceipts.length,0);assert.equal(io.checkpointRef,null);return {kind:'root'};},
 _saveConfirmedPortableEvidence734_:()=>{throw Error('legacy must not bypass the root checkpoint');},console:{log(){}}});vm.runInContext(src,sc);
 const io={withVerifiedReadFence:f=>f(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),readBackupPolicy:()=>({seed:{}}),openExternalBackup:()=>({verifyEvidenceVersions:()=>true}),
 readBackupEvidenceCapture:()=>({roots:[{}],pendingMarketReceipts:[],checkpointRef:null,publishCheckpoint:()=>{}}),hash,now:()=>1000};
 assert.equal(sc._runConfirmedScheduledBackup_({},io,{inspect:()=>h},{}).kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');assert.equal(called,1);
});

test('empty receipt inventory reuses verified root-only evidence across natural backup cycles',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=[];const first=f.budgetRun();assert.equal(first.missingSources,0);assert.equal(first.inventoryReceipts,0);assert.equal(first.automaticResumeRequired,false);
 const old=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.proofIndex;assert.ok(old.root);assert.equal(old.groups.length,0);
 const writes=[],create=f.versioned.createVerified;f.versioned.createVerified=(name,text)=>{writes.push(name);return create(name,text);};
 const next=f.budgetRun({archive:'new finance'});assert.equal(next.missingSources,0);assert.equal(next.revalidationDue,0);assert.equal(next.reusedExternalObjects,next.rootObjects);assert.equal(writes.filter(n=>n.includes('-object-')).length,0);
 const malformed=clone(old);malformed.root.fileIndexes[0]=malformed.files.length;assert.throws(()=>ctx._confirmedEvidenceProofIndex734_(f.cfg,malformed),/INDEX_FORMAT/);
});

test('adaptive scheduled RAW admission drains sustained receipt inflow with 72 mandatory objects and a bounded ceiling',()=>{
 for(const inflow of [0,3,4,5,8]){
  const f=cycleFixture();
  f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
  f.io.pendingMarketReceipts=Array.from({length:27},(_,i)=>f.add(10000+i,1));
  const history=[];
  for(let day=0;day<10;day++){
   if(day)f.io.pendingMarketReceipts.push(...Array.from({length:inflow},(_,i)=>f.add(11000+day*20+i,1)));
   const r=f.budgetRun({archive:'inflow-'+day});
   assert.equal(r.rootObjects,72);assert.ok(r.optionalGroups<=12);assert.ok(r.verifiedThisRun<=24);
   assert.equal(r.inventoryReceipts,r.durablyArchivedReceipts+r.missingSources);
   if(day===0){assert.equal(r.verifiedThisRun,24);assert.equal(r.missingSources,3);assert.equal(r.resumeReason,'GROUP_LIMIT');}
   if(day>=1){assert.equal(r.missingSources,0);assert.equal(r.revalidationDue,0);assert.equal(r.automaticResumeRequired,false);}
   history.push(r.missingSources);
  }
  console.log('RAW_ADAPTIVE_INFLOW',inflow,JSON.stringify(history));
 }
});
test('observed slow group preserves verified work and refuses another group near the deadline',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=Array.from({length:6},(_,i)=>f.add(12000+i,1));
 let time=0,points=0;
 const result=f.budgetRun({nowFn:()=>time,onCheckpoint:()=>{points++;if(points===1)time=100000;if(points===2)time=185000;}});
 assert.equal(result.checkpointedGroups,2);assert.equal(result.verifiedThisRun,2);
 assert.equal(result.peakGroupMs,85000);assert.equal(result.resumeReason,'TIME_BUDGET');
 assert.equal(result.missingSources,4);assert.equal(result.automaticResumeRequired,true);
 const next=f.budgetRun({archive:'next exact natural backup'});
 assert.equal(next.missingSources,0);assert.equal(next.verifiedThisRun,4);assert.equal(next.automaticResumeRequired,false);
});

test('revalidation-only continuation uses the same invocation cache and does not rearchive covered receipts',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=Array.from({length:260},(_,i)=>f.add(13000+i,1));
 let previous=null;
 for(let day=0;day<20;day++){
  previous=f.budgetRun({archive:'seed-proof-'+day});
  if(previous.missingSources===0&&previous.revalidationDue===0)break;
 }
 assert.equal(previous.durablyArchivedReceipts,260);assert.equal(previous.missingSources,0);
 const stored=JSON.parse(f.store.read(f.checkpoint()).text);
 assert.ok(stored.payload.continuation.proofIndex.groups.length>128);
 const next=f.budgetRun({archive:'revalidate-only'});
 assert.equal(next.verifiedThisRun,0);assert.equal(next.missingSources,0);
 assert.equal(next.revalidationDue,0);assert.equal(next.automaticResumeRequired,false);
 assert.ok(next.optionalGroups>0);
});

function retirementFixture734(f){
 let latest=null;
 const roots=f.io.roots.slice();
 function add(seq,previous=latest){
  const d=new Date(Date.UTC(2027,0,4+seq*7)).toISOString().slice(0,10);
  const provider=ctx._jointRollingFxProvider734_(d),ce=hash('calendar-'+d);
  const plan=f.put('market-source-plan',{fixture:d}),fx=f.put('rolling-kmb-policy',{fixture:d});
  const suppliers=Object.fromEntries(['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST',provider].map(k=>[k,
   {firstObservationDate:d,lastObservationDate:d,calendarEvidenceSha:ce}]));
  const policy=f.put('joint-year-end-policy-734',{scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',ownerApproved:true,
   planRefs:[plan],planShas:[plan.sha],fxPolicyRef:fx,fxPolicySha:fx.sha,
   draft:{scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:d,periodEnd:d,calendarEvidenceSha:ce,
    calendarDays:[{date:d,status:'OPEN',evidenceSha:ce}],targets:[{date:d,window:'ROLLING_SUCCESSOR',closeSessionSha:ce,suppliers}]}});
  latest=f.put('joint-rolling-retirement-734',{scope:'VERIFIED_ROLLING_RETIREMENT_734',priorRef:previous,through:d,
   verifiedAt:1,windows:[{through:d,policyRef:policy,proofs:[{date:d,rowsSha:hash('rows-'+d),
    eventId:'job-'+hash('event-'+d),publicationSha:hash('pub-'+d)}]}]});
  f.io.roots=[...roots,latest];
  return latest;
 }
 return {add,latest:()=>latest};
}
test('retirement history is incrementally partitioned from the 72-object active roots across 25 policy rollovers',()=>{
 const f=cycleFixture();
 f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 const chain=retirementFixture734(f);
 assert.equal(f.budgetRun({archive:'before-retirement'}).rootObjects,72);
 const states=[];
 for(let i=0;i<25;i++){
  const ref=chain.add(i),r=f.budgetRun({archive:'retire-'+i});
  assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.rootObjects,72);
  assert.equal(r.retirementPending,false);assert.equal(r.retirementTailSha,ref.sha);
  assert.equal(r.automaticResumeRequired,false);states.push(r.rootObjects);
 }
 const set=JSON.parse(f.store.read(f.checkpoint()).text);
 const coverage=set.payload.retirementCoverage;
 assert.equal(coverage.head.sha,chain.latest().sha);assert.equal(coverage.tail.root.sha,coverage.head.sha);
 const originalRead=f.io.read;f.io.read=()=>{throw Error('LIVE_READ_FORBIDDEN');};
 let next=coverage.tail,before=null,count=0,rounds=0;
 do{
  const p=ctx._openConfirmedRetirementHistory734_(f.cfg,next,f.versioned,f.io,8,before);
  assert.ok(p.segmentsChecked<=8);count+=p.segmentsChecked;rounds++;
  next=p.nextLink;before=p.nextBefore;
  if(next)assert.equal(p.complete,false);else assert.equal(p.complete,true);
 }while(next);
 assert.equal(count,25);assert.equal(rounds,4);
 const restored=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,f.io);
 assert.equal(restored.complete,true);assert.equal(restored.retirementProof.complete,false);
 f.io.read=originalRead;
 const noDuplicate=f.budgetRun({archive:'unchanged-history'});
 assert.equal(noDuplicate.retirementAdvanced,false);assert.equal(noDuplicate.retirementPending,false);
 console.log('RAW_RETIREMENT_ROOT_COUNTS',JSON.stringify(states),'independent segments',count);
});
test('retirement migration saves partial tail under a budget stop and resumes exact chain without rearchiving prior proof',()=>{
 const f=cycleFixture();f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 const chain=retirementFixture734(f);for(let i=0;i<7;i++)chain.add(i);
 let time=0;
 const partial=f.budgetRun({nowFn:()=>time,onCheckpoint:()=>{time=260000;}});
 assert.equal(partial.rootObjects,72);assert.equal(partial.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');
 assert.equal(partial.retirementPending,true);assert.equal(partial.automaticResumeRequired,true);
 const checkpoint=f.checkpoint(),p=JSON.parse(f.store.read(checkpoint).text),first=p.payload.retirementCoverage.tail;
 assert.ok(first);assert.notEqual(first.root.sha,p.payload.retirementCoverage.head.sha);
 assert.equal(ctx._openConfirmedPortableEvidenceSet734_(f.cfg,p,f.versioned,f.io).complete,false);
 const next=f.budgetRun({archive:'migration-restart'});
 assert.equal(next.retirementPending,false);assert.equal(next.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 const current=JSON.parse(f.store.read(f.checkpoint()).text).payload.retirementCoverage;
 const restored=ctx._openConfirmedRetirementHistory734_(f.cfg,current.tail,f.versioned,f.io,8);
 assert.equal(restored.complete,true);assert.equal(restored.segmentsChecked,7);
 assert.equal(f.store.read(first.member.ref).name,first.member.ref.name);
 assert.equal(next.automaticResumeRequired,false);
});
test('retirement restore rejects tampered history, divergent roots and missing exact predecessor archives',()=>{
 const f=cycleFixture(),chain=retirementFixture734(f);
 const first=chain.add(0);assert.equal(f.budgetRun().retirementPending,false);
 const firstLink=JSON.parse(f.store.read(f.checkpoint()).text).payload.retirementCoverage.tail;
 chain.add(1);assert.equal(f.budgetRun({archive:'later'}).retirementPending,false);
 const latestSet=f.checkpoint(),laterLink=JSON.parse(f.store.read(latestSet).text).payload.retirementCoverage.tail;
 chain.add(2,null);
 assert.throws(()=>f.budgetRun({archive:'fork'}),/RETIREMENT_DRIFT/);assert.deepEqual(f.checkpoint(),latestSet);
 const broken=f.outside.get(firstLink.member.ref.name);f.outside.delete(firstLink.member.ref.name);
 assert.throws(()=>ctx._openConfirmedRetirementHistory734_(f.cfg,laterLink,f.versioned,f.io,8));
 f.outside.set(firstLink.member.ref.name,broken);
 assert.equal(ctx._openConfirmedRetirementHistory734_(f.cfg,laterLink,f.versioned,f.io,8).complete,true);
 const bad=JSON.parse(f.store.read(laterLink.member.ref).text);
 bad.payload.retirementSegment.previous.root=firstLink.root;bad.payload.retirementSegment.previous.member.ref.id='fake-history-reference';
 bad.sha=hash(ctx._confirmedInputCanonical_(bad.payload));
 const tampered={...laterLink,member:{sha:bad.sha,ref:f.store.create('portfolio-evidence-manifest-'+f.cfg.epoch+'-'+bad.sha+'.json',JSON.stringify(bad))}};
 // Changed manifest pointer must not permit substitution of a same-name or
 // absent predecessor; the fixture store by name is stricter here via wrapper.
 const strict={...f.versioned,read(ref){
  if(f.outside.get(ref.name)?.ref.id!==ref.id)throw Error('EXACT_REF_MISMATCH');
  return f.versioned.read(ref);
 }};
 assert.throws(()=>ctx._openConfirmedRetirementHistory734_(f.cfg,tampered,strict,f.io,8));
 assert.deepEqual(f.checkpoint(),latestSet);
});
test('retirement independently archived segment failure does not replace the committed checkpoint or retry a write',()=>{
 const f=cycleFixture(),chain=retirementFixture734(f);
 chain.add(0);f.budgetRun();const prior=f.checkpoint();chain.add(1);
 const create=f.versioned.createVerified;let failures=0;
 f.versioned.createVerified=(name,text)=>{
  if(name.startsWith('portfolio-evidence-manifest-')&&JSON.parse(text).payload.retirementSegment){
   failures++;throw Error('CONFIRMED_BACKUP_FILE_UNVERIFIED');
  }
  return create(name,text);
 };
 assert.throws(()=>f.budgetRun({archive:'interrupted-retirement'}),/CONFIRMED_BACKUP_FILE_UNVERIFIED/);
 assert.equal(failures,1);assert.deepEqual(f.checkpoint(),prior);
 f.versioned.createVerified=create;
 const next=f.budgetRun({archive:'retry-in-next-clock'});assert.equal(next.retirementPending,false);
});

test('missed retirement history discovery resumes bounded pages and exact archive tail over multiple clocks',()=>{
 const f=cycleFixture(),chain=retirementFixture734(f);for(let i=0;i<70;i++)chain.add(i);
 let first=null,last=null,rounds=0;
 do{
  last=f.budgetRun({archive:'long-missed-'+rounds});rounds++;
  if(!first)first=last;
  assert.ok(last.optionalGroups<=12);assert.equal(last.rootObjects,7);
  if(last.retirementPending)assert.equal(last.automaticResumeRequired,true);
 }while(last.retirementPending&&rounds<20);
 assert.equal(first.retirementPending,true);assert.equal(last.retirementPending,false);
 const coverage=JSON.parse(f.store.read(f.checkpoint()).text).payload.retirementCoverage;
 let link=coverage.tail,before=null,n=0;
 while(link){const r=ctx._openConfirmedRetirementHistory734_(f.cfg,link,f.versioned,f.io,8,before);
  n+=r.segmentsChecked;link=r.nextLink;before=r.nextBefore;}
 assert.equal(n,70);assert.ok(rounds>1);
 console.log('RAW_RETIREMENT_MISSED_CHAIN',n,'natural rounds',rounds);
});

test('active mandatory roots above 88 split at closed graph boundaries with independent restore and reusable root proof index',()=>{
 const f=cycleFixture();
 f.io.roots.push(...Array.from({length:155},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 const pending=f.add(20000,1);f.io.pendingMarketReceipts=[pending];
 const r=f.budgetRun();
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.rootObjects,162);
 assert.equal(r.rootPartitions,2);assert.equal(r.missingSources,0);
 const set=JSON.parse(f.store.read(f.checkpoint()).text);
 const index=set.payload.continuation.proofIndex;
 assert.ok(index.root);assert.equal(index.rootExtras.length,1);
 const opened=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,{...f.io,read(){throw Error('LIVE_READ_FORBIDDEN');}});
 assert.equal(opened.complete,true);assert.equal(opened.coveredReceipts,1);assert.equal(opened.objects,164);
 const next=f.budgetRun({archive:'same-active-roots'});assert.equal(next.rootPartitions,2);
 assert.equal(next.verifiedThisRun,0);assert.equal(next.missingSources,0);
 const damaged=clone(index);damaged.rootExtras[0].fileIndexes[0]=damaged.files.length;
 assert.throws(()=>ctx._confirmedEvidenceProofIndex734_(f.cfg,damaged),/INDEX_FORMAT/);
});

test('all 24 queued rolling policy graphs remain independently restorable alongside 72 active objects',()=>{
 const f=cycleFixture();f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 const base=f.io.roots.slice(),chain=retirementFixture734(f),policies=[];
 for(let i=0;i<24;i++){
  const node=chain.add(i),record=JSON.parse(f.io.read(node).text);policies.push(record.windows[0].policyRef);
 }
 f.io.roots=[...base,...policies];
 const r=f.budgetRun();assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(r.rootObjects,144);assert.ok(r.rootPartitions>1&&r.rootPartitions<=4);
 const data=JSON.parse(f.store.read(f.checkpoint()).text);
 const restored=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,data,f.versioned,{...f.io,read(){throw Error('LIVE_READ_FORBIDDEN');}});
 assert.equal(restored.complete,true);assert.equal(restored.objects,144);
 console.log('RAW_ACTIVE_POLICY_PARTITIONS',r.rootPartitions,restored.objects);
});


// Exercise the real owner adapter closure; a mock publishCheckpoint concealed
// the undefined canonical identifier until the verified external set was written.
function actualCheckpointFixture734(withWork=false){
 const f=cycleFixture(),properties=new Map(),records=new Map(),writes=[];
 const configured={...f.cfg,projectId:'fixture-project-734',cloudAppId:'fixture-cloud-734',
  identity:'fixture-cloud-734',release:f.cfg.packageSha,credentialSha:hash('credential'),legacyCredentialSha:hash('legacy'),
  maxObjectBytes:1000000,triggers:{}};
 const prefix='confirmed_install_'+configured.epoch+'_',key=prefix+'backup_evidence_checkpoint_v1';
 const put=(kind,data)=>{
  const text=JSON.stringify({...configured,kind,...data}),sha=hash(text),
    ref={id:'fixture-owner-'+sha.slice(0,16),name:'portfolio-owner-'+configured.epoch+'-'+kind+'-'+sha+'.json',sha};
  records.set(ref.id,{name:ref.name,text});return ref;
 };
 const fence=put('fence',{ownerReviewed:true,sourceFrozen:true,expiresAt:1000000});
 const exclusion=put('exclusion',{ownerReviewed:true,legacyExcluded:true,activeLegacyWriters:0,expiresAt:1000000});
 const control={mode:'CONFIRMED',ownerReviewed:true,expiresAt:1000000,writesOpen:true,routeActive:true,
  exclusionReceiptSha:exclusion.sha,fenceReceiptSha:fence.sha,exclusionRef:exclusion,fenceRef:fence,
  publicationRef:f.io.roots[1]};
 if(withWork){
  control.publicationRef=f.io.roots[1];
  control.scheduleApprovalRef=f.put('schedule-approval',{plan:[1]});
  control.backupPolicyRef=put('backup-policy',{ownerReviewed:true,approved:true,fenceReceiptSha:fence.sha,store:'OWNER_PRIVATE_DRIVE_FILE',
   folderId:'fixture-private-folder',expiresAt:1000000,retention:'KEEP_ALL_UNTIL_OWNER_REVIEW',seed:{epoch:configured.epoch,revision:1}});
  for(const [i,key] of ['dividend_history_ref','unattended_policy_ref','joint_cash_policy_ref','rolling_domestic_policy_ref','rolling_domestic_calendar_ref','rolling_domestic_staged_plan_ref'].entries())
   properties.set(prefix+key,JSON.stringify(f.put('dividend-history',{rows:[[i+20]]})));
 }
 const setControl=c=>properties.set(prefix+'control_ref',JSON.stringify(put('control',c)));
 setControl(control);properties.set('confirmed_install_config_v1',JSON.stringify(configured));
 let suppressReadback=false,failAdvisory=false,clock=0;
 const env={get:k=>properties.get(k)??null,set(k,v){writes.push(k);if(failAdvisory&&k.includes("backup_evidence_work_v1_"))throw Error("SYNTHETIC_PROPERTY_LIMIT");if(!suppressReadback)properties.set(k,v);},
  now:()=>clock,hash,hashBase64:f.io.hashBase64,projectId:()=>configured.projectId,readAppData:r=>records.get(r.id)??f.io.read(r),
  withUserLock:fn=>fn(),listBackupCollectionReceipts:()=>f.io.pendingMarketReceipts??[]};
 const tc=vm.createContext({});
 vm.runInContext(['confirmed-input-manifest','confirmed-regular-operations','confirmed-portable-backup','confirmed-installed-owner-ports']
  .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),tc);
 const owner=tc._makeConfirmedInstalledOwnerPorts_(env).ownerIo,capture=()=>owner.withVerifiedReadFence(()=>owner.readBackupEvidenceCapture());
 return {f,tc,capture,properties,writes,key,control,setControl,policy:expiresAt=>put('backup-policy',{ownerReviewed:true,approved:true,fenceReceiptSha:fence.sha,store:'OWNER_PRIVATE_DRIVE_FILE',folderId:'fixture-private-folder',expiresAt,retention:'KEEP_ALL_UNTIL_OWNER_REVIEW',seed:{epoch:configured.epoch,revision:1}}),advance:n=>{clock=n;},failAdvisory:()=>{failAdvisory=true;},failReadback:()=>{suppressReadback=true;}};
}
test('real owner checkpoint adapter serializes canonical ref, updates exactly once and rejects drift or failed readback',()=>{
 const f=actualCheckpointFixture734(),ref=n=>({id:'fixture-checkpoint-'+n,name:'portfolio-evidence-set-'+f.f.cfg.epoch+'-'+hash(n)+'.json',sha:hash(n)});
 const a=f.capture();assert.equal(a.checkpointRef,null);a.publishCheckpoint(ref('first'));
 assert.equal(f.properties.get(f.key),f.tc._confirmedInputCanonical_(ref('first')));
 const b=f.capture();assert.deepEqual(clone(b.checkpointRef),ref('first'));b.publishCheckpoint(ref('second'));
 assert.equal(f.properties.get(f.key),f.tc._confirmedInputCanonical_(ref('second')));
 assert.equal(f.writes.length,2);
 assert.throws(()=>b.publishCheckpoint(ref('stale')),/CONFIRMED_PORT_BACKUP_EVIDENCE_CHECKPOINT_DRIFT/);
 const c=f.capture();f.setControl({...f.control,expiresAt:1000001});
 assert.throws(()=>c.publishCheckpoint(ref('different-control')),/CONFIRMED_PORT_BACKUP_EVIDENCE_CHECKPOINT_DRIFT/);
 assert.equal(f.writes.length,2);
 const d=f.capture();f.failReadback();
 assert.throws(()=>d.publishCheckpoint(ref('unacknowledged')),/CONFIRMED_PORT_BACKUP_EVIDENCE_CHECKPOINT_READBACK/);
 assert.equal(f.writes.length,3);assert.equal(f.properties.get(f.key),f.tc._confirmedInputCanonical_(ref('second')));
 console.log('RAW_REAL_CHECKPOINT_ADAPTER','first,replace,stale,control-drift,readback');
});
test('actual checkpoint adapter and budgeted cycle integrate on first run, partial resume and exact independent restore',()=>{
 const a=actualCheckpointFixture734(),f=a.f;
 f.io.pendingMarketReceipts=[f.add(50001,1),f.add(50002,1),f.add(50003,1)];
 let time=0;
 const run=(archive,limited=false)=>a.tc._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash(archive),
  {source:{sourceGeneration:6,manifestSha:hash('source')}},f.versioned,{
   ...a.capture(),now:()=>time,startedAt:0,deadline:330000,assertStable:f.io.assertStable,
   recapture:()=>{const c=a.capture(),publish=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){publish(ref,hooks);if(limited)time=260000;}}}
  });
 const first=run('actual adapter interrupted',true);
 assert.equal(first.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(first.automaticResumeRequired,true);
 assert.equal(first.missingSources,3);assert.equal(a.writes.length,1);
 const prior=JSON.parse(a.properties.get(a.key));assert.equal(prior.sha,first.rootCheckpointSha);
 time=0;const second=run('actual adapter resume');
 assert.equal(second.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(second.missingSources,0);
 assert.equal(second.automaticResumeRequired,false);assert.ok(a.writes.length>1);
 const ref=JSON.parse(a.properties.get(a.key)),set=JSON.parse(f.store.read(ref).text);
 assert.equal(set.sha,second.setSha);
 const restored=a.tc._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,{...f.io,read(){throw Error('LIVE_READ_FORBIDDEN');}});
 assert.equal(restored.complete,true);assert.equal(second.durablyArchivedReceipts,3);
 console.log('RAW_REAL_ADAPTER_CYCLE',first.missingSources,second.missingSources,'writes',a.writes.length);
});


function runWithVerifiedRenewal734(a,opts={}){
 const f=a.f,head={source:{sourceGeneration:6,manifestSha:hash('source')}};
 let time=0,recaptures=0,stableCalls=0;
 const now=()=>time,initial=a.capture();
 const result=()=>a.tc._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash('renewal overlap'),head,f.versioned,{
  ...initial,now,startedAt:0,deadline:330000,
  assertStable(){f.io.assertStable();stableCalls++;opts.onStable?.(stableCalls);},
  recapture(){
   recaptures++;
   opts.onCapture?.(recaptures,()=>{time=opts.elapsed??250000;});
   const fresh=a.capture();
   return opts.modifyCapture?.(fresh,recaptures)??fresh;
  }
 });
 return {result,recaptures:()=>recaptures};
}
test('real control renewal changes schedule approval root during initial checkpoint and replans before publishing',()=>{
 const a=actualCheckpointFixture734(),f=a.f;
 const old=f.put('schedule-approval',{plan:[1],expiresAt:1000}),
  fresh=f.put('schedule-approval',{plan:[1],expiresAt:2000});
 a.setControl({...a.control,scheduleApprovalRef:old});
 f.io.pendingMarketReceipts=[f.add(60001,1),f.add(60002,1)];
 const p=runWithVerifiedRenewal734(a,{onCapture(n){if(n===1)a.setControl({...a.control,expiresAt:1000001,scheduleApprovalRef:fresh});}});
 const r=p.result();assert.equal(r.captureReplans,1);assert.deepEqual(clone(r.captureReplanReasons),['ROOTS']);
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.missingSources,0);
 assert.equal(a.writes.length,2);assert.equal(p.recaptures(),3);
 const set=JSON.parse(f.store.read(JSON.parse(a.properties.get(a.key))).text);
 const refs=set.payload.members.flatMap(m=>JSON.parse(f.store.read(m.ref).text).payload.refs.map(x=>x.original.sha));
 assert.ok(refs.includes(fresh.sha));assert.ok(!refs.includes(old.sha));
 assert.equal(a.tc._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,{...f.io,read(){throw Error('LIVE_READ_FORBIDDEN');}}).complete,true);
 console.log('RAW_REAL_RENEWAL_REPLAN',r.captureReplans,r.missingSources,a.writes.length);
});
test('receipt inventory growth during optional group is replanned with current evidence and a prior checkpoint',()=>{
 const a=actualCheckpointFixture734(),f=a.f;
 f.io.pendingMarketReceipts=[f.add(61001,1),f.add(61002,1)];
 const p=runWithVerifiedRenewal734(a,{onCapture(n){if(n===2)f.io.pendingMarketReceipts.push(f.add(61003,1));}});
 const r=p.result();assert.equal(r.captureReplans,1);assert.deepEqual(clone(r.captureReplanReasons),['INVENTORY']);
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.durablyArchivedReceipts,3);assert.equal(r.missingSources,0);
 assert.equal(a.writes.length,3);
});
test('repeated verified root rotation is bounded; insufficient time and actual pointer drift never publish',()=>{
 const a=actualCheckpointFixture734(),f=a.f;let p=runWithVerifiedRenewal734(a,{onCapture(n){a.setControl({...a.control,expiresAt:1000000+n,scheduleApprovalRef:f.put('schedule-approval',{plan:[1],expiresAt:n})});}});
 assert.throws(()=>p.result(),/CONFIRMED_EVIDENCE_REPLAN_LIMIT/);assert.equal(p.recaptures(),3);assert.equal(a.writes.length,0);assert.equal(a.properties.has(a.key),false);
 const b=actualCheckpointFixture734();p=runWithVerifiedRenewal734(b,{onCapture(n,advance){b.setControl({...b.control,expiresAt:1000001,scheduleApprovalRef:b.f.put('schedule-approval',{plan:[1]})});advance();}});
 assert.throws(()=>p.result(),/CONFIRMED_EVIDENCE_REPLAN_DEFERRED/);assert.equal(b.writes.length,0);
 const c=actualCheckpointFixture734();p=runWithVerifiedRenewal734(c,{onCapture(){c.properties.set(c.key,JSON.stringify({id:'changed-pointer'}));}});
 assert.throws(()=>p.result(),/CONFIRMED_EVIDENCE_CHECKPOINT_DRIFT/);assert.equal(p.recaptures(),1);assert.equal(c.writes.length,0);
});
test('uncertain actual publisher failure cannot trigger a replan even if its error text matches the private marker',()=>{
 const a=actualCheckpointFixture734();let attempts=0;
 const p=runWithVerifiedRenewal734(a,{modifyCapture(fresh){return {...fresh,publishCheckpoint(){attempts++;throw Error('CONFIRMED_EVIDENCE_REPLAN_REQUIRED');}};}});
 assert.throws(()=>p.result(),/CONFIRMED_EVIDENCE_REPLAN_REQUIRED/);assert.equal(attempts,1);assert.equal(p.recaptures(),1);assert.equal(a.writes.length,0);
 const b=actualCheckpointFixture734();const q=runWithVerifiedRenewal734(b,{onCapture(){b.f.change();}});
 assert.throws(()=>q.result(),/DATA_DRIFT/);assert.equal(q.recaptures(),1);assert.equal(b.writes.length,0);
});

test('PREFLIGHT late control change after recapture before actual checkpoint publication',()=>{
 const a=actualCheckpointFixture734(),f=a.f;
 const old=f.put('schedule-approval',{plan:[1],expiresAt:1000}),fresh=f.put('schedule-approval',{plan:[1],expiresAt:2000});
 a.setControl({...a.control,scheduleApprovalRef:old});
 f.io.pendingMarketReceipts=[f.add(62001,1)];
 let n=0;
 const p=runWithVerifiedRenewal734(a,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){n++;if(n===1)a.setControl({...a.control,expiresAt:1000001,scheduleApprovalRef:fresh});return pub(ref,hooks)}}}});
 let out;try{out=p.result()}catch(e){out={error:e.message,stage:e.confirmedEvidenceStage734}}
 console.log('PREFLIGHT_LATE_CONTROL',JSON.stringify({out,writes:a.writes.length,captures:p.recaptures(),attempts:n}));
 assert.equal(out.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(out.captureReplans,1);assert.deepEqual(clone(out.captureReplanReasons),['ROOTS']);assert.equal(out.missingSources,0);assert.equal(a.writes.length,2);
});
test('PREFLIGHT late inventory arrival after recapture before actual checkpoint publication',()=>{
 const a=actualCheckpointFixture734(),f=a.f;f.io.pendingMarketReceipts=[];let n=0;
 const p=runWithVerifiedRenewal734(a,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){n++;if(n===1)f.io.pendingMarketReceipts.push(f.add(63001,1));return pub(ref,hooks)}}}});
 const r=p.result();
 console.log('PREFLIGHT_LATE_INVENTORY',JSON.stringify({kind:r.kind,missing:r.missingSources,reportedInventory:r.inventoryReceipts,actualInventory:f.io.pendingMarketReceipts.length,writes:a.writes.length,recaptures:p.recaptures(),automaticResumeRequired:r.automaticResumeRequired}));
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.inventoryReceipts,1);assert.equal(r.durablyArchivedReceipts,1);assert.equal(r.captureReplans,1);assert.deepEqual(clone(r.captureReplanReasons),['INVENTORY']);assert.equal(r.automaticResumeRequired,false);
});

test('PREFLIGHT late financial head drift after recapture before checkpoint publication',()=>{
 const a=actualCheckpointFixture734(),f=a.f;let n=0;
 const p=runWithVerifiedRenewal734(a,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){n++;if(n===1)f.change();return pub(ref,hooks)}}}});
 let out;try{out=p.result()}catch(e){out={error:e.message}}
 console.log('PREFLIGHT_LATE_HEAD',JSON.stringify({kind:out.kind,error:out.error,writes:a.writes.length,attempts:n,automaticResumeRequired:out.automaticResumeRequired}));
 assert.match(out.error,/DATA_DRIFT/);assert.equal(a.writes.length,0);assert.equal(n,1);
});

test('final lease: control-only changes replan without duplicate pointer write',()=>{
 const a=actualCheckpointFixture734();let n=0;
 const p=runWithVerifiedRenewal734(a,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){if(++n===1)a.setControl({...a.control,expiresAt:1000001});return pub(ref,hooks)}}}});
 const r=p.result();assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.deepEqual(clone(r.captureReplanReasons),['CONTROL']);assert.equal(a.writes.length,1);
});
test('final lease: competing pointer, paused control and uncertain readback never replan',()=>{
 const a=actualCheckpointFixture734();let n=0;
 const p=runWithVerifiedRenewal734(a,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){n++;a.properties.set(a.key,JSON.stringify({id:'competing'}));return pub(ref,hooks)}}}});
 assert.throws(()=>p.result(),/CHECKPOINT_DRIFT/);assert.equal(n,1);assert.equal(a.writes.length,0);
 const b=actualCheckpointFixture734();const q=runWithVerifiedRenewal734(b,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){b.setControl({...b.control,writesOpen:false});return pub(ref,hooks)}}}});
 assert.throws(()=>q.result(),e=>{assert.equal(b.tc._confirmedBackupEvidenceHeld734_('SUPPLEMENT',6,e).failureCode,'CONFIRMED_BACKUP_PAUSED');return e.message==='CONFIRMED_BACKUP_PAUSED';});assert.equal(b.writes.length,0);
 const d=actualCheckpointFixture734();let writes=0;const r=runWithVerifiedRenewal734(d,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){writes++;d.failReadback();return pub(ref,hooks)}}}});
 assert.throws(()=>r.result(),/CHECKPOINT_READBACK/);assert.equal(d.writes.length,1);assert.equal(writes,1);
});
test('final lease: recurring control updates and exhausted time do not publish',()=>{
 const a=actualCheckpointFixture734();let n=0;
 const p=runWithVerifiedRenewal734(a,{modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){a.setControl({...a.control,expiresAt:1000000+(++n)});return pub(ref,hooks)}}}});
 assert.throws(()=>p.result(),/REPLAN_LIMIT/);assert.equal(n,3);assert.equal(a.writes.length,0);
 const b=actualCheckpointFixture734();let advance;const q=runWithVerifiedRenewal734(b,{onCapture(n,fn){advance=fn},elapsed:260000,modifyCapture(c){const pub=c.publishCheckpoint;return {...c,publishCheckpoint(ref,hooks){b.setControl({...b.control,expiresAt:1000001});advance();return pub(ref,hooks)}}}});
 assert.throws(()=>q.result(),/REPLAN_DEFERRED/);assert.equal(b.writes.length,0);
});

test('RAW scheduled rotation bypasses invalid bindings without hiding unbacked receipts',()=>{
 const f=cycleFixture(),inventory=Array.from({length:27},(_,i)=>f.add(18000+i,1));
 f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 f.io.pendingMarketReceipts=inventory.map((r,i)=>i<2?{...r,jobSha:'0'.repeat(64)}:r);
 const a=f.budgetRun({archive:'rotation day1'});
 console.log('RAW_ROTATION_DAY1',JSON.stringify({kind:a.kind,archived:a.durablyArchivedReceipts,missing:a.missingSources,unbacked:a.unbackedReceipts,deferred:a.deferredSources,unverified:a.unverifiedSources,groups:a.checkpointedGroups,reason:a.resumeReason}));
 assert.equal(a.missingSources,a.unbackedReceipts);
 assert.equal(a.missingSources,a.deferredSources+a.unverifiedSources);
 assert.ok(a.durablyArchivedReceipts>=20);
 assert.equal(a.automaticResumeRequired,true);
 const b=f.budgetRun({archive:'rotation day2'});
 assert.equal(b.durablyArchivedReceipts,25);assert.equal(b.missingSources,2);assert.equal(b.unbackedReceipts,2);
 assert.equal(b.unverifiedSources,2);assert.equal(b.deferredSources,0);assert.equal(b.resumeReason,'ROTATION_EXHAUSTED');
 assert.equal(b.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(b.automaticResumeRequired,true);
 // The actual source binding has been corrected for the next natural run.
 f.io.pendingMarketReceipts=inventory;
 const c=f.budgetRun({archive:'rotation day3'});
 assert.equal(c.durablyArchivedReceipts,27);assert.equal(c.missingSources,0);assert.equal(c.unbackedReceipts,0);
 assert.equal(c.automaticResumeRequired,false);assert.equal(c.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 console.log('RAW_ROTATION_CONVERGENCE',a.durablyArchivedReceipts,b.durablyArchivedReceipts,c.durablyArchivedReceipts);
});

test('RAW empty retained binding must never disappear from completion accounting',()=>{
 const f=cycleFixture(),empty=f.add(19000,0),good=f.add(19001,1);
 f.io.pendingMarketReceipts=[empty,good];
 const a=f.budgetRun();
 assert.equal(a.inventoryReceipts,2);assert.equal(a.durablyArchivedReceipts,1);
 assert.equal(a.missingSources,1);assert.equal(a.unbackedReceipts,1);assert.equal(a.unverifiedSources,1);assert.equal(a.deferredSources,0);
 assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(a.automaticResumeRequired,true);
 assert.equal(a.resumeReason,'ROTATION_EXHAUSTED');
 const saved=JSON.parse(f.store.read(f.checkpoint()).text);
 assert.equal(saved.payload.continuation.proofIndex.groups.flatMap(g=>g.receipts).some(r=>r.ref.sha===empty.ref.sha),false);
 console.log('RAW_EMPTY_BINDING_ACCOUNTED',a.inventoryReceipts,a.durablyArchivedReceipts,a.missingSources);
});

test('RAW missing root graph receipt outside inventory remains independently reported',()=>{
 const f=cycleFixture();f.unmap();f.io.pendingMarketReceipts=[];
 const a=f.budgetRun();
 assert.equal(a.inventoryReceipts,0);assert.equal(a.unbackedReceipts,0);
 assert.equal(a.nonInventoryMissingSources,1);assert.equal(a.missingSources,1);assert.equal(a.rootMissingSources,1);
 assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(a.automaticResumeRequired,true);
});

function outcomeOnlyFixture734(f,sequence,patch={},resultPatch={}){
 const job={kind:'NAV',testSequence:sequence},jobSha=hash(ctx._confirmedInputCanonical_(job));
 const ref=f.put('market-source-result',{job,jobSha,scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,
  outcome:'PROVIDER_UNAVAILABLE',...patch,result:{outcome:'PROVIDER_UNAVAILABLE',reason:'INDEPENDENT_NAV_FALLBACK_UNAVAILABLE',retained:[],...resultPatch}});
 return {jobSha,ref};
}
test('actual class of verified no-transport NAV failure gets receipt-only backup, never a raw source proof',()=>{
 const f=cycleFixture(),outcome=outcomeOnlyFixture734(f,20001),raw=f.add(20002,1);
 f.io.pendingMarketReceipts=[outcome,raw];
 const r=f.budgetRun();assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(r.inventoryReceipts,2);assert.equal(r.durablyArchivedReceipts,2);assert.equal(r.receiptOnlyArchivedReceipts,1);
 assert.equal(r.rawBackedArchivedReceipts,1);assert.equal(r.receiptOnlySourceState,'OUTCOME_RECEIPT_ONLY_NO_RAW');assert.equal(r.missingSources,0);
 const checkpoint=f.checkpoint(),set=JSON.parse(f.store.read(checkpoint).text);
 assert.ok(set.payload.continuation.proofIndex.groups.some(g=>g.receiptOnlyShas?.includes(outcome.ref.sha)));
 const p=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.store,{...f.io,read(){throw Error('live reads forbidden');}});
 assert.equal(p.complete,true);assert.deepEqual(Array.from(p.receiptOnlyShas),[outcome.ref.sha]);
 assert.equal(p.rawBackedCovered,1);
 const historical=ctx._findConfirmedHistoricalEvidence734_(f.cfg,checkpoint,outcome,f.store,f.io);
 assert.equal(historical.kind,'HISTORICAL_OUTCOME_RECEIPT_VERIFIED');assert.equal(historical.sourceRawVerified,false);
 const h2=ctx._findConfirmedHistoricalEvidence734_(f.cfg,checkpoint,raw,f.store,f.io);
 assert.equal(h2.kind,'HISTORICAL_EVIDENCE_VERIFIED');
 assert.equal(f.budgetRun({archive:'next finance'}).receiptOnlyArchivedReceipts,1);
});
test('receipt-only classification does not waive missing RAW or unsupported refusal classes',()=>{
 const f=cycleFixture(),good=outcomeOnlyFixture734(f,20100),bad=[
  outcomeOnlyFixture734(f,20101,{outcome:'SOURCE_ONLY'},{outcome:'SOURCE_ONLY'}),
  outcomeOnlyFixture734(f,20102,{}, {reason:'SOME_UNKNOWN_FAILURE'}),
  outcomeOnlyFixture734(f,20103,{}, {rows:[['fake financial source']]}),
  outcomeOnlyFixture734(f,20104,{}, {rawRef:{sha:hash('unretained')}}),
  outcomeOnlyFixture734(f,20105,{}, {responseBytes:100}),
  outcomeOnlyFixture734(f,20106,{sourceEvidenceVerified:true}),
  outcomeOnlyFixture734(f,20107,{}, {confirmed:true}),
  f.add(20108,0)
 ];
 f.io.pendingMarketReceipts=[good,...bad];
 const a=f.budgetRun();assert.equal(a.inventoryReceipts,9);assert.equal(a.receiptOnlyArchivedReceipts,1);
 assert.equal(a.rawBackedArchivedReceipts,0);assert.equal(a.durablyArchivedReceipts,1);
 assert.equal(a.unbackedReceipts,8);assert.equal(a.missingSources,8);assert.equal(a.automaticResumeRequired,true);
 assert.equal(a.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');
});
test('receipt-only proof index follows filtered receipts and rejects another receipt classification',()=>{
 const f=cycleFixture(),a=outcomeOnlyFixture734(f,20201),b=f.add(20202,1);
 f.io.pendingMarketReceipts=[a,b];f.budgetRun();
 const set=JSON.parse(f.store.read(f.checkpoint()).text),idx=set.payload.continuation.proofIndex;
 const witness=idx.groups.find(v=>v.receiptOnlyShas?.length);
 const malformed=clone(idx);malformed.groups.find(v=>v.receiptOnlyShas?.length).receiptOnlyShas=[hash('unrelated')];
 assert.throws(()=>ctx._confirmedEvidenceProofIndex734_(f.cfg,malformed),/INDEX_FORMAT/);
 assert.ok(witness.receiptOnlyShas.includes(a.ref.sha));
 f.io.pendingMarketReceipts=[b];
 const r=f.budgetRun({archive:'current inventory changed'});
 assert.equal(r.inventoryReceipts,1);assert.equal(r.receiptOnlyArchivedReceipts,0);assert.equal(r.rawBackedArchivedReceipts,1);
 const next=JSON.parse(f.store.read(f.checkpoint()).text);
 assert.ok(next.payload.continuation.proofIndex.groups.every(g=>!(g.receiptOnlyShas??[]).includes(a.ref.sha)));
});
test('original source no-transport metadata remains held if external coverage is invalidated',()=>{
 const f=cycleFixture(),item=outcomeOnlyFixture734(f,20301);f.io.pendingMarketReceipts=[item];
 const a=f.budgetRun();assert.equal(a.receiptOnlyArchivedReceipts,1);
 const target=[...f.outside.values()].find(v=>v.ref.name.endsWith(item.ref.sha+'.json'));
 assert.ok(target);f.versions.set(target.ref.id,'2');
 const r=f.budgetRun({archive:'version changed'});
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.receiptOnlyArchivedReceipts,1);assert.equal(r.rawBackedArchivedReceipts,0);
 assert.ok(r.newVerifiedReceipts>=1);
});
test('input inventory exactly matches observed 27 shape: one no-transport receipt and 26 RAW bindings',()=>{
 const f=cycleFixture(),item=outcomeOnlyFixture734(f,20400),rest=Array.from({length:26},(_,i)=>f.add(20401+i,1));
 f.io.pendingMarketReceipts=[item,...rest];
 f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 let r=f.budgetRun({archive:'observed class shape first'});
 for(let i=0;i<3&&r.kind!=='CONFIRMED_PORTABLE_EVIDENCE_VERIFIED';i++)r=f.budgetRun({archive:'next shape '+i});
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.inventoryReceipts,27);
 assert.equal(r.durablyArchivedReceipts,27);assert.equal(r.rawBackedArchivedReceipts,26);assert.equal(r.receiptOnlyArchivedReceipts,1);
 assert.equal(r.missingSources,0);assert.equal(r.automaticResumeRequired,false);
});
test('preflight confirmed replay must not close on receipt-only NAV',()=>{
 const f=cycleFixture(),a=outcomeOnlyFixture734(f,30001);
 const replay=f.put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:a.ref.sha,jobSha:a.jobSha});
 f.io.roots=[replay];f.io.resolveMarketReceipt=(k,d)=>k===a.jobSha&&d===a.ref.sha?a.ref:null;
 f.io.pendingMarketReceipts=[];
 const r=f.budgetRun();
 console.log('PREFLIGHT_REPLAY_NO_RAW',r.kind,r.missingSources,r.nonInventoryMissingSources,r.automaticResumeRequired);
 assert.equal(r.optionalGroups,0);assert.equal(r.resumeReason,'RAW_DEPENDENCY_MISSING');assert.equal(r.automaticResumeRequired,true);
 assert.notEqual(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
});
test('preflight byte readback without version must not report durable completion',()=>{
 const f=cycleFixture(),a=f.add(30002,1);f.io.pendingMarketReceipts=[a];
 const base=f.versioned.createVerified;f.versioned.createVerified=(n,t)=>{const r=base(n,t);return {...r,stored:{...r.stored,version:null}};};
 const r=f.budgetRun();
 console.log('PREFLIGHT_NO_VERSION',r.kind,r.durablyArchivedReceipts,r.unbackedReceipts,r.proofGroups,r.automaticResumeRequired);
 assert.notEqual(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
});
test('preflight outcome archive cannot clear a mandatory raw replay dependency in same inventory',()=>{
 const f=cycleFixture(),a=outcomeOnlyFixture734(f,30003);
 const replay=f.put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:a.ref.sha,jobSha:a.jobSha});
 f.io.roots=[replay];f.io.resolveMarketReceipt=(k,d)=>k===a.jobSha&&d===a.ref.sha?a.ref:null;
 f.io.pendingMarketReceipts=[a];
 const r=f.budgetRun();
 assert.equal(r.receiptOnlyArchivedReceipts,1);assert.equal(r.durablyArchivedReceipts,1);
 assert.equal(r.rootReplayMissingSources,1);assert.equal(r.missingSources,1);
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');assert.equal(r.automaticResumeRequired,true);
 const s=JSON.parse(f.store.read(f.checkpoint()).text);
 const p=ctx._openConfirmedPortableEvidenceSet734_(f.cfg,s,f.store,f.io);
 assert.equal(p.complete,false);assert.deepEqual(Array.from(p.replayMissing),[a.ref.sha]);
});
test('preflight missing version recovers without duplicate immutable file on next invocation',()=>{
 const f=cycleFixture(),a=f.add(30004,1);f.io.pendingMarketReceipts=[a];
 const base=f.versioned.createVerified;f.versioned.createVerified=(n,t)=>{const r=base(n,t);return {...r,stored:{...r.stored,version:null}};};
 const r=f.budgetRun();assert.equal(r.byteVerifiedWithoutDurableProof,1);assert.equal(r.unbackedReceipts,1);assert.equal(r.automaticResumeRequired,true);
 const before=[...f.outside.keys()].filter(x=>x.includes('-object-')).length;
 f.versioned.createVerified=base;
 const next=f.budgetRun();assert.equal(next.durablyArchivedReceipts,1);assert.equal(next.unbackedReceipts,0);assert.equal(next.automaticResumeRequired,false);
 assert.equal([...f.outside.keys()].filter(x=>x.includes('-object-')).length,before);
});
test('preflight exact raw replay dependency with no inventory is accepted and independently restored',()=>{
 const f=cycleFixture(),a=f.add(30005,1);
 const replay=f.put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:a.ref.sha,jobSha:a.jobSha});
 f.io.roots=[replay];f.io.resolveMarketReceipt=(k,d)=>k===a.jobSha&&d===a.ref.sha?a.ref:null;
 const r=f.budgetRun();assert.equal(r.rootReplayMissingSources,0);assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
});
test('preflight direct manifest legacy restore independently rejects unavailable replay byte proof',()=>{
 const f=evidenceFixture(),a=outcomeOnlyFixture734(f,30006);
 const replay=f.put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',receiptSha:a.ref.sha,jobSha:a.jobSha});
 f.io.roots=[replay];f.io.resolveMarketReceipt=(k,d)=>k===a.jobSha&&d===a.ref.sha?a.ref:null;
 const r=f.run();assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_PARTIAL');
 const m=JSON.parse([...f.outside.values()].find(v=>v.ref.name.endsWith(r.manifestSha+'.json')).text);
 assert.equal(ctx._openConfirmedPortableEvidence734_(f.cfg,m,f.store,f.io).complete,false);
 // Even a legacy manifest omitting the missing marker cannot fabricate proof.
 m.payload.missing=[];m.sha=hash(ctx._confirmedInputCanonical_(m.payload));
 assert.equal(ctx._openConfirmedPortableEvidence734_(f.cfg,m,f.store,f.io).complete,false);
});

function observed734(){
 const f=cycleFixture(),one=outcomeOnlyFixture734(f,20500),receipts=[one];
 for(let i=0;i<9;i++)receipts.push(f.add(20510+i,37));
 for(let i=0;i<4;i++){
  const job={kind:'NAV',testSequence:20530+i},jobSha=hash(ctx._confirmedInputCanonical_(job));
  const retained=Array.from({length:i===2?1:3},(_,j)=>{const bytes=Buffer.from('fixture-nav-'+i+'-'+j),rawSha=hash(bytes);
   const ref=f.put('market-raw',{meta:{rawSha},base64:bytes.toString('base64')});return {ref:JSON.stringify(ref),rawSha};});
  const ref=f.put('market-source-result',{job,jobSha,scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,result:{retained}});
  receipts.push({jobSha,ref});
 }
 for(let i=0;i<10;i++){
  const bytes=Buffer.from('fixture-fx-'+i),ref=f.put('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',rawSha:hash(bytes),base64:bytes.toString('base64')});
  receipts.push({jobSha:ref.sha,ref});
 }
 for(let i=0;i<3;i++){
  const date='2026-12-'+(15+i),today='2026-12-24',base='https://www.fundguide.net/Api/Fund/',code='KR5223AQ0185';
  const urls=[base+'GetFundInfo?fund_cd='+code,base+'GetFundRateGrid?fund_cd='+code+'&term_gb=01&time_gb=3&page_no=1&row_cnt=10','https://stock.naver.com/api/fund/funds/'+code+'/prices/daily?date='+today+'&size=10'];
  const originals=urls.map((url,j)=>{let b=Buffer.from('archive fixture '+i+' '+j);return {url,httpStatus:200,rawSha:hash(b),base64:b.toString('base64')};});
  const rawSha=hash(ctx._confirmedInputCanonical_(originals.map(x=>({url:x.url,sha:x.rawSha}))));
  const ref=f.put('archive-kb-nav-original-734',{scope:'ARCHIVE_KB_DUAL_SOURCE_ONLY_734',publicationAuthorized:false,code:'F00002',provider:'KB_VALUE_ST',classId:code,source:'NAVER_FUNDGUIDE_ST',date,observedAt:Date.parse(today+'T12:00:00+09:00'),url:urls[0],originals,rawSha});
  receipts.push({jobSha:ref.sha,ref});
 }
 assert.equal(receipts.length,27);f.io.roots.push(...Array.from({length:65},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 f.io.pendingMarketReceipts=receipts;
 return f;
}
test('actual observed RAW fanout shape: 9 CLOSE×37, 4 NAV, 10 FX, 3 archived NAV, one no-transport',()=>{
 const f=observed734();
 let r,history=[];
 for(let i=0;i<8;i++){r=f.budgetRun({archive:'exact-shape-'+i});history.push({archived:r.durablyArchivedReceipts,missing:r.missingSources,receiptOnly:r.receiptOnlyArchivedReceipts,groups:r.checkpointedGroups,reason:r.resumeReason});if(r.kind==='CONFIRMED_PORTABLE_EVIDENCE_VERIFIED')break;}
 console.log('ACTUAL_SHAPE_SIMULATION',JSON.stringify(history));
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(r.inventoryReceipts,27);
 assert.equal(r.durablyArchivedReceipts,27);assert.equal(r.rawBackedArchivedReceipts,26);assert.equal(r.receiptOnlyArchivedReceipts,1);
 assert.equal(r.missingSources,0);
});

test('deadline after final recapture prevents invoking checkpoint writer and resumes from root',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=[f.add(47001,1)];
 let time=0,n=0,writes=0;
 const r=f.budgetRun({nowFn:()=>time,recapture:c=>{if(++n===2)time=300000;return c;},onCheckpoint:()=>writes++});
 assert.equal(writes,1);assert.equal(r.resumeReason,'TIME_BUDGET');assert.equal(r.automaticResumeRequired,true);
 assert.equal(r.durablyArchivedReceipts,0);assert.equal(r.unbackedReceipts,1);
 const next=f.budgetRun();assert.equal(next.durablyArchivedReceipts,1);assert.equal(next.automaticResumeRequired,false);
});
test('unversioned receipt does not inflate verifiedThisRun and is retried next capture',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=[f.add(47002,1)];
 const base=f.versioned.createVerified;
 f.versioned.createVerified=(n,t)=>{const r=base(n,t);return {...r,stored:{...r.stored,version:null}};};
 const r=f.budgetRun();assert.equal(r.verifiedThisRun,0);assert.equal(r.byteVerifiedWithoutDurableProof,1);
 assert.equal(r.automaticResumeRequired,true);f.versioned.createVerified=base;
 const next=f.budgetRun();assert.equal(next.verifiedThisRun,1);assert.equal(next.automaticResumeRequired,false);
});

function seeded734(){
 const f=observed734(),all=f.io.pendingMarketReceipts;
 f.io.roots.pop();
 const schedule=n=>f.put('schedule-approval',{plan:[1],expiresAt:n});
 f.io.roots.push(schedule(1));
 f.io.pendingMarketReceipts=all.slice(14,19);
 const prior=f.budgetRun({archive:'prior'});
 assert.equal(prior.durablyArchivedReceipts,5);
 f.io.pendingMarketReceipts=all;
 const index=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.proofIndex;
 const common=index.files.find((x,i)=>x.ref.name.includes('-object-')&&index.groups.every(g=>g.fileIndexes.includes(i)));
 assert.ok(common);
 const read=f.versioned.read;
 f.versioned.read=(ref,v)=>({...read(ref),version:v?f.versions.get(ref.id):null});
 f.versioned.verifyEvidenceVersions=(items,report)=>{
  const changed=items.filter(x=>f.versions.get(x.ref.id)!==x.version);
  if(changed.length)report?.(changed.map(x=>({ref:x.ref,version:f.versions.get(x.ref.id)})));
  return !changed.length;
 };
 return {f,common,schedule};
}
test('22:27:21 capture with five prior receipts, 22:30:16 renewal and 22:31:52 final CAS',()=>{
 const {f,common,schedule}=seeded734();
 f.versions.set(common.ref.id,'2'); // same bytes, changed Drive version
 let ms=12000,commits=0,renewed=false,sets=0;
 const create=f.versioned.createVerified;
 f.versioned.createVerified=(name,body)=>{
  if(name.includes('-set-')){sets++;ms=[0,145000,173283,271460][sets]??300000;}
  return create(name,body);
 };
 const r=f.budgetRun({archive:'day1',nowFn:()=>ms,
  capture:()=>{const old=renewed;return {controlChanged:()=>old!==renewed};},
  onCheckpoint:()=>{if(++commits===2){ms=175000;renewed=true;f.io.roots.splice(-1,1,schedule(2));}}});
 const row=r=>[r.inventoryReceipts,r.durablyArchivedReceipts,r.unbackedReceipts,r.previouslyVerifiedReceipts,r.verifiedThisRun,r.revalidationDue,r.checkpointedGroups,r.captureReplans,r.resumeReason,r.supplementFailureCode];
 console.log('RAW_TIMED',JSON.stringify(row(r)),sets,r.priorAudit);
 assert.equal(r.previouslyVerifiedReceipts,5);assert.equal(r.durablyArchivedReceipts,9);
 assert.equal(r.captureReplans,1);assert.equal(commits,3);assert.equal(sets,3);
 assert.equal(r.priorAudit.reboundFiles,1);
 const set=JSON.parse(f.store.read(f.checkpoint()).text);
 const roots=set.payload.members.flatMap(m=>JSON.parse(f.store.read(m.ref).text).payload.refs.map(v=>v.original.sha));
 assert.ok(roots.includes(f.io.roots.at(-1).sha));
 let last=r;
 for(let n=2;n<=10&&last.automaticResumeRequired;n++){
  let t=0,count=0;
  const before=last.durablyArchivedReceipts;
  f.versioned.createVerified=create;
  last=f.budgetRun({archive:'day'+n,nowFn:()=>t,onCheckpoint:()=>{if(++count===3)t=260000;}});
  console.log('RAW_RESUME',n,JSON.stringify(row(last)));
  assert.equal(last.previouslyVerifiedReceipts,before);
  assert.equal(last.durablyArchivedReceipts,before+last.verifiedThisRun);
 }
 assert.equal(last.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(last.rawBackedArchivedReceipts,26);assert.equal(last.receiptOnlyArchivedReceipts,1);
});
test('pre-copy control hint recaptures once and expiry blocks publication',()=>{
 for(const expired of [false,true]){
  const a=actualCheckpointFixture734(),p=runWithVerifiedRenewal734(a);
  a.setControl({...a.control,expiresAt:expired?0:1000001});
  if(expired){assert.throws(p.result,/CONFIRMED_PORT_CONTROL/);assert.equal(a.writes.length,0);}
  else{assert.deepEqual(clone(p.result().captureReplanReasons),['CONTROL_BEFORE_COPY']);assert.equal(a.writes.length,1);}
  const held=code=>a.tc._confirmedBackupEvidenceHeld734_('ROOT',6,Error(code));
  assert.equal(held('OWNER_STAGE_BUSY').resumeReason,'LOCK_BUSY');
  assert.equal(held('CONFIRMED_PORT_CONTROL').automaticResumeRequired,undefined);
 }
});
test('changed source bytes cannot be rebound on a metadata version change',()=>{
 const {f}=seeded734(),idx=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.proofIndex;
 const file=idx.files.find(x=>x.ref.name.endsWith(f.io.pendingMarketReceipts[14].ref.sha+'.json'));
 assert.ok(file);
 f.versions.set(file.ref.id,'2');
 const read=f.versioned.read;
 f.versioned.read=(ref,v)=>ref.id===file.ref.id&&v?{...read(ref,v),text:'changed'}:read(ref,v);
 let t=0;
 const r=f.budgetRun({nowFn:()=>t,onCheckpoint:()=>{t=260000;}});
 assert.ok(r.previouslyVerifiedReceipts<5);assert.equal(r.priorAudit.reboundFiles,0);
});
test('lost set acknowledgement stops this cycle and resumes from last pointer',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=[f.add(81000,1)];
 const create=f.versioned.createVerified;let sets=0;
 f.versioned.createVerified=(n,b)=>{const out=create(n,b);if(n.includes('-set-')&&++sets===2)throw Error('lost');return out;};
 const r=f.budgetRun();assert.equal(sets,2);assert.equal(r.durablyArchivedReceipts,0);assert.equal(r.automaticResumeRequired,true);
 f.versioned.createVerified=create;assert.equal(f.budgetRun().durablyArchivedReceipts,1);
});
test('renewal discovered only after copying at +271.46s preserves earlier checkpoint',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=[f.add(81001,1)];
 let time=0,n=0;
 const r=f.budgetRun({nowFn:()=>time,recapture:c=>{if(++n===2){time=271460;return {...c,roots:[...c.roots,f.put('dividend-history',{rows:[[77]]})]};}return c;}});
 assert.equal(r.resumeReason,'TIME_BUDGET');assert.equal(r.checkpointedGroups,1);
 assert.equal(r.supplementFailureCode,'CONFIRMED_EVIDENCE_REPLAN_DEFERRED');assert.equal(r.automaticResumeRequired,true);
});

// 12/27 owner read-only evidence: prior 5 witnesses, current 2,
// 81 prior external metadata files: 73 exact, four object and four manifest versions drifted.
function priorFive812(){
 const f=observed734(),all=f.io.pendingMarketReceipts;
 // Five previous independent receipt witnesses sharing the same active roots.
 f.io.roots.pop();
 for(let i=0;i<5;i++){
  f.io.pendingMarketReceipts=all.slice(14,15+i);
  assert.equal(f.budgetRun({archive:'prior812-'+i}).durablyArchivedReceipts,i+1);
 }
 f.io.pendingMarketReceipts=all;
 const prior=f.checkpoint(),idx=JSON.parse(f.store.read(prior).text).payload.continuation.proofIndex;
 assert.equal(idx.groups.length,5);
 const memberIds=new Set(idx.groups.map(g=>g.member.ref.id)),manifests=idx.files.filter(x=>memberIds.has(x.ref.id)).slice(0,4);
 const commons=idx.files.filter((x,i)=>x.ref.name.includes('-object-')&&idx.groups.every(g=>g.fileIndexes.includes(i))).slice(0,4);
 assert.equal(manifests.length,4);assert.equal(commons.length,4);
 const ids=new Set(idx.groups.flatMap(g=>g.fileIndexes)),count=ids.size;
 for(const x of [...manifests,...commons])f.versions.set(x.ref.id,'2');
 function setReporter(enabled=true){
  f.versioned.read=(ref,v)=>({...f.store.read(ref),version:v?f.versions.get(ref.id):null});
  f.versioned.verifyEvidenceVersions=(items,report)=>{
   const changed=items.filter(x=>f.versions.get(x.ref.id)!==x.version);
   if(changed.length&&enabled)report?.(changed.map(x=>({ref:x.ref,version:f.versions.get(x.ref.id)})));
   return !changed.length;
  };
 }
 setReporter();
 return {f,prior,idx,manifests,commons,count,setReporter};
}
test('812 actual drift shape: four content-addressed objects and four exact member manifests rebind, five prior receipts survive',()=>{
 const {f,count}=priorFive812();let t=0;
 const r=f.budgetRun({archive:'manifest812',nowFn:()=>t,onCheckpoint:()=>{t=260000}});
 console.log('RAW812_PRIOR_DRIFT',JSON.stringify({files:count,unchanged:count-8,mismatch:8,manifest:4,object:4,prior:r.previouslyVerifiedReceipts,durable:r.durablyArchivedReceipts,audit:r.priorAudit}));
 assert.equal(r.previouslyVerifiedReceipts,5);assert.equal(r.durablyArchivedReceipts,5);
 assert.equal(r.priorAudit.reboundFiles,8);assert.equal(r.priorAudit.manifestRebound,4);
 assert.equal(r.verifiedThisRun,0);assert.equal(r.automaticResumeRequired,true);
});
test('812 pre-existing current two-only pointer recovers missing prior witnesses along bounded authenticated history',()=>{
 const {f,setReporter,idx}=priorFive812();
 const priorShas=new Set(idx.groups.flatMap(g=>g.receipts.map(r=>r.ref.sha)));
 // Old production rejected any metadata version mismatch, dropping all five.
 setReporter(false);
 let time=0,groups=0;
 const old=f.budgetRun({archive:'old-drop',nowFn:()=>time,onCheckpoint:()=>{if(++groups===2)time=260000}});
 assert.equal(old.previouslyVerifiedReceipts,0);assert.equal(old.durablyArchivedReceipts,2);
 const oldRef=f.checkpoint();
 const oldIndex=JSON.parse(f.store.read(oldRef).text).payload.continuation.proofIndex;
 const oldShas=new Set(oldIndex.groups.flatMap(g=>g.receipts.map(r=>r.ref.sha)));
 const union=new Set([...oldShas,...priorShas]);
 setReporter(true);time=0;
 const r=f.budgetRun({archive:'history812',nowFn:()=>time,onCheckpoint:()=>{time=260000}});
 console.log('RAW812_HISTORY',JSON.stringify({old:old.durablyArchivedReceipts,prior:r.previouslyVerifiedReceipts,durable:r.durablyArchivedReceipts,audit:r.priorAudit}));
 assert.equal(r.priorAudit.historyRecovered,union.size-oldShas.size);assert.equal(r.previouslyVerifiedReceipts,union.size);assert.equal(r.durablyArchivedReceipts,union.size);
 assert.ok(r.priorAudit.manifestRebound>=3);assert.ok(r.priorAudit.historySets<=4);
 const set=JSON.parse(f.store.read(f.checkpoint()).text);assert.deepEqual(clone(set.payload.continuation.previousSetRef),clone(oldRef));
 const recovered=new Set(set.payload.continuation.proofIndex.groups.flatMap(g=>g.receipts.map(r=>r.ref.sha)));
 assert.deepEqual([...recovered].sort(),[...union].sort());
 let next=r;
 for(let i=0;i<8&&next.automaticResumeRequired;i++){time=0;let g=0;next=f.budgetRun({archive:'history-next-'+i,nowFn:()=>time,onCheckpoint:()=>{if(++g===3)time=260000}});}
 assert.equal(next.durablyArchivedReceipts,27);assert.equal(next.rawBackedArchivedReceipts,26);assert.equal(next.receiptOnlyArchivedReceipts,1);
 assert.equal(next.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
});
test('812 modified manifest payload or altered member digest is never rebound',()=>{
 for(const mode of ['payload','digest','reference']){
  const f=cycleFixture();const rec=f.add(81201,1);f.io.pendingMarketReceipts=[rec];assert.equal(f.budgetRun().durablyArchivedReceipts,1);
  const idx=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.proofIndex,ref=idx.groups[0].member.ref;
  f.versions.set(ref.id,'2');
  f.versioned.read=(r,v)=>{
   const out=f.store.read(r);
   if(v&&r.id===ref.id){const bad=JSON.parse(out.text);if(mode==='payload')bad.payload.readOnly=false;else if(mode==='digest')bad.sha=hash('wrong');else bad.payload.refs[0].archived.id='wrong-ref-id';return {...out,text:JSON.stringify(bad),version:'2'}}
   return {...out,version:v?f.versions.get(r.id):null};
  };
  f.versioned.verifyEvidenceVersions=(items,report)=>{const changed=items.filter(x=>f.versions.get(x.ref.id)!==x.version);if(changed.length)report?.(changed.map(x=>({ref:x.ref,version:f.versions.get(x.ref.id)})));return !changed.length;};
  let t=0;const r=f.budgetRun({archive:'tampered-'+mode,nowFn:()=>t,onCheckpoint:()=>{t=260000}});
  assert.equal(r.previouslyVerifiedReceipts,0,mode);assert.equal(r.durablyArchivedReceipts,0,mode);assert.equal(r.priorAudit.manifestRebound,0,mode);
 }
});
test('812 final version race rejects otherwise valid manifest and preserves unverified state',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=[f.add(81202,1)];assert.equal(f.budgetRun().durablyArchivedReceipts,1);
 const idx=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.proofIndex,ref=idx.groups[0].member.ref;
 f.versions.set(ref.id,'2');
 f.versioned.read=(r,v)=>({...f.store.read(r),version:v?f.versions.get(r.id):null});
 f.versioned.verifyEvidenceVersions=(items,report)=>{
  const proposed=items.find(x=>x.ref.id===ref.id);
  if(proposed?.version==='2')return false;
  const changed=items.filter(x=>f.versions.get(x.ref.id)!==x.version);
  if(changed.length)report?.(changed.map(x=>({ref:x.ref,version:f.versions.get(x.ref.id)})));
  return !changed.length;
 };
 let t=0;const r=f.budgetRun({archive:'race812',nowFn:()=>t,onCheckpoint:()=>{t=260000}});
 assert.equal(r.previouslyVerifiedReceipts,0);assert.equal(r.priorAudit.manifestRebound,0);assert.equal(r.automaticResumeRequired,true);
});
test('812 recovered predecessor witnesses survive a pre-publication control replan without a second history sweep',()=>{
 const {f,setReporter,idx}=priorFive812();setReporter(false);
 let t=0,groups=0;const old=f.budgetRun({archive:'old-replan812',nowFn:()=>t,onCheckpoint:()=>{if(++groups===2)t=260000}});assert.equal(old.durablyArchivedReceipts,2);
 const oldIdx=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.proofIndex;
 const expected=new Set([...idx.groups,...oldIdx.groups].flatMap(g=>g.receipts.map(r=>r.ref.sha))).size;
 setReporter(true);t=0;let recaptures=0;
 const r=f.budgetRun({archive:'replan812',nowFn:()=>t,
  recapture:c=>{if(++recaptures===1){f.io.roots.push(f.put('dividend-history',{rows:[[812123]]}));return {...c,roots:f.io.roots};}return c;},
  onCheckpoint:()=>{t=260000}});
 assert.equal(r.captureReplans,1);assert.equal(r.durablyArchivedReceipts,expected);assert.equal(r.previouslyVerifiedReceipts,expected);
 assert.ok(r.priorAudit.historyReused>0);assert.equal(r.priorAudit.historySets,0);
});
test('812 corrupt authenticated predecessor content never establishes coverage',()=>{
 const {f,setReporter}=priorFive812();setReporter(false);
 let t=0,groups=0;assert.equal(f.budgetRun({archive:'old-bad-chain812',nowFn:()=>t,onCheckpoint:()=>{if(++groups===2)t=260000}}).durablyArchivedReceipts,2);
 const previous=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.previousSetRef;
 setReporter(true);const read=f.versioned.read;
 f.versioned.read=(ref,v)=>ref.id===previous.id?{...read(ref,v),text:'{"payload":{},"sha":"bad"}'}:read(ref,v);
 t=0;const r=f.budgetRun({archive:'rejected-chain812',nowFn:()=>t,onCheckpoint:()=>{t=260000}});
 assert.equal(r.priorAudit.historyRejected,1);assert.equal(r.priorAudit.historyRecovered,0);assert.equal(r.durablyArchivedReceipts,2);
 assert.equal(r.automaticResumeRequired,true);
});
test('812 history revalidation deferred by budget is carried but never counted durable, next natural capture converges',()=>{
 const {f,setReporter}=priorFive812();setReporter(false);
 let time=0,groups=0;assert.equal(f.budgetRun({archive:'old-budget812',nowFn:()=>time,onCheckpoint:()=>{if(++groups===2)time=260000}}).durablyArchivedReceipts,2);
 setReporter(true);time=0;const previous=JSON.parse(f.store.read(f.checkpoint()).text).payload.continuation.previousSetRef;
 // Consume time only when the first historical checkpoint was read; root
 // history is bounded and optional, current proofs remain authoritative.
 const read=f.versioned.read;
 f.versioned.read=(ref,v)=>{const out=read(ref,v);if(ref.id===previous.id)time=220000;return out};
 const r=f.budgetRun({archive:'budget812',nowFn:()=>time,onCheckpoint:()=>{time=260000}});
 assert.equal(r.priorAudit.historyDeferred,true);assert.equal(r.priorAudit.historyRecovered,0);
 assert.equal(r.durablyArchivedReceipts,2);assert.equal(r.automaticResumeRequired,true);
 f.versioned.read=read;time=0;let next=r;
 for(let i=0;i<8&&next.automaticResumeRequired;i++){time=0;let g=0;next=f.budgetRun({archive:'budget-resume-'+i,nowFn:()=>time,onCheckpoint:()=>{if(++g===3)time=260000}});}
 assert.equal(next.durablyArchivedReceipts,27);assert.equal(next.rawBackedArchivedReceipts,26);assert.equal(next.receiptOnlyArchivedReceipts,1);
});

test('boundary734 RAW stalled budget and measured next scheduled throughput',()=>{
 const f=cycleFixture();f.io.pendingMarketReceipts=Array.from({length:9},(_,i)=>f.add(18000+i,1));
 let time=0;
 const run=(root,archive)=>{time=0;return f.budgetRun({archive,deadline:300000,nowFn:()=>time,onCheckpoint:()=>{time=time?time+45000:root;}});};
 const a=run(225000,'a');assert.equal(a.rawProgress,'NOT_SAMPLED');assert.equal(a.automaticResumeRequired,true);
 const b=run(145000,'b');assert.equal(b.verifiedThisRun,4);assert.equal(b.verifiedPerMinute,2.67);
 assert.equal(b.rawProgress,'ADVANCING');assert.equal(b.automaticResumeRequired,true);
 const d=f.budgetRun({archive:'c'});assert.equal(d.rawProgress,'INVENTORY_COVERED');assert.equal(d.previouslyVerifiedReceipts,4);
 assert.equal(d.automaticResumeRequired,false);
});

function rootBoundary734(){
 const f=cycleFixture(),inventory=[];
 f.io.roots.push(...Array.from({length:42},(_,i)=>f.put('dividend-history',{rows:[[i]]})));
 f.io.pendingMarketReceipts=inventory;
 for(const group of [[13],[13],[1,32]]){
  for(const n of group)inventory.push(f.add(22000+inventory.length,n));
  f.budgetRun();
 }
 const prior=f.checkpoint(),body={sourceReviewRef:f.io.roots[0],policyApproval:{sourceKind:'JOINT_CASH',date:'2026-12-23'},padding:''};
 let ref=f.put('publication',body);
 body.padding='x'.repeat(809401-Buffer.byteLength(f.records.get(ref.id).text));
 ref=f.put('publication',body);f.io.roots.push(ref);
 return {f,prior,inventory,ref};
}
function scheduledBoundary734(x,slow,stop=''){
 const {f,ref}=x,logs=[],base=f.versioned;let time=0,checks=0,largeReads=0,creates=0;
 const store={...base,verifyEvidenceVersions(items,...rest){
  if(slow)time+=checks++===0?80000:65000;
  return base.verifyEvidenceVersions(items,...rest);
 },createVerified(name,text){
  if(name.includes(ref.sha)){largeReads++;if(!f.outside.has(name))creates++;if(slow)time+=85000;}
  const result=base.createVerified(name,text);
  if(stop&&name.includes('-'+stop+'-'))time=296000;
  if(stop==='renew'&&name.includes(ref.sha)&&!x.renewed){
   x.renewed=true;f.io.roots=[...f.io.roots,f.put('schedule-approval',{revision:2})];
  }
  return result;
 }};
 const h={head:{revision:36},source:{sourceGeneration:6,manifestSha:hash('source')},snapshotGeneration:23,pending:false};
 const sc=vm.createContext({console:{log:s=>logs.push(JSON.parse(s))},_confirmExistingSnapshotTrigger_:()=>{},
  core:()=>{time=20000;return {head:h.head,archiveSha:hash('new core'),backupReadback:true,restoreReadOnly:true};}});
 for(const n of ['input-manifest','portable-backup','regular-operations'])vm.runInContext(readFileSync(new URL('./confirmed-'+n+'.gs.txt',import.meta.url),'utf8'),sc);
 sc._saveConfirmedPortableBackup_=sc.core;
 const io={withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),
  readBackupPolicy:()=>({seed:{}}),openExternalBackup:()=>store,now:()=>time,hash,
  readBackupEvidenceCapture:()=>({...f.io,checkpointRef:x.pointer??x.prior,publishCheckpoint:r=>{if(stop==='pointer')throw Error('CONFIRMED_PORT_BACKUP_EVIDENCE_CHECKPOINT_READBACK');x.pointer=r;}})};
 sc._runConfirmedScheduledBackup_(f.cfg,io,{inspect:()=>h},{});
 return {logs,largeReads,creates,time,r:logs.at(-1)};
}
test('rootBoundary734 slow prior verification must leave time for independently readable publication',()=>{
 const x=rootBoundary734(),{f,prior}=x;
 const proof=JSON.parse(f.store.read(prior).text).payload.continuation.proofIndex;
 assert.equal(proof.files.length,115);assert.equal(proof.groups.length,3);
 const a=scheduledBoundary734(x,true);
 assert.ok(x.pointer);assert.equal(a.time,250000);assert.equal(a.creates,1);
 assert.equal(a.r.durablyArchivedReceipts,3);assert.equal(a.r.revalidationDue,1);
 assert.equal(a.r.automaticResumeRequired,true);assert.equal(a.r.resumeReason,'TIME_BUDGET');
 const timing=a.logs.find(v=>v.lane==='ROOT'&&v.status==='READBACK');assert.equal(timing.stageTotalsMs.ROOT_COPY,85000);assert.equal(timing.stageTotalsMs.PRIOR_PROOF_REVALIDATION,145000);
 for(let i=0;i<5;i++)x.inventory.push(f.add(24000+i,1));
 const b=scheduledBoundary734(x,false);
 assert.equal(b.r.durablyArchivedReceipts,9);assert.equal(b.r.unbackedReceipts,0);
 assert.equal(b.r.revalidationDue,0);assert.equal(b.creates,0);assert.equal(b.r.automaticResumeRequired,false);
 assert.ok(b.logs.some(v=>v.lane==='OPTIONAL'&&v.status==='READBACK'));
});
for(const [stop,phase] of [['object','MANIFEST_WRITE'],['manifest','CHECKPOINT_WRITE'],['set','CHECKPOINT_PUBLISH'],['pointer','CHECKPOINT_PUBLISH']]){
 test('rootBoundary734 interrupted '+stop+' reuses exact archived bytes at next scheduled capture',()=>{
  const x=rootBoundary734(),a=scheduledBoundary734(x,false,stop);
  assert.equal(x.pointer,undefined);assert.equal(a.creates,1);
  assert.ok(a.logs.some(v=>v.phase===phase&&v.status==='HELD'));
  assert.equal(a.r.failureCode,stop==='pointer'?'CONFIRMED_PORT_BACKUP_EVIDENCE_CHECKPOINT_READBACK':'CONFIRMED_EVIDENCE_BUDGET_DEFERRED');
  const b=scheduledBoundary734(x,false);
  assert.equal(b.creates,0);assert.equal(b.largeReads,1);assert.equal(b.r.unbackedReceipts,0);assert.equal(b.r.durablyArchivedReceipts,4);
 });
}
test('rootBoundary734 renewal after object with insufficient recapture time and version drift',()=>{
 const x=rootBoundary734(),a=scheduledBoundary734(x,true,'renew');
 assert.equal(a.r.failureCode,'CONFIRMED_EVIDENCE_REPLAN_DEFERRED');assert.equal(x.pointer,undefined);
 const {f,inventory,prior}=x;
 const idx=JSON.parse(f.store.read(prior).text).payload.continuation.proofIndex;
 const changed=idx.files.find(x=>x.ref.name.endsWith(inventory[0].ref.sha+'.json'));
 f.versions.set(changed.ref.id,'2');
 const create=f.versioned.createVerified;
 f.versioned.createVerified=(n,t)=>{if(n===changed.ref.name)throw Error('CONFIRMED_BACKUP_FILE_UNVERIFIED');return create(n,t);};
 const b=scheduledBoundary734(x,false);
 assert.equal(b.r.unbackedReceipts,1);assert.equal(b.r.supplementFailureCode,'CONFIRMED_BACKUP_FILE_UNVERIFIED');
 assert.equal(b.creates,0);assert.equal(b.largeReads,1);
 f.versioned.createVerified=create;
 const c=scheduledBoundary734(x,false);assert.equal(c.r.unbackedReceipts,0);assert.equal(c.r.durablyArchivedReceipts,4);
});

// Same bounded slow store every scheduled invocation; no faster second-run
// assumption. The actual private owner adapter persists only object progress.
test('workProgress734 repeated slow root copy converges without treating partial objects as final coverage',()=>{
 const a=actualCheckpointFixture734(true),f=a.f,head={source:{sourceGeneration:6,manifestSha:hash('source')}};
 const base=f.versioned;let time=0,attempts=0,objectCreates=0,byteReads=0,versionChecks=0;
 const store={...base,createVerified(name,text){
  if(name.startsWith('portfolio-evidence-object-')){time+=45000;byteReads++;if(!f.outside.has(name))objectCreates++;}
  else time+=10000;
  return base.createVerified(name,text);
 },verifyEvidenceVersions(items,...rest){time+=3000;versionChecks++;return base.verifyEvidenceVersions(items,...rest);}};
 const run=(noJournal=false)=>{time=0;attempts++;return a.tc._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash('same-finance'),head,store,{
  ...a.capture(),...(noJournal?{workProgress:null}:{}),now:()=>time,startedAt:0,deadline:215000,assertStable:f.io.assertStable,recapture:a.capture});};
 const stalled=()=>run(true);assert.throws(stalled,/BUDGET_DEFERRED/);const baselineReads=byteReads;assert.throws(stalled,/BUDGET_DEFERRED/);assert.equal(byteReads,2*baselineReads);assert.equal(a.properties.has(a.key),false);
 attempts=0;byteReads=0;objectCreates=0;
 assert.throws(run,/CONFIRMED_EVIDENCE_BUDGET_DEFERRED/);
 assert.equal(a.properties.has(a.key),false,'partial object journal is not final pointer');
 const hints=()=>[...a.properties.entries()].filter(([k])=>k.includes('backup_evidence_work_v1_')).flatMap(([,v])=>JSON.parse(v).payload.entries);
 const first=hints().length;assert.ok(first>=2&&first<8);
 const readBefore=byteReads;
 let result;for(let i=0;i<6&&!result;i++){try{result=run();}catch(e){assert.match(e.message,/CONFIRMED_EVIDENCE_BUDGET_DEFERRED/);}}
 assert.ok(result,'identical slow budget must eventually finish');
 assert.equal(result.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(result.automaticResumeRequired,false);
 assert.ok(result.workInProgress.revalidated>0);assert.ok(a.properties.has(a.key));
 assert.equal(a.writes.filter(k=>k===a.key).length,1);
 const set=JSON.parse(f.store.read(JSON.parse(a.properties.get(a.key))).text);
 assert.equal(a.tc._openConfirmedPortableEvidenceSet734_(f.cfg,set,store,{...f.io,read(){throw Error('LIVE_READ_FORBIDDEN');}}).complete,true);
 console.log('RAW_WORK_IN_PROGRESS734',JSON.stringify({first,attempts,objectCreates,initialByteReads:readBefore,totalByteReads:byteReads,versionChecks,audit:result.workInProgress,rootObjects:result.rootObjects}));
});
test('workProgress734 rejects corrupt hints and exact version drift and retains independent final restore',()=>{
 const a=actualCheckpointFixture734(true),f=a.f,head={source:{sourceGeneration:6,manifestSha:hash('source')}};
 const base=f.versioned;let time=0,readbacks=0;
 const slow={...base,createVerified(name,text){if(name.startsWith('portfolio-evidence-object-'))time+=50000;return base.createVerified(name,text);}};
 assert.throws(()=>a.tc._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash('f'),head,slow,{
  ...a.capture(),now:()=>time,startedAt:0,deadline:220000,assertStable:f.io.assertStable,recapture:a.capture}),/BUDGET_DEFERRED/);
 const hints=[...a.properties.entries()].filter(([k])=>k.includes('backup_evidence_work_v1_'));
 assert.ok(hints.length>=2);
 const [badKey,badValue]=hints[0],bad=JSON.parse(badValue),badName='portfolio-evidence-object-'+f.cfg.epoch+'-'+bad.payload.entries[0][0]+'.json';
 bad.payload.entries[0][2]='999';a.properties.set(badKey,JSON.stringify(bad)); // SHA mismatch
 assert.deepEqual(clone(a.capture().workProgress.read([badName])),[]);
 const drift=JSON.parse(hints[1][1]).payload.entries[0],driftName='portfolio-evidence-object-'+f.cfg.epoch+'-'+drift[0]+'.json';
 f.versions.set(drift[1],'2');
 const checked={...base,createVerified(name,text){if(name===driftName||name===badName)readbacks++;return base.createVerified(name,text);}};
 const result=a.tc._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash('f'),head,checked,{
  ...a.capture(),now:()=>0,startedAt:0,deadline:330000,assertStable:f.io.assertStable,recapture:a.capture});
 assert.equal(result.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');assert.equal(readbacks,2);
 assert.ok(result.workInProgress.rejected>=1);
});
test('workProgress734 changed control and expired policy prohibit advisory writes; uncertain writes are not retried',()=>{
 const a=actualCheckpointFixture734(true),f=a.f,cap=a.capture(),name='portfolio-evidence-object-'+f.cfg.epoch+'-'+f.raw.sha+'.json',
  pair=f.versioned.createVerified(name,f.io.read(f.raw).text),items=[{ref:pair.ref,version:pair.stored.version}];
 a.setControl({...a.control,expiresAt:999999});
 assert.equal(cap.workProgress.remember(items),false);assert.equal(a.writes.length,0);
 const fresh=a.capture();a.advance(1000000);
 assert.equal(fresh.workProgress.remember(items),false);assert.equal(a.writes.length,0);
 const b=actualCheckpointFixture734(true),before=b.capture();b.failReadback();
 assert.throws(()=>before.workProgress.remember(items),/CONFIRMED_EVIDENCE_PROGRESS_WRITE_UNCERTAIN/);
 assert.equal(b.writes.length,1);assert.equal(b.properties.has(b.key),false);
});
test('processStatus734 separates source, approval, uncertain publication, and historical readback',()=>{
 const date='2026-12-24',ref={sha:hash('a')},source={manifestSha:hash('m'),sourceGeneration:2},
  journal={state:'STARTED',intent:{date,expectedSource:source,nextSource:{manifestSha:hash('n'),sourceGeneration:3},
   policySha:hash('p'),reviewSha:hash('r'),evidenceSha:hash('e'),controlSha:hash('c'),impacts:[{date,rowsSha:hash('rows')}]}};
 const p=ctx._jointScheduledProcessStatus734_(date,{domestic:[{kind:'closingPrices',ref,receiptRef:ref,replayRef:ref,rowsSha:hash('row')}],
  missing:[{kind:'F00001',reason:'NO_PUBLISHED_ROWS'},{kind:'F00002',reason:'RAW_REPLAY_MISSING'}]},null);
 assert.equal(p.sourceStages[0].status,'EXACT_EVIDENCE_VERIFIED');assert.equal(p.sourceStages[1].status,'WAITING_SOURCE');assert.equal(p.sourceStages[2].status,'RECEIPT_ONLY_NOT_REPLAY_VERIFIED');
 assert.equal(p.nextAction,'READ_EXACT_SOURCE_EVIDENCE');assert.equal(p.publicationAuthorized,false);
 assert.equal(ctx._jointScheduledProcessStatus734_(date,null,journal).nextAction,'READ_COMMIT_BEFORE_ANY_RETRY');
 assert.equal(ctx._jointScheduledProcessStatus734_(date,null,{...journal,state:'PERSISTED',publicationSha:hash('pub')}).nextAction,'VERIFY_COMMIT_AND_EVALUATION');
 const done=ctx._jointScheduledProcessStatus734_(date,null,{...journal,state:'VERIFIED_READBACK',publicationSha:hash('pub')});
 assert.equal(done.storage,'HISTORICAL_VERIFIED_JOURNAL');assert.equal(done.display,'NOT_INSPECTED');assert.equal(done.rawBackup,'NOT_INSPECTED');
 assert.equal(ctx._jointScheduledProcessStatus734_(date,null,{...journal,state:'VERIFIED_READBACK'}).nextAction,'HOLD_INVALID_JOURNAL');
});

test('workProgress734 advisory quota/uncertain acknowledgement disables advisory retry but never substitutes final checkpoint proof',()=>{
 const a=actualCheckpointFixture734(true),f=a.f,head={source:{sourceGeneration:6,manifestSha:hash('source')}};
 a.failAdvisory();
 const result=a.tc._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash('f'),head,f.versioned,{
  ...a.capture(),now:()=>0,startedAt:0,deadline:330000,assertStable:f.io.assertStable,recapture:a.capture});
 assert.equal(result.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(result.workInProgress.writeUncertain,1);assert.equal(result.workInProgress.recorded,0);
 assert.equal(a.writes.filter(k=>k.includes('backup_evidence_work_v1_')).length,1);
 assert.equal(a.writes.filter(k=>k===a.key).length,1);
 const set=JSON.parse(f.store.read(JSON.parse(a.properties.get(a.key))).text);
 assert.equal(a.tc._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,{...f.io,read(){throw Error('LIVE_READ_FORBIDDEN');}}).complete,true);
});

test('workProgress734 backup policy drift cannot publish a set captured in the prior store scope',()=>{
 const a=actualCheckpointFixture734(true),f=a.f,head={source:{sourceGeneration:6,manifestSha:hash('source')}};
 let switched=false;
 assert.throws(()=>a.tc._runConfirmedPortableEvidenceBudgetedCycle734_(f.cfg,hash('f'),head,f.versioned,{
  ...a.capture(),now:()=>0,startedAt:0,deadline:330000,assertStable:f.io.assertStable,
  recapture:()=>{if(!switched){switched=true;a.setControl({...a.control,backupPolicyRef:a.policy(999999)});}return a.capture();}
 }),/CONFIRMED_EVIDENCE_CHECKPOINT_DRIFT/);
 assert.equal(a.writes.filter(k=>k===a.key).length,0);
 const b=actualCheckpointFixture734(true);b.setControl({...b.control,backupPolicyRef:b.policy(500)});
 const cap=b.capture();b.advance(600);
 assert.throws(()=>cap.publishCheckpoint({id:'fixture-final-set',name:'fixture',sha:hash('f')}),/CONFIRMED_BACKUP_PAUSED/);
 assert.equal(b.writes.filter(k=>k===b.key).length,0);
});

test('versionDrift734 scheduled wrapper supplies one measured version recheck and preserves independent set restore',()=>{
 const f=cycleFixture(),base=f.versioned.createVerified,logs=[];let clock=0,checked=false,permissionCalls=0;
 f.versioned.createVersionedEvidence=(name,text,control)=>{
  assert.equal(typeof control.begin,'function');
  if(name.startsWith('portfolio-evidence-object-')&&!checked){
   checked=true;clock+=12000;permissionCalls++;assert.equal(control.begin(12000),'ALLOW');
   assert.equal(control.canContinue(),true);clock+=3000;control.record('STABLE',3000);
  }
  return base(name,text);
 };
 const r=f.budgetRun({nowFn:()=>clock,capture:()=>({evidenceTrace:e=>logs.push(e)})});
 assert.equal(r.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(permissionCalls,1);assert.deepEqual(clone(r.versionReadRechecks),{attempted:1,stable:1,held:0,deferred:0,limited:0,peakFirstReadMs:12000,recheckElapsedMs:3000});
 assert.ok(logs.some(x=>x.phase==='CHECKPOINT_PUBLISH'&&x.status==='READBACK'&&x.versionReadRechecks?.stable===1));
 const set=JSON.parse(f.store.read(f.checkpoint()).text);
 assert.equal(ctx._openConfirmedPortableEvidenceSet734_(f.cfg,set,f.versioned,{...f.io,read(){throw Error('LIVE_READ_FORBIDDEN');}}).complete,true);
});
test('versionDrift734 deadline reserve and once-per-natural-invocation limit hold ROOT_COPY without publishing',()=>{
 for(const mode of ['BUDGET','LIMIT']){
  const f=cycleFixture(),base=f.versioned.createVerified,logs=[];let clock=0,attempts=0;
  f.versioned.createVersionedEvidence=(name,text,control)=>{
   if(name.startsWith('portfolio-evidence-object-')&&attempts<2){
    attempts++;if(mode==='BUDGET')clock=250000;
    const permission=control.begin(mode==='BUDGET'?85000:1000);
    if(permission!=='ALLOW'){
     const e=Error('CONFIRMED_BACKUP_VERSION_DRIFT_DEFERRED');e.confirmedVersionReadDisposition734=permission;throw e;
    }
    control.record('STABLE',1);
   }
   return base(name,text);
  };
  assert.throws(()=>f.budgetRun({nowFn:()=>clock,capture:()=>({evidenceTrace:e=>logs.push(e)})}),e=>{
   assert.equal(e.confirmedEvidenceStage734,'ROOT_COPY');
   assert.equal(e.confirmedVersionReadDisposition734,mode);
   const held=ctx._confirmedBackupEvidenceHeld734_('SUPPLEMENT',6,e);
   assert.equal(held.resumeReason,mode==='BUDGET'?'VERSION_DRIFT_BUDGET':'VERSION_DRIFT_LIMIT');assert.equal(held.automaticResumeRequired,true);return true;
  });
  assert.equal(f.checkpoint(),null);
  const held=logs.find(x=>x.status==='HELD');
  assert.equal(held.versionReadDisposition,mode);assert.equal(held.versionReadRechecks.attempted,mode==='BUDGET'?0:1);
  assert.equal(held.versionReadRechecks[mode==='BUDGET'?'deferred':'limited'],1);
 }
});
test('versionDrift734 persistent drift stays a precise held reason, independent later capture can restore',()=>{
 const f=cycleFixture(),base=f.versioned.createVerified,logs=[];let first=true;
 f.versioned.createVersionedEvidence=(name,text,control)=>{
  if(first&&name.startsWith('portfolio-evidence-object-')){
   first=false;assert.equal(control.begin(12000),'ALLOW');
   const e=Error('CONFIRMED_BACKUP_VERSION_DRIFT');e.confirmedVersionReadDisposition734='RECHECK_UNSTABLE';
   control.record('HELD',4000);throw e;
  }
  return base(name,text);
 };
 assert.throws(()=>f.budgetRun({capture:()=>({evidenceTrace:e=>logs.push(e)})}),e=>{
  assert.equal(ctx._confirmedBackupEvidenceHeld734_('SUPPLEMENT',6,e).resumeReason,'VERSION_DRIFT');
  return e.message==='CONFIRMED_BACKUP_VERSION_DRIFT'&&e.confirmedEvidenceStage734==='ROOT_COPY';
 });
 assert.equal(f.checkpoint(),null);const held=logs.find(x=>x.status==='HELD');
 assert.equal(held.versionReadDisposition,'RECHECK_UNSTABLE');assert.equal(held.versionReadRechecks.held,1);
 assert.equal(held.versionReadRechecks.recheckElapsedMs,4000);
 const result=f.budgetRun();assert.equal(result.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 assert.equal(result.versionReadRechecks.attempted,0);assert.ok(f.checkpoint());
});

test('backup window remains claimed across unlocked RAW copying, clears after completion or safely held result',()=>{
 const logs=[],ctx2=vm.createContext({console:{log:s=>logs.push(JSON.parse(s))}});
 vm.runInContext(['confirmed-input-manifest','confirmed-regular-operations'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx2);
 const head={head:{revision:9},source:{sourceGeneration:6,manifestSha:hash('source')},snapshotGeneration:4,pending:false};
 let held=false,locked=false,claims=0,clears=0,core=0,raw=0,err=null;
 const runId=hash('run'),t=Date.parse('2026-12-29T22:30:00+09:00');
 ctx2._confirmExistingSnapshotTrigger_=()=>({runId,handler:'runConfirmedPortableBackup2230',triggerKind:'CLOCK'});
 ctx2._saveConfirmedPortableBackup_=()=>{core++;assert.equal(held,true);assert.equal(locked,true);if(err==='primary')throw Error('CORE_FAILURE');return {head:head.head,archiveSha:hash('archive'),backupReadback:true,restoreReadOnly:true};};
 ctx2._saveConfirmedPortableEvidence734_=()=>{raw++;assert.equal(locked,false);assert.equal(held,true);if(err==='raw')throw Error('CONFIRMED_EVIDENCE_RAW_HASH');return {kind:'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED'};};
 const io={withVerifiedReadFence:f=>{assert.equal(locked,false);locked=true;try{return f();}finally{locked=false;}},
  withScheduledBackupReadFence(f,b){assert.equal(b.mayStart(120000),true);return this.withVerifiedReadFence(f);},
  readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true}),now:()=>t,hash,
  readBackupPolicy:()=>({seed:{}}),openExternalBackup:()=>({}),readBackupEvidenceCapture:()=>({roots:[]}),
  beginScheduledBackupWindow(binding,started){assert.equal(locked,true);assert.equal(binding.runId,runId);assert.equal(started,t);held=true;claims++;return runId;},
  finishScheduledBackupWindow(token){assert.equal(locked,false);assert.equal(token,runId);assert.equal(held,true);held=false;clears++;return true;}};
 const run=()=>ctx2._runConfirmedScheduledBackup_({},io,{inspect:()=>head},{});
 assert.equal(run().kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');assert.deepEqual([held,claims,clears,core,raw],[false,1,1,1,1]);
 err='raw';assert.equal(run().kind,'CONFIRMED_PORTABLE_BACKUP_VERIFIED');assert.equal(logs.at(-1).kind,'CONFIRMED_PORTABLE_EVIDENCE_HELD');
 assert.deepEqual([held,claims,clears,core,raw],[false,2,2,2,2]);
 err='primary';assert.throws(run,/CORE_FAILURE/);assert.deepEqual([held,claims,clears,core,raw],[false,3,3,3,2]);
});

test('unstarted backup lock contention is deferred without a false verified receipt; entered archive errors stay errors',()=>{
 const logs=[],sc=vm.createContext({console:{log:s=>logs.push(JSON.parse(s))}});
 vm.runInContext(['confirmed-input-manifest','confirmed-regular-operations'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),sc);
 let reason='CONFIRMED_PORT_BUSY',reads=0;
 const io={now:()=>Date.parse('2026-12-29T22:30:00+09:00'),withScheduledBackupReadFence(){throw Error(reason);},
  withVerifiedReadFence(){assert.fail();},readOwnerControl(){reads++;}};
 const run=()=>sc._runConfirmedScheduledBackup_({},io,{inspect(){assert.fail();}},{});
 for(const [error,expected] of [['CONFIRMED_PORT_BUSY','LOCK_BUSY'],['CONFIRMED_SCHEDULE_LOCK_BUDGET_DEFERRED','TIME_BUDGET']]){
  reason=error;const r=run();assert.equal(r.kind,'CONFIRMED_PORTABLE_BACKUP_DEFERRED');assert.equal(r.resumeReason,expected);
  assert.equal(r.clockVerified,false);assert.equal(r.backupReadback,false);assert.equal(r.restoreReadOnly,false);assert.equal(r.automaticResumeRequired,true);
 }
 reason='UNEXPECTED';assert.throws(run,/UNEXPECTED/);assert.equal(reads,0);assert.equal(logs.length,2);
});
