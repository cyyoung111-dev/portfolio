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
