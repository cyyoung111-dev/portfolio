import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
const hash=s=>createHash('sha256').update(s).digest('hex'),cfg={epoch:'fixture-receipt-734',projectId:'fixture-project',cloudAppId:'fixture-app',packageSha:hash('fixture')};
const date='2026-12-29',previous='2026-12-28',older='2026-12-24',now=Date.parse('2026-12-30T20:30:00+09:00'),observed=Date.parse(date+'T19:41:55+09:00'),root='confirmed_install_'+cfg.epoch+'_';
const files=['confirmed-input-manifest','confirmed-source-publication','confirmed-portable-backup','confirmed-c15-market-valuation734','confirmed-c15-predecessor-receipt734'];
function fixture(){
 const g=vm.createContext({});
 for(const f of files)vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),g);
 const c=g._confirmedInputCanonical_,h=v=>hash(c(v)),codes=Array.from({length:37},(_,i)=>String(100000+i)),master=codes.map(code=>[code,'fixture-'+code,'주식','','KRW','KR']);
 const bundle=(generation,d,price)=>({generation,calculationVersion:'fixture',inputs:Object.fromEntries(['ledger','nav','fundUnits','closingPrices','fx','referenceData'].map(k=>{
  const data=k==='referenceData'?{codeRows:master}:k==='closingPrices'?codes.map(code=>[d,code,'fixture-'+code,price,'','NH_CLOSE']):[];
  return [k,{revision:'r'+generation,schema:'fixture',origin:'fixture',asOf:d,marketDates:{KRX:k==='closingPrices'?d:null,US:null,FX:k==='fx'?d:null},confirmed:true,contentSha:h(data),data}];
 }))});
 const old=bundle(15,older,100),live=bundle(16,previous,110),oldSource=g._confirmedInputManifest_(old,hash).source,source=g._confirmedInputManifest_(live,hash).source;
 const session={date,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')};
 const job={kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:date,runDayStatus:'OPEN',targetDate:date,calendarEvidenceSha:hash('calendar'),session,nhContractSha:hash('contract'),nhUnadjustedReviewed:true};
 const spec={kind:'CLOSE',date,codes,sessionSha:session.evidenceSha,nhContractSha:job.nhContractSha};
 const props=new Map(),objects=new Map(),lookup=[],reads=[],raw=new Map(codes.map(code=>[code,JSON.stringify({Output_0:[{bsop_date:'20261224',iem_cd:code,stck_clpr:'100'},{bsop_date:'20261228',iem_cd:code,stck_clpr:'110'},{bsop_date:'20261229',iem_cd:code,stck_clpr:'120'}]})]));
 let count=0,writes=0,rawReads=0,stable=true;
 function create(name,text){writes++;const id='fixture-object-'+String(++count).padStart(8,'0');objects.set(id,{id,name,text});return {id,name}}
 function issue(kind,data){const text=JSON.stringify({...cfg,kind,...data}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';return {...create(name,text),sha}}
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,get:k=>props.get(k)??null,
  find(name){lookup.push(name);return [...objects.values()].filter(f=>f.name===name).map(f=>({id:f.id,name:f.name}))},
  readAppData:r=>{reads.push(r.name);return objects.get(r.id)},create,
  set(k,v){props.set(k,v)}};
 const planRef=issue('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:true,notBefore:observed-60000,expiresAt:now+10000,jobs:[job]});
 const rows=codes.map(code=>({date,code,price:120,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'}));
 const record={scope:'SOURCE_COLLECTION_ONLY',source:oldSource,planSha:planRef.sha,job:spec,jobSha:h(spec),observedAt:observed,outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false,
  result:{outcome:'SOURCE_ONLY',sourceDate:date,sessionEvidenceSha:session.evidenceSha,blockedStatus:null,rows,missing:[],rowsSha:h(rows),retained:codes.map(code=>({provider:'NH_REGULAR_CLOSE',scope:code,date,rawSha:hash(raw.get(code)),ref:code})),confirmed:false,sourceEvidenceVerified:false}};
 const receipt=issue('market-source-result',record),rawIo={hash,hashBytes:hash,readPrivateRaw:r=>{rawReads++;return raw.get(r)},decodeRaw:x=>x,post(){assert.fail('provider request forbidden')}};
 const replay=g._replayScheduledMarketResultAgainstAnchor734_(old,{...record,receiptSha:receipt.sha},job,rawIo,true,old);
 const replayRef=issue('market-source-replay',replay);
 props.set(root+'market_source_'+record.jobSha,c(receipt));props.set(root+'market_replay_'+record.jobSha,c(replayRef));
 const [ext]=g._ownerIssueMarketDateExtracts734_(env,cfg,replayRef,oldSource);
 const previousProof={date:previous,nextSource:source,expectedSource:oldSource,publicationSha:hash('verified publication'),rowsSha:hash('verified rows')};
 const context={previous:previousProof,predecessorReviewSha:hash('prior immutable review'),stable:()=>stable};
 const archive={date,expectedSource:source,expiresAt:now+1000,planRef};
 const io={openPreviousClose:()=>context,rawIo};
 writes=0;lookup.length=0;reads.length=0;rawReads=0;
 env.create=()=>{assert.fail('no new AppData objects permitted')};env.set=()=>{assert.fail('no property writes permitted')};
 const run=()=>g._readC15RetainedPredecessorClose734_(env,cfg,live,date,archive,io);
 return {g,c,h,run,old,live,source,oldSource,env,props,objects,raw,record,receipt,replay,replayRef,ext,archive,context,job,rawIo,
  counts:()=>({writes,rawReads,lookup:[...lookup],reads:[...reads]}),drift:()=>{stable=false}};
}
test('real 37-code immutable receipt/replay/extract reader and RAW parse require no generation lookup or provider request',()=>{
 const f=fixture(),v=f.run();assert.equal(v.rows.length,37);assert.equal(v.sourceRebinding.mode,'EXACT_VERIFIED_PREDECESSOR_RECEIPT_REPLAY_734');
 assert.equal(v.sourceRebinding.predecessorReviewSha,f.context.predecessorReviewSha);
 assert.equal(v.sourceRebinding.originalExtractSha,f.ext.ref.sha);assert.equal(v.sourceRebinding.oldSource.sourceGeneration,15);
 const n=f.counts();assert.equal(n.rawReads,37);assert.equal(n.writes,0);assert.equal(n.lookup.length,1);
 assert(n.lookup.every(x=>x.includes('market-date-extract')));assert(n.reads.every(x=>!x.includes('-input-')));
 assert.equal(f.c(v.rows),f.c(f.replay.extracts[0].rows));
});
test('wrong previous source/previous date/current source, absent review and drift all hold before any RAW read',()=>{
 for(const mutate of [f=>f.context.previous.expectedSource.manifestSha=hash('foreign'),f=>f.context.previous.date=older,
   f=>f.archive.expectedSource=f.oldSource,f=>delete f.context.predecessorReviewSha,f=>f.drift(),f=>f.archive.expiresAt=now]){
  const f=fixture();mutate(f);assert.equal(f.run(),null);assert.equal(f.counts().rawReads,0);
 }
});
test('missing or substituted original immutable receipt and replay never reaches RAW parser',()=>{
 for(const which of ['source','replay']){
  const f=fixture();f.props.delete(root+'market_'+which+'_'+f.record.jobSha);
  assert.equal(f.run(),null);assert.equal(f.counts().rawReads,0);
 }
 const f=fixture();const bad=f.objects.get(f.replayRef.id);bad.text+=' ';
 assert.throws(f.run,/DIGEST/);assert.equal(f.counts().rawReads,0);
});
test('missing exact date extract is not recreated; corrupted or ambiguous extract fails closed',()=>{
 for(const change of [
  f=>f.objects.delete(f.ext.ref.id),
  f=>{f.objects.get(f.ext.ref.id).text+=' '},
  f=>{const o=f.objects.get(f.ext.ref.id);f.objects.set('fixture-duplicate-object',{...o,id:'fixture-duplicate-object'})}]){
  const f=fixture();change(f);assert.throws(f.run,/C15_CLOSE_EXTRACT_MISSING|DIGEST|LOOKUP/);assert.equal(f.counts().rawReads,0);
 }
});
test('current RAW bytes and exact anchor still independently checked for all 37 codes',()=>{
 const f=fixture();f.raw.set('100000',f.raw.get('100000')+' ');assert.throws(f.run,/RAW_HASH/);
 const q=fixture();q.live.inputs.closingPrices.data[0][3]=999;q.live.inputs.closingPrices.contentSha=q.h(q.live.inputs.closingPrices.data);
 const changed=q.g._confirmedInputManifest_(q.live,hash).source;q.context.previous.nextSource=changed;q.archive.expectedSource=changed;
 assert.throws(q.run,/ANCHOR/);
});
test('common raw parser cannot use predecessor-source-only scope for NAV or ordinary legacy mode',()=>{
 const f=fixture();const r={...f.record,receiptSha:f.receipt.sha};
 assert.throws(()=>f.g._replayScheduledMarketRecordForSource734_(f.live,r,f.job,f.rawIo,false,null,f.oldSource),/SOURCE_SCOPE/);
 assert.throws(()=>f.g._replayScheduledMarketRecordForSource734_(f.live,{...r,job:{kind:'NAV'}},{...f.job,kind:'NAV'},f.rawIo,true,null,f.oldSource),/SOURCE_SCOPE/);
 assert.throws(()=>f.g._replayScheduledMarketRecordForSource734_(f.live,r,f.job,f.rawIo,true,f.old,f.oldSource),/SOURCE_SCOPE/);
});
test('standard original input-bound replay remains byte-identical',()=>{
 const f=fixture();const r={...f.record,receiptSha:f.receipt.sha},out=f.g._replayScheduledMarketResultAgainstAnchor734_(f.old,r,f.job,f.rawIo,true,f.old);
 assert.equal(f.c(out),f.c(f.replay));
});
test('final 21-declaration mixed selection excludes old Drive generation search and keeps installed input port',()=>{
 const m=JSON.parse(readFileSync(new URL('./confirmed-c15-predecessor-receipt734.json',import.meta.url),'utf8'));
 const base=vm.createContext({}),next=vm.createContext({});
 const modules=['confirmed-input-manifest','confirmed-input-authority','confirmed-source-publication','confirmed-portable-backup','confirmed-c-process734-c15','confirmed-operating-entry','confirmed-c-process734-c15-owner'];
 for(const f of modules){const code=readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8');for(const ctx of [base,next])vm.runInContext(code,ctx)}
 const oldInputSha=hash(String(base._confirmedInputGasPort_));
 for(const f of ['confirmed-c15-dependency734','confirmed-c15-market-valuation734','confirmed-c15-predecessor-receipt734'])vm.runInContext(readFileSync(new URL('./'+f+'.gs.txt',import.meta.url),'utf8'),next);
 for(const d of m.declarations){assert.equal(base[d.name]?hash(String(base[d.name])):null,d.before);assert.equal(hash(String(next[d.name])),d.after);vm.runInContext(String(next[d.name]),base)}
 assert.equal(m.declarations.length,21);assert.equal(new Set(m.declarations.map(d=>d.name)).size,21);
 assert.equal(hash(String(base._confirmedInputGasPort_)),oldInputSha);assert.equal(typeof base._readC15RetainedSourceGeneration734_,'undefined');
 assert.equal(m.declarations.filter(d=>d.before!==null).length,16);
});
test('actual candidate live reader binds prior terminal, exact saved rows, immutable review and current head',()=>{
 for(const scenario of ['valid','wrong-review-ref','wrong-previous-source','wrong-review-impact','no-review-admission','head-drift']){
  const f=fixture(),{g,c,h,env,props,live,source,oldSource}=f,expected={sha:hash('control')},reviewRef={sha:hash('previous-review')};
  const rows=[[previous,'synthetic previous valuation']],impacts=[{date:previous,rowsSha:h(rows)}],head={input:{seq:16},snapshot:{seq:25}};
  const j={state:'VERIFIED_READBACK',verifiedAt:now-100,publicationSha:hash('publication'),intent:{date:previous,expectedSource:oldSource,nextSource:source,impacts,reviewRef,reviewSha:reviewRef.sha}};
  const review={policyApproval:{date:previous,expectedSource:oldSource,nextSource:source,impactSha:h(impacts)}};
  let checks=0,currentHead=head;
  if(scenario==='wrong-review-ref')j.intent.reviewSha=hash('bad');
  if(scenario==='wrong-previous-source')review.policyApproval.expectedSource={...oldSource,manifestSha:hash('bad')};
  if(scenario==='wrong-review-impact')review.policyApproval.impactSha=hash('bad');
  props.set(root+'joint_market734_'+previous,c(j));props.set(root+'control_ref',c(expected));
  const a={inspect:()=>({source,pending:false}),io:{lock:fn=>fn(),readCommittedInputs:()=>live,readState:()=>({rows})}};
  Object.assign(g,{_confirmedInputGasPort_:()=>({getHead:()=>currentHead,getPending:()=>null}),_makeConfirmedFinancialCalculator_:()=>()=>null,
   _ownerIndependentMarketGasIo734_:()=>({}),_readJointCashRecord734_:(_e,_c,r,k)=>{assert.equal(k,'publication-review');assert.equal(r.sha,reviewRef.sha);return review},
   _verifyJointCashRecord734_:(_e,_c,r,active)=>{checks++;assert.equal(r,review);assert.equal(active,false);return scenario!=='no-review-admission'},
   _prepareJointYearEndCashCandidate734_:(_e,_c,_p,_d,_b,io)=>{if(scenario==='head-drift')currentHead={...head,revision:99};return io.openPreviousClose(date)}});
  const result=g._prepareJointScheduledLiveCandidate734_(env,cfg,a,expected,date,{},null,{rolling:true,yearEnd:true,body:{draft:{}},ref:{sha:hash('policy')}});
  if(scenario==='valid'){assert.equal(result.predecessorReviewSha,reviewRef.sha);assert.equal(result.stable(),true);assert.equal(checks,1)}else assert.equal(result,null,scenario);
 }
});
