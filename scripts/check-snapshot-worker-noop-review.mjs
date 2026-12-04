import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';
import {prepareWorkerNoopReview} from './prepare-snapshot-worker-noop-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

const original=prepareTradeSnapshotRelease().candidate, reviewed=prepareWorkerNoopReview();
assert.equal(reviewed.manifest.deploymentAuthorized,false);
assert.throws(()=>prepareWorkerNoopReview({baseline:original+'\n// mismatch'}),/exact reviewed/);
assert.equal(assertGasReleaseReady(original),'9.320');
assert.throws(()=>assertGasReleaseReady(reviewed.candidate),/SOURCE_NOT_APPROVED/);
const worker=/^function _assessTradeSnapshotWorkerDate_\([^]*?^\}/m;
const baseline=original.match(worker)?.[0],candidate=reviewed.candidate.match(worker)?.[0];
assert.ok(baseline&&candidate&&baseline!==candidate);
assert.equal(reviewed.candidate.replace(worker,baseline),original,
 'no scope changes outside the one worker function');
const support=original.match(/^function _snapshotComparableSignature\([^]*?^\}/m)?.[0];
assert.ok(support);

const day='2026-10-02';
const row=[day,'005930','fixture',2,100,200,110,220,20,10,'KRX_CONFIRMED_CLOSE','original'];
const second=[...row];second[1]='000660';
const change=(r,i,v)=>r.map((x,j)=>j===i?v:x);
function trial(src,{before={},stored=[row],expected=[row]}={}){
 let reads=0,writes=0;
 const proof={status:'VALID',storedRows:stored,expectedRows:expected,storedRowCount:stored.length,expectedRowCount:expected.length,duplicateKeys:[],sourceDataErrors:[],foreignFxStates:[]};
 const ctx=vm.createContext({_diagnoseTradeSnapshotWorkerDate_:()=>++reads===1?{...proof,...before}:proof,_rebuildDailySnapshotsLocked:()=>{writes++;return{errors:[],skipped:0}},_hasSnapshotHoldingsAtDate:()=>true,_normalizeDate:s=>s,_cleanCode:s=>s,_isFundCode:s=>String(s).startsWith('F')});
 vm.runInContext(support+'\n'+src,ctx);let result=ctx._assessTradeSnapshotWorkerDate_({},day);
 return [result.state,writes,reads];
}
assert.deepEqual(trial(baseline),['VALID',1,2]);
for(const c of [{},{stored:[change(row,11,'preserved timestamp')]},{expected:[row,second],stored:[second,row]},{stored:[change(row,10,'NH_REGULAR_CLOSE')],expected:[change(row,10,'NH_REGULAR_CLOSE')]}])
 assert.deepEqual(trial(candidate,c),['VALID',0,1]);
for(const c of [
 {stored:[change(row,8,21)]},{stored:[change(row,9,11)]},{stored:[change(row,4,99)]},
 {stored:[change(row,6,109)]},{stored:[change(row,3,'2')]},{stored:[change(row,10,'NH_REGULAR_CLOSE')]},
 {stored:[change(row,1,'F00001')],expected:[change(row,1,'F00001')]},
 {stored:[change(row,10,'MANUAL')],expected:[change(row,10,'MANUAL')]},
 {expected:[row,second],stored:[row,row]},{before:{duplicateKeys:['fixture']}},
 {before:{sourceDataErrors:['fixture']}},{before:{foreignFxStates:[{currency:'USD'}]}},{before:{storedRowCount:9}}])
 assert.equal(trial(candidate,c)[1],1);
for(const status of ['CONFLICT','SOURCE_INCOMPLETE','PRICE_SUSPICIOUS'])
 assert.deepEqual(trial(candidate,{before:{status}}),['DEFERRED',0,1]);
console.log('21 isolated cases passed; verified no-op reduces two reads and a writer call to one read.');

