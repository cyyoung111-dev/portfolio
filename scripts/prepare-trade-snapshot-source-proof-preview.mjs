// Offline candidate transformation only. It neither generates a release
// manifest nor modifies the approved 9.319 source blob or any live state.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {CANDIDATE_BLOB,gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
function replaceOnce(source,from,to){
  assert.equal(source.split(from).length,2,'reviewed anchor drift');
  return source.replace(from,to);
}
export function prepareTradeSnapshotSourceProofPreview({baseline=prepareCloseQueueRelease().candidate}={}){
  assert.equal(gitBlob(baseline),CANDIDATE_BLOB,'exact verified 9.319 base required');
  let source=replaceOnce(baseline,
    "  var canonical = rows.map(function(row) {\n    return Array.from({length:11},",
    "  return _tradeLedgerRowsFingerprint_(rows);\n}\n\nfunction _tradeLedgerRowsFingerprint_(rows) {\n  var canonical = rows.map(function(row) {\n    return Array.from({length:11},");
  source=replaceOnce(source,
    "    if (affectedFrom) _setPendingTradeSnapshotRebuild(affectedFrom);\n    // Durable write-intent fence:",
    `    if (affectedFrom) _setPendingTradeSnapshotRebuild(affectedFrom);
    // An earlier unknown/manual edit must still use the conservative fallback.
    // A matching preimage proves this writer owns the change since the last
    // source checkpoint; the older pending date, if any, remains untouched.
    var priorSourceFingerprint = affectedFrom && sh && !createdTradeSheet
      ? PropertiesService.getScriptProperties().getProperty(TRADE_LEDGER_FINGERPRINT_KEY) : '';
    var hasKnownPreimage = !!priorSourceFingerprint &&
      priorSourceFingerprint === _tradeLedgerRowsFingerprint_(previousRows);
    // Durable write-intent fence:`);
  source=replaceOnce(source,
    "    _clearTradeLedgerWriteJournal_();\n    sourcePersisted = true;\n    // The pending checkpoint",
    `    _clearTradeLedgerWriteJournal_();
    sourcePersisted = true;
    if (hasKnownPreimage) {
      var sourcePending = _readPendingTradeSnapshotRebuild();
      if (sourcePending && sourcePending.from <= affectedFrom) {
        // Exact 14-column readback has passed. Hash only the verified image,
        // not a fresh sheet read that could incorporate a later manual edit.
        // This is source evidence only: receipt and queue completion are
        // still downstream of the independent Snapshot proof.
        PropertiesService.getScriptProperties().setProperty(TRADE_LEDGER_FINGERPRINT_KEY,
          _tradeLedgerRowsFingerprint_(_normalizeCodeRows(currentRows, 4)));
      }
    }
    // The pending checkpoint`);
  new vm.Script(source,{filename:'trade-snapshot-source-proof-preview.gs'});
  return {source,deploymentAuthorized:false};
}
