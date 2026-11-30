const classId='K55213C50702';
const productName='한화LIFEPLUS적격TDF2045증권투자신탁(주식혼합-재간접형)C-RPe';
const wooriUrl='https://svc.wooribank.com/svc/Dream?PRD_CD=P040010183&cc=c020975%3Ac005118&isRpsYn=Y&withyou=RPRPS0671';
const naverUrl='https://stock.naver.com/api/fund/funds/'+classId+'/prices/daily';

function addPrice(rows,date,raw){
 const time=Date.parse(date+'T00:00:00Z');
 const value=Number(raw);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(time)
   ||new Date(time).toISOString().slice(0,10)!==date||!/^\d+(?:\.\d{1,2})?$/.test(raw)
   ||!Number.isFinite(value)||value<=0||rows.has(date))
   throw Error('HANWHA_WOORI_NAV_SCHEMA_UNVERIFIED');
 rows.set(date,value);
}

export function reconcileWooriNav(html,payload,today){
 const chart=html.match(/<form\b[^>]*\bid="lineChart"[^>]*>([\s\S]*?)<\/form>/);
 if(!chart||!html.includes('<dt>'+productName+'</dt>')
    ||!/<input\b[^>]*name="PRD_CD"\s+value="P040010183"/.test(html)
    ||payload?.fundCode!==classId||!Array.isArray(payload.prices))
   throw Error('HANWHA_WOORI_NAV_SCHEMA_UNVERIFIED');
 const woori=new Map();
 const fields=[...chart[1].matchAll(/<input\b[^>]*name="(BAS_DT|PFTRT)"\s+value="([^"]+)"/g)];
 if(!fields.length||fields.length%2!==0)throw Error('HANWHA_WOORI_NAV_SCHEMA_UNVERIFIED');
 for(let index=0;index<fields.length;index+=2){
   const [,dateField,stamp]=fields[index];
   const [,priceField,price]=fields[index+1];
   if(dateField!=='BAS_DT'||priceField!=='PFTRT'||!/^\d{8}$/.test(stamp))
     throw Error('HANWHA_WOORI_NAV_SCHEMA_UNVERIFIED');
   addPrice(woori,stamp.slice(0,4)+'-'+stamp.slice(4,6)+'-'+stamp.slice(6),price);
 }
 const naver=new Map();
 for(const row of payload.prices){
   if(!row||(row.fundCode!==undefined&&row.fundCode!==classId))
     throw Error('HANWHA_WOORI_NAV_SCHEMA_UNVERIFIED');
   addPrice(naver,row.tradeDate,row.basePrice);
 }
 const since=new Date(Date.parse(today+'T00:00:00Z')-14*86400000).toISOString().slice(0,10);
 const exact=[];
 for(const [date,nav] of [...woori].sort()){
   if(date<since||date>=today||!naver.has(date))continue;
   if(nav!==naver.get(date))throw Error('HANWHA_WOORI_NAV_CONFLICT');
   exact.push({date,nav});
 }
 if(exact.length<3)throw Error('HANWHA_WOORI_NAV_OVERLAP_UNVERIFIED');
 return exact;
}

export async function readWooriHanwhaNav({today,fetchImpl=fetch}){
 const get=async(url,accept)=>{
   let response;
   try{response=await fetchImpl(url,{headers:{Accept:accept},redirect:'error',signal:AbortSignal.timeout(12000)});}
   catch{throw Error('HANWHA_WOORI_NAV_SOURCE_UNAVAILABLE');}
   if(!response?.ok)throw Error('HANWHA_WOORI_NAV_SOURCE_UNAVAILABLE');
   return response;
 };
 const [woori,naver]=await Promise.all([
   get(wooriUrl,'text/html'),get(naverUrl+'?date='+today+'&size=10','application/json')
 ]);
 let html,payload;
 try{[html,payload]=await Promise.all([woori.text(),naver.json()]);}
 catch{throw Error('HANWHA_WOORI_NAV_SOURCE_UNAVAILABLE');}
 if(html.length>1000000)throw Error('HANWHA_WOORI_NAV_SCHEMA_UNVERIFIED');
 return reconcileWooriNav(html,payload,today);
}
