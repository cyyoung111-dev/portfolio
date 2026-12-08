import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {prepareSnapshotRecoveryPreventionReview, snapshotMarketCarryNeedsEvidence as defer,
  planSnapshotRecoveryFixtures as plan, runSnapshotRecoveryFixtureBatch as execute} from './prepare-snapshot-recovery-prevention-review.mjs';
const {candidate,manifest}=prepareSnapshotRecoveryPreventionReview();
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const row=(date,code,src,p=100)=>[date,code,'fixture',1,80,80,p,p,p-80,(p-80)*1.25,src,''];
const baseDate='2026-02-02';
const plus=i=>new Date(Date.parse(baseDate)+i*86400000).toISOString().slice(0,10);
const pre=(i,kind='amount')=>{
  const date=plus(i),code=kind==='amount'?'111111':'102970';
  const before=row(date,code,kind==='amount'?'KRX':'KRX_CARRY@2026-01-28');
  const after=before.slice();
  if(kind==='amount'){after[3]=2;after[5]=160;after[7]=200;after[8]=40;}
  else{after[6]=110;after[7]=110;after[8]=30;after[9]=37.5;after[10]='ISSUER_PUBLISHED_CLOSE';}
  return {row:i+2,date,code,type:kind,calendarState:'OPEN',before,after,formulas:false,
    proof:{date,code,source:after[10],marketClose:after[6],verified:true}};
};
const small=()=>({fixture:true,snapshotChanges:[pre(1,'official-reprice')],priceAdds:[{
  date:plus(1),code:'102970',close:110,source:'ISSUER_PUBLISHED_CLOSE',row:2,blank:true,formulas:false}]});
function full() {
  const q={fixture:true,snapshotChanges:Array.from({length:283},(_,i)=>pre(i)),priceAdds:[]};
  for(let i=283;i<301;i++){
    const spec=pre(i,'official-reprice'); q.snapshotChanges.push(spec);
    if(i<300)q.priceAdds.push({date:spec.date,code:spec.code,close:110,source:'ISSUER_PUBLISHED_CLOSE',
      row:i+2,blank:true,formulas:false});
  }
  return q;
}
const fx=(p,opts={})=>{
  const clone=structuredClone;
  const m=p.manifest;
  const before={snapshots:m.snapshots.map(x=>x.before),prices:m.prices.map(()=>null)};
  const post={snapshots:m.snapshots.map(x=>x.after),prices:m.prices.map(x=>[x.date,x.code,x.close,x.source])};
  let cells=clone(before), checkpoint=null, backup, writes=0, backups=0, checks=0, tick=0;
  const a={fixture:true,
    fence:async()=>({allowed:!opts.denied,token: opts.rotate && writes?'new':'lease'}),
    readImage:async()=>{checks++;return clone(cells);},
    readCheckpoint:async()=>clone(checkpoint),
    backup:async(key,v)=>{backups++;backup=clone(v);if(opts.backupSlow)tick=800;return {id:'copy',immutable:!opts.badBackup,digest:hash(v)};},
    readBackup:async()=>opts.loseBackup&&writes?null:clone(backup),
    prepareOnce:async r=>{if(checkpoint)return false;checkpoint=clone(r);if(opts.timeoutBeforeWrite)tick=800;return true;},
    submitAtomic:async()=>{writes++;if(opts.noCommit)throw Error('connection lost');
      cells=clone(post);if(opts.mixed)cells.snapshots[0]=clone(before.snapshots[0]);
      if(opts.commitThenThrow)throw Error('lost response');},
    saveCheckpoint:async r=>{if(!opts.dropAck)checkpoint=clone(r);}
  };
  return {before,post,a,cells:()=>clone(cells),stats:()=>[writes,backups,checks],
    run:()=>execute({plan:p,adapter:a,now:()=>tick,deadline:900,recoveryBudgetMs:500})};
}
let count=0;
const t=async(name,fn)=>{try{await fn();count++;}catch(e){throw new Error(name,{cause:e});}};
const guardCtx=(label,calendarState,status='VALID')=>{
  const proof={status,expectedRows:[row(baseDate,'102970',label)],storedRows:[row(baseDate,'102970',label)],
    expectedRowCount:1,storedRowCount:1,sourceDataErrors:[],duplicateKeys:[]};
  let writes=0,reads=0;
  const c=vm.createContext({});
  new vm.Script(candidate).runInContext(c);
  Object.assign(c,{_issue507GateInside_:true,
    _buildSnapshotRangeReadContext:()=>({ss:{}}), _snapshotBudgetReviewTarget_:()=> 't',
    _snapshotBudgetReviewImage_:()=> 'i', diagnoseSnapshotIntegrity:()=>{reads++;return proof;},
    _snapshotRowsSignature:rows=>JSON.stringify(rows),_snapshotRewritePlan:()=>({needsRewrite:status!=='VALID'}),
    _rebuildDailySnapshotsLocked:()=>{writes++;return {reviewRetry:true};},_krxCalendarStatus_:()=>calendarState});
  return {c, proof, writes:()=>writes,reads:()=>reads};
};
await t('pinned parent and no live activation',()=>{assert.equal(manifest.reviewOnly,true);
 assert.equal(manifest.activationAuthorized,false);assert.equal(manifest.manualBatchLiveAuthorized,false);
 assert.match(candidate,/!== '!ISOLATED_MATCHED_PREFIX_FIXTURE!'/);});
await t('KRX stale carry on known trading day',()=>assert.equal(defer(baseDate,'KRX_CARRY@2026-01-28','OPEN'),true));
await t('holiday carry does not become a false failure',()=>assert.equal(defer('2026-02-01','KRX_CARRY@2026-01-30','CLOSED'),false));
await t('calendar unknown stays pending',()=>assert.equal(defer(baseDate,'KRX_CARRY@2026-01-28','UNKNOWN'),true));
await t('malformed or forward carry stays pending',()=>{for(const s of ['KRX_CARRY','KRX_CARRY@2026-02-03','KRX_CARRY@2026-01-35'])
  assert.equal(defer(baseDate,s,'CLOSED'),true);});
await t('fund NAV, US and valid same-day issuer close unchanged',()=>{for(const s of ['FUND_NAV_CARRY@2026-01-28','YAHOO_REGULAR_CLOSE_CARRY@2026-01-28','ISSUER_PUBLISHED_CLOSE'])
  assert.equal(defer(baseDate,s,'OPEN'),false);});
await t('actual scheduled assessor stops stale carry even when old proof says VALID',()=>{
  const g=guardCtx('KRX_CARRY@2026-01-28','OPEN');
  const r=g.c._assessTradeSnapshotWorkerDate_({},baseDate,null,Date.now()+300000);
  assert.equal(r.state,'DEFERRED'); assert.equal(r.reason,'MARKET_CLOSE_UNVERIFIED'); assert.equal(g.writes(),0);
});
await t('actual scheduled assessor skips a proved match without writer',()=>{
  const g=guardCtx('KRX','OPEN');
  const out=g.c._assessTradeSnapshotWorkerDate_({},baseDate,null,Date.now()+300000);
  assert.equal(out.state,'VALID');assert.equal(g.writes(),0);
});
await t('actual scheduled assessor respects budget before writer',()=>{
  const g=guardCtx('KRX','OPEN','MISMATCH');
  const out=g.c._assessTradeSnapshotWorkerDate_({},baseDate,null,Date.now()+1000);
  assert.equal(out.state,'RETRY_LATER');assert.equal(g.writes(),0);
});
await t('301 + 17 in one bound fixture batch',async()=>{
  const p=plan(full()); assert.equal(p.manifest.snapshots.length,301);assert.equal(p.manifest.prices.length,17);
  const f=fx(p); const r=await f.run(); assert.equal(r.state,'VERIFIED'); assert.equal(f.stats()[0],1);
  assert.deepEqual(f.cells(),f.post);assert.equal((await f.run()).state,'ALREADY_VERIFIED');assert.equal(f.stats()[0],1);
});
await t('supports explicit protected no-op',async()=>{
  const s=pre(0);s.after=s.before.slice();
  const p=plan({fixture:true,snapshotChanges:[s],priceAdds:[]});const f=fx(p);
  assert.equal((await f.run()).state,'NO_CHANGE');assert.deepEqual(f.stats().slice(0,2),[0,0]);
});
await t('missing close does not become a no-op',async()=>{
  const s=pre(0);s.before[10]='KRX_CARRY@2026-01-28';s.after=s.before.slice();
  const p=plan({fixture:true,snapshotChanges:[s],priceAdds:[]});assert.equal(p.manifest.deferred.length,1);
  const f=fx(p);assert.equal((await f.run()).state,'DEFERRED_NO_WRITE');
});
await t('price cannot be added if independently proved exact close is missing',()=>{
  const s=small();s.snapshotChanges[0].proof.verified=false;assert.throws(()=>plan(s),/not paired/);
});
await t('protected trade basis cannot change in price correction',()=>{
  const s=small();s.snapshotChanges[0].after[5]+=5;assert.throws(()=>plan(s),/protected/);
});
await t('duplicate or formula rows stop before plan',()=>{
  const s=small();s.snapshotChanges.push(s.snapshotChanges[0]);assert.throws(()=>plan(s),/identity/);
  const z=small();z.snapshotChanges[0].formulas=true;assert.throws(()=>plan(z),/raw preimage/);
});
await t('unknown batch date prevents price add',()=>{
  const s=small();s.snapshotChanges[0].calendarState='UNKNOWN';assert.throws(()=>plan(s),/not paired/);
});
await t('requires corroborated backup',async()=>{
  const f=fx(plan(small()),{badBackup:true});assert.equal((await f.run()).state,'BACKUP_UNVERIFIED');assert.equal(f.stats()[0],0);
});
await t('time consumed in backup does not turn into a write',async()=>{
 const f=fx(plan(small()),{backupSlow:true});assert.equal((await f.run()).state,'RETRY_AFTER_BACKUP');assert.equal(f.stats()[0],0);
});
await t('lost commit response verified without repeating',async()=>{
 const f=fx(plan(small()),{commitThenThrow:true});assert.equal((await f.run()).state,'VERIFIED');
 assert.equal((await f.run()).state,'ALREADY_VERIFIED');assert.equal(f.stats()[0],1);
});
await t('mixed or unchanged after uncertainty holds checkpoint',async()=>{
 let f=fx(plan(small()),{mixed:true});assert.equal((await f.run()).state,'HOLD_AFTER_SUBMIT');assert.equal((await f.run()).state,'HOLD_MIXED');
 f=fx(plan(small()),{noCommit:true});assert.equal((await f.run()).state,'HOLD_AFTER_SUBMIT');assert.equal((await f.run()).state,'HOLD_PREIMAGE');assert.equal(f.stats()[0],1);
});
await t('lost completion acknowledgement resolved by readback',async()=>{
 const options={dropAck:true},f=fx(plan(small()),options);assert.equal((await f.run()).state,'HOLD_UNACKED');
 options.dropAck=false;assert.equal((await f.run()).state,'VERIFIED_AFTER_RESUME');assert.equal(f.stats()[0],1);
});
await t('corrupt backing copy stops resume',async()=>{
 const f=fx(plan(small()),{dropAck:true,loseBackup:true});assert.equal((await f.run()).state,'HOLD_UNACKED');
 assert.equal((await f.run()).state,'HOLD_BACKUP_UNVERIFIED');assert.equal(f.stats()[0],1);
});
await t('maintenance boundary changed',async()=>{
 const f=fx(plan(small()),{rotate:true});assert.equal((await f.run()).state,'HOLD_AFTER_SUBMIT');
 assert.equal((await f.run()).state,'CHECKPOINT_CONFLICT');
});
await t('real adapters rejected',async()=>{
 const p=plan(small());await assert.rejects(()=>execute({plan:p,adapter:{fixture:false},now:()=>0,deadline:1000,recoveryBudgetMs:1}),/fixture-only/);
});
if(process.argv[2]){
 await t('exact private plan, printed only aggregate',async()=>{
  const p=plan(JSON.parse(readFileSync(process.argv[2],'utf8'))),f=fx(p);
  assert.equal(p.manifest.snapshots.length,301);assert.equal(p.manifest.prices.length,17);
  assert.equal(new Set(p.manifest.snapshots.map(x=>x.date)).size,82);
  assert.equal((await f.run()).state,'VERIFIED');assert.deepEqual(f.cells(),f.post);
  assert.equal(f.stats()[0],1);
 });
}
console.log(`Snapshot recovery/prevention review: ${count} passed; operational writes=0`);
