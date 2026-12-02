#!/usr/bin/env node
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,privateDecrypt,createDecipheriv,constants} from 'node:crypto';
import {sealTradeEvidence,captureTradeEvidence} from './issue734-trade-readback-capture-readonly.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {inspectPhysicalTradeParity,fetchParityOAuth} from './issue734-trade-source-parity-readonly.mjs';
import {composeGas9295CodeMasterReusePreview} from './compose-gas9295-code-master-reuse-preview.mjs';
import {verifyGas9298ReleaseReadOnly} from './gas9298-release-readonly.mjs';
import {inspectTradeV2RevisionResponse,probeTradeHash,reconstructedRawSourceDigest}
 from './issue734-trade-v2-hash-readonly.mjs';

const source=readFileSync('src/web/features/settings/settings_sync.js','utf8');
const extract=name=>{
 const start=source.indexOf('function '+name+'(');
 const end=source.indexOf('\n}',start);
 assert(start>=0&&end>start,'missing browser '+name);
 return source.slice(start,end+2);
};
const ctx=vm.createContext({Number,String,Math,JSON,Error});
vm.runInContext(extract('_tradeV2NormalizeCode')+'\n'
 +extract('_tradeV2BrowserCanonical')+'\n'
 +'globalThis.canonical=_tradeV2BrowserCanonical;',ctx);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const rows=[
 {id:'srv_'+'a'.repeat(32),date:'2026-11-12',tradeType:'buy',
  acct:'ISA',name:'테스트 ETF',code:'005930',qty:5,price:1000,
  assetType:'주식',memo:'',ratio:0,fractionalCash:0},
 {id:'srv_'+'b'.repeat(32),date:'2026-11-13',tradeType:'buy',
  acct:'PENSION',name:'테스트 펀드',code:'F00001',qty:3.5,price:2000,
  assetType:'펀드',memo:''}
];
const canonical=t=>JSON.parse(JSON.stringify(ctx.canonical(t)));
const revision=hash(rows.map(canonical));
const response={status:'ok',tradeLedgerProtocolVersion:2,
 gasVersion:'9.295',ledgerRevision:revision,trades:rows};
const clean=inspectTradeV2RevisionResponse(response);
assert.equal(clean.status,'CONSISTENT');
assert.equal(clean.rows,2);
assert.equal(clean.financeWrites,0);
assert.deepEqual(clean.candidates,{});
assert.equal(JSON.stringify(clean).includes('ISA'),false);
assert.equal(JSON.stringify(clean).includes('005930'),false);
assert.equal(JSON.stringify(clean).includes(revision),false);
const reverse=inspectTradeV2RevisionResponse({...response,
 trades:rows.slice().reverse()});
assert.equal(reverse.status,'CONSISTENT');
assert.equal(reverse.dateOrderInversions,1);
const bad=inspectTradeV2RevisionResponse({...response,
 ledgerRevision:'0'.repeat(64)});
assert.equal(bad.status,'REVISION_DRIFT');
assert.equal(bad.pcCanonicalMatchesGasRevision,false);
assert.equal(bad.financeWrites,0);
// A row with explicit numeric zero (rather than GAS blank) must be
// classified, not silently accepted.
const zeroArray=rows.map(t=>{
 const z=canonical(t);
 z[10]=0;z[11]=0;
 return z;
});
const zeroDiagnostic=inspectTradeV2RevisionResponse({...response,
 ledgerRevision:hash(zeroArray)});
assert.equal(zeroDiagnostic.status,'REVISION_DRIFT');
assert.equal(zeroDiagnostic.candidates.numericZero,true);
assert.throws(()=>inspectTradeV2RevisionResponse({...response,
 trades:[rows[0],rows[0]]}),/READBACK_ID_UNVERIFIED/);
assert.throws(()=>inspectTradeV2RevisionResponse({...response,
 ledgerRevision:'invalid'}),/READBACK_SCHEMA_UNVERIFIED/);
const secret='MOCK_PRIVATE_ACCESS_TOKEN';
const url='https://script.google.com/macros/s/MOCK_DEPLOYMENT/exec';
let calls=0;
const read=await probeTradeHash({url,token:secret,fetchImpl:async(dest,opt)=>{
 calls++;assert.equal(dest,url);assert.equal(opt.method,'POST');
 assert.equal(opt.body.get('action'),'getTrades');
 assert.equal(opt.body.get('accessToken'),secret);
 return {ok:true,json:async()=>response};
}});
assert.equal(calls,1);
assert.equal(read.status,'CONSISTENT');
assert.doesNotMatch(JSON.stringify(read),/MOCK_PRIVATE_ACCESS_TOKEN/);
let previewCalls=0;
const withPreview=await probeTradeHash({
 url,token:secret,includeMigrationPreview:true,
 fetchImpl:async(dest,opt)=>{
  previewCalls++;
  assert.equal(dest,url);
  const action=opt.body.get('action');
  assert.ok(['getTrades','previewTradeLedgerV2Migration'].includes(action));
  if(action==='getTrades')return {ok:true,json:async()=>response};
  return {ok:true,json:async()=>({
   status:'ok',migrationStatus:'READY',tradeLedgerProtocolVersion:2,
   sourceRows:rows.length,assignedIdsNeeded:0,existingIdsPreserved:rows.length,
   sourceDigest:reconstructedRawSourceDigest(rows),
   proposedRevision:revision,migrationApplied:false,financeWrites:0
  })};
 }
});
assert.equal(previewCalls,2);
assert.deepEqual(withPreview.migrationPreview,{
 status:'VERIFIED',sourceRows:2,assignedIdsNeeded:0,existingIdsPreserved:2,
 physicalRevisionMatchesGasGetTrades:true,
 physicalRevisionMatchesPcCanonical:true,rowCountMatchesApi:true,
 rawStringSourceDigestMatches:true,rawStringOptionalZeroMatches:false,
 rawStringStockDefaultMatches:false
});
assert.ok(!JSON.stringify(withPreview).includes(secret));
assert.ok(!JSON.stringify(withPreview).includes(revision));
const badPreview=await probeTradeHash({
 url,token:secret,includeMigrationPreview:true,
 fetchImpl:async(dest,opt)=>({ok:true,json:async()=>opt.body.get('action')==='getTrades'
  ?response:{status:'error',errorCode:'TRADE_MIGRATION_SHEET_WIDTH_INVALID'}})
});
assert.deepEqual(badPreview.migrationPreview,{
 status:'NOT_VERIFIED',errorClass:'TRADE_MIGRATION_SHEET_WIDTH_INVALID'
});
// Actual published GAS canonicalization, including its real digest wrapper.
// The independent physical fixture preserves blank numeric cells exactly.
const published=composeGas9295CodeMasterReusePreview().candidate;
const physical=rows.map(t=>[t.date,t.tradeType,t.acct,t.name,t.code,
 t.qty,t.price,t.assetType,t.memo,'','','','',t.id]);
const preview={status:'ok',sourceRows:physical.length,migrationApplied:false,
 financeWrites:0,sourceDigest:reconstructedRawSourceDigest(rows),proposedRevision:revision};
const parity=inspectPhysicalTradeParity({source:published,physicalRows:physical,
 api:response,preview});
assert.equal(parity.status,'CONSISTENT');
assert.equal(parity.mismatchedRows,0);
const changed=inspectPhysicalTradeParity({source:published,physicalRows:physical,
 api:{...response,trades:[{...rows[0],price:1001},rows[1]]},preview});
assert.equal(changed.status,'EXACT_FIELD_DIVERGENCE');
assert.deepEqual(changed.fieldMismatchCounts,{price:1});
const otherSource=inspectPhysicalTradeParity({source:published,physicalRows:physical,
 api:response,preview:{...preview,sourceDigest:'0'.repeat(64)}});
assert.equal(otherSource.status,'PHYSICAL_SOURCE_NOT_MATCHED');
const digestDrift=inspectPhysicalTradeParity({source:published,physicalRows:physical,
 api:{...response,ledgerRevision:'0'.repeat(64)},preview});
assert.equal(digestDrift.status,'RUNTIME_DIGEST_DIVERGENCE');
for(const output of [parity,changed,otherSource,digestDrift]){
 assert.equal(output.financeWrites,0);
 assert.ok(!JSON.stringify(output).includes(rows[0].name));
 assert.ok(!JSON.stringify(output).includes(rows[0].id));
 assert.ok(!JSON.stringify(output).includes(revision));
}
console.log('PASS issue734 read-only GAS v2 hash comparator and exact source parity');
const mockCredentials=JSON.stringify({client_id:'MOCK_CLIENT',client_secret:'MOCK_SECRET',
 refresh_token:'MOCK_REFRESH'});
await assert.rejects(fetchParityOAuth('',async()=>{throw Error('must not call')}),
 /TRADE_SOURCE_PARITY_OAUTH_CONFIG_INVALID/);
for(const error of ['invalid_grant','invalid_client','unauthorized_client','access_denied']){
 await assert.rejects(fetchParityOAuth(mockCredentials,async()=>
  new Response(JSON.stringify({error,error_description:'PRIVATE_RESPONSE'}),{status:400})),
  e=>e.message==='TRADE_SOURCE_PARITY_OAUTH_'+error.toUpperCase());
}
console.log('PASS safe OAuth failure classification without credential disclosure');
const keys=generateKeyPairSync('rsa',{modulusLength:2048});
const sealed=sealTradeEvidence({api:response,preview},keys.publicKey);
assert.ok(!JSON.stringify(sealed).includes(rows[0].name));
assert.ok(!JSON.stringify(sealed).includes(rows[0].id));
const aes=privateDecrypt({key:keys.privateKey,oaepHash:'sha256',
 padding:constants.RSA_PKCS1_OAEP_PADDING},Buffer.from(sealed.key,'base64'));
const decipher=createDecipheriv('aes-256-gcm',aes,Buffer.from(sealed.iv,'base64'));
decipher.setAAD(Buffer.from('ISSUE734_READBACK_V1'));
decipher.setAuthTag(Buffer.from(sealed.tag,'base64'));
assert.deepEqual(JSON.parse(Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext,'base64')),
 decipher.final()]).toString('utf8')),{api:response,preview});
let captureCalls=[];
const captured=await captureTradeEvidence({url,token:secret,fetchImpl:async(dest,opt)=>{
 const action=opt.body.get('action');captureCalls.push(action);
 return {ok:true,json:async()=>action==='getTrades'?response:preview};
}});
assert.equal(captured.api.trades.length,2);
assert.deepEqual(captureCalls,['previewTradeLedgerV2Migration','getTrades','previewTradeLedgerV2Migration']);
console.log('PASS sealed financial evidence roundtrip and read-only capture');

 // Exercise the actual current release wrapper, not just mock its proof.
 // Physical revision is independent of the reused API response.
{
 const version='9.308';
 const api={...response};delete api.gasVersion;
 const goodPreview={status:'ok',migrationApplied:false,financeWrites:0,
  sourceRows:rows.length,assignedIdsNeeded:0,existingIdsPreserved:rows.length,
  sourceDigest:reconstructedRawSourceDigest(rows),proposedRevision:revision};
 const trigger={hasClose:true,hasWatchdog:true,hasBackfill:true,hasHistoricalBackfill:true,
  hasMidnightBackfill:true,hasIntegrityChange:true,hasIntegrityEdit:true,hasLedgerRebuild:true,
  hasClean:true,hasMortgage:true,hasMorningBackfill:true,
  closeCount:1,watchdogCount:1,backfillCount:1,historicalBackfillCount:1,
  midnightBackfillCount:1,morningBackfillCount:1,hasLegacySplitTriggers:false,
  hasDuplicateCloseTriggers:false,hasDuplicateWatchdogTriggers:false,hasDuplicateBackfillTriggers:false,
  hasDuplicateHistoricalBackfillTriggers:false,hasDuplicateMidnightBackfillTriggers:false,
  hasDuplicateMorningBackfillTriggers:false};
 const healthy={status:'ok',gasVersion:version,automation:{gasVersion:version,
  overallStatus:'WARNING',trigger,pendingKrxCloseDates:[],tradeLedgerWriteUnverified:false,
  pendingTradeSnapshotRebuildFrom:'',tradeSnapshotDeferredCount:0,tradeSnapshotDeferredOldestDate:'',
  tradeSnapshotWorkerLastResult:null,tradeSnapshotWorkerLastBusy:null,
  tradeSnapshotWorkerTriggerAudit:{scope:'CURRENT_USER',visibleCount:1,clockCount:1,nonClockCount:0,unknownCount:0},
  closeRun:{state:'COMPLETE',stage:'COMPLETE'},fundAttempt:{state:'DONE'}}};
 const gate=()=>({status:'ok',gasVersion:version,writerGate:{mode:'OPEN',repairAuthorized:false,
  activeCount:0,activeOwners:[],expiredUnconfirmedCount:0,timeoutRetirementCandidates:0}});
 const busy=(ageMinutes=0)=>{const v=gate();v.writerGate.activeCount=1;
  v.writerGate.activeOwners=[{functionName:'doPost',ageMinutes,terminalReceiptPresent:false,retirementEligible:false}];return v;};
 function scenario({gates=[gate(),gate()],physical=goodPreview,secondApi=api,transportFailure}={}){
  const calls=[],waits=[],reports=[];let gateReads=0,ledgerReads=0;
  const result=verifyGas9298ReleaseReadOnly({url,token:secret,candidateVersion:'9.309',
    delay:async ms=>waits.push(ms),reportBlockedAutomation:x=>reports.push(x),
    fetchImpl:async(dest,opt)=>{
     const action=opt.method==='GET'?new URL(dest).searchParams.get('action'):opt.body.get('action');
     const auth=opt.method==='GET'?new URL(dest).searchParams.get('accessToken'):opt.body.get('accessToken');
     calls.push(action+(auth===secret?'':'_AUTH_PROBE'));
     const failure=transportFailure?.(action,calls);
     if(failure)return failure;
     if(action==='getTrades')return {ok:true,json:async()=>++ledgerReads===1?api:secondApi};
     if(action==='getWriterGateStatus')return {ok:true,json:async()=>gates[Math.min(gateReads++,gates.length-1)]};
     if(action==='getAutomationStatus')return {ok:true,json:async()=>auth===secret?healthy:{status:'error',message:'인증 실패'}};
     if(action==='previewTradeLedgerV2Migration')return {ok:true,json:async()=>physical};
     assert.fail('unexpected action '+action);
    }});
  return {result,calls,waits,reports};
 }
 const normal=scenario();
 const proof=await normal.result;
 assert.equal(proof.tradeV2HashVerified,true);assert.equal(proof.version,version);
 assert.deepEqual(normal.calls,['getTrades','getWriterGateStatus','getAutomationStatus_AUTH_PROBE',
  'getAutomationStatus','previewTradeLedgerV2Migration','getWriterGateStatus']);
 assert.equal(normal.waits.length,0);
 assert.doesNotMatch(JSON.stringify(proof),new RegExp(secret+'|'+revision));
 const changedSameCount=scenario({physical:{...goodPreview,proposedRevision:'0'.repeat(64)}});
 await assert.rejects(changedSameCount.result,/FINANCIAL_INTEGRITY_UNVERIFIED/);
 assert.equal(changedSameCount.calls.filter(x=>x==='getTrades').length,1);
 const recovered=scenario({gates:[busy(),gate(),gate()]});
 assert.equal((await recovered.result).readbackAttempts,2);
 assert.deepEqual(recovered.waits,[45000]);assert.equal(recovered.reports[0].phase,'INITIAL_GATE');
 assert.equal(recovered.calls.filter(x=>x==='getTrades').length,2,'one per fresh proof');
 const stillBusy=scenario({gates:[busy(),busy()]});
 await assert.rejects(stillBusy.result,/WRITER_ACTIVE/);assert.deepEqual(stillBusy.waits,[45000]);
 const stale=scenario({gates:[busy(6)]});
 await assert.rejects(stale.result,/WRITER_ACTIVE/);assert.deepEqual(stale.waits,[]);
 const changedAfterWait=scenario({gates:[busy(),gate(),gate()],secondApi:{...api,ledgerRevision:'0'.repeat(64)}});
 await assert.rejects(changedAfterWait.result,/FINANCIAL_INTEGRITY_UNVERIFIED/);
 assert.equal(changedAfterWait.calls.filter(x=>x==='getTrades').length,2);

 const badBody=(host='script.googleusercontent.com',name='SyntaxError')=>({
  ok:true,status:200,url:'https://'+host+'/private?token=PRIVATE_RESPONSE',
  headers:{get:()=> 'text/html'},json:async()=>{throw Object.assign(Error('PRIVATE_BODY'),{name});}
 });
 const firstLedgerBody=scenario({transportFailure:(action,calls)=>
  action==='getTrades'&&calls.filter(x=>x==='getTrades').length===1?badBody():null});
 assert.equal((await firstLedgerBody.result).readbackAttempts,2);
 assert.deepEqual(firstLedgerBody.waits,[3000]);
 assert.equal(firstLedgerBody.reports[0].action,'getTrades');
 assert.equal(firstLedgerBody.reports[0].phase,'JSON_UNAVAILABLE');
 assert.doesNotMatch(JSON.stringify(firstLedgerBody.reports),/PRIVATE_RESPONSE|PRIVATE_BODY/);
 const finalGateBody=scenario({transportFailure:(action,calls)=>
  action==='getWriterGateStatus'&&calls.filter(x=>x==='getWriterGateStatus').length===2
   ?badBody('script.googleusercontent.com','TimeoutError'):null});
 assert.equal((await finalGateBody.result).readbackAttempts,2);
 assert.deepEqual(finalGateBody.waits,[3000]);
 assert.equal(finalGateBody.reports[0].phase,'BODY_TIMEOUT');
 assert.equal(finalGateBody.calls.filter(x=>x==='getTrades').length,2);
 const repeatBody=scenario({transportFailure:action=>action==='getTrades'?badBody():null});
 await assert.rejects(repeatBody.result,/JSON_UNVERIFIED/);
 assert.deepEqual(repeatBody.waits,[3000]);
 assert.equal(repeatBody.calls.length,2);
 const authPage=scenario({transportFailure:action=>action==='getTrades'?badBody('accounts.google.com'):null});
 await assert.rejects(authPage.result,/JSON_UNVERIFIED/);assert.deepEqual(authPage.waits,[]);
 const driftAfterBody=scenario({secondApi:{...api,ledgerRevision:'0'.repeat(64)},transportFailure:(action,calls)=>
  action==='getWriterGateStatus'&&calls.filter(x=>x==='getWriterGateStatus').length===2?badBody():null});
 await assert.rejects(driftAfterBody.result,/FINANCIAL_INTEGRITY_UNVERIFIED/);
 assert.deepEqual(driftAfterBody.waits,[3000]);
 console.log('GAS9309 read-only body recovery PASS: bounded full proof, no auth/hash bypass');
 console.log('GAS9309 preflight single ledger read + independent physical parity + bounded initial busy recheck PASS');
}

