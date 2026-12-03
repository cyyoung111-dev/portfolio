import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {composeGas9314Nh} from './compose-gas9314-nh.mjs';
import {composeEsHoursPilot,composeGas9315EsPilot,composeGas9316EsResponse} from './compose-es-hours-pilot.mjs';
const source=composeGas9314Nh(), integrated=composeEsHoursPilot(source);
assert.doesNotThrow(()=>new vm.Script(integrated));
const base='  if (params.mode===\'es-hours-pilot\') return _readEsHoursPilot_(params);\n';
assert.equal(integrated.slice(0,integrated.lastIndexOf('\nfunction _readEsHoursPilot_')).replace('\n'+base,'').trimEnd(),source.trimEnd());
const match=integrated.match(/^function handleGetNhCmeQuoteProbe\(params\) \{[\s\S]*?^\}/m);
assert.ok(match);
const handlers=match[0]+integrated.slice(integrated.lastIndexOf('\nfunction _readEsHoursPilot_'));
const today='2026-12-03', row={fdv_excg_cd:'CME',fdv_pdt_cd:'ES',mpn_lcl_hur:'17:00',mls_lcl_hur:'160000',smi_yn:'N',ignored:'raw fixture payload'};
const payload={rsp_cd:'00000',Output_0:[row]};
function make(opts={},source=handlers){
 const calls=[];
 const ctx=vm.createContext({_nhProxyAuthenticated_:()=>!opts.noAuth,Utilities:{formatDate:()=>today},jsonError:error=>({error}),jsonOk:body=>body,
  _nhCredentials_:()=>({key:'fixture',secret:'fixture'}),_nhEnabled_:()=>!opts.disabled,
  _nhValidTokenRecord_:()=>opts.noToken?null:{expiresAt:Date.now()+(opts.expiresSoon?999:300000),token:'fixture-not-real'},
  _nhTokenScope_:()=>null,PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},
  UrlFetchApp:{fetch:(url,req)=>{calls.push([url,req]);if(opts.transportError)throw Error('untrusted raw text');return {
    getResponseCode:()=>opts.http??200,getContentText:()=>opts.raw??JSON.stringify(opts.payload??payload)};}}});
 vm.runInContext(source,ctx);
 return {calls,invoke:(args={})=>ctx.handleGetNhCmeQuoteProbe({date:today,product:'ES',mode:'es-hours-pilot',...args})};
}
test('composed existing authenticated route requests exact NH ES once',()=>{
 const q=make(),r=q.invoke();
 assert.equal(r.sampleState,'NH_ES_HOURS_SAMPLE');assert.equal(r.openLocal,'170000');assert.equal(r.closeLocal,'160000');
 assert.equal(r.financialWrites,0);assert.equal(r.sessionVerified,false);assert.equal(r.tokenIssued,false);
 assert.equal(q.calls.length,1);
 const [url,req]=q.calls[0];
 assert.equal(url,'https://api.nhplug.com:8443/gbfuture/quote/v1/marketOperationInfo');
 assert.equal(req.method,'post');assert.equal(req.followRedirects,false);
 assert.deepEqual(JSON.parse(req.payload),{Input_0:{fdv_excg_cd:'CME',fdv_pdt_cd:'ES'}});
 assert.ok(!JSON.stringify(r).includes('fixture'));
});
test('auth failure, no cached token, and soon-expiring token stop before transport',()=>{
 for(const p of [{noAuth:true},{noToken:true},{expiresSoon:true},{disabled:true}]) {
  const q=make(p);assert.ok(q.invoke().error);assert.equal(q.calls.length,0);
 }
});
test('other products, dates and modes never reach pilot transport',()=>{
 const q=make();for(const args of [{product:'NQ'},{date:'2026-12-02'},{mode:'closed'}]) assert.ok(q.invoke(args).error);
 assert.equal(q.calls.length,0);
});
test('auth denial, rate-limit and network failures get exactly one attempted read',()=>{
 for(const opts of [{http:401},{http:403},{http:429},{http:302},{transportError:true}]){
   const q=make(opts),r=q.invoke();assert.ok(r.error);assert.equal(q.calls.length,1);
   assert.ok(!JSON.stringify(r).includes('raw text'));
 }
});
test('invalid response or identity does not yield a verified sample',()=>{
 for(const opts of [{raw:'{'},{payload:{...payload,rsp_cd:'99999'}},
   {payload:{...payload,Output_0:[row,row]}},{payload:{...payload,Output_0:[{...row,fdv_pdt_cd:'NQ'}]}},
   {payload:{...payload,Output_0:[{...row,mpn_lcl_hur:'25:00'}]}}]){
   const q=make(opts);assert.ok(q.invoke().error);assert.equal(q.calls.length,1);
 }
});


import {readEsHoursOnce,canRunEsHoursOnce} from './read-es-hours-once.mjs';
test('ES-only command is restricted to manual first attempts on trusted main workflows',()=>{
 const env={GITHUB_REF:'refs/heads/main',GITHUB_REPOSITORY:'cyyoung111-dev/portfolio',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',
  GITHUB_WORKFLOW_REF:'cyyoung111-dev/portfolio/.github/workflows/nhplug-readonly-diagnostic.yml@refs/heads/main',NH_ES_HOURS_READ_ONLY:'true'};
 assert.equal(canRunEsHoursOnce(env),true);
 for(const patch of [{GITHUB_EVENT_NAME:'schedule'},{GITHUB_RUN_ATTEMPT:'2'},{GITHUB_REF:'refs/heads/other'},
  {GITHUB_WORKFLOW_REF:'unrelated'},{NH_ES_HOURS_READ_ONLY:'false'}])
   assert.equal(canRunEsHoursOnce({...env,...patch}),false);
 assert.equal(canRunEsHoursOnce({...env,GITHUB_WORKFLOW_REF:'cyyoung111-dev/portfolio/.github/workflows/gas-deploy.yml@refs/heads/main'}),false);
 assert.equal(canRunEsHoursOnce({...env,GITHUB_WORKFLOW_REF:'cyyoung111-dev/portfolio/.github/workflows/gas-deploy.yml@refs/heads/main',GAS_9315_RELEASE_APPROVAL:'true'}),true);
});
test('no currently valid NH cache means no ES request, and valid cache permits exactly one',async()=>{
 let transportCalls=0;
 const gate={gasVersion:'9.315',readOnly:true,enabled:true,tokenCached:true,tokenIssued:false};
 const opts={url:'https://script.google.com/macros/s/FIXTURE/exec',token:'fixture-long-not-secret',
  now:()=>new Date('2026-12-03T04:30:00Z'),check:async()=>gate,request:async(_,req)=>{
   transportCalls++;
   assert.equal(req.body.get('mode'),'es-hours-pilot');
   assert.equal(req.body.get('product'),'ES');
   return {ok:true,json:async()=>({status:'ok',provider:'NH',sampleState:'NH_ES_HOURS_SAMPLE',mode:'es-hours-pilot',product:'ES',date:'2026-12-03',readOnly:true,requestCount:1,tokenIssued:false,financialWrites:0,sessionVerified:false,openLocal:'170000',closeLocal:'160000',dst:'N'})};
  }};
 await assert.rejects(readEsHoursOnce({...opts,check:async()=>({...gate,tokenCached:false})}),/NH_ES_HOURS_CACHED_TOKEN_REQUIRED/);
 await assert.rejects(readEsHoursOnce({...opts,expectedVersion:'9.316'}),/NH_ES_HOURS_GATE_UNVERIFIED/);
 await assert.rejects(readEsHoursOnce({...opts,expectedVersion:null,check:async()=>({...gate,gasVersion:'9.318'})}),/NH_ES_HOURS_GATE_UNVERIFIED/);
 assert.equal(transportCalls,0);
 assert.equal((await readEsHoursOnce(opts)).requests,1);
 assert.equal((await readEsHoursOnce({...opts,expectedVersion:null,check:async()=>({...gate,gasVersion:'9.316'})})).requests,1);
 assert.equal(transportCalls,2);
});

test('9.316 changes only the ES gate and version, preserving the pinned 9.315 source',async()=>{
 const {assertGasReleaseReady,assertIssue507ManualReleasePermission}=await import('./deploy-gas.mjs');
 const before=composeGas9315EsPilot(), after=composeGas9316EsResponse();
 assert.doesNotThrow(()=>new vm.Script(after));
 assert.doesNotThrow(()=>assertGasReleaseReady(before));
 assert.doesNotThrow(()=>assertGasReleaseReady(after));
 const start='    // ';
 const cut=src=>{const from=src.indexOf(start,src.lastIndexOf('\nfunction _readEsHoursPilot_'));
   return src.slice(0,from)+src.slice(src.indexOf('    var rows=',from));};
 assert.equal(cut(after).replaceAll('9.316','9.315'),cut(before));
 assert.throws(()=>assertIssue507ManualReleasePermission({version:'9.316',eventName:'workflow_run',approved9316:true}),/GAS_9316_EXPLICIT_MANUAL/);
 assert.throws(()=>assertIssue507ManualReleasePermission({version:'9.316',eventName:'workflow_dispatch',approved9316:false}),/GAS_9316_EXPLICIT_MANUAL/);
 assert.doesNotThrow(()=>assertIssue507ManualReleasePermission({version:'9.316',eventName:'workflow_dispatch',approved9316:true}));
});
test('9.316 requires unambiguous NH business completion and a unique exact ES row',()=>{
 const next=composeGas9316EsResponse();
 const slice=match[0]+next.slice(next.lastIndexOf('\nfunction _readEsHoursPilot_'));
 for(const [patch,state] of [
  [{rsp_cd:'0',rsp_msg:'정상 조회되었습니다.'},'NH_ES_HOURS_SAMPLE'],
  [{rsp_cd:'60805',message:{rsp_msg:'조회가 완료되었습니다'}},'NH_ES_HOURS_SAMPLE'],
  [{rsp_cd:'00000',rsp_msg:'조회 실패'},'NH_ES_HOURS_BUSINESS_UNVERIFIED'],
  [{rsp_cd:'IGW03001',rsp_msg:'조회 완료'},'NH_ES_HOURS_BUSINESS_UNVERIFIED'],
  [{rsp_cd:'00000',rsp_msg:'정상 처리',message:{rsp_msg:'권한 없음'}},'NH_ES_HOURS_BUSINESS_UNVERIFIED'],
  [{rsp_cd:'0'},'NH_ES_HOURS_BUSINESS_UNVERIFIED'],
  [{rsp_msg:'조회 완료',Output_0:[row,row]},'NH_ES_HOURS_IDENTITY_UNVERIFIED'],
  [{rsp_msg:'조회 완료',Output_0:[{...row,fdv_pdt_cd:'NQ'}]},'NH_ES_HOURS_IDENTITY_UNVERIFIED'],
  [{rsp_msg:'조회 완료',Output_0:[{...row,mpn_lcl_hur:'25:00'}]},'NH_ES_HOURS_CLOCK_FORMAT_UNVERIFIED']
 ]) {
   const q=make({payload:{...payload,...patch}},slice), v=q.invoke();
   assert.equal(v.sampleState??v.error,state);
   assert.equal(q.calls.length,1);
 }
 const q=make({noToken:true},slice);
 assert.equal(q.invoke().error,'NH_CME_CACHED_TOKEN_REQUIRED');
 assert.equal(q.calls.length,0);
});
