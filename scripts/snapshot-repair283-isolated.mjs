import {createHash} from 'node:crypto';

const C=[3,4,5,7,8,9]; // D:F and H:J only. Never replace ranges A:L.
const N=283, D=64, K=6, LEASE=70_000;
const MIN='2026-09-30',MAX='2026-12-02';
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const canonical=x=>Array.isArray(x)?x.map(canonical):x!==null&&typeof x==='object'?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const json=x=>JSON.stringify(canonical(x));
export const digest=x=>createHash('sha256').update(json(x),'utf8').digest('hex');
const same=(a,b)=>json(a)===json(b);
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const need=(ok,code)=>{if(!ok)throw Error(code)};
const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
  !Number.isNaN(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const label=/^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/;
const code=c=>typeof c==='string'&&c.length<=30&&label.test(c)&&(!/^\d+$/.test(c)||c.length===6);
const rowsort=a=>a.slice().sort((j,k)=>j.row-k.row);
function values([q,u,c,p,v,l,r],price) {
  const val=Math.round(q*price),pnl=val-c;
  return [q,u,c,p,v,l,r].every(finite)&&q>0&&c>=0&&
    u===+(c/q).toFixed(2)&&p===+(v/q).toFixed(2)&&
    v===val&&l===pnl&&r===(c>0?+(pnl/c*100).toFixed(2):0);
}
export function verifyPlan(m){
  need(m?.kind==='snapshot-scoped-283-v1'&&typeof m.workbook==='string'&&m.workbook.length>=20&&
    Number.isSafeInteger(m.sheet)&&m.sheet>0&&hex(m.ledgerRevision)&&hex(m.releaseDigest)&&
    hex(m.untouchedDigest)&&Array.isArray(m.targets)&&m.targets.length===N,'SCOPE');
  const seen=new Set(), rowIds=new Set(), days=new Set(), codes=new Set();
  for(const x of m.targets){
    const {day,key,row,before,after,price}=x;
    need(date(day)&&day>=MIN&&day<=MAX&&code(key)&&Number.isSafeInteger(row)&&row>=2&&row<=50000&&
      !rowIds.has(row)&&!seen.has(day+'|'+key),'TARGET_ID');
    rowIds.add(row);seen.add(day+'|'+key);days.add(day);codes.add(key);
    need(price&&date(price.day)&&price.day<=day&&finite(price.raw)&&price.raw>0&&typeof price.source==='string'&&
      /^(KRX|NH_REGULAR_CLOSE|YAHOO_KRX_BASELINE_VERIFIED_CLOSE)$/.test(price.source)&&Array.isArray(before)&&
      Array.isArray(after)&&before.length===12&&after.length===12&&before[0]===day&&before[1]===key&&
      before[10]===(price.day===day?price.source:price.source+'_CARRY@'+price.day)&&
      Number.isSafeInteger(price.row)&&price.row>=2&&price.row<=50000,'PRICE');
    const won=Math.round(price.raw);
    need(before[6]===won&&[0,1,2,6,10,11].every(i=>same(before[i],after[i]))&&
      values(before.slice(3,10),won)&&values(after.slice(3,10),won)&&
      (before[3]!==after[3]||before[5]!==after[5]),'NUMERIC_OR_UNRELATED');
  }
  need(days.size===D&&codes.size===K,'SCOPE');
  return rowsort(m.targets);
}
export const sameState=(obs,m,targets)=>{
  need(obs&&obs.workbook===m.workbook&&obs.sheet===m.sheet&&obs.ledgerRevision===m.ledgerRevision&&
    obs.releaseDigest===m.releaseDigest&&obs.untouchedDigest===m.untouchedDigest&&
    Array.isArray(obs.rows)&&Array.isArray(obs.prices)&&Array.isArray(obs.identityRows)&&
    obs.rows.length===N&&obs.prices.length===N&&obs.identityRows.length===N,'SOURCE_MOVED');
  const rows=rowsort(obs.rows), prices=rowsort(obs.prices), ids=rowsort(obs.identityRows);
  let before=0,after=0;
  for(let i=0;i<N;i++){
    const t=targets[i],r=rows[i],p=prices[i],id=ids[i];
    need(id?.row===t.row&&id?.day===t.day&&id?.key===t.key&&id?.uniqueInSheet===true&&
      r?.row===t.row&&Array.isArray(r.formulaCols)&&r.formulaCols.every(n=>!C.includes(n))&&
      p?.row===t.row&&p.uniqueEffectiveSource===true&&p.currency==='KRW'&&same(p.price,t.price),'PREIMAGE_OR_PRICE');
    if(same(r.values,t.before))before++;
    else if(same(r.values,t.after))after++;
    else throw Error('UNEXPECTED_VALUES');
  }
  return before===N?'BEFORE':after===N?'AFTER':'MIXED';
};
const edits=(sheet,rows,side)=>rows.flatMap(t=>{
  const req=(start,cols)=>({updateCells:{start:{sheetId:sheet,rowIndex:t.row-1,columnIndex:start},
    rows:[{values:cols.map(i=>({userEnteredValue:{numberValue:t[side][i]}}))}],fields:'userEnteredValue'}});
  return [req(3,C.slice(0,3)),req(7,C.slice(3))];
});
const out=(status,reason,changes=0)=>({status,reason,changes,liveAuthorized:false});
export async function runIsolated283(port,approve,manifest) {
  // This entry point deliberately cannot open a live workbook. The production
  // port and admission proof must be reviewed and authorized independently.
  if(port?.mode!=='ISOLATED_FIXTURE'||!String(manifest?.workbook).startsWith('fixture-'))return out('BLOCKED','LIVE_TARGET_FORBIDDEN');
  let lock=null,attempt=false,stage='APPLY',intent=null;
  try {
    const targets=verifyPlan(manifest);
    intent=digest(manifest);
    lock=await port.tryExclusive();
    need(lock,'LOCK_BUSY');
    const guard=async (minimum=LEASE)=>{
      const e=await port.getEvidence(lock);
      const n=port.now();
      need(e?.lock===lock&&e.intent===intent&&e.book===manifest.workbook&&e.sheet===manifest.sheet&&
        e.releaseDigest===manifest.releaseDigest&&finite(e.until)&&e.until-n>=minimum&&
        e.basis==='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'&&e.active===0&&e.outstanding===0&&
        e.independentExclusion===true&&e.noSameCredentialBypass===true&&e.ledgerFenceClear===true&&e.barrierId,
        'EXCLUSIVE_UNPROVEN');
      return {id:e.barrierId,expires:e.until};
    };
    const gate=await guard();
    const stableGate=async min=>{const g=await guard(min);need(same(g,gate),'GATE_MOVED');};
    need((await port.readJournal())===null,'JOURNAL_EXISTS');
    const capture=async ()=>sameState(await port.capture(targets),manifest,targets);
    need(await capture()==='BEFORE','PREIMAGE_NOT_BEFORE');
    const protectedValues=targets.map(t=>[t.row,t.before]);
    const expectedBackup=digest(protectedValues);
    const b=await port.readIndependentBackup(intent);
    need(b?.intent===intent&&b.workbook===manifest.workbook&&b.sheet===manifest.sheet&&
      b.ledgerRevision===manifest.ledgerRevision&&b.retained===true&&b.independent===true&&
      b.writerCanModify===false&&b.writerCanDelete===false&&b.until>=gate.expires&&
      b.digest===expectedBackup&&digest(b.payload)===expectedBackup,'BACKUP_UNVERIFIED');
    await stableGate(LEASE);
    need(await capture()==='BEFORE','PREIMAGE_MOVED');
    need(approve?.intent===intent&&approve?.apply===true&&approve?.revertOnVerifiedFailure===true&&
      approve.until>=gate.expires,'APPROVAL_UNVERIFIED');
    need(await port.consumeOnce(approve,intent)&&await port.isConsumed(intent),'APPROVAL_NOT_CONSUMED');
    const mark=async phase=>{
      const j={intent,phase,backupDigest:expectedBackup,barrier:gate.id};
      await port.writeJournal(j);
      need(same(await port.readJournal(),j),'JOURNAL_READBACK');
    };
    await mark('WRITING');
    await stableGate(LEASE);
    attempt=true;
    const result=await port.batch(edits(manifest.sheet,targets,'after'));
    const a=await capture(),b2=await capture();
    need(a===b2&&a==='AFTER','APPLY_READBACK_UNKNOWN');
    await stableGate(25_000);
    need(result?.status==='COMMITTED','AMBIGUOUS_COMMIT');
    const days=[...new Set(targets.map(t=>t.day))].sort();
    const final=await port.verifyAndAcknowledgeAffectedDays({intent,days,lock});
    if(final?.status==='VERIFIED'&&final.intent===intent&&same(final.days,days)){
      await stableGate(1_000);await mark('VERIFIED');return out('VERIFIED','APPLY_READBACK',N);
    }
    // Only an affirmative downstream failure with no cache-revision mutation
    // permits compensation. Unknown receipts retain the journal and backup.
    need(final?.status==='REVERT_REQUIRED'&&final.intent===intent&&same(final.days,days)&&
      final.noRevisionMutation===true,'REVISION_UNVERIFIED');
    const rollbackBackup=await port.readIndependentBackup(intent);
    need(same(b,rollbackBackup)&&await capture()==='AFTER','ROLLBACK_PRECONDITION');
    await mark('ROLLING_BACK');
    await stableGate(45_000);
    stage='ROLLBACK';
    const revert=await port.batch(edits(manifest.sheet,targets,'before'));
    const r=await capture(),s=await capture();
    await stableGate(1_000);
    need(revert?.status==='COMMITTED'&&r==='BEFORE'&&s==='BEFORE','ROLLBACK_READBACK_UNKNOWN');
    await mark('ROLLED_BACK');
    return out('ROLLED_BACK','EXACT_PREIMAGE_RESTORED',0);
  }catch(err){
    // Durable journal is intentional; do not clear, retry, or emit row data.
    const reason=/^[A-Z_]{3,48}$/.test(err?.message??'')?err.message:'ISOLATED_ADAPTER_ERROR';
    return out(attempt?'HOLD_'+stage:'BLOCKED',reason);
  }finally{if(lock)await port.releaseExclusive(lock);}
}
