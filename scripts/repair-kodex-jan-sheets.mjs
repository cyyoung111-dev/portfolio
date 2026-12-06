/** Owner-side adapter candidate. Import only: no credentials, network bootstrap, workflow,
 * trigger or deployed route. Do not mount without independently verified production controls.
 */
import {createHash} from 'node:crypto';
import {prepareKodexJanPreview} from './review-kodex-jan-snapshot.mjs';

const KEY='ETF102970_20260112_20260120_V1', CODE='102970', DAY=86400000;
const HEADERS=[
 ['날짜','종목코드','종목명','가격','입력일시','가격소스'],
 ['날짜','종목코드','종목명','수량','매입단가','매입원금','평가단가','평가금액','손익','수익률','소스','저장일시']
];
const TITLES=['가격이력','스냅샷'];
const DATE_FORMAT={type:'DATE',pattern:'yyyy-MM-dd'};
const DATES=['12','13','15','16','17','18','19','20'].map(d=>'2026-01-'+d);
const stable=v=>v===null||typeof v!=='object'?v:Array.isArray(v)?v.map(stable):
 Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));
const hash=v=>createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
const digest=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const eq=(a,b)=>hash(a)===hash(b);
const need=(x,k)=>{if(!x)throw Error('ETF_SHEETS_'+k)};
const serial=d=>Date.parse(d+'T00:00:00Z')/DAY+25569;
const iso=v=>{
 const s=Number.isSafeInteger(v)&&v>=1&&v<100000?
   new Date((v-25569)*DAY).toISOString().slice(0,10):v;
 return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
   Number.isFinite(serial(s))&&new Date((serial(s)-25569)*DAY).toISOString().slice(0,10)===s?s:null;
};
const raw=c=>c?.userEnteredValue??null;
const fmt=c=>c?.userEnteredFormat?.numberFormat??null;
function value(c){
 const v=raw(c);
 return v===null?null:v.stringValue??v.numberValue??v.boolValue??null;
}
const of=v=>typeof v==='number'?{numberValue:v}:{stringValue:v};
const gridCell=(t,r,c)=>t.rows[r]?.[c]??null;
const rowsOf=(t,r)=>Array.from({length:t.width},(_,c)=>gridCell(t,r,c));
const dataEnd=t=>t.rows.findLastIndex(r=>r.some(c=>raw(c)!==null||c?.derivedValue));
const gridKey=v=>v===null||v===undefined?'':String(v);
function parseBook(data,target){
 need(data?.spreadsheetId===target.spreadsheetId&&Array.isArray(data.sheets)&&data.sheets.length===2,'WORKBOOK');
 return target.sheetIds.map((sheetId,i)=>{
  const matches=data.sheets.filter(s=>s.properties?.sheetId===sheetId);
  const sheet=matches[0], p=sheet?.properties, grid=sheet?.data?.[0], width=HEADERS[i].length;
  need(matches.length===1&&p.title===TITLES[i]&&p.sheetType==='GRID'&&
    Number.isSafeInteger(p.gridProperties?.rowCount)&&p.gridProperties.rowCount>=7&&p.gridProperties.rowCount<=60000&&
    p.gridProperties.columnCount>=width&&sheet.data?.length===1&&grid&&
    (grid.startRow??0)===0&&(grid.startColumn??0)===0&&
    Array.isArray(grid.rowData)&&grid.rowData.length<=p.gridProperties.rowCount,'GRID');
  const rows=grid.rowData.map(r=>{
   need(r&&(!r.values||Array.isArray(r.values)&&r.values.length<=width),'GRID_ROW');
   return Array.from({length:width},(_,k)=>{
    const cell=r.values?.[k], userEnteredValue=raw(cell), numberFormat=i===0&&k===0?fmt(cell):null;
    const derivedValue=userEnteredValue===null?cell?.effectiveValue:null;
    return derivedValue?{userEnteredValue,numberFormat,derivedValue}:
      userEnteredValue===null&&numberFormat===null?null:{userEnteredValue,numberFormat};
   });
  });
  while(rows.length&&rows.at(-1).every(x=>x===null))rows.pop();
  need(eq(rows[0]?.map(value),HEADERS[i]),'HEADERS');
  return {sheetId,rowCount:p.gridProperties.rowCount,width,rows};
 });
}
function update(sheetId,rowIndex,columnIndex,seq){
 return {updateCells:{start:{sheetId,rowIndex,columnIndex},rows:seq.map(values=>({
  values:values.map(v=>({userEnteredValue:of(v)}))})),fields:'userEnteredValue'}};
}
function build(book,issuer,asOf){
 const [price,snap]=book;
 const priceRows=[], snapshotRows=[], byDate=new Map();
 for(let i=1;i<price.rows.length;i++){
  const r=rowsOf(price,i), code=gridKey(value(r[1]));
  // Computed identifiers/dates cannot be certified as unique from entered values.
  need(!raw(r[1])?.formulaValue&&!r[1]?.derivedValue,'PRICE_IDENTIFIER_FORMULA');
  if(code!==CODE)continue;
  const day=iso(value(r[0]));
  need(day,'PRICE_DATE_UNVERIFIED');
  if(day<'2026-01-09'||day>'2026-01-23')continue;
  need(r.every(c=>!raw(c)?.formulaValue&&!c?.derivedValue),'PRICE_FORMULA');
  priceRows.push({date:day,code,price:value(r[3]),source:value(r[5])});
 }
 for(let i=1;i<snap.rows.length;i++){
  const r=rowsOf(snap,i),code=gridKey(value(r[1]));
  need(!raw(r[1])?.formulaValue&&!r[1]?.derivedValue,'SNAPSHOT_IDENTIFIER_FORMULA');
  if(code!==CODE)continue;
  const day=iso(value(r[0]));
  need(day,'SNAPSHOT_DATE_UNVERIFIED');
  if(day<'2026-01-09'||day>'2026-01-23')continue;
  need(!byDate.has(day)&&r.every(c=>!raw(c)?.formulaValue&&!c?.derivedValue),'SNAPSHOT_FORMULA_OR_DUPLICATE');
  byDate.set(day,i);
  snapshotRows.push([day,code,...r.slice(2).map(value)]);
 }
 const plan=prepareKodexJanPreview({issuer,priceRows,snapshotRows});
 need(plan.priceInserts.length===6&&priceRows.length===5&&plan.snapshots.length===8,'SCOPE');
 need(typeof asOf==='string'&&Number.isFinite(Date.parse(asOf))&&new Date(asOf).toISOString()===asOf,'CLOCK');
 const start=dataEnd(price)+1;
 need(start>0&&start+6<=price.rowCount,'PRICE_CAPACITY');
 const expected=structuredClone(book), [afterPrice,afterSnap]=expected;
 const inserts=plan.priceInserts.map(r=>[serial(r.date),CODE,'KODEX 증권',r.price,asOf,r.source]);
 const requests=[update(price.sheetId,start,0,inserts),
  {repeatCell:{range:{sheetId:price.sheetId,startRowIndex:start,endRowIndex:start+6,startColumnIndex:0,endColumnIndex:1},
   cell:{userEnteredFormat:{numberFormat:DATE_FORMAT}},fields:'userEnteredFormat.numberFormat'}}];
 inserts.forEach((r,k)=>{
  need(rowsOf(price,start+k).every(c=>raw(c)===null&&!c?.derivedValue),'PRICE_SLOT_OCCUPIED');
  afterPrice.rows[start+k]=r.map((x,j)=>({userEnteredValue:of(x),numberFormat:j===0?DATE_FORMAT:null}));
 });
 for(const change of plan.snapshots){
  const i=byDate.get(change.date);
  const values=change.after.slice(6,11);
  requests.push(update(snap.sheetId,i,6,[values]));
  afterSnap.rows[i].splice(6,5,...values.map(x=>({userEnteredValue:of(x),numberFormat:null})));
 }
 return {requests,expected,scope:{priceStartIndex:start,dates:DATES}};
}

/**
 * Only an owner-side composition root may inject these services; never expose this factory
 * or any dependency as request parameters. The approved maintenance lease is independent
 * of this process and spans both Sheets and GAS through an ambiguous result.
 * The Sheets client must be configured not to automatically retry POST requests.
 */
export function createKodexJanSheetsRepair({target,control,sheets,clock=()=>new Date().toISOString()}={}){
 need(target&&typeof target.spreadsheetId==='string'&&target.spreadsheetId.length>0&&
   target.sheetIds?.length===2&&target.sheetIds.every(x=>Number.isSafeInteger(x)&&x>=0)&&
   target.sheetIds[0]!==target.sheetIds[1],'BINDING');
 const targetId=target.spreadsheetId;
 const tabIds=Object.freeze([...target.sheetIds]);
 const binding=Object.freeze({spreadsheetId:targetId,sheetIds:tabIds});
 const bindingHash=hash(binding);
 for(const k of ['withMaintenanceLease','readReceipt','readBackup','verifyApprovedPlan','prepareOnce','invalidateRevisionOnce','sealVerified'])
  need(typeof control?.[k]==='function','CONTROL_UNAVAILABLE');
 for(const k of ['getByDataFilter','batchUpdate'])need(typeof sheets?.[k]==='function','SHEETS_UNAVAILABLE');
 return ({issuer}={})=>control.withMaintenanceLease({operation:KEY,binding},async lease=>{
  const guard=async()=>{
   const p=await lease?.assertCurrent?.();
   need(p?.operation===KEY&&p.bindingHash===bindingHash&&typeof p.epoch==='string'&&p.epoch.length>0&&
    p.oneTimeAuthorized===true&&p.writerAndTriggersFenced===true&&p.directEditorsFenced===true&&
    p.issuerCoverageValidated===true&&digest(p.protectedStateDigest),'LIVE_FENCE_UNPROVEN');
   return {epoch:p.epoch,protectedStateDigest:p.protectedStateDigest};
  };
  const initial=await guard();
  const same=async()=>need(eq(await guard(),initial),'LIVE_FENCE_MOVED');
  const guarded=async fn=>{await same();const v=await fn();await same();return v;};
  const read=()=>guarded(async()=>parseBook((await sheets.getByDataFilter({
   spreadsheetId:targetId,
   fields:'spreadsheetId,sheets(properties(sheetId,title,sheetType,gridProperties(rowCount,columnCount)),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,userEnteredFormat(numberFormat)))))',
   requestBody:{dataFilters:tabIds.map((sheetId,i)=>({gridRange:{sheetId,startRowIndex:0,startColumnIndex:0,endColumnIndex:HEADERS[i].length}}))}
  })).data,binding));
  const receipt=()=>guarded(()=>control.readReceipt(KEY,bindingHash));
  const out=(phase,submitted)=>({phase,submitted,operation:KEY});
  const checkRecord=r=>need(r?.operation===KEY&&r.bindingHash===bindingHash&&
    ['PREPARED','VERIFIED'].includes(r.phase)&&digest(r.before)&&digest(r.after)&&r.before!==r.after&&
    r.protectedStateDigest===initial.protectedStateDigest&&(r.phase!=='VERIFIED'||(/^\d+$/.test(r.revision??'')&&BigInt(r.revision)>0n)),'RECEIPT_UNVERIFIED');
  const checkBackup=async r=>{
   const b=await guarded(()=>control.readBackup(KEY,bindingHash));
   need(b?.bindingHash===bindingHash&&hash(b.book)===r.before&&
    b.protectedStateDigest===r.protectedStateDigest,'BACKUP_UNVERIFIED');
  };
  const reconcile=async(r,submitted)=>{
   checkRecord(r);
   let h;
   try{
    await checkBackup(r);h=hash(await read());
    if(hash(await read())!==h)return out('HOLD_READBACK_MOVED',submitted);
   }catch{return out('HOLD_READBACK_UNVERIFIED',submitted);}
   if(h!==r.after)return out(h===r.before?'HOLD_PREIMAGE_ONLY':'HOLD_MIXED_OR_DRIFTED',submitted);
   if(r.phase==='VERIFIED')return out('ALREADY_VERIFIED',submitted);
   try{
    const proof=await guarded(()=>control.invalidateRevisionOnce({
      operation:KEY,bindingHash,dates:[...DATES],expectedPostimage:r.after}));
    need(proof?.operation===KEY&&proof.bindingHash===bindingHash&&proof.postimage===r.after&&
      /^\d+$/.test(proof.revision??'')&&BigInt(proof.revision)>0n&&eq(proof.dates,DATES),'REVISION_UNVERIFIED');
    need(hash(await read())===r.after,'POSTIMAGE_MOVED_AFTER_REVISION');
    const sealed={...r,phase:'VERIFIED',revision:proof.revision};
    await guarded(()=>control.sealVerified(KEY,bindingHash,sealed));
    need(eq(await receipt(),sealed),'SEAL_UNVERIFIED');
   }catch{return out('HOLD_APPLIED_NOT_COMPLETE',submitted);}
   return out('VERIFIED',submitted);
  };
  const existing=await receipt();
  // Missing or ambiguous receipt is not permission to submit. Null means proven absent.
  if(existing!==null)return reconcile(existing,0);
  const before=await read(), plan=build(before,issuer,clock());
  const record={operation:KEY,bindingHash,phase:'PREPARED',before:hash(before),after:hash(plan.expected),
    protectedStateDigest:initial.protectedStateDigest};
  need(await guarded(()=>control.verifyApprovedPlan({
    operation:KEY,bindingHash,before:record.before,after:record.after,scope:plan.scope
  }))===true,'PLAN_NOT_AUTHORIZED');
  // create-if-absent publishes immutable backup plus receipt; no second submit
  // is attempted even if the first submit never reached Google.
  const prepared=await guarded(()=>control.prepareOnce(KEY,bindingHash,{
    bindingHash,book:before,protectedStateDigest:record.protectedStateDigest,scope:plan.scope
  },record));
  need(prepared===true&&eq(await receipt(),record),'PREPARE_UNVERIFIED');
  await checkBackup(record);
  need(hash(await read())===record.before,'PREIMAGE_MOVED');
  await same();
  try{
   await sheets.batchUpdate({spreadsheetId:targetId,requestBody:{
     requests:plan.requests,includeSpreadsheetInResponse:false}},{retry:false});
  }catch{ /* Outcome unknown. Read only and never resubmit. */ }
  return reconcile(record,1);
 });
}
