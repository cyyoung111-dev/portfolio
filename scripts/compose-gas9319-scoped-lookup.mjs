// Offline source composer. Does not call Apps Script, the network or Writer.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const baseSha='34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
function func(source,name) {
  const marker='function '+name+'(';
  const parts=source.split(marker);
  assert.equal(parts.length,2,name+' must be unique');
  const start=parts[0].length, end=source.indexOf('\n}',start);
  assert.ok(end>start,name+' must have complete boundaries');
  return source.slice(start,end+2);
}
function replaceOne(code,before,after) {
  assert.equal(code.split(before).length,2,'exact source marker expected');
  return code.replace(before,()=>after);
}
const oldHistoryBlock="    data.forEach(function(row) {\n      var date   = _normalizeDate(row[0]);\n      var code   = _cleanCode(row[1]) || (row[1] || '').toString().trim();\n      var name   = (row[2] || '').toString().trim();\n      var price  = parseFloat(row[3]) || 0;\n      var savedAt = _normalizeDatetime(row[4]);\n      var source = readCols >= 6 ? (row[5] || '').toString().trim() : '';\n      var key    = code || name;\n      if (!date || !key || price <= 0) return;\n      if (fromStr && date < fromStr) return;\n      if (toStr   && date > toStr)   return;\n      if (reqAliasToCanonical && !reqAliasToCanonical[key]) return;\n";
const newHistoryBlock="    // An exact timestamp normalizes to the same spreadsheet date for this request.\n    // Limit memo size; arbitrary imports still use the legacy normalizer.\n    var bounded = !!(fromStr || toStr || reqAliasToCanonical);\n    var normalizedDateMs = new Map();\n    data.forEach(function(row) {\n      var rawDate = row[0], date;\n      if (bounded && rawDate instanceof Date && isFinite(rawDate.getTime())) {\n        var millis = rawDate.getTime();\n        if (normalizedDateMs.has(millis)) date = normalizedDateMs.get(millis);\n        else {\n          date = _normalizeDate(rawDate);\n          if (normalizedDateMs.size < 8192) normalizedDateMs.set(millis, date);\n        }\n      } else date = _normalizeDate(rawDate);\n      if (!date || (fromStr && date < fromStr) || (toStr && date > toStr)) return;\n      var code   = _cleanCode(row[1]) || (row[1] || '').toString().trim();\n      var name   = (row[2] || '').toString().trim();\n      var price  = parseFloat(row[3]) || 0;\n      var key    = code || name;\n      if (!key || price <= 0 || (reqAliasToCanonical && !reqAliasToCanonical[key])) return;\n      var savedAt = _normalizeDatetime(row[4]);\n      var source = readCols >= 6 ? (row[5] || '').toString().trim() : '';\n";
export function composeScopedLookup(base=prepareCloseQueueRelease().candidate) {
  assert.equal(sha(base),baseSha,'not the exact 9.319/v376 source');
  const oldQuote=func(base,'handleGetPricesCompat');
  const newQuote=fs.readFileSync(new URL('./quote-read-path.review.gs.txt',import.meta.url),'utf8').trimEnd();
  assert.equal(sha(oldQuote),'8be87096f384b8a84596cf2e8d9ca4f555aa76ebe3e72ca25859a6ee0217dbb0');
  assert.equal(sha(newQuote),'aee78906cb2c0ab7627eee7f3149b041518724ca5a3007332b43c39902e37cdd');
  const oldHistory=func(base,'handleGetPriceHistory');
  const newHistory=replaceOne(oldHistory,oldHistoryBlock,newHistoryBlock);
  const source=replaceOne(replaceOne(base,oldQuote,newQuote),oldHistory,newHistory);
  assert.equal(sha(source),'d4e6e99bf7885aec84cb4dee92e5dfe663569affd6252602580e57967b67b432');
  assert.equal(replaceOne(replaceOne(source,newHistory,oldHistory),newQuote,oldQuote),base);
  new vm.Script(source,{filename:'apps_script.scoped-lookup.candidate.gs'});
  return {source,manifest:{baselineSha256:baseSha,candidateSha256:sha(source),
    changedFunctions:['handleGetPricesCompat','handleGetPriceHistory'],
    deploymentAuthorized:false,liveRequests:0,financialWrites:0}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(composeScopedLookup().manifest));
