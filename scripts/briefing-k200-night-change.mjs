import {krxSessionStatus} from './krx-session-calendar.mjs';
// K200 night delta must compare the same listed futures CONTRACT to the prior
// regular DAY-session SETTLEMENT. It MUST NOT compare against KOSPI200 spot,
// previous night last trade, another contract month or an indicative close.
// No provider is connected here. An absent verified baseline means no delta.
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)
 &&Number.isFinite(Date.parse(d+'T00:00:00Z'))
 &&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const tick=x=>typeof x==='number'&&Number.isFinite(x)&&x>0
 &&Math.abs(x*20-Math.round(x*20))<1e-7;
export function verifiedK200NightChange(reference,baseline,{date}={}){
 if(!day(date)||reference?.source!=='NH'||reference.kind!=='REFERENCE'
  ||reference.tradingDate!==date||reference.officialClose!==false
  ||reference.sourceUpdatedAt!==date+'T06:00:00+09:00'
  ||!/^K[A-Z0-9]{8}$/.test(reference.contract||'')
  ||!/^20\d\d-(?:03|06|09|12)$/.test(reference.contractMonth||'')
  ||!tick(reference.value))return null;
 if(baseline?.source!=='KRX_OFFICIAL'||baseline?.status!=='FINAL'
  ||baseline?.priceType!=='SETTLEMENT'||baseline?.market!=='KRX'
  ||baseline?.session!=='DAY'||baseline?.instrument!=='KOSPI200_FUTURE'
  ||baseline.contract!==reference.contract
  ||baseline.contractMonth!==reference.contractMonth
  ||!day(baseline.tradingDate)||baseline.tradingDate>=date
  ||!tick(baseline.value))return null;
 const gapDays=(Date.parse(date+'T00:00:00Z')-Date.parse(baseline.tradingDate+'T00:00:00Z'))/86400000;
 if(gapDays<1||gapDays>4)return null;
 // Reject a 4-day gap when the last session is not verifiable in source;
 // holidays cannot be guessed by comparing dates alone. Only 1 day is
 // supported pending KRX trade-calendar validation for weekends/holidays.
 if(gapDays!==1)return null;
 const pt=Math.round((reference.value-baseline.value)*20)/20;
 const percent=pt/baseline.value*100;
 if(!Number.isFinite(percent)||Math.abs(percent)>30)return null;
 return Object.freeze({points:pt,percent,
  settlement:baseline.value,settlementDate:baseline.tradingDate,
  nightValue:reference.value,contract:reference.contract});
}
export function formatK200NightChange(delta){
 if(!delta)return null;
 const s=n=>(n>=0?'+':'')+n.toFixed(2);
 return '전일 동일 월물 정산가 '+delta.settlement.toFixed(2)
  +'pt ['+delta.settlementDate+' KRX] 대비 '
  +s(delta.points)+'pt ('+s(delta.percent)+'%)'
  +' · 야간 마지막 체결 기준';
}

// A separate night-to-night measure, not a settlement-based market return.
// Compare only the immediately preceding KRX trading day, same NH contract,
// exact 06:00 reference, and an independently authenticated capture artifact.
export function priorK200NightDate(date){
 if(!day(date)||krxSessionStatus(date)!=='OPEN')return null;
 const cursor=new Date(date+'T00:00:00Z');
 for(let i=0;i<12;i++){
  cursor.setUTCDate(cursor.getUTCDate()-1);
  const candidate=cursor.toISOString().slice(0,10);
  const status=krxSessionStatus(candidate);
  if(status==='UNKNOWN')return null;
  if(status==='OPEN')return candidate;
 }
 return null;
}
const validNight=(row,date)=>{
 const received=Date.parse(row?.receivedAt);
 return row?.source==='NH'&&row.kind==='REFERENCE'&&row.tradingDate===date
  &&row.officialClose===false&&row.sourceUpdatedAt===date+'T06:00:00+09:00'
  &&row.clock==='06:00:00'&&/^K[A-Z0-9]{8}$/.test(row.contract||'')
  &&/^20\d\d-(?:03|06|09|12)$/.test(row.contractMonth||'')
  &&tick(row.value)&&Number.isFinite(received)
  &&received>=Date.parse(date+'T07:30:00+09:00')
  &&received<Date.parse(date+'T08:00:00+09:00');
};
export function verifiedK200PriorNightChange(reference,baseline,{date}={}){
 const prior=priorK200NightDate(date);
 if(!prior||!validNight(reference,date)||!validNight(baseline,prior)
  ||reference.contract!==baseline.contract||reference.contractMonth!==baseline.contractMonth)return null;
 const points=Math.round((reference.value-baseline.value)*20)/20;
 const percent=points/baseline.value*100;
 if(!Number.isFinite(percent)||Math.abs(percent)>30)return null;
 return Object.freeze({points,percent,priorValue:baseline.value,priorDate:prior,
  contract:reference.contract});
}
export function formatK200PriorNightChange(delta){
 if(!delta)return null;
 const signed=n=>(n>=0?'+':'')+n.toFixed(2);
 return '전일 야간 06:00 '+delta.priorValue.toFixed(2)+'pt ['+delta.priorDate
  +' · NH 동일 월물] 대비 '+signed(delta.points)+'pt ('+signed(delta.percent)
  +'%) · 야간끼리 비교, 정산가 기준 아님';
}
export async function loadPriorK200Night(date,{load,token,repository,fetchImpl,now=()=>new Date()}={}){
 const prior=priorK200NightDate(date);
 if(!prior||typeof load!=='function'||!token)return null;
 // Read only existing, authenticated capture/prefetch artifacts. No fresh NH
 // request, no historical scrape, no token issuance, no delay to SEND.
 const deadline=AbortSignal.timeout(6000);
 const boundedFetch=(url,opts={})=>fetchImpl(url,{...opts,
  signal:opts.signal?AbortSignal.any([opts.signal,deadline]):deadline});
 const rows=await Promise.all([false,true].map(async prefetch=>{
  try{return await load(prior,{token,repository,fetchImpl:boundedFetch,now,prefetch});}
  catch{return null;}
 }));
 if(deadline.aborted)return null;
 const valid=rows.filter(row=>validNight(row,prior));
 if(!valid.length)return null;
 if(valid.some(row=>row.contract!==valid[0].contract
  ||row.contractMonth!==valid[0].contractMonth||row.value!==valid[0].value))return null;
 return valid[0];
}
