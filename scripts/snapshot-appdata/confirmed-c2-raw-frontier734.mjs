// Reference for a durable, bounded RAW frontier. Actual adapter must use
// independent external backup readback and verified source/version references.
// The mutable frontier/visited sets are stored in bounded shards by the port,
// not repeatedly fetched or scanned as a single growing GAS property.
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const check=(ok,why)=>{if(!ok)throw Error('C2_RAW_'+why)};
// All methods on io are transactionally fenced to the exact capture/epoch:
// enqueue-if-absent, pop claim, receipt+edge+checkpoint atomic commit. An
// interrupted claim remains pending until its verified external copy is checked.
export function stepRaw(io,capture,limit=2){
 check(hex(capture.captureSha)&&hex(capture.anchorSha)&&Number.isSafeInteger(limit)&&limit>0&&limit<=24,'SCOPE');
 let copied=0,reused=0,checkpointed=0;
 const current=()=>io.verifyCapture(capture)===true;
 check(current(),'CAPTURE_CHANGED');
 // Seed the current root/inventory pages incrementally; a cursor update is
 // atomic with enqueuing that page's references. The last cursor has no
 // more pages, so the next invocation does not restart traversal.
 if(!io.seedComplete(capture)){
  const page=io.readNextCapturePage(capture,limit);
  check(page&&Array.isArray(page.nodes)&&page.nodes.length<=limit&&page.nodes.every(hex)&&typeof page.done==='boolean','PAGE');
  check(current()&&io.commitSeedPage(capture,page)===true,'SEED_CAS');
 }
 for(let n=0;n<limit;n++){
  check(current(),'CAPTURE_CHANGED');const claim=io.claimNext(capture);
  if(!claim)break;
  check(hex(claim.sha)&&hex(claim.claimSha),'CLAIM');
  const prior=io.readVerifiedReceipt(claim.sha);
  let proof=prior&&io.verifyExistingObjectVersion(claim,prior)===true?prior:null;
  if(proof)reused++;else{proof=io.copyOrReadback(claim);copied++;}
  check(proof&&proof.sha===claim.sha&&hex(proof.receiptSha)&&typeof proof.version==='string'&&Array.isArray(proof.edges)&&proof.edges.every(hex)&&io.verifyExternalProof(claim,proof)===true,'EXTERNAL_PROOF');
  check(current()&&io.commitCheckpoint(capture,claim,proof)===true,'CHECKPOINT');
  checkpointed++;
 }
 const progress=io.readProgress(capture);
 check(progress&&Number.isSafeInteger(progress.pending)&&progress.pending>=0&&Number.isSafeInteger(progress.visited)&&progress.visited>=0,'PROGRESS');
 // Restore is separately budgeted. A zero queue without complete seeding is
 // not completion. A full verified restore is tied to the exact capture/anchor
 // and frontier digest, not simply the number of objects seen.
 let readyRestore=io.seedComplete(capture)&&progress.pending===0&&progress.allClaimsResolved===true;
 return {copied,reused,checkpointed,pending:progress.pending,visited:progress.visited,readyRestore,complete:readyRestore&&io.verifyExistingRestore(capture,progress)===true};
}
