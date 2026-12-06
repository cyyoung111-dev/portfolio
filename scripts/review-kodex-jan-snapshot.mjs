/** Scoped offline plan only. No connector, input file reader, or mutation entry point. */
import {createHash} from 'node:crypto';
const TICKER='102970', FID='2ETF15';
const URL='https://www.samsungfund.com/api/v1/kodex/product-earning/2ETF15.do?srchTerm=12';
const TAG='ISSUER_PUBLISHED_CLOSE';
const EXPECTED=Object.freeze({
 '2026-01-09':16115,'2026-01-12':16260,'2026-01-13':16450,'2026-01-14':16910,
 '2026-01-15':17315,'2026-01-16':17570,'2026-01-19':17595,'2026-01-20':17460,
 '2026-01-21':17150,'2026-01-22':17515,'2026-01-23':18765
});
const TRADES=['2026-01-12','2026-01-13','2026-01-15','2026-01-16','2026-01-19','2026-01-20'];
const TARGET=Object.freeze({
 '2026-01-12': ['2026-01-09','2026-01-12'],
 '2026-01-13': ['2026-01-09','2026-01-13'],
 '2026-01-15': ['2026-01-14','2026-01-15'],
 '2026-01-16': ['2026-01-14','2026-01-16'],
 '2026-01-17': ['2026-01-14','2026-01-16'],
 '2026-01-18': ['2026-01-14','2026-01-16'],
 '2026-01-19': ['2026-01-14','2026-01-19'],
 '2026-01-20': ['2026-01-14','2026-01-20']
});
const TARGET_DATES=Object.keys(TARGET);
const safeSources=new Set(['KRX','KRX_OFFICIAL','KRX_OTP',TAG]);
const previewHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const check=(ok,why)=>{if(!ok)throw Error('KODEX_JAN_SCOPE_'+why)};
function requireIssuer(packet){
 check(packet?.source===URL&&packet?.ticker===TICKER&&packet?.issuerProductId===FID&&
   packet?.sourceClass==='ISSUER_PUBLISHED_MARKET_CLOSE'&&packet?.sourceIsExchangeFeed===false&&
   Array.isArray(packet.rows)&&packet.rows.length===11,'ISSUER');
 const out=new Map();
 for(const r of packet.rows){
  check(typeof r?.date==='string'&&/^\d{8}$/.test(r.date)&&Number.isSafeInteger(r.marketClose),'ISSUER_ROW');
  const d=r.date.slice(0,4)+'-'+r.date.slice(4,6)+'-'+r.date.slice(6);
  check(!out.has(d)&&EXPECTED[d]===r.marketClose,'ISSUER_DATE_PRICE_OR_DUPLICATE');
  out.set(d,r.marketClose);
 }
 check(Object.keys(EXPECTED).every(d=>out.has(d)),'ISSUER_INCOMPLETE');
 return out;
}

const rate=(pnl,cost)=>Number(((pnl/cost)*100).toFixed(2));
export function prepareKodexJanPreview({issuer,priceRows,snapshotRows}={}){
 const proof=requireIssuer(issuer);
 check(Array.isArray(priceRows)&&Array.isArray(snapshotRows),'INPUT');
 const priceInserts=[], snapshots=[], anchors=[];
 for(const date of Object.keys(EXPECTED)){
  const entries=priceRows.filter(x=>String(x?.code)===TICKER&&x.date===date);
  check(entries.length<=1,'PRICE_DUPLICATE');
  const current=entries[0];
  if(current)check(current.price===proof.get(date)&&safeSources.has(current.source),'PRICE_CONFLICT');
  else if(TRADES.includes(date))priceInserts.push({date,code:TICKER,price:proof.get(date),source:TAG});
  else {
   // Outside correction scope. Exact snapshot proof is required instead.
   const items=snapshotRows.filter(r=>r?.[0]===date&&String(r[1])===TICKER);
   check(items.length===1&&items[0][6]===proof.get(date)&&safeSources.has(items[0][10]),'ANCHOR_MISSING');
  }
  if(!TRADES.includes(date))anchors.push({date,price:proof.get(date)});
 }
 for(const date of TARGET_DATES){
  const rows=snapshotRows.filter(r=>r?.[0]===date&&String(r[1])===TICKER);
  check(rows.length===1&&rows[0].length===12,'SNAPSHOT_CARDINALITY');
  const row=rows[0];
  const [prior,closingDate]=TARGET[date];
  const oldPrice=proof.get(prior), closing=proof.get(closingDate);
  const [qty,cost]=[row[3],row[5]];
  check(qty===1&&Number.isSafeInteger(cost)&&cost>0&&row[4]===cost&&row[6]===oldPrice&&row[7]===oldPrice*qty&&
    row[8]===row[7]-cost&&row[9]===rate(row[8],cost)&&row[10]==='KRX_CARRY@'+prior,'SNAPSHOT_PREIMAGE');
  if(date!==closingDate){
   check((date==='2026-01-17'||date==='2026-01-18')&&closingDate==='2026-01-16','WEEKEND');
  }
  const priceRecord=priceRows.find(x=>String(x?.code)===TICKER&&x.date===closingDate);
  const source=priceRecord?.source??TAG;
  const next=row.slice();
  next[6]=closing; next[7]=Math.round(closing*qty); next[8]=next[7]-cost; next[9]=rate(next[8],cost);
  next[10]=source+(date===closingDate?'':'_CARRY@'+closingDate);
  check(next.slice(0,6).every((x,i)=>x===row[i])&&next[11]===row[11],'UNCHANGED_FIELDS');
  snapshots.push({date,closingDate,code:TICKER,expectedPreimageHash:previewHash(row),before:row.slice(),after:next});
 }
 return {kind:'ISSUER_CLOSE_DRY_RUN_ONLY',mode:'OFFLINE',targetCode:TICKER,priceInserts,snapshots,anchors,
  issuerIsExchangeFeed:false,deployAuthorized:false,readyForLiveWrite:false,liveCalls:0,
  priceWrites:0,snapshotWrites:0,navWrites:0,queueWrites:0};
}
