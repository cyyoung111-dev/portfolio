import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {test} from 'node:test';
import {composeDeadlineReview} from './prepare-worker-deadline-review.mjs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
const {candidate:baseline}=prepareCloseQueueRelease();
const candidate=composeDeadlineReview(baseline);
const day='2026-02-02',start=1796736000000;
const row=(code='102970',source='KRX')=>[day,code,'ETF',1,100,100,120,120,20,20,source];
function fixture({pre=0,build=0,deferred=false,fail=false,live=false,priceSource='KRX',calendar='OPEN',
 expected=[row('102970',priceSource)],stored,reflectWrite=false,duplicateKeys=[],sourceDataErrors=[],conflictKeys=[]}={}){
 let now=start;
 const changes=[], phases=[];
 class Clock extends Date{static now(){return now;}}
 const ss={getId:()=>live?'production-id':'!WORKER_DEADLINE_FIXTURE!',getSheetByName:()=>({getLastRow:()=>2})};
 const c=vm.createContext({Date:Clock,Logger:{log:()=>{}},
   SpreadsheetApp:{getActiveSpreadsheet:()=>ss},
   LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},
   PropertiesService:{getScriptProperties:()=>({setProperty:()=>changes.push('cursor')})}});
 new vm.Script(candidate).runInContext(c);
 const shape={status:'VALID',expectedRowCount:expected.length,storedRowCount:stored?.length ?? expected.length,expectedRows:expected,
  storedRows:stored,duplicateKeys,sourceDataErrors,conflictKeys};
 Object.assign(c,{_issue507GateInside_:true,getss:()=>ss,
  _normalizeDate:value=>value,_cleanCode:value=>String(value||'').trim().toUpperCase(),
  _markTradeSnapshotWorkerResult_:x=>{phases.push(x.phase??x.status);return x;},
  _tradeLedgerWriteUnverified_:()=>false,_detectExternalTradeLedgerChanges_:()=>({state:'UNCHANGED'}),
  _readPendingTradeSnapshotRebuild:()=>deferred?null:{from:day},
  _readTradeSnapshotDeferredState_:()=>({dates:deferred?[day]:[],cursor:''}),
  _latestConfirmedSnapshotDate:()=>day,_krxCalendarStatus_:()=>calendar,
  _collectTradeSnapshotWorkerDates_:()=>({complete:true,dates:{[day]:true}}),
  _diagnoseTradeSnapshotWorkerDate_:()=>{changes.push('diagnose');now+=pre;return shape;},
  _rebuildDailySnapshotsLocked:()=>{changes.push('writer');now+=build;
    if (reflectWrite && !fail) {shape.storedRows=structuredClone(shape.expectedRows);shape.storedRowCount=shape.expectedRowCount;}
    return {errors:fail?[1]:[]};},
  _clearTradeSnapshotDeferredDate_:()=>changes.push('clearDeferred'),_deferTradeSnapshotDate_:()=>changes.push('addDeferred'),
  _writeTradeSnapshotDeferredState_:()=>changes.push('deferredCursor'),
  _clearPendingTradeSnapshotRebuild:()=>changes.push('clearQueue'),
  _recordPortfolioSyncSnapshotCompletion_:()=>changes.push('completion'),
  _dateOffset:()=> '2026-02-03'});
 return {run:()=>c.runPendingTradeSnapshotRebuild(),check:(deadline)=>c._assessTradeSnapshotWorkerDate_(ss,day,()=>{},deadline),
  trapLease:()=>{c._issue507GateInside_=false;c._issue507GateInvoke_=()=>{changes.push('lease');throw new Error('lease should not open');};},
  changes,phases,setTime:v=>{now=v;}};
}
test('slow precheck stops before writer and preserves pending cursor',()=>{
 const f=fixture({pre:105001});const r=f.run();assert.equal(r.status,'PENDING');
 assert.equal(r.phase,'DATE_PRECHECK_COMPLETE');assert.deepEqual(f.changes,['diagnose']);
});
test('deferred retry observes same deadline and cannot discard deferral',()=>{
 const f=fixture({pre:105001,deferred:true});assert.equal(f.run().status,'PENDING');assert.deepEqual(f.changes,['diagnose']);
});
test('slow writer returns held state without starting second expensive read',()=>{
 const f=fixture({build:180001});const r=f.run();assert.equal(r.status,'PENDING');
 assert.equal(r.phase,'DATE_REBUILD_COMPLETE');assert.deepEqual(f.changes,['diagnose','writer']);
});
test('slow failed writer does not trigger costly failure recheck or advance cursor',()=>{
 const f=fixture({build:180001,fail:true});assert.equal(f.run().status,'PENDING');assert.deepEqual(f.changes,['diagnose','writer']);
});
test('valid and timely data follow existing verification and cursor commit',()=>{
 const f=fixture();assert.equal(f.run().status,'COMPLETED');assert.deepEqual(f.changes,['diagnose','writer','diagnose','clearDeferred','cursor','clearQueue','completion']);
});
test('non-worker callers keep existing behavior with no supplied deadline',()=>{
 const f=fixture();assert.equal(f.check(undefined).state,'VALID');
 assert.deepEqual(f.changes,['diagnose','writer','diagnose']);
});
test('deadline alone cannot begin a read when insufficient budget',()=>{
 const f=fixture();assert.equal(f.check(start+59999).state,'RETRY_LATER');assert.deepEqual(f.changes,[]);
});
test('live sheet is denied before any checkpoint or financial write',()=>{
 const f=fixture({live:true});f.trapLease();assert.equal(f.run().status,'REVIEW_ONLY');assert.deepEqual(f.changes,[]);assert.deepEqual(f.phases,[]);
});

test('open-day KRX carry of the kind observed on Feb 2 defers without a write',()=>{
 const f=fixture({priceSource:'KRX_CARRY@2026-01-28'}),r=f.run();
 assert.equal(r.status,'DEFERRED_OUTSTANDING');assert.deepEqual(f.changes,['diagnose','addDeferred','cursor','clearQueue']);
 assert(!f.changes.includes('completion'));
});
test('real holiday KRX carry and same-day authoritative close remain eligible',()=>{
 const holiday=fixture({priceSource:'KRX_CARRY@2026-01-28',calendar:'CLOSED'});
 assert.equal(holiday.run().status,'COMPLETED');assert(holiday.changes.includes('writer'));
 const exact=fixture({priceSource:'ISSUER_PUBLISHED_CLOSE'});
 assert.equal(exact.run().status,'COMPLETED');assert(exact.changes.includes('writer'));
});
test('strict equal rows in different physical order finish after only one read',()=>{
 const a=row(), b=row('005930');
 const f=fixture({expected:[a,b],stored:[b,a]});
 assert.equal(f.run().status,'COMPLETED');
 assert.deepEqual(f.changes,['diagnose','clearDeferred','cursor','clearQueue','completion']);
});
test('rounded VALID with raw cost unit or PnL difference still attempts repair',()=>{
 for (const idx of [4,8,9]) {
  const value=row();value[idx]+=0.000001;
  const f=fixture({stored:[value]});f.run();assert(f.changes.includes('writer'));
 }
});
test('exactly equal stale carry cannot be treated as a completed no-op',()=>{
 const carry='KRX_CARRY@2026-01-28';
 const f=fixture({priceSource:carry,stored:[row('102970',carry)]});
 assert.equal(f.run().status,'DEFERRED_OUTSTANDING');assert(!f.changes.includes('writer'));assert(!f.changes.includes('completion'));
});
test('fund rows, repeated identifiers and source errors never short-circuit',()=>{
 const frow=row('F00001'), etf=row();
 for(const input of [{expected:[frow],stored:[frow]},{expected:[etf,etf],stored:[etf,etf]},
   {stored:[etf],sourceDataErrors:['read issue']},{stored:[etf],duplicateKeys:['duplicate']}]) {
  const f=fixture(input);f.run();assert(f.changes.includes('writer'));
 }
});

test('next scheduled invocation reads back the already completed write without submitting it again',()=>{
 const f=fixture({build:180001,reflectWrite:true});
 const first=f.run();assert.equal(first.status,'PENDING');
 assert.equal(first.phase,'DATE_REBUILD_COMPLETE');
 assert.deepEqual(f.changes,['diagnose','writer']);
 f.setTime(start+3600000);
 const second=f.run();assert.equal(second.status,'COMPLETED');
 assert.equal(f.changes.filter(x=>x==='writer').length,1);
 assert.equal(f.changes.filter(x=>x==='completion').length,1);
});
test('next scheduled invocation cannot complete if the source becomes stale after a budget hold',()=>{
 const before=row(), f=fixture({build:180001,reflectWrite:true,expected:[before]});
 assert.equal(f.run().status,'PENDING');
 before[10]='KRX_CARRY@2026-01-28';
 f.setTime(start+3600000);
 assert.equal(f.run().status,'DEFERRED_OUTSTANDING');
 assert.equal(f.changes.filter(x=>x==='writer').length,1);
 assert(!f.changes.includes('completion'));
});

function prefixFixture({problem=0,kind='mismatch',cost=0,discoveryIncomplete=false,totalDays=31}={}){
 let now=start;
 const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 const dates=Array.from({length:totalDays},(_,i)=>shift(day,i)), originallyIncorrect=new Set();
 if(problem)originallyIncorrect.add(problem-1);
 const work={cursor:[],asked:[],writes:[],deferred:[],clear:0};
 class Clock extends Date{static now(){return now;}}
 const ss={getId:()=>'!WORKER_DEADLINE_FIXTURE!',getSheetByName:()=>({getLastRow:()=>2})};
 const props={setProperty:(_,v)=>work.cursor.push(JSON.parse(v).from)};
 const c=vm.createContext({Date:Clock,Logger:{log(){}},SpreadsheetApp:{getActiveSpreadsheet:()=>ss},
   LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
   PropertiesService:{getScriptProperties:()=>props}});
 new vm.Script(candidate).runInContext(c);
 let shownCursor=day;
 Object.assign(c,{_issue507GateInside_:true,getss:()=>ss,_normalizeDate:x=>x,_cleanCode:x=>x,
   _isFundCode:x=>x[0]==='F',_krxCalendarStatus_:()=> 'OPEN',
   _markTradeSnapshotWorkerResult_:x=>x,_tradeLedgerWriteUnverified_:()=>false,
   _detectExternalTradeLedgerChanges_:()=>({state:'UNCHANGED'}),
   _readPendingTradeSnapshotRebuild:()=>({from:shownCursor}),
   _readTradeSnapshotDeferredState_:()=>({dates:[],cursor:''}),
   _latestConfirmedSnapshotDate:()=>dates.at(-1),
   _collectTradeSnapshotWorkerDates_:(_ss,from,to,_deadline,limit)=>{
     assert.equal(limit,31);assert.equal(to,dates.at(-1));
     return {complete:!discoveryIncomplete,dates:Object.fromEntries(dates.filter(x=>x>=from).map(x=>[x,true]))};
   },
   _diagnoseTradeSnapshotWorkerDate_:(_ss,date)=>{
     work.asked.push(date);now+=cost;
     const mismatch=originallyIncorrect.has(dates.indexOf(date));
     const exact=[date,'102970','ETF',1,100,100,120,120,20,20,'KRX'];
     const got=[...exact];
     if(mismatch)got[8]+=0.1;
     return {status:mismatch&&kind==='source-gap'?'SOURCE_INCOMPLETE':'VALID',expectedRowCount:1,storedRowCount:1,
       expectedRows:[exact],storedRows:[got],duplicateKeys:[],sourceDataErrors:[],conflictKeys:[]};
   },
   _rebuildDailySnapshotsLocked:(_ss,date)=>{work.writes.push(date);originallyIncorrect.delete(dates.indexOf(date));return {errors:[]};},
   _clearTradeSnapshotDeferredDate_:()=>{},
   _deferTradeSnapshotDate_:date=>work.deferred.push(date),
   _clearPendingTradeSnapshotRebuild:()=>{work.clear++},
   _recordPortfolioSyncSnapshotCompletion_:()=>{},_dateOffset:shift});
 return {work,dates,run:()=>{const r=c.runPendingTradeSnapshotRebuild();shownCursor=work.cursor.at(-1)??shownCursor;return r;}};
}
test('thirty strictly equal dates advance without rebuilding, date 31 proves backlog remains',()=>{
 const {run,work,dates}=prefixFixture();
 const r=run();
 assert.equal(r.status,'PENDING');assert.equal(r.processed,30);
 assert.deepEqual(work.asked,dates.slice(0,30));assert.equal(work.cursor.at(-1),dates[30]);
 assert.deepEqual(work.writes,[]);assert.equal(work.clear,0);
});
test('first unverified extra date remains pending and is not rewritten in that run',()=>{
 const {run,work,dates}=prefixFixture({problem:4});
 const first=run();assert.equal(first.status,'PENDING');assert.equal(first.blockedDate,dates[3]);
 assert.equal(work.cursor.at(-1),dates[3]);assert.deepEqual(work.writes,[]);
 assert(!work.asked.includes(dates[4]));assert.equal(work.clear,0);
 const second=run();assert.equal(second.status,'COMPLETED');assert.deepEqual(work.writes,[dates[3]]);
});
test('the extra slots do not defer incomplete sources or cross a gap',()=>{
 const {run,work,dates}=prefixFixture({problem:3,kind:'source-gap'});
 const r=run();assert.equal(r.status,'PENDING');assert.equal(r.blockedDate,dates[2]);
 assert.equal(work.cursor.at(-1),dates[2]);
 assert.deepEqual(work.asked,dates.slice(0,3));assert.deepEqual(work.writes,[]);assert.deepEqual(work.deferred,[]);
});
test('deadline or incomplete discovery preserves the unproven date',()=>{
 const f=prefixFixture({cost:80000});assert.equal(f.run().status,'PENDING');
 assert.equal(f.work.cursor.at(-1),f.dates[2]);assert.equal(f.work.clear,0);assert.deepEqual(f.work.writes,[]);
 const d=prefixFixture({discoveryIncomplete:true});assert.equal(d.run().status,'PENDING');
 assert.deepEqual(d.work.cursor,[]);assert.deepEqual(d.work.asked,[]);
});
test('actual date collector preserves its old limit and keeps date 31 for the reviewed batch',()=>{
 const now=start, table=Array.from({length:35},(_,i)=>[new Date(Date.UTC(2026,1,7+i)).toISOString().slice(0,10)]);
 const mappedDate=(v)=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)?v:'';
 const data=new Map();
 const props={getProperty:k=>data.get(k)??null,setProperty:(k,v)=>data.set(k,v),deleteProperty:k=>data.delete(k)};
 class Clock extends Date{static now(){return now;}}
 const c=vm.createContext({Date:Clock,Utilities:{DigestAlgorithm:{SHA_256:'sha256'},
   computeDigest:(_,s)=>createHash('sha256').update(s).digest()},
   PropertiesService:{getScriptProperties:()=>props}});
 new vm.Script(candidate).runInContext(c);
 const sheet={getLastRow:()=>table.length+1,getLastColumn:()=>1,
   getRange:(start,_col,n)=>({getValues:()=>table.slice(start-2,start-2+n)})};
 const ss={getSheetByName:name=>name==='스냅샷'?sheet:null};
 Object.assign(c,{_issue507GateInside_:true,_getSnapshotIntegritySourceRevision:()=> 'fixture',
   _normalizeDate:mappedDate,today:()=> '2026-12-09',
   _dateOffset:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)});
 const old=c._collectTradeSnapshotWorkerDates_(ss,'2026-02-07',table.at(-1)[0],now+120000);
 const next=c._collectTradeSnapshotWorkerDates_(ss,'2026-02-07',table.at(-1)[0],now+120000,31);
 assert.equal(old.complete,true);assert.equal(next.complete,true);
 assert.deepEqual(Object.keys(old.dates), table.slice(0,3).flat());
 assert.deepEqual(Object.keys(next.dates),table.slice(0,31).flat());
 assert.equal(data.size,0);
});

test('exactly thirty final dates clear only after all thirty are proven',()=>{
 const f=prefixFixture({totalDays:30});const r=f.run();
 assert.equal(r.status,'COMPLETED');assert.equal(r.processed,30);assert.equal(f.work.clear,1);
 assert.deepEqual(f.work.writes,[]);assert.equal(f.work.asked.length,30);
});
test('time budget wins over the thirty-date cap and leaves next unverified date',()=>{
 const f=prefixFixture({cost:12000});const r=f.run();
 assert.equal(r.status,'PENDING');assert.equal(r.processed,15);
 assert.equal(f.work.cursor.at(-1),f.dates[15]);assert.equal(f.work.clear,0);assert.deepEqual(f.work.writes,[]);
});
test('date twenty-five mismatch never reaches the writer in the extended pass',()=>{
 const f=prefixFixture({problem:25});const r=f.run();
 assert.equal(r.status,'PENDING');assert.equal(r.processed,24);assert.equal(r.blockedDate,f.dates[24]);
 assert.equal(f.work.cursor.at(-1),f.dates[24]);assert.deepEqual(f.work.writes,[]);assert.equal(f.work.clear,0);
});
