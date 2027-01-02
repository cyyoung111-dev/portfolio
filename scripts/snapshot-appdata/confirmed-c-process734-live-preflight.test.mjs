import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x));
const ctx=vm.createContext({get ScriptApp(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');},get Drive(){throw Error('LIVE');}});
for(const f of ['confirmed-input-manifest','confirmed-regular-operations','confirmed-source-publication','confirmed-installed-owner-ports','confirmed-c-process734-live-preflight'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),ctx);
const realReadJoint=ctx._readJointCashRecord734_;
const plan=clone(vm.runInContext('CONFIRMED_REGULAR_SCHEDULES_',ctx)).concat({handler:'runConfirmedPortableBackup2230',hour:22,minute:30});
function fixture(){
 const now=Date.parse('2026-12-29T17:30:00+09:00'),id={epoch:'fixture_epoch_1234',projectId:'fixture_project_123456',cloudAppId:'fixture_cloud_123456',packageSha:hash('package')},root='confirmed_install_'+id.epoch+'_';
 const regular=plan.map((p,i)=>({handler:p.handler,uid:'uid'+i,eventType:'CLOCK',source:''})),clock={handler:'ownerRefreshSingleWriterClock734',uid:'clock',eventType:'CLOCK',source:''};
 const cfg={...id,release:id.packageSha,identity:id.cloudAppId,credentialSha:hash('new'),legacyCredentialSha:hash('old'),maxObjectBytes:5000000,triggers:Object.fromEntries(regular.map(t=>[t.handler,{uid:t.uid,eventType:t.eventType,source:t.source}]))};
 const r=k=>({sha:hash(k)}),props=new Map([['confirmed_install_config_v1',JSON.stringify(cfg)]]),set=(k,v)=>props.set(root+k,JSON.stringify(v)),files=new Map();let seq=0;
 const put=(kind,v)=>{const text=JSON.stringify({...id,kind,...v}),sha=hash(text),name='portfolio-owner-'+id.epoch+'-'+kind+'-'+sha+'.json',ref={id:'fixture_object_'+(++seq)+'_123456789',name,sha};files.set(ref.id,{name,text});return ref;};
 const fence=put('fence',{ownerReviewed:true,sourceFrozen:true,expiresAt:now+60000}),exclusion=put('exclusion',{ownerReviewed:true,legacyExcluded:true,activeLegacyWriters:0,expiresAt:now+60000});
 const schedule={ownerReviewed:true,approved:true,fenceReceiptSha:fence.sha,expiresAt:now+60000,plan,backupEnabled:true};
 const control={ownerReviewed:true,mode:'CONFIRMED',routeActive:true,writesOpen:true,expiresAt:now+60000,fenceReceiptSha:fence.sha,exclusionReceiptSha:exclusion.sha,fenceRef:fence,exclusionRef:exclusion,scheduleApprovalRef:put('schedule-approval',schedule)};
 const setControl=()=>set('control_ref',put('control',control));setControl();set('renew_uid_734',{...id,uid:'clock'});set('market_source_plan_ref',r('plan'));set('rolling_domestic_activation_'+r('plan').sha,r('active'));
 set('rolling_domestic_staged_plan_ref',r('nextPlan'));set('rolling_domestic_activation_ref',r('nextApproval'));
 let inv=[...regular,clock],state={source:{sourceGeneration:15,manifestSha:hash('source')},head:{input:{sha:hash('input')}},pending:false},changed=false,t=now;
 const env={now:()=>t,hash,projectId:()=>cfg.projectId,get:k=>props.get(k)??null,readAppData:ref=>files.get(ref.id),withUserLock:fn=>fn(),set(){throw Error('WRITE');},remove(){throw Error('WRITE');},create(){throw Error('WRITE');},createAppData(){throw Error('WRITE');}};
 const a={inspect:()=>clone(state)},ports=ctx._makeConfirmedInstalledOwnerPorts_(env);
 const cons=hash('consumer'),expires=Date.parse('2027-01-05T00:00:00+09:00');
 ctx._readActiveRollingDomesticPlan734_=()=>({outcome:'ACTIVE_PLAN_VERIFIED',eligible:true,expiresAt:expires,activationRef:r('active'),
  plan:{jobs:[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:'2026-12-29',targetDate:'2026-12-29',runDayStatus:'OPEN'},
   {kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',navRetryOnHourly:true}]}});
 ctx._readJointCashRecord734_=(_e,_c,ref,kind)=>kind==='market-source-result'?realReadJoint(_e,_c,ref,kind):kind==='market-source-plan'?{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:expires}:
  {consumerSha:cons,expiresAt:expires,ownerApproved:true,nextPlanRef:r('nextPlan'),expectedActivePlanRef:r('plan')};
 ctx._jointRollingQueue734_=()=>({windows:[{body:{draft:{periodStart:'2026-12-29',periodEnd:'2026-12-31'},expiresAt:expires}}]});
 let calls=0;return {run:()=>ctx._inspectC734TransitionReadOnly_(env,cfg,a,ports,()=>{calls++;if(changed&&calls===2)set('control_ref',r('different'));return clone(inv);},()=>cons),
  setChanged:()=>changed=true,setPending:()=>state.pending=true,drop:()=>inv.pop(),cfg,props,expires,ports,control,schedule,files,put,setControl,root};
}
test('production-oriented preflight verifies original 8 regular plus renewal and exact active consumer; read-only report never authorizes transition',()=>{
 const q=fixture(),r=q.run();assert.equal(r.stable,true);assert.equal(r.regularSchedules,8);assert.equal(r.renewalRegistryVerified,true);
 assert.equal(r.control.expiresAt,Date.parse('2026-12-29T17:31:00+09:00'));assert.equal(r.active.approvalConsumerMatches,true);assert.equal(r.active.futureCloseCount,1);assert.equal(r.active.hourlyExplicitJobCount,1);
 assert.equal(r.staged.recordsMatch,true);assert.equal(r.staged.approvalConsumerMatches,true);assert.equal(r.policy.providerVerified,false);
 assert.equal(r.transitionAuthorized,false);assert.equal(r.operatingWrite,false);assert.equal(r.pending,false);
 assert.equal(r.targetEvidence.date,'2026-12-28');assert.equal(r.targetEvidence.nav.length,2);assert.equal(r.targetEvidence.nav[0].receiptPresent,false);assert.equal(r.targetEvidence.rawReplayVerified,false);assert.equal(r.inventory.length,9);assert.equal(Object.hasOwn(r.inventory[0],'uid'),false);
});
test('preflight reports pending, missing control clock or drift without any operational write',()=>{
 const q=fixture();q.setPending();assert.equal(q.run().pending,true);
 const r=fixture();r.drop();assert.equal(r.run().renewalRegistryVerified,false);
 const s=fixture();s.setChanged();assert.equal(s.run().stable,false);
});

test('actual installed owner adapter reproduces STAGED-only failure; confirmed diagnostic validates immutable approval without mutating original',()=>{
 const q=fixture(),before=JSON.stringify([...q.props]),count=q.files.size;
 assert.throws(()=>q.ports.ownerIo.withVerifiedReadFence(()=>q.ports.ownerIo.readScheduleApproval()),/CONFIRMED_PORT_SCHEDULE_APPROVAL/);
 assert.equal(q.run().stable,true);assert.equal(JSON.stringify([...q.props]),before);assert.equal(q.files.size,count);
});
test('confirmed diagnostic rejects expired, tampered, wrong-fence, staged controls and wrong inventory',()=>{
 for(const mode of ['expired','tampered','wrong-fence','staged','unapproved']){
  const q=fixture();
  if(mode==='tampered')q.files.get(q.control.scheduleApprovalRef.id).text+=' ';
  else if(mode==='staged'){Object.assign(q.control,{mode:'STAGED',writesOpen:false,routeActive:false});q.setControl();}
  else{const a={...q.schedule};if(mode==='expired')a.expiresAt=0;if(mode==='wrong-fence')a.fenceReceiptSha=hash('bad');if(mode==='unapproved')a.approved=false;q.control.scheduleApprovalRef=q.put('schedule-approval',a);q.setControl();}
  assert.throws(()=>q.run(),/C734_PREFLIGHT_(DIGEST|CONFIRMED_SCHEDULE)/);
 }
});

test('12/28 exact receipt metadata flags stale/mismatched provenance and never proves replay or publication',()=>{
 const q=fixture(),date='2026-12-28',spec={kind:'NAV',code:'F00002',from:date,to:date};
 const jobSha=hash(ctx._confirmedInputCanonical_(spec)),ref=q.put('market-source-result',{job:spec,jobSha,source:{sourceGeneration:14,manifestSha:hash('old')},planSha:hash('oldPlan'),outcome:'SOURCE_ONLY'});
 q.props.set(q.root+'market_source_'+jobSha,JSON.stringify(ref));const report=q.run(),row=report.targetEvidence.nav.find(x=>x.code==='F00002');
 assert.equal(row.exactJob,true);assert.equal(row.sourceMatches,false);assert.equal(row.activePlanMatches,false);assert.equal(row.outcome,'SOURCE_ONLY');
 assert.equal(report.targetEvidence.rawReplayVerified,false);assert.equal(report.publicationAuthorized,false);
 q.files.get(ref.id).text+=' ';assert.equal(q.run().targetEvidence.nav[1].error,'JOINT_CASH_EVIDENCE_DIGEST');
});

test('live projection rejects two clocks under real inventory and binds the rollback set to the active head',()=>{
 const q=fixture(),a=q.run().projection;
 assert.equal(a.retained.length,2);assert.equal(a.restoreWithNewUids.length,6);
 assert.deepEqual(clone(a.retained.map(x=>x.handler)),['runPendingTradeSnapshotRebuild','runConfirmedPortableBackup2230']);
 assert.equal(a.deletionAllowed,false);
 for(const reason of ['TARGET_INVENTORY_REJECTED','CLOSE_REQUIRES_ORIGINAL_HANDLER','SUCCESSOR_UNVERIFIED'])
  assert.ok(a.blocks.includes(reason));
 assert.ok(!a.blocks.includes('BASELINE_UNSAFE'));
 assert.equal(q.run().projection.baselineSha,a.baselineSha);
 q.setPending();assert.ok(q.run().projection.blocks.includes('BASELINE_UNSAFE'));
 const other=fixture();other.setChanged();assert.ok(other.run().projection.blocks.includes('BASELINE_UNSAFE'));
 const changed=fixture();changed.props.set(changed.root+'rolling_domestic_activation_'+hash('plan'),JSON.stringify({sha:hash('replacement')}));
 assert.notEqual(changed.run().projection.baselineSha,a.baselineSha);
});
