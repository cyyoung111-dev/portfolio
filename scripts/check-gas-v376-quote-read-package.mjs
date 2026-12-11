// Offline only: prepare an exact two-function patch from published v376.
// Never contacts GAS, changes HEAD, publishes a version, or changes a deployment.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {prepareCloseQueueRelease,gitBlob,CANDIDATE_BLOB} from './prepare-gas9319-close-queue-release.mjs';
const HUNKS=[
  {
    "name": "handleGetPricesCompat",
    "before": "    var setupStartedMs = Date.now();\n    var ss       = getss();\n    var todayStr = today();\n    var triggerState = _ensureDailyTriggersOncePerDay(todayStr);\n    var reqCodes = codesParam.split(',').map(function(c){ return c.trim(); }).filter(Boolean);\n    var cache = CacheService.getScriptCache();\n    var cacheRaw = todayStr + '|p=' + (persist ? '1' : '0') + '|' + reqCodes.slice().sort().join(',') + '|provider=' + 'NH';",
    "after": "    var setupStartedMs = Date.now();\n    var ss       = getss();\n    var todayStr = today();\n    var triggerState = persist ? _ensureDailyTriggersOncePerDay(todayStr) : {checked:false, autoFixed:false};\n    var reqCodes = codesParam.split(',').map(function(c){ return c.trim(); }).filter(Boolean);\n    var cache = CacheService.getScriptCache();\n    var cacheRaw = todayStr + '|p=' + (persist ? '1' : '0') + '|' + reqCodes.slice().sort().join(',') + '|provider=' + 'NH';"
  },
  {
    "name": "handleGetPricesCompat",
    "before": "\n    // ★ 오늘 가격이력 값이 있어도 KRX 우선으로 재검증/갱신\n    //    (가능하면 KRX 값으로 확정, 실패분만 GF fallback)\n    if (reqCodes.length > 0) {\n      var codeNameMap = {};\n      var codeItemMap = {};\n      var codeItemsStartedMs = Date.now();\n      getCodeItems(ss).forEach(function(item) {\n        codeNameMap[item.code] = item.name;\n        codeItemMap[item.code] = item;\n      });",
    "after": "\n    // ★ 오늘 가격이력 값이 있어도 KRX 우선으로 재검증/갱신\n    //    (가능하면 KRX 값으로 확정, 실패분만 GF fallback)\n    var codeItemsForLookup = [];\n    if (reqCodes.length > 0) {\n      var codeNameMap = {};\n      var codeItemMap = {};\n      var codeItemsStartedMs = Date.now();\n      codeItemsForLookup = getCodeItems(ss);\n      codeItemsForLookup.forEach(function(item) {\n        codeNameMap[item.code] = item.name;\n        codeItemMap[item.code] = item;\n      });"
  },
  {
    "name": "handleGetPricesCompat",
    "before": "          sourceByCode[code] = val.source || 'UNKNOWN';\n          var saveDate = (val.usedDate && val.usedDate !== todayStr) ? val.usedDate : todayStr;\n          priceDates[code] = saveDate;\n          var existingForDate = (saveDate === todayStr) ? phPrices : getPriceHistoryRow(ss, saveDate);\n          var canPersistConfirmed = _isConfirmedHistoryPrice_(val, saveDate) || String(val.source || '').toUpperCase() === 'KRX';\n          if (canPersistConfirmed && (!existingForDate[code] || Number(existingForDate[code]) !== Number(nextPrice))) {\n            if (!newItemsByDate[saveDate]) newItemsByDate[saveDate] = [];\n            newItemsByDate[saveDate].push({ code: code, name: codeNameMap[code] || code, price: nextPrice, source: (val.source || 'UNKNOWN') });\n          }",
    "after": "          sourceByCode[code] = val.source || 'UNKNOWN';\n          var saveDate = (val.usedDate && val.usedDate !== todayStr) ? val.usedDate : todayStr;\n          priceDates[code] = saveDate;\n          var existingForDate = persist ? ((saveDate === todayStr) ? phPrices : getPriceHistoryRow(ss, saveDate)) : null;\n          var canPersistConfirmed = _isConfirmedHistoryPrice_(val, saveDate) || String(val.source || '').toUpperCase() === 'KRX';\n          if (persist && canPersistConfirmed && (!existingForDate[code] || Number(existingForDate[code]) !== Number(nextPrice))) {\n            if (!newItemsByDate[saveDate]) newItemsByDate[saveDate] = [];\n            newItemsByDate[saveDate].push({ code: code, name: codeNameMap[code] || code, price: nextPrice, source: (val.source || 'UNKNOWN') });\n          }"
  },
  {
    "name": "handleGetPricesCompat",
    "before": "    var otherStartedMs = Date.now();\n    reqCodes.forEach(function(code){ requestedSet[code] = true; });\n    var neededCurrencies = [];\n    getCodeItems(ss).forEach(function(item) {\n      if (!requestedSet[item.code] || !item.currency || item.currency === 'KRW') return;\n      if (neededCurrencies.indexOf(item.currency) === -1) neededCurrencies.push(item.currency);\n    });",
    "after": "    var otherStartedMs = Date.now();\n    reqCodes.forEach(function(code){ requestedSet[code] = true; });\n    var neededCurrencies = [];\n    codeItemsForLookup.forEach(function(item) {\n      if (!requestedSet[item.code] || !item.currency || item.currency === 'KRW') return;\n      if (neededCurrencies.indexOf(item.currency) === -1) neededCurrencies.push(item.currency);\n    });"
  },
  {
    "name": "handleGetPriceHistory",
    "before": "\n    data.forEach(function(row) {\n      var date   = _normalizeDate(row[0]);\n      var code   = _cleanCode(row[1]) || (row[1] || '').toString().trim();\n      var name   = (row[2] || '').toString().trim();\n      var price  = parseFloat(row[3]) || 0;\n      var savedAt = _normalizeDatetime(row[4]);\n      var source = readCols >= 6 ? (row[5] || '').toString().trim() : '';\n      var key    = code || name;\n      if (!date || !key || price <= 0) return;\n      if (fromStr && date < fromStr) return;\n      if (toStr   && date > toStr)   return;\n      if (reqAliasToCanonical && !reqAliasToCanonical[key]) return;\n      var outKey = reqAliasToCanonical ? (reqAliasToCanonical[key] || key) : key;\n      if (!dateMap[date]) dateMap[date] = {};\n      var prev = dateMap[date][outKey];",
    "after": "\n    data.forEach(function(row) {\n      var date   = _normalizeDate(row[0]);\n      if (!date || (fromStr && date < fromStr) || (toStr && date > toStr)) return;\n      var code   = _cleanCode(row[1]) || (row[1] || '').toString().trim();\n      var name   = (row[2] || '').toString().trim();\n      var price  = parseFloat(row[3]) || 0;\n      var key    = code || name;\n      if (!key || price <= 0) return;\n      if (reqAliasToCanonical && !reqAliasToCanonical[key]) return;\n      var savedAt = _normalizeDatetime(row[4]);\n      var source = readCols >= 6 ? (row[5] || '').toString().trim() : '';\n      var outKey = reqAliasToCanonical ? (reqAliasToCanonical[key] || key) : key;\n      if (!dateMap[date]) dateMap[date] = {};\n      var prev = dateMap[date][outKey];"
  }
];
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
function edit(source,hunks,reverse=false){
  for(const h of hunks){
    const needle='\nfunction '+h.name+'(';
    assert.equal(source.split(needle).length,2,'unique function '+h.name);
    const i=source.indexOf(needle);
    const j=source.indexOf('\nfunction ',i+1);
    assert(j>i,'function boundary '+h.name);
    const f=source.slice(i,j),a=reverse?h.after:h.before,b=reverse?h.before:h.after;
    assert.equal(f.split(a).length,2,'exact patch anchor '+h.name);
    source=source.slice(0,i)+f.replace(a,b)+source.slice(j);
  }
  return source;
}
export function preparePublishedV376QuotePackage(published){
  assert(published&&Array.isArray(published.files),'published getContent response required');
  if(published.versionNumber!==undefined)assert.equal(Number(published.versionNumber),376);
  const files=published.files;
  assert.equal(files.length,2,'published file set must be exactly Code and appsscript');
  const code=files.find(f=>f.name==='Code'&&f.type==='SERVER_JS');
  const manifest=files.find(f=>f.name==='appsscript'&&f.type==='JSON');
  assert(code&&manifest&&typeof code.source==='string'&&typeof manifest.source==='string','invalid published file set');
  const m=JSON.parse(manifest.source);
  assert(m&&typeof m==='object'&&!Array.isArray(m),'invalid published manifest');
  assert.equal(gitBlob(code.source),CANDIDATE_BLOB,'published Code must match exact reviewed 9.319 source');
  // 9.295 already introduced per-request code-master reuse; v376 inherits it.
  // Do not reapply those two historical 9.285 hunks or change read arguments.
  const existingReuse=[HUNKS[1],HUNKS[3]];
  const name='handleGetPricesCompat';
  const start=code.source.indexOf('\nfunction '+name+'(');
  const end=code.source.indexOf('\nfunction ',start+1);
  assert(start>=0&&end>start,'existing master reuse function boundary');
  const quote=code.source.slice(start,end);
  for(const h of existingReuse){
    assert.equal(quote.split(h.after).length,2,'exact existing 9.295 master reuse anchor');
  }
  const remaining=[HUNKS[0],HUNKS[2],HUNKS[4]];
  const candidate=edit(code.source,remaining);
  assert.equal(edit(candidate,[...remaining].reverse(),true),code.source,'only reviewed edits allowed');
  new vm.Script(candidate,{filename:'Code.v376.quote.candidate.gs'});
  const payload={files:files.map(f=>({name:f.name,type:f.type,source:f===code?candidate:f.source}))};
  assert.equal(payload.files.find(f=>f.name==='appsscript').source,manifest.source);
  return {payload,evidence:{baseVersion:376,baseCodeBlob:CANDIDATE_BLOB,candidateCodeBlob:gitBlob(candidate),manifestSha256:digest(manifest.source),changedFunctions:['handleGetPricesCompat','handleGetPriceHistory'],deploymentPerformed:false}};
}
function check(){
  const source=prepareCloseQueueRelease().candidate;
  const fixture={versionNumber:376,files:[{name:'Code',type:'SERVER_JS',source},{name:'appsscript',type:'JSON',source:'{"timeZone":"Asia/Seoul"}\n'}]};
  const result=preparePublishedV376QuotePackage(fixture);
  assert.notEqual(result.evidence.candidateCodeBlob,CANDIDATE_BLOB);
  assert.throws(()=>preparePublishedV376QuotePackage({...fixture,files:[...fixture.files,{name:'SnapshotMaintenanceOps',type:'SERVER_JS',source:''}]}));
  assert.throws(()=>preparePublishedV376QuotePackage({...fixture,files:[{...fixture.files[0],source:source+'\n'},fixture.files[1]]}));
  console.log(JSON.stringify(result.evidence));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  if(!args.length)check();
  else{
    assert.equal(args.length,2,'usage: node scripts/check-gas-v376-quote-read-package.mjs published-v376.json candidate.json');
    const result=preparePublishedV376QuotePackage(JSON.parse(fs.readFileSync(args[0],'utf8')));
    fs.writeFileSync(args[1],JSON.stringify(result.payload),{flag:'wx',mode:0o600});
    console.log(JSON.stringify(result.evidence));
  }
}
