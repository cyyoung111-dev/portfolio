#!/usr/bin/env node
// Pure contract check. No network, dispatch, financial writes, or secrets.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import pathLib from 'node:path';
import {spawnSync} from 'node:child_process';
import YAML from 'yaml';

const name='.github/workflows/nav-independent-fallback-arm.yml';
const wf=YAML.parse(fs.readFileSync(name,'utf8'));
const path='ops/nav-independent-arm-trigger.txt';
const sentinel=fs.readFileSync(path,'utf8');
assert.equal(wf.name,'NAV independent source fallback arm');
assert.deepEqual(wf.on.push.branches,['main']);
assert.deepEqual(wf.on.push.paths,[path]);
assert.equal(wf.on.schedule,undefined,'never depend on the failed GitHub cron');
assert.equal(wf.on.workflow_dispatch,undefined,'user can dispatch the existing collector directly');
assert.equal(wf.permissions.contents,'read');
assert.equal(wf.permissions.actions,'write');
assert.equal(wf.concurrency['cancel-in-progress'],false);
const job=wf.jobs['guard-and-dispatch'];
assert.match(job.if,/github\.repository == 'cyyoung111-dev\/portfolio'/);
assert.match(job.if,/github\.ref == 'refs\/heads\/main'/);
assert.match(job.if,/github\.run_attempt == 1/);
assert.match(job.if,/startsWith\(github\.event\.head_commit\.message, 'ops: arm NAV fallback '\)/);
assert.equal(job['runs-on'],'ubuntu-latest');
assert.equal(job.steps[0].with['persist-credentials'],false);
assert.equal(job.steps[0].with['fetch-depth'],2);
assert.equal(job.steps.length,4);
const guard=job.steps[1].run, check=job.steps[2].run;
const dispatch=job.steps[3]?.run || '';
assert.match(guard,/git diff --name-only HEAD\^ HEAD/);
assert.match(guard,/NAV_FALLBACK_WRONG_PATHS/);
assert.match(guard,/NAV_FALLBACK_OTHER_FIELDS_CHANGED/);
assert.match(guard,/NAV_FALLBACK_WRONG_KST_DAY/);
assert.match(guard,/NAV_FALLBACK_OUTSIDE_KST_ADMISSION_WINDOWS/);
assert.match(guard,/10#\$kst_clock < 1010/,'morning starts at 10:10 KST');
assert.match(guard,/10#\$kst_clock > 1210/,'morning ends at 12:10 KST');
assert.match(guard,/10#\$kst_clock < 2020/,'evening starts after 19:00 CLOSE');
assert.match(guard,/10#\$kst_clock > 2110/,'evening has a bounded end');
assert.match(guard,/lag_s > 7200/);
assert.match(check,/workflow_dispatch/);
assert.doesNotMatch(check,/select\(\.event == "schedule" or \.event == "workflow_dispatch" or \.event == "workflow_run"\)/,
 'independent fallback must ignore retired KRX-linked wake');
assert.match(check,/select\(\.event == "schedule" or \.event == "workflow_dispatch"\)/,
 'only schedule/manual NAV attempts suppress fallback');
assert.match(check,/NAV_FALLBACK_TRUSTED_COLLECTION_ATTEMPTED_OR_UNCERTAIN/);
assert.match(check,/NAV_FALLBACK_PENDING_WITHOUT_WRITE_PROOF/);
assert.match(dispatch,/NAV_FALLBACK_EXPIRED_BEFORE_DISPATCH/);
const collector=YAML.parse(fs.readFileSync('.github/workflows/kb-fund-nav-collect.yml','utf8'));
assert.equal(collector.concurrency.queue,'max','late cron must not replace queued fallback');
assert.equal(collector.concurrency['cancel-in-progress'],false);
assert.equal(collector.concurrency.group,'kb-fund-nav-collect');
assert.match(check,/NAV_FALLBACK_EVENING_DEDUPE_SINCE_1700_KST/);
assert.match(check,/NAV_FALLBACK_MORNING_DEDUPE_SINCE_0845_KST/);
assert.match(check,/date -u -d "\$kst_day 17:00:00 \+0900"/);
assert.match(check,/date -u -d "\$kst_day 08:45:00 \+0900"/);
assert.match(check,/select\(\.head_branch == "main"\)/);
assert.match(guard,/NAV_FALLBACK_COMMIT_MESSAGE_INVALID/);
assert.match(guard,/NAV_FALLBACK_GIT_MESSAGE_INVALID/);
assert.match(guard,/ops: arm NAV fallback \$kst_day KST/);
assert.match(check,/gh api --paginate --slurp/);
assert.match(check,/actions\/runs\/\$id\/jobs/);
assert.match(check,/\["collect","hanwha-collect"\]/);
assert.match(check,/\.name == \$writer\)\] \| length == 1 and \.\[0\]\.conclusion == "skipped"/);
assert.match(check,/NAV_FALLBACK_JOBS_UNVERIFIED/);
assert.doesNotMatch(check,/\.conclusion == "success"\)\s*\]\s*\| length/);

assert.match(dispatch,/gh workflow run kb-fund-nav-collect\.yml/);
assert.match(dispatch,/NOT_NAV_COMMITTED/);
for(const [label,script] of [['guard',guard],['dedupe',check],['dispatch',dispatch]]) {
 const result=spawnSync('bash',['-n'],{input:script,encoding:'utf8'});
 assert.equal(result.status,0,label+' invalid shell syntax: '+result.stderr);
}
assert.match(sentinel,/^kind=portfolio-nav-fallback-v1\narmed=\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00\n$/);
assert.equal(sentinel.split('\n').length,3);
assert(!wf.jobs['guard-and-dispatch'].steps.some(x=>
 JSON.stringify(x).includes('GAS_ACCESS_TOKEN')||
 JSON.stringify(x).includes('collectHanwhaFundNav')||
 JSON.stringify(x).includes('collectKbFundNav')));
console.log(JSON.stringify({kind:'NAV_INDEPENDENT_ARM_OFFLINE_PASS',
 privateWrites:0,realDispatches:0,sentinelPath:path}));

// Logical admission contract in local KST, without touching GitHub or GAS.
const morning=clock=>clock>=1010&&clock<=1210;
const evening=clock=>clock>=2020&&clock<=2110;
for(const [clock,admitted] of [
 [945,false],[1009,false],[1010,true],[1020,true],[1210,true],[1211,false],
 [1850,false],[1900,false],[1959,false],[2019,false],[2020,true],
 [2030,true],[2110,true],[2111,false],[2300,false]
]) {
 assert.equal(morning(clock)||evening(clock),admitted,
  'Unexpected NAV arm KST admission '+clock);
}
assert(!evening(1900)&&!evening(1917),
 'GAS 19:00 and protected 19:17 NAV must never contend with fallback');
console.log(JSON.stringify({kind:'NAV_FALLBACK_DUAL_WINDOW_OFFLINE_PASS',
 cases:15,financeWrites:0,dispatches:0}));


// 2026-11-14: protected NAV source ran at 02:09, 02:43 and 05:58 KST,
// but Friday official NAV was still unpublished. A missing Saturday 09:10
// cron must be independently recoverable at 10:20.
const morningSince=Date.parse('2026-11-14T08:45:00+09:00');
const eveningSince=Date.parse('2026-11-14T17:00:00+09:00');
for(const [time,shouldSuppressMorning] of [
 ['2026-11-14T02:09:00+09:00',false],
 ['2026-11-14T02:43:00+09:00',false],
 ['2026-11-14T05:58:00+09:00',false],
 ['2026-11-14T08:44:59+09:00',false],
 ['2026-11-14T08:45:00+09:00',true],
 ['2026-11-14T09:10:00+09:00',true],
 ['2026-11-14T09:30:00+09:00',true],
 ['2026-11-14T10:20:00+09:00',true]
])assert.equal(Date.parse(time)>=morningSince,shouldSuppressMorning,
  'overnight NAV collector must not count as 09:10 success');
assert.equal(Date.parse('2026-11-14T09:30:00+09:00')>=eveningSince,false);
assert.equal(Date.parse('2026-11-14T18:10:00+09:00')>=eveningSince,true);
console.log(JSON.stringify({kind:'NAV_MORNING_PERIOD_DEDUPE_OFFLINE_PASS',
 scenarios:10,financeWrites:0,dispatches:0}));

 // Exercise the actual job evidence filter, rather than a parallel mock implementation.
const jobFilter=check.match(/if jq -e '([\s\S]*?)' <<< "\$jobs"/)?.[1];
assert(jobFilter,'private job evidence filter missing');
const privateNames=['collect','hanwha-collect','postflight-readonly'];
const completed=privateNames.map(name=>({name,status:'completed',conclusion:'success'}));
const runFilter=jobs=>spawnSync('jq',['-e',jobFilter],{input:JSON.stringify(jobs),encoding:'utf8'});
const jqProbe=spawnSync('jq',['--version'],{encoding:'utf8'});
if(jqProbe.status===0){
 for(const [label,data,expected] of [
  ['completed private attempt suppresses fallback',[{jobs:completed}],1],
  ['public failure does not override private evidence',[{jobs:[...completed,{name:'source-public',status:'completed',conclusion:'failure'}]}],1],
  ['source-only',[{jobs:[{name:'source-public',status:'completed',conclusion:'success'}]}],1],
  ['postflight failed',[{jobs:completed.map(j=>j.name==='postflight-readonly'?{...j,conclusion:'failure'}:j)}],1],
  ['private skipped',[{jobs:completed.map(j=>j.name==='collect'?{...j,conclusion:'skipped'}:j)}],1],
  ['missing job',[{jobs:completed.slice(0,2)}],1],
  ['duplicate job',[{jobs:[...completed,completed[0]]}],1],
  ['both private admissions blocked',[{jobs:completed.slice(0,2).map(j=>({...j,conclusion:'failure',steps:[{name:'Block stale scheduled NAV starts before private GAS',conclusion:'failure'},{name:j.name==='collect'?'Collect exact KB S-T published NAV and verify import':'Import exact Hanwha C-RPe NAV through shared GAS FUND/backfill lease',conclusion:'skipped'}]}))}],0],
  ['malformed',[{wrong:[]}],5]
 ]){
  const result=runFilter(data);
  assert.equal(result.status,expected,label+': '+result.stderr);
 }
 console.log('NAV_PRIVATE_JOB_EVIDENCE_OFFLINE_PASS');
}else if(process.env.CI){
 throw Error('jq required for CI NAV evidence regression');
}

// Run the exact workflow dedupe shell with isolated, sequential API fixtures.
if(jqProbe.status===0) {
 const dir=fs.mkdtempSync(pathLib.join(os.tmpdir(),'isolated-nav-dedupe-'));
 const admitted=completed.slice(0,2);
 const denied=admitted.map(j=>({...j,conclusion:'failure',steps:[
  {name:'Block stale scheduled NAV starts before private GAS',conclusion:'failure'},
  {name:j.name==='collect'?'Collect exact KB S-T published NAV and verify import':'Import exact Hanwha C-RPe NAV through shared GAS FUND/backfill lease',conclusion:'skipped'}
 ]}));
 const run=status=>({id:1,status,event:'schedule',head_branch:'main',created_at:'2026-12-04T00:30:00Z'});
 try {
  const sh=(name,body)=>fs.writeFileSync(pathLib.join(dir,name),'#!/bin/bash\n'+body+'\n',{mode:0o700});
  sh('date',`case "$*" in
  +%F) echo 2026-12-04;; +%u) echo 5;;
  +%H%M) [[ "\${MOCK_EXPIRE:-}" == 1 && -f "$MOCK_PATH/count" ]] && echo 1211 || echo "\${MOCK_CLOCK:-1020}";;
  +%s) /usr/bin/date -d '2026-12-04 10:21:00+09:00' +%s;;
  *) /usr/bin/date "$@";;
  esac`);
  sh('sleep','exit 0');
  sh('gh',`case "$*" in
  'workflow run '*) printf 'simulated dispatch\n' >> "$MOCK_PATH/sent";;
  *'/jobs?'*) cat "$MOCK_PATH/jobs";;
  *'/runs?'*) n=0; [ ! -f "$MOCK_PATH/count" ] || read n < "$MOCK_PATH/count"; n=$((n+1)); echo "$n" > "$MOCK_PATH/count"; cat "$MOCK_PATH/run-$n";;
  *) exit 99;;
  esac`);
  fs.mkdirSync(pathLib.join(dir,'ops'));
  fs.writeFileSync(pathLib.join(dir,path),'kind=portfolio-nav-fallback-v1\narmed=2026-12-04T10:20:00+09:00\n');
  for(const [label,states,jobs,value,reads,expire] of [
   ['late regular resolves to zero-write', ['queued','completed'],[{jobs:denied}], 'true',2],
   ['active regular admitted', ['in_progress','completed'],[{jobs:admitted}], 'false',2],
   ['both pre-write gates fail after the previous three reads', ['queued','queued','in_progress','completed'],[{jobs:denied}], 'true',4],
   ['pending never proves no-write', Array(9).fill('in_progress'),[{jobs:denied}], 'false',9],
   ['partial and ambiguous writer evidence', ['queued','completed'],[{jobs:[denied[0],admitted[1]]}], 'false',2],
   ['original admission window expires while polling', ['queued'],[{jobs:denied}], 'false',1,true],
   ['terminal result ambiguous', ['completed'],[{jobs:[...denied,denied[0]]}], 'false',1],
   ['malformed API returns no permission', ['completed'],[{invalid:[]}], null,1]
  ]) {
   for(const f of ['out','count','sent']) fs.rmSync(pathLib.join(dir,f),{force:true});
   for(let i=0;i<states.length;i++)fs.writeFileSync(pathLib.join(dir,'run-'+(i+1)),JSON.stringify([{workflow_runs:[run(states[i])]}]));
   fs.writeFileSync(pathLib.join(dir,'jobs'),JSON.stringify(jobs));
   const out=pathLib.join(dir,'out');
   const env={...process.env,PATH:dir+':'+process.env.PATH,MOCK_PATH:dir,MOCK_EXPIRE:expire?'1':'0',
    GITHUB_OUTPUT:out,GITHUB_REPOSITORY:'test/synthetic'};
   const result=spawnSync('bash',['-c',check],{encoding:'utf8',env});
   assert.equal(result.status,value===null?1:0,label+' '+result.stderr);
   assert.equal(Number(fs.readFileSync(pathLib.join(dir,'count'),'utf8')),reads,label);
   if(value===null){assert(!fs.existsSync(out),label);continue;}
   const outputs=Object.fromEntries(fs.readFileSync(out,'utf8').trim().split('\n').map(line=>line.split('=')));
   assert.equal(outputs.dispatch,value,label);
   if(value==='true'){
    const dispatchEnv={...env,NAV_WINDOW_OPEN:outputs.window_open,NAV_WINDOW_CLOSE:outputs.window_close};
    const wrongWindow=spawnSync('bash',['-c',dispatch],{cwd:dir,encoding:'utf8',env:{...dispatchEnv,MOCK_CLOCK:'2031'}});
    assert.equal(wrongWindow.status,1,label+' cannot dispatch in a different session');
    assert(!fs.existsSync(pathLib.join(dir,'sent')),label);
    const one=spawnSync('bash',['-c',dispatch],{cwd:dir,encoding:'utf8',env:dispatchEnv});
    assert.equal(one.status,0,label+' '+one.stdout+one.stderr);
    assert.equal(fs.readFileSync(pathLib.join(dir,'sent'),'utf8').trim(),'simulated dispatch',label);
   }else assert(!fs.existsSync(pathLib.join(dir,'sent')),label);
  }
  console.log('NAV_FALLBACK_PENDING_TRANSITION_WORKFLOW_SHELL_PASS; real dispatches=0');
 }finally{fs.rmSync(dir,{force:true,recursive:true});}
}
