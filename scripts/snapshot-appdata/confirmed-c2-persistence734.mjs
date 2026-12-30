// C2 reference persistence protocol: deliberately independent of production GAS.
// Ports MUST provide authenticated immutable records and atomic compare-and-swap
// under the existing owner lock; every operation uses only a specific lane.
import {createHash} from 'node:crypto';
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export const digest=v=>createHash('sha256').update(canonical(v)).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),lanes=['source','finance','raw'];
const fail=why=>{throw Error('C2_PORT_'+why)};
const validHead=h=>h&&Number.isSafeInteger(h.revision)&&h.revision>=0&&hex(h.ref)&&Number.isSafeInteger(h.nextDue)&&['CLEAN','DIRTY','RECONCILE'].includes(h.phase);
const identity=x=>digest(x);
function batch(io){
 const b=io.readHeads();
 if(!b||!hex(b.controlSha)||!lanes.every(l=>validHead(b[l])))fail('HEAD');
 return b;
}
// A future due hint may suppress work only while its authenticated manifest,
// control and producer-generation are current. Changed generation always wakes
// the lane. An absent/corrupt head is not an idle result.
export function tick(io,now){
 const b=batch(io);
 if(!Number.isSafeInteger(now))fail('TIME');
 const tasks=lanes.filter(l=>{
  const h=b[l];const current=io.verifyHead(l,h,b.controlSha);
  if(current!==true)return true;
  return h.phase!=='CLEAN'||h.nextDue<=now;
 });
 return {heads:b,tasks};
}
export function readLane(io,lane,head){
 if(!lanes.includes(lane)||!validHead(head))fail('LANE');
 const body=io.readImmutable(lane,head.ref);
 if(!body||identity(body)!==head.ref||body.lane!==lane||body.revision!==head.revision)fail('RECORD');
 return body;
}
// Immutable payload is written first; a competing producer can only leave an
// unreferenced harmless record. Compare exact lane head and control binding;
// never hold the owner lock during Drive/network work.
export function publishLane(io,lane,expected,nextBody,nextDue,phase,controlSha){
 if(!lanes.includes(lane)||!validHead(expected)||!Number.isSafeInteger(nextDue)||!hex(controlSha)||
    nextBody.lane!==lane||nextBody.revision!==expected.revision+1||!['CLEAN','DIRTY','RECONCILE'].includes(phase))fail('PUBLISH');
 const ref=identity(nextBody),next={revision:nextBody.revision,ref,nextDue,phase};
 io.putImmutable(lane,ref,nextBody);
 if(identity(io.readImmutable(lane,ref))!==ref)fail('IMMUTABLE_READBACK');
 let accepted=false;
 try{accepted=io.casHead(lane,expected,next,controlSha)===true}catch(_){}
 const observed=batch(io);
 if(identity(observed[lane])===identity(next)&&observed.controlSha===controlSha)return {kind:'COMMITTED_READBACK',head:next};
 if(accepted)fail('CAS_UNCERTAIN');
 return {kind:'REPLAN',head:observed[lane]};
}
// Only a committed and read-back claim authorizes the adapter to enter its
// separately verified Writer. An existing uncertain intent never issues a
// second claim. Actual writer fence/journal checks still belong to the owner port.
export function claimFinance(io,expected,state,intent,controlSha,now){
 if(state.lane!=='finance'||identity(state)!==expected.ref||state.intent||!hex(intent.id)||!hex(intent.grantSha)||!hex(intent.attemptId)||
   !Number.isSafeInteger(now)||!Number.isSafeInteger(intent.expiresAt)||now>=intent.expiresAt||
   io.verifyFreshAttempt(intent.attemptId)!==true||io.verifyFinanceEntry(intent,controlSha,now)!==true)fail('CLAIM');
 const result=publishLane(io,'finance',expected,{...state,revision:state.revision+1,intent:{...intent,phase:'WRITE_UNCERTAIN'}},now,'RECONCILE',controlSha);
 // The unique caller claim is consumed once; a restart only reconciles.
 return {...result,mayEnterWriter:result.kind==='COMMITTED_READBACK'&&io.consumeFreshAttempt(intent.attemptId)===true};
}
export function reconcileFinance(io,expected,state,receipt,controlSha,now){
 if(state.lane!=='finance'||identity(state)!==expected.ref||state.intent?.phase!=='WRITE_UNCERTAIN'||io.verifyTerminal(state.intent,receipt)!==true)fail('RECONCILE');
 return publishLane(io,'finance',expected,{...state,revision:state.revision+1,intent:null,lastReceipt:receipt},now,'CLEAN',controlSha);
}
