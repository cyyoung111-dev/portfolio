// Morning-only transport. The web cache client, Telegram send path and sourced
// prices are unchanged. Logs carry only allowlisted categorical outcomes.
import cache from '../src/web/domain/market/domestic_index_eod.js';

export const MORNING_DOMESTIC_IDS=Object.freeze(['KOSPI','KOSDAQ','KOSPI200']);
const API='https://api.github.com/repos/FinanceData/fdr_krx_data_cache';
const RAW='https://raw.githubusercontent.com/FinanceData/fdr_krx_data_cache';
const PER_ATTEMPT=2400;
const TOTAL_READ=7500;
const TRANSPORT_STATUSES=['DENIED_OR_LIMITED','SERVICE_UNAVAILABLE','HTTP_UNAVAILABLE','TIMEOUT','TRANSPORT_ERROR','BODY_INVALID'];
export const MORNING_DOMESTIC_STATUSES=Object.freeze([
 'VERIFIED','EXPECTED_CLOSE_MISSING','PRIOR_CLOSE_MISSING','BOTH_CLOSES_MISSING',
 'EXPECTED_CLOSE_UNVERIFIED','PRIOR_CLOSE_UNVERIFIED','BOTH_CLOSES_UNVERIFIED',
 'SESSION_UNVERIFIED','PROVENANCE_INVALID','CSV_INVALID',
 ...['METADATA','CSV'].flatMap(phase=>TRANSPORT_STATUSES.map(reason=>phase+'_'+reason))
]);
class ReadIssue extends Error {
 constructor(status,retryable=false){super(status);this.retryable=retryable;}
}
async function readWithin(fetchImpl,url,headers,phase,kind,deadline) {
 const ms=Math.floor(Math.min(PER_ATTEMPT,deadline-performance.now()));
 if(ms<=0)throw new ReadIssue(phase+'_TIMEOUT');
 const ctrl=new AbortController();
 let timer,body=false;
 try {
  return await Promise.race([
   new Promise((_,reject)=>{timer=setTimeout(()=>{
    reject(new ReadIssue(phase+'_TIMEOUT',true));ctrl.abort();
   },ms);}),
   (async()=>{
    const response=await fetchImpl(url,{method:'GET',headers,redirect:'error',signal:ctrl.signal});
    if(response?.ok!==true){
     const n=response?.status;
     if(n===403||n===429)throw new ReadIssue(phase+'_DENIED_OR_LIMITED',true);
     if(n>=500&&n<=599)throw new ReadIssue(phase+'_SERVICE_UNAVAILABLE',true);
     throw new ReadIssue(phase+'_HTTP_UNAVAILABLE',phase==='CSV'&&n===404);
    }
    body=true;
    return await response[kind]();
   })()
  ]);
 }catch(e){
  if(e instanceof ReadIssue)throw e;
  throw new ReadIssue(phase+(body?'_BODY_INVALID':'_TRANSPORT_ERROR'),!body);
 }finally{clearTimeout(timer);}
}
function authHeaders(githubToken,accept){
 return {...(githubToken?{authorization:'Bearer '+githubToken}:{}),accept};
}
async function readYear(id,year,{fetchImpl,observed,githubToken,deadline}){
 const path='data/index/year_'+cache.SYMBOLS[id]+'/'+year+'.csv';
 const provenance=new URL(API+'/commits');
 provenance.searchParams.set('path',path);
 provenance.searchParams.set('per_page','1');
 provenance.searchParams.set('until',observed.toISOString());
 let metadataRetry=false,csvFallback=false,metadata,csv;
 try {
  metadata=await readWithin(fetchImpl,provenance.href,authHeaders(null,'application/vnd.github+json'),
   'METADATA','json',deadline);
 }catch(e){
  if(!e.retryable||!githubToken)throw e;
  // Only the fixed public metadata endpoint receives the existing same-host
  // workflow token. Never send it to raw.githubusercontent.com or follow a redirect.
  metadataRetry=true;
  try{
   metadata=await readWithin(fetchImpl,provenance.href,authHeaders(githubToken,'application/vnd.github+json'),
    'METADATA','json',deadline);
  }catch(last){last.metadataRetry=true;throw last;}
 }
 const revision=metadata?.[0]?.sha,stamp=metadata?.[0]?.commit?.committer?.date;
 if(!Array.isArray(metadata)||metadata.length!==1||!/^[a-f0-9]{40}$/.test(revision||'')
   ||typeof stamp!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(stamp)
   ||!cache.validDate(stamp.slice(0,10))
   ||!Number.isFinite(Date.parse(stamp))||Date.parse(stamp)>observed.getTime())throw new ReadIssue('PROVENANCE_INVALID');
 try {
  csv=await readWithin(fetchImpl,RAW+'/'+revision+'/'+path,{accept:'text/csv'},'CSV','text',deadline);
 }catch(e){
  if(!e.retryable)throw e;
  const exact=new URL(API+'/contents/'+path);
  exact.searchParams.set('ref',revision);
  csvFallback=true;
  try{
   csv=await readWithin(fetchImpl,exact.href,
    authHeaders(githubToken,'application/vnd.github.raw+json'),'CSV','text',deadline);
  }catch(last){last.metadataRetry=metadataRetry;last.csvFallback=true;throw last;}
 }
 let rows;
 try{rows=cache.parseYearCsv(csv,year);}catch{throw new ReadIssue('CSV_INVALID');}
 return {rows,stamp,metadataRetry,csvFallback};
}
export async function loadMorningDomesticEod(expected,prior,{fetchImpl=fetch,now=()=>new Date(),githubToken}={}){
 const observed=now();
 const valid=cache.validDate(expected)&&cache.validDate(prior)&&expected>prior
   &&observed instanceof Date&&Number.isFinite(observed.getTime());
 const years=valid?[...new Set([prior.slice(0,4),expected.slice(0,4)])].map(Number):[];
 const deadline=performance.now()+TOTAL_READ;
 return Promise.all(MORNING_DOMESTIC_IDS.map(async id=>{
  if(!valid)return {id,status:'SESSION_UNVERIFIED'};
  try{
   const sources=await Promise.all(years.map(year=>readYear(id,year,{fetchImpl,observed,githubToken,deadline})));
   const find=day=>{
    const src=sources[years.indexOf(Number(day.slice(0,4)))];
    const exact=src.rows.find(r=>r.date===day);
    if(!exact)return {state:'MISSING'};
    return cache.approvedRows([exact],src.stamp,expected).length
      ?{state:'VERIFIED',value:exact.value}:{state:'UNVERIFIED'};
   };
   const current=find(expected),previous=find(prior);
   const extra={metadataRetry:sources.some(s=>s.metadataRetry),csvFallback:sources.some(s=>s.csvFallback)};
   if(current.state!=='VERIFIED'||previous.state!=='VERIFIED'){
    const status=current.state===previous.state?'BOTH_CLOSES_'+current.state:current.state!=='VERIFIED'
      ?'EXPECTED_CLOSE_'+current.state:'PRIOR_CLOSE_'+previous.state;
    return {id,status,expected,prior,...extra,currentStatus:current.state,priorStatus:previous.state};
   }
   return {id,status:'VERIFIED',expected,prior,...extra,currentStatus:'VERIFIED',priorStatus:'VERIFIED',
    value:current.value,previousClose:previous.value};
  }catch(e){
   const status=e instanceof ReadIssue&&MORNING_DOMESTIC_STATUSES.includes(e.message)
    ?e.message:'PROVENANCE_INVALID';
   return {id,status,expected,prior,
    ...(e?.metadataRetry===true?{metadataRetry:true}:{}),...(e?.csvFallback===true?{csvFallback:true}:{})};
  }
 }));
}

// Re-project diagnostic at the caller boundary. Dates, flags and exact
// allowlisted enums only; no prices, bodies, URLs, auth or exception text.
export function safeMorningDomesticDiagnostics(results){
 const seen=new Set();
 const states=['MISSING','UNVERIFIED','VERIFIED'];
 if(!Array.isArray(results))return [];
 return results.slice(0,3).flatMap(row=>{
  if(!MORNING_DOMESTIC_IDS.includes(row?.id)||seen.has(row.id)
   ||!MORNING_DOMESTIC_STATUSES.includes(row.status))return [];
  seen.add(row.id);
  return [{id:row.id,status:row.status,
   ...(cache.validDate(row.expected)?{expected:row.expected}:{}),
   ...(cache.validDate(row.prior)?{prior:row.prior}:{}),
   ...(typeof row.metadataRetry==='boolean'?{metadataRetry:row.metadataRetry}:{}),
   ...(typeof row.csvFallback==='boolean'?{csvFallback:row.csvFallback}:{}),
   ...(states.includes(row.currentStatus)?{currentStatus:row.currentStatus}:{}),
   ...(states.includes(row.priorStatus)?{priorStatus:row.priorStatus}:{})}];
 });
}
