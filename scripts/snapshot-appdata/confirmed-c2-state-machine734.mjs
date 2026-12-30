// C2 structural reference implementation. Pure planning/reducer only.
// No production approval issuance, provider calls, pointer writes or financial
// mutations. The production adapter must independently verify grants, evidence,
// secure locks, current head, and actual readback before invoking transitions.
import {createHash} from 'node:crypto';
const clone=v=>structuredClone(v),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),int=Number.isSafeInteger;
const canon=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const hash=v=>createHash('sha256').update(canon(v)).digest('hex'),same=(a,b)=>canon(a)===canon(b);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const assert=(ok,why)=>{if(!ok)throw Error('C2_'+why)};
const key=r=>hash([r.date,r.asset,r.provider,r.method,r.contractSha,r.calendarSha,r.valuationDate]);
function sourceSpec(r){
 assert(day(r.date)&&day(r.valuationDate)&&r.valuationDate<=r.date&&typeof r.asset==='string'&&r.asset&&typeof r.provider==='string'&&r.provider&&
  ['TRADE_CLOSE','NAV_APPLIED','FX_TRADE_MAR','FX_APPLIED_FIXING'].includes(r.method)&&hex(r.contractSha)&&hex(r.calendarSha)&&
  ['OPEN','NO_PUBLICATION','CLOSED','UNKNOWN'].includes(r.calendar)&&int(r.firstCheckAt)&&int(r.lastCheckAt)&&r.firstCheckAt<r.lastCheckAt,'SPEC');
 assert(r.method!=='TRADE_CLOSE'&&r.method!=='FX_TRADE_MAR'||r.date===r.valuationDate,'TRADE_DATE');
 assert(r.method!=='FX_APPLIED_FIXING'||r.valuationDate<r.date,'FIXING_DATE');
 return {...r,key:key(r)};
}
function verifiedGrant(ctx){
 const g=ctx?.verifyGrant?.(ctx.grantRef);
 assert(g&&g.scope==='C2_EXACT_DATED_OBLIGATIONS_734'&&hex(g.sha)&&int(g.notBefore)&&int(g.expiresAt)&&
  int(ctx.now)&&ctx.now>=g.notBefore&&ctx.now<g.expiresAt&&Array.isArray(g.sourceKeys)&&Array.isArray(g.finalizeDates)&&
  new Set(g.sourceKeys).size===g.sourceKeys.length&&new Set(g.finalizeDates).size===g.finalizeDates.length,'AUTHORITY');
 return g;
}
function sourceDue(s,ctx,g){return s.spec.calendar==='OPEN'&&g.sourceKeys.includes(s.spec.key)&&s.status!=='VERIFIED'&&s.status!=='ACCESS_DENIED'&&
 ctx.now>=s.nextDue;}
function ready(s){return s.status==='VERIFIED'&&hex(s.evidence?.rawSha)&&hex(s.evidence?.valueSha)&&hex(s.evidence?.receiptSha);}
function currentBasis(state,date,finance){
 const d=state.days[date];assert(d&&d.sources.every(k=>ready(state.sources[k])),'SOURCE_NOT_READY');
 assert(['ledgerSha','positionSha','unitsSha','manifestSha','headSha'].every(k=>hex(finance?.[k]))&&typeof finance.calcVersion==='string','FINANCE');
 return {date,sourceBasisSha:hash(d.sources.map(k=>[k,state.sources[k].evidence.valueSha,state.sources[k].evidence.sourceDate]).sort()),
  ledgerSha:finance.ledgerSha,positionSha:finance.positionSha,unitsSha:finance.unitsSha,calcVersion:finance.calcVersion};
}
export function createState(specs,dates){
 assert(Array.isArray(specs)&&specs.length<=1000&&Array.isArray(dates)&&dates.length>0&&new Set(dates).size===dates.length&&dates.every(day),'INIT');
 const sources={},days={};
 for(const date of [...dates].sort())days[date]={sources:[],phase:'WAITING_SOURCE'};
 for(const input of specs){const r=sourceSpec(input);assert(days[r.date]&&!sources[r.key],'DUPLICATE');sources[r.key]={spec:r,status:r.calendar==='OPEN'?'WAITING':'CALENDAR_HOLD',nextDue:r.firstCheckAt};days[r.date].sources.push(r.key);}
 for(const d of Object.values(days)){assert(d.sources.length>0,'EMPTY_DATE');d.sources.sort();}
 return {schema:'C2_REFERENCE_ONLY',revision:0,sources,days,writer:null,raw:{captureSha:null,anchorSha:null,roots:[],inventory:[],objects:{},restore:null}};
}
export function plan(state,ctx){
 let g=null;try{g=verifiedGrant(ctx)}catch(_){}
 const sources=Object.values(state.sources).filter(s=>g&&sourceDue(s,ctx,g)).sort((a,b)=>a.nextDue-b.nextDue||a.spec.key.localeCompare(b.spec.key)).map(s=>({key:s.spec.key,date:s.spec.date,kind:'SOURCE_ONLY',overdue:ctx.now>=s.spec.lastCheckAt}));
 const date=Object.keys(state.days).sort().find(d=>state.days[d].phase!=='VERIFIED');
 let finance=null;
 if(date&&state.days[date].phase==='WRITE_UNCERTAIN')finance={date,kind:'RECONCILE_ONLY'};
 else if(date&&state.days[date].phase==='COMMITTED')finance={date,kind:'READBACK_ONLY'};
 else if(date&&g&&state.days[date].phase==='PREPARED'&&g.sha===state.days[date].intent.grantSha)finance={date,kind:'RESUME_PREPARED_ONLY'};
 else if(date&&state.days[date].phase==='PREPARED'&&g&&g.finalizeDates.includes(date))finance={date,kind:'REVIEW_PREPARED_ONLY'};
 else if(date&&g&&g.finalizeDates.includes(date)&&state.days[date].sources.every(k=>ready(state.sources[k]))&&!state.writer)finance={date,kind:'PREPARE_ONLY'};
 // Sources can be collected even when an earlier date's final publication is
 // outside the active grant: no work is silently discarded or acknowledged.
 return {sources,finance,authorityState:g?'REVIEWED_SCOPE':'AUTHORITY_HELD',publicationAuthorized:false,writerOpen:false};
}
export function observe(state,sourceKey,observationRef,ctx){
 const g=verifiedGrant(ctx),s=state.sources[sourceKey];assert(s&&g.sourceKeys.includes(sourceKey)&&ctx.now>=s.spec.firstCheckAt,'SOURCE_SCOPE');
 const e=ctx.verifyObservation?.(observationRef,s.spec);
 assert(e&&hex(e.receiptSha)&&int(e.observedAt)&&e.observedAt<=ctx.now&&e.observedAt>=s.spec.firstCheckAt&&e.key===sourceKey,'OBSERVATION');
 assert(s.status!=='ACCESS_DENIED','ACCESS_DENIED');
 const n=clone(state),t=n.sources[sourceKey];
 if(e.kind==='EXACT'){
  assert(e.sourceDate===s.spec.date&&e.valuationDate===s.spec.valuationDate&&e.provider===s.spec.provider&&e.method===s.spec.method&&e.contractSha===s.spec.contractSha&&hex(e.rawSha)&&hex(e.valueSha),'EXACT');
  if(ready(s)){assert(s.evidence.valueSha===e.valueSha,'CORRECTION_REQUIRES_REVIEW');return state;}
  t.status='VERIFIED';t.evidence={receiptSha:e.receiptSha,rawSha:e.rawSha,valueSha:e.valueSha,sourceDate:e.sourceDate};
 }else if(e.kind==='APPROVED_CARRY'){
  assert(['CLOSED','NO_PUBLICATION'].includes(s.spec.calendar)&&e.sourceDate<s.spec.date&&day(e.sourceDate)&&e.provider===s.spec.provider&&e.contractSha===s.spec.contractSha&&hex(e.rawSha)&&hex(e.valueSha)&&hex(e.carryPolicySha),'CARRY');
  if(ready(s)){assert(s.evidence.valueSha===e.valueSha&&s.evidence.sourceDate===e.sourceDate,'CORRECTION_REQUIRES_REVIEW');return state;}
  t.status='VERIFIED';t.evidence={receiptSha:e.receiptSha,rawSha:e.rawSha,valueSha:e.valueSha,sourceDate:e.sourceDate};
 }else{
  const retry={NOT_PUBLISHED:1200000,TEMPORARY:3600000,RATE_LIMIT:7200000,ACCESS_DENIED:null};
  assert(Object.hasOwn(retry,e.kind)&&s.spec.calendar==='OPEN'&&!ready(s)&&ctx.now>=s.nextDue,'WAIT');
  t.status=e.kind;t.nextDue=retry[e.kind]===null?Number.MAX_SAFE_INTEGER:ctx.now+retry[e.kind];t.lastObservationSha=e.receiptSha;
 }
 n.revision++;return n;
}
export function prepare(state,date,finance,ctx){
 const g=verifiedGrant(ctx),p=plan(state,ctx);assert(p.finance?.kind==='PREPARE_ONLY'&&p.finance.date===date&&g.finalizeDates.includes(date)&&finance.singleWriter===true&&finance.pending===false,'PREPARE');
 const basis=currentBasis(state,date,finance),n=clone(state);
 const intent={id:hash(basis),basis,headSha:finance.headSha,manifestSha:finance.manifestSha,grantSha:g.sha,revision:state.revision};
 n.days[date].phase='PREPARED';n.days[date].intent=intent;n.writer={date,id:intent.id,phase:'PREPARED'};n.revision++;
 return n;
}
// A prepared intent never opened a Writer. A new exact grant may replace it
// only after verifying the durable checkpoint, unchanged head and no pending
// or committed journal. An uncertain write cannot use this path.
export function reprepare(state,date,finance,ctx){
 const g=verifiedGrant(ctx),d=state.days[date];
 assert(d?.phase==='PREPARED'&&state.writer?.id===d.intent.id&&g.finalizeDates.includes(date)&&finance.singleWriter===true&&finance.pending===false&&finance.headSha===d.intent.headSha&&
  ctx.verifyNeverStarted?.(d.intent,state.revision)===true,'REPREPARE_PROOF');
 const basis=currentBasis(state,date,finance);assert(same(basis,d.intent.basis)&&finance.manifestSha===d.intent.manifestSha,'REPREPARE_DRIFT');
 const n=clone(state);n.days[date].intent={...d.intent,grantSha:g.sha,revision:state.revision};n.revision++;return n;
}
export function startWrite(state,date,head,ctx){
 const g=verifiedGrant(ctx),d=state.days[date];assert(d?.phase==='PREPARED'&&state.writer?.id===d.intent.id&&g.sha===d.intent.grantSha&&head===d.intent.headSha&&ctx.verifyWriterFence?.(d.intent)===true,'FENCE');
 const n=clone(state);n.writer.phase='WRITE_UNCERTAIN';n.days[date].phase='WRITE_UNCERTAIN';n.revision++;return n;
}
export function recordCommit(state,date,receiptRef,ctx){
 const d=state.days[date];assert(d?.phase==='WRITE_UNCERTAIN'&&state.writer?.id===d.intent.id,'COMMIT_STATE');
 // Reconciliation is allowed after the grant expired; it permits no new write.
 const r=ctx.verifyCommit?.(receiptRef,d.intent);assert(r&&r.intentId===d.intent.id&&r.date===date&&hex(r.receiptSha)&&hex(r.headSha)&&hex(r.rowsSha),'COMMIT_PROOF');
 const n=clone(state);n.days[date].phase='COMMITTED';n.days[date].commit=r;n.writer.phase='COMMITTED';n.revision++;return n;
}
export function recordReadback(state,date,ref,ctx){
 const d=state.days[date];assert(d?.phase==='COMMITTED'&&state.writer?.id===d.intent.id,'READBACK_STATE');
 const r=ctx.verifyTerminal?.(ref,d.commit);assert(r&&r.intentId===d.intent.id&&r.date===date&&r.rowsSha===d.commit.rowsSha&&r.headSha===d.commit.headSha&&hex(r.receiptSha),'READBACK_PROOF');
 const n=clone(state);n.days[date].phase='VERIFIED';n.days[date].terminal=r;n.writer=null;n.revision++;return n;
}
// The RAW inventory is independent of the financial write claim. Every root
// points to SHA-addressed graph nodes; checkpoint one verified node at a time.
export function captureRaw(state,captureRef,ctx){
 const p=ctx.verifyRawCapture?.(captureRef);
 assert(p&&hex(p.captureSha)&&hex(p.anchorSha)&&Array.isArray(p.roots)&&Array.isArray(p.inventory)&&p.roots.every(hex)&&p.inventory.every(hex)&&new Set(p.roots).size===p.roots.length&&new Set(p.inventory).size===p.inventory.length,'RAW_CAPTURE');
 const n=clone(state),r=n.raw;if(r.captureSha!==p.captureSha||r.anchorSha!==p.anchorSha){r.captureSha=p.captureSha;r.anchorSha=p.anchorSha;r.roots=p.roots;r.inventory=p.inventory;r.restore=null;n.revision++;}else{assert(same(r.roots,p.roots)&&same(r.inventory,p.inventory),'RAW_CAPTURE_DRIFT');return state;}
 return n;
}
function closure(r){
 const visited=new Set(),missing=new Set(),queue=[...r.roots,...r.inventory];for(let i=0;i<queue.length;i++){
  const sha=queue[i];if(visited.has(sha))continue;assert(visited.size<12000,'RAW_GRAPH_BOUND');visited.add(sha);
  const p=r.objects[sha];if(!p||p.status!=='VERIFIED'){missing.add(sha);continue;}queue.push(...p.edges);
 }
 return {nodes:[...visited].sort(),missing:[...missing].sort()};
}
export function planRaw(state,limit=2){
 assert(int(limit)&&limit>0&&limit<=24,'RAW_BUDGET');const r=state.raw;assert(r.captureSha,'RAW_CAPTURE');
 const g=closure(r);
 return {copy:g.missing.slice(0,limit),missing:g.missing.length,verifiedNodes:g.nodes.length-g.missing.length,restoreRequired:g.missing.length===0&&!r.restore,complete:g.missing.length===0&&!!r.restore};
}
export function archiveRaw(state,sha,ref,ctx){
 const r=state.raw;assert(closure(r).missing.includes(sha),'RAW_SCOPE');
 const p=ctx.verifyArchivedObject?.(ref,sha);assert(p&&p.sha===sha&&hex(p.receiptSha)&&typeof p.version==='string'&&/^\d+$/.test(p.version)&&Array.isArray(p.edges)&&p.edges.every(hex)&&new Set(p.edges).size===p.edges.length,'RAW_PROOF');
 const n=clone(state);n.raw.objects[sha]={...p,status:'VERIFIED'};n.raw.restore=null;n.revision++;return n;
}
export function invalidateRaw(state,sha,versionRef,ctx){
 const p=state.raw.objects[sha];assert(p?.status==='VERIFIED','RAW_DRIFT_SCOPE');
 const v=ctx.verifyObjectVersion?.(versionRef,p);assert(v&&v.sha===sha&&typeof v.version==='string','RAW_VERSION');
 if(v.version===p.version)return state;
 const n=clone(state);n.raw.objects[sha].status='DRIFT';n.raw.restore=null;n.revision++;return n;
}
export function restoreRaw(state,ref,ctx){
 const r=state.raw,g=closure(r);assert(g.missing.length===0,'RAW_INCOMPLETE');
 const proof=ctx.verifyRawRestore?.(ref,{captureSha:r.captureSha,anchorSha:r.anchorSha,nodes:g.nodes});
 assert(proof&&proof.captureSha===r.captureSha&&proof.anchorSha===r.anchorSha&&same(proof.nodes,g.nodes)&&hex(proof.receiptSha),'RAW_RESTORE');
 const n=clone(state);n.raw.restore={receiptSha:proof.receiptSha};n.revision++;return n;
}
