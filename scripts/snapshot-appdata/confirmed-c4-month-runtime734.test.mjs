import test from 'node:test';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS')},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS')}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-input-authority','confirmed-portable-backup','confirmed-financial-calculator','confirmed-portfolio-runtime','confirmed-c4-checkpoint-calculator734','confirmed-c4-month-runtime734','confirmed-c4-replay734','confirmed-c4-migration734','confirmed-c4-storage734','confirmed-c4-control734','confirmed-c4-source734','confirmed-c4-backup734','confirmed-c4-display734','confirmed-c4-packed-runtime734','confirmed-c4-budget734','confirmed-c4-dispatch734','confirmed-c4-raw-pack734'].map(load).join('\n'),ctx);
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
 const before=x.stats.externalWrites;x.local.clear();const saved=x.machine.restore(second.head);eq(saved.result.rows,legacy(args(date,f)).rows);eq(saved.display.positions,saved.result.rows.map(r=>r.slice(0,11)));assert.equal(saved.readOnly,true);assert.equal(x.stats.externalWrites,before);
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
 eq(x.machine.restore(run.work.head).display.positions,legacy(args(date,f)).rows.map(r=>r.slice(0,11)));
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
 const changedBefore=clone(f.calls);
 const b=machine.apply(req(date,segment(data,date,date)));loops=0;while(c(control.inspect().backed)!==c(control.readHead())){assert.ok(++loops<30);machine.backupStep(4)}
 const receiptB=control.inspect().backedReceipt,body=JSON.parse(backup.readExternal(receiptB)).body;
 eq(body.head,b.head);eq(body.priorReceipt,receiptA);assert.ok(body.proofs.length>=8);
 const changedAfter=clone(f.calls),creates=f.calls.create;assert.equal(machine.tick(req(date,segment(data,date,date))).work.status,'NO_CHANGE');assert.equal(f.calls.create,creates);
 const delta=(a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,b[k]-a[k]]));console.log('C4_TRANSPORT_FIXTURE '+JSON.stringify({changedDay:delta(changedBefore,changedAfter),unchanged:delta(changedAfter,f.calls)}));
 for(const [id,meta] of f.files)if(meta.spaces.includes('appDataFolder')){f.files.delete(id);f.texts.delete(id)}
 f.proofs.clear();eq(machine.restore(b.head).result.rows,legacy(args(date,data)).rows);eq(JSON.parse(backup.readExternal(receiptB)).body.head,b.head);
});

test('account allocation across month matches actual legacy read-model reducer; ambiguous holdings remain unallocated',()=>{
 const f=fixture();for(const r of f.ledger)r[2]=r[4]==='005930'?'Account A':r[4]==='NVDA'?'Account B':'Account C';
 const before=legacy(args(prev,segment(f,null,prev))).rows,after=legacy(args(date,f)).rows;
 const open=ctx._c4AccountProjection734_(null,segment(f,null,prev).ledger,f.referenceData.codeRows,before,prev);
 const actual=ctx._c4AccountProjection734_(open.state,segment(f,date,date).ledger,f.referenceData.codeRows,after,date).projection;
 const legacyProjection=ctx._confirmedDashboardPortfolioProjection734_({head:{rows:after},bundle:{inputs:{ledger:{data:f.ledger},referenceData:{data:f.referenceData}}}},
  {lastCommitInputMatchesCurrent:true,checkpoint:[1,2,3,4,5]});
 for(const k of ['date','metadata','accountRows','verifiedCodes','unverifiedCodes'])eq(actual[k],legacyProjection[k]);
 assert.equal(actual.unverifiedCodes.length,0);
 f.ledger[3][2]='unmatched-account';const bad=ctx._c4AccountProjection734_(open.state,segment(f,date,date).ledger,f.referenceData.codeRows,after,date).projection;
 assert.ok(bad.unverifiedCodes.includes('005930'));assert.ok(!bad.accountRows.some(r=>r.code==='005930'));
});
test('PC/mobile read-model candidate: authenticated conditional latest and exact selected month, no source calls or transaction IDs',()=>{
 const x=runtimeFixture(true),f=fixture();for(const r of f.ledger)r[2]='Account A';
 const a=x.machine.apply(x.req(prev,segment(f,null,prev),{migration:true,seal:true}));x.drain();
 const b=x.machine.apply(x.req(date,segment(f,date,date)));x.drain();let lookups=0;
 const api=ctx._makeC4ReadApi734_({hash,authenticate:t=>t==='synthetic-read-token',readHead:x.head,readLocal:r=>x.io.readLocal(r),
  readMonthPointer:m=>{lookups++;return m==='2026-11'?a.head:null},readDividendsMonth:()=>null},{epoch:'synthetic-c4'});
 assert.equal(api.request({token:'wrong',action:'LATEST'}).status,'AUTH_REQUIRED');
 const latest=api.request({token:'synthetic-read-token',action:'LATEST'});assert.equal(latest.status,'OK');assert.equal(latest.view.history.length,1);assert.equal(latest.view.positions.length,3);assert.equal(latest.view.verifiedCodes.length,3);
 const before=x.stats.localReads;assert.equal(api.request({token:'synthetic-read-token',action:'LATEST',knownSha:latest.sha}).status,'NOT_MODIFIED');assert.equal(x.stats.localReads-before,1);
 const past=api.request({token:'synthetic-read-token',action:'MONTH',month:'2026-11'});assert.equal(past.status,'OK');assert.equal(lookups,1);assert.equal(past.history.length,1);assert.equal(past.trades.length,3);assert.equal(past.dividendState,'UNCONFIRMED');assert.equal(past.dividends,null);
 assert.ok(!JSON.stringify(past).includes('trade-1'));assert.equal(x.machine.restore(b.head).display.date,date);
});

test('actual legacy portable archive reader restores exact financial baseline once; migration independent of original namespace',()=>{
 const base=migrationBaseline(),objects=new Map();let head=null,pending=null,locked=false,n=0;
 const port={hash,bytes:s=>Buffer.byteLength(s),lock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}},
  getHead:()=>clone(head),getPending:()=>clone(pending),setHead:x=>head=clone(x),setPending:x=>pending=clone(x),
  createObject(name,text){const id='synthetic-legacy-object-'+(++n);objects.set(id,{name,text});return {id,name}},
  readObject:r=>objects.get(r.id)};
 const authority=ctx._makeConfirmedInputAuthority_(port,{epoch:base.snapshot.epoch,maxObjectBytes:1000000});
 authority.initialize(base.bundle,base.snapshot);const archive=authority.exportBackup(head,head),proof={verified:true,scope:'C4_MIGRATION_READ_ONLY',expectedHead:clone(head),
  archiveSha:archive.archiveSha,ref:{id:'synthetic-external-archive',name:'portfolio-backup-'+head.epoch+'-'+archive.archiveSha+'.json'}};
 const stored={name:proof.ref.name,text:JSON.stringify(archive)};objects.clear();
 const reader=ctx._makeC4LegacyBaseline734_({hash,verifyReadScope:r=>r,readArchive:()=>stored},{});
 const codec=ctx._makeC4Migration734_({hash,verifyBaseline:reader},{epoch:'synthetic-c4',ledgerSpan:'MONTH',rowsPerChunk:80});
 const p=codec.plan(proof),map=new Map(p.objects.map(o=>[hash(c(o)),o])),restored=codec.restore(p.manifest,p.manifestSha,r=>map.get(r.sha));
 eq(restored.bundle,base.bundle);eq(restored.snapshot,base.snapshot);
 assert.throws(()=>codec.plan({...proof,scope:'not-authorized'}),/BASELINE_SCOPE/);
 const damaged=JSON.parse(stored.text);damaged.payload.objects[0].text+=' ';stored.text=JSON.stringify(damaged);
 assert.throws(()=>codec.plan(proof),/ARCHIVE_HASH/);
});

test('legacy unchanged scheduled primary backup still reads full authority objects and externally rereads archive',()=>{
 const base=migrationBaseline(),objects=new Map();let head=null,pending=null,locked=false,n=0,reads=0,bytes=0,externalLookups=0,externalBytes=0,externalCreates=0;
 const port={hash,bytes:s=>Buffer.byteLength(s),lock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}},
  getHead:()=>clone(head),getPending:()=>clone(pending),setHead:x=>head=clone(x),setPending:x=>pending=clone(x),
  createObject(name,text){const id='synthetic-legacy-bench-'+(++n);objects.set(id,{name,text});return {id,name}},
  readObject:r=>{reads++;const item=objects.get(r.id);bytes+=Buffer.byteLength(item.text);return item}};
 const authority=ctx._makeConfirmedInputAuthority_(port,{epoch:base.snapshot.epoch,maxObjectBytes:1000000});
 authority.initialize(base.bundle,base.snapshot);const seed=clone(head),external=new Map();
 const backup={create(){throw Error('UNUSED')},read(){throw Error('UNUSED')},createVerified(name,text){externalLookups++;if(!external.has(name)){externalCreates++;external.set(name,text)}externalBytes+=Buffer.byteLength(external.get(name));return {ref:{id:'synthetic-existing-archive',name},stored:{name,text:external.get(name)}}}};
 ctx._saveConfirmedPortableBackup_(authority,seed,head,backup,hash);
 reads=bytes=externalLookups=externalBytes=externalCreates=0;
 const current=authority.inspect();ctx._saveConfirmedPortableBackup_(authority,seed,current.head,backup,hash);
 assert.equal(externalCreates,0);assert.ok(reads>=4);assert.equal(externalLookups,1);assert.ok(externalBytes>0);
 console.log('LEGACY_UNCHANGED_BACKUP_FIXTURE '+JSON.stringify({authorityObjectReads:reads,authorityBytes:bytes,externalLookups,externalBytes,externalCreates}));
});

test('compare component-per-file vs bounded active-month packed transport: choose fewer physical requests, same calculation and restore',()=>{
 function run(factory,cacheReadBytes=0,rawMode=null){
  const f=storageFixture(),local=f.make(),state={value:null},initial={schema:'C4_CONTROL_V1',head:null,backed:null,sweep:null,backedReceipt:null};
  let backup;const readBody=r=>JSON.parse((backup||local).readLocal(r)).body;
  const control=ctx._makeC4Control734_({readControl:()=>state.value?clone(state.value):null,
   casControl(a,b){if(c(state.value??initial)!==c(a))return false;state.value=clone(b);return true},
   readCommit:readBody,putPage(p){const text=c({epoch:f.cfg.epoch,kind:'backupQueue',body:p});return (backup||local).ensureLocal({kind:'backupQueue',sha:hash(text)},text).ref},
   readPage:readBody,verifyCommitScope:()=>true},{pageSize:4,requireReceipt:true});
  backup=ctx._makeC4Backup734_(f.io,control,{...f.cfg,cacheReadBytes});
  const machine=factory({...backup,hash,now:()=>0,readHead:control.readHead,commitHead:control.commitHead,
   verifyWork:w=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),readHistoricalNavGroups:()=>({verified:true,refs:[]})},
   {epoch:f.cfg.epoch,requirePhysicalIds:true});
  const data=fixture();for(const r of data.ledger)r[2]='Account A';
  function req(d,inputs,extra={}){return {status:'READY',scope:'C4_ISOLATED734',verified:true,date:d,base:control.readHead(),workSha:hash(c([d,inputs,extra])),changes:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{schema:schema[k],asOf:d,data:v}])),sourceRefs:[],...extra}}
  function drain(){let i=0;while(c(control.inspect().backed)!==c(control.readHead())){assert.ok(++i<30);machine.backupStep(8)}}
  const a=machine.apply(req(prev,segment(data,null,prev),{migration:true,seal:true}));assert.equal(a.status,'COMMITTED');drain();
  const before=clone(f.calls);let sourceRefs=[];
  if(rawMode){
   const records=Array.from({length:20},(_,i)=>{const text='exact-raw-'+i+'-'+('x'.repeat(200));return {provider:'NH',asset:'asset-'+i,sourceDate:date,effectiveDate:date,receiptSha:hash('raw-receipt-'+i),rawSha:hash(text),encoding:'utf8',text}});
   if(rawMode==='individual'){
    sourceRefs=records.map(body=>{const text=c({epoch:f.cfg.epoch,kind:'raw',body});return local.ensureLocal({kind:'raw',sha:hash(text)},text).ref});
    const text=c({epoch:f.cfg.epoch,kind:'rawReceiptSet',body:{refs:sourceRefs}});sourceRefs.push(local.ensureLocal({kind:'rawReceiptSet',sha:hash(text)},text).ref);
   }else{
    const codec=ctx._makeC4RawPack734_({hash,bytes:s=>Buffer.byteLength(s),verifyRaw:r=>hash(r.text)===r.rawSha,findVerifiedMember:()=>null,verifyMember:()=>false},{epoch:f.cfg.epoch,maxBytes:16384});
    const plan=codec.plan(records);sourceRefs=plan.packs.map(p=>local.ensureLocal(p.ref,c(p.envelope)).ref);
    const text=c({epoch:f.cfg.epoch,kind:'rawReceiptSet',body:plan.manifest});sourceRefs.push(local.ensureLocal({kind:'rawReceiptSet',sha:hash(text)},text).ref);
   }
  }
  const b=machine.apply(req(date,segment(data,date,date),{sourceRefs}));drain();const after=clone(f.calls);
  const metrics=Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]]));
  const noop=machine.tick(req(date,segment(data,date,date),{sourceRefs}));assert.equal(noop.work.status,'NO_CHANGE');
  const nochange=Object.fromEntries(Object.keys(after).map(k=>[k,f.calls[k]-after[k]]));
  const readApi=ctx._makeC4ReadApi734_({hash,authenticate:t=>t==='read',readHead:control.readHead,readLocal:local.readLocal,readMonthPointer:m=>m==='2026-11'?a.head:null,readDividendsMonth:()=>null},{epoch:f.cfg.epoch});
  assert.equal(readApi.request({token:'read',action:'MONTH',month:'2026-11'}).trades.length,3);
  for(const [id,meta] of f.files)if(meta.spaces.includes('appDataFolder')){f.files.delete(id);f.texts.delete(id)}
  f.proofs.clear();const restored=machine.restore(b.head);eq(restored.result.rows,legacy(args(date,data)).rows);
  return {metrics,nochange,rows:restored.result.rows,accountRows:restored.display.accountRows,history:restored.display.history};
 }
 const component=run(ctx._makeC4MonthlyRuntime734_),packed=run(ctx._makeC4PackedRuntime734_),cached=run(ctx._makeC4PackedRuntime734_,2000000);
 const calls=x=>['meta','media','list','batch','create'].reduce((v,k)=>v+x.metrics[k],0);
 eq(component.rows,packed.rows);eq(component.accountRows,packed.accountRows);eq(component.history,packed.history);
 eq(packed.rows,cached.rows);eq(packed.accountRows,cached.accountRows);assert.ok(calls(packed)<calls(component));assert.ok(packed.metrics.create<component.metrics.create);assert.ok(calls(cached)<calls(packed));
 console.log('C4_LAYOUT_COMPARISON '+JSON.stringify({component:component.metrics,packed:packed.metrics,componentCalls:calls(component),packedCalls:calls(packed),packedInvocationCache:cached.metrics,cachedCalls:calls(cached),unchangedPacked:cached.nochange}));
 const singleRaw=run(ctx._makeC4PackedRuntime734_,2000000,'individual'),groupedRaw=run(ctx._makeC4PackedRuntime734_,2000000,'packed');
 eq(singleRaw.rows,groupedRaw.rows);assert.ok(calls(groupedRaw)<calls(singleRaw));console.log('C4_RAW_LAYOUT_COMPARISON '+JSON.stringify({individual:singleRaw.metrics,packed:groupedRaw.metrics,individualCalls:calls(singleRaw),packedCalls:calls(groupedRaw),syntheticRawResponses:20}));
});

test('legacy changed generation benchmark uses actual input authority and portable backup path, no RAW or display included',()=>{
 const data=fixture(),base=migrationBaseline(segment(data,null,prev),prev),updated=migrationBaseline(data,date);
 const objects=new Map();let head=null,pending=null,locked=false,n=0;const counts={reads:0,creates:0,bytes:0,externalLookup:0,externalCreate:0,externalBytes:0};
 const port={hash,bytes:s=>Buffer.byteLength(s),lock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}},
  getHead:()=>clone(head),getPending:()=>clone(pending),setHead:x=>head=clone(x),setPending:x=>pending=clone(x),
  createObject(name,text){counts.creates++;const id='synthetic-changed-bench-'+(++n);objects.set(id,{name,text});return {id,name}},
  readObject:r=>{counts.reads++;const x=objects.get(r.id);counts.bytes+=Buffer.byteLength(x.text);return x}};
 const authority=ctx._makeConfirmedInputAuthority_(port,{epoch:base.snapshot.epoch,maxObjectBytes:1000000});authority.initialize(base.bundle,base.snapshot);const seed=clone(head),external=new Map();
 const backup={create(){throw Error('UNUSED')},read(){throw Error('UNUSED')},createVerified(name,text){counts.externalLookup++;if(!external.has(name)){counts.externalCreate++;external.set(name,text)}counts.externalBytes+=Buffer.byteLength(external.get(name));return {ref:{id:'synthetic-existing-archive',name},stored:{name,text:external.get(name)}}}};
 ctx._saveConfirmedPortableBackup_(authority,seed,head,backup,hash);Object.keys(counts).forEach(k=>counts[k]=0);
 const nextBundle=clone(updated.bundle);nextBundle.generation=2;
 const published=authority.publishInputs(nextBundle,base.snapshot.source);assert.equal(published.outcome,'PERSISTED');
 const rows=base.snapshot.rows.concat(updated.snapshot.rows),digest=hash(JSON.stringify(rows)),source=published.source;
 const nextSnapshot={...base.snapshot,generation:2,rows,digest,source,journal:[{eventId:'synthetic-day-2',generation:2,beforeDigest:base.snapshot.digest,afterDigest:digest,payloadSha:hash('synthetic-new-day'),outcome:'PERSISTED',dates:[date],source}]};
 authority.io.lock(()=>authority.io.publish(base.snapshot,nextSnapshot,source));
 const inspected=authority.inspect();ctx._saveConfirmedPortableBackup_(authority,seed,inspected.head,backup,hash);
 // Direct code inspection: AppData read = metadata + media; create = one request;
 // external put = lookup + optional create + metadata + media. This is a lower
 // bound for legacy finance/primary backup only, not an actual remote trial.
 const modeledMinimum=2*counts.reads+counts.creates+counts.externalLookup+counts.externalCreate+2*counts.externalLookup;
 assert.ok(counts.reads>4);console.log('LEGACY_CHANGED_PRIMARY_FIXTURE '+JSON.stringify({...counts,modeledMinimum,excludesDisplayRawControl:true}));
});

test('shared measured execution budget: no duplicate task, no writer during busy, no expired/over-budget action, durable phase result',()=>{
 let now=1000,writerIdle=false;const done=new Set(),calls=[];
 const task=(id,lane,due,cost,until)=>({id,lane,due,costUpperMs:cost,until,lastServed:0,maxWaitMs:10000,verifiedScope:true,ready:true});
 const tasks=[task('source-a','source',900,2000,50000),task('finance','finance',900,3000,50000),task('backup','backup',900,2500,50000),task('expired','source',0,100,1000),task('huge','audit',0,999999,50000)];
 const io={now:()=>now,readPlan:()=>({writerIdle,tasks:tasks.filter(t=>!done.has(t.id))}),runPhase(t,deadline){assert.ok(now+t.costUpperMs<=deadline);calls.push(t.id);now+=t.costUpperMs;return {status:'DONE'}},checkpoint(t,r,ms){assert.equal(ms,t.costUpperMs);done.add(t.id);return true}};
 const first=ctx._runC4MeasuredPhases734_(io,{hardEnd:16000,safeTailMs:10000,maxPhases:4});assert.equal(first.completed.length,2);assert.ok(!calls.includes('finance'));
 writerIdle=true;const second=ctx._runC4MeasuredPhases734_(io,{hardEnd:30000,safeTailMs:10000,maxPhases:4});assert.equal(second.completed.length,1);assert.ok(calls.includes('finance'));assert.ok(!calls.includes('expired')&&!calls.includes('huge'));
 assert.equal(new Set(calls).size,calls.length);
});
test('source due budget is measured rather than fixed two-per-run limit',()=>{
 const x=sourceFixture();x.time(1200);const plan={...x.plan,specs:x.specs.map(s=>({...s,pollCostMs:700}))};
 const due=x.machine.due(plan,x.scope,32,{hardEnd:12000,safeTailMs:10000});assert.equal(due.length,0); // authorization expires before safe tail
 const scope={...x.scope,until:50000};const all=x.machine.due(plan,scope,32,{hardEnd:14000,safeTailMs:10000});assert.equal(all.length,3);
});

test('verified compact idle gate means zero external reads or lease renewal, but due/pending/stale/changed always enters phase plan',()=>{
 const now=1000,basis=hash('basis'),head=hash('head');
 const g={verified:true,date,basisSha:basis,checkedBasisSha:basis,controlHeadSha:head,checkedControlHeadSha:head,obligationRevision:1,checkedObligationRevision:1,stage:'READY_PLAN',
  nextSourceDue:2000,nextAuditDue:3000,nextControlDue:4000,financePending:false,backupPending:false,replayPending:false,sourceChanged:false,integrityHeld:false};
 let gate=g,phasePlans=0,gateReads=0,external=0,verified=true;
 const io={now:()=>now,date:()=>date,readCompactGate(){gateReads++;return gate},verifyGate:()=>verified,
  readPhasePlan(){phasePlans++;return {tasks:[]}},
  runSource(){external++},runFinance(){external++},runBackup(){external++},runReplay(){external++},runAudit(){external++},checkpoint(){throw Error('NO_WORK')}};
 const cfg={hardEnd:50000,safeTailMs:10000,maxPhases:4};
 const r=ctx._runC4Dispatcher734_(io,cfg);assert.equal(r.status,'IDLE_NO_EXTERNAL_IO');assert.equal(gateReads,1);assert.equal(phasePlans,0);assert.equal(external,0);
 for(const patch of [{date:prev},{sourceChanged:true},{financePending:true},{backupPending:true},{replayPending:true},{integrityHeld:true},{nextSourceDue:900},{nextAuditDue:900},{nextControlDue:900},{controlHeadSha:hash('changed')},{obligationRevision:2},{basisSha:hash('changed-basis')}]){
  gate={...g,...patch};assert.equal(ctx._runC4Dispatcher734_(io,cfg).status,'IDLE');
 }
 assert.equal(phasePlans,12);gate=g;verified=false;ctx._runC4Dispatcher734_(io,cfg);assert.equal(phasePlans,13);
});

test('RAW packing: 20 separate exact responses become bounded shared packs; capture/date identity retained, no duplicate bytes',()=>{
 const known=new Map(),io={hash,bytes:s=>Buffer.byteLength(s),verifyRaw:r=>hash(r.text)===r.rawSha,findVerifiedMember:r=>known.get(c([r.encoding,r.rawSha,r.textSha])),verifyMember:(m,x)=>m.rawSha===x.rawSha&&m.textSha===x.textSha};
 const p=ctx._makeC4RawPack734_(io,{epoch:'synthetic-c4',maxBytes:16384});
 const rows=Array.from({length:20},(_,i)=>{const text='provider-original-'+i+'-'+('x'.repeat(200));return {provider:'NH',asset:'asset-'+i,sourceDate:date,effectiveDate:date,receiptSha:hash('receipt-'+i),rawSha:hash(text),encoding:'utf8',text}});
 const duplicate={...rows[0],asset:'same-original-different-logical-record',sourceDate:prev,receiptSha:hash('separate-receipt')};
 const plan=p.plan(rows.concat(duplicate)),map=new Map(plan.packs.map(x=>[x.ref.sha,x.envelope]));
 assert.equal(plan.manifest.bindings.length,21);assert.ok(plan.packs.length<=2);assert.ok(plan.packs.every(x=>Buffer.byteLength(c(x.envelope))<=16384));
 for(const b of plan.manifest.bindings){const r=p.restoreMember(b.member,ref=>map.get(ref.sha));assert.equal(r.rawSha,b.member.rawSha);known.set(c([b.member.encoding,b.member.rawSha,b.member.textSha]),b.member)}
 const reused=p.plan(rows);assert.equal(reused.packs.length,0);assert.equal(reused.manifest.bindings.length,20);
 const a=plan.manifest.bindings[0].member;assert.throws(()=>p.restoreMember(a,()=>null),/PACK_HASH/);
});
test('large RAW exact Unicode fragmentation and restore preserve original text; bad hash fails closed',()=>{
 const text='원본🙂'.repeat(5000),io={hash,bytes:s=>Buffer.byteLength(s),verifyRaw:r=>hash(r.text)===r.rawSha,findVerifiedMember:()=>null,verifyMember:()=>false};
 const p=ctx._makeC4RawPack734_(io,{epoch:'synthetic-c4',maxBytes:8192});
 const record={provider:'synthetic',asset:'large',sourceDate:date,effectiveDate:date,receiptSha:hash('r'),rawSha:hash(text),encoding:'utf8',text};
 const result=p.plan([record]);assert.ok(result.packs.length>1);assert.ok(result.packs.every(x=>Buffer.byteLength(c(x.envelope))<=8192));
 const map=new Map(result.packs.map(x=>[x.ref.sha,x.envelope]));assert.equal(p.restoreMember(result.manifest.bindings[0].member,r=>map.get(r.sha)).text,text);
 assert.throws(()=>p.plan([{...record,rawSha:hash('wrong')}]),/RAW_PROOF/);
});

// Private boundary. Load just the stateless contracts, never old operating routes.
for(const [file,name] of [['confirmed-source-publication','_collectIndependentNhClose734_'],
 ['confirmed-source-publication','_readKofiaHanwhaDisclosureInbox734_'],['confirmed-source-publication','_parseKofiaHanwhaDisclosure734_'],['confirmed-owner-kmb-collector','_decodeKmbFinancialHtml734_']]){
 const src=load(file).split('function '+name+'(')[1].split('\n}')[0];
 vm.runInContext('function '+name+'('+src+'\n}',ctx);
}
vm.runInContext(load('confirmed-c4-owner734'),ctx);
function ownerFixture(n=1){
 const f=storageFixture(),d='2026-12-30',stamp=Date.parse(d+'T17:00:00+09:00'),calls=[],cost={source:2000,finance:5000,backup:5000,window:12000,audit:5000,replay:5000};
 const inputs={referenceData:{codeRows:[],settings:{}},ledger:[],nav:[],fundUnits:[],closingPrices:[],fx:[]};
 const spec=(asset,source)=>({asset,source,date:d,sourceDate:d,contractSha:hash(source),calendarSha:hash(asset),session:'OPEN',
  firstDue:stamp-5000,retryMs:1000,pollCostMs:500});
 const p={date:d,requireFx:false,genesis:true,base:null,inputs,ledgerRoot:hash('tree'),calendar:[]};
 for(let i=0;i<n;i++){
  const code=String(100000+i),name='Synthetic '+i;
  inputs.referenceData.codeRows.push([code,name,'주식','','KRW','KRX']);
  inputs.ledger.push([d,'buy','',name,code,10,100,'주식','',0,'','','','trade-'+i]);
  p.calendar.push(spec(code,'NH'));
 }
 const env={t:stamp,state:null,slot:null,status:200,valid:true,lock:false,lost:false,revision:1,count:0};
 const io={transport:f.io,bytes:s=>Buffer.byteLength(s),encode:b=>Buffer.from(b).toString('base64'),decode:x=>Buffer.from(x,'base64'),
  hashBytes:hash,utf8:b=>b.toString('utf8'),now:()=>env.t,readPlan:()=>clone(p),readSlot:()=>clone(env.slot),saveSlot:x=>{env.slot=clone(x);return true},
  exclusive:fn=>env.lock?{status:'BUSY'}:fn(),current:()=>env.valid,verifyGlobalIds:()=>!env.duplicate,
  authority:()=>({epoch:f.cfg.epoch,verified:true,revision:env.revision,planSha:hash(c(p)),grantSha:hash('test'),pending:false,
   from:stamp-10000,until:env.until??stamp+864000000,controlDue:stamp+864000000,auditDue:stamp+864000000,collect:true,finance:true,backup:true,cost}),
  readControl:()=>clone(env.state),casControl:(a,b)=>{
   if(env.state&&!env.conflict)eq(env.state,a);
   if(env.conflict)return false;
   env.state=clone(b);
   if(!a.head&&b.head){env.count++;if(env.lost)throw Error('ACK_LOST');}return true;
  },
  receive:s=>{
   calls.push(s.asset);
   const text=env.payload?.(s)??JSON.stringify({Output_0:[{iem_cd:s.asset,bsop_date:s.date,stck_clpr:120}]});
   return {asset:s.asset,provider:s.source,contractSha:s.contractSha,observedAt:env.t,publishedAt:env.t-100,
    bytes:Buffer.from(text),status:env.status,unadjustedVerified:true};
  },display:{authenticate:k=>k==='device',readMonthPointer:()=>null,readDividendsMonth:()=>null},
  readHistoricalNavGroups:()=>null,measure:()=>true,readArchive:()=>env.archive,verifyReadScope:x=>x};
 const owner=()=>ctx._makeC4Owner734_(io,{...f.cfg,maxBytes:65536});
 return {f,env,calls,p,spec,io,owner,run:(maxPhases=5,ms=100000)=>owner().run({}, {hardEnd:env.t+ms,safeTailMs:10000,maxPhases})};
}
test('C4 owner integrated 20 holdings, source, financial CAS lost response, display, backup, idle, corruption',()=>{
 const x=ownerFixture(20);x.env.lost=true;
 const y=x.run();assert.equal(y.financial,'READ_BACK');assert.equal(y.backupPending,false);assert.equal(x.env.count,1);
 const changed=clone(x.f.calls);assert.equal(x.calls.length,20);
 const before=clone(x.f.calls);
 for(let i=0;i<12;i++){x.env.t+=900000;assert.equal(x.run().status,'IDLE_NO_EXTERNAL_IO')}
 eq(before,x.f.calls);assert.equal(x.calls.length,20);
 const api=x.owner();assert.equal(api.request({action:'LATEST'}).status,'AUTH_REQUIRED');
 const view=api.request({action:'LATEST',token:'device'}).view;
 assert.equal(view.latest.value,24000);assert.equal(view.returnPct,20);
 assert.equal(api.request({action:'MONTH',token:'device',month:'2026-12'}).dividendState,'UNCONFIRMED');
 console.log('C4_METER',JSON.stringify({changed,plusViews:x.f.calls,provider:x.calls.length}));
 const head=x.env.state.head;eq(api.restore(head).display,view);
 const raw=[...x.f.files.values()].find(z=>z.name?.includes('-rawPack-')&&z.parents.includes(x.f.folderId));
 x.f.texts.set(raw.id,'corrupt');assert.throws(()=>x.owner().restore(head),/HASH/);
});
test('C4 owner backoff, blocked response, holiday and missed work stay distinct',()=>{
 for(const status of [204,401,403,429,503]){
  const x=ownerFixture();x.env.status=status;
  assert.equal(x.run().states[0],[401,403].includes(status)?'DENIED':'WAIT');x.run();assert.equal(x.calls.length,1);
  x.env.t+=1200;x.env.status=200;x.run();assert.equal(x.env.count,[401,403].includes(status)?0:1);
 }
 const x=ownerFixture();x.p.calendar[0].session='CLOSED';assert.equal(x.run().holds[0],'CLOSED');assert.equal(x.calls.length,0);
});
test('C4 owner lock, incomplete calendar, stale plan, global IDs, bad authority, budget, interrupted collection and CAS conflict',()=>{
 const x=ownerFixture();x.env.lock=true;assert.equal(x.run().status,'BUSY');x.env.lock=false;
 x.env.duplicate=true;assert.throws(()=>x.run(),/GLOBAL_IDS/);x.env.duplicate=false;
 x.env.valid=false;assert.throws(()=>x.run(),/AUTHORITY/);x.env.valid=true;
 const spec=x.p.calendar.pop();assert.throws(()=>x.run(),/COVERAGE/);x.p.calendar.push(spec);
 assert.equal(x.run(2,11000).status,'RESUME');assert.equal(x.calls.length,0);
 x.run(1);assert.equal(x.env.count,0);x.env.conflict=true;assert.equal(x.run().financial,'PENDING');
 x.env.conflict=false;x.run();assert.equal(x.env.count,1);assert.equal(x.calls.length,1);
 x.p.ledgerRoot=hash('changed');assert.throws(()=>x.run(),/HEAD_CHANGED/);
});
test('C4 owner official KMB exact MAR, wrong day, 2027 FX hold independent of domestic work',()=>{
 const x=ownerFixture();x.p.requireFx=true;x.p.calendar.push({...x.spec('USD','KMB'),method:'MAR',validFrom:'2026-01-01',validUntil:'2026-12-31'});
 x.env.payload=s=>s.source==='KMB'?'<div>기준일자 : '+s.date+' 미화 매매기준율 (M.A.R) : 1234.50 </div><tr><td>미국 달러 (USD)</td><td>1</td><td>1234.50</td></tr>':null;
 assert.equal(x.run().financial,'READ_BACK');
 const z=ownerFixture();z.env.payload=()=>JSON.stringify({Output_0:[{bsop_date:'26122900',stck_clpr:100}]});
 assert.throws(()=>z.run(),/DATE_FORMAT/);
 const a=ownerFixture();a.p.requireFx=true;a.p.calendar.push({...a.spec('USD','KMB'),method:'TWAP'});
 a.p.date=a.p.inputs.ledger[0][0]='2027-01-04';a.env.t+=5*86400000;
 for(const s of a.p.calendar){s.date=s.sourceDate=a.p.date;s.firstDue=a.env.t-5000;}
 assert.equal(a.run().holds[0],'FX_CONTRACT');eq(a.calls,['100000']);assert.equal(a.env.count,0);
});
test('C4 owner KOFIA class + anchors, morning NAV before NH close, late recovery, wrong class',()=>{
 const x=ownerFixture(),d=x.p.date,f=x.p.inputs,isin='KR5223AQ0185';
 f.ledger.push([d,'buy','','Fund','F00002',1,1000,'펀드','',0,'','','','fund-buy']);
 f.fundUnits.push(['F00002','Fund','KB_VALUE_ST',d,1000,'']);
 f.referenceData.codeRows.push(['F00002','Fund','펀드','','KRW','KRX']);
 x.p.calendar.push({...x.spec('F00002','KOFIA'),closed:[],sameDay:true,firstDue:x.env.t-9*3600000});
 x.p.anchors=['2026-12-24','2026-12-28','2026-12-29'].map(t=>[t,'F00002','Fund',1000,t,1000,1000,'','KB_VALUE_ST']);
 const close=x.env.t;x.env.t-=8*3600000;
 const old=x.io.authority;x.io.authority=()=>({...old(),from:x.env.t-20000});
 let wrong=true;
 x.env.payload=s=>s.source==='KOFIA'?JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',
  sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',
  isin:wrong?'INVALID':isin,shortCode:'AQ018',fundName:'KB 밸류 포커스 소득공제 증권 전환형 자투자신탁(주식) S-T',targetDate:d,observedAt:new Date(x.env.t).toISOString(),
  visibleRows:[...x.p.anchors.map(r=>r[0]),d].map(t=>t.replaceAll('-','/')+' 1000 '+'0 '.repeat(8)+isin)}):null;
 assert.throws(()=>x.run(),/KOFIA_NAV_IDENTITY/);wrong=false;
 const s=x.p.calendar[1],text=x.env.payload(s),id='synthetic-inbox-123456';
 const box=Buffer.from(JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[{date:d,text,sha:hash(text)}]}));
 s.inbox={id,receiptSha:hash(text),publishedAt:x.env.t-100};
 x.io.mailbox={metadata:()=>({id,name:'Portfolio734-KOFIA-AQ018-Inbox-v1.json',mimeType:'application/json',ownedByMe:true,shared:false,
  trashed:false,spaces:['drive'],version:'1',size:String(box.length),sha256Checksum:hash(box)}),media:()=>{x.calls.push('F00002');return box},
  hashBytes:hash,decodeRaw:b=>b.toString(),encodeText:t=>Buffer.from(t)};
 assert.equal(x.run().financial,'PENDING');x.env.t=close;
 assert.equal(x.run().financial,'READ_BACK');eq(x.calls,['F00002','F00002','100000']);
 assert.equal(x.owner().restore(x.env.state.head).display.latest.value,2200);
});
test('C4 owner year rollover and historical correction use separate shadow head',()=>{
 const x=ownerFixture(),p=x.p;
 // Synthetic open date for rollover contract only, no real KRX assertion.
 p.date=p.calendar[0].date=p.calendar[0].sourceDate=p.inputs.ledger[0][0]='2026-12-31';p.seal=true;
 x.env.t+=86400000;p.calendar[0].firstDue=x.env.t-5000;assert.equal(x.run().financial,'READ_BACK');const first=x.env.state.head;
 p.date=p.calendar[0].date=p.calendar[0].sourceDate='2027-01-04';p.genesis=false;p.base=first;p.seal=false;
 p.inputs.ledger=[];x.env.t+=4*86400000;p.calendar[0].firstDue=x.env.t-5000;
 assert.equal(x.run().financial,'READ_BACK');const head=clone(x.env.state.head);
 const restored=x.owner().restore(head);assert.equal(restored.display.latest.cost,1000);eq(restored.manifest.priorMonth,first);
 const before=x.env.count,old=x.io.authority;
 x.io.authority=()=>({...old(),replay:true});
 let shadow=0;
 x.io.shadow={epoch:'shadow-only',readJob:()=>({state:'REPLAY',from:'2026-12-31',through:p.date,baseLive:first,jobSha:hash('correction')}),
  readNext:()=>{shadow++},applyShadow(){throw Error('no live changes')},advance(){},verifyClosure(){},markReady(){}};
 assert.equal(x.run().completed[0].status,'RESUME');assert.equal(shadow,0);assert.equal(x.env.count,before);eq(x.env.state.head,head);
});
test('C4 owner 39 assets, work >32 unfinished until complete, RAW create response loss, bounded backup',()=>{
 const x=ownerFixture(39);x.f.lose();assert.throws(()=>x.run(),/ACK_LOST/);
 assert.equal(x.run().financial,'PENDING');assert.equal(x.env.count,0);
 const out=x.run();assert.equal(out.financial,'READ_BACK');assert.equal(x.env.count,1);
 if(out.backupPending)assert.equal(x.run().backupPending,false);
 assert.equal(x.owner().restore(x.env.state.head).display.latest.count,39);
});
test('C4 owner SEIBro original distribution proof does not infer cash',()=>{
 vm.runInContext(load('confirmed-owner-seibro-dividend734').split('function _prepareConfirmedSeibroDividendRows734_')[0],ctx);
 const instrument={market:'KR',code:'100000',isin:'KR1234567890',currency:'KRW',assetType:'ETF'};
 const bytes=Buffer.from('<?xml version="1.0"?><vector result="1"><data><result><ISIN value="KR1234567890"/><RGT_STD_DT value="20261228"/><TH1_PAY_TERM_BEGIN_DT value="20261230"/><ESTM_STDPRC value="123"/></result></data></vector>');
 const x=ctx._c4DistributionRead734_({instrument,from:'2026-12-01',to:'2026-12-31',asOf:'2026-12-31'},
  {bytes,rawSha:hash(bytes)},{verifyReceipt:()=>true,hashBytes:hash,encodeUtf8:t=>Buffer.from(t),utf8:b=>b.toString()});
 assert.equal(x.rows[0].perShare,123);assert.equal(x.actualCashAvailable,false);
});
test('C4 owner archive to global index, exact annual chunk and snapshot anchor',()=>{
 const base=migrationBaseline(),objects=new Map();let head=null,pending=null,locked=false,n=0;
 const port={hash,bytes:s=>Buffer.byteLength(s),lock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}},
  getHead:()=>clone(head),getPending:()=>clone(pending),setHead:x=>head=clone(x),setPending:x=>pending=clone(x),
  createObject(name,text){const id='synthetic-legacy-object-'+(++n);objects.set(id,{name,text});return {id,name}},
  readObject:r=>objects.get(r.id)};
 const authority=ctx._makeConfirmedInputAuthority_(port,{epoch:base.snapshot.epoch,maxObjectBytes:1000000});
 authority.initialize(base.bundle,base.snapshot);const archive=authority.exportBackup(head,head),proof={verified:true,scope:'C4_MIGRATION_READ_ONLY',expectedHead:clone(head),
  archiveSha:archive.archiveSha,ref:{id:'synthetic-external-archive',name:'portfolio-backup-'+head.epoch+'-'+archive.archiveSha+'.json'}};
 const stored={name:proof.ref.name,text:JSON.stringify(archive)};objects.clear();
 const x=ownerFixture();x.env.archive=stored;
 const index=ctx._c4ArchiveIndex734_(x.owner().migration,proof,hash),period=index.period('2026-12');
 eq(index.snapshot,base.snapshot);eq(period.inputs.ledger,fixture().ledger.slice(-1));
 assert.equal(index.verifyGlobalIds(['trade-4'],'2026-12',period.ledgerRoot,period.inputs.ledger),true);
 assert.equal(index.verifyGlobalIds(['trade-1'],'2026-12',period.ledgerRoot,period.inputs.ledger),false);
});
test('C4 owner explicit holiday seal preserves prior published view then rolls forward',()=>{
 const x=ownerFixture();x.run();const head=x.env.state.head;
 const m=x.owner().restore(head).manifest;
 x.p.inputs.closingPrices=m.period.closingPrices.data;
 Object.assign(x.p,{date:'2026-12-31',seal:true,closedSeal:true,carryHeadSha:head.sha,genesis:false,base:head});
 Object.assign(x.p.calendar[0],{session:'CLOSED',date:x.p.date});
 x.env.t+=86400000;
 assert.equal(x.run().financial,'READ_BACK');
 const r=x.owner().restore(x.env.state.head);
 assert.equal(r.manifest.published,false);assert.equal(r.display.date,'2026-12-30');assert.equal(x.calls.length,1);
});
test('C4 owner backup-only independent of provider plan and expired grant blocks before network',()=>{
 const x=ownerFixture(),old=x.io.authority;
 assert.equal(x.run(2).backupPending,true);
 x.io.readPlan=()=>{throw Error('NO_PLAN')};
 x.io.authority=()=>({...old(),backupOnly:true,collect:false,finance:false});
 x.run();eq(x.env.state.head,x.env.state.backed);
 x.env.until=x.env.t;assert.throws(()=>x.run(),/AUTHORITY/);assert.equal(x.env.count,1);
});
test('C4 owner real private GAS wrapper refuses non-registered physical callback and releases lock',()=>{
 const x=ownerFixture(),scope='C4_ISOLATED734',epoch='candidate_123456789012',projectId='synthetic';
 let releases=0;
 const gas=vm.createContext({ScriptApp:{getScriptId:()=>projectId},PropertiesService:{getScriptProperties:()=>({
  getProperty:()=>JSON.stringify({scope,physical:['dispatcher','backup','audit']})})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>releases++})}});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator',
  ...['owner','control','raw-pack','display','storage','migration','backup','packed-runtime'].map(s=>'confirmed-c4-'+s+'734')].map(load).join('\n'),gas);
 const app=gas._makeC4PrivateGas734_({...x.f.cfg,projectId,scope,epoch,maxBytes:65536},{...x.io,isOwner:()=>true});
 assert.throws(()=>app.run({triggerUid:'unregistered'},{}),/PRIVATE_GRANT/);assert.equal(releases,0);
});
test('C4 owner independent backup receipt version drift, compact state damage and ledger cash flow',()=>{
 const x=ownerFixture();x.run(1);const old=clone(x.env.slot);
 x.env.slot.next+=1;assert.throws(()=>x.run(),/SLOT_DIGEST/);
 x.env.slot=old;x.run();
 assert.equal(x.owner().request({action:'MONTH',month:'2026-12',token:'device'}).tradeCashFlow.net,-1000);
 const receipt=x.env.state.backedReceipt;x.f.files.get(receipt.externalId).version='3';
 assert.throws(()=>x.owner().restore(x.env.state.head),/VERSION_OR_BYTES_DRIFT/);
});
test('C4 owner private lifecycle serializes only claims and CAS, bounded slots, RAW before finance',()=>{
 const x=ownerFixture(2),props=new Map(),prefix='portfolio_c4_candidate_123456789012_';
 let locked=false,id=0,once=true,checks=0;
 const gas=vm.createContext({ScriptApp:{getScriptId:()=>'project'},PropertiesService:{getScriptProperties:()=>({
  getProperty:k=>props.get(k)??null,setProperty(k,v){assert.ok(locked);props.set(k,v);if(k===prefix+'index'&&once){once=false;throw Error('response lost')}}})},
  Utilities:{getUuid:()=>String(++id),newBlob:b=>({getBytes:()=>Buffer.from(b),getDataAsString:()=>Buffer.from(b).toString()}),
   base64Encode:x.io.encode,base64Decode:x.io.decode,DigestAlgorithm:{SHA_256:1},computeDigest:(_,b)=>[...createHash('sha256').update(b).digest()]},
  LockService:{getScriptLock:()=>({tryLock:()=>{assert.ok(!locked);locked=true;return true},releaseLock:()=>locked=false})}});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-source-publication',
  ...['owner','control','raw-pack','display','storage','migration','backup','packed-runtime','dispatch','budget','source','checkpoint-calculator'].map(s=>'confirmed-c4-'+s+'734')].map(load).join('\n'),gas);
 gas.Date=class extends Date{static now(){return x.env.t}};
 gas._makeC4GasStorageTransport734_=()=>new Proxy(x.f.io,{get(t,k){assert.ok(!locked||k==='hash');return t[k]}});
 const cfg={...x.f.cfg,epoch:'candidate_123456789012',scope:'C4_ISOLATED734',projectId:'project',maxBytes:65536};
 const host={...x.io,isOwner:()=>true,verifyOwnerGrant:()=>true,recheckFence:()=>{checks++;return true}};
 const run=()=>gas._makeC4PrivateGas734_(cfg,host).run({triggerUid:'d'},{hardEnd:x.env.t+90000,maxPhases:4,safeTailMs:10000});
 function auth(backupOnly=false){props.set(prefix+'grant',c({...x.io.authority(),epoch:cfg.epoch,scope:cfg.scope,physical:['d','b','r'],backupOnly,collect:!backupOnly,finance:!backupOnly}))}
 host.receive=s=>{
  assert.ok(!locked);assert.throws(run,/BUSY/);
  return s.asset==='100001'?{status:204}:x.io.receive(s);
 };
 auth();assert.equal(run().financial,'PENDING');assert.ok(!props.has(prefix+'control'));
 auth(true);run();const checkpoint=JSON.parse(props.get(prefix+'raw'));
 const proof=JSON.parse(x.f.texts.get(checkpoint.proof.externalId)).body;
 assert.equal(proof.complete,true);
 const owner=gas._makeC4PrivateGas734_(cfg,host);
 assert.equal(owner.restoreRaw(proof.set).result.size,1);
 const calls=clone(x.f.calls);run();eq(x.f.calls,calls);
 host.receive=x.io.receive;x.env.t+=2000;x.env.revision++;auth();
 assert.equal(run().financial,'READ_BACK');eq(x.calls,['100000','100001']);
 assert.ok(![...props.keys()].some(k=>k.includes('slot_')));assert.ok(!locked);
 console.log('C4_PRIVATE',checks,props.size,JSON.stringify(x.f.calls));
});
test('C4 owner fragmented obligations exceed 32 physical references and restore via bounded receipt pages',()=>{
 const x=ownerFixture(18);
 for(let i=0;i<18;i++)x.p.calendar[i].firstDue=x.env.t+i*1000;
 for(let i=0;i<18;i++){x.run(1);x.env.t+=1000;}
 assert.equal(x.calls.length,18);
 let n=0,y;
 do{y=x.run();assert.ok(++n<=10);}while(y.backupPending);
 const restored=x.owner().restore(x.env.state.head);
 assert.equal(restored.manifest.sourceRefs.length,36);assert.equal(restored.display.latest.count,18);
 assert.equal(x.env.count,1);assert.equal(x.calls.length,18);
});

test('C4.1 daily delta, mixed calendar, cache, year close, external-only chain',()=>{
 const x=ownerFixture(2),p=x.p;
 for(const s of p.calendar)s.date=s.sourceDate='2026-12-29';
 for(const r of p.inputs.ledger)r[0]='2026-12-29';
 p.date='2026-12-29';x.run();
 const old=x.env.state.head;
 p.inputs.closingPrices=x.owner().restore(old).manifest.period.closingPrices.data;
 p.base=old;p.genesis=false;p.date='2026-12-30';
 Object.assign(p.calendar[0],{date:p.date,session:'CLOSED',carryHeadSha:old.sha});
 Object.assign(p.calendar[1],{date:p.date,sourceDate:p.date});
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,3);
 const head=x.env.state.head;
 const stored=JSON.parse(x.f.texts.get(head.id)).body;
 assert.equal(stored.deltaDepth,1);assert.equal(stored.period.ledger.data.length,0);
 assert.equal(stored.period.closingPrices.data.length,1);
 const before=clone(x.f.calls),sha=x.env.state.view.display.sha;
 assert.equal(x.owner().request({token:'device',action:'LATEST',knownSha:sha}).status,'NOT_MODIFIED');
 eq(before,x.f.calls);
 assert.equal(x.owner().request({token:'device',action:'MONTH',month:'2026-12'}).trades.length,2);
 const anchor=x.env.state.backedReceipt;
 for(const [id,file] of x.f.files)if(file.spaces.includes('appDataFolder')){x.f.files.delete(id);x.f.texts.delete(id)}
 x.env.state=null;
 const restored=x.owner().restore(head,anchor);
 assert.equal(restored.manifest.period.ledger.data.length,2);
 assert.equal(restored.display.latest.value,2400);
});
test('C4.1 changed plan reuses exact receipt, independent authorized audit advances',()=>{
 const x=ownerFixture(),old=x.io.authority;
 x.run(1);x.p.revision='new';x.env.revision++;
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,1);
 const due=x.env.t;x.io.authority=()=>({...old(),auditDue:due,auditIntervalMs:900000});
 assert.ok(x.run().completed.some(t=>t.lane==='audit'));
 assert.equal(x.run().status,'IDLE_NO_EXTERNAL_IO');
});
test('C4.1 closed month cutoff separates year-end trades from last valuation',()=>{
 const x=ownerFixture();x.run();
 const head=x.env.state.head,p=x.p;
 p.inputs.closingPrices=x.owner().restore(head).manifest.period.closingPrices.data;
 Object.assign(p,{date:'2026-12-31',seal:true,closedSeal:true,carryHeadSha:head.sha,genesis:false,base:head});
 p.inputs.ledger.push([p.date,'buy','','Synthetic 0','100000',1,110,'주식','',0,'','','','year-end']);
 Object.assign(p.calendar[0],{session:'CLOSED',date:p.date});
 x.env.t+=86400000;x.run();
 const r=x.owner().restore(x.env.state.head);
 assert.equal(r.manifest.ledgerCutoff,p.date);assert.equal(r.manifest.lastValuationDate,'2026-12-30');
 assert.equal(r.display.latest.cost,1000);assert.equal(r.manifest.published,false);
 p.base=x.env.state.head;p.date='2027-01-04';p.seal=p.closedSeal=false;
 p.inputs.ledger=[];p.inputs.closingPrices=[];x.env.t+=4*86400000;
 Object.assign(p.calendar[0],{session:'OPEN',date:p.date,sourceDate:p.date,firstDue:x.env.t-1000});
 x.run();assert.equal(x.owner().restore(x.env.state.head).display.latest.cost,1110);
});
function binaryWire(){
 return ctx._c41Wire734_({bytes:t=>Buffer.from(t),text:b=>Buffer.from(b).toString(),
  gzip:b=>gzipSync(Buffer.from(b)),ungzip:b=>gunzipSync(Buffer.from(b),{maxOutputLength:8192})});
}
function binaryTransport(x){
 const wire=binaryWire(),read=x.f.io.readBytes,create=x.f.io.create;
 x.f.io.readBytes=id=>wire.unpack(Buffer.from(read(id)));
 x.f.io.create=(n,t,parent)=>create(n,Buffer.from(wire.pack(t)),parent);
 return wire;
}
test('C4.1 meter bounded daily and idle owner work, duplicate trade and zero exit',()=>{
 for(const size of [1,20,128]){
  const x=ownerFixture(size);let bytes=0,props=0,auth=0;
  const read=x.f.io.readBytes,create=x.f.io.create;
  x.f.io.readBytes=id=>{const text=read(id);bytes+=Buffer.byteLength(text);return text};
  x.f.io.create=(name,text,parent)=>{bytes+=Buffer.byteLength(text);return create(name,text,parent)};
  for(const key of ['readSlot','saveSlot','readControl','casControl','authority','current']){
   const fn=x.io[key];x.io[key]=(...args)=>{if(['authority','current'].includes(key))auth++;else props++;return fn(...args)};
  }
  binaryTransport(x);const start=performance.now();let ticks=0,r;
  do{r=x.run();assert.ok(++ticks<16)}while(r.financial==='PENDING'||r.backupPending);
  const elapsed=performance.now()-start,changed={size,ticks,bytes,auth,props,elapsed,provider:x.calls.length,drive:clone(x.f.calls)};
  assert.equal(x.calls.length,size);
  const before=bytes;auth=props=0;
  for(let i=0;i<12;i++)assert.equal(x.run().status,'IDLE_NO_EXTERNAL_IO');
  assert.equal(bytes,before);assert.equal(x.calls.length,size);
  console.log('C41_BENCH',JSON.stringify({changed,idle:{auth,props,bytes:bytes-before}}));
 }
 const x=ownerFixture(),p=x.p;
 x.run();p.base=x.env.state.head;p.genesis=false;
 p.inputs.closingPrices=x.owner().restore(p.base).manifest.period.closingPrices.data;
 p.date='2026-12-31';x.env.t+=86400000;p.calendar=[];
 const sale=[p.date,'sell','','Synthetic 0','100000',10,120,'주식','',0,'','','','trade-0'];
 p.inputs.ledger.push(sale);assert.throws(()=>x.run(),/LEDGER/);
 sale[13]='exit';assert.throws(()=>x.run(),/COVERAGE/);
 p.closedPositionHead=p.base.sha;assert.equal(x.run().holds[0],'ZERO_POSITION_REVIEW');assert.equal(x.env.count,1);
});
test('C41 cost multi-date active month plus debt',()=>{
 const x=ownerFixture(20),p=x.p,auth=x.io.authority;
 let backup=false,bytes=0,reads=0,authority=0;
 x.io.authority=()=>({...auth(),backup});
 for(const k of ['readControl','casControl','readSlot','saveSlot','authority','current']){
  const fn=x.io[k];x.io[k]=(...args)=>{if(['authority','current'].includes(k))authority++;else reads++;return fn(...args)};
 }
 let meter={};
 function count(name,op,bytes=0){
  const kind=name?.split('-').at(-2)||'folder',v=meter[kind]??=[0,0,0,0,0];
  v[op]++;if(op<2)v[3+op]+=bytes;
 }
 const meta=x.f.io.getMetadata;
 x.f.io.getMetadata=id=>{count(x.f.files.get(id)?.name,2);return meta(id)};
 const read=x.f.io.readBytes,create=x.f.io.create;
 x.f.io.readBytes=id=>{const t=read(id);count(x.f.files.get(id).name,0,Buffer.byteLength(t));bytes+=Buffer.byteLength(t);return t};
 x.f.io.create=(n,t,parent)=>{count(n,1,Buffer.byteLength(t));bytes+=Buffer.byteLength(t);return create(n,t,parent)};
 const wire=binaryTransport(x);
 const days=['21','22','23','24','28','29','30'].map(v=>'2026-12-'+v);
 for(const r of p.inputs.ledger)r[0]=days[0];
 const measure=(stage,fn)=>{
  const start=performance.now(),prev=Object.values(x.f.calls).reduce((a,b)=>a+b),prior=x.calls.length;
  bytes=reads=authority=0;meter={};const ticks=fn();if(stage==='debt')console.log('DEBT_KINDS',JSON.stringify(meter));
  console.log('C41_COST',stage,ticks,Object.values(x.f.calls).reduce((a,b)=>a+b)-prev,bytes,reads,authority,x.calls.length-prior,Math.round(performance.now()-start));
 };
 measure('month',()=>{
  for(const date of days){
   p.date=date;p.genesis=!x.env.state;p.base=x.env.state?.head??null;
   for(const s of p.calendar)s.date=s.sourceDate=date;
   assert.equal(x.run().financial,'READ_BACK');
   const m=JSON.parse(wire.unpack(x.f.texts.get(x.env.state.head.id))).body;
   p.inputs.closingPrices.push(...m.period.closingPrices.data.filter(r=>r[0]===date));
  }
  return days.length;
 });
 p.inputs.closingPrices=p.inputs.closingPrices.filter(r=>r[0]!==p.date);
 backup=true;
 measure('debt',()=>{let i=0;while(x.run().backupPending)assert.ok(++i<20);return i+1});
 measure('idle',()=>{for(let i=0;i<12;i++)x.run();return 12});
 assert.equal(x.owner().restore(x.env.state.head).display.history.length,7);
});
test('C41 cost revision and read projection use one authenticated snapshot, hold is not completion',()=>{
 const x=ownerFixture();x.run();const sha=x.env.state.view.display.sha;
 const prev=x.io.readControl;let reads=0;x.io.readControl=()=>{reads++;return prev()};
 const before=clone(x.f.calls);
 assert.equal(x.owner().request({token:'device',action:'LATEST',knownSha:sha}).status,'NOT_MODIFIED');
 eq(before,x.f.calls);assert.equal(reads,1);
 x.p.revision=3;x.env.revision++;
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,1);assert.equal(x.env.count,1);
 const y=ownerFixture();y.env.status=403;y.run();
 const idle=y.run();assert.equal(idle.obligation,'DENIED');assert.equal(idle.financial,'PENDING');
});
test('C41 cutoff keeps prior source provenance into independently approved mixed calendar',()=>{
 const x=ownerFixture(2),p=x.p;x.run();const first=x.env.state.head;
 p.inputs.closingPrices=x.owner().restore(first).manifest.period.closingPrices.data;
 Object.assign(p,{date:'2026-12-31',base:first,genesis:false,closedSeal:true,seal:true,carryHeadSha:first.sha});
 for(const s of p.calendar)Object.assign(s,{date:p.date,session:'CLOSED'});
 x.env.t+=86400000;x.run();
 const sealed=x.env.state.head;
 p.inputs.ledger=[];p.inputs.closingPrices=[];
 Object.assign(p,{date:'2027-01-04',base:sealed,closedSeal:false,seal:false});
 x.env.t+=4*86400000;
 Object.assign(p.calendar[0],{date:p.date,carryHeadSha:sealed.sha});
 Object.assign(p.calendar[1],{date:p.date,sourceDate:p.date,session:'OPEN',firstDue:x.env.t-1000});
 assert.equal(x.run().financial,'READ_BACK');
 const r=x.owner().restore(x.env.state.head);assert.equal(r.display.sourceDates.find(x=>x[0]==='100000')[1],'2026-12-30');
 assert.equal(x.calls.length,3);
});
test('C41 window: bounded debt, concurrent arrival, lost CAS reply, restore each generation without primary',()=>{
 const x=ownerFixture(),auth=x.io.authority,heads=[],anchors=[];let backup=false,lost=true;
 x.io.authority=()=>({...auth(),backup,backupOnly:backup,collect:!backup,finance:!backup});
 const cas=x.io.casControl;
 x.io.casControl=(a,b)=>{const ok=cas(a,b);if(ok&&lost&&b.backed){lost=false;throw Error('ACK_UNKNOWN')}return ok};
 function append(day){
  const p=x.p;p.date='2026-12-'+day;p.genesis=!heads.length;p.base=heads.at(-1)??null;
  p.inputs.ledger[0][0]='2026-12-21';
  for(const s of p.calendar)s.date=s.sourceDate=p.date;
  assert.equal(x.run().financial,'READ_BACK');
  heads.push(x.env.state.head);
  const m=JSON.parse(x.f.texts.get(x.env.state.head.id)).body;
  p.inputs.closingPrices.push(...m.period.closingPrices.data.filter(r=>r[0]===p.date));
 }
 for(const d of [21,22,23,24])append(d);
 backup=true;assert.throws(()=>x.run(),/ACK_UNKNOWN/);
 eq(x.env.state.backed,heads[2]);anchors.push(x.env.state.backedReceipt);
 backup=false;append(28);backup=true;
 x.run();eq(x.env.state.backed,heads[3]);anchors.push(x.env.state.backedReceipt);
 x.run();eq(x.env.state.backed,heads[4]);anchors.push(x.env.state.backedReceipt);
 for(const [id,file] of x.f.files)if(file.spaces.includes('appDataFolder')){x.f.files.delete(id);x.f.texts.delete(id)}
 x.env.state=null;
 for(const [i,head] of heads.entries()){
  const restored=x.owner().restore(head,anchors.at(-1));
  assert.equal(restored.display.history.length,i+1);
 }
});
test('C41 window: drift rewinds a proof page without financial replay, corrupt external page fails closed',()=>{
 const x=ownerFixture(18);
 for(let i=0;i<18;i++)x.p.calendar[i].firstDue=x.env.t+i*1000;
 for(let i=0;i<18;i++){x.run(1);x.env.t+=1000}
 x.run();const initial=x.env.state.head;
 const proof=()=>JSON.parse(x.f.texts.get(x.env.state.sweep.proofPage.id)).body.link;
 const certificate=JSON.parse(x.f.texts.get(proof().externalId)).body;
 x.f.files.get(certificate.proofs[0].externalId).version='2';
 x.run();assert.equal(x.env.state.sweep.cursor,0);
 x.run();x.run();assert.equal(x.env.state.sweep.cursor,32);
 const target=proof().externalId,original=x.f.texts.get(target);
 x.f.texts.set(target,'damaged');x.run();
 assert.equal(x.env.state.sweep.cursor,0);assert.equal(x.env.state.backed,null);
 x.f.texts.set(target,original);
 x.run();x.run();assert.equal(x.env.state.sweep.cursor,32);
 x.f.files.get(certificate.proofs[0].externalId).version='3';
 x.run();assert.equal(x.env.state.sweep.cursor,0);assert.equal(x.env.state.backed,null);
 let i=0;while(x.run().backupPending)assert.ok(++i<8);
 assert.equal(x.env.count,1);eq(initial,x.env.state.backed);
 assert.equal(x.owner().restore(initial).display.latest.count,18);
});
test('C41 binary: plain compatibility, exact UTF8 and bounded corruption rejection',()=>{
 const wire=binaryWire(),text=c({message:'공시🙂'.repeat(3500)});
 const packed=wire.pack(text);assert.equal(packed[0],67);
 assert.equal(wire.unpack(packed),text);assert.equal(wire.unpack(Buffer.from(text)),text);
 assert.equal(wire.pack('{}')[0],123);
 for(const broken of [[123,255,125],[67,52,49,2],packed.slice(0,-1),
  [...packed.slice(0,4),255,255,255,...packed.slice(7)], [...packed.slice(0,7),3,...packed.slice(8)]])
  assert.throws(()=>wire.unpack(broken));
 const x=ownerFixture();x.run();const head=x.env.state.head;
 binaryTransport(x);assert.equal(x.owner().restore(head).display.latest.value,1200);
});
test('C41 binary: multi-generation page checkpoint resumes with latest external anchor only',()=>{
 const x=ownerFixture(4),p=x.p,old=x.io.authority,wire=binaryTransport(x),heads=[];
 let backup=false;x.io.authority=()=>({...old(),backup,backupOnly:backup,finance:!backup,collect:!backup});
 for(const r of p.inputs.ledger)r[0]='2026-12-28';
 for(const d of ['2026-12-28','2026-12-29','2026-12-30']){
  p.date=d;p.base=heads.at(-1)??null;p.genesis=!p.base;
  for(const [i,s] of p.calendar.entries()){s.date=s.sourceDate=d;s.firstDue=x.env.t+i*1000}
  for(let i=0;i<4;i++){x.run(1);x.env.t+=1000}
  x.run();heads.push(x.env.state.head);
  const m=JSON.parse(wire.unpack(x.f.texts.get(x.env.state.head.id))).body;
  p.inputs.closingPrices.push(...m.period.closingPrices.data.filter(r=>r[0]===d));
 }
 backup=true;x.run();assert.equal(x.env.state.sweep.cursor,16);
 let rounds=1;while(!x.env.state.backed){assert.ok(++rounds<=4);x.run()}
 eq(x.env.state.backed,heads[2]);const anchor=x.env.state.backedReceipt;
 for(const [id,m] of x.f.files)if(m.spaces.includes('appDataFolder')){x.f.files.delete(id);x.f.texts.delete(id)}
 x.env.state=null;
 for(const head of heads)assert.equal(x.owner().restore(head,anchor).display.latest.count,4);
 const link=JSON.parse(wire.unpack(x.f.texts.get(anchor.externalId))).body.link;
 x.f.files.get(link.externalId).version='99';
 assert.throws(()=>x.owner().restore(heads[0],anchor),/VERSION/);
});

test('C42 batched post-read metadata: exact independent version and ID, lost/create retry, no partial proof',()=>{
 const f=storageFixture(),s=f.make(),xs=[1,2,3,4].map(n=>f.payload({rows:[n]}));
 const pairs=xs.map(x=>({ref:s.ensureLocal(x.ref,x.text).ref,text:x.text}));
 s.verifyExternalBatch(pairs.map(x=>x.ref),true);
 const before=clone(f.calls);
 assert.equal(s.ensureExternalBatch(pairs).length,4);
 assert.equal(f.calls.batch-before.batch,1);assert.equal(f.calls.meta-before.meta,0);
 assert.equal(f.calls.media-before.media,4);assert.equal(f.proofs.size,4);
 const y=storageFixture(),z=y.make(),other=[1,2,3].map(n=>y.payload({rows:[n]}));
 const ps=other.map(x=>({ref:z.ensureLocal(x.ref,x.text).ref,text:x.text}));
 z.verifyExternalBatch(ps.map(x=>x.ref),true);
 const original=y.io.findBatch;
 // Change an external file after all exact byte readbacks but before closure.
 let drift=true;
 y.io.findBatch=(names,parent)=>{
  if(drift){drift=false;const t=[...y.files.values()].find(x=>x.parents?.includes(parent)&&names.includes(x.name));if(t)t.version='2';}
  return original(names,parent);
 };
 // Reconstruct storage to observe modified transport; stage now before any files.
 const zz=y.make();zz.verifyExternalBatch(ps.map(x=>x.ref),true);drift=true;
 assert.throws(()=>zz.ensureExternalBatch(ps),/VERSION_OR_BYTES_DRIFT/);
 assert.equal(y.proofs.size,0);
 zz.beginInvocation();zz.verifyExternalBatch(ps.map(x=>x.ref),true);const count=y.calls.create;
 assert.equal(zz.ensureExternalBatch(ps).length,3);assert.equal(y.calls.create,count);
 const w=storageFixture(),u=w.make(),p=w.payload({rows:[7]});
 const pp={ref:u.ensureLocal(p.ref,p.text).ref,text:p.text};
 const created=w.calls.create;assert.throws(()=>u.ensureExternalBatch([pp],()=>false),/WRITE_SCOPE/);assert.equal(w.calls.create,created);
});

test('C42 external cache: repeated reference checks fresh metadata, changed version or different ID cannot be silently reused',()=>{
 const f=storageFixture(),s=ctx._makeC4Storage734_(f.io,{...f.cfg,cacheReadBytes:10000}),p=f.payload({rows:[1,2,3]});
 const r=s.ensureLocal(p.ref,p.text).ref,a=s.ensureExternal(r,p.text),ext={...r,externalId:a.externalId,externalVersion:a.externalVersion};
 assert.equal(s.readExternal(ext),p.text);const before=clone(f.calls);
 assert.equal(s.readExternal(ext),p.text);assert.equal(f.calls.meta-before.meta,1);assert.equal(f.calls.media-before.media,0);
 f.files.get(a.externalId).version='2';
 assert.throws(()=>s.readExternal(ext),/VERSION_OR_BYTES_DRIFT/);
 f.texts.set(a.externalId,'corrupt');assert.throws(()=>s.readExternal(r),/HASH/);
});

function privateMeterFixture(){
 const x=ownerFixture(2),props=new Map(),prefix='portfolio_c4_candidate_123456789012_';
 let locked=false,uuid=0,reads=0,writes=0,fences=0,auths=0;
 const gas=vm.createContext({ScriptApp:{getScriptId:()=>'project'},PropertiesService:{getScriptProperties:()=>({
  getProperty:k=>{reads++;return props.get(k)??null},setProperty(k,v){assert.ok(locked);writes++;props.set(k,v)}})},
  Utilities:{getUuid:()=>String(++uuid),newBlob:b=>({getBytes:()=>Buffer.from(b),getDataAsString:()=>Buffer.from(b).toString()}),
   base64Encode:x.io.encode,base64Decode:x.io.decode,DigestAlgorithm:{SHA_256:1},computeDigest:(_,b)=>[...createHash('sha256').update(b).digest()]},
  LockService:{getScriptLock:()=>({tryLock:()=>{assert.ok(!locked);locked=true;return true},releaseLock:()=>locked=false})}});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-source-publication',
  ...['owner','control','raw-pack','display','storage','migration','backup','packed-runtime','dispatch','budget','source','checkpoint-calculator'].map(s=>'confirmed-c4-'+s+'734')].map(load).join('\n'),gas);
 gas.Date=class extends Date{static now(){return x.env.t}};
 gas._makeC4GasStorageTransport734_=()=>new Proxy(x.f.io,{get(t,k){assert.ok(!locked||k==='hash');return t[k]}});
 const cfg={...x.f.cfg,epoch:'candidate_123456789012',scope:'C4_ISOLATED734',projectId:'project',maxBytes:65536};
 const host={...x.io,isOwner:()=>true,verifyOwnerGrant:()=>{auths++;return true},recheckFence:()=>{fences++;return true}};
 const owner=()=>gas._makeC4PrivateGas734_(cfg,host);
 const run=()=>owner().run({triggerUid:'d'},{hardEnd:x.env.t+90000,maxPhases:4,safeTailMs:10000});
 function auth(backupOnly=false){props.set(prefix+'grant',c({...x.io.authority(),epoch:cfg.epoch,scope:cfg.scope,
  physical:['d','b','r'],backupOnly,collect:!backupOnly,finance:!backupOnly}))}
 const get=k=>JSON.parse(props.get(prefix+k)??'null');
 const meter=()=>({reads,writes,fences,auths,drive:Object.values(x.f.calls).reduce((a,b)=>a+b),provider:x.calls.length});
 const count=kind=>[...x.f.files.values()].filter(f=>f.spaces?.includes('appDataFolder')&&f.name?.includes('-'+kind+'-')).length;
 return {x,host,owner,run,auth,get,meter,count,props,prefix};
}
test('C42 private meter: same two-asset workflow, no gratuitous idle claim/writes',()=>{
 const f=privateMeterFixture();
 f.auth();assert.equal(f.run().financial,'READ_BACK');
 f.auth(true);for(let i=0;i<5;i++){f.run();const ctrl=f.get('control'),raw=f.get('raw');if(c(ctrl.head)===c(ctrl.backed)&&c(raw.through)===c(f.get('index').tail))break}
 f.auth();assert.equal(f.run().financial,'READ_BACK');
 const before=f.meter();
 for(let i=0;i<12;i++)assert.equal(f.run().status,'IDLE_NO_EXTERNAL_IO');
 const after=f.meter(),idle=Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]]));
 assert.equal(idle.drive,0);assert.equal(idle.provider,0);assert.equal(idle.writes,0);assert.equal(idle.fences,0);
 console.log('C42_PRIVATE_METER',JSON.stringify({changed:before,idle}));
});
test('C42 compact source rows and exact RAW reuse across approved plan revisions; both receipts recover independently',()=>{
 const f=privateMeterFixture(),{x}=f;
 f.host.receive=s=>s.asset==='100001'?{status:204}:x.io.receive(s);
 f.auth();assert.equal(f.run().financial,'PENDING');
 const first=f.get('index'),packCount=f.count('rawPack');
 assert.equal(first.tail.kind,'rawReceiptSet');assert.ok(first.hot.inline);assert.equal(first.hot.page,null);
 assert.equal(packCount,1);assert.equal(f.count('sourceReceipt'),0);
 // Different exact calendar commitment requires a fresh source receipt but
 // identical underlying provider bytes must reuse the verified physical pack.
 x.p.calendar[0].calendarSha=hash('revised-calendar');x.env.revision++;x.env.t+=2000;
 f.auth();assert.equal(f.run().financial,'PENDING');
 const second=f.get('index');
 assert.notEqual(first.tail.sha,second.tail.sha);assert.equal(f.count('rawPack'),packCount);
 const raw=JSON.parse(x.f.texts.get(second.tail.id)).body;
 eq(raw.previousRaw,first.tail);
 assert.equal(raw.packs.length,1);
 assert.equal(x.calls.length,2); // actual approved provider observation repeated, not fabricated
 f.auth(true);
 for(let i=0;i<5;i++){f.run();if(c(f.get('raw')?.through)===c(second.tail))break}
 eq(f.get('raw').through,second.tail);
 assert.equal(f.owner().restoreRaw(first.tail).result.size,1);
 assert.equal(f.owner().restoreRaw(second.tail).result.size,1);
 assert.equal([...x.f.files.values()].filter(x=>x.spaces?.includes('drive')&&x.name?.includes('-rawPack-')).length,1);
});

test('C42 selected old month resolves from latest exact external anchor; primary removed, old/new formats remain readable',()=>{
 const x=ownerFixture(),p=x.p,old=x.io.authority,heads=[],anchors=[];
 x.io.authority=()=>({...old(),from:x.env.t-10000,until:x.env.t+86400000,controlDue:x.env.t+86400000,auditDue:x.env.t+86400000});
 const days=['2026-11-30','2026-12-31','2027-01-04'];
 // Synthetic provider calendar: not a statement of live KRX holidays.
 for(let i=0;i<days.length;i++){
  const d=days[i];x.env.t=Date.parse(d+'T17:00:00+09:00');
  if(!i)p.inputs.ledger[0][0]=d;
  if(i&&d.slice(0,7)!==days[i-1].slice(0,7)){p.inputs.ledger=[];p.inputs.closingPrices=[];}
  Object.assign(p,{date:d,base:heads.at(-1)??null,genesis:!i,seal:i<2});
  for(const s of p.calendar)Object.assign(s,{date:d,sourceDate:d,firstDue:x.env.t-5000});
  const r=x.run();assert.equal(r.financial,'READ_BACK');assert.equal(r.backupPending,false);
  const head=x.env.state.head;heads.push(head);anchors.push(x.env.state.backedReceipt);
  const body=JSON.parse(x.f.texts.get(head.id)).body;p.inputs.closingPrices.push(...body.period.closingPrices.data.filter(r=>r[0]===d));
 }
 const root=JSON.parse(x.f.texts.get(anchors.at(-1).externalId)).body;
 const latest=anchors.at(-1);
 for(const [id,file] of x.f.files)if(file.spaces.includes('appDataFolder')){x.f.files.delete(id);x.f.texts.delete(id)}
 x.env.state=null;
 const trace=[],read=x.f.io.readBytes;x.f.io.readBytes=id=>{trace.push(id);return read(id)};
 const before=Object.values(x.f.calls).reduce((a,b)=>a+b);
 const restored=x.owner().restore(heads[0],latest);assert.equal(restored.display.latest.value,1200);
 const cost=Object.values(x.f.calls).reduce((a,b)=>a+b)-before;
 const skipped=!trace.includes(anchors[1].externalId);assert.equal(skipped,true);assert.equal(root.monthIndex.length,2);
 assert.equal(x.owner().restore(heads.at(-1),latest).display.latest.value,1200);
 console.log('C42_MONTH_RESTORE',JSON.stringify({cost,rootIndex:root.monthIndex?.length??0,skipped}));
 // Old root format without index, and mismatched derived lookup, must still
 // restore through exact prior receipts, not treat the locator as authorization.
 for(const variant of ['legacy','wrong-index']){
  const body=clone(root);
  if(variant==='legacy'){delete body.month;delete body.monthIndex;}
  else body.monthIndex=[[days[0].slice(0,7),anchors[1]]];
  const text=c({epoch:x.f.cfg.epoch,kind:'backupReceipt',body}),sha=hash(text);
  const f=x.f.io.create('portfolio-c4-'+x.f.cfg.epoch+'-backupReceipt-'+sha+'.json',text,x.f.folderId);
  const a={kind:'backupReceipt',sha,externalId:f.id,externalVersion:f.version};
  assert.equal(x.owner().restore(heads[0],a).display.latest.value,1200);
 }

});

test('C42 reads legacy on-disk source state and rejects changed compact state before financial commit',()=>{
 const x=ownerFixture();x.run(1);
 const slot=clone(x.env.slot),{refs,items}=slot.inline,rows={};
 for(const [key,state,revision,nextDue,i,receiptSha,sourceDate] of items)
  rows[key]={key,state,revision,nextDue,ref:i<0?null:refs[i],receiptSha,...(sourceDate===null?{}:{sourceDate})};
 const text=c({epoch:x.f.cfg.epoch,kind:'sourceReceipt',body:{planSha:slot.planSha,rows}}),sha=hash(text);
 const f=x.f.io.create('portfolio-c4-'+x.f.cfg.epoch+'-sourceReceipt-'+sha+'.json',text,'appDataFolder');
 delete slot.inline;slot.page={kind:'sourceReceipt',sha,id:f.id};slot.checksum=hash(c([slot.pin,slot.day,slot.next,slot.page,slot.ack,slot.audit,slot.auditHead,slot.obligation]));
 x.env.slot=slot;assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,1);
 const y=ownerFixture();y.run(1);y.env.slot.inline.items[0][2]++;
 assert.throws(()=>y.run(),/SLOT_DIGEST/);assert.equal(y.env.count,0);
});

test('C42 RAW shared pack reader checks canonical hash once and owns its verified immutable snapshot',()=>{
 const epoch='synthetic-c42-raw',bytes=s=>Buffer.byteLength(s),raw=s=>({provider:'NH',asset:s,sourceDate:'2026-12-30',effectiveDate:'2026-12-30',receiptSha:hash('receipt'+s),rawSha:hash(s),encoding:'utf8',text:s});
 const codec=ctx._makeC4RawPack734_({hash,bytes,verifyRaw:r=>hash(r.text)===r.rawSha,findVerifiedMember:()=>null,verifyMember:()=>false},{epoch,maxBytes:65536});
 const z=codec.plan([raw('one'),raw('two'),raw('three')]);assert.equal(z.packs.length,1);
 const pack=clone(z.packs[0].envelope),calls=[];
 const read=codec.memberReader(r=>{calls.push(r.sha);return pack});
 const members=z.manifest.bindings.map(b=>b.member);
 assert.equal(read(members[0]).text,raw(z.manifest.bindings[0].record.asset).text);
 // Same invocation reader stores verified bytes, not a mutable caller object.
 pack.body.items[1].text='tampered';
 for(let i=1;i<members.length;i++)assert.equal(read(members[i]).text,z.manifest.bindings[i].record.asset);
 assert.equal(calls.length,1);
 assert.throws(()=>codec.restoreMember(members[0],()=>pack),/PACK_HASH/);
});
