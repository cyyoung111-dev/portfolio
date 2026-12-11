// Review candidate, #734. Never publishes, changes properties, or writes Sheets.
// --test: isolated policy and quote tests.
// --build <exact v377 Code file> <new output file>: exact Git blob identity required.
// --build-browser <exact reviewed browser file> <new output file>: exact main blob required.
// Existing gate stays OPEN for reads. Owner sets issue734_legacy_read_only_v1=READ_ONLY
// only in the actual controlled cutover, with pre-switch writer terminal evidence.
// No proof of external/old deployment exclusion; do not activate new Writer on this alone.
// Unreviewed actions remain denied. Source history uses existing uncached calculation. Verify actual
// bootstrap response, ledger v2, all required UI actions, FX completeness, and no writes.
// Existing v377 and browser originals remain the rollback pair.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {Script} from 'node:vm';
function _issue734LegacyReadPolicy_(p,method){
  if(!p||typeof p.action!=="string")return false;
  if(p.action==="getPortfolioSyncReceipt")return method==="POST"&&p.kind==="syncTradesV2"&&String(p.tradeLedgerProtocolVersion)==="2";
  if(p.action==="getPrices")return typeof p.codes==="string"&&p.codes.trim()!==""&&(p.persist===undefined||p.persist===""||p.persist==="0");
  return ["getBootstrap","getSettings","getCodeList","getCodeListReadOnly","getTrades","getHoldings","getPriceHistory","getHistory","getHistoryDetail","getHistorySource","getHistorySourceDetail","getExchangeRateHistory","getDividendSettings","getRealEstateSettings","getFundUnits"].indexOf(p.action)>=0;
}
function _issue734LegacyStoredQuotes_(codesParam,asOf,entries,master,fxRows){
  var codes=Array.from(new Set(String(codesParam).split(",").map(function(x){return x.trim();}).filter(Boolean)));
  if(!codes.length||codes.some(function(c){return !/^[A-Za-z0-9._:^=/-]{1,64}$/.test(c)||c==="__proto__"||c==="constructor"||c==="prototype";}))throw Error("LEGACY_READ_ONLY_INVALID_CODES");
  var prices=Object.create(null),priceDates=Object.create(null),currencies=Object.create(null),rates=Object.create(null),rateDates=Object.create(null),missing=[],missingFx=[],fallback=[],conflict=Object.create(null);
  codes.forEach(function(c){
    var matches=master.filter(function(m){return m.code===c;});
    var e=Object.prototype.hasOwnProperty.call(entries,c)?entries[c]:null;
    var currency=matches.length===1?String(matches[0].currency||"").toUpperCase():"";
    if(!/^[A-Z]{3}$/.test(currency)||!e||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||e.date>asOf||!Number.isFinite(Number(e.price))||Number(e.price)<=0){missing.push(c);return;}
    prices[c]=Number(e.price);priceDates[c]=e.date;currencies[c]=currency;
    if(e.date<asOf)fallback.push({code:c,priceDate:e.date});
  });
  var needed=Array.from(new Set(Object.keys(currencies).map(function(c){return currencies[c];}).filter(function(c){return c!=="KRW";})));
  fxRows.forEach(function(r){
    var c=String(r.currency||"").toUpperCase(),d=String(r.date||""),v=Number(r.rate);
    if(needed.indexOf(c)<0||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>asOf||!Number.isFinite(v)||v<=0)return;
    if(!rateDates[c]||d>rateDates[c]){rateDates[c]=d;rates[c]=v;conflict[c]=false;}
    else if(d===rateDates[c]&&rates[c]!==v)conflict[c]=true;
  });
  needed.forEach(function(c){if(!rates[c]||conflict[c]){delete rates[c];delete rateDates[c];missingFx.push(c);}});
  return {prices:prices,priceDates:priceDates,priceCurrencies:currencies,missing:missing,exchangeRates:rates,exchangeRateDates:rateDates,legacyReadOnly:true,priceLookup:{storedOnly:true,missingFx:missingFx,requestedCount:codes.length,recentHistoryFallbackCount:fallback.length,recentHistoryFallbackItems:fallback,snapshotCreated:false,triggerAutoFixed:false,confirmedSnapshotDate:"",snapshotDate:""}};
}
function patchGas(source,helpers){
  function edit(name,anchor,addition){
    var start=source.indexOf("function "+name+"(");
    if(start<0||source.indexOf("function "+name+"(",start+1)>=0)throw Error("FUNCTION:"+name);
    var next=source.indexOf("\nfunction ",start+1);if(next<0)next=source.length;
    var part=source.slice(start,next),i=part.indexOf(anchor);
    if(i<0||part.indexOf(anchor,i+anchor.length)>=0)throw Error("ANCHOR:"+name);
    source=source.slice(0,start)+part.slice(0,i+anchor.length)+addition+part.slice(i+anchor.length)+source.slice(next);
  }
  if(source.indexOf("issue734_legacy_read_only_v1")>=0)throw Error("ALREADY_PATCHED");
  var auth="if (!_isAuthorizedRequest(params)) return jsonError('인증 실패');";
  ["doGet","_dispatchPortfolioPost_"].forEach(function(n){var method=n==="doGet"?"GET":"POST";edit(n,auth,"\n  if (_issue734LegacyReadOnlyMode_()) return _issue734LegacyReadDispatch_(params,"+JSON.stringify(method)+");");});
  edit("_settlePendingCodeDeleteForRead_","if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('_settlePendingCodeDeleteForRead_', _settlePendingCodeDeleteForRead_, this, arguments);","\n  if (_issue734LegacyReadOnlyMode_()) {\n    if (PropertiesService.getScriptProperties().getProperty(CODE_DELETE_TXN_KEY_)) throw Error('LEGACY_READ_ONLY_PENDING');\n    return;\n  }");
  edit("_issue507GateEnter_","var s=_issue507GateReconcile_(props,_issue507GateRead_(props));","\n    if (_issue734LegacyReadOnlyMode_(props) && name !== 'doGet' && name !== 'doPost') throw Error('LEGACY_READ_ONLY');");
  return source+"\n"+helpers+"\n";
}
function patchBrowser(source){
  function replaceOne(a,b){
    var i=source.indexOf(a);if(i<0||source.indexOf(a,i+a.length)>=0)throw Error("BROWSER_ANCHOR:"+a);
    source=source.slice(0,i)+b+source.slice(i+a.length);
  }
  if(source.indexOf("_issue734LegacyReadTargets_")>=0)throw Error("ALREADY_PATCHED");
  replaceOne("async function requestGsheetActionJson(action, params, opts) {",
    "const _issue734LegacyReadTargets_ = new Set();\n"+_issue734LegacyReadPolicy_.toString()+"\nasync function requestGsheetActionJson(action, params, opts) {");
  var anchor="const targetUrl = String(o.targetUrl || GSHEET_API_URL || '').trim();";
  ["requestGsheetActionJson","requestGsheetFormJson"].forEach(function(name){
    var i=source.indexOf("async function "+name+"("),j=source.indexOf("\nfunction ",i+1),k=source.indexOf(anchor,i);
    if(i<0||k<i||(j>=0&&k>=j))throw Error("BROWSER_TARGET:"+name);
    source=source.slice(0,k+anchor.length)+"\n  if (_issue734LegacyReadTargets_.has(targetUrl) && !_issue734LegacyReadPolicy_({...params,action}, "+(name==="requestGsheetFormJson"?JSON.stringify("POST"):"(getGsheetAccessToken()?'POST':'GET')")+")) return {status:'error',errorCode:'LEGACY_READ_ONLY',message:'기존 저장소 읽기 전용',legacyReadOnly:true};"+source.slice(k+anchor.length);
  });
  replaceOne("return requestJsonWithPolicy(url, { ...o, action });","return requestJsonWithPolicy(url, { ...o, action, targetUrl });");
  replaceOne("return requestJsonWithPolicy(targetUrl, { ...o, action, fetchOptions });","return requestJsonWithPolicy(targetUrl, { ...o, action, fetchOptions, targetUrl });");
  replaceOne("      return body;","      if (o.targetUrl && body?.legacyReadOnly===true) _issue734LegacyReadTargets_.add(o.targetUrl);\n      // Keep this fence for the lifetime of the page. Reload after owner rollback.\n      return body;");
  return source;
}
function test(){
  let n=0;function check(ok,label){if(!ok)throw Error("TEST:"+label);n++;}
  for(const p of [{},{action:"saveManualPrice"},{action:"syncTrades"},{action:"getPrices",codes:"A",persist:"1"},{action:"getPrices",codes:"A",persist:true},{action:"getPrices",codes:"A",persist:"false"},{action:"constructor"},{action:"unreviewedAction"}])check(!_issue734LegacyReadPolicy_(p),JSON.stringify(p));
  for(const p of [{action:"getBootstrap"},{action:"getPrices",codes:"A",persist:"0"},{action:"getPrices",codes:"A"},{action:"getPriceHistory"},{action:"getHistorySource"},{action:"getHistorySourceDetail"},{action:"getTrades"}])check(_issue734LegacyReadPolicy_(p),JSON.stringify(p));

  // v377 dispatch contract: POST parsing/admission stays unchanged; both HTTP
  // routes are fenced only after the actual authentication statement.
  const auth="if (!_isAuthorizedRequest(params)) return jsonError('인증 실패');";
  const fixture=[
    "function doGet(params) { "+auth+" return 'GET:'+params.action; }",
    "function doPost(e) { return _dispatchPortfolioPost_(e.parameter); }",
    "function _dispatchPortfolioPost_(params) { "+auth+" return 'POST:'+params.action; }",
    "function _settlePendingCodeDeleteForRead_(ss) { if (typeof _issue507GateInside_ !== 'undefined' && !_issue507GateInside_) return _issue507GateInvoke_('_settlePendingCodeDeleteForRead_', _settlePendingCodeDeleteForRead_, this, arguments); }",
    "function _issue507GateEnter_(props,name) { var s=_issue507GateReconcile_(props,_issue507GateRead_(props)); return s; }"
  ].join("\n");
  const patched=patchGas(fixture,"");
  check(patched.includes("function doPost(e) { return _dispatchPortfolioPost_(e.parameter); }"),"POST wrapper unchanged");
  const fences=["GET","POST"].map(method=>"if (_issue734LegacyReadOnlyMode_()) return _issue734LegacyReadDispatch_(params,"+JSON.stringify(method)+");");
  check(fences.every(f=>patched.split(f).length===2),"two exact authenticated fences");
  check(fences.every(f=>patched.includes(auth+"\n  "+f)),"fence after auth");
  // Synthetic dispatcher, not actual GAS; tests normal-mode parity and denial.
  const run=new Function("_isAuthorizedRequest","jsonError","_issue734LegacyReadOnlyMode_","_issue734LegacyReadDispatch_",patched+"\nreturn {doGet,doPost};");
  let readonly=false;
  const http=run(p=>p.token==="test",m=>m,()=>readonly,(p,method)=>_issue734LegacyReadPolicy_(p,method)?"READ":"DENIED");
  check(http.doGet({token:"bad",action:"getBootstrap"})==="인증 실패","GET auth remains first");
  check(http.doPost({parameter:{token:"bad",action:"getBootstrap"}})==="인증 실패","POST auth remains first");
  check(http.doPost({parameter:{token:"test",action:"syncTrades"}})==="POST:syncTrades","normal POST unchanged");
  readonly=true;
  check(http.doGet({token:"test",action:"getBootstrap"})==="READ","GET read allowed");
  check(http.doPost({parameter:{token:"test",action:"getBootstrap"}})==="READ","POST read allowed");
  for(const action of ["getNhIndexProbe","getNhNightProbe","saveNhConfig","syncTrades","saveManualPrice","unknown",""]){
    check(http.doPost({parameter:{token:"test",action}})==="DENIED","POST denied:"+action);
  }
  const receipt={action:"getPortfolioSyncReceipt",kind:"syncTradesV2",tradeLedgerProtocolVersion:"2",token:"test"};
  check(http.doPost({parameter:receipt})==="READ","exact V2 POST receipt");
  check(http.doGet(receipt)==="DENIED","GET receipt denied");
  check(http.doPost({parameter:{...receipt,kind:"syncTrades"}})==="DENIED","legacy receipt denied");
  check(http.doPost({parameter:{...receipt,tradeLedgerProtocolVersion:"1"}})==="DENIED","wrong receipt protocol denied");
  check(http.doPost({parameter:{...receipt,token:"bad"}})==="인증 실패","receipt auth");
  for(const broken of [fixture.replace("function _dispatchPortfolioPost_(", "function wrong("),fixture.replace("function _dispatchPortfolioPost_(params) { "+auth,"function _dispatchPortfolioPost_(params) {"),fixture.replace("function _dispatchPortfolioPost_(params) { "+auth,"function _dispatchPortfolioPost_(params) { "+auth+" "+auth)]){
    let rejected=false;try{patchGas(broken,"");}catch(e){rejected=true;}check(rejected,"missing/duplicate dispatch anchor rejected");
  }
  const entries={A:{date:"2026-12-11",price:12.34},B:{date:"2026-12-13",price:20},C:{date:"2026-12-11",price:7},D:{date:"2026-12-11",price:2}};
  const master=[{code:"A",currency:"USD"},{code:"B",currency:"KRW"},{code:"C",currency:"JPY"},{code:"D",currency:"EUR"}];
  const fx=[{date:"2026-12-11",currency:"USD",rate:1400},{date:"2026-12-13",currency:"USD",rate:1500},{date:"2026-12-11",currency:"JPY",rate:9},{date:"2026-12-11",currency:"JPY",rate:10}];
  const x=_issue734LegacyStoredQuotes_("A,B,C,D,Z,A","2026-12-12",entries,master,fx);
  check(x.prices.A===12.34&&x.priceDates.A==="2026-12-11","fraction/date");
  check(x.missing.join(",")==="B,Z","missing/future");
  check(x.exchangeRates.USD===1400&&x.exchangeRateDates.USD==="2026-12-11","stored FX");
  check(x.priceLookup.missingFx.join(",")==="JPY,EUR"&&!Object.hasOwn(x.exchangeRates,"JPY"),"missing/conflicting FX");
  check(x.priceLookup.recentHistoryFallbackCount===3&&x.priceLookup.triggerAutoFixed===false,"fallback only");
  check(!x.priceLookup.snapshotCreated,"no persistence claim");
  check(_issue734LegacyStoredQuotes_("A","2026-12-12",entries,[{code:"A",currency:""}],[]).missing[0]==="A","unknown currency refused");
  let refused=false;try{_issue734LegacyStoredQuotes_("__proto__","2026-12-12",{},[],[]);}catch(e){refused=true;}check(refused,"invalid code");

  // Execute the generated GAS dispatcher against status-preserving JSON helpers
  // and read-only stubs (no sheet or property writes).
  let fxBody, receiptCalls=0;
  const jsonOkMock=extra=>({getContent:()=>JSON.stringify({status:"ok",...extra})});
  const jsonErrorMock=(message,extra)=>({getContent:()=>JSON.stringify({status:"error",message,...extra})});
  const masterRows=[["A","test","stock","","USD","NYSE"]];
  const sheet={getLastRow:()=>2,getLastColumn:()=>6,getRange:()=>({getValues:()=>masterRows})};
  const fxDispatch=new Function("_issue507GateInside_","jsonOk","jsonError","handleGetExchangeRateHistory","handleTradeV2ReceiptReadOnly_","getss","today","getLatestPriceHistoryEntries","getCodeItems","CONFIG","_cleanCode",helpers+"\nreturn _issue734LegacyReadDispatch_;")(
    true,jsonOkMock,jsonErrorMock,()=>jsonOkMock(fxBody),p=>{receiptCalls++;return jsonOkMock({kind:p.kind,receiptState:"PARTIAL"});},
    ()=>({getSheetByName:()=>sheet}),()=>"2026-12-12",()=>({A:{date:"2026-12-11",price:12.34}}),()=>[{code:"A",currency:"USD"}],{SHEET_CODES:"codes"},x=>x);
  function invoke(p,method="POST"){return JSON.parse(fxDispatch(p,method).getContent());}
  for(const status of ["CONFIRMED","NO_DATA","MISSING_SOURCE","INVALID_SCHEMA","error"]){
    fxBody={status,history:status==="CONFIRMED"?[{date:"2026-12-11",currency:"USD",rate:1400}]:[],source:"환율이력"};
    const direct=invoke({action:"getExchangeRateHistory"});
    check(direct.status===status&&direct.legacyReadOnly===true&&direct.source==="환율이력","FX history status:"+status);
    const quote=invoke({action:"getPrices",codes:"A",persist:"0"});
    check(quote.status==="ok"&&quote.prices.A===12.34,"stored quote survives:"+status);
    check(quote.priceLookup.exchangeRateHistoryStatus===(status==="error"?"UNVERIFIED":status),"FX diagnostic:"+status);
    check(status==="CONFIRMED"?quote.exchangeRates.USD===1400:!Object.hasOwn(quote.exchangeRates,"USD")&&quote.priceLookup.missingFx.includes("USD"),"no invented FX:"+status);
  }
  check(invoke(receipt).receiptState==="PARTIAL"&&receiptCalls===1,"receipt state preserved");
  check(invoke(receipt,"GET").status==="error"&&receiptCalls===1,"no GET receipt handler");
  check(invoke({...receipt,kind:"syncTrades"}).status==="error"&&receiptCalls===1,"no v1 receipt handler");
  return n;
}
const helpers="\nfunction _issue734LegacyReadOnlyMode_(props) {\n  var mode=(props||PropertiesService.getScriptProperties()).getProperty('issue734_legacy_read_only_v1');\n  return mode!==null && mode!=='OPEN';\n}\nfunction _issue734LegacyReadPolicy_(p,method){\n  if(!p||typeof p.action!==\"string\")return false;\n  if(p.action===\"getPortfolioSyncReceipt\")return method===\"POST\"&&p.kind===\"syncTradesV2\"&&String(p.tradeLedgerProtocolVersion)===\"2\";\n  if(p.action===\"getPrices\")return typeof p.codes===\"string\"&&p.codes.trim()!==\"\"&&(p.persist===undefined||p.persist===\"\"||p.persist===\"0\");\n  return [\"getBootstrap\",\"getSettings\",\"getCodeList\",\"getCodeListReadOnly\",\"getTrades\",\"getHoldings\",\"getPriceHistory\",\"getHistory\",\"getHistoryDetail\",\"getHistorySource\",\"getHistorySourceDetail\",\"getExchangeRateHistory\",\"getDividendSettings\",\"getRealEstateSettings\",\"getFundUnits\"].indexOf(p.action)>=0;\n}\nfunction _issue734LegacyStoredQuotes_(codesParam,asOf,entries,master,fxRows){\n  var codes=Array.from(new Set(String(codesParam).split(\",\").map(function(x){return x.trim();}).filter(Boolean)));\n  if(!codes.length||codes.some(function(c){return !/^[A-Za-z0-9._:^=/-]{1,64}$/.test(c)||c===\"__proto__\"||c===\"constructor\"||c===\"prototype\";}))throw Error(\"LEGACY_READ_ONLY_INVALID_CODES\");\n  var prices=Object.create(null),priceDates=Object.create(null),currencies=Object.create(null),rates=Object.create(null),rateDates=Object.create(null),missing=[],missingFx=[],fallback=[],conflict=Object.create(null);\n  codes.forEach(function(c){\n    var matches=master.filter(function(m){return m.code===c;});\n    var e=Object.prototype.hasOwnProperty.call(entries,c)?entries[c]:null;\n    var currency=matches.length===1?String(matches[0].currency||\"\").toUpperCase():\"\";\n    if(!/^[A-Z]{3}$/.test(currency)||!e||!/^\\d{4}-\\d{2}-\\d{2}$/.test(e.date)||e.date>asOf||!Number.isFinite(Number(e.price))||Number(e.price)<=0){missing.push(c);return;}\n    prices[c]=Number(e.price);priceDates[c]=e.date;currencies[c]=currency;\n    if(e.date<asOf)fallback.push({code:c,priceDate:e.date});\n  });\n  var needed=Array.from(new Set(Object.keys(currencies).map(function(c){return currencies[c];}).filter(function(c){return c!==\"KRW\";})));\n  fxRows.forEach(function(r){\n    var c=String(r.currency||\"\").toUpperCase(),d=String(r.date||\"\"),v=Number(r.rate);\n    if(needed.indexOf(c)<0||!/^\\d{4}-\\d{2}-\\d{2}$/.test(d)||d>asOf||!Number.isFinite(v)||v<=0)return;\n    if(!rateDates[c]||d>rateDates[c]){rateDates[c]=d;rates[c]=v;conflict[c]=false;}\n    else if(d===rateDates[c]&&rates[c]!==v)conflict[c]=true;\n  });\n  needed.forEach(function(c){if(!rates[c]||conflict[c]){delete rates[c];delete rateDates[c];missingFx.push(c);}});\n  return {prices:prices,priceDates:priceDates,priceCurrencies:currencies,missing:missing,exchangeRates:rates,exchangeRateDates:rateDates,legacyReadOnly:true,priceLookup:{storedOnly:true,missingFx:missingFx,requestedCount:codes.length,recentHistoryFallbackCount:fallback.length,recentHistoryFallbackItems:fallback,snapshotCreated:false,triggerAutoFixed:false,confirmedSnapshotDate:\"\",snapshotDate:\"\"}};\n}\nfunction _issue734LegacyReadDispatch_(p,method) {\n  if (!_issue507GateInside_) return jsonError('LEGACY_READ_ONLY_NOT_ADMITTED');\n  if (!_issue734LegacyReadPolicy_(p,method)) return jsonError('LEGACY_READ_ONLY', {errorCode:'LEGACY_READ_ONLY',legacyReadOnly:true});\n  try {\n    var out;\n    switch(p.action) {\n      case 'getBootstrap': out=handleGetBootstrap();break;\n      case 'getSettings': out=handleGetSettings();break;\n      case 'getCodeList': out=handleGetCodeList();break;\n      case 'getCodeListReadOnly': out=handleGetCodeListReadOnly();break;\n      case 'getTrades': out=handleGetTrades();break;\n      case 'getPortfolioSyncReceipt': out=handleTradeV2ReceiptReadOnly_(p);break;\n      case 'getHoldings': out=handleGetHoldings();break;\n      case 'getPriceHistory': out=handleGetPriceHistory(p.from||'',p.to||'',p.codes||'');break;\n      case 'getHistory': out=handleGetHistory(p.from||'',p.to||'');break;\n      case 'getHistoryDetail': out=handleGetHistoryDetail(p.date||'');break;\n      // The ordinary cached handler can migrate revision ScriptProperties. Use its existing uncached read/calculation path.\n      case 'getHistorySource': out=jsonOk(_historySourceBuild(p.from||'',p.to||''));break;\n      case 'getHistorySourceDetail': out=handleGetHistorySourceDetail(p.date||'');break;\n      case 'getExchangeRateHistory': out=handleGetExchangeRateHistory(p.from||'',p.to||'',p.currencies||'USD');break;\n      case 'getDividendSettings': out=handleGetDividendSettings();break;\n      case 'getRealEstateSettings': out=handleGetRealEstateSettings();break;\n      case 'getFundUnits': out=handleGetFundUnits();break;\n      case 'getPrices':\n        var ss=getss(), date=today(), codes=p.codes.split(',').map(function(c){return c.trim();}).filter(Boolean);\n        if(!codes.length||codes.some(function(c){return !/^[A-Za-z0-9._:^=/-]{1,64}$/.test(c)||c==='__proto__'||c==='constructor'||c==='prototype';}))throw Error('LEGACY_READ_ONLY_INVALID_CODES');\n        var entries=getLatestPriceHistoryEntries(ss,codes,date,true), master=getCodeItems(ss,true);\n        // The normal code reader defaults blank currencies to KRW. Never infer foreign currency that way.\n        var cs=ss.getSheetByName(CONFIG.SHEET_CODES), raw=Object.create(null);\n        if(cs&&cs.getLastRow()>1){cs.getRange(2,1,cs.getLastRow()-1,Math.max(6,cs.getLastColumn())).getValues().forEach(function(row){\n          var code=_cleanCode(row[0]), currency=String(row[4]||'').trim().toUpperCase(), market=String(row[5]||'').trim().toUpperCase();\n          if(!code)return;\n          var foreign=/^[A-Z]{1,5}(\\.[A-Z])?$/.test(code)||/(^|[^A-Z])(NASDAQ|NYSE|AMEX|US|JP|TSE|HK|HKEX|TOKYO|JAPAN|HONGKONG)([^A-Z]|$)/.test(market);\n          if(currency==='KRW'&&foreign)currency='';\n          if(!currency&&!foreign&&/^[0-9][0-9A-Z]{5}$/.test(code))currency='KRW';\n          if(Object.prototype.hasOwnProperty.call(raw,code))raw[code]='';else raw[code]=currency;\n        });}\n        master=master.map(function(m){return {code:m.code,currency:raw[m.code]||''};});\n        var cur=Array.from(new Set(master.filter(function(m){return codes.indexOf(m.code)>=0 && m.currency && m.currency!=='KRW';}).map(function(m){return m.currency;})));\n        var fx=cur.length?JSON.parse(handleGetExchangeRateHistory('',date,cur.join(',')).getContent()):{status:'NOT_REQUIRED',history:[]};\n        var fxStatus=cur.length?String(fx.status||'UNVERIFIED'):'NOT_REQUIRED';\n        var verifiedFx=fxStatus==='CONFIRMED'&&Array.isArray(fx.history)&&fx.history.length>0;\n        if(fxStatus==='CONFIRMED'&&!verifiedFx)fxStatus='UNVERIFIED';\n        if(['CONFIRMED','NO_DATA','MISSING_SOURCE','INVALID_SCHEMA','NOT_REQUIRED'].indexOf(fxStatus)<0)fxStatus='UNVERIFIED';\n        var result=_issue734LegacyStoredQuotes_(p.codes,date,entries,master,verifiedFx?fx.history:[]);\n        result.priceLookup.exchangeRateHistoryStatus=fxStatus;\n        return jsonOk(result);\n      default: return jsonError('LEGACY_READ_ONLY');\n    }\n    var body=JSON.parse(out.getContent());\n    body.legacyReadOnly=true;\n    if(p.action==='getExchangeRateHistory'||p.action==='getPortfolioSyncReceipt')return jsonOk(body);\n    if(body.status==='ok')return jsonOk(body);\n    return jsonError(body.message||'LEGACY_READ_ONLY_READ_FAILED',{errorCode:body.errorCode||'LEGACY_READ_ONLY_READ_FAILED',legacyReadOnly:true});\n  }catch(e){return jsonError('LEGACY_READ_ONLY_READ_FAILED',{errorCode:'LEGACY_READ_ONLY_READ_FAILED',legacyReadOnly:true});}\n}\n";
const [mode,input,output]=process.argv.slice(2);
console.log('policy/quote checks:',test());
if(mode==='--build'||mode==='--build-browser'){
  if(!input||!output)throw Error('INPUT_OUTPUT_REQUIRED');
  const bytes=readFileSync(input);
  const sha=createHash('sha1').update('blob '+bytes.length).update(Buffer.from([0])).update(bytes).digest('hex');
  const expected=mode==='--build'?'64b000467b12b4d2f09b00e5d886530d1fe1afa1':'a4ef2a36c15271953376604fe699ea0b7c301da3';
  if(sha!==expected)throw Error('PINNED_SOURCE_BLOB_MISMATCH');
  const source=mode==='--build'?patchGas(bytes.toString('utf8'),helpers):patchBrowser(bytes.toString('utf8'));
  new Script(source);
  writeFileSync(output,source,{flag:'wx'});
  console.log('review candidate generated; NOT deployed');
}else if(mode!=='--test')throw Error('TEST_OR_BUILD_REQUIRED');
