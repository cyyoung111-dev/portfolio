// Offline candidate only. No release selector, public workflow, or GAS deployed source is changed.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const SOURCE_BLOB = '954fd4aeae767ddac0cb161d3a81003b5b699d1c';
function gitBlob(s) { const bytes=Buffer.from(s,'utf8'); return createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'); }
function once(source, before, after) {
  assert.equal(source.split(before).length,2,'reviewed anchor moved: '+before.slice(0,100));
  return source.replace(before,()=>after);
}
const helpers="\nvar PUBLIC_DIVIDEND_SK_COMMON_ISIN_ = 'KR7034730002'; // KRX listing notice 20240617000082.\nfunction _publicDividendSkCommonCode_(code) {\n  return /^(?:A)?034730$/.test(String(code || '').trim());\n}\nfunction _publicDividendSkListedExact_(row, date) {\n  return row && _publicDividendSkCommonCode_(row.srtnCd)\n    && String(row.isinCd || '').trim() === PUBLIC_DIVIDEND_SK_COMMON_ISIN_\n    && /^\\d{13}$/.test(String(row.crno || '').trim())\n    && /^\\d{8}$/.test(String(row.basDt || '').trim())\n    && (!date || String(row.basDt).trim() === date);\n}\nfunction _publicDividendProveSkListed_(url, seed, diagnostics, code) {\n  // The unscoped list may contain many historical rows. Use it only to\n  // discover a source date; never use a partial row to attest the security.\n  var dates = seed.rows.filter(function(r) { return _publicDividendSkListedExact_(r); })\n    .map(function(r) { return String(r.basDt).trim(); }).sort();\n  if ((seed.status !== 'OK' && seed.status !== 'PARTIAL_PAGE') || !dates.length) return null;\n  var date = dates[dates.length - 1];\n  try {\n    var exact = _inspectPublicDividendResponse(UrlFetchApp.fetch(\n      url + '&basDt=' + encodeURIComponent(date), {muteHttpExceptions:true, followRedirects:true}));\n    if (diagnostics) diagnostics[code] = _publicDividendDiagnostic(exact);\n    if (exact.status === 'OK' && exact.totalCount === 1 && exact.rows.length === 1\n        && _publicDividendSkListedExact_(exact.rows[0],date)) return exact.rows[0];\n    if (diagnostics && exact.status === 'OK') diagnostics[code].status = 'IDENTITY_MISMATCH';\n  } catch (error) {\n    if (diagnostics) diagnostics[code] = {status:'NETWORK_ERROR'};\n  }\n  return null;\n}\nfunction _publicDividendSkMatch_(row, listed) {\n  if (!listed || listed.isin !== PUBLIC_DIVIDEND_SK_COMMON_ISIN_\n      || !listed.crno || listed.crno !== String(row.crno || '').trim()\n      || String(row.isinCd || '').trim() !== listed.isin) return false;\n  var kind = String(row.scrsItmsKcdNm || '').replace(/\\s/g,'');\n  return !kind || /^(보통주|보통주식|기명식보통주|기명식보통주식)$/.test(kind);\n}\n";
export function prepareDomesticDividendIdentityReview({baseline=readFileSync(new URL('../src/gas/apps_script.gs',import.meta.url),'utf8')}={}) {
  assert.equal(gitBlob(baseline),SOURCE_BLOB,'review expects exact checked-in GAS source');
  let source=baseline;
  const edit=(name, fn)=>{
    const body=source.match(new RegExp('^function '+name+'\\([^]*?^\\}','m'))?.[0];
    assert.ok(body,name);
    source=once(source,body,fn(body));
  };
  edit("_fetchPublicListedInfoBatch",s=>once(s,"  var requests = [];","  var requests = [], identityUrls = {};"));
  edit("_fetchPublicListedInfoBatch",s=>once(s,"    var url = base","    var strict = _publicDividendSkCommonCode_(normCode);\n    var url = base"));
  edit("_fetchPublicListedInfoBatch",s=>once(s,"      + '&likeSrtnCd=' + encodeURIComponent(normCode);","      + (strict ? '&isinCd=' + PUBLIC_DIVIDEND_SK_COMMON_ISIN_ : '&likeSrtnCd=' + encodeURIComponent(normCode));\n    if (strict) identityUrls[code] = url;"));
  edit("_fetchPublicListedInfoBatch",s=>once(s,"      var list = inspected.rows;","      var list = inspected.rows;\n      if (identityUrls[code]) {\n        var exact = _publicDividendProveSkListed_(identityUrls[code],inspected,diagnostics,code);\n        if (!exact) return;\n        list = [exact];\n      }"));
  edit("_fetchPublicListedInfoBatch",s=>once(s,"          source: 'PUBLIC_LISTED_INFO'","          source: 'PUBLIC_LISTED_INFO',\n          ...(identityUrls[code] ? {isin:PUBLIC_DIVIDEND_SK_COMMON_ISIN_} : {})"));
  edit("handleDividendPublicFetch",s=>once(s,"    var divQueries = cleanCodes.map(function(code) {","    var divQueries = cleanCodes.filter(function(code) {\n      return !_publicDividendSkCommonCode_(code) || !!(listedMap[code] && listedMap[code].isin);\n    }).map(function(code) {"));
  edit("handleDividendPublicFetch",s=>once(s,"      if (rows.length === 0 && listed && listed.crno","      if (!_publicDividendSkCommonCode_(code) && rows.length === 0 && listed && listed.crno"));
  edit("_normalizePublicDividendRows",s=>once(s,"    if (!row) return;","    if (!row) return;\n    if (_publicDividendSkCommonCode_(code) && !_publicDividendSkMatch_(row,listedInfo)) { rejected.identity++; return; }"));
  edit("_normalizePublicDividendRows",s=>once(s,"    var eventDate = baseDate || payDate;","    var eventDate = _publicDividendSkCommonCode_(code) ? baseDate : (baseDate || payDate);"));
  edit("_normalizePublicDividendRows",s=>once(s,"  var meta = listedInfo || {};","  if (_publicDividendSkCommonCode_(code)) {\n    var amountByEvent = {}, conflict = false;\n    events.forEach(function(ev) {\n      var k = ev.date;\n      var sig = [ev.amount,ev.payDate].join('|');\n      if (amountByEvent[k] !== undefined && amountByEvent[k] !== sig) conflict = true;\n      amountByEvent[k] = sig;\n    });\n    if (conflict) { rejected.identity += events.length; events = []; }\n  }\n  var meta = listedInfo || {};"));
  source=once(source,'function _fetchPublicListedInfoBatch(',helpers+'\nfunction _fetchPublicListedInfoBatch(');
  new vm.Script(source,{filename:'domestic-dividend-identity.offline.gs'});
  return {candidate:source, reviewedScope:['034730'], liveCalls:0, financialWrites:0, deploymentAuthorized:false};
}
