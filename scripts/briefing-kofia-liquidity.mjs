import {krxSessionStatus} from './krx-session-calendar.mjs';
import {validateGasEndpoint} from './nh-gas-proxy.mjs';
// Read-only KOFIA FreeSIS public statistical display feed (not a stable public API).
// Source units: KRW millions. Publication is delayed; NEVER relabel as today's data.
// This module never writes to Sheets, GAS, portfolio records or Telegram.
const ENDPOINT='https://freesis.kofia.or.kr/meta/getMetaDataList.do';
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const isDay=d=>typeof d==='string'&&DAY.test(d)
 &&!Number.isNaN(Date.parse(d+'T00:00:00Z'))
 &&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const toDate=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8);
const numeric=n=>{
 const str=typeof n==='number'?String(n):typeof n==='string'?n.replace(/,/g,'').trim():'';
 if(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(str))return null;
 const v=Number(str);
 return Number.isFinite(v)&&v>=0&&v<1000000000?v:null;
};
function withChanges(current,rows){
 const byDate=new Map();
 for(const row of rows){
  byDate.set(row.date,byDate.has(row.date)?null:row.balanceMillion);
 }
 const changes={};
 let sessions=0;
 for(let day=Date.parse(current.date)-864e5;sessions<20;day-=864e5){
  const date=new Date(day).toISOString().slice(0,10);
  const status=krxSessionStatus(date);
  if(status==='CLOSED')continue;
  const previous=byDate.get(date);
  if(status!=='OPEN'||!Number.isFinite(previous)||previous<=0)break;
  sessions++;
  if([1,5,20].includes(sessions)){
   const deltaMillion=current.balanceMillion-previous;
   changes[sessions]={deltaMillion,percent:deltaMillion/previous*100};
  }
 }
 return Object.keys(changes).length?{...current,changes}:current;
}
const latest=(json,date,kind)=>{
 if(!json||!Array.isArray(json.ds1)||json.ds1.length>150)return null;
 const accepted=[];
 for(const item of json.ds1){
  const raw=item?.TMPV1;
  if(typeof raw!=='string'||!/^\d{8}$/.test(raw))continue;
  const d=toDate(raw);
  if(!isDay(d)||d>date)continue;
  const total=numeric(item.TMPV2);
  if(total===null||total<=0)continue;
  if(kind==='margin'){
   const kospi=numeric(item.TMPV3),kosdaq=numeric(item.TMPV4);
   if(kospi===null||kosdaq===null||Math.abs(total-kospi-kosdaq)>2)continue;
   accepted.push({date:d,balanceMillion:total,kospiMillion:kospi,kosdaqMillion:kosdaq});
  }else{
   const derivatives=numeric(item.TMPV3);
   if(derivatives===null)continue;
   accepted.push({date:d,balanceMillion:total,derivativesMillion:derivatives});
  }
 }
 accepted.sort((a,b)=>b.date.localeCompare(a.date));
 if(!accepted.length||accepted.filter(x=>x.date===accepted[0].date).length!==1)return null;
 return Date.parse(date)-Date.parse(accepted[0].date)<=10*864e5?withChanges(accepted[0],accepted):null;
};
export function verifyKofiaLiquidity(date,funds,credit){
 if(!isDay(date))return null;
 const deposits=latest(funds,date,'deposits'),margin=latest(credit,date,'margin');
 return deposits||margin?{source:'KOFIA_FREESIS_PUBLIC',
  asOfKst:date,deposits,margin}:null;
}
async function readObject(date,objectId,fetchImpl){
 const end=date.replaceAll('-','');
 const from=new Date(Date.parse(date+'T00:00:00Z')-45*864e5).toISOString().slice(0,10).replaceAll('-','');
 const request={dmSearch:{
  tmpV40:'1000000',tmpV41:'1',tmpV6:'2',tmpV7:'1',
  tmpV4:'',tmpV11:'',tmpV1:'RD',tmpV45:from,tmpV46:end,OBJ_NM:objectId
 }};
 try{
  const response=await fetchImpl(ENDPOINT,{
   method:'POST',redirect:'error',
   headers:{accept:'application/json','content-type':'application/json; charset=UTF-8',
    referer:'https://freesis.kofia.or.kr/stat/main.do'},
   body:JSON.stringify(request),signal:AbortSignal.timeout(7500)
  });
  if(!response?.ok)return null;
  const length=Number(response.headers?.get?.('content-length'));
  if(Number.isFinite(length)&&length>1000000)return null;
  const data=await response.json();
  return data&&typeof data==='object'?data:null;
 }catch{return null;}
}
// Naver publishes customerDeposit in KRW 100 millions. Its creditLoan did
// not reconcile to dated KOFIA margin balances and is intentionally unused.
async function readNaverDeposit(date,fetchImpl){
 try{
  const response=await fetchImpl('https://stock.naver.com/api/domestic/market/trendDeposit?startIdx=0&pageSize=21',{
   redirect:'error',signal:AbortSignal.timeout(3500)
  });
  if(!response?.ok)return null;
  const {content}=await response.json();
  if(!Array.isArray(content)||content.length<2||content.length>21)return null;
  const [current,prior]=content;
  if(!content.every((row,i)=>/^\d{8}$/.test(row?.bizdate)&&isDay(toDate(row.bizdate))
    &&(!i||content[i-1].bizdate>row.bizdate)))return null;
  const observed=toDate(current.bizdate);
  if(observed>date||Date.parse(date)-Date.parse(observed)>10*864e5)return null;
  const value=numeric(current.customerDeposit),previous=numeric(prior.customerDeposit);
  // Naver displays independently rounded balances and differences in KRW 100 million.
  if(!Number.isSafeInteger(value)||value<=0||!Number.isSafeInteger(previous)||previous<=0
   ||!/^[-+]?\d+$/.test(current.customerDepositDiff)
   ||Math.abs(value-previous-Number(current.customerDepositDiff))>1)return null;
  const rows=content.map(row=>({
   date:toDate(row.bizdate),balanceMillion:(numeric(row.customerDeposit)||0)*100
  }));
  return withChanges({...rows[0],source:'NAVER_DEPOSIT'},rows);
 }catch{return null;}
}
export async function readOfficialCredit(date,{fetchImpl=fetch,url=process.env.GAS_WEB_APP_URL,token=process.env.GAS_ACCESS_TOKEN}={}){
 if(!isDay(date)||!url||!token)return {state:'PROXY_UNCONFIGURED'};
 try {
  const response=await fetchImpl(validateGasEndpoint(url),{method:'POST',
   body:new URLSearchParams({action:'getKofiaCreditReadOnly',accessToken:token}),
   signal:AbortSignal.timeout(12000)});
  if(!response.ok)return {state:'GAS_HTTP_UNVERIFIED',http:response.status};
  const result=await response.json();
  if(result.status!=='ok')return {state:'GAS_RESPONSE_UNVERIFIED'};
  if(result.state!=='VERIFIED')return {state:['KEY_MISSING','PROVIDER_REJECTED','NETWORK_UNVERIFIED','COVERAGE_UNVERIFIED'].includes(result.state)?result.state:'GAS_RESPONSE_UNVERIFIED',
   providerCode:/^\d{2}$/.test(result.providerCode)?result.providerCode:null,http:Number.isInteger(result.http)?result.http:null};
  const r=result.row;
  if(result.asOf!==date||result.unit!=='KRW'||result.http!==200||result.providerCode!=='00'||!isDay(r?.date)
    ||r.date>date||Date.parse(date)-Date.parse(r.date)>10*864e5||
    ![r.total,r.kospi,r.kosdaq].every(n=>Number.isSafeInteger(n)&&n>=0)||!r.total||r.kospi+r.kosdaq!==r.total)
   return {state:'COVERAGE_UNVERIFIED'};
  return {state:'VERIFIED',date:r.date,balanceMillion:r.total/1e6,kospiMillion:r.kospi/1e6,kosdaqMillion:r.kosdaq/1e6};
 }catch{return {state:'NETWORK_UNVERIFIED'};}
}
export async function readKofiaLiquidity(date,{fetchImpl=fetch,url=process.env.GAS_WEB_APP_URL,token=process.env.GAS_ACCESS_TOKEN}={}){
 if(!isDay(date)||typeof fetchImpl!=='function')return null;
 const [funds,credit]=await Promise.all([
  readObject(date,'STATSCU0100000060BO',fetchImpl),
  url && token ? readOfficialCredit(date,{fetchImpl,url,token}) : readObject(date,'STATSCU0100000070BO',fetchImpl)]);
 const primary=verifyKofiaLiquidity(date,funds,url && token ? null : credit);
 if(credit?.state==='VERIFIED'){
  const deposits=primary?.deposits??await readNaverDeposit(date,fetchImpl);
  return {source:primary?.deposits?'KOFIA_FREESIS_OFFICIAL':deposits?'NAVER_KOFIA_OFFICIAL':'KOFIA_OFFICIAL',
   asOfKst:date,deposits,margin:credit,creditStatus:credit.state};
 }
 const creditStatus=url&&token?credit?.state:null;
 if(primary?.deposits)return creditStatus?{...primary,creditStatus}:primary;
 const deposits=await readNaverDeposit(date,fetchImpl);
 if(!deposits)return primary??(creditStatus?{creditStatus}:null);
 return {source:primary?.margin?'KOFIA_NAVER':'NAVER_DEPOSIT',asOfKst:date,
  deposits,margin:primary?.margin??null,...(creditStatus?{creditStatus}:{})};
}
export function formatKofiaLiquidity(result,{maxLength=140}={}){
 if(!['KOFIA_FREESIS_PUBLIC','KOFIA_NAVER','NAVER_DEPOSIT','KOFIA_FREESIS_OFFICIAL','NAVER_KOFIA_OFFICIAL','KOFIA_OFFICIAL'].includes(result?.source)||!isDay(result?.asOfKst)
  ||!Number.isInteger(maxLength)||maxLength<70||maxLength>300)return '';
 const parts=[];
 const details=[];
 const signed=(n,d)=>(n>=0?'+':'')+n.toFixed(d);
 const changes=(label,row)=>{
  const items=[1,5,20].flatMap(n=>{
   const c=row.changes?.[n];
   return Number.isFinite(c?.deltaMillion)&&Number.isFinite(c?.percent)
    ?[(n===1?'전 공표':n+'거래일')+' '+signed(c.deltaMillion/100,1)+'억 ('+signed(c.percent,2)+'%)']:[];
  });
  if(items.length)details.push(label+' '+items.join(' · '));
 };
 const recent=row=>row&&isDay(row.date)
   &&row.date<=result.asOfKst
   &&Date.parse(result.asOfKst+'T00:00:00Z')-Date.parse(row.date+'T00:00:00Z')<=10*864e5;
 if(result.deposits&&recent(result.deposits)
  &&Number.isFinite(result.deposits.balanceMillion)&&result.deposits.balanceMillion>0){
   parts.push('예탁금 '+(result.deposits.balanceMillion/1e6).toFixed(2)
     +'조('+result.deposits.date.slice(5)+')');
   changes('예탁금',result.deposits);
 }
 if(result.margin&&recent(result.margin)
  &&Number.isFinite(result.margin.balanceMillion)&&result.margin.balanceMillion>0
  &&Math.abs(result.margin.balanceMillion-result.margin.kospiMillion
    -result.margin.kosdaqMillion)<=2){
   parts.push('신용융자 '+(result.margin.balanceMillion/1e6).toFixed(2)
     +'조('+result.margin.date.slice(5)+')');
   changes('신용융자',result.margin);
 }
 const label=result.source==='KOFIA_FREESIS_OFFICIAL'?'예탁금 FreeSIS·신용 금융위 API':
   result.source==='NAVER_KOFIA_OFFICIAL'?'예탁금 네이버증권·신용 금융위 API':
   result.source==='KOFIA_OFFICIAL'?'금융위·금투협 공식 API':result.source==='NAVER_DEPOSIT'?'네이버증권':
   result.source==='KOFIA_NAVER'?'예탁금 네이버증권·신용 금투협':'금투협 FreeSIS';
 const text=parts.length?'시장자금: '+parts.join(' · ')+' ['+label+' · 기준일별]':'';
 if(text.length>maxLength)return '';
 return details.reduce((body,detail)=>body.length+detail.length+1<=maxLength?body+'\n'+detail:body,text);
}
