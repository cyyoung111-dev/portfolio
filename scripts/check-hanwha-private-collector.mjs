import assert from 'node:assert/strict';
import fs from 'node:fs';
import YAML from 'yaml';
import {run,isRecentUnpublishedHanwhaCloseDay} from './collect-hanwha-fund-nav.mjs';

const now=new Date('2026-11-06T00:15:00Z');
const sourceRows=[
 {date:'2026-11-03',nav:1975.18},
 {date:'2026-11-04',nav:1944.84},
 {date:'2026-11-05',nav:1951.24}
];
function fixture({busy=false,invalidAuth=false,conflict=false,
 lostImportAck=false,lostRefreshAck=false,uncommittedImportTimeout=false,
 closeDateToday=false,partialAck=false,partialUncommitted=false,missingHoldings=false,
 badProof=false,missingDerived=false,missingFinal=false,transientReadback=false}={}){
 let calls=0,mutations=0,readbacks=0;
 const navStored=new Map(),refreshed=new Set(),actions=[];
 const fetchImpl=async (_url,opts)=>{
   calls++;
   if(!opts.body)return {ok:true,json:async()=>({list:[
     ...sourceRows.map(x=>({wkdate:x.date.replaceAll('-',''),price:String(x.nav)})),
     {wkdate:'20261106',price:'1999.00'}]})};
   const p=Object.fromEntries(opts.body);
   actions.push(p.action);
   assert.ok(['getAutomationStatus','previewFundNavImport','getFundValuationStatus',
     'collectHanwhaFundNav'].includes(p.action),'unapproved GAS action');
   if(p.accessToken==='HANWHA_AUTH_PROBE')
     return {ok:true,json:async()=>invalidAuth?
       ({status:'ok'}):({status:'error',message:'인증 실패'})};
   if(p.action==='getAutomationStatus')return {ok:true,json:async()=>({
     status:'ok',gasVersion:'9.284',automation:{
       closeRun:{state:busy?'RUNNING':'ERROR',
        runDate:closeDateToday?'2026-11-06':'2026-11-05'},
       tradeSnapshotWorkerLastResult:{status:'IDLE'},tradeSnapshotDeferredCount:0}})};
   if(p.action==='previewFundNavImport'){
     const input=JSON.parse(p.data);
     assert.equal(input.code,'F00001');
     assert.equal(input.provider,'HANWHA_2045_CRPE');
     assert.equal(input.classCode,'C-RPe');
     assert.equal(input.ackWarnings,false);
     assert.equal(input.appendOnly,true);
     assert.ok(input.rows.every(row=>row.date<'2026-11-06'));
     if(mutations>0&&transientReadback&&++readbacks===1)return {ok:false,status:503};
     const candidates=[],identical=[];
     for(const row of input.rows){
       if(navStored.get(row.date)===row.nav)identical.push({
         date:row.date,existingNav:badProof?row.nav+0.01:row.nav,uploadedNav:row.nav});
       else candidates.push(row);
     }
     return {ok:true,json:async()=>({
       status:'ok',code:'F00001',candidates,identical,
       updates:conflict?[{date:'2026-11-05'}]:[],
       errors:[],warnings:[],duplicates:[],zeroUnits:[]})};
   }
   if(p.action==='getFundValuationStatus'){
     assert.equal(p.code,'F00001');
     if(lostRefreshAck && p.from===p.to)assert.ok(refreshed.has(p.to));
     else assert.equal(p.to,'2026-11-05');
     const dates=(missingDerived&&mutations>0||missingFinal&&refreshed.size===3?sourceRows.slice(1):sourceRows)
       .filter(row=>row.date>=p.from&&row.date<=p.to).map(row=>({
       code:'F00001',date:row.date,
       navState:navStored.has(row.date)?'EXISTING_CONFIRMED':'NAV_MISSING',
       unitsApplied:true,reconciled:true,valuationRequired:true,
       evaluationState:refreshed.has(row.date)?'EXISTING_VALID':'WRITE_REQUIRED',
       snapshotState:refreshed.has(row.date)?'EXISTING_VALID':'NOT_CREATED'}));
     return {ok:true,json:async()=>({
       status:'ok',fundResults:{F00001:{dates}}})};
   }
   const data=JSON.parse(p.data||'{}');
   if(p.mode==='import'){
     assert.equal(data.code,'F00001');
     assert.equal(data.provider,'HANWHA_2045_CRPE');
     assert.equal(data.classCode,'C-RPe');
     assert.equal(data.appendOnly,true);
     assert.equal(data.ackWarnings,false);
     assert.ok(data.rows.length>0&&data.rows.length<=8);
     assert.ok(data.rows.every(x=>sourceRows.some(y=>y.date===x.date&&y.nav===x.nav)));
     mutations++;
     if(!uncommittedImportTimeout&&!partialUncommitted)for(const x of data.rows)navStored.set(x.date,x.nav);
     if(lostImportAck||uncommittedImportTimeout)throw Object.assign(Error('transient'),{name:'TimeoutError'});
     if(partialAck||partialUncommitted||missingHoldings)return {ok:true,json:async()=>({status:'error',saveState:'partial',evaluation:{missingHoldings:missingHoldings?[{}]:[]}})};
     return {ok:true,json:async()=>({status:'ok',saveState:'success'})};
   }
   if(p.mode==='refresh'){
     assert.equal(p.date<= '2026-11-05',true);
     assert.ok(navStored.has(p.date),'no missing NAV allowed before refresh');
     mutations++;
     refreshed.add(p.date);
     if(lostRefreshAck)throw Object.assign(Error('transient'),{name:'TimeoutError'});
     return {ok:true,json:async()=>({status:'ok'})};
   }
   throw Error('UNAPPROVED_MUTATION');
 };
 return {fetchImpl,actions,get calls(){return calls},get mutations(){return mutations},
  navStored,refreshed};
}
const args=f=>({url:'https://script.google.com/macros/s/TEST/exec',
 token:'TEST_VALUE',now,fetchImpl:f.fetchImpl});
{
 const f=fixture(),r=await run({...args(f),apply:false});
 assert.equal(r.mode,'DRY_RUN');
 assert.equal(r.candidates,3);
 assert.equal(r.writerInvoked,false);
 assert.deepEqual(r.missingNavDates,sourceRows.map(x=>x.date));
 assert.deepEqual(r.pendingDates,sourceRows.map(x=>x.date));
 assert.equal(f.mutations,0);
 assert.equal(f.actions.filter(x=>x==='collectHanwhaFundNav').length,0);
}
// Same-day close may be ERROR but the F00001 endpoint cannot refresh
// provisional KST today. Its read-only proof and writer must stop yesterday.
for(const options of [{},{lostImportAck:true},{lostRefreshAck:true},
 {closeDateToday:true},{partialAck:true},{transientReadback:true}]){
 const f=fixture(options),r=await run({...args(f),apply:true,retryDelay:async()=>{}});
 assert.equal(r.mode,'APPLY');
 assert.equal(r.code,'F00001');
 assert.equal(r.candidates,3);
 assert.equal(r.imported,3);
 assert.equal(r.derivedRepaired,3);
 assert.equal(r.finalPending,0);
 assert.equal(r.writerInvoked,true);
 assert.equal(r.importAckRecovered,options.lostImportAck===true||options.partialAck===true);
 assert.equal(f.navStored.size,3);
 assert.equal(f.refreshed.size,3);
 assert.equal(f.mutations,4);
 assert.deepEqual(f.actions.filter(x=>x==='collectHanwhaFundNav').length,4);
}
{
 const f=fixture({uncommittedImportTimeout:true});
 await assert.rejects(()=>run({...args(f),apply:true}),/HANWHA_IMPORT_READBACK_UNVERIFIED/);
 assert.equal(f.mutations,1);
 assert.equal(f.navStored.size,0);
 assert.equal(f.refreshed.size,0);
}
for(const [options,reason,expectedWrites] of [
 [{partialUncommitted:true},/HANWHA_IMPORT_READBACK_UNVERIFIED/,1],
 [{missingHoldings:true},/HANWHA_IMPORT_UNVERIFIED/,1],
 [{badProof:true},/HANWHA_IMPORT_READBACK_UNVERIFIED/,1],
 [{missingDerived:true},/HANWHA_DERIVED_READBACK_UNVERIFIED/,1],
 [{missingFinal:true},/HANWHA_DERIVED_READBACK_UNVERIFIED/,4]
]){
 const f=fixture(options);
 await assert.rejects(()=>run({...args(f),apply:true}),reason);
 assert.equal(f.mutations,expectedWrites,'no retry of import or refresh writer');
}
for(const options of [{busy:true},{invalidAuth:true},{conflict:true}]){
 const f=fixture(options);
 await assert.rejects(()=>run({...args(f),apply:true}),/HANWHA_/);
 assert.equal(f.mutations,0);
}
const workflow=YAML.parse(fs.readFileSync('.github/workflows/kb-fund-nav-collect.yml','utf8'));
const job=workflow.jobs['hanwha-collect'];
assert.ok(job);
assert.deepEqual(job.needs,['collect']);
assert.equal(job.environment,'portfolio-production-gas');
assert.match(job.if,/always\(\)/);
assert.ok(job.steps.some(s=>s.run==='node scripts/collect-hanwha-fund-nav.mjs --apply'));
assert.doesNotMatch(JSON.stringify(job),/importFundNav|TELEGRAM_/);
const privateSource=fs.readFileSync('scripts/collect-hanwha-fund-nav.mjs','utf8');
assert.match(privateSource,/request\('collectHanwhaFundNav'/);
assert.doesNotMatch(privateSource,/request\('importFundNav'|request\('collectKbFundNav'/);
console.log('Hanwha v9.284 shared-lease import: preview/ACK recovery/dated refresh/zero-write denial PASS');


// 2026-11-13: 39/39 PRICE/Snapshot can be complete while the Friday
// exact-class Hanwha NAV is not published. No fund refresh of that dated row.
const waitingDate='2026-11-13';
const waitingRow={
 code:'F00001',date:waitingDate,navState:'NAV_MISSING',
 publicationExpected:true,valuationRequired:true,
 unitsApplied:true,reconciled:true,
 evaluationState:'WRITE_REQUIRED',snapshotState:'NOT_CREATED'
};
const grace={closeDate:waitingDate,today:'2026-11-14',
 latestPublishedDate:'2026-11-12'};
assert.equal(isRecentUnpublishedHanwhaCloseDay(waitingRow,grace),true);
for(const changes of [
 {publicationExpected:false},{unitsApplied:false},{reconciled:false},
 {date:'2026-11-12'},{navState:'EXISTING_CONFIRMED'},
 {valuationRequired:false},{evaluationState:'NOT_REQUIRED',snapshotState:'EXISTING_VALID'}
])assert.equal(isRecentUnpublishedHanwhaCloseDay({...waitingRow,...changes},grace),false);
assert.equal(isRecentUnpublishedHanwhaCloseDay(waitingRow,{...grace,today:'2026-11-17'}),true,
 'Tuesday is the second business session after Friday');
assert.equal(isRecentUnpublishedHanwhaCloseDay(waitingRow,{...grace,today:'2026-11-18'}),false,
 'Wednesday is outside the Friday publication grace');
assert.equal(isRecentUnpublishedHanwhaCloseDay(waitingRow,{...grace,
 latestPublishedDate:waitingDate}),false,'published-but-not-imported must fail');
function recentUnpublishedFixture({publicationExpected=true,unitsApplied=true,
 reconciled=true,sourceDate='2026-11-12',navState='NAV_MISSING',missingStored=false}={}){
 const actionLog=[],navWrites=[];
 const fetchImpl=async(destination,opts={})=>{
  const host=new URL(destination).hostname;
  if(host==='www.hanwhafund.co.kr')return {ok:true,json:async()=>({
   list:[{wkdate:sourceDate.replaceAll('-',''),price:'1,999.32'}]
  })};
  assert.equal(host,'script.google.com');
  const p=Object.fromEntries(opts.body);actionLog.push(p.action);
  if(p.accessToken==='HANWHA_AUTH_PROBE')
   return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
  if(p.action==='getAutomationStatus')return {ok:true,json:async()=>({
   status:'ok',gasVersion:'9.294',automation:{
    closeRun:{state:'COMPLETE',runDate:waitingDate},
    tradeSnapshotWorkerLastResult:{status:'IDLE'},
    tradeSnapshotDeferredCount:0,fundAttempt:{state:'DONE'}
   }
  })};
  if(p.action==='previewFundNavImport')return {ok:true,json:async()=>({
   status:'ok',code:'F00001',candidates:[],updates:[],warnings:[],
   errors:[],duplicates:[],zeroUnits:[],
   identical:[{date:sourceDate,existingNav:1999.32,uploadedNav:1999.32}]
  })};
  if(p.action==='getFundValuationStatus')return {ok:true,json:async()=>({
   status:'ok',fundResults:{F00001:{dates:[
    ...(!missingStored&&sourceDate!==waitingDate?[{...waitingRow,date:sourceDate,navState:'EXISTING_CONFIRMED',evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'}]:[]),
    {...waitingRow,publicationExpected,unitsApplied,reconciled,navState}
   ]}}
  })};
  if(p.action==='collectHanwhaFundNav'){
   navWrites.push(p.mode);
   throw Error('ILLEGAL_TEST_FINANCIAL_WRITE');
  }
  throw Error('UNKNOWN_TEST_ACTION');
 };
 return {fetchImpl,actionLog,navWrites};
}
const runDeferred=async(f,now=new Date('2026-11-14T01:20:00Z'))=>
 run({...args(f),now,apply:true});
{
 const f=recentUnpublishedFixture();
 const r=await runDeferred(f);
 assert.equal(r.mode,'DEFERRED');
 assert.equal(r.complete,false);
 assert.equal(r.reason,'OFFICIAL_NAV_AWAITING_PUBLICATION');
 assert.equal(r.waitingDateWrites,0);
 assert.equal(r.writerInvoked,false);
 assert.deepEqual(r.waitingDates,['2026-11-13']);
 assert.equal(r.derivedRepaired,0);
 assert.deepEqual(f.navWrites,[]);
 assert.equal(f.actionLog.filter(x=>x==='getFundValuationStatus').length,3,
  'preflight + pre-write + postflight are READ ONLY');
}
for(const options of [
 {publicationExpected:false},{unitsApplied:false},{reconciled:false},
 {sourceDate:'2026-11-13'}
]){
 const f=recentUnpublishedFixture(options);
 await assert.rejects(()=>runDeferred(f),/HANWHA_DERIVED_NAV_UNVERIFIED/,
   'unpublished grace must not mask invalid source/quantity/state');
 assert.deepEqual(f.navWrites,[]);
}
{
 const f=recentUnpublishedFixture();
 await assert.rejects(()=>runDeferred(f,new Date('2026-11-18T01:20:00Z')),
  /HANWHA_DERIVED_NAV_UNVERIFIED/,
  'Wednesday delayed Friday NAV must not be silently accepted indefinitely');
 assert.deepEqual(f.navWrites,[]);
}
{
 const f=recentUnpublishedFixture({missingStored:true});
 await assert.rejects(()=>runDeferred(f),/HANWHA_DERIVED_READBACK_UNVERIFIED/);
 assert.deepEqual(f.navWrites,[],'missing stored date cannot pass through publication grace');
}
console.log(JSON.stringify({kind:'HANWHA_RECENT_NAV_GRACE_OFFLINE_PASS',
 scenarios:16,financeWrites:0,gasDeployments:0,telegramSends:0}));

// #734: a previously confirmed close must not burn 180s on each blocked
// Hanwha STATUS read. The probe and owner read have bounded time budgets.
{
 const observed=[],actions=[];
 const original=AbortSignal.timeout;
 AbortSignal.timeout=ms=>{observed.push(ms);return original(ms);};
 try{
  await assert.rejects(()=>run({
   url:'https://script.google.com/macros/s/Test/exec',
   token:'TEST_SECRET',apply:true,now:new Date('2026-11-14T09:15:00Z'),
   fetchImpl:async(_url,o)=>{
    const action=o.body?.get('action');actions.push(action);
    assert.equal(action,'getAutomationStatus');
    return {ok:true,json:async()=>o.body?.get('accessToken')==='HANWHA_AUTH_PROBE'
      ?{status:'error',message:'인증 실패'}
      :{status:'ok',gasVersion:'9.294',automation:{
        closeRun:{state:'COMPLETE',runDate:'2026-11-13'},
        fundAttempt:{state:'IN_PROGRESS'},
        tradeSnapshotDeferredCount:0}}};
   }
  }),/HANWHA_WRITER_BUSY/);
  assert.deepEqual(observed,[120000,120000],
   'both Hanwha STATUS gates must use the bounded read-only budget');
  assert.deepEqual(actions,['getAutomationStatus','getAutomationStatus'],
   'no additional NAV read or write while active fund owner is unverified');
 }finally{AbortSignal.timeout=original;}
}
console.log('ISSUE734_HANWHA_STATUS_READ_BUDGET_PASS 120s_readonly_no_finance_writes');

// Already stored exact NAV and apparently complete derived states must
// still prove both active-unit evaluation and Snapshot for each row.
for(const fault of [
 {valuationRequired:false,unitsApplied:false,evaluationState:'NOT_REQUIRED',snapshotState:'NOT_REQUIRED'},
 {evaluationState:'NOT_REQUIRED'},
 {snapshotState:'NOT_REQUIRED'},
 {unitsApplied:false},
 {reconciled:false},
 {navState:'NAV_MISSING'}
]){
 let writes=0;
 const f=fixture();
 await assert.rejects(()=>run({...args(f),apply:true,fetchImpl:async(dest,opts)=>{
  const action=opts.body?.get('action');
  if(action==='collectHanwhaFundNav'){writes++;assert.fail('unverified proof must not write');}
  if(action==='previewFundNavImport'){
   const rows=JSON.parse(opts.body.get('data')).rows;
   return {ok:true,json:async()=>({status:'ok',code:'F00001',
    candidates:[],identical:rows.map(r=>({date:r.date,existingNav:r.nav,uploadedNav:r.nav})),
    updates:[],warnings:[],errors:[],duplicates:[],zeroUnits:[]})};
  }
  if(action==='getFundValuationStatus')return {ok:true,json:async()=>({status:'ok',fundResults:{F00001:{code:'F00001',dates:sourceRows.map(r=>({
   code:'F00001',date:r.date,publicationExpected:true,navState:'EXISTING_CONFIRMED',
   valuationRequired:true,unitsApplied:true,reconciled:true,evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID',...fault
  }))}}})};
  return f.fetchImpl(dest,opts);
 }}),/HANWHA_DERIVED_PENDING/);
 assert.equal(writes,0);
}
console.log('HANWHA_ACTIVE_DERIVED_PROOF_PASS no false success from NOT_REQUIRED, missing units, missing NAV or unreconciled rows');
