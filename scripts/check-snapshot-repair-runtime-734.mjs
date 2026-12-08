import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {composeSnapshotRepair734} from './compose-snapshot-repair-734.mjs';
import {test} from 'node:test';
const ctx=vm.createContext({});
new vm.Script(readFileSync(new URL('./snapshot-repair-runtime-734.review.gs.txt',import.meta.url),'utf8')).runInContext(ctx);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const s=stringValue=>({stringValue}),n=numberValue=>({numberValue});
const priceDates=Array.from({length:17},(_,i)=>new Date(Date.UTC(2026,1,i+2)).toISOString().slice(0,10)).concat('2026-02-23');
const cashDay=i=>new Date(Date.UTC(2026,8,30+i)).toISOString().slice(0,10);
const createPlan=()=>{
 const snap=(row,date,code)=>[s(date),s(code),s('fixture'),n(1),n(10),n(10),n(20),n(20),n(10),n(100),s('KRX'),null];
 const snapshots=[];
 for(let i=0;i<283;i++){const date=cashDay(i%64),code=String(100000+Math.floor(i/64)+(i===282?1:0)),row=i+2;
  const before=snap(row,date,code);
  if(i%2===0)before[0]=n((Date.parse(date)-Date.UTC(1899,11,30))/86400000);
  const after=structuredClone(before);
  after[3]=n(2);after[5]=n(30);after[7]=n(40);after[8]=n(10);after[9]=n(33.33);
  snapshots.push({kind:'amount',date,code,row,before,after});}
 const prices=[];
 for(const [i,date] of priceDates.entries()){const row=285+i,code='102970',before=snap(row,date,code),after=structuredClone(before);
  after[6]=n(25);after[7]=n(25);after[8]=n(15);after[9]=n(150);after[10]=s('ISSUER_PUBLISHED_CLOSE');
  snapshots.push({kind:'reprice',date,code,row,before,after,calendar:'OPEN'});
  if(date!=='2026-02-23')prices.push({date,code,cells:[s(date),s(code),s('fixture'),n(25),s('2026-12-08T20:37:02+09:00'),s('ISSUER_PUBLISHED_CLOSE')]});}
 return {schema:'issue734-repair-301-17-v1',operation:'1'.repeat(64),sourceDigest:'2'.repeat(64),
  workbook:'fixture-only-sheet-id-123',snapshotSheet:77,priceSheet:78,snapshots,prices};
};
const fixture=(flags={})=>{
 const plan=createPlan(), store=new Map(), last=80, keys=Array.from({length:last-1},(_,i)=>i===0?['2026-02-23','102970']:['2026-12-08',String(i)]);
 for(const p of plan.snapshots)store.set('77:'+p.row,structuredClone(p.before));
 const existing=Array.from({length:39},(_,i)=>Array.from({length:6},(_,j)=>j<2?s(j===0?'2026-12-08':String(i)):n(i+j)));
 existing.forEach((r,i)=>store.set('78:'+(42+i),r));
 for(let i=0;i<17;i++)store.set('78:'+(last+1+i),Array(6).fill(null));
 const original=[...store.entries()].map(x=>structuredClone(x));
 const binding=hash(plan), op={submit:0,approval:binding,journal:null,requests:[],clock:0};
 const verifySources=()=>flags.changedSources?'3'.repeat(64):plan.sourceDigest;
 const proof=()=>({exclusive:!flags.noFence,allDirectAndExternalWritersExcluded:!flags.unfenced,
  epoch:flags.loseFence && op.submit?'new':'lease',workbook:plan.workbook,plan:binding,until:flags.noBudget?1:200000});
 const port={
  locked:()=>!flags.noLock,now:()=>op.clock,hash,proof,verifySources,getPriceCapacity:()=>flags.full?last:1000,
  getLastPriceRow:()=>last,priceKeys:()=>flags.duplicate?[...keys.slice(0,-1),[priceDates[0],'102970']]:keys,
  read:scope=>scope.map(x=>structuredClone(store.get(x.sheet+':'+x.row))),
  approval:()=>op.approval,consumeApproval:()=>{op.approval=null;return true;},
  archive:x=>({id:'archive',digest:x.preimageDigest,immutable:!flags.mutableArchive,independentPrincipal:!flags.samePrincipal,retainedUntil:90000000}),
  checkpoint:()=>op.journal,save:x=>{op.journal=structuredClone(x);if(flags.occupyAfterJournal&&x.state==='PREPARED')store.get('78:81')[5]=n(99);},
  batch:reqs=>{
    op.submit++;op.requests.push(reqs);if(flags.noCommit)return;
    for(const {updateCells:q} of reqs){assert.equal(q.fields,'userEnteredValue');
      const vals=store.get(q.start.sheetId+':'+(q.start.rowIndex+1));
      q.rows[0].values.forEach((v,i)=>vals[q.start.columnIndex+i]=v.userEnteredValue??null);
    }
    if(flags.ambiguousPost&&op.submit===1)store.get('78:81')[0]=s('unverified');
    if(flags.responseLost)throw Error('response lost');
  },
  verifyResult:()=>({state:flags.failedAudit?'DEFINITE_FAILURE':flags.unclear?'UNKNOWN':'VERIFIED',plan:binding})
 };
 return {plan,store,op,port,original,existing,run:()=>ctx.issue734ScopedSnapshotRepair_(plan,port)};
};
test('missing authority cannot run editor entry',()=>assert.throws(()=>ctx.issue734RunScopedSnapshotRepair_(),/AUTHORITY_NOT_PROVISIONED/));
test('exact scoped single batch keeps new daily prices and verifies after ambiguous response',()=>{
 const x=fixture({responseLost:true});assert.equal(x.run().status,'VERIFIED');assert.equal(x.op.submit,1);
 assert.equal(x.op.requests[0].length,601);
 x.existing.forEach((r,i)=>assert.deepEqual(x.store.get('78:'+(42+i)),r));
 assert(x.plan.snapshots.every(p=>JSON.stringify(x.store.get('77:'+p.row))===JSON.stringify(p.after)));
 assert.equal(x.run().status,'HELD_EXISTING_ATTEMPT');assert.equal(x.op.submit,1);
});
test('definitive verification failure rolls back the exact preimage',()=>{
 const x=fixture({failedAudit:true,responseLost:true});assert.equal(x.run().status,'ROLLED_BACK');assert.equal(x.op.submit,2);
 assert.deepEqual([...x.store.entries()],x.original);
});
test('unknown verification does not risk rollback',()=>{
 const x=fixture({unclear:true});assert.equal(x.run().status,'HELD_VERIFICATION');assert.equal(x.op.submit,1);
});
test('mixed or absent write is held, with no automatic resubmit',()=>{
 for(const flag of ['ambiguousPost','noCommit']){
  const x=fixture({[flag]:true});assert.equal(x.run().status,'HELD_UNCERTAIN');assert.equal(x.run().status,'HELD_EXISTING_ATTEMPT');assert.equal(x.op.submit,1);
 }
});
test('exclusion, lease, script lock and independent archive are mandatory',()=>{
 for(const [flag,err] of Object.entries({noLock:/EXACT_SCOPE/,noFence:/EXCLUSION_OR_TIME/,unfenced:/EXCLUSION_OR_TIME/,
  noBudget:/EXCLUSION_OR_TIME/,mutableArchive:/ARCHIVE_NOT_VERIFIED/,samePrincipal:/ARCHIVE_NOT_VERIFIED/})){
   const x=fixture({[flag]:true});assert.throws(x.run,err);assert.equal(x.op.submit,0);
 }
});
test('expired authority after first write prohibits rollback',()=>{
 const x=fixture({failedAudit:true,loseFence:true});assert.equal(x.run().status,'HELD_UNCERTAIN');assert.equal(x.op.submit,1);
});
test('preflight rejects duplicate price, exhausted capacity, changed underlying sources',()=>{
 for(const [flag,err] of Object.entries({duplicate:/PRICE_KEY_DRIFT/,full:/PRICE_CAPACITY/,changedSources:/APPROVAL_OR_SOURCE/})){
   const x=fixture({[flag]:true});assert.throws(x.run,err);assert.equal(x.op.submit,0);
 }
});
test('price history races while preparing the checkpoint never overwrite new data',()=>{
 const x=fixture({occupyAfterJournal:true});assert.throws(x.run,/FINAL_GATE/);assert.equal(x.op.submit,0);
});
test('formula or change outside allowed cells is rejected before any submission',()=>{
 for(const v of [s('changed-meta'),{formulaValue:'=1'}]){
  const x=fixture();x.plan.snapshots[0].after[11]=v;assert.throws(x.run,/BAD_SNAPSHOT/);assert.equal(x.op.submit,0);
 }
});
test('pending success is settled by rereading original coordinates, never submitted twice',()=>{
 const f={unclear:true};const x=fixture(f);assert.equal(x.run().status,'HELD_VERIFICATION');
 f.unclear=false;assert.equal(x.run().status,'READBACK_VERIFIED');assert.equal(x.op.submit,1);
});

test('exact v376 integration blocks unsafe resume and exposes no automatic entry point',()=>{
 const runtime=readFileSync(new URL('./snapshot-repair-runtime-734.review.gs.txt',import.meta.url),'utf8');
 const {candidate}=prepareCloseQueueRelease();
 const out=composeSnapshotRepair734(candidate,runtime);
 assert.equal(out.productionEnabled,false);
 assert.equal(out.source.split('issue734RunScopedSnapshotRepair_(').length-1,1);
 const c=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:()=> '1'.repeat(64)})},
  LockService:{getScriptLock:()=>({hasLock:()=>true})}});
 new vm.Script(out.source).runInContext(c);
 assert.throws(()=>c.issue507ResumeWriters_(),/SNAPSHOT_REPAIR_NOT_SETTLED/);
 assert.throws(()=>c.issue734RunScopedSnapshotRepair_(),/AUTHORITY_NOT_PROVISIONED/);
});
