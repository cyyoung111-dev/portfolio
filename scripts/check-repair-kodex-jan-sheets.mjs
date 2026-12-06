import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createKodexJanSheetsRepair as bind} from './repair-kodex-jan-sheets.mjs';
const issuer={source:'https://www.samsungfund.com/api/v1/kodex/product-earning/2ETF15.do?srchTerm=12',
 ticker:'102970',issuerProductId:'2ETF15',sourceClass:'ISSUER_PUBLISHED_MARKET_CLOSE',sourceIsExchangeFeed:false,
 rows:Object.entries({109:16115,112:16260,113:16450,114:16910,115:17315,116:17570,119:17595,
 120:17460,121:17150,122:17515,123:18765}).map(([d,marketClose])=>({date:'20260'+d,marketClose}))};
const clone=structuredClone, now='2026-12-06T05:16:00.000Z';
const target={spreadsheetId:'synthetic_issuer_book',sheetIds:[12,34]};
const bindingHash=createHash('sha256').update(JSON.stringify({sheetIds:target.sheetIds,spreadsheetId:target.spreadsheetId})).digest('hex');
const operation='ETF102970_20260112_20260120_V1';
const val=v=>typeof v==='number'?{numberValue:v}:{stringValue:v};
const vals=values=>({values:values.map(v=>v===null?{}:{userEnteredValue:val(v)})});
const sDate=d=>Date.parse(d+'T00:00:00Z')/86400000+25569;
const row=(d,code,p,src)=>vals([sDate('2026-01-'+d),code,'ETF FIXTURE',1,10000,10000,p,p,p-10000,
 Number(((p-10000)/100).toFixed(2)),src,'saved-at']);
function fake(o={}){
 const price=[vals(['날짜','종목코드','종목명','가격','입력일시','가격소스']),
  ...[['09',16115],['14',16910],['21',17150],['22',17515],['23',18765]].map(([d,p])=>
   vals([sDate('2026-01-'+d),102970,'ETF FIXTURE',p,'f','KRX'])),
  vals(['2026-01-12','005930','other',12345,'saved','KRX'])];
 const snap=[vals(['날짜','종목코드','종목명','수량','매입단가','매입원금','평가단가','평가금액','손익','수익률','소스','저장일시']),
  ...['12','13'].map(d=>row(d,'102970',16115,'KRX_CARRY@2026-01-09')),
  ...['15','16','17','18','19','20'].map(d=>row(d,'102970',16910,'KRX_CARRY@2026-01-14')),
  row('12','F00001',12345,'FUND_NAV')];
 // A physically blank row before the end and preformatted append cells are valid.
 price.splice(2,0,{});
 price.push({values:[{userEnteredFormat:{numberFormat:{type:'NUMBER',pattern:'0'}}}]});
 let book={spreadsheetId:target.spreadsheetId,sheets:[price,snap].map((rowData,i)=>({
  properties:{sheetId:target.sheetIds[i],title:['가격이력','스냅샷'][i],sheetType:'GRID',
    gridProperties:{rowCount:o.noRoom&&i===0?price.length:200,columnCount:26}},
  data:[{rowData}]}))};
 if(o.formula)snap[1].values[7]={userEnteredValue:{formulaValue:'=G2'}};
 if(o.codeFormula)snap[9].values[1]={userEnteredValue:{formulaValue:'="102970"'}};
 if(o.spill)snap[9].values[1]={effectiveValue:{stringValue:'102970'}};
 if(o.dupe)snap.push(clone(snap[1]));
 if(o.conflict)price[1].values[3].userEnteredValue=val(2222);
 let journal=o.missingReceipt?undefined:null,backup,active=false,writes=0,reads=0,revCalls=0,pending=o.revLost===true,last;
 const before=clone(book);
 const control={
  async withMaintenanceLease(args,fn){assert.deepEqual(args,{operation,binding:target});assert(!active);active=true;
   try{return await fn({assertCurrent:async()=>({
    operation,bindingHash,epoch:o.moved&&journal?'FENCE-2':'FENCE-1',
    oneTimeAuthorized:!o.denied,directEditorsFenced:!o.editors,writerAndTriggersFenced:!o.writers,
    issuerCoverageValidated:!o.coverage,protectedStateDigest:'a'.repeat(64)
   })});}finally{active=false;}
  },
  async readReceipt(){assert(active);return clone(journal);},
  async readBackup(){assert(active);return clone(backup);},
  async verifyApprovedPlan(p){assert(active&&p.before!==p.after&&p.scope.dates.length===8);return !o.planDenied;},
  async prepareOnce(_k,_b,x,r){assert(active&&!journal);backup=clone(x);journal=clone(r);
   if(o.badBackup)backup.book[0].rows[1][3].userEnteredValue.numberValue++;
   if(o.drift)book.sheets[1].data[0].rowData[1].values[7].userEnteredValue.numberValue++;
   return true;
  },
  async invalidateRevisionOnce(x){assert(active&&journal&&writes===1);revCalls++;
   assert.deepEqual(x.dates,['12','13','15','16','17','18','19','20'].map(d=>'2026-01-'+d));
   if(pending){pending=false;throw Error('revision acknowledgment lost');}
   return {operation,bindingHash,dates:x.dates,postimage:o.badRevision?'wrong':x.expectedPostimage,revision:'50'};
  },
  async sealVerified(_k,_b,r){assert(active);if(!o.sealLost)journal=clone(r);}
 };
 const sheets={
  async getByDataFilter(args){assert(active);reads++;
   assert.equal(args.spreadsheetId,target.spreadsheetId);
   assert.equal([...args.fields].reduce((n,c)=>n+(c==='('?1:c===')'?-1:0),0),0);
   assert.deepEqual(args.requestBody.dataFilters.map(q=>q.gridRange.endColumnIndex),[6,12]);
   if(o.readLost&&reads===3)throw Error('read lost');
   return {data:clone(book)};
  },
  async batchUpdate(args,options){assert(active&&backup&&journal.phase==='PREPARED');
   assert.equal(args.spreadsheetId,target.spreadsheetId);
   assert.deepEqual(options,{retry:false});writes++;last=clone(args.requestBody.requests);
   assert.equal(last.length,10);
   if(o.beforeThrow)throw Error('not committed');
   const next=clone(book);
   last.forEach((request,i)=>{
    const x=request.updateCells??request.repeatCell;
    const q=x.start??x.range;
    assert.equal(q.sheetId,i<2?12:34);
    const rows=next.sheets.find(s=>s.properties.sheetId===q.sheetId).data[0].rowData;
    if(request.repeatCell){
     assert.equal(x.fields,'userEnteredFormat.numberFormat');
     assert.equal(q.endRowIndex-q.startRowIndex,6);
     assert.deepEqual([q.startColumnIndex,q.endColumnIndex],[0,1]);
     for(let j=q.startRowIndex;j<q.endRowIndex;j++) rows[j].values[0].userEnteredFormat=clone(x.cell.userEnteredFormat);
    }else{
     assert.equal(x.fields,'userEnteredValue');
     assert.equal(q.columnIndex,i===0?0:6);
     x.rows.forEach(({values},k)=>{
      const d=rows[q.rowIndex+k]??={values:[]};
      assert.equal(values.length,i===0?6:5);
      values.forEach((cell,c)=>{
       const field=d.values[q.columnIndex+c]??={};
       field.userEnteredValue=clone(cell.userEnteredValue);
      });
     });
    }
   });
   if(o.mixed)next.sheets[1].data[0].rowData[1]=clone(before.sheets[1].data[0].rowData[1]);
   book=next;
   if(o.afterThrow)throw Error('committed with lost response');
  }
 };
 return {run:(packet=issuer)=>bind({target,control,sheets,clock:()=>now})({issuer:packet}),
  state:()=>({before,book,writes,last,revCalls,journal,backup})};
}
let count=0;
for(const opt of [{},{afterThrow:true}]){
 const x=fake(opt);assert.equal((await x.run()).phase,'VERIFIED');
 const {book,before,last,backup,journal}=x.state();
 assert.deepEqual(last[0].updateCells.rows.map(r=>r.values[3].userEnteredValue.numberValue),[16260,16450,17315,17570,17595,17460]);
 assert.deepEqual(book.sheets[1].data[0].rowData.at(-1),before.sheets[1].data[0].rowData.at(-1));
 assert.equal(book.sheets[1].data[0].rowData[5].values[10].userEnteredValue.stringValue,'ISSUER_PUBLISHED_CLOSE_CARRY@2026-01-16');
 assert.equal(book.sheets[1].data[0].rowData[1].values[11].userEnteredValue.stringValue,'saved-at');
 assert.equal(backup.book[0].rows[8][0].numberFormat.type,'NUMBER');
 assert.equal(journal.revision,'50');assert.equal((await x.run()).phase,'ALREADY_VERIFIED');
 assert.equal(x.state().writes,1);assert.equal(x.state().revCalls,1);count++;
}
for(const [opts,phase] of [[{beforeThrow:true},'HOLD_PREIMAGE_ONLY'],[{mixed:true},'HOLD_MIXED_OR_DRIFTED'],
 [{sealLost:true},'HOLD_APPLIED_NOT_COMPLETE'],[{badRevision:true},'HOLD_APPLIED_NOT_COMPLETE'],
 [{revLost:true},'HOLD_APPLIED_NOT_COMPLETE'],[{readLost:true},'HOLD_READBACK_UNVERIFIED']]){
 const x=fake(opts);
 assert.equal((await x.run()).phase,phase);
 const next=await x.run();
 if(opts.revLost||opts.readLost)assert.equal(next.phase,'VERIFIED');
 if(opts.beforeThrow||opts.mixed)assert.equal(x.state().revCalls,0);
 assert.equal(next.submitted,0);assert.equal(x.state().writes,1);count++;
}
for(const [opts,key] of [[{denied:true},'LIVE_FENCE_UNPROVEN'],[{editors:true},'LIVE_FENCE_UNPROVEN'],
 [{writers:true},'LIVE_FENCE_UNPROVEN'],[{coverage:true},'LIVE_FENCE_UNPROVEN'],[{moved:true},'LIVE_FENCE_MOVED'],
 [{planDenied:true},'PLAN_NOT_AUTHORIZED'],[{spill:true},'SNAPSHOT_IDENTIFIER_FORMULA'],[{noRoom:true},'PRICE_CAPACITY'],[{badBackup:true},'BACKUP_UNVERIFIED'],[{drift:true},'PREIMAGE_MOVED'],
 [{missingReceipt:true},'RECEIPT_UNVERIFIED'],[{formula:true},'SNAPSHOT_FORMULA_OR_DUPLICATE'],
 [{codeFormula:true},'SNAPSHOT_IDENTIFIER_FORMULA'],[{dupe:true},'SNAPSHOT_FORMULA_OR_DUPLICATE'],
 [{conflict:true},'PRICE_CONFLICT']]){
 const x=fake(opts);await assert.rejects(()=>x.run(),new RegExp(key));assert.equal(x.state().writes,0);count++;
}
{
 const x=fake();await assert.rejects(()=>x.run({...issuer,source:'https://example.invalid/'}),/KODEX_JAN_SCOPE_ISSUER/);
 assert.equal(x.state().writes,0);count++;
}
console.log('ETF Sheets v4 isolated adapter: '+count+' cases passed; no real calls');
