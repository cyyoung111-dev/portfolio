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
