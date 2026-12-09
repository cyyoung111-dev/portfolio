import {createHash} from 'node:crypto';
import {Script} from 'node:vm';

const basePin='34534ecdb9a0a2568211cafb178ab98ef0280fe8e8cf103495c1c0d3b7d59ebe';
const hex=/^[0-9a-f]{64}$/;
const nativeId=/^[a-zA-Z0-9_-]{15,180}$/;
const ownerControl=String.raw`
function portfolioSnapshot283Pause() {return _portfolioSnapshot283Control_('PAUSE');}
function portfolioSnapshot283VerifyPaused() {return _portfolioSnapshot283Control_('VERIFY');}
function portfolioSnapshot283Resume() {return _portfolioSnapshot283Control_('RESUME');}

function _portfolioSnapshot283Control_(phase) {
  var cfg=__TARGET_BINDING__;
  var hash=/^[0-9a-f]{64}$/;
  var email=String(Session.getActiveUser().getEmail()||'').trim().toLowerCase();
  var effective=String(Session.getEffectiveUser().getEmail()||'').trim().toLowerCase();
  function digest(t) {
    return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,t,Utilities.Charset.UTF_8)
      .map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');
  }
  if(!email||email!==effective||digest(email)!==cfg.ownerDigest)throw Error('OWNER_NOT_VERIFIED');
  var wb=SpreadsheetApp.getActiveSpreadsheet();
  if(ScriptApp.getScriptId()!==cfg.projectId||!wb||wb.getId()!==cfg.workbookId)
    throw Error('BOUND_PROJECT_MISMATCH');
  return _issue507GateAtomic_(function(p){
    var t=Date.now(),key='portfolio_snapshot283_control_state_v1';
    var claimRaw=String(p.getProperty('portfolio_snapshot283_control_claim_v1')||'');
    var claim=JSON.parse(claimRaw||'null');
    var saved=JSON.parse(p.getProperty(key)||'null');
    var s=_issue507GateRead_(p);
    function set(phaseName,barrierAt,terminalDigest) {
      var next={claimDigest:cfg.claimDigest,phase:phaseName,barrierAt:barrierAt,terminalDigest:terminalDigest||null};
      var raw=JSON.stringify(next);
      p.setProperty(key,raw);
      if(p.getProperty(key)!==raw)throw Error('CONTROL_CHECKPOINT_UNVERIFIED');
    }
    if(!claim||digest(claimRaw)!==cfg.claimDigest||claim.scopeDigest!==cfg.scopeDigest||
      claim.projectId!==cfg.projectId||claim.workbookId!==cfg.workbookId||claim.rows!==283||
      !hash.test(claim.cardReleaseReceipt)||!hash.test(claim.writerExclusionReceipt)||
      !hash.test(claim.backupReceipt)||!hash.test(claim.runbookReceipt)||
      !Number.isSafeInteger(claim.expiresAt)||claim.expiresAt<=t||
      !Number.isSafeInteger(claim.verifiedAt)||claim.verifiedAt>t||
      claim.expiresAt-claim.verifiedAt>1200000)throw Error('MAINTENANCE_CLAIM_UNVERIFIED');
    if(phase==='PAUSE'){
      if(saved||s.mode!=='OPEN'||t-claim.verifiedAt>90000||claim.expiresAt-t<600000||
        p.getProperty('portfolio_snapshot283_write_terminal_v1'))throw Error('PAUSE_PRECONDITION');
      var rollout=String(p.getProperty('issue507_writer_gate_rollout_v1')||'');
      if(digest(rollout)!==claim.rolloutDigest)throw Error('ROLLOUT_CLAIM_MISMATCH');
      _issue507GateRollout_(p);
      set('BEGIN_PENDING',null,null);
      var next=issue507BeginWriterDrain_(), readback=_issue507GateRead_(p);
      if(next.mode!=='DRAINING'||readback.mode!=='DRAINING'||readback.barrierAt<t)
        throw Error('PAUSE_NOT_VERIFIED');
      set('DRAINING',readback.barrierAt,null);
      return {phase:'DRAINING',activeCount:next.activeCount,financialWrites:0};
    }
    if(!saved||saved.phase!=='DRAINING'||saved.claimDigest!==cfg.claimDigest||
       saved.barrierAt!==s.barrierAt||s.mode!=='DRAINING')throw Error('PAUSE_NOT_BOUND');
    var proof=issue507WriterDrainStatus_();
    if(proof.proof!=='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'||proof.activeCount!==0||
      proof.barrierAt!==saved.barrierAt)throw Error('DRAIN_NOT_VERIFIED');
    if(phase==='VERIFY')return {phase:'DRAIN_VERIFIED',barrierAt:saved.barrierAt,financialWrites:0};
    if(phase!=='RESUME')throw Error('PHASE_UNVERIFIED');
    var journalRaw=String(p.getProperty('portfolio_snapshot283_write_terminal_v1')||'');
    // The expected terminal receipt digest is supplied separately from the
    // journal. It is NOT created or inferred by the pause command.
    var terminal=JSON.parse(journalRaw||'null');
    var resume=JSON.parse(p.getProperty('portfolio_snapshot283_resume_receipt_v1')||'null');
    if(!terminal||terminal.claimDigest!==cfg.claimDigest||terminal.barrierAt!==saved.barrierAt||
      terminal.scopeDigest!==cfg.scopeDigest||terminal.exactReadbacks!==2||
      !hash.test(terminal.resultDigest)||!hash.test(terminal.uiPauseReceipt)||
      terminal.unsettledWrite!==false||terminal.permissionTokenPresent!==false||
      !['VERIFIED','ROLLED_BACK','ABORTED_NO_WRITE'].includes(terminal.status)||
      !resume||resume.claimDigest!==cfg.claimDigest||resume.terminalDigest!==digest(journalRaw)||
      !Number.isSafeInteger(resume.observedAt)||resume.observedAt>t||t-resume.observedAt>90000||
      resume.externalExclusionReceipt!==claim.writerExclusionReceipt)throw Error('TERMINAL_RECEIPT_UNVERIFIED');
    set('OPEN_PENDING',saved.barrierAt,resume.terminalDigest);
    var open=issue507ResumeWriters_();
    if(open.mode!=='OPEN'||_issue507GateRead_(p).mode!=='OPEN')throw Error('RESUME_NOT_VERIFIED');
    set('OPEN',saved.barrierAt,resume.terminalDigest);
    return {phase:'OPEN',financialWrites:0};
  });
}
`;

// Composition is offline; none of these functions are in the web deployment
// and no HTTP, trigger install, or finance-write endpoint is created.
export function composeSnapshot283OwnerControl(source,binding) {
  if(typeof source!=='string'||createHash('sha256').update(source).digest('hex')!==basePin)
    throw Error('OPERATING_SOURCE_MISMATCH');
  const {projectId,workbookId,ownerDigest,scopeDigest,claimDigest}=binding??{};
  if(!nativeId.test(projectId??'')||!nativeId.test(workbookId??'')||![ownerDigest,scopeDigest,claimDigest].every(x=>typeof x==='string'&&hex.test(x)))
    throw Error('OWNER_SCOPE_UNVERIFIED');
  // The string is generated under an independently bound owner review.
  // Existing files and the manifest are not changed by this composer.
  const addition=ownerControl.replace('__TARGET_BINDING__',JSON.stringify({projectId,workbookId,ownerDigest,scopeDigest,claimDigest}));
  new Script(source+'\n'+addition);
  return {file:{name:'PortfolioSnapshot283OwnerControl',type:'SERVER_JS',source:addition},
    financialWrites:0,webRouteCreated:false,liveInstalled:false};
}
