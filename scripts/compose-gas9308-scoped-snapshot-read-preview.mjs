// Exact 9.308 source preview only. Reduce existing-date fund snapshot planning
// read from the entire 12-column history to date column + matching physical
// runs. Full backup, lock, rollback, and independent readback remain unchanged.
// This source is deliberately not a deployable release.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {composeGas9308Cme} from './compose-gas9308-cme.mjs';
const PIN='3dc41e34e7d75536ff5ae1a53e455f80de99f242';
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function once(s,a,b){
 assert.equal(s.split(a).length,2,'GAS9308_SCOPED_READ_DRIFT: '+a.slice(0,90));
 return s.replace(a,()=>b);
}
export function composeGas9308ScopedSnapshotReadPreview(){
 const parent=composeGas9308Cme();
 assert.equal(blob(parent),PIN,'GAS9308_PARENT_NOT_EXACT');
 const start=parent.indexOf('function writeSnapshotRows(');
 const end=parent.indexOf('\n}',start)+2;
 assert(start>=0&&end>start);
 let fn=parent.slice(start,end);
 fn=once(fn,
  '      var existing = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(12, sh.getLastColumn())).getValues().map(toNewSnapshotRow);',
  [
   '      var scopedFundRead = overwrite === true && !allowEmptyOverwrite && /^F\\d{5}$/.test(String(onlyCode || ""));',
   '      var existing;',
   '      if (scopedFundRead) {',
   '        // Retain physical row indices and lastRow for the existing CAS/rollback writer.',
   '        // Only target-date rows carry full values; other slots carry date only.',
   '        var count = sh.getLastRow() - 1;',
   '        var width = Math.max(12, sh.getLastColumn());',
   '        existing = sh.getRange(2, 1, count, 1).getValues();',
   "        if (existing.length !== count) throw new Error('FUND_SNAPSHOT_DATE_SCAN_UNVERIFIED');",
   '        for (var scan = 0; scan < count;) {',
   '          if (_normalizeDate(existing[scan][0]) !== normDate) { scan++; continue; }',
   '          var first = scan++;',
   '          while (scan < count && _normalizeDate(existing[scan][0]) === normDate) scan++;',
   '          var block = sh.getRange(first + 2, 1, scan - first, width).getValues();',
   "          if (block.length !== scan - first) throw new Error('FUND_SNAPSHOT_DATE_SCAN_UNVERIFIED');",
   '          block.forEach(function(row, i) {',
   "            if (_normalizeDate(row[0]) !== normDate) throw new Error('FUND_SNAPSHOT_DATE_SCAN_CHANGED');",
   '            existing[first + i] = toNewSnapshotRow(row);',
   '          });',
   '        }',
   "        if (sh.getLastRow() !== count + 1) throw new Error('FUND_SNAPSHOT_DATE_SCAN_CHANGED');",
   '      } else {',
   '        existing = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(12, sh.getLastColumn())).getValues().map(toNewSnapshotRow);',
   '      }'
  ].join('\n'));
 fn=once(fn,'      var originalSameDateCount = sameDate.length;',
  "      if (scopedFundRead && !sameDate.length) throw new Error('FUND_SNAPSHOT_TARGET_DATE_MISSING');\n      var originalSameDateCount = sameDate.length;");
 fn=once(fn,'      var combined = kept.concat(mergedDate);\n      if (JSON.stringify(combined) === JSON.stringify(existing)) return;',
  '      if (!scopedFundRead && JSON.stringify(kept.concat(mergedDate)) === JSON.stringify(existing)) return;');
 assert(fn.includes('_backupSnapshotBeforeWrite(ss, sh)'));
 assert(fn.includes('_writeSnapshotDateScoped_(ss, sh, normDate, existing, mergedDate, colSize, onlyCode)'));
 const candidate=parent.slice(0,start)+fn+parent.slice(end);
 return {parent,candidate,manifest:{parentVersion:'9.308',parentGitBlob:PIN,candidateGitBlob:blob(candidate),
   changedBusinessFunctions:['writeSnapshotRows'],sourceOnly:true,productionDeploymentApproved:false,
   financialWrites:0,gasDeployments:0}};
}
