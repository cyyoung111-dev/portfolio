import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {composeMaintenance} from './maintenance-join.mjs';
const read = name => fs.readFileSync(new URL(name,import.meta.url),'utf8');
export const triggerHandlers = Object.freeze([
 'runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845',
 'runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010',
 'runDeferredFundAfterPortfolioCloseFailure','runPortfolioCloseWatchdog2030',
 'handleSnapshotIntegritySheetEdit','handleSnapshotIntegritySheetChange'
]);
export function buildRuntimeWire(){
 let source=composeMaintenance();
 for (const h of triggerHandlers) {
   const re=new RegExp('^function '+h+'\\((e?)\\) \\{$','gm');
   if(Array.from(source.matchAll(re)).length!==1)throw Error('SNAPSHOT_TRIGGER_SIGNATURE_DRIFT:'+h);
   source=source.replace(re,'function '+h+'(e) {\n  _enterBoundSnapshotTrigger_("'+h+'",e);');
 }
 // Column compaction for other tables must still work, without resizing the
 // frozen snapshot tab after switch.
 const compaction='  specs.forEach(function(spec) {\n    var sheet = ss.getSheetByName(spec.name);';
 if(source.split(compaction).length!==2)throw Error('SNAPSHOT_COMPACTION_ANCHOR_DRIFT');
 source=source.replace(compaction,'  specs.forEach(function(spec) {\n    if (spec.name === CONFIG.SHEET_SNAPSHOT && !_snapshotRuntime_().legacy) return;\n    var sheet = ss.getSheetByName(spec.name);');
 for(const name of ['doGet','_dispatchPortfolioPost_']){
   const a=source.indexOf('\nfunction '+name+'('), z=source.indexOf('\nfunction ',a+1);
   const auth="  if (!_isAuthorizedRequest(params)) return jsonError('인증 실패');";
   if(a<0||z<a||source.slice(a,z).split(auth).length!==2)throw Error('SNAPSHOT_WEB_AUTH_ANCHOR_DRIFT');
   source=source.slice(0,a)+source.slice(a,z).replace(auth,auth+
     "\n  if (!_authorizeBoundSnapshotWeb_(params)) return jsonError('스냅샷 전용 저장소 인증 실패');")+source.slice(z);
 }
 const protect=(name,anchor,replacement)=>{
   const a=source.indexOf('\nfunction '+name+'('),z=source.indexOf('\nfunction ',a+1);
   if(a<0||z<a||source.slice(a,z).split(anchor).length!==2)throw Error('SNAPSHOT_FROZEN_PATH_DRIFT:'+name);
   source=source.slice(0,a)+source.slice(a,z).replace(anchor,replacement)+source.slice(z);
 };
 protect('_repairKnownCodeColumns','  targets.forEach(function(name) {',
   '  targets.forEach(function(name) {\n    if (name === CONFIG.SHEET_SNAPSHOT && !_snapshotRuntime_().legacy) return;');
 protect('initSheet','  specs.forEach(function(spec) {',
   '  specs.forEach(function(spec) {\n    if (spec[0] === CONFIG.SHEET_SNAPSHOT && !_snapshotRuntime_().legacy) return;');
 protect('_appendFundImportSnapshotRows','  rows = _dedupeSnapshotRows(rows || []);',
   '  _requireLegacySnapshotMaintenance_("_appendFundImportSnapshotRows");\n  rows = _dedupeSnapshotRows(rows || []);');
 protect('_getAutomationStatusData',"    gasVersion: '9.319',",
   "    gasVersion: '9.319',\n    snapshotStorage: _snapshotOperationalStorageStatus_(),");
 protect('_issue507GateStatusRequest_',
   'return jsonOk({gasVersion:ISSUE507_GATE_API_VERSION,writerGate:{mode:s.mode,',
   "return jsonOk({gasVersion:ISSUE507_GATE_API_VERSION,snapshotStorage: (props.getProperty('access_token')||'').trim() ? _snapshotOperationalStorageStatus_(s.mode) : null,writerGate:{mode:s.mode,");
 const files=['./adapter.gs.txt','./execution-provider.gs.txt','./trigger-binding.gs.txt','./runtime-wire.gs.txt','./cutover-driver.gs.txt'];
 source+='\n'+files.map(read).join('\n');
 const needle='@SNAPSHOT_WIRED_RELEASE@';
 if(source.split(needle).length!==2)throw Error('SNAPSHOT_FINGERPRINT_ANCHOR_DRIFT');
 const release=createHash('sha256').update(source).digest('hex');
 source=source.replace(needle,release);
 new vm.Script(source,{filename:'snapshot-bound-Code.gs'});
 return {source,release};
}
