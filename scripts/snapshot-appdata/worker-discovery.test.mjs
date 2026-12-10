import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from '../prepare-gas9319-close-queue-release.mjs';
import {composeWorkerAndRecovery} from './worker-and-recovery-join.mjs';

const proc=s=>s.slice(s.indexOf('function _collectTradeSnapshotWorkerDates_('),s.indexOf('// 설치형 hourly worker'));
const old=proc(prepareCloseQueueRelease().candidate), next=proc(composeWorkerAndRecovery());
const key='trade_snapshot_date_scan_v1', start='2026-11-01', end='2026-11-30';
const dateAt=i=>new Date(Date.parse(start+'T00:00:00Z')+(i%30)*86400000).toISOString().slice(0,10);
function lab(binding=null){
 let tick=1, revision=0, corrupt=false;
 const prop=new Map(), reads=[];
 const sizes={Prices:21220,Snapshot:12681,Fund:3,Dividends:8,'환율이력':23,Trades:337,Settings:3};
 function table(name){
   const n=sizes[name], width=name==='Fund'||name==='Dividends'?5:name==='Settings'?2:1;
   return {getLastRow:()=>n+1,getLastColumn:()=>width,getRange(at,col,len,w){return {getValues(){
     assert.equal(col,1);assert.ok(at>=2&&len>0&&at+len<=n+2&&w<=width);
     reads.push({name,len,w});tick+=2;
     return Array.from({length:len},(_,i)=>{
       if(name==='Settings')return ['DIVDATA',i+at===4?'{"fixture":{"events":[{"date":"2026-11-06","payDate":"2026-11-09"}]}}':'{}'];
       const d=corrupt&&name==='Snapshot'&&at+i===2222?'2026-10-01':dateAt(i+at);
       return Array.from({length:w},(_,j)=>j===0||j===4?d:'');
     });
   }};}};
 }
 const ss={getSheetByName:table};
 const ctx=vm.createContext({Date:class extends Date{static now(){return tick;}}, ss,
  CONFIG:{SHEET_PH:'Prices',SHEET_SNAPSHOT:'Snapshot',SHEET_ETF_DIVIDENDS:'Dividends',SHEET_TRADES:'Trades',SHEET_SETTINGS:'Settings'},
  FUND_NAV_SHEET:'Fund',_issue507GateInside_:true,today:()=>'2026-12-10',
  _getSnapshotIntegritySourceRevision:()=>revision,_appDataSnapshotCheckpointIdentity_:()=>binding,
  _appDataSnapshotOrOriginalSheet_:(s,n)=>s.getSheetByName(n),
  _normalizeDate:s=>/^\d{4}-\d{2}-\d{2}$/.test(s)?s:null,
  _dateOffset:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+86400000*n).toISOString().slice(0,10),
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>prop.get(k),setProperty(k,v){assert.equal(k,key);prop.set(k,v);},deleteProperty:k=>prop.delete(k)})},
  Utilities:{DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(a,d)=>[...createHash(a).update(d).digest()]}});
 return {reads,prop,drift:()=>{corrupt=true;},hydrate:x=>{binding=x;},run:(code,budget=1e6)=>{
   ctx.deadline=tick+budget;vm.runInContext(code,ctx);
   return JSON.parse(vm.runInContext(`JSON.stringify(_collectTradeSnapshotWorkerDates_(ss,'${start}','${end}',deadline))`,ctx));
 }};
}
test('two-pass broad date scan returns same prefix with 4x fewer approximate narrow reads',()=>{
 const before=lab(), after=lab([1,'a'.repeat(64)]);
 const a=before.run(old), b=after.run(next);
 assert.deepEqual(a,b);assert.equal(b.complete,true);
 const count=x=>x.reads.filter(q=>['Prices','Snapshot'].includes(q.name)).length;
 assert.equal(count(before),138);
 assert.equal(count(after),36);
 assert.ok(after.reads.every(q=>q.len<=500||q.w===1&&['Prices','Snapshot'].includes(q.name)));
});
test('entries from pre-rollout legacy checkpoints keep their 500-row hash boundaries',()=>{
 const f=lab();assert.deepEqual(f.run(old,6),{complete:false});
 assert.equal(JSON.parse(f.prop.get(key)).row,1502);
 f.reads.length=0;assert.equal(f.run(next).complete,true);
 assert.ok(f.reads.every(q=>q.len<=500));
});
test('budget exhaustion saves progress; same-size edits between passes block publication',()=>{
 const f=lab([1,'b'.repeat(64)]);
 assert.deepEqual(f.run(next,48),{complete:false});
 const saved=JSON.parse(f.prop.get(key));
 assert.equal(saved.pass,1);assert.equal(saved.chunkPlan,'NARROW_2000_V2');assert.ok(saved.expected);
 f.drift();assert.deepEqual(f.run(next),{complete:false});assert.equal(f.prop.has(key),false);
 const g=lab([1,'c'.repeat(64)]);assert.deepEqual(g.run(next,6),{complete:false});
 g.hydrate([2,'d'.repeat(64)]);
 assert.equal(g.run(next).complete,true);
});
