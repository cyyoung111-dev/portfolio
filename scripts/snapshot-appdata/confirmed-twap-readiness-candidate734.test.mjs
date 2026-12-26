import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const ctx=vm.createContext({
 get SpreadsheetApp(){throw Error('FORBIDDEN_SHEET');},
 get UrlFetchApp(){throw Error('FORBIDDEN_NETWORK');},
 get PropertiesService(){throw Error('FORBIDDEN_PROPERTIES');},
 get ScriptApp(){throw Error('FORBIDDEN_TRIGGER');}
});
for(const name of ['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734','confirmed-twap-readiness-candidate734']){
 vm.runInContext(readFileSync(new URL('./'+name+'.gs.txt',import.meta.url),'utf8'),ctx);
}
const hash=x=>createHash('sha256').update(x).digest('hex');
const plain=x=>JSON.parse(JSON.stringify(x)),t=str=>Date.parse(str+'+09:00');
const date='2027-01-04',second='2027-01-05',fix='2026-12-31',sourceId='FIXTURE_ONLY';
const start=t('2027-01-04T09:00:00'),later=t('2027-01-05T09:00:00'),end=t('2027-01-06T23:00:00');
const closed=effectiveDate=>({effectiveDate,status:'CLOSED',dayEvidenceSha:hash(effectiveDate)});
const open=(effectiveDate,fixingDate,observeFrom,observeThrough)=>({effectiveDate,status:'OPEN',dayEvidenceSha:hash(effectiveDate),
 fixingDate,fixingTime:'16:00',fixingEvidenceSha:hash('fix-'+fixingDate),observeFrom,observeThrough});
const policy={scope:'TWAP_READINESS_CANDIDATE_734',provider:'KMB_TWAP_2027',method:'TWAP',currency:'USD/KRW',
 sourceId,sourceContractSha:hash('synthetic adapter only'),calendarSha:hash('synthetic FX effective-date calendar'),
 start:'2027-01-01',end:second,expiresAt:end+3600000,
 days:[closed('2027-01-01'),closed('2027-01-02'),closed('2027-01-03'),open(date,fix,start,end),open(second,date,later,end)]};
const row=(effectiveDate=date,fixingDate=fix)=>({sourceId,method:'TWAP',currency:'USD/KRW',effectiveDate,
 fixingDate,fixingTime:'16:00',publicationDate:effectiveDate,rate:1401.25});
const raw=r=>Buffer.from(JSON.stringify(Array.isArray(r)?r:[r]));
const mutate=(v,f)=>{const c=structuredClone(v);f(c);return c;};
function fixture(){
 const retained=new Map();
 const io={hash,hashBytes:hash,decode:b=>JSON.parse(Buffer.from(b).toString('utf8')),
  readRaw:sha=>retained.get(sha),inspectAttempt:()=>null};
 const preview=(cp=[],now=start,p=policy)=>plain(ctx._previewTwappedSourceResume734_(p,cp,now,io));
 const begin=(cp=[],now=start,p=policy)=>plain(ctx._startTwappedCandidateObservation734_(p,cp,now,io));
 const finish=(cp,result,now=start,p=policy)=>plain(ctx._finishTwappedCandidateObservation734_(p,cp,result,now,io));
 const reconcile=(cp,now=start,p=policy)=>plain(ctx._reconcileTwappedCandidateObservation734_(p,cp,now,io));
 const capture=(cp,r=row(),now=start)=>{const bytes=raw(r),x=finish(cp,{status:'RAW',bytes},now);retained.set(hash(bytes),bytes);return x.checkpoint;};
 const started=begin().checkpoint;
 return {io,retained,preview,begin,finish,reconcile,capture,started};
}
test('existing year split and production hold remain unchanged; new candidate never enables the real adapter',()=>{
 assert.equal(ctx._jointRollingFxProvider734_('2026-12-31'),'KMB_MAR_2026');
 assert.equal(ctx._jointRollingFxProvider734_('2027-01-04'),'KMB_TWAP_2027');
 assert.equal(ctx._kmbSourceContract734_('KMB_TWAP_2027'),null);
 const p=ctx._previewJointRollingSuccessorDraft734_({projectId:()=> 'fixture'},{projectId:'fixture'},
  {periodStart:date,periodEnd:second,planRefs:[{sha:'fixture'}],fxPolicyRef:{},fxObservationWindows:[]});
 assert.equal(p.outcome,'FX_METHOD_UNVERIFIED');assert.equal(p.publicationAuthorized,false);
 const x=fixture().preview();assert.equal(x.productionEnabled,false);assert.equal(x.publicationAuthorized,false);
});
test('calendar, fixing and actual observation dates are distinct at the year boundary',()=>{
 const f=fixture(),cp=f.capture(f.started);
 assert.equal(cp.state,'RETAINED');assert.equal(cp.receipt.effectiveDate,date);
 assert.equal(cp.receipt.fixingDate,fix);assert.equal(cp.receipt.publicationDate,date);
 assert.equal(cp.receipt.observedAt,start);assert.equal(cp.receipt.fixingTime,'16:00');
 assert.equal(f.preview([cp]).verified,1);
});
test('closed dates and not-due windows do not issue a fetch candidate',()=>{
 const f=fixture(),x=f.preview([],start-1);assert.equal(x.closed,3);assert.equal(x.inventory,2);
 assert.equal(x.outcome,'WAIT_FOR_REVIEWED_WINDOW');assert.equal(x.next,null);
 assert.equal(f.begin([],start-1).checkpoint,null);
});
test('no 2026 effective date, calendar gap, duplicate day, closed fixing, or unsupported method',()=>{
 const f=fixture();
 for(const patch of [p=>p.start='2026-12-31',p=>p.days.splice(1,1),p=>p.days[1]=p.days[0],
  p=>p.days[0].fixingDate=fix,p=>p.method='MAR',p=>p.provider='OTHER',
  p=>p.days[3].fixingDate='2027-01-02',p=>p.days[1]=open('2027-01-02',fix,start,end),p=>p.days[3].observeFrom=t('2026-12-31T16:01:00'),
  p=>p.days[3].fixingTime='15:30',p=>p.days[3].fixingEvidenceSha='',p=>p.days[3].observeThrough=p.expiresAt]){
  assert.throws(()=>f.preview([],start,mutate(policy,patch)),/TWAP_CANDIDATE_/);
 }
});
test('no row and temporary transport retry after an hour without repeating prematurely',()=>{
 const f=fixture();for(const status of ['NO_ROW','TEMPORARY']){
  const cp=f.finish(f.started,{status}).checkpoint;assert.equal(cp.state,'RETRY');
  assert.equal(f.preview([cp],start+3599999).next,null);
  assert.equal(f.preview([cp],start+3600000).next,date);
 }
});
test('lasting transport failure, unknown status and malformed bytes are held, not retried',()=>{
 const f=fixture();for(const result of [{status:'HTTP_403'},{status:'UNKNOWN'},{status:'RAW',bytes:Buffer.from('bad')}])
  assert.equal(f.finish(f.started,result).checkpoint.state,'HELD');
});
test('wrong rate method, time, date, source, currency, duplicate and future publication fail closed',()=>{
 const f=fixture();const bad=[{...row(),method:'MAR'},{...row(),fixingTime:'15:30'},{...row(),fixingDate:date},
  {...row(),effectiveDate:second},{...row(),sourceId:'OTHER'},{...row(),currency:'EUR/KRW'},
  {...row(),publicationDate:'2027-01-06'},{...row(),publicationDate:null},{...row(),rate:0},{...row(),rate:'1401'},
  [row(),row()]];
 for(const r of bad)assert.equal(f.finish(f.started,{status:'RAW',bytes:raw(r)}).checkpoint.state,'HELD');
});
test('a late actual publication date is accepted only with explicit fixing and reviewed window',()=>{
 const f=fixture(),cp=f.capture(f.started,{...row(),publicationDate:second},later);
 assert.equal(cp.state,'RETAINED');assert.equal(cp.receipt.publicationDate,second);
 assert.equal(cp.receipt.fixingDate,fix);
});
test('no synthetic interpolation or fallback to adjacent effective date',()=>{
 const f=fixture(),cp=f.finish(f.started,{status:'RAW',bytes:raw([row(second,date)])}).checkpoint;
 assert.equal(cp.state,'HELD');assert.equal(f.preview([cp]).verified,0);
});
test('retained exact source resumes without re-observation; another independent target can proceed',()=>{
 const f=fixture(),first=f.capture(f.started),p=f.preview([first],later);
 assert.equal(p.verified,1);assert.equal(p.unverified,1);assert.equal(p.next,second);
 const secondCp=f.capture(f.begin([first],later).checkpoint,row(second,date),later);
 const done=f.preview([first,secondCp],later);
 assert.equal(done.outcome,'RAW_CANDIDATES_VERIFIED');assert.equal(done.verified,2);assert.equal(done.unverified,0);
 assert.equal(done.next,null);assert.equal(done.publicationAuthorized,false);
});
test('retained bytes missing or corrupted never increment verified; later independent RAW remains eligible',()=>{
 const f=fixture(),cp=f.capture(f.started);f.retained.set(cp.receipt.rawSha,raw({...row(),rate:1500}));
 let p=f.preview([cp],later);assert.equal(p.verified,0);assert.equal(p.held,1);assert.equal(p.next,second);
 f.retained.clear();p=f.preview([cp],later);assert.equal(p.items.find(x=>x.effectiveDate===date).state,'REPLAY_HELD');
});
test('invalid receipt metadata or mismatched checkpoint policy cannot count as verified',()=>{
 const f=fixture(),cp=f.capture(f.started);
 assert.equal(f.preview([{...cp,receipt:{...cp.receipt,rate:999}}]).verified,0);
 assert.equal(f.preview([{...cp,receipt:{...cp.receipt,publicationAuthorized:true}}]).verified,0);
 assert.throws(()=>f.preview([{...cp,policySha:hash('changed')}]),/CHECKPOINT/);
 assert.throws(()=>f.preview([cp,cp]),/CHECKPOINT/);
});
test('uncertain start is not automatically rerun; other sources remain eligible',()=>{
 const f=fixture();
 assert.equal(f.begin([f.started]).checkpoint,null);
 const p=f.preview([f.started],later);assert.equal(p.held,1);assert.equal(p.next,second);
 assert.equal(f.reconcile(f.started).outcome,'RECONCILE_REQUIRED');
});
test('only exact readback of durable raw reconciles interrupted attempt, including after window',()=>{
 const f=fixture(),cp=f.capture(f.started);
 f.io.inspectAttempt=()=>({policySha:f.started.policySha,effectiveDate:date,startedAt:start,inspectedAt:start,
  proofSha:hash('fixture inventory readback'),status:'RETAINED_VERIFIED',receipt:cp.receipt});
 const r=f.reconcile(f.started,end+7200000);assert.equal(r.outcome,'RAW_REPLAY_VERIFIED');
 assert.equal(f.preview([r.checkpoint],end+7200000).verified,1);
 f.retained.clear();assert.equal(f.reconcile(f.started).outcome,'RECONCILE_REQUIRED');
});
test('verified absence permits delayed retry; uncertain or mismatched absence does not',()=>{
 const f=fixture(),proof={policySha:f.started.policySha,effectiveDate:date,startedAt:start,inspectedAt:start,
  proofSha:hash('fixture absence readback'),status:'ABSENCE_VERIFIED'};
 f.io.inspectAttempt=()=>proof;
 const r=f.reconcile(f.started);assert.equal(r.outcome,'RETRY_AFTER_VERIFIED_ABSENCE');
 assert.equal(f.preview([r.checkpoint],start+3600000).next,date);
 for(const p of [{...proof,status:'UNKNOWN'},{...proof,effectiveDate:second},{...proof,proofSha:''},{...proof,inspectedAt:start+1}]){
  f.io.inspectAttempt=()=>p;assert.equal(f.reconcile(f.started).outcome,'RECONCILE_REQUIRED');
 }
});
test('expired unverified window, out-of-window start/end, and future checkpoint cannot promote source',()=>{
 const f=fixture();let p=f.preview([],end+1);assert.equal(p.next,null);assert.equal(p.held,2);
 assert.throws(()=>f.finish(f.started,{status:'RAW',bytes:raw(row())},end+1),/ATTEMPT_WINDOW/);
 assert.throws(()=>f.preview([{...f.started,at:start+1}],start),/CHECKPOINT/);
});
test('full 31-day fixture: all open dates converge one by one with exact readback; no financial write API',()=>{
 const f=fixture(),first='2027-01-04',last='2027-02-03',days=[];
 for(let i=0;i<31;i++){const d=new Date(Date.parse(first)+i*86400000).toISOString().slice(0,10);
  if([0,6].includes(new Date(d).getUTCDay()))days.push(closed(d));
  else days.push(open(d,d,t(d+'T16:03:00'),t(d+'T22:00:00')));
 }
 const p={...policy,start:first,end:last,days,expiresAt:t(last+'T23:00:00')};const cps=[];
 for(const d of days.filter(d=>d.status==='OPEN')){
  const now=d.observeFrom,cp=f.begin(cps,now,p).checkpoint;
  assert.equal(cp.effectiveDate,d.effectiveDate);const bytes=raw(row(d.effectiveDate,d.fixingDate));
  const r=f.finish(cp,{status:'RAW',bytes},now,p);f.retained.set(hash(bytes),bytes);cps.push(r.checkpoint);
 }
 const x=f.preview(cps,p.expiresAt,p);assert.equal(x.verified,days.filter(d=>d.status==='OPEN').length);
 assert.equal(x.unverified,0);assert.equal(x.publicationAuthorized,false);
});

test('stale fixing date cannot substitute for a much later effective day',()=>{
 const f=fixture(),d='2027-01-18',p={...policy,start:d,end:d,days:[open(d,fix,t(d+'T09:00:00'),t(d+'T22:00:00'))],expiresAt:t(d+'T23:00:00')};
 assert.throws(()=>f.preview([],t(d+'T10:00:00'),p),/FIXING_WINDOW/);
});
test('checkpoint conflicts, retry timestamp manipulation, and source calendar drift are rejected',()=>{
 const f=fixture(),cp=f.finish(f.started,{status:'NO_ROW'}).checkpoint;
 assert.throws(()=>f.preview([{...cp,retryAt:start+1}]),/RETRY/);
 assert.throws(()=>f.preview([cp],start,mutate(policy,p=>p.calendarSha=hash('new calendar'))),/CHECKPOINT/);
 assert.throws(()=>f.preview([{...cp,effectiveDate:'2027-01-01'}]),/CHECKPOINT/);
});
