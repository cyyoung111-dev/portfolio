import {isolateGasBusinessLogic} from './gas-business-fixture.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import YAML from 'yaml';
import {
  parseDates, validateWebAppUrl, summarizeKrxSource,
  buildSafeRequest, readGasAction, runDiagnosis as rawRunDiagnosis, summarizeOfficialCloses,
} from './diagnose-krx-operational.mjs';
const AUTH_PROBE='KRX_READ_ONLY_AUTH_PROBE_20261014';
// Simulate an authenticated GAS endpoint for all normal test fixtures.
const runDiagnosis=args=>rawRunDiagnosis({...args,fetchImpl:(url,opts)=>{
  if(opts.body?.get('accessToken')===AUTH_PROBE)
    return Promise.resolve({ok:true,json:async()=>({status:'error',message:'인증 실패'})});
  return args.fetchImpl(url,opts);
}});

assert.deepEqual(parseDates('2026-10-07,2026-10-08'),['2026-10-07','2026-10-08']);
assert.throws(()=>parseDates('2026-02-30'),/INVALID_DATE/);
assert.throws(()=>parseDates('2026-10-08,2026-10-08'),/INVALID_DATES/);
assert.throws(()=>parseDates('2026-10-07,'),/INVALID_DATES/);
assert.throws(()=>parseDates(',2026-10-08'),/INVALID_DATES/);
assert.throws(()=>parseDates('2026-10-08,2026-10-07,2026-10-06,2026-10-05,2026-10-04,2026-10-03,2026-10-02,2026-10-01'),/INVALID_DATES/);
assert.equal(validateWebAppUrl('https://script.google.com/macros/s/Abcd/exec'),'https://script.google.com/macros/s/Abcd/exec');
for(const u of ['http://script.google.com/macros/s/x/exec','https://evil.example/path',
  'https://u:p@script.google.com/macros/s/x/exec',
  'https://script.google.com/macros/s/x/dev','https://script.google.com/macros/s/x/exec?token=abc'])
  assert.throws(()=>validateWebAppUrl(u),/INVALID_WEB_APP_URL/);
assert.throws(()=>buildSafeRequest('saveSnapshot','','dont-log-this'),/FORBIDDEN_ACTION/);
const key='test-token-never-log-this';
const params=buildSafeRequest('getKrxSourceDiagnostics','2026-10-08',key);
assert.equal(params.get('action'),'getKrxSourceDiagnostics');
assert.equal(params.get('date'),'2026-10-08');
assert.equal(params.get('accessToken'),key);
const closeParams=buildSafeRequest('getKrxOfficialStockCloses','2026-10-08',key);
assert.equal(closeParams.get('codes'),'005930,000660');
assert.throws(()=>buildSafeRequest('getKrxOfficialStockCloses','',key),/INVALID_DATE/);
const closePayload=date=>({status:'ok',requestedDate:date,closes:Object.fromEntries(
 ['005930','000660'].map((code,index)=>[code,{code,price:100000+index*100000,
 requestedDate:date,usedDate:date,source:'KRX_OFFICIAL',providerSource:'KRX'}]))});
assert.equal(summarizeOfficialCloses(closePayload('2026-10-08'),'2026-10-08').healthy,true);
assert.equal(summarizeOfficialCloses({...closePayload('2026-10-08'),
 closes:{'005930':closePayload('2026-10-08').closes['005930']}},'2026-10-08').healthy,false);
assert.equal(summarizeOfficialCloses({...closePayload('2026-10-08'),
 closes:{'005930':{...closePayload('2026-10-08').closes['005930'],usedDate:'2026-10-07'},
 '000660':closePayload('2026-10-08').closes['000660']}},'2026-10-08').healthy,false);
assert.throws(()=>summarizeOfficialCloses({status:'ok',requestedDate:'2026-10-08',closes:[]},'2026-10-08'),/INVALID_STOCK_RESPONSE/);

// Missing repo secret or rejected GAS bearer token are different from a KRX
// provider outage: fail before hitting the KRX market endpoints.
await assert.rejects(()=>runDiagnosis({
  url:'https://script.google.com/macros/s/Abcd/exec',token:'',
  dates:'2026-10-08',fetchImpl:async()=>{throw new Error('SHOULD_NOT_FETCH');},
}),/GAS_ACCESS_TOKEN_NOT_CONFIGURED/);
await assert.rejects(()=>runDiagnosis({
  url:'https://script.google.com/macros/s/Abcd/exec',token:'invalid-placeholder',
  dates:'2026-10-08',fetchImpl:async()=>({ok:true,json:async()=>({status:'error',message:'인증 실패'})}),
}),/GAS_ACCESS_DENIED/);
await assert.rejects(()=>rawRunDiagnosis({
  url:'https://script.google.com/macros/s/Abcd/exec',token:'set-but-unprotected',
  dates:'2026-10-08',
  fetchImpl:async()=>({ok:true,json:async()=>({status:'ok',gasVersion:'9.192',
    settings:{apiKeyStatus:{requestAuthenticationEnabled:false}}})}),
}),/GAS_AUTHENTICATION_DISABLED/,'Configured repo secret must not mask public GAS deployment');
const markers=[
 {market:'KOSPI',httpStatus:200,rows:900,exactDateRows:900,parseStatus:'ROWS'},
 {market:'KOSDAQ',httpStatus:200,rows:1200,exactDateRows:1200,parseStatus:'ROWS'},
 {market:'ETF',httpStatus:200,rows:1400,exactDateRows:1400,parseStatus:'ROWS'},
];
const completedCoverage={
  status:'OK',expectedHeldCodes:2,expectedStock:2,expectedEtf:0,
  priceHistoryRows:2,officialExactDateCodes:2,nonOfficialHeldCodes:0,
  missingOfficialCodes:0,snapshotRows:2,snapshotHeldCodes:2,
  missingSnapshotCodes:0,queuedForBackfill:false
};
const payload=date=>({status:'ok',requestedDate:date,keyConfigured:true,networkStatus:'RECEIVED',
 markets:markers,storedCoverage:completedCoverage});
const health=summarizeKrxSource(payload('2026-10-08'),'2026-10-08');
assert.equal(health.healthy,true);
for (const stored of [
  undefined, {status:'READ_FAILED'}, {status:'SHEET_MISSING'},
  {status:'MASTER_EMPTY'},
  {...completedCoverage,missingOfficialCodes:1,officialExactDateCodes:1},
  {...completedCoverage,missingSnapshotCodes:1,snapshotHeldCodes:1},
  {...completedCoverage,queuedForBackfill:true},
]) {
  assert.equal(summarizeKrxSource({...payload('2026-10-08'),storedCoverage:stored},
    '2026-10-08').healthy,false,
    'verified KRX market API alone cannot pass with failed/partial/queued storage coverage');
}
assert.equal(summarizeKrxSource({...payload('2026-10-08'),
  storedCoverage:{...completedCoverage,expectedHeldCodes:0,expectedStock:0,
    officialExactDateCodes:0,snapshotHeldCodes:0,priceHistoryRows:0,snapshotRows:0}},
    '2026-10-08').healthy,true,
  'no domestic holdings and no missing storage is a healthy completed coverage state');
const legacyRowsOnly = markers.map(({exactDateRows, ...item})=>item);
const legacyHealth = summarizeKrxSource({...payload('2026-10-08'), markets:legacyRowsOnly},'2026-10-08');
assert.equal(legacyHealth.healthy,false,
  'Legacy HTTP200 generic rows are not proof of exact requested BAS_DD');
assert.deepEqual(legacyHealth.reachableMarkets.map(x=>x.reachable),[false,false,false]);
const mixedLegacy = summarizeKrxSource({...payload('2026-10-08'),
  markets:[markers[0], legacyRowsOnly[1], markers[2]]},'2026-10-08');
assert.equal(mixedLegacy.healthy,false,'one unverified legacy market must fail overall');
assert.equal(mixedLegacy.reachableMarkets[1].reachable,false);
assert.equal(health.credentialSource,'UNKNOWN','legacy GAS does not advertise auth-slot provenance');
const authShadow=summarizeKrxSource({...payload('2026-10-08'),
 credentialSource:'krx_auth_key',alternativeConfigured:true,
 alternateProbe:{httpStatus:200,hasRows:true},
 markets:markers.map(x=>({...x,httpStatus:401,rows:0,exactDateRows:0,parseStatus:'NOT_PARSED'}))},'2026-10-08');
assert.equal(authShadow.healthy,false,'authenticated alternate probe does not validate active data');
assert.equal(authShadow.credentialSource,'krx_auth_key');
assert.equal(authShadow.alternativeConfigured,true);
assert.equal(authShadow.alternateProbe.hasRows,true);
assert.ok(!JSON.stringify(authShadow).includes('accessToken'));
// Per-service KRX approval is not one boolean per credential. An exact-date
// alternate approval on KOSPI does not prove the separate ETF/KOSDAQ product.
const storedCoverage={
  status:'OK',expectedHeldCodes:37,expectedStock:16,expectedEtf:21,
  priceHistoryRows:2,officialExactDateCodes:0,nonOfficialHeldCodes:0,
  missingOfficialCodes:37,snapshotRows:0,snapshotHeldCodes:0,
  missingSnapshotCodes:37,queuedForBackfill:true
};
const deniedMarkets=[
  {market:'KOSPI',httpStatus:401,rows:0,exactDateRows:0,parseStatus:'NOT_PARSED'},
  {market:'KOSDAQ',httpStatus:403,rows:0,exactDateRows:0,parseStatus:'NOT_PARSED'},
  {market:'ETF',httpStatus:200,rows:1400,exactDateRows:1400,parseStatus:'ROWS'}
];
const partialApproval=summarizeKrxSource({...payload('2026-10-08'),
  markets:deniedMarkets,credentialSource:'krx_auth_key',alternativeConfigured:true,
  alternateProbes:[
    {market:'KOSPI',httpStatus:200,rows:900,exactDateRows:900,parseStatus:'ROWS',hasRows:true},
    {market:'KOSDAQ',httpStatus:403,rows:0,exactDateRows:0,parseStatus:'NOT_PARSED',hasRows:false}
  ],storedCoverage},'2026-10-08');
assert.equal(partialApproval.healthy,false,'KOSDAQ rejection is not masked by other approved services');
assert.deepEqual(partialApproval.reachableMarkets.map(x=>x.reachable),[true,false,true]);
assert.equal(partialApproval.alternateProbes.length,2);
assert.deepEqual(partialApproval.storedCoverage,storedCoverage);
assert.equal(partialApproval.storedCoverage.missingOfficialCodes,37);
const allApproved=summarizeKrxSource({...payload('2026-10-08'),
  markets:deniedMarkets,
  alternateProbes:partialApproval.alternateProbes.map(x=>x.market==='KOSDAQ'
    ?{...x,httpStatus:200,rows:1200,exactDateRows:1200,parseStatus:'ROWS',hasRows:true}:x)
},'2026-10-08');
assert.equal(allApproved.healthy,true,'each market approved for exact date via primary OR alternate');
assert.equal(summarizeKrxSource({...payload('2026-10-08'),
  markets:markers.map(x=>({...x,exactDateRows:0}))},'2026-10-08').healthy,false,
  'HTTP200 rows of another session do not prove requested close');
assert.throws(()=>summarizeKrxSource({...payload('2026-10-08'),
  markets:[{...markers[0],exactDateRows:901},markers[1],markers[2]]},'2026-10-08'),
  /INVALID_MARKET_RESPONSE/,'exact-date count cannot exceed all rows');
assert.ok(!JSON.stringify(partialApproval).includes('SECRET_'));

assert.deepEqual(health.markets.map(x=>x.market),['KOSPI','KOSDAQ','ETF']);
assert.ok(!JSON.stringify(health).includes(key));
assert.equal(summarizeKrxSource({...payload('2026-10-08'),markets:markers.map(x=>x.market==='ETF'
 ?{...x,httpStatus:401,parseStatus:'NOT_PARSED',rows:0,exactDateRows:0}:x)},'2026-10-08').healthy,false);
assert.equal(summarizeKrxSource({status:'ok',requestedDate:'2026-10-08',keyConfigured:false,markets:[]},'2026-10-08').healthy,false);
assert.throws(()=>summarizeKrxSource({...payload('2026-10-08'),markets:[markers[0],markers[0],markers[2]]},'2026-10-08'),/INVALID_MARKET_LIST/);
assert.throws(()=>summarizeKrxSource({...payload('2026-10-08'),markets:[null,markers[1],markers[2]]},'2026-10-08'),/INVALID_MARKET_LIST/,
 'malformed market elements must be classified, not trigger unhandled exceptions');
assert.throws(()=>summarizeKrxSource({...payload('2026-10-08'),markets:[{...markers[0],rows:-1},markers[1],markers[2]]},'2026-10-08'),/INVALID_MARKET_RESPONSE/);
assert.throws(()=>summarizeKrxSource(payload('2026-10-07'),'2026-10-08'),/INVALID_SOURCE_RESPONSE/);

// Codex P2: GAS networkStatus FETCH_FAILED returns status:ok and markets:[]. Preserve the cause.
const failedSource={status:'ok',requestedDate:'2026-10-08',keyConfigured:true,
 networkStatus:'FETCH_FAILED',markets:[],message:'KRX 네트워크 요청 실패'};
const failedSummary=summarizeKrxSource(failedSource,'2026-10-08');
assert.equal(failedSummary.networkStatus,'FETCH_FAILED','GAS fetchAll timeout must not become INVALID_MARKET_LIST');
assert.equal(failedSummary.healthy,false);
assert.deepEqual(failedSummary.markets.map(x=>x.httpStatus),[0,0,0]);
const partialNetwork=summarizeKrxSource({...failedSource,markets:[markers[0]]},'2026-10-08');
assert.equal(partialNetwork.networkStatus,'FETCH_FAILED');
assert.equal(partialNetwork.healthy,false);
assert.deepEqual(partialNetwork.markets.map(x=>x.httpStatus),[200,0,0]);
assert.throws(()=>summarizeKrxSource({...failedSource,markets:[markers[0],markers[0]]},'2026-10-08'),/INVALID_MARKET_LIST/);
assert.equal(summarizeKrxSource({...payload('2026-10-08'),networkStatus:'FETCH_FAILED'},'2026-10-08').healthy,false,
 'fetchAll failure cannot be marked healthy even with three individually valid market rows');
assert.ok(!JSON.stringify(failedSummary).includes('네트워크 요청'));
assert.equal(summarizeKrxSource({status:'ok',requestedDate:'2026-10-08',
 keyConfigured:false,markets:[]},'2026-10-08').networkStatus,'NOT_CONFIGURED');
assert.throws(()=>summarizeKrxSource({status:'ok',requestedDate:'2026-10-08',
 keyConfigured:true,networkStatus:'RECEIVED',markets:[]},'2026-10-08'),/INVALID_MARKET_LIST/);
const networkDiag=await runDiagnosis({
 url:'https://script.google.com/macros/s/Abcd/exec',
 token:key,dates:'2026-10-08',
 fetchImpl:async(url,opts)=>({ok:true,json:async()=>opts.body.get('action')==='getAutomationStatus'
  ?{status:'ok',gasVersion:'9.192',settings:{apiKeyStatus:{requestAuthenticationEnabled:true}}}:opts.body.get('action')==='getKrxOfficialStockCloses'
    ?closePayload('2026-10-08'):failedSource}),
});
assert.equal(networkDiag.healthy,false);
assert.equal(networkDiag.reports[0].networkStatus,'FETCH_FAILED');

assert.throws(()=>buildSafeRequest('getSettings','',key),/FORBIDDEN_ACTION/);
assert.throws(()=>buildSafeRequest('getAutomationStatus','',key),/FORBIDDEN_ACTION/);
const called=[];
const fakeFetch=async(url,opts)=>{
  called.push({url,action:opts.body.get('action'),date:opts.body.get('date')});
  assert.equal(opts.method,'POST');
  assert.equal(opts.headers['content-type'],'application/x-www-form-urlencoded;charset=UTF-8');
  assert.equal(opts.body.get('accessToken'),key);
  return {ok:true,json:async()=>opts.body.get('action')==='getAutomationStatus'
    ?{status:'ok',gasVersion:'9.192',settings:{apiKeyStatus:{requestAuthenticationEnabled:true}}}:opts.body.get('action')==='getKrxOfficialStockCloses'
      ?closePayload(opts.body.get('date')):payload(opts.body.get('date'))};
};
const report=await runDiagnosis({
  url:'https://script.google.com/macros/s/Abcd/exec',
  token:key,dates:'2026-10-07,2026-10-08',fetchImpl:fakeFetch,
});
assert.equal(report.mode,'READ_ONLY');
assert.equal(report.verifiedContract,'KRX_SOURCE_READ_ONLY');
assert.equal(report.healthy,true);
assert.ok(report.reports.every(item=>item.stockCloses?.healthy),
 'Source rows and exact-date stock code match must both pass');
const sourceOnly=await runDiagnosis({
  url:'https://script.google.com/macros/s/Abcd/exec',token:key,dates:'2026-10-08',
  fetchImpl:async(url,opts)=>({ok:true,json:async()=>opts.body.get('action')==='getAutomationStatus'
    ?{status:'ok',gasVersion:'9.192',settings:{apiKeyStatus:{requestAuthenticationEnabled:true}}}:opts.body.get('action')==='getKrxOfficialStockCloses'
      ?{status:'ok',requestedDate:'2026-10-08',closes:{}}
      :payload('2026-10-08')}),
});
assert.equal(sourceOnly.reports[0].networkStatus,'RECEIVED');
assert.equal(sourceOnly.reports[0].stockCloses.healthy,false);
assert.equal(sourceOnly.healthy,false,
 'Official market HTTP 200 with no matched closes is not operationally healthy');
assert.deepEqual(called.map(x=>[x.action,x.date]),[
 ['getKrxSourceDiagnostics','2026-10-07'],
 ['getKrxOfficialStockCloses','2026-10-07'],
 ['getKrxSourceDiagnostics','2026-10-08'],
 ['getKrxOfficialStockCloses','2026-10-08'],
]);
assert.ok(!JSON.stringify(report).includes(key));
// Multi-day report must preserve 10/07 results even if 10/08 GAS request fails.
const continued=await runDiagnosis({
 url:'https://script.google.com/macros/s/Abcd/exec', token:key,
 dates:'2026-10-07,2026-10-08',
 fetchImpl:async(url,opts)=>{
  if(opts.body.get('action')==='getAutomationStatus')
   return {ok:true,json:async()=>({status:'ok',gasVersion:'9.192',settings:{apiKeyStatus:{requestAuthenticationEnabled:true}}})};
  if(opts.body.get('date')==='2026-10-07')
   return {ok:false,status:403};
  return {ok:true,json:async()=>opts.body.get('action')==='getKrxOfficialStockCloses'
   ?closePayload('2026-10-08'):payload('2026-10-08')};
 },
});
assert.equal(continued.reports.length,2,'GAS per-day failures must not abort other dates');
assert.equal(continued.reports[0].errorCode,'KRX_DIAG_GAS_HTTP_403');
assert.equal(continued.reports[0].healthy,false);
assert.equal(continued.reports[1].healthy,true);
assert.equal(continued.reports[1].stockCloses.healthy,true);
assert.equal(continued.healthy,false);
assert.equal(continued.reports[0].networkStatus,'GAS_REQUEST_FAILED');
assert.ok(!JSON.stringify(continued).includes(key));
const brokenStructure=await runDiagnosis({
 url:'https://script.google.com/macros/s/Abcd/exec',token:key,dates:'2026-10-08',
 fetchImpl:async(url,opts)=>({ok:true,json:async()=>opts.body.get('action')==='getAutomationStatus'
  ?{status:'ok',gasVersion:'9.192',settings:{apiKeyStatus:{requestAuthenticationEnabled:true}}}
  :{status:'ok',requestedDate:'2026-10-08',keyConfigured:true,networkStatus:'RECEIVED',markets:[]}}),
});
assert.equal(brokenStructure.reports[0].networkStatus,'INVALID_RESPONSE');
assert.equal(brokenStructure.reports[0].errorCode,'KRX_DIAG_INVALID_MARKET_LIST');
await assert.rejects(()=>readGasAction('https://script.google.com/macros/s/Abcd/exec',
 'getKrxSourceDiagnostics','2026-10-08',key,async()=>({ok:false,status:403})),/GAS_HTTP_403/);
await assert.rejects(()=>readGasAction('https://script.google.com/macros/s/Abcd/exec',
 'getKrxSourceDiagnostics','2026-10-08',key,async()=>{throw new Error('SECRET '+key)}),/FETCH_FAILED/);

const continuedOnTimeout=await runDiagnosis({
  url:'https://script.google.com/macros/s/Abcd/exec',token:key,
  dates:'2026-10-12,2026-10-13',
  fetchImpl:async(_url,opts)=>{
    const d=opts.body.get('date');
    if(d==='2026-10-12')throw new Error('sensitive transport detail');
    return {ok:true,json:async()=>opts.body.get('action')==='getKrxOfficialStockCloses'
      ?closePayload(d):payload(d)};
  },
});
assert.equal(continuedOnTimeout.reports.length,2);
assert.equal(continuedOnTimeout.reports[0].errorCode,'KRX_DIAG_FETCH_FAILED');
assert.equal(continuedOnTimeout.reports[1].healthy,true);
assert.ok(!JSON.stringify(continuedOnTimeout).includes('sensitive transport detail'));

console.log('KRX authenticated production diagnostic is read-only and sanitized: PASS');


import { runBackfillStatus, summarizeBackfillStatus, summarizeCloseStatus, classifyBackfillFailure } from './diagnose-backfill-status.mjs';
const statusFixture=()=>({status:'ok',gasVersion:'9.224',automation:{
  gasVersion:'9.224',overallStatus:'WARNING',
  trigger:{
    hasClose:true,hasWatchdog:true,hasBackfill:true,hasHistoricalBackfill:true,
    hasMidnightBackfill:true,hasIntegrityChange:true,hasClean:true,hasMortgage:true,
    closeCount:1,watchdogCount:1,backfillCount:1,
    historicalBackfillCount:1,midnightBackfillCount:1,
    hasDuplicateCloseTriggers:false,hasDuplicateWatchdogTriggers:false,
    hasDuplicateBackfillTriggers:false,hasDuplicateHistoricalBackfillTriggers:false,
    hasDuplicateMidnightBackfillTriggers:false,hasLegacySplitTriggers:false
  },
  pendingKrxCloseDates:['2026-10-08','2026-10-12','2026-10-13'],
  officialKrxPriceHistoryLastDate:'2026-10-08',snapshotLastDate:'2026-10-08',
  priceHistoryLastDate:'2026-10-14',
  backfillLastResult:{runDate:'2026-10-14',checkedAt:1791961200000,
    result:{attempted:true,ok:false,date:'2026-10-13',remaining:3,
      error:'private account and holdings must not be logged'}},
  historicalBackfillLastResult:null,
  secretValue:'must never be serialized'
}});
const statusSample=summarizeBackfillStatus(statusFixture());
assert.equal(statusSample.mode,'READ_ONLY');
assert.equal(statusSample.triggerReady,false);
assert.equal(statusSample.gasVersionReady,false,
  'legacy GAS without 08:45 writer must fail the readiness gate');
assert.equal(statusSample.pendingCount,3);
assert.deepEqual(statusSample.pendingDates,['2026-10-08','2026-10-12','2026-10-13']);
assert.equal(statusSample.latestBackfill.ok,false);
assert.equal(statusSample.latestBackfill.targetDate,'2026-10-13');

assert.equal(statusSample.latestBackfill.failureClass,'OTHER_UNCLASSIFIED');
assert.equal(statusSample.fundWarningClass,'NONE');
for(const [warning,expected] of [
 ['F00001 부분 완료 | PRIVATE_HOLDING_314','PARTIAL_FUND_VALUATION'],
 ['F00002 NAV 미확보 - PRIVATE_HOLDING_314','NAV_PUBLICATION_OR_INPUT_PENDING'],
 ['Snapshot 보호 충돌: PRIVATE_HOLDING_314','SNAPSHOT_PROTECTED'],
 ['UNKNOWN PRIVATE_HOLDING_314','UNCLASSIFIED']
]) {
 const sample=statusFixture();
 sample.automation.fundLastWarning=warning;
 const summary=summarizeBackfillStatus(sample);
 assert.equal(summary.fundWarningClass,expected);
 assert.doesNotMatch(JSON.stringify(summary),/PRIVATE_HOLDING_314/,
  'Never log persisted GAS free-form fund warning text');
}
for(const [input,expected] of [
  ['BACKFILL_PERSISTED_VERIFICATION_FAILED:SNAPSHOT_DATE_INVALID','SAVED_SNAPSHOT_DATE_INVALID'],
  ['BACKFILL_PERSISTED_VERIFICATION_FAILED:SNAPSHOT_CONFLICT','SAVED_SNAPSHOT_INTEGRITY_FAILED'],
  ['BACKFILL_PERSISTED_VERIFICATION_FAILED:OFFICIAL_KRX','SAVED_KRX_OR_SNAPSHOT_PROOF_FAILED'],
  ['BACKFILL_RECONCILIATION_FAILED','CLOSE_RECONCILIATION_FAILED'],
  ['TARGET_BACKUP_FAILED','BACKUP_SAFETY_FAILED'],
  ['백필 PRICE 저장 성공을 확인하지 못해 대상 날짜를 보존합니다.','PRICE_WRITE_NOT_CONFIRMED'],
  ['KRX missing exact-date held code private 123','KRX_PRICE_SOURCE_OR_COVERAGE'],
  ['SNAPSHOT write private account 123','SNAPSHOT_SAVE_OR_PROOF'],
  ['LOCK unavailable private 123','LEASE_OR_WRITER_CONFLICT'],
  ['NAV expected missing private 123','FUND_OR_NAV_PRECONDITION'],
  ['sensitive account and number 123','OTHER_UNCLASSIFIED']
]) {
  const summary=classifyBackfillFailure({attempted:true,ok:false,error:input});
  assert.equal(summary,expected);
  assert.doesNotMatch(summary,/private|account|123|token/i,
    'must never print any raw backfill error');
}
assert.equal(classifyBackfillFailure({attempted:false,ok:false,error:'secret'}),null);
assert.equal(classifyBackfillFailure({attempted:true,ok:true,error:'secret'}),null);
assert.equal(classifyBackfillFailure({attempted:true,ok:false}),'DETAIL_NOT_EXPOSED');

assert.doesNotMatch(JSON.stringify(statusSample),/private account|secretValue|must never/);
let statusRequests=[];
const statusResult=await runBackfillStatus({
  url:'https://script.google.com/macros/s/Abcd/exec',token:key,
  fetchImpl:async(_,options)=>{
    statusRequests.push(options);
    assert.equal(options.method,'POST');
    assert.equal(options.body.get('action'),'getAutomationStatus');
    assert.equal(options.body.has('apply'),false);
    return {ok:true,json:async()=>options.body.get('accessToken')===key
      ?statusFixture():{status:'error',message:'인증 실패'}};
  }
});
assert.equal(statusRequests.length,2,'negative auth proof followed by one real read-only status');
assert.equal(statusResult.triggerReady,false);
assert.ok(!JSON.stringify(statusResult).includes(key));
const v9235=statusFixture();
v9235.gasVersion='9.235';v9235.automation.gasVersion='9.235';
Object.assign(v9235.automation.trigger,{
  hasMorningBackfill:true,morningBackfillCount:1,
  hasDuplicateMorningBackfillTriggers:false
});
assert.equal(summarizeBackfillStatus(v9235).triggerReady,true);
assert.equal(summarizeBackfillStatus(v9235).gasVersionReady,true);
const noMorning=structuredClone(v9235);
noMorning.automation.trigger.hasMorningBackfill=false;
noMorning.automation.trigger.morningBackfillCount=0;
assert.equal(summarizeBackfillStatus(noMorning).triggerReady,false);
assert.deepEqual(summarizeBackfillStatus(noMorning).triggerMissing,['hasMorningBackfill']);
const dupMorning=structuredClone(v9235);
dupMorning.automation.trigger.morningBackfillCount=2;
dupMorning.automation.trigger.hasDuplicateMorningBackfillTriggers=true;
assert.equal(summarizeBackfillStatus(dupMorning).triggerReady,false);
assert.deepEqual(summarizeBackfillStatus(dupMorning).duplicateTriggerFlags,
  ['hasDuplicateMorningBackfillTriggers']);
const malformedMorning=structuredClone(v9235);
delete malformedMorning.automation.trigger.morningBackfillCount;
assert.throws(()=>summarizeBackfillStatus(malformedMorning),/BAD_TRIGGER/);
const latest=statusFixture();
latest.gasVersion='9.237';latest.automation.gasVersion='9.237';
Object.assign(latest.automation.trigger,{hasMorningBackfill:true,
  morningBackfillCount:1,hasDuplicateMorningBackfillTriggers:false,
  hasIntegrityEdit:true,hasLedgerRebuild:true});
latest.automation.pendingTradeSnapshotRebuildFrom='2026-06-05';
latest.automation.tradeLedgerWriteUnverified=false;
const pendingProof=summarizeBackfillStatus(latest);
assert.equal(pendingProof.pendingTradeSnapshotRebuildFrom,'2026-06-05');
assert.equal(pendingProof.tradeLedgerWriteUnverified,false);
// v9.238 exposes proof of actual worker execution, not just trigger install.
const workerLive=structuredClone(latest);
workerLive.gasVersion='9.238';workerLive.automation.gasVersion='9.238';
workerLive.automation.tradeSnapshotDeferredCount=2;
workerLive.automation.tradeSnapshotDeferredOldestDate='2025-12-31';
workerLive.automation.tradeSnapshotWorkerLastResult={
  status:'PENDING',at:'2026-10-19T08:50:00.000Z',
  processed:0,deferred:2,blockedDate:'',sourceCheck:'UNCHANGED',
  secret:'PRIVATE_ACCOUNT_VALUE'
};
const workerSummary=summarizeBackfillStatus(workerLive);
assert.equal(workerSummary.tradeSnapshotDeferredCount,2);
assert.equal(workerSummary.tradeSnapshotDeferredOldestDate,'2025-12-31');
assert.equal(workerSummary.tradeSnapshotWorkerLastResult.status,'PENDING');
assert.equal(workerSummary.tradeSnapshotWorkerLastResult.processed,0);
assert.equal(workerSummary.tradeSnapshotWorkerLastResult.at,'2026-10-19T08:50:00.000Z');
assert.doesNotMatch(JSON.stringify(workerSummary),/PRIVATE_ACCOUNT_VALUE/,
  'worker proof must never leak source payload extensions');
for(const [change,expect] of [
  [x=>{delete x.automation.tradeSnapshotDeferredCount},'BAD_DEFERRED_COUNT'],
  [x=>{x.automation.tradeSnapshotDeferredOldestDate='2026-99-99'},'BAD_DATE'],
  [x=>{x.automation.tradeSnapshotDeferredCount=0},'BAD_DEFERRED_DATE'],
  [x=>{x.automation.tradeSnapshotWorkerLastResult.status='PRIVATE'},'BAD_LEDGER_WORKER_CHECKPOINT'],
  [x=>{x.automation.tradeSnapshotWorkerLastResult.at='not-a-timestamp'},'BAD_LEDGER_WORKER_CHECKPOINT'],
  [x=>{x.automation.tradeSnapshotWorkerLastResult.processed=400},'BAD_LEDGER_WORKER_CHECKPOINT'],
]) {
  const altered=structuredClone(workerLive);change(altered);
  assert.throws(()=>summarizeBackfillStatus(altered),new RegExp(expect));
}
// v9.239: worker RUNNING is written before any sheet I/O; a separate BUSY
// record cannot overwrite an executing worker's last attempt checkpoint.
const workerEntry=structuredClone(workerLive);
workerEntry.gasVersion='9.239';
workerEntry.automation.gasVersion='9.239';
workerEntry.automation.tradeSnapshotWorkerLastResult={
  status:'RUNNING',at:'2026-10-19T08:51:00.000Z',
  processed:0,deferred:0,blockedDate:'',sourceCheck:''
};
workerEntry.automation.tradeSnapshotWorkerLastBusy={
  status:'BUSY',at:'2026-10-19T08:52:00.000Z',
  sensitive:'SECRET_LEDGER'
};
const workerEntryStatus=summarizeBackfillStatus(workerEntry);
assert.equal(workerEntryStatus.tradeSnapshotWorkerLastResult.status,'RUNNING');
assert.equal(workerEntryStatus.tradeSnapshotWorkerLastBusy.status,'BUSY');
assert.equal(workerEntryStatus.tradeSnapshotWorkerLastBusy.at,'2026-10-19T08:52:00.000Z');
assert.doesNotMatch(JSON.stringify(workerEntryStatus),/SECRET_LEDGER/);
const invalidBusy=structuredClone(workerEntry);
invalidBusy.automation.tradeSnapshotWorkerLastBusy.at='INVALID';
assert.throws(()=>summarizeBackfillStatus(invalidBusy),/BAD_LEDGER_WORKER_BUSY/);
const invalidPhase=structuredClone(workerEntry);
invalidPhase.automation.tradeSnapshotWorkerLastResult.status='SECRET';
assert.throws(()=>summarizeBackfillStatus(invalidPhase),/BAD_LEDGER_WORKER_CHECKPOINT/);
const workerNeverRun=structuredClone(workerLive);
workerNeverRun.automation.tradeSnapshotDeferredCount=0;
workerNeverRun.automation.tradeSnapshotDeferredOldestDate='';
workerNeverRun.automation.tradeSnapshotWorkerLastResult=null;
assert.equal(summarizeBackfillStatus(workerNeverRun).tradeSnapshotWorkerLastResult,null);
const unsafeLedger=structuredClone(latest);
unsafeLedger.automation.tradeLedgerWriteUnverified=true;
assert.equal(summarizeBackfillStatus(unsafeLedger).tradeLedgerWriteUnverified,true);
assert.equal(pendingProof.triggerReady,true);
const missingLedger=structuredClone(latest);
delete missingLedger.automation.trigger.hasLedgerRebuild;
assert.throws(()=>summarizeBackfillStatus(missingLedger),/BAD_TRIGGER/);
const malformedLedgerDate=structuredClone(latest);
malformedLedgerDate.automation.pendingTradeSnapshotRebuildFrom='2026-99-99';
assert.throws(()=>summarizeBackfillStatus(malformedLedgerDate),/BAD_DATE/);
latest.automation.historical2310Checkpoint={runDate:'2026-10-18',
  startedAt:1792280000000,finishedAt:1792280001000,state:'DEFERRED',
  attempted:false,ok:null,deferred:true,reason:'BACKFILL_BUSY',secret:'PRIVATE'};
latest.automation.historical0030Checkpoint={runDate:'2026-10-19',
  startedAt:1792290000000,finishedAt:null,state:'RUNNING',
  attempted:false,ok:null,deferred:false,reason:'STARTED'};
assert.equal(summarizeBackfillStatus(latest).historical2310.reason,'BACKFILL_BUSY');
assert.equal(summarizeBackfillStatus(latest).historical0030.state,'RUNNING');
assert.doesNotMatch(JSON.stringify(summarizeBackfillStatus(latest)),/PRIVATE/);
const badCheckpoint=structuredClone(latest);
badCheckpoint.automation.historical0030Checkpoint.reason='PRIVATE';
assert.throws(()=>summarizeBackfillStatus(badCheckpoint),/BAD_HISTORICAL_CHECKPOINT/);
const statusNoMidnight=statusFixture();
statusNoMidnight.automation.trigger.hasMidnightBackfill=false;
statusNoMidnight.automation.trigger.midnightBackfillCount=0;
assert.equal(summarizeBackfillStatus(statusNoMidnight).triggerReady,false);
assert.deepEqual(summarizeBackfillStatus(statusNoMidnight).triggerMissing,['hasMidnightBackfill']);
const statusDuplicate=statusFixture();
statusDuplicate.automation.trigger.backfillCount=2;
statusDuplicate.automation.trigger.hasDuplicateBackfillTriggers=true;
assert.equal(summarizeBackfillStatus(statusDuplicate).triggerReady,false);
const statusInvalidQueue=statusFixture();
statusInvalidQueue.automation.pendingKrxCloseDates.push('2026-10-08');
assert.throws(()=>summarizeBackfillStatus(statusInvalidQueue),/BAD_QUEUE/);
const statusMissingField=statusFixture();
delete statusMissingField.automation.trigger.hasClose;
assert.throws(()=>summarizeBackfillStatus(statusMissingField),/BAD_TRIGGER/);
const statusBadVersion=statusFixture();
statusBadVersion.gasVersion='9.223';
assert.throws(()=>summarizeBackfillStatus(statusBadVersion),/BAD_RESPONSE/);
await assert.rejects(()=>runBackfillStatus({
  url:'https://script.google.com/macros/s/Abcd/exec',token:key,
  fetchImpl:async()=>({ok:true,json:async()=>statusFixture()})
}),/AUTH_DISABLED/);
await assert.rejects(()=>runBackfillStatus({
  url:'https://script.google.com/macros/s/Abcd/exec',token:key,
  fetchImpl:async()=>{throw new Error('sensitive credentials');}
}),/NETWORK_FAILED/);
console.log('KRX/GAS 트리거·큐·백필 체크포인트 읽기 전용 인증·안전 출력 회귀 통과');

import {runTargetedRecovery,classifyTargetedPreflight} from './run-krx-targeted-recovery.mjs';
const targetedRequests=[];
const targetedConfig={url:'https://script.google.com/macros/s/Abcd/exec',token:key,date:'2026-10-12',
  fetchImpl:async(_,options)=>{
    assert.equal(options.method,'POST');
    assert.equal(options.body.get('action'),'recoverPendingKrxClose');
    assert.equal(options.body.get('date'),'2026-10-12');
    const apply=options.body.get('apply');targetedRequests.push(apply);
    return {ok:true,json:async()=>options.body.get('accessToken')!==key
      ? {status:'error',message:'인증 실패'}:apply==='0'
      ? {status:'ok',mode:'DRY_RUN',date:'2026-10-12',ready:true,expected:37}
      : {status:'ok',mode:'APPLY',date:'2026-10-12',attempted:true,ok:true,remaining:7}};
  }};
assert.equal((await runTargetedRecovery(targetedConfig)).mode,'DRY_RUN');
assert.deepEqual(targetedRequests,['0','0']);targetedRequests.length=0;
assert.equal((await runTargetedRecovery({...targetedConfig,apply:true})).ok,true);
assert.deepEqual(targetedRequests,['0','0','1']);
await assert.rejects(()=>runTargetedRecovery({...targetedConfig,date:'2026-10-12,2026-10-13'}),/TARGET_INVALID_INPUT/);
await assert.rejects(()=>runTargetedRecovery({...targetedConfig,apply:'false'}),/TARGET_INVALID_APPLY/);
console.log('✅ 지정일 복구 클라이언트: 기본 dry-run·인증 거부 확인·단일 날짜·명시 apply 계약');

// Close lifecycle diagnosis must explain INCOMPLETE without leaking raw errors.
const closePrivate={closeRun:{state:'INCOMPLETE',stage:'FUND',runDate:'2026-10-23',private:'SECRET'},portfolioClose:{runDate:'2026-10-23',priceOk:true,fundOk:false,errors:['SECRET_ACCOUNT']},portfolioCloseLastError:'SECRET',fundLastError:'SECRET',fundAttempt:{state:'TIMEOUT_SUSPECTED',date:'2026-10-23',token:'SECRET'}};
const closeSafe=summarizeCloseStatus(closePrivate);
assert.equal(closeSafe.state,'INCOMPLETE');assert.equal(closeSafe.stage,'FUND');
assert.equal(closeSafe.priceOk,true);assert.equal(closeSafe.fundOk,false);
assert.equal(closeSafe.closeErrorCount,1);assert.equal(closeSafe.fundState,'TIMEOUT_SUSPECTED');
assert.ok(!JSON.stringify(closeSafe).includes('SECRET'));
assert.equal(summarizeCloseStatus({closeRun:{stage:'SECRET'}}).stage,'UNKNOWN');
assert.throws(()=>summarizeCloseStatus({fundLastDate:'2026-02-30'}),/AUTOMATION_DIAG_BAD_DATE/);
assert.equal(summarizeBackfillStatus({...statusFixture(),automation:{...statusFixture().automation,...closePrivate}}).close.stage,'FUND');
console.log('Close lifecycle read-only diagnosis: stage, price/NAV, failure, private data exclusion PASS');

// End-to-end client orchestration uses real auth/status parser and bounded POSTs.
{
 const {resumeClose}=await import('./run-incomplete-close-resume.mjs');
 const fixture=structuredClone(workerLive);fixture.gasVersion=fixture.automation.gasVersion='9.282';
 fixture.automation.tradeSnapshotWorkerTriggerAudit={scope:'CURRENT_USER',visibleCount:1,clockCount:1,nonClockCount:0,unknownCount:0};
 fixture.automation.closeRun={state:'INCOMPLETE',stage:'FUND',runDate:'2026-10-24'};
 let scheduled=0,continued=0;const emitted=[];
 const fetchImpl=async(_url,o)=>{
  const p=Object.fromEntries(o.body);let data;
  if(p.accessToken==='AUTOMATION_READONLY_AUTH_PROBE')data={status:'error',message:'인증 실패'};
  else if(p.action==='getAutomationStatus')data=fixture;
  else if(p.action==='resumeIncompletePortfolioClose'&&p.phase==='continue'&&p.apply==='0')data={status:'error',message:'PRIVATE'};
  else if(p.action==='resumeIncompletePortfolioClose'&&p.phase==='schedule'){scheduled++;data={status:'ok',scheduled:true};}
  else if(p.action==='resumeIncompletePortfolioClose'&&p.phase==='continue'&&p.apply==='1'){
   continued++;fixture.automation.fundLastWarning='';fixture.automation.closeRun.state='COMPLETE';fixture.automation.closeRun.stage='COMPLETE';data={status:'ok',continued:true};
  }else throw Error('Unexpected action');
  return {ok:true,json:async()=>structuredClone(data)};
 };
 const done=await resumeClose({url:'https://script.google.com/macros/s/TEST/exec',token:'TEST',fetchImpl,emit:x=>emitted.push(x)});
 assert.equal(done.complete,true);assert.equal(scheduled,1);assert.equal(continued,1);
 assert.equal(emitted.length,1);assert.ok(!JSON.stringify(done).includes('PRIVATE'));
 // A known persisted FUND timeout must not invoke expensive GAS
 // continue/schedule previews or risk another 330-second wait.
 const timedOut=structuredClone(fixture);
 timedOut.automation.closeRun={state:'INCOMPLETE',stage:'PRICE',runDate:'2026-11-07'};
 timedOut.automation.portfolioClose={
  runDate:'2026-11-07',priceOk:true,fundOk:false,errors:['PRIVATE_ACCOUNT']
 };
 timedOut.automation.fundAttempt={state:'TIMEOUT_SUSPECTED',date:'2026-11-07'};
 timedOut.automation.fundLastError='FUND_TIMEOUT';
 let probes=0,previewAttempts=0;
 const observations=[];
 const timeoutFetch=async(_url,o)=>{
  const p=Object.fromEntries(o.body);
  if(p.action==='resumeIncompletePortfolioClose'){
   previewAttempts++;
   throw Error('UNEXPECTED_READONLY_MUTATION_PREVIEW');
  }
  if(p.action!=='getAutomationStatus')throw Error('UNEXPECTED_ACTION');
  probes++;
  const data=p.accessToken==='AUTOMATION_READONLY_AUTH_PROBE'
    ?{status:'error',message:'인증 실패'}:timedOut;
  return {ok:true,json:async()=>structuredClone(data)};
 };
 const timeoutResult=await resumeClose({
  url:'https://script.google.com/macros/s/TEST/exec',token:'TEST',
  fetchImpl:timeoutFetch,readOnly:true,emit:x=>observations.push(x)
 });
 assert.equal(previewAttempts,0);
 assert.equal(probes,2,'preserve mandatory negative auth and real status');
 assert.equal(timeoutResult.complete,false);
 assert.equal(timeoutResult.continueReady,null);
 assert.equal(timeoutResult.scheduleReady,null);
 assert.equal(timeoutResult.preflightState,'BLOCKED_BY_PERSISTED_FUND_TIMEOUT');
 assert.equal(timeoutResult.status.close.fundState,'TIMEOUT_SUSPECTED');
 assert.equal(timeoutResult.status.close.priceOk,true);
 assert.equal(timeoutResult.status.close.fundOk,false);
 assert.equal(observations.at(-1).reason,'FUND_TIMEOUT_SUSPECTED');
 assert.ok(!JSON.stringify(timeoutResult).includes('PRIVATE_ACCOUNT'));
 fixture.automation.fundLastWarning='F00002 NAV 미확보';scheduled=continued=0;
 const rechecked=await resumeClose({url:'https://script.google.com/macros/s/TEST/exec',token:'TEST',fetchImpl});
 assert.equal(rechecked.complete,true);assert.equal(scheduled,1);assert.equal(continued,1,'COMPLETE warning must run actual recheck');

}
console.log('Incomplete close client: authentication, explicit schedule, bounded continuation, verified completion PASS');

// The issuer's public C-RPe NAV must remain collectable without GAS or user
// secrets. All rows and amounts in these fixtures are synthetic.
{
 const {parseHanwhaNav,runPublicHanwhaSource}=await import('./collect-hanwha-public-nav.mjs');
 const from='2026-10-05',to='2026-11-05';
 const sample={list:[
  {wkdate:'2026-11-04',price:'2,155.40'},
  {wkdate:'2026/11/03',price:'2241.43'},
  {wkdate:'20261103',price:2241.43},
  {wkdate:'2026-11-05',price:'1999.90'},
  {wkdate:'2026-10-04',price:'2200.01'}]};
 assert.deepEqual(parseHanwhaNav(sample,from,to),[
  {date:'2026-11-03',nav:2241.43},{date:'2026-11-04',nav:2155.4},
  {date:'2026-11-05',nav:1999.9}
 ]);
 let sourceCalls=0;
 const fetchImpl=async(url,opts)=>{
  sourceCalls++;
  assert.equal(new URL(url).hostname,'www.hanwhafund.co.kr');
  assert.equal(new URL(url).pathname,'/api/fund/dailyPrice');
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams),
   {fundCd:'008942',period:'',startDate:from,endDate:to});
  assert.equal(opts.method,'GET');
  assert.ok(!('body' in opts));
  assert.ok(!('Authorization' in opts.headers));
  return {ok:true,json:async()=>sample};
 };
 const proof=await runPublicHanwhaSource({now:new Date('2026-11-05T03:15:00Z'),fetchImpl});
 assert.equal(sourceCalls,1,'source-only path must never touch GAS');
 assert.deepEqual(
  [proof.mode,proof.writerInvoked,proof.code,proof.lookupCode,proof.classCode,proof.latestDate,proof.sourceRows],
  ['SOURCE_ONLY',false,'F00001','008942','C-RPe','2026-11-04',2]);
 assert.equal(proof.rows.length,2);
 assert.equal(proof.sameDayExcluded,1);
 assert.equal(proof.historicalCutoffExclusive,'2026-11-05');
 assert.deepEqual(proof.rows.map(r=>r.date),['2026-11-03','2026-11-04']);
 await assert.rejects(()=>runPublicHanwhaSource({now:new Date('2026-11-05T03:15:00Z'),
   fetchImpl:async()=>({ok:true,json:async()=>({list:[{wkdate:'2026-11-05',price:'1999.90'}]})})}),
   /HANWHA_SOURCE_NO_PRIOR_DAY_ROWS/);
 const badData=[
  {list:[]},
  {list:[{wktDate:'2026-11-04',price:2200}]},
  {list:[{wkdate:'2026-11-04',price:'INVALID'}]},
  {list:[{wkdate:'2026-02-30',price:'2200'}]},
  {list:[{wkdate:'2026-99-99',price:'2200'}]},
  {list:[{wkdate:'2026-11-04',price:2200},{wkdate:'2026-11-04',price:2201}]},
  {list:[{wkdate:'2026-10-01',price:2200}]}
 ];
 for(const bad of badData)assert.throws(()=>parseHanwhaNav(bad,from,to),/HANWHA_SOURCE_/);
 await assert.rejects(()=>runPublicHanwhaSource({now:new Date('2026-11-05T03:15:00Z'),
  fetchImpl:async()=>{throw Error('PRIVATE_ACCOUNT_INFO');}}),e=>
   e.message==='HANWHA_FUNETF_NETWORK_UNVERIFIED'); // Primary and secondary both failed.
 await assert.rejects(()=>runPublicHanwhaSource({now:new Date('2026-11-05T03:15:00Z'),
  fetchImpl:async()=>({ok:false,status:403})}),/HANWHA_SOURCE_HTTP_UNVERIFIED/);
 await assert.rejects(()=>runPublicHanwhaSource({now:new Date('2026-11-05T03:15:00Z'),
  fetchImpl:async()=>({ok:true,json:async()=>{throw Error('PRIVATE_SESSION');}})}),/HANWHA_SOURCE_JSON_UNVERIFIED/);
 const wf=YAML.parse(fs.readFileSync('.github/workflows/kb-fund-nav-collect.yml','utf8'));
 const job=wf.jobs['source-public'],privateJob=wf.jobs.collect;
 assert.ok(job&&!job.environment);
 assert.equal(privateJob.environment,'portfolio-production-gas');
 assert.ok(!Object.hasOwn(privateJob,'needs'));
 assert.doesNotMatch(privateJob.if,/github.event_name == 'push'/);
 const rawPublic=JSON.stringify(job);
 assert.doesNotMatch(rawPublic,/GAS_ACCESS_TOKEN|CLASPRC_JSON|secrets\./);
 assert.match(rawPublic,/collect-hanwha-public-nav\.mjs/);
 assert.match(rawPublic,/collect-fidelity-public-nav\.mjs/);
 assert.match(rawPublic,/hanwha-public-nav-/);
 assert.match(rawPublic,/fidelity-public-nav-/);
 assert.match(rawPublic,/retention-days/);
 const publicSteps=job.steps.filter(x=>['public-nav','hanwha-public','fidelity-public'].includes(x.id));
 assert.deepEqual(publicSteps.map(x=>[x.id,x['continue-on-error']]),[
  ['public-nav',true],['hanwha-public',true],['fidelity-public',true]]);
 const uploads=job.steps.filter(x=>x.uses?.startsWith('actions/upload-artifact'));
 assert.equal(uploads.length,3);
 assert.ok(uploads.every(x=>x['continue-on-error']===true));
 assert.deepEqual(uploads.map(x=>x.id),['kb-archive','hanwha-archive','fidelity-archive']);
 const coverage=job.steps.find(x=>x.name==='Record public source coverage without blocking private writer');
 assert.ok(coverage);
 assert.equal(coverage.if,"always() && steps.public_admission.outputs.admitted == 'true'");
 assert.ok(publicSteps.every(step=>step.if==="steps.public_admission.outputs.admitted == 'true'"));
 assert.equal(coverage.env.KB_ARCHIVE_STATUS,'${{ steps.kb-archive.outcome }}');
 assert.equal(coverage.env.HANWHA_ARCHIVE_STATUS,'${{ steps.hanwha-archive.outcome }}');
 assert.equal(coverage.env.FIDELITY_ARCHIVE_STATUS,'${{ steps.fidelity-archive.outcome }}');
 assert.match(coverage.run,/PUBLIC_KB_NAV_UNAVAILABLE/);
 assert.match(coverage.run,/PUBLIC_HANWHA_NAV_UNAVAILABLE/);
 assert.match(coverage.run,/PUBLIC_FIDELITY_OPTIONAL_UNAVAILABLE/);
 assert.doesNotMatch(coverage.run,/PUBLIC_FIDELITY_NAV_UNAVAILABLE/,
  'optional Fidelity source must not be required for KB/Hanwha import');
 const optionalBlock=coverage.run.split('PUBLIC_FIDELITY_OPTIONAL_UNAVAILABLE')[1]
  ?.split('PUBLIC_NAV_ALL_SOURCES_UNAVAILABLE')[0]||'';
 assert.doesNotMatch(optionalBlock,/incomplete=1/,
  'optional Fidelity publication cannot fail mandatory held-fund sources');
 assert.match(coverage.run,/PUBLIC_NAV_ALL_SOURCES_UNAVAILABLE/);
 assert.match(coverage.run,/KB_SOURCE_STATUS.*!=/);
 assert.match(coverage.run,/HANWHA_SOURCE_STATUS.*!=/);
 assert.match(coverage.run,/incomplete=1/);
 assert.match(coverage.run,/exit 1/);
 assert.match(JSON.stringify(wf.on.push),/kb-fund-nav-collect\.yml/);
}
// Fidelity World Big4 Class S (AP399) public NAV is retrieved independently
// of GAS and excludes the current (potentially provisional) KST date.
{
 const {runPublicFidelitySource,FUND_CD,CLASS_CODE}=
   await import('./collect-fidelity-public-nav.mjs');
 assert.equal(FUND_CD,'KR5235AP3996');
 assert.equal(CLASS_CODE,'AP399');
 let fetched=0;
 const sample=[
  {gijunYmd:'20261103',gijunGa:2430.12},
  {gijunYmd:'20261104',gijunGa:2444.56},
  {gijunYmd:'20261105',gijunGa:2455.67}
 ];
 const fake=async(u,opts)=>{
  fetched++;
  const url=new URL(u);
  assert.equal(url.origin,'https://www.funetf.co.kr');
  assert.equal(url.pathname,'/api/public/product/view/fundnav');
  assert.equal(url.searchParams.get('fundCd'),FUND_CD);
  assert.equal(url.searchParams.get('schNavStDt'),'20261005');
  assert.equal(url.searchParams.get('schNavEdDt'),'20261105');
  assert.equal(opts.method,'GET');
  assert.equal(opts.body,undefined);
  assert.ok(!JSON.stringify(opts.headers).includes('Authorization'));
  return {ok:true,json:async()=>sample};
 };
 const p=await runPublicFidelitySource({now:new Date('2026-11-05T03:15:00Z'),fetchImpl:fake});
 assert.equal(fetched,1);
 assert.deepEqual([p.mode,p.writerInvoked,p.code,p.classCode,p.lookupCode],
  ['SOURCE_ONLY',false,'F00003','AP399','KR5235AP3996']);
 assert.deepEqual([p.sourceRows,p.sameDayExcluded,p.latestDate],[2,1,'2026-11-04']);
 assert.equal(p.historicalCutoffExclusive,'2026-11-05');
 assert.deepEqual(p.rows.map(row=>row.date),['2026-11-03','2026-11-04']);
 await assert.rejects(()=>runPublicFidelitySource({now:new Date('2026-11-05T03:15:00Z'),
  fetchImpl:async()=>({ok:true,json:async()=>sample.slice(2)})}),
  /FIDELITY_SOURCE_NO_PRIOR_DAY_ROWS/);
 await assert.rejects(()=>runPublicFidelitySource({fetchImpl:async()=>{throw Error('SECRET');}}),
  /FIDELITY_SOURCE_NETWORK_UNVERIFIED/);
 await assert.rejects(()=>runPublicFidelitySource({fetchImpl:async()=>({ok:false,status:403})}),
  /FIDELITY_SOURCE_HTTP_UNVERIFIED/);
 await assert.rejects(()=>runPublicFidelitySource({fetchImpl:async()=>({ok:true,json:async()=>{throw Error('SECRET');}})}),
  /FIDELITY_SOURCE_JSON_UNVERIFIED/);
 await assert.rejects(()=>runPublicFidelitySource({now:new Date('2026-11-05T03:15:00Z'),
  fetchImpl:async()=>({ok:true,json:async()=>[{gijunYmd:'20261104',gijunGa:'N/A'}]})}),
  /FIDELITY_SOURCE_SCHEMA_UNVERIFIED/);
}
// The publicly published KB NAV must remain fetchable and archived even
// while GAS maintenance rejects every normal private endpoint.
{
 const {runPublicSourceOnly,readPublishedKbNav}=await import('./collect-kb-fund-nav.mjs');
 let publicCalls=0;
 const publicOnly=async(url,options)=>{
  publicCalls++;
  assert.equal(new URL(url).hostname,'www.funetf.co.kr');
  assert.equal(options.body,undefined,'source-only never sends a GAS credential');
  assert.equal(new URL(url).searchParams.get('fundCd'),'KR5223AQ0185');
  return {ok:true,json:async()=>[
   {gijunYmd:'20261103',gijunGa:2241.43},
   {gijunYmd:'20261104',gijunGa:2250.01},
   {gijunYmd:'20261105',gijunGa:2290.01},
  ]};
 };
 const result=await runPublicSourceOnly({now:new Date('2026-11-05T03:15:00Z'),fetchImpl:publicOnly});
 assert.equal(result.mode,'SOURCE_ONLY');
 assert.equal(result.writerInvoked,false);
 assert.equal(result.code,'F00002');
 assert.equal(result.classCode,'AQ018');
 assert.equal(result.to,'2026-11-05');
 assert.equal(result.sourceRows,2);
 assert.equal(result.sameDayExcluded,1);
 assert.equal(result.historicalCutoffExclusive,'2026-11-05');
 assert.equal(result.latestDate,'2026-11-04');
 assert.deepEqual(result.rows.map(x=>x.date),['2026-11-03','2026-11-04']);
 assert.equal(publicCalls,1,'never calls GAS even when no token or endpoint exists');
 await assert.rejects(()=>runPublicSourceOnly({now:new Date('2026-11-05T03:15:00Z'),
  fetchImpl:async()=>({ok:true,json:async()=>[{gijunYmd:'20261105',gijunGa:2290.01}]})}),
  /NAV_SOURCE_NO_PRIOR_DAY_ROWS/);
 await assert.rejects(readPublishedKbNav({from:'2026-11-05',to:'2026-11-04',fetchImpl:publicOnly}),/NAV_SOURCE_RANGE/);
 await assert.rejects(readPublishedKbNav({from:'not-a-date',to:'2026-11-05',fetchImpl:publicOnly}),/NAV_SOURCE_RANGE/);
 await assert.rejects(runPublicSourceOnly({now:new Date('2026-11-05T03:15:00Z'),fetchImpl:async()=>({
  ok:true,json:async()=>[{gijunYmd:'20261104',gijunGa:'PRIVATE'}]})}),/NAV_SOURCE_SCHEMA/);
 await assert.rejects(runPublicSourceOnly({now:new Date('2026-11-05T03:15:00Z'),fetchImpl:async()=>{throw Error('PRIVATE_API_TOKEN');}}),e=>
  e.message==='NAV_SOURCE_NETWORK_UNVERIFIED');
 const wf=fs.readFileSync('.github/workflows/kb-fund-nav-collect.yml','utf8');
 const source=wf.indexOf('node scripts/collect-kb-fund-nav.mjs --source-only');
 const apply=wf.indexOf('node scripts/collect-kb-fund-nav.mjs --apply');
 assert.ok(source>0&&apply>source,'independent public fetch must precede private GAS import');
 assert.match(wf,/continue-on-error: true/);
 assert.match(wf,/retention-days: 7/);
 assert.match(wf,/steps\.public-nav\.outcome == 'success'/);
 const noSecret=wf.slice(wf.indexOf('- name: Collect public KB S-T NAV independently of GAS'),
  wf.indexOf('- name: Preserve public KB NAV source for reconciliation'));
 assert.doesNotMatch(noSecret,/GAS_ACCESS_TOKEN|CLASPRC_JSON|secrets\./);
 const parsed=YAML.parse(wf);
 assert.equal(parsed.jobs['source-public'].environment,undefined,'public reads do not require production-GAS environment');
 assert.equal(parsed.jobs.collect.environment,'portfolio-production-gas','private writes remain protected');
 assert.ok(!Object.hasOwn(parsed.jobs.collect,'needs'),
  'public archival failure must not stop an independent authenticated NAV import and Snapshot reconciliation');
 assert.deepEqual(parsed.on.push,{branches:['main'],paths:[
  '.github/workflows/kb-fund-nav-collect.yml',
  'scripts/collect-kb-fund-nav.mjs',
  'scripts/collect-hanwha-public-nav.mjs',
  'scripts/collect-fidelity-public-nav.mjs',
  'ops/evidence/nav-public-20261127-run45921712796-artifact15164915222.json'
 ]});
 assert.match(parsed.jobs['source-public'].if,/github.event_name == 'push'/);
 assert.doesNotMatch(parsed.jobs.collect.if,/github.event_name == 'push'/,'no private GAS deployment or import from push');
 assert.ok(!JSON.stringify(parsed.jobs['source-public']).includes('secrets.'),'public source job has no private credentials');
}
// External KB collector uses the same production import contract; never overwrites confirmed NAV.
{
 const {parseNav,run}=await import('./collect-kb-fund-nav.mjs');
 assert.deepEqual(parseNav([{gijunYmd:'20261023',gijunGa:2116.98}],'2026-10-01','2026-10-25'),[{date:'2026-10-23',nav:2116.98}]);
 // A publisher may include extra dates at both boundaries; do not lose the valid NAV.
 assert.deepEqual(parseNav([
  {gijunYmd:'20261022',gijunGa:2100},
  {gijunYmd:'20261023',gijunGa:2116.98},
  {gijunYmd:'20261026',gijunGa:2200}
 ],'2026-10-23','2026-10-25'),[{date:'2026-10-23',nav:2116.98}]);
 assert.throws(()=>parseNav([{gijunYmd:'20261022',gijunGa:2100}],
  '2026-10-23','2026-10-25'),/NAV_SOURCE_NO_RANGE_ROWS/);
 for(const payload of [[],[{gijunYmd:'20261023',gijunGa:0}],[{gijunYmd:'20261023',gijunGa:'2116.98'}],[{gijunYmd:'20261032',gijunGa:2116.98}],[{gijunYmd:'20261023',gijunGa:1},{gijunYmd:'20261023',gijunGa:2}]])assert.throws(()=>parseNav(payload,'2026-10-01','2026-10-25'));
 let writes=0,closeDateToday=false;const calls=[];
 const fixture=async(u,o)=>{
  if(!o.body){assert.equal(new URL(u).searchParams.get('fundCd'),'KR5223AQ0185');return {ok:true,json:async()=>[{gijunYmd:'20261023',gijunGa:2116.98},{gijunYmd:'20261025',gijunGa:2222.22}]};}
  const params=Object.fromEntries(o.body);calls.push(params.action);
  if(params.accessToken==='NAV_AUTH_PROBE')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
  let result={status:'ok'};
  if(params.action==='getAutomationStatus')result={...result,gasVersion:'9.297',automation:{closeRun:{state:'COMPLETE',runDate:closeDateToday?'2026-10-25':'2026-10-24'}}};
  if(params.action==='previewFundNavImport'){
   assert.ok(JSON.parse(params.data).rows.every(d=>d.date<='2026-10-24'));
   result={...result,code:'F00002',candidates:writes?[]:[{date:'2026-10-23',nav:2116.98}],updates:[],errors:[],warnings:[],duplicates:[],zeroUnits:[],identical:writes?[{date:'2026-10-23',existingNav:2116.98,uploadedNav:2116.98}]:[]};
  }
  if(params.action==='getFundValuationStatus'){assert.equal(params.to,'2026-10-24','do not repair unclosed current day');}
  if(params.action==='getFundValuationStatus')result={status:'ok',fundResults:{F00002:{dates:[{date:'2026-10-23',code:'F00002',navState:'EXISTING_CONFIRMED',valuationRequired:true,unitsApplied:true,reconciled:true,evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'}]}}};
  if(params.action==='collectKbFundNav'&&params.mode==='import'){assert.equal(JSON.parse(params.data).appendOnly,true);writes++;assert.deepEqual(JSON.parse(params.data).rows.map(x=>x.date),['2026-10-23']);result={...result,saveState:'success',evaluation:{missingHoldings:[]}};}
  return {ok:true,json:async()=>result};
 };
 const args={url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',now:new Date('2026-10-25T00:00:00Z'),fetchImpl:fixture,apply:true};
 assert.equal((await run(args)).imported,1);assert.equal(writes,1);
 assert.equal((await run(args)).imported,0);assert.equal(writes,1);
 writes=0;closeDateToday=true;
 assert.equal((await run(args)).imported,1);assert.equal(writes,1,'same-day close state must still stop yesterday');
 closeDateToday=false;
 writes=0;assert.equal((await run({...args,apply:false})).imported,0);assert.equal(writes,0);
 for(const kind of ['updates','errors','warnings']) {
  await assert.rejects(()=>run({...args,fetchImpl:async(u,o)=>{
   const r=await fixture(u,o);if(o.body?.get('action')==='previewFundNavImport')return {ok:true,json:async()=>({...await r.json(),[kind]:[{}]})};return r;
  }}),/NAV_PREVIEW_BLOCKED/);
  assert.equal(writes,0);
 }
}
// Missing Snapshot rows are eligible for source-verified repair; non-valuation
// days and unpublished NAV must not trigger a financial write.
{
 const {run}=await import('./collect-kb-fund-nav.mjs');
 const args={url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',
  now:new Date('2026-10-25T00:00:00Z'),apply:true};
 const makeCase=(options={})=>{
  let refreshes=0,checks=0;
  const row=()=>({
    date:'2026-10-23',code:'F00002',
    navState:options.navState||'EXISTING_CONFIRMED',
    unitsApplied:options.unitsApplied!==false,
    reconciled:options.reconciled!==false,
    valuationRequired:options.valuationRequired!==false,
    evaluationState:options.evaluationState||'EXISTING_VALID',
    snapshotState:options.snapshotState||'NOT_CREATED'
  });
  const fetchImpl=async(_url,o)=>{
   if(!o.body)return {ok:true,json:async()=>[{gijunYmd:'20261023',gijunGa:2116.98}]};
   const p=Object.fromEntries(o.body);
   if(p.accessToken==='NAV_AUTH_PROBE')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
   if(p.action==='getAutomationStatus')return {ok:true,json:async()=>({
     status:'ok',gasVersion:'9.282',automation:{closeRun:{state:'COMPLETE',runDate:'2026-10-24'}}})};
   if(p.action==='previewFundNavImport')return {ok:true,json:async()=>({
     status:'ok',code:'F00002',candidates:[],updates:[],warnings:[],errors:[],duplicates:[],zeroUnits:[],identical:[{date:'2026-10-23',existingNav:2116.98,uploadedNav:2116.98}]})};
   if(p.action==='getFundValuationStatus'){
     checks++;
     const first=row();
     const dates=options.missing?[]:options.duplicate?[first,first]:
       [{...first,...(refreshes?{evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'}:{})}];
     return {ok:true,json:async()=>({status:'ok',fundResults:{F00002:{dates}}})};
   }
   if(p.action==='collectKbFundNav'&&p.mode==='refresh'){
     refreshes++;assert.equal(p.date,'2026-10-23');return {ok:true,json:async()=>({status:'ok'})};
   }
   throw Error('Unexpected NAV test request');
  };
  return {fetchImpl,get refreshes(){return refreshes},get checks(){return checks}};
 };
 for(const field of ['evaluationState','snapshotState']){
  const f=makeCase({evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID',[field]:'NOT_CREATED'});
  const result=await run({...args,fetchImpl:f.fetchImpl});
  assert.equal(result.derivedRepaired,1,'missing '+field+' must be repaired exactly once');
  assert.equal(f.refreshes,1);
  assert.equal(f.checks,2,'fresh readback verifies derived rows after repair');
 }
 const noValuation=makeCase({valuationRequired:false,navState:'NON_PUBLICATION_CARRY'});
 await assert.rejects(()=>run({...args,fetchImpl:noValuation.fetchImpl}),/NAV_DERIVED_PENDING/,
  'active units with no calculated valuation cannot be completed');
 assert.equal(noValuation.refreshes,0,'non-required carry rows are not created');
 for(const options of [
   {evaluationState:'NOT_REQUIRED',snapshotState:'EXISTING_VALID'},
   {evaluationState:'EXISTING_VALID',snapshotState:'NOT_REQUIRED'},
   {evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID',unitsApplied:false},
   {evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID',reconciled:false},
   {evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID',navState:'NAV_MISSING'}
 ]){
  const f=makeCase(options);
  await assert.rejects(()=>run({...args,fetchImpl:f.fetchImpl}),/NAV_DERIVED_PENDING/);
  assert.equal(f.refreshes,0,'invalid final proof does not authorize unnecessary refresh');
 }
 for(const [options,reason] of [
   [{navState:'UNPUBLISHED'},'NAV_DERIVED_NAV_STATE_UNVERIFIED'],
   [{navState:'NAV_MISSING'},'NAV_DERIVED_NAV_STATE_UNVERIFIED'],
   [{unitsApplied:false},'NAV_DERIVED_UNITS_UNVERIFIED'],
   [{reconciled:false},'NAV_DERIVED_RECONCILIATION_UNVERIFIED'],
   [{navState:'UNPUBLISHED',unitsApplied:false,reconciled:false},'NAV_DERIVED_NAV_STATE_UNVERIFIED']
 ]){
  const f=makeCase(options);
  await assert.rejects(()=>run({...args,fetchImpl:f.fetchImpl}),
    error=>error?.message===reason);
  assert.equal(f.refreshes,0,'unverified source or units never initiate a write');
 }
 const missing=makeCase({missing:true});
 await assert.rejects(()=>run({...args,fetchImpl:missing.fetchImpl}),/NAV_DERIVED_READBACK_UNVERIFIED/);
 assert.equal(missing.refreshes,0,'stored NAV without valuation date cannot pass or write');
 const duplicate=makeCase({duplicate:true});
 await assert.rejects(()=>run({...args,fetchImpl:duplicate.fetchImpl}),/NAV_DERIVED_SCHEMA/);
 assert.equal(duplicate.refreshes,0);
}
// #734: A recent close NAV often publishes the following morning. The
// authenticated GAS state calls this NAV_MISSING (not UNPUBLISHED) after
// midnight. A bounded pending publication never synthesizes NAV or writes it.
{
 const {run,isRecentUnpublishedKbCloseDay,kbNavCollectorExitCode}=await import('./collect-kb-fund-nav.mjs');
 const day={date:'2026-11-12',code:'F00002',navState:'NAV_MISSING',
  publicationExpected:true,valuationRequired:true,unitsApplied:true,
  reconciled:true,evaluationState:'NOT_CREATED',snapshotState:'WRITE_REQUIRED'};
 const args={closeDate:'2026-11-12',today:'2026-11-13',
  latestPublishedDate:'2026-11-11'};
 assert.equal(isRecentUnpublishedKbCloseDay(day,args),true);
 const bad=[
  [{...day,navState:'NAV_MISSING',date:'2026-11-11'},args],
  [{...day,publicationExpected:false},args],
  [{...day,unitsApplied:false},args],
  [{...day,reconciled:false},args],
  [{...day,navState:'UNVERIFIED'},args],
  [{...day,navState:'EXISTING_CONFIRMED'},args],
  [day,{...args,latestPublishedDate:'2026-11-12'}],
  [day,{...args,today:'2026-11-17'}],
  [day,{...args,closeDate:'2026-11-11'}],
  [{...day,evaluationState:'NOT_REQUIRED',snapshotState:'EXISTING_VALID'},args],
 ];
 for(const [row,ctx] of bad)assert.equal(
   isRecentUnpublishedKbCloseDay(row,ctx),false,'lag never masks stale/unverified data');
 const observed=[];
 const navSource=[{gijunYmd:'20261111',gijunGa:1994.86}];
 const latest=(today='2026-11-13',state=day,source=navSource)=>({
   url:'https://script.google.com/macros/s/Test/exec',token:'MOCK_TOKEN',
   now:new Date(today+'T00:00:00Z'),apply:true,
   fetchImpl:async(_url,opts)=>{
     if(!opts.body)return {ok:true,json:async()=>source};
     const p=Object.fromEntries(opts.body);observed.push(p.action);
     if(p.accessToken==='NAV_AUTH_PROBE')return {
       ok:true,json:async()=>({status:'error',message:'인증 실패'})};
     if(p.action==='getAutomationStatus')return {ok:true,json:async()=>({
       status:'ok',gasVersion:'9.293',automation:{
        closeRun:{state:'INCOMPLETE',runDate:'2026-11-12'}}})};
     if(p.action==='previewFundNavImport')return {ok:true,json:async()=>({
       status:'ok',code:'F00002',candidates:[],updates:[],warnings:[],errors:[],duplicates:[],zeroUnits:[],
       identical:JSON.parse(p.data).rows.map(r=>({date:r.date,existingNav:r.nav,uploadedNav:r.nav}))})};
     if(p.action==='getFundValuationStatus')return {ok:true,json:async()=>({
       status:'ok',fundResults:{F00002:{dates:[...source.map(r=>r.gijunYmd.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')).filter(date=>date!==state.date).map(date=>({...day,date,navState:'EXISTING_CONFIRMED',evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'})),state]}}})};
     throw Error('MUST_NOT_CALL_FINANCE_WRITE');
   }
 });
 // Preserve the library deferral contract, but make the actual --apply
 // run fail so a busy writer never suppresses the independent fallback.
 for(const busy of ['RUNNING','IN_PROGRESS']){
  let calls=0;
  const blocked=await run({...latest(),fetchImpl:async(_url,opts)=>{
   calls++;
   assert.equal(opts.body?.get('action'),'getAutomationStatus');
   if(opts.body.get('accessToken')==='NAV_AUTH_PROBE')
     return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
   return {ok:true,json:async()=>({status:'ok',gasVersion:'9.297',
    automation:{closeRun:{state:'COMPLETE',runDate:'2026-11-12'},
     fundAttempt:{state:busy}}})};
  }});
  assert.equal(blocked.reason,'NAV_WRITER_BUSY');
  assert.equal(kbNavCollectorExitCode(blocked,{apply:true}),1);
  assert.equal(calls,2,'busy gate does not call a source or writer');
 }
 assert.equal(kbNavCollectorExitCode({mode:'DEFERRED',complete:false,reason:'UNKNOWN'},{apply:true}),1);
 assert.equal(kbNavCollectorExitCode({mode:'APPLY',complete:true},{apply:true}),0);
 assert.equal(kbNavCollectorExitCode({mode:'SOURCE_ONLY'},{apply:false}),0);
 const deferred=await run(latest());
 assert.equal(deferred.mode,'DEFERRED');
 assert.equal(deferred.complete,false);
 assert.equal(deferred.reason,'OFFICIAL_NAV_AWAITING_PUBLICATION');
 assert.equal(kbNavCollectorExitCode(deferred,{apply:true}),0,'actual publication wait is not a writer failure');
 assert.deepEqual(deferred.waitingDates,['2026-11-12']);
 assert.equal(deferred.financialWritesNotAuthorized,true);
 assert(!observed.includes('collectKbFundNav'),'no NAV writes before publication');
 for(const config of [
  latest('2026-11-17'), // three confirmed KRX sessions after Thursday
  latest('2026-11-13',{...day,unitsApplied:false}),
  latest('2026-11-13',{...day,date:'2026-11-11'}),
  latest('2026-11-13',day,[...navSource,{gijunYmd:'20261112',gijunGa:2001.22}])
 ])await assert.rejects(()=>run(config),/NAV_DERIVED_NAV_STATE_UNVERIFIED/,
   'unsupported NAV must stay a hard stop');
}
// A real 2026-11-04 collector reported NAV_IMPORT_HTTP_UNVERIFIED while
// the same NAV was visible in the source workbook. Never send a second
// import for a lost ACK: prove the exact existing date+NAV via read-only
// preview, then still repair/check derived prices and Snapshot.
{
 const {run}=await import('./collect-kb-fund-nav.mjs');
 const makeFixture=({committed=true,badProof=false,bodyFailure=false,partialAck=false,normalAck=false,lostRefreshAck=false,uncommittedRefresh=false,missingDerived=false,missingFinal=false,transientReadback=false}={})=>{
  let stored=false,writes=0,refreshes=0,readback=0,repaired=false;
  const calls=[];
  const fetchImpl=async(u,o)=>{
   if(!o.body)return {ok:true,json:async()=>[{gijunYmd:'20261023',gijunGa:2116.98}]};
   const p=Object.fromEntries(o.body);calls.push(p.action+(p.mode?':'+p.mode:''));
   let response={status:'ok'};
   if(p.accessToken==='NAV_AUTH_PROBE')response={status:'error',message:'인증 실패'};
   else if(p.action==='getAutomationStatus')response={status:'ok',gasVersion:'9.281',automation:{closeRun:{state:'COMPLETE',runDate:'2026-10-24'}}};
   else if(p.action==='previewFundNavImport'){
     if(stored){readback++;
       if(transientReadback&&readback===1)return {ok:false,status:503};
       response={status:'ok',code:'F00002',candidates:[],updates:[],errors:[],warnings:[],duplicates:[],zeroUnits:[],
       identical:[{date:'2026-10-23',uploadedNav:2116.98,existingNav:badProof?2116.97:2116.98}]};}
     else response={status:'ok',code:'F00002',candidates:[{date:'2026-10-23',nav:2116.98}],updates:[],errors:[],warnings:[],duplicates:[],zeroUnits:[],identical:[]};
   } else if(p.action==='collectKbFundNav'&&p.mode==='import'){
     writes++;if(committed)stored=true;
     if(bodyFailure)return {ok:true,json:async()=>{throw Object.assign(Error('PRIVATE'),{name:'SyntaxError'});}};
     if(partialAck)return {ok:true,json:async()=>({status:'error',saveState:'partial'})};
     if(normalAck)return {ok:true,json:async()=>({status:'ok',saveState:'success'})};
     return {ok:false,status:503};
   } else if(p.action==='getFundValuationStatus')
     response={status:'ok',fundResults:{F00002:{dates:missingDerived||(missingFinal&&refreshes)?[]:[{date:'2026-10-23',
       navState:'EXISTING_CONFIRMED',unitsApplied:true,reconciled:true,valuationRequired:true,
       evaluationState:repaired?'EXISTING_VALID':'WRITE_REQUIRED',
       snapshotState:repaired?'EXISTING_VALID':'WRITE_REQUIRED'}]}}};
   else if(p.action==='collectKbFundNav'&&p.mode==='refresh'){
     refreshes++;if(!uncommittedRefresh)repaired=true;
     if(lostRefreshAck)throw Object.assign(Error('transient'),{name:'TimeoutError'});
   }
   else throw Error('unexpected request in ACK-loss fixture: '+p.action);
   return {ok:true,json:async()=>response};
  };
  return {fetchImpl,calls,get writes(){return writes},get readback(){return readback},get refreshes(){return refreshes}};
 };
 const args={url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',now:new Date('2026-10-25T00:00:00Z'),apply:true};
 for(const mode of [{bodyFailure:false},{bodyFailure:true},{partialAck:true}]){
   const f=makeFixture(mode);
   const result=await run({...args,fetchImpl:f.fetchImpl});
   assert.equal(result.mode,'APPLY');
   assert.equal(result.importAckRecovered,true,'uncertain import must be explicitly labeled');
   assert.equal(result.derivedRepaired,1,'derived Snapshot is not proven by NAV alone');
   assert.equal(f.writes,1,'lost ACK must never retry the write');
   assert.equal(f.readback,1,'exact NAV must be proven via a separate read-only preview');
   assert.equal(f.refreshes,1,'source-only commit needs derived reconciliation');
 }
 for(const problem of [{committed:false},{committed:true,badProof:true},{normalAck:true,badProof:true}]){
   const f=makeFixture(problem);
   await assert.rejects(()=>run({...args,fetchImpl:f.fetchImpl}),/NAV_READBACK_FAILED/);
   assert.equal(f.writes,1,'unverified write must never be sent again');
   assert.equal(f.refreshes,0,'unproved NAV cannot advance derived Snapshot');
 }
 // Ordinary success also needs exact readback. A transient read is retried,
 // never the import. A lost refresh ACK must prove the same date.
 for(const options of [{normalAck:true},{normalAck:true,transientReadback:true},
  {normalAck:true,lostRefreshAck:true}]){
  const f=makeFixture(options);
  const result=await run({...args,fetchImpl:f.fetchImpl,retryDelay:async()=>{}});
  assert.equal(result.complete,true);
  assert.equal(result.importAckRecovered,false);
  assert.equal(f.writes,1);assert.equal(f.refreshes,1);
  assert.equal(f.readback,options.transientReadback?2:1);
 }
 for(const options of [{normalAck:true,missingDerived:true},
  {normalAck:true,missingFinal:true},
  {normalAck:true,lostRefreshAck:true,uncommittedRefresh:true}]){
  const f=makeFixture(options);
  await assert.rejects(()=>run({...args,fetchImpl:f.fetchImpl}),/NAV_DERIVED_READBACK_UNVERIFIED/);
  assert.equal(f.writes,1);
  assert.equal(f.refreshes,options.missingDerived?0:1);
 }
 // Structured partial ACK is never a success by itself; only a fully
 // committed, exact NAV readback may clear it, not an uncommitted partial.
 let imports=0,readbacks=0;
 await assert.rejects(()=>run({...args,fetchImpl:async(u,o)=>{
   if(!o.body)return {ok:true,json:async()=>[{gijunYmd:'20261023',gijunGa:2116.98}]};
   const p=Object.fromEntries(o.body);
   if(p.accessToken==='NAV_AUTH_PROBE')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
   if(p.action==='getAutomationStatus')return {ok:true,json:async()=>({status:'ok',gasVersion:'9.281',automation:{closeRun:{state:'COMPLETE',runDate:'2026-10-24'}}})};
   if(p.action==='previewFundNavImport'){readbacks++;return {ok:true,json:async()=>({status:'ok',code:'F00002',candidates:[{date:'2026-10-23',nav:2116.98}],identical:[],updates:[],errors:[],warnings:[],duplicates:[],zeroUnits:[]})};}
   if(p.action==='collectKbFundNav'&&p.mode==='import'){imports++;return {ok:true,json:async()=>({status:'error',saveState:'partial'})};}
   throw Error('unexpected partial handler');
 }}),/NAV_READBACK_FAILED/);
 assert.equal(imports,1);
 assert.equal(readbacks,2,'uncommitted partial must be denied by exact follow-up read-only preview');
}
// An identical NAV after a partial import must still repair/recheck derived data.
{
 const {run}=await import('./collect-kb-fund-nav.mjs');let repaired=false,repairs=0;
 const fetchImpl=async(u,o)=>{
  if(!o.body)return {ok:true,json:async()=>[{gijunYmd:'20261023',gijunGa:2116.98}]};
  const p=Object.fromEntries(o.body);let r={status:'ok'};
  if(p.accessToken==='NAV_AUTH_PROBE')r={status:'error',message:'인증 실패'};
  else if(p.action==='getAutomationStatus')r={status:'ok',gasVersion:'9.282',automation:{closeRun:{state:'COMPLETE',runDate:'2026-10-24'}}};
  else if(p.action==='previewFundNavImport')r={...r,code:'F00002',candidates:[],identical:[{date:'2026-10-23',existingNav:2116.98,uploadedNav:2116.98}],updates:[],warnings:[],errors:[],duplicates:[],zeroUnits:[]};
  else if(p.action==='getFundValuationStatus')r={...r,fundResults:{F00002:{dates:[{date:'2026-10-23',navState:'EXISTING_CONFIRMED',
    unitsApplied:true,reconciled:true,valuationRequired:true,evaluationState:repaired?'EXISTING_VALID':'WRITE_REQUIRED',snapshotState:repaired?'EXISTING_VALID':'WRITE_REQUIRED'}]}}};
  else if(p.action==='collectKbFundNav'&&p.mode==='refresh'){repairs++;repaired=true;}
  else throw Error('unexpected write');
  return {ok:true,json:async()=>r};
 };
 const args={url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',now:new Date('2026-10-25T00:00:00Z'),fetchImpl,apply:true};
 assert.equal((await run(args)).derivedRepaired,1);assert.equal(repairs,1);
 repaired=false;
 await assert.rejects(()=>run({...args,fetchImpl:async(u,o)=>o.body?.get('action')==='collectKbFundNav'&&o.body?.get('mode')==='refresh'?{ok:true,json:async()=>({status:'error',message:'PRIVATE'})}:fetchImpl(u,o)}),/NAV_DERIVED_UNCLASSIFIED/);
}

{
 const {classifyFundError}=await import('./diagnose-backfill-status.mjs');
 for(const [input,expected] of [['','NONE'],['FUND_BUSY: FUND_CONTINUE PRIVATE','CONTINUATION'],['FUND_BUSY PRIVATE','BUSY'],['펀드 가격이력 쓰기 후 검증 실패: PRIVATE','PRICE_WRITE_VERIFICATION'],['저장된 펀드 기준가격 검증 실패: PRIVATE','NAV_CONFLICT'],['Service timed out PRIVATE','TIMEOUT'],['백업 실패 PRIVATE','BACKUP_FAILURE'],['PRIVATE_ACCOUNT_123','UNCLASSIFIED']]) {
  assert.equal(classifyFundError(input),expected);assert.ok(!JSON.stringify(summarizeCloseStatus({fundLastError:input})).includes('PRIVATE'));
 }
 const {resumeClose}=await import('./run-incomplete-close-resume.mjs');
 for(const kind of ['HTTP_ERROR','JSON_UNCERTAIN','NETWORK_UNCERTAIN']){
  const events=[];const fixture=structuredClone(workerLive);fixture.automation.tradeSnapshotWorkerTriggerAudit={scope:'CURRENT_USER',visibleCount:1,clockCount:1,nonClockCount:0,unknownCount:0};fixture.gasVersion=fixture.automation.gasVersion='9.282';fixture.automation.closeRun={state:'INCOMPLETE',stage:'FUND',runDate:'2026-10-24'};
  await assert.rejects(()=>resumeClose({url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',emit:x=>events.push(x),fetchImpl:async(_u,o)=>{
   if(o.body.get('accessToken')==='AUTOMATION_READONLY_AUTH_PROBE')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
   if(o.body.get('action')==='getAutomationStatus')return {ok:true,json:async()=>fixture};
   if(kind==='NETWORK_UNCERTAIN')throw Error('PRIVATE');
   return kind==='HTTP_ERROR'?{ok:false,status:502}:{ok:true,json:async()=>{throw Error('PRIVATE');}};
  }}),/RESUME_(?:REQUEST|HTTP|JSON).*UN[C]?ERTAIN/);
  assert.equal(events.length,1);assert.equal(events[0].requestState,kind);assert.ok(!JSON.stringify(events).includes('SECRET')&&!JSON.stringify(events).includes('PRIVATE'));
 }
}

// The actual server's IN_PROGRESS state must stop the collector before any source/write request.
{
 const {run}=await import('./collect-kb-fund-nav.mjs');let calls=0;
 const result=await run({url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',now:new Date('2026-10-26T12:00:00Z'),apply:true,
  fetchImpl:async(_url,opts)=>{calls++;assert.equal(opts.body.get('action'),'getAutomationStatus');return {ok:true,json:async()=>opts.body.get('accessToken')==='NAV_AUTH_PROBE'?{status:'error',message:'인증 실패'}:{status:'ok',gasVersion:'9.282',automation:{closeRun:{state:'ERROR',runDate:'2026-10-26'},fundAttempt:{state:'IN_PROGRESS'}}}};}});
 assert.equal(result.mode,'DEFERRED');assert.equal(result.complete,false);assert.equal(calls,2,'auth probe plus status only');
}
// A failed GAS transport must identify only the phase/type, never private error text.
// In particular, a timed-out import/refresh cannot be retried without readback.
{
 const {run}=await import('./collect-kb-fund-nav.mjs');
 const endpoint='https://script.google.com/macros/s/Test/exec';
 for(const name of ['TimeoutError','TypeError']){
  const privateError=Object.assign(Error('PRIVATE_ACCOUNT_AND_NAV'),{name});
  let calls=0;
  await assert.rejects(()=>run({url:endpoint,token:'SECRET',now:new Date('2026-10-25T00:00:00Z'),apply:true,
   fetchImpl:async(_url,o)=>{calls++;if(o.body?.get('accessToken')==='NAV_AUTH_PROBE')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};throw privateError;}
  }),error=>error.message===(name==='TimeoutError'?'NAV_STATUS_TIMEOUT_UNVERIFIED':'NAV_STATUS_NETWORK_UNVERIFIED')&&!error.message.includes('PRIVATE'));
  assert.equal(calls,2,'stop on first transport error and never reach a write');
 }
}
// HTTP response bodies may time out after successful headers. Only a true
// syntax error should be classified as malformed JSON.
{
 const {run}=await import('./collect-kb-fund-nav.mjs');
 for(const [name,kind] of [['TimeoutError','TIMEOUT'],['AbortError','TIMEOUT'],['TypeError','NETWORK'],['SyntaxError','JSON']]){
  let calls=0;
  await assert.rejects(()=>run({url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',now:new Date('2026-10-25T00:00:00Z'),apply:true,
   fetchImpl:async(_url,o)=>{calls++;return {ok:true,json:async()=>{if(o.body.get('accessToken')==='NAV_AUTH_PROBE')return {status:'error',message:'인증 실패'};throw Object.assign(Error('PRIVATE_ACCOUNT_AND_NAV'),{name});}};}
  }),error=>error.message==='NAV_STATUS_'+kind+'_UNVERIFIED'&&!error.message.includes('PRIVATE'));
  assert.equal(calls,2,'no write or retry after a body failure');
 }
}
console.log('NAV collector: allowlisted GAS phase, sanitized transport error and no retry PASS');
console.log('Collector active NAV owner: explicit deferred result, no external request or write: PASS');

{
 const {resumeClose}=await import('./run-incomplete-close-resume.mjs');
 const fixture=structuredClone(workerLive);fixture.gasVersion=fixture.automation.gasVersion='9.282';
 fixture.automation.tradeSnapshotWorkerTriggerAudit={scope:'CURRENT_USER',visibleCount:1,clockCount:1,nonClockCount:0,unknownCount:0,clockReady:true};
 fixture.automation.closeRun={state:'ERROR',stage:'ERROR',runDate:'2026-10-26'};
 fixture.automation.portfolioClose={runDate:'2026-10-26',priceOk:false,fundOk:true,errors:['SOURCE_PENDING']};
 fixture.automation.krxPublication={waiting:true,tradeDate:'2026-10-26',availableAfter:'2026-10-27T08:00:00+09:00'};
 fixture.automation.fundAttempt={state:'DONE',date:'2026-10-26'};fixture.automation.fundLastError='';fixture.automation.fundLastWarning='';
 let requests=0;
 const done=await resumeClose({url:'https://script.google.com/macros/s/Test/exec',token:'TEST',fetchImpl:async(_u,o)=>{requests++;assert.equal(o.body.get('action'),'getAutomationStatus');return {ok:true,json:async()=>o.body.get('accessToken')==='AUTOMATION_READONLY_AUTH_PROBE'?{status:'error',message:'인증 실패'}:fixture};}});
 assert.equal(done.complete,false);assert.equal(done.waitingPublication,true);assert.equal(done.fundComplete,true);assert.equal(requests,2,'already-complete NAV with publication wait performs no producer write');
}
console.log('Close resume: pending PRICE plus verified DONE NAV remains incomplete, no blind retry: PASS');

// Read-only recovery diagnosis must never reach an apply request, including a blocked preview.
{
 const {resumeClose}=await import('./run-incomplete-close-resume.mjs');
 for(const blocked of [false,true]){
  const events=[],calls=[];const fixture=structuredClone(workerLive);
  fixture.automation.tradeSnapshotWorkerTriggerAudit={scope:'CURRENT_USER',visibleCount:1,clockCount:1,nonClockCount:0,unknownCount:0};
  fixture.gasVersion=fixture.automation.gasVersion='9.282';
  fixture.automation.closeRun={state:'INCOMPLETE',stage:'FUND',runDate:'2026-10-24'};
  const result=await resumeClose({url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',readOnly:true,emit:x=>events.push(x),fetchImpl:async(_u,o)=>{
   const p=Object.fromEntries(o.body);calls.push(p);
   if(p.accessToken==='AUTOMATION_READONLY_AUTH_PROBE')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
   if(p.action==='getAutomationStatus')return {ok:true,json:async()=>fixture};
   assert.equal(p.apply,'0','diagnosis cannot submit apply=1');
   return {ok:true,json:async()=>({status:blocked&&p.phase==='continue'?'error':'ok',message:'PRIVATE'})};
  }});
  assert.equal(result.mode,'READ_ONLY');assert.equal(result.continueReady,!blocked);assert.equal(result.scheduleReady,true);
  assert.equal(calls.filter(p=>p.action==='resumeIncompletePortfolioClose').length,2);
  assert.deepEqual(events.map(e=>e.phase),['INITIAL_STATUS','continue','schedule']);
  assert.ok(events.every(e=>Number.isFinite(e.elapsedMs)&&e.elapsedMs>=0));
  assert.ok(!JSON.stringify(events).includes('SECRET')&&!JSON.stringify(events).includes('PRIVATE'));
 }
}

// Run actual server diagnostic hooks; fixed metadata only, bounded writes, failure isolation.
{
 const fs=await import('node:fs');const vm=await import('node:vm');
 const source=isolateGasBusinessLogic(fs.readFileSync('src/gas/apps_script.gs','utf8'));
 const block=source.slice(source.indexOf('function _resumeFundCheckpoint_'),source.indexOf('function _refreshFundValuations'));
 let writes=0,last,fail=false;
 const cx={Date,PropertiesService:{getScriptProperties:()=>({setProperty:(key,value)=>{if(fail)throw Error('PRIVATE');writes++;last=JSON.parse(value);}})},Logger:{log:()=>{throw Error('raw diagnostic log forbidden');}}};
 vm.runInNewContext(block,cx);
 const d={checkpointOnly:true,requestId:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',startedAt:Date.now()};
 cx._fundRecoveryDiagnosticStart(d,'PRIVATE_FUND','navWrite','PRIVATE_FUNCTION');
 cx._fundRecoveryDiagnosticFinish(d,'error',Error('PRIVATE_ACCOUNT'),{token:'SECRET'});
 assert.equal(last.stage,'navWrite');assert.ok(!JSON.stringify(last).includes('PRIVATE')&&!JSON.stringify(last).includes('SECRET'));
 cx._resumeFundCheckpoint_(d,'FAILED');assert.equal(last.stage,'FAILED');assert.equal(last.lastWorkStage,'navWrite');
 const before=writes;cx._resumeFundCheckpoint_(d,'PRIVATE_STAGE');assert.equal(writes,before);
 for(let i=0;i<100;i++)cx._resumeFundCheckpoint_(d,'snapshotWrite');
 assert.equal(writes,80);cx._resumeFundCheckpoint_(d,'DONE');assert.equal(writes,81);
 fail=true;assert.doesNotThrow(()=>cx._resumeFundCheckpoint_(d,'FAILED'));
 const {safeFundResumeCheckpoint}=await import('./diagnose-backfill-status.mjs');
 assert.equal(safeFundResumeCheckpoint({...last,secret:'SECRET'}).stage,'DONE');
 assert.ok(!JSON.stringify(safeFundResumeCheckpoint({...last,secret:'SECRET'})).includes('SECRET'));
 assert.equal(safeFundResumeCheckpoint({...last,stage:'PRIVATE'}),null);
 assert.equal(safeFundResumeCheckpoint({...last,requestId:'SECRET'}),null);
}

// Blocked schedule reports only an allowlisted reason and never starts continuation.
{
 const {resumeClose}=await import('./run-incomplete-close-resume.mjs');
 for(const code of ['CLOSE_RESUME_PRICE_VERIFY_FAILED','PRIVATE_ACCOUNT']){
  const events=[];const fixture=structuredClone(workerLive);fixture.gasVersion=fixture.automation.gasVersion='9.282';
  fixture.automation.tradeSnapshotWorkerTriggerAudit={scope:'CURRENT_USER',visibleCount:1,clockCount:1,nonClockCount:0,unknownCount:0};
  fixture.automation.closeRun={state:'INCOMPLETE',stage:'FUND',runDate:'2026-10-24'};
  let applied=0;
  await assert.rejects(()=>resumeClose({url:'https://script.google.com/macros/s/Test/exec',token:'SECRET',emit:x=>events.push(x),fetchImpl:async(_u,o)=>{
   const p=Object.fromEntries(o.body);
   if(p.accessToken==='AUTOMATION_READONLY_AUTH_PROBE')return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
   if(p.action==='getAutomationStatus')return {ok:true,json:async()=>fixture};
   if(p.apply==='1'){applied++;assert.equal(p.phase,'schedule');}
   return {ok:true,json:async()=>({status:'error',errorCode:code,message:'PRIVATE'})};
  }}),/RESUME_SCHEDULE_BLOCKED/);
  assert.equal(applied,1);assert.equal(events.at(-1).errorCode,code==='PRIVATE_ACCOUNT'?'UNCLASSIFIED':code);
  assert.ok(!JSON.stringify(events).includes('PRIVATE')&&!JSON.stringify(events).includes('SECRET'));
 }
}


// Manual fund continuation is write-capable. Require explicit typed
// acknowledgement; failed/skipped resume cannot fan out to NAV imports.
{
 const fs=await import('node:fs');
 const resume=fs.readFileSync('.github/workflows/issue-507-fund-close-resume.yml','utf8');
 const nav=fs.readFileSync('.github/workflows/kb-fund-nav-collect.yml','utf8');
 assert.ok(resume.includes('diagnose_only:')&&resume.includes('default: true'));
 assert.ok(resume.includes('confirm_recovery:')&&resume.includes("default: ''"));
 assert.ok(resume.includes("if: github.event_name == 'workflow_dispatch' && inputs.diagnose_only == false"));
 assert.ok(resume.includes("if [ \"$CONFIRM_RECOVERY\" != 'APPLY' ]; then"));
 assert.ok(resume.includes('RESUME_READ_ONLY:'));
 // No fan-out from KRX 52-week or historical fund-resume jobs.
 // Private NAV imports only enter via their own three weekday cron slots
 // or protected main-only workflow_dispatch (including the independent arm).
 assert.ok(!nav.includes('workflow_run:'),
   'independent KRX 52-week OHLC completion must not trigger private NAV');
 assert.ok(!nav.includes("workflows: ['issue-507-fund-close-resume']"));
 assert.ok(!nav.includes('github.event.workflow_run'),
   'old KRX source run guards must not linger in the private NAV jobs');
 assert.ok(!nav.includes("workflows: ['KRX 252-session 52-week market breadth archive (source only)']"));
 const scheduleOrManual="github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'";
 // The fifth event guard is the existing read-only candidate preview, not
 // a new write job. Check the individual guards instead of counting text.
 const jobBlock=name=>nav.split('\n  '+name+':\n')[1]?.split(/\n  [a-z][a-z-]*:\n/)[0]||'';
 for(const name of ['source-public','collect','hanwha-collect','postflight-readonly']){
  const block=jobBlock(name);
  assert.ok(block.includes(scheduleOrManual),name+' must retain scheduled/manual admission');
  assert.ok(block.includes("github.ref == 'refs/heads/main'"),name+' must remain main-only');
  if(name!=='source-public')assert.ok(!block.includes("github.event_name == 'push'"),name+' must not admit pushes');
 }
 const candidate=jobBlock('candidate-preview-readonly');
 assert.ok(candidate.includes(scheduleOrManual)&&candidate.includes("github.event_name == 'push'"));
 assert.ok(candidate.includes("needs['postflight-readonly'].result == 'failure'"));
 assert.ok(candidate.includes("needs['source-kofia-candidate'].outputs.preview_ready == 'true'"));
 assert.match(candidate,/preview-crosschecked-nav-readonly[.]mjs/);
 assert.doesNotMatch(candidate,/--apply|collectKbFundNav|collectHanwhaFundNav/);
 const arm=fs.readFileSync('.github/workflows/nav-independent-fallback-arm.yml','utf8');
 assert.match(arm,/gh workflow run kb-fund-nav-collect\.yml/,
  'independent NAV fallback must preserve protected dispatch');
 assert.ok(nav.includes('workflow_dispatch:'));
 assert.ok(nav.includes("cron: '30 0 * * 1-5'"), '09:30 KST post-publication schedule');
 assert.ok(!nav.includes("cron: '15 23 * * *'"), 'early 08:15 slot removed');
 assert.ok(nav.includes("cron: '10 9 * * 1-5'"), 'weekday-only evening NAV');
 assert.ok(nav.includes("cron: '17 10 * * 1-5'"), 'weekday-only late NAV');
 assert.ok(!nav.includes("cron: '10 0 * * 0,6'"), 'no weekend NAV schedule');
 assert.ok(nav.includes("github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'"));
}
console.log('Fund resume explicit APPLY consent and scheduled/manual NAV gating PASS');


// Dedicated fund status checks cannot offer an APPLY toggle and must never
// schedule or continue a write. Even failed HTTP read-back is safe to rerun.
{
 const fs=await import('node:fs');
 const d=fs.readFileSync('.github/workflows/issue-507-fund-status-readonly.yml','utf8');
 assert.ok(d.includes('name: issue-507-fund-status-readonly'));
 assert.ok(d.includes('workflow_dispatch:'));
 assert.ok(!d.includes('workflow_run:'));
 assert.ok(!d.includes('schedule:'));
 assert.ok(!d.includes('inputs:'));
 assert.ok(d.includes("RESUME_READ_ONLY: '1'"));
 assert.ok(d.includes('node scripts/run-incomplete-close-resume.mjs'));
 assert.ok(!d.includes('confirm_recovery'));
 assert.ok(!d.includes('APPLY:'));
 assert.ok(d.includes("github.ref == 'refs/heads/main'"));
}
console.log('Dedicated fund readonly status: no apply option, no scheduled fanout PASS');

// #734: the actual 2026-11-14 scheduled collector spent 300s on GAS STATUS.
// Both read-only STATUS gates have a bounded 120s deadline; no writer retry
// and no longer timeout is permitted before an authorized NAV import.
{
 const {run}=await import('./collect-kb-fund-nav.mjs');
 const observed=[],actions=[];
 const original=AbortSignal.timeout;
 AbortSignal.timeout=ms=>{observed.push(ms);return original(ms);};
 try{
  const result=await run({
   url:'https://script.google.com/macros/s/Test/exec',token:'TEST_SECRET',
   apply:true,now:new Date('2026-11-14T09:15:00Z'),
   fetchImpl:async(_url,o)=>{
    const action=o.body?.get('action');actions.push(action);
    assert.equal(action,'getAutomationStatus');
    return {ok:true,json:async()=>o.body?.get('accessToken')==='NAV_AUTH_PROBE'
      ?{status:'error',message:'인증 실패'}
      :{status:'ok',gasVersion:'9.294',automation:{
        closeRun:{state:'COMPLETE',runDate:'2026-11-13'},
        fundAttempt:{state:'IN_PROGRESS'},tradeSnapshotDeferredCount:0}}};
   }
  });
  assert.equal(result.mode,'DEFERRED');
  assert.deepEqual(observed,[120000,120000],
   'both KB STATUS requests must stay within the bounded read-only budget');
  assert.deepEqual(actions,['getAutomationStatus','getAutomationStatus'],
   'active writer short-circuits before every import/refresh');
 } finally {AbortSignal.timeout=original;}
}
console.log('ISSUE734_KB_STATUS_READ_BUDGET_PASS 120s_readonly_no_finance_writes');

// Preserve the reusable safety cases from the retired fixed-date wrapper.
// These synthetic requests never reach live GAS.
{
const url='https://script.google.com/macros/s/abc123/exec';
const token='NEVER_LOG_THIS_TOKEN';
const requested=[];
function fake({canRecover=true,applyOk=true,reason='SOURCE_INCOMPLETE'}={}){
  return async (_url,options)=>{
    assert.equal(options.method,'POST');
    const body=options.body;
    assert.equal(body.get('action'),'recoverPendingKrxClose');
    assert.equal(body.get('date'),'2026-10-16');
    const mode=body.get('apply');
    assert.ok(mode==='0'||mode==='1');
    requested.push(mode);
    if(body.get('accessToken')!==token)
      return {ok:true,json:async()=>({status:'error',message:'인증 실패'})};
    if(mode==='0')return {ok:true,json:async()=>({
      status:'ok',mode:'DRY_RUN',date:'2026-10-16',ready:canRecover,expected:37,reason:canRecover?'':reason
    })};
    return {ok:true,json:async()=>({
      status:'ok',mode:'APPLY',date:'2026-10-16',attempted:true,
      ok:applyOk,remaining:3
    })};
  };
}
const preview=await runTargetedRecovery({url,token,date:'2026-10-16',fetchImpl:fake()});
assert.equal(preview.mode,'DRY_RUN');
assert.deepEqual(requested,['0','0'],'default cannot call GAS apply');
requested.length=0;
await assert.rejects(()=>runTargetedRecovery({url,token,date:'2026-10-16',apply:true,
  fetchImpl:fake({canRecover:false})}),/TARGET_PREFLIGHT_SOURCE_INCOMPLETE/);
assert.deepEqual(requested,['0','0'],'no data write when official exact-date source missing');

assert.equal(classifyTargetedPreflight({
  status:'ok',mode:'DRY_RUN',date:'2026-11-03',
  ready:false,reason:'NOT_PENDING'
},'2026-11-03'),'TARGET_PREFLIGHT_NOT_PENDING');
assert.equal(classifyTargetedPreflight({
  status:'ok',mode:'DRY_RUN',date:'2026-11-03',
  ready:false,reason:'INVALID_HISTORICAL_DATE'
},'2026-11-03'),'TARGET_PREFLIGHT_INVALID_HISTORICAL_DATE');
assert.equal(classifyTargetedPreflight({
  status:'ok',mode:'DRY_RUN',date:'2026-11-03',
  ready:false,reason:'TOKEN_PRIVATE-ACCOUNT_12345'
},'2026-11-03'),'TARGET_PREFLIGHT_UNVERIFIED',
  'never print unknown raw source, identifiers or credential details');
assert.equal(classifyTargetedPreflight({
  status:'ok',mode:'DRY_RUN',date:'2026-11-03',
  ready:true,expected:37
},'2026-11-03'),null);
assert.equal(classifyTargetedPreflight({
  status:'ok',mode:'DRY_RUN',date:'2026-11-02',
  ready:false,reason:'NOT_PENDING'
},'2026-11-03'),'TARGET_PREFLIGHT_BLOCKED',
  'wrong-day response must not be accepted');
requested.length=0;
await assert.rejects(()=>runTargetedRecovery({url,token,date:'2026-10-16',apply:true,
  fetchImpl:fake({canRecover:false,reason:'NOT_PENDING'})}),/TARGET_PREFLIGHT_NOT_PENDING/);
assert.deepEqual(requested,['0','0'],'failed preflight must never reach financial apply');

requested.length=0;
const applied=await runTargetedRecovery({url,token,date:'2026-10-16',apply:true,fetchImpl:fake()});
assert.deepEqual(requested,['0','0','1']);
assert.equal(applied.mode,'APPLY');
assert.equal(applied.ok,true);
requested.length=0;
await assert.rejects(()=>runTargetedRecovery({url,token,date:'2026-10-16',apply:true,
  fetchImpl:fake({applyOk:false})}),/TARGET_APPLY_INCOMPLETE_VERIFY_BEFORE_RETRY/);
assert.doesNotMatch(JSON.stringify(applied),/NEVER_LOG_THIS_TOKEN/);
console.log('KRX shared targeted recovery: preflight failure, exact-day safety PASS');
}
