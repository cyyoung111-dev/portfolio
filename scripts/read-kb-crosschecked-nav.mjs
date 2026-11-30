const code='KR5223AQ0185';
const infoUrl='https://www.fundguide.net/Api/Fund/GetFundInfo?fund_cd='+code;
const gridUrl='https://www.fundguide.net/Api/Fund/GetFundRateGrid?fund_cd='+code+'&term_gb=01&time_gb=3&page_no=1&row_cnt=10';
const naverUrl='https://stock.naver.com/api/fund/funds/'+code+'/prices/daily';
const fail=()=>{throw Error('NAV_CROSSCHECK_SCHEMA_UNVERIFIED');};

function index(rows,provider){
 if(!Array.isArray(rows)||!rows.length||rows.length>10)fail();
 const indexed=new Map();
 for(const r of rows){
  const grid=provider==='grid';
  if(!r||(r.fundCode!==undefined&&r.fundCode!==code))fail();
  const date=grid?String(r.TRD_DT).replaceAll('.','-'):r.tradeDate;
  const raw=String(grid?r.STD_PRC:r.basePrice);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))
    ||new Date(date).toISOString().slice(0,10)!==date||indexed.has(date)
    ||!/^([0-9]+|[1-9][0-9]{0,2}(,[0-9]{3})+)(\.[0-9]{1,2})?$/.test(raw))fail();
  const nav=Number(raw.replaceAll(',',''));
  if(!Number.isFinite(nav)||nav<=0)fail();
  indexed.set(date,nav);
 }
 return indexed;
}

export function reconcileKbNav(info,grid,naver,from,to){
 const product=info?.Data?.[0]?.[0];
 if(product?.FUND_CD!==code||!product.FUND_NM?.includes('밸류포커스')
   ||!product.FUND_NM.endsWith('S-T')||naver?.fundCode!==code)fail();
 const reference=index(grid?.Data?.[0],'grid'), published=index(naver.prices,'naver');
 const end=[...reference.keys()].sort().at(-1);
 if(product.TRD_DT!==end.replaceAll('-','')||Number(String(product.STD_PRC).replaceAll(',',''))!==reference.get(end))fail();
 const rows=[];
 for(const [date,nav] of [...published].sort()){
  if(date<from||date>=to||!reference.has(date))continue;
  if(reference.get(date)!==nav)throw Error('NAV_CROSSCHECK_PRICE_CONFLICT');
  rows.push({date,nav});
 }
 const latest=map=>[...map.keys()].filter(d=>d<to).sort().at(-1);
 const latestCommon=[latest(reference),latest(published)].sort()[0];
 if(rows.length<3||rows.at(-1).date!==latestCommon)throw Error('NAV_CROSSCHECK_OVERLAP_UNVERIFIED');
 return {rows,sourceUsed:'NAVER_FUNDGUIDE_ST',sourceHref:naverUrl+' (FundGuide STD_PRC 대사)'};
}

export async function readCrosscheckedKbNav({from,to,fetchImpl}){
 const get=async url=>{
  try{
   const response=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
   if(response.ok)return await response.json();
  }catch{}
  throw Error('NAV_CROSSCHECK_UNAVAILABLE');
 };
 const data=await Promise.all([infoUrl,gridUrl,naverUrl+'?date='+to+'&size=10'].map(get));
 return reconcileKbNav(...data,from,to);
}
