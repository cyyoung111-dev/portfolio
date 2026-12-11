import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const ctx=vm.createContext({});
vm.runInContext(['confirmed-input-manifest','confirmed-installed-owner-ports'].map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
function fixture(){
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
 withUserLock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}},listOwnerTriggers:()=>[],readAppData:ref=>files.get(ref.id)};
 const p=ctx._makeConfirmedInstalledOwnerPorts_(env);
 return {p,cfg,props,prefix,id,files,control,put,setControl,env,expire:()=>{now=2000}};
}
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
