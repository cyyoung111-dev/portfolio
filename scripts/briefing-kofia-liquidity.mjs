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
const latest=(json,date,kind)=>{
 if(!json||!Array.isArray(json.ds1)||json.ds1.length>150)return null;
 const accepted=[];
 for(const item of json.ds1){
  const raw=item?.TMPV1;
  if(typeof raw!=='string'||!/^\d{8}$/.test(raw))continue;
  const d=toDate(raw);
  if(!isDay(d)||d>date||Date.parse(date+'T00:00:00Z')-Date.parse(d+'T00:00:00Z')>10*864e5)continue;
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
 return accepted[0];
};
export function verifyKofiaLiquidity(date,funds,credit){
 if(!isDay(date))return null;
 const deposits=latest(funds,date,'deposits'),margin=latest(credit,date,'margin');
 return deposits||margin?{source:'KOFIA_FREESIS_PUBLIC',
  asOfKst:date,deposits,margin}:null;
}
async function readObject(date,objectId,fetchImpl){
 const end=date.replaceAll('-','');
 const from=new Date(Date.parse(date+'T00:00:00Z')-13*864e5).toISOString().slice(0,10).replaceAll('-','');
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
  const response=await fetchImpl('https://stock.naver.com/api/domestic/market/trendDeposit?startIdx=0&pageSize=20',{
   redirect:'error',signal:AbortSignal.timeout(3500)
  });
  if(!response?.ok)return null;
  const {content}=await response.json();
  if(!Array.isArray(content)||content.length<2||content.length>20)return null;
  const [current,prior]=content;
  if(!content.every((row,i)=>/^\d{8}$/.test(row?.bizdate)&&isDay(toDate(row.bizdate))
    &&(!i||content[i-1].bizdate>row.bizdate)))return null;
  const observed=toDate(current.bizdate);
  if(observed>date||Date.parse(date)-Date.parse(observed)>10*864e5)return null;
  const value=numeric(current.customerDeposit),previous=numeric(prior.customerDeposit);
  if(!Number.isSafeInteger(value)||value<=0||!Number.isSafeInteger(previous)||previous<=0
   ||!/^[-+]?\d+$/.test(current.customerDepositDiff)
   ||value-previous!==Number(current.customerDepositDiff))return null;
  return {date:observed,balanceMillion:value*100,source:'NAVER_DEPOSIT'};
 }catch{return null;}
}
// FSC official statistics API supplies KRW, unlike FreeSIS (KRW millions).
const OFFICIAL_CREDIT='https://apis.data.go.kr/1160100/service/GetKofiaStatisticsInfoService/getGrantingOfCreditBalanceInfo';
const won=value=>{
 const str=typeof value==='number'?String(value):value;
 if(typeof str!=='string'||!/^(?:0|[1-9]\d*)$/.test(str))return null;
 const n=Number(str);
 return Number.isSafeInteger(n)&&n>=0&&n<1e15?n:null;
};
export function verifyOfficialCredit(date,json){
 if(!isDay(date)||String(json?.response?.header?.resultCode)!=='00')return null;
 const body=json.response.body,raw=body?.items?.item;
 const list=Array.isArray(raw)?raw:raw&&typeof raw==='object'?[raw]:[];
 if(!list.length||list.length>20||String(body.pageNo)!=='1'
  ||String(body.totalCount)!==String(list.length))return null;
 const accepted=[],seen=new Set();
 for(const row of list){
  if(typeof row?.basDt!=='string'||!/^\d{8}$/.test(row.basDt))return null;
  const d=toDate(row.basDt);
  if(!isDay(d)||d>date||Date.parse(date)-Date.parse(d)>10*864e5||seen.has(d))return null;
  seen.add(d);
  const total=won(row.crdTrFingWhl),kospi=won(row.crdTrFingScrs),kosdaq=won(row.crdTrFingKosdaq);
  if(total===null||total<=0||kospi===null||kosdaq===null
    ||Math.abs(total-kospi-kosdaq)>2000000)return null;
  accepted.push({date:d,balanceMillion:total/1e6,kospiMillion:kospi/1e6,kosdaqMillion:kosdaq/1e6});
 }
 return accepted.sort((a,b)=>b.date.localeCompare(a.date))[0]??null;
}
async function readOfficialCredit(date,key,fetchImpl){
 // Opt-in credential, sent only to the fixed official host; never log it or the URL.
 if(typeof key!=='string'||!key.trim())return null;
 try{
  const url=new URL(OFFICIAL_CREDIT);
  const from=new Date(Date.parse(date)-10*864e5).toISOString().slice(0,10);
  const end=new Date(Date.parse(date)+864e5).toISOString().slice(0,10);
  const normalized=key.trim();
  const decoded=/%[0-9a-f]{2}/i.test(normalized)?decodeURIComponent(normalized):normalized;
  url.search=new URLSearchParams({serviceKey:decoded,resultType:'json',numOfRows:'20',
   pageNo:'1',beginBasDt:from.replaceAll('-',''),endBasDt:end.replaceAll('-','')}).toString();
  const response=await fetchImpl(url.toString(),{redirect:'error',signal:AbortSignal.timeout(3500)});
  if(!response?.ok)return null;
  const length=Number(response.headers?.get?.('content-length'));
  if(Number.isFinite(length)&&length>1000000)return null;
  return verifyOfficialCredit(date,await response.json());
 }catch{return null;}
}
export async function readKofiaLiquidity(date,{fetchImpl=fetch,officialKey=process.env.KOFIA_STATISTICS_SERVICE_KEY}={}){
 if(!isDay(date)||typeof fetchImpl!=='function')return null;
 const [funds,credit]=await Promise.all([
  readObject(date,'STATSCU0100000060BO',fetchImpl),
  readObject(date,'STATSCU0100000070BO',fetchImpl)]);
 const primary=verifyKofiaLiquidity(date,funds,credit);
 const [deposits,officialMargin]=await Promise.all([
  primary?.deposits?Promise.resolve(primary.deposits):readNaverDeposit(date,fetchImpl),
  primary?.margin?Promise.resolve(null):readOfficialCredit(date,officialKey,fetchImpl)]);
 const margin=primary?.margin??officialMargin;
 if(officialMargin)return {source:primary?.deposits?'KOFIA_FREESIS_OFFICIAL':
  deposits?'NAVER_KOFIA_OFFICIAL':'KOFIA_OFFICIAL',asOfKst:date,deposits:deposits??null,margin};
 if(primary?.deposits||!deposits)return primary;
 return {source:primary?.margin?'KOFIA_NAVER':'NAVER_DEPOSIT',asOfKst:date,
  deposits,margin:margin??null};
}
export function formatKofiaLiquidity(result,{maxLength=140}={}){
 if(!['KOFIA_FREESIS_PUBLIC','KOFIA_NAVER','NAVER_DEPOSIT','KOFIA_OFFICIAL','KOFIA_FREESIS_OFFICIAL','NAVER_KOFIA_OFFICIAL'].includes(result?.source)||!isDay(result?.asOfKst)
  ||!Number.isInteger(maxLength)||maxLength<70||maxLength>300)return '';
 const parts=[];
 const recent=row=>row&&isDay(row.date)
   &&row.date<=result.asOfKst
   &&Date.parse(result.asOfKst+'T00:00:00Z')-Date.parse(row.date+'T00:00:00Z')<=10*864e5;
 if(result.deposits&&recent(result.deposits)
  &&Number.isFinite(result.deposits.balanceMillion)&&result.deposits.balanceMillion>0)
   parts.push('예탁금 '+(result.deposits.balanceMillion/1e6).toFixed(2)
     +'조('+result.deposits.date.slice(5)+')');
 if(result.margin&&recent(result.margin)
  &&Number.isFinite(result.margin.balanceMillion)&&result.margin.balanceMillion>0
  &&Math.abs(result.margin.balanceMillion-result.margin.kospiMillion
    -result.margin.kosdaqMillion)<=2)
   parts.push('신용융자 '+(result.margin.balanceMillion/1e6).toFixed(2)
     +'조('+result.margin.date.slice(5)+')');
 const label=result.source==='NAVER_DEPOSIT'?'네이버증권':
   result.source==='KOFIA_NAVER'?'예탁금 네이버증권·신용 금투협':
   result.source==='KOFIA_OFFICIAL'?'금융위·금투협 공식 API':
   result.source==='KOFIA_FREESIS_OFFICIAL'?'예탁금 FreeSIS·신용 금융위 API':
   result.source==='NAVER_KOFIA_OFFICIAL'?'예탁금 네이버증권·신용 금융위 API':'금투협 FreeSIS';
 const text=parts.length?'시장자금: '+parts.join(' · ')+' ['+label+' · 기준일별]':'';
 return text.length<=maxLength?text:'';
}
