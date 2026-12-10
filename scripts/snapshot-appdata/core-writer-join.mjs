import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareCloseQueueRelease} from '../prepare-gas9319-close-queue-release.mjs';
const pin='34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
const sha=s=>createHash('sha256').update(s).digest('hex');
function replaceOnce(s,key,replacement){
 if(s.split(key).length!==2)throw Error('WRITE_ENTRY_ANCHOR_DRIFT');
 return s.replace(key,replacement);
}
export function buildWriterIntegration(){
 const base=prepareCloseQueueRelease().candidate;
 if(sha(base)!==pin)throw Error('OPERATING_CODE_DRIFT');
 const a=base.indexOf('function writeSnapshotRows('), z=base.indexOf('function _mergeSnapshotRowsSafely(',a);
 if(a<0||z<=a)throw Error('CORE_WRITER_NOT_FOUND');
 let fn=base.slice(a,z);
 fn=replaceOnce(fn,'    var sh     = ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);',`    var storage = _openAppDataSnapshotWriterForExecution_();
    if (!storage || ['LEGACY','APP_DATA'].indexOf(storage.mode) < 0)
      throw Error('SNAPSHOT_WRITER_MODE_UNVERIFIED');
    var usingAppData = storage.mode === 'APP_DATA';
    var sh = usingAppData ? storage.readOnlySheet : ss.getSheetByName(CONFIG.SHEET_SNAPSHOT);
    if (usingAppData && (!sh || sh.getLastRow() < 2 || typeof storage.persist !== 'function'))
      throw Error('SNAPSHOT_APP_DATA_WRITER_NOT_BOUND');`);
 fn=replaceOnce(fn,"      snapshotWriteTimingStartedAt = Date.now();",`      if (usingAppData) {
        var desired = _normalizeCodeRows(mergedDate, 1);
        var old = existing.filter(function(row){return _normalizeDate(row[0]) === normDate;});
        if (onlyCode) {
          var sameOutside = function(rows) {
            return rows.filter(function(row){return _snapshotIntegrityKey(row) !== onlyCode;})
              .map(_snapshotComparableSignature).sort();
          };
          if (JSON.stringify(sameOutside(old)) !== JSON.stringify(sameOutside(desired)))
            throw Error('FUND_SNAPSHOT_OUTSIDE_TARGET_UNVERIFIED');
          // Even representation differences outside fund scope must not be written.
          desired = old.filter(function(row){return _snapshotIntegrityKey(row) !== onlyCode;})
            .concat(desired.filter(function(row){return _snapshotIntegrityKey(row) === onlyCode;}));
        }
        if (!desired.length && !forceEmptyDate && !lifecycleRemovedRows)
          throw Error('SNAPSHOT_EMPTY_WRITE_NOT_VERIFIED');
        var receipt = storage.persist({date:normDate,rows:desired,confirmed:true,
          confirmedEmpty:!desired.length&&(forceEmptyDate||lifecycleRemovedRows>0)});
        if (!receipt || ['PERSISTED','UNCHANGED'].indexOf(receipt.outcome) < 0)
          throw Error('SNAPSHOT_APP_DATA_SAVE_UNVERIFIED');
        // An unchanged receipt does not create a source revision or first-save claim.
        if (receipt.outcome === 'PERSISTED') _touchSnapshotIntegritySourceRevision({date:normDate});
        return receipt;
      }
      snapshotWriteTimingStartedAt = Date.now();`);
 const gas=base.slice(0,a)+fn+base.slice(z);
 new vm.Script(gas);
 return {gas,fn,base:pin,sha:sha(gas)};
}
export function loadCoreWriter(bindings){return vm.runInNewContext(buildWriterIntegration().fn+'\nwriteSnapshotRows',bindings);}
