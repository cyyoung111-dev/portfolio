// Public specification audit only. No broker API, account inquiry, token,
// order, GAS or ledger access. Existing quote readers remain authoritative.
import {pathToFileURL} from 'node:url';
const DOC='https://www.nhplug.com/openapi-docs/';
export const QUOTE_CONTRACTS=[
 ['krstock','currentPrice',['iem_cd','market_cd'],{Output_0:['object','stck_prpr']}],
 ['krstock','etfCurrent',['iem_cd'],{Output_0:['object','stck_prpr']}],
 ['krstock','currentDaily',['iem_cd','market_cd','array_cnt','view_main_yn'],{Output_0:['array','bsop_date','stck_clpr']}],
 ['gbstock','current',['iem_cd'],{Output_0:['object','iem_cd','trdprc','trade_date']}],
 ['gbstock','period',['iem_cd','end_dt','count','maxavg','gubun','xtick','today_cls','market_cls'],{Output_1:['array','trade_date','bsop_date','close_prc']}],
 ['gbstock','symbolIndexFxPeriod',['iem_cd','end_dt','array_cnt','maxavg','gubun','xtick','today_cls'],{Output_0:['object','iem_cd'],Output_1:['array','bsop_date','ovrs_prpr']}],
 ['gbfuture','current',['exnm','iem_cd'],{Output_0:['object','exnm','iem_cd','last','bday','tdtm','pcls','cur']}],
 ['gbfuture','symbolDetail',['exnm','iem_cd'],{Output_0:['object','exnm','iem_cd','zymd','oymd','cymd','frhm','tohm','uymd','uhms','cur1']}]
];
export function inspectMarketSpec(asset,spec){
 return QUOTE_CONTRACTS.filter(x=>x[0]===asset).map(([group,route,inputs,outputs])=>{
  const path='/'+group+'/quote/v1/'+route;
  const op=spec?.paths?.[path]?.post;
  const req=op?.requestBody?.content?.['application/json']?.schema?.properties?.Input_0;
  const resp=op?.responses?.['200']?.content?.['application/json']?.schema?.properties;
  const missingInputs=inputs.filter(k=>!Object.hasOwn(req?.properties??{},k));
  const extraRequired=(Array.isArray(req?.required)?req.required:[]).filter(k=>!inputs.includes(k));
  const missingOutputs=[];
  for(const [block,[type,...fields]] of Object.entries(outputs)){
   const b=resp?.[block];
   if(b?.type!==type){missingOutputs.push(block+':'+type);continue;}
   const props=type==='array'?b.items?.properties:b.properties;
   for(const field of fields)if(!Object.hasOwn(props??{},field))missingOutputs.push(block+'.'+field);
  }
  // Required fields not sent by the documented caller need review. The
  // report never auto-edits readers or promotes a schema into live data.
  return {path,role:group==='gbfuture'?'CANDIDATE':'EXISTING',
   status:op&&req&&resp&&!missingInputs.length&&!extraRequired.length&&!missingOutputs.length?'DOCUMENTED':'SCHEMA_REVIEW_REQUIRED',
   missingInputs,extraRequired,missingOutputs};
 });
}
// Record the *documented* semantics of the actual failed fields using the
// public specification already fetched by this audit. Names alone cannot
// establish that a detail date is a session date or that a clock is HHmmss.
export function inspectCmeFieldEvidence(spec){
 const fields={
  current:['bday','tdtm','last','pcls','pind','cur'],
  symbolDetail:['zymd','oymd','cymd','frhm','tohm','uymd','uhms','cur1','adjv']
 };
 const bounded=value=>typeof value==='string'
  ?value.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,240):null;
 const metadata=field=>{
  if(!field||typeof field!=='object')return null;
  return {
   type:bounded(field.type),format:bounded(field.format),
   description:bounded(field.description),pattern:bounded(field.pattern),
   minLength:Number.isSafeInteger(field.minLength)?field.minLength:null,
   maxLength:Number.isSafeInteger(field.maxLength)?field.maxLength:null,
   example:typeof field.example==='string'?bounded(field.example):
    typeof field.example==='number'&&Number.isFinite(field.example)?field.example:null
  };
 };
 const routes=Object.entries(fields).map(([route,keys])=>{
  const path='/gbfuture/quote/v1/'+route,op=spec?.paths?.[path]?.post;
  const schema=op?.responses?.['200']?.content?.['application/json']?.schema;
  const props=schema?.properties?.Output_0?.properties;
  return {path,fields:Object.fromEntries(keys.map(key=>[key,metadata(props?.[key])]))};
 });
 const sessionRoutes=Object.entries(spec?.paths??{}).filter(([path,node])=>
  /^\/gbfuture\/quote\/v1\/[A-Za-z0-9_-]+$/.test(path)&&
  /장\s*운영|거래\s*시간|session|market\s*hours/i.test(String(node?.post?.summary??''))
 ).map(([path,node])=>{
  const op=node.post;
  const props=op?.responses?.['200']?.content?.['application/json']?.schema?.properties??{};
  const outputs=Object.entries(props).filter(([name])=>/^Output_\d+$/.test(name)).map(([name,block])=>{
   const fields=block?.type==='array'?block.items?.properties:block?.properties;
   return {name,type:bounded(block?.type),fields:Object.fromEntries(
    Object.entries(fields??{}).filter(([k])=>/^[A-Za-z0-9_]{1,40}$/.test(k)).map(([k,v])=>[k,metadata(v)])
   )};
  });
  return {path,summary:bounded(op.summary),outputs};
 }).slice(0,10);
 return {source:'NH_PUBLIC_OPENAPI',routes,sessionRoutes,
  authenticatedResponseVerified:false,clockTimezoneVerified:false,priceScaleVerified:false};
}
export async function auditMarketSpecs(fetchImpl=fetch){
 const groups=['krstock','gbstock','gbfuture'];
 const rows=await Promise.all(groups.map(async asset=>{
  try{
   const response=await fetchImpl(DOC+asset+'/openapi.json',{method:'GET',redirect:'error',signal:AbortSignal.timeout(25000)});
   if(!response?.ok)return {asset,status:'SPEC_UNAVAILABLE',http:response?.status??null};
   const spec=await response.json();
   if(!spec?.paths||typeof spec.paths!=='object')return {asset,status:'SPEC_UNVERIFIED'};
   const routes=inspectMarketSpec(asset,spec);
   return {asset,status:routes.every(r=>r.status==='DOCUMENTED')?'DOCUMENTED':'SCHEMA_REVIEW_REQUIRED',routes,
    ...(asset==='gbfuture'?{cmeFieldEvidence:inspectCmeFieldEvidence(spec)}:{})};
  }catch{return {asset,status:'SPEC_UNAVAILABLE'};}
 }));
 return {kind:'NH_MARKET_DATA_PUBLIC_CONTRACT',scope:'MARKET_DATA_ONLY',orders:0,accountQueries:0,tokenIssued:false,financialWrites:0,liveQuotesVerified:false,groups:rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await auditMarketSpecs();
 console.log(JSON.stringify(result));
 if(result.groups.some(g=>g.status!=='DOCUMENTED'))process.exitCode=1;
}
