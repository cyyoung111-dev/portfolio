import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';import {test} from 'node:test';import vm from 'node:vm';
const h=s=>createHash('sha256').update(s).digest('hex'),clone=x=>JSON.parse(JSON.stringify(x)),date='2026-12-29',today='2026-12-30',at=hm=>Date.parse(today+'T'+hm+':00+09:00');
const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
function fixture(){
 const g=vm.createContext({});for(const n of ['confirmed-input-manifest','confirmed-c-process734-c15-owner','confirmed-c15-recovery-window734'])vm.runInContext(read(n),g);
 const c=g._confirmedInputCanonical_,hash=x=>h(c(x)),active={eligible:true,planRef:{sha:h('plan')},activationRef:{sha:h('activation')},expiresAt:at('23:59'),plan:{notBefore:at('00:00')}},env={hash:h,now:()=>at('22:00')};
 const windows=['C_JOINT_DATE','C_EVALUATE_DATE'].map(route=>({date,runDay:today,lane:'runPendingTradeSnapshotRebuild',route,operation:route,authorized:true,fullRole:false,state:'WAITING',earliest:at('17:00'),deadline:at('21:45'),expiresAt:at('21:45'),costMs:30000,planSha:active.planRef.sha,jobSha:h(route),obligationSha:h(route+'obl'),slotSha:h(route+'slot')}));
 const tasks=windows.map(x=>({...x,windowSha:hash(x)})),work={ref:{sha:h('work')},tasks},approval={ownerApproved:true,ref:{sha:h('approval')},workRef:work.ref,active:active.planRef,activation:active.activationRef,expiresAt:at('23:59'),windows},clock={workSha:work.ref.sha,positions:[],retired:[]};
 const request={scope:'EXACT_PROSPECTIVE_RECOVERY_PROPOSAL_734',date,runDay:today,approvalSha:approval.ref.sha,workSha:work.ref.sha,headSha:h('head'),sourceSha:h('source'),priorReadbackSha:h('prior'),verifiedInputEvidenceSha:h('inputs'),pending:false,clean:true,journalState:'NOT_STARTED',earliest:at('22:05'),deadline:at('23:50'),missed:tasks.map(t=>t.windowSha)};
 return {g,approval,active,work,clock,request,run:()=>g._c15ProposeExactRecoveryWindows734_(env,{},active,approval,work,clock,request)};
}
test('fresh prospective exact successor graph validates using real owner router and rollover, old windows untouched',()=>{
 const f=fixture(),before=clone(f.work.tasks),r=f.run();
 assert.equal(r.outcome,'REVIEW_ONLY');assert.equal(r.requiresFreshOwnerApproval,true);assert.equal(r.publicationAuthorized,false);assert.equal(r.triggerMutationAuthorized,false);
 assert.deepEqual(clone(r.tasks.slice(0,2)),before);assert.deepEqual(clone(f.work.tasks),before);assert.equal(r.tasks.length,4);
 for(let i=0;i<2;i++){assert.equal(r.tasks[i+2].supersedesWindowSha,r.tasks[i].windowSha);assert.equal(r.tasks[i+2].date,date);assert.equal(r.tasks[i+2].obligationSha,r.tasks[i].obligationSha);}
});
test('no expired old authorization reuse, dropped obligation, unsupported FX, duplicate or uncertain journal',()=>{
 for(const mode of ['pending','dirty','journal','expiry','past-start','wrong-source','wrong-work','wrong-date','bad-clock','already-complete','unknown-oblig','unsupported-fx','duplicate']){
  const f=fixture();if(mode==='pending')f.request.pending=true;if(mode==='dirty')f.request.clean=false;if(mode==='journal')f.request.journalState='STARTED';
  if(mode==='expiry')f.request.deadline=at('23:59')+1;if(mode==='past-start')f.request.earliest=at('21:59');
  if(mode==='wrong-source')f.request.sourceSha='bad';if(mode==='wrong-work')f.request.workSha=h('different');if(mode==='wrong-date')f.request.date=today;
  if(mode==='bad-clock')f.clock.workSha=h('different');if(mode==='already-complete')f.clock.positions=[0];if(mode==='unknown-oblig')f.request.missed=[h('unknown')];
  if(mode==='unsupported-fx'){f.work.tasks[0].route='C_FX_DATE';}
  if(mode==='duplicate')f.request.missed=[f.request.missed[0],f.request.missed[0]];
  assert.throws(f.run,undefined,mode);
 }
});
