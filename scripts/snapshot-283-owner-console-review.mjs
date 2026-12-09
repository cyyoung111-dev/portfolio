import {createHash} from 'node:crypto';
import {Script} from 'node:vm';

// A real editor entrypoint layout using the v376 private gate. The literal
// fixture identity and no-public-route rule keep it out of production.
const pin='bb3034c4689379bb8c035fe8287e8de76fe6a829';
const addon=String.raw`
function snapshot283PauseForRepair() { return _snapshot283OwnerConsole_('BEGIN'); }
function snapshot283VerifyPaused() { return _snapshot283OwnerConsole_('VERIFY'); }
function snapshot283ResumeAfterRepair() { return _snapshot283OwnerConsole_('RESUME'); }

// An owner-only Drive ACL does not control other sessions or grants owned by
// that same account. This synthetic schema checks evidence shape only; it
// cannot authenticate Google provider evidence or authorize a live window.
function _snapshot283FixtureAccessProof_(rows, workbookId, source, expiresAt, now, phase) {
  var required={
    SHEET_ACL:'NON_OPERATOR_EDITORS_EXCLUDED',
    SAME_OWNER_OAUTH:'DIRECT_WRITES_EXCLUDED',
    OTHER_SCRIPT_PROJECTS:'DIRECT_WRITES_EXCLUDED',
    PROJECT_AUTOMATIONS:'BOUND_TO_GATE',
    MANUAL_OWNER_SESSIONS:'DIRECT_WRITES_EXCLUDED'
  };
  if(!Array.isArray(rows)||rows.length!==Object.keys(required).length)return false;
  var seen={},refs={},capture=null;
  return rows.every(function(r) {
    if(!r||!Object.prototype.hasOwnProperty.call(required,r.kind)||seen[r.kind]||
       r.status!==required[r.kind]||r.workbookId!==workbookId||r.sourceDigest!==source||
       !Number.isSafeInteger(r.observedAt)||r.observedAt>now||
       (phase==='BEGIN'&&now-r.observedAt>300000)||
       !Number.isSafeInteger(r.validThrough)||r.validThrough<expiresAt||
       typeof r.receipt!=='string'||!/^fixture:[a-z0-9-]{8,60}$/.test(r.receipt)||refs[r.receipt])return false;
    if(capture===null)capture=r.observedAt;
    if(capture!==r.observedAt)return false;
    seen[r.kind]=true;refs[r.receipt]=true;return true;
  });
}

function _snapshot283OwnerConsole_(phase) {
  var fixture=SpreadsheetApp.getActiveSpreadsheet();
  if (!fixture || fixture.getId()!=='!SNAPSHOT_283_EDITOR_FIXTURE!') throw Error('FIXTURE_TARGET_REQUIRED');
  var active=Session.getActiveUser().getEmail();
  var effective=Session.getEffectiveUser().getEmail();
  if (active!=='snapshot-operator@example.invalid'||effective!==active) throw Error('OPERATOR_UNVERIFIED');
  var lock=LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw Error('MAINTENANCE_BUSY');
  try {
    var p=PropertiesService.getScriptProperties();
    var config=JSON.parse(p.getProperty('snapshot283_fixture_console_config')||'null');
    var hash=/^[0-9a-f]{64}$/;
    if (!config || !hash.test(config.scopeDigest)||!hash.test(config.sourceDigest)||!hash.test(config.backupDigest)||
        config.targetRows!==283||config.backupVerified!==true||
        !Number.isSafeInteger(config.expiresAt)||config.expiresAt<=Date.now()) throw Error('WINDOW_UNVERIFIED');
    if(!_snapshot283FixtureAccessProof_(config.accessProof,fixture.getId(),config.sourceDigest,
        config.expiresAt,Date.now(),phase))throw Error('WRITE_ACCESS_UNVERIFIED');
    var bound=p.getProperty('snapshot283_fixture_console_bound');
    var gate=_issue507GateRead_(p);
    if (gate.expiredUnconfirmedCount!==undefined&&gate.expiredUnconfirmedCount!==0)
      throw Error('WRITER_END_UNVERIFIED');
    if(phase==='BEGIN') {
      if (config.expiresAt-Date.now()<490000||gate.mode!=='OPEN'||bound||
          p.getProperty('snapshot283_fixture_repair_journal')) throw Error('BEGIN_UNVERIFIED');
      // Durable intent before changing the admission state; an uncertain
      // result remains fail-closed and cannot be repeated or force-resumed.
      var claim=JSON.stringify(config);
      p.setProperty('snapshot283_fixture_console_bound',claim);
      if(p.getProperty('snapshot283_fixture_console_bound')!==claim) throw Error('BIND_READBACK');
      var stop=issue507BeginWriterDrain_();
      if(stop.mode!=='DRAINING'||_issue507GateRead_(p).mode!=='DRAINING') throw Error('PAUSE_UNVERIFIED');
      return {phase:'DRAINING',writeAuthorized:false};
    }
    if(!bound||bound!==JSON.stringify(config)||gate.mode!=='DRAINING')throw Error('GATE_NOT_BOUND');
    var proof=issue507WriterDrainStatus_();
    if(proof.activeCount!==0||proof.proof!=='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS')
      throw Error('DRAIN_UNVERIFIED');
    if(phase==='VERIFY')return {phase:'DRAIN_VERIFIED',writeAuthorized:false};
    if(phase!=='RESUME')throw Error('PHASE_UNVERIFIED');
    var j=JSON.parse(p.getProperty('snapshot283_fixture_repair_journal')||'null');
    if(!j||j.scopeDigest!==config.scopeDigest||j.sourceDigest!==config.sourceDigest||
      j.backupDigest!==config.backupDigest||!['VERIFIED','ROLLED_BACK','ABORTED_NO_WRITE'].includes(j.phase)||
      j.revisionConfirmed!==true||j.consumeOnceStillOpen!==false||j.exactReadbackCount!==2)
      throw Error('REPAIR_RESULT_UNVERIFIED');
    if(issue507ResumeWriters_().mode!=='OPEN'||_issue507GateRead_(p).mode!=='OPEN')throw Error('RESUME_UNVERIFIED');
    return {phase:'OPEN',writeAuthorized:false};
  } finally { lock.releaseLock(); }
}
`;
export function composeSnapshot283OwnerConsoleReview(base) {
 const sha=createHash('sha1').update('blob '+Buffer.byteLength(base)+'\0').update(base).digest('hex');
 if(sha!==pin)throw Error('OPERATING_SOURCE_MISMATCH');
 if(base.includes('snapshot283PauseForRepair'))throw Error('OPERATOR_ENTRY_ALREADY_PRESENT');
 const source=base+'\n'+addon;
 new Script(source);
 return {source,liveAuthorized:false,stage:'FIXTURE_ONLY',operationCanEditFinance:false};
}
