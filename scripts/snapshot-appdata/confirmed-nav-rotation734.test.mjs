import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const hash=s=>createHash('sha256').update(s).digest('hex');
function setup(){
 const c=vm.createContext({});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),c);
 return c;
}
const date='2026-12-28',now=Date.parse(date+'T01:00:00Z');
const bundle={generation:1,calculationVersion:'test',inputs:Object.fromEntries(['ledger','nav','fundUnits','closingPrices','fx','referenceData'].map(k=>[k,{revision:'r',schema:'v1',origin:'test',asOf:date,marketDates:{KRX:date,US:date,FX:date},confirmed:true,contentSha:hash('[]'),data:[]}]))};
const handler='runPortfolioMorningKrxBackfill0845';
function fixture(){
 const c=setup(),receipts=new Map(),calls=[],cursor={},attempts=[],claims=new Map();
 let clock=now,denied=false,limit=2,spent=0,mode='NO_PUBLISHED_ROWS';
 const jobs=[['F00001',21],['F00001',22],['F00001',23],['F00002',24],['F00002',25],['F00002',26]].map(([code,n])=>({handler,kind:'NAV',code,from:'2026-12-'+n,to:'2026-12-'+n,runDate:date,runDayStatus:'OPEN',navObservationThrough:date,calendarEvidenceSha:hash('cal'),closed:[]}));
 const plan={jobs,rollingApproval:true,ownerReviewed:true,receiptSha:hash('plan'),scope:'SOURCE_COLLECTION_ONLY',expiresAt:now+86400000};
 const io={hash,now:()=>clock,readPlan:()=>plan,readPrior:()=>bundle,readReceipt:k=>receipts.get(k),
  saveReceipt(k,r){const receiptSha=hash(JSON.stringify(r));receipts.set(k,{...r,receiptSha});return receiptSha;},
  readNavRotation:()=>({...cursor}),advanceNavRotation:(code,to,_,end)=>{attempts.push([code,to]);cursor[code]=to;cursor.last=code;(cursor.roundEnd??={})[code]=end;},
  claimNavAttempt:(j)=>{if((claims.get(j.code)?.until??0)>clock)return null;const token=hash(j.code+clock);claims.set(j.code,{token,until:clock+420000});return token;},
  releaseNavAttempt:(code,token)=>{if(claims.get(code)?.token===token)claims.delete(code)},
  readNavAccessDenials:code=>denied&&code==='F00001'?{PRIMARY:hash('deny')}:{},
  mayStartProvider:()=>spent<limit,collectClose:()=>assert.fail(),
  collectNav(j){spent++;calls.push([j.code,j.from]);return {outcome:mode};}};
 const run=(minutes=30)=>{spent=0;const r=c._runIndependentScheduledSource734_({handler,today:date},{...io});assert.ok(r.jobs.length<=2&&spent<=2);clock+=minutes*60000;return r;};
 return {run,calls,receipts,plan,io,attempts,cursor,deny:()=>denied=true,one:()=>limit=1,setMode:m=>mode=m};
}
for(const denied of [true,false])test('six clocks rotate across eligible funds and dates, denied='+denied,()=>{
 const f=fixture();if(denied)f.deny();
 for(let i=0;i<6;i++)f.run();
 const second=f.calls.filter(x=>x[0]==='F00002');
 console.log('six clocks',denied,second.length,new Set(second.map(x=>x[1])).size);
 assert.equal(new Set(second.map(x=>x[1])).size,3);
 assert.equal(new Set(f.calls.map(x=>x[1])).size,denied?3:6);
});
test('a one-provider budget resumes with the other fund and covers all six dates',()=>{
 const f=fixture();f.one();for(let i=0;i<6;i++)f.run();
 assert.equal(new Set(f.calls.map(x=>x[1])).size,6);
});
test('unpublished date cooldown leaves room for other dates, then expires',()=>{
 const f=fixture();f.plan.jobs.splice(3);f.run(1);f.run(19);
 assert.equal(f.calls.length,3);assert.equal(new Set(f.calls.map(x=>x[1])).size,3);
 f.run();assert.ok(f.calls.length>3);
});
test('interrupted provider resumes on another fund, with no false receipt',()=>{
 const f=fixture(),real=f.io.collectNav;
 f.io.collectNav=()=>{throw Error('timeout');};
 assert.throws(()=>f.run(),/timeout/);assert.equal(f.receipts.size,0);
 f.io.collectNav=real;f.run();assert.equal(f.calls[0][0],'F00002');
});
test('no time left does not consume the rotation',()=>{
 const f=fixture();f.io.mayStartProvider=()=>false;
 assert.equal(f.run().outcome,'SCHEDULED_BUDGET_DEFERRED');assert.equal(f.attempts.length,0);
});
for(const status of [401,403,429,503])test('retry policy for '+status,()=>{
 const f=fixture();f.plan.jobs.splice(1);let count=0;
 f.io.collectNav=()=>{count++;return {outcome:'PROVIDER_UNAVAILABLE',httpStatus:status};};
 f.run(59);f.run(1);assert.equal(count,1);
 f.run(60);assert.equal(count,status===503?2:1);
 if(status===401||status===403)f.plan.receiptSha=hash('successor');
 f.run();assert.equal(count,status===429?2:status===503?3:1);
});
test('verified replay never fetches again or consumes the selection limit',()=>{
 const f=fixture();f.setMode('SOURCE_ONLY');f.io.hasVerifiedReplay=()=>true;
 for(let i=0;i<6;i++)f.run();
 assert.equal(f.calls.length,6);assert.equal(new Set(f.calls.map(x=>x[1])).size,6);
});
test('hourly recovery stays on exact approved date even with only one opportunity per clock',()=>{
 const f=fixture(),c=setup(),target='2026-12-21';
 f.plan.jobs=[f.plan.jobs[0],{...f.plan.jobs[0],code:'F00002'},f.plan.jobs[2]].map(j=>({...j,navRetryOnHourly:true}));
 for(let i=0;i<2;i++){
  let used=false;
  c._runIndependentScheduledSource734_({handler:'runPendingTradeSnapshotRebuild',retryTargetDate:target,today:date},
   {...f.io,mayStartProvider:()=>!used,collectNav:j=>{used=true;return f.io.collectNav(j);}});
 }
 assert.deepEqual(f.calls,[['F00001',target],['F00002',target]]);
});
test('GAS adapter persists only bounded scheduling hints and rejects concurrent rotation or plan change',()=>{
 const c=setup(),prefix='confirmed_install_fixture_',planSha=hash('approved'),props=new Map([[prefix+'market_source_plan_ref',JSON.stringify({sha:planSha})]]);
 let locked=false,writes=0;
 const env={now:()=>now,hash,get:k=>props.get(k)??null,withUserLock(fn){locked=true;try{return fn();}finally{locked=false;}},
 set(k,v){assert.ok(locked);assert.equal(k,prefix+'nav_rotation734');props.set(k,v);writes++;}};
 c.Utilities={formatDate:()=>date};c._ownerControlRecordGasEnv1680_=()=>env;c._confirmedInstalledPorts_=()=>({cfg:{epoch:'fixture'},operatingIo:{},ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})}});
 c._confirmExistingSnapshotTrigger_=()=>{};c._makeConfirmedInputAuthority_=()=>({});c._confirmedInputGasPort_=()=>({});
 c._runIndependentScheduledSource734_=(_,io)=>io;
 const open=()=>c._ownerRunScheduledMarketSourceGas734_(handler,{});
 const a=open(),b=open();a.readNavRotation();b.readNavRotation();
 a.advanceNavRotation('F00001',date,planSha);
 assert.throws(()=>b.advanceNavRotation('F00002',date,planSha),/DRIFT/);
 const d=open();assert.equal(d.readNavRotation().F00001,date);
 props.delete(prefix+'market_source_plan_ref');assert.throws(()=>d.advanceNavRotation('F00002',date,planSha),/DRIFT/);
 assert.equal(writes,1);
});
test('same source plan replacement cannot reuse a date outside the new window',()=>{
 const f=fixture();f.run();
 f.plan.jobs=f.plan.jobs.filter(j=>j.to.endsWith('23')||j.to.endsWith('26'));
 f.plan.receiptSha=hash('replacement');f.run();
 assert.deepEqual(f.calls.slice(2),[['F00001','2026-12-23'],['F00002','2026-12-26']]);
});
test('a late provider failure keeps the earlier RAW receipt and does not publish a partial batch',()=>{
 const f=fixture();f.setMode('SOURCE_ONLY');const real=f.io.collectNav;
 f.io.collectNav=j=>{if(j.code==='F00002')throw Error('interrupted');return real(j);};
 const partial=f.run();assert.equal(partial.outcome,'SOURCE_COLLECTION_PARTIAL_UNVERIFIED');
 assert.equal(partial.jobs.length,1);assert.equal(f.receipts.size,1);assert.equal(partial.confirmed,false);
 f.io.collectNav=real;f.io.hasVerifiedReplay=()=>true;
 for(let i=0;i<3;i++)f.run();
 assert.equal(f.calls.length,6);assert.equal(new Set(f.calls.map(x=>x[1])).size,6);
});

test('continuously appended dates cannot postpone an older unfinished cohort forever',()=>{
 const f=fixture();
 f.plan.jobs=f.plan.jobs.filter(j=>j.to.endsWith('21')||j.to.endsWith('24'));
 // Start with 21 and 24, then append one later approved date per fund before each clock.
 f.run();
 for(let i=1;i<=3;i++){
  for(const [code,day] of [['F00001',21+i],['F00002',24+i]]){
   const to='2026-12-'+day;
   f.plan.jobs.push({...f.plan.jobs.find(j=>j.code===code),from:to,to});
  }
  f.run();
 }
 assert.ok(f.calls.filter(([code,d])=>code==='F00001'&&d==='2026-12-21').length>=2);
 assert.ok(f.calls.filter(([code,d])=>code==='F00002'&&d==='2026-12-24').length>=2);
});
test('overlapping regular and hourly NAV runs do not call the same fund concurrently',()=>{
 const f=fixture(),c=setup(),target='2026-12-21';
 f.plan.jobs=[{...f.plan.jobs[0],navRetryOnHourly:true}];
 let inside=false,held=null;const real=f.io.collectNav;
 f.io.collectNav=j=>{
  if(!inside){inside=true;held=c._runIndependentScheduledSource734_({handler:'runPendingTradeSnapshotRebuild',retryTargetDate:target,today:date},f.io);}
  return real(j);
 };
 f.run();
 assert.equal(f.calls.length,1,'overlapping clocks issued duplicate NAV requests');
 assert.equal(held.outcome,'SCHEDULED_BUDGET_DEFERRED');
});
test('actual adapter shares one bounded fund claim across clock lanes, recovers after interruption and guards receipt drift',()=>{
 const c=setup(),prefix='confirmed_install_fixture_',planSha=hash('approved'),jobSha=hash('job'),receiptSha=hash('receipt');
 const props=new Map([[prefix+'market_source_plan_ref',JSON.stringify({sha:planSha})]]);
 let clock=now,locked=false,writes=0;
 const env={now:()=>clock,hash,get:k=>props.get(k)??null,withUserLock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  set(k,v){assert.ok(locked);assert.match(k,/nav_attempt734_F0000[12]$/);props.set(k,v);writes++;}};
 c.Utilities={formatDate:()=>date};c._ownerControlRecordGasEnv1680_=()=>env;c._confirmedInstalledPorts_=()=>({cfg:{epoch:'fixture'},operatingIo:{},ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})}});
 c._confirmExistingSnapshotTrigger_=()=>{};c._makeConfirmedInputAuthority_=()=>({});c._confirmedInputGasPort_=()=>({});
 c._runIndependentScheduledSource734_=(_,io)=>io;
 const a=c._ownerRunScheduledMarketSourceGas734_(handler,{}),b=c._ownerRunScheduledMarketSourceGas734_('runPendingTradeSnapshotRebuild',{},undefined,null,'2026-12-21');
 const spec={kind:'NAV',code:'F00001',from:'2026-12-21',to:'2026-12-21'};
 const first=a.claimNavAttempt(spec,jobSha,planSha,null);
 assert.equal(typeof first,'string');assert.equal(b.claimNavAttempt({...spec,to:'2026-12-22'},hash('other'),planSha,null),null);
 const other=b.claimNavAttempt({...spec,code:'F00002'},hash('other fund'),planSha,null);assert.equal(typeof other,'string');
 b.releaseNavAttempt('F00002',other);assert.equal(writes,3);
 clock+=419999;assert.equal(b.claimNavAttempt(spec,jobSha,planSha,null),null);
 clock+=2;const second=b.claimNavAttempt(spec,jobSha,planSha,null);assert.notEqual(second,first);
 a.releaseNavAttempt('F00001',first);assert.equal(JSON.parse(props.get(prefix+'nav_attempt734_F00001')).token,second);
 b.releaseNavAttempt('F00001',second);assert.equal(writes,5);
 props.set(prefix+'market_source_'+jobSha,JSON.stringify({sha:receiptSha}));
 assert.equal(a.claimNavAttempt(spec,jobSha,planSha,null),null);assert.equal(writes,5);
 assert.ok(a.claimNavAttempt(spec,jobSha,planSha,receiptSha));assert.equal(writes,6);
});
test('a later successful claim rereads another clock’s newly pinned access denial before provider access',()=>{
 const c=setup(),prefix='confirmed_install_fixture_',planSha=hash('approved'),jobSha=hash('job');
 const props=new Map([[prefix+'market_source_plan_ref',JSON.stringify({sha:planSha})]]);
 let denied=false,reads=0;
 const env={now:()=>now,hash,get:k=>props.get(k)??null,set:(k,v)=>props.set(k,v),withUserLock:f=>f()};
 c.Utilities={formatDate:()=>date};c._ownerControlRecordGasEnv1680_=()=>env;c._confirmedInstalledPorts_=()=>({cfg:{epoch:'fixture'},operatingIo:{},ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})}});
 c._confirmExistingSnapshotTrigger_=()=>{};c._makeConfirmedInputAuthority_=()=>({});c._confirmedInputGasPort_=()=>({});
 c._runIndependentScheduledSource734_=(_,io)=>io;
 c._ownerReadScheduledNavDenials734_=()=>{reads++;return denied?{PRIMARY:hash('new-denial')}:{}};
 const io=c._ownerRunScheduledMarketSourceGas734_(handler,{}),plan={receiptSha:planSha},spec={kind:'NAV',code:'F00001',from:'2026-12-21',to:'2026-12-21'};
 assert.equal(io.readNavAccessDenials(spec.code,plan).PRIMARY,undefined);
 denied=true;assert.ok(io.claimNavAttempt(spec,jobSha,planSha,null));
 assert.equal(io.readNavAccessDenials(spec.code,plan).PRIMARY,hash('new-denial'));assert.equal(reads,2);
});

test('C normal source collects only exact date/fund from signed plan and retains denial/cooldown',()=>{
 const f=fixture(),c=setup(),target='2026-12-24';
 const req={handler,today:date,c15ExactSource:{kind:'NAV',date:target,codes:['F00002']}};
 const run=(r=req)=>c._runIndependentScheduledSource734_(r,{...f.io,mayStartProvider:()=>true});
 assert.equal(run().outcome,'SOURCE_COLLECTION_CHECKED');
 assert.deepEqual(f.calls,[['F00002',target]]);
 assert.equal(f.attempts.length,0);
 run();assert.equal(f.calls.length,1); // no re-fetch during unpublished cooldown
 const missed=run({...req,c15ExactSource:{kind:'NAV',date:target,codes:['F00001','F00002']}});
 assert.equal(missed.outcome,'C15_EXACT_SOURCE_WAIT');assert.equal(f.calls.length,1);
 assert.throws(()=>run({...req,c15ExactSource:{kind:'NAV',date:target,codes:['F00002','F00002']}}),/C15_EXACT_SOURCE/);
 assert.equal(f.calls.length,1);
 const d=fixture();d.deny();
 const out=c._runIndependentScheduledSource734_({handler,today:date,c15ExactSource:{kind:'NAV',date:'2026-12-21',codes:['F00001']}},d.io);
 assert.equal(out.jobs[0].outcome,'PROVIDER_UNAVAILABLE');assert.equal(d.calls.length,0);
});
