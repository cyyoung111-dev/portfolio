import assert from 'node:assert/strict';
import fs from 'node:fs';
import {composeGas9306NavRefreshPreview} from './compose-gas9306-nav-refresh-preview.mjs';

export function composeGas9307Portfolio() {
  const {candidate: parent, manifest} = composeGas9306NavRefreshPreview();
  assert.equal(manifest.candidateGitBlob, 'ec9f5894fdfede9130eebfde9c064996228112bc');
  let source = parent;
  function replaceOnce(oldText, newText) {
    assert.equal(source.split(oldText).length, 2, '9.307 parent mismatch: ' + oldText.slice(0, 60));
    source = source.replace(oldText, () => newText);
  }

  // Maintain moving average by account, then sum each account’s reported KRW basis by security.
  replaceOnce('var identity = code || name;\n  var holding = map[identity];',
    "var identity = JSON.stringify([String(row[2] || '').trim(), code || name]);\n  var holding = map[identity];");
  const start = source.indexOf('function _snapshotHoldingState(map)');
  const end = source.indexOf('function calcHoldingsAtDate(', start);
  const original = source.slice(start, end);
  replaceOnce(original, original.slice(0, original.indexOf('  var result = {}')) + `  var result = {};
  Object.keys(map).forEach(function(accountKey) {
    var position = map[accountKey];
    if (position.qty <= 0.0001) return;
    var key = position.code || position.name;
    var total = result[key];
    if (!total) total = result[key] = {name: position.name, code: position.code,
      qty: 0, costAmt: 0, assetType: position.assetType};
    total.qty += position.qty;
    total.costAmt += Math.round(position.totalCost);
  });
  Object.keys(result).forEach(function(key) {
    var total = result[key];
    total.qty = Math.round(total.qty * 10000) / 10000;
    total.costAmt = Math.round(total.costAmt);
  });
  return result;
}

`);
  replaceOnce('  var map = {};\n  tradeData.forEach(function(row) { _applyHoldingTrade(map, row, nameToCode || {}, dateStr); });\n  return _snapshotHoldingState(map);',
    '  return _buildHoldingsByRequestedDate(tradeData, [dateStr], nameToCode)[dateStr];');
  // The split ratio is column J. NAV used to pass only columns A:H.
  replaceOnce('tradeSheet.getRange(2,1,tradeSheet.getLastRow()-1,8).getValues()',
    'tradeSheet.getRange(2,1,tradeSheet.getLastRow()-1,10).getValues()');

  // Read dates across the history, then fetch matching physical runs in full.
  // Non-contiguous dates and duplicate rows must reach the existing integrity checks.
  const helper = `function _snapshotDateValues_(sheet, dateStr) {
  var count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  var dates = sheet.getRange(2, 1, count, 1).getValues();
  var result = [], first = -1;
  for (var i = 0; i <= count; i++) {
    if (i < count && _normalizeDate(dates[i][0]) === dateStr) {
      if (first < 0) first = i;
    } else if (first >= 0) {
      var block = sheet.getRange(first + 2, 1, i - first, 12).getValues();
      block.forEach(function(row) { result.push(row); });
      first = -1;
    }
  }
  return result;
}

`;
  for (const name of ['_readRawSnapshotRowsByDate', '_readSnapshotRowsByDate']) {
    const pos = source.indexOf('function ' + name + '(');
    const old = source.slice(pos, source.indexOf('\n}', pos) + 2);
    const read = 'sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(12, sh.getLastColumn())).getValues()';
    assert(old.includes(read));
    replaceOnce(old, (name === '_readRawSnapshotRowsByDate' ? helper : '') + old.replace(read, '_snapshotDateValues_(sh, dateStr)'));
  }

  replaceOnce('function _fundDerivedState(ss, configs) {',
    'function _fundDerivedState(ss, configs, snapshotDate) {');
  replaceOnce('var snapshots = snapshotSheet && snapshotSheet.getLastRow() > 1',
    'var snapshots = snapshotDate && snapshotSheet ? _snapshotDateValues_(snapshotSheet, snapshotDate) : snapshotSheet && snapshotSheet.getLastRow() > 1');
  replaceOnce("var derived = _fundDerivedState(ss, configs);\n  var ph = derived.sheet;",
    "var derived = _fundDerivedState(ss, configs, collectorDerivedOnly ? from : null);\n  var ph = derived.sheet;");
  // Preserve the effective NAV date when recording a carry into the snapshot.
  // Manual quotes retain their original provenance.
  replaceOnce("entry[5] || 'PRICE_HISTORY', entry[4] || '']);",
    "(/^(FUND_NAV_CARRY|FUND_NAV_CARRY_INPUT_REQUIRED)$/.test(entry[5]) && value.sourceDate ? 'FUND_NAV_CARRY@' + value.sourceDate : entry[5]) || 'PRICE_HISTORY', entry[4] || '']);");

  const route = "  if (params.action === 'getNhAuthStatusProxy') return handleGetNhAuthStatusProxy(params);";
  replaceOnce(route, route + "\n  if (params.action === 'getNhCmeQuoteProbe') return handleGetNhCmeQuoteProbe(params);");
  replaceOnce(route, route + "\n  if (params.action === 'getKofiaCreditReadOnly') return handleKofiaCreditReadOnly(params);");
  source += '\n' + fs.readFileSync(new URL('./kofia-credit-readonly.gs', import.meta.url), 'utf8');
  source += '\n' + fs.readFileSync(new URL('./nh-cme-quote-readonly-proposal.gs', import.meta.url), 'utf8');
  return source.replaceAll('9.306', '9.307');
}
