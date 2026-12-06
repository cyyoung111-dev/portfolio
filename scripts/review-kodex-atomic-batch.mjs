/** Isolated implementation: only the fixed synthetic workbook is admitted.
 * All I/O is injected; this file is not wired into GAS, Sheets or any workflow.
 */
import {createHash} from 'node:crypto';
import {prepareKodexJanPreview} from './review-kodex-jan-snapshot.mjs';

export const FIXTURE_WORKBOOK='ISOLATED_KODEX_102970_JAN_REPAIR_TEST_ONLY';
const PRICE_TAB=91001, SNAP_TAB=91002, CODE='102970', KEY='ETF102970_20260112_20260120';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fail=(key)=>{throw Error('ETF_ATOMIC_'+key);};
const must=(ok,key)=>{if(!ok)fail(key);};
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const clone=x=>JSON.parse(JSON.stringify(x));
const order=(a,b)=>a.date.localeCompare(b.date)||String(a.code).localeCompare(String(b.code));
const cols=x=>x.map(value=>({userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:value}}));
const asSerial=d=>Date.parse(d+'T00:00:00Z')/86400000+25569;
const status=(phase,submitted=0)=>({phase,submitted,inIsolation:true,productionWrites:0,
  navWrites:0,queueWrites:0,activationAuthorized:false,rolloutAuthorized:false});
function update(sheetId,rowIndex,columnIndex,rows){
 return {updateCells:{start:{sheetId,rowIndex,columnIndex},
  rows:rows.map(values=>({values:cols(values)})),fields:'userEnteredValue'}};
}
function validateState(state){
 must(state?.workbookId===FIXTURE_WORKBOOK&&state?.mode==='ISOLATED'&&
   state?.tabs?.prices===PRICE_TAB&&state?.tabs?.snapshots===SNAP_TAB&&
   hash(state.protectedHash)&&Number.isSafeInteger(state.priceStartIndex)&&
   state.priceStartIndex>0&&state.priceStartIndex+6<=state.allocatedPriceRows&&
   Number.isSafeInteger(state.lastPriceDataIndex)&&state.lastPriceDataIndex>=0&&
   Array.isArray(state.priceRows)&&Array.isArray(state.priceSlots)&&state.priceSlots.length===6&&
   Array.isArray(state.snapshots)&&state.priceSlots.every(r=>Array.isArray(r)&&r.length===6)&&
   state.snapshots.every(row=>Number.isSafeInteger(row.rowIndex)&&row.rowIndex>0&&
     row.hasFormula===false&&Array.isArray(row.cells)&&row.cells.length===12)&&
   new Set(state.snapshots.map(x=>x.rowIndex)).size===state.snapshots.length,
 'STATE_UNVERIFIED');
 return {workbookId:state.workbookId,mode:state.mode,tabs:state.tabs,protectedHash:state.protectedHash,
  priceStartIndex:state.priceStartIndex,allocatedPriceRows:state.allocatedPriceRows,lastPriceDataIndex:state.lastPriceDataIndex,
  priceSlots:clone(state.priceSlots),priceRows:clone(state.priceRows).sort(order),
  snapshots:clone(state.snapshots).sort((a,b)=>a.rowIndex-b.rowIndex)};
}

function build(state,issuer,asOf){
 must(typeof asOf==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(asOf)&&
   Number.isFinite(Date.parse(asOf))&&new Date(asOf).toISOString()===asOf,'TIMESTAMP');
 // null means physically unoccupied; never clear an empty formula/string.
 must(state.priceSlots.every(row=>row.every(v=>v===null)),'APPEND_NOT_EMPTY');
 must(state.lastPriceDataIndex===state.priceStartIndex-1,'APPEND_PLACEMENT');
 const plan=prepareKodexJanPreview({issuer,priceRows:state.priceRows,snapshotRows:state.snapshots.map(s=>s.cells)});
 must(plan.priceInserts.length===6&&plan.snapshots.length===8,'EXACT_6_AND_8_REQUIRED');
 const priceValues=plan.priceInserts.map(r=>[asSerial(r.date),CODE,'KODEX 증권',r.price,asOf,r.source]);
 const requests=[update(PRICE_TAB,state.priceStartIndex,0,priceValues),
  {repeatCell:{range:{sheetId:PRICE_TAB,startRowIndex:state.priceStartIndex,
    endRowIndex:state.priceStartIndex+6,startColumnIndex:0,endColumnIndex:1},
    cell:{userEnteredFormat:{numberFormat:{type:'DATE',pattern:'yyyy-MM-dd'}}},
    fields:'userEnteredFormat.numberFormat'}}];
 const expected=clone(state);
 expected.priceSlots=priceValues;
 expected.lastPriceDataIndex=state.priceStartIndex+5;
 expected.priceRows=[...expected.priceRows,...plan.priceInserts].sort(order);
 for(const s of plan.snapshots){
  const target=expected.snapshots.find(r=>r.cells[0]===s.date&&r.cells[1]===CODE);
  must(target&&sha(target.cells)===s.expectedPreimageHash,'TARGET_PREIMAGE');
  requests.push(update(SNAP_TAB,target.rowIndex,6,[s.after.slice(6,11)]));
  target.cells=s.after;
 }
 return {requests,expected};
}

export async function runIsolatedKodexAtomic({workbookId,issuer,now,io}={}){
 must(workbookId===FIXTURE_WORKBOOK&&io?.kind==='MEMORY_FIXTURE_ONLY','NO_LIVE_ADAPTER');
 for(const name of ['withExclusive','read','loadJournal','loadBackup','saveBackupAndJournal','batchUpdate','sealJournal'])
  must(typeof io[name]==='function','IO_CONTRACT');
 must(typeof now==='function','CLOCK');
 return io.withExclusive(async lock=>{
  const fence=()=>{
   const p=lock?.proof?.();
   must(p?.kind==='ISOLATED_EXCLUSIVE_FIXTURE'&&p?.workbookId===workbookId&&
     p.held===true&&p.automatedWritersExcluded===true&&p.manualEditorsExcluded===true&&
     typeof p.id==='string'&&p.id.length>0,'UNFENCED');
   return p;
  };
  const initial=fence();
  const guard=()=>must(exact(fence(),initial),'FENCE_MOVED');
  const read=async()=>{guard();const s=validateState(await io.read());guard();return s;};
  const journal=await io.loadJournal(KEY);guard();
  const verifyBackup=async record=>{
   guard();const backup=validateState(await io.loadBackup(KEY));guard();
   must(sha(backup)===record.backupDigest,'BACKUP_CONTENT_UNVERIFIED');
  };
  const recover=async(record,submitted)=>{
   must((record?.phase==='PREPARED'||record?.phase==='VERIFIED')&&record.operation===KEY&&
     record.workbookId===workbookId&&hash(record.before)&&hash(record.after)&&
     hash(record.backupDigest)&&record.backupDigest===record.before&&record.before!==record.after,'JOURNAL_DRIFT');
   let current;
   try{
    await verifyBackup(record);
    current=sha(await read());
    if(sha(await read())!==current)return status('HOLD_READBACK_CHANGED',submitted);
   }catch{return status('HOLD_READBACK_UNVERIFIED',submitted);}
   if(current!==record.after)
    return status(current===record.before?'HOLD_PREIMAGE_ONLY':'HOLD_MIXED_OR_DRIFTED',submitted);
   if(record.phase==='VERIFIED')return status('ALREADY_VERIFIED',submitted);
   try{
    guard();const receipt={...record,phase:'VERIFIED'};
    const ack=await io.sealJournal(KEY,receipt);
    guard();must(ack===true&&exact(await io.loadJournal(KEY),receipt),'VERIFY_RECEIPT');guard(); 
   }catch{return status('APPLIED_RECEIPT_PENDING',submitted);}
   return status('VERIFIED',submitted);
  };
  // An existing journal, including a lost response, may be reconciled only.
  // No caller path automatically attempts a second batch for this operation.
  if(journal!==null){must(journal!==undefined,'JOURNAL_READ');return recover(journal,0);}
  const before=await read(), result=build(before,issuer,now());
  const record={operation:KEY,workbookId,phase:'PREPARED',before:sha(before),after:sha(result.expected),
    backupDigest:sha(before)};
  guard(); const saved=await io.saveBackupAndJournal(KEY,clone(before),clone(record)); guard();
  must(saved?.backupDigest===record.backupDigest&&exact(await io.loadJournal(KEY),record),'BACKUP_UNVERIFIED');
  await verifyBackup(record);
  // Confirm saved preimage after backup under the same fence; preflight drift
  // must never become a new plan under an existing receipt.
  must(sha(await read())===record.before,'PREIMAGE_MOVED');
  guard();
  try{await io.batchUpdate({spreadsheetId:workbookId,requests:result.requests,includeSpreadsheetInResponse:false});}
  catch{ /* A timeout is not evidence of no commit. Reconcile below, do not retry. */ }
  return recover(record,1);
 });
}
