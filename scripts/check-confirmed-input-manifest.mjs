import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const load=n=>readFileSync(new URL('./snapshot-appdata/'+n+'.gs.txt',import.meta.url),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const ctx=vm.createContext({});
vm.runInContext(load('independent-writer-gate')+'\n'+load('confirmed-input-manifest'),ctx);
const canonical=x=>ctx._confirmedInputCanonical_(x);
const manifest=x=>clone(ctx._confirmedInputManifest_(x,sha));
const names=['ledger','nav','fundUnits','closingPrices','fx','referenceData'];
const date='2026-12-10',epoch='fixture-confirmed-input-v1',credential='confirmed-input-fixture-'.repeat(3);
const row=n=>[date,'SYNTHETIC','TRIAL',1,10,10,n,n,n-10,0,'TEST',''];
function fixtureBundle(){
 const inputs={};
 for(const n of names){
  const data=[{code:'SYNTHETIC',value:11,kind:n}];
  inputs[n]={revision:'r1',schema:'v1',origin:'synthetic',asOf:date,
   marketDates:{KRX:n==='closingPrices'?date:null,US:n==='closingPrices'?'2026-12-09':null,FX:n==='fx'?date:null},
   confirmed:true,contentSha:sha(canonical(data)),data};
 }
 return {generation:1,calculationVersion:'calc-v1',inputs};
}
function revise(bundle,name){
 const next=clone(bundle),item=next.inputs[name];next.generation++;
 item.revision='r'+next.generation;item.data[0].value++;item.contentSha=sha(canonical(item.data));
 return next;
}
function fixture(){
 let bundle=fixtureBundle(),writes=0,sourceReads=0,locked=false,driftAt=0;
 const rows=[row(11)];
 let state={schema:1,epoch,generation:1,digest:sha(JSON.stringify(rows)),source:manifest(bundle).source,rows,journal:[]};
 const io={hash:sha,lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  readState(){assert.equal(locked,true);return clone(state);},
  readCommittedInputs(){assert.equal(locked,true);sourceReads++;
   if(driftAt===sourceReads)bundle=revise(bundle,'fx');return clone(bundle);},
  publish(current,next,input){assert.equal(locked,true);
   assert.deepEqual(clone(current),state);assert.deepEqual(clone(input),manifest(bundle).source);
   state=clone(next);writes++;}
 };
 const cfg={epoch,credentialSha:sha(credential),legacyCredentialSha:sha('old-fixture'.repeat(5))};
 const writer=ctx._makeConfirmedInputSnapshotWriter_(io,cfg);
 const readReq={action:'read',credential,epoch};
 const capture=()=>clone(writer.capture(readReq));
 const save=(head,eventId,n)=>({action:'save',credential,epoch,eventId,expectedGeneration:head.generation,
  expectedDigest:head.digest,source:head.source,batch:[{date,confirmed:true,rows:[row(n)]}]});
 return {writer,cfg,io,readReq,capture,save,state:()=>clone(state),writes:()=>writes,reads:()=>sourceReads,
  revise:name=>{bundle=revise(bundle,name);},driftOnNextPublish:()=>{driftAt=sourceReads+3;}};
}
test('manifest validates full bytes, source revisions, distinct market dates and calculation version',()=>{
 const a=fixtureBundle(),m=manifest(a);
 assert.equal(m.manifest.components.closingPrices.marketDates.US,'2026-12-09');
 assert.equal(m.manifest.components.closingPrices.marketDates.KRX,date);
 assert.equal(m.source.ledgerSha,a.inputs.ledger.contentSha);
 assert.equal(m.source.navSha,a.inputs.nav.contentSha);
 const reordered=clone(a);reordered.inputs.ledger.data=[{value:11,kind:'ledger',code:'SYNTHETIC'}];
 assert.equal(manifest(reordered).source.manifestSha,m.source.manifestSha);
 for(const n of names)assert.notEqual(manifest(revise(a,n)).source.manifestSha,m.source.manifestSha,n);
 const calc=clone(a);calc.calculationVersion='calc-v2';assert.notEqual(manifest(calc).source.manifestSha,m.source.manifestSha);
 const invalid=clone(a);invalid.inputs.fx.data[0].value=99;assert.throws(()=>manifest(invalid),/CONTENT_HASH_MISMATCH/);
 const provisional=clone(a);provisional.inputs.nav.confirmed=false;assert.throws(()=>manifest(provisional),/COMPONENT_UNVERIFIED/);
 const noMarket=clone(a);noMarket.inputs.closingPrices.marketDates.US=null;assert.throws(()=>manifest(noMarket),/MARKET_DATE_UNVERIFIED/);
 const missing=clone(a);delete missing.inputs.referenceData;assert.throws(()=>manifest(missing),/BUNDLE_UNVERIFIED/);
});
test('capture is authenticated; every component drift denies stale snapshot save with unchanged state',()=>{
 for(const n of names){
  const f=fixture();
  assert.throws(()=>f.writer.capture({...f.readReq,credential:'old-fixture'.repeat(5)}),/AUTH_DENIED/);
  assert.equal(f.reads(),0);
  const captured=f.capture();assert.equal(captured.head.source.manifestSha,manifest(captured.bundle).source.manifestSha);
  const before=f.state(),req=f.save(captured.head,'stale',12);f.revise(n);
  assert.throws(()=>f.writer.dispatch(req),/SOURCE_CHANGED/);
  assert.equal(f.writes(),0);assert.deepEqual(f.state(),before);
 }
});
test('third source read catches drift at publication boundary, exact replay produces one receipt',()=>{
 const f=fixture(),head=f.capture().head,req=f.save(head,'same-logical-job',12);
 f.driftOnNextPublish();assert.throws(()=>f.writer.dispatch(req),/CONFIRMED_INPUT_PRECOMMIT_DRIFT/);
 assert.equal(f.writes(),0);assert.equal(f.state().generation,1);
 const fresh=f.capture().head,next=f.save(fresh,'same-logical-job-new-input',12);
 const r=clone(f.writer.dispatch(next));assert.equal(r.generation,2);
 assert.equal(r.source.manifestSha,fresh.source.manifestSha);
 assert.deepEqual(clone(f.writer.dispatch(next)),r);assert.equal(f.writes(),1);
 assert.equal(f.state().journal.length,1);
 const changed={...next,batch:[{date,confirmed:true,rows:[row(13)]}]};
 assert.throws(()=>f.writer.dispatch(changed),/EVENT_REUSED/);
});
test('old source mode cannot silently discard a new manifest; job identity binds input generation and date',()=>{
 const f=fixture(),head=f.capture().head,req=f.save(head,'first',12);
 const incomplete={...req,source:{ledgerSha:req.source.ledgerSha,navSha:req.source.navSha}};
 assert.throws(()=>f.writer.dispatch(incomplete),/SOURCE_MANIFEST_UNVERIFIED/);
 const legacy=ctx._makeIndependentSnapshotWriter_({...f.io,readSource:()=>head.source},f.cfg);
 assert.throws(()=>legacy.dispatch(f.readReq),/SOURCE_MODE_MISMATCH/);
 assert.equal(f.writes(),0);
 const key=(source,dateArg=date,kind='DAILY_CLOSE')=>ctx._confirmedInputWorkKey_(epoch,kind,dateArg,source,sha);
 const k=key(head.source);
 assert.equal(k,key(clone(head.source)));assert.match(k,/^job-[a-f0-9]{64}$/);
 assert.notEqual(k,key(head.source,'2026-12-09'));assert.notEqual(k,key(head.source,date,'NAV_REFRESH'));
 f.revise('fundUnits');assert.notEqual(k,key(f.capture().head.source));
});

test('US not applicable: preserve domestic fund manual and pending NAV rows without changing source data',()=>{
 const f=fixtureBundle(),i=f.inputs;
 const set=(n,data)=>{i[n].data=data;i[n].contentSha=sha(canonical(data));};
 set('ledger',[[date,'buy','','Fund','F00001',1,1000,'펀드','',0,'','','','fixture-fund']]);
 set('nav',[[date,'F00001','Fund',1200,date,1000,1200,'','HANWHA_2045_CRPE']]);
 set('fundUnits',[['F00001','Fund','HANWHA_2045_CRPE',date,1000,'']]);
 set('referenceData',{codeRows:[['005930','Domestic','주식','','KRW','KR'],['F00001','Fund','펀드','','KRW','OTHER']],settings:{}});
 set('closingPrices',[[date,'005930','Domestic',120,'','NH_REGULAR_CLOSE'],[date,'F00001','Fund',999,'','MANUAL'],[date,'F00001','Fund',0,'','FUND_NAV_CARRY_INPUT_REQUIRED']]);
 i.closingPrices.marketDates.US=null;
 const before=clone(f),m=manifest(f);
 assert.equal(m.manifest.components.closingPrices.marketDates.US,null);
 assert.deepEqual(f,before);
 assert.equal(m.manifest.components.closingPrices.contentSha,before.inputs.closingPrices.contentSha);
 const reject=(n,change)=>{const x=clone(before);change(x.inputs[n].data);x.inputs[n].contentSha=sha(canonical(x.inputs[n].data));assert.throws(()=>manifest(x),/MARKET_DATE_UNVERIFIED/);};
 reject('referenceData',d=>{d.codeRows[1][4]='USD';});
 reject('ledger',d=>{d[0][11]=100;});
 reject('closingPrices',d=>{d[1][1]='NVDA';});
 reject('closingPrices',d=>{d[2][5]='UNVERIFIED_CLOSE';});
 reject('referenceData',d=>{d.codeRows[1][5]='US';});
 const bad=clone(before);bad.inputs.closingPrices.data[1][3]=123;
 assert.throws(()=>manifest(bad),/CONTENT_HASH_MISMATCH/);
});

const tradeAcceptanceCtx=vm.createContext({});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-device-mutation'].map(load).join('\n'),tradeAcceptanceCtx);
function tradeAcceptanceFixture(seed){
 const initial=fixtureBundle();
 initial.calculationVersion='gas-history-source-954fd4ae-r2';
 initial.inputs.nav.data=[];
 initial.inputs.nav.contentSha=sha(canonical([]));
 initial.inputs.ledger.schema='trade-rows-v2';
 initial.inputs.ledger.data=[];
 initial.inputs.ledger.contentSha=sha(canonical([]));
 initial.inputs.referenceData.data={codeRows:[['005930','Fixture stock','','','KRW','KRX'],['F00001','Fixture fund','','','KRW','KRX']],settings:{}};
 initial.inputs.referenceData.contentSha=sha(canonical(initial.inputs.referenceData.data));
 if(seed)Object.assign(initial,clone(seed));
 let bundle=clone(initial),writes=0;
 const snapshot={epoch,generation:2,digest:sha('snapshot proof')};
 const authority={io:{lock:fn=>fn(),readCommittedInputs:()=>clone(bundle),readState:()=>clone(snapshot)},
  publishInputs(next,expected){assert.deepEqual(clone(expected),manifest(bundle).source);
   assert.equal(next.generation,bundle.generation+1);bundle=clone(next);writes++;
   return {outcome:'PERSISTED',source:manifest(bundle).source};}};
 const command=(d='2026-12-11',patch={})=>({kind:'ledger',epoch,date:d,eventId:'fixture-trade-save-1',
  row:[d,'buy','Fixture account','Fixture stock','005930',2,100,'stock','',0,0,'','','fixture-trade-key'],
  expectedRowSha:null,checkpoint:[epoch,snapshot.generation,snapshot.digest,bundle.generation,manifest(bundle).source.manifestSha],...patch});
 const save=(req,verifyNav,admit)=>tradeAcceptanceCtx._applyConfirmedDeviceMutation_(authority,req,sha,verifyNav,admit);
 return {initial,command,save,writes:()=>writes,bundle:()=>clone(bundle)};
}
test('registered ledger accepts a trade beyond market coverage without advancing price, FX, NAV, or fund evidence',()=>{
 const f=tradeAcceptanceFixture(),a=f.command(),r=f.save(a);
 assert.equal(r.receipt.impactFrom,a.date);assert.equal(r.calculationRequired,true);
 assert.equal(f.writes(),1);assert.equal(f.bundle().inputs.ledger.asOf,a.date);
 assert.deepEqual(f.bundle().inputs.ledger.marketDates,f.initial.inputs.ledger.marketDates);
 for(const k of ['closingPrices','fx','nav','fundUnits','referenceData'])assert.deepEqual(f.bundle().inputs[k],f.initial.inputs[k]);
 const stored=f.bundle();
 const inputs=Object.fromEntries(Object.entries(stored.inputs).map(([k,v])=>[k,v.data]));
 assert.throws(()=>tradeAcceptanceCtx._makeConfirmedFinancialCalculator_()({kind:'DAILY_CLOSE',date:a.date,calculationVersion:stored.calculationVersion,manifest:manifest(stored).manifest,inputs}),/CONFIRMED_CALC_INPUT_SCHEMA_OR_ASOF/);
});
test('same trade request replays the receipt; stale save and altered event do not write',()=>{
 const f=tradeAcceptanceFixture(),a=f.command(),r=f.save(a);
 assert.deepEqual(clone(f.save(a,undefined,()=>{throw Error('active publication');}).receipt),clone(r.receipt));
 const altered=clone(a);altered.row[5]=3;
 assert.throws(()=>f.save(altered),/EVENT_REUSED/);
 assert.throws(()=>f.save({...a,eventId:'fixture-trade-save-2'}),/STALE_CHECKPOINT/);
 assert.equal(f.writes(),1);
});
test('registered trade validation, approved publication fence and NAV evidence fail before write',()=>{
 const f=tradeAcceptanceFixture(),bad=f.command();
 bad.row[5]=0;
 assert.throws(()=>f.save(bad),/LEDGER_INVALID/);
 bad.row[5]=2;bad.row[4]='NOTREGISTERED';
 assert.throws(()=>f.save(bad),/REFERENCE/);
 assert.throws(()=>f.save(f.command(),undefined,()=>{throw Error('PUBLICATION_PENDING');}),/PUBLICATION_PENDING/);
 const d='2026-12-11',n=f.command(d,{kind:'nav',row:[d,'F00001','Fixture fund',100,d,10,1,'','X']});
 assert.throws(()=>f.save(n),/NAV_EVIDENCE/);
 assert.throws(()=>f.save(n,()=>({confirmed:true,receiptSha:sha('fixture evidence')})),/INPUT_SCHEMA_OR_ASOF/);
 assert.equal(f.writes(),0);
});
test('correction is same-ID and queues from the earlier trade date without rolling back ledger coverage',()=>{
 const f=tradeAcceptanceFixture(),r=f.save(f.command()),correction=f.command('2026-12-11',{
  eventId:'fixture-trade-correction-2',expectedRowSha:r.receipt.rowSha});
 correction.row[0]='2026-12-09';correction.row[5]=3;
 const changed=f.save(correction);
 assert.equal(changed.receipt.impactFrom,'2026-12-09');
 assert.equal(f.bundle().inputs.ledger.asOf,'2026-12-11');
 assert.equal(f.bundle().inputs.ledger.data.length,1);
 assert.equal(f.bundle().inputs.ledger.data[0][13],correction.row[13]);assert.equal(f.writes(),2);
});

test('owner domestic master append preserves other inputs, can replay, and rejects duplicates and invalid foreign registration',()=>{
 const f=tradeAcceptanceFixture(),row=['000001','Fixture new','ETF','','KRW','KR'];
 const req=f.command('2026-12-11',{kind:'referenceData',row,eventId:'fixture-instrument-001'});
 const r=f.save(req);assert.equal(r.calculationRequired,false);assert.equal(r.receipt.rowKey,row[0]);
 assert.equal(f.writes(),1);assert.equal(f.bundle().mutationJournal,undefined);
 for(const k of ['ledger','closingPrices','fx','nav','fundUnits'])assert.deepEqual(f.bundle().inputs[k],f.initial.inputs[k]);
 assert.deepEqual(f.bundle().inputs.referenceData.data.settings,f.initial.inputs.referenceData.data.settings);
 assert.deepEqual(f.bundle().inputs.referenceData.marketDates,f.initial.inputs.referenceData.marketDates);
 assert.deepEqual(clone(f.save(req,undefined,()=>{throw Error('active publication');}).receipt),clone(r.receipt));
 const variant=clone(req);variant.row[1]='Changed payload';assert.throws(()=>f.save(variant),/EVENT_REUSED/);
 const duplicate=f.command('2026-12-11',{kind:'referenceData',row:['000002',row[1],'주식','','KRW','KR'],eventId:'fixture-instrument-002'});
 assert.throws(()=>f.save(duplicate),/INSTRUMENT_EXISTS/);
 const us=f.command('2026-12-11',{kind:'referenceData',row:['AAPL','Fixture US','주식','','KRW','US'],eventId:'fixture-instrument-003'});
 assert.throws(()=>f.save(us),/INSTRUMENT_REQUEST/);
 assert.throws(()=>f.save({...req,eventId:'fixture-instrument-004'}),/STALE_CHECKPOINT/);
 const t=f.command('2026-12-11',{eventId:'fixture-trade-registration',row:['2026-12-11','buy','Fixture account',row[1],row[0],2,100,'ETF','',0,0,'','','fixture-new-code-trade']});
 assert.equal(f.save(t).calculationRequired,true);assert.equal(f.writes(),2);
 assert.equal(f.bundle().inputs.referenceData.data.registrationJournal734.length,1);
});
test('registered row hash and cross-journal request IDs fail closed',()=>{
 const f=tradeAcceptanceFixture();
 const req=f.command('2026-12-11',{kind:'referenceData',row:['000002','Fixture new','주식','','KRW','KR'],eventId:'fixture-instrument-005'});
 f.save(req);
 const withDifferentName=f.bundle(),v=withDifferentName.inputs.referenceData;
 v.data.codeRows.at(-1)[1]='Tampered name';v.contentSha=sha(canonical(v.data));
 assert.throws(()=>manifest(withDifferentName),/REGISTRATION_ROW_DRIFT/);
 assert.throws(()=>f.save(f.command('2026-12-11',{eventId:req.eventId})),/EVENT_REUSED/);
 assert.equal(f.writes(),1);
});

test('dormant US registration preserves null US date and blocks trades until separately confirmed source',()=>{
 const f=tradeAcceptanceFixture();
 // Existing synthetic fixture has a US date for other sources; a newly
 // registered ticker still cannot use that date as its own quote evidence.
 const req=f.command('2026-12-11',{kind:'referenceData',row:['NVDA','Fixture US','주식','','USD','US'],eventId:'fixture-us-register-001'});
 const r=f.save(req);assert.equal(r.calculationRequired,false);
 assert.equal(f.writes(),1);
 for(const k of ['ledger','closingPrices','fx','nav','fundUnits'])assert.deepEqual(f.bundle().inputs[k],f.initial.inputs[k]);
 assert.deepEqual(clone(f.save(req).receipt),clone(r.receipt));
 const trade=f.command('2026-12-11',{eventId:'fixture-us-trade-001',row:['2026-12-11','buy','','Fixture US','NVDA',1,140000,'주식','',0,0,100,1400,'fixture-us-trade-key']});
 assert.throws(()=>f.save(trade),/INSTRUMENT_US_SOURCE_REQUIRED/);assert.equal(f.writes(),1);
 const b=f.bundle(),set=(n,v)=>{b.inputs[n].data=v;b.inputs[n].contentSha=sha(canonical(v));};
 set('closingPrices',[[date,'005930','Fixture stock',100,'','NH_CLOSE']]);
 set('referenceData',{...b.inputs.referenceData.data,codeRows:[['005930','Fixture stock','주식','','KRW','KR'],req.row]});
 set('fundUnits',[]);b.inputs.closingPrices.marketDates.US=null;
 assert.equal(manifest(b).manifest.components.closingPrices.marketDates.US,null);
 const q=clone(b);q.inputs.referenceData.data.registrationJournal734=[];q.inputs.referenceData.contentSha=sha(canonical(q.inputs.referenceData.data));
 assert.throws(()=>manifest(q),/MARKET_DATE_UNVERIFIED/);
 set('ledger',[trade.row]);assert.throws(()=>manifest(b),/MARKET_DATE_UNVERIFIED/);
 set('ledger',[]);set('closingPrices',[[date,'005930','Fixture stock',100,'','NH_CLOSE'],[date,'NVDA','Fixture US',100,'','NH_CLOSE']]);
 assert.throws(()=>manifest(b),/MARKET_DATE_UNVERIFIED/);
});

test('US registration stage refuses ledger and NAV even if a same-day or stale positive close row exists',()=>{
 const f=tradeAcceptanceFixture(),req=f.command('2026-12-11',{kind:'referenceData',row:['NVDA','Fixture US','주식','','USD','US'],eventId:'fixture-us-register-003'});
 f.save(req);const b=f.bundle();
 const trade=['2026-12-11','buy','','Fixture US','NVDA',1,140000,'주식','',0,0,100,1400,'fixture-us-trade-key'];
 for(const day of ['2026-12-09','2026-12-11']){
  const q=clone(b);q.inputs.closingPrices.data=[[day,'NVDA','Fixture US',100,'','NH_CLOSE']];
  q.inputs.closingPrices.contentSha=sha(canonical(q.inputs.closingPrices.data));
  q.inputs.closingPrices.marketDates.US='2026-12-11';
  q.inputs.closingPrices.asOf='2026-12-11';
  const g=tradeAcceptanceFixture(q);
  assert.throws(()=>g.save(g.command('2026-12-11',{eventId:'fixture-us-trade-002',row:trade})),/INSTRUMENT_US_SOURCE_REQUIRED/);
  assert.throws(()=>g.save(g.command('2026-12-11',{kind:'nav',eventId:'fixture-us-nav-0002',row:['2026-12-11','NVDA','Fixture US',100,'2026-12-11',1,1,'','X']})),/INSTRUMENT_US_SOURCE_REQUIRED/);
  assert.equal(g.writes(),0);
 }
});

test('indexed mutation receipts retain exact latest-row hash and uniqueness checks',()=>{
 const f=tradeAcceptanceFixture(),first=f.command(),r=f.save(first);
 const correction=f.command('2026-12-11',{eventId:'fixture-indexed-correction',expectedRowSha:r.receipt.rowSha});
 correction.row[5]=4;f.save(correction);
 const next=f.command('2026-12-11',{eventId:'fixture-indexed-second-row'});
 next.row[13]='fixture-second-trade-key';f.save(next);
 const b=f.bundle(),expected=manifest(b);
 assert.equal(manifest(clone(b)).source.manifestSha,expected.source.manifestSha);
 for(const mode of ['duplicate','missing','modified']){
  const q=clone(b),v=q.inputs.ledger;
  if(mode==='duplicate')v.data.push(clone(v.data[0]));
  if(mode==='missing')v.data.shift();
  if(mode==='modified')v.data[0][5]++;
  v.contentSha=sha(canonical(v.data));
  assert.throws(()=>manifest(q),/MUTATION_ROW_DRIFT/);
 }
});

// C15 entry, replay, recovery and the owner-editor rebind (imported by the
// schedule suite) are one required CI pass, not separate duplicate imports.
import './snapshot-appdata/confirmed-c-process734-schedule.test.mjs';
