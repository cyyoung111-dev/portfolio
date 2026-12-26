
/** Offline patcher for the legacy Writer consumers; never opens an app or writes a trigger.
 * Apply only to preserved Code.gs and SnapshotMaintenanceOps.gs. The separate,
 * owner-installed, read-only projector returns verified evidence or no retirement.
 */
export function patchLegacyRebuildOwners(code, maintenance) {
 const tag='LEGACY_REBUILD_OWNER_PATCH_734';
 if(typeof code!=='string'||typeof maintenance!=='string'||code.includes(tag)||maintenance.includes(tag))
   throw Error(tag+'_INPUT');
 const edit=(src,re,fn,key)=>{
   const hits=[...src.matchAll(new RegExp(re.source,re.flags+'g'))];
   if(hits.length!==1)throw Error(tag+'_'+key+'_'+hits.length);
   return src.replace(re,fn);
 };
 const wrapper=`// LEGACY_REBUILD_OWNER_PATCH_734: absent binding preserves the existing registry.
function _legacyRebuildProjectionFromOwner734_(observed) {
  if (typeof _legacyRebuildReadVerifiedOwnerEvidence734_ !== 'function') return null;
  try {
    var e = _legacyRebuildReadVerifiedOwnerEvidence734_();
    if (e && e.mode === 'ACTIVE' && !e.manifest) return null;
    if (!e || !e.manifest || e.manifest.verified !== true ||
        e.manifest.scope !== 'LEGACY_WRITER_ONLY' || e.manifest.handler !== 'runPendingTradeSnapshotRebuild')
      return {required:true,healthy:false,installAllowed:false,retirementPending:false};
    var state = _legacyRebuildStatusProjection734_(function() { return e.manifest; },
      function() { return observed; }, e.safety);
    return state.required ? {required:true,healthy:false,installAllowed:false,retirementPending:false} : state;
  } catch (_) { return {required:true,healthy:false,installAllowed:false,retirementPending:false}; }
}
`;
 code=edit(code,/(function _ensurePendingTradeSnapshotRebuildTrigger\(autoFix\) \{[\s\S]*?\r?\n  \}\);)(\r?\n  if \(!autoFix\) return found.length === 1;)/,
  (_,head,tail)=>wrapper+head+`
  var observed = _legacyRebuildProjectionFromOwner734_(found.length);
  if (observed && !observed.installAllowed) return observed.healthy;`+tail,'INSTALL');
 // _ensureDailyTriggers + setupTrigger already call this same gate.
 // Returning false for a retired-but-present clock leaves the existing error visible.
 maintenance=edit(maintenance,/(  var missing=expected\.filter\(function\(n\)\{return rows\.filter\(function\(r\)\{return r\.name===n;\}\)\.length!==1;\}\);)/,
  (_,line)=>line+`
  var legacyHandler='runPendingTradeSnapshotRebuild';
  var legacyCount=rows.filter(function(r){return r.name===legacyHandler;}).length;
  var legacyProjection=_legacyRebuildProjectionFromOwner734_(legacyCount);
  if (legacyProjection && !legacyProjection.required)
    missing=missing.filter(function(n){return n!==legacyHandler;});`,'AUDIT');
 maintenance=edit(maintenance,/(  var mismatched=rows\.filter[^\r\n]+\.map\(function\(r\)\{return r\.name;\}\);)(\r?\n  console\.log\(JSON\.stringify\(\{status:missing\.length\|\|mismatched\.length\?)/,
  (_,line,log)=>line+`
  if (legacyProjection && !legacyProjection.healthy && mismatched.indexOf(legacyHandler)<0)
    mismatched.push(legacyHandler);`+log,'AUDIT_DRIFT');
 return {code,maintenance};
}
/** Wire only metadata-version drift to the existing guarded rebind. The owner
 * port must be private and provider-backed; loading a file does not enable it.
 */
export function patchWriterRenewalOwner(clock) {
 const tag='OWNER_LEASE734_REBIND_PATCH';
 if(typeof clock!=='string'||clock.includes(tag))throw Error(tag+'_INPUT');
 const edit=(from,to)=>{
  if(clock.split(from).length!==2)throw Error(tag+'_ANCHOR');
  clock=clock.replace(from,to);
 };
 // Keep every original fence/lease/trigger/source/approval check. The normal
 // version still takes the exact original fast path with no recovery reads.
 edit('||live.metadata.version!==fence.sourceVersion||','||');
 edit(' const schedule=read(c.scheduleApprovalRef',` // OWNER_LEASE734_REBIND_PATCH
 const versionDrift=live.metadata.version!==fence.sourceVersion;
 if(versionDrift&&typeof _ownerFenceRebindRenewalPorts734_!=='function')fail('OLD_FENCE');
 const schedule=read(c.scheduleApprovalRef`);
 edit('if(!manual&&c.expiresAt-at>26*60000)', 'if(!versionDrift&&!manual&&c.expiresAt-at>26*60000)');
 edit(' const next=_ownerRefreshFromManagementGas1680_(ref,{lockObservation:live,expiresAt:target,exclusion:later(x),records});',` const input={lockObservation:live,expiresAt:target,exclusion:later(x),records};
 let next;
 if(versionDrift){
  const ports=_ownerFenceRebindRenewalPorts734_({env,cfg,ref,control:c,fence,exclusion:x,
    inventory,renewalUid:state&&state.uid,readAuthority:()=>a.inspect(),baselineAuthority:before,input});
  const result=_ownerRunFenceRebindCandidate734_(env,ports);
  if(!result||result.outcome!=='RENEWED')fail('OLD_FENCE_'+(result&&result.reason||'NO_VERIFIED_REBIND'));
  next={...result,verified:true,mode:'CONFIRMED',writesOpen:true,routeActive:true};
 }else next=_ownerRefreshFromManagementGas1680_(ref,input);`);
 return clock;
}
// Existing private OwnerWriterRenewal734.gs is not tracked in the repository.
// Replace its one current-generation readiness call, retaining the current
// control expiry check, existing writer/lock/schedule checks and original
// CAS. This is a fence renewal only, NOT a way to renew expired authority.
export function patchWriterRenewalArchiveContinuity734(clock){
 const from='_ownerCheckCurrentReadiness734_(ready,before.source,cfg,at);';
 const to='_ownerCheckArchiveRenewalReadiness734_(env,cfg,a,ref,ready,before.source,at);';
 if(typeof clock!=='string'||clock.split(from).length!==2||clock.includes(to)||
    !clock.includes("c.expiresAt<=at)fail('NOT_CURRENT_CONFIRMED')")||
    !clock.includes("if(!eq(a.inspect(),before)||!eq(j(cp),ref))fail('PRECOMMIT_DRIFT')"))
   throw Error('OWNER_LEASE734_ARCHIVE_CONTINUITY_ANCHOR');
 return clock.replace(from,to);
}
