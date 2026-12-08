import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gasFunctions,gasReceiptFunctions,candidateGuard} from './domestic-dividend-identity-contract.mjs';
const paths={
 gas:['src/gas/apps_script.gs','954fd4aeae767ddac0cb161d3a81003b5b699d1c'],
 web:['src/web/features/dividend/mgmt_div.js','19da83e1e63ca46047826cd5e8fa90a12e4438af'],
 scheduled:['scripts/run-dividend-source-refresh.mjs',['4d141bbefbf86d30315680fc41d1bcd2ae558cc7','424322689b598983e8ce9f3e8226f3457c5e6ea6']],
};
const blob=s=>{ const b=Buffer.from(s);return createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'); };
const one=(s,a,b)=>{assert.equal(s.split(a).length,2,'anchor moved: '+a.slice(0,72));return s.replace(a,()=>b);};
const many=(s,a,b,n)=>{assert.equal(s.split(a).length,n+1,'anchors moved: '+a.slice(0,72));return s.replaceAll(a,()=>b);};
export function composeDomesticDividendSystemReview() {
 let [gas,web,scheduled]=Object.values(paths).map(([f,sha])=>{const s=readFileSync(new URL('../'+f, import.meta.url),'utf8');assert.ok((Array.isArray(sha)?sha:[sha]).includes(blob(s)),f);return s;});
 gas=one(gas,"  if (params.action === 'dividendPublic') {",`  if (params.action === 'dividendPublicExact') {
    return handleDomesticDividendExact(String(params.codes || '').split(','), _getPublicDataApiKey());
  }
  if (params.action === 'dividendPublic') {`);
 gas=one(gas,"'dividend', 'dividendPublic',","'dividend', 'dividendPublic', 'dividendPublicExact',");
 gas=one(gas,'function handleDividendPublicFetch(',gasFunctions+'\n'+gasReceiptFunctions+'\n'+candidateGuard+'\nfunction handleDividendPublicFetch(');
 gas=one(gas,'function _preserveSeibroDivData(existingDivData, incomingDivData) {','function _preserveSeibroDivData(existingDivData, incomingDivData, receiptNow) {');
 gas=one(gas,'  Object.keys(existingDivData || {}).forEach(function(key) {',`  Object.keys(incomingDivData || {}).forEach(function(key) {
    var incoming=incomingDivData[key], source=String(incoming && incoming.source || '').toUpperCase();
    if (source !== 'PUBLIC_DATA' && source !== 'GOOGLEFINANCE') return;
    if (source === 'PUBLIC_DATA' && _verifyDomesticDividendReceipt_(key,incoming,receiptNow===undefined?Date.now():receiptNow)) {
      merged[key]=Object.assign({},incoming);
      delete merged[key].identityReceipt;
      return;
    }
    if (Object.prototype.hasOwnProperty.call(existingDivData || {},key)) merged[key]=existingDivData[key];
    else delete merged[key];
  });
  Object.keys(existingDivData || {}).forEach(function(key) {`);
 gas=one(gas,'    settings.DIVDATA = _preserveSeibroDivData(existingDivData, divData);',`    // Full generic settings still protect DIVDATA; this is the dedicated save.
    // Refuse the whole mixed patch on invalid automatic input, instead of
    // returning saved:true while quietly preserving old values.
    var receiptNow=Date.now();
    var rejected=Object.keys(divData || {}).some(function(code) {
      var next=divData[code], old=existingDivData[code], source=String(next && next.source || '').toUpperCase();
      if(JSON.stringify(next)===JSON.stringify(old))return false; // unchanged older client echo
      var containsAutomatic=Array.isArray(next && next.events)&&next.events.some(function(e) {
        return ['PUBLIC_DATA','GOOGLEFINANCE'].indexOf(String(e && e.source || '').toUpperCase())>=0;
      });
      if(source!=='PUBLIC_DATA' && source!=='GOOGLEFINANCE')return containsAutomatic || Boolean(next && next.identityReceipt);
      var previousSource=String(old && old.source || '').toUpperCase();
      return source!=='PUBLIC_DATA' || !_verifyDomesticDividendReceipt_(code,next,receiptNow)
        || previousSource==='MANUAL' || previousSource==='SEIBRO'
        || _domesticDividendChangesStoredFacts_(old,next);
    });
    if(rejected)return jsonError('자동 배당 저장 증거 불일치 · 기존 자료 유지',{errorCode:'DIVIDEND_EXACT_SAVE_UNVERIFIED'});
    settings.DIVDATA = _preserveSeibroDivData(existingDivData, divData, receiptNow);
    if (JSON.stringify(existingDivData) === JSON.stringify(settings.DIVDATA))
      return jsonOk({saved:true,key:'DIVDATA',unchanged:true});`);
 web=one(web,'function _normDivCode(code) {',candidateGuard+'\nfunction _normDivCode(code) {');
 web=one(web,".replace(/^A(?=\\d{6}$)/, '')",".replace(/^A(?=[A-Z0-9]{6}$)/, '')");
 web=one(web,"    if (!holding || !/^\\d{6}$/.test(_normDivCode(ep.code))) return false; // Korean public API only","    if (!holding || !/^(?=[A-Z0-9]*[0-9])[A-Z0-9]{6}$/.test(_normDivCode(ep.code))) return false;");
 web=one(web,"return !isEtf && !['TDF','펀드','FUND'].includes","return !isEtf && !['ETN','TDF','펀드','FUND'].includes");
 web=many(web,"_fetchDividendSource('dividendPublic', codeItems","_fetchDividendSource('dividendPublicExact', codeItems",2);
 web=one(web,"action === 'dividendPublic' ? 150000","action === 'dividendPublicExact' ? 150000");
 const a=web.indexOf('async function _fetchDividendSource('), b=web.indexOf('function _mergeDividendResults(',a);
 assert.ok(a>=0&&b>a);
 web=web.slice(0,a)+`async function _fetchDividendSource(action, codeItems, extraParams, requestOptions) {
  if(action!=='dividendPublicExact') throw new Error('배당 종목 식별이 없는 조회는 자동 저장에 사용하지 않습니다.');
  const targets=[...new Set(codeItems.map(x=>_normDivCode(x.code)).filter(Boolean))];
  const dividends = {}, noEvents = new Set();
  for(let start=0;start<targets.length;start+=40) {
    const part=targets.slice(start,start+40);
    const data=await requestGsheetActionJson(action,
      {codes:part.join(',')},{timeoutMs:150000,retry:0,preserveError:true,...(requestOptions||{})});
    if(!data||data.status!=='ok'||!data.dividends) {
      const e=new Error('배당 종목코드 확인 응답 오류');
      e.errorCode=data?.message==='인증 실패'?'GAS_AUTH_REJECTED':data?.errorCode;
      throw e;
    }
    if(data.identityContract!=='KRX_EXACT_V1') continue;
    for(const code of part) {
      const x=data.dividends[code], q=data.qualified?.[code];
      if(q?.code!==code||!/^KR[A-Z0-9]{9}[0-9]$/.test(String(q.isin||''))) continue;
      if(q.status==='EXACT_MATCH'&&q.isin===x?.securityIsin&&x?.identityReceipt&&_isExactDomesticDividendRecord_(code,x)) dividends[code]=x;
      else if(q.status==='NO_VERIFIED_EVENTS') noEvents.add(code);
    }
  }
  return {dividends,noEvents};
}

`+web.slice(b);
 web=one(web,"          source: ev?.source || obj?.source || '',","          source: ev?.source || obj?.source || '',\n          securityCode: ev?.securityCode, securityIsin: ev?.securityIsin,");
 web=one(web,"    next.source = obj?.source || 'GOOGLEFINANCE';","    next.source = obj?.source || 'GOOGLEFINANCE';\n    next.securityCode=obj?.securityCode; next.securityIsin=obj?.securityIsin; next.identityContract=obj?.identityContract; next.identityReceipt=obj?.identityReceipt;");
 web=one(web,'    DIVDATA[code] = next;',`    const clean = { ...next }; delete clean.identityReceipt; DIVDATA[code] = clean;`);
 // Code keys are the only base for automatic refresh. Manual name aliases are retained as protection only.
 web=one(web,"      const prev = DIVDATA[storeKey] || DIVDATA[divKey] || {};","      if (String(DIVDATA[divKey]?.source || '').toUpperCase() === 'MANUAL') return;\n      const prev = DIVDATA[storeKey] || {};");
 web=one(web,"      const prev = DIVDATA[storeKey] || DIVDATA[getDivKey(name)] || {};","      if (String(DIVDATA[getDivKey(name)]?.source || '').toUpperCase() === 'MANUAL') return;\n      const prev = DIVDATA[storeKey] || {};");
 scheduled=one(scheduled,'export async function runDividendRefresh(',candidateGuard+'\nexport async function runDividendRefresh(');
 scheduled=one(scheduled,scheduled.split('\n').find(l=>l.includes('const stocks=catalog.codes.filter')),String.raw` const stocks=[...new Map(catalog.codes.filter(c=> {
  const v=String(c.code||'').trim().toUpperCase(),market=String(c.market||'').toUpperCase(),currency=String(c.currency||c.cur||'').toUpperCase();
  return /^(?=[A-Z0-9]*[0-9])[A-Z0-9]{6}$/.test(v)&&(!market||['KR','KRX','KOSPI','KOSDAQ','KONEX'].includes(market))&&(!currency||currency==='KRW')
   && !['ETF','ETN','TDF','펀드','FUND'].includes(String(c.type||c.assetType||'').toUpperCase());
 }).map(c=>[String(c.code).trim().toUpperCase(),{...c,code:String(c.code).trim().toUpperCase()}])).values()];`);
 scheduled=one(scheduled,"  const pub=await call('dividendPublic',{codes:stocks.map(c=>c.code).join(','),names:stocks.map(c=>c.name).join('|')});\n  if(pub.status!=='ok'||!pub.dividends)throw Error('DIVIDEND_PUBLIC_REQUEST_FAILED');",`  const pub={dividends:{},qualified:{}};
  for(let start=0;start<stocks.length;start+=40) {
   const batch=stocks.slice(start,start+40);
   const res=await call('dividendPublicExact',{codes:batch.map(c=>c.code).join(',')});
   if(res.status!=='ok'||res.identityContract!=='KRX_EXACT_V1'||!res.dividends||!res.qualified)
     throw Error('DIVIDEND_EXACT_CONTRACT_UNAVAILABLE');
   for(const c of batch){pub.dividends[c.code]=res.dividends[c.code];pub.qualified[c.code]=res.qualified[c.code];}
  }`);
 const sr=scheduled.indexOf('   const retry=pub.diagnostics'), er=scheduled.indexOf('  stockUpdated=',sr);
 assert.ok(sr>=0&&er>sr);
 scheduled=scheduled.slice(0,sr)+`   const q=pub.qualified[c.code];
   if(q?.status==='EXACT_MATCH'&&q.code===c.code&&q.isin===x?.securityIsin&&x?.identityReceipt&&_isExactDomesticDividendRecord_(c.code,x)&&!(String(old?.source).toUpperCase()==='PUBLIC_DATA'&&hasChangedVerifiedPublicDividendAmounts(old?.events,x.events)))
     patch[c.code]={...old,...x,updatedAt:new Date().toISOString(),refreshState:'VERIFIED'};
  }
  for(const c of stocks){
   if(patch[c.code]||String(cached.divData[c.code]?.source).toUpperCase()==='MANUAL')continue;
   const q=pub.qualified[c.code];
   if(q?.status==='NO_VERIFIED_EVENTS'&&q.code===c.code&&/^KR[A-Z0-9]{9}[0-9]$/.test(String(q.isin||'')))stockNoEvents++;
  }
`+scheduled.slice(er);
 scheduled=one(scheduled,"'dividendPublic','saveDividendSettings'","'dividendPublicExact','saveDividendSettings'");
 scheduled=one(scheduled,"verified.divData?.[code]?.source!=='PUBLIC_DATA'","!_isExactDomesticDividendRecord_(code,verified.divData?.[code])");
 return {gas,web,scheduled};
}
