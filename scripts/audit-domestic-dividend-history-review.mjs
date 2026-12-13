import vm from 'node:vm';
import {candidateGuard} from './domestic-dividend-identity-contract.mjs';
const ctx=vm.createContext({});
vm.runInContext(candidateGuard,ctx);
// Only proposed differences. Never edits, deletes, recomputes household totals or accepts name-only links.
export function auditDomesticDividendHistory({catalog, stored, qualified, candidates}={}) {
 const rows=[],seen=new Set();
 const pick=s=>String(s||'').trim().toUpperCase();
 const key=s=>/^(?=[A-Z0-9]*[0-9])[A-Z0-9]{6}$/.test(pick(s))?pick(s):'';
 const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)?s:'';
 for(const item of catalog||[]){
  const code=key(item?.code),asset=pick(item?.assetType||item?.type),cty=pick(item?.currency||item?.cur),mkt=pick(item?.market);
  if(!code||seen.has(code)||['ETF','ETN','TDF','FUND','펀드'].includes(asset)||(cty&&cty!=='KRW')||
     (mkt&&!['KR','KRX','KOSPI','KOSDAQ','KONEX'].includes(mkt)))continue;
  seen.add(code);
  const old=stored?.[code], exact=candidates?.[code], q=qualified?.[code];
  if(['MANUAL','SEIBRO'].includes(pick(old?.source))){rows.push({code,status:'PROTECTED'});continue;}
  if(q?.code!==code||q?.status!=='EXACT_MATCH'||q.isin!==exact?.securityIsin||!ctx._isExactDomesticDividendRecord_(code,exact)){
   rows.push({code,status:'SOURCE_UNVERIFIED',hasStored:!!old});continue;
  }
  const byDate=new Map(exact.events.map(x=>[x.date,x]));
  const known=new Set();
  let needsReview=false;
  for(const item of (Array.isArray(old?.events)?old.events:[])){
   const d=date(item?.date);
   if(!d){needsReview=true;continue;}
   if(d<'2026-01-01')continue;
   const v=byDate.get(d);
   if(!v){needsReview=true;rows.push({code,recordDate:d,status:'STORED_NOT_IN_VERIFIED_SOURCE'});continue;}
   if(known.has(d)){needsReview=true;rows.push({code,recordDate:d,status:'DUPLICATE_STORED_DATE'});continue;}
   known.add(d);
   const oldAmount=Number(item.amount),oldPayDate=date(item.payDate);
   if(!Number.isFinite(oldAmount)||oldAmount<=0||item.payDate&&!oldPayDate){needsReview=true;continue;}
   if(oldAmount!==v.amount || oldPayDate!==v.payDate){
    needsReview=true; rows.push({code,recordDate:d,status:'CORRECTION_CANDIDATE',
      before:{amount:oldAmount,payDate:oldPayDate},after:{amount:v.amount,payDate:v.payDate}});
   }
  }
  for(const [d,v] of byDate) if(!known.has(d)){needsReview=true;rows.push({code,recordDate:d,status:'MISSING_STORED_EVENT',candidate:{amount:v.amount,payDate:v.payDate}});}
  if(old && !Array.isArray(old.events)) {needsReview=true;rows.push({code,status:'STORED_EVENT_DETAIL_UNAVAILABLE'});}
  if(!needsReview)rows.push({code,status:'AMOUNTS_AND_DATES_MATCH',storedIdentityProven:ctx._isExactDomesticDividendRecord_(code,old)});
 }
 for(const alias of Object.keys(stored||{})) if(!key(alias)&&!alias.startsWith('USD:')&&pick(stored[alias]?.source)==='PUBLIC_DATA')
   rows.push({status:'LEGACY_ALIAS_UNMAPPED'}); // Report count without leaking the name.
 return {mode:'READ_ONLY_REVIEW',originalDataWritten:false,rows};
}
