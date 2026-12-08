import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import vm from 'node:vm';
import {digest,runIsolated283} from './snapshot-repair283-isolated.mjs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
const base=process.argv[2]?readFileSync(process.argv[2]):Buffer.from(prepareCloseQueueRelease().candidate);
const pinned=createHash('sha1').update('blob '+base.length+'\0').update(base).digest('hex');
assert.equal(pinned,'bb3034c4689379bb8c035fe8287e8de76fe6a829');
for(const key of ['_issue507AssertDrain_','TRADE_LEDGER_WRITE_JOURNAL_KEY'])
  assert.ok(base.includes(key)); // Requires these exact release interfaces; not a live gate proof.
const baselineFunction=name=>base.toString().match(new RegExp('^function '+name+'\\([^]*?^\\}','m'))?.[0]??assert.fail(name);
const metrics=(q,c,p)=>{const v=Math.round(q*p),pnl=v-c;return [q,+(c/q).toFixed(2),c,p,v,pnl,+(pnl/c*100).toFixed(2)]};
const keys=['000001','000002','000003','001A04','001B05','000006'];
const targets=[];let n=0;
for(let i=0;i<64;i++){
  const day=new Date(Date.UTC(2026,8,30+i)).toISOString().slice(0,10);
  for(let j=0;j<(i<27?5:4);j++){
    const key=keys[(i+j)%keys.length],row=642+53*n,raw=1200+(n%73);
    const source=['KRX','NH_REGULAR_CLOSE','YAHOO_KRX_BASELINE_VERIFIED_CLOSE'][n%3];
    const pxDay=n%3===0?new Date(Date.UTC(2026,8,29+i)).toISOString().slice(0,10):day;
    const end=[day===pxDay?source:source+'_CARRY@'+pxDay,''];
    const start=[day,key,'Fixture'];
    targets.push({day,key,row,before:[...start,...metrics(2,2000,raw),...end],
      after:[...start,...metrics(n%10===0?2:3,3150,raw),...end],price:{day:pxDay,row:200+(n%90),raw,source}});n++;
  }
}
assert.equal(n,283);
const manifest={kind:'snapshot-scoped-283-v1',workbook:'fixture-private-grid-283-only',sheet:17,
 ledgerRevision:digest('ledger'),releaseDigest:digest('pinned:'+pinned),untouchedDigest:digest('protected'),targets};
const intent=digest(manifest),payload=targets.map(x=>[x.row,x.before]);
const until=1_000_000,approval={intent,apply:true,revertOnVerifiedFailure:true,until};
const copy=x=>structuredClone(x);
const slots=[3,4,5,7,8,9],ids=new Set(targets.map(x=>x.row));
const fingerprint=map=>digest([...map]);
function mock(options={}){
 const tab=new Map(Array.from({length:17844},(_,i)=>[i+2,['outside-target',i+2]]));
 for(const x of targets)tab.set(x.row,copy(x.before));
 const before=fingerprint(tab), calls=[], phases=[], ops=[];
 let journal=options.oldJournal?{phase:'WRITING'}:null, used=false, cap=0, gates=0, lock=false,time=0;
 const clock=2_000_000_000_000;
 const barrierAt=clock-(options.youngDrain?1_000:421_000);
 const ctx=vm.createContext({
  Date:class extends Date {static now(){return clock+time;}},
  LockService:{getScriptLock:()=>({hasLock:()=>lock,waitLock(){assert.fail('exclusive lock required')}})},
  PropertiesService:{getScriptProperties:()=>({})},
  _issue507GateRead_:()=>({mode:options.openDrain?'OPEN':'DRAINING',barrierAt,
    active:options.active?{a:{}}:{},releaseId:'fixture',finished:9}),
  _issue507GateReconcile_:(_,s)=>s,
  _issue507GateRollout_:()=>({verifiedAt:barrierAt+(options.lateRollout?1:-1)}),
 });
 for(const n of ['_issue507GateAtomic_','_issue507AssertDrain_'])vm.runInContext(baselineFunction(n),ctx);
 const port={
  mode:options.live?'LIVE':'ISOLATED_FIXTURE',now:()=>time,
  tryExclusive:async()=>{calls.push('lock');if(options.lockBusy)return null;lock=true;return 'fixture-lock';},
  releaseExclusive:async token=>{assert.equal(token,'fixture-lock');lock=false},
  getEvidence:async l=>{assert.equal(lock,true);const grant=ctx._issue507AssertDrain_();assert.equal(grant.writeAuthorized,false);gates++;return {lock:l,intent,book:manifest.workbook,sheet:17,releaseDigest:manifest.releaseDigest,
    until:options.expired?200:until,basis:grant.proof,
    active:grant.activeCount,outstanding:options.outstanding?1:0,
    independentExclusion:!options.noExclusion,noSameCredentialBypass:!options.sameAccount,ledgerFenceClear:!options.ledgerFence,
    barrierId:options.gateMoves&&gates>=2?'new':'old'}},
  capture:async()=>{
    cap++;const rows=targets.map(t=>({row:t.row,formulaCols:[],values:copy(tab.get(t.row))}));
    const prices=targets.map(t=>({row:t.row,uniqueEffectiveSource:true,currency:'KRW',price:copy(t.price)}));
    const identityRows=targets.map(t=>({row:t.row,key:t.key,day:t.day,uniqueInSheet:true}));
    if(options.formula)rows[0].formulaCols.push(4);
    if(options.dupIdentity)identityRows[0].uniqueInSheet=false;
    if(options.currency)prices[0].currency='USD';
    if(options.changedPrice)prices[1].price.raw+=1;
    if(options.driftBefore&&cap===2)rows[1].values[3]+=1;
    if(options.mixed&&cap>=3)rows[1].values=copy(targets[1].before);
    if(options.expiryAfter&&cap>=3)time=until+2;
    return {workbook:manifest.workbook,sheet:17,ledgerRevision:options.driftLedger?'moved':manifest.ledgerRevision,
      releaseDigest:manifest.releaseDigest,untouchedDigest:options.driftOther&&cap>=3?'outside_moved':manifest.untouchedDigest,
      rows,prices,identityRows};
  },
  readIndependentBackup:async()=>({intent,workbook:manifest.workbook,sheet:17,retained:true,independent:true,
    writerCanModify:!!options.editableBackup,writerCanDelete:false,until,ledgerRevision:manifest.ledgerRevision,
    digest:digest(payload),payload:options.badBackup?payload.slice(1):payload}),
  readJournal:async()=>options.badJournal?null:journal,
  writeJournal:async j=>{journal=copy(j);phases.push(j.phase)},
  consumeOnce:async()=>{if(used)return false;used=!options.disableApproval;return used},
  isConsumed:async()=>used,
  batch:async req=>{
    assert.equal(lock,true);assert.ok(used);assert.ok(journal);
    ops.push(req);assert.equal(req.length,566);
    if(options.transportThrows)throw Error('TRANSPORT');
    for(const item of req){
      const cell=item.updateCells,{sheetId,rowIndex,columnIndex}=cell.start, row=rowIndex+1;
      assert.equal(sheetId,17);assert.ok(ids.has(row));assert.ok([3,7].includes(columnIndex));
      assert.equal(cell.fields,'userEnteredValue');assert.equal(cell.rows.length,1);assert.equal(cell.rows[0].values.length,3);
      for(const [i,c]of cell.rows[0].values.entries()){assert.ok(slots.includes(columnIndex+i));tab.get(row)[columnIndex+i]=c.userEnteredValue.numberValue;}
    }
    if(ops.length===2&&options.rollbackAmbiguous)return {status:'UNKNOWN'};
    return {status:options.ambiguous?'UNKNOWN':'COMMITTED'};
  },
  verifyAndAcknowledgeAffectedDays:async checker=>{
    assert.equal(lock,true);assert.equal(checker.intent,intent);assert.equal(checker.days.length,64);
    return {intent,days:checker.days,status:options.revisionUnknown?'UNKNOWN':options.needsRevert?'REVERT_REQUIRED':'VERIFIED',
      noRevisionMutation:!options.revisionMutated};
  },
 };
 return {port,tab,before,ops,phases,calls,lockHeld:()=>lock};
}
let count=0;
async function check(options,status,reason,writes,input=manifest,ok=approval){
 const v=mock(options);
 const r=await runIsolated283(v.port,ok,input);
 assert.deepEqual([r.status,r.reason,v.ops.length,v.lockHeld()], [status,reason,writes,false]);
 assert.equal(r.liveAuthorized,false);
 if(!writes)assert.equal(fingerprint(v.tab),v.before);
 count++;return v;
}
const passed=await check({},'VERIFIED','APPLY_READBACK',1);
assert.deepEqual(passed.phases,['WRITING','VERIFIED']);
assert.equal([...passed.tab].filter(([n,r])=>!ids.has(n)&&r[1]===n).length,17561);
for(const x of targets)assert.deepEqual(passed.tab.get(x.row),x.after);
const restored=await check({needsRevert:true},'ROLLED_BACK','EXACT_PREIMAGE_RESTORED',2);
assert.deepEqual(restored.phases,['WRITING','ROLLING_BACK','ROLLED_BACK']);assert.equal(fingerprint(restored.tab),restored.before);
await check({needsRevert:true,rollbackAmbiguous:true},'HOLD_ROLLBACK','ROLLBACK_READBACK_UNKNOWN',2);
for(const [opts,reason]of [
 [{live:true},'LIVE_TARGET_FORBIDDEN'],[{lockBusy:true},'LOCK_BUSY'],
 [{active:true},'GATE_NOT_DRAINED'],[{openDrain:true},'GATE_NOT_DRAINED'],[{youngDrain:true},'GATE_NOT_DRAINED'],[{lateRollout:true},'GATE_NOT_DRAINED'],[{ledgerFence:true},'EXCLUSIVE_UNPROVEN'],[{outstanding:true},'EXCLUSIVE_UNPROVEN'],
 [{noExclusion:true},'EXCLUSIVE_UNPROVEN'],[{sameAccount:true},'EXCLUSIVE_UNPROVEN'],[{expired:true},'EXCLUSIVE_UNPROVEN'],
 [{oldJournal:true},'JOURNAL_EXISTS'],[{formula:true},'PREIMAGE_OR_PRICE'],[{dupIdentity:true},'PREIMAGE_OR_PRICE'],
 [{currency:true},'PREIMAGE_OR_PRICE'],[{changedPrice:true},'PREIMAGE_OR_PRICE'],[{driftLedger:true},'SOURCE_MOVED'],
 [{driftBefore:true},'UNEXPECTED_VALUES'],[{badBackup:true},'BACKUP_UNVERIFIED'],[{editableBackup:true},'BACKUP_UNVERIFIED'],
 [{disableApproval:true},'APPROVAL_NOT_CONSUMED'],[{badJournal:true},'JOURNAL_READBACK'],[{gateMoves:true},'GATE_MOVED'],
])await check(opts,'BLOCKED',reason,0);
for(const [opts,reason]of [
 [{ambiguous:true},'AMBIGUOUS_COMMIT'],[{transportThrows:true},'TRANSPORT'],
 [{mixed:true},'APPLY_READBACK_UNKNOWN'],[{expiryAfter:true},'EXCLUSIVE_UNPROVEN'],
 [{driftOther:true},'SOURCE_MOVED'],[{revisionUnknown:true},'REVISION_UNVERIFIED'],[{needsRevert:true,revisionMutated:true},'REVISION_UNVERIFIED'],
]){
 const x=await check(opts,'HOLD_APPLY',reason,1);assert.deepEqual(x.phases,['WRITING']);
}
await check({},'BLOCKED','APPROVAL_UNVERIFIED',0,manifest,{...approval,intent:'wrong'});
await check({},'BLOCKED','SCOPE',0,{...manifest,targets:targets.slice(1)});
await check({},'BLOCKED','TARGET_ID',0,{...manifest,targets:[targets[1],...targets.slice(1)]});
const corrupt=copy(manifest);corrupt.targets[0].after[10]='PRICE_CHANGED';
await check({},'BLOCKED','NUMERIC_OR_UNRELATED',0,corrupt);
console.log(JSON.stringify({cases:count,targetRows:283,dates:64,unchangedFixtureRows:17561,isolated:true,network:0,operatingWrites:0}));

const {reviewOperating283}=await import('./review-snapshot-repair283-connection.mjs');
const names=['writer','exclusion','backup'];
const keysByRole=Object.fromEntries(names.map(role=>[role,generateKeyPairSync('ed25519')]));
const pem=role=>keysByRole[role].publicKey.export({type:'spki',format:'pem'});
const scope={installedPolicy:'REVIEW_ONLY',sourceBlob:pinned,workbook:manifest.workbook,sheet:manifest.sheet,
 releaseDigest:manifest.releaseDigest,gateReleaseId:'fixture',writerKey:pem('writer'),exclusionKey:pem('exclusion'),backupKey:pem('backup')};
const {port}=mock();
const probe=await port.capture(targets);
const now=2_000_000_000_000,issuedAt=now-1500,barrierAt=issuedAt-421000,validUntil=now+120000;
const common={intent,workbook:manifest.workbook,sheet:manifest.sheet,ledgerRevision:manifest.ledgerRevision,issuedAt,validUntil};
function proof(role,info){
 const claim={domain:'snapshot-scoped-283-review/v1/'+role,...common,...info};
 return {claim,signature:sign(null,Buffer.from(digest(claim),'hex'),keysByRole[role].privateKey).toString('base64url')};
}
const gate={releaseId:'fixture',activeCount:0,proof:'ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS',legacyEvidence:'OPERATOR_VERIFIED_EXECUTIONS_UI',writeAuthorized:false,barrierAt};
const claims={
 writer:{result:gate,ledgerWriteFence:false,outstanding:0,headWritersAccountedFor:true},
 exclusion:{barrierAt,aclInventoryComplete:true,directEditorExcluded:true,otherApiExcluded:true,sharedCredentialExcluded:true,serviceOwnerExcluded:true,inventoryRevision:'fixture-ACL'},
 backup:{barrierAt,independentRead:true,retentionLocked:true,writerCanReplace:false,writerCanDelete:false,
 retainUntil:validUntil+90_000_000,storageGeneration:'immutable-fixture',targetDigest:digest(payload)}
};
const input={manifest,first:{at:now-1000,capture:probe},second:{at:now-500,capture:probe},backupPayload:payload,
 ...Object.fromEntries(names.map(role=>[role,proof(role,claims[role])]))};
assert.deepEqual(reviewOperating283(input,scope,now),{status:'REVIEW_EVIDENCE_MATCHED',rows:283,writes:0,liveAuthorized:false});
const replace=(r,k)=>({...input,[r]:proof(r,{...claims[r],...k})});
for(const [e,s,reason] of [
 [input,{...scope,backupKey:scope.writerKey},'ISSUERS_NOT_INDEPENDENT'],
 [input,{...scope,installedPolicy:'LIVE'},'REVIEW_CONFIG_REQUIRED'],
 [{...input,exclusion:null},scope,'SIGNED_EVIDENCE_MISSING'],
 [{...input,exclusion:{...input.exclusion,claim:{...input.exclusion.claim,otherApiExcluded:false}}},scope,'SIGNATURE_INVALID'],
 [replace('writer',{headWritersAccountedFor:false}),scope,'WRITER_DRAIN_OR_LEDGER_UNVERIFIED'],
 [replace('writer',{ledgerWriteFence:true}),scope,'WRITER_DRAIN_OR_LEDGER_UNVERIFIED'],
 [replace('exclusion',{serviceOwnerExcluded:false}),scope,'INDEPENDENT_EXCLUSION_UNVERIFIED'],
 [replace('exclusion',{sharedCredentialExcluded:false}),scope,'INDEPENDENT_EXCLUSION_UNVERIFIED'],
 [replace('backup',{writerCanDelete:true}),scope,'INDEPENDENT_BACKUP_UNVERIFIED'],
 [replace('backup',{retainUntil:validUntil}),scope,'INDEPENDENT_BACKUP_UNVERIFIED'],
 [replace('backup',{validUntil:now+10000}),scope,'EVIDENCE_SCOPE_OR_WINDOW'],
 [{...input,backupPayload:payload.slice(1)},scope,'INDEPENDENT_BACKUP_UNVERIFIED'],
 [{...input,second:{...input.second,at:now-1001}},scope,'CAPTURE_MOVED'],
 [{...input,second:{...input.second,capture:{...probe,ledgerRevision:'wrong'}}},scope,'SOURCE_MOVED'],
]){
 assert.deepEqual(reviewOperating283(e,s,now),{status:'HOLD',reason,writes:0,liveAuthorized:false});
}
console.log(JSON.stringify({operatingEvidenceChecks:15,total:count+15,writes:0}));
