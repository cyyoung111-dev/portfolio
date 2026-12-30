import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
const h=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const date='2026-12-30',priorDate='2026-12-29',following='2026-12-31',at=hm=>Date.parse(date+'T'+hm+':00+09:00');
const lane='runPortfolioMorningKrxBackfill0845',codes=['F00001','F00002'];
const names=['confirmed-input-manifest','confirmed-regular-operations','confirmed-source-publication','confirmed-c-process734-c15','confirmed-c-process734-c15-owner','confirmed-c-process734-cutover-owner','confirmed-c15-source-frontier734'];
const make=()=>{const g=vm.createContext({get ScriptApp(){throw Error('LIVE SCRIPT')},get Drive(){throw Error('LIVE DRIVE')},get UrlFetchApp(){throw Error('LIVE NETWORK')}});for(const n of names)vm.runInContext(read(n),g);return g};
function fixture(){
 const g=make();vm.runInContext(read('confirmed-c15-reviewed-source-poll734'),g);
 let now=at('07:10');
 const jobs=codes.map(code=>({kind:'NAV',code,handler:lane,from:date,to:date,runDate:date,runDayStatus:'OPEN',sameDayObservation:true,navObservationThrough:following,navRetryOnCloseBackfill:true,providerOpenDates:[date],calendarEvidenceSha:h('calendar'),navCalendarEvidenceSha:h(code),closed:[]}));
 const active={eligible:true,planRef:{sha:h('plan')},policyRef:{sha:h('policy')},expiresAt:at('21:45'),
  plan:{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,receiptSha:h('plan'),notBefore:at('06:00'),expiresAt:at('21:45'),rollingApproval:{fixture:true},jobs}};
 const slot={name:'NAV',date,runDay:date,lane,navCodes:codes,earliest:at('07:00'),deadline:at('21:45'),costMs:30000,sameDayNavPoll734:true};
 const review={expiresAt:active.expiresAt,auditAt:active.expiresAt,revision:1,source:{seq:16},slots:[slot]};
 const env={hash:h,now:()=>now};const compile=()=>g._confirmedC15CompileWindows734_(env,{},active,review,()=>null);
 const route=(t,a)=>g._confirmedC15Route734_(env,{},t,active,a);
 const run=()=>{const p=compile();return {p,t:p.tasks[0],a:{...review,windows:p.windows}}};
 return {g,active,review,slot,jobs,compile,route,run,env,setNow:t=>now=t};
}
test('reviewed daily NAV source-only route genuinely compiles, admits before 08:45 and does not call the publication route',()=>{
 const f=fixture(),{p,t,a}=f.run();assert.equal(p.tasks.length,1);assert.equal(t.sameDayNavPoll734,true);
 const r=f.route(t,a);assert.equal(r.mode,'C_MARKET_DATE');assert.equal(r.sourceKind,'NAV');assert.equal(r.targetDate,date);assert.deepEqual(clone(r.navCodes),codes);
 assert.equal(t.windowSha,h(f.g._confirmedInputCanonical_(p.windows[0])));
 f.setNow(at('06:59'));assert.equal(f.route(t,a),null);f.setNow(at('07:10'));assert.equal(f.route({...t,sameDayNavPoll734:undefined},a),null);
 assert.equal(f.route(t,{...a,windows:[]}),null);
});
test('old authorization does not grant new same-day time, nor can reviewer request a non-NAV or unverified calendar scope',()=>{
 for(const mode of ['missing-marker','pre-six','after0845','non-nav','wrong-date','calendar','no-observation','no-retry','no-through']){
  const f=fixture();
  if(mode==='missing-marker')delete f.slot.sameDayNavPoll734;
  if(mode==='pre-six')f.slot.earliest=at('05:59');
  if(mode==='after0845')f.slot.earliest=at('08:46');
  if(mode==='non-nav')f.slot.name='FX';
  if(mode==='wrong-date')f.slot.date=priorDate;
  if(mode==='calendar')f.jobs[0].providerOpenDates=[];
  if(mode==='no-observation')delete f.jobs[0].sameDayObservation;
  if(mode==='no-retry')delete f.jobs[0].navRetryOnCloseBackfill;
  if(mode==='no-through')f.jobs[0].navObservationThrough=date;
  assert.throws(f.compile,undefined,mode);
 }
});
test('source-only frontier prioritizes independent early source without erasing older missed evaluation; no later joint bypass',()=>{
 for(const [route,laneName,kind,earliest] of [['EARLY_NAV',lane,'NAV','07:00'],['EARLY_CLOSE','runDailyPortfolioClose1900','CLOSE','16:00'],['EARLY_KMB','runPortfolioCloseBackfill2210','FX','16:00'],['C_MARKET_DATE',lane,'NAV','07:00']]){
  const f=fixture(),{p,t}=f.run(),time=at(earliest)+60000,lanes=['runPendingTradeSnapshotRebuild',lane,'runDailyPortfolioClose1900','runPortfolioCloseBackfill2210'];
  const old={...t,date:priorDate,runDay:date,lane:lanes[0],route:'C_JOINT_DATE',operation:'C_JOINT_DATE',earliest:at('00:10'),deadline:at('06:00'),expiresAt:at('06:00'),jobSha:h('old'),windowSha:h('oldw'),obligationSha:h('oldo')};
  delete old.sameDayNavPoll734;delete old.sourceKind;delete old.navCodes;
  const source={...t,route,operation:route,lane:laneName,sourceKind:kind,earliest:at(earliest),deadline:at('21:00'),expiresAt:at('21:00'),jobSha:h(route),windowSha:h(route+'w'),obligationSha:h(route+'o')};
  if(route!=='C_MARKET_DATE'){delete source.sameDayNavPoll734;source.releaseSha=h('release')}
  const later={...old,date,jobSha:h('later'),windowSha:h('laterw'),obligationSha:h('latero'),earliest:at('07:00'),deadline:at('21:45'),expiresAt:at('21:45')};
  const proof={complete:true,uncertain:false,policySha:h('pol'),sourceSha:h('src'),shardsSha:h('shards'),revision:1,auditAt:at('23:00'),tasks:[old,source,later],separateMaintenance:true};
  const view=f.g._confirmedC15Index734_({lanes},proof,time,h);assert.equal(view.missedCount,1);assert.equal(view.sourceWhileMissed,true,route);assert.equal(view.next[2],lanes.indexOf(laneName));assert.equal(view.oldestMissed[3],priorDate);
  assert.equal(f.g._c15ExactApprovedSourceOnly734_({...source,fullRole:true}),false);
  assert.equal(f.g._c15ExactApprovedSourceOnly734_(later),false);
  const after=f.g._confirmedC15Index734_({lanes},{...proof,tasks:[old,later]},time,h);assert.equal(after.sourceWhileMissed,false);assert.equal(after.next[3],priorDate);
 }
});
test('exact collector returns no-publication, respects 20 minute retry, then reuses exact RAW; no financial publication',()=>{
 const f=fixture(),{t,a}=f.run(),route=f.route(t,a),g=f.g,receipts=new Map(),source={sourceGeneration:16,manifestSha:h('source')};
 let n=0,save=0,published=false;
 // Fixture supplies the already verified input manifest, not an actual user record.
 g._confirmedInputManifest_=()=>({source});const prior={inputs:{nav:{data:[]}}};
 const io={hash:h,now:f.env.now,readPlan:()=>f.active.plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  collectClose(){throw Error('NO_CLOSE');},collectNav(req){n++;assert.equal(req.from,date);assert.equal(req.to,date);assert.equal(req.sameDayObservation,true);return {outcome:published?'SOURCE_ONLY':'NO_PUBLISHED_ROWS'};},
  saveReceipt(k,v){save++;const receiptSha=h(g._confirmedInputCanonical_(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const run=()=>clone(g._runIndependentScheduledSource734_({handler:route.handler,today:date,c15ExactSource:{date:route.targetDate,kind:route.sourceKind,codes:route.navCodes}},io));
 assert.deepEqual(run().jobs.map(j=>j.outcome),['NO_PUBLISHED_ROWS','NO_PUBLISHED_ROWS']);assert.equal(n,2);
 f.setNow(at('07:20'));assert.deepEqual(run().jobs.map(j=>j.outcome),['NO_PUBLISHED_ROWS','NO_PUBLISHED_ROWS']);assert.equal(n,2);
 f.setNow(at('07:31'));published=true;assert.deepEqual(run().jobs.map(j=>j.outcome),['SOURCE_ONLY','SOURCE_ONLY']);assert.equal(n,4);
 f.setNow(at('07:46'));assert.deepEqual(run().jobs.map(j=>j.outcome),['SOURCE_ALREADY_COLLECTED','SOURCE_ALREADY_COLLECTED']);assert.equal(n,4);assert.equal(save,4);
 assert.ok([...receipts.values()].every(x=>x.scope==='SOURCE_COLLECTION_ONLY'&&x.confirmed===false&&x.sourceEvidenceVerified===false));
});
test('candidate exact declaration manifest and previous source-only adapter preserved',()=>{
 const a=make(),b=make(),m=JSON.parse(readFileSync(new URL('./confirmed-c15-reviewed-source-poll734.json',import.meta.url),'utf8'));
 vm.runInContext(read('confirmed-c15-reviewed-source-poll734'),b);
 const adapter=h(String(a._makeConfirmedC15Adapter734_));
 for(const r of m.declarations){assert.equal(h(String(a[r.name])),r.before);assert.equal(h(String(b[r.name])),r.after);vm.runInContext(String(b[r.name]),a)}
 assert.equal(h(String(a._makeConfirmedC15Adapter734_)),adapter);
 assert.equal(m.declarations.length,5);
});
