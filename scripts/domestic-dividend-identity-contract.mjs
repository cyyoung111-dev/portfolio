// Standalone contract shared in review across GAS/browser/scheduled writer.
// GAS runtime source (only functions); no remote calls outside the existing provider adapter.
export const gasFunctions = String.raw`
function _domesticDividendCode_(value) {
  var v=String(value||'').trim().toUpperCase().replace(/^A(?=[0-9A-Z]{6}$)/,'');
  return /^(?=[A-Z0-9]*[0-9])[A-Z0-9]{6}$/.test(v) ? v : '';
}
function _domesticDividendIsin_(value) {
  var v=String(value||'').trim().toUpperCase();
  return /^KR[A-Z0-9]{9}[0-9]$/.test(v) ? v : '';
}
function _domesticDividendDate_(value) {
  var s=String(value||'').trim(), a=s.match(/^(\d{4})([-./]?)(\d\d)\2(\d\d)$/);
  if (!a) return '';
  var d=new Date(Date.UTC(+a[1],+a[3]-1,+a[4]));
  return d.getUTCFullYear()===+a[1]&&d.getUTCMonth()===+a[3]-1&&d.getUTCDate()===+a[4] ? a[1]+'-'+a[3]+'-'+a[4] : '';
}
function _domesticDividendClass_(value) {
  var v=String(value||'').replace(/\s/g,'');
  if (/우선주|우선주식|종류주/.test(v)) return 'PREFERRED';
  if (/보통주/.test(v)) return 'COMMON';
  return '';
}
function _domesticDividendIdentity_(raw) {
  var code=_domesticDividendCode_(raw && raw.srtnCd), isin=_domesticDividendIsin_(raw && raw.isinCd);
  var crno=String(raw && raw.crno || '').trim(), date=_domesticDividendDate_(raw && raw.basDt);
  return code && isin && /^\d{13}$/.test(crno) && date ? {code:code,isin:isin,crno:crno,date:date,
    kind:_domesticDividendClass_(raw.scrsItmsKcdNm),name:String(raw.itmsNm||'')} : null;
}
function handleDomesticDividendExact(codes, key) {
  if (!key) return jsonError('DIVIDEND_SOURCE_KEY_UNAVAILABLE');
  var targets=Array.from(new Set((codes||[]).map(_domesticDividendCode_).filter(Boolean)));
  if(targets.length>40) return jsonError('DIVIDEND_EXACT_BATCH_LIMIT');
  var base='https://apis.data.go.kr/1160100/GetKrxListedInfoService_V2/getItemInfo_V2';
  var minimal='?serviceKey='+_publicServiceKeyParam(key)+'&pageNo=1&numOfRows=10&resultType=json';
  var opts=function(url){return {url:url,muteHttpExceptions:true,followRedirects:false};};
  var seeds={},byIssuer={},dividends={},qualified={};
  targets.forEach(function(c){qualified[c]={status:'LISTING_UNVERIFIED',code:c};});
  if (!targets.length) return jsonOk({identityContract:'KRX_EXACT_V1',dividends:dividends,qualified:qualified});
  try {
    var first=UrlFetchApp.fetchAll(targets.map(function(c){return opts(base+minimal+'&likeSrtnCd='+encodeURIComponent(c));}));
    targets.forEach(function(c,i){
      var p=_inspectPublicDividendResponse(first[i]);
      if(p.status!=='OK'&&p.status!=='PARTIAL_PAGE')return;
      var matches=p.rows.map(_domesticDividendIdentity_).filter(function(e){return e&&e.code===c;})
        .sort(function(a,b){return b.date.localeCompare(a.date);});
      if(!matches.length)return;
      var chosen=matches[0];
      if(matches.some(function(e){return e.date===chosen.date&&(e.isin!==chosen.isin||e.crno!==chosen.crno);}))return;
      seeds[c]=chosen;
    });
    var candidates=Object.keys(seeds);
    var listings=candidates.length ? UrlFetchApp.fetchAll(candidates.map(function(c){var e=seeds[c];
      return opts(base+minimal+'&isinCd='+e.isin+'&basDt='+e.date.replace(/-/g,''));})):[];
    candidates.forEach(function(c,i){
      var e=seeds[c],p=_inspectPublicDividendResponse(listings[i]);
      if(p.status!=='OK'||p.totalCount!==1||p.rows.length!==1)return;
      var x=_domesticDividendIdentity_(p.rows[0]);
      if(!x||x.code!==c||x.isin!==e.isin||x.crno!==e.crno||x.date!==e.date)return;
      seeds[c]=x;
      if(!byIssuer[x.crno])byIssuer[x.crno]=[];
      byIssuer[x.crno].push(c);
    });
  } catch (e) { return jsonOk({identityContract:'KRX_EXACT_V1',dividends:dividends,qualified:qualified}); }
  var groups=Object.keys(byIssuer),d={};
  // Legal entity is used only as the provider's query parameter. It cannot qualify a payment.
  var raw=groups.length?_fetchPublicDividendRowsBatch(groups.map(function(reg){return {code:reg,crno:reg};}),key,d):{};
  groups.forEach(function(reg){byIssuer[reg].forEach(function(c){
    var x=seeds[c], stage=d[reg], rows=raw[reg]||[];
    if(!stage||!Number.isSafeInteger(stage.totalCount)||stage.totalCount!==rows.length
       ||['OK','NO_ROWS'].indexOf(stage.status)<0){qualified[c].status='DIVIDEND_SOURCE_UNVERIFIED';return;}
    var r=_qualifyDomesticDividendRows_(rows,x);
    qualified[c]={status:r.status,code:c,isin:x.isin};
    if(r.status==='EXACT_MATCH')dividends[c]={securityCode:c,securityIsin:x.isin,
      identityContract:'KRX_EXACT_V1',events:r.events,source:'PUBLIC_DATA',listedName:x.name,
      months:Array.from(new Set(r.events.map(function(e){return e.month;}))),
      freq:r.events.length>=10?'월배당':r.events.length>=4?'분기':r.events.length>=2?'반기':'연간',
      perShare:Number((r.events.reduce(function(s,e){return s+e.amount;},0)/r.events.length).toFixed(4))};
  });});
  return jsonOk({identityContract:'KRX_EXACT_V1',dividends:dividends,qualified:qualified});
}
function _qualifyDomesticDividendRows_(rows, x) {
  var byDate={}, bad=false, siblingCount=0, exactCount=0;
  rows.forEach(function(r){
    if(!r||typeof r!=='object'){bad=true;return;}
    var isin=_domesticDividendIsin_(r.isinCd);
    var short=_domesticDividendCode_(r.srtnCd);
    var d=_domesticDividendDate_(r.dvdnBasDt);
    if(d && d<PUBLIC_DIVIDEND_MIN_DATE)return;
    // A differently identified share class is not a pending row for this security.
    if(isin && isin!==x.isin && short!==x.code){siblingCount++;return;}
    if(!isin || isin!==x.isin || (r.srtnCd && short!==x.code) || String(r.crno||'').trim()!==x.crno){bad=true;return;}
    exactCount++;
    var k=_domesticDividendClass_(r.scrsItmsKcdNm);
    if(x.kind && k && x.kind!==k){bad=true;return;}
    var amountText=String(r.stckGenrDvdnAmt == null ? '' : r.stckGenrDvdnAmt).trim().replace(/,/g,'');
    if(!/^\d+(?:\.\d+)?$/.test(amountText)){bad=true;return;}
    var amount=Number(amountText);
    if(!Number.isFinite(amount)||amount<0||!d){bad=true;return;}
    if(amount===0){ if(Number(String(r.stckGrdnDvdnAmt||'').replace(/,/g,''))>0)bad=true;return; }
    var pay=_domesticDividendDate_(r.cashDvdnPayDt);
    if(r.cashDvdnPayDt && !pay || pay && pay<d){bad=true;return;}
    var ev={date:d,payDate:pay,month:Number((pay||d).slice(5,7)),amount:amount,
      securityCode:x.code,securityIsin:x.isin,source:'PUBLIC_DATA'};
    if(byDate[d]&&(byDate[d].amount!==ev.amount||byDate[d].payDate!==ev.payDate))bad=true;
    byDate[d]=ev;
  });
  var out=Object.keys(byDate).sort().map(function(d){return byDate[d];});
  return {status:bad?'ROW_IDENTITY_OR_DATA_UNVERIFIED':out.length?'EXACT_MATCH':siblingCount&&!exactCount?'TARGET_NOT_PRESENT':'NO_VERIFIED_EVENTS',events:bad?[]:out};
}
`;

// This guard is rendered verbatim on both automatic consumers, and is also the GAS save admission rule.
export const candidateGuard = String.raw`
function _isExactDomesticDividendRecord_(code, value) {
  var target=String(code||'').trim().toUpperCase();
  if(!/^(?=[A-Z0-9]*[0-9])[A-Z0-9]{6}$/.test(target)
     || !value || value.identityContract!=='KRX_EXACT_V1'||value.source!=='PUBLIC_DATA'
     ||target!==value.securityCode||!/^KR[A-Z0-9]{9}[0-9]$/.test(String(value.securityIsin||''))
     ||!Number.isFinite(Number(value.perShare))||Number(value.perShare)<=0
     ||!Array.isArray(value.events)||!value.events.length) return false;
  var unique={}; var sum=0;
  var valid=value.events.every(function(e){
     var d=String(e&&e.date||''),p=String(e&&e.payDate||''), amount=Number(e&&e.amount);
     if(!e||e.source!=='PUBLIC_DATA'||e.securityCode!==target||e.securityIsin!==value.securityIsin
       || !/^\d{4}-\d{2}-\d{2}$/.test(d)||d<'2026-01-01'||unique[d]||!Number.isFinite(amount)||amount<=0
       ||p&&(!/^\d{4}-\d{2}-\d{2}$/.test(p)||p<d))return false;
     unique[d]=true;sum+=amount;return true;
  });
  return valid && Math.abs(Number(value.perShare)-Number((sum/value.events.length).toFixed(4)))<1e-9;
}
`;
