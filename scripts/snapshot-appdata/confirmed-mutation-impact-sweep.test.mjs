import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('./confirmed-portfolio-runtime.gs.txt',import.meta.url),'utf8'),ctx);
function suite(run,eq,throws){
 let n=0;const check=(a,b,l)=>{eq(JSON.stringify(a),JSON.stringify(b),l);n++;};
 const dates=Array.from({length:400},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
 const old=(ds,ms,c)=>ds.filter(d=>ms.some(e=>e.impactFrom<=d&&e.generation>(c.get(d)||0)));
 const m=[{impactFrom:dates[20],generation:9},{impactFrom:dates[4],generation:5},{impactFrom:dates[4],generation:8},{impactFrom:dates[350],generation:4}];
 const c=new Map([[dates[4],8],[dates[5],7],[dates[20],9],[dates[21],10]]);
 check(run(dates,m,c),old(dates,m,c),'out-of-order generations and same-date changes');
 check(run(dates,[],c),[],'no mutations');check(run([],m,c),[],'no existing dates');
 check(run(dates,[{impactFrom:'2027-01-01',generation:2}],c),[],'future only');
 check(run(dates,m,new Map(dates.map(d=>[d,20]))),[],'all covered');
 check(run(dates,m,new Map()),old(dates,m,new Map()),'none covered');
 let seed=734;const rand=max=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max;};
 for(let trial=0;trial<80;trial++){
  const ds=dates.filter(()=>rand(3)!==0);
  const ms=Array.from({length:rand(90)},()=>({impactFrom:dates[rand(dates.length)],generation:1+rand(180)}));
  const done=new Map(ds.filter(()=>rand(2)===0).map(d=>[d,rand(200)]));
  const before=JSON.stringify(ms);
  check(run(ds,ms,done),old(ds,ms,done),'differential '+trial);
  if(JSON.stringify(ms)!==before)throw Error('journal mutated');
 }
 for(const [ds,ms,p] of [[[dates[1],dates[0]],m,/DATE_ORDER/],[[dates[0],dates[0]],m,/DATE_ORDER/],[['2026-02-30'],m,/DATE_ORDER/],[dates,[{impactFrom:dates[0],generation:0}],/MUTATION/],[dates,[{impactFrom:'bad',generation:2}],/MUTATION/]]){
  throws(()=>run(ds,ms,c),p);n++;
 }
 return n;
}
test('mutation impact sweep preserves the original predicate for existing snapshot dates',()=>assert.equal(suite(ctx._confirmedPendingMutationDates734_,(a,b,l)=>assert.equal(a,b,l),(fn,p)=>assert.throws(fn,p)),91));


function impactReuseFixture(){
 const date='2026-12-10',source={sourceGeneration:4,manifestSha:'a'.repeat(64)},checkpoint=['fixture',2,'b'.repeat(64),4,source.manifestSha];
 const manifest={mutationJournalSha:'c'.repeat(64),generation:4},bundle={calculationVersion:'fixture-v1',mutationJournal:[{impactFrom:date,generation:4}],
  inputs:Object.fromEntries(['ledger','nav','fundUnits','closingPrices','fx','referenceData'].map(n=>[n,{data:[]}]))};
 let calculations=0,skipCalc=false,drift=false,failCommit=false;
 const clone=x=>JSON.parse(JSON.stringify(x));
 const cap={bundle,manifest,head:{source},snapshot:{rows:[[date,'fixture']],journal:[]}};
 const c=vm.createContext({
  _confirmedInputCanonical_:JSON.stringify,CONFIRMED_INPUT_NAMES_:Object.keys(bundle.inputs),
  _makeConfirmedInputAuthority_:()=>({io:{}}),_makeConfirmedInputSnapshotWriter_:()=>({captureState:()=>clone(cap)}),
  _confirmedJobCheckpoint_:()=>checkpoint.slice(),
  _makeConfirmedFinancialCalculator_:()=>args=>{calculations++;return {confirmed:true,rows:[[args.date,'fixture',calculations]]};},
  _makeConfirmedCalculationCoordinator_:(_w,_h,calc)=>({run(req){
   if(failCommit)throw Error('FIXTURE_COMMIT');
   if(skipCalc)return {reused:true};
   return {result:calc({kind:req.kind,date:req.date,calculationVersion:bundle.calculationVersion,
    manifest:drift?{...manifest,generation:5}:clone(manifest),inputs:Object.fromEntries(Object.keys(bundle.inputs).map(n=>[n,[]]))})};
  }})
 });
 vm.runInContext(readFileSync(new URL('./confirmed-portfolio-runtime.gs.txt',import.meta.url),'utf8'),c);
 const runtime=c._makeConfirmedPortfolioRuntime_({hash:()=> 'd'.repeat(64)},{epoch:'fixture'}),auth={epoch:'fixture',credential:'fixture'};
 const req={...auth,date,checkpoint,expectedSource:source,targetVerified:true};
 return {runtime,req,prepare:()=>runtime.readMutationImpact({...auth,verifyNext:true}),
  run:(patch={},handler='runPendingTradeSnapshotRebuild')=>runtime.runForHandler(handler,{...req,...patch}),
  count:()=>calculations,skip:()=>{skipCalc=true;},drift:()=>{drift=true;},fail:()=>{failCommit=true;}};
}
test('scheduled mutation reuses exact prepared calculation once, not on device, mismatched or other routes',()=>{
 const a=impactReuseFixture();assert.equal(a.prepare().nextDate,a.req.date);
 assert.equal(a.run().job.result.rows[0][2],1);assert.equal(a.count(),1);
 assert.equal(a.run().job.result.rows[0][2],2);assert.equal(a.count(),2);
 for(const [patch,handler] of [[{date:'2026-12-11'},undefined],[{checkpoint:['fixture',3,'b'.repeat(64),4,'a'.repeat(64)]},undefined],
  [{expectedSource:{sourceGeneration:5,manifestSha:'e'.repeat(64)}},undefined],[{},'runDailyPortfolioClose1900']]){
  const b=impactReuseFixture();b.prepare();b.run(patch,handler);assert.equal(b.count(),2);
 }
 const d=impactReuseFixture();d.prepare();d.drift();d.run();assert.equal(d.count(),2);
});
test('skipped receipt and failed coordinator never retain prepared rows for a subsequent run',()=>{
 const a=impactReuseFixture();a.prepare();a.skip();assert.equal(a.run().job.reused,true);assert.equal(a.count(),1);
 const b=impactReuseFixture();b.prepare();b.fail();assert.throws(()=>b.run(),/FIXTURE_COMMIT/);assert.equal(b.count(),1);
 // Each new impact verification discards the previous result.
 const c=impactReuseFixture();c.prepare();c.prepare();assert.equal(c.run().job.result.rows[0][2],2);assert.equal(c.count(),2);
});

test('attribution page retains only requested dates and preserves original row ordering, totals and empty boundary',()=>{
 const rows=Array.from({length:1000},(_,i)=>new Date(Date.UTC(2023,0,1+i)).toISOString().slice(0,10))
  .flatMap(date=>Array.from({length:39},(_,i)=>[date,String(i),i])).reverse();
 const all=[...new Set(rows.map(r=>r[0]))].sort().reverse();
 const run=(offset,limit)=>ctx._confirmedStoredAttributionPage734_(rows,offset,limit);
 for(const [offset,limit] of [[0,30],[30,30],[999,30],[1000,30],[7,1]]){
  const page=run(offset,limit),expected=all.slice(offset,offset+limit);
  assert.equal(page.total,all.length);
  assert.equal(JSON.stringify(page.dates),JSON.stringify(expected));
  assert.equal(page.groups.size,expected.length);
  for(const d of expected){
   const group=page.groups.get(d),original=rows.filter(r=>r[0]===d);
   assert.equal(group.length,original.length);
   for(let i=0;i<original.length;i++)assert.equal(group[i],original[i]);
  }
 }
 const page=run(0,30);
 assert.equal([...page.groups.values()].reduce((n,r)=>n+r.length,0),1170);
 assert.equal(rows.length,39000);
 assert.throws(()=>run(1001,30),/ATTRIBUTION_REQUEST/);
});
