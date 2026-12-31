import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS')},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS')}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-c4-checkpoint-calculator734','confirmed-c4-month-runtime734','confirmed-c4-replay734','confirmed-c4-migration734','confirmed-c4-storage734','confirmed-c4-control734','confirmed-c4-source734','confirmed-c4-backup734'].map(load).join('\n'),ctx);
const c=ctx._confirmedInputCanonical_,eq=(a,b)=>assert.equal(c(a),c(b)),calc=ctx._makeC4CheckpointCalculator734_(),legacy=ctx._makeConfirmedFinancialCalculator_();
const schema={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
const prev='2026-11-30',date='2026-12-01';
function fixture(){return {
 ledger:[[prev,'buy','','Domestic','005930',10,100,'주식','',0,'','','','trade-1'],[prev,'buy','','US stock','NVDA',2,7000,'주식','',0,'',5,1400,'trade-2'],[prev,'buy','','Fund','F00001',1,1000,'펀드','',0,'','','','trade-3'],[date,'sell','','Domestic','005930',2,110,'주식','',0,'','','','trade-4']],
 nav:[[prev,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']],
 fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',prev,1000,'']],
 closingPrices:[[prev,'005930','Domestic',110,'','KRX'],[prev,'NVDA','US stock',6,'','NH_CLOSE'],[date,'005930','Domestic',120,'','KRX']],
 fx:[[prev,'USD',1400,'synthetic-official-fx','MAR']],
 referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['NVDA','US stock','주식','','USD','US'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}
};}
function args(d,inputs){return {date:d,kind:'DAILY_CLOSE',calculationVersion:'gas-history-source-954fd4ae-r2',manifest:{components:Object.fromEntries(Object.entries(schema).map(([n,s])=>[n,{schema:s,asOf:d,confirmed:true}]))},inputs,includeAttribution:true}}
function segment(data,from,to){return Object.fromEntries(Object.entries(data).map(([k,v])=>[k,Array.isArray(v)?v.filter(r=>{const d=r[k==='fundUnits'?3:0];return (!from||d>=from)&&d<=to}):v]))}
function open(data){return calc({...args(prev,segment(data,null,prev)),c4Month:'2026-11',c4Genesis:true,c4Seal:true}).opening}
function replay(data,groups=[]){return calc({...args(date,segment(data,date,date)),c4Month:'2026-12',c4Opening:open(data),c4NavGroups:groups})}
function parity(data,groups=[]){const out=replay(data,groups),full=legacy(args(date,data));eq(out.rows,full.rows);eq(out.attribution,full.attribution);assert.equal(out.confirmed,false);return out}
test('exact original calculator parity across month: domestic realized cost, US acquisition FX, NAV carry',()=>{
 const r=parity(fixture());assert.equal(r.rows[0][3],8);assert.equal(r.rows[0][5],800);assert.equal(r.rows[0][7],960);assert.equal(r.rows[2][7],1200);assert.equal(r.attribution.complete,true);
});
test('unrounded state survives fractional holdings, same-day sale ordering and split',()=>{
 const f=fixture();f.ledger[0][5]=9.99994;f.ledger[0][6]=100.37;f.ledger.push([date,'split','','Domestic','005930','','','주식','',3,'','','','split1'],[date,'sell','','Domestic','005930',1.23456,99,'주식','',0,'','','','sell2']);parity(f);
});
test('sell/rebuy, fund unit zero and new valid reference registration',()=>{
 const f=fixture();f.fundUnits.push(['F00001','Fund','HANWHA_2045_CRPE',date,0,'']);f.ledger.push([date,'sell','','US stock','NVDA',2,8000,'주식','',0,'','','','sell3'],[date,'buy','','US stock','NVDA',1,8400,'주식','',0,'',6,1400,'buy4']);
 const r=parity(f);assert.ok(!r.rows.some(x=>x[1]==='F00001'));
 const old=open(f),next=segment(f,date,date);next.referenceData=clone(next.referenceData);next.referenceData.codeRows.push(['000660','New','주식','','KRW','KRX']);
 assert.ok(calc({...args(date,next),c4Month:'2026-12',c4Opening:old}).rows.length);
});
test('late NAV exact historic source-day lookup: no repeated full history; conflicts remain rejected',()=>{
 const f=fixture();const g={code:'F00001',sourceDate:prev,rows:clone(f.nav)};
 f.nav.push([date,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']);
 parity(f,[g]);assert.throws(()=>replay(f),/C4_NAV_GROUP_REQUIRED/);
 f.nav[1][3]=1300;assert.throws(()=>legacy(args(date,f)),/NAV 충돌/);assert.throws(()=>replay(f,[g]),/NAV 충돌/);
});
test('split across boundary cannot carry old quote; missing or stale price and FX do not become confirmed',()=>{
 const f=fixture();f.ledger.push([date,'split','','US stock','NVDA','','','주식','',2,'','','','split3']);
 assert.throws(()=>legacy(args(date,f)),/주식분할 이후 종가 미확정/);assert.throws(()=>replay(f),/주식분할 이후 종가 미확정/);
 f.closingPrices.push([date,'NVDA','US stock',3,'','NH_CLOSE']);parity(f);
});
test('month boundary US effective date and auto vs manual source ranking',()=>{
 const f=fixture();f.closingPrices=f.closingPrices.filter(r=>r[1]!=='NVDA');
 f.closingPrices.push(['2026-11-29','NVDA','US stock',5,'','NH_CLOSE'],[prev,'NVDA','US stock',6,date+' 06:00:00','NH_US_CLOSE734']);
 f.closingPrices.push([date,'005930','Domestic',900,date+' 10:00:00','MANUAL']);const r=parity(f);assert.equal(r.rows[0][7],960);assert.equal(r.rows[1][10],'NH_US_CLOSE734@'+prev);
});
function runtimeFixture(physical=false){
 const local=new Map(),external=new Map(),queue=[],backed=new Set(),navIndex=new Map();
 let head=null,lost=false;const stats={localReads:0,localWrites:0,externalChecks:0,externalWrites:0,externalReads:0,headWrites:0,localBytes:0,externalBytes:0};
 const readMap=(map,r,isExternal)=>{if(physical&&!isExternal)assert.equal(r.id,'file-'+r.sha);const t=map.get(r.sha);if(isExternal){stats.externalReads++;stats.externalBytes+=Buffer.byteLength(t||'')}else{stats.localReads++;stats.localBytes+=Buffer.byteLength(t||'')}return t??null};
 const io={hash,now:()=>1000,readHead:()=>clone(head),readLocal:r=>readMap(local,r,false),readExternal:r=>readMap(external,r,true),
 ensureLocal(r,t){assert.equal(hash(t),r.sha);if(!local.has(r.sha)){stats.localWrites++;local.set(r.sha,t)}return {ref:physical?{...r,id:'file-'+r.sha}:r,text:local.get(r.sha),verified:true}},
 verifyWork:(w)=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),
 readHistoricalNavGroups(keys){const refs=keys.map(k=>navIndex.get(c(k)));return {verified:refs.every(Boolean),refs}},
 commitHead(expected,next,obligation){if(c(head)!==c(expected))return false;head=clone(next);stats.headWrites++;queue.push({head:clone(obligation.backup),cursor:0});if(lost){lost=false;throw Error('ACK_LOST')}return true},
 nextBackup:()=>queue.length?clone(queue[0]):null,
 verifyExternalBatch(rs){stats.externalChecks++;return rs.filter(r=>external.has(r.sha)&&hash(external.get(r.sha))===r.sha)},
 ensureExternal(r,t){if(external.has(r.sha)&&external.get(r.sha)!==t)throw Error('EXTERNAL_CONFLICT');if(!external.has(r.sha)){stats.externalWrites++;external.set(r.sha,t)}return {ref:r,text:external.get(r.sha),verified:true}},
 verifyRestoreManifest(r,m,refs){return refs.every(x=>external.has(x.sha)&&hash(external.get(x.sha))===x.sha)&&(!m.previous||backed.has(m.previous.sha))},
 commitBackup(job,cursor,done){assert.equal(c(job),c(queue[0]));if(done){backed.add(job.head.sha);queue.shift()}else queue[0].cursor=cursor;return true}
 };
 const machine=ctx._makeC4MonthlyRuntime734_(io,{epoch:'synthetic-c4',requirePhysicalIds:physical});
 function req(d,data,extra={}){const changes=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,{schema:schema[k],asOf:d,data:v}]));return {status:'READY',scope:'C4_ISOLATED734',verified:true,date:d,base:clone(head),workSha:hash(c([d,changes,extra])),changes,sourceRefs:[],...extra}}
 function drain(){let n=0;while(queue.length){assert.ok(++n<30);machine.backupStep(3)}return n}
 function navGroup(g){const body=c({epoch:'synthetic-c4',kind:'navGroup',body:g}),r={kind:'navGroup',sha:hash(body),...(physical?{id:'file-'+hash(body)}:{})};local.set(r.sha,body);navIndex.set(c({code:g.code,sourceDate:g.sourceDate}),r);return r}
 return {machine,io,req,drain,stats,local,external,queue,head:()=>clone(head),lose:()=>lost=true,navGroup};
}
test('C4 single coordinated lifecycle: month seal -> new month -> one display -> independent restore; no legacy use',()=>{
 const x=runtimeFixture(),f=fixture(),first=x.machine.apply(x.req(prev,segment(f,null,prev),{migration:true,seal:true}));
 assert.equal(first.status,'COMMITTED');assert.ok(x.drain()>1);
 const second=x.machine.apply(x.req(date,segment(f,date,date)));assert.equal(second.status,'COMMITTED');x.drain();
 const before=x.stats.externalWrites;x.local.clear();const saved=x.machine.restore(second.head);eq(saved.result.rows,legacy(args(date,f)).rows);eq(saved.display.rows,saved.result.rows);assert.equal(saved.readOnly,true);assert.equal(x.stats.externalWrites,before);
});
test('unchanged work and approval renewal no financial export, no object write, no external copy',()=>{
 const x=runtimeFixture(),f=fixture(),r=x.req(prev,segment(f,null,prev),{migration:true,seal:true});x.machine.apply(r);x.drain();
 const before=clone(x.stats);const sameReq={...r,base:x.head(),migration:false,workSha:hash('new-lease')};
 assert.equal(x.machine.tick(sameReq).work.status,'NO_CHANGE');assert.equal(x.stats.localWrites,before.localWrites);assert.equal(x.stats.headWrites,before.headWrites);assert.equal(x.stats.externalWrites,before.externalWrites);assert.equal(x.stats.externalChecks,before.externalChecks);assert.equal(x.stats.localReads-before.localReads,1);
});
test('lost commit acknowledgment, idempotency, stable content reuse and bounded backup resume',()=>{
 const x=runtimeFixture(),f=fixture(),r=x.req(prev,segment(f,null,prev),{migration:true,seal:true});x.lose();const a=x.machine.apply(r);assert.equal(a.status,'RECONCILED');
 assert.equal(x.machine.apply(r).status,'NO_CHANGE');assert.equal(x.stats.headWrites,1);
 const b=x.machine.backupStep(2);assert.equal(b.status,'RESUME');assert.equal(x.queue[0].cursor,2);x.drain();
 const before=x.stats.externalWrites;const next=x.machine.apply(x.req(date,segment(f,date,date)));assert.equal(next.status,'COMMITTED');x.drain();
 assert.ok(x.stats.externalWrites-before<9); // unchanged master and opening reuse
});
test('normal source WAIT does not block backup; prior-month NAV group is directly fetched; no hole hidden',()=>{
 const x=runtimeFixture(),f=fixture();x.machine.apply(x.req(prev,segment(f,null,prev),{migration:true,seal:true}));
 const p=x.machine.tick({status:'WAIT'},2);assert.equal(p.work.status,'WAIT');assert.equal(p.backup.status,'RESUME');x.drain();
 const g={code:'F00001',sourceDate:prev,rows:clone(f.nav)};
 f.nav.push([date,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']);
 const r=x.req(date,segment(f,date,date));assert.equal(x.machine.apply(r).status,'WAIT');x.navGroup(g);
 const y=x.machine.apply(r);assert.equal(y.status,'COMMITTED');x.drain();eq(x.machine.restore(y.head).result.rows,legacy(args(date,f)).rows);
});
test('stale plans, earlier-date corrections and corrupt external object never advance financial head',()=>{
 const x=runtimeFixture(),f=fixture(),a=x.machine.apply(x.req(prev,segment(f,null,prev),{migration:true,seal:true}));x.drain();
 const bad=x.req(date,segment(f,date,date),{base:null});assert.throws(()=>x.machine.apply(bad),/STALE_PLAN/);eq(x.head(),a.head);
 assert.equal(x.machine.apply({status:'REPLAY',from:'2026-10-15'}).status,'REPLAY_REQUIRED');eq(x.head(),a.head);
 x.external.set(a.head.sha,'tampered');assert.throws(()=>x.machine.restore(a.head),/READBACK/);eq(x.head(),a.head);
});
test('1/12/60/120-month synthetic benchmark: exact outputs, bounded active window and actual row/byte counts',()=>{
 const empty={ledger:[],nav:[],fundUnits:[],closingPrices:[],fx:[],referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX']],settings:{}}};
 const history=clone(empty),bench=[];let opening=null;
 for(let i=0;i<120;i++){
  const start=new Date(Date.UTC(2017,i,1)).toISOString().slice(0,10),last=new Date(Date.UTC(2017,i+1,0)).toISOString().slice(0,10);
  const current=clone(empty);current.ledger.push([start,'buy','','Domestic','005930',1.00003,100+i,'주식','',0,'','','','trade-'+i]);
  for(let d=1;d<=20;d++)current.closingPrices.push([start.slice(0,8)+String(d).padStart(2,'0'),'005930','Domestic',150+i,'','KRX']);
  current.closingPrices.push([last,'005930','Domestic',151+i,'','KRX']);
  for(const k of ['ledger','closingPrices'])history[k].push(...current[k]);
  const started=Date.now(),out=calc({...args(last,current),c4Month:last.slice(0,7),c4Opening:opening,c4Genesis:!opening,c4Seal:true});const c4Ms=Date.now()-started;
  if([0,11,59,119].includes(i)){
   const oldStarted=Date.now(),full=legacy(args(last,history)),legacyMs=Date.now()-oldStarted;eq(out.rows,full.rows);eq(out.attribution,full.attribution);
   bench.push({months:i+1,legacyRows:history.ledger.length+history.closingPrices.length,c4Rows:current.ledger.length+current.closingPrices.length,
    legacyBytes:Buffer.byteLength(JSON.stringify(history)),c4Bytes:Buffer.byteLength(JSON.stringify({current,opening})),legacyMs,c4Ms});
  }
  opening=clone(out.opening);
 }
 assert.equal(bench[3].legacyRows,2640);assert.equal(bench[3].c4Rows,22);assert.ok(bench[3].c4Bytes<bench[3].legacyBytes);
 console.log('C4_SYNTHETIC_BENCHMARK '+JSON.stringify(bench));
});

test('common shadow replay reuses normal engine, resumes, never promotes production and guards stale live basis',()=>{
 const normal=runtimeFixture(),f=fixture(),live=normal.machine.apply(normal.req(prev,segment(f,null,prev),{migration:true,seal:true})).head;normal.drain();
 const shadow=runtimeFixture();let job={state:'REPLAY',from:prev,through:date,baseLive:live,jobSha:hash('job'),cursor:0},changed=false,ackLost=false;
 const jobs=[{d:prev,data:segment(f,null,prev),extra:{migration:true,seal:true}},{d:date,data:segment(f,date,date),extra:{}}];
 let cached=null;
 const io={now:()=>0,readJob:()=>clone(job),readLiveHead:()=>changed?{kind:'monthCommit',sha:hash('changed-live')}:normal.head(),
  readNext(j){if(j.cursor===2)return {status:'END',head:shadow.head()};if(!cached){const a=jobs[j.cursor];cached={status:'WORK',cursor:String(j.cursor),work:shadow.req(a.d,a.data,a.extra)}}return cached},
  applyShadow(j,w){return shadow.machine.apply(w)},
  advance(j,n,r){if(ackLost){ackLost=false;return false}job.cursor++;job.lastDate=n.work.date;cached=null;return true},
  verifyClosure(j,n){shadow.drain();return c(shadow.machine.restore(n.head).result.rows)===c(legacy(args(date,f)).rows)},
  markReady(){job.state='READY_FOR_REVIEW';return true}
 };
 const replay=ctx._makeC4ReplayCoordinator734_(io);
 ackLost=true;assert.equal(replay.step().status,'CHECKPOINT_HELD');assert.equal(shadow.stats.headWrites,1);
 assert.equal(replay.step().status,'RESUME');assert.equal(shadow.stats.headWrites,1);
 changed=true;assert.equal(replay.step().status,'REBASE_REQUIRED');changed=false;
 assert.equal(replay.step().status,'RESUME');assert.equal(replay.step().status,'READY_FOR_REVIEW');eq(normal.head(),live);
});
test('coverage metadata is not data identity; unchanged reference data reuses exact local and external content',()=>{
 const x=runtimeFixture(),f=fixture(),a=x.machine.apply(x.req(prev,segment(f,null,prev),{migration:true,seal:true}));x.drain();
 const before=x.machine.restore(a.head),b=x.machine.apply(x.req(date,segment(f,date,date)));x.drain();
 const after=x.machine.restore(b.head);eq(before.manifest.components.referenceData,after.manifest.components.referenceData);
 assert.equal(before.manifest.coverage.referenceData.asOf,prev);assert.equal(after.manifest.coverage.referenceData.asOf,date);
});

function migrationBaseline(data=fixture(),d=date){
 const f=args(d,data),bundle={generation:1,calculationVersion:f.calculationVersion,inputs:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,{
  schema:schema[k],origin:'synthetic',revision:'r1',asOf:d,marketDates:{KRX:k==='closingPrices'?d:null,US:k==='closingPrices'?d:null,FX:k==='fx'?d:null},
  confirmed:true,contentSha:hash(c(v)),data:v}]))};
 const rows=legacy(f).rows,snapshot={schema:1,epoch:'synthetic-original',generation:1,digest:hash(JSON.stringify(rows)),rows,journal:[],source:ctx._confirmedInputManifest_(bundle,hash).source};
 return {verified:true,archiveSha:hash(c([bundle,snapshot])),bundle,snapshot};
}
test('C4 migration: exact original financial bundle and snapshot canonical roundtrip, monthly and yearly sparse ledger',()=>{
 const f=fixture(),base=migrationBaseline(f);
 // deliberately preserve input same-day and cross-month order from authority
 for(const span of ['MONTH','YEAR']){
  const codec=ctx._makeC4Migration734_({hash,verifyBaseline:r=>r},{epoch:'synthetic-c4',ledgerSpan:span,rowsPerChunk:80});
  const p=codec.plan(base),map=new Map(p.objects.map(o=>[hash(c(o)),o]));let reads=0;
  const read=r=>{reads++;return map.get(r.sha)};
  const restored=codec.restore(p.manifest,p.manifestSha,read);eq(restored.bundle,base.bundle);eq(restored.snapshot,base.snapshot);
  reads=0;eq(codec.period(p.manifest,p.manifestSha,'ledger','2026-12',read),[f.ledger[3]]);assert.ok(reads<=1);
  reads=0;eq(codec.navGroup(p.manifest,p.manifestSha,'F00001',prev,read).rows,f.nav);assert.equal(reads,2);
  let cursor=0;while(cursor<p.objects.length){const q=codec.page(p,cursor,3);assert.ok(q.items.length<=3);cursor=q.next}assert.equal(cursor,p.objects.length);
  const missing=p.manifest.partitions.ledger.groups[span==='YEAR'?'2026':'2026-11'][0];map.delete(missing.sha);
  assert.throws(()=>codec.restore(p.manifest,p.manifestSha,read),/READBACK/);
 }
});
test('migration respects changed data and ambiguous baseline: no silent original omission',()=>{
 const b=migrationBaseline(),codec=ctx._makeC4Migration734_({hash,verifyBaseline:r=>r},{epoch:'synthetic-c4',ledgerSpan:'MONTH',rowsPerChunk:80});
 const bad=clone(b);bad.bundle.inputs.ledger.data.pop();assert.throws(()=>codec.plan(bad),/CONTENT_HASH_MISMATCH/);
 const p=codec.plan(b);const wrong=clone(p.manifest);wrong.bundleSha=hash('wrong');assert.throws(()=>codec.restore(wrong,p.manifestSha,()=>null),/MANIFEST/);
});

test('direct physical IDs remain in committed refs; content identity ignores coverage and provider ID',()=>{
 const x=runtimeFixture(true),f=fixture(),a=x.machine.apply(x.req(prev,segment(f,null,prev),{migration:true,seal:true}));x.drain();
 const first=x.machine.restore(a.head),next=x.machine.apply(x.req(date,segment(f,date,date)));x.drain();
 const second=x.machine.restore(next.head);eq(first.manifest.components.referenceData,second.manifest.components.referenceData);
 assert.ok(second.manifest.components.referenceData.id);assert.ok(next.head.id);eq(second.result.rows,legacy(args(date,f)).rows);
});

function storageFixture(){
 const epoch='c4-synthetic-storage',folderId='external-folder-123456789',files=new Map(),texts=new Map(),proofs=new Map();
 let serial=0,lost=false;const calls={meta:0,media:0,list:0,batch:0,create:0,proof:0};
 files.set(folderId,{id:folderId,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,spaces:['drive']});
 const list=(ns,p)=>({complete:true,files:[...files.values()].filter(f=>ns.includes(f.name)&&f.parents?.includes(p)).map(clone)});
 const io={hash,getMetadata(id){calls.meta++;return clone(files.get(id))},readBytes(id){calls.media++;return texts.get(id)},
  findExact(n,p){calls.list++;return list([n],p)},findBatch(ns,p){calls.batch++;return list(ns,p)},
  create(n,t,p){calls.create++;const id='c4-synthetic-file-'+String(++serial).padStart(6,'0'),f={id,name:n,parents:[p],mimeType:'application/json',ownedByMe:true,shared:false,trashed:false,spaces:[p==='appDataFolder'?'appDataFolder':'drive'],version:'1'};
   files.set(id,f);texts.set(id,t);if(lost){lost=false;throw Error('ACK_LOST')}return clone(f)},
  readProofs(rs){return rs.map(r=>proofs.get(r.sha)).filter(Boolean).map(clone)},
  commitProof(p){calls.proof++;proofs.set(p.sha,clone(p));return true}
 };
 const cfg={epoch,externalFolderId:folderId};
 const make=()=>ctx._makeC4Storage734_(io,cfg);
 const payload=body=>{const text=c({epoch,kind:'ledger',body}),ref={kind:'ledger',sha:hash(text)};return {text,ref}};
 return {io,make,cfg,calls,files,texts,proofs,payload,lose:()=>lost=true,folderId};
}
test('physical storage exact ID avoids list on reads; content write lost response reconciles without duplicate',()=>{
 const f=storageFixture(),p=f.payload({rows:[1,2]}),s=f.make();
 f.lose();assert.throws(()=>s.ensureLocal(p.ref,p.text),/ACK_LOST/);const saved=s.ensureLocal(p.ref,p.text);assert.equal(f.calls.create,1);
 const before=clone(f.calls);assert.equal(s.readLocal(saved.ref),p.text);assert.equal(f.calls.list,before.list);assert.equal(f.calls.meta-before.meta,1);assert.equal(f.calls.media-before.media,1);
});
test('external proof batch uses metadata only, version drift revalidates; corrupted content and shared folder fail closed',()=>{
 const f=storageFixture(),p=f.payload({rows:[1,2]}),s=f.make(),local=s.ensureLocal(p.ref,p.text);s.ensureExternal(local.ref,p.text);
 const before=clone(f.calls),stable=s.verifyExternalBatch([local.ref]);eq(stable,[local.ref]);assert.equal(f.calls.media,before.media);assert.equal(f.calls.batch-before.batch,1);assert.equal(f.calls.create,before.create);
 const proof=f.proofs.get(local.ref.sha),file=f.files.get(proof.externalId);file.version='2';
 eq(s.verifyExternalBatch([local.ref]),[]);s.ensureExternal(local.ref,p.text);assert.equal(f.proofs.get(local.ref.sha).version,'2');assert.equal(f.calls.create,before.create);
 f.texts.set(proof.externalId,'tampered');file.version='3';assert.throws(()=>s.ensureExternal(local.ref,p.text),/HASH/);
 f.files.get(f.folderId).shared=true;assert.throws(()=>f.make().verifyExternalBatch([local.ref]),/FOLDER/);
});
test('external restore does not require primary object ID or proof index',()=>{
 const f=storageFixture(),p=f.payload({rows:[1]}),s=f.make(),a=s.ensureLocal(p.ref,p.text);s.ensureExternal(a.ref,p.text);
 f.files.delete(a.ref.id);f.texts.delete(a.ref.id);f.proofs.clear();
 assert.equal(f.make().readExternal(a.ref),p.text);
});

function controlFixture(pageSize=4){
 const commits=new Map(),pages=new Map();let state=null,reads=0,puts=0;
 const initial={schema:'C4_CONTROL_V1',head:null,backed:null,sweep:null};
 const io={readControl:()=>state?clone(state):null,casControl(a,b){if(c(state??initial)!==c(a))return false;state=clone(b);return true},
  readCommit(r){reads++;return commits.get(r.sha)},putPage(p){puts++;const r={kind:'backupQueue',sha:hash(c(p))};pages.set(r.sha,clone(p));return r},
  readPage:r=>pages.get(r.sha),verifyCommitScope:(a,b,s)=>s.verifiedScope==='C4_ISOLATED734'};
 const ctrl=ctx._makeC4Control734_(io,{pageSize});
 function append(i){const prev=ctrl.readHead(),r={kind:'monthCommit',sha:hash(c([i,prev]))};commits.set(r.sha,{previous:prev});assert.equal(ctrl.commitHead(prev,r,{backup:r,verifiedScope:'C4_ISOLATED734'}),true);return r}
 return {ctrl,append,pages,commits,reads:()=>reads,puts:()=>puts};
}
test('control: healthy one-commit backup uses no extra queue files; exact pointer ACK',()=>{
 const f=controlFixture(),a=f.append(1),j=f.ctrl.nextBackup();eq(j.head,a);assert.equal(f.puts(),0);assert.equal(f.ctrl.commitBackup(j,2,false),true);
 const sameJob=f.ctrl.nextBackup();assert.equal(sameJob.cursor,2);assert.equal(f.ctrl.commitBackup(sameJob,4,true),true);assert.equal(f.ctrl.nextBackup(),null);
});
test('control: 35 missed generations automatically drain FIFO with bounded discovery, new head does not block backup',()=>{
 const f=controlFixture(),expected=[];for(let i=1;i<=35;i++)expected.push(f.append(i));
 let emitted=[],iterations=0;
 while(emitted.length<36){
  assert.ok(++iterations<100);const before=f.reads(),j=f.ctrl.nextBackup();assert.ok(f.reads()-before<=4);
  if(iterations===2)expected.push(f.append(36));if(j.preparing)continue;
  emitted.push(j.head);assert.equal(f.ctrl.commitBackup(j,1,true),true);
 }
 eq(emitted,expected);assert.equal(f.ctrl.nextBackup(),null);assert.ok(f.puts()<15);eq(f.ctrl.inspect().backed,f.ctrl.readHead());
});
test('control: lost derived queue page is recoverable without skipping financial generation',()=>{
 const f=controlFixture(),expected=[];for(let i=1;i<=12;i++)expected.push(f.append(i));
 let emitted=[],i=0,deleted=false;
 while(emitted.length<12){
  assert.ok(++i<100);const j=f.ctrl.nextBackup();if(j.preparing)continue;
  if(!deleted&&f.ctrl.inspect().sweep.stack){f.pages.delete(f.ctrl.inspect().sweep.stack.sha);deleted=true}
  emitted.push(j.head);assert.equal(f.ctrl.commitBackup(j,1,true),true);
 }
 eq(emitted,expected);assert.equal(f.ctrl.nextBackup(),null);assert.ok(deleted);
});
test('integrated physical-reference storage + compact control + month calculation + external restore',()=>{
 const f=storageFixture(),storage=f.make(),state={value:null},initial={schema:'C4_CONTROL_V1',head:null,backed:null,sweep:null};
 const readBody=r=>JSON.parse(storage.readLocal(r)).body;
 const control=ctx._makeC4Control734_({readControl:()=>state.value?clone(state.value):null,
  casControl(a,b){if(c(state.value??initial)!==c(a))return false;state.value=clone(b);return true},
  readCommit:readBody,putPage(p){const text=c({epoch:f.cfg.epoch,kind:'backupQueue',body:p});return storage.ensureLocal({kind:'backupQueue',sha:hash(text)},text).ref},
  readPage:readBody,verifyCommitScope:()=>true},{pageSize:4});
 const machine=ctx._makeC4MonthlyRuntime734_({...storage,hash,now:()=>0,readHead:control.readHead,commitHead:control.commitHead,nextBackup:control.nextBackup,commitBackup:control.commitBackup,
  verifyWork:w=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),readHistoricalNavGroups:()=>({verified:true,refs:[]}),
  verifyRestoreManifest(head,m,refs){return storage.verifyExternalBatch(refs.slice(0,16)).length===refs.length&&(!m.previous||!!storage.readExternal(m.previous))}},
  {epoch:f.cfg.epoch,requirePhysicalIds:true});
 const data=fixture();
 function req(d,inputs,extra={}){return {status:'READY',scope:'C4_ISOLATED734',verified:true,date:d,base:control.readHead(),workSha:hash(c([d,inputs,extra])),changes:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{schema:schema[k],asOf:d,data:v}])),sourceRefs:[],...extra}}
 const a=machine.tick(req(prev,segment(data,null,prev),{migration:true,seal:true}),4);assert.equal(a.work.status,'COMMITTED');
 const b=machine.tick(req(date,segment(data,date,date)),4);assert.equal(b.work.status,'COMMITTED');
 let loops=0;while(!sameHeads()){assert.ok(++loops<20);machine.backupStep(4)}
 function sameHeads(){return c(control.inspect().backed)===c(control.readHead())}
 const before=f.calls.create;const noop=machine.tick(req(date,segment(data,date,date)));assert.equal(noop.work.status,'NO_CHANGE');assert.equal(f.calls.create,before);
 for(const [id,meta] of f.files)if(meta.spaces.includes('appDataFolder')){f.files.delete(id);f.texts.delete(id)}
 f.proofs.clear();const restored=machine.restore(b.work.head);eq(restored.result.rows,legacy(args(date,data)).rows);assert.equal(restored.readOnly,true);
});

function sourceFixture(){
 let now=1000,materializations=0,previous=null;const rows=new Map(),epoch='c4-synthetic-source';
 const source=(asset,source,firstDue=1000)=>({asset,source,date,contractSha:hash(source),calendarSha:hash('calendar'),firstDue,retryMs:100});
 const specs=[source('005930','NH',1200),source('F00001','NAV',1000),source('USD','FX',1000)];
 const key=s=>hash(c([epoch,s.asset,s.source,s.date,s.contractSha,s.calendarSha]));
 const plan={verified:true,date,basisSha:hash('exact-holdings-and-ledger'),specs,seal:false,publish:true};
 const scope={verified:true,scope:'C4_SOURCE_READ734',until:5000,keys:specs.map(key)};
 const io={hash,now:()=>now,verifyRequired:p=>p,verifyScope:g=>g,read:k=>rows.get(k),compareAndSet(k,rev,n){if((rows.get(k)?.revision||0)!==rev)return false;rows.set(k,clone(n));return true},
  verifyReceipt:(s,r)=>r,verifyRecovery:(s,before,proof)=>proof==='approved-recovery',readWorkKey:()=>previous,
  materializePeriod(r,e,head){materializations++;return {verified:true,date:r.date,basisSha:r.basisSha,base:head??null,changes:{},migration:false}}};
 const machine=ctx._makeC4Source734_(io,{epoch});
 function receipt(s,status,extra={}){return {verified:true,key:key(s),sourceDate:s.date,sha:hash(c([s.asset,status,extra])),status,official:true,ref:{kind:'sourceReceipt',sha:hash(s.asset+status)},...extra}}
 return {machine,plan,scope,specs,receipt,key,rows,time:n=>now=n,materializations:()=>materializations,previous:w=>previous=w};
}
test('source common readiness: morning NAV/FX, domestic close only when available; no irrelevant US dependency',()=>{
 const x=sourceFixture(),[nh,nav,fx]=x.specs;
 assert.equal(x.machine.due(x.plan,x.scope).length,2);assert.ok(x.machine.due(x.plan,x.scope).every(w=>w.spec.asset!=='005930'));
 x.machine.accept(nav,x.scope,x.receipt(nav,'AVAILABLE'));x.machine.accept(fx,x.scope,x.receipt(fx,'AVAILABLE'));
 assert.equal(x.machine.work(x.plan,null).status,'WAIT');x.time(1200);
 const pending=x.machine.due(x.plan,x.scope);assert.equal(pending.length,1);assert.equal(pending[0].spec.asset,'005930');
 x.machine.accept(nh,x.scope,x.receipt(nh,'AVAILABLE'));const w=x.machine.work(x.plan,null);assert.equal(w.status,'READY');assert.equal(w.date,date);assert.equal(x.materializations(),1);
 x.previous({verified:true,date,workSha:w.workSha});const noop=x.machine.work(x.plan,{kind:'monthCommit',sha:hash('head')});assert.equal(noop.workSha,w.workSha);assert.equal(x.materializations(),1);
});
test('unpublished waits until due, holiday carry needs calendar proof, denial is not bypassed, historical source correction schedules replay',()=>{
 const x=sourceFixture(),[nh,nav,fx]=x.specs;
 x.machine.accept(nav,x.scope,x.receipt(nav,'UNPUBLISHED',{retryAfter:1500}));x.time(1200);assert.ok(!x.machine.due(x.plan,x.scope,4).some(w=>w.spec.asset==='F00001'));
 assert.throws(()=>x.machine.accept(fx,x.scope,x.receipt(fx,'CARRY',{sourceDate:prev})),/SOURCE_DATE/);
 x.machine.accept(fx,x.scope,x.receipt(fx,'CARRY',{sourceDate:prev,calendarCarryVerified:true}));
 x.machine.accept(nh,x.scope,x.receipt(nh,'DENIED'));assert.equal(x.machine.accept(nh,x.scope,x.receipt(nh,'AVAILABLE')).status,'DENIED');
 assert.throws(()=>x.machine.reopen(nh,x.scope,'unapproved'),/RECOVERY_SCOPE/);x.machine.reopen(nh,x.scope,'approved-recovery');
 x.machine.accept(nh,x.scope,x.receipt(nh,'AVAILABLE'));x.time(1500);x.machine.accept(nav,x.scope,x.receipt(nav,'AVAILABLE'));
 assert.equal(x.machine.work(x.plan,null).status,'READY');
 x.machine.accept(nav,x.scope,x.receipt(nav,'CORRECTION',{impactFrom:prev,ref:{kind:'sourceReceipt',sha:hash('corrected')}}));
 const r=x.machine.work(x.plan,null);assert.equal(r.status,'REPLAY');assert.equal(r.from,prev);
});

test('source-ready -> normal month calculation -> confirmed candidate view -> independent backup without waiting for unrelated assets',()=>{
 const x=runtimeFixture(true),f=fixture();f.ledger=f.ledger.filter(r=>r[4]!=='NVDA');f.closingPrices=f.closingPrices.filter(r=>r[1]!=='NVDA');f.referenceData.codeRows=f.referenceData.codeRows.filter(r=>r[0]!=='NVDA');f.fx=[];
 x.machine.apply(x.req(prev,segment(f,null,prev),{migration:true,seal:true}));x.drain();
 f.nav.push([date,'F00001','Fund',1250,date,1000,1250,'','HANWHA_2045_CRPE']);
 const sf=sourceFixture(),[nh,nav]=sf.specs,plan={...sf.plan,specs:[nh,nav]};
 const states=new Map(),scope={...sf.scope,keys:[sf.key(nh),sf.key(nav)]};let now=1000,materialized=0;
 function storedReceipt(s){
  const body=c({epoch:'synthetic-c4',kind:'sourceReceipt',body:{asset:s.asset,source:s.source,date:s.date}}),sha=hash(body);
  x.local.set(sha,body);return {...sf.receipt(s,'AVAILABLE'),ref:{kind:'sourceReceipt',sha,id:'file-'+sha}};
 }
 const source=ctx._makeC4Source734_({hash,now:()=>now,verifyRequired:p=>p,verifyScope:g=>g,read:k=>states.get(k),
  compareAndSet(k,r,n){if((states.get(k)?.revision||0)!==r)return false;states.set(k,n);return true},
  verifyReceipt:(s,r)=>r,verifyRecovery:()=>false,readWorkKey(head){const m=JSON.parse(x.local.get(head.sha)).body;return {verified:true,date:m.date,workSha:m.workSha}},
  materializePeriod(r,e,head){materialized++;return {verified:true,date:r.date,basisSha:r.basisSha,base:head,changes:Object.fromEntries(Object.entries(segment(f,date,date)).map(([k,v])=>[k,{schema:schema[k],asOf:date,data:v}]))}}},
  {epoch:'c4-synthetic-source'});
 const original=x.head();source.accept(nav,scope,storedReceipt(nav));assert.equal(x.machine.tick(source.work(plan,x.head())).work.status,'WAIT');eq(x.head(),original);
 now=1200;source.accept(nh,scope,storedReceipt(nh));const run=x.machine.tick(source.work(plan,x.head()));assert.equal(run.work.status,'COMMITTED');x.drain();
 eq(x.machine.restore(run.work.head).display.rows,legacy(args(date,f)).rows);
 const before=clone(x.stats);assert.equal(x.machine.tick(source.work(plan,x.head())).work.status,'NO_CHANGE');assert.equal(materialized,1);assert.equal(x.stats.externalWrites,before.externalWrites);
});

test('durable per-generation external receipt, bounded proof pages, drift resets only backup cursor; primary proof cache unnecessary',()=>{
 const f=storageFixture(),local=f.make(),state={value:null},initial={schema:'C4_CONTROL_V1',head:null,backed:null,sweep:null,backedReceipt:null};
 const readBody=r=>JSON.parse(local.readLocal(r)).body;
 const control=ctx._makeC4Control734_({readControl:()=>state.value?clone(state.value):null,
  casControl(a,b){if(c(state.value??initial)!==c(a))return false;state.value=clone(b);return true},
  readCommit:readBody,putPage(p){const text=c({epoch:f.cfg.epoch,kind:'backupQueue',body:p});return local.ensureLocal({kind:'backupQueue',sha:hash(text)},text).ref},
  readPage:readBody,verifyCommitScope:()=>true},{pageSize:4,requireReceipt:true});
 const backup=ctx._makeC4Backup734_(f.io,control,f.cfg);
 const machine=ctx._makeC4MonthlyRuntime734_({...backup,hash,now:()=>0,readHead:control.readHead,commitHead:control.commitHead,
  verifyWork:w=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),readHistoricalNavGroups:()=>({verified:true,refs:[]})},
  {epoch:f.cfg.epoch,requirePhysicalIds:true});
 const data=fixture();
 function req(d,inputs,extra={}){return {status:'READY',scope:'C4_ISOLATED734',verified:true,date:d,base:control.readHead(),workSha:hash(c([d,inputs,extra])),changes:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{schema:schema[k],asOf:d,data:v}])),sourceRefs:[],...extra}}
 const a=machine.apply(req(prev,segment(data,null,prev),{migration:true,seal:true}));assert.equal(a.status,'COMMITTED');
 const p=machine.backupStep(2);assert.equal(p.status,'RESUME');
 const ext=[...f.files.values()].find(x=>x.parents?.includes(f.folderId)&&x.mimeType==='application/json');assert.ok(ext);f.files.get(ext.id).version='2';
 let sawReset=false,loops=0;while(c(control.inspect().backed)!==c(control.readHead())){
  assert.ok(++loops<30);const r=machine.backupStep(2);if(r.reason==='BACKUP_REVALIDATION')sawReset=true;
 }
 assert.equal(sawReset,true);const receiptA=control.inspect().backedReceipt;assert.ok(receiptA);eq(JSON.parse(backup.readExternal(receiptA)).body.head,a.head);
 const b=machine.apply(req(date,segment(data,date,date)));loops=0;while(c(control.inspect().backed)!==c(control.readHead())){assert.ok(++loops<30);machine.backupStep(4)}
 const receiptB=control.inspect().backedReceipt,body=JSON.parse(backup.readExternal(receiptB)).body;
 eq(body.head,b.head);eq(body.priorReceipt,receiptA);assert.ok(body.proofs.length>=8);
 const creates=f.calls.create;assert.equal(machine.tick(req(date,segment(data,date,date))).work.status,'NO_CHANGE');assert.equal(f.calls.create,creates);
 for(const [id,meta] of f.files)if(meta.spaces.includes('appDataFolder')){f.files.delete(id);f.texts.delete(id)}
 f.proofs.clear();eq(machine.restore(b.head).result.rows,legacy(args(date,data)).rows);eq(JSON.parse(backup.readExternal(receiptB)).body.head,b.head);
});
