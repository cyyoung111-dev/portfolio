import assert from 'node:assert/strict';import {test} from 'node:test';import {createHash} from 'node:crypto';
import * as c from './confirmed-c2-state-machine734.mjs';
const h=s=>createHash('sha256').update(String(s)).digest('hex'),date='2026-12-30',prev='2026-12-29',at=(hm,d=date)=>Date.parse(d+'T'+hm+':00+09:00');
function fixture(){
 const spec=(d,asset,provider,method,valuationDate,first)=>({date:d,asset,provider,method,valuationDate,calendar:'OPEN',contractSha:h(provider+'contract'),calendarSha:h(provider+d),firstCheckAt:at(first,d),lastCheckAt:at('23:59',date)});
 const specFor=d=>[...Array.from({length:37},(_,i)=>spec(d,'KR'+i,'NH','TRADE_CLOSE',d,'16:00')),spec(d,'F00001','Hanwha','NAV_APPLIED',d,'06:00'),spec(d,'F00002','KB','NAV_APPLIED',d,'06:00'),spec(d,'USD','KMB','FX_TRADE_MAR',d,'16:00')];
 let state=c.createState([...specFor(prev),...specFor(date)],[prev,date]),ctx={now:at('07:15'),grantRef:'fixture',verifyGrant:()=>grant,verifyObservation:(ref)=>ref};
 const keys=d=>Object.keys(state.sources).filter(k=>state.sources[k].spec.date===d);
 let grant={scope:'C2_EXACT_DATED_OBLIGATIONS_734',sha:h('current grant'),notBefore:at('06:00'),expiresAt:at('23:59'),sourceKeys:keys(date),finalizeDates:[date]};
 const evidence=(k,kind='EXACT',patch={})=>{const s=state.sources[k].spec;return {key:k,kind,receiptSha:h(k+'receipt'),observedAt:ctx.now,sourceDate:s.date,valuationDate:s.valuationDate,provider:s.provider,method:s.method,contractSha:s.contractSha,rawSha:h(k+'raw'),valueSha:h(k+'value'),...patch}};
 const observe=(k,kind,patch)=>{state=c.observe(state,k,evidence(k,kind,patch),ctx)};
 const finance={ledgerSha:h('ledger'),positionSha:h('position'),unitsSha:h('units'),manifestSha:h('manifest'),headSha:h('head'),calcVersion:'fixture',singleWriter:true,pending:false};
 function newGrant(){grant={...grant,sha:h('renewed exact grant'),sourceKeys:[...keys(prev),...keys(date)],finalizeDates:[prev,date]}}
 function finalise(d){
  state=c.prepare(state,d,finance,ctx);const intent=state.days[d].intent;
  ctx.verifyWriterFence=()=>true;state=c.startWrite(state,d,finance.headSha,ctx);
  ctx.verifyCommit=()=>({date:d,intentId:intent.id,receiptSha:h(d+'commit'),headSha:h(d+'head'),rowsSha:h(d+'rows')});
  state=c.recordCommit(state,d,'fixture commit',ctx);
  ctx.verifyTerminal=()=>({date:d,intentId:intent.id,receiptSha:h(d+'readback'),headSha:h(d+'head'),rowsSha:h(d+'rows')});state=c.recordReadback(state,d,'fixture readback',ctx);
 }
 return {ctx,keys,finance,evidence,observe,newGrant,finalise,get state(){return state},set state(v){state=v},get grant(){return grant}};
}
test('29 old final grant expired never blocks 30 morning NAV intake, 29 later fresh grant + both full dates finalize in order',()=>{
 const f=fixture(),nav=f.keys(date).filter(k=>f.state.sources[k].spec.method==='NAV_APPLIED');
 assert.equal(c.plan(f.state,f.ctx).sources.length,2);assert.equal(c.plan(f.state,f.ctx).finance,null);
 for(const k of nav)f.observe(k);assert.equal(c.plan(f.state,f.ctx).sources.length,0); // close/MAR not due
 f.ctx.now=at('17:00');for(const k of f.keys(date).filter(k=>!nav.includes(k)))f.observe(k);
 assert.equal(c.plan(f.state,f.ctx).finance,null);assert.throws(()=>c.prepare(f.state,date,f.finance,f.ctx),/PREPARE/);
 f.newGrant();for(const k of f.keys(prev))f.observe(k);assert.equal(c.plan(f.state,f.ctx).finance.date,prev);
 f.finalise(prev);assert.equal(c.plan(f.state,f.ctx).finance.date,date);f.finalise(date);assert.equal(c.plan(f.state,f.ctx).finance,null);
 assert.equal(f.state.days[prev].phase,'VERIFIED');assert.equal(f.state.days[date].phase,'VERIFIED');
 for(let i=0;i<12;i++){const plan=c.plan(f.state,f.ctx);assert.equal(plan.sources.length,0);assert.equal(plan.finance,null);assert.equal(plan.publicationAuthorized,false);}
});
test('unpublished/rate-limit/access-denied independent schedules, incorrect exact date and changed value rejected',()=>{
 const f=fixture(),nav=f.keys(date).filter(k=>f.state.sources[k].spec.method==='NAV_APPLIED');
 f.observe(nav[0],'NOT_PUBLISHED');f.observe(nav[1],'ACCESS_DENIED');assert.equal(c.plan(f.state,f.ctx).sources.length,0);
 f.ctx.now=at('07:36');assert.deepEqual(c.plan(f.state,f.ctx).sources.map(s=>s.key),[nav[0]]);
 assert.throws(()=>f.observe(nav[0],'EXACT',{sourceDate:prev}),/EXACT/);f.observe(nav[0]);assert.throws(()=>f.observe(nav[0],'EXACT',{valueSha:h('different')}),/CORRECTION/);
});
test('unknown Writer response blocks re-entry even when grant expires, only exact existing commit and terminal readback resolve',()=>{
 const f=fixture();f.newGrant();f.ctx.now=at('17:00');for(const k of f.keys(prev))f.observe(k);
 f.state=c.prepare(f.state,prev,f.finance,f.ctx);const d=f.state.days[prev],intent=d.intent;
 f.ctx.verifyWriterFence=()=>true;f.state=c.startWrite(f.state,prev,f.finance.headSha,f.ctx);
 f.ctx.now=at('23:59')+1000;assert.equal(c.plan(f.state,f.ctx).finance.kind,'RECONCILE_ONLY');
 assert.throws(()=>c.startWrite(f.state,prev,f.finance.headSha,f.ctx),/AUTHORITY/);
 f.ctx.verifyCommit=()=>({date:date,intentId:intent.id,receiptSha:h('bad'),headSha:h('head'),rowsSha:h('rows')});assert.throws(()=>c.recordCommit(f.state,prev,'bad',f.ctx),/COMMIT_PROOF/);
 f.ctx.verifyCommit=()=>({date:prev,intentId:intent.id,receiptSha:h('saved'),headSha:h('head'),rowsSha:h('rows')});f.state=c.recordCommit(f.state,prev,'saved',f.ctx);
 assert.equal(c.plan(f.state,f.ctx).finance.kind,'READBACK_ONLY');
 f.ctx.verifyTerminal=()=>({date:prev,intentId:intent.id,receiptSha:h('rb'),headSha:h('head'),rowsSha:h('rows')});f.state=c.recordReadback(f.state,prev,'rb',f.ctx);
 assert.equal(f.state.days[prev].phase,'VERIFIED');assert.equal(f.state.writer,null);
});
test('RAW independent root and receipt graph checkpoints converge during interrupted work; drift invalidates restore and only changed objects requeue',()=>{
 const f=fixture(),roots=[h('root')],inventory=[h('receipt')],edge=h('raw'),anchorSha=h('financial archive'),captureSha=h('capture');
 f.ctx.verifyRawCapture=()=>({roots,inventory,captureSha,anchorSha});f.state=c.captureRaw(f.state,'cap',f.ctx);
 f.ctx.verifyArchivedObject=(_,sha)=>({sha,version:'1',receiptSha:h('proof'+sha),edges:sha===inventory[0]?[edge]:[]});
 let p=c.planRaw(f.state,1);assert.equal(p.missing,2);f.state=c.archiveRaw(f.state,p.copy[0],'one',f.ctx);
 const checkpoint=structuredClone(f.state);f.state=checkpoint; // next natural execution
 while((p=c.planRaw(f.state,1)).missing)f.state=c.archiveRaw(f.state,p.copy[0],'next',f.ctx);
 assert.equal(c.planRaw(f.state).restoreRequired,true);assert.equal(c.planRaw(f.state).complete,false);
 f.ctx.verifyRawRestore=(_,q)=>({...q,receiptSha:h('restore')});f.state=c.restoreRaw(f.state,'restore',f.ctx);assert.equal(c.planRaw(f.state).complete,true);
 for(let i=0;i<12;i++)assert.equal(c.planRaw(f.state).copy.length,0);
 f.ctx.verifyObjectVersion=()=>({sha:edge,version:'2'});f.state=c.invalidateRaw(f.state,edge,'new',f.ctx);
 assert.deepEqual(c.planRaw(f.state).copy,[edge]);assert.equal(c.planRaw(f.state).complete,false);assert.throws(()=>c.restoreRaw(f.state,'premature',f.ctx),/RAW_INCOMPLETE/);
});
test('deadline is escalation not silent abandonment; new exact grant can reauthorize a prepared job but not uncertain Writer',()=>{
 const f=fixture();f.newGrant();f.ctx.now=at('17:00');for(const k of f.keys(prev))f.observe(k);
 f.state=c.prepare(f.state,prev,f.finance,f.ctx);
 const old=f.state.days[prev].intent.grantSha;
 const fresh={...f.grant,sha:h('fresh grant'),expiresAt:at('23:59')+86400000};
 f.ctx.now=at('23:59')+1;f.ctx.verifyGrant=()=>fresh;
 const p=c.plan(f.state,f.ctx);assert.equal(p.finance.kind,'REVIEW_PREPARED_ONLY');assert.ok(p.sources.length>0);assert.ok(p.sources.every(s=>s.overdue));
 assert.throws(()=>c.reprepare(f.state,prev,f.finance,f.ctx),/REPREPARE_PROOF/);
 f.ctx.verifyNeverStarted=()=>true;f.state=c.reprepare(f.state,prev,f.finance,f.ctx);
 assert.notEqual(f.state.days[prev].intent.grantSha,old);assert.equal(c.plan(f.state,f.ctx).finance.kind,'RESUME_PREPARED_ONLY');
 f.ctx.verifyWriterFence=()=>true;f.state=c.startWrite(f.state,prev,f.finance.headSha,f.ctx);
 assert.throws(()=>c.reprepare(f.state,prev,f.finance,f.ctx),/REPREPARE_PROOF/);
});
test('closed or no-publication assets require explicit carry proof, never an inferred exact publication',()=>{
 const f=fixture(),k=f.keys(date).find(k=>f.state.sources[k].spec.asset==='F00001');const spec={...f.state.sources[k].spec,calendar:'NO_PUBLICATION'};
 let state=c.createState([spec],[date]);const key=Object.keys(state.sources)[0];
 assert.deepEqual(c.plan(state,f.ctx).sources,[]);assert.equal(c.plan(state,f.ctx).finance,null);
 assert.throws(()=>c.observe(state,key,f.evidence(key,'APPROVED_CARRY',{sourceDate:prev}),f.ctx),/CARRY/);
 state=c.observe(state,key,f.evidence(key,'APPROVED_CARRY',{sourceDate:prev,carryPolicySha:h('approved calendar policy')}),f.ctx);
 assert.equal(state.sources[key].status,'VERIFIED');assert.equal(c.plan(state,f.ctx).finance.kind,'PREPARE_ONLY');
});
