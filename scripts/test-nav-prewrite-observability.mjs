import assert from 'node:assert/strict';
import {run as kb} from './collect-kb-fund-nav.mjs';
import {run as hanwha} from './collect-hanwha-fund-nav.mjs';
import {assessNavScheduledAdmission,describeNavAdmissionTiming} from './nav-schedule-admission.mjs';

const t={eventName:'schedule',cron:'30 0 * * 1-5'};
for(const [utc,status,timing] of [
 ['2026-12-02T21:51:55Z','STALE_OR_WRONG_DAY_SCHEDULE','BEFORE_SLOT'],
 ['2026-12-03T00:30:00Z','SCHEDULE_ON_TIME','IN_SLOT'],
 ['2026-12-03T01:10:00Z','STALE_OR_WRONG_DAY_SCHEDULE','AFTER_SLOT'],
 ['2026-12-05T00:30:00Z','STALE_OR_WRONG_DAY_SCHEDULE','OUTSIDE_SLOT_WEEKDAY']
]){
 const now=new Date(utc),result=assessNavScheduledAdmission({...t,now});
 assert.equal(result.status,status);
 assert.equal(result.admit,status==='SCHEDULE_ON_TIME');
 const timingResult=describeNavAdmissionTiming({...t,now,result});
 assert.equal(timingResult.timingReason,timing);
 if(timing==='BEFORE_SLOT')assert.equal(timingResult.observedKst,'2026-12-03 06:51 KST');
}
{
 const now=new Date('2026-12-03T01:10:00Z');
 const result=assessNavScheduledAdmission({...t,now,priorAdmittedAt:'2026-12-03T00:30:00.000Z'});
 assert.equal(describeNavAdmissionTiming({...t,now,result}).timingReason,'SAME_RUN_CONTINUATION');
 assert.equal(result.admit,true);
}
for(const [run,code,compatError] of [[kb,'F00002','NAV'],[hanwha,'F00001','HANWHA']]){
 for(const stage of [1,2]){
  for(const bodyFailure of [false,true]){
   const token='PRIVATE-TEST-CREDENTIAL', privateError='PRIVATE-TEST-ERROR';
   const audit=[];let count=0;
   const prev=console.error;
   console.error=(...args)=>audit.push(args.join(' '));
   try{
    await assert.rejects(()=>run({url:'https://script.google.com/macros/s/Fixture/exec',token,apply:true,
      now:new Date('2026-12-02T11:34:00Z'),fetchImpl:async(_url,op)=>{
       assert.equal(op.body.get('action'),'getAutomationStatus');
       assert.ok(op.signal);count++;
       assert.equal(op.body.get('accessToken')===token,count===2);
       const error=Object.assign(Error(privateError),{name:'TimeoutError'});
       if(count===stage&&!bodyFailure)throw error;
       return {ok:true,json:async()=>{if(count===stage)throw error;return {status:'error',message:'인증 실패'};}};
      }}),{message:compatError+'_STATUS_TIMEOUT_UNVERIFIED'});
   }finally{console.error=prev;}
   assert.equal(count,stage,'no retry, no public source, no writer');
   assert.ok(audit.some(l=>l.startsWith('FUND_NAV_STAGE code='+code+' phase='+ (stage===1?'STATUS_AUTH_PROBE':'STATUS_AUTHENTICATED')+' outcome=TIMEOUT')));
   assert.ok(!audit.join('\n').includes(token)&&!audit.join('\n').includes(privateError));
  }
 }
}
console.log('NAV pre-write evidence: early/late/continuation, distinct status phases, redaction, unchanged no-write stop rules PASS');

for(const [run,code,prefix] of [[kb,'F00002','NAV'],[hanwha,'F00001','HANWHA']]){
 for(const [automation,reason] of [
  [{pendingTradeSnapshotRebuildFrom:'FIXTURE-SENSITIVE-VALUE',tradeSnapshotDeferredCount:4},'SNAPSHOT_REBUILD_PENDING,SNAPSHOT_DEFERRED'],
  [{tradeSnapshotWorkerLastResult:{status:'RUNNING'}},'SNAPSHOT_RUNNING'],
  [{closeRun:{state:'RUNNING'}},'CLOSE_RUNNING'],
  [{tradeLedgerWriteUnverified:true},'LEDGER_WRITE_UNVERIFIED'],
  [null,'STATUS_UNVERIFIED'],
  [{fundAttempt:{state:'RUNNING'}},'FUND_RUNNING'],
 ]){
  let calls=0;const safeLogs=[],savedConsole=console.error;console.error=msg=>safeLogs.push(msg);
  try{
   const go=()=>run({url:'https://script.google.com/macros/s/Fixture/exec',token:'fixture',apply:true,
    now:new Date('2026-12-09T00:00:00Z'),fetchImpl:async(_url,opt)=>{
     assert.equal(opt.body.get('action'),'getAutomationStatus');
     calls++;
     return {ok:true,json:async()=>calls===1?{status:'error',message:'인증 실패'}:
      {status:'ok',gasVersion:'9.319',automation}};
    }});
   if(code==='F00002'&&reason==='FUND_RUNNING')assert.equal((await go()).mode,'DEFERRED');
   else await assert.rejects(go,{message:prefix+'_WRITER_BUSY'});
  }finally{console.error=savedConsole;}
  assert.ok(safeLogs.includes('FUND_NAV_BUSY code='+code+' reasons='+reason));
  assert.equal(calls,2,'busy gate must precede source and all write paths');
  assert.ok(!safeLogs.join(' ').includes('FIXTURE-SENSITIVE-VALUE'));
 }
}
