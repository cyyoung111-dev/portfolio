import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const ctx=vm.createContext({get ScriptApp(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');},get Drive(){throw Error('LIVE');}});
for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-installed-owner-ports','confirmed-c-process734-live-preflight'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),ctx);
const plan=clone(vm.runInContext('CONFIRMED_REGULAR_SCHEDULES_',ctx)).concat({handler:'runConfirmedPortableBackup2230',hour:22,minute:30});
function fixture(){
 const now=Date.parse('2026-12-29T17:30:00+09:00'),id={epoch:'fixture',projectId:'fixtureProject',cloudAppId:'fixtureCloud'},root='confirmed_install_'+id.epoch+'_';
 const regular=plan.map((p,i)=>({handler:p.handler,uid:'uid'+i,eventType:'CLOCK',source:''})),clock={handler:'ownerRefreshSingleWriterClock734',uid:'clock',eventType:'CLOCK',source:''};
 const cfg={...id,triggers:Object.fromEntries(regular.map(t=>[t.handler,{uid:t.uid,eventType:t.eventType,source:t.source}]))};
 const r=k=>({sha:hash(k)}),props=new Map(),set=(k,v)=>props.set(root+k,JSON.stringify(v));
 set('control_ref',r('control'));set('renew_uid_734',{...id,uid:'clock'});set('market_source_plan_ref',r('plan'));set('rolling_domestic_activation_'+r('plan').sha,r('active'));
 set('rolling_domestic_staged_plan_ref',r('nextPlan'));set('rolling_domestic_activation_ref',r('nextApproval'));
 let inv=[...regular,clock],state={source:{sourceGeneration:15,manifestSha:hash('source')},head:{input:{sha:hash('input')}},pending:false},changed=false,t=now;
 const env={now:()=>t,hash,get:k=>props.get(k)??null,set(){throw Error('WRITE');},create(){throw Error('WRITE');}};
 const a={inspect:()=>clone(state)},ports={ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true,expiresAt:now+60000}),readScheduleApproval:()=>({plan})}};
 const cons=hash('consumer'),expires=Date.parse('2027-01-05T00:00:00+09:00');
 ctx._readActiveRollingDomesticPlan734_=()=>({outcome:'ACTIVE_PLAN_VERIFIED',eligible:true,expiresAt:expires,activationRef:r('active'),
  plan:{jobs:[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:'2026-12-29',targetDate:'2026-12-29',runDayStatus:'OPEN'},
   {kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',navRetryOnHourly:true}]}});
 ctx._readJointCashRecord734_=(_e,_c,ref,kind)=>kind==='market-source-plan'?{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:expires}:
  {consumerSha:cons,expiresAt:expires,ownerApproved:true,nextPlanRef:r('nextPlan'),expectedActivePlanRef:r('plan')};
 ctx._jointRollingQueue734_=()=>({windows:[{body:{draft:{periodStart:'2026-12-29',periodEnd:'2026-12-31'},expiresAt:expires}}]});
 let calls=0;return {run:()=>ctx._inspectC734TransitionReadOnly_(env,cfg,a,ports,()=>{calls++;if(changed&&calls===2)set('control_ref',r('different'));return clone(inv);},()=>cons),
  setChanged:()=>changed=true,setPending:()=>state.pending=true,drop:()=>inv.pop(),cfg,props,expires};
}
test('production-oriented preflight verifies original 8 regular plus renewal and exact active consumer; read-only report never authorizes transition',()=>{
 const q=fixture(),r=q.run();assert.equal(r.stable,true);assert.equal(r.regularSchedules,8);assert.equal(r.renewalRegistryVerified,true);
 assert.equal(r.active.approvalConsumerMatches,true);assert.equal(r.active.futureCloseCount,1);assert.equal(r.active.hourlyExplicitJobCount,1);
 assert.equal(r.staged.recordsMatch,true);assert.equal(r.staged.approvalConsumerMatches,true);assert.equal(r.policy.providerVerified,false);
 assert.equal(r.transitionAuthorized,false);assert.equal(r.operatingWrite,false);assert.equal(r.pending,false);
 assert.equal(r.inventory.length,9);assert.equal(Object.hasOwn(r.inventory[0],'uid'),false);
});
test('preflight reports pending, missing control clock or drift without any operational write',()=>{
 const q=fixture();q.setPending();assert.equal(q.run().pending,true);
 const r=fixture();r.drop();assert.equal(r.run().renewalRegistryVerified,false);
 const s=fixture();s.setChanged();assert.equal(s.run().stable,false);
});
