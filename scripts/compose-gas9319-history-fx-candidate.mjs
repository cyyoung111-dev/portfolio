import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';

export const HISTORY_FX_BASE_SHA256 = '34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
export const HISTORY_FX_HELPERS = String.raw`
// Private reader: replay the same full ledger read, keyed by exact account+code.
// No Sheet, API, cache or writer reference. Dates are delivered in ascending order.
function _historyFxAdvance_(ledger, index) {
  var sorted = ledger.map(function(row, pos) { return {row:row,pos:pos,date:_normalizeDate(row[0])}; })
    .filter(function(x) { return !!x.date; }).sort(function(a,b) { return a.date.localeCompare(b.date) || a.pos-b.pos; });
  var cursor=0, accounts=Object.create(null), invalid=Object.create(null);
  return function(date) {
    while (cursor<sorted.length && sorted[cursor].date<=date) {
      var row=sorted[cursor++].row, name=String(row[3]||'').trim();
      var code=_cleanCode(row[4]) || String(row[4]||'').trim() || index.nameToCode[name];
      if (!code || index.historyCurrencyByCode[code]!=='USD') continue;
      var type=String(row[1]||'').trim();
      if (['buy','sell','split','reverse_split'].indexOf(type)<0) continue;
      var rawAccount=String(row[2]||'').trim(), qty=Number(row[5]), price=Number(row[6]), ratio=Number(row[9]);
      if (!rawAccount || !name || String(row[4]||'').trim()==='') { invalid[code]=true; continue; }
      var byAccount=accounts[code] || (accounts[code]=Object.create(null));
      var h=byAccount[rawAccount] || (byAccount[rawAccount]={qty:0,krw:0,usd:0,missing:false});
      if (type==='buy' && Number.isFinite(qty) && qty>0 && Number.isFinite(price) && price>0) {
        h.qty+=qty; h.krw+=qty*price;
        var fx;
        try { fx=_portfolioTradeFxMetadata_({price:price,priceRaw:row[11],fxRateAtBuy:row[12]}); } catch (ignored) {}
        if (fx && fx[0]>0) h.usd+=qty*fx[0];
        else h.missing=true;
      } else if (type==='sell' && Number.isFinite(qty) && qty>0 && h.qty+0.00000001>=qty) {
        var remain = Math.max(0,h.qty-qty);
        if (remain<0.0001) byAccount[rawAccount]={qty:0,krw:0,usd:0,missing:false};
        else { var factor=remain/h.qty; h.qty=remain; h.usd*=factor; h.krw*=factor; }
      } else if ((type==='split' || type==='reverse_split') && Number.isFinite(ratio) && ratio>0 && h.qty>0) {
        h.qty*=type==='split' ? ratio : 1/ratio;
      } else invalid[code]=true;
    }
    return function(code) {
      if (invalid[code] || !accounts[code]) return null;
      var total={qty:0,krw:0,usd:0,accounts:[]};
      var active=Object.keys(accounts[code]).map(function(account) { return accounts[code][account]; })
        .filter(function(h) { return h.qty>0; });
      if (!active.length || active.some(function(h) { return h.missing || !(h.usd>0); })) return null;
      active.forEach(function(h) { total.qty+=h.qty; total.krw+=h.krw; total.usd+=h.usd; });
      total.accounts=active;
      return total;
    };
  };
}

function _historyFxExactRate_(series, date) {
  var low=0, high=series.length;
  while(low<high) { var mid=(low+high)>>1; if(series[mid].date<date) low=mid+1; else high=mid; }
  var rate=null;
  for(var i=low;i<series.length && series[i].date===date;i++) {
    if (!Number.isFinite(series[i].rate) || !(series[i].rate>0) || (rate!==null && rate!==series[i].rate)) return null;
    rate=series[i].rate;
  }
  return rate;
}

function _historyFxRateProof_(series,date) {
  var rate=_historyFxExactRate_(series,date);
  if (rate!==null) return {rate:rate,date:date,method:'EXACT'};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  var day=new Date(date+'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10)!==date) return null;
  var reviewedClosed={'2025-12-31':true,'2026-01-01':true};
  var target=date;
  for (var i=0;i<7;i++) {
    // Never mask a malformed/conflicting exact row or a missing open weekday.
    var low=0, high=series.length;
    while(low<high){var mid=(low+high)>>1;if(series[mid].date<target)low=mid+1;else high=mid;}
    if(series[low] && series[low].date===target) return null;
    var dow=day.getUTCDay();
    if (!(dow===0 || dow===6 || reviewedClosed[target]===true)) return null;
    day.setUTCDate(day.getUTCDate()-1);
    target=day.toISOString().slice(0,10);
    rate=_historyFxExactRate_(series,target);
    if(rate!==null) return {rate:rate,date:target,method:'CLOSED_CARRY'};
  }
  return null;
}

function _historyFxComposeDate_(index,date,rows,total,holdings) {
  var stock=0, fxPnL=0;
  var proof=_historyFxRateProof_(index.fxSeriesByCurrency.USD || [],date), usedFx=false;
  for (var i=0;i<rows.length;i++) {
    var row=rows[i], code=String(row[1]), currency=_isFundCode(code) ? 'KRW' : index.historyCurrencyByCode[code];
    var qty=Number(row[3]), krw=Number(row[5]), valuation=Number(row[7]), pnl=valuation-krw;
    if (row[0]!==date || !Number.isSafeInteger(krw) || !Number.isSafeInteger(valuation)) return {status:'KRW_TOTAL_MISMATCH'};
    if (currency==='KRW') { stock+=pnl; continue; }
    if (currency!=='USD') return {status:'UNSUPPORTED_CURRENCY'};
    var exact=_indexedLatest(index.historyPriceSeriesByCode[code] || [],date);
    var isClose=function(x) { return /^(?:NH|YAHOO)_REGULAR_CLOSE$/.test(String(x.source||'').toUpperCase()); };
    if (!exact || exact.date!==date || !isClose(exact) || exact.source!==row[10] || !Number.isFinite(exact.price) || !(exact.price>0)) return {status:'EXACT_CLOSE_MISSING'};
    var conflicts=(index.priceSeriesByCode[code] || []);
    var low=0, high=conflicts.length;
    while(low<high) { var mid=(low+high)>>1; if(conflicts[mid].date<date) low=mid+1; else high=mid; }
    for(var j=low; j<conflicts.length && conflicts[j].date===date;j++) {
      if (isClose(conflicts[j]) && conflicts[j].price!==exact.price) return {status:'EXACT_CLOSE_CONFLICT'};
    }
    if (!proof) return {status:'EXACT_FX_MISSING_OR_CONFLICT'};
    usedFx=true;
    var basis=holdings(code);
    if (!basis || ![basis.usd,basis.krw,basis.qty].every(Number.isFinite) ||
      !(basis.usd>0) || !(basis.krw>0) || Math.round(basis.qty*10000)/10000!==qty ||
      Math.round(basis.krw)!==krw) return {status:'TRADE_BASIS_MISSING_OR_MISMATCH'};
    if (Math.round(Math.round(exact.price*proof.rate)*qty)!==valuation) return {status:'KRW_TOTAL_MISMATCH'};
    var local=Math.round(basis.accounts.reduce(function(sum,h) {
      return sum+(exact.price*h.qty-h.usd)*(h.krw/h.usd);
    },0));
    stock+=local; fxPnL+=pnl-local;
  }
  if (![stock,fxPnL,total].every(Number.isSafeInteger) || stock+fxPnL!==total) return {status:'KRW_TOTAL_MISMATCH'};
  var evidence={basis:'HOLDINGS_EXACT_DATE_V1',date:date,instrumentPnlKrw:stock,fxPnlKrw:fxPnL};
  if (usedFx && proof.method==='CLOSED_CARRY') {
    evidence.basis='HOLDINGS_CLOSED_FX_CARRY_V1';
    evidence.fxSourceDate=proof.date;
    return {status:'VERIFIED_CLOSED_FX_CARRY',evidence:evidence};
  }
  return {status:'VERIFIED',evidence:evidence};
}
`;

function insertOnce(source, anchor, substitute) {
  assert.equal(source.split(anchor).length,2,'history FX source anchor drift: '+anchor);
  return source.replace(anchor,()=>substitute);
}

export function composeGas9319HistoryFxCandidate() {
  const base=prepareCloseQueueRelease().candidate;
  assert.equal(createHash('sha256').update(base).digest('hex'),HISTORY_FX_BASE_SHA256,'not the reviewed 9.319 base');
  return composeReviewedHistoryFxSource(base);
}

export function composeReviewedHistoryFxSource(source) {
  const sha=createHash('sha256').update(source).digest('hex');
  assert.ok([HISTORY_FX_BASE_SHA256,'2f962db909f44b761763eceeeebac84b0ff6adab16a158eb93d810371f6df90a'].includes(sha),'not an exact reviewed History FX base');
  const fn='function _historySourceBuild(fromStr, toStr) {';
  source=insertOnce(source,fn,HISTORY_FX_HELPERS+'\n'+fn);
  const samples='  var carriedFundSamples = [], carriedPriceSamples = [];';
  source=insertOnce(source,samples,samples+String.raw`
  var fxCoverage=Object.create(null), fxReader=null;
  try {
    var ledgerRows=read.valuesByName[CONFIG.SHEET_TRADES] || [], header=ledgerRows[0] || [];
    var fxSchema=header[11]==='외화단가' && header[12]==='매입환율';
    fxReader=_historyFxAdvance_(fxSchema ? ledgerRows.slice(1) : [],indexed);
  } catch (_) {}
`);
  const snapshot='      var snapshot = _historySourceSummary(rows, date);';
  source=insertOnce(source,snapshot,snapshot+String.raw`
      // Attribution must not change or suppress the existing KRW snapshot.
      var attribution={status:'EVIDENCE_ERROR'};
      try { if(fxReader) attribution=_historyFxComposeDate_(indexed,date,rows,snapshot.pnl,fxReader(date)); } catch (_) {}
      fxCoverage[attribution.status]=(fxCoverage[attribution.status]||0)+1;
      if (attribution.evidence) snapshot.valuationAttribution=attribution.evidence;
`);
  const coverage='      unavailableSamples: samples, readMs: read.readMs, calculationMs: Date.now() - started - read.readMs';
  source=insertOnce(source,coverage,'      valuationAttributionCoverage: fxCoverage,\n'+coverage);
  return insertOnce(source,"'history_src_9177_'","'history_src_fx_v2_'");
}
