import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const ctx=vm.createContext({});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-input-authority','confirmed-owner-bootstrap'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
const canonical=ctx._confirmedInputCanonical_;
const fixture=()=>{
 const epoch='synthetic-bootstrap',projectId='synthetic_project',cloudAppId='synthetic_app',packageSha=hash('package');
 const cfg={epoch,projectId,cloudAppId,packageSha},date='2026-12-10';
 const control={...cfg,ownerVerified:true,purpose:'CONFIRMED_PRODUCTION',routeActive:false,newWritersOpen:false,legacyExcluded:true,exclusionReceiptSha:hash('excluded'),fenceReceiptSha:hash('fenced')};
 const schemas={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const data=Object.fromEntries(Object.keys(schemas).map(n=>[n,[]])),evidence=Object.fromEntries(Object.entries(schemas).map(([n,schema])=>[n,{schema,revision:'synthetic',origin:'synthetic',asOf:date,marketDates:{KRX:date,US:date,FX:date},confirmed:true,contentSha:hash(canonical(data[n]))}]));
 const seed={data,evidence,rows:[[date,'SYNTHETIC','fixture',1,10,10,11,11,1,10,'TEST','']],rawBaselineSha:hash('raw'),quarantineSha:hash('quarantine'),sourceReceiptSha:hash('source'),quarantineApprovalSha:hash('approval'),sourceEvidenceVerified:true,quarantineApproved:true};
 let calls=0,reads=0,mutateAt=0,expiresAt=2000,held=false;
 const io={hash,now:()=>1000,withVerifiedReadFence(fn){assert.equal(held,false);held=true;try{return fn()}finally{held=false}},
  readOwnerControl(){assert.ok(held);return control},readVerifiedSeed(){assert.ok(held);if(++reads===mutateAt)seed.rows[0][6]++;return seed},
  verifyOwnerApproval(ref,binding,digest){return {approved:ref==='approved',purpose:'INITIAL_CONFIRMED_SEED',bindingSha:digest,expiresAt}}};
 const runtime={initialize(bundle,snapshot){assert.ok(held);calls++;assert.equal(bundle.generation,1);assert.equal(snapshot.generation,1);assert.equal(snapshot.digest,hash(JSON.stringify(snapshot.rows)));return {initialized:true}}};
 const boot=ctx._makeConfirmedOwnerBootstrap_(runtime,cfg,io);
 const intent=()=>({approvalRef:'approved',bindingSha:boot.preview().bindingSha});
 return {boot,intent,control,seed,calls:()=>calls,drift:()=>{mutateAt=reads+2},expire:()=>{expiresAt=1000}};
};
test('preview does not publish; bound owner approval initializes once',()=>{const f=fixture(),i=f.intent();assert.equal(f.calls(),0);assert.equal(f.boot.initialize(i).initialized,true);assert.equal(f.calls(),1)});
test('wrong identity, trial purpose and active old writer reject before initialize',()=>{for(const [k,v] of [['cloudAppId','other'],['purpose','TRIAL'],['legacyExcluded',false],['newWritersOpen',true]]){const f=fixture(),i=f.intent();f.control[k]=v;assert.throws(()=>f.boot.initialize(i),/CONTROL/);assert.equal(f.calls(),0)}});
test('source or quarantine approval absent rejects',()=>{for(const k of ['sourceEvidenceVerified','quarantineApproved']){const f=fixture(),i=f.intent();f.seed[k]=false;assert.throws(()=>f.boot.initialize(i),/SEED_EVIDENCE/);assert.equal(f.calls(),0)}});
test('changed seed before or inside fenced publication rejects',()=>{let f=fixture(),i=f.intent();f.seed.rows[0][6]++;assert.throws(()=>f.boot.initialize(i),/SEED_DRIFT/);assert.equal(f.calls(),0);f=fixture();i=f.intent();f.drift();assert.throws(()=>f.boot.initialize(i),/SEED_DRIFT/);assert.equal(f.calls(),0)});
test('invalid or expired owner approval cannot initialize',()=>{const f=fixture(),i=f.intent();assert.throws(()=>f.boot.initialize({...i,approvalRef:'wrong'}),/APPROVAL/);f.expire();assert.throws(()=>f.boot.initialize(i),/APPROVAL/);assert.equal(f.calls(),0)});

function recoveryFixture(){
 const epoch='synthetic-recovery-1211',projectId='synthetic_project',cloudAppId='synthetic_app',packageSha=hash('pkg');
 const cfg={epoch,projectId,cloudAppId,packageSha,maxObjectBytes:100000},date='2026-12-10';
 const control={...cfg,ownerVerified:true,purpose:'CONFIRMED_PRODUCTION',routeActive:false,newWritersOpen:false,legacyExcluded:true,exclusionReceiptSha:hash('excluded'),fenceReceiptSha:hash('fenced')};
 const schemas={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const data=Object.fromEntries(Object.keys(schemas).map(n=>[n,[]])),evidence=Object.fromEntries(Object.entries(schemas).map(([n,schema])=>[n,{schema,revision:'synthetic',origin:'synthetic',asOf:date,marketDates:{KRX:date,US:date,FX:date},confirmed:true,contentSha:hash(canonical(data[n]))}]));
 const seed={data,evidence,rows:[[date,'SYNTHETIC','fixture',1,10,10,11,11,1,10,'TEST','']],rawBaselineSha:hash('raw'),quarantineSha:hash('quarantine'),sourceReceiptSha:hash('source'),quarantineApprovalSha:hash('approval'),sourceEvidenceVerified:true,quarantineApproved:true};
 let held=false,locked=false,head=null,pending=null,creates=0,loseAt=2,expiresAt=2000,headWrites=0;
 const files=new Map(),copy=v=>JSON.parse(JSON.stringify(v));
 const port={hash,bytes:s=>s.length,lock(fn){assert.ok(held);assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}},
  getHead:()=>copy(head),getPending:()=>copy(pending),setHead(v){assert.ok(locked);headWrites++;head=copy(v)},setPending(v){assert.ok(locked);pending=copy(v)},
  createObject(name,text){assert.ok(locked);const id='synthetic_object_'+(++creates);files.set(id,{id,name,text});if(creates===loseAt)throw Error('response lost');return {id,name}},
  readObject:r=>files.get(r.id),findObjects:name=>[...files.values()].filter(f=>f.name===name).map(({id,name})=>({id,name}))};
 const io={hash,now:()=>1000,withVerifiedReadFence(fn){assert.equal(held,false);held=true;try{return fn()}finally{held=false}},
  readOwnerControl:()=>control,readVerifiedSeed:()=>seed,
  verifyOwnerApproval(ref,binding,digest){return {approved:true,purpose:ref==='recover'?'RECOVER_INITIAL_CONFIRMED_SEED':'INITIAL_CONFIRMED_SEED',bindingSha:digest,expiresAt}}};
 const owner=ctx._makeConfirmedOwnerInstallation_(port,cfg,io);
 const interrupt=()=>{const p=owner.preview();assert.throws(()=>owner.initialize({approvalRef:'initial',bindingSha:p.bindingSha}),/response lost/)};
 const intent=()=>({approvalRef:'recover',bindingSha:owner.previewRecovery().bindingSha});
 return {owner,control,seed,interrupt,intent,files,count:()=>creates,head:()=>head,pending:()=>pending,headWrites:()=>headWrites,loseFirst:()=>{loseAt=1},expire:()=>{expiresAt=1000}};
}
test('combined authority and owner bootstrap recover exactly two existing objects after lost response',()=>{
 const f=recoveryFixture();f.interrupt();assert.equal(f.count(),2);assert.equal(f.head(),null);assert.ok(f.pending());
 const i=f.intent();assert.equal(f.headWrites(),0);
 assert.equal(f.owner.recover(i).outcome,'INITIAL_RECOVERED');assert.equal(f.count(),2);assert.equal(f.head().revision,1);assert.equal(f.pending(),null);
 assert.throws(()=>f.owner.recover(i),/INITIAL_PENDING_UNVERIFIED/);assert.equal(f.count(),2);
});
test('missing immutable object remains held, never creates again',()=>{
 const f=recoveryFixture();f.loseFirst();f.interrupt();assert.equal(f.owner.previewRecovery().decision,'HOLD_UNCERTAIN');
 assert.throws(()=>f.owner.recover(f.intent()),/RECOVERY_BLOCKED/);assert.equal(f.count(),1);assert.equal(f.headWrites(),0);
});
test('initial approval cannot authorize recovery, expired approval and changed source fail closed',()=>{
 const f=recoveryFixture();f.interrupt();const i=f.intent();
 assert.throws(()=>f.owner.recover({...i,approvalRef:'initial'}),/RECOVERY_APPROVAL/);f.expire();assert.throws(()=>f.owner.recover(i),/RECOVERY_APPROVAL/);
 f.seed.rows[0][6]++;assert.throws(()=>f.owner.recover(i),/RECOVERY_SEED_MISMATCH/);assert.equal(f.headWrites(),0);assert.equal(f.count(),2);
});
test('recovery requires external exclusion and exact readback, not matching names alone',()=>{
 const f=recoveryFixture();f.interrupt();const i=f.intent();
 f.control.legacyExcluded=false;assert.throws(()=>f.owner.recover(i),/CONTROL/);f.control.legacyExcluded=true;
 [...f.files.values()][0].text+=' ';assert.throws(()=>f.owner.recover(i),/OBJECT_READBACK/);assert.equal(f.headWrites(),0);assert.equal(f.count(),2);
});
