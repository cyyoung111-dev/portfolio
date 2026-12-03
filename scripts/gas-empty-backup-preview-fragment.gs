// Preview only: never reuse these candidates in a delete/apply path.
function _previewEmptyBackupTabs_(ss, props, now) {
  var report = { status: 'OK', candidates: [], estimatedCells: 0, incomplete: false, deletionAllowed: false };
  function stop(status) {
    report.status = status;
    report.incomplete = true;
    report.candidates = [];
    report.estimatedCells = 0;
    return report;
  }
  function writerBusy() {
    var gate = _issue507GateRead_(props);
    if (gate.mode !== 'OPEN' || Object.keys(gate.active).length) return true;
    if (_snapshotBackupOperationId || props.getProperty(PORTFOLIO_FUND_LEASE_KEY) ||
        props.getProperty(PORTFOLIO_CLOSE_BACKFILL_LEASE_KEY) ||
        props.getProperty(TRADE_SNAPSHOT_REBUILD_PENDING_KEY) ||
        ['PRICE', 'FUND'].indexOf(props.getProperty('portfolio_close_stage')) !== -1) return true;
    var repair = props.getProperty(SNAPSHOT_REPAIR_STATE_KEY);
    return !!repair && JSON.parse(repair)?.done !== true;
  }
  var readLimit = Date.now() + 25000;
  var registryKey = SYSTEM_BACKUP_REGISTRY_KEY;
  try {
    if (writerBusy()) return stop('WRITER_BUSY');
    var originalRegistry = props.getProperty(registryKey);
    var originalGate = props.getProperty('issue507_writer_gate_v1');
    var records = originalRegistry === null ? [] : JSON.parse(originalRegistry);
    if (!Array.isArray(records) || records.some(function(r) { return !r || typeof r.name !== 'string'; }))
      return stop('REGISTRY_UNVERIFIED');
    var registered = new Set(records.map(function(r) { return r.name; }));
    if (registered.size !== records.length) return stop('REGISTRY_UNVERIFIED');
    var all = ss.getSheets(), byName = new Map(all.map(function(sheet) { return [sheet.getName(), sheet]; }));
    var sources = [CONFIG.SHEET_SNAPSHOT, CONFIG.SHEET_PH, FUND_NAV_SHEET];
    var shortlist = all.filter(function(sheet) {
      var name = sheet.getName(), source = _backupSourceFromSystemName(name);
      if (sheet.isSheetHidden() || sources.indexOf(source) === -1 || !byName.has(source) ||
          registered.has(name) || _isGasReferencedSheet(name) ||
          sheet.getLastRow() !== 0 || sheet.getLastColumn() !== 0 ||
          sheet.getMaxRows() !== 1000 || sheet.getMaxColumns() !== 26) return false;
      var stamp = name.match(/_백업_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})_[0-9a-f]{6}$/);
      if (!stamp) return false;
      var iso = stamp[1]+'-'+stamp[2]+'-'+stamp[3]+'T'+stamp[4]+':'+stamp[5]+':'+stamp[6];
      var ms = Date.parse(iso + '+09:00');
      return Number.isFinite(ms) && new Date(ms + 9 * 3600000).toISOString().slice(0,19) === iso &&
        now - ms >= 7 * 86400000;
    });
    if (!shortlist.length) return report;
    if (shortlist.length > 64) return stop('CANDIDATE_LIMIT');

    var refs = new Set();
    function recordRange(range) { refs.add(range.getSheet().getSheetId()); }
    ss.getNamedRanges().forEach(function(named) { recordRange(named.getRange()); });
    var names = shortlist.map(function(sheet) { return sheet.getName().toLowerCase(); });
    var namedInFormula = new Set(), scannedCells = 0;
    for (var i = 0; i < all.length; i++) {
      if (Date.now() > readLimit) return stop('SCAN_LIMIT');
      var tab = all[i], lastRow = tab.getLastRow(), lastColumn = tab.getLastColumn();
      tab.getCharts().forEach(function(chart) { chart.getRanges().forEach(recordRange); });
      tab.getPivotTables().forEach(function(pivot) { recordRange(pivot.getSourceDataRange()); });
      if (!lastRow || !lastColumn) continue;
      scannedCells += lastRow * lastColumn;
      if (scannedCells > 1500000) return stop('SCAN_LIMIT');
      var formulaCells = tab.getRange(1, 1, lastRow, lastColumn).getFormulas();
      formulaCells.forEach(function(row) { row.forEach(function(formula) {
        if (!formula) return;
        var lower = String(formula).toLowerCase();
        names.forEach(function(name) { if (lower.indexOf(name) !== -1) namedInFormula.add(name); });
      }); });
    }

    for (var k = 0; k < shortlist.length; k++) {
      if (Date.now() > readLimit) { report.incomplete = true; report.status = 'PARTIAL_SCAN_LIMIT'; break; }
      var sheet = shortlist[k], name = sheet.getName(), id = sheet.getSheetId();
      if (refs.has(id) || namedInFormula.has(name.toLowerCase()) || sheet.getLastRow() || sheet.getLastColumn() ||
          sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).length ||
          sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).length ||
          sheet.getConditionalFormatRules().length || sheet.getCharts().length || sheet.getPivotTables().length) continue;
      var range = sheet.getRange(1, 1, 1000, 26);
      if (range.isPartOfMerge() || range.getNotes().some(function(row) { return row.some(Boolean); }) ||
          range.getDataValidations().some(function(row) { return row.some(Boolean); })) continue;
      report.candidates.push({ name: name, estimatedCells: 26000 });
      report.estimatedCells += 26000;
    }

    if (props.getProperty(registryKey) !== originalRegistry ||
        props.getProperty('issue507_writer_gate_v1') !== originalGate || writerBusy()) return stop('STATE_CHANGED');
    return report;
  } catch (err) {
    return stop('EVIDENCE_UNAVAILABLE');
  }
}

function showEmptyBackupTabsPreview() {
  var result = _previewEmptyBackupTabs_(getss(), PropertiesService.getScriptProperties(), Date.now());
  var lines = result.candidates.map(function(candidate) { return candidate.name; });
  SpreadsheetApp.getUi().alert('오래된 빈 백업 미리보기 (삭제 없음)\n상태: ' + result.status +
    '\n확인된 검토 후보: ' + lines.length + '개 · 예상 확보: ' + result.estimatedCells + '셀' +
    '\n통합문서 안의 직접 참조만 확인합니다. 삭제 가능 여부는 별도 검증이 필요합니다.' +
    (result.incomplete ? '\n미확인 탭은 후보에 포함하지 않았습니다.' : '') +
    (lines.length ? '\n\n' + lines.join('\n') : ''));
  return result;
}
