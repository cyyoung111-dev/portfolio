import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const hash=x=>createHash('sha256').update(x).digest('hex'),h=x=>hash(canonical(x)),ref=x=>({sha:hash(x)}),now=Date.parse('2026-12-30T07:55:00+09:00'),at=t=>Date.parse('2026-12-30T'+t+':00+09:00');
const c=vm.createContext({_confirmedInputCanonical_:canonical});vm.runInContext(readFileSync(new URL('./confirmed-c15-exact-inbox-refresh734.gs.txt',import.meta.url),'utf8'),c);
function f(){
 const date='2026-12-29',runDay='2026-12-30',planRef=ref('plan'),policyRef=ref('policy'),activationRef=ref('activation'),consumerSha=hash('consumer'),head={version:40},source={sourceGeneration:16},workRef=ref('work'),registryRef=ref('registry'),expiresAt=Date.parse('2027-01-05T00:00:00+09:00');
 const base={date,runDay,earliest:at('08:45'),deadline:at('21:45'),costMs:90000,expiresAt:at('21:45'),fullRole:false,planSha:planRef.sha,state:'WAITING',authorized:true};
 const mk=(route,lane,extra={})=>({...base,route,operation:route,lane,slotSha:hash(route+'slot'),jobSha:hash(route+'job'),obligationSha:hash(route+'obligation'),...extra});
 const windows=[mk('C_MARKET_DATE','runPortfolioMorningKrxBackfill0845',{sourceKind:'NAV',navCodes:['F00001','F00002']}),mk('C_JOINT_DATE','runPendingTradeSnapshotRebuild'),mk('C_EVALUATE_DATE','runPendingTradeSnapshotRebuild'),mk('C_DISPLAY','runPendingTradeSnapshotRebuild',{date:runDay,earliest:at('09:00')})];
 const approval={ref:ref('approval'),scope:'C15_EXACT_SCHEDULE_734',operationMode:'C_ONLY',ownerApproved:true,revision:1,windows,active:planRef,policyRef,activation:activationRef,consumerSha,expiresAt,registryRef,workRef};
 const active={eligible:true,outcome:'ACTIVE_PLAN_VERIFIED',planRef,policyRef,activationRef,expiresAt,plan:{jobs:['F00001','F00002'].map(code=>({kind:'NAV',handler:windows[0].lane,code,from:date,to:date,runDate:runDay,runDayStatus:'OPEN',navCalendarEvidenceSha:hash(code+'calendar')}))}};
 const s={head,source,approval,active,work:{source,revision:1,tasks:windows.map(x=>({...x,windowSha:h(x)}))},restore:{source},consumerSha,registryRef,workRef,pending:false,noInFlightWriter:true,noUnresolvedClaim:true,controlUntil:at('10:00'),inventory:['runConfirmedC15Dispatcher734','ownerRefreshSingleWriterClock734','runConfirmedPortableBackup2230'].map(handler=>({handler,uid:handler+'uid'}))};
 const r={scope:'C15_EXACT_SAME_PLAN_INBOX_REFRESH_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:now-1000,targetDate:date,runDay,earliest:at('08:00'),deadline:at('08:45'),costMs:90000,expiresAt,consumerSha,previousApprovalSha:approval.ref.sha,expectedHead:head,expectedSource:source,planRef,policyRef,activationRef,windowShas:windows.slice(0,3).map(h),receipts:['F00001','F00002'].map(code=>({code,date,rawSha:hash(code+'raw'),evidenceSha:hash(code+'evidence'),observedAt:now-3600000,provider:'KOFIA_OFFICIAL_DISPLAY',providerCalendarEvidenceSha:hash(code+'provider')}))};
 const io={now:()=>now,hash,verifyMailbox:()=>true,verifyProviderDay:()=>true,verifyRestore:()=>true};return {s,r,io,run:()=>c._prepareC15ExactInboxRefresh734_(s,r,io)};
}
test('source-only exact recipe retains plan, old NAV fallback, unrelated windows and 3 clocks; pulls joint/eval forward',()=>{const x=f(),before=canonical(x.s),p=x.run();assert.equal(p.outcome,'RECIPE_ONLY');assert.equal(p.activationAuthorized,false);assert.equal(p.financialWrites,0);assert.equal(p.triggerChanged,false);assert.equal(p.windows[0].earliest,at('08:45'));assert.equal(p.windows[1].earliest,at('08:15'));assert.equal(p.windows[2].earliest,at('08:30'));assert.equal(canonical(p.windows[3]),canonical(x.s.approval.windows[3]));assert.equal(p.early.route,'EARLY_NAV');assert.equal(p.releases.length,2);assert.equal(p.supplement.entries.length,2);assert.equal(p.expiresAt,x.s.approval.expiresAt);assert.equal(canonical(x.s),before)});
for(const [name,mutate] of [
 ['wrong day',x=>x.r.targetDate=x.r.runDay],['same day',x=>x.r.targetDate=x.r.runDay],['wrong plan',x=>x.r.planRef=ref('other')],['consumer drift',x=>x.s.consumerSha=hash('changed')],['expiry extension',x=>x.r.expiresAt++],['pending writer',x=>x.s.pending=true],['in flight',x=>x.s.noInFlightWriter=false],['unresolved claim',x=>x.s.noUnresolvedClaim=false],['inventory drift',x=>x.s.inventory.pop()],['missing KB',x=>x.r.receipts.pop()],['duplicate fund',x=>x.r.receipts[1].code='F00001'],['tampered window',x=>x.r.windowShas[1]=hash('bad')],['provider not verified',x=>x.io.verifyProviderDay=()=>false],['mailbox not verified',x=>x.io.verifyMailbox=()=>false],['restore not verified',x=>x.io.verifyRestore=()=>false],['expired approval',x=>x.s.approval.expiresAt=now],['early overlaps fallback',x=>x.r.deadline=at('08:46')],['no reviewer',x=>x.r.ownerApproved=false],['head drift',x=>x.r.expectedHead={version:41}],['unapproved fund',x=>x.r.receipts[0].code='F00003']
])test('fails closed: '+name,()=>{const x=f();mutate(x);const p=x.run();assert.equal(p.outcome,'HELD');assert.equal(p.financialWrites,0);assert.equal(p.triggerChanged,false)});
test('immutable binding validates disclosure refs, actual route for every slot, and work; never activates',()=>{
 const x=f();x.s.work.auditAt=at('21:30');const p=x.run(),refs={supplement:ref('supp'),releases:[ref('r1'),ref('r2')]};let routes=0;
 const io={...x.io,readRecord:(r,k)=>k==='rolling-nav-inbox-observation-734'?p.supplement:p.releases[refs.releases.findIndex(v=>v.sha===r.sha)],
  verifyRoute:(j,a,supp,when)=>{routes++;assert.equal(supp.sha,refs.supplement.sha);assert.equal(a.consumerSha,x.s.consumerSha);assert(when>=j.earliest&&when<j.deadline);return true},
  verifyWork:(a,w)=>a.revision===w.revision&&w.tasks.length===a.windows.length};
 const q=c._bindC15ExactInboxRefresh734_(x.s,x.r,p,refs,io);
 assert.equal(q.outcome,'BOUND_WORK_RECIPE_ONLY');assert.equal(q.activationAuthorized,false);assert.equal(q.work.tasks.length,5);assert.equal(routes,10);assert.equal(q.planRef.sha,x.s.active.planRef.sha);
 for(const alter of [z=>z.io.readRecord=()=>null,z=>z.io.verifyRoute=()=>false,z=>z.io.verifyWork=()=>false,z=>z.recipe.windows[0].earliest--]){
  const y={io:{...io},recipe:structuredClone(p)};alter(y);assert.equal(c._bindC15ExactInboxRefresh734_(x.s,x.r,y.recipe,refs,y.io).outcome,'HELD');
 }
});
test('existing EARLY_NAV logical route admits only two exact reviewed inbox receipts and original fallback identity',()=>{
 const x=f();x.s.work.auditAt=at('21:30');x.s.active.plan.notBefore=now-3600000;x.s.active.plan.rollingApproval=true;
 for(const j of x.s.active.plan.jobs){j.closed=[];j.navObservationThrough='2026-12-31';j.providerOpenDates=[x.r.runDay];}
 const p=x.run(),refs={supplement:ref('supp-actual'),releases:[ref('r1-actual'),ref('r2-actual')]};
 assert.equal(p.outcome,'RECIPE_ONLY');
 const source=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),owner=readFileSync(new URL('./confirmed-c-process734-c15-owner.gs.txt',import.meta.url),'utf8'),schedule=readFileSync(new URL('./confirmed-c-process734-c15.gs.txt',import.meta.url),'utf8');
 const extract=(src,n)=>{const a=src.indexOf('function '+n+'(');assert(a>=0);return src.slice(a,src.indexOf('\n}',a)+2)};
 const live=vm.createContext({_confirmedInputCanonical_:canonical,_readJointCashRecord734_:(_,__,r)=>p.releases[refs.releases.findIndex(v=>v.sha===r.sha)]});
 // Reconstruct the exact currently-installed declarations and verify against
 // the server-read SHA256 manifest before using them, not the new route.
 let oldRoute=extract(owner,'_confirmedC15Route734_');oldRoute=oldRoute.slice(0,oldRoute.indexOf('   const earlyNav=nav'))+oldRoute.slice(oldRoute.indexOf('   const expected=nav'));
 const begin=oldRoute.indexOf('  // An expired, archived supplement'),end=oldRoute.indexOf('  const jobs=_scheduledMarketJobs734_',begin);
 assert.ok(begin>0&&end>begin);
 oldRoute=oldRoute.slice(0,begin)+'  const supplement=_readReviewedEarlyNavInboxScope734_(env,cfg,active,hourly,today,approval.consumerSha,raw);\n'+oldRoute.slice(end);
 assert.equal(hash(oldRoute),'7b8b1f99266e3993dd702225b91cca796dc826a74d068c056c30dc95940572c2');
 const oldIndex=readFileSync(new URL('./confirmed-c15-index-installed-20261230.fixture.txt',import.meta.url),'utf8');
 assert.equal(hash(oldIndex),'c6b4f971e9f571c5ab6fcfcbe553a7331713fe13cb8b2ca62262035141668ee2');
 vm.runInContext(['_effectiveRollingNavJob734_','_scheduledMarketJobs734_','_reviewedEarlyNavInboxScope734_'].map(n=>extract(source,n)).join('\n')+'\n'+extract(owner,'_confirmedC15StoredSuccessor734_')+'\n'+oldRoute+'\n'+oldIndex,live);
 live._readReviewedEarlyNavInboxScope734_=(e,cfg,a,handler,today,cons)=>live._reviewedEarlyNavInboxScope734_(a,p.supplement,handler,today,e.now(),cons);
 const route=(j,a,_,when)=>live._confirmedC15Route734_({now:()=>when,hash,get:()=>JSON.stringify(refs.supplement)},{epoch:'test'},j,x.s.active,a);
 let routed;
 const io={...x.io,readRecord:(r,k)=>k==='rolling-nav-inbox-observation-734'?p.supplement:p.releases[refs.releases.findIndex(v=>v.sha===r.sha)],
  verifyRoute:(j,a,supp,when)=>{const rr=route(j,a,supp,when);if(j.route==='EARLY_NAV')routed=rr;return !!rr},
  verifyWork:(a,w)=>{const view=live._confirmedC15Index734_({lanes:['runPortfolioMorningKrxBackfill0845','runPendingTradeSnapshotRebuild']},{complete:true,uncertain:false,revision:w.revision,auditAt:w.auditAt,policySha:x.s.active.policyRef.sha,sourceSha:h(x.s.source),shardsSha:h(w.tasks),tasks:w.tasks},now,hash);return view.next[0]===x.r.earliest}};
 const q=c._bindC15ExactInboxRefresh734_(x.s,x.r,p,refs,io);
 assert.equal(q.outcome,'BOUND_WORK_RECIPE_ONLY');assert.equal(routed.mode,'REVIEWED_INBOX_ONLY');assert.deepEqual(Array.from(routed.navJobs,x=>x.code).sort(),['F00001','F00002']);assert.equal(q.work.tasks.find(j=>j.route==='C_MARKET_DATE').jobSha,x.s.approval.windows[0].jobSha);
});
function commitFixture(){
 const cfg={epoch:'e'},root='confirmed_install_e_',key=root+'control_ref',keys=['control_ref','c15_owner_approval_ref','c15_work_ref','rolling_nav_inbox_observation_ref','c15_expiry_hold_ref','c15_expiry_hold_approval_sha','c15_expiry_hold_at'];
 const before=Object.fromEntries(keys.map(k=>[root+k,ref(k+'-old')])),after=Object.fromEntries(keys.map(k=>[root+k,ref(k+'-new')]));
 before[root+'c15_expiry_hold_at']=after[root+'c15_expiry_hold_at']=at('21:45');after[root+'c15_expiry_hold_approval_sha']=after[root+'c15_owner_approval_ref'].sha;
 let pins=structuredClone(before),intent=null,head={version:40},source={sourceGeneration:16},inventory=[{handler:'runConfirmedC15Dispatcher734',uid:'d'},{handler:'ownerRefreshSingleWriterClock734',uid:'r'},{handler:'runConfirmedPortableBackup2230',uid:'b'}],calls=[],time=now;
 const g={scope:'C15_EXACT_SAME_PLAN_INBOX_COMMIT_734',ownerApproved:true,approvalReceipt:'issue734-comment-123',approvedAt:now-1000,expiresAt:at('08:45'),operationSha:hash(String(c._commitC15ExactInboxRefresh734_)),head,source,inventory,consumerSha:hash('consumer'),planRef:ref('plan'),policyRef:ref('policy'),activationRef:ref('activation'),before,after};
 const io={now:()=>time,hash,withOwnerLock:fn=>fn(),withInputLock:fn=>fn(),snapshot:()=>({head,source,inventory,consumerSha:g.consumerSha,planRef:g.planRef,policyRef:g.policyRef,activationRef:g.activationRef,pending:false,noInFlightWriter:true,noUnresolvedClaim:true,pins:structuredClone(pins)}),verifyCurrent:()=>true,verifyTarget:()=>true,verifyOriginalForRollback:()=>true,saveIntent:x=>{intent=x;calls.push('intent')},readIntent:()=>intent,setPin:(k,v)=>{calls.push([k,v]);pins[k]=v}};
 io.guard=io.snapshot;return {cfg,g,io,key,calls,get pins(){return pins},changeHead:()=>{head={version:41}},expire:()=>{time=at('08:46')},run:()=>c._commitC15ExactInboxRefresh734_(cfg,g,io)}
}
test('metadata transaction writes durable intent first, fences control, opens control last, leaves source and trigger untouched',()=>{const x=commitFixture(),q=x.run();assert.equal(q.outcome,'SAME_PLAN_METADATA_VERIFIED');assert.equal(x.calls[0],'intent');assert.deepEqual(x.calls[1],[x.key,null]);assert.deepEqual(x.calls.at(-1),[x.key,x.g.after[x.key]]);assert.equal(canonical(x.pins),canonical(x.g.after));assert.equal(q.financialWrites,0);assert.equal(q.triggerChanged,false)});
test('unapproved extra pin, changed source, expired grant, unsafe independently verified graph: no mutation',()=>{for(const change of [x=>x.g.after.other=1,x=>x.changeHead(),x=>x.expire(),x=>x.io.verifyTarget=()=>false]){const x=commitFixture();change(x);assert.equal(x.run().outcome,'HELD');assert.equal(x.calls.length,0)}});
test('partial target metadata failure with unchanged original authority restores old graph control last',()=>{const x=commitFixture(),set=x.io.setPin;let failed=false;x.io.setPin=(k,v)=>{if(k!==x.key&&!failed){failed=true;throw Error('network')}return set(k,v)};const q=x.run();assert.equal(q.reason,'OLD_GRAPH_RESTORED');assert.equal(canonical(x.pins),canonical(x.g.before));assert.deepEqual(x.calls.at(-1),[x.key,x.g.before[x.key]])});
test('lost final pointer acknowledgment recognized by exact readback with no re-execution',()=>{const x=commitFixture(),set=x.io.setPin;x.io.setPin=(k,v)=>{set(k,v);if(k===x.key&&v===x.g.after[x.key])throw Error('lost')};assert.equal(x.run().outcome,'SAME_PLAN_METADATA_READBACK');assert.equal(canonical(x.pins),canonical(x.g.after))});
test('head drift or expired old graph after fencing stays closed, never reopens stale authority',()=>{for(const change of [x=>x.changeHead(),x=>x.expire()]){const x=commitFixture(),set=x.io.setPin;x.io.setPin=(k,v)=>{set(k,v);if(k===x.key&&v===null)change(x)};const q=x.run();assert.equal(q.reason,'RECOVERY_REVIEW_REQUIRED');assert.equal(x.pins[x.key],null)}});
test('uses two full snapshots on successful commit; intermediate checks are lightweight pinned guards',()=>{const x=commitFixture(),snap=x.io.snapshot;let full=0,light=0;x.io.snapshot=()=>{full++;return snap()};x.io.guard=()=>{light++;return snap()};assert.equal(x.run().outcome,'SAME_PLAN_METADATA_VERIFIED');assert.equal(full,2);assert(light>0)});
test('after-open readback disagreement with unchanged source fences control again',()=>{const x=commitFixture();let n=0;x.io.verifyTarget=()=>++n<=2;assert.equal(x.run().reason,'RECOVERY_REVIEW_REQUIRED');assert.equal(x.pins[x.key],null)});
