// Offline candidate only: do not connect to GAS or any deployment route.
import assert from 'node:assert/strict';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';

export function composeDividendMarketTargetPreview() {
 const source=composeGas9318EsClockFormat();
 const start=source.indexOf('function _getEtfDividendDiagnosticTargets(');
 const end=source.indexOf('\n}',start)+2;
 assert.ok(start>=0&&end>start,'missing operational ETF target selector');
 const original=source.slice(start,end);
 const marker='  var targets = {};\n';
 assert.equal(original.split(marker).length,2);
 const check='    if (!code) return;\n';
 assert.equal(original.split(check).length,2);
 const classifier=String.raw`  var master = Object.create(null);
  getCodeItems(ss, true).forEach(function(item) {
    var key = _cleanCode(item && item.code);
    if (!key) return;
    var currency = String(item.currency || '').trim().toUpperCase();
    var market = String(item.market || '').trim().toUpperCase();
    var kind = currency && currency !== 'KRW' || market && ['KR','KRX','KOSPI','KOSDAQ','ETF'].indexOf(market) < 0
      ? 'NOT_KRX' : market ? 'KRX' : 'UNKNOWN';
    if (!master[key] || kind === 'NOT_KRX') master[key] = kind;
  });
`;
 const gate=String.raw`    // SEIBro contains KRX ETFs; a US ticker is never a search target.
    // Retain older Korean codes without a market label only if their local
    // short-code shape cannot be mistaken for a US ticker.
    if (!/^[A-Z0-9]{6}$/.test(code) || master[code] === 'NOT_KRX'
        || (master[code] !== 'KRX' && !/^[0-9][A-Z0-9]{5}$/.test(code))) return;
`;
 const changed=original.replace(marker,marker+classifier).replace(check,gate);
 return source.slice(0,start)+changed+source.slice(end);
}
