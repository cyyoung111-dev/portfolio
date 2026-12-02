// Safe operational telemetry for the *actual* prepared Telegram message.
// Log only IDs, expected dates and approved source categories. Never log
// prices, message bodies, NH/GAS/Telegram credentials, or account data.
import {MORNING_SERIES,expectedMorningDate} from './telegram-morning-report.mjs';

// Display labels intentionally omit the primary NH provider. Only these
// fixed instrument IDs may carry an unlabelled primary-source row; every
// supplemental provider must retain an explicit visible reference marker.
const SOURCE_LABELS=Object.freeze({
 'KRX':'KRX_OFFICIAL',
 '자료원장 참고':'MARKET_MASTER',
 'FDR 참고':'FDR_KRX_CACHE',
 'Yahoo 참고':'YAHOO_DAILY_REFERENCE',
 'Yahoo 일봉 대체':'YAHOO_US_INDEX_FALLBACK',
 'CBOE 참고':'CBOE_VIX_DAILY'
});
const PRIMARY_SOURCE_BY_ID=Object.freeze({
 SPX:'NH_INDEX_DAILY',NASDAQ:'NH_INDEX_DAILY',NDX:'NH_INDEX_DAILY',
 SAMSUNG:'NH_REGULAR_CLOSE',SKHYNIX:'NH_REGULAR_CLOSE',
 NVDA:'NH_REGULAR_CLOSE',MU:'NH_REGULAR_CLOSE'
});
export function inspectMorningMessage(date,message,{now=new Date(date+'T07:40:00+09:00')}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))
  ||!(now instanceof Date)||!Number.isFinite(now.getTime())
  ||typeof message!=='string')return null;
 const lines=message.split('\n');
 const qcLine=lines.find(x=>x.startsWith('■ QC: 기준 거래일과 일치한 일봉 '));
 const qc=/^■ QC: 기준 거래일과 일치한 일봉 (\d+)\/(\d+) · 야간선물 (확보|미확보)$/.exec(qcLine||'');
 if(!qc||Number(qc[2])!==MORNING_SERIES.length)return null;
 const statuses=[],sourceCounts={};
 for(const item of MORNING_SERIES){
  const fields=lines.filter(line=>line.startsWith(item.label+': '));
  const expected=expectedMorningDate(item.id,date,now);
  if(fields.length!==1||!expected){
   statuses.push({id:item.id,status:'NO_VERIFIED_ROW',expectedDate:expected});continue;
  }
  const line=fields[0];
  const bracket=/\[([0-9]{4}-[0-9]{2}-[0-9]{2})(?: · (.+))?\]$/.exec(line);
  const source=bracket?(bracket[2]?SOURCE_LABELS[bracket[2]]:PRIMARY_SOURCE_BY_ID[item.id]):null;
  if(line.includes('미확보')||!bracket||bracket[1]!==expected||!source||(source==='CBOE_VIX_DAILY'&&item.id!=='VIX')
    ||(source==='YAHOO_US_INDEX_FALLBACK'&&!['SPX','NASDAQ','NDX'].includes(item.id))){
   const reason=line.includes('미확보')?'NO_VERIFIED_ROW'
    :!bracket?'DATE_OR_SOURCE_MISSING'
    :bracket[1]!==expected?'SESSION_DATE_MISMATCH':'SOURCE_UNVERIFIED';
   statuses.push({id:item.id,status:reason,expectedDate:expected});continue;
  }
  statuses.push({id:item.id,status:'VERIFIED',expectedDate:expected,source});
  sourceCounts[source]=(sourceCounts[source]||0)+1;
 }
 const actual=statuses.filter(x=>x.status==='VERIFIED').length;
 // Do not publish misleading telemetry if formatter's QC disagrees with the
 // displayed message (e.g. bad Treasury yield unit, malformed source/date).
 const consistent=Number(qc[1])===actual;
 return {
  schemaVersion:1,verified:actual,total:MORNING_SERIES.length,
  status:consistent?'MATCHED_FORMATTED_QC':'QC_MISMATCH',
  missing:statuses.filter(x=>x.status!=='VERIFIED').map(x=>({id:x.id,expectedDate:x.expectedDate,reason:x.status})),
  sourceCounts,nhIndexCoverage:{primary:statuses.filter(x=>['SPX','NASDAQ','NDX'].includes(x.id)&&x.source==='NH_INDEX_DAILY').length,
   fallback:sourceCounts.YAHOO_US_INDEX_FALLBACK||0,total:3},
  nhNightReference:qc[3]==='확보'?'VERIFIED':'NOT_VERIFIED',
  // Never construe a later audit as on-time market availability.
  observedInActualPrepare:true
 };
}
