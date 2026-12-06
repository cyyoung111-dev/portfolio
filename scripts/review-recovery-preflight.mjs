import {createHash} from 'node:crypto';

// Isolated evaluator: pure (no credentials, network, or effects), no live target
// and no issuance of an approval, writer fence, or recovery receipt.
export const FIXTURE_BOOK='ISOLATED_RECOVERY_PREFLIGHT_FIXTURE';
export const RELEASE='bb3034c4689379bb8c035fe8287e8de76fe6a829';
export const SCOPES=Object.freeze({ETF14:14,SNAP23:23});
const lanes=Object.keys(SCOPES);
const millis=1000;
const leaseMin=30*millis;
const maxAge=120*millis;
const maxGap=60*millis;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const token=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,100}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
const canonical=x=>x===null||typeof x!=='object'?x:Array.isArray(x)?x.map(canonical):
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const has=(x,k)=>x!==null&&typeof x==='object'&&Object.hasOwn(x,k);
const fresh=(value,now)=>Number.isSafeInteger(value)&&now-maxAge<=value&&value<=now;
const leaves=(until,now)=>Number.isSafeInteger(until)&&until>=now+leaseMin;

export function evaluateRecoveryPreflight(input, now) {
 const failures=new Set();
 const check=(ok,code)=>{if(!ok)failures.add(code);};
 const result=()=>({
  status:failures.size?'HOLD':'ISOLATED_CRITERIA_MET',
  reasons:[...failures], liveVerified:false, mayWrite:false,
 });
 if(input?.target!==FIXTURE_BOOK||input?.mode!=='ISOLATED_FIXTURE'){
  check(false,'LIVE_TARGET_FORBIDDEN');return result();
 }
 if(!Number.isSafeInteger(now)||now<=0){
  check(false,'OBSERVATION_TIME_UNKNOWN');return result();
 }
 const {start,end,preview}=input;
 if(!start||!end||!preview){
  check(false,'MISSING_OBSERVATION');return result();
 }
 check(fresh(start.at,now)&&fresh(end.at,now)&&start.at<end.at&&end.at-start.at<=maxGap,
  'OBSERVATION_TIMING');
 check(token(start.revision)&&start.revision===end.revision,'WORKBOOK_REVISION_MOVED');
 for(const sample of [start,end]){
  const {writers,external,backup}=sample;
  check(sample.release===RELEASE,'RELEASE_MISMATCH');
  check(sample.target===FIXTURE_BOOK,'OBSERVATION_TARGET_MISMATCH');
  check(sample.workspaceDigest===preview.workspaceDigest&&hex(preview.workspaceDigest),'PROTECTED_STATE_CHANGED');
  check(sample.unknownWriteJournal===false,'UNRESOLVED_WRITE');
  // An idle count alone can miss writers not controlled by the repair script.
  check(writers?.basis==='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS','WRITER_BARRIER_UNPROVEN');
  check(writers?.admissionClosed===true&&token(writers?.barrierId)&&
   Number.isSafeInteger(writers?.barrierAt)&&writers.barrierAt<=start.at&&leaves(writers?.until,now),
  'WRITER_BARRIER_INACTIVE');
  check(writers?.active===0&&writers?.outstandingReceipts===0&&writers?.allOwnersAccountedFor===true,
   'WRITER_COMPLETION_UNPROVEN');
  // A shared credential or manual agreement alone cannot distinguish disallowed writes.
  check(external?.basis==='INDEPENDENT_EXCLUSION_RECEIPT'&&external?.inventoryComplete===true&&
   token(external?.inventoryRevision),'EXTERNAL_WRITE_INVENTORY_UNPROVEN');
  check(external?.manualEditorCannotWrite===true&&external?.otherApiWritersCannotWrite===true&&
   external?.sameCredentialBypass===false&&token(external?.receipt)&&leaves(external?.until,now),
  'EXTERNAL_WRITE_EXCLUSION_UNPROVEN');
  for(const lane of lanes){
   const expected=preview.scopes?.[lane];
   check(expected?.rows===SCOPES[lane]&&hex(expected?.digest)&&hex(expected?.rangesDigest),'PREVIEW_SCOPE_UNPROVEN');
   const evidence=has(backup,lane)?backup[lane]:null;
   // Check both input consumption and a separate read; a reference or hash alone isn't protection.
   check(evidence?.mode==='RETENTION_ENFORCED'&&token(evidence?.store)&&token(evidence?.generation)&&
    token(evidence?.object)&&evidence?.repairPrincipalCanReplace===false&&evidence?.repairPrincipalCanDelete===false&&
    leaves(evidence?.retainedUntil,now),'BACKUP_RETENTION_UNPROVEN');
   check(evidence?.sourceTarget===FIXTURE_BOOK&&evidence?.sourceRevision===sample.revision&&
    evidence?.scope===lane&&evidence?.rangesDigest===expected?.rangesDigest&&
    typeof evidence?.bytes==='string'&&evidence.bytes.length>0&&evidence.bytes.length<=1048576&&
    sha(evidence.bytes)===expected?.digest&&evidence?.readOrigin==='INDEPENDENT_READER',
   'BACKUP_READBACK_MISMATCH');
  }
  const a=backup?.ETF14,b=backup?.SNAP23;
  check(a&&b&&(a.store!==b.store||a.object!==b.object),'BACKUP_SCOPE_ALIAS');
 }
 check(equal(start.writers,end.writers),'WRITER_EVIDENCE_MOVED');
 check(equal(start.external,end.external),'EXCLUSION_EVIDENCE_MOVED');
 check(equal(start.backup,end.backup),'BACKUP_EVIDENCE_MOVED');
 return result();
}
