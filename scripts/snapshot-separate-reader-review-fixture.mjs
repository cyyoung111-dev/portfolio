import assert from 'node:assert/strict';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {verifySeparateSnapshotReader} from './snapshot-separate-reader-review.mjs';
const {candidate:source}=prepareCloseQueueRelease();
const b={sourceId:'fixture-source-workbook-v376',snapshotId:'fixture-snapshot-workbook-v376',snapshotSheetId:1234};
const identity={documentId:b.snapshotId,sheetId:1234,title:'스냅샷',
 header:['날짜','종목코드','종목명','수량','매수단가','매수원금','평가단가','평가금액','손익','수익률(%)','평가단가소스','저장일시']};
const readSummary=(...a)=>a,readDetails=(...a)=>a;
const args={binding:b,identity,readSummary,readDetails,source};
const made=verifySeparateSnapshotReader(args);
assert.deepEqual(made.setupReadOnly().summary('range'),[b.snapshotId,1234,'range']);
assert.deepEqual(made.setupReadOnly().detail('2026-10-01'),[b.snapshotId,1234,'2026-10-01']);
assert.equal(made.setupReadOnly().sourceContextId,b.sourceId);
assert.equal(made.financialWrites,0);
assert.equal(made.legacyFallback,false);
assert.equal(made.source.split('__portfolioShadowReadOnly_(ss)').length,3);
assert.throws(()=>verifySeparateSnapshotReader({...args,identity:{...identity,sheetId:55}}),/SNAPSHOT_READER_BINDING_UNVERIFIED/);
assert.throws(()=>verifySeparateSnapshotReader({...args,binding:{...b,snapshotId:b.sourceId}}),/SNAPSHOT_READER_BINDING_UNVERIFIED/);
assert.throws(()=>verifySeparateSnapshotReader({...args,source:source+' '}),/SNAPSHOT_READER_BINDING_UNVERIFIED/);
let reads=0;
const sheet={getLastRow:()=>2,getLastColumn:()=>12,getRange:()=>({getValues:()=>[['2026-10-01','005930','TEST',1,1,1,10,10,9,900,'KRX','']]})};
const original={getSheetByName(name){if(name==='스냅샷')throw Error('must not fall back');return null;}};
const c=vm.createContext({__portfolioShadowReadOnly_(s){assert.equal(s,original);reads++;return sheet;}});
vm.runInContext(made.source,c);
c._issue507GateInside_=true;
c.getss=()=>original;
c._readFundUnits=s=>{assert.equal(s,original);return {};};
c._filterSnapshotRowsByFundLifecycle=x=>x;
c._getSnapshotIntegritySourceRevision=()=>0;
c._snapshotIntegrityDateRevisions=()=>({});
c._normalizeDate=x=>x;c.today=()=> '2026-12-09';
c.jsonOk=x=>({status:'ok',...x});c.jsonError=x=>({status:'error',message:x});
const d=c.handleGetHistoryDetail('2026-10-01');
assert.equal(d.status,'ok',JSON.stringify(d));assert.equal(d.items[0].evalAmt,10);
assert.equal(c.handleGetHistory('2026-10-01','2026-10-01').status,'ok');
assert.equal(reads,2);
console.log('Split Snapshot shadow read: pinned history summary/detail and original-context tests passed; no live route enabled.');

const {runSeparateSnapshotWorkerReview}=await import('./snapshot-separate-worker-review.mjs');
const handoff=runSeparateSnapshotWorkerReview(source);
assert.equal(handoff.liveWrites,0);
assert.equal(handoff.productionReady,false);
console.log('Split Snapshot worker review passed: '+handoff.tests);

const {checkSnapshotStorageCutoverReview, checkSnapshotDualRuntimeReview, checkStagedSnapshotPointerReview, checkSnapshotPromotionConsoleReview}=await import('./snapshot-storage-cutover-review.mjs');
const routing=checkSnapshotStorageCutoverReview(source);
assert.equal(routing.deployAuthorized,false);
assert.equal(routing.productionWrites,0);
console.log('Snapshot named storage routing: '+JSON.stringify(routing));

assert.equal(checkSnapshotDualRuntimeReview().negativeCases,14);
console.log('Separate snapshot deployment rehearsal: HEAD and published proof cases passed.');

assert.deepEqual(await checkStagedSnapshotPointerReview(),{sharedPointerOnly:true,noAutomaticResume:true,productionWrites:0});
console.log('Safe staged routing: both runtimes first, one shared switch, no silent fallback.');

assert.deepEqual(checkSnapshotPromotionConsoleReview(source),{pointerWritesFixtureOnly:1,productionWrites:0});
console.log('Snapshot promotion: owner-only, backup parity, gate stays paused, no replay on lost response.');

const {checkStageSnapshotOperatingRelease}=await import('./stage-snapshot-operating-release.mjs');
assert.deepEqual(await checkStageSnapshotOperatingRelease(),{fixtureApiWrites:4,productionWrites:0});
console.log('Snapshot operating staging: exact editor/published manifests and fenced mutations.');

const {checkSnapshotInstallationFence}=await import('./read-snapshot-installation-fence.mjs');
assert.deepEqual(await checkSnapshotInstallationFence(),{staleDenied:true,unlockedDenied:true,providerWrites:0});
console.log('Installation fence: live Drive metadata, fresh paused state and exact data receipt only.');

const {checkSnapshotStageLivePreflight}=await import('./preflight-snapshot-stage-live.mjs');
assert.deepEqual(await checkSnapshotStageLivePreflight(source),{checkedReads:4,operatingWrites:0});
console.log('Operational snapshot preflight: no project or spreadsheet writes.');
