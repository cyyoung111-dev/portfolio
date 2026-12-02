import {MORNING_SERIES,expectedMorningDate} from './telegram-morning-report.mjs';
import {validateGasEndpoint} from './nh-gas-proxy.mjs';

// Use the same GAS getBenchmarks NH primary feed as portfolio performance
// comparisons. Unsupported or stale NH indices remain unavailable in the
// primary index block; separate reference-only sources retain their own policy.
const VERIFIED=Object.freeze([
  {id:'SPX',type:'SP500',code:'SPX'},
  {id:'NASDAQ',type:'NASDAQ',code:'COMP'},
  {id:'NDX',type:'NASDAQ100',code:'NDX'},
]);
// Same-run prefetch is already validated against exact NH daily sessions by
// this reader. Revalidate its public row shape before accepting local reuse.
export function validatePrefetchedNhIndexRows(date,rows){
 const expected=expectedMorningDate('SPX',date);
 if(!expected||expected>=date||!Array.isArray(rows)||rows.length>VERIFIED.length)return [];
 const seen=new Set(),accepted=[];
 for(const r of rows){
  const info=MORNING_SERIES.find(x=>VERIFIED.some(v=>v.id===x.id)&&x.symbol===r?.symbol);
  if(!info||seen.has(r.symbol)||r.label!==info.label||r.date!==expected
   ||r.source!=='NH_INDEX_DAILY'||!Number.isFinite(r.value)||r.value<=0
   ||!Number.isFinite(r.previousClose)||r.previousClose<=0
   ||!Number.isFinite(r.changePercent)
   ||Math.abs(r.changePercent-(r.value/r.previousClose-1)*100)>1e-9
   ||Object.keys(r).some(k=>!['label','symbol','date','value','previousClose','changePercent','source'].includes(k)))
   return [];
  seen.add(r.symbol);
  accepted.push({label:info.label,symbol:r.symbol,date:r.date,value:r.value,
   previousClose:r.previousClose,changePercent:r.changePercent,source:r.source});
 }
 return accepted;
}
export async function readNhMorningIndexes(date,{url,token,fetchImpl=fetch,
 prefetch=false,initialRows=[],onDiagnostic=details=>console.log(JSON.stringify(details))}={}){
 // Emit only fixed enums and public index IDs. Never log response bodies,
 // request tokens, endpoint URLs, live prices or private GAS error strings.
 const audit=(status,details={})=>{
  try{onDiagnostic({kind:'NH_MORNING_INDEX_READ',status,...details});}catch{}
 };
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))||!url||!token){audit('CONFIG_MISSING');return [];}
  let endpoint;
  try{endpoint=validateGasEndpoint(url);}catch{audit('ENDPOINT_INVALID');return [];}
  const expected=expectedMorningDate('SPX',date);
  const priorExpected=expected&&expectedMorningDate('SPX',expected);
  if(!expected||expected>=date||!priorExpected){audit('EXPECTED_DATE_INVALID');return [];}
  const from=new Date(expected+'T00:00:00Z');
  from.setUTCDate(from.getUTCDate()-8);
  const body=new URLSearchParams({action:'getBenchmarks',accessToken:token,
    benchmarks:'SP500,NASDAQ,NASDAQ100',
    from:from.toISOString().slice(0,10),to:expected,fresh:'0'});
  // Cached NH index history can lag the prior US close. Refresh only missing
  // verified series; both responses pass identical source/date checks.
  const best=new Map(validatePrefetchedNhIndexRows(date,initialRows).map(r=>[r.symbol,r]));
  const accepted=()=>VERIFIED.map(({id})=>best.get(MORNING_SERIES.find(x=>x.id===id)?.symbol)).filter(Boolean);
  if(best.size===VERIFIED.length){
   audit('PREFETCH_VERIFIED',{verified:VERIFIED.map(x=>x.id),expectedDate:expected});
   return accepted();
  }
  // The existing protected historical NH readback uses a 90s budget.
  // Use that budget once BEFORE 07:40, never extend the delivery-time budget.
  // Normal delivery retains its bounded cached/fresh recovery.
  for(const freshMode of prefetch?['0']:['0','1']){
   body.set('fresh',freshMode);
   const started=Date.now();
   const elapsed=()=>Math.max(0,Math.min(120000,Date.now()-started));
   let response,data;
   try{
    response=await fetchImpl(endpoint,{method:'POST',
      headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
      body,redirect:'follow',signal:AbortSignal.timeout(prefetch?90000:17000)});
   }catch(error){
    audit('NETWORK_OR_PARSE_FAILED',{freshMode,expectedDate:expected,elapsedMs:elapsed(),
      failurePhase:['TimeoutError','AbortError'].includes(error?.name)?'FETCH_TIMEOUT':'FETCH_FAILED'});
    continue;
   }
   if(!response?.ok){audit('HTTP_UNAVAILABLE',{freshMode,expectedDate:expected,elapsedMs:elapsed(),
    httpStatus:Number.isInteger(response?.status)&&response.status>=100&&response.status<=599?response.status:0});continue;}
   try{data=await response.json();}
   catch(error){audit('NETWORK_OR_PARSE_FAILED',{freshMode,expectedDate:expected,elapsedMs:elapsed(),
    failurePhase:['TimeoutError','AbortError'].includes(error?.name)?'BODY_TIMEOUT':'JSON_PARSE_FAILED'});continue;}
   try{
    if(data?.status!=='ok'||!data.series||!data.seriesMeta){audit('GAS_RESPONSE_INVALID',{freshMode,expectedDate:expected,elapsedMs:elapsed()});continue;}
    const found=[],reasons=[];
    for(const {id,type,code} of VERIFIED){
      const info=MORNING_SERIES.find(x=>x.id===id),meta=data.seriesMeta[type],rows=data.series[type];
      if(!info||meta?.source!=='NH_INDEX_DAILY'||meta.providerCode!==code||!Array.isArray(rows)){
        reasons.push({id,reason:'PROVENANCE_OR_SERIES_INVALID'});continue;
      }
      if(rows.length<2||rows.length>400){reasons.push({id,reason:'SERIES_LENGTH_INVALID'});continue;}
      const usable=rows.filter(x=>x?.source==='NH_INDEX_DAILY'
        &&x.sourceDate===x.date&&x.status==='CONFIRMED'
        &&x.priceType==='REGULAR_CLOSE'
        &&/^\d{4}-\d{2}-\d{2}$/.test(String(x.date||''))
        &&x.date<=expected&&Number.isFinite(x.value)&&x.value>0)
        .sort((a,b)=>a.date.localeCompare(b.date));
      // Reject malformed rows rather than laundering them as NH confirmed.
      if(usable.length!==rows.length||new Set(usable.map(x=>x.date)).size!==rows.length){
        reasons.push({id,reason:'ROW_SCHEMA_OR_DUPLICATE'});continue;
      }
      const last=usable.at(-1),previous=usable.at(-2);
      if(last.date!==expected||!previous||previous.date!==priorExpected){
        reasons.push({id,reason:last.date!==expected?'EXPECTED_CLOSE_UNAVAILABLE':'PRIOR_CLOSE_UNAVAILABLE'});continue;
      }
      found.push({label:info.label,symbol:info.symbol,date:expected,value:last.value,
        previousClose:previous.value,changePercent:(last.value/previous.value-1)*100,source:'NH_INDEX_DAILY'});
    }
    audit(found.length===VERIFIED.length?'ALL_VERIFIED':'PARTIAL_OR_MISSING',
      {verified:found.map(x=>VERIFIED.find(v=>MORNING_SERIES.find(y=>y.id===v.id)?.symbol===x.symbol)?.id).filter(Boolean),
       missing:reasons,expectedDate:expected,freshMode,elapsedMs:elapsed()});
    // Retain independently verified cached series when refresh is partial.
    // A verified fresh observation supersedes its own cached series only;
    // never combine a close and a comparison from different responses.
    for(const row of found)best.set(row.symbol,row);
    if(best.size===VERIFIED.length)return accepted();
   }catch{audit('NETWORK_OR_PARSE_FAILED',{freshMode,expectedDate:expected,elapsedMs:elapsed(),failurePhase:'VALIDATION_FAILED'});}
  }
  return accepted();
}
