import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {preparePcMobileStoredPriceRead} from './prepare-pc-mobile-stored-price-read.mjs';
import {composePcMobileStoredPriceWebReview} from './compose-pc-mobile-stored-price-web-review.mjs';

function edit(text, anchor, next) {
  assert.equal(text.split(anchor).length, 2, 'query review source drift: '+anchor);
  return text.replace(anchor, () => next);
}

// Reuse NH's symbol/master/price validation and per-symbol cache. Unlike legacy
// getPrices, the preview never maintains triggers, writes Sheets, or changes auth.
const preview = String.raw`
function _quoteOnlyPreview_(ss, eligible, day, props) {
  var wanted=Object.create(null), byCode=Object.create(null), ambiguous=Object.create(null);
  eligible.forEach(function(pair){if(pair[1]==='unit')wanted[pair[0]]=true;});
  getCodeItems(ss,true).forEach(function(item){
    var code=_storedPriceCode_(item.code);
    if(!wanted[code])return;
    var validMarket=item.currency==='KRW'
      ? /^(KR|KRX|KOSPI|KOSDAQ|ETF|국내)$/.test(item.market)&&/^[A-Z0-9]{6}$/.test(code)
      : item.currency==='USD'&&/^(US|USA|NYSE|NASDAQ|AMEX|OTC|미국)$/.test(item.market)&&/^[A-Z][A-Z0-9.\-]{0,11}$/.test(code);
    if(!validMarket)return;
    if(byCode[code])ambiguous[code]=true;
    byCode[code]=Object.assign({},item,{code:code});
  });
  var items=Object.keys(byCode).sort().filter(function(code){return !ambiguous[code];})
    .map(function(code){return byCode[code];});
  if(!items.length||!_nhEnabled_())return [];
  var credentials=_nhCredentials_();
  if(!credentials.key||!credentials.secret)return [];
  var auth=_nhValidTokenRecord_(props.getProperty('NHPLUG_AUTH_RECORD_V1'),_nhTokenScope_(credentials));
  if(!auth)return [];
  var lock=LockService.getUserLock();
  if(!lock.tryLock(150))return [];
  try {
    var started=Date.now(), calls=0;
    var quotes=fetchPricesNh(items.slice(0,80),null,null,function(path,input){
      if(calls>=8||Date.now()-started>=10000)throw new Error('NH_TOKEN_PREVIEW_BUDGET');
      ++calls;
      return _nhJson_('https://api.nhplug.com:8443'+path,{
        method:'post',contentType:'application/json; charset=UTF-8',followRedirects:false,muteHttpExceptions:true,
        headers:{Authorization:'Bearer '+auth.token,'x-client-id':credentials.key,'x-client-secret':credentials.secret},
        payload:JSON.stringify({Input_0:input})
      });
    });
    var now=Date.now();
    return items.flatMap(function(item){
      var q=quotes[item.code], seen=q&&Date.parse(q.fetchedAt);
      if(!q||q.source!=='NH'||q.status!=='INDICATIVE'||q.currency!==item.currency||
          !Number.isFinite(q.price)||q.price<=0||!(now-seen>=0&&now-seen<60000))return [];
      // A domestic response does not attest the exchange date. Do not invent
      // one from the lookup date, and never promote it to a settlement price.
      if(q.currency==='USD'&&(!_storedPriceDay_(q.marketDate)||q.marketDate>day))return [];
      return [{code:item.code,price:q.price,currency:q.currency,marketDay:q.marketDate||null,observedAt:q.fetchedAt}];
    });
  } finally {lock.releaseLock();}
}
`;

export function composePcMobileQueryProcess(gasBase, webBase=fs.readFileSync('src/web/features/settings/settings_fetch.js','utf8')) {
  let gas=preparePcMobileStoredPriceRead(gasBase).candidate;
  const provider='function fetchPricesNh(items,timings,meta)';
  gas=edit(gas,provider,'function fetchPricesNh(items,timings,meta,quoteOnlyTransport)');
  const request='var body=_nhPost_(path,input,credentials),row=body&&body.Output_0;';
  gas=edit(gas,request,'var body=(quoteOnlyTransport||_nhPost_)(path,input,credentials),row=body&&body.Output_0;');
  gas=edit(gas,"k!=='action'&&k!=='date'&&k!=='accessToken';","k!=='action'&&k!=='date'&&k!=='accessToken'&&k!=='quotePreview';");
  gas=edit(gas,"if (!_storedPriceDay_(date)||date>today()) return failure('INVALID_DATE');",
    "if (!_storedPriceDay_(date)||date>today()) return failure('INVALID_DATE');\n"+
    "    if (params.quotePreview!==undefined&&(params.quotePreview!=='1'||date!==today())) return failure('INVALID_DATE');");
  const stored="    var after=_storedPriceUniverse_(hold);";
  gas=edit(gas,stored,"    var quotes=[];\n    if(params.quotePreview==='1'){try{quotes=_quoteOnlyPreview_(ss,eligible,date,props);}catch(_){}}\n"+stored);
  gas=edit(gas,'eligible:eligible.length,excluded:before.length-eligible.length});',
    'eligible:eligible.length,excluded:before.length-eligible.length,quotes:quotes});');
  gas=edit(gas,'function _storedPriceReadOnly_(params, duplicateField) {',preview+'function _storedPriceReadOnly_(params, duplicateField) {');
  gas=gas.replaceAll('portfolio-stored-price-read-v1','portfolio-query-separated-v2');

  const older=composePcMobileStoredPriceWebReview(fs.readFileSync('reference/pc-mobile-stored-price-web-1585.js.txt','utf8'));
  const from='async function _readServerStoredPriceLookup(';
  const to='let _manualPriceRefreshInFlight';
  const extract=s=>{
    const first=s.indexOf(from), last=s.indexOf(to);
    assert.ok(first>=0&&last>first&&s.indexOf(from,first+1)===-1&&s.indexOf(to,last+1)===-1,'web price-preview boundary drift');
    return s.slice(first,last);
  };
  let web=edit(webBase,extract(webBase),extract(older));
  web=web.replaceAll('portfolio-stored-price-read-v1','portfolio-query-separated-v2');
  web=edit(web,"'readStoredPriceLookup',{date},",
    "'readStoredPriceLookup',date===getDateStr(0)?{date,quotePreview:'1'}:{date},");
  web=edit(web,'timeoutMs:16000,accessTokenOverride:token','timeoutMs:25000,accessTokenOverride:token');
  const ret='  return {rows,eligible,excluded};';
  web=edit(web,ret,String.raw`
  const quoteSeen=new Set();
  const quotes=Array.isArray(data.quotes)&&data.quotes.length<=eligible ? data.quotes.filter(q=>{
    if(date!==getDateStr(0)||typeof q?.code!=='string'||!(/^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/).test(q.code)||
       q.code.length>16||/^F\d{5}$/.test(q.code)||quoteSeen.has(q.code)||
       !['KRW','USD'].includes(q.currency)||!Number.isFinite(q.price)||q.price<=0||
       typeof q.observedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(q.observedAt)||
       !(Math.abs(Date.now()-Date.parse(q.observedAt))<=90000)||
       !(q.marketDay===null&&q.currency==='KRW'||validDay(q.marketDay)&&q.marketDay<=date))return false;
    quoteSeen.add(q.code);
    return true;
  }) : [];
  return {rows,eligible,excluded,quotes};`);
  web=edit(web,'  if (!result?.rows?.length) {','  if (!result?.rows?.length && !result?.quotes?.length) {');
  const groups="  const groups = [['unit','일반 종목 · 저장 단가'],['fund','펀드 · 저장 총 평가액(NAV 아님)']];";
  web=edit(web,groups,String.raw`  const quoteDetail=result.quotes.length?'<strong>NH 조회값 · 평가 미반영</strong><ul>'
    +result.quotes.map(q=>'<li>'+q.code+' · '+fmt.format(q.price)+' '+q.currency
      +' · '+(q.marketDay?'거래일 '+q.marketDay:'거래소 시각 미확인')
      +' · 조회 '+new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(q.observedAt))+' KST</li>').join('')+'</ul>':'';
`+groups);
  web=edit(web,"  const summary = '서버 저장값 '+count+'/'+total+'건';",
    "  const summary = (result.quotes.length?'NH 조회값 '+result.quotes.length+'건 · ':'')+'서버 저장값 '+count+'/'+total+'건';");
  web=edit(web,"  setStatusLabel(_priceStatusLayout('⚠️ '+summary,",
    "  if (typeof autoLoadPrices === 'function')\n    autoLoadPrices.confirmedManualStoredPriceView = {target,generation,epoch,date:selectedDate,input:dateInput};\n"+
    "  setStatusLabel(_priceStatusLayout('⚠️ '+summary,");
  web=edit(web,"'실시간 가격·환산·평가 재계산 아님 · 미저장 거래와 저장 보호 유지'",
    "'복원과 별도 조회 · 환산·평가 재계산·저장 없음'");
  web=edit(web,"summary+' 보기</summary>'+detail+","summary+' 보기</summary>'+quoteDetail+detail+");
  web=edit(web,"  if (fullBtn && fullBtn.disabled) {\n    setStatusLabel('전체 데이터 복원 진행 중 · 완료 후 현재가를 갱신해주세요', 'warn');\n    return false;\n  }\n  const serverOnly = _needsServerOnlyPriceLookup();",
    "  const serverOnly = _needsServerOnlyPriceLookup() || !!fullBtn?.disabled;");
  web=edit(web,"  if (fullBtn) fullBtn.disabled = true;\n  if (!serverOnly)", "  if (fullBtn && !serverOnly) fullBtn.disabled = true;\n  if (!serverOnly)");
  web=edit(web,"      if (fullBtn) fullBtn.disabled = false;\n    }\n  })();\n  _manualPriceRefreshInFlight",
    "      if (fullBtn && !serverOnly) fullBtn.disabled = false;\n    }\n  })();\n  _manualPriceRefreshInFlight");
  new vm.Script(gas,{filename:'pc-mobile-query-review.gs'});
  new vm.Script(web,{filename:'pc-mobile-query-review.js'});
  return {web,gas,gasBlob:gitBlob(gas),webBlob:gitBlob(web),deploymentAuthorized:false};
}
