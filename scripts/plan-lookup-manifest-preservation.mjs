// Lookup-only release layout: no network, credentials, live promotion or project edits.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {composeScopedLookup} from './compose-gas9319-scoped-lookup.mjs';
import {assessSheetsDependencyOnly,fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';
const sha=x=>createHash('sha256').update(x.replace(/\r\n/g,'\n')).digest('hex');
const frozenPair=Object.freeze({
 published:'d3e1a7ae563a44104a2ad3ee1c67495f50b82bebc5be1e2365bed5eb65241242',
 editor:'f0b8e6f169658e55e134b38c4d7567cb58fb7a5e9835856427e18996be4e33ed'
});
function filesOf(files) {
 assert.equal(files?.length,2,'exactly one manifest and one server source required');
 const manifest=files.find(x=>x.name==='appsscript'&&x.type==='JSON');
 const server=files.find(x=>x.type==='SERVER_JS');
 assert.ok(manifest&&server&&typeof server.name==='string'&&manifest.name!==server.name);
 return {manifest,server};
}
export function planPreservedLookup({publishedFiles,editorFiles,version,manifestPins=frozenPair}) {
 assert.equal(version,376,'unexpected published predecessor');
 const p=filesOf(publishedFiles),h=filesOf(editorFiles);
 assert.equal(p.server.name,h.server.name,'server identity drift');
 assert.equal(sha(p.server.source),sha(h.server.source),'editor source drift');
 const delta=assessSheetsDependencyOnly({publishedSource:p.manifest.source,headSource:h.manifest.source,
   expectedPublishedSha:sha(p.manifest.source),expectedHeadSha:sha(h.manifest.source)});
 assert.equal(delta.status,'EXACT_SHEETS_V4_ADDITION_REVIEW_ONLY','unexpected manifest differences');
 assert.equal(fingerprintCanonicalManifest(p.manifest.source),manifestPins.published,'published manifest pin');
 assert.equal(fingerprintCanonicalManifest(h.manifest.source),manifestPins.editor,'editor manifest pin');
 const {source}=composeScopedLookup(p.server.source.replace(/\r\n/g,'\n'));
 const stage=publishedFiles.map(f=>({name:f.name,type:f.type,source:f.type==='SERVER_JS'?source:f.source}));
 const restore=editorFiles.map(f=>({name:f.name,type:f.type,source:f.source}));
 assert.equal(filesOf(stage).manifest.source,p.manifest.source);
 assert.equal(filesOf(restore).manifest.source,h.manifest.source);
 return {stage,restore,previousVersion:version,writeAuthorized:false,deployAuthorized:false};
}
// No promotion even in the plan unless the stage version AND editor read-back exactly match.
// Quiescence must be verified separately for the full maintenance window; timestamps alone are insufficient.
export function matchesReleaseReadback(plan,{capturedVersion,stagedFiles,restoredEditorFiles,stillPublishedVersion}) {
 try {
   if(!Number.isSafeInteger(capturedVersion)||capturedVersion<=plan.previousVersion||stillPublishedVersion!==plan.previousVersion)return false;
   const equal=(a,b)=>{
     const x=filesOf(a),y=filesOf(b);
     return x.server.name===y.server.name&&x.server.source===y.server.source&&x.manifest.source===y.manifest.source;
   };
   return equal(stagedFiles,plan.stage)&&equal(restoredEditorFiles,plan.restore);
 } catch { return false; }
}
// Read-only quote-only policy review. Does not alter normal GAS deploy gates.
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const deferredCount=x=>Number.isSafeInteger(x)&&x>=0&&x<=600;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
export function reviewFrozenQueue({before,after,window,now,filesMatched}={}){
 const out=reason=>({reason,reviewOnly:true,deployAuthorized:false,writeAuthorized:false});
 if(!Number.isSafeInteger(now)||filesMatched!==true) return out('RELEASE_FILES_UNVERIFIED');
 const w=window;
 if(typeof w?.id!=='string'||w.id.length===0||w.mode!=='DRAINING'||w?.proof!=='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'||
   !Number.isSafeInteger(w.since)||!Number.isSafeInteger(w.expires)||w.since>now-420000||
   w.expires<now+70000||w.directOwnerWritersExcluded!==true||w.allTriggerOwnersVerified!==true)
   return out('NO_EXCLUSIVE_WINDOW');
 for(const x of [before,after]){
   if(!x||x.barrier!==w.id||!Number.isSafeInteger(x.at)||x.at<w.since+420000||x.at>now||
      now-x.at>30000||x.activeWriters!==0||x.ledgerWritePending!==false||x.pendingCount!==0||
      !deferredCount(x.deferredCount)||x.workerState!=='NOT_RUNNING'||!hash(x.queueRevision)||
      !hash(x.ledgerRevision)||(x.rebuildFrom!==null&&!day(x.rebuildFrom)))
     return out('UNVERIFIED_RUNTIME');
 }
 if(before.at>=after.at||before.rebuildFrom!==after.rebuildFrom||before.deferredCount!==after.deferredCount||
   before.queueRevision!==after.queueRevision||
   before.ledgerRevision!==after.ledgerRevision) return out('QUEUE_OR_LEDGER_MOVED');
 // A past-date rebuild cursor or deferred date remains pending; it is not
 // proof of an active write. Accept it for lookup review only when both
 // exact queue captures match inside the existing exclusive barrier.
 if(before.rebuildFrom!==null||before.deferredCount!==0)
   return out('FROZEN_SNAPSHOT_BACKLOG_REVIEW_MATCH');
 return out('FROZEN_QUEUE_REVIEW_MATCH');
}

// Combine exact staged/restore read-back with one independently verified,
// still-held maintenance window. No caller can promote using an idle count.
export function reviewPlannedLookupPublication(plan,readback,evidence) {
 const filesMatched=matchesReleaseReadback(plan,readback);
 return reviewFrozenQueue({...evidence,filesMatched});
}
