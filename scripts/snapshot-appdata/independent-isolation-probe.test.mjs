import test from 'node:test';
import assert from 'node:assert/strict';
import {probeAppDataIsolation} from './independent-isolation-probe.mjs';
const oldToken='synthetic-old-token-000000000000',newToken='synthetic-new-token-111111111111';
function fixture({crossRead=false,crossWrite=false,denialReason='notFound',status=404,cleanupFailure=false}={}){
 const files=new Map(),calls=[];
 let seq=0;
 const reply=(body,status=200)=>new Response(body,{status});
 const denied=()=>reply(JSON.stringify({error:{errors:[{reason:denialReason}]}}),status);
 const fetchImpl=async(url,opt)=>{
  const u=new URL(url),token=opt.headers.authorization.slice(7);
  assert.equal(u.origin,'https://www.googleapis.com');
  assert.ok([oldToken,newToken].includes(token));
  const side=token===oldToken?'old':'new',method=opt.method,id=u.pathname.split('/').at(-1);
  calls.push({side,method,id,query:u.search});
  if(method==='POST'){
   assert.equal(u.pathname,'/upload/drive/v3/files');
   assert.equal(u.searchParams.get('uploadType'),'multipart');
   assert.match(opt.headers['content-type'],/^multipart\/related; boundary=probe_/);
   const pieces=opt.body.split('\r\n');
   const meta=JSON.parse(pieces[3]),raw=pieces[7];
   assert.deepEqual(meta.parents,['appDataFolder']);
   assert.match(meta.name,/^portfolio-isolation-probe-/);
   assert.equal(JSON.parse(raw).schema,'snapshot-isolation-probe-v1');
   assert.equal(JSON.parse(raw).side,side);
   const newId='synthetic_file_id_'+(++seq);
   files.set(newId,{side,raw});
   return reply(JSON.stringify({id:newId,name:meta.name,spaces:['appDataFolder']}));
  }
  const file=files.get(id);
  if(!file)return denied();
  const same=side===file.side;
  if(method==='GET'){
   assert.equal(u.searchParams.get('alt'),'media');
   return same||crossRead?reply(file.raw):denied();
  }
  if(method==='PATCH'){
   assert.equal(u.searchParams.get('uploadType'),'media');
   if(!same&&!crossWrite)return denied();
   file.raw=opt.body;
   return reply(JSON.stringify({id}));
  }
  if(method==='DELETE'){
   assert.ok(same,'only creator deletes test object');
   if(cleanupFailure)return denied();
   files.delete(id);return reply(null,204);
  }
  assert.fail('unexpected method');
 };
 const run=(extra={})=>probeAppDataIsolation({oldToken,newToken,syntheticOnly:true,fetchImpl,...extra});
 return {files,calls,run};
}
test('synthetic direct AppData probe requires explicit approval and two distinct credentials',async()=>{
 const f=fixture();
 await assert.rejects(f.run({syntheticOnly:false}),/EXPLICIT_SYNTHETIC_APPROVAL_REQUIRED/);
 await assert.rejects(f.run({newToken:oldToken}),/DISTINCT_CREDENTIALS_REQUIRED/);
 assert.equal(f.calls.length,0);
});
test('direct isolation requires positive controls, denial on same verified object and unchanged content',async()=>{
 const f=fixture(),r=await f.run();
 assert.equal(r.status,'DIRECT_SYNTHETIC_ISOLATION_OBSERVED');
 assert.equal(r.oldReadStatus,404);assert.equal(r.oldWriteStatus,404);
 assert.equal(r.beforeSha,r.afterSha);assert.notEqual(r.finalSha,r.beforeSha);
 assert.equal(r.oldPositiveControl,true);assert.equal(r.newPositiveControl,true);
 assert.equal(r.providerProxyExclusionVerified,false);assert.equal(r.sharedLedgerNavExclusionVerified,false);
 assert.equal(r.productionCutoverAuthorized,false);assert.equal(r.financialWrites,0);
 assert.equal(r.syntheticObjectsRemoved,2);assert.equal(f.files.size,0);
 assert.equal(f.calls.filter(x=>x.method==='DELETE').length,2);
 const cross=f.calls.filter(x=>x.side==='old'&&x.id==='synthetic_file_id_2');
 assert.deepEqual(cross.map(x=>x.method),['GET','PATCH']);
});
test('visible or writable new object fails the boundary test and synthetic objects are removed',async()=>{
 for(const opts of [{crossRead:true},{crossWrite:true}]){
  const f=fixture(opts);
  await assert.rejects(f.run(),/OLD_(READ|WRITE)_NOT_DENIED/);
  assert.equal(f.files.size,0);
 }
});
test('quota, authentication and unverified cleanup cannot be accepted as isolation',async()=>{
 for(const opts of [{status:429,denialReason:'rateLimitExceeded'},{status:403,denialReason:'rateLimitExceeded'},{status:401,denialReason:'authError'}]){
  const f=fixture(opts);await assert.rejects(f.run(),/OLD_READ_NOT_DENIED/);assert.equal(f.files.size,0);
 }
 const f=fixture({cleanupFailure:true});await assert.rejects(f.run(),/SYNTHETIC_CLEANUP_UNVERIFIED/);
});
