import {test} from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {stepRaw} from './confirmed-c2-raw-frontier734.mjs';
const h=v=>createHash('sha256').update(String(v)).digest('hex');
function fixture(){
 const capture={captureSha:h('capture'),anchorSha:h('archive')},graph=Array.from({length:27},(_,i)=>h('raw'+i));let seed=false,restored=false,fail=false,versions=new Map(),queue=[],seen=new Set(),proofs=new Map(),reads=0,copies=0;
 const io={verifyCapture:c=>c.captureSha===capture.captureSha,seedComplete:()=>seed,readNextCapturePage:()=>({nodes:graph.slice(0,1),done:true}),commitSeedPage:(_,p)=>{queue.push(...p.nodes);seed=p.done;return true},claimNext:()=>queue.length?{sha:queue[0],claimSha:h('claim'+queue[0])}:null,readVerifiedReceipt:s=>{reads++;return proofs.get(s)},verifyExistingObjectVersion:(_,p)=>p.version===String(versions.get(p.sha)||1),copyOrReadback:claim=>{copies++;const i=graph.indexOf(claim.sha);const p={sha:claim.sha,receiptSha:h(claim.sha+'receipt'),version:String(versions.get(claim.sha)||1),edges:i+1<graph.length?[graph[i+1]]:[]};proofs.set(claim.sha,p);return p},verifyExternalProof:(_,p)=>p.version===String(versions.get(p.sha)||1),commitCheckpoint:(_,cl,p)=>{if(fail){fail=false;return false;}if(queue[0]!==cl.sha)return false;queue.shift();seen.add(cl.sha);for(const e of p.edges)if(!seen.has(e)&&!queue.includes(e))queue.push(e);return true},readProgress:()=>({pending:queue.length,visited:seen.size,allClaimsResolved:true}),verifyExistingRestore:()=>restored};
 return {capture,io,graph,get reads(){return reads},get copies(){return copies},failNext(){fail=true},restore(){restored=true},drift(i){restored=false;versions.set(graph[i],(versions.get(graph[i])||1)+1);queue.push(graph[i]);}};
}
test('27-node RAW graph progresses from root in batches, lost checkpoint recovers existing external receipt; zero queue not completion before restore',()=>{
 const f=fixture();f.failNext();assert.throws(()=>stepRaw(f.io,f.capture,2),/CHECKPOINT/);let result=stepRaw(f.io,f.capture,2);assert.equal(result.reused,1);assert.equal(result.visited,2);
 for(let i=0;i<20&&!result.readyRestore;i++)result=stepRaw(f.io,f.capture,2);
 assert.equal(result.visited,27);assert.equal(f.copies,27);assert.equal(result.complete,false);f.restore();assert.equal(stepRaw(f.io,f.capture,2).complete,true);
 const reads=f.reads,copies=f.copies;for(let i=0;i<12;i++)assert.equal(stepRaw(f.io,f.capture,2).complete,true);
 assert.equal(f.reads,reads);assert.equal(f.copies,copies);
 f.drift(12);const changed=stepRaw(f.io,f.capture,2);assert.equal(changed.copied,1);assert.equal(changed.complete,false);assert.equal(f.copies,28);
});
