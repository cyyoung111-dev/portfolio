import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';

export const protocol = 'portfolio-stored-price-read-v1';
const patch = String.raw`
// Stored prices are a display-only view, independent of save admission.
function _storedPriceJson_(status, extra) {
  return ContentService.createTextOutput(JSON.stringify(Object.assign({
    status:status, priceReadProtocol:'portfolio-stored-price-read-v1'
  },extra || {}))).setMimeType(ContentService.MimeType.JSON);
}
function _storedPriceDay_(value) {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  var ms=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;
}
function _storedPriceCode_(raw) {
  var s=String(raw || '').trim().toUpperCase().replace(/^A(?=\d{6}$)/,'');
  if (/^\d{1,5}$/.test(s)) s=s.padStart(6,'0');
  return /^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(s)&&s.length<=16?s:'';
}
function _storedPriceNumeric_(raw) {
  if (typeof raw==='number') return raw;
  if (typeof raw==='string'&&/^[+-]?\d+(?:\.\d+)?$/.test(raw.trim())) return Number(raw);
  return NaN;
}
function _storedPriceEpoch_(props) {
  // No long lock around spreadsheet I/O, and no gate initialization or cleanup.
  var lock=LockService.getScriptLock();
  if (!lock.tryLock(150)) return null;
  try {
    var s=_issue507GateRead_(props);
    if (s.mode!=='OPEN'||Object.keys(s.active).length) return null;
    return [s.releaseId,s.barrierAt,s.finished,Number(s.expiredUnconfirmedCount||0)];
  } catch (_) {return null;}
  finally {lock.releaseLock();}
}
function _storedPriceRows_(sheet, width, cap) {
  if (!sheet) throw new Error('MISSING_SHEET');
  var last=sheet.getLastRow();
  if (last>cap+1) throw new Error('READ_LIMIT');
  if (last<2) return [];
  var cols=Math.min(sheet.getLastColumn(),width);
  if (cols<4) throw new Error('INVALID_SCHEMA');
  return sheet.getRange(2,1,last-1,cols).getValues();
}
function _storedPriceUniverse_(sheet) {
  var kinds=Object.create(null);
  _storedPriceRows_(sheet,7,2000).forEach(function(r){
    if (!r[1]) return;
    if (r.length<6) throw new Error('INVALID_SCHEMA');
    var qty=_storedPriceNumeric_(r[2]);
    if (!Number.isFinite(qty)) throw new Error('INVALID_QTY');
    if (qty<=0) return;
    var code=_storedPriceCode_(r[0]);
    if (!code) return;
    var type=String(r.length>=7?r[5]:r[4]||'주식').trim().toUpperCase();
    var kind=/^F0000[123]$/.test(code) ? 'fund' :
      !type||/^F\d{5}$/.test(code)||/펀드|TDF|FUND/.test(type) ? 'unknown' : 'unit';
    kinds[code]=kinds[code]&&kinds[code]!==kind?'unknown':kind;
  });
  var codes=Object.keys(kinds).sort();
  if (codes.length>120) throw new Error('READ_LIMIT');
  return codes.map(function(code){return [code,kinds[code]];});
}
function _storedPriceClosest_(sheet, eligible, from, date) {
  var kinds=Object.create(null), best=Object.create(null);
  eligible.forEach(function(pair){kinds[pair[0]]=pair[1];});
  if (!eligible.length) return [];
  _storedPriceRows_(sheet,5,100000).forEach(function(r){
    var code=_storedPriceCode_(r[1]);
    if (!kinds[code]) return; // No company-name or lossy symbol aliases.
    var day=r[0] instanceof Date
      ? Utilities.formatDate(r[0],CONFIG.TIMEZONE,'yyyy-MM-dd')
      : String(r[0]||'').trim();
    if (day<from||day>date||!_storedPriceDay_(day)) return;
    var price=_storedPriceNumeric_(r[3]);
    if (!Number.isFinite(price)||price<=0) return;
    var preferred=r[4]!==undefined&&r[4]!==null&&String(r[4]).trim()!=='';
    var old=best[code];
    if (!old||day>old.day||(day===old.day&&preferred&&!old.preferred))
      best[code]={code:code,kind:kinds[code],day:day,price:price,preferred:preferred,conflict:false};
    else if(day===old.day&&preferred===old.preferred&&price!==old.price) old.conflict=true;
  });
  return eligible.map(function(pair){return best[pair[0]];})
    .filter(function(row){return row&&!row.conflict;})
    .map(function(row){return {code:row.code,kind:row.kind,day:row.day,price:row.price};});
}
function _storedPriceReadOnly_(params, duplicateField) {
  function failure(code){return _storedPriceJson_('error',{errorCode:code});}
  if (duplicateField||Object.keys(params).some(function(k){
    return k!=='action'&&k!=='date'&&k!=='accessToken';
  })) return failure('INVALID_REQUEST');
  var previous=_issue507GateInside_;
  _issue507GateInside_=true;
  try {
    var props=PropertiesService.getScriptProperties();
    if (!_nhProxyAuthenticated_(params))
      return failure('AUTH_REQUIRED');
    var date=params.date;
    if (!_storedPriceDay_(date)||date>today()) return failure('INVALID_DATE');
    var first=_storedPriceEpoch_(props);
    if (!first) return failure('READ_BUSY');
    var ss=getss(),hold=ss.getSheetByName(CONFIG.SHEET_HOLD);
    var before=_storedPriceUniverse_(hold);
    var eligible=before.filter(function(pair){return pair[1]!=='unknown';});
    var from=new Date(Date.parse(date+'T00:00:00Z')-6*86400000).toISOString().slice(0,10);
    var rows=_storedPriceClosest_(ss.getSheetByName(CONFIG.SHEET_PH),eligible,from,date);
    var after=_storedPriceUniverse_(hold);
    var last=_storedPriceEpoch_(props);
    if (!last||JSON.stringify(first)!==JSON.stringify(last)||
        JSON.stringify(before)!==JSON.stringify(after)) return failure('READ_BUSY');
    if (!_nhProxyAuthenticated_(params))
      return failure('AUTH_REQUIRED');
    return _storedPriceJson_('ok',{date:date,rows:rows,eligible:eligible.length,excluded:before.length-eligible.length});
  } catch (e) {return failure(e&&e.message==='READ_LIMIT'?'READ_LIMIT':'READ_UNAVAILABLE');}
  finally {_issue507GateInside_=previous;}
}
`;
function once(s, a, b) {
  assert.equal(s.split(a).length,2,'stored-price candidate source anchor drift');
  return s.replace(a,()=>b);
}
export function preparePcMobileStoredPriceRead(baseline=prepareCloseQueueRelease().candidate) {
  assert.equal(gitBlob(baseline),'bb3034c4689379bb8c035fe8287e8de76fe6a829','9.319 pinned source drift');
  const get='function doGet(e) {\n';
  const post='function doPost(e) {\n\n  var params = {};';
  const dispatch="  if (!_issue507GateInside_) {\n    if (params.action === 'getNhAuthStatusProxy'";
  let candidate=once(baseline,get,get+`  // Public capability marker only; no token, workbook access or gate write.
  var capability=e&&e.parameters;
  if (capability&&Object.keys(capability).length===2
      && Array.isArray(capability.action)&&capability.action.length===1&&capability.action[0]==='getWriterGateStatus'
      && Array.isArray(capability.storedPriceRead)&&capability.storedPriceRead.length===1&&capability.storedPriceRead[0]==='1')
    return _storedPriceJson_('ok',{available:true});
  if (e&&e.parameter&&e.parameter.action==='readStoredPriceLookup')
    return _storedPriceJson_('error',{errorCode:'POST_ONLY'});
`);
  candidate=once(candidate,post,post.replace('var params = {};','var params = Object.create(null), duplicateField = false;'));
  candidate=once(candidate,'        params[k] = v;', '        if (Object.prototype.hasOwnProperty.call(params,k)) duplicateField = true;\n        params[k] = v;');
  candidate=once(candidate,dispatch,`  if (params.action==='readStoredPriceLookup') return _storedPriceReadOnly_(params,duplicateField);
`+dispatch);
  candidate=once(candidate,'function _dispatchPortfolioPost_(params) {',patch+'function _dispatchPortfolioPost_(params) {');
  new vm.Script(candidate,{filename:'pc-mobile-stored-price-review.gs'});
  return {candidate,baselineBlob:gitBlob(baseline),candidateBlob:gitBlob(candidate),deploymentAuthorized:false};
}
