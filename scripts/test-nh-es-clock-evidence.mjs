import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readEsHoursOnce,canRunEsHoursOnce} from './read-es-hours-once.mjs';
import {composeGas9317EsClockEvidence} from './compose-gas9317-es-clock-evidence.mjs';
const full=composeGas9317EsClockEvidence(), fn=full.slice(full.lastIndexOf('\nfunction _readEsHoursPilot_'));
const today='2026-12-03';
const row={fdv_excg_cd:'CME',fdv_pdt_cd:'ES',mpn_lcl_hur:'170000123',mls_lcl_hur:'16:00:00.1',
 mpn_kor_hur:' 0800 ',mls_kor_hur:'310000',mpn_kor_smi_hur:null,mls_kor_smi_hur:73000,smi_yn:'N',ignored:'private-example'};
function exercise({patch={},noToken=false,evidence=true,authenticated=true,message='조회 완료',date=today,product='ES'}={}){
 let count=0;
 const ctx=vm.createContext({_nhProxyAuthenticated_:()=>authenticated,Utilities:{formatDate:()=>today},
  jsonError:error=>({error}),jsonOk:v=>v,_nhCredentials_:()=>({key:'fixture',secret:'fixture'}),
  _nhEnabled_:()=>true,_nhTokenScope_:()=>null,_nhValidTokenRecord_:()=>noToken?null:{token:'SECRET-FIXTURE',expiresAt:Date.now()+120000},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},
  UrlFetchApp:{fetch:()=>{count++;return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({rsp_cd:'00001',rsp_msg:message,Output_0:[{...row,...patch}]})};}}});
 vm.runInContext(fn,ctx);
 const out=ctx._readEsHoursPilot_({product,date,...(evidence?{clockEvidence:'true'}:{})});
 return {count,out:JSON.parse(JSON.stringify(out))};
}
test('compiled exact-source preview',()=>assert.doesNotThrow(()=>new vm.Script(full)));
test('classifies all six documented fields independently without certifying the session',()=>{
 const {count,out}=exercise();
 assert.equal(count,1);
 assert.equal(out.sessionVerified,false);
 assert.equal(out.tokenIssued,false);
 assert.equal(out.financialWrites,0);
 assert.deepEqual(Object.fromEntries(Object.entries(out.clocks).map(([k,v])=>[k,v.shape])),{
  openLocal:'NINE_DIGITS_UNVERIFIED',closeLocal:'FRACTIONAL_FORMAT_UNVERIFIED',
  openKst:'STANDARD_CLOCK',closeKst:'EXTENDED_HOUR_UNVERIFIED',openKstDst:'NULL',closeKstDst:'NON_STRING'});
});
test('missing, long, empty and invalid data cannot appear as a time; arbitrary text is omitted',()=>{
 for(const [value,expected] of [[undefined,'MISSING'],['x'.repeat(50),'TOO_LONG'],[' ','EMPTY'],
   ['999999','RANGE_INVALID'],['SECRET-FIXTURE','OTHER_FORMAT']]){
   const out=exercise({patch:{mpn_lcl_hur:value}}).out;
   assert.equal(out.clocks.openLocal.shape,expected);
   assert.equal(out.clocks.openLocal.sample,undefined);
   assert.doesNotMatch(JSON.stringify(out),/SECRET-FIXTURE|private-example/);
 }
});
test('auth, expiry, date, product and provider-business barriers remain mandatory',()=>{
 for(const args of [{authenticated:false},{noToken:true},{date:'2026-12-02'},{product:'NQ'}]){
  const r=exercise(args);assert.equal(r.count,0);assert.ok(r.out.error);
 }
 for(const args of [{message:'권한 오류'},{patch:{fdv_pdt_cd:'NQ'}}]){
  const r=exercise(args);assert.equal(r.count,1);assert.ok(r.out.error);
 }
});
test('plain route still rejects ambiguous formats and still accepts standard matched times',()=>{
 assert.equal(exercise({evidence:false}).out.error,'NH_ES_HOURS_CLOCK_FORMAT_UNVERIFIED');
 assert.equal(exercise({evidence:false,patch:{mpn_lcl_hur:'170000',mls_lcl_hur:'16:00'}}).out.sampleState,'NH_ES_HOURS_SAMPLE');
});
test('release readback requires exact 9.317, cached token, and safe six-field output',async()=>{
 const payload={status:'ok',...exercise().out};
 let sent=0;
 const ctx={url:'https://script.google.com/macros/s/FIXTURE/exec',token:'fixture-not-a-real-token',
  now:()=>new Date('2026-12-03T06:11:03Z'),request:async(_u,req)=>{
   assert.equal(req.body.get('clockEvidence'),'true');sent++;return {ok:true,json:async()=>payload};},
  check:async()=>({gasVersion:'9.317',readOnly:true,enabled:true,tokenCached:true,tokenIssued:false})};
 await assert.rejects(readEsHoursOnce({...ctx,expectedVersion:'9.316',clockEvidence:true}),/GATE_UNVERIFIED/);
 assert.equal(sent,0);
 const proof=await readEsHoursOnce({...ctx,expectedVersion:'9.317',clockEvidence:true});
 assert.equal(sent,1);assert.equal(proof.clocks.openLocal.sample,'170000123');assert.equal(proof.sessionVerified,false);
 payload.clocks.openLocal.sample='arbitrary payload';
 await assert.rejects(readEsHoursOnce({...ctx,expectedVersion:'9.317',clockEvidence:true}),/READBACK_UNVERIFIED/);
});
test('release pin, unchanged existing code apart from version and read-only evidence, first-attempt workflow',async()=>{
 const {composeGas9316EsResponse}=await import('./compose-es-hours-pilot.mjs');
 const {assertGasReleaseReady,assertIssue507ManualReleasePermission}=await import('./deploy-gas.mjs');
 let before=composeGas9316EsResponse(), after=composeGas9317EsClockEvidence();
 const start=after.lastIndexOf("    if (params.clockEvidence==='true')");
 const stop=after.indexOf('    function normalizedClock(value)',start);
 assert.ok(start>0&&stop>start);
 assert.equal((after.slice(0,start-1)+after.slice(stop)).replaceAll('9.317','9.316'),before);
 assert.doesNotThrow(()=>assertGasReleaseReady(after));
 assert.throws(()=>assertIssue507ManualReleasePermission({version:'9.317',eventName:'workflow_run',approved9317:true}),/MANUAL_RELEASE_REQUIRED/);
 const env={GITHUB_REF:'refs/heads/main',GITHUB_REPOSITORY:'cyyoung111-dev/portfolio',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',
  GITHUB_WORKFLOW_REF:'cyyoung111-dev/portfolio/.github/workflows/gas-deploy.yml@refs/heads/main',GAS_9317_RELEASE_APPROVAL:'true'};
 assert.equal(canRunEsHoursOnce(env),true);
 assert.equal(canRunEsHoursOnce({...env,GITHUB_RUN_ATTEMPT:'2'}),false);
});
