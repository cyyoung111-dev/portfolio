// Offline-only reviewer. This file has no SpreadsheetApp, network, triggers,
// credentials, or live adapter. All mutation applies only to cloned fixtures.
import {createHash} from 'node:crypto';

const counts=Object.freeze({'2026-10-12':2,'2026-10-13':4,'2026-10-27':5,'2026-11-05':6,'2026-12-01':6});
const columns=Object.freeze([3,4,5,7,8,9]); // D,E,F,H,I,J only
const protect=new Set([0,1,2,6,10,11]);
const fixtures=new WeakSet();
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const key=r=>r.date+'|'+r.code;
const round=value=>Number(value.toFixed(2));
const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const rowValues=r=>r.values;

function requireRows(rows){
  if(!Array.isArray(rows)||rows.length!==195)throw Error('SCOPE_SIZE');
  const map=new Map(), ids=new Set(), dateCounts=new Map();
  for(const r of rows){
    if(!r||!Object.hasOwn(counts,r.date)||typeof r.code!=='string'||!/^[A-Z0-9]{6}$/.test(r.code)
       ||!Number.isSafeInteger(r.row)||r.row<2||ids.has(r.row)
       ||!Array.isArray(r.values)||r.values.length!==12||r.values[0]!==r.date||r.values[1]!==r.code
       ||!Array.isArray(r.formulaColumns)||new Set(r.formulaColumns).size!==r.formulaColumns.length
       ||r.formulaColumns.some(i=>!Number.isInteger(i)||i<0||i>11)||map.has(key(r)))
      throw Error('SCOPE_KEYS');
    ids.add(r.row);map.set(key(r),r);dateCounts.set(r.date,(dateCounts.get(r.date)??0)+1);
  }
  if(Object.keys(counts).some(d=>dateCounts.get(d)!==39))throw Error('DATE_COVERAGE');
  return map;
}
function valuesPass(values){
  if(!Array.isArray(values)||values.length!==12||values.slice(3,10).some(v=>typeof v!=='number'||!Number.isFinite(v)))return false;
  const [q,unit,principal,price,value,pnl,pct]=values.slice(3,10);
  return q>0&&principal>0&&price>0&&Math.round(price*q)===value&&value-principal===pnl
    &&round(principal/q)===unit&&round(pnl/principal*100)===pct;
}
function fingerprint(rows){
  return hash(rows.slice().sort((a,b)=>a.row-b.row).map(r=>[r.row,r.date,r.code,r.values,[...r.formulaColumns].sort((a,b)=>a-b)]));
}
function validateIntent(m){
  if(m?.mode!=='ISOLATED_FIXTURE_ONLY'||!Number.isSafeInteger(m.sheetId)||m.sheetId<0
      ||typeof m.operationId!=='string'||!/^fixture-[a-z0-9-]{5,60}$/.test(m.operationId)
      ||[m.ledgerDigest,m.priceDigest,m.beforeDigest,m.afterDigest].some(v=>!sha(v))
      ||!Array.isArray(m.targets)||m.targets.length!==23)throw Error('BAD_INTENT');
  const keys=new Set(), ids=new Set(), dates={};
  for(const r of m.targets){
    if(!r||!Object.hasOwn(counts,r.date)||typeof r.code!=='string'||!/^[A-Z0-9]{6}$/.test(r.code)||keys.has(key(r))
        ||!Number.isSafeInteger(r.row)||r.row<2||ids.has(r.row)
        ||!valuesPass(r.before)||!valuesPass(r.after)
        ||r.before[0]!==r.date||r.before[1]!==r.code||r.after[0]!==r.date||r.after[1]!==r.code
        ||[...protect].some(i=>!same(r.before[i],r.after[i]))||columns.some(i=>Object.is(r.before[i],r.after[i]))
        ||!/^(?:KRX|KRX_OTP|KRX_CONFIRMED_CLOSE|NH_REGULAR_CLOSE)$/.test(r.before[10]))throw Error('INVALID_TARGET');
    keys.add(key(r));ids.add(r.row);dates[r.date]=(dates[r.date]??0)+1;
  }
  if(Object.entries(counts).some(([d,n])=>dates[d]!==n))throw Error('TARGET_COUNTS');
  return hash(m);
}
function applyPlan(rows,m){
  const by=requireRows(rows), patched=new Map(rows.map(r=>[key(r),structuredClone(r)]));
  if(fingerprint(rows)!==m.beforeDigest)throw Error('STALE_SNAPSHOT');
  for(const t of m.targets){
    const r=by.get(key(t));
    if(!r||r.row!==t.row||!same(rowValues(r),t.before)||columns.some(i=>r.formulaColumns.includes(i)))throw Error('PREIMAGE');
    const copy=patched.get(key(t));
    for(const i of columns) copy.values[i]=t.after[i];
  }
  const out=[...patched.values()];
  if(fingerprint(out)!==m.afterDigest)throw Error('AFTER_DIGEST');
  return out;
}
function compensate(current,original,planned,m){
  // Do not overwrite any unanticipated third value, moved row, formula or
  // unrelated change. Leave the verified backup and unresolved journal intact.
  try{
    const observed=requireRows(current), before=requireRows(original), after=requireRows(planned);
    const selected=new Set(m.targets.map(key));
    for(const [k,old] of before){
      const cur=observed.get(k), next=after.get(k);
      if(!cur||cur.row!==old.row||!same(cur.formulaColumns,old.formulaColumns))return null;
      for(let i=0;i<12;i++){
        if(same(cur.values[i],old.values[i]))continue;
        if(!selected.has(k)||!columns.includes(i)||!same(cur.values[i],next.values[i]))return null;
      }
    }
    return structuredClone(original);
  }catch{return null;}
}

export const isolatedScope=counts;
export const snapshotFingerprint=fingerprint;
export const reviewIntentFingerprint=validateIntent;

export function createIsolatedRecoveryFixture(data){
  const w=structuredClone(data);fixtures.add(w);return w;
}

export function runIsolatedSnapshotRecovery(w,manifest,acceptedDigest,fault=''){
  if(!fixtures.has(w))throw Error('LIVE_ADAPTER_NOT_SUPPORTED');
  const r=(status,reason='')=>({status,reason,writes:w.writes||0,restores:w.restores||0,liveWrites:0,deploymentAuthorized:false});
  let intent;
  try{intent=validateIntent(manifest);}catch(e){return r('ABORTED',e.message);}
  if(intent!==acceptedDigest)return r('ABORTED','APPROVED_INTENT_MISMATCH');
  if(w.lock||!w.quiescent)return r('ABORTED','WRITER_OR_EDITOR_ACTIVE');
  w.lock=true;
  try {
    const m=manifest, sourceOk=()=>w.sheetId===m.sheetId&&w.ledgerDigest===m.ledgerDigest&&w.priceDigest===m.priceDigest&&w.quiescent;
    if(!sourceOk())return r('ABORTED','STALE_ORIGINAL_SOURCE');
    const preceding=w.journal;
    if(preceding?.state==='COMMITTED'&&preceding.intent===intent&&fingerprint(w.rows)===m.afterDigest)
      return r('ALREADY_VERIFIED');
    if(preceding&&preceding.state!=='ROLLED_BACK')return r('ABORTED','UNRESOLVED_PREVIOUS_OPERATION');
    let planned;
    try{planned=applyPlan(w.rows,m);}catch(e){return r('ABORTED',e.message);}
    const original=structuredClone(w.rows);
    if(fault==='backup-write')return r('ABORTED','BACKUP_WRITE');
    w.backup=structuredClone(original);
    if(fault==='backup-mismatch')w.backup[0].values[2]+=' corruption';
    if(fingerprint(w.backup)!==m.beforeDigest)return r('ABORTED','BACKUP_VERIFY');
    if(fault==='before-race')w.rows[0].values[2]+=' outside editor';
    if(fault==='before-ledger-race')w.ledgerDigest='changed';
    if(!sourceOk()||fingerprint(w.rows)!==m.beforeDigest)return r('ABORTED','SOURCE_OR_SCOPE_CHANGED_BEFORE_WRITE');
    if(fault==='journal-start')return r('ABORTED','WRITE_JOURNAL_PERSIST');
    w.journal={operationId:m.operationId,intent,state:'WRITING',before:m.beforeDigest,after:m.afterDigest,backup:fingerprint(w.backup)};
    if(w.journal.state!=='WRITING'||w.journal.backup!==m.beforeDigest)return r('ABORTED','WRITE_JOURNAL_READBACK');

    // This is a memory fixture, not a Sheet. The production adapter would
    // need an atomic numeric batch under a writer/editor barrier and a fresh
    // original readback; no adapter is installed or reachable here.
    if(fault!=='write-rejected'){
      w.writes=(w.writes??0)+1;
      if(['partial-write','restore-unavailable','restore-readback-bad'].includes(fault)){
        const selected=new Map(planned.map(x=>[key(x),x]));
        const first=key(m.targets[0]);
        w.rows=w.rows.map(x=>key(x)===first?selected.get(first):x);
      }else w.rows=structuredClone(planned);
    }
    if(fault==='other-cell-race')w.rows[0].values[2]+=' unrelated third value';
    if(fault==='target-cell-race')w.rows.find(x=>key(x)===key(m.targets[0])).values[3]+=0.25;
    if(fault==='after-price-race')w.priceDigest='changed';
    if(!['write-rejected','full-write-response-lost','commit-journal','postread-unavailable','restore-unavailable','restore-readback-bad'].includes(fault)
      &&sourceOk()&&fingerprint(w.rows)===m.afterDigest){
      w.journal={...w.journal,state:'COMMITTED'};
      return r('VERIFIED');
    }
    if(fault==='postread-unavailable'||!sourceOk())return r('BLOCKED','READBACK_UNVERIFIED_BACKUP_RETAINED');
    // A lost response is not a reason to repeat the write. Accept only an
    // exact, current, independently re-read finished write under the barrier.
    if(fault==='full-write-response-lost'&&fingerprint(w.rows)===m.afterDigest){
      w.journal={...w.journal,state:'COMMITTED'};
      return r('VERIFIED','WRITE_ACK_RECOVERED_BY_READBACK');
    }
    const restored=compensate(w.rows,original,planned,m);
    if(!restored||!w.backup||fingerprint(w.backup)!==m.beforeDigest)return r('BLOCKED','CONFLICT_BACKUP_RETAINED');
    if(fault==='restore-unavailable')return r('BLOCKED','RESTORE_UNVERIFIED_BACKUP_RETAINED');
    if(fingerprint(w.rows)!==m.beforeDigest){w.rows=restored;w.restores=(w.restores??0)+1;}
    if(fault==='restore-readback-bad'||!sourceOk()||fingerprint(w.rows)!==m.beforeDigest)return r('BLOCKED','RESTORE_UNVERIFIED_BACKUP_RETAINED');
    w.journal={...w.journal,state:'ROLLED_BACK'};
    return r('ROLLED_BACK',fault==='write-rejected'?'WRITE_REJECTED':'POSTWRITE_VERIFICATION_FAILED');
  }finally{w.lock=false;}
}
