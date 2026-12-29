import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const legacy=readFileSync(new URL('../../src/gas/apps_script.gs',import.meta.url),'utf8');
const generated=load('confirmed-financial-calculator');
const names=['_cleanCode','_normalizeDate','_normalizeDatetime','_isFundCode','_fundDate','getCodeItems','_readFundUnits','_applyHoldingTrade','_snapshotHoldingState','_buildHoldingsByRequestedDate','_fundUnitsAtDate','_applyFundUnitLifecycleToSnapshotHoldings','_indexedLatest','_indexedFundEvaluation','_dedupeSnapshotRows','_buildSnapshotRangeIndexes','_historySourceRows'];
const date='2026-12-10',prev='2026-12-09',later='2026-12-11';
const clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS');},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS');}});
vm.runInContext(load('independent-writer-gate')+'\n'+generated,ctx);
const calculate=ctx._makeConfirmedFinancialCalculator_();
function fixture(){
 const inputs={
  ledger:[[prev,'buy','','Domestic','005930',10,100,'주식','',0,'','','','fixture-trade-1'],[date,'sell','','Domestic','005930',2,110,'주식','',0,'','','','fixture-trade-2'],
   [prev,'buy','','US stock','NVDA',2,7000,'주식','',0,'','','','fixture-trade-3'],[prev,'buy','','Fund','F00001',1,1000,'펀드','',0,'','','','fixture-trade-4']],
  nav:[[prev,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']],
  fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',prev,1000,'']],
  closingPrices:[[date,'005930','Domestic',120,'','KRX'],[prev,'NVDA','US stock',6,'','NH_CLOSE'],[later,'NVDA','US stock',90,'','NH_CLOSE']],
  fx:[[prev,'USD',1400,'synthetic-official-fx','MAR'],[later,'USD',3000,'synthetic-official-fx','MAR']],
  referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['NVDA','US stock','주식','','USD','US'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}
 };
 const schema={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',
  closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const components=Object.fromEntries(Object.entries(schema).map(([n,s])=>[n,{schema:s,asOf:later,confirmed:true}]));
 return {date,kind:'DAILY_CLOSE',calculationVersion:'gas-history-source-954fd4ae-r2',manifest:{components},inputs};
}
const run=f=>clone(calculate(f)).rows;
const byCode=rows=>Object.fromEntries(rows.map(r=>[r[1],r]));
test('existing financial calculation bodies remain exact; no silent policy drift',()=>{
 for(const n of names){
  const a=legacy.indexOf('function '+n+'('),z=legacy.indexOf('\n}',a);
  assert.ok(a>=0&&z>a,n);assert.ok(generated.includes(legacy.slice(a,z+2)),n);
 }
 assert.ok(generated.includes(legacy.match(/^var FUND_PROVIDERS = [\s\S]*?^};/m)[0]));
 assert.ok(generated.includes(legacy.match(/^var PRICE_HISTORY_UNVERIFIED_SOURCES = .*;$/m)[0]));
});
test('legacy calculations evaluate domestic sell, US close+FX and fund NAV from captured inputs only',()=>{
 const f=fixture(),copy=clone(f),r=byCode(run(f));
 assert.deepEqual(f,copy);
 assert.equal(r['005930'][3],8);assert.equal(r['005930'][5],800);assert.equal(r['005930'][7],960);
 assert.equal(r.NVDA[7],16800);assert.equal(r.NVDA[10],'NH_CLOSE_CARRY@'+prev);
 assert.equal(r.F00001[7],1200);assert.equal(r.F00001[10],'FUND_NAV_CARRY@'+prev);
});
test('existing history policy: verified auto outranks manual, future dates excluded, split blocks prior close',()=>{
 const f=fixture();
 f.inputs.closingPrices.push([date,'005930','Domestic',500,date+' 10:00:00','MANUAL']);
 assert.equal(byCode(run(f))['005930'][7],960);
 f.inputs.ledger.push([date,'split','','US stock','NVDA','','','주식','',2,'','','','fixture-trade-split']);
 assert.throws(()=>run(f),/주식분할 이후 종가 미확정/);
 f.inputs.closingPrices.push([date,'NVDA','US stock',3,'','NH_CLOSE']);
 assert.equal(byCode(run(f)).NVDA[7],16800);
});
test('preserved fund pending marker is never a valuation; verified NAV outranks same-day manual',()=>{
 let f=fixture();
 // Stored historical rows have positive amounts; a pending marker is not a NAV.
 f.inputs.closingPrices.push([date,'F00001','Fund',999,'','MANUAL'],[date,'F00001','Fund',777,'','FUND_NAV_CARRY_INPUT_REQUIRED']);
 let row=byCode(run(f)).F00001;
 assert.equal(row[7],1200);assert.equal(row[10],'FUND_NAV_CARRY@'+prev);
 f.inputs.nav=[];
 f.inputs.closingPrices=f.inputs.closingPrices.filter(r=>r[5]!=='MANUAL');
 assert.throws(()=>run(f),/확정 평가가격 없음/);
 f.inputs.closingPrices=f.inputs.closingPrices.filter(r=>r[5]!=='FUND_NAV_CARRY_INPUT_REQUIRED');
 f.inputs.closingPrices.push([date,'F00001','Fund',999,'','MANUAL']);
 row=byCode(run(f)).F00001;
 assert.equal(row[7],999);assert.equal(row[10],'MANUAL');
});
test('NAV conflict, missing FX, provisional price, zero units and empty positions are handled fail closed',()=>{
 let f=fixture();f.inputs.nav.push([date,'F00001','Fund',1300,prev,1000,1300,'','HANWHA_2045_CRPE']);
 assert.throws(()=>run(f),/펀드 확정 NAV 충돌/);
 f=fixture();f.inputs.fx=[];assert.throws(()=>run(f),/확정 환율 없음/);
 f=fixture();f.inputs.closingPrices[1][5]='UNVERIFIED_CLOSE';assert.throws(()=>run(f),/확정 평가가격 없음/);
 f=fixture();f.inputs.fundUnits.push(['F00001','Fund','HANWHA_2045_CRPE',date,0,'']);
 assert.equal(byCode(run(f)).F00001,undefined);
 f.inputs.ledger=[];assert.throws(()=>run(f),/EMPTY_NOT_CONFIRMED/);
});
test('schema, provenance, reference and conflicting FX fail before calculation',()=>{
 let f=fixture();f.manifest.components.ledger.confirmed=false;assert.throws(()=>run(f),/INPUT_SCHEMA_OR_ASOF/);
 f=fixture();f.inputs.referenceData.codeRows[1][4]='';assert.throws(()=>run(f),/ROW_INVALID/);
 f=fixture();f.inputs.fx.push([prev,'USD',1401,'synthetic-official-fx','MAR']);assert.throws(()=>run(f),/FX_CONFLICT/);
 f=fixture();f.calculationVersion='unreviewed';assert.throws(()=>run(f),/VERSION_OR_DATE/);
});

const hash=s=>createHash('sha256').update(s).digest('hex');
function runtimeFixture(extraClose=false){
 const context=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS');},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS');}});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-input-authority',
  'confirmed-calculation-coordinator','confirmed-financial-calculator','confirmed-portfolio-runtime','trigger-binding','confirmed-operating-entry','confirmed-source-publication','confirmed-portable-backup','confirmed-device-mutation'].map(load).join('\n'),context);
 let head=null,pending=null,locked=false,count=0;const objects=new Map();
 let readHook=null;
 let hashes=0,heads=0,pendingReads=0;
 const stats={get:()=>({hashes,heads,pendingReads}),reset:()=>{hashes=heads=pendingReads=0;}};
 const port={hash:s=>{hashes++;return hash(s);},bytes:s=>Buffer.byteLength(s),
  lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  getHead:()=>{heads++;return clone(head);},getPending:()=>{pendingReads++;return clone(pending);},
  setHead(v){assert.equal(locked,true);head=clone(v);},
  setPending(v){assert.equal(locked,true);pending=clone(v);},
  createObject(name,text){assert.equal(locked,true);const id='confirmed_runtime_object_'+(++count);objects.set(id,{name,text});return {id,name};},
  readObject(ref){assert.equal(locked,true);if(readHook)readHook(ref);return objects.get(ref.id);}
 };
 const cfg={epoch:'confirmed-runtime-fixture',maxObjectBytes:1000000,
  credentialSha:hash('new-synthetic-credential-'.repeat(3)),legacyCredentialSha:hash('old-synthetic-credential-'.repeat(3))};
 const auth={epoch:cfg.epoch,credential:'new-synthetic-credential-'.repeat(3)};
 const f=fixture(),inputs={};
 if(extraClose)f.inputs.closingPrices.push([prev,'005930','Domestic',110,'','KRX']);
 for(const [name,data] of Object.entries(f.inputs)){
  inputs[name]={...f.manifest.components[name],revision:'r1',origin:'synthetic-confirmed',
   marketDates:{KRX:name==='closingPrices'?later:null,US:name==='closingPrices'?later:null,FX:name==='fx'?later:null},
   contentSha:hash(context._confirmedInputCanonical_(data)),data};
 }
 const bundle={generation:1,calculationVersion:f.calculationVersion,inputs};
 const source=clone(context._confirmedInputManifest_(bundle,hash)).source;
 const rows=run(f);
 const runtime=context._makeConfirmedPortfolioRuntime_(port,cfg);
 runtime.initialize(bundle,{schema:1,epoch:cfg.epoch,generation:1,digest:hash(JSON.stringify(rows)),source,rows,journal:[]});
 const reviseFx=()=>{
  const next=clone(bundle);next.generation=2;next.inputs.fx.revision='r2';
  next.inputs.fx.data[0][2]=1500;next.inputs.fx.contentSha=hash(context._confirmedInputCanonical_(next.inputs.fx.data));
  return runtime.publishInputs(next,source);
 };
 return {runtime,auth,context,port,cfg,bundle,source,stats,seed:clone(head),count:()=>count,reviseFx,setReadHook:fn=>{readHook=fn;}};
}
test('composed runtime runs actual financial calculator once across seven calculation handlers and two device requests',()=>{
 const f=runtimeFixture(),r=f.runtime,auth=f.auth,initial=clone(r.readForDevice(auth));
 const handlers=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845',
  'runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010',
  'runDeferredFundAfterPortfolioCloseFailure'];
 const jobs=handlers.map(h=>clone(r.runForHandler(h,{...auth,date,targetVerified:true})).job);
 assert.equal(jobs[0].reused,false);
 assert.ok(jobs.slice(1).every(j=>j.reused));
 assert.equal(new Set(jobs.map(j=>j.eventId)).size,1);
 const pc=clone(r.runForDevice({...auth,date,checkpoint:initial.checkpoint}));
 const android=clone(r.runForDevice({...auth,date,checkpoint:pc.view.checkpoint}));
 assert.deepEqual(pc.job.receipt,jobs[0].receipt);
 assert.deepEqual(android.job.receipt,pc.job.receipt);
 assert.equal(f.count(),3);
 assert.equal(byCode(android.view.rows).NVDA[7],16800);
 assert.equal(android.view.lastCommitInputMatchesCurrent,true);
});
test('source update is distinguishable from calculation; stale device checkpoint fails and latest view reconciles',()=>{
 const f=runtimeFixture(),r=f.runtime,auth=f.auth;
 const before=clone(r.readForDevice(auth));r.runForDevice({...auth,date,checkpoint:before.checkpoint});
 const old=clone(r.readForDevice(auth));f.reviseFx();
 const newInput=clone(r.readForDevice(auth));
 assert.equal(newInput.lastCommitInputMatchesCurrent,false);
 assert.equal(newInput.checkpoint[1],old.checkpoint[1]);
 assert.notEqual(newInput.checkpoint[4],old.checkpoint[4]);
 assert.throws(()=>r.runForDevice({...auth,date,checkpoint:old.checkpoint}),/STALE_CHECKPOINT/);
 const done=clone(r.runForDevice({...auth,date,checkpoint:newInput.checkpoint}));
 assert.equal(byCode(done.view.rows).NVDA[7],18000);
 assert.equal(done.view.lastCommitInputMatchesCurrent,true);
 assert.equal(f.count(),5);
});
test('watchdog and edit notifications never become snapshot saves; handler requires verified target date',()=>{
 const f=runtimeFixture(),r=f.runtime,auth=f.auth;
 for(const h of ['runPortfolioCloseWatchdog2030','handleSnapshotIntegritySheetEdit','handleSnapshotIntegritySheetChange']){
  const outcome=clone(r.runForHandler(h,{...auth,date,targetVerified:true}));
  assert.equal(outcome.calculationExecuted,false);assert.equal(outcome.job,null);
 }
 assert.throws(()=>r.runForHandler('runPortfolioHistoricalBackfill0010',{...auth,date}),/TARGET_DATE_REQUIRED/);
 assert.throws(()=>r.runForHandler('unknown',{...auth,date,targetVerified:true}),/HANDLER_UNKNOWN/);
 assert.throws(()=>r.runForDevice({...auth,date}),/DEVICE_CHECKPOINT_REQUIRED/);
 assert.throws(()=>r.readForDevice({...auth,credential:'old-synthetic-credential-'.repeat(3)}),/AUTH_DENIED/);
 assert.equal(f.count(),2);
});

test('actual legacy blank domestic and fund currency is compatible; foreign ambiguity and duplicate trade IDs fail',()=>{
 const f=fixture();f.inputs.referenceData.codeRows[0][4]='';f.inputs.referenceData.codeRows[0][5]='KR';
 f.inputs.referenceData.codeRows[2][4]='';f.inputs.referenceData.codeRows[2][5]='OTHER';
 const r=byCode(run(f));assert.equal(r['005930'][7],960);assert.equal(r.F00001[7],1200);assert.equal(r.NVDA[7],16800);
 f.inputs.referenceData.codeRows[1][4]='';assert.throws(()=>run(f),/ROW_INVALID/);
 f.inputs.referenceData.codeRows[1][4]='USD';
 f.inputs.ledger[1][13]=f.inputs.ledger[0][13];assert.throws(()=>run(f),/TRADE_ID_CONFLICT/);
});
test('FX source/method and full ledger metadata are mandatory for revised input schema',()=>{
 const f=fixture();f.inputs.fx[0][3]='';assert.throws(()=>run(f),/ROW_INVALID/);
 f.inputs.fx[0][3]='synthetic-official-fx';f.inputs.fx[0][4]='';assert.throws(()=>run(f),/ROW_INVALID/);
 f.inputs.fx[0][4]='MAR';f.inputs.ledger[0][13]='';assert.throws(()=>run(f),/ROW_INVALID/);
});

function entryFixture(extraClose=false){
 const f=runtimeFixture(extraClose),r=f.runtime,auth=f.auth;
 const handlers=['runPendingTradeSnapshotRebuild','runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845',
  'runPortfolioCloseBackfill2210','runPortfolioHistoricalBackfill2240','runPortfolioHistoricalBackfill0010',
  'runDeferredFundAfterPortfolioCloseFailure','runPortfolioCloseWatchdog2030','handleSnapshotIntegritySheetEdit','handleSnapshotIntegritySheetChange'];
 const triggers=Object.fromEntries(handlers.map((h,i)=>[h,{uid:'synthetic-'+i,
  eventType:i===8?'ON_EDIT':i===9?'ON_CHANGE':'CLOCK',source:i>=8?'synthetic-sheet':''}]));
 const cfg={epoch:auth.epoch,release:hash('synthetic-release'),identity:'synthetic-owner',triggers};
 const control={mode:'CONFIRMED',epoch:cfg.epoch,release:cfg.release,writesOpen:true,legacyWriteDisabled:true,activeLegacyWriters:0};
 let leased=false,resolves=0,observations=0;
 const io={withExecutionLease(fn){assert.equal(leased,false);leased=true;try{return fn();}finally{leased=false;}},
  readControl(){assert.equal(leased,true);return clone(control);},
  resolveTarget(route,requested,source){assert.equal(leased,true);resolves++;return {date:requested??date,source,
   confirmed:true,readinessSha:hash('synthetic-verified-readiness')};},
  readOwnerCredential(){assert.equal(leased,true);return auth.credential;},
  listOwnerTriggers(){return Object.entries(triggers).map(([handler,t])=>({handler,...t}));},
  now:()=>100000,hash,runNonce:()=> 'synthetic-run-nonce',
  handleObservation(binding,role){assert.equal(leased,true);assert.ok(binding.runId);observations++;return {recorded:true,role};}
 };
 const entry=f.context._makeConfirmedOperatingEntry_(r,cfg,io);
 const post=(req,overrides={})=>clone(entry.handleHttp({postData:{type:'application/json',contents:JSON.stringify(req)},...overrides}));
 const read=()=>post({action:'read',...auth});
 const save=(checkpoint,more={})=>post({action:'recalculateDate',...auth,date,checkpoint,...more});
 const trigger=h=>clone(entry.handleTrigger(h,{triggerUid:triggers[h].uid}));
 return {...f,entry,io,control,auth,read,save,post,trigger,resolves:()=>resolves,observations:()=>observations};
}
test('authenticated device and registered clock route share one real calculation receipt, including midnight target',()=>{
 const f=entryFixture(),start=f.read();assert.equal(start.ok,true);
 const h=f.trigger('runPortfolioHistoricalBackfill0010');assert.equal(h.calculationExecuted,true);
 const device=f.save(start.result.checkpoint);assert.equal(device.ok,true);
 assert.equal(device.result.job.reused,true);assert.deepEqual(device.result.job.receipt,h.job.receipt);
 assert.equal(byCode(device.result.view.rows).NVDA[7],16800);assert.equal(f.count(),3);
 assert.equal(h.job.receipt.dates[0],date);
});
test('operating adapter rejects legacy credential, arbitrary rows/actions, stale route and writer overlap',()=>{
 const f=entryFixture(),start=f.read().result.checkpoint;
 assert.equal(f.post({action:'read',...f.auth,credential:'old-synthetic-credential-'.repeat(3)}).ok,false);
 assert.equal(f.save(start,{rows:[]}).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 assert.equal(f.post({action:'syncTrades',...f.auth}).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 assert.equal(f.post({action:'read',...f.auth},{queryString:'action=read'}).error,'CONFIRMED_ENTRY_BAD_REQUEST');
 f.control.activeLegacyWriters=1;
 assert.equal(f.save(start).error,'CONFIRMED_ENTRY_SAVES_PAUSED');
 f.control.activeLegacyWriters=0;f.control.writesOpen=false;
 assert.equal(f.save(start).error,'CONFIRMED_ENTRY_SAVES_PAUSED');assert.equal(f.read().ok,true);
 f.control.mode='LEGACY';assert.equal(f.read().error,'CONFIRMED_ENTRY_ROUTE_UNAVAILABLE');
 assert.equal(f.resolves(),0);assert.equal(f.count(),2);
});
test('owner trigger inventory must match; observation and edit events are not calculation saves',()=>{
 const f=entryFixture();assert.throws(()=>f.entry.handleTrigger('runDailyPortfolioClose1900',{triggerUid:'fake'}),/NOT_REGISTERED/);
 for(const h of ['runPortfolioCloseWatchdog2030','handleSnapshotIntegritySheetEdit','handleSnapshotIntegritySheetChange']){
  const out=f.trigger(h);assert.equal(out.calculationExecuted,false);assert.equal(out.result.recorded,true);
 }
 assert.equal(f.observations(),3);assert.equal(f.count(),2);assert.equal(f.resolves(),0);
 f.io.listOwnerTriggers=()=>[];
 assert.throws(()=>f.trigger('runDailyPortfolioClose1900'),/OWNER_UNVERIFIED/);assert.equal(f.count(),2);
});
test('server readiness cannot be reused after input changes during target resolution',()=>{
 const f=entryFixture(),start=f.read().result.checkpoint,resolve=f.io.resolveTarget;
 f.io.resolveTarget=(...args)=>{const proof=resolve(...args);f.reviseFx();return proof;};
 const result=f.save(start);assert.equal(result.ok,false);assert.equal(result.error,'CONFIRMED_JOB_SOURCE_NOT_READY');
 assert.equal(f.count(),3);assert.equal(f.read().result.checkpoint[1],1);
});

test('retry after input generation changes must not return another generation receipt',()=>{
 const f=entryFixture(),first=f.read().result.checkpoint;
 const original=f.save(first);assert.equal(original.ok,true);
 const repeat=f.save(first);assert.equal(repeat.ok,true);
 assert.deepEqual(repeat.result.job.receipt,original.result.job.receipt);
 assert.equal(repeat.result.job.reused,true);assert.equal(f.count(),3);
 f.reviseFx();
 const newer=f.save(f.read().result.checkpoint);
 assert.equal(newer.ok,true);assert.notEqual(newer.result.job.eventId,original.result.job.eventId);
 assert.equal(f.count(),5);
 const stale=f.save(first);
 assert.equal(stale.ok,false);assert.equal(stale.error,'CONFIRMED_JOB_STALE_CHECKPOINT');
 assert.equal(f.count(),5);
});
test('verified save receipt survives failure of subsequent view read without another write',()=>{
 const f=entryFixture(),start=f.read().result.checkpoint;
 // Count readObject calls for the normal same path, then fail the final
 // view read in a fresh fixture. The preceding verified commit is intact.
 const baseline=entryFixture(),baseStart=baseline.read().result.checkpoint;
 let reads=0;baseline.setReadHook(()=>{reads++;});
 const normal=baseline.save(baseStart);assert.equal(normal.ok,true);assert.equal(normal.result.viewStatus,'AVAILABLE');
 assert.equal(normal.result.viewMatchesReceipt,true);
 let n=0;f.setReadHook(()=>{n++;if(n===reads)throw Error('simulated view response loss');});
 const done=f.save(start);assert.equal(done.ok,true);
 assert.equal(done.result.viewStatus,'REFRESH_REQUIRED');assert.equal(done.result.view,null);
 assert.equal(done.result.viewMatchesReceipt,false);assert.equal(done.result.job.receipt.generation,2);
 assert.equal(f.count(),3);
 f.setReadHook(null);
 const replay=f.save(start);assert.equal(replay.ok,true);
 assert.deepEqual(replay.result.job.receipt,done.result.job.receipt);
 assert.equal(replay.result.job.reused,true);assert.equal(f.count(),3);
});
test('a historical receipt and a newer server view remain separate',()=>{
 const f=runtimeFixture(),auth=f.auth,r=f.runtime;
 const initial=r.readForDevice(auth);
 const first=r.runForDevice({...auth,date,checkpoint:initial.checkpoint});
 const other=r.runForDevice({...auth,date:later,checkpoint:first.view.checkpoint});
 assert.ok(other.job.receipt.generation>first.job.receipt.generation);
 const replay=r.runForDevice({...auth,date,checkpoint:initial.checkpoint});
 assert.deepEqual(clone(replay.job.receipt),clone(first.job.receipt));
 assert.equal(replay.viewStatus,'AVAILABLE');assert.equal(replay.viewMatchesReceipt,false);
 assert.equal(replay.view.checkpoint[1],other.job.receipt.generation);
 assert.equal(f.count(),4);
});

function reviewedPublicationFixture(){
 const f=runtimeFixture(),prior=f.bundle,data=Object.fromEntries(Object.entries(prior.inputs).map(([n,v])=>[n,clone(v.data)]));
 data.ledger.push([date,'buy','','Domestic','005930',1,100,'주식','',0,'','','','fixture-trade-5']);
 data.nav.push([date,'F00001','Fund',1250,date,1000,1250,'','HANWHA_2045_CRPE']);
 const evidence=Object.fromEntries(Object.entries(prior.inputs).map(([n,v])=>[n,{schema:v.schema,revision:['ledger','nav'].includes(n)?'r2':v.revision,origin:v.origin,asOf:v.asOf,marketDates:v.marketDates,confirmed:true,contentSha:hash(f.context._confirmedInputCanonical_(data[n]))}]));
 const receipt={receiptSha:hash('reviewed-publication'),expectedSource:f.source,data,evidence,targetDates:[date]};
 let held=false,reads=0,drift=false;
 const io={hash,withVerifiedReadFence(fn){assert.equal(held,false);held=true;try{return fn()}finally{held=false}},
  readVerifiedPublication(){assert.equal(held,true);reads++;const p=clone(receipt);if(drift&&reads===2)p.receiptSha=hash('drift');return p}};
 const authority=f.context._makeConfirmedInputAuthority_(f.port,f.cfg);
 return {...f,receipt,publish:()=>f.context._publishConfirmedReviewedInputs_(authority,io),drift:()=>{drift=true}};
}
test('reviewed source publication saves trade and NAV together; recalc sees new generation and old checkpoint fails',()=>{
 const f=reviewedPublicationFixture(),before=clone(f.runtime.readForDevice(f.auth));
 const result=clone(f.publish());assert.equal(result.outcome,'PERSISTED');assert.equal(result.source.sourceGeneration,2);assert.equal(f.count(),3);
 const current=clone(f.runtime.readForDevice(f.auth));assert.equal(current.lastCommitInputMatchesCurrent,false);
 assert.throws(()=>f.runtime.runForDevice({...f.auth,date,checkpoint:before.checkpoint}),/STALE_CHECKPOINT/);
 const after=clone(f.runtime.runForDevice({...f.auth,date,checkpoint:current.checkpoint}));
 assert.equal(byCode(after.view.rows)['005930'][7],1080);assert.equal(byCode(after.view.rows).F00001[7],1250);
 assert.equal(after.view.lastCommitInputMatchesCurrent,true);assert.equal(f.count(),4);
 assert.throws(()=>f.publish(),/STALE_SOURCE/);assert.equal(f.count(),4);
});
test('publication rejects evidence drift and invalid content before durable write',()=>{
 let f=reviewedPublicationFixture();f.drift();assert.throws(()=>f.publish(),/EVIDENCE_CHANGED/);assert.equal(f.count(),2);
 f=reviewedPublicationFixture();f.receipt.data.nav[0][3]++;assert.throws(()=>f.publish(),/EVIDENCE_MISMATCH/);assert.equal(f.count(),2);
});

test('portable external backup preserves changed trade/NAV, latest snapshot and journal without original provider',()=>{
 const f=reviewedPublicationFixture();f.publish();
 const latest=f.runtime.readForDevice(f.auth);f.runtime.runForDevice({...f.auth,date,checkpoint:latest.checkpoint});
 const a=f.context._makeConfirmedInputAuthority_(f.port,f.cfg),h=clone(a.inspect().head);
 const store=new Map(),backup={create(name,text){const ref={id:'external_fixture',name};store.set(ref.id,{name,text});return ref;},read:r=>store.get(r.id)};
 const b=clone(f.context._saveConfirmedPortableBackup_(a,f.seed,h,backup,hash));
 assert.equal(b.backupReadback,true);assert.equal(b.evidence.current.journalCount,1);
 f.setReadHook(()=>{throw Error('ORIGINAL_PROVIDER_UNAVAILABLE');});
 const r=clone(f.context._openConfirmedPortableBackup_(JSON.parse(store.get(b.ref.id).text),hash));
 assert.equal(r.bundle.generation,2);assert.equal(r.snapshot.generation,2);assert.equal(r.snapshot.journal.length,1);
 assert.equal(r.bundle.inputs.ledger.data.length,f.bundle.inputs.ledger.data.length+1);
 assert.equal(r.bundle.inputs.nav.data.length,f.bundle.inputs.nav.data.length+1);
 assert.equal(byCode(r.snapshot.rows)['005930'][7],1080);assert.equal(byCode(r.snapshot.rows).F00001[7],1250);
 assert.equal(r.evidence.current.journalSha,b.evidence.current.journalSha);assert.equal(r.readOnly,true);
 assert.equal(f.count(),4);
});
test('portable archive detects tamper, missing object, stale head and failed external readback',()=>{
 const f=reviewedPublicationFixture();f.publish();
 const a=f.context._makeConfirmedInputAuthority_(f.port,f.cfg),h=clone(a.inspect().head);
 const archive=clone(a.exportBackup(f.seed,h));
 let bad=clone(archive);bad.payload.objects[0].text+=' ';
 assert.throws(()=>f.context._openConfirmedPortableBackup_(bad,hash),/ARCHIVE_HASH/);
 bad.archiveSha=hash(f.context._confirmedInputCanonical_(bad.payload));
 assert.throws(()=>f.context._openConfirmedPortableBackup_(bad,hash),/OBJECT_HASH/);
 bad=clone(archive);bad.payload.objects.pop();bad.archiveSha=hash(f.context._confirmedInputCanonical_(bad.payload));
 assert.throws(()=>f.context._openConfirmedPortableBackup_(bad,hash),/OBJECT_COUNT/);
 assert.throws(()=>a.exportBackup(f.seed,f.seed),/ROLLBACK_HEAD_MISMATCH/);
 assert.throws(()=>f.context._saveConfirmedPortableBackup_(a,f.seed,h,{create:(name,text)=>({id:'bad',name}),read:()=>null},hash),/EXTERNAL_READBACK/);
 assert.equal(f.count(),3);
});

test('device mutation durable replay across source generation, stale checkpoint and reused key denial',()=>{
 const f=runtimeFixture(),r=f.runtime,view=r.readForDevice(f.auth);
 const req={...f.auth,kind:'ledger',eventId:'fixture_device_trade_001',date,checkpoint:view.checkpoint,expectedRowSha:null,row:[date,'buy','','Domestic','005930',1,100,'주식','',0,'','','','fixture-trade-5']};
 const saved=clone(r.mutateForDevice(req));assert.equal(saved.receipt.generation,2);assert.equal(f.count(),3);
 const again=clone(r.mutateForDevice(req));assert.equal(again.reused,true);assert.equal(f.count(),3);
 assert.throws(()=>r.mutateForDevice({...req,row:req.row.map((v,i)=>i===5?2:v)}),/EVENT_REUSED/);
 assert.throws(()=>r.mutateForDevice({...req,eventId:'fixture_device_trade_002'}),/STALE_CHECKPOINT/);
 const nav={...f.auth,kind:'nav',eventId:'fixture_device_nav_0001',date,checkpoint:r.readForDevice(f.auth).checkpoint,expectedRowSha:null,row:[date,'F00001','Fund',1250,date,1000,1250,'','HANWHA_2045_CRPE']};
 assert.throws(()=>r.mutateForDevice(nav),/NAV_EVIDENCE/);
 const navSave=clone(r.mutateForDevice(nav,()=>({confirmed:true,receiptSha:hash('approved')})));
 assert.equal(navSave.receipt.generation,3);assert.equal(f.count(),4);assert.equal(r.mutateForDevice(req).reused,true);
 const after=clone(r.runForDevice({...f.auth,date,checkpoint:r.readForDevice(f.auth).checkpoint}));
 assert.equal(byCode(after.view.rows)['005930'][7],1080);assert.equal(byCode(after.view.rows).F00001[7],1250);
 const authority=f.context._makeConfirmedInputAuthority_(f.port,f.cfg);
 const bundle=authority.io.lock(()=>authority.io.readCommittedInputs());assert.equal(bundle.mutationJournal.length,2);
 const stale=clone(bundle);stale.generation++;stale.mutationJournal=[];
 assert.throws(()=>authority.publishInputs(stale,navSave.currentSource),/MUTATION_JOURNAL_DRIFT/);
});
test('device correction binds old row hash and wrong credential cannot save',()=>{
 const f=runtimeFixture(),r=f.runtime,view=r.readForDevice(f.auth),old=f.bundle.inputs.ledger.data[0],row=clone(old);row[5]=11;
 const req={...f.auth,kind:'ledger',eventId:'fixture_device_edit_001',date,checkpoint:view.checkpoint,expectedRowSha:hash(f.context._confirmedInputCanonical_(old)),row};
 assert.throws(()=>r.mutateForDevice({...req,credential:'old-synthetic-credential-'.repeat(3)}),/AUTH_DENIED/);
 assert.throws(()=>r.mutateForDevice({...req,expectedRowSha:null}),/ROW_CHANGED/);assert.equal(f.count(),2);
 assert.equal(r.mutateForDevice(req).receipt.impactFrom,prev);assert.equal(f.count(),3);
});

test('HTTP device command replay and pause gates; future source refresh cannot erase accepted device rows',()=>{
 const f=entryFixture(),req={action:'mutateSource',...f.auth,kind:'ledger',eventId:'fixture_http_trade_001',date,checkpoint:f.read().result.checkpoint,expectedRowSha:null,row:[date,'buy','','Domestic','005930',1,100,'주식','',0,'','','','fixture-http-trade']};
 f.control.writesOpen=false;assert.equal(f.post(req).error,'CONFIRMED_ENTRY_SAVES_PAUSED');f.control.writesOpen=true;
 const first=f.post(req);assert.equal(first.ok,true);assert.equal(first.result.receipt.generation,2);
 assert.equal(f.post(req).result.reused,true);assert.equal(f.count(),3);
 assert.equal(f.post({...req,eventId:'fixture_http_trade_002'}).error,'CONFIRMED_MUTATION_STALE_CHECKPOINT');
 const authority=f.context._makeConfirmedInputAuthority_(f.port,f.cfg),bundle=authority.io.lock(()=>authority.io.readCommittedInputs()),bad=clone(bundle);
 bad.generation++;bad.inputs.ledger.data.pop();bad.inputs.ledger.contentSha=hash(f.context._confirmedInputCanonical_(bad.inputs.ledger.data));
 assert.throws(()=>authority.publishInputs(bad,first.result.currentSource),/MUTATION_ROW_DRIFT/);assert.equal(f.count(),3);
});

test('authenticated source paging provides exact row hash and rejects stale or unpinned pages',()=>{
 const f=entryFixture(),req={action:'readSourcePage',...f.auth,kind:'ledger',checkpoint:null,offset:0,limit:2};
 const page=f.post(req);assert.equal(page.ok,true);assert.equal(page.result.total,4);assert.equal(page.result.nextOffset,2);
 assert.equal(page.result.rows[0].rowSha,hash(f.context._confirmedInputCanonical_(page.result.rows[0].row)));
 assert.equal(f.post({...req,offset:2}).error,'CONFIRMED_RUNTIME_SOURCE_PAGE_REQUEST');
 const next=f.post({...req,checkpoint:page.result.checkpoint,offset:2});
 assert.equal(next.result.nextOffset,null);assert.equal(next.result.rows.length,2);
 assert.equal(f.post({...req,kind:'referenceData'}).error,'CONFIRMED_RUNTIME_SOURCE_PAGE_REQUEST');
 assert.equal(f.post({...req,credential:'old-synthetic-credential-'.repeat(3)}).ok,false);
 f.control.writesOpen=false;assert.equal(f.post(req).ok,true);f.control.writesOpen=true;
 f.reviseFx();assert.equal(f.post({...req,checkpoint:page.result.checkpoint,offset:2}).error,'CONFIRMED_RUNTIME_SOURCE_PAGE_STALE');
 assert.equal(f.count(),3);
});
test('durable mutation impact queue resumes only affected existing dates and uses actual calculation receipts',()=>{
 const f=entryFixture(),r=f.runtime;
 // Add another existing snapshot date before editing the underlying trade.
 const start=r.readForDevice(f.auth);
 r.runForDevice({...f.auth,date:later,checkpoint:start.checkpoint});
 const view=r.readForDevice(f.auth),old=f.bundle.inputs.ledger.data[0],row=clone(old);row[5]=11;
 const mutation={action:'mutateSource',...f.auth,kind:'ledger',eventId:'fixture_impact_edit_001',date,
  checkpoint:view.checkpoint,expectedRowSha:hash(f.context._confirmedInputCanonical_(old)),row};
 assert.equal(f.post(mutation).ok,true);
 let plan=r.readMutationImpact(f.auth);assert.equal(plan.pendingCount,2);assert.equal(plan.nextDate,date);
 const first=f.trigger('runPendingTradeSnapshotRebuild');assert.equal(first.job.receipt.dates[0],date);
 plan=r.readMutationImpact(f.auth);assert.equal(plan.pendingCount,1);assert.equal(plan.nextDate,later);
 // A second invocation resumes from durable receipts, not a volatile cursor.
 const second=f.trigger('runPendingTradeSnapshotRebuild');assert.equal(second.job.receipt.dates[0],later);
 plan=r.readMutationImpact(f.auth);assert.equal(plan.pendingCount,0);assert.equal(plan.allCalendarDatesVerified,false);
 assert.equal(f.count(),6);
});

test('verified observation dates resume from actual journal, including a date not in the initial snapshot',()=>{
 const f=entryFixture(),r=f.runtime,source=f.read().result.currentInput;
 const plan={runId:hash('observation-1'),source,dates:[date,later]},done=[];
 f.io.nextObservation=()=>done.length?null:plan;
 f.io.completeObservation=(p,progress)=>{assert.equal(progress.pendingCount,0);assert.equal(progress.verifiedCount,2);done.push(progress);return {completed:true}};
 let progress=r.readObservationProgress(f.auth,plan);assert.equal(progress.pendingCount,2);
 const first=f.trigger('runPendingTradeSnapshotRebuild');assert.equal(first.observation.pendingCount,1);
 progress=r.readObservationProgress(f.auth,plan);assert.equal(progress.pendingCount,1);assert.equal(progress.nextDate,later);
 const second=f.trigger('runPendingTradeSnapshotRebuild');assert.equal(second.observation.completed,true);assert.equal(done.length,1);
 assert.equal(f.count(),4);assert.equal(r.readObservationProgress(f.auth,plan).pendingCount,0);
 f.reviseFx();assert.throws(()=>r.readObservationProgress(f.auth,plan),/OBSERVATION_STALE/);
});

test('registered close trigger publishes linked generation before calculating, never via device or unregistered clock',()=>{
 const f=entryFixture();let calls=0;
 f.io.publishLinkedInputs=()=>{calls++;return f.reviseFx();};
 assert.equal(f.read().ok,true);assert.equal(calls,0);
 assert.throws(()=>f.entry.handleTrigger('runDailyPortfolioClose1900',{triggerUid:'wrong'}),/SNAPSHOT_TRIGGER_NOT_REGISTERED/);
 assert.equal(calls,0);
 f.control.writesOpen=false;
 assert.throws(()=>f.trigger('runDailyPortfolioClose1900'),/SAVES_PAUSED/);assert.equal(calls,0);
 f.control.writesOpen=true;
 const done=f.trigger('runDailyPortfolioClose1900');
 assert.equal(calls,1);assert.equal(done.calculationExecuted,true);
 assert.equal(done.publication.outcome,'PERSISTED');
 assert.equal(byCode(f.read().result.rows).NVDA[7],18000);
 assert.equal(f.read().result.lastCommitInputMatchesCurrent,true);
 f.trigger('runPortfolioCloseWatchdog2030');assert.equal(calls,1);
 f.trigger('runPortfolioHistoricalBackfill0010');assert.equal(calls,1);
});

test('optional FX attribution preserves stored valuation and distinguishes missing foreign acquisition metadata',()=>{
 const f=fixture(),base=run(f);
 f.includeAttribution=true;
 let r=clone(calculate(f));assert.deepEqual(r.rows,base);
 let a=r.attribution,p=Object.fromEntries(a.positions.map(x=>[x.code,x]));
 assert.equal(a.complete,false);assert.equal(a.missingCount,1);assert.equal(a.fxPnl,null);
 assert.equal(p.NVDA.fxPnl,null);assert.equal(p['005930'].pricePnl,160);assert.equal(p.F00001.fxPnl,0);
 f.inputs.ledger[2][11]=5;f.inputs.ledger[2][12]=1400;
 f.inputs.fx.push([date,'USD',1500,'synthetic-official-fx','MAR']);
 r=clone(calculate(f));a=r.attribution;p=Object.fromEntries(a.positions.map(x=>[x.code,x]));
 assert.equal(a.complete,true);assert.equal(p.NVDA.fxPnl,1000);
 assert.equal(p.NVDA.pricePnl,3000);assert.equal(p.NVDA.totalPnl,4000);
 assert.equal(a.pricePnl+a.fxPnl,r.rows.reduce((s,row)=>s+row[8],0));
 f.inputs.ledger.push([date,'sell','','US stock','NVDA',1,9000,'주식','',0,'','','','fixture-fx-sell']);
 r=clone(calculate(f));p=Object.fromEntries(r.attribution.positions.map(x=>[x.code,x]));
 assert.equal(p.NVDA.fxPnl,500);assert.equal(p.NVDA.pricePnl,1500);
 f.inputs.ledger.push([date,'split','','US stock','NVDA','','','주식','',2,'','','','fixture-fx-split']);
 f.inputs.closingPrices.push([date,'NVDA','US stock',3,'','NH_CLOSE']);
 r=clone(calculate(f));p=Object.fromEntries(r.attribution.positions.map(x=>[x.code,x]));
 assert.equal(p.NVDA.fxPnl,500);assert.equal(p.NVDA.pricePnl,1500);
 f.inputs.ledger[2][12]=1300;r=clone(calculate(f));assert.equal(r.attribution.complete,false);
});
test('dashboard FX attribution is read-only and rejects stale snapshot or mismatched captured checkpoint',()=>{
 const f=runtimeFixture(),view=clone(f.runtime.readForDevice(f.auth)),count=f.count();
 const a=clone(f.runtime.readDashboardAttribution(f.auth,view));
 assert.equal(a.date,date);assert.equal(a.missingCount,1);assert.equal(f.count(),count);
 f.reviseFx();
 assert.equal(f.runtime.readDashboardAttribution(f.auth,view),null);
 assert.equal(f.runtime.readDashboardAttribution(f.auth,clone(f.runtime.readForDevice(f.auth))),null);
});

test('bounded historical attribution uses the same indexed calculation and does not fill unknown days',()=>{
 const f=fixture();f.includeAttribution=true;f.attributionDates=[date,prev];
 const batch=clone(calculate(f)).history;
 assert.equal(batch.length,2);assert.deepEqual(batch[0].result.rows,run({...f,attributionDates:undefined}));
 assert.equal(batch[0].result.attribution.complete,false);
 assert.equal(batch[1].result,null); // previous domestic closing price is absent
 assert.throws(()=>calculate({...f,attributionDates:[date,date]}),/ATTRIBUTION_DATES/);
 assert.throws(()=>calculate({...f,attributionDates:[later]}),/ATTRIBUTION_DATES/);
});
test('historical attribution paginates captured stored dates, refuses stale and never changes state',()=>{
 const f=runtimeFixture(),r=f.runtime,view=clone(r.readForDevice(f.auth)),count=f.count();
 const req={...f.auth,checkpoint:view.checkpoint,offset:0,limit:30};
 const page=clone(r.readAttributionHistory(req));
 assert.equal(page.total,1);assert.equal(page.nextOffset,null);assert.equal(page.history[0].status,'ACQUISITION_BASIS_UNVERIFIED');
 assert.equal(page.history[0].fxPnl,null);assert.equal(f.count(),count);
 assert.equal(clone(r.readAttributionHistory({...req,offset:1})).history.length,0);
 assert.throws(()=>r.readAttributionHistory({...req,limit:31}),/ATTRIBUTION_REQUEST/);
 f.reviseFx();assert.throws(()=>r.readAttributionHistory(req),/ATTRIBUTION_STALE/);
 const newView=clone(r.readForDevice(f.auth));
 assert.equal(clone(r.readAttributionHistory({...req,checkpoint:newView.checkpoint})).history[0].status,'STORED_ROWS_NOT_REPRODUCED');
});

test('active publication protects exact approved source and impact dates from new ledger mutation',()=>{
 const f=entryFixture(),source=f.read().result.currentInput;
 const req={action:'mutateSource',...f.auth,kind:'ledger',eventId:'fixture_block_trade_001',date,checkpoint:f.read().result.checkpoint,expectedRowSha:null,row:[date,'buy','','Domestic','005930',1,100,'주식','',0,'','','','fixture-block-trade']};
 f.io.readLinkedPublication=()=>({expectedSource:source});
 assert.equal(f.post(req).error,'CONFIRMED_ENTRY_PUBLICATION_PENDING');assert.equal(f.count(),2);
 f.reviseFx();
 const laterReq={...req,checkpoint:f.read().result.checkpoint};
 assert.equal(f.post(laterReq).error,'CONFIRMED_ENTRY_PUBLICATION_PENDING');assert.equal(f.count(),3);
 const nextSource=f.read().result.currentInput;
 f.io.readLinkedPublication=()=>({expectedSource:source,expired:true});
 assert.equal(f.post(laterReq).error,'CONFIRMED_ENTRY_PUBLICATION_PENDING');
 f.io.readPublishedImpact=(s,audit)=>{assert.equal(audit,true);return {source:nextSource,dates:[date]};};
 assert.equal(f.post(laterReq).error,'CONFIRMED_ENTRY_PUBLICATION_PENDING');
 f.runtime.runForDevice({...f.auth,date,checkpoint:laterReq.checkpoint});
 const save={...laterReq,checkpoint:f.read().result.checkpoint};
 assert.equal(f.post(save).ok,true);
 assert.equal(f.post(save).result.reused,true);
});
test('verified committed mutation resolves exact impact date without reusing old regular readiness',()=>{
 const f=entryFixture(),old=f.bundle.inputs.ledger.data[0],row=clone(old);row[5]=11;
 const req={action:'mutateSource',...f.auth,kind:'ledger',eventId:'fixture_real_impact_001',date,checkpoint:f.read().result.checkpoint,
  expectedRowSha:hash(f.context._confirmedInputCanonical_(old)),row};
 assert.equal(f.post(req).ok,true);
 f.io.resolveTarget=()=>{throw Error('OLD_SOURCE_READINESS');};
 const proof=f.runtime.readMutationImpact({...f.auth,verifyNext:true});
 assert.equal(proof.nextDate,date);assert.equal(proof.readiness.source.sourceGeneration,2);
 assert.equal(f.trigger('runPendingTradeSnapshotRebuild').job.receipt.source.sourceGeneration,2);
 assert.equal(f.runtime.readMutationImpact(f.auth).pendingCount,0);
 assert.throws(()=>f.trigger('runDailyPortfolioClose1900'),/OLD_SOURCE_READINESS/);
});

test('historical FX attribution preserves single-date outcomes and same-day order for nonchronological requests',()=>{
 const f=fixture();f.date=later;f.includeAttribution=true;
 f.inputs.ledger[2][11]=5;f.inputs.ledger[2][12]=1400;
 f.inputs.ledger.push([date,'sell','','US stock','NVDA',1,9000,'주식','',0,'','','','fixture-batch-sell']);
 f.inputs.ledger.push([date,'split','','US stock','NVDA','','','주식','',2,'','','','fixture-batch-split']);
 f.inputs.closingPrices.push([prev,'005930','Domestic',110,'','KRX'],[date,'NVDA','US stock',3,'','NH_CLOSE']);
 f.inputs.fx.push([date,'USD',1500,'synthetic-official-fx','MAR']);
 // Real source order can contain earlier dates after newer dates, but
 // same-day trade order must not be changed.
 f.inputs.ledger=[...f.inputs.ledger.slice(4),...f.inputs.ledger.slice(0,4)];
 const original=clone(f);
 const singles=new Map([prev,date,later].map(d=>[d,clone(calculate({...f,date:d}))]));
 for(const dates of [[later,prev,date],[prev,date,later],[date,later,prev]]){
  const actual=clone(calculate({...f,attributionDates:dates})).history;
  assert.deepEqual(actual,dates.map(d=>({date:d,result:singles.get(d)})));
  assert.deepEqual(f,original);
 }
 assert.equal(singles.get(date).attribution.positions.find(p=>p.code==='NVDA').fxPnl,500);
 // Unknown acquisition metadata still propagates until the reducer resets it.
 f.inputs.ledger.find(r=>r[13]==='fixture-trade-3')[12]='';
 const unknown=clone(calculate({...f,attributionDates:[later,prev,date]})).history;
 assert.ok(unknown.every(x=>x.result.attribution.complete===false));
});

test('read-only detail routes verify input manifest once, preserve checkpoint and never write',()=>{
 const f=runtimeFixture(),r=f.runtime,view=clone(r.readForDevice(f.auth)),count=f.count();
 const orig=f.context._confirmedInputManifest_;let manifests=0;
 f.context._confirmedInputManifest_=(...args)=>{manifests++;return orig(...args);};
 const req={...f.auth,checkpoint:view.checkpoint,offset:0,limit:30};
 const a=clone(r.readAttributionHistory(req));
 assert.equal(manifests,1);assert.deepEqual(a.checkpoint,view.checkpoint);
 manifests=0;
 const p=clone(r.readSourcePage({...req,kind:'ledger'}));
 assert.equal(manifests,1);assert.deepEqual(p.checkpoint,view.checkpoint);
 assert.equal(p.total,f.bundle.inputs.ledger.data.length);
 for(const row of p.rows)assert.equal(row.rowSha,hash(f.context._confirmedInputCanonical_(row.row)));
 manifests=0;
 assert.ok(r.readDashboardAttribution(f.auth,view));assert.equal(manifests,1);
 assert.equal(f.count(),count);
 assert.throws(()=>r.readAttributionHistory({...req,credential:'invalid'}),/AUTH_DENIED/);
 f.reviseFx();
 assert.throws(()=>r.readAttributionHistory(req),/ATTRIBUTION_STALE/);
 assert.throws(()=>r.readSourcePage({...req,kind:'ledger'}),/SOURCE_PAGE_STALE/);
 assert.equal(r.readDashboardAttribution(f.auth,view),null);
});
test('historical FX sweep preserves failed early dates and acquisition reset after full sale and repurchase',()=>{
 const f=fixture();f.date=later;f.includeAttribution=true;
 // Earlier date cannot reproduce a domestic close. Unknown foreign basis is
 // subsequently reset by full liquidation; same-day repurchase is ordered.
 f.inputs.ledger.push([date,'sell','','US stock','NVDA',2,9000,'주식','',0,'','','','fixture-sweep-sale']);
 f.inputs.ledger.push([date,'buy','','US stock','NVDA',1,7500,'주식','',0,'',5,1500,'fixture-sweep-rebuy']);
 f.inputs.fx.push([date,'USD',1500,'synthetic-official-fx','MAR']);
 const original=clone(f);
 const expected=new Map([prev,date,later].map(d=>{
  try{return [d,clone(calculate({...f,date:d}))];}catch(_){return [d,null];}
 }));
 assert.equal(expected.get(prev),null);
 assert.equal(expected.get(date).attribution.complete,true);
 assert.equal(expected.get(later).attribution.complete,true);
 for(const dates of [[later,prev,date],[date,later,prev],[prev,date,later]]){
  assert.deepEqual(clone(calculate({...f,attributionDates:dates})).history,
   dates.map(d=>({date:d,result:expected.get(d)})));
 }
 assert.deepEqual(f,original);
});

test('history diagnostics preserve failure results and report only fixed categories',()=>{
 const f=fixture();f.includeAttribution=true;f.attributionDates=[date,prev];
 const plain=clone(calculate(f)).history;
 const diagnostic=clone(calculate({...f,attributionDiagnostics:true})).history;
 assert.deepEqual(diagnostic.map(({date,result})=>({date,result})),plain);
 assert.equal(diagnostic[1].reason,'PRICE_UNVERIFIED');
 assert.equal(diagnostic[0].reason,undefined);
 const f2=runtimeFixture(),r=f2.runtime,view=clone(r.readForDevice(f2.auth)),count=f2.count();
 const req={...f2.auth,checkpoint:view.checkpoint,offset:0,limit:30};
 const page=clone(r.readAttributionHistory(req));
 assert.equal(page.history[0].reason,'ACQUISITION_BASIS_UNVERIFIED');
 assert.deepEqual(page.reasonCounts,{ACQUISITION_BASIS_UNVERIFIED:1});
 assert.equal(page.history[0].fxPnl,null);assert.equal(f2.count(),count);
 f2.reviseFx();const current=clone(r.readForDevice(f2.auth));
 const drift=clone(r.readAttributionHistory({...req,checkpoint:current.checkpoint}));
 assert.equal(drift.history[0].status,'STORED_ROWS_NOT_REPRODUCED');
 assert.equal(drift.history[0].reason,'STORED_FINANCIAL_FIELDS_MISMATCH');
 assert.deepEqual(drift.reasonCounts,{STORED_FINANCIAL_FIELDS_MISMATCH:1});
 assert.equal(drift.history[0].pricePnl,null);assert.equal(drift.history[0].fxPnl,null);
});

test('one-pass historical row comparison preserves canonical classification priority and exact financial values',()=>{
 const f=runtimeFixture(),classify=f.context._confirmedStoredAttributionMismatch734_,same=(a,b)=>f.context._confirmedInputCanonical_(a)===f.context._confirmedInputCanonical_(b);
 const rows=clone(f.runtime.readForDevice(f.auth).rows).sort((a,b)=>a[1].localeCompare(b[1]));
 const previous=(a,b)=>same(a,b)?null:!same(a.map(x=>x[1]),b.map(x=>x[1]))?'STORED_POSITION_SET_MISMATCH':!same(a.map(x=>x.slice(3,10)),b.map(x=>x.slice(3,10)))?'STORED_FINANCIAL_FIELDS_MISMATCH':'STORED_METADATA_MISMATCH';
 assert.equal(classify(rows,clone(rows)),null);
 for(let j=0;j<12;j++){
  const changed=clone(rows);
  changed[0][j]=typeof changed[0][j]==='number'?changed[0][j]+1:changed[0][j]+'X';
  assert.equal(classify(changed,rows),previous(changed,rows),'field '+j);
 }
 const mixed=clone(rows);mixed[0][2]+='X';mixed.at(-1)[8]+=1;
 assert.equal(classify(mixed,rows),'STORED_FINANCIAL_FIELDS_MISMATCH');
 mixed.at(-1)[1]+='X';assert.equal(classify(mixed,rows),'STORED_POSITION_SET_MISMATCH');
 assert.equal(classify(rows.slice(1),rows),'STORED_POSITION_SET_MISMATCH');
 assert.equal(classify(rows,clone(rows)),null);
});

test('field mismatch counts classify once, preserve priority, and count only exact numeric fields',()=>{
 const f=runtimeFixture(),classify=f.context._confirmedStoredAttributionMismatch734_,rows=clone(f.runtime.readForDevice(f.auth).rows).sort((a,b)=>a[1].localeCompare(b[1]));
 const x=clone(rows),fields={};x[0][3]+=1;x[0][5]+=1;x[0][7]+=1;x[0][8]+=1;
 assert.equal(classify(x,rows,fields),'STORED_FINANCIAL_FIELDS_MISMATCH');assert.deepEqual(fields,{0:1,2:1,4:1,5:1});
 const pos={};x.at(-1)[1]+='X';assert.equal(classify(x,rows,pos),'STORED_POSITION_SET_MISMATCH');assert.deepEqual(pos,{});
 const v=clone(f.runtime.readForDevice(f.auth)),page=clone(f.runtime.readAttributionHistory({...f.auth,checkpoint:v.checkpoint,offset:0,limit:30}));
 for(const k of ['capture','prepare','calculate','compare'])assert.ok(Number.isSafeInteger(page.timingMs[k])&&page.timingMs[k]>=0);
 assert.ok(page.history.every(r=>r.status==='STORED_FINANCIAL_FIELDS_MISMATCH'||!r.fieldCounts));
});

test('reviewed multi-date correction uses one snapshot commit, exact approved diff, unchanged source and durable backup lineage',()=>{
 const f=runtimeFixture(),r=f.runtime,auth=f.auth;
 let v=clone(r.readForDevice(auth));r.runForDevice({...auth,date:later,checkpoint:v.checkpoint});
 const next=clone(f.bundle);next.generation=2;next.inputs.fx.revision='r2';
 next.inputs.fx.data[0][2]=1500;next.inputs.fx.data[1][2]=3100;
 next.inputs.fx.contentSha=hash(f.context._confirmedInputCanonical_(next.inputs.fx.data));r.publishInputs(next,f.source);
 const before=clone(r.readForDevice(auth)),count=f.count(),dates=[later,date];
 const preview=clone(r.previewHistoricalCorrection(auth,dates));
 assert.deepEqual(preview.plan.dates,[date,later]);
 assert.equal(preview.plan.rowCount,6);assert.equal(preview.plan.financialRows,2);
 assert.equal(preview.plan.metadataOnlyRows,0);assert.equal(preview.plan.unchangedRows,4);
 assert.equal(f.count(),count);
 assert.throws(()=>r.previewHistoricalCorrection(auth,[prev]),/CORRECTION_MISSING_DATE/);
 assert.throws(()=>r.previewHistoricalCorrection(auth,[date,date]),/CORRECTION_DATES/);
 assert.throws(()=>r.applyHistoricalCorrection(auth,dates,hash('wrong'),()=>{throw Error('not called')}),/CORRECTION_STALE_PLAN/);
 assert.throws(()=>r.applyHistoricalCorrection(auth,dates,preview.planSha,()=>false),/CORRECTION_APPROVAL/);
 assert.equal(f.count(),count);
 let approvals=0;
 const result=clone(r.applyHistoricalCorrection(auth,dates,preview.planSha,(plan,sha)=>{
  approvals++;assert.deepEqual(clone(plan),preview.plan);assert.equal(sha,preview.planSha);return true;
 }));
 assert.equal(approvals,1);assert.equal(f.count(),count+1);
 assert.equal(result.readbackVerified,true);assert.equal(result.sourceUnchanged,true);
 assert.equal(result.receipt.generation,before.checkpoint[1]+1);
 assert.deepEqual(result.receipt.dates,[date,later]);assert.equal(result.receipt.afterDigest,preview.plan.afterDigest);
 const after=clone(r.readForDevice(auth));assert.deepEqual(after.currentInput,before.currentInput);
 assert.equal(byCode(after.rows.filter(x=>x[0]===date)).NVDA[7],18000);
 assert.equal(byCode(after.rows.filter(x=>x[0]===later)).NVDA[7],558000);
 assert.throws(()=>r.applyHistoricalCorrection(auth,dates,preview.planSha,()=>{throw Error('not called')}),/CORRECTION_UNCHANGED_DATE/);
 const authority=f.context._makeConfirmedInputAuthority_(f.port,f.cfg),head=authority.inspect().head;
 const archive=authority.exportBackup(f.seed,head);
 const restored=f.context._openConfirmedPortableBackup_(archive,hash);
 assert.equal(restored.snapshot.digest,result.receipt.afterDigest);assert.equal(restored.readOnly,true);
 assert.equal(f.count(),count+1);
});
test('historical correction preserves unrelated dates and rejects stale source, authentication and invalid selection',()=>{
 const f=runtimeFixture(),r=f.runtime,auth=f.auth;
 const v=clone(r.readForDevice(auth));r.runForDevice({...auth,date:later,checkpoint:v.checkpoint});f.reviseFx();
 const before=clone(r.readForDevice(auth)),unchanged=before.rows.filter(x=>x[0]===later),preview=clone(r.previewHistoricalCorrection(auth,[date]));
 assert.throws(()=>r.previewHistoricalCorrection({...auth,credential:'bad'},[date]),/AUTH_DENIED/);
 const beforeCount=f.count();
 assert.throws(()=>r.applyHistoricalCorrection(auth,[date,later],preview.planSha,()=>{throw Error('not called')}),/CORRECTION_UNCHANGED_DATE/);
 assert.equal(f.count(),beforeCount);
 r.applyHistoricalCorrection(auth,[date],preview.planSha,()=>true);
 assert.deepEqual(clone(r.readForDevice(auth)).rows.filter(x=>x[0]===later),unchanged);
 assert.equal(f.count(),beforeCount+1);
});

test('canonical source day validation is invocation-local and repeated source dates do not repeat parsing',()=>{
 let parses=0;
 class CountDate extends Date{static parse(v){parses++;return Date.parse(v);}}
 const sc=vm.createContext({Date:CountDate,get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS');},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS');}});
 vm.runInContext(load('independent-writer-gate')+'\n'+generated,sc);
 const calc=sc._makeConfirmedFinancialCalculator_();
 const f=fixture(),expected=clone(calc(f)),first=parses;
 const repeated=clone(f);
 repeated.inputs.closingPrices.push(...Array.from({length:1000},()=>f.inputs.closingPrices[0].slice()));
 const unchanged=clone(repeated);
 parses=0;
 assert.deepEqual(clone(calc(repeated)),expected);
 assert.deepEqual(repeated,unchanged);
 assert.equal(parses,first,'each extra same-day quote has identical canonical date');
 parses=0;assert.deepEqual(clone(calc(f)),expected);assert.equal(parses,first,'no cross-call date cache');
 const validate=sc._makeConfirmedCanonicalDayValidator_();
 parses=0;
 assert.equal(validate('2024-02-29'),true);
 for(let i=0;i<1000;i++)assert.equal(validate('2024-02-29'),true);
 assert.equal(parses,1);
 for(const v of ['2026-02-29','2026-02-30','2026-1-01','2026-13-01',null,123])assert.equal(validate(v),false);
 const invalid=clone(f);invalid.inputs.closingPrices.push(['2026-02-30','005930','Domestic',120,'','KRX']);
 assert.throws(()=>calc(invalid),/ROW_INVALID/);
 const future=clone(f);future.inputs.closingPrices.push(['2026-12-12','005930','Domestic',120,'','KRX']);
 assert.throws(()=>calc(future),/ROW_INVALID/);
 const ledger=clone(f.inputs.ledger);
 ledger.push(...Array.from({length:1000},(_,i)=>{const r=ledger[0].slice();r[13]='extra-'+i;return r;}));
 parses=0;sc._validateConfirmedFinancialLedgerRows_(ledger,later,x=>{throw Error(x);});
 assert.equal(parses,2);
 const bad=ledger[0].slice();bad[13]='bad';bad[5]=-1;
 assert.throws(()=>sc._validateConfirmedFinancialLedgerRows_(ledger.concat([bad]),later,x=>{throw Error(x);}),/ROW_INVALID/);
});

test('combined dashboard reuses verified latest-date batch result, with independent fallback and no writes',()=>{
 const f=runtimeFixture(),r=f.runtime,base=clone(r.readDashboardForDevice(f.auth)),count=f.count();
 const orig=f.context._makeConfirmedFinancialCalculator_;
 const calls=[];let mode='normal';
 f.context._makeConfirmedFinancialCalculator_=()=>{
  const calc=orig();
  return q=>{
   const batch=Array.isArray(q.attributionDates);calls.push(batch?'batch':'single');
   if(batch&&mode==='throw')throw Error('fixture batch failure');
   const result=calc(q);
   if(batch&&mode==='mismatch')result.history[0].result.rows[0][7]++;
   return result;
  };
 };
 const read=()=>clone(r.readDashboardWithHistoryForDevice(f.auth));
 let x=read();
 assert.deepEqual(calls,['batch']);
 assert.deepEqual(x.view,base.view);assert.deepEqual(x.attribution,base.attribution);
 assert.ok(!Object.hasOwn(x.firstHistory,'latest'));
 calls.length=0;mode='throw';x=read();
 assert.deepEqual(calls,['batch','single']);assert.deepEqual(x.attribution,base.attribution);
 assert.deepEqual(x.view,base.view);assert.equal(x.firstHistory.history[0].reason,'CALCULATION_UNVERIFIED');
 calls.length=0;mode='mismatch';x=read();
 assert.deepEqual(calls,['batch','single']);assert.deepEqual(x.attribution,base.attribution);
 assert.equal(x.firstHistory.history[0].reason,'STORED_FINANCIAL_FIELDS_MISMATCH');
 calls.length=0;mode='normal';assert.throws(()=>r.readDashboardWithHistoryForDevice({...f.auth,credential:'invalid'}),/AUTH_DENIED/);
 assert.deepEqual(calls,[]);assert.equal(f.count(),count);
 f.reviseFx();calls.length=0;x=read();
 assert.deepEqual(calls,['batch']);assert.equal(x.attribution,null);
 assert.equal(x.firstHistory.history[0].status,'STORED_ROWS_NOT_REPRODUCED');
});

const midnight734='runPortfolioHistoricalBackfill0010',late734='runPortfolioHistoricalBackfill2240';
test('734 midnight verifies current receipt under a fresh lock without repeating detached manifest work',()=>{
 const f=entryFixture(),first=f.trigger(late734),before=f.count();
 let reads=0,manifests=0;
 const manifest=f.context._confirmedInputManifest_;
 f.context._confirmedInputManifest_=(...args)=>{manifests++;return manifest(...args);};
 f.setReadHook(()=>reads++);
 const baseline=f.trigger(late734),full={reads,manifests};
 reads=manifests=0;
 const replay=f.trigger(midnight734);
 assert.equal(replay.midnightReceiptOnly,true);
 assert.deepEqual(replay.job,baseline.job);
 assert.deepEqual(replay.job.receipt,first.job.receipt);
 assert.equal(f.count(),before);
 assert.equal(reads,full.reads);
 assert.equal(manifests,full.manifests-1);
 console.log('734 synthetic replay',full,{reads,manifests});
});
test('734 midnight recovers missed late job, exact source revision and uncertain return',()=>{
 const f=entryFixture(),first=f.trigger(midnight734);
 assert.equal(first.job.reused,false);
 const n=f.count();
 assert.equal(f.trigger(midnight734).midnightReceiptOnly,true);
 assert.equal(f.count(),n);
 f.reviseFx();
 const revised=f.trigger(midnight734);
 assert.equal(revised.job.reused,false);
 assert.notEqual(revised.job.eventId,first.job.eventId);
 assert.equal(f.trigger(midnight734).midnightReceiptOnly,true);
});
test('734 midnight rejects source drift during resolution and never treats stale hints as authority',()=>{
 const f=entryFixture(),original=f.trigger(late734),n=f.count();
 const resolve=f.io.resolveTarget;
 f.io.resolveTarget=(...args)=>{f.reviseFx();return resolve(...args);};
 assert.throws(()=>f.trigger(midnight734),/MIDNIGHT_RECEIPT_DRIFT/);
 assert.equal(f.count(),n+1);
 const g=entryFixture();g.trigger(late734);
 const {view,hint}=g.runtime.readMidnightView(g.auth);
 assert.throws(()=>g.runtime.runForHandler(midnight734,{...g.auth,date,targetVerified:true,
  expectedSource:view.currentInput,checkpoint:view.checkpoint,midnightHint:{...hint,batchSha:hash('fake')}}),/MIDNIGHT_RECEIPT_DRIFT/);
 assert.equal(original.job.receipt.dates[0],date);
});
test('734 midnight inventory gaps, duplicate clocks, changed rollback UID or writer overlap block replay',()=>{
 for(const mode of ['missing','duplicate','recreated','overlap']){
  const f=entryFixture();f.trigger(late734);
  const n=f.count(),items=f.io.listOwnerTriggers(),t=items.find(x=>x.handler===midnight734);
  if(mode==='missing')items.splice(items.indexOf(t),1);
  if(mode==='duplicate')items.push({...t,uid:'duplicate'});
  if(mode==='recreated')t.uid='restored-different';
  if(mode==='overlap')f.control.activeLegacyWriters=1;
  f.io.listOwnerTriggers=()=>items;
  assert.throws(()=>f.trigger(midnight734),mode);
  assert.equal(f.count(),n);
 }
});
test('734 midnight watchdog queues a distinct observation after complete history',()=>{
 const f=entryFixture();f.trigger(late734);f.trigger(midnight734);
 assert.equal(f.observations(),0);
 assert.equal(f.trigger('runPortfolioCloseWatchdog2030').calculationExecuted,false);
 assert.equal(f.observations(),1);
});
test('734 midnight new year retains reviewed date, control transition blocks even current receipt',()=>{
 const f=entryFixture(),first=f.trigger(late734);
 f.io.now=()=>Date.parse('2027-01-01T00:30:00+09:00');
 assert.deepEqual(f.trigger(midnight734).job.receipt.dates,[date]);
 const resolve=f.io.resolveTarget;
 f.io.resolveTarget=(...args)=>{f.control.writesOpen=false;return resolve(...args);};
 const n=f.count();
 assert.throws(()=>f.trigger(midnight734));
 assert.equal(f.count(),n);
 assert.equal(first.job.receipt.dates[0],date);
});
test('734 midnight backup priority defers work and next registered invocation resumes',()=>{
 const f=entryFixture(),n=f.count();
 f.io.scheduledBackupHoldReason=()=> 'BACKUP_IN_PROGRESS';
 assert.equal(f.trigger(midnight734).calculationExecuted,false);
 assert.equal(f.count(),n);
 f.io.scheduledBackupHoldReason=()=>null;
 assert.equal(f.trigger(midnight734).job.reused,false);
});
test('734 midnight reduced plans and lost creation response cannot authorize another installation',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(load('confirmed-input-manifest')+'\n'+load('confirmed-regular-operations')+
  '\nthis.plan=CONFIRMED_REGULAR_SCHEDULES_.concat({handler:"runConfirmedPortableBackup2230",hour:22,minute:30});',ctx);
 const full=clone(ctx.plan),actual=[],cfg={triggers:{}};
 let plan=full.filter(x=>x.handler!==midnight734),calls=0;
 const install=()=>ctx._installConfirmedRegularSchedules_(cfg,{withVerifiedReadFence:fn=>fn(),
  readScheduleApproval:()=>({plan,backupEnabled:true})},{inventory:()=>actual,create(row){
   const t={handler:row.handler,eventType:'CLOCK',uid:'uid-'+(++calls),source:''};actual.push(t);
   if(calls===3)throw Error('LOST_RESPONSE');
   return t;
  }});
 assert.equal(full.length,8);
 assert.throws(install,/NOT_EMPTY_OR_APPROVED/);
 assert.equal(calls,0);
 plan=full;
 assert.throws(install,/LOST_RESPONSE/);
 assert.throws(install,/NOT_EMPTY_OR_APPROVED/);
 assert.equal(calls,3);
 assert.deepEqual(cfg.triggers,{});
});

function midnightProbe734(f){
 const candidate={date,source:f.source,confirmed:true,readinessSha:hash('synthetic-verified-readiness')};
 f.io.historyCandidate=binding=>({candidate:clone(candidate),confirm:source=>f.io.resolveTarget(binding,null,source)});
 return candidate;
}
function isolated734(file,name){
 const src=load(file),start=src.indexOf('function '+name+'(');
 assert.ok(start>=0);
 return src.slice(start,src.indexOf('\n}',start)+2);
}
test('734 absorption authenticated exact readback avoids second object pair and preserves recovery proof',()=>{
 const f=entryFixture(),prior=f.trigger(late734),n=f.count();
 const measure=()=>{
  let objects=0;
  f.setReadHook(()=>objects++);
  f.stats.reset();
  const result=f.trigger(midnight734);
  return {result,cost:{objects,...f.stats.get()}};
 };
 const baseline=measure();
 midnightProbe734(f);
 const fast=measure();
 console.log('734 midnight one invocation',baseline.cost,fast.cost);
 assert.equal(baseline.cost.objects,4);assert.equal(fast.cost.objects,2);
 assert.ok(fast.cost.hashes<baseline.cost.hashes);
 assert.equal(fast.result.calculationExecuted,false);
 assert.deepEqual(fast.result.job,baseline.result.job);
 assert.equal(f.count(),n);
 const proof=vm.runInNewContext('('+isolated734('confirmed-installation-entry','_confirmedScheduledRecoveryProof734_')+')');
 assert.equal(proof(midnight734,fast.result).batchSha,prior.job.receipt.batchSha);
 assert.equal(proof(late734,fast.result),null);
 assert.equal(proof(midnight734,{...fast.result,job:{...fast.result.job,reused:false}}),null);
});
test('734 absorption rejects pending, drift, expiry and forged auth, retries a missing late close once',()=>{
 for(const mode of ['pending','drift','expired','changed','auth','miss','stale']){
  const f=entryFixture(),candidate=midnightProbe734(f);
  if(mode!=='miss')f.trigger(late734);
  const n=f.count(),resolve=f.io.resolveTarget;
  if(mode==='miss'){
   assert.equal(f.trigger(midnight734).job.reused,false);
   assert.equal(f.trigger(midnight734).calculationExecuted,false);
   assert.equal(f.count(),n+1);continue;
  }
  if(mode==='stale'){
   f.reviseFx();assert.equal(f.trigger(midnight734).job.reused,false);continue;
  }
  if(mode==='pending')f.port.getPending=()=>({revision:99});
  if(mode==='auth')f.io.readOwnerCredential=()=> 'bad';
  if(mode==='changed')candidate.readinessSha=hash('other');
  if(mode==='drift')f.io.resolveTarget=(...args)=>{f.reviseFx();return resolve(...args);};
  if(mode==='expired')f.io.resolveTarget=()=>{throw Error('CONFIRMED_PORT_READINESS');};
  assert.throws(()=>f.trigger(midnight734),/PENDING|DRIFT|READINESS|AUTH_DENIED/);
  assert.equal(f.count(),n+Number(mode==='drift'));
 }
});
test('734 absorption six-route refresh can contain a distinct midnight date, hourly queue can preempt it',()=>{
 const f=entryFixture(true),hour='runPendingTradeSnapshotRebuild';
 const handlers=[hour,late734,midnight734,'runDailyPortfolioClose1900','runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210'];
 const cfg={triggers:Object.fromEntries(handlers.map(h=>[h,{}]))};
 const entries=[...handlers,'DEVICE'].map(route=>({route,date:route===midnight734?date:prev,source:f.source,
  confirmed:true,readinessSha:hash(route)}));
 vm.runInContext(isolated734('confirmed-installed-owner-ports','_ownerCheckCurrentReadiness734_'),f.context);
 assert.equal(f.context._ownerCheckCurrentReadiness734_({entries},f.source,cfg,100).usableCount,7);
 const seen=[];
 f.io.resolveTarget=route=>{seen.push(route.handler);return entries.find(e=>e.route===route.handler);};
 f.trigger(late734);seen.length=0;
 f.io.nextObservation=()=>({runId:'waiting',source:f.source,dates:[prev]});
 f.io.completeObservation=()=>({completed:true});
 assert.equal(f.trigger(hour).observation.completed,true);
 assert.deepEqual(seen,[]);
 assert.equal(f.trigger(midnight734).job.receipt.dates[0],date);
});
test('734 absorption backup collision and lost result recover without double publication on next eligible history clock',()=>{
 const f=entryFixture(),n=f.count();
 midnightProbe734(f);
 f.io.scheduledBackupHoldReason=()=> 'BACKUP_IN_PROGRESS';
 assert.equal(f.trigger(late734).calculationExecuted,false);
 assert.equal(f.count(),n);
 f.io.scheduledBackupHoldReason=()=>null;
 f.trigger(midnight734);
 const replay=f.trigger(midnight734);
 assert.equal(replay.outcome,'MIDNIGHT_CURRENT_RECEIPT');
 assert.equal(f.count(),n+1);
 const current=f.runtime.readForDevice(f.auth);
 assert.equal(current.checkpoint[1],replay.job.receipt.generation);
});

test('734 overnight registered wrapper keeps 23:10 maintenance and separates receipt-only proof by clock',()=>{
 for(const scenario of ['early','new','pending','backup','lost','expired','late-timeout']){
  const f=entryFixture(),c=f.context,events=[],steps=[];
  const ready=midnightProbe734(f);
  let at=Date.parse('2026-12-31T23:10:00+09:00');
  c.Date=class extends Date{static now(){return at;}};
  c.console={info:s=>events.push(JSON.parse(s)),log:s=>events.push(JSON.parse(s))};
  vm.runInContext(load('confirmed-installation-entry'),c);
  c._confirmedInstalledEntry_=()=>f.entry;
  c._ownerMaintainRollingDomesticPlanGas734_=n=>{steps.push(n);return {outcome:'UNCHANGED'};};
  c._ownerAdvanceDec18PlanGas734_=()=>{steps.push('pilot');return {outcome:'UNCHANGED'};};
  c._ownerControlRecordGasEnv1680_=undefined;
  const clock=h=>clone(c[h]({triggerUid:f.io.listOwnerTriggers().find(x=>x.handler===h).uid}));
  if(scenario!=='lost'&&scenario!=='backup'&&scenario!=='late-timeout')f.trigger('runDailyPortfolioClose1900');
  const before=f.count();
  let reads=0;f.setReadHook(()=>reads++);
  if(scenario==='backup')f.io.scheduledBackupHoldReason=()=> 'BACKUP_IN_PROGRESS';
  if(scenario==='late-timeout')f.io.withScheduledExecutionLease=()=>{throw Error('OWNER_STAGE_BUSY');};
  if(scenario==='late-timeout'){
   assert.throws(()=>clock(late734),/OWNER_STAGE_BUSY/);
   delete f.io.withScheduledExecutionLease;
  }else{
   const late=clock(late734);
   if(scenario!=='backup'){
    assert.deepEqual(steps,[late734,'pilot']);
    if(scenario!=='lost'){
     assert.equal(late.outcome,'HISTORY_CURRENT_RECEIPT');assert.equal(late.calculationExecuted,false);
     assert.equal(reads,2);
     assert.equal(c._confirmedScheduledRecoveryProof734_(midnight734,late),null);
     assert.equal(c._confirmedScheduledRecoveryProof734_(late734,late).receiptIsCurrent,true);
    }
   }
  }
  delete f.io.scheduledBackupHoldReason;
  if(scenario==='new'||scenario==='pending'){
   f.reviseFx();ready.source=clone(f.runtime.readForDevice(f.auth).currentInput);
  }
  at=Date.parse('2027-01-01T00:30:00+09:00');
  const count=steps.length;
  if(scenario==='pending'){
   const get=f.port.getPending;f.port.getPending=()=>({revision:99});
   assert.throws(()=>clock(midnight734),/MIDNIGHT_PENDING/);
   f.port.getPending=get;
   at+=29*60000;
   c._ownerExecuteJointScheduledCashGas734_=()=>({outcome:"ALREADY_VERIFIED"});
   c._ownerRunScheduledKmbFxGas734_=undefined;
   assert.equal(clock('runPendingTradeSnapshotRebuild').job.reused,false);
  }else if(scenario==='expired'){
   f.io.resolveTarget=()=>{throw Error('CONFIRMED_PORT_READINESS');};
   assert.throws(()=>clock(midnight734),/READINESS/);assert.equal(f.count(),before);continue;
  }else{
   const result=clock(midnight734);
   assert.equal(steps.length,count);
   assert.equal(result.job.reused,['early','lost'].includes(scenario));
  }
  const view=f.runtime.readForDevice(f.auth);
  assert.equal(f.count()-before,scenario==='early'?0:['new','pending'].includes(scenario)?2:1);
  assert.equal(view.lastCommitInputMatchesCurrent,true);
  assert.equal(view.checkpoint[2],hash(JSON.stringify(view.rows)));
 }
});

test('734 overnight actual builder has no hourly minute pin; jitter or backup can exhaust replacement coverage',()=>{
 const built=[],inventory=[],cfg={triggers:{}};
 let config;
 const c=vm.createContext({
  PropertiesService:{getScriptProperties:()=>({setProperty(k,v){config=v;},getProperty:()=>config})},
  ScriptApp:{getProjectTriggers:()=>inventory,newTrigger(handler){
   const row={handler};
   return {timeBased(){return this;},everyHours(n){row.everyHours=n;return this;},
    everyDays(n){assert.equal(n,1);return this;},inTimezone(t){assert.equal(t,'Asia/Seoul');return this;},
    atHour(n){row.hour=n;return this;},nearMinute(n){row.minute=n;return this;},
    create(){const uid='clock-'+built.length;
     const t={getUniqueId:()=>uid,getHandlerFunction:()=>handler,getEventType:()=> 'CLOCK',getTriggerSourceId:()=>null};
     built.push(row);inventory.push(t);return t;}
   };
  }}
 });
 vm.runInContext([load('confirmed-input-manifest'),load('trigger-binding'),load('confirmed-regular-operations'),
  isolated734('confirmed-installation-entry','_confirmedInstalledRegisterSchedules_'),
  isolated734('confirmed-installed-owner-ports','_ownerCheckScheduleInventory1680_'),
  'this.plan=CONFIRMED_REGULAR_SCHEDULES_.concat({handler:"runConfirmedPortableBackup2230",hour:22,minute:30});'].join('\n'),c);
 c._confirmedInstalledPorts_=()=>({cfg,ownerIo:{withVerifiedReadFence:fn=>fn(),readScheduleApproval:()=>({plan:c.plan,backupEnabled:true})}});
 assert.equal(c._confirmedInstalledRegisterSchedules_().installed,8);
 const actual=c._snapshotGasOwnerTriggerInventory_(),saved=JSON.parse(config);
 assert.equal(c._ownerCheckScheduleInventory1680_(saved,actual,c.plan).installed,8);
 assert.deepEqual(built[0],{handler:'runPendingTradeSnapshotRebuild',everyHours:1});
 assert.equal(built.find(x=>x.handler===midnight734).minute,30);
 for(const changed of [actual.slice(1),actual.concat(actual[0]),actual.map((x,i)=>i?x:{...x,uid:'replacement'})])
  assert.throws(()=>c._ownerCheckScheduleInventory1680_(saved,changed,c.plan),/INVENTORY/);
 assert.throws(()=>c._confirmedInstalledRegisterSchedules_(),/NOT_EMPTY_OR_APPROVED/);
 assert.equal(built.length,8);
 // Counterexample only. Minutes since midnight. Not a GAS delivery SLA.
 const eligible=(at,arrival,expiry)=>at>=arrival&&at<expiry;
 const phases=Array.from({length:31},(_,i)=>15+i);
 assert.equal(phases.filter(m=>eligible(m,-40,45)).length,30);
 assert.equal(eligible(59,-40,45),false);
 assert.equal(eligible(30,-40,45),true);
 assert.equal(eligible(15,20,45),false);
 assert.ok(phases.every(m=>m>=9&&m<=51)); // 22:xx would collide with backup guard
});
