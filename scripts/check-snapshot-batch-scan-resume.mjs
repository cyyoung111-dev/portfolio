import {prepareSnapshot9319QueueHandoff} from './prepare-snapshot-9319-queue-handoff.mjs';
import {prepareSnapshotOrderedScanReview,scanner,INITIAL_SCAN_ORIGINAL_SHA,INITIAL_SCAN_BATCHED_SHA} from './prepare-snapshot-ordered-scan-review.mjs';import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const review=prepareSnapshotOrderedScanReview();
const baseline=scanner(review.budget).text, candidate=scanner(review.candidate).text;
const sha=s=>createHash('sha256').update(s).digest('hex');
assert.equal(sha(baseline),INITIAL_SCAN_ORIGINAL_SHA);
assert.equal(sha(candidate),INITIAL_SCAN_BATCHED_SHA);
const CONFIG={SHEET_PH:'p',SHEET_SNAPSHOT:'s',SHEET_ETF_DIVIDENDS:'d',SHEET_TRADES:'t',SHEET_SETTINGS:'settings'};
const make=(options={})=>{
 let now=0, reads=[], scans=new Map(), changed=false;
 const sp={getProperty:k=>scans.get(k),setProperty:(k,v)=>{scans.set(k,v);return sp;},deleteProperty:k=>scans.delete(k)};
 const key='trade_snapshot_date_scan_v1';
 const dates=['2026-11-23','2026-11-24','2026-11-25','2026-11-26'];
 const widths={p:6,s:12,d:8,t:11,fund:9,fx:3,settings:2};
 const norm=x=>typeof x==='string'&&/^2026-11-(2[0-9]|30)$/.test(x)?x:'';
 const enddate=(x,n)=>new Date(Date.parse(x+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
 function rows(name){return /^(p|s)$/.test(name)?7921:name==='t'?1201:name==='settings'?2:1;}
 const ss={getSheetByName(name){if(name==='환율이력')name='fx'; if(!widths[name])return null;return {
   getLastRow:()=>rows(name),getLastColumn:()=>widths[name],
   getRange(row,col,count,width){assert.equal(col,1);return {getValues(){
      now++; reads.push([name,row,count,width]);
      const out=Array.from({length:count},(_,i)=>Array.from({length:width},(_,j)=>name==='settings'?(j===0?'DIVDATA':'{}'):j===0?dates[(row+i)%4]:''));
      if(options.change && JSON.parse(scans.get(key)||'{}').pass===1 && name==='p' && !changed){out[0][0]='2026-11-30';changed=true;}
      return options.missing && name==='p'?out.slice(0,-1):out;
   }};}
 };}};
 const bind=src=>new Function('PropertiesService','Utilities','CONFIG','FUND_NAV_SHEET','today','_getSnapshotIntegritySourceRevision','_normalizeDate','_dateOffset','Date',src+'\nreturn _collectTradeSnapshotWorkerDates_;')(
   {getScriptProperties:()=>sp},{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,v)=>Array.from(createHash(a).update(v).digest())},
   CONFIG,'fund',()=> '2026-12-06',()=> '7',norm,enddate,class extends Date {static now(){return now;}});
 return {reads,scans,key,run:(src,limit=1000)=>bind(src)(ss,'2026-11-22','2026-11-27',now+limit),snapshot:()=>JSON.parse(scans.get(key)||'null')};
};
test('same ordered dates and both passes; narrow reads 64 to 16, trades unchanged',()=>{
 const a=make(),b=make(); assert.deepEqual(a.run(baseline),b.run(candidate));
 const n=(f,key)=>f.reads.filter(x=>key.includes(x[0])).length;
 assert.equal(n(a,['p','s']),64);assert.equal(n(b,['p','s']),16);
 assert.deepEqual(a.reads.filter(x=>x[0]==='t'),b.reads.filter(x=>x[0]==='t'));
 assert.equal(b.reads.filter(x=>x[0]==='p'&&x[1]===2).length,2);
});
test('old 500-row scan resumes under candidate without restarting or mixing boundaries',()=>{
 const f=make();assert.equal(f.run(baseline,5).complete,false);
 assert.equal(f.snapshot().row,2502);assert.equal(f.snapshot().chunkPlan,undefined);
 assert.equal(f.run(candidate).complete,true);
 assert.equal(f.reads[5][1],2502);assert.equal(f.reads[5][2],500);
 assert.equal(f.reads.filter(x=>x[0]==='p'||x[0]==='s').length,64);
});
test('new scan resumes at the next 2000-row boundary with the same plan',()=>{
 const f=make();assert.equal(f.run(candidate,2).complete,false);
 assert.equal(f.snapshot().row,4002);assert.equal(f.snapshot().chunkPlan,'NARROW_2000_V2');
 assert.equal(f.run(candidate).complete,true);assert.deepEqual(f.reads[2],['p',4002,2000,1]);
});
test('same-size source mutation between passes is rejected',()=>{
 const f=make({change:true});assert.equal(f.run(candidate).complete,false);assert.equal(f.snapshot(),null);
});
test('partial range result rejected',()=>assert.throws(()=>make({missing:true}).run(candidate),/READ_INCOMPLETE/));
test('unknown persisted chunk plans fail closed',()=>{
 const f=make();f.run(candidate,1);f.scans.set(f.key,JSON.stringify({...f.snapshot(),chunkPlan:'UNKNOWN'}));
 assert.throws(()=>f.run(candidate),/SCAN_PLAN_INVALID/);
});
test('old implementation never advances on mixed reading after rollback',()=>{
 const f=make();f.run(candidate,2);assert.equal(f.run(baseline).complete,false);
});
test('expired budget does not start a Sheets read',()=>{const f=make();assert.equal(f.run(candidate,0).complete,false);assert.equal(f.reads.length,0);});

const handoff=scanner(prepareSnapshot9319QueueHandoff().candidate).text;
test('handoff reads wide but retains both 500-row digest passes and identical date prefix',()=>{
 const old=make(), next=make();
 assert.deepEqual(next.run(handoff),old.run(baseline));
 for(const tab of ['p','s']){
   assert.equal(old.reads.filter(r=>r[0]===tab).length,32);
   assert.equal(next.reads.filter(r=>r[0]===tab).length,8);
   assert.equal(next.reads.filter(r=>r[0]===tab&&r[1]===2).length,2);
 }
 assert.deepEqual(old.reads.filter(r=>!['p','s'].includes(r[0])),next.reads.filter(r=>!['p','s'].includes(r[0])));
});
for(const [oldBudget,newBudget,pass] of [[1,1,0],[37,13,1]]){
 test('upgrade and rollback resume and produce identical bytes in pass '+pass,()=>{
   const old=make(), next=make(), expected=make().run(baseline);
   assert.equal(old.run(baseline,oldBudget).complete,false);
   assert.equal(next.run(handoff,newBudget).complete,false);
   assert.equal(next.snapshot().pass,pass);
   assert.equal(next.snapshot().row,502);
   assert.deepEqual(next.snapshot(),old.snapshot());
   assert.deepEqual(old.run(handoff),expected);
   assert.deepEqual(next.run(baseline),expected);
   assert.equal(old.snapshot(),null);assert.equal(next.snapshot(),null);
 });
}
test('rollback-compatible batch still rejects a same-shape mutation on the second pass',()=>{
 const q=make({change:true});assert.equal(q.run(handoff).complete,false);assert.equal(q.snapshot(),null);
});
test('rollback-compatible batch rejects truncated physical reads before any checkpoint advances',()=>{
 const q=make({missing:true});assert.throws(()=>q.run(handoff),/READ_INCOMPLETE/);assert.equal(q.snapshot(),null);
});
test('unsupported fixture-format checkpoint fails closed without erasing its evidence',()=>{
 const q=make();q.run(candidate,1);const before=q.snapshot();
 assert.throws(()=>q.run(handoff),/STATE_INVALID/);assert.deepEqual(q.snapshot(),before);
});
