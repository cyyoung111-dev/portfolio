// Read the existing server-side credential only after authenticating the caller.
function handleKofiaCreditReadOnly(params) {
  if (!_nhProxyAuthenticated_(params)) return jsonError('KOFIA_AUTH_REQUIRED');
  var key = _getPublicDataApiKey();
  if (!key) return jsonOk({state:'KEY_MISSING'});
  var todayKst = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  var start = _fundDateOffset(todayKst, -10), end = _fundDateOffset(todayKst, 1);
  var url = 'https://apis.data.go.kr/1160100/service/GetKofiaStatisticsInfoService/getGrantingOfCreditBalanceInfo'
    + '?resultType=json&numOfRows=20&pageNo=1&beginBasDt=' + start.replace(/-/g,'')
    + '&endBasDt=' + end.replace(/-/g,'') + '&serviceKey=' + _publicServiceKeyParam(key);
  var http, body, parsed;
  try {
    var response = UrlFetchApp.fetch(url, {method:'get',followRedirects:false,muteHttpExceptions:true});
    http = response.getResponseCode();
    body = response.getContentText();
  } catch (ignore) { return jsonOk({state:'NETWORK_UNVERIFIED'}); }
  try { parsed = JSON.parse(body).response; } catch (ignore) {}
  var xmlCode = /<returnReasonCode>\s*(\d{2})\s*<\/returnReasonCode>/.exec(body);
  var code = String(parsed && parsed.header && parsed.header.resultCode || (xmlCode && xmlCode[1]) || '');
  if (http !== 200 || code !== '00')
    return jsonOk({state:'PROVIDER_REJECTED',http:http,providerCode:/^[0-9]{2}$/.test(code) ? code : null});
  var result = _kofiaCreditRow_(parsed.body, start, todayKst);
  return jsonOk(result ? {state:'VERIFIED',http:http,providerCode:code,unit:'KRW',asOf:todayKst,row:result}
    : {state:'COVERAGE_UNVERIFIED',http:http,providerCode:code});
}
function _kofiaCreditRow_(body, start, end) {
  var raw = body && body.items && body.items.item;
  var items = Array.isArray(raw) ? raw : raw ? [raw] : [];
  if (!items.length || items.length > 20 || Number(body.pageNo) !== 1 || Number(body.totalCount) !== items.length) return null;
  var seen = {}, latest = null;
  for (var i = 0; i < items.length; i++) {
    var item = items[i], date = String(item && item.basDt || '');
    if (!/^\d{8}$/.test(date) || seen[date]) return null;
    seen[date] = true;
    var iso = date.substring(0,4)+'-'+date.substring(4,6)+'-'+date.substring(6);
    var time = Date.parse(iso+'T00:00:00Z');
    if (!isFinite(time) || new Date(time).toISOString().slice(0,10) !== iso || iso < start || iso > end) return null;
    var fields = [item.crdTrFingWhl, item.crdTrFingScrs, item.crdTrFingKosdaq];
    if (!fields.every(function(x){ return /^(0|[1-9]\d*)$/.test(String(x)) && Number.isSafeInteger(Number(x)); })) return null;
    var n = fields.map(Number);
    if (!n[0] || n[0] !== n[1] + n[2]) return null;
    if (!latest || iso > latest.date) latest = {date:iso,total:n[0],kospi:n[1],kosdaq:n[2]};
  }
  return latest;
}
