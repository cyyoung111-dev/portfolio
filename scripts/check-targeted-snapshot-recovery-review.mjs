import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIsolatedRecoveryFixture,isolatedScope,reviewIntentFingerprint,runIsolatedSnapshotRecovery,snapshotFingerprint}
  from './review-targeted-snapshot-recovery.mjs';

const digest=s=>createHash('sha256').update(s).digest('hex');
const fixture=(patch={})=>{
 let row=200;
 const base=[],targets=[];
 const math=(d,code,q,unit,price)=>{
   const cost=q*unit,value=Math.round(q*price),pnl=value-cost;
   return [d,code,'SYNTHETIC ONLY',q,unit,cost,price,value,pnl,Number((pnl/cost*100).toFixed(2)),'KRX',''];
 };
 for(const [date,n] of Object.entries(isolatedScope))for(let i=0;i<39;i++){
   const code=String(i+1).padStart(6,'0');row+=2;
   const values=math(date,code,4,10,120+i);
   base.push({row,date,code,values,formulaColumns:i===38?[11]:[]});
   if(i<n)targets.push({row,date,code,before:[...values],after:math(date,code,5,11,120+i)});
 }
 const after=base.map(r=>({...r,values:targets.find(t=>t.row===r.row)?.after??r.values}));
 const m={mode:'ISOLATED_FIXTURE_ONLY',operationId:'fixture-individual-recovery-23',sheetId:991,
   ledgerDigest:digest('ledger'),priceDigest:digest('price'),beforeDigest:snapshotFingerprint(base),afterDigest:snapshotFingerprint(after),targets};
 const w=createIsolatedRecoveryFixture({rows:base,quiescent:true,sheetId:m.sheetId,
   ledgerDigest:m.ledgerDigest,priceDigest:m.priceDigest,writes:0,restores:0,...patch});
 return {w,m,before:base,after,approved:reviewIntentFingerprint(m)};
};
let checks=0;
const test=(label,f)=>{try{f();checks++;}catch(e){e.message=label+': '+e.message;throw e;}};
const run=(f,fault='')=>{const r=runIsolatedSnapshotRecovery(f.w,f.m,f.approved,fault);
 assert.equal(r.liveWrites,0);assert.equal(r.deploymentAuthorized,false);return r;};
const old=f=>assert.equal(snapshotFingerprint(f.w.rows),f.m.beforeDigest);
test('reject non fixture transport',()=>assert.throws(()=>runIsolatedSnapshotRecovery({live:true},{},''),/LIVE_ADAPTER_NOT_SUPPORTED/));
test('23 rows 138 cells and 172 untouched with protected columns',()=>{
 const f=fixture();assert.equal(run(f).status,'VERIFIED');
 assert.equal(f.w.writes,1);assert.equal(f.w.journal.state,'COMMITTED');
 assert.equal(snapshotFingerprint(f.w.backup),f.m.beforeDigest);
 assert.equal(snapshotFingerprint(f.w.rows),f.m.afterDigest);
 let cells=0,rows=0;
 f.w.rows.forEach((r,i)=>{
   const old=f.before[i], changed=r.values.flatMap((v,j)=>Object.is(v,old.values[j])?[]:[j]);
   if(changed.length){rows++;cells+=changed.length;assert.deepEqual(changed,[3,4,5,7,8,9]);}
   assert.deepEqual(r.formulaColumns,old.formulaColumns);
 });
 assert.equal(rows,23);assert.equal(cells,138);assert.equal(f.w.lock,false);
});
test('already committed is read only on same intent',()=>{
 const f=fixture();assert.equal(run(f).status,'VERIFIED');assert.equal(run(f).status,'ALREADY_VERIFIED');assert.equal(f.w.writes,1);
});
test('cannot repeat when journal ambiguous',()=>{
 const f=fixture();assert.equal(run(f,'postread-unavailable').status,'BLOCKED');
 assert.equal(run(f).reason,'UNRESOLVED_PREVIOUS_OPERATION');assert.equal(f.w.writes,1);
});
test('different approval digest',()=>{const f=fixture();f.approved=digest('another intent');assert.equal(run(f).reason,'APPROVED_INTENT_MISMATCH');old(f);});
for(const [label,patch] of [['writer busy',{lock:true}],['editor barrier not held',{quiescent:false}]]){
 test(label,()=>{const f=fixture(patch);assert.equal(run(f).reason,'WRITER_OR_EDITOR_ACTIVE');assert.equal(f.w.writes,0);old(f);});
}
for(const patch of [{ledgerDigest:'not this ledger'},{priceDigest:'not these prices'},{sheetId:3}]){
 test('reject stale source '+Object.keys(patch)[0],()=>{const f=fixture(patch);assert.equal(run(f).reason,'STALE_ORIGINAL_SOURCE');assert.equal(f.w.writes,0);old(f);});
}
test('unapproved extra or missing row cannot be smuggled in',()=>{
 const f=fixture();f.m.targets.pop();assert.equal(run(f).reason,'BAD_INTENT');old(f);
});
test('duplicate manifest target',()=>{
 const f=fixture();f.m.targets[1]=structuredClone(f.m.targets[0]);assert.equal(run(f).reason,'INVALID_TARGET');old(f);
});
test('protected format or source change cannot be smuggled in',()=>{
 for(const i of [0,1,2,6,10,11]){
  const f=fixture();f.m.targets[0].after[i]='tampered';assert.equal(run(f).reason,'INVALID_TARGET');old(f);
 }
});
test('failed per-row formula check',()=>{
 const f=fixture();f.w.rows[0].formulaColumns=[3];f.m.beforeDigest=snapshotFingerprint(f.w.rows);
 f.approved=reviewIntentFingerprint(f.m);
 assert.equal(run(f).reason,'PREIMAGE');assert.equal(f.w.writes,0);
});
test('missing unrelated covered row halts the batch',()=>{const f=fixture();f.w.rows.pop();assert.equal(run(f).reason,'SCOPE_SIZE');});
test('missing target preimage or changed date halts the batch',()=>{
 const f=fixture();f.w.rows[0].values[3]++;assert.equal(run(f).reason,'STALE_SNAPSHOT');assert.equal(f.w.writes,0);
});
test('backup rejected before writes',()=>{const f=fixture();assert.equal(run(f,'backup-write').reason,'BACKUP_WRITE');old(f);});
test('backup readback checksum blocks writes',()=>{const f=fixture();assert.equal(run(f,'backup-mismatch').reason,'BACKUP_VERIFY');old(f);});
test('source revision changes during backup block numeric updates',()=>{
 const f=fixture();assert.equal(run(f,'before-ledger-race').reason,'SOURCE_OR_SCOPE_CHANGED_BEFORE_WRITE');assert.equal(f.w.writes,0);old(f);
});
test('concurrent unrelated edit after backup is preserved',()=>{
 const f=fixture();assert.equal(run(f,'before-race').reason,'SOURCE_OR_SCOPE_CHANGED_BEFORE_WRITE');
 assert.equal(f.w.writes,0);assert.ok(f.w.rows[0].values[2].endsWith(' outside editor'));
});
test('intent journal must persist before write',()=>{const f=fixture();assert.equal(run(f,'journal-start').reason,'WRITE_JOURNAL_PERSIST');old(f);});
test('partial failed write is compensated and backup readback stays exact',()=>{
 const f=fixture();assert.equal(run(f,'partial-write').status,'ROLLED_BACK');old(f);assert.equal(f.w.restores,1);
 assert.equal(snapshotFingerprint(f.w.backup),f.m.beforeDigest);assert.equal(f.w.journal.state,'ROLLED_BACK');
});
test('provider lost successful response reads original and never sends duplicate numeric update',()=>{
 const f=fixture();assert.equal(run(f,'full-write-response-lost').reason,'WRITE_ACK_RECOVERED_BY_READBACK');
 assert.equal(f.w.writes,1);assert.equal(f.w.restores,0);assert.equal(run(f).status,'ALREADY_VERIFIED');
});
test('journal commit failure after successful numeric write triggers verified compensation',()=>{
 const f=fixture();assert.equal(run(f,'commit-journal').status,'ROLLED_BACK');old(f);
});
for(const fault of ['other-cell-race','target-cell-race','after-price-race','postread-unavailable','restore-unavailable','restore-readback-bad']){
 test(fault+' preserves backup and never marks success',()=>{
   const f=fixture();assert.equal(run(f,fault).status,'BLOCKED');
   assert.equal(f.w.journal.state,'WRITING');assert.equal(f.w.lock,false);
   assert.equal(snapshotFingerprint(f.w.backup),f.m.beforeDigest);
   if(['other-cell-race','target-cell-race','after-price-race'].includes(fault))assert.equal(f.w.restores,0,'no third value overwritten');
 });
}
test('provider rejected before modification',()=>{
 const f=fixture();assert.equal(run(f,'write-rejected').status,'ROLLED_BACK');assert.equal(f.w.writes,0);old(f);
});
console.log('Targeted Snapshot recovery: '+checks+' isolation scenarios passed, 23 rows / 138 cells, zero live writes.');
