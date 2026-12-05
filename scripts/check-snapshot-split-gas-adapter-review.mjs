import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareSnapshotSplitGasAdapterReview} from './prepare-snapshot-split-gas-adapter-review.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';

const base=prepareTradeSnapshotRelease().candidate;
const built=prepareSnapshotSplitGasAdapterReview({baseline:base});
assert.equal(built.manifest.mounted,false);
assert.equal(built.manifest.deploymentAuthorized,false);
assert.ok(built.candidate.startsWith(base+'\n'));
assert.throws(()=>prepareSnapshotSplitGasAdapterReview({baseline:base+'\n'}),/exact 9.320/);
assert.throws(()=>prepareSnapshotSplitGasAdapterReview({baseline:base,coordinator:'replaced'}),/exact #1548/);
const native=name=>base.match(new RegExp('^function '+name+'\\([^]*?^\\}','m'))?.[0]||assert.fail(name);
const date='2026-01-07', next='2026-01-08', book='fixture-workbook';
const ck='trade_snapshot_split_review_v1', permit='trade_snapshot_split_review_permit_v1', cursor='cursor';
const prior=[date,'000001','fixture',1,10,10,12,12,2,20,'KRX',''];
const after=[date,'000001','fixture',2,10,20,12,24,4,20,'KRX',''];
const other=['2026-01-08','000002','protected-other-date',1,10,10,12,12,2,20,'KRX',''];
const cp=x=>JSON.parse(JSON.stringify(x));
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function rig(){
 const o={}, events=[], props=new Map([[cursor,JSON.stringify({from:date})]]);
 let time=0, held=false, revision=1, input=12, trades=1, rows=[Array(12).fill('Header'),cp(prior),cp(other)], backup=null;
 const writeCounts=()=>events.filter(x=>x==='write').length;
 class FakeDate extends Date{static now(){return time;}}
 const stored=()=>rows.slice(1).filter(r=>r[0]===date);
 const sheet={getLastRow:()=>o.sheetOverLimit?20002:rows.length,getLastColumn:()=>12,getRange:(r,c,n,w)=>({
   getValues:()=>rows.slice(r-1,r-1+n).map(x=>x.slice(c-1,c-1+w)),
   getFormulas:()=>Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>o.formula&&r+i===2&&c+j===4?'=1':''))
   ,setValues:out=>{
    assert.equal(held,true);assert.equal(!!backup,true);assert.equal(r,2);assert.equal(n,1);
    assert.equal(props.has(permit),false);assert.equal(JSON.parse(props.get(ck)).phase,'APPLYING');
    rows.splice(r-1,n,...cp(out));events.push('write');
   }
 })};
 const names=['trade','hold','price','codes','fundNav','fundUnits','환율이력'];
 const values=(full)=>Object.fromEntries([...names.map(name=>[name,[['header'],[name==='price'?input:name==='trade'?trades:0]]]),...(full?[['snapshot',cp(rows)]]:[])]);
 const ss={getId:()=>book,getSheetByName:n=>n==='snapshot'?sheet:n==='backup'?backup:null};
 const c=vm.createContext({Date:FakeDate, CONFIG:{SHEET_TRADES:'trade',SHEET_HOLD:'hold',SHEET_PH:'price',SHEET_CODES:'codes',SHEET_SNAPSHOT:'snapshot'},
 FUND_NAV_SHEET:'fundNav',FUND_UNITS_SHEET:'fundUnits',TRADE_SNAPSHOT_REBUILD_PENDING_KEY:cursor,_issue507GateInside_:true,
 _tradeLedgerWriteUnverified_:()=>!!o.ledgerDirty,today:()=> '2026-12-05',
 _readPendingTradeSnapshotRebuild:()=>JSON.parse(props.get(cursor)||'null'),_normalizeDate:x=>x,
 _peekSnapshotIntegritySourceRevisionReadonly_:()=>String(revision),
 _buildSnapshotRangeReadContext:(_s,op)=>{
  events.push(op.historyOnly?'history-read':'full-read');
  return {ss:{isolated:true},valuesByName:values(!op.historyOnly)};
 },
 _snapshotDateValues_:()=>cp(stored()),_snapshotIntegrityKey:r=>r[1],
 _snapshotComparableSignature:r=>JSON.stringify(r.slice(0,11)),
 _buildSnapshotRangeIndexes:(r,dates)=>{
  assert.deepEqual([...dates],[date]);events.push('index');time+=o.indexMs??0;
  if(o.changeDuringIndex)input++; // external edit without a posted revision
  return r;
 },
 _buildIndexedSnapshotRows:()=>[o.indexMismatch?[...after.slice(0,8),999,...after.slice(9)]:cp(after)],
 diagnoseSnapshotIntegrity:(snapshot,d)=>{
   assert.equal(snapshot.isolated,true);assert.equal(d,date);
   time+=o.diagnosticMs??274000; events.push('diagnose');
   return {status:'VALID',expectedRows:[cp(after)],storedRowCount:stored().length,duplicateKeys:[],conflictKeys:[],
    sourceDataErrors:[],missingCodes:[],unexpectedCodes:[],foreignFxStates:[],fundNavStates:[],
    priceIntegrity:[{code:'000001',status:o.badSource?'SUSPICIOUS':'VALID',date,sourceDate:date,currency:'KRW',source:'KRX',storedPrice:12}]};
 },
 _issue507AssertDrain_:()=>{events.push('drain');return {activeCount:o.gateBusy?1:0,proof:'ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'};},
 _backupSheetBeforeWrite:(_s,_sh,name,template)=>{
   assert.equal(name,'snapshot');assert.equal(template,true);
   assert.equal(JSON.parse(props.get(ck)).phase,'PREPARED');
   assert.equal(props.has(permit),true);events.push('backup');time+=o.backupMs??0;
   if(o.backupInterrupted)throw Error('fixture backup interrupted before send');
   backup={snapshot:cp(rows)};
   if(o.changeAfterBackup){input++;revision++;}
   return {name:'backup',signature:'fixture-signature',sourceSignature:o.backupDrift?'drift':'fixture-signature',copySignatureDrift:!!o.backupDrift};
 },
 _sheetContentSignature:x=>x===backup?'fixture-signature':'unexpected',
 _normalizeCodeRows:cp,_setCodeColumnText:()=>{},
 _readRawSnapshotRowsByDate:()=>cp(stored()),
 _touchSnapshotIntegritySourceRevision:()=>{revision++;},
 SpreadsheetApp:{flush:()=>{if(o.lostFlush)throw Error('private fixture');}},
 Logger:{log:()=>{}}, Utilities:{DigestAlgorithm:{SHA_256:'sha'},Charset:{UTF_8:'utf8'},
 computeDigest:(_a,msg)=>[...createHash('sha256').update(msg).digest()]},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)??null,setProperty:(k,v)=>{props.set(k,v);},
 deleteProperty:k=>props.delete(k)})},
 LockService:{getScriptLock:()=>({tryLock:()=>{if(o.lockBusy)return false;held=true;return true;},
 hasLock:()=>held,releaseLock:()=>{assert.ok(held);held=false;}})}
 });
 for(const n of ['_backupSnapshotBeforeWrite','_writeSnapshotDateScoped_'])vm.runInContext(native(n),c);
 vm.runInContext(built.fragment,c);
 return {o,c,props,events,reads:()=>events.filter(x=>x==='diagnose').length,writes:writeCounts,
  record:()=>JSON.parse(props.get(ck)||'null'),frontier:()=>JSON.parse(props.get(cursor)).from,actual:()=>cp(rows),
  approve(){const p=this.record();props.set(permit,JSON.stringify({workbookId:book,ownerEditingPaused:true,expiresAt:600000,
    intent:digest([book,date,p.ledgerHash,p.sourceHash,p.preimageHash,p.expectedHash])}));},
  run:()=>{time=0;return cp(c._snapshotSplitGasAdapterReview_(ss));},
  source:()=>{input++;revision++;}, changeTrades:()=>{trades++;}, changeCell:()=>{rows[1][11]='new external marker';}
 };
}
let cases=0;
function wait(q,reason){assert.equal(q.run().reason,reason);}
{
 const q=rig();wait(q,'PREPARED_NEXT_INVOCATION');assert.equal(q.frontier(),date);
 const start=q.events.length;
 q.approve();wait(q,'AWAIT_INDEPENDENT_READBACK');
 assert.deepEqual(q.events.slice(start),['history-read','index','drain','history-read','backup','history-read','drain','write']);
 assert.equal(q.reads(),1);assert.equal(q.frontier(),date);assert.equal(q.writes(),1);
 assert.equal(q.run().status,'ADVANCED_ONE');assert.equal(q.frontier(),next);
 assert.deepEqual(q.actual().slice(1),[after,other]);assert.equal(q.record(),null);
 assert.equal(q.events.filter(x=>x==='backup').length,1);cases++;
}
for(const mode of ['source','trade','cell','formula','indexMismatch','badSource','ledgerDirty','lockBusy','noAdmission','noPermit','gateBusy','backupDrift','changeAfterBackup','changeDuringIndex']){
 const q=rig();
 if(!['badSource','ledgerDirty','lockBusy','noAdmission'].includes(mode)){wait(q,'PREPARED_NEXT_INVOCATION');if(mode!=='noPermit')q.approve();}
 if(mode==='source')q.source();else if(mode==='trade')q.changeTrades();else if(mode==='cell')q.changeCell();
 else if(mode==='noAdmission')q.c._issue507GateInside_=false;else if(mode!=='noPermit')q.o[mode]=true;
 const result=q.run();assert.equal(result.advanced,false,mode);
 assert.equal(q.writes(),0,mode);assert.equal(q.frontier(),date,mode);
 if(mode==='changeDuringIndex')assert.equal(q.events.includes('backup'),false,'fresh pre-backup read must catch an external edit');
 if(mode==='changeAfterBackup')assert.equal(q.events.includes('backup'),true,'fresh post-backup read must catch an external edit');
 assert.deepEqual(q.actual()[2],other,mode);cases++;
}
{
 const q=rig();wait(q,'PREPARED_NEXT_INVOCATION');q.approve();q.o.lostFlush=true;
 assert.equal(q.run().advanced,false);assert.equal(q.record().phase,'APPLYING');
 q.o.lostFlush=false;assert.equal(q.run().advanced,false);
 assert.equal(q.frontier(),date);assert.equal(q.record().phase,'APPLYING');cases++;
}
for(const fault of [
 ['indexMs',211000,'WRITE_PRE_BACKUP_WINDOW_EXPIRED',false],
 ['backupMs',235000,'WRITE_POST_BACKUP_WINDOW_EXPIRED',true],
 ['sheetOverLimit',true,'SNAPSHOT_BACKUP_ROW_LIMIT',false],
 ['backupInterrupted',true,'REVIEW_STEP_UNVERIFIED',true]
]){
 const [mode,value,reason,attemptedBackup]=fault,q=rig();
 wait(q,'PREPARED_NEXT_INVOCATION');q.approve();q.o[mode]=value;
 wait(q,reason);assert.equal(q.record().phase,'PREPARED');
 assert.equal(q.props.has(permit),true,'no permit consumed by failed staging');
 assert.equal(q.writes(),0);assert.equal(q.frontier(),date);
 assert.equal(q.events.includes('backup'),attemptedBackup);
 q.o[mode]=false;wait(q,'AWAIT_INDEPENDENT_READBACK');
 assert.equal(q.writes(),1);assert.equal(q.frontier(),date);
 assert.equal(q.run().status,'ADVANCED_ONE');assert.equal(q.frontier(),next);cases++;
}
console.log(JSON.stringify({nativeSnapshotSplitChecks:cases,existingDateScopedWriter:true,liveCalls:0,mounted:false}));
