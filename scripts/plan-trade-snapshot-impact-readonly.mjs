// Offline only: compute exact ledger impact before considering a repair.
// This does not move an existing queue cursor or assert Snapshot completion.
import {inspectTradeV2Proposal,tradeV2RowHash} from './trade-ledger-v2-oracle.mjs';

function isDay(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const t=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s;
}
export function planTradeSnapshotImpact({before,after,intents,expectedRevision,pendingFrom='',latestSnapshotDate=''}){
  const fail=errorCode=>({ok:false,errorCode,originalDataWritten:false});
  if((pendingFrom&&!isDay(pendingFrom))||(latestSnapshotDate&&!isDay(latestSnapshotDate)))
    return fail('SNAPSHOT_IMPACT_INVALID_BOUNDARY');
  if(!Array.isArray(before)||!Array.isArray(after)||[...before,...after].some(t=>!isDay(t?.date)))
    return fail('SNAPSHOT_IMPACT_INVALID_TRADE_DATE');
  let proof;
  try{proof=inspectTradeV2Proposal({before,after,intents,expectedRevision});}
  catch{return fail('SNAPSHOT_IMPACT_INVALID_TRADE_DATA');}
  if(!proof.ok)return fail(proof.errorCode);
  const days=rows=>{
    const map=new Map();
    for(const row of rows){
      if(!map.has(row.date))map.set(row.date,[]);
      map.get(row.date).push(tradeV2RowHash(row));
    }
    return map;
  };
  const old=days(before),next=days(after);
  const changedTradeDates=[...new Set([...old.keys(),...next.keys()])].sort()
    .filter(date=>JSON.stringify(old.get(date)||[])!==JSON.stringify(next.get(date)||[]));
  // Cross-date physical sorting alone is not a valuation change. Preserve
  // same-date ledger order (e.g. split versus sell), even with unchanged IDs.
  const tradeImpactFrom=changedTradeDates[0]||'';
  const affectedDatesKnown=!!latestSnapshotDate;
  const snapshotImpact=tradeImpactFrom&&affectedDatesKnown&&tradeImpactFrom<=latestSnapshotDate
    ?{from:tradeImpactFrom,to:latestSnapshotDate}:null;
  // Report the existing cursor as-is. A narrower new impact is not evidence
  // that old dates can be skipped, nor that another writer may be launched.
  return {ok:true,changedTradeDates,tradeImpactFrom,snapshotImpact,affectedDatesKnown,
    existingPendingFrom:pendingFrom,queueWasChanged:false,originalDataWritten:false};
}
