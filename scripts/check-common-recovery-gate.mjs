import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
const read=u=>JSON.parse(readFileSync(new URL(u,import.meta.url)));
const copy=structuredClone, BOOK='ISOLATED_SHARED_RECOVERY_TEST_ONLY_2026', clock=2000000000000;
const GATE='isolated_financial_recovery_common_v1_', REV='snapshot_integrity_source_revision_v1';
const canonical=x=>x===null||typeof x!=='object'?x:Array.isArray(x)?x.map(canonical):
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
const hash=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const {candidate}=prepareCloseQueueRelease();
assert.equal(createHash('sha1').update('blob '+Buffer.byteLength(candidate)+'\0').update(candidate).digest('hex'),
 'bb3034c4689379bb8c035fe8287e8de76fe6a829');
const liveFn=n=>candidate.match(new RegExp('^function '+n+'\\([^]*?^\\}','m'))?.[0]||assert.fail(n);
const code=readFileSync(new URL('./fixtures/common-recovery-gate.gs',import.meta.url),'utf8');
// Sanitized synthetic plans captured from the bounded ETF and historical adapters.
const fixtures=read('./fixtures/common-recovery-inputs.json');
function inflate({state,plan}) {
 for (const tab of state.tabs) tab.rows=tab.rows.map(row=>row.map(x=>x===null?null:{
  v:typeof x==='number'?{numberValue:x}:{stringValue:x},f:null
 }));
 return {state,plan};
}
const {state:book24,plan:validEtf}=inflate(fixtures.etf);
const {state:book23,plan:valid23}=inflate(fixtures.snapshot);
function project(s,requests){
 const out=copy(s);
 for(const item of requests){
  const x=item.updateCells??item.repeatCell, q=x.start??x.range, t=out.tabs.find(k=>k.id===q.sheetId);
  if(!t)continue;
  if(x.range){
   for(let r=q.startRowIndex;r<q.endRowIndex;r++)t.rows[r][0].f=copy(x.cell.userEnteredFormat.numberFormat);
  }else x.rows.forEach((row,i)=>{
   const a=t.rows[q.rowIndex+i]??=Array(t.name==='가격이력'?6:12).fill(null);
   row.values.forEach((data,j)=>{const c=q.columnIndex+j;a[c]={v:copy(data.userEnteredValue),f:a[c]?.f??null};});
  });
 }
 return out;
}
function build(lane,options={}){
 const {days,counts,requests}=lane==='ETF14'?validEtf:valid23;
 const state={releaseId:'fixture-release',barrierAt:clock-420005,active:{},finished:8,mode:'DRAINING'};
 if(options.gasWriter)state.active.legacy={name:'worker'};
 const initial=copy(lane==='ETF14'?book24:book23), requests2=copy(requests), after=project(initial,requests);
 if(options.scopeTamper)requests2.at(-1).updateCells.start.columnIndex=0;
 const plan={counts,requests:requests2,after,dates:days}, beforeHash=hash(initial);
 const protectedState={ledger:['fixture-original'],queue:{from:'2026-01-12'},nav:['unchanged']};
 let evidenceId='ACL_FIXTURE', now=clock, held=false, data=initial, sends=0, copies=0, approval, vault=new Map();
 const props=new Map([['SS_ID',options.actualBinding?'real_book_blocked':BOOK],
  [REV,JSON.stringify({revision:10,all:10,dates:{},ranges:[]})]]);
 if(options.legacyPending)props.set('issue507_target23_write_journal_v1','pending');
 if(options.otherPending)props.set(GATE+(lane==='ETF14'?'SNAP23':'ETF14'),JSON.stringify({phase:'WRITE_UNKNOWN'}));
 const claim={lane,book:BOOK,fence:{releaseId:'fixture-release',barrierAt:state.barrierAt,evidenceId},
  before:beforeHash,after:hash(after),protectedHash:hash(protectedState),requests:hash(plan.requests)};
 const intent=hash(claim);
 approval={lane,book:BOOK,intent:options.wrongApproval?'bad':intent,until:clock+120000};
 const lock={hasLock:()=>held,tryLock:()=>{if(held||options.busy)return false;held=true;return true;},
  waitLock(){assert(!held);held=true;},releaseLock(){assert(held);held=false;}};
 const store={getProperty:k=>props.get(k)??null,getProperties:()=>Object.fromEntries(props),deleteProperty:k=>props.delete(k),
  setProperty:(k,v)=>{
   if(options.failRevision&&k===REV)throw Error('ERROR_WRITE');
   props.set(k,v);
  }};
 const ctx=vm.createContext({TRADE_LEDGER_WRITE_JOURNAL_KEY:'TRADING',
  Date:class extends Date{static now(){return now;}},
  PropertiesService:{getScriptProperties:()=>store},LockService:{getScriptLock:()=>lock},
  Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},computeDigest:(_a,s)=>Array.from(createHash('sha256').update(s).digest())},
  _issue507GateRead_:()=>state,_issue507GateReconcile_:(_p,s)=>s,_issue507GateRollout_:()=>({verifiedAt:state.barrierAt-100})
 });
 for(const n of ['_issue507GateAtomic_','_issue507AssertDrain_','_normalizeDate','_isSnapshotIntegrityRevision',
  '_getSnapshotIntegrityRevisionState','_saveSnapshotIntegrityRevisionState','_compactSnapshotIntegrityRevisionState',
  '_peekSnapshotIntegritySourceRevisionReadonly_','_touchSnapshotIntegritySourceRevision','_snapshotIntegrityDateRevisions'])
  vm.runInContext(liveFn(n),ctx);
 ctx.SNAPSHOT_INTEGRITY_SOURCE_REVISION_KEY=REV;ctx.SNAPSHOT_INTEGRITY_STATE_MAX_CHARS=7000;
 vm.runInContext(code,ctx);
 const io={kind:'ISOLATED_RECOVERY_HOST',workbookId:BOOK,
  editorEvidence:()=>({workbookId:BOOK,evidenceId,until:clock+120000,
    directEditorsExcluded:!options.directEdit,otherApiEditorsExcluded:!options.otherAPI}),
  read:()=>{assert(held);return copy(data);},protectedState:()=>copy(protectedState),
  readApproval:()=>approval&&copy(approval),
  consumeApproval:(_k,x)=>{assert.equal(x,intent);if(options.badConsume)return false;approval=null;return true;},
  putBackupOnce(x){assert(held);copies++;assert.equal(copies,1);vault.set('fixture-backup',copy(x));
    if(options.movedFence)evidenceId='changed';
    if(options.drift)data={...data,unplanned:true};
    if(options.expired)now+=120000;
    return 'fixture-backup';},
  getBackup(key){const b=copy(vault.get(key));if(options.badBackup)b.before.tainted=true;return b;},
  sendBatch(id,r){
   assert(held&&id===BOOK);assert(!approval);sends++;
   if(options.lostBefore)throw Error('lost');
   data=project(data,r);
   if(options.protectedDrift)protectedState.queue.from='2026-01-13';
   if(options.mixed)data={...data,unplanned:true};
   if(options.lostAfter)throw Error('lost');
  }
 };
 return {call:()=>ctx._isolatedRecoveryCommon_(lane,()=>copy(plan),io),loseRevision:()=>props.delete(GATE+lane+'_revision'),events:()=>({sends,copies,
  revision:props.get(REV),journal:props.get(GATE+lane),data,held})};
}
let count=0;
for(const lane of ['ETF14','SNAP23']){
 for(const opts of [{},{lostAfter:true}]){
  const f=build(lane,opts),a=f.call();
  assert.equal(a.phase,'VERIFIED',JSON.stringify(a));assert.equal(a.submitted,1);
  assert.equal(f.call().phase,'ALREADY_VERIFIED');
  const e=f.events();assert.equal(e.sends,1);assert.equal(e.copies,1);assert.equal(e.held,false);
  assert.equal(Object.keys(JSON.parse(e.revision).dates).length,lane==='ETF14'?8:5);count++;
 }
 {const f=build(lane);assert.equal(f.call().phase,'VERIFIED');f.loseRevision();assert.equal(f.call().phase,'REVISION_ACK_PENDING');assert.equal(f.events().sends,1);count++;}
 for(const [opts,phase,reason] of [[{actualBinding:true},'NO_LIVE_BINDING'],[{busy:true},'LOCK_BUSY'],[{directEdit:true},'HOLD','EDITOR_FENCE'],
   [{otherAPI:true},'HOLD','EDITOR_FENCE'],[{wrongApproval:true},'HOLD','APPROVAL_MISMATCH'],[{movedFence:true},'HOLD','FENCE_MOVED'],
   [{gasWriter:true},'HOLD','GATE_NOT_DRAINED'],[{legacyPending:true},'HOLD','WRITER_FENCE'],[{otherPending:true},'HOLD','OTHER_RECOVERY_PENDING'],[{badConsume:true},'HOLD','CONSUME_FAILED'],
   [{badBackup:true},'HOLD','BACKUP_READBACK'],[{drift:true},'HOLD','PREIMAGE_DRIFT'],[{expired:true},'HOLD','EDITOR_FENCE'],
   [{scopeTamper:true},'HOLD','LANE_PLAN_INVALID']]){
  const f=build(lane,opts),a=f.call();assert.equal(a.phase,phase,JSON.stringify(a));
  if(reason)assert.equal(a.reason,reason,JSON.stringify(a));assert.equal(f.events().sends,0);count++;
 }
 for(const [opts,phase,replay] of [[{lostBefore:true},'PREIMAGE_ONLY','PREIMAGE_ONLY'],[{mixed:true},'MIXED_OR_DRIFT','MIXED_OR_DRIFT'],
   [{protectedDrift:true},'POSTIMAGE_MOVED','POSTIMAGE_MOVED'],[{failRevision:true},'HOLD','REVISION_ACK_PENDING']]){
  const f=build(lane,opts),a=f.call();assert.equal(a.phase,phase,JSON.stringify(a));
  assert.equal(f.call().phase,replay);assert.equal(f.events().sends,1);count++;
 }
}
console.log('Shared 14/23 GAS recovery guards:',count,'isolated cases passed');
