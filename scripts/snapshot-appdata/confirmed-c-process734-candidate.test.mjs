import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex');
const clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({
 get SpreadsheetApp(){throw Error('LIVE_SHEET');},get Drive(){throw Error('LIVE_DRIVE');},
 get ScriptApp(){throw Error('LIVE_TRIGGER');},get PropertiesService(){throw Error('LIVE_PROPERTIES');},
 get UrlFetchApp(){throw Error('LIVE_NETWORK');}
});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-c-process734-candidate'].map(load).join('\n'),ctx);
const canon=ctx._confirmedInputCanonical_,digest=v=>hash(canon(v));
const DAY='2026-12-29',PREV='2026-12-28',midnight=Date.parse(DAY+'T00:00:00+09:00')+86400000;
const dateAt=Date.parse(DAY+'T17:00:00+09:00'),scope={epoch:'fixture-c734',projectId:'fixture-p',cloudAppId:'fixture-c',packageSha:hash('package')};
export function fixture(){
 let now=dateAt,prior=null,close=null,inspectCount=0,calcCount=0,evidenceCount=0,policyReads=0,afterEvidence=null,afterCalc=null,afterClose=null;
 const cfg={...scope,mode:'ISOLATED_CANDIDATE_ONLY',approvedUntil:midnight+86400000};
 const rows={
  ledger:[[PREV,'buy','','Domestic','005930',10,100,'주식','',0,'','','','trade1'],
   [PREV,'buy','','US','NVDA',2,7000,'주식','',0,'','','','trade2'],
   [PREV,'buy','','Hanwha','F00001',1,1000,'펀드','',0,'','','','trade3'],
   [PREV,'buy','','KB','F00002',1,1000,'펀드','',0,'','','','trade4']],
  nav:[[DAY,'F00001','Hanwha',1200,PREV,1000,1200,'','HANWHA_2045_CRPE'],[DAY,'F00002','KB',1300,PREV,1000,1300,'','KB_VALUE_ST']],
  fundUnits:[['F00001','Hanwha','HANWHA_2045_CRPE',PREV,1000,''],['F00002','KB','KB_VALUE_ST',PREV,1000,'']],
  closingPrices:[[DAY,'005930','Domestic',120,'','KRX'],[PREV,'NVDA','US',6,'','NH_CLOSE']],
  fx:[[DAY,'USD',1400,'synthetic-official-fx','MAR']],
  referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['NVDA','US','주식','','USD','US'],['F00001','Hanwha','펀드','','KRW','KRX'],['F00002','KB','펀드','','KRW','KRX']],settings:{}}
 };
 const schemas={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const bundle={generation:14,calculationVersion:'gas-history-source-954fd4ae-r2',inputs:Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,{revision:'r1',schema:schemas[k],origin:'synthetic-confirmed',asOf:DAY,marketDates:{KRX:k==='closingPrices'?DAY:null,US:k==='closingPrices'?PREV:null,FX:k==='fx'?DAY:null},confirmed:true,contentSha:digest(v),data:v}]))};
 const actual=()=>clone(ctx._confirmedInputManifest_(bundle,hash));
 const initial=actual();
 const specs=[['KRX',DAY,'NH'],['US',PREV,'NH'],['F00001',DAY,'HANWHA'],['F00002',DAY,'KB'],['FX',DAY,'KMB']].map(([lane,date,provider])=>({lane,date,provider,planSha:hash('plan:'+lane)}));
 const body={...scope,ownerReviewed:true,active:true,scope:'C734_SHADOW_POLICY_ONLY',notBefore:dateAt-60000,expiresAt:midnight+3600000,
  approvalReceiptSha:hash('approval'),routes:['fixture-route'],triggerUids:{'fixture-route':'fixture-clock'},dates:[DAY],consumerSha:hash('consumer'),
  externalExclusionSha:hash('exclusion'),sourceFileIdSha:hash('file'),sourceVersion:'42',backupPolicySha:hash('backup'),required:{[DAY]:specs}};
 const live={...scope,triggerVerified:true,route:'fixture-route',triggerUid:'fixture-clock',singleWriter:true,sourceFrozen:true,
  legacyExcluded:true,externalExclusionSha:body.externalExclusionSha,sourceFileIdSha:body.sourceFileIdSha,sourceVersion:'42',headSha:hash('head'),source:initial.source,pending:false};
 const evidence=()=>specs.map(x=>({...x,observedAt:dateAt-60000,replayedAt:dateAt,rawReadback:true,replayVerified:true,rawSha:hash('raw:'+x.lane),receiptSha:hash('receipt:'+x.lane),replaySha:hash('replay:'+x.lane),source:actual().source,
  componentSha:bundle.inputs[x.lane==='FX'?'fx':x.lane==='KRX'||x.lane==='US'?'closingPrices':'nav'].contentSha}));
 let receipts=evidence();
 const calc=ctx._makeConfirmedFinancialCalculator_();
 const io={now:()=>now,hash,readPolicy:()=>{policyReads++;return {sha:digest(body),version:1,body:clone(body)};},readPolicyPin:()=>({sha:digest(body),version:1}),
  inspect:()=>{inspectCount++;return {...clone(live),observedAt:now};},
  readBundle:()=>clone(bundle),readEvidence:()=>{evidenceCount++;const r=clone(receipts);if(afterEvidence)afterEvidence();return r;},
  calculate:req=>{calcCount++;const r=calc(req);if(afterCalc)afterCalc();return r;},
  readEvaluation:()=>clone(prior),readCloseout:()=>{const r=clone(close);if(afterClose)afterClose();return r;}};
 const c=ctx._makeConfirmedCProcess734Candidate_(cfg,io);
 const req=()=>({date:DAY,policySha:digest(body),consumerSha:body.consumerSha,route:'fixture-route',triggerUid:'fixture-clock',expectedSource:clone(actual().source)});
 function direct(){return clone(calc({date:DAY,kind:'DAILY_CLOSE',calculationVersion:bundle.calculationVersion,
    manifest:actual().manifest,inputs:Object.fromEntries(Object.entries(bundle.inputs).map(([k,v])=>[k,v.data]))}).rows);}
 function retain(result){prior={key:result.key,verified:true,readbackVerified:true,receiptSha:hash('existing-eval'),source:clone(result.source),rows:direct(),rowsSha:result.rowsSha};}
 function seal(result){close={verified:true,existingContinuityVerified:true,restoreReadOnly:true,date:DAY,source:clone(result.source),rowsSha:result.rowsSha,
   archiveSha:hash('archive'),proofSha:hash('continuity'),coveredThrough:midnight};}
 const job=(lane='F00001',offset=0)=>({date:DAY,lane,provider:'fixture-provider',planSha:hash('plan'+lane),notBefore:dateAt-60000,expiresAt:dateAt+86400000,status:'WAITING_SOURCE',nextDue:dateAt+offset,attempts:0});
 const observe=(j,outcome,extra={})=>{const claim=c.claim(j,hash('fixture run:'+j.attempts+':'+now));return c.observe(claim,{key:c.jobKey(j),claimId:claim.claimId,date:j.date,lane:j.lane,provider:j.provider,outcome,...extra});};
 return {cfg,c,body,live,bundle,req,direct,retain,seal,job,observe,io,actual,stats:()=>({inspectCount,calcCount,evidenceCount,policyReads}),
  get receipts(){return receipts},get prior(){return prior},get close(){return close},advance:t=>{now=t;},now:()=>now,
  hookEvidence:f=>{afterEvidence=f;},hookCalc:f=>{afterCalc=f;},hookClose:f=>{afterClose=f;},refresh:()=>{live.source=actual().source;receipts=evidence();}};
}
test('candidate-only marker and no live GAS adapters',()=>{
 const f=fixture();assert.throws(()=>ctx._makeConfirmedCProcess734Candidate_({...f.cfg,mode:'PRODUCTION'},f.io),/CONFIG/);
 assert.equal(f.c.admission(f.req()).financialWrite,false);
});
test('due state selects oldest two only; no provider work on future, held or closed',()=>{
 const f=fixture(),j=[f.job('F00001'),f.job('F00002'),f.job('FX'),f.job('US',60000),{...f.job('KRX'),status:'CLOSED'}];
 const p=f.c.plan(j);assert.equal(p.due.length,2);assert.equal(p.remainingDue,1);assert.equal(p.nextDue,dateAt);
 assert.equal(f.c.plan([j[3],j[4]]).due.length,0);assert.equal(f.c.plan([j[3],j[4]]).nextDue,dateAt+60000);
 assert.equal(f.stats().inspectCount,0);assert.equal(f.stats().policyReads,0);
 assert.throws(()=>f.c.plan([j[0],j[0]]),/QUEUE_JOB/);
});
test('bounded provider retry, 401/403 hold, 429 2h, closure needs verified calendar',()=>{
 const f=fixture(),j=f.job();let a=f.observe(j,'NO_PUBLISHED_ROWS');assert.equal(a.nextDue,dateAt+20*60000);
 f.advance(a.nextDue);a=f.observe(a,'NO_PUBLISHED_ROWS');assert.equal(a.nextDue,dateAt+50*60000);
 f.advance(a.nextDue);a=f.observe(a,'NO_PUBLISHED_ROWS');assert.equal(a.nextDue,dateAt+110*60000);
 assert.equal(f.observe({...j,nextDue:f.now()},'RATE_LIMITED').nextDue,f.now()+120*60000);
 assert.equal(f.observe({...j,nextDue:f.now()},'ACCESS_DENIED').status,'ACCESS_HELD');
 assert.equal(f.observe({...j,nextDue:f.now()},'TEMPORARY_FAILURE').nextDue,f.now()+60*60000);
 assert.throws(()=>f.observe({...j,nextDue:f.now()},'APPROVED_CLOSED'),/CLOSED_PROOF/);
 assert.equal(f.observe({...j,nextDue:f.now()},'APPROVED_CLOSED',{calendarVerified:true,calendarSha:hash('calendar')}).status,'CLOSED');
});
test('exact collection is not replay or financial approval; wrong provider/date/bytes are rejected',()=>{
 const f=fixture(),j=f.job(),a={exactDate:DAY,rawReadback:true,receiptSha:hash('receipt'),rawSha:hash('raw')};
 assert.equal(f.observe(j,'EXACT_SOURCE_RECEIPT',a).status,'SOURCE_COLLECTED');
 assert.throws(()=>f.observe(j,'EXACT_SOURCE_RECEIPT',{...a,exactDate:PREV}),/RECEIPT/);
 assert.throws(()=>f.observe(j,'EXACT_SOURCE_RECEIPT',{...a,rawReadback:false}),/RECEIPT/);
 assert.throws(()=>f.observe(j,'EXACT_SOURCE_RECEIPT',{...a,provider:'wrong'}),/BINDING/);
});
test('sealed owner policy, active window, route and UID binding are mandatory',()=>{
 for(const change of [f=>f.body.active=false,f=>f.body.ownerReviewed=false,f=>f.body.expiresAt=f.now(),f=>f.body.expiresAt=f.cfg.approvedUntil+1,
   f=>f.body.triggerUids['fixture-route']='wrong',f=>f.body.scope='PRODUCTION']){
  const f=fixture();change(f);assert.equal(f.c.admission(f.req()).outcome,'POLICY_HELD');
 }
 const f=fixture();assert.equal(f.c.admission({...f.req(),policySha:hash('other')}).outcome,'POLICY_HELD');
});
test('current external exclusion, freeze, exact version, writer and head required',()=>{
 for(const change of [f=>f.live.legacyExcluded=false,f=>f.live.sourceFrozen=false,f=>f.live.sourceVersion='44',
   f=>f.live.externalExclusionSha=hash('other'),f=>f.live.sourceFileIdSha=hash('other'),f=>f.live.singleWriter=false,
   f=>f.live.triggerVerified=false,f=>f.live.pending=true,f=>f.live.triggerUid='wrong',f=>f.live.headSha='invalid']){
  const f=fixture();change(f);assert.equal(f.c.admission(f.req()).outcome,'ADMISSION_HELD');
 }
});
test('actual existing calculator yields identical row digest using real input manifest and work key',()=>{
 const f=fixture(),p=f.c.evaluate(f.req());assert.equal(p.outcome,'SOURCE_CONFIRMED_PREVIEW');assert.equal(p.rowsSha,digest(f.direct()));
 assert.equal(p.key,ctx._confirmedInputWorkKey_(f.cfg.epoch,'DAILY_CLOSE',DAY,f.actual().source,hash));
 assert.equal(p.financialWrite,false);assert.equal(p.eodVerified,false);assert.equal(f.stats().calcCount,1);
});
test('same manifest and independently verified readback skip calculator; early source readback is not EOD',()=>{
 const f=fixture(),a=f.c.evaluate(f.req());f.retain(a);f.seal(a);
 const b=f.c.evaluate(f.req());assert.equal(b.outcome,'SOURCE_CONFIRMED_READBACK_SHADOW');assert.equal(b.calculated,false);
 assert.equal(b.eodVerified,false);assert.equal(f.stats().calcCount,1);
 f.advance(midnight+60000);assert.equal(f.c.evaluate(f.req()).outcome,'EOD_VERIFIED_SHADOW');assert.equal(f.stats().calcCount,1);
});
test('EOD must have independent continuity, archive, matching source, row hash, restore, and coverage',()=>{
 for(const change of [f=>f.close.existingContinuityVerified=false,f=>f.close.restoreReadOnly=false,f=>f.close.rowsSha=hash('wrong'),
  f=>f.close.coveredThrough=midnight-1,f=>f.close.archiveSha='bad',f=>f.close.source.sourceGeneration++]){
  const f=fixture(),a=f.c.evaluate(f.req());f.retain(a);f.seal(a);f.advance(midnight+60000);change(f);
  assert.equal(f.c.evaluate(f.req()).outcome,'SOURCE_CONFIRMED_READBACK_SHADOW');
 }
});
test('missing, wrong date, wrong provider, stale replay and mismatched component never become exact',()=>{
 for(const change of [f=>f.receipts.pop(),f=>f.receipts[1].date=DAY,f=>f.receipts[2].provider='wrong',
  f=>f.receipts[3].observedAt=f.now()+1,f=>f.receipts[3].replayedAt=f.now()+1,f=>f.receipts[3].replayVerified=false,f=>f.receipts[3].rawReadback=false,f=>f.receipts[3].source.sourceGeneration++,
  f=>f.receipts[3].componentSha=hash('other'),f=>f.receipts[4].planSha=hash('other'),f=>f.receipts.push(clone(f.receipts[3]))]){
  const f=fixture();change(f);const p=f.c.evaluate(f.req());assert.equal(p.outcome,'SOURCE_HELD');assert.equal(f.stats().calcCount,0);
 }
});
test('reviewed plan cannot omit mandatory NAV, US or exact-date FX',()=>{
 for(const change of [f=>f.body.required[DAY]=f.body.required[DAY].filter(x=>x.lane!=='F00002'),
  f=>f.body.required[DAY]=f.body.required[DAY].filter(x=>x.lane!=='US'),
  f=>f.body.required[DAY].find(x=>x.lane==='FX').date=PREV]){
  const f=fixture();change(f);assert.throws(()=>f.c.evaluate(f.req()),/REQUIRED/);
 }
});
test('changed or corrupted readback forces full calculation, never a terminal state',()=>{
 for(const change of [f=>f.prior.rows[0][7]++,f=>f.prior.receiptSha='bad',f=>f.prior.readbackVerified=false]){
  const f=fixture(),a=f.c.evaluate(f.req());f.retain(a);change(f);
  assert.equal(f.c.evaluate(f.req()).outcome,'SOURCE_CONFIRMED_PREVIEW');assert.equal(f.stats().calcCount,2);
 }
});
test('new input generates new work key and recomputes actual rows, no stale receipt reuse',()=>{
 const f=fixture(),a=f.c.evaluate(f.req());f.retain(a);
 f.bundle.generation++;f.bundle.inputs.closingPrices.data[0][3]=130;
 f.bundle.inputs.closingPrices.contentSha=digest(f.bundle.inputs.closingPrices.data);
 f.refresh();const b=f.c.evaluate(f.req());assert.notEqual(a.key,b.key);assert.notEqual(a.rowsSha,b.rowsSha);assert.equal(f.stats().calcCount,2);
});
test('approval revoke, expiry, input/head change during work force hold, including post-closeout read',()=>{
 for(const change of [f=>f.body.active=false,f=>f.advance(f.body.expiresAt),f=>f.live.headSha=hash('other'),f=>f.live.pending=true,
  f=>f.live.sourceVersion='43',f=>f.live.source.sourceGeneration++]){
  const f=fixture();f.hookCalc(()=>change(f));assert.equal(f.c.evaluate(f.req()).outcome,'PRECOMMIT_DRIFT');
 }
 const f=fixture(),a=f.c.evaluate(f.req());f.retain(a);f.seal(a);f.advance(midnight+60000);f.hookClose(()=>{f.body.active=false;});
 assert.equal(f.c.evaluate(f.req()).outcome,'PRECOMMIT_DRIFT');
});
test('RAW target watermark ignores newly arriving objects, retains only exact externally verified versions',()=>{
 const f=fixture(),storePolicySha=hash('store'),target={...scope,storePolicySha,watermark:2};
 const a={sha:hash('a'),sequence:1,externalId:'file-a',externalVersion:3,externalVersionVerified:true};
 const b={sha:hash('b'),sequence:2,externalId:'file-b',externalVersion:4,externalVersionVerified:true};
 const later={sha:hash('later'),sequence:3};target.inventorySha=digest([[1,a.sha],[2,b.sha]]);
 const proof=x=>({...x,storePolicySha,bytesVerified:true,readbackSha:x.sha});
 let p=f.c.rawPlan(target,[a,b,later],[proof(a)]);
 assert.deepEqual(clone(p.retained),[a.sha]);assert.equal(p.due[0].action,'VERIFY_EXISTING_BYTES');assert.equal(p.later,1);
 p=f.c.rawPlan(target,[a,b,later],[proof(a),proof(b)]);assert.equal(p.objectCoverageComplete,true);
 assert.equal(p.backupComplete,false);assert.equal(p.restoreVerified,false);
 const bad={...a,externalVersion:4};
 p=f.c.rawPlan(target,[bad,b,later],[proof(a),proof(b)]);assert.equal(p.due[0].sha,a.sha);assert.equal(p.remaining,1);
 p=f.c.rawPlan(target,[{...a,externalVersionVerified:false},b],[proof(a),proof(b)]);assert.equal(p.remaining,1);
 const switched={...target,storePolicySha:hash('new store')};p=f.c.rawPlan(switched,[a,b],[proof(a),proof(b)]);assert.equal(p.remaining,2);assert.throws(()=>f.c.rawPlan(target,[a],[proof(a)]),/RAW_INVENTORY_DRIFT/);
});
test('RAW current target cannot silently reuse ambiguous receipts or infer completion from copy',()=>{
 const f=fixture(),target={...scope,storePolicySha:hash('store'),watermark:1};
 const a={sha:hash('a'),sequence:1};target.inventorySha=digest([[1,a.sha]]);
 const p=f.c.rawPlan(target,[a],[]);assert.equal(p.due[0].action,'COPY_OBJECT');assert.equal(p.backupComplete,false);
 assert.throws(()=>f.c.rawPlan(target,[a,a],[]),/RAW_ITEM/);
 const r={...a,storePolicySha:target.storePolicySha,externalId:'file',externalVersion:1};
 assert.throws(()=>f.c.rawPlan(target,[a],[r,r]),/RAW_RECEIPT/);
});
test('in-flight source claim is never recollected until independent journal/receipt readback',()=>{
 const f=fixture(),j=f.job(),claim=f.c.claim(j,hash('run'));
 const p=f.c.plan([claim]);assert.equal(p.due.length,0);assert.equal(p.uncertain.length,1);
 assert.throws(()=>f.c.claim(claim,hash('second')),/CLAIM/);
 assert.throws(()=>f.c.reconcileClaim(claim,{key:f.c.jobKey(j),claimId:claim.claimId,outcome:'NO_DURABLE_RECEIPT',independentReadback:true}),/CLAIM_UNCERTAIN/);
 const receipt={key:f.c.jobKey(j),claimId:claim.claimId,outcome:'EXACT_SOURCE_RECEIPT',independentReadback:true,date:DAY,provider:j.provider,lane:j.lane,
   exactDate:DAY,rawReadback:true,rawSha:hash('raw'),receiptSha:hash('receipt')};
 const collected=f.c.reconcileClaim(claim,receipt);assert.equal(collected.status,'SOURCE_COLLECTED');
 assert.equal(f.c.plan([collected]).due.length,0);assert.equal(f.c.plan([collected]).replay.length,1);
 const retry=f.c.reconcileClaim(claim,{key:f.c.jobKey(j),claimId:claim.claimId,outcome:'NO_DURABLE_RECEIPT',independentReadback:true,noPending:true});
 assert.equal(retry.status,'RETRY');assert.equal(f.c.plan([retry]).due.length,0);
});
test('source generation drift replays retained bytes, not provider re-collection',()=>{
 const f=fixture(),j=f.job(),collected=f.observe(j,'EXACT_SOURCE_RECEIPT',{exactDate:DAY,rawReadback:true,rawSha:hash('raw'),receiptSha:hash('receipt')});
 const s=f.actual().source,proof={key:f.c.jobKey(j),date:DAY,provider:j.provider,receiptSha:collected.receiptSha,rawSha:collected.rawSha,
  verified:true,replaySha:hash('replay'),source:s};
 const ready=f.c.replay(collected,proof,s);assert.equal(ready.status,'EXACT_REPLAY_VERIFIED');assert.equal(f.c.plan([ready],2,s).replay.length,0);
 const changed={...s,sourceGeneration:s.sourceGeneration+1,manifestSha:hash('new')},p=f.c.plan([ready],2,changed);
 assert.equal(p.due.length,0);assert.equal(p.replay.length,1);
 assert.throws(()=>f.c.replay(ready,proof,changed),/REPLAY_PROOF/);
});
test('single immutable policy media read within candidate evaluation; pin version drift re-holds',()=>{
 const f=fixture();assert.equal(f.c.evaluate(f.req()).outcome,'SOURCE_CONFIRMED_PREVIEW');assert.equal(f.stats().policyReads,1);
 const g=fixture();let version=1;g.io.readPolicyPin=()=>({sha:digest(g.body),version});g.hookCalc(()=>{version=2;});
 assert.equal(g.c.evaluate(g.req()).outcome,'PRECOMMIT_DRIFT');assert.equal(g.stats().policyReads,1);
});
test('RAW interrupted copy is recoverable from exact independently observed bytes/version, not copied twice',()=>{
 const f=fixture(),target={...scope,storePolicySha:hash('store'),watermark:1};
 const text='synthetic immutable RAW object',item={sha:hash(text),sequence:1,externalId:'fixture-external',externalVersion:7,externalVersionVerified:true};
 const raw={id:item.externalId,version:7,afterVersion:7,text,storePolicySha:target.storePolicySha};target.inventorySha=digest([[1,item.sha]]);
 assert.equal(f.c.rawPlan(target,[item],[]).due[0].action,'VERIFY_EXISTING_BYTES');
 const receipt=f.c.rawReadback(target,item,raw);assert.equal(f.c.rawPlan(target,[item],[receipt]).remaining,0);
 assert.equal(f.c.rawPlan(target,[item],[receipt]).backupComplete,false);
 for(const changed of [{...raw,afterVersion:8},{...raw,text:'changed'},{...raw,storePolicySha:hash('wrong')}])
  assert.throws(()=>f.c.rawReadback(target,item,changed),/RAW_READBACK/);
});
test('future evaluation and impossible collection windows held before any source work',()=>{
 const f=fixture();assert.throws(()=>f.c.evaluate({...f.req(),date:'2026-12-30'}),/REQUEST/);
 const j=f.job();assert.throws(()=>f.c.plan([{...j,date:'2026-12-30'}]),/JOB/);
 assert.equal(f.c.plan([{...j,nextDue:j.expiresAt}]).nextDue,null);
});
test('RAW missing inventory member or unexpected replacement cannot silently complete a sealed watermark',()=>{
 const f=fixture(),a={sha:hash('a'),sequence:1},b={sha:hash('b'),sequence:2};
 const target={...scope,storePolicySha:hash('store'),watermark:2,inventorySha:digest([[1,a.sha],[2,b.sha]])};
 assert.throws(()=>f.c.rawPlan(target,[a],[]),/RAW_INVENTORY_DRIFT/);
 assert.throws(()=>f.c.rawPlan(target,[a,{...b,sha:hash('other')}],[]),/RAW_INVENTORY_DRIFT/);
 assert.equal(f.c.rawPlan(target,[b,a,{sha:hash('new'),sequence:3}],[]).remaining,2);
});
