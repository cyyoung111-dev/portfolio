// Review only: no file output, release registration, trigger, or network.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {prepareNavEffectiveDate9321Review} from './prepare-gas9321-nav-effective-date-review.mjs';
import {composeReviewedHistoryFxSource} from './compose-gas9319-history-fx-candidate.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

export const HISTORY_FX_9321_BASE_BLOB='051ed68248f535eb8a31d7975580566a9f0107bb';

function once(source,before,after){
  assert.equal(source.split(before).length,2,'exact History FX 9.321 anchor required');
  return source.replace(before,()=>after);
}

function strictRawFx(source){
  const anchor='  var fxCoverage=Object.create(null), fxReader=null;';
  source=once(source,anchor,anchor+String.raw`
  // Legacy indexing discards bad cells. Keep them (and duplicate dates) as
  // blockers in the proof-only index so a holiday cannot mask corruption.
  var fxProofIndex=Object.create(indexed);
  var fxProofRows=Object.create(null);
  var rawFx=read.valuesByName['환율이력'] || [], headerFx=rawFx[0] || [];
  if(headerFx[0]==='날짜' && headerFx[1]==='통화' && headerFx[2]==='환율'){
    rawFx.slice(1).forEach(function(row){
      if(String(row[1]||'').trim().toUpperCase()!=='USD') return;
      var day=_normalizeDate(row[0]), cell=row[2];
      if(!day) return;
      var valid=typeof cell==='number' && Number.isFinite(cell) && cell>0;
      if(Object.prototype.hasOwnProperty.call(fxProofRows,day)) valid=false;
      fxProofRows[day]=valid ? cell : NaN;
    });
  }
  fxProofIndex.fxSeriesByCurrency={USD:Object.keys(fxProofRows).sort().map(function(day){
    return {date:day,rate:fxProofRows[day]};
  })};
`);
  return once(source,'_historyFxComposeDate_(indexed,date,rows,snapshot.pnl,fxReader(date))',
    '_historyFxComposeDate_(fxProofIndex,date,rows,snapshot.pnl,fxReader(date))');
}

const REVIEW_BLOB='75f66246f2a0524cb5d30c4b96fa71b50cf3c375';

export function prepareHistoryFx9321Review({base=prepareNavEffectiveDate9321Review().candidate}={}){
  assert.equal(gitBlob(base),HISTORY_FX_9321_BASE_BLOB,'exact NAV-corrected 9.321 review base required');
  const candidate=strictRawFx(composeReviewedHistoryFxSource(base));
  assert.equal(gitBlob(candidate),REVIEW_BLOB,'exact History FX review output required');
  new vm.Script(candidate,{filename:'history-fx-9321.not-for-deployment.gs'});
  assert.throws(()=>assertGasReleaseReady(candidate),/GAS_RELEASE_(?:UNREVIEWED_VERSION|SOURCE_NOT_APPROVED)/);
  return {candidate,manifest:Object.freeze({
    kind:'HISTORY_FX_9321_OFFLINE_REVIEW',baseBlob:HISTORY_FX_9321_BASE_BLOB,candidateBlob:gitBlob(candidate),
    route:'getHistorySource',publishAuthorized:false,activationAuthorized:false,liveCalls:0,financeWrites:0
  })};
}
