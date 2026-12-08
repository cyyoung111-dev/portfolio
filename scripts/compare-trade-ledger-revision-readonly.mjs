import {createHash} from 'node:crypto';
import {normalizeReceiptCode} from '../src/web/core/receipt-identity-standalone.mjs';

// Pure comparator. Caller must independently pin the workbook, exact sheet,
// full A:N used range and two unformatted reads. This file performs no I/O.
const headers=['날짜','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형','메모','비율','단주정산','외화단가','매입환율','거래ID'];
const numberFields=new Set([5,6,9,10,11,12]);
const blank=v=>v===null||v===undefined||v==='';
const epoch=Date.UTC(1899,11,30);
function day(v){
  if(Number.isInteger(v)&&v>=1&&v<2958466)return new Date(epoch+v*86400000).toISOString().slice(0,10);
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error('UNSUPPORTED_DATE');
  const d=new Date(v+'T00:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)throw Error('INVALID_DATE');
  return v;
}
export function physicalTradeLedgerDigest(values){
  if(!Array.isArray(values)||values.length<1||values.length>10001
      ||JSON.stringify(values[0])!==JSON.stringify(headers))throw Error('LEDGER_SCHEMA_UNVERIFIED');
  const seen=new Set();
  const canonical=values.slice(1).map(r=>{
    if(!Array.isArray(r)||r.length!==14||typeof r[13]!=='string'
        ||!/^(tr|srv)_[A-Za-z0-9_-]{6,128}$/.test(r[13])||seen.has(r[13])
        ||blank(r[1])||blank(r[3])||blank(r[5])||blank(r[6]))throw Error('LEDGER_ROW_UNVERIFIED');
    seen.add(r[13]);
    return [r[13],...r.slice(0,13).map((v,i)=>{
      if(i===0)return day(v);
      if(blank(v))return '';
      if(i===4) {
        const code=normalizeReceiptCode(v);
        if(!code)throw Error('LEDGER_CODE_UNVERIFIED');
        return code;
      }
      if(numberFields.has(i)){
        if(!['number','string'].includes(typeof v)||String(v).trim()===''||!Number.isFinite(Number(v)))
          throw Error('LEDGER_NUMBER_UNVERIFIED');
        return Number(v); // do not convert physical zero to blank
      }
      if(typeof v!=='string')throw Error('LEDGER_TEXT_UNVERIFIED');
      return v;
    })];
  });
  return createHash('sha256').update(JSON.stringify(canonical),'utf8').digest('hex');
}
export function compareTradeLedgerRevision({expected,first,second}={}){
  if(typeof expected!=='string'||!/^[0-9a-f]{64}$/.test(expected))return {state:'INVALID_TARGET'};
  try{
    const a=physicalTradeLedgerDigest(first),b=physicalTradeLedgerDigest(second);
    if(a!==b)return {state:'UNSTABLE_SOURCE'};
    return {state:a===expected?'MATCHED_CURRENT_LEDGER':'DIFFERENT_CURRENT_LEDGER'};
  }catch(_){return {state:'UNVERIFIED_SOURCE'};}
}
