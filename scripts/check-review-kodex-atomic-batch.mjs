import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FIXTURE_WORKBOOK as workbookId,runIsolatedKodexAtomic as apply} from './review-kodex-atomic-batch.mjs';
const issuer=JSON.parse(readFileSync(new URL('./fixtures/kodex-102970-jan09-23.json',import.meta.url)));
const copy=structuredClone, now=()=> '2026-12-06T04:20:00.000Z';
const row=(d,p,src)=>['2026-01-'+d,'102970','FIXTURE',1,10000,10000,p,p,p-10000,Number(((p-10000)/100).toFixed(2)),src,''];
const state=()=>({workbookId,mode:'ISOLATED',tabs:{prices:91001,snapshots:91002},protectedHash:'e'.repeat(64),
 priceStartIndex:100,lastPriceDataIndex:99,allocatedPriceRows:1000,
 priceSlots:Array.from({length:6},()=>Array(6).fill(null)),
 priceRows:[['09',16115],['14',16910],['21',17150],['22',17515],['23',18765]].map(([d,p])=>({date:'2026-01-'+d,code:'102970',price:p,source:'KRX'})),
 snapshots:[...['12','13'].map(d=>row(d,16115,'KRX_CARRY@2026-01-09')),
  ...['15','16','17','18','19','20'].map(d=>row(d,16910,'KRX_CARRY@2026-01-14')),
 ['2026-01-12','F00001','FUND',1,10000,10000,12000,12000,2000,20,'FUND_NAV','']]
 .map((cells,i)=>({rowIndex:200+3*i,hasFormula:false,cells}))});
function test(opts={}){
 let live=state(),journal=null,backup=null,lock=false,writes=0,reads=0,fenceId='FIXTURE_LOCK',request,backupCount=0;
 const mutate=(fn)=>fn(live);
 if(opts.before)mutate(opts.before);
 const decode=x=>Object.values(x.userEnteredValue)[0];
 const io={
  kind:'MEMORY_FIXTURE_ONLY',
  async withExclusive(fn){assert.equal(lock,false);lock=true;
   try{return await fn({proof:()=>({kind:'ISOLATED_EXCLUSIVE_FIXTURE',workbookId,held:lock,id:fenceId,
     automatedWritersExcluded:!opts.noWriterFence,manualEditorsExcluded:!opts.noEditorFence})});}
   finally{lock=false;}
  },
  async read(){assert(lock);reads++;
    if(opts.failReadAt===reads)throw Error('READBACK LOST');
    if(opts.afterBackupMove&&reads===2)mutate(s=>{s.snapshots[0].cells[7]++;});
    if(opts.readbackMoves&&reads===4)mutate(s=>{s.protectedHash='d'.repeat(64);});
    return copy(live);
  },
  async loadJournal(){assert(lock);return copy(journal);},
  async loadBackup(){assert(lock);return copy(backup);},
  async saveBackupAndJournal(_key,preimage,metadata){
   assert(lock);assert.deepEqual(preimage,live);backupCount++;
   backup=copy(preimage);journal=copy(metadata);
   if(opts.badBackup)backup.priceSlots[0][0]=9;
   if(opts.fenceMoves)fenceId='FENCE_REPLACED';
   return opts.backupFailed?null:{backupDigest:metadata.backupDigest};
  },
  async batchUpdate(arg){
   assert(lock&&backup&&journal.phase==='PREPARED');writes++;request=copy(arg);
   assert.equal(arg.spreadsheetId,workbookId);
   assert.equal(arg.requests.length,10);
   if(opts.timeoutBefore)throw Error('network before commit');
   const [prices,style,...snapshots]=arg.requests;
   assert.equal(prices.updateCells.start.sheetId,91001);
   assert.deepEqual(style.repeatCell.range,{sheetId:91001,startRowIndex:100,endRowIndex:106,startColumnIndex:0,endColumnIndex:1});
   assert.equal(style.repeatCell.fields,'userEnteredFormat.numberFormat');
   assert.equal(prices.updateCells.fields,'userEnteredValue');
   const next=copy(live);
   next.priceSlots=prices.updateCells.rows.map(r=>r.values.map(decode));
   next.lastPriceDataIndex=next.priceStartIndex+5;
   for(const [dateValue,code,,price,,source] of next.priceSlots){
    const date=new Date((dateValue-25569)*86400000).toISOString().slice(0,10);
    next.priceRows.push({date,code,price,source});
   }
   for(const q of snapshots){
    const x=q.updateCells;
    assert.equal(x.start.sheetId,91002);assert.equal(x.start.columnIndex,6);assert.equal(x.rows[0].values.length,5);
    const dest=next.snapshots.find(s=>s.rowIndex===x.start.rowIndex);
    assert.equal(dest.cells[1],'102970');dest.cells.splice(6,5,...x.rows[0].values.map(decode));
   }
   if(opts.invalidRequest)throw Error('all subrequests rejected');
   if(opts.mixed)next.snapshots[0]=copy(live.snapshots[0]);
   if(opts.protectedChange)next.protectedHash='f'.repeat(64);
   live=next;
   if(opts.timeoutAfter)throw Error('receipt lost after commit');
  },
  async sealJournal(_key,r){assert(lock);if(opts.failSeal)return false;journal=copy(r);return true;}
 };
 return {run:(params={})=>apply({workbookId,issuer,now,io,...params}),result:()=>({live,backup,journal,writes,reads,lock,request,backupCount}),mutate};
}
let cases=0;
{
 const a=test();const r=await a.run(),end=a.result();
 assert.equal(r.phase,'VERIFIED');assert.equal(end.writes,1);assert.equal(end.backupCount,1);
 assert.equal(end.lock,false);assert.equal(end.live.snapshots[8].cells[1],'F00001');
 assert.deepEqual(end.live.snapshots[8],end.backup.snapshots[8]);
 assert.equal(end.live.snapshots[4].cells[10],'ISSUER_PUBLISHED_CLOSE_CARRY@2026-01-16');
 assert.deepEqual(end.live.priceSlots.map(r=>r[3]),[16260,16450,17315,17570,17595,17460]);
 assert.equal((await a.run()).phase,'ALREADY_VERIFIED');assert.equal(a.result().writes,1);cases++;
}
for(const [opts,expected] of [[{timeoutAfter:true},'VERIFIED'],[{timeoutBefore:true},'HOLD_PREIMAGE_ONLY'],
 [{invalidRequest:true},'HOLD_PREIMAGE_ONLY'],[{mixed:true},'HOLD_MIXED_OR_DRIFTED'],
 [{protectedChange:true},'HOLD_MIXED_OR_DRIFTED'],[{failReadAt:3},'HOLD_READBACK_UNVERIFIED'],
 [{readbackMoves:true},'HOLD_READBACK_CHANGED'],[{failSeal:true},'APPLIED_RECEIPT_PENDING']]){
 const a=test(opts);const r=await a.run();assert.equal(r.phase,expected,JSON.stringify(opts));
 assert.equal(a.result().writes,1);assert.equal(r.productionWrites,0);
 const v=await a.run();assert.equal(a.result().writes,1);assert.equal(v.submitted,0);
 if(opts.timeoutBefore||opts.invalidRequest)assert.deepEqual(a.result().live,a.result().backup);
 cases++;
}
for(const [opts,error] of [[{noWriterFence:true},'UNFENCED'],[{noEditorFence:true},'UNFENCED'],
 [{backupFailed:true},'BACKUP_UNVERIFIED'],[{badBackup:true},'BACKUP_CONTENT_UNVERIFIED'],[{fenceMoves:true},'FENCE_MOVED'],
 [{afterBackupMove:true},'PREIMAGE_MOVED'],[{before:s=>{s.priceSlots[0][0]='';}},'APPEND_NOT_EMPTY'],
 [{before:s=>{s.lastPriceDataIndex=107;}},'APPEND_PLACEMENT'],[{before:s=>{s.snapshots[0].hasFormula=true;}},'STATE_UNVERIFIED'],
 [{before:s=>{s.tabs.snapshots=666;}},'STATE_UNVERIFIED'],
 [{before:s=>{s.priceRows.push({date:'2026-01-12',code:'102970',price:16260,source:'KRX'});}},'EXACT_6_AND_8_REQUIRED'],
 [{before:s=>{s.snapshots[0].cells[6]=1000;}},'SNAPSHOT_PREIMAGE'],
 [{before:s=>{s.snapshots.push({...s.snapshots[0]});}},'STATE_UNVERIFIED']]){
 const a=test(opts);await assert.rejects(a.run(),new RegExp(error));assert.equal(a.result().writes,0);assert(!a.result().lock);cases++;
}
{
 const a=test();await assert.rejects(a.run({workbookId:'ProductionWorkbook'}),/NO_LIVE_ADAPTER/);assert.equal(a.result().writes,0);cases++;
 const b=test({timeoutBefore:true});await b.run();b.mutate(s=>{s.priceSlots[1][1]='external';});
 assert.equal((await b.run()).phase,'HOLD_MIXED_OR_DRIFTED');assert.equal(b.result().writes,1);cases++;
}
console.log(JSON.stringify({cases,mockedOnly:true,productionCalls:0,productionWrites:0,
  priceRows:6,snapshotRows:8,atomicCallsPerAttempt:1}));
