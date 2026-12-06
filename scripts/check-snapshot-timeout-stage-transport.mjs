import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readSnapshotTimeoutStage as run} from './snapshot-timeout-stage-readonly.mjs';

const now=()=>Date.parse('2026-11-02T03:15:00.000Z');
const full='cyyoung111-dev/portfolio';
const env={GITHUB_REPOSITORY:full,GITHUB_REF:'refs/heads/main',
 GITHUB_WORKFLOW_REF:full+'/.github/workflows/snapshot-timeout-stage-readonly.yml@refs/heads/main',
 GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',SNAPSHOT_TIMEOUT_OPERATION:'timeout-stage-readonly',
 SNAPSHOT_TIMEOUT_STARTED_UTC:'2026-11-02T03:02:20.000Z',SNAPSHOT_TIMEOUT_DURATION_MS:'360778',
 GAS_WEB_APP_URL:'https://script.google.com/macros/s/FAKE_TARGET/exec',GAS_ACCESS_TOKEN:'FAKE_TEST_TOKEN_ONLY'};
const code='DATA_MUST_NOT_LEAK';
const payload=(overrides={})=>({status:'ok',gasVersion:'9.319',data:code,automation:{gasVersion:'9.319',data:code,
 tradeSnapshotWorkerLastResult:{status:'RUNNING',phase:'DATE_SOURCE_COLLECTION',runStartedAt:'2026-11-02T03:02:20.321Z',
  at:'2026-11-02T03:03:20.222Z',blockedDate:code,...overrides}}});
const json=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
const echo='https://script.googleusercontent.com/macros/echo?user_content_key=fixture';
const redirect=(status=302,loc=echo)=>new Response('',{status,headers:{location:loc}});
let count=0;

async function test(steps,expected,patch={},clock=now){
 let calls=0;
 const result=await run({env:{...env,...patch},now:clock,async fetchImpl(url,options){
  const n=calls++;
  assert(n<steps.length,'retry or unexpected call');
  if(n===0){
   assert.equal(url,env.GAS_WEB_APP_URL);
   assert.equal(options.method,'POST');assert.equal(options.redirect,'manual');
   assert.deepEqual([...options.body.entries()],[['action','getAutomationStatus'],['accessToken',env.GAS_ACCESS_TOKEN]]);
  }else{
   assert.equal(url,echo);
   assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
   assert.equal(options.body,undefined);assert.equal(options.headers,undefined);
  }
  if(steps[n] instanceof Error)throw steps[n];
  return steps[n];
 }});
 assert.equal(calls,steps.length);assert.equal(result.reason??result.status,expected);
 const out=JSON.stringify(result);
 assert(!out.includes(code)&&!out.includes(env.GAS_ACCESS_TOKEN)&&!out.includes(echo));count++;
}
await test([json(payload())],'MATCHED_TIMEOUT_HEARTBEAT');
for(const status of [302,303])await test([redirect(status),json(payload())],'MATCHED_TIMEOUT_HEARTBEAT');
for(const status of [301,307,308,403,500])await test([redirect(status)],'STATUS_READ_UNVERIFIED');
for(const loc of ['https://script.google.com/macros/echo','http://script.googleusercontent.com/macros/echo',
 'https://other.example/macros/echo','https://script.googleusercontent.com:444/macros/echo',
 'https://script.googleusercontent.com/macros/echo#bad','https://script.googleusercontent.com/macros/not-echo','/macros/echo'])
 await test([redirect(302,loc)],'REDIRECT_UNVERIFIED');
await test([new Response('not json',{headers:{'content-type':'text/html'}})],'STATUS_READ_UNVERIFIED');
await test([new Response('bad json',{headers:{'content-type':'application/json'}})],'READ_INCOMPLETE_NO_RETRY');
await test([new Error(code)],'READ_INCOMPLETE_NO_RETRY');
await test([redirect(),new Error(code)],'READ_INCOMPLETE_NO_RETRY');
await test([new Response('x'.repeat(262145),{headers:{'content-type':'application/json'}})],'STATUS_READ_UNVERIFIED');
await test([new Response('{}',{headers:{'content-type':'application/json','content-length':'300000'}})],'STATUS_READ_UNVERIFIED');
await test([json(payload({runStartedAt:'2026-11-02T04:02:20.321Z'}))],'HEARTBEAT_OVERWRITTEN_BY_LATER_RUN');
await test([json({...payload(),gasVersion:'9.320'})],'GAS_VERSION_MISMATCH');
for(const [key,value] of [['GITHUB_REPOSITORY','other/fork'],['GITHUB_REF','refs/heads/fork'],
 ['GITHUB_WORKFLOW_REF','unrelated'],['GITHUB_EVENT_NAME','push'],['GITHUB_RUN_ATTEMPT','2'],['SNAPSHOT_TIMEOUT_OPERATION','write']])
 await test([],'MANUAL_MAIN_READ_ONLY_REQUIRED',{[key]:value});
for(const value of ['2026-02-30T03:02:20.000Z','2026-11-02T04:02:20.000Z','2026-11-02T00:02:20.000Z','2026-11-02T03:02:20Z'])
 await test([],'EXECUTION_EVIDENCE_INVALID_OR_STALE',{SNAPSHOT_TIMEOUT_STARTED_UTC:value});
await test([],'EXECUTION_EVIDENCE_INVALID_OR_STALE',{SNAPSHOT_TIMEOUT_DURATION_MS:'360.7'});
for(const value of ['https://script.google.com:444/macros/s/TEST/exec','http://script.google.com/macros/s/TEST/exec',
 'https://script.google.com/macros/s/TEST/dev','https://script.google.com/macros/s/TEST/exec?token=abc'])
 await test([],'ENDPOINT_UNVERIFIED',{GAS_WEB_APP_URL:value});
await test([],'AUTH_UNAVAILABLE',{GAS_ACCESS_TOKEN:''});

const wf=readFileSync(new URL('../.github/workflows/snapshot-timeout-stage-readonly.yml',import.meta.url),'utf8');
const on=wf.split('\non:\n')[1]?.split('\npermissions:')[0]??'';
assert.deepEqual(on.split('\n').filter(x=>/^  [a-z_]+:/.test(x)),['  workflow_dispatch:']);
assert.match(wf,/\npermissions:\n  contents: read\n/);
assert.match(wf,/\njobs:\n  diagnostic:\n/);
assert.match(wf,/\n    environment: portfolio-production-gas\n/);
assert.match(wf,/\n    if: .*github\.event_name == 'workflow_dispatch'.*github\.run_attempt == 1/);
assert.match(wf,/\n    if: .*github\.ref == 'refs\/heads\/main'/);
assert.deepEqual(wf.split('\n').filter(x=>/^ +run:/.test(x)).map(x=>x.trim()),['run: node scripts/snapshot-timeout-stage-readonly.mjs']);
count++;
console.log('Manual read-only worker timeout transport: '+count+' isolated cases passed.');
