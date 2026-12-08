// Isolated process policy. No scheduler, cloud adapters, or production wiring.
const sig=/^[a-f0-9]{64}$/, civil=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
/**
 * Atomic compare/advance requires one writer exclusion covering every mutation
 * path, plus readback of the exact range. Google ScriptLock alone is not that
 * attestation. Acknowledgment loss occurs between writeRange and advance.
 */
export async function resumeOneDate(io){
  return io.withExclusive(async lease=>{
    const q=await io.readExactQueue(lease);
    if(!q)return 'IDLE';
    if(!civil(q.day)||!sig.test(q.source)||!sig.test(q.before)||!sig.test(q.after)||q.before===q.after||
      !sig.test(q.seal)||!Number.isSafeInteger(q.epoch)||q.epoch<0)return 'INVALID_CHECKPOINT';
    const current=()=>io.confirmBinding({lease,queue:q});
    if(!await current()||!await io.confirmIndependentBackup({lease,queue:q}))return 'UNVERIFIED';
    const actual=await io.readExactRange({lease,queue:q});
    if(!await current())return 'SOURCE_CHANGED';
    if(actual===q.after) {
      if(!await io.compareAndAdvance({lease,queue:q,readback:actual}))return 'UNVERIFIED';
      return 'RESUMED_WITHOUT_REWRITE';
    }
    if(actual!==q.before)return 'CONFLICT_NO_WRITE';
    if(!await io.canStartBoundedWrite({lease,queue:q})||!await current())return 'PENDING_NO_WRITE';
    await io.writeExactRange({lease,queue:q,expectedBefore:actual});
    const observed=await io.readExactRange({lease,queue:q});
    if(observed!==q.after||!await current())return 'WRITE_UNVERIFIED_NO_ADVANCE';
    if(!await io.compareAndAdvance({lease,queue:q,readback:observed}))return 'UNVERIFIED';
    return 'WROTE_AND_VERIFIED';
  });
}
