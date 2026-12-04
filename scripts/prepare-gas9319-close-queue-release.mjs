// Offline only. No GAS endpoints, credentials, publication or financial data.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';
import {closeQueueCheckpoint,composeGasCloseQueueCheckpointPreview} from './compose-gas-close-queue-checkpoint-preview.mjs';

import {withCloseSharedReadPreview} from './compose-gas-close-shared-read-preview.mjs';

export const BASE_BLOB='7e75f060439978de1f63a91cf867b6cdd57a0a04';
export const CANDIDATE_BLOB='bb3034c4689379bb8c035fe8287e8de76fe6a829';
export function gitBlob(text) {
 const buf=Buffer.from(text,'utf8');
 return createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');
}
export function prepareCloseQueueRelease({baseline=composeGas9318EsClockFormat()}={}){
 assert.equal(gitBlob(baseline),BASE_BLOB,'9.318 predecessor bytes changed');
 const queueSource=composeGasCloseQueueCheckpointPreview();
 const candidate=withCloseSharedReadPreview(queueSource).replaceAll('9.318','9.319');
 assert.equal(candidate.split(closeQueueCheckpoint).length,2,'one queue checkpoint expected');
 assert.equal(queueSource.replace(closeQueueCheckpoint,''),baseline,
  'queue-only source must contain no other changes');
 assert.equal(gitBlob(candidate),CANDIDATE_BLOB,'prepared bytes no longer match reviewed candidate');
 new vm.Script(candidate,{filename:'apps_script.9.319.candidate.gs'});
 return {candidate,manifest:{kind:'GAS_CLOSE_QUEUE_RELEASE_PREPARATION',baselineVersion:'9.318',baselineBlob:BASE_BLOB,
  candidateVersion:'9.319',candidateBlob:CANDIDATE_BLOB,financialWrites:0,gasDeployments:0,
  runtimeChanges:['PERSIST_EXACT_KRX_SCHEDULED_CLOSE_BEFORE_PRICE_WRITE','REUSE_VERIFIED_CLOSE_FUND_SOURCE_READS'],
  requiresFreshLivePreflight:true,requiresConsumerCompatibilityReview:true,manualDeploymentAuthorized:false}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(prepareCloseQueueRelease().manifest));
