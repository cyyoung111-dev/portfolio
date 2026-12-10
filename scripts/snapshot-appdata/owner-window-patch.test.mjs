import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {patchOwnerWindowSource,isReviewedOwnerWindowSource} from './owner-window-patch.mjs';
import {ownerCodePairReceipt,assertOwnerCodePairReceipt} from './dormant-owner-port.mjs';
// Exact control excerpt supplied by the owner; identities and data are synthetic.
const original="function snapshotOpsReadiness() { return _snapshotOpsLegacyControl_(\"READ\"); }\nfunction snapshotOpsPauseLegacy() { return _snapshotOpsLegacyControl_(\"PAUSE\"); }\nfunction snapshotOpsRecoverLegacy() { return _snapshotOpsLegacyControl_(\"RECOVER\"); }\nfunction _snapshotOpsLegacyControl_(action) {\n  var project = \"fixture-project-owner-window\";\n  var legacy = \"fixture-legacy-workbook\";\n  if (ScriptApp.getScriptId() !== project) throw Error(\"SNAPSHOT_OPS_WRONG_PROJECT\");\n  return _issue507GateAtomic_(function(p) {\n    var gate = _issue507GateRead_(p), raw = p.getProperty(\"portfolio_active_snapshot_v1\");\n    var windowRaw = p.getProperty(\"portfolio_snapshot_ops_window_v1\");\n    var reply = function(status) {\n      var info = {status:status,mode:gate.mode,activeWriters:Object.keys(gate.active).length,\n        storage:raw===null?\"LEGACY_UNCONFIGURED\":JSON.parse(raw).mode};\n      console.log(JSON.stringify(info)); return info;\n    };\n    if (action===\"READ\") return reply(windowRaw!==null?\"WINDOW_PRESENT\":\"UNARMED\");\n    if (!windowRaw) return reply(\"UNARMED_NO_CHANGE\");\n    var w = JSON.parse(windowRaw), now=Date.now();\n    var hex = function(x){return typeof x===\"string\" && /^[a-f0-9]{64}$/.test(x);};\n    if (!w || typeof w.window!==\"string\" || !/^[a-zA-Z0-9_-]{18,120}$/.test(w.window) ||\n        w.project!==project || w.sourceFile!==legacy || !hex(w.preimage) || !hex(w.recoveryReceipt) ||\n        !Number.isSafeInteger(w.startedAt) || w.startedAt>now || !Number.isSafeInteger(w.expiresAt) ||\n        w.expiresAt<=w.startedAt || w.expiresAt-w.startedAt>1800000 ||\n        (raw!==null && (JSON.parse(raw).mode!==\"LEGACY\" || JSON.parse(raw).ledgerId!==legacy)) ||\n        p.getProperty(\"portfolio_snapshot_promotion_intent_v1\") ||\n        p.getProperty(\"portfolio_snapshot_promotion_approval_v1\") ||\n        p.getProperty(\"issue507_f00001_approval_v1\") ||\n        p.getProperty(\"issue507_f00001_external_writers_excluded_v1\") ||\n        Number(gate.expiredUnconfirmedCount||0)!==0)\n      throw Error(\"SNAPSHOT_OPS_WINDOW_OR_STORAGE_UNVERIFIED\");\n    var key=\"portfolio_snapshot_ops_checkpoint_v1\";\n    var op=JSON.parse(p.getProperty(key)||\"null\");\n    var settled = function(phase) {\n      var record=JSON.stringify({window:w.window,phase:phase,recordedAt:Date.now(),barrierAt:gate.barrierAt});\n      p.setProperty(key,record);\n      if(p.getProperty(key)!==record)throw Error(\"SNAPSHOT_OPS_CHECKPOINT_UNVERIFIED\");\n    };\n    if(action===\"PAUSE\"){\n      if(now>w.expiresAt-480000 || gate.mode!==\"OPEN\" || (op&&op.phase!==\"LEGACY_REOPENED\") ||\n          w.noticeReady!==true || w.filesLocked!==true || !hex(w.lockReceipt) || !hex(w.backupReceipt))\n        throw Error(\"SNAPSHOT_OPS_PAUSE_NOT_READY\");\n      var rollout=_issue507GateRollout_(p);\n      if(rollout.verifiedAt<w.startedAt || now-rollout.verifiedAt>120000)\n        throw Error(\"SNAPSHOT_OPS_ROLLOUT_NOT_FRESH\");\n      settled(\"PAUSE_PENDING\");\n      issue507BeginWriterDrain_();\n      gate=_issue507GateRead_(p);\n      if(gate.mode!==\"DRAINING\")throw Error(\"SNAPSHOT_OPS_PAUSE_UNVERIFIED\");\n      settled(\"PAUSED\");return reply(\"PAUSED\");\n    }\n    if(action!==\"RECOVER\" || !op || op.window!==w.window || op.phase!==\"PAUSED\" ||\n        op.barrierAt!==gate.barrierAt || w.resumeReceipt!==w.recoveryReceipt ||\n        !Number.isSafeInteger(w.resumeCheckedAt) || w.resumeCheckedAt<gate.barrierAt ||\n        now-w.resumeCheckedAt>30000 || w.resumeCheckedAt>now ||\n        w.directLocksReleased!==true || w.noWriteCapabilityIssued!==true)\n      throw Error(\"SNAPSHOT_OPS_RECOVERY_NOT_VERIFIED\");\n    _issue507AssertDrain_();\n    var previous=_issue507GateInside_;\n    try {\n      _issue507GateInside_=true;\n      var book=getss(), sheet=book&&book.getId()===legacy&&book.getSheetByName(CONFIG.SHEET_SNAPSHOT);\n      if(!sheet||_sheetContentSignature(sheet)!==w.preimage||_sheetContentSignature(sheet)!==w.preimage)\n        throw Error(\"SNAPSHOT_OPS_PREIMAGE_CHANGED\");\n    }finally{_issue507GateInside_=previous;}\n    if(Date.now()-w.resumeCheckedAt>30000 || p.getProperty(\"portfolio_snapshot_ops_window_v1\")!==windowRaw)\n      throw Error(\"SNAPSHOT_OPS_RECOVERY_EXPIRED\");\n    settled(\"REOPEN_PENDING\");\n    issue507ResumeWriters_();\n    gate=_issue507GateRead_(p);\n    if(gate.mode!==\"OPEN\")throw Error(\"SNAPSHOT_OPS_REOPEN_UNVERIFIED\");\n    settled(\"LEGACY_REOPENED\");return reply(\"LEGACY_REOPENED\");\n  });\n}";

const sha=s=>createHash('sha256').update(s).digest('hex');
const hash=x=>sha(JSON.stringify(x));
const originalSha=sha(original.trim());
const patched=patchOwnerWindowSource(original,originalSha);
const project='fixture-project-owner-window',legacy='fixture-legacy-workbook',rollback='fixture-rollback-workbook';
const prefix='issue507_writer_expired_unconfirmed_v1_',windowKey='portfolio_snapshot_ops_window_v1',
  requestKey='portfolio_snapshot_ops_registration_v1',recoverKey='portfolio_snapshot_ops_recovery_evidence_v1',
  checkpointKey='portfolio_snapshot_ops_checkpoint_v1';
const codePairReceipt='c'.repeat(64),preimage='a'.repeat(64);
function rig({count=91,corrected=false,active=false}={}){
 let now=1800000000000;
 const values=new Map(),gate={releaseId:'fixture-gate',mode:'OPEN',active:active?{x:{}}:{},barrierAt:0,expiredUnconfirmedCount:count};
 const rollout={verifiedAt:now-1000,oldDeploymentsDisabled:true,externalWritersBlocked:true,editorsBlocked:true,
  legacyDrainEvidence:{kind:'EXECUTIONS_UI',scope:'ALL_PROJECT_ACTORS_AND_VERSIONS',terminalOnly:true,reference:'fixture-independent-ui'}};
 const properties={getProperty:k=>values.get(k)??null,getProperties:()=>Object.fromEntries(values),
   setProperty:(k,v)=>values.set(k,v)};
 for(let i=0;i<count;i++){const token='fixture-'+i;properties.setProperty(prefix+token,JSON.stringify({
  releaseId:'historical-release',token,name:'fixture-writer',startedAt:now-7200000,expiredAt:now-3600000,
  state:'EXPIRED_UNCONFIRMED',producerReceipt:false}));}
 let origSha=preimage,backupSha=corrected?'b'.repeat(64):preimage,pauses=0,resumes=0,atomic=0;
 const originalSheet={getName:()=>'스냅샷',getLastRow:()=>17923,getLastColumn:()=>12};
 const backupSheet={...originalSheet};
 const request={window:'fixture-owner-window-0001',project,sourceFile:legacy,startedAt:now-2000,expiresAt:now+900000,
   rollbackFile:rollback,rollbackSheetId:17,preimage,codePairReceipt,filesLocked:true,noticeReady:true,lockReceipt:'d'.repeat(64),noticeReceipt:'e'.repeat(64),rolloutSha:hash(rollout)};
 properties.setProperty(requestKey,JSON.stringify(request));
 const ctx=vm.createContext({ScriptApp:{getScriptId:()=>project},CONFIG:{SHEET_SNAPSHOT:'스냅샷'},
   SpreadsheetApp:{openById:id=>({getId:()=>id,getSheetById:gid=>gid===17?backupSheet:null})},
   getss:()=>({getId:()=>legacy,getSheetByName:()=>originalSheet}),
   _issue507GateInside_:false,_issue507GateAtomic_:fn=>{atomic++;try{return fn(properties);}finally{atomic--;}},
   _issue507GateRead_:()=>({...gate}),_issue507GateRollout_:()=>rollout,
   _sheetContentSignature:s=>s===originalSheet?origSha:backupSha,
   issue507BeginWriterDrain_:()=>{assert.equal(atomic,1);pauses++;gate.mode='DRAINING';gate.barrierAt=now;},
   _issue507AssertDrain_:()=>{assert.equal(gate.mode,'DRAINING');assert.equal(Object.keys(gate.active).length,0);assert.ok(now-gate.barrierAt>=420000);},
   issue507ResumeWriters_:()=>{assert.equal(atomic,1);resumes++;gate.mode='OPEN';},
   Date:{now:()=>now},console:{log:()=>{}},
   Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},computeDigest:(_alg,s)=>[...createHash('sha256').update(s).digest()]}});
 new vm.Script(patched).runInContext(ctx);
 const getWindow=()=>JSON.parse(properties.getProperty(windowKey)||'null');
 return {ctx,gate,properties,values,request,rollout,getWindow,counts:()=>({pauses,resumes}),
  advance:n=>{now+=n;},changeOriginal:()=>{origSha='f'.repeat(64);},changeBackup:()=>{backupSha='f'.repeat(64);},
  prepareRecovery(overrides={}){const w=getWindow();properties.setProperty(recoverKey,JSON.stringify({
   window:w.window,recoveryReceipt:w.recoveryReceipt,codePairReceipt,unlockReceipt:'f'.repeat(64),
   noCapabilityReceipt:'8'.repeat(64),noWriteCapabilityIssued:true,directLocksReleased:true,checkedAt:now,...overrides}));}};
}
test('reviewed patch is reversible and rejects drift before or after transformation',()=>{
 assert.equal(isReviewedOwnerWindowSource(patched,originalSha),true);
 assert.equal(isReviewedOwnerWindowSource(patched.replace('WINDOW_REGISTERED','WINDOW_FORGED'),originalSha),false);
 assert.throws(()=>patchOwnerWindowSource(original+'\\n// altered',originalSha),/BASE_DRIFT/);
 assert.equal(isReviewedOwnerWindowSource(patched,sha('unrelated')),false);
});
test('91 untouched historical audits do not block a properly registered, fenced pause and legacy recovery',()=>{
 const x=rig(),before=[...x.values].filter(([k])=>k.startsWith(prefix));
 assert.equal(x.ctx.snapshotOpsPauseLegacy().status,'UNARMED_NO_CHANGE');
 const r=x.ctx.snapshotOpsRegisterLegacyWindow();assert.equal(r.status,'WINDOW_REGISTERED');
 assert.equal(r.expiredAuditCount,91);assert.equal(x.gate.mode,'OPEN');
 assert.equal(x.counts().pauses,0);
 assert.equal(x.ctx.snapshotOpsPauseLegacy().status,'PAUSED');
 x.advance(420000);x.prepareRecovery();
 assert.equal(x.ctx.snapshotOpsRegisterLegacyRecovery().status,'RECOVERY_EVIDENCE_REGISTERED');
 assert.equal(x.gate.mode,'DRAINING');
 assert.equal(x.ctx.snapshotOpsRecoverLegacy().status,'LEGACY_REOPENED');
 assert.equal(x.gate.mode,'OPEN');assert.equal(x.counts().resumes,1);
 assert.deepEqual([...x.values].filter(([k])=>k.startsWith(prefix)),before);
 assert.equal(x.gate.expiredUnconfirmedCount,91);
});
test('a corrected candidate, active writer, missing or changed audit, or mismatched original cannot authorize pause',()=>{
 for(const x of [rig({corrected:true}),rig({active:true})]){
  assert.throws(()=>x.ctx.snapshotOpsRegisterLegacyWindow(),/REGISTER_NOT_READY|ROLLBACK_PAIR_MISMATCH/);
  assert.equal(x.gate.mode,'OPEN');assert.equal(x.getWindow(),null);
 }
 for(const fault of ['removed','changed','new','original','backup']){
  const x=rig();x.ctx.snapshotOpsRegisterLegacyWindow();
  if(fault==='removed')x.values.delete(prefix+'fixture-0');
  if(fault==='changed'){const a=JSON.parse(x.values.get(prefix+'fixture-0'));a.name='other';x.values.set(prefix+'fixture-0',JSON.stringify(a));}
  if(fault==='new'){const a=JSON.parse(x.values.get(prefix+'fixture-0'));a.token='new';x.values.set(prefix+'new',JSON.stringify(a));x.gate.expiredUnconfirmedCount++;}
  if(fault==='original')x.changeOriginal();if(fault==='backup')x.changeBackup();
  assert.throws(()=>x.ctx.snapshotOpsPauseLegacy(),/AUDIT_|ROLLBACK_PAIR_MISMATCH/);
  assert.equal(x.gate.mode,'OPEN');assert.equal(x.counts().pauses,0);
 }
});
test('legacy recovery evidence cannot authorize a changed preimage, code receipt, active capability or stale proof',()=>{
 for(const fault of ['code','capability','stale','original','backup']){
  const x=rig();x.ctx.snapshotOpsRegisterLegacyWindow();x.ctx.snapshotOpsPauseLegacy();x.advance(420000);
  x.prepareRecovery(fault==='code'?{codePairReceipt:'b'.repeat(64)}:fault==='capability'?{noWriteCapabilityIssued:false}:{});
  if(fault==='stale')x.advance(31000);if(fault==='original')x.changeOriginal();if(fault==='backup')x.changeBackup();
  assert.throws(()=>x.ctx.snapshotOpsRegisterLegacyRecovery(),/RECOVERY_EVIDENCE_|ROLLBACK_PAIR_MISMATCH/);
  assert.equal(x.gate.mode,'DRAINING');assert.equal(x.counts().resumes,0);
 }
});
test('expired never-paused registration can be replaced, but a live registration cannot be overwritten',()=>{
 const x=rig();x.ctx.snapshotOpsRegisterLegacyWindow();
 x.request.window='fixture-owner-window-0002';x.properties.setProperty(requestKey,JSON.stringify(x.request));
 assert.throws(()=>x.ctx.snapshotOpsRegisterLegacyWindow(),/REGISTER_NOT_READY/);
 x.advance(901000);x.rollout.verifiedAt+=901000;
 x.request.startedAt+=901000;x.request.expiresAt+=901000;x.request.rolloutSha=hash(x.rollout);
 x.properties.setProperty(requestKey,JSON.stringify(x.request));
 assert.equal(x.ctx.snapshotOpsRegisterLegacyWindow().status,'WINDOW_REGISTERED');assert.equal(x.gate.mode,'OPEN');
});
test('signed rollback receipt binds the actual exact code pair, independently of file order',()=>{
 const f=(name,source)=>({name,type:'SERVER_JS',source});
 const pair={version:376,editor:[f('Code','old'),f('SnapshotMaintenanceOps','patched')],published:[f('Code','old')]};
 const receipt=ownerCodePairReceipt(pair);
 assert.equal(ownerCodePairReceipt({...pair,editor:[...pair.editor].reverse()}),receipt);
 assert.equal(assertOwnerCodePairReceipt(pair,{rollbackPairSha:receipt}),pair);
 assert.throws(()=>assertOwnerCodePairReceipt({...pair,editor:[f('Code','changed')]},{rollbackPairSha:receipt}),/CODE_PAIR_NOT_BOUND/);
});
