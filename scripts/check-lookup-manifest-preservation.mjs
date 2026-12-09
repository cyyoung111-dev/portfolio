import assert from 'node:assert/strict';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {fingerprintCanonicalManifest} from './gas-manifest-settings-review.mjs';
import {planPreservedLookup,matchesReleaseReadback,reviewPlannedLookupPublication} from './plan-lookup-manifest-preservation.mjs';
const base=prepareCloseQueueRelease().candidate;
const p=JSON.stringify({timeZone:'Asia/Seoul',runtimeVersion:'V8',dependencies:{},oauthScopes:[]});
const h=JSON.stringify({...JSON.parse(p),dependencies:{enabledAdvancedServices:[{userSymbol:'Sheets',version:'v4',serviceId:'sheets'}]}});
const make=(manifest,source=base)=>[{name:'appsscript',type:'JSON',source:manifest},{name:'source',type:'SERVER_JS',source}];
const args={publishedFiles:make(p),editorFiles:make(h),version:376,manifestPins:{published:fingerprintCanonicalManifest(p),editor:fingerprintCanonicalManifest(h)}};
const result=planPreservedLookup(args);
assert.equal(result.stage[0].source,p);
assert.deepEqual(result.restore,make(h));
assert.equal(result.writeAuthorized,false);
assert.equal(result.deployAuthorized,false);
assert.throws(()=>planPreservedLookup({...args,version:375}));
assert.throws(()=>planPreservedLookup({...args,publishedFiles:[...args.publishedFiles,{name:'x',type:'SERVER_JS',source:base}]}));
assert.throws(()=>planPreservedLookup({...args,editorFiles:make(h,base+'\n')}));
assert.throws(()=>planPreservedLookup({...args,editorFiles:make(h.replace('Asia/Seoul','Etc/UTC'))}));
assert.throws(()=>planPreservedLookup({...args,manifestPins:{...args.manifestPins,editor:'x'}}));
const proof={capturedVersion:377,stagedFiles:result.stage,restoredEditorFiles:result.restore,stillPublishedVersion:376};
assert.equal(matchesReleaseReadback(result,proof),true);
assert.equal(matchesReleaseReadback(result,{...proof,stagedFiles:make(h,result.stage[1].source)}),false);
assert.equal(matchesReleaseReadback(result,{...proof,restoredEditorFiles:make(p)}),false);
assert.equal(matchesReleaseReadback(result,{...proof,stillPublishedVersion:377}),false);
assert.equal(matchesReleaseReadback(result,{...proof,capturedVersion:376}),false);
console.log('PASS: 10 plans/readbacks covering manifest preservation, source drift, version drift and rollback; no production writes.');
const now=2e12;
const quiet={id:'synthetic-window',mode:'DRAINING',since:now-451000,expires:now+300000,
  proof:'ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS',directOwnerWritersExcluded:true,allTriggerOwnersVerified:true};
const observed={at:now-20000,barrier:quiet.id,activeWriters:0,ledgerWritePending:false,pendingCount:0,deferredCount:0,
  workerState:'NOT_RUNNING',rebuildFrom:'2026-02-07',queueRevision:'a'.repeat(64),ledgerRevision:'b'.repeat(64)};
const stagedEvidence={before:observed,after:{...observed,at:now-10000},window:quiet,now};
const checkPublication=(r,e,reason)=>{
  const verdict=reviewPlannedLookupPublication(result,r,e);
  assert.equal(verdict.reason,reason);
  assert.equal(verdict.deployAuthorized,false);
  assert.equal(verdict.writeAuthorized,false);
};
checkPublication(proof,stagedEvidence,'FROZEN_SNAPSHOT_BACKLOG_REVIEW_MATCH');
const paired=delta=>({...stagedEvidence,before:{...observed,...delta},after:{...stagedEvidence.after,...delta}});
checkPublication(proof,paired({rebuildFrom:null}),'FROZEN_QUEUE_REVIEW_MATCH');
checkPublication(proof,paired({rebuildFrom:null,deferredCount:5}),'FROZEN_SNAPSHOT_BACKLOG_REVIEW_MATCH');
checkPublication(proof,paired({deferredCount:5}),'FROZEN_SNAPSHOT_BACKLOG_REVIEW_MATCH');
checkPublication(proof,{...paired({deferredCount:5}),window:{...quiet,mode:'OPEN'}},'NO_EXCLUSIVE_WINDOW');
checkPublication(proof,paired({pendingCount:1}),'UNVERIFIED_RUNTIME');
checkPublication(proof,paired({deferredCount:-1}),'UNVERIFIED_RUNTIME');
checkPublication(proof,paired({deferredCount:601}),'UNVERIFIED_RUNTIME');
checkPublication(proof,paired({rebuildFrom:'2026-02-30'}),'UNVERIFIED_RUNTIME');
checkPublication(proof,{...stagedEvidence,after:{...stagedEvidence.after,deferredCount:5}},'QUEUE_OR_LEDGER_MOVED');
checkPublication({...proof,restoredEditorFiles:make(p)},stagedEvidence,'RELEASE_FILES_UNVERIFIED');
for(const key of ['allTriggerOwnersVerified','directOwnerWritersExcluded'])
  checkPublication(proof,{...stagedEvidence,window:{...quiet,[key]:false}},'NO_EXCLUSIVE_WINDOW');
checkPublication(proof,{...stagedEvidence,window:{...quiet,mode:'OPEN'}},'NO_EXCLUSIVE_WINDOW');
for(const delta of [{activeWriters:1},{workerState:'RUNNING'},{ledgerWritePending:true},{at:now-31000}])
  checkPublication(proof,{...stagedEvidence,after:{...stagedEvidence.after,...delta}},'UNVERIFIED_RUNTIME');
for(const delta of [{rebuildFrom:'2026-02-08'},{queueRevision:'c'.repeat(64)},{ledgerRevision:'c'.repeat(64)}])
  checkPublication(proof,{...stagedEvidence,after:{...stagedEvidence.after,...delta}},'QUEUE_OR_LEDGER_MOVED');
console.log('PASS: 21 integrated lookup publication evidence cases; no transport or deploy authority.');
