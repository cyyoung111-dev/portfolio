import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifyLateScheduledMorningSent as verify} from './telegram-morning-late-sent-readonly.mjs';
import {prepareMorning,morningScheduledPreparePhase,requiresLateMorningSentProof,mustFailLateMorningSend} from './telegram-morning-workflow.mjs';
import {scheduledWindow} from './telegram-morning-briefing.mjs';
const repo='cyyoung111-dev/portfolio',date='2026-11-13',id=43319571808;
const path='.github/workflows/telegram-morning-punctual-arm.yml';
const name='telegram-morning-claim-'+date;
const claim={id:1222301,name,expired:false,created_at:'2026-11-12T22:40:25Z',workflow_run:{id}};
const sent={id:1222302,name:name+'-sent',expired:false,created_at:'2026-11-12T22:40:39Z',workflow_run:{id}};
const run={id,status:'completed',conclusion:'success',head_branch:'main',
 head_repository:{full_name:repo},path,event:'push',run_attempt:1};
const base={date,repository:repo,token:'SYNTHETIC_GITHUB_TOKEN'};
function mock({claimRow=claim,sentRow=sent,runRow=run,fail=false}={}){
 let calls=0;
 const fetchImpl=async(url,opts)=>{
  calls++;
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.authorization,'Bearer SYNTHETIC_GITHUB_TOKEN');
  assert.ok(String(url).startsWith('https://api.github.com/repos/'+repo+'/actions/'));
  if(fail)return {ok:false};
  const u=new URL(url),v=u.searchParams.get('name');
  if(u.pathname.endsWith('/artifacts')){
   const a=v===name?claimRow:v===name+'-sent'?sentRow:null;
   return {ok:true,json:async()=>({total_count:a?1:0,artifacts:a?[a]:[]})};
  }
  assert.equal(u.pathname,'/repos/'+repo+'/actions/runs/'+id);
  return {ok:true,json:async()=>runRow};
 };
 return {fetchImpl,getCalls:()=>calls};
}
const good=mock();
const verified=await verify({...base,fetchImpl:good.fetchImpl});
assert.deepEqual(verified,{date,status:'LATE_SCHEDULE_ALREADY_SENT',
 verifiedSent:true,financeWrites:0,telegramSends:0,githubReads:3});
assert.equal(good.getCalls(),3);
for(const patch of [
 {sentRow:null},{claimRow:null},{sentRow:{...sent,expired:true}},
 {sentRow:{...sent,created_at:'2026-11-12T23:20:00Z'}},
 {claimRow:{...claim,workflow_run:{id:id+1}}},
 {runRow:{...run,conclusion:'failure'}},{runRow:{...run,head_branch:'feature'}},
 {runRow:{...run,head_repository:{full_name:'other/repo'}}},
 {runRow:{...run,path:'.github/workflows/untrusted.yml'}},
 {runRow:{...run,run_attempt:2}},{fail:true}
])await assert.rejects(verify({...base,fetchImpl:mock(patch).fetchImpl}),
 /TELEGRAM_SCHEDULE_LATE_UNVERIFIED/);
await assert.rejects(verify({...base,repository:'other/repo',fetchImpl:async()=>assert.fail('must not GET')}),
 /TELEGRAM_SCHEDULE_LATE_UNVERIFIED/);
const source=fs.readFileSync('scripts/telegram-morning-workflow.mjs','utf8');
const at=time=>new Date('2026-12-04T'+time+'+09:00');
const phase=(event,mode,time)=>morningScheduledPreparePhase(mode,event,scheduledWindow(at(time)),at(time));
const needsProof=(mode,event,time)=>requiresLateMorningSentProof(mode,event,scheduledWindow(at(time)),at(time));
for(const event of ['schedule','workflow_run']){
 assert.equal(phase(event,'prepare','07:01:10'),'EARLY','replay the 12/4 early GitHub start');
 assert.equal(phase(event,'prepare','07:39:59'),'EARLY');
 assert.equal(needsProof('prepare',event,'07:39:59'),false);
 assert.equal(phase(event,'prepare','07:40:00'),'IN_WINDOW');
 assert.equal(phase(event,'prepare','08:09:59'),'IN_WINDOW');
 assert.equal(phase(event,'prepare','08:10:00'),'LATE');
 assert.equal(needsProof('prepare',event,'08:10:00'),true,
  'late upstream or scheduled PREPARE must verify prior SENT before green');
 assert.equal(needsProof('prepare',event,'07:40:00'),false);
 assert.equal(needsProof('send',event,'08:10:00'),false,
  'late SEND must not be converted to a proof-only successful no-op');
}
for(const event of ['workflow_dispatch','push','unknown']){
 assert.equal(needsProof('prepare',event,'08:10:00'),false);
 assert.equal(phase(event,'prepare','07:01:10'),null);
}
assert.equal(mustFailLateMorningSend('send','schedule',false),true);
assert.equal(mustFailLateMorningSend('send','workflow_run',false),true);
assert.equal(mustFailLateMorningSend('send','workflow_dispatch',false,'rescue'),true);
assert.equal(mustFailLateMorningSend('send','workflow_dispatch',false,'late_test'),false,
 'explicit manual late_test uses its own guarded 08:10-12:00 window');
assert.equal(mustFailLateMorningSend('send','schedule',true),false);
assert.equal(mustFailLateMorningSend('prepare','schedule',false),false);
assert.match(source,/if\(requiresLateMorningSentProof\(process\.argv\[2\],/);
assert.match(source,/EARLY_SCHEDULE_NO_SEND[\s\S]*?process\.exit\(0\);[\s\S]*?await verifyLateScheduledMorningSent/);
assert.match(source,/if\(mustFailLateMorningSend\(process\.argv\[2\],/);
assert.match(source,/throw Error\('TELEGRAM_SEND_OUTSIDE_WINDOW'\)/);
assert.doesNotMatch(source,/if\(process\.env\.GITHUB_EVENT_NAME==='schedule'&&!clock\.allowed\)/);

assert.ok(source.includes('verifyLateScheduledMorningSent('));
assert.match(source,/LATE_SCHEDULE_ALREADY_SENT/);
assert.match(source,/ready=false/);
assert.match(source,/deliverAndRecordWeekday/);
// Replay 12/3's successful warm fallback, as well as a primary, recovery,
// actual absence and disagreement between rendered QC and source metadata.
const time=()=>new Date(date+'T07:40:00+09:00');
const night={source:'NH',kind:'REFERENCE',tradingDate:date,
  sourceUpdatedAt:date+'T06:00:00+09:00',receivedAt:date+'T07:30:22+09:00'};
for(const [path,expectedArtifact,expectedSource,expectedRendered] of [
 ['primary','VERIFIED','CAPTURE_ARTIFACT','VERIFIED'],
 ['prefetch','NOT_VERIFIED','GAS_PREFETCH_0730','VERIFIED'],
 ['recovery','NOT_VERIFIED','GAS_RECOVERY','VERIFIED'],
 ['missing','NOT_VERIFIED','NONE','NOT_VERIFIED'],
 ['mismatch','NOT_VERIFIED','GAS_PREFETCH_0730','INCONSISTENT'],
]){
 const entries=[],original=console.log;
 try{
  console.log=line=>entries.push(JSON.parse(line));
  const prepared=await prepareMorning({now:time,githubToken:base.token,repository:repo,
   gasUrl:'mock',gasToken:'mock',
   fetchImpl:async()=>({ok:true,json:async()=>({total_count:0,artifacts:[]})}),
   loadReference:async()=>path==='primary'?night:null,
   loadPrefetch:async()=>['prefetch','mismatch'].includes(path)?night:null,
   recoverReference:async()=>path==='recovery'?night:null,
   loadPriorReference:async()=>null,run:async({send,referenceFetch})=>{
    const ref=await referenceFetch();
    const displayed=ref&&path!=='mismatch';
    await send(null,null,'■ QC: 기준 거래일과 일치한 일봉 0/21 · 야간선물 '+(displayed?'확보':'미확보'));
    return {referenceSource:ref?'NH':'NONE'};
   }});
  assert.equal(prepared.ready,true);
 }finally{console.log=original;}
 assert.deepEqual(entries.filter(x=>x.kind==='NH_NIGHT_REFERENCE_CHAIN'),[{
  kind:'NH_NIGHT_REFERENCE_CHAIN',date,captureArtifact:expectedArtifact,
  referenceInPreparedBriefing:expectedRendered,source:expectedSource,
  recovery:path==='recovery'?'RECOVERY_VERIFIED':path==='missing'
   ?'RECOVERY_NO_VALID_REFERENCE':'NOT_ATTEMPTED'
 }],path);
}
console.log('MORNING_LATE_SCHEDULE_READONLY_PROOF_PASS 12 failure gates; no sends or financial writes');
