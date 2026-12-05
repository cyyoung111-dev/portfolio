// Offline candidate for #734; no network, SQL, SpreadsheetApp, or writes.
// A future worker must supply one confirmed immutable read of the full date range
// and both runs of the existing holdings/valuation calculator over that read.
import {createHash} from 'node:crypto';
import {inspectTradeV2Proposal, tradeV2RowHash} from './trade-ledger-v2-oracle.mjs';

const day = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && Number.isFinite(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10) === s;
const sha = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const codeOk = s => typeof s==='string' && ( /^\d{6}$/.test(s)
  || (s.length<=30 && /[A-Z]/.test(s) && /^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(s)) );
const supportedTrade = r => typeof r.name==='string' && !!r.name.trim()
  && ['buy','sell','split','reverse_split'].includes(r.tradeType);
export function snapshotStoredBatchDigest(days) {
  return createHash('sha256').update(JSON.stringify(days.map(d=>[
    d.date,d.stored.map(r=>r.slice(0,11))]))).digest('hex');
}
const safe = Object.freeze({originalDataWritten:false, queueWasChanged:false, deploymentAuthorized:false});
const fallback = (reason, retryFrom, existingPendingFrom) =>
  ({mode:'EXISTING_REBUILD_REQUIRED',reason,retryFrom,existingPendingFrom,...safe});
const earliest = (...v) => v.filter(Boolean).sort()[0] || '';
const sortedUnique = a => [...new Set(a)].sort();

export function planTradeSnapshotCodeScope({
  before, after, intents, expectedRevision, catalogCodes,
  latestClosedSnapshotDate, pendingFrom='', batch
}) {
  // Preserve the existing scheduling input even when it predates this edit.
  if ((pendingFrom && !day(pendingFrom)) || !day(latestClosedSnapshotDate))
    return fallback('SNAPSHOT_BOUNDARY_UNVERIFIED', pendingFrom, pendingFrom);
  if (!Array.isArray(before) || !Array.isArray(after)
      || [...before,...after].some(r=>!day(r?.date)))
    return fallback('TRADE_DATES_UNVERIFIED',pendingFrom,pendingFrom);
  let proof;
  try { proof=inspectTradeV2Proposal({before,after,intents,expectedRevision}); }
  catch { return fallback('TRADE_VALUES_UNVERIFIED',pendingFrom,pendingFrom); }
  if (!proof.ok) return fallback(proof.errorCode,pendingFrom,pendingFrom);
  if (!Array.isArray(catalogCodes) || catalogCodes.some(c=>!codeOk(c))
      || new Set(catalogCodes).size!==catalogCodes.length)
    return fallback('CODE_CATALOG_UNVERIFIED',pendingFrom,pendingFrom);
  const codes=new Set(catalogCodes);
  // No name-based guesses. An old code still held in archived input must be
  // present in the verified catalog or the existing path is safer.
  if ([...before,...after].some(r=>!codes.has(r.code)))
    return fallback('TRADE_CODE_UNMAPPED',pendingFrom,pendingFrom);

  if ([...before,...after].some(r=>!supportedTrade(r)))
    return fallback('TRADE_KIND_OR_NAME_UNVERIFIED',pendingFrom,pendingFrom);

  const seqByCodeDate = rows => {
    const m=new Map();
    for (const r of rows) {
      const key=r.date+'|'+r.code, seq=m.get(key)||[];
      seq.push(tradeV2RowHash(r));m.set(key,seq);
    }
    return m;
  };
  const a=seqByCodeDate(before), b=seqByCodeDate(after), impacts=new Map();
  // Track changed ID content as well as sequence; moving dates touches both old
  // and new groups, moving codes touches both code groups, and duplicates keep
  // their input sequence. Moving groups relative to other codes is immaterial.
  for (const key of new Set([...a.keys(),...b.keys()])) {
    if (JSON.stringify(a.get(key)||[])===JSON.stringify(b.get(key)||[])) continue;
    const [date,code]=key.split('|');
    impacts.set(code,earliest(impacts.get(code),date));
  }
  // Exact 9.319 and 9.320 holdings calculators sort by trade date first.
  // The physical sequence is meaningful only within that date and code.
  const impactByCode=[...impacts].sort(([x],[y])=>x.localeCompare(y))
    .map(([code,from])=>({code,from}));
  const impactFrom=[...impacts.values()].sort()[0]||'';
  const retryFrom=earliest(pendingFrom,impactFrom);
  const fail = reason => fallback(reason,retryFrom,pendingFrom);
  const info = {impactByCode,impactFrom,retryFrom,existingPendingFrom:pendingFrom,...safe};
  if (!impactFrom || latestClosedSnapshotDate<impactFrom)
    return {mode:'NO_HISTORICAL_TRADE_IMPACT',...info,affected:[]};

  if (!batch || batch.from!==impactFrom || batch.to!==latestClosedSnapshotDate
      || batch.coverage!=='CONFIRMED_SNAPSHOT_DATES'
      || batch.ledgerBefore!==expectedRevision || batch.ledgerAfter!==proof.newRevision
      || !sha(batch.sourceDigestBefore) || batch.sourceDigestBefore!==batch.sourceDigestAfter
      || !sha(batch.storedDigestBefore) || batch.storedDigestBefore!==batch.storedDigestAfter
      || !Array.isArray(batch.confirmedDates) || !batch.confirmedDates.length
      || !Array.isArray(batch.days) || batch.days.length!==batch.confirmedDates.length)
    return fail('BATCH_EVIDENCE_UNVERIFIED');
  const dates=batch.confirmedDates;
  if (dates.some(d=>!day(d)||d<batch.from||d>batch.to)
      || dates.join('|')!==sortedUnique(dates).join('|') || dates.at(-1)!==batch.to)
    return fail('BATCH_DATE_COVERAGE_UNVERIFIED');

  function indexRows(rows, date) {
    if (!Array.isArray(rows)) return null;
    const map=new Map();
    for (const r of rows) {
      if (!Array.isArray(r) || r.length<11 || r[0]!==date || !codes.has(r[1])
          || typeof r[2]!=='string' || !r[2].trim()
          || r.slice(3,10).some(x=>typeof x!=='number'||!Number.isFinite(x))
          || r[3]<=0 || typeof r[10]!=='string' || !r[10].trim() || map.has(r[1]))
        return null;
      // KST date, canonical code, name, quantity, cost, price, value, P/L and
      // provenance. The non-valuation bookkeeping timestamp (column L) is not compared.
      map.set(r[1],{signature:JSON.stringify(r.slice(0,11)),source:r[10]});
    }
    return map;
  }

  const acceptedSource=/^(KRX|KRX_OTP|KRX_CONFIRMED_CLOSE|NH_REGULAR_CLOSE|YAHOO_REGULAR_CLOSE|FUND_NAV)$/;
  const affected=[];
  let unchangedRows=0;
  for (const [i,d] of batch.days.entries()) {
    if (d?.date!==dates[i] || d?.sourceState!=='CONFIRMED'
        || !Array.isArray(d.sourceErrors) || d.sourceErrors.length
        || !Array.isArray(d.conflicts) || d.conflicts.length
        || d.beforeHoldingsComplete!==true || d.afterHoldingsComplete!==true)
      return fail('DAY_SOURCE_OR_HOLDINGS_UNVERIFIED');
    const old=indexRows(d.expectedBefore,d.date), next=indexRows(d.expectedAfter,d.date),
      saved=indexRows(d.stored,d.date);
    if (!old || !next || !saved) return fail('SNAPSHOT_KEYS_OR_ROWS_UNVERIFIED');
    // Three-way compare: only accept a stored row matching either the old
    // expected result or the already-applied new result. Do not swallow
    // unrelated historic mismatches or manufacture a blind overwrite.
    for (const code of sortedUnique([...old.keys(),...next.keys(),...saved.keys()])) {
      const x=old.get(code), y=next.get(code), z=saved.get(code);
      const oldSig=x?.signature, newSig=y?.signature, savedSig=z?.signature;
      if (oldSig===newSig) {
        if (savedSig!==newSig) return fail('UNRELATED_STORED_DIFFERENCE');
        unchangedRows++;continue;
      }
      if (!impacts.has(code) || d.date<impacts.get(code))
        return fail('OUT_OF_SCOPE_CALCULATION_DIFFERENCE');
      if (savedSig===newSig) {unchangedRows++;continue;}
      if (savedSig!==oldSig) return fail('STORED_PREIMAGE_MISMATCH');
      if ([x,y,z].some(r=>r&&!acceptedSource.test(r.source)))
        return fail('PROTECTED_OR_TEMPORARY_ROW');
      affected.push({date:d.date,code,action:!y?'REMOVE':!z?'ADD':'UPDATE'});
    }
  }
  if (snapshotStoredBatchDigest(batch.days)!==batch.storedDigestBefore)
    return fail('STORED_BATCH_DIGEST_MISMATCH');
  return {mode:'SCOPED_REVIEW_ONLY',...info,affected,unchangedRows,
    // Keys only, not values; no ability to write. Completion of pre-existing
    // backlog must be proven independently even when this new delta is empty.
    existingQueueResolved:false};
}
