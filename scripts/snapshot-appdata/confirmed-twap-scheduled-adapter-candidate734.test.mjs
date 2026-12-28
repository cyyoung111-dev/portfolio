import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('FORBIDDEN_SHEET');},
 get UrlFetchApp(){throw Error('FORBIDDEN_NETWORK');},get PropertiesService(){throw Error('FORBIDDEN_PROPERTIES');},
 get ScriptApp(){throw Error('FORBIDDEN_TRIGGER');}});
for(const name of ['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734',
 'confirmed-twap-readiness-candidate734','confirmed-twap-scheduled-adapter-candidate734'])
 vm.runInContext(readFileSync(new URL('./'+name+'.gs.txt',import.meta.url),'utf8'),ctx);
const hash=x=>createHash('sha256').update(x).digest('hex'),plain=x=>JSON.parse(JSON.stringify(x));
const canon=ctx._confirmedInputCanonical_,H=s=>hash(canon(s)),at=s=>Date.parse(s+'+09:00');
const D='2027-01-04',D2='2027-01-05',from=at(D+'T09:00:00'),end=at('2027-01-06T23:00:00');
const open=(d,f)=>({effectiveDate:d,status:'OPEN',dayEvidenceSha:hash(d),fixingDate:f,
 fixingTime:'16:00',fixingEvidenceSha:hash(f),observeFrom:at(d+'T09:00:00'),observeThrough:end});
const policy={scope:'TWAP_READINESS_CANDIDATE_734',provider:'KMB_TWAP_2027',method:'TWAP',currency:'USD/KRW',
 sourceId:'FIXTURE_ONLY',sourceContractSha:hash('contract'),calendarSha:hash('calendar'),start:D,end:D2,
 expiresAt:end+3600000,days:[open(D,'2026-12-31'),open(D2,D)]};
const policySha=H(policy),body=x=>({revision:x.revision,checkpoints:x.checkpoints});
const row=d=>({sourceId:'FIXTURE_ONLY',effectiveDate:d,fixingDate:policy.days.find(x=>x.effectiveDate===d).fixingDate,
 fixingTime:'16:00',method:'TWAP',currency:'USD/KRW',publicationDate:d,rate:1401});
function fixture(){
 let now=from,lock=false,state={revision:0,checkpoints:[]},version=hash('empty'),casNo=0;
 const raw=new Map(),absence=new Set(),counts={observe:0,cas:0,raw:0,inspect:0};
 const a={ownerVerified:true,routeActive:true,legacyExcluded:true,eventVerified:true,rawOnly:true,pending:false,uniquePolicy:true,
  ownerScopeSha:hash('owner'),policySha,sourceContractSha:policy.sourceContractSha,planSha:hash('plan'),controlSha:hash('control'),
  scheduleSha:hash('schedule'),sourceSha:hash('source'),headSha:hash('head'),validUntil:end+3600000};
 const opt={budget:true,casUnknownAt:0,casConflictAt:0,rawUnknown:false,rawWrongVersion:false,rawMissing:false,
  wrongProof:false,absenceEarly:false,activeAttempt:false,corruptInventory:false,rawCorrupt:false,hook:null,storeHook:null,admitHook:null,response:null};
 const io={now:()=>now,hash,hashBytes:hash,decode:b=>JSON.parse(Buffer.from(b).toString('utf8')),
  withFence(fn){assert.equal(lock,false);lock=true;try{return fn();}finally{lock=false;}},
  readAdmission(q){assert.ok(lock);assert.equal(q.scope.policySha,policySha);if(opt.admitHook)opt.admitHook();return {...a,exactTarget:q.expectedDate};},
  readInventory(){assert.ok(lock);return {...plain(state),version,digest:opt.corruptInventory?hash('wrong'):H(body(state))};},
  casInventory(scope,expected,next){assert.ok(lock);assert.equal(scope.policySha,policySha);counts.cas++;casNo++;
   assert.deepEqual(plain(expected),{version,revision:state.revision,digest:H(body(state))});
   if(opt.casConflictAt===casNo)return {status:'CONFLICT'};
   state=plain(next);version=H({seq:casNo,state});
   return opt.casUnknownAt===casNo?{status:'UNKNOWN'}:{status:'COMMITTED',version};
  },
  putRaw(t,value){assert.ok(lock);counts.raw++;assert.ok(!raw.has(t.id),'immutable duplicate');
   raw.set(t.id,{bytes:Buffer.from(value.bytes),receipt:plain(value.receipt),version:hash('raw-'+t.id)});
   if(opt.storeHook)opt.storeHook();
   return {status:opt.rawUnknown?'UNKNOWN':'STORED'};},
  inspectAttempt(t){assert.ok(lock);counts.inspect++;
   const x=raw.get(t.id);
   const cp=state.checkpoints.find(q=>q.attempt.id===t.id);
   const meta={attemptId:t.id,policySha,effectiveDate:cp.effectiveDate,startedAt:t.startedAt,
    status:x&&!opt.rawMissing?'RAW_VERIFIED':absence.has(t.id)?'ABSENCE_VERIFIED':'UNKNOWN',
    version:x&&!opt.rawMissing?(opt.rawWrongVersion?hash('different-version'):x.version):hash('absence-'+t.id),inspectedAt:now};
   if(meta.status==='RAW_VERIFIED'){
    Object.assign(meta,{rawSha:x.receipt.rawSha,observedAt:x.receipt.observedAt});
    return {...meta,proofSha:opt.wrongProof?hash('bad'):H(meta),readbackVerified:true,
     bytes:opt.rawCorrupt?Buffer.from('corrupt'):x.bytes};
   }
   if(meta.status==='ABSENCE_VERIFIED'){
    Object.assign(meta,{notInFlight:!opt.activeAttempt,checkedThrough:opt.absenceEarly?t.startedAt:now});
    return {...meta,proofSha:H(meta),readbackVerified:true};
   }
   return null;
  },
  observe(q){assert.equal(lock,false);counts.observe++;assert.equal(q.fixingTime,'16:00');assert.equal(q.policySha,policySha);
   if(opt.hook)opt.hook(q);
   if(opt.response instanceof Error)throw opt.response;
   return opt.response||{status:'RAW',httpStatus:200,bytes:Buffer.from(JSON.stringify([row(q.effectiveDate)]))};
  },mayStart:()=>opt.budget};
 const run=(opts={})=>plain(ctx._runTwappedScheduledAdapterCandidate734_({scope:'OFFLINE_TWAP_SCHEDULED_ADAPTER_CANDIDATE_734',
  handler:'runPortfolioMorningKrxBackfill0845',event:{fixture:true},policy,...opts},io));
 return {run,opt,a,counts,raw,absence,now:t=>{now=t;},snapshot:()=>plain(state),version:()=>version};
}
const hour=3600000;
test('real production contract remains held, candidate requires explicit scope',()=>{
 assert.equal(ctx._kmbSourceContract734_('KMB_TWAP_2027'),null);
 assert.equal(fixture().run({scope:'PRODUCTION'}).outcome,'CANDIDATE_SCOPE_REQUIRED');
});
test('regular route end-to-end: claim, immutable RAW, independent readback, pointer, no duplicate',()=>{
 const f=fixture(),r=f.run();assert.equal(r.outcome,'RAW_STORED_VERIFIED');assert.equal(r.publicationAuthorized,false);
 assert.equal(r.productionEnabled,false);assert.equal(f.counts.observe,1);assert.equal(f.counts.cas,2);assert.equal(f.counts.raw,1);
 const cp=f.snapshot().checkpoints[0];assert.equal(cp.state,'RETAINED');assert.equal(cp.receipt.effectiveDate,D);
 assert.equal(f.run({inspectOnly:true}).verified,1);assert.equal(f.run().outcome,'WAIT_FOR_REVIEWED_WINDOW');
 assert.equal(f.counts.observe,1);assert.equal(f.counts.raw,1);
});
test('inspection and closed routes are side effect free',()=>{
 const f=fixture();assert.equal(f.run({inspectOnly:true}).verified,0);assert.equal(f.run({handler:'unknown'}).outcome,'ROUTE_NOT_ADMITTED');
 assert.equal(f.run({handler:'runPendingTradeSnapshotRebuild'}).outcome,'EXACT_TARGET_REQUIRED');
 assert.equal(f.counts.observe+f.counts.cas+f.counts.raw,0);
});
test('hourly route has exact target binding, no unrelated provider call',()=>{
 const f=fixture();assert.equal(f.run({handler:'runPendingTradeSnapshotRebuild',expectedDate:D2}).outcome,'ROUTE_TARGET_MISMATCH');
 assert.equal(f.counts.observe,0);assert.equal(f.run({handler:'runPendingTradeSnapshotRebuild',expectedDate:D}).outcome,'RAW_STORED_VERIFIED');
});
test('overlapping regular/hourly requests share exact durable attempt, no duplicate source call',()=>{
 const f=fixture();let nested;
 f.opt.hook=()=>{f.opt.hook=null;nested=f.run({handler:'runPendingTradeSnapshotRebuild',expectedDate:D});};
 assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');assert.equal(nested.outcome,'SOURCE_REVIEW_REQUIRED');
 assert.equal(f.counts.observe,1);assert.equal(f.counts.raw,1);
});
test('time budget and owner, event, policy, pending gates prevent any write or query',()=>{
 for(const [k,v] of [['ownerVerified',false],['eventVerified',false],['routeActive',false],['legacyExcluded',false],
  ['pending',true],['rawOnly',false],['uniquePolicy',false],['policySha',hash('wrong')],['validUntil',from]]){
  const f=fixture();f.a[k]=v;assert.equal(f.run().outcome,'PRECHECK_OR_START_HELD',k);assert.equal(f.counts.cas+f.counts.observe,0);
 }
 const f=fixture();f.opt.budget=false;assert.equal(f.run().outcome,'TIME_BUDGET_DEFERRED');assert.equal(f.counts.cas,0);
});
test('start CAS conflict and uncertain applied start never send a provider call',()=>{
 let f=fixture();f.opt.casConflictAt=1;assert.equal(f.run().outcome,'START_WRITE_UNCERTAIN');assert.equal(f.counts.observe,0);
 f=fixture();f.opt.casUnknownAt=1;assert.equal(f.run().outcome,'START_WRITE_UNCERTAIN');assert.equal(f.counts.observe,0);
 assert.equal(f.snapshot().checkpoints[0].state,'STARTED');assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');
 assert.equal(f.counts.observe,0);
});
test('provider exception leaves STARTED; terminal absence proof and lease required for retry',()=>{
 const f=fixture();f.opt.response=new Error('transport lost');assert.equal(f.run().outcome,'PROVIDER_RESPONSE_UNCERTAIN');
 const cp=f.snapshot().checkpoints[0];f.absence.add(cp.attempt.id);f.now(from+120000);
 assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');
 f.now(from+420000);f.opt.activeAttempt=true;assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');
 f.opt.activeAttempt=false;f.opt.absenceEarly=true;assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');
 f.opt.absenceEarly=false;assert.equal(f.run().outcome,'VERIFIED_ABSENCE_RETRY');
 assert.equal(f.snapshot().checkpoints[0].state,'RETRY');assert.equal(f.counts.observe,1);
 f.opt.response=null;f.now(from+420000+hour);assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');assert.equal(f.counts.observe,2);
});
test('unknown old attempt cannot monopolize other due effective dates',()=>{
 const f=fixture();f.opt.response={status:'UNKNOWN'};assert.equal(f.run().outcome,'PROVIDER_RESPONSE_UNCERTAIN');
 f.now(at(D2+'T09:00:00'));f.opt.response=null;
 assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');assert.equal(f.snapshot().checkpoints[1].effectiveDate,D2);
 assert.equal(f.run({inspectOnly:true}).verified,1);assert.equal(f.counts.observe,2);
});
test('lost raw write response: next run restores exact attempt bytes without another provider request',()=>{
 const f=fixture();f.opt.rawUnknown=true;assert.equal(f.run().outcome,'RAW_WRITE_UNCERTAIN');assert.equal(f.snapshot().checkpoints[0].state,'STARTED');
 f.opt.rawUnknown=false;assert.equal(f.run().outcome,'RAW_RESUMED_VERIFIED');assert.equal(f.counts.observe,1);assert.equal(f.counts.raw,1);
 assert.equal(f.run({inspectOnly:true}).verified,1);
});
test('lost final pointer response: committed readback is recovered without another provider request',()=>{
 const f=fixture();f.opt.casUnknownAt=2;assert.equal(f.run().outcome,'CHECKPOINT_WRITE_UNCERTAIN');
 assert.equal(f.run({inspectOnly:true}).verified,1);assert.equal(f.counts.observe,1);assert.equal(f.counts.raw,1);
});
test('final pointer conflict leaves retained bytes recoverable after restart',()=>{
 const f=fixture();f.opt.casConflictAt=2;assert.equal(f.run().outcome,'CHECKPOINT_WRITE_UNCERTAIN');
 assert.equal(f.snapshot().checkpoints[0].state,'STARTED');assert.equal(f.run().outcome,'RAW_RESUMED_VERIFIED');
 assert.equal(f.counts.observe,1);
});
test('raw missing/invalid proof cannot become durable success; corrupt retained bytes never count as verified',()=>{
 const f=fixture();f.opt.wrongProof=true;assert.equal(f.run().outcome,'RAW_READBACK_UNVERIFIED');assert.equal(f.run({inspectOnly:true}).verified,0);
 f.opt.wrongProof=false;assert.equal(f.run().outcome,'RAW_RESUMED_VERIFIED');
 f.opt.rawCorrupt=true;let r=f.run({inspectOnly:true});assert.equal(r.verified,0);assert.deepEqual(r.invalid,[D]);
 f.opt.rawCorrupt=false;f.opt.rawWrongVersion=true;r=f.run({inspectOnly:true});assert.equal(r.verified,0);assert.deepEqual(r.invalid,[D]);
 f.opt.rawWrongVersion=false;f.opt.rawMissing=true;assert.equal(f.run({inspectOnly:true}).verified,0);
});
test('post-fetch financial source/head or admission drift stops pointer and RAW advancement',()=>{
 for(const k of ['sourceSha','headSha','scheduleSha','planSha']){
  const f=fixture();f.opt.hook=()=>{f.a[k]=hash('changed-'+k);};
  assert.ok(['POST_OBSERVATION_DRIFT','POST_OBSERVATION_UNCERTAIN'].includes(f.run().outcome),k);
  assert.equal(f.snapshot().checkpoints[0].state,'STARTED');assert.equal(f.counts.raw,0);assert.equal(f.counts.cas,1);
 }
});
test('normal fresh control lease renewal preserves exact raw-only continuation',()=>{
 const f=fixture();f.opt.hook=()=>{f.a.controlSha=hash('new-control');};
 assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');assert.equal(f.counts.observe,1);
});
test('401/403 cannot be disguised as RAW or retried; 429 has two-hour delay',()=>{
 for(const httpStatus of [401,403]){
  const f=fixture();f.opt.response={status:'RAW',httpStatus,bytes:Buffer.from(JSON.stringify([row(D)]))};
  assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');assert.equal(f.counts.raw,0);
  f.now(from+2*hour);assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');assert.equal(f.counts.observe,1);
 }
 const f=fixture();f.opt.response={status:'TEMPORARY',httpStatus:429};assert.equal(f.run().outcome,'RETRY_SCHEDULED');
 assert.equal(f.snapshot().checkpoints[0].retryAt,from+2*hour);f.now(from+hour);assert.equal(f.run().outcome,'WAIT_FOR_REVIEWED_WINDOW');
});
test('unexpected HTTP status or malformed raw is held, not published or retried',()=>{
 for(const response of [{status:'RAW',httpStatus:500,bytes:Buffer.from(JSON.stringify([row(D)]))},
  {status:'RAW',httpStatus:200,bytes:Buffer.from(JSON.stringify([{...row(D),method:'MAR'}]))}]){
  const f=fixture();f.opt.response=response;assert.equal(f.run().outcome,'SOURCE_REVIEW_REQUIRED');assert.equal(f.counts.raw,0);
 }
});
test('late observation past seven-minute bound cannot advance raw marker',()=>{
 const f=fixture();f.opt.hook=()=>f.now(from+420000);
 assert.equal(f.run().outcome,'ATTEMPT_DEADLINE_HELD');assert.equal(f.counts.raw,0);
});
test('inventory digest corruption fails closed without writes',()=>{
 const f=fixture();f.opt.corruptInventory=true;assert.equal(f.run().outcome,'PRECHECK_OR_START_HELD');
 assert.equal(f.counts.observe+f.counts.raw+f.counts.cas,0);
});
test('two-day regular + hourly simulation produces two unique verified receipts and zero publication',()=>{
 const f=fixture();assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');f.now(at(D2+'T09:00:00'));
 assert.equal(f.run({handler:'runPendingTradeSnapshotRebuild',expectedDate:D2}).outcome,'RAW_STORED_VERIFIED');
 const summary=f.run({inspectOnly:true});assert.equal(summary.verified,2);assert.equal(summary.unverified,0);
 assert.equal(summary.productionEnabled,false);assert.equal(summary.publicationAuthorized,false);
 assert.equal(f.counts.observe,2);assert.equal(f.counts.raw,2);
});

test('late admission drift between precheck and start CAS cannot start provider',()=>{
 const f=fixture();let calls=0;f.opt.admitHook=()=>{if(++calls===2)f.a.headSha=hash('late head');};
 assert.equal(f.run().outcome,'START_WRITE_UNCERTAIN');assert.equal(f.counts.observe+f.counts.cas,0);
});
test('raw stored then owner/source changes before final CAS: preserve evidence, never advance pointer prematurely',()=>{
 const f=fixture();f.opt.storeHook=()=>{f.a.sourceSha=hash('changed during raw save');};
 assert.equal(f.run().outcome,'CHECKPOINT_WRITE_UNCERTAIN');assert.equal(f.counts.raw,1);
 assert.equal(f.snapshot().checkpoints[0].state,'STARTED');
 f.opt.storeHook=null;assert.equal(f.run().outcome,'RAW_RESUMED_VERIFIED');assert.equal(f.counts.observe,1);
});
test('putRaw exception after durable storage can be reconciled without second store or provider request',()=>{
 const f=fixture();f.opt.storeHook=()=>{throw Error('lost raw write response');};
 assert.equal(f.run().outcome,'POST_OBSERVATION_UNCERTAIN');assert.equal(f.snapshot().checkpoints[0].state,'STARTED');
 f.opt.storeHook=null;assert.equal(f.run().outcome,'RAW_RESUMED_VERIFIED');assert.equal(f.counts.observe,1);assert.equal(f.counts.raw,1);
});
test('replay budget exhausted: inspect does not read raw bytes or assert prior receipt is currently verified',()=>{
 const f=fixture();assert.equal(f.run().outcome,'RAW_STORED_VERIFIED');
 const reads=f.counts.inspect;f.opt.budget=false;
 const r=f.run({inspectOnly:true});assert.equal(r.verified,0);assert.deepEqual(r.deferred,[D]);
 assert.equal(f.counts.inspect,reads);assert.equal(r.outcome,'RAW_REPLAY_DEFERRED');assert.equal(f.counts.observe,1);
});
