import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {evaluateRecoveryPreflight as check,FIXTURE_BOOK,RELEASE,SCOPES} from './review-recovery-preflight.mjs';

const now=1800000000000;
const digest=x=>createHash('sha256').update(x).digest('hex');
function fixture(){
 const workspaceDigest=digest('protected synthetic state');
 const scopes={},backup={};
 for(const [lane,rows] of Object.entries(SCOPES)){
  const bytes='synthetic before '+lane, rangesDigest=digest('scoped ranges '+lane);
  scopes[lane]={rows,digest:digest(bytes),rangesDigest};
  backup[lane]={object:lane,store:'synthetic-vault',generation:'gen1',sourceTarget:FIXTURE_BOOK,
   sourceRevision:'r1',scope:lane,rangesDigest,bytes,readOrigin:'INDEPENDENT_READER',
   mode:'RETENTION_ENFORCED',repairPrincipalCanReplace:false,repairPrincipalCanDelete:false,retainedUntil:now+86400000};
 }
 const start={at:now-10000,target:FIXTURE_BOOK,release:RELEASE,revision:'r1',workspaceDigest,
  unknownWriteJournal:false,backup,
  writers:{basis:'ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS',admissionClosed:true,barrierId:'sealed-1',
   barrierAt:now-45000,until:now+60000,active:0,outstandingReceipts:0,allOwnersAccountedFor:true},
  external:{basis:'INDEPENDENT_EXCLUSION_RECEIPT',inventoryComplete:true,inventoryRevision:'rev-1',
   manualEditorCannotWrite:true,otherApiWritersCannotWrite:true,sameCredentialBypass:false,receipt:'isolated-canary-1',
   until:now+60000}};
 return {mode:'ISOLATED_FIXTURE',target:FIXTURE_BOOK,preview:{scopes,workspaceDigest},start,
  end:{...structuredClone(start),at:now-5000}};
}
const samples=(x,f)=>{f(x.start);f(x.end);};
const backups=(x,lane,f)=>samples(x,s=>f(s.backup[lane]));
const cases=[
 ['live binding',x=>{x.target='PRODUCTION';},'LIVE_TARGET_FORBIDDEN'],
 ['live mode',x=>{x.mode='OPERATIONS';},'LIVE_TARGET_FORBIDDEN'],
 ['missing read',x=>{delete x.end;},'MISSING_OBSERVATION'],
 ['stale read',x=>{x.start.at=now-121000;},'OBSERVATION_TIMING'],
 ['same read',x=>{x.end.at=x.start.at;},'OBSERVATION_TIMING'],
 ['future read',x=>{x.end.at=now+1;},'OBSERVATION_TIMING'],
 ['wrong phase release',x=>{x.end.release='new release';},'RELEASE_MISMATCH'],
 ['wrong observed target',x=>{x.end.target='OTHER';},'OBSERVATION_TARGET_MISMATCH'],
 ['pending old write',x=>{delete x.start.unknownWriteJournal;},'UNRESOLVED_WRITE'],
 ['observable old write',x=>{x.start.unknownWriteJournal=true;},'UNRESOLVED_WRITE'],
 ['ledger or queue changes',x=>{x.end.workspaceDigest=digest('changed');},'PROTECTED_STATE_CHANGED'],
 ['book version changes',x=>{x.end.revision='r2';},'WORKBOOK_REVISION_MOVED'],
 ['idle does not prove drain',x=>samples(x,s=>{s.writers.basis='IDLE_COUNT';}),'WRITER_BARRIER_UNPROVEN'],
 ['no barrier',x=>samples(x,s=>{s.writers.admissionClosed=false;}),'WRITER_BARRIER_INACTIVE'],
 ['barrier replaced',x=>{x.end.writers.barrierId='sealed-2';},'WRITER_EVIDENCE_MOVED'],
 ['writer still active',x=>samples(x,s=>{s.writers.active=1;}),'WRITER_COMPLETION_UNPROVEN'],
 ['writer receipt missing',x=>samples(x,s=>{s.writers.outstandingReceipts=1;}),'WRITER_COMPLETION_UNPROVEN'],
 ['writer allowlist incomplete',x=>samples(x,s=>{s.writers.allOwnersAccountedFor=false;}),'WRITER_COMPLETION_UNPROVEN'],
 ['owner-only shares',x=>samples(x,s=>{s.external.basis='DRIVE_OWNER_ONLY';}),'EXTERNAL_WRITE_INVENTORY_UNPROVEN'],
 ['API inventory incomplete',x=>samples(x,s=>{s.external.inventoryComplete=false;}),'EXTERNAL_WRITE_INVENTORY_UNPROVEN'],
 ['owner can write',x=>samples(x,s=>{s.external.manualEditorCannotWrite=false;}),'EXTERNAL_WRITE_EXCLUSION_UNPROVEN'],
 ['other API can write',x=>samples(x,s=>{s.external.otherApiWritersCannotWrite=false;}),'EXTERNAL_WRITE_EXCLUSION_UNPROVEN'],
 ['shared owner credential',x=>samples(x,s=>{s.external.sameCredentialBypass=true;}),'EXTERNAL_WRITE_EXCLUSION_UNPROVEN'],
 ['external lease expires',x=>samples(x,s=>{s.external.until=now+29999;}),'EXTERNAL_WRITE_EXCLUSION_UNPROVEN'],
 ['external fence changes',x=>{x.end.external.receipt='isolated-canary-2';},'EXCLUSION_EVIDENCE_MOVED'],
 ['only local drive copy',x=>backups(x,'ETF14',b=>{b.mode='DRIVE_READ_ONLY';}),'BACKUP_RETENTION_UNPROVEN'],
 ['writer can delete backup',x=>backups(x,'SNAP23',b=>{b.repairPrincipalCanDelete=true;}),'BACKUP_RETENTION_UNPROVEN'],
 ['writer can overwrite backup',x=>backups(x,'ETF14',b=>{b.repairPrincipalCanReplace=true;}),'BACKUP_RETENTION_UNPROVEN'],
 ['wrong backup bytes',x=>backups(x,'SNAP23',b=>{b.bytes+='different';}),'BACKUP_READBACK_MISMATCH'],
 ['hash without independent reader',x=>backups(x,'ETF14',b=>{b.readOrigin='WRITER';}),'BACKUP_READBACK_MISMATCH'],
 ['backup generation moved',x=>{x.end.backup.ETF14.generation='gen2';},'BACKUP_EVIDENCE_MOVED'],
 ['backup wrong scope',x=>backups(x,'ETF14',b=>{b.rangesDigest=digest('other');}),'BACKUP_READBACK_MISMATCH'],
 ['missing lane',x=>samples(x,s=>{delete s.backup.ETF14;}),'BACKUP_RETENTION_UNPROVEN'],
 ['backup object shared',x=>backups(x,'SNAP23',b=>{b.object='ETF14';}),'BACKUP_SCOPE_ALIAS'],
 ['preview narrowed',x=>{x.preview.scopes.SNAP23.rows=22;},'PREVIEW_SCOPE_UNPROVEN'],
];
const pass=check(fixture(),now);
assert.deepEqual(pass,{status:'ISOLATED_CRITERIA_MET',reasons:[],liveVerified:false,mayWrite:false});
assert.deepEqual(check(fixture(),NaN).reasons,['OBSERVATION_TIME_UNKNOWN']);
for(const [name,mutate,reason] of cases){
 const x=fixture();mutate(x);
 const r=check(x,now);
 assert.equal(r.status,'HOLD',name);assert(r.reasons.includes(reason),name+': '+r.reasons);
 assert.equal(r.mayWrite,false,name);assert.equal(r.liveVerified,false,name);
 assert(!JSON.stringify(r).includes('synthetic before'),name);
}
console.log('Read-only shared recovery preflight: '+(cases.length+2)+' isolated cases passed.');
