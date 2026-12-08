import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {prepareSnapshot9319BackupDeadlineReview} from './prepare-snapshot-9319-backup-deadline-review.mjs';
import {blob} from './compose-snapshot-budget-review.mjs';

export const RETAINED_PARENT = '9fad5f1fcb1e4c31468c0f35f6845c071268aa70';
const iso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0,10) === v;
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Keep this helper GAS-compatible: it is shared by the scheduled worker and the offline batch.
export function snapshotMarketCarryNeedsEvidence(date, source, calendarState) {
  var label = String(source || '').trim().toUpperCase();
  var isDomesticCarry = /^(?:KRX(?:_OTP|_OFFICIAL)?|ISSUER_PUBLISHED_CLOSE)_CARRY(?:@|$)/.test(label);
  if (!isDomesticCarry) return false;
  var match = /_CARRY@(\d{4}-\d{2}-\d{2})$/.exec(label);
  if (!match || !/^\d{4}-\d{2}-\d{2}$/.test(date) || match[1] >= date) return true;
  var prior = new Date(match[1] + 'T00:00:00Z');
  return !isFinite(prior.getTime()) || prior.toISOString().slice(0,10) !== match[1] ||
    calendarState !== 'CLOSED';
}

export function prepareSnapshotRecoveryPreventionReview() {
  const prior = prepareSnapshot9319BackupDeadlineReview();
  assert.equal(blob(prior.candidate),RETAINED_PARENT);
  const anchor = "  var deferredReason = function(proof) {\n    if (deferrable(proof)) return proof.status;";
  const start = prior.candidate.indexOf('function _assessTradeSnapshotWorkerDate_(');
  assert(start >= 0);
  const tail = prior.candidate.slice(start);
  assert.equal(tail.split(anchor).length,2);
  const patched = tail.replace(anchor,anchor + `
    if (proof && Array.isArray(proof.expectedRows) && proof.expectedRows.some(function(row) {
      return snapshotMarketCarryNeedsEvidence(target,row[10],_krxCalendarStatus_(target));
    })) return 'MARKET_CLOSE_UNVERIFIED';`);
  const candidate = prior.candidate.slice(0,start) + snapshotMarketCarryNeedsEvidence.toString() +
    '\n' + patched;
  assert(candidate.includes("!== '!ISOLATED_MATCHED_PREFIX_FIXTURE!'"),'fixture-only binding must remain');
  new vm.Script(candidate,{filename:'snapshot-recovery-prevention.review.gs'});
  return {candidate,manifest:Object.freeze({...prior.manifest,parentGitBlob:RETAINED_PARENT,
    candidateGitBlob:blob(candidate),reviewOnly:true,manualBatchLiveAuthorized:false})};
}

const legacy = new Set([3,4,5,7,8,9]);
const reprice = new Set([6,7,8,9,10]);
const allowedProvenance = new Set(['KRX','KRX_OTP','KRX_OFFICIAL','ISSUER_PUBLISHED_CLOSE']);
const allowCells = (row,keys)=>Object.keys(row).every(k=>keys.includes(k));
function validateProof(change) {
  if (change.calendarState !== 'OPEN') return false;
  const p=change.proof;
  return p?.date===change.date && p?.code===change.code && p?.source===change.after[10] &&
    p?.marketClose===change.after[6] && Number.isFinite(p.marketClose) && p.marketClose > 0 &&
    allowedProvenance.has(p.source) && p.verified===true;
}

// This function never writes. A bound cell export is only reviewed through fixture adapters.
// An unavailable quote is not a successful no-op even if the stored row is identical.
export function planSnapshotRecoveryFixtures({snapshotChanges, priceAdds, fixture}={}) {
  assert.equal(fixture,true,'fixture-only');
  assert(Array.isArray(snapshotChanges) && Array.isArray(priceAdds));
  const seenRows=new Set(), seenDates=new Set(), corrections=[], deferred=[], unchanged=[];
  for (const r of snapshotChanges) {
    assert(iso(r.date) && typeof r.code==='string' && r.code &&
      Number.isSafeInteger(r.row) && r.row >= 2 && !seenRows.has(r.row),'row identity');
    seenRows.add(r.row);
    const key=r.date+'|'+r.code;
    assert(!seenDates.has(key),'duplicate date/security'); seenDates.add(key);
    assert(r.before.length===12 && r.after.length===12 && r.before[0]===r.date && r.after[0]===r.date &&
      String(r.before[1])===r.code && String(r.after[1])===r.code && r.formulas===false,'raw preimage');
    const allowed=r.type==='amount' ? legacy : r.type==='official-reprice' ? reprice : null;
    assert(allowed && r.after.every((v,i)=>allowed.has(i)||equal(v,r.before[i])),'protected field changed');
    assert(r.before.concat(r.after).every(v=>v===null||typeof v==='string'||
      typeof v==='number'&&Number.isFinite(v)),'unverified cell');
    if (snapshotMarketCarryNeedsEvidence(r.date,r.after[10],r.calendarState) ||
        (r.type==='official-reprice' && !validateProof(r))) { deferred.push(key); continue; }
    if (equal(r.before,r.after)) { unchanged.push(key); continue; }
    corrections.push({key, type:r.type, row:r.row,date:r.date,code:r.code,before:r.before.slice(),after:r.after.slice(),
      columns:r.after.map((v,i)=>equal(v,r.before[i])?null:i).filter(i=>i!==null)});
  }
  const prices=[], priceKeys=new Set();
  for (const p of priceAdds) {
    assert(allowCells(p,['date','code','source','close','row','blank','formulas'])&&iso(p.date)&&
      p.code&&p.source==='ISSUER_PUBLISHED_CLOSE'&& Number.isFinite(p.close)&&p.close>0 &&
      Number.isSafeInteger(p.row)&&p.row>=2&&p.blank===true&&p.formulas===false,'unbound price row');
    const key=p.date+'|'+p.code;
    assert(!priceKeys.has(key)&&!prices.some(x=>x.row===p.row),'duplicate price target');
    const paired=corrections.find(x=>x.key===key && x.type==='official-reprice');
    assert(paired&&paired.after[6]===p.close&&paired.after[10]===p.source,'price not paired');
    priceKeys.add(key); prices.push({...p,key});
  }
  const sorted=corrections.sort((a,b)=>a.row-b.row);
  const manifest={snapshots:sorted,prices:prices.sort((a,b)=>a.row-b.row),deferred:deferred.sort(),unchanged:unchanged.sort()};
  return {manifest,fingerprint:hash(manifest),liveAuthorized:false};
}

const reviewResult = (state,submitted=false) => ({state,submitted,liveAuthorized:false});
const readImage=(adapter,m)=>adapter.readImage(m.snapshots.map(p=>p.row),m.prices.map(p=>p.row));
const image=(m,which)=>({snapshots:m.snapshots.map(p=>p[which]),
  prices:m.prices.map(p=>which==='before'?null:[p.date,p.code,p.close,p.source])});

// One atomic fixture batch. Resume is read-only for a pending attempt; an ambiguous
// result is never submitted for a second time. Not an Apps Script/public API entry point.
export async function runSnapshotRecoveryFixtureBatch({plan,adapter,now,deadline,recoveryBudgetMs}={}) {
  assert(adapter?.fixture===true && plan?.liveAuthorized===false && typeof now==='function' &&
    Number.isFinite(deadline)&&Number.isSafeInteger(recoveryBudgetMs)&&recoveryBudgetMs>=0,'fixture-only');
  const m=plan.manifest, expected=plan.fingerprint;
  assert(hash(m)===expected,'plan drift');
  const fence = await adapter.fence();
  assert(fence?.allowed===true&&fence.token,'unproven fence');
  const still = async()=>{ const f=await adapter.fence();
    return f?.allowed===true && f.token===fence.token; };
  const before=image(m,'before'), after=image(m,'after');
  const record=await adapter.readCheckpoint();
  if (record) {
    if (record.plan!==expected||record.epoch!==fence.token||!['PREPARED','VERIFIED'].includes(record.state))
      return reviewResult('CHECKPOINT_CONFLICT');
    if (record.backupDigest!==hash(before)||!record.backupId||
        !equal(await adapter.readBackup(record.backupId),before)) return reviewResult('HOLD_BACKUP_UNVERIFIED');
    const first=await readImage(adapter,m), second=await readImage(adapter,m);
    if (!await still()||!equal(first,second)) return reviewResult('HOLD_UNSTABLE');
    if (!equal(first,after)) return reviewResult(equal(first,before)?'HOLD_PREIMAGE':'HOLD_MIXED');
    if (record.state==='VERIFIED') return reviewResult('ALREADY_VERIFIED');
    if (!await still()) return reviewResult('HOLD_UNSTABLE');
    await adapter.saveCheckpoint({...record,state:'VERIFIED'});
    const verified=await adapter.readCheckpoint();
    if (!await still()) return reviewResult('HOLD_UNSTABLE');
    return reviewResult(equal(verified,{...record,state:'VERIFIED'})?'VERIFIED_AFTER_RESUME':'HOLD_UNACKED');
  }
  if (!m.snapshots.length&&!m.prices.length) return reviewResult(m.deferred.length?'DEFERRED_NO_WRITE':'NO_CHANGE');
  if (deadline-now()<recoveryBudgetMs) return reviewResult('RETRY_BEFORE_BACKUP');
  if (!equal(await readImage(adapter,m),before)||!await still()) return reviewResult('PREIMAGE_CHANGED');
  const backup=await adapter.backup(expected,before);
  if (!backup?.id||!backup.immutable||backup.digest!==hash(before)||!await still()||
      !equal(await adapter.readBackup(backup.id),before)) return reviewResult('BACKUP_UNVERIFIED');
  if (deadline-now()<recoveryBudgetMs) return reviewResult('RETRY_AFTER_BACKUP');
  if (!equal(await readImage(adapter,m),before)||!await still()) return reviewResult('PREIMAGE_CHANGED');
  const pending={plan:expected,state:'PREPARED',epoch:fence.token,backupId:backup.id,backupDigest:backup.digest};
  if (!await adapter.prepareOnce(pending)) return reviewResult('HOLD_EXISTING_ATTEMPT');
  if (!equal(await adapter.readCheckpoint(),pending)||!await still()||deadline-now()<recoveryBudgetMs)
    return reviewResult('HOLD_BEFORE_SUBMIT');
  try { await adapter.submitAtomic(m); } catch { /* Always reread the result, never retry the write. */ }
  const first=await readImage(adapter,m), second=await readImage(adapter,m);
  if (!await still()||!equal(first,second)||!equal(first,after)) return reviewResult('HOLD_AFTER_SUBMIT',true);
  if (!await still()) return reviewResult('HOLD_UNSTABLE',true);
  await adapter.saveCheckpoint({...pending,state:'VERIFIED'});
  return reviewResult(equal(await adapter.readCheckpoint(),{...pending,state:'VERIFIED'})&&await still()?'VERIFIED':'HOLD_UNACKED',true);
}
