import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const w=vm.createContext({_confirmedInputCanonical_:canonical});for(const n of ['confirmed-c3-monthly-raw734.gs.txt','confirmed-c3-source-obligations734.gs.txt','confirmed-c3-work-budget734.gs.txt'])vm.runInContext(fs.readFileSync(new URL('./'+n,import.meta.url),'utf8'),w);
const ref=n=>({id:'fixture-'+n,name:'fixture-'+n+'.json',sha:hash(n)});
function rawFixture(){
 let now=1000,version=1,fault=false,restoreBlocked=false,financeVerified=true;const segments=new Map(),states=new Map(),objects=new Map(),proofs=new Map(),edges=new Map(),pageProofs=new Map(),quarantine=[],dependents=new Map(),claims=new Set(),calls={copies:0,reads:0,versionChecks:0,restores:0,pages:0,admit:0};
 const state=s=>states.get(s),advanceRev=p=>{p.revision++;},known=(p,r)=>p.visited.has(r.sha)||p.frontier.some(x=>x.ref.sha===r.sha);
 const nodeKey=r=>hash(canonical(r));
 const io={hash,now:()=>now,verifyCapture:p=>p,
  admitSegment(s){calls.admit++;if(segments.has(s.sha)){assert.equal(canonical(segments.get(s.sha)),canonical(s));return {sha:s.sha,outcome:'ALREADY_ADMITTED'}}segments.set(s.sha,clone(s));states.set(s.sha,{revision:1,phase:'COPY',frontier:s.roots.map(x=>({key:nodeKey(x.root),ref:x.root})),visited:new Map(),cursor:0,createdAt:now});return {sha:s.sha,outcome:'ADMITTED'}},
  quarantine(_sha,x){quarantine.push(...x);return true},
  commitCapturePage(p){const key=p.captureSha+':'+p.pageIndex;if(pageProofs.has(key))assert.equal(canonical(pageProofs.get(key)),canonical(p));pageProofs.set(key,clone(p));return {verified:p.segments.every(x=>segments.has(x)),enumerationComplete:[...pageProofs.values()].filter(x=>x.captureSha===p.captureSha).length===p.pageCount}},
  verifyCaptureClosure(captureSha,archiveSha){const pages=[...pageProofs.values()].filter(x=>x.captureSha===captureSha&&x.archiveSha===archiveSha),enumerationComplete=pages.length>0&&pages.length===pages[0].pageCount,rawClosureVerified=enumerationComplete&&pages.every(p=>p.segments.every(s=>states.get(s)?.phase==='VERIFIED')&&p.unclassified===0);return {captureSha,archiveSha,enumerationComplete,rawClosureVerified,financialArchiveVerified:financeVerified,complete:rawClosureVerified&&financeVerified,receiptSha:hash(captureSha+archiveSha+':closure')}},
  dueIndex(_at,_limit,current){const all=[...segments.values()].filter(s=>state(s.sha).phase!=='VERIFIED').map(s=>({sha:s.sha,month:s.month,due:now,createdAt:state(s.sha).createdAt}));const oldest=all.slice(0,15),cur=all.find(s=>s.month===current&&!oldest.some(x=>x.sha===s.sha));return cur?[...oldest,cur]:oldest},
  readSegment:s=>segments.get(s),readProgress:s=>{const p=state(s);return {revision:p.revision,phase:p.phase,cursor:p.cursor}},peekFrontier:(s,r)=>{assert.equal(r,state(s).revision);return state(s).frontier[0]??null},
  readObjectProof:s=>proofs.get(s)||null,verifyObjectVersion(p,r){calls.versionChecks++;return p.objectSha===r.sha&&objects.get(r.sha)?.version===p.version&&canonical(p.original)===canonical(r)},
  readEvidenceNode(item){calls.reads++;return {validated:true,ref:item.ref,edges:edges.get(item.ref.sha)||[]}},
  ensureExternalObject(node){if(!objects.has(node.ref.sha)){objects.set(node.ref.sha,{version:String(version++),ref:node.ref});calls.copies++}const p={objectSha:node.ref.sha,original:node.ref,edges:node.edges,version:objects.get(node.ref.sha).version};proofs.set(node.ref.sha,p);if(fault){fault=false;throw Error('simulated lost response')}return p},
  commitNode(s,r,item,proof){const p=state(s);if(r!==p.revision||p.frontier[0].key!==item.key)return false;p.frontier.shift();p.visited.set(proof.objectSha,proof);if(!dependents.has(proof.objectSha))dependents.set(proof.objectSha,new Set());dependents.get(proof.objectSha).add(s);for(const e of proof.edges)if(!known(p,e))p.frontier.push({key:nodeKey(e),ref:e});advanceRev(p);return true},
  startAudit(s,r){const p=state(s);if(p.revision!==r||p.frontier.length)return false;p.phase='AUDIT';p.cursor=0;advanceRev(p);return true},
  readAuditPage(s,r,limit){calls.pages++;const p=state(s);assert.equal(p.revision,r);const all=[...p.visited.values()],objects=all.slice(p.cursor,p.cursor+limit);return {objects,done:p.cursor+objects.length===all.length,witnessSha:hash(canonical(objects))}},
  commitAuditPage(s,r,page){const p=state(s);if(p.revision!==r)return false;p.cursor+=page.objects.length;if(page.done)p.phase='RESTORE';advanceRev(p);return true},
  verifyRestore(s,p){const x=state(s.sha);calls.restores++;if(restoreBlocked||x.frontier.length||x.cursor!==x.visited.size||[...x.visited.values()].some(v=>objects.get(v.objectSha)?.version!==v.version))return null;return {complete:true,readOnly:true,segmentSha:s.sha,archiveSha:s.archiveSha,receiptSha:hash(s.sha+':restored')}},
  commitRestore(s,r){const p=state(s);if(r!==p.revision)return false;p.phase='VERIFIED';advanceRev(p);return true},
  invalidateObject(sha){for(const s of dependents.get(sha)||[]){const p=state(s),r=p.visited.get(sha)?.original;if(r){p.visited.delete(sha);p.frontier.push({key:nodeKey(r),ref:r})}p.cursor=0;p.phase='COPY';advanceRev(p)}return true},
  claimSegment(s,until){if(claims.has(s))return null;claims.add(s);return {s,until}},assertClaim:(cl,s,until)=>claims.has(s)&&cl.s===s&&now<until,releaseClaim:cl=>claims.delete(cl.s)};
 const model=w._makeC3MonthlyRaw734_(io,{epoch:'fixture'});
 const item=(r,dates,shared=false)=>({root:r,receiptSha:hash(r.sha+'receipt'),dates,shared});
 const capture=(id,items,index=0,count=1)=>({captureSha:hash(id),archiveSha:hash('archive-'+id),pageSha:hash(id+'page'+index),pageIndex:index,pageCount:count,items});
 const run=s=>model.advance(s,12,now+100000),finish=s=>{let res;for(let i=0;i<1000;i++){res=run(s);if(['RESTORED','ALREADY_VERIFIED'].includes(res.outcome))return res;}throw Error('did not converge')};
 return {model,segments,states,objects,edges,calls,item,capture,run,finish,quarantine,now:v=>now=v,fault:()=>fault=true,blockRestore:v=>restoreBlocked=v,financeVerified:v=>financeVerified=v,change:r=>objects.get(r.sha).version='changed'};
}
test('monthly index seeds 1100 roots through bounded producer pages, no 512-root cumulative ceiling',()=>{
 const f=rawFixture(),roots=Array.from({length:1100},(_,i)=>f.item(ref('root'+i),['2026-'+String(10+Math.floor(i/400)).padStart(2,'0')+'-01']));let n=0,registered=0;
 for(let i=0;i<roots.length;i+=220){const out=f.model.register(f.capture('migration',roots.slice(i,i+220),n++,5));registered+=out.segments.reduce((v,s)=>v+s.roots,0);assert.equal(out.captureEnumerationComplete,n===5);}
 assert.equal(registered,1100);assert.ok([...f.segments.values()].every(s=>s.roots.length<=80));assert.equal(f.calls.copies,0);
});
test('year rollover and delayed old month run together; already restored old segments are not due',()=>{
 const f=rawFixture(),a=f.model.register(f.capture('dec',[f.item(ref('dec'),['2026-12-30'])])).segments[0].segmentSha;f.now(2000);
 const b=f.model.register(f.capture('jan',[f.item(ref('jan'),['2027-01-04'])])).segments[0].segmentSha;
 assert.deepEqual(clone(f.model.select('2027-01')),[a,b]);f.finish(a);assert.deepEqual(clone(f.model.select('2027-01')),[b]);f.finish(b);assert.equal(f.model.select('2027-01').length,0);
});
test('one raw object used by two months copied once, late correction separate immutable segment',()=>{
 const f=rawFixture(),shared=ref('shared-source'),r=f.model.register(f.capture('cross-month',[f.item(shared,['2026-12-31','2027-01-01'])]));
 assert.equal(r.segments.length,2);for(const s of r.segments)f.finish(s.segmentSha);assert.equal(f.calls.copies,1);
 const old=r.segments.find(s=>s.month==='2026-12'),correction=f.model.register(f.capture('late-correction',[f.item(ref('corrected'),['2026-12-31'])])).segments[0];assert.equal(correction.month,'2026-12');assert.notEqual(correction.segmentSha,old.segmentSha);
 f.finish(correction.segmentSha);assert.equal(f.calls.copies,2);assert.equal(f.states.get(old.segmentSha).phase,'VERIFIED');
});
test('unknown date quarantined, shared verified metadata not guessed as current month, duplicate registration idempotent',()=>{
 const f=rawFixture(),p=f.capture('unknown',[f.item(ref('unknown'),[]),f.item(ref('common'),[],true)]);
 const a=f.model.register(p),b=f.model.register(p);assert.equal(a.unclassified,1);assert.equal(a.segments[0].month,'SHARED');assert.equal(b.segments[0].outcome,'ALREADY_ADMITTED');assert.equal(f.segments.size,1);
});
test('large graph persistent audit pages resume to independent restore, no false complete on cursor alone',()=>{
 const f=rawFixture(),root=ref('root'),children=Array.from({length:242},(_,i)=>ref('child'+i));f.edges.set(root.sha,children);
 const key=f.model.register(f.capture('large',[f.item(root,['2026-12-30'])])).segments[0].segmentSha;
 f.blockRestore(true);let last;for(let i=0;i<40;i++){last=f.run(key);if(last.outcome==='RESTORE_PENDING')break}
 assert.equal(last.outcome,'RESTORE_PENDING');assert.equal(f.calls.copies,243);assert.equal(f.calls.pages,4);assert.equal(f.states.get(key).cursor,243);assert.equal(f.states.get(key).phase,'RESTORE');
 f.blockRestore(false);assert.equal(f.finish(key).restoreVerified,true);assert.equal(f.calls.pages,4);
});
test('lost external acknowledgement reuses existing object; version drift invalidates dependent months',()=>{
 const f=rawFixture(),root=ref('shared'),a=f.model.register(f.capture('shared',[f.item(root,['2026-12-31','2027-01-01'])])).segments;
 f.fault();assert.throws(()=>f.run(a[0].segmentSha),/lost response/);assert.equal(f.calls.copies,1);
 f.finish(a[0].segmentSha);f.finish(a[1].segmentSha);assert.equal(f.calls.copies,1);
 const late=f.model.register(f.capture('late',[f.item(root,['2027-01-02'])])).segments[0].segmentSha;
 // Simulate external change during the pending capture audit.
 f.blockRestore(true);f.run(late);f.change(root);const p=f.states.get(late);p.phase='AUDIT';p.cursor=0;
 assert.equal(f.run(late).outcome,'VERSION_DRIFT');for(const a0 of a)assert.equal(f.states.get(a0.segmentSha).phase,'COPY');
});
function sourceFixture(){
 let now=1000,g,states=new Map(),proofs=new Map(),writes=0;const io={hash,now:()=>now,verifyScope:()=>g,verifyReceipt:r=>proofs.get(r),verifyDenialRecovery:r=>r==='reviewed',read:(m,k)=>states.get(m+':'+k)||null,compareAndSet:(m,k,old,next)=>{const key=m+':'+k;if(canonical(states.get(key)||null)!==canonical(old))return false;states.set(key,clone(next));writes++;return true}};
 const model=w._makeC3SourceObligations734_(io,{epoch:'fixture'}),spec=(asset,provider,date='2026-12-31',calendar='OPEN')=>({date,asset,provider,method:'NAV',contractSha:hash(provider),calendarSha:hash(date),calendar,firstDue:0});
 const grant=specs=>{g={sha:hash('grant'+now),scope:'C3_SOURCE_ONLY',financialPublicationAuthorized:false,expiresAt:now+86400000,keys:specs.map(x=>model.normalize(x).key)}};
 const issue=(x,kind,extra={})=>{const a=model.normalize(x),r=hash(a.key+kind+canonical(extra)),receipt={key:a.key,date:x.date,provider:x.provider,method:x.method,contractSha:x.contractSha,receiptSha:r,kind,...extra};proofs.set(r,receipt);return r};
 return {model,spec,grant,issue,now:v=>now=v,expire:()=>g.expiresAt=now,writes:()=>writes,state:x=>io.read(x.date.slice(0,7),model.normalize(x).key)};
}
test('two NAV providers remain independent, denied is not transferred to other source or successor day',()=>{
 const f=sourceFixture(),a=f.spec('F00001','A'),b=f.spec('F00002','B'),next=f.spec('F00002','B','2027-01-04');f.grant([a,b,next]);
 f.model.observe(a,'grant',f.issue(a,'EXACT',{rawSha:hash('a'),valueSha:hash('value-a'),appliedDate:a.date}));
 f.model.observe(b,'grant',f.issue(b,'TRANSPORT',{httpStatus:403}));
 assert.equal(f.state(a).state,'VERIFIED');assert.equal(f.state(b).state,'DENIED');assert.deepEqual(clone(f.model.plan([a,b,next],'grant').map(x=>x.asset)),['F00002']);
 assert.throws(()=>f.model.reopenDenied(b,'grant','reviewed'),/RECOVERY_SCOPE/);
 f.now(2000);f.grant([a,b,next]);assert.equal(f.model.reopenDenied(b,'new-grant','reviewed').state,'READBACK_REQUIRED');
});
test('429 and unpublished scheduling separate; correction does not silently replace old verified evidence',()=>{
 const f=sourceFixture(),a=f.spec('F00001','A'),b=f.spec('F00002','B');f.grant([a,b]);
 f.model.observe(a,'g',f.issue(a,'NOT_PUBLISHED'));f.model.observe(b,'g',f.issue(b,'TRANSPORT',{httpStatus:429,retryAfter:9000000}));
 f.now(1201000);assert.deepEqual(clone(f.model.plan([a,b],'g').map(x=>x.asset)),['F00001']);
 const first=f.issue(a,'EXACT',{rawSha:hash('raw1'),valueSha:hash('v1'),appliedDate:a.date});f.model.observe(a,'g',first);
 const old=f.state(a);f.model.observe(a,'g',f.issue(a,'EXACT',{rawSha:hash('raw2'),valueSha:hash('v2'),appliedDate:a.date}));
 assert.equal(f.state(a).state,'CORRECTION_REVIEW');assert.equal(f.state(a).previous.valueSha,old.valueSha);
 f.expire();assert.equal(f.model.plan([a,b],'g').length,0);
});
test('verified closed/no-publication carry only with exact authority and evidence',()=>{
 const f=sourceFixture(),a=f.spec('F00001','A','2026-12-31','NO_PUBLICATION');f.grant([a]);assert.equal(f.model.plan([a],'g').length,0);
 assert.throws(()=>f.model.observe(a,'g',f.issue(a,'APPROVED_CARRY',{rawSha:hash('raw'),valueSha:hash('value'),appliedDate:'2026-12-30'})),/PROOF/);
 assert.equal(f.model.observe(a,'g',f.issue(a,'APPROVED_CARRY',{rawSha:hash('raw'),valueSha:hash('value'),appliedDate:'2026-12-30',carryPolicySha:hash('policy')})).state,'VERIFIED');
});

const task=(id,lane,cost,extra={})=>({id,lane,operation:lane==='finance'?'NEW_WRITE':'PHASE',due:0,createdAt:0,costMs:cost,maxWaitMs:600000,scopeUntil:10000000,verifiedScope:true,readiness:true,dependencies:[],...extra});
const plan=(tasks,extra={})=>w._planC3Work734_({now:1000,hardEnd:331000,safeTailMs:30000,tasks,completed:{},writerIdle:true,uncertainWriter:false,...extra});
test('runtime budget phase readiness splits independent lanes; irrelevant waiting data does not block ready finance',()=>{
 const a=plan([task('old-source','source',60000,{readiness:false}),task('today','finance',150000),task('raw-old','raw',50000),task('display','display',10000)]);
 assert.deepEqual(clone(a.chosen.map(x=>x.id)),['today','raw-old','display']);assert.equal(a.proposedMs,210000);assert.equal(a.publicationAuthorized,false);
});
test('unresolved Writer blocks new write but not exact readback, source or old immutable backup',()=>{
 const a=plan([task('write','finance',150000),task('readback','finance',60000,{operation:'RECONCILE_ONLY'}),task('nav','source',60000),task('old-month','raw',80000)],{uncertainWriter:true,writerIdle:false});
 assert.deepEqual(clone(a.chosen.map(x=>x.id)),['readback','nav','old-month']);assert.equal(a.writerOpen,false);
});
test('overdue old monthly backup obtains a phase even when a long finance phase would consume whole budget',()=>{
 const tasks=[task('finance','finance',270000),task('old-raw','raw',60000)];
 const first=plan(tasks,{now:1200000,hardEnd:1530000,lastServedMs:{finance:1190000,raw:0}});
 assert.deepEqual(clone(first.chosen.map(x=>x.id)),['old-raw']);
 const second=plan(tasks,{now:2100000,hardEnd:2430000,lastServedMs:{finance:1190000,raw:2090000}});
 assert.deepEqual(clone(second.chosen.map(x=>x.id)),['finance']);
});
test('unverified scope, unresolved dependency, expired duty, or excessive phase cost cannot be scheduled',()=>{
 const p=plan([task('bad','source',10000,{verifiedScope:false}),task('dep','finance',10000,{dependencies:['missing']}),task('expired','raw',10000,{scopeUntil:900}),task('too-long','primary',301000),task('ok','display',10000)]);
 assert.deepEqual(clone(p.chosen.map(x=>x.id)),['ok']);
});

test('actual existing receipt schema classifies requested cross-month NAV and dated FX without decoding RAW bytes',()=>{
 const a=fs.readFileSync(new URL('./confirmed-portable-backup.gs.txt',import.meta.url),'utf8'),b=fs.readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 const fn=(s,n)=>{const i=s.indexOf('function '+n+'('),j=s.indexOf('\nfunction ',i+10);return s.slice(i,j)};
 vm.runInContext(fn(a,'_confirmedPortableEvidenceKind734_')+'\n'+fn(b,'_readJointCashRecord734_'),w);
 const cfg={epoch:'fixture_epoch123',projectId:'project',cloudAppId:'app',packageSha:hash('package')},files=new Map();let reads=0;
 const env={hash,readAppData:r=>{reads++;assert.notEqual(r.name.includes('-market-raw-'),true);return files.get(r.id)}};
 const make=(kind,data)=>{const text=JSON.stringify({...data,...cfg,kind}),sha=hash(text),r={id:'fixture-evidence-'+String(files.size+1).padStart(15,'0'),name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',sha};files.set(r.id,{name:r.name,text});return r};
 const nav=make('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job:{kind:'NAV',from:'2026-12-31',to:'2027-01-02'},observedAt:Date.parse('2027-01-03')});
 assert.deepEqual(clone(w._c3ClassifyMonthlyRawRoot734_(env,cfg,nav).dates),['2026-12-31','2027-01-01','2027-01-02']);
 const fx=make('kmb-fx-source',{scope:'KMB_MAR_SOURCE_ONLY',target:'2026-12-30'});assert.deepEqual(clone(w._c3ClassifyMonthlyRawRoot734_(env,cfg,fx).dates),['2026-12-30']);
 const common=make('market-source-plan',{});assert.equal(w._c3ClassifyMonthlyRawRoot734_(env,cfg,common).shared,true);
 const raw=make('market-raw',{base64:'private synthetic bytes'}),before=reads;assert.equal(w._c3ClassifyMonthlyRawRoot734_(env,cfg,raw).dates.length,0);assert.equal(reads,before);
 const bad=make('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',job:{kind:'NAV',from:'2026-01-01',to:'2026-12-31'}});assert.equal(w._c3ClassifyMonthlyRawRoot734_(env,cfg,bad).dates.length,0);
 files.get(nav.id).text+='tamper';assert.throws(()=>w._c3ClassifyMonthlyRawRoot734_(env,cfg,nav),/DIGEST/);
});

test('changed financial archive/capture alone reuses exact completed monthly RAW segment, requires separate archive proof',()=>{
 const f=rawFixture(),r=ref('same raw'),item=f.item(r,['2026-12-31']),a=f.capture('capture-A',[item]),b=f.capture('capture-B',[item]);
 const first=f.model.register(a).segments[0];f.finish(first.segmentSha);assert.equal(f.model.verifyCaptureRestore(a).restoreVerified,true);
 const second=f.model.register(b).segments[0];assert.equal(second.segmentSha,first.segmentSha);assert.equal(second.outcome,'ALREADY_ADMITTED');assert.equal(f.model.select('2026-12').length,0);assert.equal(f.calls.copies,1);
 f.financeVerified(false);assert.equal(f.model.verifyCaptureRestore(b).restoreVerified,false);f.financeVerified(true);assert.equal(f.model.verifyCaptureRestore(b).restoreVerified,true);
});
