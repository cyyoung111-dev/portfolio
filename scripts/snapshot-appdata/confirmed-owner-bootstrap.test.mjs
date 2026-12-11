import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const ctx=vm.createContext({});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-owner-bootstrap'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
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
