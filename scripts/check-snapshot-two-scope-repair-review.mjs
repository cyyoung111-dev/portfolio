import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {test} from 'node:test';
const ctx=vm.createContext({});
new vm.Script(readFileSync(new URL('./snapshot-two-scope-repair-734.review.gs.txt',import.meta.url),'utf8')).runInContext(ctx);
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
  after[6]=n(25);after[7]=n(25);after[8]=n(15);after[9]=n(150);after[10]=s('NH_REGULAR_CLOSE');
  snapshots.push({kind:'reprice',date,code,row,before,after,calendar:'OPEN'});
  if(date!=='2026-02-23')prices.push({date,code,cells:[s(date),s(code),s('fixture'),n(25),s('2026-12-08T20:37:02+09:00'),s('NH_REGULAR_CLOSE')]});}
 return {schema:'issue734-repair-301-17-v1',operation:'1'.repeat(64),sourceDigest:'2'.repeat(64),
  workbook:'fixture-only-sheet-id-123',snapshotSheet:77,priceSheet:78,snapshots,prices};
};
const fixture=(flags={},shared=null)=>{
 const plan=createPlan(), store=shared||new Map(), last=80, keys=Array.from({length:last-1},(_,i)=>i===0?['2026-02-23','102970']:['2026-12-08',String(i)]);
 if(!shared){
 for(const p of plan.snapshots)store.set('77:'+p.row,structuredClone(p.before));
 const existing=Array.from({length:39},(_,i)=>Array.from({length:6},(_,j)=>j<2?s(j===0?'2026-12-08':String(i)):n(i+j)));
 existing.forEach((r,i)=>store.set('78:'+(42+i),r));
 for(let i=0;i<17;i++)store.set('78:'+(last+1+i),Array(6).fill(null));
 }
 const existing=Array.from({length:39},(_,i)=>store.get('78:'+(42+i)));
 const original=[...store.entries()].map(x=>structuredClone(x));
 if(!flags.oldCombined){
  const kodex=flags.group==='kodex';
  plan.schema=kodex?'issue734-repair-kodex-18-17-v2':'issue734-repair-amount-283-v2';
  plan.operation=(kodex?'a':'b').repeat(64);
  plan.snapshots=plan.snapshots.filter(x=>x.kind===(kodex?'reprice':'amount'));
  plan.prices=kodex?plan.prices:[];
 }

 const binding=hash(plan), op={submit:0,approval:flags.wrongApproval?'9'.repeat(64):binding,journal:null,requests:[],clock:0};
 const verifySources=()=>flags.changedSources?'3'.repeat(64):plan.sourceDigest;
 const proof=()=>({exclusive:!flags.noFence,allDirectAndExternalWritersExcluded:!flags.unfenced,
  epoch:flags.loseFence && op.submit?'new':'lease',workbook:plan.workbook,plan:binding,until:flags.noBudget?1:200000});
 const port={
  locked:()=>!flags.noLock,now:()=>op.clock,hash,proof,verifySources,getPriceCapacity:()=>{assert(!flags.noPriceRead);return flags.full?last:1000;},
  getLastPriceRow:()=>{assert(!flags.noPriceRead);return last;},priceKeys:()=>{
   assert(!flags.noPriceRead);
   return flags.duplicate || (flags.lateDuplicate && op.journal)?[...keys.slice(0,-1),[priceDates[0],'102970']]:keys;
  },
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
test('old combined manifest does not run under either new authorization',()=>{
 const x=fixture({oldCombined:true});assert.throws(x.run,/EXACT_SCOPE/);assert.equal(x.op.submit,0);
});
test('283 amount rows: one atomic batch, zero price history calls and unchanged price cells',()=>{
 const x=fixture({noPriceRead:true,responseLost:true}), v=x.run();
 assert.equal(v.status,'VERIFIED');assert.equal(v.snapshotRows,283);assert.equal(v.priceRows,0);assert.equal(x.op.submit,1);
 assert.equal(x.op.requests[0].length,566);
 assert(x.op.requests[0].every(q=>q.updateCells.start.sheetId===77));
 assert.deepEqual([...x.store].filter(([k])=>k.startsWith('78:')),x.original.filter(([k])=>k.startsWith('78:')));
 assert.equal(x.run().status,'HELD_EXISTING_ATTEMPT');
});
test('KODEX 18+17 indivisible, preexisting close and other dates untouched',()=>{
 const x=fixture({group:'kodex',responseLost:true}), v=x.run();
 assert.equal(v.status,'VERIFIED');assert.equal(v.snapshotRows,18);assert.equal(v.priceRows,17);assert.equal(x.op.submit,1);
 assert.equal(x.op.requests[0].length,35);
 assert.equal(x.op.requests[0].filter(q=>q.updateCells.start.sheetId===78).length,17);
 assert(!x.op.requests[0].some(q=>q.updateCells.start.sheetId===77&&q.updateCells.start.rowIndex<284));
 x.existing.forEach((r,i)=>assert.deepEqual(x.store.get('78:'+(42+i)),r));
});
test('completed KODEX remains intact when later amount batch must roll back',()=>{
 const a=fixture({group:'kodex'});assert.equal(a.run().status,'VERIFIED');
 const b=fixture({failedAudit:true,noPriceRead:true},a.store);assert.equal(b.run().status,'ROLLED_BACK');
 assert.deepEqual([...b.store],b.original);assert.equal(b.op.requests[1].length,566);
});
test('completed amounts remain intact when KODEX must roll back its 35 cells ranges',()=>{
 const a=fixture({noPriceRead:true});assert.equal(a.run().status,'VERIFIED');
 const b=fixture({group:'kodex',failedAudit:true},a.store);assert.equal(b.run().status,'ROLLED_BACK');
 assert.deepEqual([...b.store],b.original);assert.equal(b.op.requests[1].length,35);
});
test('cannot authorize distinct scopes using the same approval digest',()=>{
 for (const group of ['kodex','amount']) {
  const x=fixture({group,wrongApproval:true});assert.throws(x.run,/APPROVAL_OR_SOURCE/);assert.equal(x.op.submit,0);
 }
});
test('KODEX rejects late duplicate inserted elsewhere without changed tail',()=>{
 const a=fixture({group:'kodex',lateDuplicate:true});
 assert.throws(a.run,/FINAL_GATE/);assert.equal(a.op.submit,0);
});
test('KODEX rejects missing price pair, equal-count wrong kind, or changed preimage',()=>{
 const missing=fixture({group:'kodex'});missing.plan.prices.pop();assert.throws(missing.run,/EXACT_SCOPE/);
 const kind=fixture();kind.plan.snapshots[0].kind='reprice';assert.throws(kind.run,/BAD_SNAPSHOT/);
 const preimage=fixture({group:'kodex'});preimage.store.get('77:285')[6]=n(201);assert.throws(preimage.run,/PREIMAGE_DRIFT/);
});
test('uncertain submission never retries or rolls back; valid reread can settle',()=>{
 for (const group of ['kodex','amount']) {
  const flags={group,unclear:true};const a=fixture(flags);
  assert.equal(a.run().status,'HELD_VERIFICATION');assert.equal(a.op.submit,1);
  flags.unclear=false;assert.equal(a.run().status,'READBACK_VERIFIED');assert.equal(a.op.submit,1);
 }
});
test('both fresh scopes require exclusive write proof and independent immutable backup',()=>{
 for (const group of ['kodex','amount']) {
  for(const [flag,err] of Object.entries({noFence:/EXCLUSION_OR_TIME/,unfenced:/EXCLUSION_OR_TIME/,mutableArchive:/ARCHIVE_NOT_VERIFIED/,samePrincipal:/ARCHIVE_NOT_VERIFIED/})) {
   const a=fixture({group,[flag]:true});assert.throws(a.run,err);assert.equal(a.op.submit,0);
  }
 }
});
test('owner entry is closed without independently provisioned authority',()=>{
 assert.throws(()=>ctx.issue734RunScopedSnapshotRepair_(),/AUTHORITY_NOT_PROVISIONED/);
});
test('issuer evidence cannot authorize ETF snapshot currency or price rows',()=>{
 const cut=fixture({group:'kodex'});cut.plan.snapshots[0].after[10]=s('ISSUER_PUBLISHED_CLOSE');
 assert.throws(cut.run,/CLOSE_SCOPE/);assert.equal(cut.op.submit,0);
 const add=fixture({group:'kodex'});add.plan.prices[0].cells[5]=s('ISSUER_PUBLISHED_CLOSE');
 assert.throws(add.run,/PRICE_SCOPE/);assert.equal(add.op.submit,0);
});
test('source labels on the quote and snapshot must agree',()=>{
 const a=fixture({group:'kodex'});a.plan.prices[0].cells[5]=s('KRX_OFFICIAL');
 assert.throws(a.run,/PRICE_SCOPE/);assert.equal(a.op.submit,0);
});
