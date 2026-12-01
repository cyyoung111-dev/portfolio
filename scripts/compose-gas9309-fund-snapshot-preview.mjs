// Source-only combined successor of exact published 9.308. Never deployed by
// this module. Restrict the template-copy path to an existing-date fund refresh;
// every other writer keeps the reviewed legacy backup mechanism.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {composeGas9308ScopedSnapshotReadPreview} from './compose-gas9308-scoped-snapshot-read-preview.mjs';
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function once(s,a,b){
 assert.equal(s.split(a).length,2,'GAS9309_BACKUP_SOURCE_DRIFT: '+a.slice(0,120));
 return s.replace(a,()=>b);
}
function edit(s,name,transform){
 const a=s.indexOf('function '+name+'('),b=s.indexOf('\n}',a)+2;
 assert(a>=0&&b>a,name);return s.slice(0,a)+transform(s.slice(a,b))+s.slice(b);
}
export function composeGas9309FundSnapshotPreview(){
 const {parent,candidate:scoped,manifest}=composeGas9308ScopedSnapshotReadPreview();
 assert.equal(blob(parent),manifest.parentGitBlob);
 let candidate=edit(scoped,'writeSnapshotRows',fn=>once(fn,
  '      snapshotBackupRecord = _backupSnapshotBeforeWrite(ss, sh);',
  '      snapshotBackupRecord = _backupSnapshotBeforeWrite(ss, sh, scopedFundRead === true);'));
 candidate=edit(candidate,'_backupSnapshotBeforeWrite',fn=>{
  fn=once(fn,'function _backupSnapshotBeforeWrite(ss, sheet) {','function _backupSnapshotBeforeWrite(ss, sheet, useTemplate) {');
  return once(fn,'return _backupSheetBeforeWrite(ss, sheet, CONFIG.SHEET_SNAPSHOT);',
   'return _backupSheetBeforeWrite(ss, sheet, CONFIG.SHEET_SNAPSHOT, useTemplate === true);');
 });
 candidate=edit(candidate,'_backupSheetBeforeWrite',fn=>{
  fn=once(fn,'function _backupSheetBeforeWrite(ss, sheet, sourceName) {',
   'function _backupSheetBeforeWrite(ss, sheet, sourceName, useTemplate) {');
  fn=once(fn,'  sourceName = String(sourceName || sheet.getName());',
   '  sourceName = String(sourceName || sheet.getName());\n  var templateCopy = useTemplate === true && sourceName === CONFIG.SHEET_SNAPSHOT;');
  fn=once(fn,'  var minimumCreationCells = Math.max(26000, Math.max(1, rowCount) * Math.max(1, colCount));',
   [
    '  var minimumCreationCells = Math.max(26000, Math.max(1, rowCount) * Math.max(1, colCount));',
    '  if (templateCopy) {',
    '    // A template initially occupies the source GRID, not just populated cells.',
    '    // Never launch the copy when capacity is unknown; no retry/fallback on ACK loss.',
    '    var gridRows = sheet.getMaxRows(), gridCols = sheet.getMaxColumns();',
    "    if (!capacity || !Number.isFinite(capacity.remainingCells) || gridRows < rowCount || gridCols < colCount || rowCount < 1 || colCount < 1) throw new Error('FUND_SNAPSHOT_TEMPLATE_CAPACITY_UNVERIFIED');",
    '    minimumCreationCells = Math.max(minimumCreationCells, gridRows * gridCols);',
    "    if (!Number.isSafeInteger(minimumCreationCells) || capacity.remainingCells < minimumCreationCells) throw new Error('FUND_SNAPSHOT_TEMPLATE_CAPACITY_INSUFFICIENT');",
    '  }'
   ].join('\n'));
  fn=once(fn,'  var backup = ss.insertSheet(name);',
   '  var backup = templateCopy ? ss.insertSheet(name, {template:sheet}) : ss.insertSheet(name);');
  fn=once(fn,'  if (rowCount > 0 && colCount > 0) {',
   '  if (!templateCopy && rowCount > 0 && colCount > 0) {');
  fn=once(fn,'  var backupSignature = _sheetContentSignature(backup);',
   [
    '  var backupSignature = _sheetContentSignature(backup);',
    '  // A complete template is required, not merely a tab or a successful ACK.',
    '  // Equality is deliberately stricter than legacy copySignatureDrift:',
    '  // changed formula results/partial copies must block the original write.',
    '  if (templateCopy && (backup.getLastRow() !== rowCount || backup.getLastColumn() !== colCount || backupSignature !== sourceSignature))',
    "    throw new Error('FUND_SNAPSHOT_TEMPLATE_COPY_UNVERIFIED');"
   ].join('\n'));
  return fn;
 });
 candidate=once(candidate,'//  📊 포트폴리오 대시보드 — Google Apps Script  v9.308',
  '//  📊 포트폴리오 대시보드 — Google Apps Script  v9.309');
 candidate=candidate.replace(/(gasVersion:\s*['"])9\.308(['"])/g,(_m,p,s)=>p+'9.309'+s);
 candidate=once(candidate,"var ISSUE507_GATE_API_VERSION='9.308'","var ISSUE507_GATE_API_VERSION='9.309'");
 return {parent,candidate,manifest:{
  version:'9.309',parentVersion:'9.308',parentGitBlob:blob(parent),candidateGitBlob:blob(candidate),
  changedBusinessFunctions:['writeSnapshotRows','_backupSnapshotBeforeWrite','_backupSheetBeforeWrite'],
  scope:'EXISTING_DATE_FUND_SNAPSHOT_ONLY',fullBackupPreserved:true,
  sourceOnly:true,productionDeploymentApproved:false,financialWrites:0,gasDeployments:0
 }};
}
