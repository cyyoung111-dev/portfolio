import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {prepareCloseQueueRelease,gitBlob} from './prepare-gas9319-close-queue-release.mjs';

const baseBlob='bb3034c4689379bb8c035fe8287e8de76fe6a829';
const source=fs.readFileSync(new URL('./snapshot-checkpoint-backup-fixture.gs.txt',import.meta.url),'utf8');
export function prepareSnapshotCheckpointBackupReview(base=prepareCloseQueueRelease().candidate) {
  assert.equal(gitBlob(base),baseBlob,'unexpected GAS 376 baseline');
  for (const key of ['trade_snapshot_rebuild_pending_v1','trade_snapshot_rebuild_deferred_v1',
    'trade_snapshot_date_scan_v1','snapshot_integrity_source_revision_v1'])
    assert.ok(base.includes("'"+key+"'"),'expected recovery property missing');
  assert.ok(!base.includes('inspectSnapshotCheckpointBackupFixture_'));
  const candidate=base+'\n'+source;
  new vm.Script(candidate,{filename:'snapshot-checkpoint-backup.review.gs'});
  return {candidate,baseBlob,candidateBlob:gitBlob(candidate),reviewOnly:true,
    webRoute:false,deploymentAuthorized:false,financialWrites:0};
}
