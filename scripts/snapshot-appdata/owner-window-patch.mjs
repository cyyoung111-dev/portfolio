import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

export const ownerWindowBaseSha='d28e449339d3618bd826a6be863d76528810de6eab4b938b62e8f6d91b937ed5';
const sha=s=>createHash('sha256').update(s).digest('hex');
const canonical=s=>s.replace(/\r\n/g,'\n').trim();
const addition='\n\n'+canonical(readFileSync(new URL('./owner-window-control.gs.txt',import.meta.url),'utf8'));
const edits=[
 ['    if (action==="READ") return reply(windowRaw!==null?"WINDOW_PRESENT":"UNARMED");',
  '    if (action==="READ") return reply(windowRaw!==null?"WINDOW_PRESENT":"UNARMED");\n    if (action==="REGISTER") return _snapshotOpsRegisterWindow_(p,gate,project,legacy,raw,windowRaw,Date.now());'],
 ['        p.getProperty("issue507_f00001_external_writers_excluded_v1") ||\n        Number(gate.expiredUnconfirmedCount||0)!==0)\n      throw Error("SNAPSHOT_OPS_WINDOW_OR_STORAGE_UNVERIFIED");',
  '        p.getProperty("issue507_f00001_external_writers_excluded_v1"))\n      throw Error("SNAPSHOT_OPS_WINDOW_OR_STORAGE_UNVERIFIED");\n    _snapshotOpsAssertArchivedWindow_(p,gate,w);'],
 ['    var op=JSON.parse(p.getProperty(key)||"null");\n    var settled = function(phase) {',
  '    var op=JSON.parse(p.getProperty(key)||"null");\n    if (action==="REGISTER_RECOVERY") return _snapshotOpsRegisterRecovery_(p,gate,w,op,legacy,windowRaw,now);\n    var settled = function(phase) {'],
 ['      settled("PAUSE_PENDING");\n      issue507BeginWriterDrain_();',
  '      if (_snapshotOpsWindowPair_(legacy,w)!==w.backupReceipt || Date.now()>w.expiresAt-480000 ||\n          Date.now()-rollout.verifiedAt>120000 || p.getProperty("portfolio_snapshot_ops_window_v1")!==windowRaw)\n        throw Error("SNAPSHOT_OPS_PAUSE_EVIDENCE_DRIFT");\n      _snapshotOpsAssertArchivedWindow_(p,_issue507GateRead_(p),w);\n      settled("PAUSE_PENDING");\n      issue507BeginWriterDrain_();'],
 ['    _issue507AssertDrain_();\n    var previous=_issue507GateInside_;',
  '    _issue507AssertDrain_();\n    _snapshotOpsAssertArchivedWindow_(p,_issue507GateRead_(p),w);\n    var previous=_issue507GateInside_;'],
 ['    settled("REOPEN_PENDING");\n    issue507ResumeWriters_();',
  '    _snapshotOpsAssertArchivedWindow_(p,_issue507GateRead_(p),w);\n    settled("REOPEN_PENDING");\n    issue507ResumeWriters_();']
];
function once(s,a,b){
 if(s.split(a).length!==2)throw Error('SNAPSHOT_OWNER_WINDOW_ANCHOR_DRIFT');
 return s.replace(a,()=>b);
}
// Offline only. No file IDs are embedded in the patch and no provider call is
// made. The operator must preserve the original exact helper and compare the
// edited HEAD with the generated candidate before any owner function is run.
export function patchOwnerWindowSource(input,baseSha=ownerWindowBaseSha){
 let s=canonical(input);
 if(sha(s)!==baseSha)throw Error('SNAPSHOT_OWNER_WINDOW_BASE_DRIFT');
 for(const [a,b] of edits)s=once(s,a,b);
 s+=addition;
 new vm.Script(s,{filename:'SnapshotMaintenanceOps.gs'});
 return s+'\n';
}
// Do not expand the owner allowlist to arbitrary hashes. Verify the new
// helper by reversing the exact reviewed edits and recovering the pinned
// original, then generating it again. The unchanged suffix is also covered.
export function isReviewedOwnerWindowSource(input,baseSha=ownerWindowBaseSha){
 try{
  const candidate=canonical(input);
  if(!candidate.endsWith(addition))return false;
  let s=candidate.slice(0,-addition.length);
  for(const [a,b] of [...edits].reverse())s=once(s,b,a);
  return sha(s)===baseSha&&canonical(patchOwnerWindowSource(s,baseSha))===candidate;
 }catch{return false;}
}
