import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixture as coreFixture} from './confirmed-c-process734-candidate.test.mjs';
import {previewFixture} from './confirmed-c-process734-early-preview.test.mjs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get Drive(){throw Error('LIVE');},get ScriptApp(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');},
 get SpreadsheetApp(){throw Error('LIVE');},get PropertiesService(){throw Error('LIVE');}});
vm.runInContext(['confirmed-input-manifest','confirmed-c-process734-dispatch-display'].map(load).join('\n'),ctx);
const digest=v=>hash(ctx._confirmedInputCanonical_(v));
const DAY='2026-12-29',PREV='2026-12-28',at=Date.parse(DAY+'T17:00:00+09:00');
export function queueFixture(jobsFn=f=>[f.job('F00001'),f.job('F00002')],base=null){
 const f=base||coreFixture(),jobs=jobsFn(f),req=f.req(),review={scope:'C734_QUEUE_SHADOW_ONLY',epoch:f.cfg.epoch,policySha:req.policySha,
  expiresAt:f.body.expiresAt,jobKeys:jobs.map(f.c.jobKey),previewTargets:{[DAY]:jobs.map(f.c.jobKey)}};
 const body={schema:1,epoch:f.cfg.epoch,reviewSha:digest(review),policySha:review.policySha,revision:1,jobs};
 let state={body,sha:digest(body)},locked=false,nonce=0,casCount=0,collects=0,replays=0,recovers=0,limit=true,ackLoss=false,denyCas=false;
 let collectHook=null,collectMode='EXACT_SOURCE_RECEIPT',recoverMode='NO_DURABLE_RECEIPT',replayFail=false;
 const proof=j=>({key:f.c.jobKey(j),claimId:j.claimId,date:j.date,lane:j.lane,provider:j.provider,
  outcome:'EXACT_SOURCE_RECEIPT',exactDate:j.date,rawReadback:true,rawSha:hash('raw '+j.lane),receiptSha:hash('receipt '+j.lane)});
 const io={scope:'C734_SYNTHETIC_QUEUE_ONLY',hash,now:f.now,lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  read(){assert.ok(locked);return clone(state);},
  compareAndSet(previous,next){assert.ok(locked);casCount++;if(denyCas)return false;if(previous!==state.sha)return false;state=clone(next);
   if(ackLoss){ackLoss=false;throw Error('lost reply');}return true;},
  canStart:()=>limit,nonce:()=>String(++nonce),
  collect(j){assert.equal(locked,false);collects++;if(collectHook)collectHook(j);if(collectMode==='THROW')throw Error('uncertain');
   return {...proof(j),outcome:collectMode};},
  recover(j){assert.equal(locked,false);recovers++;if(recoverMode==='THROW')throw Error('unverified');
   return recoverMode==='EXACT_SOURCE_RECEIPT'?{...proof(j),independentReadback:true}:
    {key:f.c.jobKey(j),claimId:j.claimId,outcome:'NO_DURABLE_RECEIPT',independentReadback:true,noPending:true};},
  replay(j,source){assert.equal(locked,false);replays++;if(replayFail)throw Error('unverified');
   return {key:f.c.jobKey(j),date:j.date,provider:j.provider,receiptSha:j.receiptSha,rawSha:j.rawSha,verified:true,replaySha:hash('replay '+j.lane),source};}};
 const d=ctx._makeConfirmedC734DispatchCandidate_(f.cfg,f.c,io,review);
 return {f,req,review,io,d,run:()=>clone(d.run(req)),counts:()=>({casCount,collects,replays,recovers}),state:()=>clone(state),
  setBudget:x=>limit=x,loseAck:()=>ackLoss=true,denyCas:()=>denyCas=true,hook:x=>collectHook=x,
  collectMode:x=>collectMode=x,recoverMode:x=>recoverMode=x,replayFail:x=>replayFail=x,corrupt:()=>state.body.jobs.pop()};
}
test('local due gate: no remote policy read, admission or provider call for future/closed jobs',()=>{
 const q=queueFixture(f=>[f.job('F00001',60000),{...f.job('F00002'),status:'CLOSED'}]);
 assert.equal(q.run().outcome,'IDLE');assert.equal(q.run().nextDue,at+60000);
 assert.equal(q.f.stats().policyReads,0);assert.equal(q.f.stats().inspectCount,0);assert.equal(q.counts().collects,0);
});
test('bounded two-lane queue converges collection then replay without re-collection or idle admission',()=>{
 const q=queueFixture();const a=q.run(),b=q.run(),c=q.run();
 assert.equal(a.actions.length,2);assert.ok(a.actions.every(x=>x.outcome==='SOURCE_COLLECTED'));
 assert.equal(b.actions.length,2);assert.ok(b.actions.every(x=>x.outcome==='EXACT_REPLAY_VERIFIED'));
 assert.equal(c.outcome,'IDLE');assert.equal(c.nextDue,null);assert.equal(q.counts().collects,2);assert.equal(q.counts().replays,2);
});
test('lost queue claim acknowledgement recovers exact persisted claim before provider call',()=>{
 const q=queueFixture(f=>[f.job('F00001')]);q.loseAck();const a=q.run();
 assert.equal(q.counts().collects,1);assert.equal(a.actions[0].outcome,'SOURCE_COLLECTED');
 const r=queueFixture(f=>[f.job('F00001')]);r.denyCas();assert.throws(r.run,/CHECKPOINT_UNCERTAIN/);assert.equal(r.counts().collects,0);
});
test('in-flight claim fences a competing tick and provider operations run outside queue lock',()=>{
 const q=queueFixture(f=>[f.job('F00001')]);let nested;
 q.hook(()=>{nested=q.run();});
 const a=q.run();assert.equal(nested.outcome,'IDLE');assert.equal(nested.nextDue,at+5*60000);
 assert.equal(a.actions[0].outcome,'SOURCE_COLLECTED');assert.equal(q.counts().collects,1);
});
test('lost provider response resumes via exact durable receipt, never recollects blindly',()=>{
 const q=queueFixture(f=>[f.job('F00001')]);q.collectMode('THROW');const a=q.run();
 assert.equal(a.actions[0].outcome,'COLLECTION_UNCERTAIN');assert.equal(a.nextDue,at+5*60000);
 assert.equal(q.run().outcome,'IDLE');q.f.advance(a.nextDue);q.recoverMode('EXACT_SOURCE_RECEIPT');
 const b=q.run();assert.equal(b.actions[0].outcome,'SOURCE_COLLECTED');assert.equal(q.counts().collects,1);assert.equal(q.counts().recovers,1);
 assert.equal(q.run().actions[0].outcome,'EXACT_REPLAY_VERIFIED');assert.equal(q.counts().collects,1);
});
test('unresolved receipt recovery waits bounded interval and does not starve another lane',()=>{
 const q=queueFixture();q.collectMode('THROW');const a=q.run();assert.equal(a.actions.length,2);assert.equal(q.counts().collects,2);
 q.f.advance(at+5*60000);q.recoverMode('THROW');const b=q.run();assert.equal(b.actions.length,2);assert.ok(b.actions.every(x=>x.outcome==='READBACK_HELD'));
 assert.equal(b.nextDue,at+25*60000);assert.equal(q.run().outcome,'IDLE');assert.equal(q.counts().collects,2);
});
test('proven absent receipt permits bounded retry only after independent pending check',()=>{
 const q=queueFixture(f=>[f.job('F00001')]);q.collectMode('THROW');q.run();q.f.advance(at+5*60000);
 const r=q.run();assert.equal(r.actions[0].outcome,'RETRY');assert.equal(r.nextDue,at+25*60000);
 assert.equal(q.run().outcome,'IDLE');assert.equal(q.counts().collects,1);
 q.f.advance(r.nextDue);q.collectMode('EXACT_SOURCE_RECEIPT');assert.equal(q.run().actions[0].outcome,'SOURCE_COLLECTED');
});
test('403 denial is terminal hold, 429 postpones source collection, independent other lane may progress',()=>{
 const q=queueFixture();q.collectMode('ACCESS_DENIED');q.run();assert.equal(q.run().outcome,'IDLE');assert.equal(q.counts().collects,2);
 const r=queueFixture(f=>[f.job('F00001')]);r.collectMode('RATE_LIMITED');const a=r.run();assert.equal(a.nextDue,at+120*60000);assert.equal(r.run().outcome,'IDLE');
});
test('budget, corrupt queue, revoked approval and expired claim fail closed without provider call',()=>{
 const q=queueFixture();q.setBudget(false);assert.equal(q.run().outcome,'BUDGET_DEFERRED');assert.equal(q.f.stats().policyReads,0);
 const r=queueFixture();r.corrupt();assert.throws(r.run,/QUEUE_STATE/);assert.equal(r.counts().collects,0);
 const s=queueFixture();s.f.body.active=false;assert.equal(s.run().outcome,'ADMISSION_HELD');assert.equal(s.counts().collects,0);
 const z=queueFixture(f=>[{...f.job('F00001'),expiresAt:at+60000}]);z.collectMode('THROW');z.run();z.f.advance(at+60000);
 assert.equal(z.run().outcome,'EXPIRED_CLAIM_HELD');assert.equal(z.counts().recovers,0);assert.equal(z.counts().collects,1);
});
test('replay failure has a cooldown; original collected source is not fetched again',()=>{
 const q=queueFixture(f=>[f.job('F00001')]);q.run();q.replayFail(true);const a=q.run();
 assert.equal(a.actions[0].outcome,'READBACK_HELD');assert.equal(a.nextDue,at+20*60000);assert.equal(q.run().outcome,'IDLE');
 assert.equal(q.counts().collects,1);
});
test('mid-run revoked policy retains in-flight claim and blocks further source work',()=>{
 const q=queueFixture();q.hook(()=>q.f.body.active=false);
 const a=q.run();assert.equal(a.actions[0].outcome,'PROOF_RETAINED_PENDING_ADMISSION');assert.equal(q.counts().collects,1);
 assert.equal(q.state().body.jobs.filter(j=>j.status==='IN_FLIGHT').length,1);
});

const web=readFileSync(new URL('../../src/web/features/settings/operating_display734.js',import.meta.url),'utf8');
const take=(name,next)=>web.slice(web.indexOf('function '+name+'('),web.indexOf(next,web.indexOf('function '+name+'(')));
const badge={textContent:'',style:{},className:''};
const browser=vm.createContext({$el:id=>id==='dateBadge'?badge:null});
vm.runInContext(take('_validateProvisionalClose734_','// Optional authenticated evidence')+
 take('_operatingProvisionalStageLabel734_','function _acceptOperatingDisplay734('),browser);
function displayFixture(){
 const x=previewFixture(),p=x.run(),current={storedDate:PREV,source:p.source,headSha:p.capturedHeadSha};
 const run=()=>clone(ctx._prepareConfirmedC734PreviewDisplay_(x.f.cfg,p,current,hash));
 return {x,p,current,run};
}
test('exact-source preview fits existing UI read-only contract; totals and dates exact; label not stored final',()=>{
 const f=displayFixture(),r=f.run(),d=r.display;
 assert.equal(r.outcome,'DISPLAY_ONLY_CANDIDATE');assert.equal(r.displayWriteAuthorized,false);assert.equal(d.confirmed,false);
 assert.equal(d.financialWrites,0);assert.equal(d.sourceStage,'EXACT_SOURCE_PREVIEW734');assert.equal(d.date,DAY);
 assert.equal(d.value-d.cost,d.pnl);assert.equal(d.positions.reduce((a,x)=>a+x.value,0),d.value);
 assert.equal(browser._validateProvisionalClose734_(d,DAY).sourceStage,'EXACT_SOURCE_PREVIEW734');
 browser._setOperatingSummaryBadge734_({date:PREV},d);assert.match(badge.textContent,/원천 확인 · 일마감 대기/);
 assert.equal(browser._operatingPendingPositions734_(d,{prices:[]}).length,0);
});
test('legacy provisional label retained, same candidate display unchanged, stale/superseded preview not materialized',()=>{
 const f=displayFixture(),a=f.run();f.current.previousPreview=a.display;assert.equal(f.run().outcome,'DISPLAY_COPY_UNCHANGED');
 const old=clone(a.display);delete old.sourceStage;delete old.previewFingerprint;delete old.marketDates;
 assert.equal(browser._validateProvisionalClose734_(old,DAY).confirmed,false);
 browser._setOperatingSummaryBadge734_({date:PREV},old);assert.match(badge.textContent,/잠정 평가/);
 f.current.headSha=hash('different head');assert.equal(f.run().outcome,'PREVIEW_STALE');
 f.current.storedDate=DAY;assert.equal(f.run().outcome,'PREVIEW_SUPERSEDED');
});
test('bad source-stage/date/totals or tampered preview cannot display an exact-source flag',()=>{
 const f=displayFixture(),d=f.run().display;
 for(const bad of [{...d,previewFingerprint:'bad'},{...d,confirmed:true},{...d,fxAsOf:PREV},
   {...d,marketDates:{...d.marketDates,US:'2026-02-30'}},{...d,value:d.value+1}]){
  assert.throws(()=>browser._validateProvisionalClose734_(bad,DAY),/PROVISIONAL/);
 }
 f.p.rows[0][7]++;assert.throws(f.run,/C734_DISPLAY_PROOF/);
});
test('source queue -> exact preview -> existing display proposal -> idle reuse, no duplicate calculation or provider work',()=>{
 const x=previewFixture(),q=queueFixture(f=>[f.job('F00001'),f.job('F00002')],x.f),early=x.make();
 const current={storedDate:PREV,source:x.source,headSha:x.f.live.headSha,policySha:q.req.policySha};
 const run=()=>clone(ctx._runConfirmedC734ShadowCycle_(x.f.cfg,q.req,q.d,early,current,hash,x.f.now));
 const a=run();assert.equal(a.outcome,'PREVIEW_WAITING');assert.equal(x.f.stats().calcCount,0);
 const b=run();assert.equal(b.outcome,'DISPLAY_ONLY_CANDIDATE');assert.equal(b.projection.display.confirmed,false);
 assert.equal(b.displayWriteAuthorized,false);assert.equal(x.f.stats().calcCount,1);
 current.previousPreview=b.projection.display;current.previewHintSha=b.hintSha;current.previewHeadSha=current.headSha;
 const c=run();assert.equal(c.outcome,'MATERIALIZED_PREVIEW_REUSED');assert.equal(c.freshlyVerified,false);
 assert.equal(x.f.stats().calcCount,1);assert.equal(q.counts().collects,2);assert.equal(q.counts().replays,2);
 current.policySha=hash('changed policy');assert.equal(run().outcome,'DISPLAY_INPUT_DRIFT');
});

test('existing verified production receipt adoption skips provider, replay calls and attempt increase',()=>{
 const q=queueFixture(f=>[f.job('F00001')]);let reads=0;
 q.io.reuseExisting=(_job,source)=>{reads++;return {outcome:'EXISTING_REPLAY_VERIFIED',sourceJobSha:hash('original spec'),
  proofSha:hash('existing proof'),receiptSha:hash('old receipt'),rawSha:hash('old raw'),replaySha:hash('old replay'),
  source,observedAt:at-60000,financialWrite:false,publicationAuthorized:false,providerCallAuthorized:false,recheck:()=>true};};
 const a=q.run();assert.equal(a.actions[0].outcome,'EXISTING_REPLAY_ADOPTED');assert.equal(a.actions[0].sourceJobSha,hash('original spec'));
 assert.equal(q.state().body.jobs[0].attempts,0);assert.equal(q.state().body.jobs[0].lastObservedAt,at-60000);
 assert.equal(q.state().body.jobs[0].status,'EXACT_REPLAY_VERIFIED');assert.equal(q.run().outcome,'IDLE');
 assert.equal(q.counts().collects,0);assert.equal(q.counts().replays,0);assert.equal(reads,1);
});
test('old-plan, missing or drifted existing receipt holds without collecting and next tick is bounded',()=>{
 for(const outcome of ['RETAINED_REPLAY_REQUIRED','NO_CURRENT_RECEIPT','EXISTING_NEGATIVE_RECEIPT','EXISTING_REPLAY_VERIFIED']){
  const q=queueFixture(f=>[f.job('F00001')]);
  q.io.reuseExisting=(_job,source)=>({outcome,sourceJobSha:hash('old spec'),proofSha:hash('proof'),
   rawSha:hash('raw'),receiptSha:hash('receipt'),replaySha:hash('replay'), source,observedAt:at-60000,
   financialWrite:false,publicationAuthorized:false,providerCallAuthorized:false,recheck:()=>false});
  const r=q.run();assert.equal(r.actions[0].outcome,'EXISTING_SOURCE_HELD');assert.equal(r.nextDue,at+20*60000);
  assert.equal(q.run().outcome,'IDLE');assert.equal(q.counts().collects,0);assert.equal(q.state().body.jobs[0].attempts,0);
 }
});
