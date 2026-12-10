import test from 'node:test';
import assert from 'node:assert/strict';
import {createAppDataDeploymentHealth} from './operating-health.mjs';
const deployment='test-deployment-identifier', token='internal-fixture-token', expectedSource='9'.repeat(64);
const url='https://script.google.com/macros/s/'+deployment+'/exec';
const expected={status:'ok',writerGate:{mode:'DRAINING',activeCount:0,expiredUnconfirmedCount:0,approvalPresent:false},
 snapshotStorage:{mode:'LEGACY',phase:'SAVES_PAUSED',executedSource:expectedSource}};
function scenario({payload=expected,anonymous=false,readFenceForAudit,redirect='https://script.googleusercontent.com/macros/echo?user_content_key=test'}={}){
 const reads=[];
 const go=createAppDataDeploymentHealth({url,deployment,token,readFenceForAudit,fetchImpl:async(u,opt)=>{
  const a=new URL(u);reads.push(a);
  assert.equal(opt.method,'GET');assert.equal(opt.redirect,'manual');
  if(a.origin==='https://script.googleusercontent.com')return {ok:true,json:()=>payload};
  assert.equal(a.searchParams.get('action'),'getWriterGateStatus');
  return a.searchParams.get('accessToken')===token
    ?{status:302,headers:new Headers({location:redirect})}
    :{ok:true,json:()=>anonymous?expected:{status:'error',message:'인증 실패'}};
 }});
 return {health:()=>go({version:377,expectedSource}),reads};
}
test('read-only real execution proof binds exact source, token and drained legacy routing',async()=>{
 const x=scenario();
 assert.deepEqual(await x.health(),{route:'LEGACY',appdataActivated:false,executedSource:expectedSource});
 assert.equal(x.reads.length,3);
 assert.ok(!x.reads[2].href.includes(token));
});
test('rejects a client-auth gap, stale marker, active writer and foreign redirect',async()=>{
 for(const scenarioInput of [{anonymous:true},
  {payload:{...expected,snapshotStorage:{...expected.snapshotStorage,executedSource:'7'.repeat(64)}}},
  {payload:{...expected,writerGate:{...expected.writerGate,activeCount:1}}},
  {redirect:'https://example.org/macros/echo'}]){
   const x=scenario(scenarioInput);
   await assert.rejects(x.health,/APPDATA_LIVE_HEALTH_UNVERIFIED/);
   assert.equal(x.reads.some(v=>v.hostname==='example.org'),false);
 }
});

test('nonempty archive is never silently accepted or cleared',async()=>{
 const payload={...expected,writerGate:{...expected.writerGate,expiredUnconfirmedCount:90}};
 await assert.rejects(scenario({payload}).health,/UNVERIFIED/);
 const exact=()=>({deployment,phase:'DRAINING',storage:'LEGACY',activeAppDataPointer:false,
   storageActivationAuthorized:false,activeWriters:0,preservedAuditCount:90,witness:'1'.repeat(64)});
 assert.deepEqual(await scenario({payload,readFenceForAudit:exact}).health(),{
   route:'LEGACY',appdataActivated:false,executedSource:expectedSource});
 await assert.rejects(scenario({payload,readFenceForAudit:()=>({...exact(),preservedAuditCount:89})}).health(),/UNVERIFIED/);
});
