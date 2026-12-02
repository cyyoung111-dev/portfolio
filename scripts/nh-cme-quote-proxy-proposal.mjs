// Source-only transport for the proposed central NH CME quote probe.
// Do not schedule or invoke in production until the route is deployed,
// actual provider time/scale semantics are verified, and a release is approved.
import {loadNhCmeLeadContracts,NH_CME_ROOTS} from './nh-cme-lead-contracts.mjs';
import {validateGasEndpoint} from './nh-gas-proxy.mjs';
const fields=['id','contract','status','last','previousClose','tradeDate','tradeClock',
 'sessionOpenDate','sessionCloseDate','sessionOpenClock','sessionCloseClock','updateDate','updateClock',
 'priceIndicator','adjustValue'];
const statuses=new Set(['CONTRACT_AND_PRICE_SHAPE_VERIFIED','HTTP_401','HTTP_403','HTTP_429',
 'TOKEN_EXPIRES','NETWORK_UNVERIFIED','HTTP_UNVERIFIED','JSON_UNVERIFIED','IDENTITY_UNVERIFIED',
 'PRICE_OR_CLOCK_SHAPE_UNVERIFIED','DETAIL_OR_CLOCK_SHAPE_UNVERIFIED']);
const stops=new Set(['NONE','HTTP_401','HTTP_403','HTTP_429','TOKEN_EXPIRES','NETWORK_UNVERIFIED']);
const day=s=>typeof s==='string'&&/^\d{8}$/.test(s)&&
 (()=>{const x=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8),d=new Date(x+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===x;})();
const clock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?:\d{1,6})?$/.test(s);
const positive=n=>typeof n==='number'&&Number.isFinite(n)&&n>0;
const indexTicks={ES:0.25,NQ:0.25,YM:1,RTY:0.1};
const onTick=(price,tick)=>Math.abs(price/tick-Math.round(price/tick))<1e-7;

export function reconcileNhCmeSettlement(id,quote,settlement){
 const tick=indexTicks[id];
 if(!tick||quote.minimumTick!==tick||quote.adjustValue!==1
   ||![quote.last,settlement.price].every(p=>onTick(p,tick)))return null;
 const points=Number((quote.last-settlement.price).toFixed(2));
 const percent=points/settlement.price*100;
 if(!Number.isFinite(quote.reportedChange)||Math.abs(points-quote.reportedChange)>1e-7
   ||!Number.isFinite(quote.reportedPercent)||Math.abs(percent-quote.reportedPercent)>0.0050001)return null;
 return {date:settlement.date,price:settlement.price,unit:'INDEX_POINTS',points,percent};
}
export function assessNhCmeQuoteContract(body,master,date){
 const fail=()=>{throw Error('NH_CME_PROBE_RESPONSE_UNVERIFIED');};
 const outer=['status','provider','mode','date','masterDate','readOnly','diagnosticOnly','tokenIssued',
  'bearerExposed','financialOriginalWritten','liveQuotesVerified','clockTimezoneVerified',
  'priceScaleVerified','requests','stopped','results'];
 if(!body||Object.keys(body).some(k=>!outer.includes(k))||body.status!=='ok'||body.provider!=='NH'
   ||body.mode!=='CME_QUOTE_CONTRACT_ONLY'||body.date!==date||body.masterDate!==master.asOf
   ||body.readOnly!==true||body.diagnosticOnly!==true
   ||['tokenIssued','bearerExposed','financialOriginalWritten','liveQuotesVerified','clockTimezoneVerified','priceScaleVerified']
    .some(k=>body[k]!==false)
   ||!Number.isInteger(body.requests)||body.requests<0||body.requests>12
   ||!stops.has(body.stopped)||!Array.isArray(body.results)||body.results.length>4
   ||(body.stopped==='NONE'&&body.results.length!==4))fail();
 const rows=body.results.map((r,i)=>{
  const detailFields=['invalidFields','detailSample','quoteSample','settlementSample','settlementError'];
  if(!r||Object.keys(r).some(k=>!fields.includes(k) && !(detailFields.includes(k) && r.status==='DETAIL_OR_CLOCK_SHAPE_UNVERIFIED'))||r.id!==master.rows[i]?.id
    ||r.contract!==master.rows[i]?.contract||!statuses.has(r.status))fail();
  if(r.status!=='CONTRACT_AND_PRICE_SHAPE_VERIFIED'){
   if(r.invalidFields!==undefined){
    const allowed=['cur1','zymd','oymd','cymd','sessionOrder','uymd','uhms','frhm','tohm'];
    const invalid=r.invalidFields;
    if(Object.keys(r).some(k=>!['id','contract','status',...detailFields].includes(k))||
      !Array.isArray(invalid)||!invalid.length||invalid.length>allowed.length||
      invalid.some(k=>!allowed.includes(k))||new Set(invalid).size!==invalid.length)fail();
    const sample=r.detailSample;
    if(sample!==undefined){
     const keys=['oymd','cymd','uymd','uhms','frhm','tohm'];
     if(!sample||typeof sample!=='object'||Array.isArray(sample)||Object.keys(sample).length!==keys.length||
        !keys.every(k=>Object.hasOwn(sample,k)&&(sample[k]===null||
          typeof sample[k]==='string'&&/^[0-9:. +\/-]{0,24}$/.test(sample[k]))))fail();
    }
    const quote=r.quoteSample;
    if(quote!==undefined && (invalid.length!==1||invalid[0]!=='sessionOrder'
      ||!quote||Object.keys(quote).length!==11||!positive(quote.last)||!positive(quote.previousClose)
      ||!day(quote.tradeDate)||!clock(quote.tradeClock)
      ||!(quote.previousBusinessDate===null||day(quote.previousBusinessDate))
      ||!(quote.minimumTick===null||positive(quote.minimumTick))
      ||!(quote.priceIndicator===null||typeof quote.priceIndicator==='string'&&/^[0-9A-L]$/.test(quote.priceIndicator))
      ||!(quote.adjustValue===null||positive(quote.adjustValue))
      ||!(quote.reportedChange===null||Number.isFinite(quote.reportedChange))
      ||!(quote.reportedPercent===null||Number.isFinite(quote.reportedPercent))
      ||!(quote.reportedSign===null||typeof quote.reportedSign==='string'&&/^[0-9]$/.test(quote.reportedSign))))fail();
    const settlement=r.settlementSample;
    const settlementError=r.settlementError;
    if(settlementError!==undefined&&(!quote||settlement!==undefined||!statuses.has(settlementError)
      ||!['HTTP_401','HTTP_403','HTTP_429','TOKEN_EXPIRES','NETWORK_UNVERIFIED','HTTP_UNVERIFIED',
       'JSON_UNVERIFIED','IDENTITY_UNVERIFIED'].includes(settlementError)))fail();
    if(settlement!==undefined&&(!quote||!settlement||Object.keys(settlement).length!==3
      ||!day(settlement.date)||settlement.date!==quote.previousBusinessDate||settlement.date>=master.asOf
      ||!positive(settlement.price)||!(settlement.close===null||positive(settlement.close))))fail();
    return {id:r.id,contract:r.contract,status:r.status,invalidFields:invalid.slice(),
     ...(sample===undefined?{}:{detailSample:sample}),
     ...(quote===undefined?{}:{quoteSample:quote}),
     ...(settlement===undefined?{}:{settlementSample:settlement,
      settlementComparison:reconcileNhCmeSettlement(r.id,quote,settlement)}),
     ...(settlementError===undefined?{}:{settlementError})};
   }
   if(Object.keys(r).some(k=>!['id','contract','status'].includes(k)))fail();
   return {id:r.id,contract:r.contract,status:r.status};
  }
  if(!positive(r.last)||!(r.previousClose===null||positive(r.previousClose))
    ||!['tradeDate','sessionOpenDate','sessionCloseDate','updateDate'].every(k=>day(r[k]))
    ||r.sessionOpenDate>r.sessionCloseDate
    ||!['tradeClock','sessionOpenClock','sessionCloseClock','updateClock'].every(k=>clock(r[k]))
    ||!(r.priceIndicator===null||typeof r.priceIndicator==='string'&&/^[0-9A-L]$/.test(r.priceIndicator))
    ||!(r.adjustValue===null||positive(r.adjustValue)))fail();
  return Object.fromEntries(fields.map(k=>[k,r[k]]));
 });
 return {kind:'NH_CME_QUOTE_CONTRACT_READ_ONLY',date,masterDate:master.asOf,rows,
  shapeVerified:rows.filter(r=>r.status==='CONTRACT_AND_PRICE_SHAPE_VERIFIED').length,
  requests:body.requests,stopped:body.stopped,liveQuotesVerified:false,clockTimezoneVerified:false,
  priceScaleVerified:false,tokenIssued:false,financialWrites:0};
}
export function assessNhCmeSession(body,master,date){
 if(body?.status!=='ok'||body.provider!=='NH'||body.mode!=='CME_SESSION_ONLY'
   ||body.date!==date||body.masterDate!==master.asOf||body.readOnly!==true||body.diagnosticOnly!==true
   ||body.tokenIssued!==false||body.bearerExposed!==false||body.financialOriginalWritten!==false
   ||!Number.isInteger(body.requests)||body.requests<0||body.requests>12
   ||!stops.has(body.stopped)||!Array.isArray(body.results)||body.results.length>4
   ||(body.stopped==='NONE'&&body.results.length!==4))
   throw Error('NH_CME_SESSION_RESPONSE_UNVERIFIED');
 const rows=body.results.map((r,i)=>{
  if(r?.id!==master.rows[i]?.id||r?.contract!==master.rows[i]?.contract)
   throw Error('NH_CME_SESSION_RESPONSE_UNVERIFIED');
  const result={id:r.id,contract:r.contract,status:r.status};
  const s=r.session;
  if(r.status!=='SESSION_EVIDENCE'){
   if(!statuses.has(r.status)||Object.hasOwn(r,'session'))throw Error('NH_CME_SESSION_RESPONSE_UNVERIFIED');
   return result;
  }
  if(!s||!day(s.quoteDate)||!clock(s.quoteClock))
   throw Error('NH_CME_SESSION_RESPONSE_UNVERIFIED');
  const dates=['openDate','closeDate','detailTradeDate','detailUpdateDate'];
  const clocks=['openClock','closeClock','detailUpdateClock'];
  if(!dates.every(k=>s[k]===null||day(s[k]))||!clocks.every(k=>s[k]===null||clock(s[k]))
   ||!(s.tickState==='OK'||statuses.has(s.tickState)))throw Error('NH_CME_SESSION_RESPONSE_UNVERIFIED');
  const p=s.clockPair;
  if(p!==null&&(s.tickState!=='OK'||!p||!day(p.koreaDate)||!day(p.exchangeDate)||!day(p.tradeDate)
   ||!clock(p.koreaClock)||!clock(p.exchangeClock)||p.koreaDate!==s.quoteDate||p.koreaClock!==s.quoteClock))
   throw Error('NH_CME_SESSION_RESPONSE_UNVERIFIED');
  const sessionOrderVerified=day(s.openDate)&&day(s.closeDate)&&s.openDate<=s.closeDate;
  const sessionDatesVerified=Boolean(p&&sessionOrderVerified&&s.detailTradeDate===p.tradeDate
   &&s.openDate<=p.exchangeDate&&p.exchangeDate<=s.closeDate);
  const clockPair=p&&Object.fromEntries(['koreaDate','koreaClock','exchangeDate','exchangeClock','tradeDate']
   .map(k=>[k,p[k]]));
  return {...result,session:{...Object.fromEntries([...dates,...clocks,'quoteDate','quoteClock','tickState']
   .map(k=>[k,s[k]])),clockPair},quoteTimezone:p?'Asia/Seoul':null,sessionOrderVerified,sessionDatesVerified};
 });
 return {kind:'NH_CME_SESSION_READ_ONLY',date,masterDate:master.asOf,rows,requests:body.requests,
  stopped:body.stopped,timezoneVerified:rows.filter(r=>r.quoteTimezone).length,
  sessionVerified:rows.filter(r=>r.sessionDatesVerified).length,tokenIssued:false,financialWrites:0};
}
export async function probeNhCmeQuoteContract({url,token,now=new Date(),fetchImpl=fetch,sessionOnly=false,
 masterReader=loadNhCmeLeadContracts}={}){
 if(typeof token!=='string'||token.length<12)throw Error('NH_CME_PROXY_CONFIG');
 const endpoint=validateGasEndpoint(url);
 if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error('NH_CME_CLOCK_INVALID');
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 // No scheduled use. Fetch the current official master, never a guessed
 // or previously cached month supplied by a caller.
 const master=await masterReader({fetchImpl,now});
 if(master?.source!=='NH_PUBLIC_MASTER'||master.quoteVerified!==false
   ||!day(master.asOf)||!Array.isArray(master.rows)||master.rows.length!==4
   ||master.rows.some((r,i)=>r.id!==NH_CME_ROOTS[i]||r.status!=='MASTER_VERIFIED'
     ||r.exchange!=='FCME'||!day(r.expiry)||r.expiry<master.asOf||r.leadMonth!==true
     ||!new RegExp('^'+r.id+'[HMUZ]\\d{2}$').test(r.contract)))
   throw Error('NH_CME_MASTER_UNVERIFIED');
 const contracts=master.rows.map(({id,exchange,contract,expiry})=>({id,exchange,contract,expiry}));
 let response,body;
 try{
  response=await fetchImpl(endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
   body:new URLSearchParams({action:'getNhCmeQuoteProbe',mode:sessionOnly?'session':'contract',date,masterDate:master.asOf,
    contracts:JSON.stringify(contracts),accessToken:token}),redirect:'follow',signal:AbortSignal.timeout(120000)});
  if(!response?.ok)throw Error('HTTP');
  body=await response.json();
 }catch{throw Error('NH_CME_PROXY_UNAVAILABLE');}
 return sessionOnly?assessNhCmeSession(body,master,date):assessNhCmeQuoteContract(body,master,date);
}
