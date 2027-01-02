import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';import {test} from 'node:test';import vm from 'node:vm';
const sha=s=>createHash('sha256').update(s).digest('hex'),date='2026-12-30',prev='2026-12-29',at=x=>Date.parse(date+'T'+x+':00+09:00');
const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
function fixture(){
 const g=vm.createContext({});for(const n of ['confirmed-input-manifest','confirmed-c15-date-readiness734'])vm.runInContext(read(n),g);
 const c=g._confirmedInputCanonical_,h=x=>sha(c(x)),key=r=>h([r.lane,r.target,r.provider,r.contractSha,r.effectiveDate,r.valuationDate,r.calendarSha]);
 function req(lane,target,provider,method,valuationDate,time){return {lane,target,provider,method,effectiveDate:date,valuationDate,firstCheckAt:at(time),deadline:at('21:45'),contractSha:sha(provider+'contract'),calendarSha:sha(provider+'calendar')}}
 const requirements=[...Array.from({length:37},(_,i)=>req('CLOSE','KR'+i,'NH','TRADE_CLOSE',date,'15:30')),req('NAV','F00001','Hanwha','NAV_APPLIED',prev,'07:30'),req('NAV','F00002','KB','NAV_APPLIED',prev,'07:30'),req('FX','USD','KMB fixing','FX_APPLIED_FIXING',prev,'07:30')];
 const by=new Map(),calendar=new Map(requirements.map(r=>[r.target,{sha:r.calendarSha,effectiveDate:date,provider:r.provider,state:'OPEN'}]));
 function add(r,n=0){const identity=key(r),receiptSha=sha(identity+'receipt'+n),q={identity,verified:true,target:r.target,provider:r.provider,contractSha:r.contractSha,calendarSha:r.calendarSha,effectiveDate:date,valuationDate:r.valuationDate,observedAt:at(r.lane==='CLOSE'?'15:45':'08:00'),valueSha:sha(r.target+'value'),rawSha:sha(r.target+'raw'+n),receiptSha,historicalObservationApprovalSha:sha('historical'),sourceGeneration:r.lane==='CLOSE'?17:r.lane==='NAV'?16:15};by.set(receiptSha,q);return {identity,sha:receiptSha};}
 const receipts=requirements.filter(r=>r.lane!=='CLOSE').map(r=>add(r));
 const request={date,now:at('08:30'),requirements,receipts,finance:{ledgerSha:sha('ledger'),unitSha:sha('units'),positionSha:sha('position'),manifestSha:sha('manifest'),headSha:sha('head'),calcVersion:'v734',pending:false,singleWriter:true},approval:{ownerApproved:true,sha:sha('active'),date,lanes:requirements.map(key),notBefore:at('07:00'),expiresAt:at('21:45'),evaluate:true},prior:{verified:true}};
 let n=0;const io={hash:sha,verifyCalendar:r=>calendar.get(r.target),verifySource:(ref,r,mode)=>{n++;return by.get(ref.sha)??null},verifyTerminal:(terminal,d,b)=>terminal.basisSha===b&&terminal.date===d&&terminal.readbackVerified===true?{verified:true,basisSha:b,date:d}:null};
 return {g,request,io,requirements,calendar,by,key,add,checks:()=>n,run:()=>g._c15CompileDateReadiness734_(request,io)};
}
test('official morning applicable FX and NAV, domestic close not yet due; no duplicate calls',()=>{
 const f=fixture(),v=f.run();assert.equal(v.state,'AWAIT_SOURCE');assert.equal(v.due.length,0);assert.equal(v.lanes.filter(x=>x.state==='EXACT_VERIFIED').length,3);assert.equal(v.missing.filter(x=>x.reason==='NOT_DUE').length,37);assert.equal(f.checks(),3);
 f.request.now=at('17:00');for(const r of f.requirements.filter(r=>r.lane==='CLOSE'))f.request.receipts.push(f.add(r));
 const result=f.run();assert.equal(result.state,'READY_FOR_REVIEWED_WRITER');assert.equal(result.due.length,0);assert.equal(result.publicationAuthorized,false);assert.equal(result.lanes.length,40);
});
test('exact current date observed once; 12 unchanged evaluations and unrelated manifest changes do not produce candidate writes',()=>{
 const f=fixture();f.request.now=at('17:00');for(const r of f.requirements.filter(r=>r.lane==='CLOSE'))f.request.receipts.push(f.add(r));const first=f.run();
 f.request.terminal={basisSha:first.basisSha,date,readbackVerified:true};for(let i=0;i<12;i++){f.request.finance.headSha=sha('head'+i);f.request.finance.manifestSha=sha('manifest'+i);const v=f.run();assert.equal(v.state,'VERIFIED_NO_WORK');assert.equal(v.due.length,0);}
 f.request.finance.ledgerSha=sha('changed');assert.equal(f.run().state,'CORRECTION_OR_READBACK_REQUIRED');
});
test('normal NAV non-publication is not error, explicitly verified carry uses actual previous source date',()=>{
 const f=fixture(),r=f.requirements.find(r=>r.target==='F00002'),cal=f.calendar.get(r.target);cal.state='NO_PUBLICATION';
 let v=f.run();assert.equal(v.lanes.find(x=>x.id===f.key(r)).state,'NORMAL_NO_PUBLICATION');assert.equal(v.due.length,0);
 const ref=f.add(r,1),q=f.by.get(ref.sha);q.effectiveDate=prev;cal.carryApproved=true;cal.carryRef=ref;
 v=f.run();assert.equal(v.lanes.find(x=>x.id===f.key(r)).state,'CLOSED_CARRY_VERIFIED');assert.equal(v.lanes.find(x=>x.id===f.key(r)).sourceDate,prev);
 cal.carryApproved=false;assert.equal(f.run().lanes.find(x=>x.id===f.key(r)).state,'NORMAL_NO_PUBLICATION');
});
test('trade-date MAR cannot be mislabeled as morning applicable fixing',()=>{const f=fixture(),r=f.requirements.find(x=>x.lane==='FX');r.method='FX_TRADE_MAR';assert.throws(()=>f.run(),/SCOPE/);});
test('missing current morning receipt queries only approved missing target, not all sources',()=>{const f=fixture(),r=f.requirements.find(x=>x.lane==='FX');f.request.receipts=f.request.receipts.filter(x=>x.identity!==f.key(r));const v=f.run();assert.equal(v.due.length,1);assert.equal(v.due[0].target,'USD');f.request.approval.lanes=f.request.approval.lanes.filter(x=>x!==f.key(r));assert.equal(f.run().due.length,0);});
test('same receipt verified once; conflicting published value blocks rather than overwrites',()=>{const f=fixture(),r=f.requirements.find(x=>x.lane==='FX'),ref=f.request.receipts.find(x=>x.identity===f.key(r));f.request.receipts.push({...ref});let v=f.run();assert.equal(f.checks(),3);const different=f.add(r,1);f.by.get(different.sha).valueSha=sha('different');f.request.receipts.push(different);v=f.run();assert.equal(v.state,'SOURCE_CONFLICT');assert.equal(v.publicationAuthorized,false);});
test('calendar unknown never requests provider; stale exact date/contract or unverified origin is not source proof',()=>{const f=fixture(),r=f.requirements.find(x=>x.lane==='FX');f.calendar.delete(r.target);assert.equal(f.run().lanes.find(x=>x.id===f.key(r)).state,'CALENDAR_UNVERIFIED');for(const change of [{effectiveDate:prev},{contractSha:sha('other')},{verified:false},{historicalObservationApprovalSha:'bad'}]){const g=fixture(),ref=g.request.receipts.find(x=>x.identity===g.key(r));Object.assign(g.by.get(ref.sha),change);assert.equal(g.run().due.length,1);}});
test('expired evaluation authority or pending Writer prevents any final action',()=>{const f=fixture();f.request.now=at('17:00');for(const r of f.requirements.filter(r=>r.lane==='CLOSE'))f.request.receipts.push(f.add(r));f.request.approval.expiresAt=at('16:00');assert.equal(f.run().state,'APPROVAL_REQUIRED');f.request.approval.expiresAt=at('21:45');f.request.finance.pending=true;assert.equal(f.run().state,'WRITER_HELD');f.request.finance.pending=false;f.request.prior.verified=false;assert.equal(f.run().state,'AWAIT_PREDECESSOR');});
