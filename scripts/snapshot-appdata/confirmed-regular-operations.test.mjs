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
