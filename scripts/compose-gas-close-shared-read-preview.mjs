// Offline candidate only. Reuse fund source reads within a verified scheduled
// CLOSE build. The planner, write protection, and post-write readback stay fresh.
import assert from 'node:assert/strict';

export function withCloseSharedReadPreview(source) {
  function patch(name, edit) {
    const start = source.indexOf('function ' + name + '(');
    const end = source.indexOf('\n}', start) + 2;
    assert(start >= 0 && end > start, name);
    source = source.slice(0, start) + edit(source.slice(start, end)) + source.slice(end);
  }
  function once(s, from, to) {
    assert.equal(s.split(from).length, 2, 'CLOSE_SHARED_READ_DRIFT: ' + from);
    return s.replace(from, () => to);
  }
  patch('_getFundEvaluationAtDate',s => {
    s = once(s,'(ss, code, dateStr) {','(ss, code, dateStr, closeFundRead) {');
    return once(s,'  var sh = ss.getSheetByName(FUND_NAV_SHEET);',`  if (closeFundRead && _isFundCode(code)) {
    if (closeFundRead.rows === null) {
      var closeNav = ss.getSheetByName(FUND_NAV_SHEET);
      var closeCount = closeNav ? closeNav.getLastRow() - 1 : 0;
      var closeRows = closeCount > 0
        ? closeNav.getRange(2, 1, closeCount, Math.min(9, closeNav.getLastColumn())).getValues() : [];
      if (closeRows.length !== Math.max(0, closeCount))
        throw new Error('CLOSE_NAV_READ_INCOMPLETE');
      closeFundRead.rows = closeRows;
    }
    return closeFundRead.rows.length
      ? _fundNavEvaluationFromRows(closeFundRead.rows, closeFundRead.configs, code, dateStr) : null;
  }
  var sh = ss.getSheetByName(FUND_NAV_SHEET);`);
  });
  patch('_buildSnapshotRowsFromTradeAndPriceHistory', s => {
    s = once(s,'(ss, dateStr, throwOnError) {','(ss, dateStr, throwOnError, reuseCloseFundReads) {');
    s = once(s,'    _applyFundUnitLifecycleToSnapshotHoldings(holdAtDate, _readFundUnits(ss), dateStr);',
      `    var closeFundConfigs = _readFundUnits(ss);
    _applyFundUnitLifecycleToSnapshotHoldings(holdAtDate, closeFundConfigs, dateStr);
    var closeFundRead = reuseCloseFundReads === true && throwOnError === true
      ? { configs: closeFundConfigs, rows: null } : null;`);
    return once(s,'_getFundEvaluationAtDate(ss, fundCode, dateStr);','_getFundEvaluationAtDate(ss, fundCode, dateStr, closeFundRead);');
  });
  patch('saveDailyPriceHistory',s => once(s,
    'var expected = _buildSnapshotRowsFromTradeAndPriceHistory(ss, snapshotDate);',
    `var reuseCloseFundReads = !!(deferQueueCompletion && !targetDate && closeVerification.required
        && closeVerification.date === requestedCloseDate && snapshotDate === requestedCloseDate
        && closeVerification.expected > 0 && closeVerification.confirmed === closeVerification.expected
        && _krxCalendarStatus_(requestedCloseDate) === 'OPEN');
      var expected = _buildSnapshotRowsFromTradeAndPriceHistory(ss, snapshotDate, undefined, reuseCloseFundReads);`));
  return source;
}
