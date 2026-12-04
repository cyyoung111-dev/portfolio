import assert from 'node:assert/strict';
import {readGas9298ReleaseProof} from './gas9298-release-readonly.mjs';
import {assessGas9295ReleaseState} from './issue734-gas9295-release-readonly.mjs';

const ledger={status:'ok',tradeLedgerProtocolVersion:2,trades:[],ledgerRevision:'a'.repeat(64)};
const status=gasVersion=>({mode:'READ_ONLY',gasVersion,gasVersionReady:true,triggerReady:true,
  tradeLedgerWriteUnverified:false,pendingTradeSnapshotRebuildFrom:'-',tradeSnapshotDeferredCount:0,
  pendingCount:0,close:{stage:'COMPLETE',fundState:'COMPLETE'},overallStatus:'NORMAL'});
const reply=(gasVersion,activeOwners=[],timeoutRetirementCandidates=0)=>({status:'ok',gasVersion,writerGate:{
  mode:'OPEN',repairAuthorized:false,activeCount:activeOwners.length,activeOwners,expiredUnconfirmedCount:0,timeoutRetirementCandidates}});
const owner=(ageMinutes,terminalReceiptPresent=false,retirementEligible=false,extra={})=>({
  functionName:'runPendingTradeSnapshotRebuild',ageMinutes,terminalReceiptPresent,retirementEligible,...extra});
const goodHash={status:'CONSISTENT',rows:0,uniqueIds:0,gasVersion:'UNSPECIFIED',migrationPreview:{
  status:'VERIFIED',physicalRevisionMatchesGasGetTrades:true,physicalRevisionMatchesPcCanonical:true,
  rowCountMatchesApi:true,assignedIdsNeeded:0,existingIdsPreserved:0}};
async function run({initial=[],final=[],candidates=0,finalCandidates=0,mode='pre',candidateVersion='9.320',
  hash=goodHash,reportThrows=false}={}){
 const seen={states:0,hashes:0,final:0,delays:[],logs:[]};
 try {
  seen.proof=await readGas9298ReleaseProof({mode,candidateVersion,
    readState:async gasVersion=>{seen.states++;
      return assessGas9295ReleaseState({ledger,status:status(gasVersion),
       gate:reply(gasVersion,initial[Math.min(seen.states-1,initial.length-1)]??[],candidates),expectedVersion:gasVersion});},
    readHash:async()=>{seen.hashes++;return hash;},
    readVersionGate:async gasVersion=>{seen.final++;
      return reply(gasVersion,final[Math.min(seen.final-1,final.length-1)]??[],finalCandidates);},
    reportWriterWait:row=>{seen.logs.push(row);if(reportThrows)throw Error('simulated unavailable logging');},
    delay:async ms=>{seen.delays.push(ms);}
  });
 }catch(e){seen.error=e.message;}
 return seen;
}
const blocked=r=>r.logs.filter(x=>x.kind==='GAS9320_WRITER_BLOCKED_READONLY');
function check(r,{stage='INITIAL_GATE',count=1,reason='GAS9295_READONLY_WRITER_ACTIVE'}={}){
 assert.equal(r.error,reason);assert.equal(blocked(r).length,1);
 const ev=blocked(r)[0];assert.equal(ev.stage,stage);assert.equal(ev.activeCount,count);
 assert.equal(ev.processActivityVerified,false);assert.equal(ev.clearAuthorized,false);
 assert.equal(ev.financeWrites,0);assert.equal(ev.gasDeployments,0);
 return ev;
}
{
 const r=await run({initial:[[owner(30)]]});const p=check(r);
 assert.equal(p.owners[0].state,'AGED_WITHOUT_RECEIPT');assert.equal(p.owners[0].ageMinutes,30);
 assert.deepEqual([r.states,r.hashes,r.final,r.delays.length],[1,0,0,0]);
}
{
 const r=await run({initial:[[owner(1)]]});const p=check(r);
 assert.equal(p.owners[0].state,'RECENT_WITHOUT_RECEIPT');assert.equal(p.readOnlyRecheckUsed,true);
 assert.deepEqual(r.delays,[45000]);assert.deepEqual([r.states,r.hashes,r.final],[2,0,0]);
 assert.equal(r.logs.length,2);
}
{
 const r=await run({initial:[[owner(1)],[]]});assert.equal(r.proof.status,'VERIFIED');
 assert.deepEqual(r.delays,[45000]);assert.equal(blocked(r).length,0);
 assert.deepEqual([r.states,r.hashes,r.final],[2,1,1]);
}
{
 const r=await run({initial:[[owner(1,true,true)]],candidates:1});const p=check(r);
 assert.equal(p.owners[0].state,'TERMINAL_RECEIPT_RECORDED');assert.equal(p.owners[0].terminalReceiptPresent,true);
 assert.deepEqual(r.delays,[]);
}
{
 const canary='DO_NOT_EMIT_PRIVATE_OTP_URL_OWNER_DATA';
 const r=await run({initial:[[null,owner(-42,false,false,{functionName:canary,uid:canary,startedAt:canary})]]});
 const p=check(r,{count:2});assert.ok(!JSON.stringify(r.logs).includes(canary));
 assert.ok(p.owners.every(o=>o.writerClass==='OTHER'&&o.ageMinutes===null&&o.state==='EVIDENCE_INCOMPLETE'));
}
{
 const r=await run({initial:[[owner(525601,null)]]});const p=check(r);
 assert.deepEqual(p.owners[0],{writerClass:'runPendingTradeSnapshotRebuild',ageMinutes:null,terminalReceiptPresent:null,state:'EVIDENCE_INCOMPLETE'});
}
{
 const r=await run({final:[[owner(9)]]});
 const p=check(r,{stage:'FINAL_GATE',reason:'GAS9298_LEDGER_VERSION_UNVERIFIED_ACTIVE_WRITER'});
 assert.equal(p.owners[0].state,'AGED_WITHOUT_RECEIPT');assert.equal(r.hashes,1);
}
{
 const r=await run({final:[[owner(10,true,true)]],finalCandidates:1});
 const p=check(r,{stage:'FINAL_GATE',reason:'GAS9298_LEDGER_VERSION_UNVERIFIED_RETIREMENT_STATE'});
 assert.equal(p.owners[0].state,'TERMINAL_RECEIPT_RECORDED');assert.deepEqual(r.delays,[]);
}
{
 const r=await run({final:[[owner(10,true,true)]],finalCandidates:2});
 assert.equal(r.error,'GAS9298_LEDGER_VERSION_UNVERIFIED_RETIREMENT_STATE');assert.equal(blocked(r).length,0);
}
{
 const r=await run({initial:[[owner(30)]],reportThrows:true});check(r);assert.equal(r.hashes,0);
}
{
 const r=await run({initial:[[owner(30)]],candidateVersion:'9.319'});
 assert.equal(r.error,'GAS9295_READONLY_WRITER_ACTIVE');assert.equal(r.logs.length,0);
}
{
 const r=await run({hash:{...goodHash,uniqueIds:1}});
 assert.equal(r.error,'GAS9297_READONLY_FINANCIAL_INTEGRITY_UNVERIFIED');assert.equal(r.logs.length,0);assert.equal(r.final,0);
}
{
 const r=await run({mode:'post',final:[[owner(24)]]});
 assert.equal(check(r,{stage:'FINAL_GATE',reason:'GAS9298_LEDGER_VERSION_UNVERIFIED_ACTIVE_WRITER'}).mode,'post');
}
console.log('13 simulated writer evidence cases passed; no network, Sheets writes, or deployment.');
