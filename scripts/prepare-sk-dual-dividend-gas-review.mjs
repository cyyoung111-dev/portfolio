// Review only. No CLI, file-writing, release hook, deployment, or provider invocation.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareNavEffectiveDate9321Review} from './prepare-gas9321-nav-effective-date-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

export const SK_REVIEW_BASE_BLOB = '051ed68248f535eb8a31d7975580566a9f0107bb';
export const SK_REVIEW_GAS = String.raw`
function runSkDualDividendReadReview() {
  var lock, held = false;
  try {
    lock = LockService.getUserLock();
    held = lock.tryLock(0);
    if (!held) return { status: 'BUSY', financialWrites: 0 };
    var props = PropertiesService.getScriptProperties();
    var key = String(props.getProperty('public_data_api_key') ||
      props.getProperty('public_listed_api_key') || props.getProperty('public_dividend_api_key') || '').trim();
    if (!key) return { status: 'KEY_UNAVAILABLE', financialWrites: 0 };
    var api = 'https://apis.data.go.kr/1160100/';
    return _skDualDividendAssessReview_(function(kind, filters, page, size) {
      var route = kind === 'listed' ?
        'GetKrxListedInfoService_V2/getItemInfo_V2' :
        'GetStocDiviInfoService_V2/getDiviInfo_V2';
      var query = ['serviceKey=' + (/%[0-9a-f]{2}/i.test(key) ? key : encodeURIComponent(key)), 'resultType=json',
        'pageNo=' + page, 'numOfRows=' + size];
      Object.keys(filters).forEach(function(k) {
        query.push(k + '=' + encodeURIComponent(filters[k]));
      });
      var r = UrlFetchApp.fetch(api + route + '?' + query.join('&'), {
        method: 'get', muteHttpExceptions: true, followRedirects: false
      });
      if (r.getResponseCode() !== 200) return null;
      var envelope = JSON.parse(r.getContentText()).response;
      if (!envelope || !envelope.header || ['00','0'].indexOf(String(envelope.header.resultCode)) < 0) return null;
      if (envelope.body && envelope.body.pageNo != null && Number(envelope.body.pageNo) !== page) return null;
      return envelope.body;
    });
  } catch (_) {
    return { status: 'SOURCE_UNVERIFIED', financialWrites: 0 };
  } finally {
    if (held) { try { lock.releaseLock(); } catch (_) {} }
  }
}

function _skDualDividendAssessReview_(readPage) {
  var pair = [
    { code: '034730', isin: 'KR7034730002', amount: '6500', kind: /^(기명식)?보통주(식)?$/ },
    { code: '03473K', isin: 'KR703473K016', amount: '6550', kind: /^(기명식)?우선주(식)?$/ }
  ];
  var date = '20260401', payday = '20260424', corp = '';
  function result(s) { return { status: s, financialWrites: 0 }; }
  function s(x) { return x == null ? '' : String(x).trim(); }
  function validate(body, cap) {
    if (!body || !/^\d{1,3}$/.test(s(body.totalCount))) return null;
    var count = Number(body.totalCount), item = body.items && body.items.item;
    var rows = Array.isArray(item) ? item : item == null && count === 0 ? [] : [item];
    if (count > cap || rows.length > count || rows.some(function(x) {
      return !x || typeof x !== 'object' || Array.isArray(x);
    })) return null;
    return { count: count, rows: rows };
  }
  function codeMatches(x, code) { return s(x) === code || s(x) === 'A' + code; }
  for (var i = 0; i < pair.length; i++) {
    var p = pair[i], page = validate(readPage('listed', {isinCd:p.isin,basDt:date}, 1, 2), 1);
    if (!page || page.count !== 1 || page.rows.length !== 1) return result('LISTING_UNVERIFIED');
    var row = page.rows[0], crno = s(row.crno);
    if (!/^\d{13}$/.test(crno) || (corp && crno !== corp) ||
        s(row.basDt) !== date || s(row.isinCd) !== p.isin || !codeMatches(row.srtnCd,p.code))
      return result('LISTING_IDENTITY_CONFLICT');
    corp = crno;
  }
  var total = null, seen = Object.create(null), target = [], scanned = 0;
  for (var n = 1; n <= 3; n++) {
    var batch = validate(readPage('dividend',{crno:corp},n,100), 300);
    if (!batch || (total !== null && batch.count !== total)) return result('DIVIDEND_PAGE_UNVERIFIED');
    total = batch.count;
    if (batch.rows.length !== Math.min(total-scanned,100)) return result('DIVIDEND_PAGE_UNVERIFIED');
    var marker = JSON.stringify(batch.rows);
    if (seen[marker]) return result('DIVIDEND_PAGE_UNVERIFIED');
    seen[marker] = true;
    batch.rows.forEach(function(r) { if (s(r.dvdnBasDt) === date) target.push(r); });
    scanned += batch.rows.length;
    if (scanned === total) break;
  }
  if (scanned !== total) return result('DIVIDEND_PAGE_UNVERIFIED');
  if (!target.length) return result('TARGET_EVENT_NOT_FOUND');
  if (target.some(function(r) { return s(r.crno) !== corp || !/^KR[A-Z0-9]{10}$/.test(s(r.isinCd)); }))
    return result('TARGET_IDENTITY_UNVERIFIED');
  for (var j = 0; j < pair.length; j++) {
    var expected = pair[j];
    var matches = target.filter(function(r) { return s(r.isinCd) === expected.isin; });
    if (matches.length !== 1) return result(matches.length ? 'TARGET_EVENT_CONFLICT' : 'PAIR_NOT_OBSERVED');
    var e = matches[0], label = s(e.scrsItmsKcdNm).replace(/\s/g,'');
    var fields = [e.stckGenrDvdnAmt, e.stckGrdnDvdnAmt].map(function(x) {
      var val = s(x);
      return !val ? null : /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.0+)?$/.test(val) ?
        Number(val.replace(/,/g,'')) : NaN;
    });
    var amount = Number(expected.amount);
    var exactAmount = fields.some(function(x) { return x === amount; }) &&
      fields.every(function(x) { return x === null || x === 0 || x === amount; }) &&
      (j !== 0 || fields[0] === amount);
    if ((s(e.srtnCd) && !codeMatches(e.srtnCd,expected.code)) ||
        (label && !expected.kind.test(label)) ||
        !exactAmount || s(e.cashDvdnPayDt) !== payday)
      return result('TARGET_EVENT_CONFLICT');
  }
  return result('BOTH_MATCH_DISCLOSURE');
}
`;

export function prepareSkDualDividendReadReview({base=prepareNavEffectiveDate9321Review().candidate}={}) {
  assert.equal(gitBlob(base),SK_REVIEW_BASE_BLOB,'exact NAV-corrected 9.321 review source required');
  assert.ok(!base.includes('runSkDualDividendReadReview'),'duplicate diagnostic');
  const candidate=base+'\n'+SK_REVIEW_GAS;
  new vm.Script(candidate,{filename:'sk-dual-dividend-read-review.gs'});
  assert.throws(()=>assertGasReleaseReady(candidate),/GAS_RELEASE_(?:UNREVIEWED_VERSION|SOURCE_NOT_APPROVED)/);
  return {candidate,manifest:Object.freeze({reviewOnly:true,baseBlob:SK_REVIEW_BASE_BLOB,
    candidateBlob:gitBlob(candidate),publishAuthorized:false,liveCalls:0,financialWrites:0})};
}
