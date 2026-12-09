import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composeSnapshotPromotionConsoleReview} from './snapshot-storage-cutover-review.mjs';

const src=prepareCloseQueueRelease().candidate;
const compiled=composeSnapshotPromotionConsoleReview(src).compiled;
const day='2026-12-08';
const row=[day,'005930','Fixture',10,10,100,12,120,20,20,'KRX',''];
function fixture({built=0,delta=0,status='VALID',second='VALID',fund=false,remaining=200000}={}){
 let now=2e12, reads=0, writes=0;
 const deadline=now+remaining;
 const r=fund?[...row.slice(0,1),'F00003',...row.slice(2)]:row.slice();
 const stored=r.slice(); stored[7]+=delta;
 const c=vm.createContext({Date:class extends Date{static now(){return now;}}});
 compiled.runInContext(c);
 c._issue507GateInside_=true;
 c._normalizeDate=x=>x;
 c._cleanCode=x=>x;
 c._isFundCode=x=>x.startsWith('F');
 c._diagnoseTradeSnapshotWorkerDate_=()=>({status:++reads===1?status:second,
  expectedRowCount:1,storedRowCount:1,expectedRows:[r],storedRows:[reads===1?stored:r],
  duplicateKeys:[],sourceDataErrors:[],conflictKeys:[]});
 c._rebuildDailySnapshotsLocked=()=>{writes++;now+=built;return {errors:[]};};
 const phases=[];
 return {go:()=>c._assessTradeSnapshotWorkerDate_({},day,p=>phases.push(p),deadline),
  proof:()=>({reads,writes,phases})};
}
let x=fixture();
assert.equal(x.go().state,'VALID');assert.equal(x.proof().writes,0);assert(x.proof().phases.includes('DATE_EXACT_MATCH'));
x=fixture({fund:true});assert.equal(x.go().state,'VALID');assert.equal(x.proof().writes,1);
x=fixture({delta:.01});assert.equal(x.go().state,'VALID');assert.equal(x.proof().writes,1);
x=fixture({status:'MISMATCH',remaining:130000});assert.equal(x.go().state,'RETRY_LATER');assert.equal(x.proof().writes,0);
x=fixture({status:'MISMATCH',built:150000});assert.equal(x.go().state,'RETRY_LATER');
assert.equal(x.proof().reads,1);assert(!x.proof().phases.includes('DATE_POSTCHECK'));
x=fixture({remaining:30000});assert.equal(x.go().state,'RETRY_LATER');assert.equal(x.proof().reads,0);
x=fixture({status:'SOURCE_INCOMPLETE'});assert.equal(x.go().state,'DEFERRED');assert.equal(x.proof().writes,0);
const full=composeSnapshotPromotionConsoleReview(src).source;
const worker=full.slice(full.indexOf('\nfunction runPendingTradeSnapshotRebuild('),full.indexOf('\nfunction _ensurePendingTradeSnapshotRebuildTrigger('));
assert.match(worker,/if\(attempt.state==='RETRY_LATER'\)return[^\n]+PENDING/);
assert(worker.indexOf("attempt.state==='RETRY_LATER'")<worker.indexOf("markPhase('CURSOR_COMMIT'"));
console.log('7 production-source worker cases passed, including postcheck deferral. No Apps Script writes.');
