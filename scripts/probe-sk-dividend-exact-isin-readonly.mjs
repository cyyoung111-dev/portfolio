// Single-date official-source probe. Reads only public FSC services, writes nothing.
import {pathToFileURL} from 'node:url';

const LIST = 'https://apis.data.go.kr/1160100/GetKrxListedInfoService_V2/getItemInfo_V2';
const DIV = 'https://apis.data.go.kr/1160100/GetStocDiviInfoService_V2/getDiviInfo_V2';
const CODE='034730', ISIN='KR7034730002', SIBLING='03473K', DATE='20260401', PAID='20260424';
const size=100, maxPages=5;
const knownErrors=new Set(['ACCESS_UNVERIFIED','PROVIDER_UNAVAILABLE','PROVIDER_RESPONSE_UNVERIFIED',
 'PAGINATION_UNVERIFIED','LISTING_IDENTITY_UNVERIFIED','DIVIDEND_IDENTITY_UNVERIFIED']);
const clean=x=>typeof x==='string'?x.trim():'';
const short=x=>clean(x).replace(/^A(?=[A-Z0-9]{6}$)/,'').toUpperCase();
const exactIsin=x=>/^KR[A-Z0-9]{9}[0-9]$/.test(clean(x));
const crnoOk=x=>/^\d{13}$/.test(clean(x));
const days=x=>clean(x).replace(/-/g,'');
const number=x=>typeof x==='number'?x:/^\d+$/.test(clean(x))?Number(x):NaN;
const amount=x=>typeof x==='number'?x:/^\d+(?:\.\d+)?$/.test(clean(x).replace(/,/g,''))?Number(clean(x).replace(/,/g,'')):NaN;
function stop(code){throw Error(code);}
async function pages(base, filters, key, fetchImpl){
 const out=[], seen=new Set();
 let total=null;
 for(let page=1;page<=maxPages;page++){
  const url=new URL(base);
  for(const [k,v] of Object.entries({serviceKey:key,resultType:'json',numOfRows:String(size),pageNo:String(page),...filters}))url.searchParams.set(k,v);
  let response, payload;
  try{response=await fetchImpl(url.toString(),{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000)});}
  catch{stop('PROVIDER_UNAVAILABLE');}
  if(response?.status===401||response?.status===403)stop('ACCESS_UNVERIFIED');
  if(!response?.ok)stop('PROVIDER_UNAVAILABLE');
  try{
   const raw=await response.text();
   if(typeof raw!=='string'||raw.length>1500000)stop('PROVIDER_RESPONSE_UNVERIFIED');
   payload=JSON.parse(raw)?.response;
  }catch{stop('PROVIDER_RESPONSE_UNVERIFIED');}
  const code=String(payload?.header?.resultCode??'');
  if(!['00','0'].includes(code))stop('PROVIDER_RESPONSE_UNVERIFIED');
  const body=payload?.body, expected=number(body?.totalCount), actual=number(body?.pageNo);
  if(!Number.isSafeInteger(expected)||expected<0||expected>size*maxPages||
     actual!==page||(total!==null&&expected!==total))stop('PAGINATION_UNVERIFIED');
  total=expected;
  const v=body?.items?.item;
  const rows=v==null?[]:Array.isArray(v)?v:[v];
  if(rows.some(x=>!x||typeof x!=='object'||Array.isArray(x))||rows.length>size||
    (!rows.length&&total!==0)||out.length+rows.length>total)stop('PAGINATION_UNVERIFIED');
  const sig=JSON.stringify(rows);
  if(seen.has(sig))stop('PAGINATION_UNVERIFIED');
  seen.add(sig);out.push(...rows);
  if(out.length===total)return out;
 }
 stop('PAGINATION_UNVERIFIED');
}
export async function probeSkDividendExactIsin({serviceKey,fetchImpl=fetch}={}){
 const summary={mode:'READ_ONLY_PUBLIC_FSC',code:CODE,isin:ISIN,recordDate:'2026-04-01',originalDataWritten:false};
 let stage='ACCESS';
 if(typeof serviceKey!=='string'||!serviceKey.trim())return {...summary,stage,outcome:'ACCESS_UNVERIFIED'};
 try {
  const key=serviceKey.trim();
  stage='LISTING';
  const list=await pages(LIST,{isinCd:ISIN,basDt:DATE},key,fetchImpl);
  if(list.length!==1||short(list[0].srtnCd)!==CODE||clean(list[0].isinCd)!==ISIN||
     days(list[0].basDt)!==DATE||!crnoOk(list[0].crno))stop('LISTING_IDENTITY_UNVERIFIED');
  const corp=clean(list[0].crno);
  stage='DIVIDEND';
  // This endpoint has historically been called by issuer registration number.
  // Do not assume it honors an ISIN parameter; qualify the returned rows instead.
  const rows=await pages(DIV,{crno:corp},key,fetchImpl);
  const targetDay=rows.filter(x=>days(x.dvdnBasDt)===DATE);
  if(!targetDay.length)return {...summary,stage,outcome:'TARGET_DATE_UNVERIFIED'};
  let common=0, sibling=0, siblingAmountField=null;
  for(const row of targetDay){
   const id=clean(row.isinCd), sc=short(row.srtnCd);
   if(!exactIsin(id)||clean(row.crno)!==corp)stop('DIVIDEND_IDENTITY_UNVERIFIED');
   if(id===ISIN){
    if(row.srtnCd&&sc!==CODE || days(row.cashDvdnPayDt)!==PAID ||
      amount(row.stckGenrDvdnAmt)!==6500)stop('DIVIDEND_IDENTITY_UNVERIFIED');
    common++;
   }else{
    if(sc===CODE)stop('DIVIDEND_IDENTITY_UNVERIFIED');
    if(sc===SIBLING){
      const fields=[amount(row.stckGenrDvdnAmt),amount(row.stckGrdnDvdnAmt)];
      if(days(row.cashDvdnPayDt)!==PAID||!fields.includes(6550)||
        fields.some(x=>Number.isFinite(x)&&x!==0&&x!==6550))stop('DIVIDEND_IDENTITY_UNVERIFIED');
      siblingAmountField=fields[0]===6550?(fields[1]===6550?'BOTH':'GENERAL'):'PREFERRED';
      sibling++;
    }
   }
  }
  if(common!==1||sibling>1)stop('DIVIDEND_IDENTITY_UNVERIFIED');
  return {...summary,stage,outcome:'EXACT_COMMON_MATCH',preferredSeparatelyIdentified:sibling===1,preferredAmountField:siblingAmountField};
 }catch(error){
  return {...summary,stage,outcome:knownErrors.has(error?.message)?error.message:'PROVIDER_RESPONSE_UNVERIFIED'};
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==3||process.argv[2]!=='--approved-read-only'){
  console.log(JSON.stringify({mode:'READ_ONLY_PUBLIC_FSC',outcome:'EXPLICIT_READ_APPROVAL_REQUIRED',originalDataWritten:false}));
  process.exitCode=2;
 }else{
  const result=await probeSkDividendExactIsin({serviceKey:process.env.FSC_PUBLIC_DATA_API_KEY});
  console.log(JSON.stringify(result));
  if(result.outcome!=='EXACT_COMMON_MATCH')process.exitCode=2;
 }
}
