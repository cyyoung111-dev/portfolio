import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {approvedKrxScope,assertApprovedIncidentDates,authorizedKrxRead,existingTokenGate,readKrxDomesticSnapshotOnce} from './nh-kodex-period-once.mjs';
const dates=['2026-02-02','2026-02-03','2026-02-04','2026-02-05','2026-02-06','2026-02-09','2026-02-10','2026-02-11','2026-02-12','2026-02-13','2026-02-19','2026-02-20','2026-02-23','2026-02-24','2026-02-25','2026-02-26','2026-02-27','2026-04-10'];
const target=dates.join(',');
const env={GITHUB_REPOSITORY:'cyyoung111-dev/portfolio',GITHUB_REF:'refs/heads/main',GITHUB_WORKFLOW_REF:'cyyoung111-dev/portfolio/.github/workflows/nh-kodex-period-once.yml@refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',NH_KODEX_ONE_TOKEN_APPROVED:'true',NH_KODEX_NO_ACTIVE_CACHED_TOKEN:'true'};
const healthy={status:'ok',provider:'NH',gasVersion:'9.319',readOnly:true,enabled:true,tokenIssued:false,tokenCached:false};
const good=()=>({Output_0:{iem_cd:'102970'},Output_1:dates.map((d,i)=>({bsop_date:d.replace(/-/g,''),stck_prpr:d==='2026-02-23'?'29310':String(20000+i)}))});
const auth={access_token:'FIXTURE_EPHEMERAL',expires_in:60};
const fake=(out=good())=>{
 const calls=[];
 return {calls,fetch:async(u,init)=>{calls.push([new URL(u),init]);return {ok:true,json:async()=>calls.length===1?auth:out};}};
};
test('owner resource, main, one attempt and both approval gates are required',()=>{
 assert(authorizedKrxRead(env));for(const k of Object.keys(env))assert(!authorizedKrxRead({...env,[k]:'no'}));
});
test('cached token blocks new issuance; missing, unknown or mismatched status fails closed',()=>{
 assert.equal(existingTokenGate(healthy),'MAY_ISSUE_ONE_EPHEMERAL');
 assert.equal(existingTokenGate({...healthy,tokenCached:true}),'CACHED_TOKEN_USE_OWNER_ROUTE');
 for(const x of [null,{...healthy,tokenCached:'false'},{...healthy,tokenIssued:true},{...healthy,gasVersion:'9.321'}])assert.throws(()=>existingTokenGate(x),/TOKEN_STATUS_UNVERIFIED/);
});
test('exact weekend-free 18 dates required before credentials are used',async()=>{
 for(const x of ['',target+','+dates[0],target.replace('2026-02-03','2026-02-07'),target.replace('2026-02-23','2026-02-05')]){
  const mock=fake();await assert.rejects(readKrxDomesticSnapshotOnce({target:x,key:'FIXTURE',secret:'FIXTURE',request:mock.fetch}),/EXACT_SCOPE/);
  assert.equal(mock.calls.length,0);
 }
});
test('one auth and one fixed NH read, no endpoint/host/secret outputs or writer',async()=>{
 const mock=fake();
 const result=await readKrxDomesticSnapshotOnce({target,key:'FIXTURE',secret:'PRIVATE_FIXTURE_SECRET',request:mock.fetch});
 assert.deepEqual(mock.calls.map(([u])=>u.pathname),['/oauth2/token','/krstock/quote/v1/period']);
 assert(mock.calls.every(([u,o])=>u.host==='api.nhplug.com:8443'&&o.redirect==='error'));
 assert.deepEqual(JSON.parse(mock.calls[1][1].body).Input_0,{market_cd:'KRX',iem_cd:'102970',gubun:'1',view_main_yn:'Y',edate:'20260410',array_cnt:'68'});
 assert.equal(result.observed.length,18);assert.equal(result.existingKrxReference,'MATCH');assert.equal(result.financialWrites,0);
 assert.equal(result.authorizedForSnapshotWrite,false);assert.equal(result.unadjustedSameDayProofComplete,false);
 assert(!JSON.stringify(result).includes('FIXTURE'));
});
test('provider gap stays missing; duplicate, bad code or error fail closed',async()=>{
 const gap=good();gap.Output_1.pop();
 assert.deepEqual((await readKrxDomesticSnapshotOnce({target,key:'f',secret:'f',request:fake(gap).fetch})).missing,['2026-04-10']);
 for(const out of [{...good(),Output_0:{iem_cd:'005930'}},{...good(),rsp_cd:'IGW_FIXTURE'},
  {...gap,Output_1:[...gap.Output_1,gap.Output_1[0]]}])await assert.rejects(readKrxDomesticSnapshotOnce({target,key:'f',secret:'f',request:fake(out).fetch}),/QUOTE_ID_OR_SHAPE|DUPLICATE_CANDLE/);
});
test('the workflow only runs on human dispatch and preserves token cache',()=>{
 const y=fs.readFileSync(new URL('../.github/workflows/nh-kodex-period-once.yml',import.meta.url),'utf8');
 assert(!/^\s{2}(push|pull_request|schedule|workflow_run):/m.test(y));
 assert(!/scripts\/deploy-gas|clasp|batchUpdate/.test(y));
 assert.throws(()=>assertApprovedIncidentDates(target),/DATES_NOT_APPROVED/);
 assert(y.includes("outputs.token_needed == 'true'"));
 assert.equal((y.match(/run_attempt == 1/g)||[]).length,2);
});
