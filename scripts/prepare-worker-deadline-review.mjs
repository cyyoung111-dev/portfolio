import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const gitBlob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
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
export function composeDeadlineReview(s) {
 assert.equal(gitBlob(s),'bb3034c4689379bb8c035fe8287e8de76fe6a829');
 const edit=(name,fn)=>{const start=s.indexOf('function '+name+'('),end=s.indexOf('\n}',start)+2;
   assert(start>=0&&end>start);s=s.slice(0,start)+fn(s.slice(start,end))+s.slice(end);};
 const swap=(s,old,replacement)=>{assert.equal(s.split(old).length,2,old);return s.replace(old,()=>replacement);};
 edit('_markTradeSnapshotWorkerResult_',s=>swap(s,
   "phase:result.status === 'RUNNING' ? (result.phase || 'ENTRY') : '',",
   "phase:result.status === 'RUNNING' ? (result.phase || 'ENTRY') : (result.status === 'PENDING' && result.runStartedAt ? (result.phase || '') : ''),"));
 edit('_assessTradeSnapshotWorkerDate_',s=>{
   s=swap(s,'(ss, target, markPhase) {','(ss, target, markPhase, deadline, exactOnly) {');
   s=swap(s,"  phase('DATE_PRECHECK');",`  // Same 60s admission reserve and prior reviewed 140s write/backup reserve.
  // Budget exhaustion is not a source problem and cannot move a cursor.
  var canSpend = function(ms) { return !Number.isFinite(deadline) || deadline-Date.now()>=ms; };
  var yieldBefore = function() { return {state:'RETRY_LATER',reason:'WORKER_BUDGET'}; };
  if (!canSpend(60000)) return yieldBefore();
  phase('DATE_PRECHECK');`);
   s=swap(s,"  var deferredReason = function(proof) {",`  var deferredReason = function(proof) {
    if (proof && Array.isArray(proof.expectedRows) && proof.expectedRows.some(function(row) {
      var label = row && row[10];
      // Avoid a calendar call for unrelated NAV/foreign/current-day prices.
      return snapshotMarketCarryNeedsEvidence(target,label,'UNKNOWN') &&
        snapshotMarketCarryNeedsEvidence(target,label,_krxCalendarStatus_(target));
    })) return 'MARKET_CLOSE_UNVERIFIED';`);
   s=swap(s,"  phase('DATE_PRECHECK_COMPLETE');","  phase('DATE_PRECHECK_COMPLETE');\n  if (!canSpend(60000)) return yieldBefore();");
   s=swap(s,"  if (beforeEmpty) return {state:'VALID'};",`  if (beforeEmpty) return {state:'VALID'};
  // v376's VALID is rounded and doesn't cover every financial field.
  // Skip the second full scan only for a strict, non-fund, date/code match.
  // Fund lifecycle, malformed identities and every mismatch use the old route.
  if (Number.isFinite(deadline) && before.status === 'VALID' &&
      Array.isArray(before.duplicateKeys) && !before.duplicateKeys.length &&
      Array.isArray(before.sourceDataErrors) && !before.sourceDataErrors.length &&
      Array.isArray(before.conflictKeys) && !before.conflictKeys.length) {
    var strictRows = function(rows, count) {
      if (!Array.isArray(rows) || !rows.length || rows.length !== count) return null;
      var map = Object.create(null);
      for (var i=0;i<rows.length;i++) {
        var row=rows[i];
        if (!Array.isArray(row) || row.length < 11 || _normalizeDate(row[0]) !== target) return null;
        var code=_cleanCode(row[1]);
        if (!code || _isFundCode(code) || Object.prototype.hasOwnProperty.call(map,code)) return null;
        if (row.slice(3,10).some(function(n) { return typeof n !== 'number' || !isFinite(n); })) return null;
        map[code]=JSON.stringify(row.slice(1,11));
      }
      return map;
    };
    var exactExpected = strictRows(before.expectedRows,before.expectedRowCount);
    var exactStored = strictRows(before.storedRows,before.storedRowCount);
    if (exactExpected && exactStored && before.expectedRowCount === before.storedRowCount &&
        Object.keys(exactExpected).every(function(code) { return exactStored[code] === exactExpected[code]; })) {
      phase('DATE_EXACT_MATCH');
      return {state:'VALID'};
    }
  }`);
   s=swap(s,"  phase('DATE_REBUILD');","  if (exactOnly) return {state:'PREFIX_STOP'};\n  if (!canSpend(140000)) return yieldBefore();\n  phase('DATE_REBUILD');");
   s=swap(s,"  phase('DATE_REBUILD_COMPLETE');","  phase('DATE_REBUILD_COMPLETE');\n  if (!canSpend(60000)) return yieldBefore();");
   return s;
 });
 edit('_collectTradeSnapshotWorkerDates_',s=>{
   s=swap(s,'(ss, from, to, deadline) {','(ss, from, to, deadline, reviewedLimit) {');
   s=swap(s,'var identity = JSON.stringify([from,to,day,revision,shape]);',`var candidateLimit = reviewedLimit === 91 ? 91 : 3;
  var identity = JSON.stringify(reviewedLimit === 91 ? [from,to,day,revision,shape,91] : [from,to,day,revision,shape]);`);
   s=swap(s,`      // Worker consumes two dates. A third proves pending work remains;
      // later source dates cannot change this ordered prefix. Keep state
      // bounded even for decades of history, then rescan from the new cursor.
      if (list.length > 3) list.length = 3;`, `      // Keep one sentinel beyond the execution cap. Later dates cannot
      // change this ordered prefix and persisted scan state remains bounded.
      if (list.length > candidateLimit) list.length = candidateLimit;`);
   return swap(s,'candidates.length === 3 && cursor >= candidates[2]', 'candidates.length === candidateLimit && cursor >= candidates[candidateLimit - 1]');
 });
 edit('runPendingTradeSnapshotRebuild',s=>{
   // Retain non-live review sentinel. Remove only during a separately reviewed
   // operating integration; this composer cannot write production by itself.
   s=swap(s,'function runPendingTradeSnapshotRebuild() {',`function runPendingTradeSnapshotRebuild() {
    // Check before the production writer gate can open a lease or write a property.
    var fixtureSheet = typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.getActiveSpreadsheet();
    if (!fixtureSheet || fixtureSheet.getId() !== '!WORKER_DEADLINE_FIXTURE!') return {status:'REVIEW_ONLY',processed:0};`);
   s=swap(s,"    markPhase('ENTRY');\n    var ss = getss();",`    var ss = getss();
    if (!ss || ss.getId() !== '!WORKER_DEADLINE_FIXTURE!') return {status:'REVIEW_ONLY',processed:0};
    markPhase('ENTRY');`);
   s=swap(s,"    var markPhase = function(phase, date) {","    var lastPhase = '';\n    var markPhase = function(phase, date) {\n      lastPhase = phase;");
   s=swap(s,"_assessTradeSnapshotWorkerDate_(ss,next,markPhase);",`_assessTradeSnapshotWorkerDate_(ss,next,markPhase,deadline);
      if (retry.state === 'RETRY_LATER') return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:0,
        phase:lastPhase,runStartedAt:runStartedAt,blockedDate:next});`);
   s=swap(s,'_collectTradeSnapshotWorkerDates_(ss,pending.from,last,startedMs + 120000);',
     '_collectTradeSnapshotWorkerDates_(ss,pending.from,last,startedMs + 120000,91);');
   s=swap(s,'var ordered = Object.keys(dates).sort(), batch = ordered.slice(0,2);',
     'var ordered = Object.keys(dates).sort(), batch = ordered.slice(0,90);');
   return swap(s,"_assessTradeSnapshotWorkerDate_(ss,target,markPhase);",`_assessTradeSnapshotWorkerDate_(ss,target,markPhase,deadline,i>=2);
      // Beyond the two original slots, advance only a proven no-write prefix.
      if (i>=2 && (attempt.state==='PREFIX_STOP'||attempt.state==='DEFERRED'))
        return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,
          phase:lastPhase,runStartedAt:runStartedAt,blockedDate:target,deferred:deferredCount});
      if (attempt.state === 'RETRY_LATER') return _markTradeSnapshotWorkerResult_({status:'PENDING',processed:processed,
        phase:lastPhase,runStartedAt:runStartedAt,blockedDate:target,deferred:deferredCount});`);
 });
 s+='\n'+snapshotMarketCarryNeedsEvidence.toString()+'\n';
 new vm.Script(s);
 return s;
}
