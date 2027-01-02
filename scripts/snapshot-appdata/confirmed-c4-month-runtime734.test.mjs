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
 const proof=()=>x.env.state.sweep.proofPage.kind==='backupWindowCursor'?x.env.state.sweep.proofPage.link:JSON.parse(x.f.texts.get(x.env.state.sweep.proofPage.id)).body.link;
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

// C42 release wiring tests use the actual legacy authority and source replayer,
// not production data or network. Functions are loaded from existing modules.
vm.runInContext(['confirmed-c42-public-nav734','confirmed-c42-release-connection734'].map(load).join('\n'),ctx);
for(const name of ['_readJointCashRecord734_','_replayScheduledMarketResultAgainstAnchor734_','_normalizeIndependentCloseExtract734_','_independentDomesticCloseCodes734_','_effectiveRollingNavJob734_']){
 const src=load('confirmed-source-publication').split('function '+name+'(')[1].split('\n}')[0];
 vm.runInContext('function '+name+'('+src+'\n}',ctx);
}
vm.runInContext(load('confirmed-owner-kmb-collector'),ctx);

function legacyPortFixture(base=migrationBaseline()){
 const objects=new Map();let head=null,pending=null,locked=false,n=0,reads=0,writes=0,onRead=null;
 const cfg={epoch:base.snapshot.epoch,maxObjectBytes:1000000};
 const port={hash,bytes:s=>Buffer.byteLength(s),lock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false;}},
  getHead:()=>clone(head),getPending:()=>clone(pending),setHead:x=>{writes++;head=clone(x)},setPending:x=>{writes++;pending=clone(x)},
  createObject(name,text){writes++;const id='synthetic-legacy-object-'+(++n);objects.set(id,{name,text});return {id,name}},
  readObject:r=>{reads++;if(onRead)onRead();return objects.get(r.id)}};
 const authority=ctx._makeConfirmedInputAuthority_(port,cfg);authority.initialize(base.bundle,base.snapshot);
 const archive=authority.exportBackup(head,head),proof={verified:true,scope:'C4_MIGRATION_READ_ONLY',expectedHead:clone(head),
  archiveSha:archive.archiveSha,ref:{id:'synthetic-external-archive',name:'portfolio-backup-'+head.epoch+'-'+archive.archiveSha+'.json'}};
 const stored={name:proof.ref.name,text:JSON.stringify(archive)};
 const legacy=ctx._makeC42LegacyCapture734_(port,cfg);
 return {port,cfg,legacy,archive,proof,stored,head:()=>clone(head),reads:()=>reads,writes:()=>writes,
  pending:x=>pending=x,drift:fn=>onRead=fn,changeHead:x=>head=x,authority};
}

test('C42 release capture: actual old authority exact two reads, never writer; pending and changed head blocked',()=>{
 const x=legacyPortFixture(),reads=x.reads(),writes=x.writes(),b=x.legacy.capture();
 assert.equal(x.reads()-reads,2);assert.equal(x.writes(),writes);assert.equal(b.coherent,true);assert.equal(x.legacy.stillCurrent(b),true);
 x.pending({unknown:true});const r=x.reads();assert.throws(()=>x.legacy.capture(),/PENDING/);assert.equal(x.reads(),r);x.pending(null);
 const before=x.head();x.drift(()=>x.changeHead({...before,revision:before.revision+1}));
 assert.throws(()=>x.legacy.capture(),/HEAD_DRIFT/);assert.equal(x.writes(),writes);
});

function captureOf(base){
 const source=ctx._confirmedInputManifest_(base.bundle,hash).source,snapshot=base.snapshot,latest=snapshot.rows.reduce((a,r)=>r[0]>a?r[0]:a,'');
 const basis={head:{epoch:snapshot.epoch,revision:base.bundle.generation},source,snapshotSource:snapshot.source,snapshotDigest:snapshot.digest,
  bundleSha:hash(c(base.bundle)),snapshotSha:hash(c(snapshot)),latest};
 return {kind:'C42_LEGACY_READ_ONLY',basis,basisSha:hash(c(basis)),coherent:c(source)===c(snapshot.source),bundle:base.bundle,snapshot,readOnly:true};
}
test('C42 existing archive plus exact append delta roundtrips newer ledger/evaluation; historical correction and source-ahead held',()=>{
 const old=migrationBaseline(),next=clone(old),day='2026-12-02';
 next.bundle.generation=2;
 next.bundle.inputs.closingPrices.data.push([day,'005930','Domestic',125,'','KRX']);
 next.bundle.inputs.closingPrices.contentSha=hash(c(next.bundle.inputs.closingPrices.data));
 for(const s of Object.values(next.bundle.inputs))s.asOf=day;
 next.bundle.inputs.closingPrices.marketDates.KRX=day;
 // Preserve the exact historic snapshot and add one later valid row.
 next.snapshot.rows.push([day,...old.snapshot.rows[0].slice(1)]);
 next.snapshot.digest=hash(JSON.stringify(next.snapshot.rows));next.snapshot.generation=2;next.snapshot.journal=[{receipt:'synthetic'}];
 next.snapshot.source=ctx._confirmedInputManifest_(next.bundle,hash).source;
 const codec=ctx._makeC42ArchiveSuccessor734_(hash),p=codec.plan(old,captureOf(next));
 assert.equal(p.status,'APPEND_DELTA_READY');eq(codec.restore(old,p.delta,p.deltaSha).bundle,next.bundle);eq(codec.restore(old,p.delta,p.deltaSha).snapshot,next.snapshot);
 const forged=clone(p.delta);forged.components.closingPrices.append[0][3]=1;
 assert.throws(()=>codec.restore(old,forged,p.deltaSha),/DELTA_HASH/);
 const correction=clone(next);correction.bundle.inputs.closingPrices.data[0][3]++;
 correction.bundle.inputs.closingPrices.contentSha=hash(c(correction.bundle.inputs.closingPrices.data));correction.snapshot.source=ctx._confirmedInputManifest_(correction.bundle,hash).source;
 assert.equal(codec.plan(old,captureOf(correction)).status,'SHADOW_REPLAY_REQUIRED');
 const ahead=clone(next);ahead.snapshot.source=old.snapshot.source;
 assert.equal(codec.plan(old,captureOf(ahead)).status,'SOURCE_AHEAD');
});

function retainedNhFixture(){
 const x=ownerFixture(2),day='2026-12-30',anchor='2026-12-29',stamp=Date.parse(day+'T17:00:00+09:00');
 const data=clone(x.p.inputs);for(const r of data.ledger)r[0]=anchor;
 const codes=data.referenceData.codeRows.map(r=>r[0]);
 data.closingPrices=data.referenceData.codeRows.map(r=>[anchor,r[0],r[1],110,'','NH_CLOSE']);
 data.fx=[['2026-12-28','USD',1400,'KMB','MAR_2026']];
 const prior=migrationBaseline(data,anchor).bundle,source=ctx._confirmedInputManifest_(prior,hash).source;
 const cfg={epoch:'synthetic-original',projectId:'synthetic-project-12345',cloudAppId:'synthetic-app-123456',packageSha:hash('old-package')};
 const job={kind:'CLOSE',runDate:day,runDayStatus:'OPEN',targetDate:day,calendarEvidenceSha:hash('calendar'),session:{date:day,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')},
  nhContractSha:hash('NH-reviewed'),nhUnadjustedReviewed:true};
 const spec={kind:'CLOSE',date:day,codes,sessionSha:job.session.evidenceSha,nhContractSha:job.nhContractSha};
 const raw=new Map(codes.map(code=>[code,Buffer.from(JSON.stringify({Output_0:[{iem_cd:code,bsop_date:anchor,stck_clpr:110},{iem_cd:code,bsop_date:day,stck_clpr:120}]}))]));
 const result=ctx._collectIndependentNhClose734_({date:day,codes},{hash,hashBytes:hash,now:()=>stamp,session:()=>job.session,
  post:(path,input)=>({status:200,bytes:raw.get(input.iem_cd),text:raw.get(input.iem_cd).toString(),unadjustedVerified:true})});
 result.retained=codes.map(code=>({provider:'NH_REGULAR_CLOSE',date:day,scope:code,rawSha:hash(raw.get(code)),ref:code}));
 const objects=new Map(),id={...cfg};let reads=0,rawReads=0,priorReads=0;
 const put=(kind,body)=>{const text=JSON.stringify({...id,kind,...body}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',ref={id:'synthetic-old-record-'+String(objects.size+1),name,sha};objects.set(ref.id,{name,text});return ref};
 const planRef=put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',notBefore:stamp-3600000,expiresAt:stamp+3600000,jobs:[job]});
 const jobSha=hash(c(spec)),receiptRef=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',
  planSha:planRef.sha,source,job:spec,jobSha,observedAt:stamp,result});
 const props=new Map([['confirmed_install_'+cfg.epoch+'_market_source_'+jobSha,JSON.stringify(receiptRef)]]);
 const env={hash,now:()=>stamp+60000,get:k=>props.get(k)??null,readAppData:r=>{reads++;return objects.get(r.id)}};
 const reader=ctx._makeC42LegacySourceReader734_(env,cfg,{hashBytes:hash,readPrivateRaw:r=>{rawReads++;return raw.get(r)},decodeRaw:b=>b.toString(),
  resolveOriginalPrior:s=>{priorReads++;return prior}});
 const pin={planRef,receiptRef,jobSha,job};
 const specs=codes.map(asset=>({...x.spec(asset,'NH'),date:day,sourceDate:day,contractSha:job.nhContractSha,calendarSha:job.calendarEvidenceSha,firstDue:stamp-3600000}));
 return {x,reader,pin,specs,raw,props,reads:()=>({record:reads,raw:rawReads,prior:priorReads}),stamp,cfg,env,prior};
}
test('C42 exact retained NH connection: existing real replay of two-code receipt once, no provider or duplicate raw read',()=>{
 const f=retainedNhFixture(),out=f.specs.map(s=>f.reader.read(s,f.pin));
 assert.equal(out.length,2);assert.ok(out.every(v=>v.status===200&&v.publishedAt===null&&v.availableBy===f.stamp));
 eq(f.reads(),{record:2,raw:2,prior:1});
 assert.throws(()=>f.reader.read({...f.specs[0],contractSha:hash('wrong')},f.pin),/CONTRACT/);
 const k=[...f.props.keys()][0];f.props.set(k,'null');assert.throws(()=>f.reader.read(f.specs[0],f.pin),/SOURCE_POINTER/);
});
test('C42 integrated owner uses legacy retained provider source, exact observed-by—not fabricated publication time—and legacy normalized rows',()=>{
 const f=retainedNhFixture(),x=f.x;
 x.p.calendar=f.specs;
 x.io.receive=s=>f.reader.read(s,f.pin); // verified old bytes, no real provider
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,0);
 const restored=x.owner().restore(x.env.state.head);
 assert.equal(restored.display.latest.value,2400);
 assert.ok(restored.components.closingPrices.data.every(r=>r[5]==='NH_CLOSE'));
 const raw=restored.manifest.sourceRefs.find(r=>r.kind==='rawReceiptSet'),set=JSON.parse(x.f.texts.get(raw.id)).body;
 assert.equal(set.receipts.length,2);assert.ok(set.receipts.every(r=>r.publishedAt===null&&r.availableBy===f.stamp&&r.retainedReceiptSha===f.pin.receiptRef.sha));
});
// Synthetic BIFF8 fixture reused from existing confirmed-owner-kmb-collector.test.mjs.
function c42KmbWorkbook(mini=false,financial=false,period=[['2026/12/10',1400],['2026/12/11',1401]]){
 const word=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
 const dword=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;};
 const rec=(id,body)=>Buffer.concat([word(id),word(body.length),body]);
 const bof=type=>rec(0x809,Buffer.concat([word(0x600),word(type),Buffer.alloc(12)]));
 const eof=rec(0xa,Buffer.alloc(0)),s=financial?['통화명','통화코드','대미환율','대원화환율','미국 달러','USD']:['일자','매매기준율',...period.map(r=>r[0])];
 const sst=rec(0xfc,Buffer.concat([dword(s.length),dword(s.length),...s.map(x=>Buffer.concat([word(x.length),Buffer.from([1]),Buffer.from(x,'utf16le')]))]));
 const name=financial?'재정환율 (일자별)':'외환환율 (일자별)',bound=o=>rec(0x85,Buffer.concat([dword(o),Buffer.from([0,0,name.length,1]),Buffer.from(name,'utf16le')]));
 const label=(r,c,i)=>rec(0xfd,Buffer.concat([word(r),word(c),word(0),dword(i)]));
 const number=(r,c,n)=>{const a=Buffer.alloc(8);a.writeDoubleLE(n);return rec(0x203,Buffer.concat([word(r),word(c),word(0),a]));};
 const global=Buffer.concat([bof(5),bound(0),sst,eof]);
 const book=Buffer.concat([bof(5),bound(global.length),sst,eof,bof(0x10),...(financial?[label(0,0,0),label(0,1,1),label(0,2,2),label(0,3,3),label(1,0,4),label(1,1,5),number(1,2,1),number(1,3,1401)]:[label(0,0,0),label(0,1,1),...period.flatMap((r,i)=>[label(i+1,0,i+2),number(i+1,1,r[1])])]),eof]);
 const sectors=mini?4:10,b=Buffer.alloc((sectors+1)*512),E=0xfffffffe,F=0xffffffff;
 Buffer.from('d0cf11e0a1b11ae1','hex').copy(b);b.writeUInt16LE(3,26);b.writeUInt16LE(0xfffe,28);b.writeUInt16LE(9,30);b.writeUInt16LE(6,32);b.writeUInt32LE(1,44);b.writeUInt32LE(1,48);b.writeUInt32LE(4096,56);b.writeUInt32LE(mini?2:E,60);b.writeUInt32LE(mini?1:0,64);b.writeUInt32LE(E,68);b.fill(255,76,512);b.writeUInt32LE(0,76);
 const fat=b.subarray(512,1024);fat.fill(255);fat.writeUInt32LE(0xfffffffd,0);fat.writeUInt32LE(E,4);
 function dir(off,n,t,start,size){const a=Buffer.from(n+'\0','utf16le');a.copy(b,off);b.writeUInt16LE(a.length,off+64);b[off+66]=t;b.writeUInt32LE(start,off+116);b.writeUInt32LE(size,off+120);}
 if(mini){
  const count=Math.ceil(book.length/64);fat.writeUInt32LE(E,8);fat.writeUInt32LE(E,12);dir(1024,'Root Entry',5,3,count*64);dir(1152,'Workbook',2,0,book.length);
  const mf=b.subarray(1536,2048);mf.fill(255);for(let i=0;i<count;i++)mf.writeUInt32LE(i===count-1?E:i+1,i*4);book.copy(b,2048);
 }else{
  dir(1024,'Root Entry',5,E,0);dir(1152,'Workbook',2,2,4096);for(let i=2;i<10;i++)fat.writeUInt32LE(i===9?E:i+1,i*4);book.copy(b,1536);
 }
 return b;
}
test('C42 retained exact KMB envelope and legacy MAR_2026 semantics, observation-time proof preserved',()=>{
 const x=ownerFixture(),day=x.p.date,stamp=Date.parse('2026-12-31T09:00:00+09:00');
 const b=c42KmbWorkbook(false,false,[['2026/12/29',1400],['2026/12/30',1401]]);
 const envelope={schema:'KMB_DATED_MAR_2026_V1',target:day,htmlUrl:'https://www.kmbco.com/kor/rate/financial_rate.do',
  html:null,periodXls:{base64:b.toString('base64'),sha:hash(b)}};
 const bytes=Buffer.from(JSON.stringify(envelope)),cfg={epoch:'synthetic-original',projectId:'synthetic-project-12345',cloudAppId:'synthetic-app-123456',packageSha:hash('old-package')};
 const objects=new Map(),put=(kind,body)=>{const text=JSON.stringify({...cfg,kind,...body}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',ref={id:'synthetic-old-record-'+String(objects.size+1),name,sha};objects.set(ref.id,{name,text});return ref};
 const src={manifestSha:hash('prior')},cal=hash('calendar'),observedAt=new Date(stamp).toISOString();
 const rawRef=put('kmb-fx-source',{expectedSource:src,target:day,scope:'KMB_MAR_SOURCE_ONLY',sourceMode:'KMB_DATED_HTML_MAR_2026',provider:'KMB_MAR_2026',
  observedAt,calendarEvidenceSha:cal,closed:[],base64:bytes.toString('base64'),rawSha:hash(bytes),responseBytes:bytes.length});
 const policyRef=put('joint-year-end-policy-734',{scope:'synthetic'});
 const observationRef=put('joint-cash-kmb-observation-734',{scope:'EXACT_KMB_MAR_YEAR_END_OBSERVATION',ratePublicationClaim:'OBSERVED_OFFICIAL_ROW_NOT_EXACT_RELEASE_TIMESTAMP',
  date:day,rawRef,policyRef,source:src,rawSha:hash(bytes),observedAt,calendarSha:cal});
 const pin={rawRef,policyRef,observationRef};
 const env={hash,now:()=>stamp+1000,get:()=>null,readAppData:r=>objects.get(r.id)};
 const reader=ctx._makeC42LegacySourceReader734_(env,cfg,{hashBytes:hash,readPrivateRaw:()=>{throw Error('NOT_NEEDED')},decodeRaw:b=>b.toString(),
  decodeBase64:s=>Buffer.from(s,'base64'),resolveOriginalPrior:()=>null,
  verifyKmbObservationPolicy:(w,r,p,s,exact)=>c(exact)===c(pin)&&p.sha===policyRef.sha&&w.rawSha===r.rawSha});
 const spec={...x.spec('USD','KMB'),contractSha:policyRef.sha,calendarSha:cal,method:'MAR',validFrom:'2026-01-01',validUntil:'2026-12-31',closed:[]};
 const got=reader.read(spec,pin);assert.equal(got.rawFormat,'KMB_DATED_ENVELOPE');assert.equal(got.publishedAt,null);assert.equal(got.availableBy,stamp);
 assert.throws(()=>reader.read({...spec,calendarSha:hash('other')},pin),/KMB_POLICY/);
 x.p.requireFx=true;x.p.calendar.push(spec);x.env.t=stamp+1000;
 x.io.receive=s=>s.source==='KMB'?reader.read(s,pin):{status:200,asset:s.asset,provider:'NH',contractSha:s.contractSha,observedAt:x.env.t,
  publishedAt:x.env.t-100,bytes:Buffer.from(JSON.stringify({Output_0:[{iem_cd:s.asset,bsop_date:day,stck_clpr:120}]})),unadjustedVerified:true};
 assert.equal(x.run().financial,'READ_BACK');
 eq(x.owner().restore(x.env.state.head).components.fx.data,[[day,'USD',1401,'KMB','MAR_2026']]);
});

test('C42 prepare and host integrate exact archive, full global trade ID, explicit shadow evidence and role-bound inactive grant',()=>{
 const x=legacyPortFixture(),capture=x.legacy.capture(),compiler=ctx._makeC42ConnectionPlan734_(hash),idx=compiler.index(capture),
  cfg={epoch:'candidate_123456789012',projectId:'synthetic-project',scope:'C4_ISOLATED734'},
  shadow={verified:true,readOnly:true,scope:'C42_INACTIVE_BASELINE',basisSha:capture.basisSha,snapshotDigest:capture.basis.snapshotDigest,ledgerRoot:idx.ledgerRoot,
   head:{kind:'monthCommit',sha:hash('shadow-head'),id:'synthetic-shadow-123456'},date:capture.basis.latest,externalRestoreSha:hash('external'),displayParitySha:hash('display')};
 const date='2026-12-02',roles={dispatch:'test-dispatch',backup:'test-backup',control:'test-control'};
 const s={asset:'005930',source:'NH',date,sourceDate:date,session:'OPEN',firstDue:Date.parse(date+'T16:00:00+09:00'),
  retryMs:120000,pollCostMs:1000,contractSha:hash('contract'),calendarSha:hash('calendar')};
 const obligation={scope:'C42_EXACT_SOURCE_OBLIGATION',basisSha:capture.basisSha,base:shadow.head,date,requireFx:false,calendar:[s]};
 const request={scope:'C42_PREPARE_READ_ONLY',archive:x.proof,shadow,obligation,roles};
 let readArchive=0;
 const io={hash,legacy:x.legacy,verifyReadPermit:r=>r===request,verifyReadScope:r=>r===x.proof?r:null,readArchive:()=>{readArchive++;return x.stored},
  verifyShadow:(v,b,stage)=>c(v)===c(shadow)&&b.basisSha===capture.basisSha&&stage.status==='EXACT_ARCHIVE',
  verifyObligation:(v,b,s)=>c(v)===c(obligation)&&b.basisSha===capture.basisSha&&c(s)===c(shadow)};
 const prep=ctx._makeC42ReleasePreparation734_(io,cfg);
 assert.throws(()=>prep.prepare({...request}),/PERMIT/);
 const old=x.writes(),r=prep.prepare(request);assert.equal(r.summary.status,'PREPARED_INACTIVE');assert.equal(readArchive,1);assert.equal(x.writes(),old);
 const p=r.prepared,compiled=p.compiled;assert.equal(compiled.plan.date,date);assert.equal(compiled.plan.inputs.ledger.length,1);
 const rows=compiled.plan.inputs.ledger,keys=rows.map(x=>x[13]);assert.equal(compiled.idx.verifyGlobalIds(keys,'2026-12',compiled.idx.ledgerRoot,rows),true);
 const altered=clone(rows);altered[0][5]++;assert.equal(compiled.idx.verifyGlobalIds(keys,'2026-12',compiled.idx.ledgerRoot,altered),false);
 assert.throws(()=>compiler.compile(capture,r.stage,{...shadow,externalRestoreSha:hash('bad')},obligation,io.verifyObligation,io.verifyShadow),/SHADOW/);
 const t=Date.parse(date+'T17:00:00+09:00'),grantBody={scope:cfg.scope,epoch:cfg.epoch,releaseSha:p.releaseSha,planSha:compiled.planSha,
  verified:true,pending:false,from:t-1000,until:t+1000,physical:[roles.dispatch,roles.backup,roles.control],backupUid:roles.backup,
  collect:true,finance:true,backup:true,revision:1,controlDue:t+1000,auditDue:t+1000};
 const a={...grantBody,grantSha:hash(c(grantBody))};
 let n=t,fence={scope:'C42_INACTIVE_FENCE',releaseSha:p.releaseSha,captureSha:p.captureSha,candidateIsolated:true,productionWriteOpen:false,pending:false};
 const approval={scope:'C42_ACCEPT_INACTIVE_RELEASE',ownerApproved:true,releaseSha:p.releaseSha,grantSha:a.grantSha,approvedAt:a.from,expiresAt:t+1000};
 const host=ctx._makeC42InactiveHost734_(cfg,{hash,now:()=>n,isOwner:()=>true,readCandidateApproval:()=>approval,verifyCandidateApproval:v=>v===approval,
  readFence:()=>fence,readCandidateNavGroup:()=>null,measure:()=>true,verifyReadScope:io.verifyReadScope,readArchive:io.readArchive,
  display:{authenticate:k=>k==='device',readMonthPointer:()=>null,readDividendsMonth:()=>null}},p);
 assert.equal(host.verifyOwnerGrant(a,{triggerUid:roles.control}),false);
 assert.equal(host.verifyOwnerGrant({...a,planSha:hash('wrong')},{triggerUid:roles.dispatch}),false);
 assert.equal(host.verifyOwnerGrant(a,{triggerUid:roles.backup}),true);assert.throws(()=>host.receive(s),/FENCE/);
 assert.equal(host.verifyOwnerGrant(a,{triggerUid:roles.dispatch}),true);assert.equal(host.recheckFence(a),true);
 assert.equal(host.receive(s).status,503); // absence is not a fabricated unpublished result
 eq(host.readPlan(compiled.planSha),compiled.plan);
 assert.throws(()=>host.readPlan(hash('other')),/PLAN/);
 fence={...fence,productionWriteOpen:true};assert.equal(host.recheckFence(a),false);assert.throws(()=>host.receive(s),/FENCE/);
 fence={...fence,productionWriteOpen:false};n=t+1001;assert.equal(host.verifyOwnerGrant(a,{triggerUid:roles.dispatch}),false);
});

test('C42 monthly display reads only current projection, no source calls; cutoff/legacy fallback and exact external parity',()=>{
 const x=ownerFixture(20),p=x.p;
 // 18th and 20th are synthetic dates, validation uses an explicit mock calendar.
 const days=['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-28','2026-12-29','2026-12-30'];
 for(const r of p.inputs.ledger)r[0]=days[0];
 for(const d of days){
  p.date=d;p.genesis=!x.env.state;p.base=x.env.state?.head??null;
  for(const s of p.calendar)s.date=s.sourceDate=d;
  assert.equal(x.run().financial,'READ_BACK');
  const m=JSON.parse(x.f.texts.get(x.env.state.head.id)).body;p.inputs.closingPrices.push(...m.period.closingPrices.data.filter(r=>r[0]===d));
 }
 const before=Object.values(x.f.calls).reduce((a,b)=>a+b),provider=x.calls.length;
 const api=x.owner(),v=api.request({action:'MONTH',token:'device',month:'2026-12'});
 const cost=Object.values(x.f.calls).reduce((a,b)=>a+b)-before;
 assert.equal(v.trades.length,20);assert.equal(v.history.length,7);assert.equal(x.calls.length,provider);
 const control=clone(x.env.state),projection=control.view.monthProjectionSha;
 assert.ok(projection);assert.equal(cost,2);
 const previous=Object.values(x.f.calls).reduce((a,b)=>a+b);delete x.env.state.view.monthProjectionSha;
 eq(api.request({action:'MONTH',token:'device',month:'2026-12'}),v);
 const legacyPath=Object.values(x.f.calls).reduce((a,b)=>a+b)-previous;
 x.env.state=clone(control);
 const latest=api.request({action:'LATEST',token:'device'});assert.equal(latest.view.monthProjection,undefined);
 if(control.view.monthProjection){x.env.state.view.monthProjection.rows[0][5]++;assert.throws(()=>api.request({action:'MONTH',token:'device',month:'2026-12'}),/MONTH_PROJECTION/);x.env.state=clone(control);}
 eq(api.restore(control.head).monthProjection.trades,v.trades);
 console.log('C42_MONTH_VIEW_COST',JSON.stringify({legacyPath,projection:cost,storage:control.view.monthProjectionStorage,compactBytes:control.view.monthProjection?Buffer.byteLength(c(control.view.monthProjection)):0}));
});

test('C42 inline external-only window cursor eliminates duplicate local pointer; old cursor and new cursor both resume',()=>{
 const x=ownerFixture(18);
 for(let i=0;i<18;i++){x.p.calendar[i].firstDue=x.env.t+i*1000;}
 for(let i=0;i<18;i++){x.run(1);x.env.t+=1000;}
 const before=Object.values(x.f.calls).reduce((a,b)=>a+b);x.run();
 let cursor=x.env.state.sweep.proofPage;
 assert.equal(cursor.kind,'backupWindowCursor');
 assert.equal([...x.f.files.values()].filter(f=>f.name?.includes('-backupProofPage-')).length,0);
 // Rehydrate precisely the old primary-pointer format, as if resuming an
 // earlier candidate. This object is derived, not independent evidence.
 const body={coverage:cursor.coverage,end:cursor.end,link:cursor.link,before:null},
  text=c({epoch:x.f.cfg.epoch,kind:'backupProofPage',body}),sha=hash(text);
 const f=x.f.io.create('portfolio-c4-'+x.f.cfg.epoch+'-backupProofPage-'+sha+'.json',text,'appDataFolder');
 x.env.state.sweep.proofPage={kind:'backupProofPage',sha,id:f.id};
 x.run();assert.equal(x.env.state.sweep.proofPage.kind,'backupWindowCursor');
 let ticks=2;while(x.run().backupPending)assert.ok(++ticks<12);
 assert.equal(x.owner().restore(x.env.state.head).display.latest.count,18);
 assert.equal(x.env.count,1);
 console.log('C42_CURSOR_RECOVERY_COST',JSON.stringify({calls:Object.values(x.f.calls).reduce((a,b)=>a+b)-before,ticks}));
});

// Old KOFIA exact official display replay uses the original three anchors.
for(const name of ['_normalizeIndependentNavExtract734_']){
 const src=load('confirmed-source-publication').split('function '+name+'(')[1].split('\n}')[0];
 vm.runInContext('function '+name+'('+src+'\n}',ctx);
}
test('C42 retained KOFIA same-day official display: legacy class, three anchors, exact observed evidence',()=>{
 for(const kb of [true,false]){
 const code=kb?'F00002':'F00001',provider=kb?'KB_VALUE_ST':'HANWHA_2045_CRPE',isin=kb?'KR5223AQ0185':'K55213C50702';
 const x=ownerFixture(),f=x.p.inputs,day=x.p.date,priorDay='2026-12-29',stamp=x.env.t;
 const data=clone(f);for(const r of data.ledger)r[0]=priorDay;
 data.closingPrices=[[priorDay,'100000','Synthetic 0',110,'','NH_CLOSE']];
 data.fx=[[priorDay,'USD',1400,'KMB','MAR_2026']];
 data.ledger.push([priorDay,'buy','','Fund',code,1,1000,'펀드','',0,'','','','fund-buy']);
 data.fundUnits=[[code,'Fund',provider,'2026-12-24',1000,'']];
 data.referenceData.codeRows.push([code,'Fund','펀드','','KRW','KRX']);
 const dates=['2026-12-24','2026-12-28','2026-12-29'];
 data.nav=dates.map(t=>[t,code,'Fund',1000,t,1000,1000,'',provider]);
 // The original source bundle can be verified without claiming the old
 // historical snapshot already had a newly published NAV.
 const prior=migrationBaseline(data,priorDay).bundle,source=ctx._confirmedInputManifest_(prior,hash).source;
 const cfg={epoch:'synthetic-original',projectId:'synthetic-project-12345',cloudAppId:'synthetic-app-123456',packageSha:hash('old-package')};
 const cal=hash('nav-calendar'),job={kind:'NAV',code,from:day,to:day,runDate:day,runDayStatus:'OPEN',calendarEvidenceSha:cal,
  navCalendarEvidenceSha:cal,navObservationThrough:'2026-12-31',sameDayObservation:true,closed:[]};
 const spec={kind:'NAV',code:job.code,from:day,to:day},jobSha=hash(c(spec));
 const str=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',
  sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',
  isin,shortCode:kb?'AQ018':'C5070',fundName:kb?'KB 밸류 포커스 소득공제 증권 전환형 자투자신탁(주식) S-T':'한화 LIFEPLUS 적격TDF 2045 증권 투자신탁(주식혼합-재간접형) C-RPE(퇴직연금)',targetDate:day,observedAt:new Date(stamp).toISOString(),
  visibleRows:[...dates,day].map(t=>t.replaceAll('-','/')+' 1000 '+'0 '.repeat(8)+isin)});
 const bytes=Buffer.from(str),result=ctx._parseKofiaHanwhaDisclosure734_({today:day,code:job.code,from:day,to:day,closed:[],sameDayObservation:true},prior,{hash,hashBytes:hash},str,stamp);
 result.retained=[{provider:result.provider,date:day,scope:code+'R1',rawSha:hash(bytes),evidenceType:'RENDERED_OFFICIAL_TABLE_ROWS',url:result.sourceUrl,ref:'kofia-raw'}];
 const objects=new Map(),put=(kind,body)=>{const text=JSON.stringify({...cfg,kind,...body}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',ref={id:'synthetic-old-record-'+String(objects.size+1),name,sha};objects.set(ref.id,{name,text});return ref};
 const planRef=put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',notBefore:stamp-3600000,expiresAt:stamp+3600000,jobs:[job],rollingApproval:{fixture:true}});
 const receiptRef=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',planSha:planRef.sha,source,job:spec,jobSha,observedAt:stamp,result});
 const env={hash,now:()=>stamp+1000,get:()=>JSON.stringify(receiptRef),readAppData:r=>objects.get(r.id)};
 const adapter=ctx._makeC42LegacySourceReader734_(env,cfg,{hashBytes:hash,readPrivateRaw:()=>bytes,decodeRaw:b=>b.toString(),resolveOriginalPrior:()=>prior});
 const s={...x.spec(code,'KOFIA'),contractSha:hash(c(['KOFIA_OFFICIAL_DISPLAY',code,result.classId,cal])),calendarSha:cal,firstDue:stamp-3600000};
 const out=adapter.read(s,{planRef,receiptRef,jobSha,job});
 assert.equal(out.publishedAt,null);assert.equal(out.availableBy,stamp);assert.equal(hash(out.bytes),hash(bytes));
 assert.throws(()=>adapter.read({...s,sourceDate:'2026-12-29'},{planRef,receiptRef,jobSha,job}),/NAV_SCOPE/);
 }
});

test('C42 mixed legacy archive to isolated candidate successor: exact prior rows, roles, retained provider evidence and independent recovery',()=>{
 const f=retainedNhFixture(),x=f.x,prior=f.prior,anchor='2026-12-29',target='2026-12-30';
 x.f.cfg.epoch='candidate_123456789012';const cfg={epoch:x.f.cfg.epoch,projectId:'synthetic-project',scope:'C4_ISOLATED734'};
 const priorData=Object.fromEntries(Object.entries(prior.inputs).map(([k,v])=>[k,clone(v.data)]));
 x.p.date=anchor;x.p.inputs=clone(priorData);x.p.inputs.closingPrices=[];
 for(const s of x.p.calendar){s.date=s.sourceDate=anchor;}
 x.io.receive=s=>({status:200,provider:'NH',asset:s.asset,contractSha:s.contractSha,observedAt:x.env.t,publishedAt:x.env.t-100,
  bytes:Buffer.from(JSON.stringify({Output_0:[{iem_cd:s.asset,bsop_date:anchor,stck_clpr:110}]})),unadjustedVerified:true});
 assert.equal(x.run().financial,'READ_BACK');
 const head=x.env.state.head,baseline=x.owner().restore(head),old=migrationBaseline(priorData,anchor);
 eq(baseline.result.rows,old.snapshot.rows);
 for(const k of Object.keys(prior.inputs))eq(baseline.components[k].data,prior.inputs[k].data);
 const stored=legacyPortFixture(old),capture=stored.legacy.capture(),compiler=ctx._makeC42ConnectionPlan734_(hash),idx=compiler.index(capture);
 const shadow={scope:'C42_INACTIVE_BASELINE',verified:true,readOnly:true,basisSha:capture.basisSha,snapshotDigest:capture.basis.snapshotDigest,ledgerRoot:idx.ledgerRoot,
  head,date:anchor,externalRestoreSha:hash(c(baseline.manifest)),displayParitySha:hash(c([baseline.result.rows,old.snapshot.rows]))};
 const roles={dispatch:'mixed-dispatch',backup:'mixed-backup',control:'mixed-control'};
 const obligation={scope:'C42_EXACT_SOURCE_OBLIGATION',basisSha:capture.basisSha,base:head,date:target,requireFx:false,calendar:f.specs.map(s=>({...s,retained:f.pin}))};
 const request={scope:'C42_PREPARE_READ_ONLY',archive:stored.proof,shadow,obligation,roles};
 const preparation=ctx._makeC42ReleasePreparation734_({hash,legacy:stored.legacy,verifyReadPermit:r=>r===request,
  verifyReadScope:r=>r===stored.proof?r:null,readArchive:()=>stored.stored,
  verifyShadow:(s,b)=>c(s)===c(shadow)&&b.basis.snapshotDigest===old.snapshot.digest&&
   c(x.owner().restore(head).result.rows)===c(old.snapshot.rows),
  verifyObligation:v=>c(v)===c(obligation)},cfg).prepare(request);
 assert.equal(preparation.summary.status,'PREPARED_INACTIVE');
 const p=preparation.prepared,baseAuth=x.io.authority(),t=x.env.t;
 const body={...baseAuth,scope:cfg.scope,epoch:cfg.epoch,releaseSha:p.releaseSha,planSha:p.planSha,physical:[roles.dispatch,roles.backup,roles.control],backupUid:roles.backup};
 delete body.grantSha;const a={...body,grantSha:hash(c(body))};
 const approval={scope:'C42_ACCEPT_INACTIVE_RELEASE',ownerApproved:true,releaseSha:p.releaseSha,grantSha:a.grantSha,approvedAt:a.from,expiresAt:a.until};
 const fence={scope:'C42_INACTIVE_FENCE',releaseSha:p.releaseSha,captureSha:p.captureSha,candidateIsolated:true,productionWriteOpen:false,pending:false};
 const host=ctx._makeC42InactiveHost734_(cfg,{hash,now:()=>t,isOwner:()=>true,readCandidateApproval:()=>approval,verifyCandidateApproval:v=>v===approval,
  readFence:()=>fence,readCandidateNavGroup:()=>null,measure:()=>true,verifyReadScope:r=>r,readArchive:()=>stored.stored,
  sourceReader:f.reader,display:x.io.display},p);
 x.io.authority=()=>{assert.equal(host.verifyOwnerGrant(a,{triggerUid:roles.dispatch}),true);return a};
 x.io.current=()=>host.recheckFence(a);x.io.readPlan=host.readPlan;x.io.verifyGlobalIds=host.verifyGlobalIds;
 x.io.readHistoricalNavGroups=host.readHistoricalNavGroups;x.io.receive=host.receive;
 const before=stored.writes();assert.equal(x.run().financial,'READ_BACK');assert.equal(stored.writes(),before);
 const next=x.env.state.head,anchorRef=x.env.state.backedReceipt;
 for(const [id,v] of x.f.files)if(v.spaces?.includes('appDataFolder')){x.f.files.delete(id);x.f.texts.delete(id)}
 x.env.state=null;const restored=x.owner().restore(next,anchorRef);
 assert.equal(restored.display.latest.value,2400);
 assert.equal(restored.display.history.length,2);
 assert.ok(restored.components.closingPrices.data.every(r=>r[5]==='NH_CLOSE'));
 assert.equal(restored.manifest.sourceRefs.filter(r=>r.kind==='rawReceiptSet').length,1);
 eq(f.reads(),{record:2,raw:2,prior:1});
});

test('C42 fragmented cursor meter: identical 18-source workload, bounded durable backup and independent restore',()=>{
 const x=ownerFixture(18);
 for(let i=0;i<18;i++)x.p.calendar[i].firstDue=x.env.t+i*1000;
 for(let i=0;i<18;i++){x.run(1);x.env.t+=1000;}
 const start=Object.values(x.f.calls).reduce((a,b)=>a+b),t=performance.now();let n=0,y;
 do{y=x.run();assert.ok(++n<=10);}while(y.backupPending);
 const end=Object.values(x.f.calls).reduce((a,b)=>a+b);
 const localCursor=[...x.f.files.values()].filter(f=>f.name?.includes('-backupProofPage-')).length;
 const restored=x.owner().restore(x.env.state.head);
 assert.equal(restored.manifest.sourceRefs.length,36);assert.equal(restored.display.latest.count,18);assert.equal(x.env.count,1);assert.equal(x.calls.length,18);
 console.log('C42_FRAGMENT_METER',JSON.stringify({calls:end-start,localCursor,rounds:n,elapsed:performance.now()-t}));
});
test('C42 shadow proof checks complete restored legacy archive and exact external checkpoint rather than accepting claimed parity',()=>{
 const f=retainedNhFixture(),x=f.x,anchor='2026-12-29',priorData=Object.fromEntries(Object.entries(f.prior.inputs).map(([k,v])=>[k,clone(v.data)]));
 x.p.date=anchor;x.p.inputs=clone(priorData);x.p.inputs.closingPrices=[];
 for(const s of x.p.calendar)s.date=s.sourceDate=anchor;
 x.io.receive=s=>({status:200,provider:'NH',asset:s.asset,contractSha:s.contractSha,observedAt:x.env.t,publishedAt:x.env.t-100,
  bytes:Buffer.from(JSON.stringify({Output_0:[{iem_cd:s.asset,bsop_date:anchor,stck_clpr:110}]})),unadjustedVerified:true});
 assert.equal(x.run().financial,'READ_BACK');
 const old=migrationBaseline(priorData,anchor),legacy=legacyPortFixture(old),capture=legacy.legacy.capture();
 const migration=ctx._makeC4Migration734_({hash,verifyBaseline:()=>old},{epoch:'shadow-proof',ledgerSpan:'MONTH',rowsPerChunk:80});
 const p=migration.plan(null),objects=new Map(p.objects.map(o=>[hash(c(o)),o]));
 const stage={status:'EXACT_ARCHIVE',archiveSha:old.archiveSha},heads=[{month:anchor.slice(0,7),date:anchor,head:x.env.state.head,anchor:x.env.state.backedReceipt}];
 const port={hash,readHistory:()=>migration.restore(p.manifest,p.manifestSha,r=>objects.get(r.sha)),restoreCheckpoint:(head,a)=>x.owner().restore(head,a)};
 const verifier=ctx._makeC42ShadowBaselineProof734_(port),proof=verifier.prove(capture,stage,heads);
 assert.equal(proof.verified,true);eq(proof.head,x.env.state.head);
 const missing=()=>({...port.readHistory(),snapshot:{...old.snapshot,rows:[]}});
 assert.throws(()=>ctx._makeC42ShadowBaselineProof734_({...port,readHistory:missing}).prove(capture,stage,heads),/HISTORY/);
 assert.throws(()=>verifier.prove(capture,stage,[]),/COVERAGE/);
 const invalid=()=>{const r=port.restoreCheckpoint(heads[0].head,heads[0].anchor);return {...r,result:{...r.result,rows:[]}}};
 assert.throws(()=>ctx._makeC42ShadowBaselineProof734_({...port,restoreCheckpoint:invalid}).prove(capture,stage,heads),/PARITY/);
});
test('C42 damaged compact backup locator resets only derived debt and resumes independent proof',()=>{
 const x=ownerFixture(18);for(let i=0;i<18;i++)x.p.calendar[i].firstDue=x.env.t+i*1000;
 for(let i=0;i<18;i++){x.run(1);x.env.t+=1000;}
 x.run();const head=x.env.state.head;assert.equal(x.env.state.sweep.proofPage.kind,'backupWindowCursor');
 x.env.state.sweep.proofPage.coverage='malformed';
 x.run();assert.equal(x.env.state.sweep.cursor,0);assert.equal(x.env.state.backed,null);eq(x.env.state.head,head);
 let n=0;while(x.run().backupPending)assert.ok(++n<10);
 assert.equal(x.env.count,1);eq(x.env.state.backed,head);assert.equal(x.owner().restore(head).display.latest.count,18);
});

// Fresh transport tests: no live provider, use exact legacy shared-library
// shape and actual owner/parser/RAW/checkpoint pipeline.
vm.runInContext(load('owner-nh-operating-wire734'),ctx);
function freshFixture(n=4){
 const x=ownerFixture(n),stats={begin:0,finish:0,quote:0,scope:0,checks:0},grant={grantSha:hash('fresh-grant'),planSha:hash('fresh-plan'),releaseSha:hash('fresh-release'),until:x.env.t+100000};
 let block=null,bad=null,revoked=false;
 const library={nhBeginRegular734(){stats.begin++;return {status:'ok',leaseId:'test-lease'}},
  nhDailyClose734({input}){stats.quote++;x.env.t+=100;const code=input.iem_cd;
   if(block===code)return {status:429,retryAfter:x.env.t+3000};
   const text=bad===code?'{}':JSON.stringify({Output_0:[{iem_cd:code,bsop_date:x.p.date,stck_clpr:120}]});
   return {status:200,bytes:Buffer.from(text),text};},
  nhFinishRegular734(){stats.finish++;return {status:'ok'}}};
 const ports={hash,hashBytes:hash,now:()=>x.env.t,verifyScope:(a,requested)=>{stats.scope++;return {scope:'C42_EXACT_SOURCE_ONLY',verified:!revoked,
  requested,grantSha:a.grantSha,planSha:a.planSha,releaseSha:a.releaseSha,until:a.until}},
  stillCurrent:()=>{stats.checks++;return !revoked;},
  nhBinding:()=>({library,contractSha:hash('NH'),auth:{reviewed:true,nhUnadjustedReviewed:true,proof:'synthetic-only',consumerSha:hash('consumer')}}),
  readKofia:()=>null,readKmb:()=>null};
 const port=ctx._makeC42FreshSourcePort734_(ports);
 const getSpecs=()=>x.p.calendar.map(s=>({...s,key:hash(c([x.f.cfg.epoch,s.asset,s.source,s.date,s.contractSha,s.calendarSha]))}));
 x.io.withSourceBatch=(s,limit,consume)=>port.batch(s,limit,consume,grant);
 return {x,stats,ports,port,grant,getSpecs,block:v=>block=v,bad:v=>bad=v,revoke:()=>revoked=true};
}
test('C42 fresh NH: one session for all due assets, exact official bytes, actual owner publication and independent restore',()=>{
 const f=freshFixture(12),x=f.x;
 const out=x.run();assert.equal(out.financial,'READ_BACK');
 eq([f.stats.begin,f.stats.quote,f.stats.finish,f.stats.scope],[1,12,1,1]);
 const restored=x.owner().restore(x.env.state.head);
 assert.equal(restored.display.latest.value,14400);
 const ref=restored.manifest.sourceRefs.find(r=>r.kind==='rawReceiptSet');
 const records=JSON.parse(x.f.texts.get(ref.id)).body.receipts;
 assert.equal(records.length,12);
 assert.ok(records.every(r=>r.observationScope==='C42_EXACT_SOURCE_ONLY'&&r.publishedAt===null&&typeof r.observationSha==='string'));
 const before=clone(f.stats);x.env.t+=15000;assert.equal(x.run().status,'IDLE_NO_EXTERNAL_IO');eq(f.stats,before);
 console.log('C42_FRESH_SESSION_METER',JSON.stringify({assets:12,unbatchedLifecycleCalls:36,batchedLifecycleCalls:f.stats.begin+f.stats.quote+f.stats.finish,
   providerQuoteCalls:f.stats.quote,scopeChecks:f.stats.scope,simulatedProviderLatencyMs:1200}));
});
test('C42 source throttling stops rest of shared NH session, saves completed siblings, retries only outstanding assets',()=>{
 const f=freshFixture(6),x=f.x;
 const keys=f.getSpecs().slice().sort((a,b)=>a.key.localeCompare(b.key));f.block(keys[2].asset);
 const first=x.run();assert.equal(first.financial,'PENDING');assert.equal(f.stats.quote,3);
 assert.equal(first.states.filter(s=>s==='SATISFIED').length,2);assert.equal(first.states.filter(s=>s==='WAIT').length,1);assert.equal(x.env.slot.transportHolds.length,1); // one actual attempt, three deferred peers
 f.block(null);x.env.t+=4000;const next=x.run();assert.equal(next.financial,'READ_BACK');assert.equal(f.stats.quote,7);
 assert.equal(f.stats.begin,2);assert.equal(f.stats.finish,2);
});
test('C42 malformed later source cannot erase earlier acquired evidence or publish false result',()=>{
 const f=freshFixture(5),x=f.x;
 const keys=f.getSpecs().slice().sort((a,b)=>a.key.localeCompare(b.key));f.bad(keys[2].asset);
 assert.throws(()=>x.run(),/INDEPENDENT_NH_CLOSE_SCHEMA/);
 assert.equal(x.env.count,0);assert.ok(x.env.slot);assert.equal(f.stats.quote,3);
 f.bad(null);assert.equal(x.run().financial,'READ_BACK');assert.equal(f.stats.quote,6);
});
test('C42 fresh scope mismatched, revoked, time exhausted: no NH session or provider call',()=>{
 const f=freshFixture(2),s=f.getSpecs(),g=f.grant;
 f.port.batch(s,f.x.env.t+20,()=>assert.fail('must not call'),g);
 assert.equal(f.stats.begin,0);
 const altered=ctx._makeC42FreshSourcePort734_({...f.ports,verifyScope:(a,r)=>({...f.ports.verifyScope(a,r),planSha:hash('wrong-plan')})});
 assert.throws(()=>altered.batch(s,g.until,()=>{},g),/AUTHORITY/);assert.equal(f.stats.begin,0);
 f.revoke();assert.throws(()=>f.port.batch(s,g.until,()=>{},g),/AUTHORITY/);assert.equal(f.stats.quote,0);
});
test('C42 missing exact NAV observation differs from non-publication and cannot fabricate FX',()=>{
 const f=freshFixture(1),s={...f.getSpecs()[0],source:'KOFIA',asset:'F00002',contractSha:hash('NAV')};
 let got;f.port.batch([s],f.grant.until,(ss,receive)=>{got=receive(ss[0])},f.grant);
 assert.equal(got.status,503);assert.equal(got.reason,'EXACT_DISCLOSURE_NOT_OBSERVED');
 const fx={...s,source:'KMB',asset:'USD',method:'MAR',validFrom:'2026-01-01',validUntil:'2026-12-30'};
 assert.throws(()=>f.port.batch([fx],f.grant.until,(ss,receive)=>receive(ss[0]),f.grant),/FX_CONTRACT/);
 assert.equal(f.stats.quote,0);
});
test('C42 native rolling plan consumes one exact current checkpoint, not full legacy history, across month seal and next trading day',()=>{
 const x=ownerFixture(2);const old=x.p.date;
 assert.equal(x.run().financial,'READ_BACK');
 const reads={head:0,local:0,legacy:0},root=x.p.ledgerRoot;
 const cfg={epoch:x.f.cfg.epoch,scope:'C4_ISOLATED734'};
 let obligation,delta;
 const compile=ctx._makeC42NativeNextPlan734_({hash,readHead:()=>{reads.head++;return clone(x.env.state.head)},
  readLocal:r=>{reads.local++;return x.f.texts.get(r.id)},verifyObligation:o=>o===obligation,
  verifyDelta:d=>d===delta,verifyLedgerProof:(d,m,ids,rows,prior)=>d===delta&&prior===d.priorLedgerRoot&&ids.every((v,i)=>rows[i][13]===v),
  readNavAnchors:()=>assert.fail('no NAV in registered holdings')},cfg);
 const seal='2026-12-31',head=clone(x.env.state.head);
 obligation={scope:'C42_NATIVE_NEXT_OBLIGATION',priorDate:old,date:seal,base:head,requireFx:false,seal:true,closedSeal:true,
  calendar:x.p.calendar.map(s=>({...s,date:seal,sourceDate:old,session:'CLOSED',carryHeadSha:head.sha}))};
 delta={scope:'C42_NATIVE_INPUT_DELTA',date:seal,base:head,priorLedgerRoot:root,ledgerRoot:root,ledger:[],fundUnits:[]};
 const a=compile.compile(obligation,delta),sealReads=clone(reads);
 assert.equal(a.status,'NATIVE_PLAN_READY');assert.equal(a.legacyReads,0);assert.equal(a.plan.inputs.ledger.length,2);
 Object.assign(x.p,clone(a.plan));x.env.t=Date.parse(seal+'T17:00:00+09:00');
 x.io.verifyGlobalIds=a.verifyGlobalIds;
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,2);
 const next='2027-01-04',monthHead=clone(x.env.state.head);
 obligation={scope:'C42_NATIVE_NEXT_OBLIGATION',priorDate:seal,date:next,base:monthHead,requireFx:false,
  calendar:x.p.calendar.map(s=>({...s,date:next,sourceDate:next,session:'OPEN',firstDue:Date.parse(next+'T16:00:00+09:00')}))};
 delta={scope:'C42_NATIVE_INPUT_DELTA',date:next,base:monthHead,priorLedgerRoot:root,ledgerRoot:root,ledger:[],fundUnits:[]};
 const b=compile.compile(obligation,delta);
 assert.equal(b.plan.inputs.ledger.length,0);assert.equal(b.plan.inputs.closingPrices.length,0);assert.equal(b.legacyReads,0);
 delete x.p.closedSeal;delete x.p.carryHeadSha;Object.assign(x.p,clone(b.plan));x.env.t=Date.parse(next+'T17:00:00+09:00');x.io.verifyGlobalIds=b.verifyGlobalIds;
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,4);
 assert.equal(x.owner().restore(x.env.state.head).display.latest.value,2400);
 console.log('C42_NATIVE_PLAN_METER',JSON.stringify({seal:sealReads,next:{head:reads.head-sealReads.head,local:reads.local-sealReads.local,legacy:0}}));
});
test('C42 native next plan rejects stale head, unauthorized date jump, historical mutations and duplicate trade IDs',()=>{
 const x=ownerFixture();assert.equal(x.run().financial,'READ_BACK');
 const cfg={epoch:x.f.cfg.epoch,scope:'C4_ISOLATED734'},base=clone(x.env.state.head),date='2026-12-31',root=x.p.ledgerRoot;
 const o={scope:'C42_NATIVE_NEXT_OBLIGATION',priorDate:x.p.date,date,base,requireFx:false,seal:true,closedSeal:true,
  calendar:x.p.calendar.map(s=>({...s,date,sourceDate:x.p.date,session:'CLOSED',carryHeadSha:base.sha}))};
 const d={scope:'C42_NATIVE_INPUT_DELTA',date,base,priorLedgerRoot:root,ledgerRoot:root,ledger:[],fundUnits:[]};
 let authorized=true,drift=false,n=0;
 const p=ctx._makeC42NativeNextPlan734_({hash,readHead:()=>drift&&++n===2?{...base,sha:hash('changed')}:clone(base),
  readLocal:r=>x.f.texts.get(r.id),verifyObligation:()=>authorized,verifyDelta:()=>true,verifyLedgerProof:()=>true,readNavAnchors:()=>null},cfg);
 authorized=false;assert.throws(()=>p.compile(o,d),/OBLIGATION/);authorized=true;
 d.ledger=[clone(x.p.inputs.ledger[0])];assert.throws(()=>p.compile(o,d),/APPEND/);
 d.ledger[0][0]=date;assert.throws(()=>p.compile(o,d),/GLOBAL_ID|LEDGER/);d.ledger=[];
 drift=true;assert.throws(()=>p.compile(o,d),/HEAD_DRIFT/);
});
test('C42 exact approved early observation is not discarded by a later scheduled attempt; early bound is explicit',()=>{
 const f=retainedNhFixture(),x=f.x;
 x.p.calendar=f.specs.map(s=>({...s,earliestObservation:s.firstDue,firstDue:f.stamp+30000}));
 x.env.t=f.stamp+60000;x.io.receive=s=>f.reader.read(s,f.pin);
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,0);
 const late=retainedNhFixture();late.x.p.calendar=late.specs.map(s=>({...s,firstDue:late.stamp+30000}));
 late.x.env.t=late.stamp+60000;late.x.io.receive=s=>late.reader.read(s,late.pin);
 assert.throws(()=>late.x.run(),/C42_SOURCE_SCOPE/);
});
test('C42 inactive host routes retained evidence first, only exact newly permitted missing asset to fresh transport, no production access',()=>{
 const f=retainedNhFixture(),cfg={epoch:'candidate_123456789012',projectId:'synthetic-project',scope:'C4_ISOLATED734'},
  specs=f.specs,plan={date:specs[0].date,calendar:specs},roles={dispatch:'d',backup:'b',control:'c'};
 const compiled={readOnly:true,plan,planSha:hash(c(plan)),retained:new Map([[c([specs[0].asset,'NH',specs[0].sourceDate,specs[0].contractSha,specs[0].calendarSha]),f.pin]]),idx:{verifyGlobalIds:()=>true}};
 compiled.retainedSha=hash(c([...compiled.retained]));
 const body={epoch:cfg.epoch,projectId:cfg.projectId,captureSha:hash('capture'),archiveSha:hash('archive'),shadowSha:hash('shadow'),planSha:compiled.planSha,retainedSha:compiled.retainedSha,roles};
 const prepared={...body,releaseSha:hash(c(body)),compiled},t=f.stamp+60000;
 const raw={scope:cfg.scope,epoch:cfg.epoch,releaseSha:prepared.releaseSha,planSha:compiled.planSha,pending:false,verified:true,from:t-1000,until:t+10000,
  physical:['d','b','c'],backupUid:'b',collect:true,finance:true,backup:true};
 const grant={...raw,grantSha:hash(c(raw))},approval={scope:'C42_ACCEPT_INACTIVE_RELEASE',ownerApproved:true,releaseSha:prepared.releaseSha,grantSha:grant.grantSha,approvedAt:raw.from,expiresAt:raw.until};
 let fresh=0,verified=0;
 const host=ctx._makeC42InactiveHost734_(cfg,{hash,now:()=>t,isOwner:()=>true,readCandidateApproval:()=>approval,verifyCandidateApproval:x=>x===approval,
  readFence:()=>({scope:'C42_INACTIVE_FENCE',releaseSha:prepared.releaseSha,captureSha:prepared.captureSha,candidateIsolated:true,productionWriteOpen:false,pending:false}),
  readCandidateNavGroup:()=>null,measure:()=>true,verifyReadScope:()=>null,readArchive:()=>null,sourceReader:f.reader,display:f.x.io.display,
  freshSource:{batch(ss,limit,consume,auth){fresh+=ss.length;assert.equal(auth.grantSha,grant.grantSha);assert.equal(auth.planSha,compiled.planSha);consume(ss,()=>({status:503}))}}},prepared);
 const full=specs.map(s=>({...s,key:hash(c([cfg.epoch,s.asset,s.source,s.date,s.contractSha,s.calendarSha]))}));
 assert.equal(host.verifyOwnerGrant(grant,{triggerUid:'c'}),false);
 assert.equal(host.verifyOwnerGrant(grant,{triggerUid:'d'}),true);
 host.withSourceBatch(full,t+5000,(ss,receive)=>{for(const s of ss){const r=receive(s);if(r.status===200)verified++;}});
 eq([verified,fresh],[1,1]);
 assert.throws(()=>host.withSourceBatch([{...full[1],firstDue:full[1].firstDue-1}],t+5000,()=>{}),/EXACT_PLAN/);
 assert.equal(fresh,1);
});
test('C42 call meter: identical twelve holdings with per-asset vs shared sessions, exact financial and restore parity',()=>{
 function measure(shared){
  const f=freshFixture(12),x=f.x;
  if(!shared)x.io.withSourceBatch=(ss,limit,consume)=>{for(const s of ss)f.port.batch([s],limit,consume,f.grant)};
  const start=performance.now(),result=x.run(),elapsed=performance.now()-start;
  assert.equal(result.financial,'READ_BACK');
  const r=x.owner().restore(x.env.state.head);
  return {calls:f.stats.begin+f.stats.quote+f.stats.finish,stats:f.stats,rows:r.result.rows,elapsed};
 }
 const before=measure(false),after=measure(true);
 assert.equal(before.calls,36);assert.equal(after.calls,14);eq(before.rows,after.rows);
 assert.equal(before.stats.quote,after.stats.quote);assert.equal(before.stats.scope,12);assert.equal(after.stats.scope,1);
 console.log('C42_ACTUAL_SESSION_AB',JSON.stringify({before:{calls:before.calls,stats:before.stats,localMs:before.elapsed},after:{calls:after.calls,stats:after.stats,localMs:after.elapsed}}));
});

test('C42 independent debt and rolling authorization: unchanged financial dispatcher does not reopen completed plan 12 times',()=>{
 const f=privateMeterFixture(),{x}=f;const old=x.io.authority;
 let revision=1;x.io.authority=()=>({...old(),revision,grantSha:hash('renew-'+revision),from:x.env.t-1000,until:x.env.t+600000,controlDue:x.env.t+300000});
 f.auth();assert.equal(f.run().financial,'READ_BACK');
 assert.notEqual(c(f.get('control').head),c(f.get('control').backed));
 const before=f.meter(),results=[];
 for(let i=0;i<12;i++){x.env.t+=30000;revision++;f.auth();results.push(f.run());}
 const after=f.meter(),idle=Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]]));
 console.log('C42_RENEW_DEBT_METER',JSON.stringify({idle,status:results.map(r=>r.status),pending:results.map(r=>r.backupPending)}));
 assert.ok(results.every(r=>r.status==='IDLE_NO_EXTERNAL_IO'&&r.financial==='READ_BACK'&&r.backupPending===true));
 assert.equal(idle.drive,0);assert.equal(idle.provider,0);assert.equal(idle.writes,0);
 // Dedicated backup still runs independently, then finance reads current result.
 f.auth(true);for(let i=0;i<8;i++){f.run();const ctrl=f.get('control'),raw=f.get('raw');if(c(ctrl.head)===c(ctrl.backed)&&c(raw.through)===c(f.get('index').tail))break;}
 assert.equal(c(f.get('control').head),c(f.get('control').backed));assert.equal(c(f.get('raw').through),c(f.get('index').tail));
 f.auth();assert.equal(f.run().financial,'READ_BACK');
 const a=f.meter();revision++;x.env.t+=30000;f.auth();const z=f.run();assert.equal(z.status,'IDLE_NO_EXTERNAL_IO');assert.equal(z.backupPending,false);
 const b=f.meter();assert.equal(b.drive-a.drive,0);assert.equal(b.writes-a.writes,0);
});
test('C42 budget priority: expensive first-due source must not starve cheaper exact obligations',()=>{
 const x=ownerFixture(3);
 const sorted=x.p.calendar.slice().sort((a,b)=>hash(c([x.f.cfg.epoch,a.asset,a.source,a.date,a.contractSha,a.calendarSha])).localeCompare(hash(c([x.f.cfg.epoch,b.asset,b.source,b.date,b.contractSha,b.calendarSha]))));
 sorted[0].pollCostMs=1000000;
 const r=x.run(5,30000);
 console.log('C42_BUDGET_CHEAP_METER',JSON.stringify({calls:x.calls.length,financial:r.financial,states:r.states}));
 assert.equal(r.financial,'PENDING');assert.equal(x.calls.length,2);assert.equal(r.states.filter(v=>v==='SATISFIED').length,2);
 sorted[0].pollCostMs=500;x.env.t+=2000;
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,3);assert.equal(x.calls.at(-1),sorted[0].asset);
});
test('C42 periodic restore audit cadence is independent of short lease renewal',()=>{
 const x=ownerFixture(),old=x.io.authority,first=x.env.t+1000;let rev=1,audits=0;
 x.io.authority=()=>({...old(),revision:rev,grantSha:hash('lease-audit-'+rev),from:x.env.t-1000,until:x.env.t+60000,controlDue:x.env.t+30000,auditDue:first,auditIntervalMs:900000});
 x.io.measure=(lane,status)=>{if(lane==='audit'&&status==='DONE')audits++;return true;};
 assert.equal(x.run().financial,'READ_BACK');
 x.env.t=first;rev++;x.run();assert.equal(audits,1);
 for(let i=0;i<12;i++){x.env.t+=30000;rev++;x.run();}
 console.log('C42_AUDIT_RENEW_METER',JSON.stringify({audits,renewals:12}));
 assert.equal(audits,1);
 x.env.t=first+900000;rev++;x.run();assert.equal(audits,2);
});
test('C42 scope hold does not repeatedly read financial data; renewed permitted scope resumes exactly once',()=>{
 const x=ownerFixture(2),old=x.io.authority;let allow=false,readPlan=0,rev=1;
 const oldRead=x.io.readPlan;x.io.readPlan=(...args)=>{readPlan++;return oldRead(...args)};
 x.io.authority=()=>({...old(),revision:rev,grantSha:hash('hold-'+rev),collect:allow,finance:allow});
 assert.equal(x.run().financial,'PENDING');assert.equal(x.calls.length,0);
 const baseline=readPlan;
 for(let i=0;i<12;i++){x.env.t+=1000;rev++;const z=x.run();assert.equal(z.obligation,'AUTHORITY_HELD');}
 assert.equal(readPlan,baseline);
 allow=true;rev++;assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,2);
});
test('C42 scope hold after collecting but before finance cannot force or repeatedly calculate; permit change commits saved receipts',()=>{
 const x=ownerFixture(2),old=x.io.authority;let allow=false,readPlan=0,rev=1;
 const oldRead=x.io.readPlan;x.io.readPlan=(...args)=>{readPlan++;return oldRead(...args)};
 x.io.authority=()=>({...old(),revision:rev,grantSha:hash('hold-finance-'+rev),finance:allow});
 assert.equal(x.run().financial,'PENDING');assert.equal(x.calls.length,2);assert.equal(x.env.count,0);
 const baseline=readPlan;
 for(let i=0;i<5;i++){x.env.t+=1000;rev++;const z=x.run();assert.equal(z.obligation,'AUTHORITY_HELD');}
 assert.equal(readPlan,baseline);assert.equal(x.calls.length,2);
 allow=true;rev++;assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,2);assert.equal(x.env.count,1);
});
test('C42 due same-day confirmation does not lose its execution slot to an already backed restore audit',()=>{
 const x=ownerFixture(2),p=x.p,old=x.io.authority;
 for(const s of p.calendar)s.date=s.sourceDate='2026-12-29';
 for(const r of p.inputs.ledger)r[0]='2026-12-29';
 p.date='2026-12-29';assert.equal(x.run().financial,'READ_BACK');
 const head=x.env.state.head;p.inputs.closingPrices=x.owner().restore(head).manifest.period.closingPrices.data;
 p.base=head;p.genesis=false;p.date='2026-12-30';
 for(const s of p.calendar)Object.assign(s,{date:p.date,sourceDate:p.date});
 x.io.authority=()=>({...old(),auditDue:x.env.t-3600000,auditIntervalMs:900000});
 const out=x.run(2,60000);console.log('C42_LATENCY_LANE_ORDER',JSON.stringify(out.completed.map(z=>z.lane)));
 assert.equal(out.financial,'READ_BACK');eq(out.completed.map(z=>z.lane),['source','finance']);
 const next=x.run(5);assert.ok(next.completed.some(z=>z.lane==='audit'));
});
test('C42 economic idle reuse never bypasses current grant verification, changed plan or expiry',()=>{
 const f=privateMeterFixture(),{x}=f;
 f.auth();assert.equal(f.run().financial,'READ_BACK');
 const m=f.meter(),verify=f.host.verifyOwnerGrant;
 f.host.verifyOwnerGrant=()=>false;assert.throws(()=>f.run(),/GRANT/);
 const z=f.meter();assert.equal(z.writes,m.writes);assert.equal(z.provider,m.provider);
 f.host.verifyOwnerGrant=verify;
 const raw=f.get('grant');raw.until=x.env.t-1;f.props.set(f.prefix+'grant',c(raw));
 assert.throws(()=>f.run(),/AUTHORITY|BUSY/);
 f.auth();x.p.ledgerRoot=hash('unverified-change');f.auth();
 assert.throws(()=>f.run(),/HEAD_CHANGED/);
 assert.equal(f.meter().provider,m.provider);
});
test('C42 independent audit receipt labels the head actually restored, not a newer backup committed later in the same invocation',()=>{
 const x=ownerFixture(2),p=x.p,old=x.io.authority;
 for(const s of p.calendar)s.date=s.sourceDate='2026-12-29';for(const r of p.inputs.ledger)r[0]='2026-12-29';
 p.date='2026-12-29';assert.equal(x.run().financial,'READ_BACK');const head=x.env.state.head;
 p.inputs.closingPrices=x.owner().restore(head).manifest.period.closingPrices.data;
 Object.assign(p,{base:head,genesis:false,date:'2026-12-30'});
 for(const s of p.calendar)Object.assign(s,{date:p.date,sourceDate:p.date});
 x.io.authority=()=>({...old(),auditDue:x.env.t-3600000,auditIntervalMs:900000});
 const o=x.run(5,100000);
 eq(o.completed.map(r=>r.lane),['source','finance','audit','backup']);
 assert.notEqual(x.env.state.backed.sha,head.sha);assert.equal(x.env.slot.auditHead,head.sha);
});

// Rolling authority is exercised against the existing native owner runtime,
// source-only parser and physical immutable plan storage, not a live project.
vm.runInContext(load('confirmed-c42-rolling-control734'),ctx);
function rollingFixture(trackInput=false){
 const x=ownerFixture(2),cfg={...x.f.cfg,epoch:'candidate_123456789012',projectId:'synthetic-project',scope:'C4_ISOLATED734',releaseSha:hash('rolling-release')};
 x.f.cfg.epoch=cfg.epoch;const p=x.p,prior='2026-12-29';
 for(const s of p.calendar)s.date=s.sourceDate=prior;
 for(const r of p.inputs.ledger)r[0]=prior;p.date=prior;
 assert.equal(x.run().financial,'READ_BACK');const seed=clone(x.env.state.head),root=p.ledgerRoot;
 const roles={dispatch:'dispatch',backup:'backup',control:'control'};
 const cost=x.io.authority().cost,policyBody={scope:'C42_ROLLING_INACTIVE_POLICY',epoch:cfg.epoch,projectId:cfg.projectId,releaseSha:cfg.releaseSha,
  ownerApproved:true,approvedAt:x.env.t-86400000,from:x.env.t-86400000,until:Date.parse('2027-01-05T00:00:00+09:00'),seedHead:seed,
  firstPlanCheck:x.env.t,calendarPolicySha:hash('calendar-policy'),roles,leaseMs:1800000,renewBeforeMs:600000,pendingRecheckMs:900000,
  auditDue:Date.parse('2027-01-04T23:00:00+09:00'),auditIntervalMs:86400000,operations:{collect:true,finance:true,backup:true},cost,...(trackInput?{inputPolicySha:hash('input-only-policy')}:{}),
  contracts:[{source:'NH',contractSha:hash('NH'),from:'2026-12-01',until:'2027-01-05',assets:p.calendar.map(s=>s.asset)}]};
 let approved={...policyBody,policySha:hash(c(policyBody))},grant=null,sourceClaim=null,backupClaim=null,allow=true,drift=false,lost=false,inputStamp=hash('initial-input'),added=[];
 const counts={policy:0,grantRead:0,state:0,plan:0,planRead:0,planStore:0,grantWrite:0,completion:0,nhBegin:0,nhFinish:0,quote:0};
 const compiled=new Map(),proofs=new Map(),getHead=()=>clone(x.env.state.head);
 const store=()=>ctx._makeC4Storage734_(x.f.io,cfg);
 const fence=()=>({scope:'C42_INACTIVE_FENCE',releaseSha:cfg.releaseSha,policySha:approved.policySha,candidateIsolated:true,productionWriteOpen:false,pending:false});
 const readGrant=()=>{counts.grantRead++;return clone(grant)};
 const readState=()=>{counts.state++;return {grant:readGrant(),head:getHead(),pending:false,sourceClaim,backupClaim}};
 const next=(head,old,approved,t,context)=>{
  counts.plan++;
  if(trackInput&&context.inputChanged&&!context.priorPending&&old)return {status:'CORRECTION_REQUIRED'};
  const raw=JSON.parse(x.f.texts.get(head.id)).body;
  const nextDate=raw.date==='2026-12-29'?'2026-12-30':raw.date==='2026-12-30'?'2026-12-31':raw.date==='2026-12-31'?'2027-01-04':null;
  if(!nextDate)return {status:'WAIT',nextDue:approved.until};
  const start=Date.parse(nextDate+'T00:00:00+09:00');
  if(t<start)return {status:'WAIT',nextDue:start};
  const closed=nextDate==='2026-12-31',calendar=p.calendar.map(s=>({...s,date:nextDate,sourceDate:closed?raw.date:nextDate,
   session:closed?'CLOSED':'OPEN',firstDue:closed?start:Math.max(start,t-1000),...(closed?{carryHeadSha:head.sha}:{})}));
  const o={scope:'C42_NATIVE_NEXT_OBLIGATION',base:head,priorDate:raw.date,date:nextDate,requireFx:false,calendar,seal:closed,closedSeal:closed};
  const delta={scope:'C42_NATIVE_INPUT_DELTA',date:nextDate,base:head,priorLedgerRoot:root,ledgerRoot:added.length?hash(c([root,added])):root,ledger:clone(added),fundUnits:[]};
  if(trackInput){
   const text=c({epoch:cfg.epoch,kind:'sourceReceipt',body:{schema:'C42_NATIVE_INPUT_RECEIPT_V1',deltaSha:hash(c(delta)),inputStamp}});
   delta.inputProofRef=store().ensureLocal({kind:'sourceReceipt',sha:hash(text)},text).ref;
  }
  const compiler=ctx._makeC42NativeNextPlan734_({hash,readHead:getHead,readLocal:r=>store().readLocal(r),verifyObligation:v=>v===o,verifyDelta:v=>v===delta,
   verifyLedgerProof:(d,m,ids,rows,b)=>d===delta&&b===root&&ids.every((v,i)=>rows[i][13]===v),readNavAnchors:()=>null},cfg);
  const z=compiler.compile(o,delta),proofSha=hash(c([o,delta]));
  const record={scope:'C42_ROLLING_PLAN_V1',policySha:approved.policySha,releaseSha:approved.releaseSha,base:head,date:nextDate,plan:z.plan,
   planSha:z.planSha,proofSha,...(trackInput?{inputStamp}:{}),nextPlanCheck:Date.parse((closed?'2027-01-04':nextDate==='2027-01-04'?'2027-01-05':'2026-12-31')+'T00:00:00+09:00')};
  compiled.set(z.planSha,z);proofs.set(z.planSha,clone(record));return {status:'READY',record};
 };
 const io={hash,now:()=>x.env.t,isOwner:()=>true,readPolicy:()=>{counts.policy++;return clone(approved)},verifyPolicy:q=>allow&&samePolicy(q,approved),
  readFence:fence,readGrant,readState,readInputStamp:()=>inputStamp,fastInputStamp:()=>inputStamp,prepareNext:next,verifyPlanRecord:r=>samePolicy(r,proofs.get(r.planSha)),
  ensurePlanRecord:(r,t)=>{counts.planStore++;return store().ensureLocal(r,t)},readPlanRecord:r=>{counts.planRead++;return store().readLocal(r)},
  verifyCompletion:(head,g)=>{counts.completion++;const m=JSON.parse(store().readLocal(head)).body;return m.date===g.planDate&&m.basisSha===g.planSha&&c(m.previous)===c(g.planBase)},
  compareAndSetGrant:(st,g,q)=>{if(drift||!samePolicy(st,readState())||q.policySha!==approved.policySha)return false;counts.grantWrite++;grant=clone(g);if(lost){lost=false;throw Error('ACK_LOST')}return true}};
 const control=ctx._makeC42RollingControl734_(io,cfg);
 const library={nhBeginRegular734(){counts.nhBegin++;return {status:'ok',leaseId:'test'}},nhDailyClose734({input}){counts.quote++;const row={Output_0:[{iem_cd:input.iem_cd,bsop_date:grant.planDate,stck_clpr:120}]};return {status:200,bytes:Buffer.from(JSON.stringify(row))}},nhFinishRegular734(){counts.nhFinish++;return {status:'ok'}}};
 const host=ctx._makeC42RollingHost734_(cfg,{...io,verifyGlobalIds:(r,keys,m,root,rows)=>compiled.get(r.planSha).verifyGlobalIds(keys,m,root,rows),
  readHistoricalNavGroups:()=>null,measure:()=>true,verifyReadScope:r=>r,readArchive:()=>null,display:x.io.display,
  sourcePort:scope=>ctx._makeC42FreshSourcePort734_({hash,hashBytes:hash,now:io.now,...scope,
   nhBinding:()=>({library,contractSha:hash('NH'),auth:{reviewed:true,nhUnadjustedReviewed:true,proof:'test',consumerSha:hash('consumer')}}),
   readKofia:()=>null,readKmb:()=>null})},control);
 x.io.authority=()=>{assert.equal(host.verifyOwnerGrant(grant,{triggerUid:roles.dispatch}),true);return clone(grant)};
 x.io.current=host.recheckFence;x.io.readPlan=host.readPlan;x.io.verifyGlobalIds=host.verifyGlobalIds;x.io.readHistoricalNavGroups=host.readHistoricalNavGroups;
 x.io.receive=host.receive;x.io.withSourceBatch=host.withSourceBatch;x.io.verifyPlanCurrent=host.verifyPlanCurrent;
 return {x,counts,roles,control,host,io,policy:()=>clone(approved),grant:()=>clone(grant),tick:()=>control.tick({triggerUid:roles.control}),
  setClaim:v=>{sourceClaim=v},deny:()=>{allow=false},drift:v=>{drift=v},lose:()=>{lost=true},setPolicy:p=>{approved=p},
  setGrant:g=>{grant=clone(g)},changeInput:(rows)=>{added=clone(rows);inputStamp=hash(c(rows))},verifyGlobalIds:(r,keys,m,root,rows)=>compiled.get(r.planSha).verifyGlobalIds(keys,m,root,rows)};
 function samePolicy(a,b){return c(a)===c(b)}
}
test('C42 rolling policy: next-day native planning, finance, holiday seal and next-year date without manual daily grant or fresh duplicate plan',()=>{
 const r=rollingFixture(),x=r.x;
 assert.equal(r.tick().status,'PLAN_ISSUED');assert.equal(r.grant().planDate,'2026-12-30');
 assert.equal(x.run().financial,'READ_BACK');assert.equal(r.counts.quote,2);assert.equal(r.counts.nhBegin,1);
 const before=clone(r.counts);
 for(let i=0;i<12;i++){x.env.t+=300000;r.tick();assert.equal(x.run().financial,'READ_BACK')}
 const after=clone(r.counts),diff=Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]]));
 console.log('C42_ROLLING_METER',JSON.stringify({controlTicks:12,diff}));
 assert.equal(diff.plan,0);assert.equal(diff.planStore,0);assert.equal(diff.quote,0);assert.equal(diff.grantWrite,3);assert.equal(diff.planRead,0);
 x.env.t=Date.parse('2026-12-31T17:00:00+09:00');assert.equal(r.tick().status,'PLAN_ISSUED');assert.equal(x.run().financial,'READ_BACK');
 assert.equal(r.counts.quote,2);assert.equal(x.owner().restore(x.env.state.head).manifest.published,false);
 x.env.t=Date.parse('2027-01-04T17:00:00+09:00');assert.equal(r.tick().status,'PLAN_ISSUED');assert.equal(x.run().financial,'READ_BACK');
 assert.equal(r.counts.quote,4);assert.equal(x.owner().restore(x.env.state.head).display.latest.value,2400);
 assert.equal(r.counts.plan,3);assert.equal(r.counts.planStore,3);
});
test('C42 rolling policy: missing approval, wrong UID, expiry, active claim and concurrent change never issue or widen grant',()=>{
 const f=rollingFixture();assert.throws(()=>f.control.tick({triggerUid:f.roles.dispatch}),/CONTROL_ROLE/);
 f.setClaim({end:f.x.env.t+100000});assert.equal(f.tick().status,'BUSY');assert.equal(f.counts.planStore,0);f.setClaim(null);
 f.drift(true);assert.equal(f.tick().status,'RETRY_STATE_CHANGED');assert.equal(f.counts.grantWrite,0);f.drift(false);
 f.lose();assert.equal(f.tick().status,'PLAN_ISSUED');assert.equal(f.counts.grantWrite,1);assert.equal(f.counts.quote,0);
 const g=f.grant();assert.equal(f.host.verifyOwnerGrant(g,{triggerUid:f.roles.control}),false);
 assert.equal(f.host.verifyOwnerGrant({...g,until:g.until+1000},{triggerUid:f.roles.dispatch}),false);
 f.deny();assert.throws(()=>f.tick(),/POLICY/);assert.throws(()=>f.host.verifyOwnerGrant(g,{triggerUid:f.roles.dispatch}),/POLICY/);
});
test('C42 rolling unresolved prior date renews only the existing exact obligation, does not advance the financial writer',()=>{
 const f=rollingFixture();assert.equal(f.tick().status,'PLAN_ISSUED');
 const initial=f.grant();f.x.env.t=Date.parse('2026-12-31T09:00:00+09:00');
 assert.equal(f.tick().status,'LEASE_RENEWED');const g=f.grant();
 assert.equal(g.planDate,initial.planDate);assert.equal(g.planSha,initial.planSha);assert.equal(g.planRef.sha,initial.planRef.sha);
 assert.equal(f.counts.plan,1);assert.equal(f.counts.planStore,1);
 assert.equal(g.nextPlanCheck-f.x.env.t,900000);
});
test('C42 rolling concrete GAS control port: exact compact CAS, separate claim and policy gate, no live IO',()=>{
 const f=rollingFixture();assert.equal(f.tick().status,'PLAN_ISSUED');const p=f.policy(),g=f.grant(),x=f.x;
 const cfg={...x.f.cfg,epoch:p.epoch,projectId:p.projectId,scope:'C4_ISOLATED734',releaseSha:p.releaseSha};
 const prefix='portfolio_c4_'+cfg.epoch+'_',props=new Map([[prefix+'control',c(x.env.state)]]);let locked=false,writes=0,policySha=p.policySha;
 const gas=vm.createContext({ScriptApp:{getScriptId:()=>cfg.projectId},PropertiesService:{getScriptProperties:()=>({
  getProperty:k=>props.get(k)??null,setProperty(k,v){assert.equal(locked,true);writes++;props.set(k,v)}})},
  Utilities:{newBlob:b=>({getBytes:()=>Buffer.from(b)})},
  LockService:{getScriptLock:()=>({tryLock:()=>{assert.equal(locked,false);locked=true;return true},releaseLock:()=>locked=false})}});
 gas.Date=class extends Date{static now(){return x.env.t}};
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-c4-storage734','confirmed-c42-rolling-control734'].map(load).join('\n'),gas);
 gas._makeC4GasStorageTransport734_=()=>new Proxy(x.f.io,{get(t,k){assert.ok(!locked||k==='hash');return t[k]}});
 const ports=gas._makeC42RollingGasControlPorts734_(cfg,{isOwner:()=>true,readPolicy:()=>p,verifyPolicy:()=>true,
  readFence:f.io.readFence,fastPolicySha:()=>policySha,fastFence:f.io.readFence,prepareNext:()=>null,verifyPlanRecord:()=>true});
 let st=ports.readState();assert.equal(ports.compareAndSetGrant(st,g,p).committed,true);assert.equal(writes,1);eq(ports.readGrant(),g);
 st=ports.readState();props.set(prefix+'sourceClaim',c({end:x.env.t+1000}));
 assert.equal(ports.compareAndSetGrant(st,g,p),false);assert.equal(ports.compareAndSetGrant(ports.readState(),g,p),false);
 props.delete(prefix+'sourceClaim');policySha=hash('other-policy');assert.equal(ports.compareAndSetGrant(ports.readState(),g,p),false);
 policySha=p.policySha;assert.equal(ports.compareAndSetGrant(ports.readState(),{...g,finance:false},p),false);assert.equal(writes,1);
 assert.ok(ports.readPlanRecord(g.planRef).includes(g.planSha));
});
test('C42 actual candidate GAS composition: control tick issues exact plan, dispatcher uses it, backup lane restores, no separate daily approval',()=>{
 const f=rollingFixture(),x=f.x,p=f.policy(),cfg={...x.f.cfg,projectId:p.projectId,scope:'C4_ISOLATED734',releaseSha:p.releaseSha,maxBytes:65536};
 const prefix='portfolio_c4_'+cfg.epoch+'_',props=new Map([[prefix+'control',c(x.env.state)]]);
 let locked=false,quotes=0,begins=0,finishes=0,writes=0,policyReads=0;
 const lib={nhBeginRegular734(){begins++;return {status:'ok',leaseId:'candidate-test'}},nhDailyClose734({input}){
  quotes++;return {status:200,bytes:Buffer.from(JSON.stringify({Output_0:[{iem_cd:input.iem_cd,bsop_date:'2026-12-30',stck_clpr:120}]}))}},
  nhFinishRegular734(){finishes++;return {status:'ok'}},nhSyncDisplayMaster734(){assert.fail('source-only')}}
 const gas=vm.createContext({ScriptApp:{getScriptId:()=>cfg.projectId},PropertiesService:{getScriptProperties:()=>({
  getProperty:k=>props.get(k)??null,setProperty(k,v){assert.ok(locked);writes++;props.set(k,v)}})},NhShared734:lib,
  Utilities:{getUuid:(()=>{let n=0;return ()=>String(++n)})(),newBlob:b=>({getBytes:()=>Buffer.from(b),getDataAsString:()=>Buffer.from(b).toString()}),
   base64Encode:x.io.encode,base64Decode:x.io.decode,DigestAlgorithm:{SHA_256:1},computeDigest:(_,b)=>[...createHash('sha256').update(b).digest()]},
  LockService:{getScriptLock:()=>({tryLock:()=>{assert.ok(!locked);locked=true;return true},releaseLock:()=>locked=false})}});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-source-publication',
  ...['owner','control','raw-pack','display','storage','migration','backup','packed-runtime','dispatch','budget','source','checkpoint-calculator'].map(s=>'confirmed-c4-'+s+'734'),
  'confirmed-owner-kmb-collector','owner-nh-operating-wire734','confirmed-c42-public-nav734','confirmed-c42-release-connection734','confirmed-c42-rolling-control734'].map(load).join('\n'),gas);
 gas.Date=class extends Date{static now(){return x.env.t}};
 gas._makeC4GasStorageTransport734_=()=>new Proxy(x.f.io,{get(t,k){assert.ok(!locked||k==='hash');return t[k]}});
 const binding={enabled:true,reviewed:true,consumerSha:hash('private-consumer')};
 const b={isOwner:()=>true,readPolicy:()=>{assert.equal(locked,false);policyReads++;return p},verifyPolicy:v=>c(v)===c(p),
  readFence:()=>{assert.equal(locked,false);return f.io.readFence()},fastPolicySha:()=>p.policySha,fastFence:f.io.readFence,
  prepareNext:f.io.prepareNext,verifyPlanRecord:f.io.verifyPlanRecord,verifyGlobalIds:f.verifyGlobalIds,
  readHistoricalNavGroups:()=>null,measure:()=>true,verifyReadScope:v=>v,readArchive:()=>null,display:x.io.display,
  legacyCfg:{epoch:'synthetic-legacy'},sourceEnv:{hash,now:()=>x.env.t,get:k=>k==='NH_LIBRARY_OWNER_BINDING734'?JSON.stringify(binding):'synthetic-proof-12345678901234567890'},
  sourceContractPorts:{verifyNhContract:(scope,ss,auth)=>auth?.consumerSha===binding.consumerSha&&ss.every(s=>s.contractSha===hash('NH'))?{verified:true,contractSha:hash('NH')}:null,
   verifyKofiaContract:()=>false,verifiedKmbBasis:()=>null}};
 const factory=()=>gas._makeC42RollingGasCandidate734_(cfg,b),budget=()=>({hardEnd:x.env.t+100000,safeTailMs:10000,maxPhases:5});
 const get=k=>JSON.parse(props.get(prefix+k)??'null');
 assert.equal(factory().controlTick({triggerUid:p.roles.control}).status,'PLAN_ISSUED');
 assert.equal(factory().run({triggerUid:p.roles.dispatch},budget()).financial,'READ_BACK');
 eq([begins,quotes,finishes],[1,2,1]);assert.equal(get('grant').planDate,'2026-12-30');
 assert.equal(factory().request({token:'device',action:'LATEST'}).view.latest.value,2400);
 for(let i=0;i<8;i++){factory().run({triggerUid:p.roles.backup},budget());const z=get('control');if(c(z.head)===c(z.backed)&&c(get('raw')?.through)===c(get('index')?.tail))break;}
 assert.equal(c(get('control').head),c(get('control').backed));
 const result=factory().restore(get('control').head);assert.equal(result.display.latest.value,2400);
 eq([begins,quotes,finishes],[1,2,1]);
 const before=writes;for(let i=0;i<3;i++){x.env.t+=300000;assert.equal(factory().controlTick({triggerUid:p.roles.control}).status,'IDLE_NO_PLAN_IO')}
 assert.equal(writes,before);assert.ok(policyReads>0);
});
test('C42 changed authoritative input while a plan is pending: stale commit held, same-date plan replaces it, all exact RAW reused',()=>{
 const f=rollingFixture(true),x=f.x;assert.equal(f.tick().status,'PLAN_ISSUED');const before=f.grant();
 assert.equal(x.run(1).financial,'PENDING');assert.equal(f.counts.quote,2);
 const seed=clone(x.env.state.head),r=['2026-12-30','buy','','Synthetic 0','100000',1,100,'주식','',0,'','','','trade-new'];
 f.changeInput([r]);const held=x.run();assert.equal(held.financial,'PENDING');assert.ok(held.holds.includes('INPUT_CHANGED'));eq(x.env.state.head,seed);
 const replan=f.tick();assert.equal(replan.status,'PLAN_ISSUED');assert.equal(replan.inputReplanned,true);
 const next=f.grant();assert.equal(next.planDate,before.planDate);assert.notEqual(next.planSha,before.planSha);
 assert.equal(x.run().financial,'READ_BACK');assert.equal(f.counts.quote,2);
 const restored=x.owner().restore(x.env.state.head);assert.equal(restored.display.latest.value,2520);
 assert.ok(restored.manifest.inputProofRef&&restored.manifest.sourceRefs.some(r=>c(r)===c(restored.manifest.inputProofRef)));
 f.changeInput([r,{...r}]);assert.equal(f.tick().status,'REPLAY_REQUIRED');eq(f.grant(),next);
});
vm.runInContext(load('confirmed-c42-changed-input734'),ctx);
test('C42 changed-input bridge uses exact compact pointer on no-trade day, one legacy object only on real change; pending suffix retained',()=>{
 const f=legacyPortFixture(),capture=f.legacy.capture(),cfg={scope:'C4_ISOLATED734'},
  idx=ctx._makeC42ConnectionPlan734_(hash).index(capture),master=capture.bundle.inputs.referenceData.data;
 const base={ref:{kind:'monthCommit',sha:hash('native-seed'),id:'native-seed-id'},date:capture.basis.latest,ledgerRoot:idx.ledgerRoot,masterSha:hash(c(master))};
 const published=new Map(),port=ctx._makeC42LegacyInputStamp734_(f.port,f.cfg);
 const bridge=ctx._makeC42ChangedInputBridge734_({hash,...port,verifySeed:(x,b)=>x===capture&&b===base,
  verifyPrior:(proof,b)=>published.get(proof.receiptSha)===b.ref.sha,verifyMasterChange:()=>false},cfg);
 const seed=bridge.seed(capture,base);published.set(seed.receiptSha,base.ref.sha);
 const begin=f.reads(),writes=f.writes();
 const no=bridge.compile(base,seed,'2026-12-02');assert.equal(no.status,'READY');assert.equal(no.legacyInputObjectReads,0);assert.equal(f.reads()-begin,0);assert.equal(f.writes(),writes);
 const b=clone(capture.bundle);b.generation++;b.inputs.ledger.data.push(['2026-12-02','buy','','Domestic','005930',1,100,'주식','',0,'','','','new-1'],
  ['2026-12-03','buy','','Domestic','005930',1,100,'주식','',0,'','','','new-2']);
 b.inputs.ledger.asOf='2026-12-03';b.inputs.ledger.contentSha=hash(c(b.inputs.ledger.data));
 assert.equal(f.authority.publishInputs(b,capture.basis.source).outcome,'PERSISTED');
 const afterMutation=f.reads(),afterWrites=f.writes(),changed=bridge.compile(base,seed,'2026-12-02');
 assert.equal(changed.status,'READY');assert.equal(changed.legacyInputObjectReads,1);assert.equal(f.reads()-afterMutation,1);
 assert.equal(changed.delta.ledger.length,1);assert.equal(changed.proof.pendingLedger.length,1);assert.equal(f.writes(),afterWrites);
 const nextBase={...base,ref:{kind:'monthCommit',sha:hash('next-head'),id:'native-next-id'},date:'2026-12-02',ledgerRoot:changed.delta.ledgerRoot};
 published.set(changed.proof.receiptSha,nextBase.ref.sha);
 const samePointer=f.reads(),next=bridge.compile(nextBase,changed.proof,'2026-12-03');
 assert.equal(next.status,'READY');assert.equal(next.delta.ledger[0][13],'new-2');assert.equal(next.proof.pendingLedger.length,0);assert.equal(f.reads()-samePointer,0);
 console.log('C42_INPUT_CHANGE_METER',JSON.stringify({unchangedInputReads:no.legacyInputObjectReads,changedInputReads:changed.legacyInputObjectReads,nextDayInputReads:next.legacyInputObjectReads}));
 const modified=clone(b);modified.generation++;modified.inputs.ledger.data[0][5]++;
 modified.inputs.ledger.contentSha=hash(c(modified.inputs.ledger.data));
 f.authority.publishInputs(modified,ctx._confirmedInputManifest_(b,hash).source);
 assert.equal(bridge.compile(nextBase,changed.proof,'2026-12-03').status,'CORRECTION_REQUIRED');
 f.pending({unknown:true});assert.equal(port.readInputStamp(),null);assert.equal(port.fastInputStamp(),null);
});
test('C42 native issuer from existing manual input authority: zero full reads on unchanged days, one on edit, backed receipt and next year parity',()=>{
 const x=ownerFixture(2),cfg={...x.f.cfg,epoch:'candidate_123456789012',projectId:'synthetic-project',scope:'C4_ISOLATED734',releaseSha:hash('native-issuer')};
 x.f.cfg.epoch=cfg.epoch;const p=x.p,prior='2026-12-29';
 p.date=prior;for(const s of p.calendar)s.date=s.sourceDate=prior;for(const r of p.inputs.ledger)r[0]=prior;
 p.ledgerRoot=hash(c(p.inputs.ledger.map(r=>[r[13],{month:r[0].slice(0,7),digest:hash(c(r))}])));
 assert.equal(x.run().financial,'READ_BACK');const seedHead=clone(x.env.state.head),oldNative=x.owner().restore(seedHead);
 const data=Object.fromEntries(Object.entries(oldNative.components).map(([k,v])=>[k,clone(v.data)]));
 const legacy=legacyPortFixture(migrationBaseline(data,prior)),capture=legacy.legacy.capture(),input=ctx._makeC42LegacyInputStamp734_(legacy.port,legacy.cfg);
 const base={ref:seedHead,date:prior,ledgerRoot:p.ledgerRoot,masterSha:hash(c(data.referenceData))};
 const bridge=ctx._makeC42ChangedInputBridge734_({hash,...input,verifySeed:(a,b)=>a===capture&&b===base,verifyPrior:()=>false,verifyMasterChange:()=>false},cfg);
 const seed=bridge.seed(capture,base);
 const storage=()=>ctx._makeC4Storage734_(x.f.io,cfg),text=c({epoch:cfg.epoch,kind:'sourceReceipt',body:seed}),seedRef=storage().ensureLocal({kind:'sourceReceipt',sha:hash(text)},text).ref;
 const roles={dispatch:'d',backup:'b',control:'c'},body={scope:'C42_ROLLING_INACTIVE_POLICY',epoch:cfg.epoch,projectId:cfg.projectId,
  releaseSha:cfg.releaseSha,ownerApproved:true,approvedAt:x.env.t-86400000,from:x.env.t-86400000,until:Date.parse('2027-01-05T00:00:00+09:00'),
  seedHead,seedInputProofRef:seedRef,inputPolicySha:hash('manual-input-only'),firstPlanCheck:x.env.t,calendarPolicySha:hash('verified-calendar'),roles,
  leaseMs:1800000,renewBeforeMs:600000,pendingRecheckMs:900000,auditDue:Date.parse('2027-01-05T00:00:00+09:00'),auditIntervalMs:86400000,
  operations:{collect:true,finance:true,backup:true},cost:x.io.authority().cost,
  contracts:[{source:'NH',contractSha:hash('NH'),from:'2026-12-01',until:'2027-01-05',assets:p.calendar.map(s=>s.asset)}]};
 const policy={...body,policySha:hash(c(body))},getHead=()=>clone(x.env.state.head);
 let grant=null;const calendar=(b,old,q,n,context)=>{
  const date=b.date==='2026-12-29'?'2026-12-30':b.date==='2026-12-30'?'2026-12-31':'2027-01-04',closed=date==='2026-12-31';
  const specs=p.calendar.map(s=>({...s,date,sourceDate:closed?b.date:date,session:closed?'CLOSED':'OPEN',firstDue:Math.max(Date.parse(date+'T00:00:00+09:00'),n-1000),
   ...(closed?{carryHeadSha:b.ref.sha}:{})}));
  return {status:'READY',nextPlanCheck:Date.parse((closed?'2027-01-04':date==='2026-12-30'?'2026-12-31':'2027-01-05')+'T00:00:00+09:00'),
   obligation:{scope:'C42_NATIVE_NEXT_OBLIGATION',base:b.ref,priorDate:b.date,date,requireFx:false,calendar:specs,seal:closed,closedSeal:closed}};
 };
 const makeIssuer=()=>ctx._makeC42NativePlanIssuer734_({hash,readHead:getHead,readLocal:r=>storage().readLocal(r),ensureProof:(r,t)=>storage().ensureLocal(r,t),input,
  readCalendar:calendar,verifyObligation:(o,q,b)=>q.policySha===policy.policySha&&c(o.base)===c(b.ref)&&o.priorDate===b.date,
  readNavAnchors:()=>null,verifySeedProof:(r,h,q)=>c(r)===c(seed)&&c(h)===c(seedHead),verifyMasterChange:()=>false},cfg);
 let issuer=makeIssuer();
 const fence=()=>({scope:'C42_INACTIVE_FENCE',policySha:policy.policySha,releaseSha:cfg.releaseSha,pending:false,candidateIsolated:true,productionWriteOpen:false});
 const readGrant=()=>clone(grant);
 const io={hash,now:()=>x.env.t,isOwner:()=>true,readPolicy:()=>policy,verifyPolicy:v=>c(v)===c(policy),readFence:fence,readGrant,
  readState:()=>({grant:readGrant(),head:getHead(),pending:false,sourceClaim:null,backupClaim:null}),
  readInputStamp:input.readInputStamp,fastInputStamp:input.fastInputStamp,prepareNext:(...args)=>issuer.prepareNext(...args),
  verifyPlanRecord:(...args)=>issuer.verifyPlanRecord(...args),ensurePlanRecord:(r,t)=>storage().ensureLocal(r,t),readPlanRecord:r=>storage().readLocal(r),
  verifyCompletion:(head,g)=>{const m=JSON.parse(storage().readLocal(head)).body;return m.basisSha===g.planSha&&m.date===g.planDate&&c(m.previous)===c(g.planBase)},
  compareAndSetGrant:(s,g)=>{grant=clone(g);return true}};
 const control=ctx._makeC42RollingControl734_(io,cfg);
 const sourcePort=scope=>ctx._makeC42FreshSourcePort734_({hash,hashBytes:hash,now:io.now,...scope,
  nhBinding:()=>({contractSha:hash('NH'),auth:{reviewed:true,nhUnadjustedReviewed:true,proof:'test',consumerSha:hash('consumer')},
   library:{nhBeginRegular734:()=>({status:'ok',leaseId:'test'}),nhFinishRegular734:()=>({status:'ok'}),
    nhDailyClose734:({input})=>({status:200,bytes:Buffer.from(JSON.stringify({Output_0:[{iem_cd:input.iem_cd,bsop_date:grant.planDate,stck_clpr:120}]}))})}}),
  readKofia:()=>null,readKmb:()=>null});
 const host=ctx._makeC42RollingHost734_(cfg,{...io,verifyGlobalIds:(...args)=>issuer.verifyGlobalIds(...args),readHistoricalNavGroups:()=>null,
  measure:()=>true,verifyReadScope:r=>r,readArchive:()=>null,display:x.io.display,sourcePort},control);
 x.io.authority=()=>{assert.ok(host.verifyOwnerGrant(grant,{triggerUid:roles.dispatch}));return clone(grant)};
 Object.assign(x.io,{current:host.recheckFence,readPlan:host.readPlan,verifyGlobalIds:host.verifyGlobalIds,readHistoricalNavGroups:host.readHistoricalNavGroups,
  receive:host.receive,withSourceBatch:host.withSourceBatch,verifyPlanCurrent:host.verifyPlanCurrent});
 const start=legacy.reads();assert.equal(control.tick({triggerUid:roles.control}).status,'PLAN_ISSUED');assert.equal(legacy.reads()-start,0);
 issuer=makeIssuer();assert.equal(x.run().financial,'READ_BACK');assert.equal(legacy.reads()-start,0);
 const first=x.owner().restore(x.env.state.head);assert.ok(first.manifest.inputProofRef);assert.equal(first.display.latest.value,2400);
 const newBundle=clone(capture.bundle);newBundle.generation++;newBundle.inputs.ledger.data.push(['2026-12-31','buy','','Synthetic 0','100000',1,100,'주식','',0,'','','','manual-new']);
 newBundle.inputs.ledger.asOf='2026-12-31';newBundle.inputs.ledger.contentSha=hash(c(newBundle.inputs.ledger.data));
 legacy.authority.publishInputs(newBundle,capture.basis.source);
 const afterEdit=legacy.reads();x.env.t=Date.parse('2026-12-31T17:00:00+09:00');issuer=makeIssuer();
 assert.equal(control.tick({triggerUid:roles.control}).status,'PLAN_ISSUED');assert.equal(legacy.reads()-afterEdit,1);
 issuer=makeIssuer();assert.equal(x.run().financial,'READ_BACK');assert.equal(legacy.reads()-afterEdit,1);
 const seal=x.owner().restore(x.env.state.head);assert.equal(seal.manifest.published,false);assert.ok(seal.manifest.inputProofRef);
 x.env.t=Date.parse('2027-01-04T17:00:00+09:00');issuer=makeIssuer();const beforeNext=legacy.reads();
 assert.equal(control.tick({triggerUid:roles.control}).status,'PLAN_ISSUED');issuer=makeIssuer();assert.equal(x.run().financial,'READ_BACK');
 assert.equal(legacy.reads()-beforeNext,0);const latest=x.owner().restore(x.env.state.head);assert.equal(latest.display.latest.value,2520);
 assert.ok(latest.manifest.inputProofRef);
 const finalHead=clone(x.env.state.head),anchor=clone(x.env.state.backedReceipt);
 for(const [id,v] of x.f.files)if(v.spaces?.includes('appDataFolder')){x.f.files.delete(id);x.f.texts.delete(id)}
 x.env.state=null;const rebuilt=x.owner().restore(finalHead,anchor);
 assert.equal(rebuilt.display.latest.value,2520);eq(rebuilt.manifest.inputProofRef,latest.manifest.inputProofRef);
});
test('C42 official-calendar binder distinguishes KRX closure, independent NAV opening, FX unknown; rejects absent evidence',()=>{
 const date='2026-12-31',at=Date.parse(date+'T00:00:00+09:00'),p={calendarPolicySha:hash('calendar')};
 const base={ref:{kind:'monthCommit',sha:hash('previous'),id:'previous-id'}},b={base,m:{sourceDates:[['005930','2026-12-30','2026-12-30']]}};
 const evidence={scope:'C42_OFFICIAL_DAY_EVIDENCE',verified:true,date,calendarPolicySha:p.calendarPolicySha,lanes:[
  {source:'NH',asset:'REGISTERED_KRX',status:'CLOSED',calendarSha:hash('KRX'),contractSha:hash('NH')},
  {source:'KOFIA',asset:'F00001',status:'OPEN',calendarSha:hash('NAV'),contractSha:hash('FUND'),firstDue:at+3600000,earliestObservation:at,retryMs:60000,pollCostMs:1000,closed:[],sameDay:true},
  {source:'KMB',asset:'USD',status:'UNKNOWN',calendarSha:hash('FX'),contractSha:hash('KMB'),method:'MAR',validFrom:'2026-01-01',validUntil:'2027-01-01'}]};
 const binder=ctx._makeC42CalendarBinder734_({hash,readDayEvidence:()=>evidence,verifyDayEvidence:d=>d===evidence});
 const o={date,base:base.ref,seal:true,requireFx:true};
 const final=binder.resolve(o,[{asset:'005930',source:'NH'},{asset:'F00001',source:'KOFIA'},{asset:'USD',source:'KMB'}],p,b);
 eq(final.calendar.map(s=>s.session),['CLOSED','OPEN','UNKNOWN']);assert.equal(final.calendar[0].sourceDate,'2026-12-30');assert.equal(final.closedSeal,false);
 assert.equal(final.calendar[1].firstDue,at+3600000);
 assert.equal(binder.resolve(o,[{asset:'F00002',source:'KOFIA'}],p,b),null);
 assert.equal(binder.resolve(o,[{asset:'000660',source:'NH'}],p,b),null); // no prior verified carry
});
test('C42 new registered holding after input change: source coverage derived from approved delta before grant, stale list held without proof write',()=>{
 const x=ownerFixture(2),cfg={...x.f.cfg,epoch:'candidate_123456789012',scope:'C4_ISOLATED734',releaseSha:hash('coverage')};x.f.cfg.epoch=cfg.epoch;
 const p=x.p,date='2026-12-30',prior='2026-12-29';
 p.date=prior;for(const s of p.calendar)s.date=s.sourceDate=prior;for(const r of p.inputs.ledger)r[0]=prior;
 p.inputs.referenceData.codeRows.push(['100002','New registered domestic','주식','','KRW','KRX']);
 p.ledgerRoot=hash(c(p.inputs.ledger.map(r=>[r[13],{month:r[0].slice(0,7),digest:hash(c(r))}])));
 assert.equal(x.run().financial,'READ_BACK');
 const head=clone(x.env.state.head),native=x.owner().restore(head);
 const data=Object.fromEntries(Object.entries(native.components).map(([k,v])=>[k,clone(v.data)]));
 const old=legacyPortFixture(migrationBaseline(data,prior)),cap=old.legacy.capture(),input=ctx._makeC42LegacyInputStamp734_(old.port,old.cfg);
 const base={ref:head,date:prior,ledgerRoot:p.ledgerRoot,masterSha:hash(c(data.referenceData))};
 const bridge=ctx._makeC42ChangedInputBridge734_({hash,...input,verifySeed:()=>true,verifyPrior:()=>false,verifyMasterChange:()=>false},cfg);
 const seed=bridge.seed(cap,base),storage=()=>ctx._makeC4Storage734_(x.f.io,cfg);
 const t=c({epoch:cfg.epoch,kind:'sourceReceipt',body:seed}),seedRef=storage().ensureLocal({kind:'sourceReceipt',sha:hash(t)},t).ref;
 const bundle=clone(cap.bundle);bundle.generation++;bundle.inputs.ledger.data.push([date,'buy','','New registered domestic','100002',1,100,'주식','',0,'','','','new-asset']);
 bundle.inputs.ledger.asOf=date;bundle.inputs.ledger.contentSha=hash(c(bundle.inputs.ledger.data));old.authority.publishInputs(bundle,cap.basis.source);
 const policy={seedHead:head,seedInputProofRef:seedRef,releaseSha:cfg.releaseSha,policySha:hash('policy'),calendarPolicySha:hash('calendar'),pendingRecheckMs:900000};
 const obligation={scope:'C42_NATIVE_NEXT_OBLIGATION',base:head,priorDate:prior,date,requireFx:false,
  calendar:p.calendar.map(s=>({...s,date,sourceDate:date})),seal:false};
 let proofWrites=0;
 const io={hash,readHead:()=>head,readLocal:r=>storage().readLocal(r),ensureProof:(r,t)=>{proofWrites++;return storage().ensureLocal(r,t)},input,
  readCalendar:()=>({status:'READY',obligation,nextPlanCheck:x.env.t+86400000}),verifyObligation:()=>true,readNavAnchors:()=>null,
  verifySeedProof:()=>true,verifyMasterChange:()=>false};
 const context={inputStamp:input.readInputStamp(),inputChanged:true,priorPending:false};
 const held=ctx._makeC42NativePlanIssuer734_(io,cfg).prepareNext(head,null,policy,x.env.t,context);
 assert.equal(held.status,'WAIT');assert.equal(held.reason,'CALENDAR_COVERAGE_HELD');assert.equal(proofWrites,0);
 const evidence={scope:'C42_OFFICIAL_DAY_EVIDENCE',verified:true,date,calendarPolicySha:policy.calendarPolicySha,
  lanes:[{source:'NH',asset:'REGISTERED_KRX',status:'OPEN',calendarSha:hash('KRX-day'),contractSha:hash('NH'),firstDue:x.env.t-1000,
   earliestObservation:x.env.t-1000,retryMs:1000,pollCostMs:500}]};
 const binder=ctx._makeC42CalendarBinder734_({hash,readDayEvidence:()=>evidence,verifyDayEvidence:()=>true});
 const issuer=ctx._makeC42NativePlanIssuer734_({...io,resolveCalendar:binder.resolve},cfg);
 const out=issuer.prepareNext(head,null,policy,x.env.t,context);
 assert.equal(out.status,'READY');eq(out.record.plan.calendar.map(s=>s.asset),['100000','100001','100002']);assert.equal(proofWrites,1);
 assert.equal(issuer.verifyPlanRecord(out.record,policy),true);
});
test('C42 same-date replan reuses only receipts within new explicit earliest observation bound',()=>{
 const x=ownerFixture(2),stamp=x.env.t;assert.equal(x.run(1).financial,'PENDING');assert.equal(x.calls.length,2);
 x.p.revision='changed-review';x.env.revision++;x.env.t+=2000;
 x.p.calendar[0].firstDue=stamp+1000;x.p.calendar[0].earliestObservation=stamp+1000;
 assert.equal(x.run().financial,'READ_BACK');assert.equal(x.calls.length,3);assert.equal(x.calls.at(-1),x.p.calendar[0].asset);
});
test('C42 reviewed prior-date direct public NAV adapter: both exact class APIs, raw bytes and anchor mismatch, no same-day/denied fetch',()=>{
 const date='2026-12-29',observed=Date.parse('2026-12-30T09:00:00+09:00'),dates=['2026-12-23','2026-12-24','2026-12-28',date];
 for(const kb of [false,true]){
  const asset=kb?'F00002':'F00001',channel=kb?'FUNETF_KB':'HANWHA_PRIMARY',provider=kb?'KB_VALUE_ST':'HANWHA_2045_CRPE';
  const s={asset,source:'KOFIA',sourceDate:date,date,navChannel:channel,contractSha:hash(channel),calendarSha:hash('calendar')};
  let now=observed,allow=true,status=200,calls=0;
  const payload=kb?dates.map(d=>({gijunYmd:d.replace(/-/g,''),gijunGa:d===date?1020:1000})):
   {list:dates.map(d=>({wkdate:d,price:d===date?'1,020.00':'1,000.00'}))};
  const adapter=ctx._makeC42ReviewedPublicNav734_({hash,hashBytes:hash,now:()=>now,encode:t=>Buffer.from(t),decode:b=>b.toString(),
   verifyContract:(s,scope,req)=>allow&&req.classId===(kb?'KR5223AQ0185':'008942'),fetch:(url,o)=>{calls++;assert.equal(o.followRedirects,false);
    assert.ok(url.startsWith(kb?'https://www.funetf.co.kr/':'https://www.hanwhafund.co.kr/'));return {status,bytes:Buffer.from(JSON.stringify(payload))}}});
  const anchors=dates.slice(0,3).map(d=>[d,asset,'Fund',1000,d,1000,1000,'',provider]);
  const result=adapter.read(s,{});assert.equal(result.status,200);assert.equal(result.rawFormat,'C42_NAV_PUBLIC_SERIES');assert.equal(calls,1);
  const parsed=ctx._decodeC42PublicNav734_(result.bytes.toString(),s,anchors,observed,hash);assert.equal(parsed.nav,1020);assert.equal(parsed.provider,provider);
  const bad=clone(anchors);bad[1][3]=999;assert.throws(()=>ctx._decodeC42PublicNav734_(result.bytes.toString(),s,bad,observed,hash),/ANCHOR/);
  now=Date.parse(date+'T14:00:00+09:00');const sameDay=adapter.read(s,{});assert.equal(sameDay.status,503);assert.equal(calls,1);assert.ok(sameDay.retryAfter>now);
  now=observed;allow=false;assert.equal(adapter.read(s,{}).status,403);assert.equal(calls,1);
  allow=true;status=403;assert.equal(adapter.read(s,{}).status,403);assert.equal(calls,2);
 }
});
test('C42 direct approved prior-date NAV flows through shared source phase, exact raw backup/restore; no manual inbox or second writer',()=>{
 const x=ownerFixture(1),p=x.p,date='2026-12-29',stamp=x.env.t;
 p.date=date;p.inputs.ledger[0][0]=date;p.calendar[0].date=p.calendar[0].sourceDate=date;
 p.calendar[0].firstDue=Date.parse('2026-12-29T16:00:00+09:00');
 const rows=['2026-12-23','2026-12-24','2026-12-28',date];let calls=0;
 for(const [asset,provider,channel] of [['F00001','HANWHA_2045_CRPE','HANWHA_PRIMARY'],['F00002','KB_VALUE_ST','FUNETF_KB']]){
  p.inputs.ledger.push([date,'buy','','Fund '+asset,asset,1,1000,'펀드','',0,'','','','trade-'+asset]);
  p.inputs.fundUnits.push([asset,'Fund '+asset,provider,date,1000,'']);
  p.inputs.referenceData.codeRows.push([asset,'Fund '+asset,'펀드','','KRW','KRX']);
  p.calendar.push({...x.spec(asset,'KOFIA'),date,sourceDate:date,navChannel:channel,contractSha:hash(channel),
   firstDue:Date.parse('2026-12-30T08:00:00+09:00'),earliestObservation:Date.parse('2026-12-29T00:00:00+09:00'),closed:[],sameDay:false});
  (p.anchors??=[]).push(...rows.slice(0,3).map(d=>[d,asset,'Fund '+asset,1000,d,1000,1000,'',provider]));
 }
 const reader=ctx._makeC42ReviewedPublicNav734_({hash,hashBytes:hash,now:()=>x.env.t,encode:t=>Buffer.from(t),decode:b=>b.toString(),
  verifyContract:()=>true,fetch:url=>{calls++;const payload=url.includes('hanwhafund')?{list:rows.map(d=>({wkdate:d,price:'1000'}))}:rows.map(d=>({gijunYmd:d.replace(/-/g,''),gijunGa:1000}));return {status:200,bytes:Buffer.from(JSON.stringify(payload))}}});
 const grant={grantSha:hash('source-grant'),planSha:hash('plan'),releaseSha:hash('release'),until:stamp+120000};
 const fresh=ctx._makeC42FreshSourcePort734_({hash,hashBytes:hash,now:()=>x.env.t,
  verifyScope:(g,requested)=>({...g,scope:'C42_EXACT_SOURCE_ONLY',verified:true,requested}),stillCurrent:()=>true,nhBinding:()=>null,
  readKofia:()=>assert.fail('no manual inbox'),readKmb:()=>null,readReviewedNav:reader.read});
 x.io.withSourceBatch=(ss,limit,consume)=>ss[0].source==='KOFIA'?fresh.batch(ss,limit,consume,grant):consume(ss,x.io.receive);
 assert.equal(x.run().financial,'READ_BACK');assert.equal(calls,2);assert.equal(x.calls.length,1);
 const restored=x.owner().restore(x.env.state.head);assert.equal(restored.display.latest.value,3200);
 const raw=restored.manifest.sourceRefs.filter(r=>r.kind==='rawReceiptSet').flatMap(r=>JSON.parse(x.f.texts.get(r.id)).body.receipts);
 assert.equal(raw.filter(r=>r.rawFormat==='C42_NAV_PUBLIC_SERIES').length,2);
 assert.ok(raw.filter(r=>r.rawFormat==='C42_NAV_PUBLIC_SERIES').every(r=>r.publishedAt===null&&r.navChannel&&r.observationSha));
});

test('C43 shared route health: denial terminal across dates, bounded retry and independent contract scope',()=>{
 let time=1000;const epoch='synthetic-c43',a={source:'NH',asset:'100001',date:'2026-12-30',contractSha:hash('NH'),retryMs:1000},b={...a,asset:'100002',date:'2027-01-04'};
 const other={...a,source:'KMB',contractSha:hash('KMB')};
 const h=ctx._makeC4TransportHealth734_(hash,epoch,()=>time);
 assert.equal(h.note(a,{transportState:'DENIED'}),true);assert.equal(h.denied(b),true);assert.equal(h.until(b),Number.MAX_SAFE_INTEGER);
 assert.equal(h.denied(other),false);assert.equal(h.note(other,{transportState:'BACKOFF',retryAfter:5000}),true);
 const after=ctx._makeC4TransportHealth734_(hash,epoch,()=>time,clone(h.snapshot()));assert.equal(after.denied(b),true);assert.equal(after.until(other),5000);
 time=5001;const restored=ctx._makeC4TransportHealth734_(hash,epoch,()=>time,clone(after.snapshot()));
 assert.equal(restored.denied(b),true);assert.equal(restored.until(other),0);assert.equal(restored.snapshot().length,1);
 // No contract reauthorization is manufactured here; a changed identity must
 // be supplied by the independently approved plan compiler.
 assert.equal(restored.denied({...a,contractSha:hash('independent-reviewed-contract')}),false);
 assert.throws(()=>ctx._makeC4TransportHealth734_(hash,epoch,()=>time,[...restored.snapshot(),...restored.snapshot()]),/ROW/);
});
test('C43 generic outcomes distinguish budget, actual refusal, rate limit and missing data',()=>{
 const f=ctx._c4SourceTransportOutcome734_;
 assert.equal(f({status:403}).transportState,'DENIED');assert.equal(f({status:429,retryAfter:3000}).transportState,'BACKOFF');
 assert.equal(f({status:503,reason:'TRANSPORT_UNAVAILABLE'}).transportState,'BACKOFF');
 assert.equal(f({status:503,reason:'SCOPE_OR_BUDGET'}).status,'DEFERRED');assert.equal(f({status:503,reason:'ROUTE_CONTRACT_HELD'}).transportState,'BLOCKED');
 assert.equal(f({status:503,reason:'EXACT_DISCLOSURE_NOT_OBSERVED'}).transportState,undefined);
 assert.equal(f({status:204}).status,'UNPUBLISHED');assert.equal(f({status:200}),null);
});
test('C43 owner: 35 same-contract holdings, one refused request, no repeated calls or financial commit',()=>{
 const x=ownerFixture(35);x.env.status=403;
 let r=x.run();assert.equal(r.financial,'PENDING');assert.equal(r.obligation,'DENIED');assert.equal(x.calls.length,1);
 assert.equal(x.env.slot.transportHolds.length,1);assert.equal(x.env.count,0);
 for(let i=0;i<4;i++){x.env.t+=900000;x.run();}
 assert.equal(x.calls.length,1);
 x.p.revision='same-economic-new-plan';x.env.revision++;x.run();assert.equal(x.calls.length,1);
 assert.equal(x.env.count,0);
 console.log('C43_TRANSPORT_METER',JSON.stringify({holdings:35,actualDeniedRequests:x.calls.length,normalization:'HELD',financialWrites:x.env.count}));
});
test('C43 owner: one 429 backs off a shared route, then processes all approved holdings',()=>{
 const x=ownerFixture(4);x.env.status=429;let r=x.run();assert.equal(r.financial,'PENDING');assert.equal(x.calls.length,1);
 x.run();assert.equal(x.calls.length,1);x.env.t+=1200;x.env.status=200;r=x.run();
 assert.equal(r.financial,'READ_BACK');assert.equal(x.calls.length,5);assert.equal(x.env.count,1);
 assert.equal(x.env.slot.transportHolds,undefined);
});
test('C43 budget deferral does not manufacture a receipt or consume retry',()=>{
 const x=ownerFixture();let attempts=0;const receive=x.io.receive;
 x.io.receive=s=>{attempts++;return {status:503,reason:'SCOPE_OR_BUDGET'}};
 let r=x.run();assert.equal(r.financial,'PENDING');assert.equal(r.states.length,0);assert.equal(x.env.count,0);assert.equal(attempts,1);
 x.io.receive=receive;r=x.run();assert.equal(r.financial,'READ_BACK');assert.equal(x.env.count,1);
});
test('C43 blocked transport is filtered before source batch limit, independent due route remains eligible',()=>{
 const x=sourceFixture(),block=x.specs[1];const health=ctx._makeC4TransportHealth734_(hash,'other',()=>1000);
 health.note(block,{transportState:'DENIED'});
 const a=ctx._makeC4Source734_({hash,now:()=>1000,verifyRequired:p=>p,verifyScope:g=>g,read:()=>null,compareAndSet:()=>true,
  verifyReceipt:(s,r)=>r,verifyRecovery:()=>false,readWorkKey:()=>null,materializePeriod:()=>null,routeUntil:health.until},{epoch:'other'});
 const key=s=>hash(c(['other',s.asset,s.source,s.date,s.contractSha,s.calendarSha]));
 const specs=Array.from({length:35},(_,i)=>({...block,asset:'F'+String(i+10000)})).concat(x.specs[2]);
 const result=a.due({...x.plan,specs},{...x.scope,keys:specs.map(key)},1);
 assert.equal(result.length,1);assert.equal(result[0].spec.asset,x.specs[2].asset);
});
test('C43 physical GAS NAV transport without actual reviewed feasibility stays closed before network access',()=>{
 const date='2026-12-29',now=Date.parse('2026-12-30T09:00:00+09:00');
 const s={asset:'F00001',source:'KOFIA',date,sourceDate:date,navChannel:'HANWHA_PRIMARY',contractSha:hash('contract'),calendarSha:hash('calendar'),
  key:hash('key'),firstDue:now-1000,pollCostMs:100,retryMs:1000};
 const grant={grantSha:hash('grant'),releaseSha:hash('release'),planSha:hash('plan'),until:now+10000};
 const port=ctx._makeC42GasFreshSourcePort734_({}, {hash,now:()=>now},{verifyScope:(g,requested)=>({...g,verified:true,requested,scope:'C42_EXACT_SOURCE_ONLY'}),
  stillCurrent:()=>true,verifyReviewedNavContract:()=>true});
 let result;port.batch([s],now+5000,(specs,receive)=>{result=receive(specs[0])},grant);
 assert.equal(result.status,503);assert.equal(result.reason,'ROUTE_CONTRACT_HELD'); // no live access
});

test('C43 independently authorized pinned receipt can satisfy a denied direct obligation without reopening transport',()=>{
 const x=ownerFixture(),d=x.p.date,f=x.p.inputs,isin='KR5223AQ0185',baseReceive=x.io.receive;
 f.ledger.push([d,'buy','','Fund','F00002',1,1000,'펀드','',0,'','','','fund-buy']);
 f.fundUnits.push(['F00002','Fund','KB_VALUE_ST',d,1000,'']);
 f.referenceData.codeRows.push(['F00002','Fund','펀드','','KRW','KRX']);
 x.p.calendar.push({...x.spec('F00002','KOFIA'),closed:[],sameDay:true,firstDue:x.env.t-9*3600000});
 x.p.anchors=['2026-12-24','2026-12-28','2026-12-29'].map(t=>[t,'F00002','Fund',1000,t,1000,1000,'','KB_VALUE_ST']);
 let direct=0,mail=0;
 x.io.receive=s=>s.source==='KOFIA'?(direct++,{status:403}):baseReceive(s);
 let out=x.run();assert.equal(out.financial,'PENDING');assert.equal(direct,1);assert.equal(x.env.count,0);
 const s=x.p.calendar[1],stamp=x.env.t,id='synthetic-inbox-123456';
 const raw=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',
  sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',
  isin,shortCode:'AQ018',fundName:'KB 밸류 포커스 소득공제 증권 전환형 자투자신탁(주식) S-T',targetDate:d,observedAt:new Date(stamp).toISOString(),
  visibleRows:[...x.p.anchors.map(r=>r[0]),d].map(t=>t.replaceAll('-','/')+' 1000 '+'0 '.repeat(8)+isin)});
 const box=Buffer.from(JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[{date:d,text:raw,sha:hash(raw)}]}));
 s.inbox={id,receiptSha:hash(raw),publishedAt:stamp-100};x.env.revision++;
 x.io.mailbox={metadata:()=>({id,name:'Portfolio734-KOFIA-AQ018-Inbox-v1.json',mimeType:'application/json',ownedByMe:true,shared:false,trashed:false,
  spaces:['drive'],version:'1',size:String(box.length),sha256Checksum:hash(box)}),media:()=>{mail++;return box},hashBytes:hash,decodeRaw:b=>b.toString(),encodeText:t=>Buffer.from(t)};
 out=x.run();assert.equal(out.financial,'READ_BACK');assert.equal(mail,1);assert.equal(direct,1);assert.equal(x.env.count,1);
 assert.equal(x.env.slot.transportHolds.length,1); // direct denial retained, not reset
});

// C44 isolated transaction and recovery tests, no live I/O.
vm.runInContext(load('confirmed-c44-common-state734'),ctx);
function c44Fixture(idLen=44){
 const epoch='candidate_C44_test_123456',cfg={scope:'C44_ISOLATED734',epoch};let now=Date.parse('2027-01-04T09:00:00+09:00'),root=null,lostOp=null,lostCapture=false,unknownCapture=false,failStatus=200,hook=null,queryDelay=0;
 const pages=new Map(),captures=new Map(),physical=new Map(),counts={reads:0,query:0,rawWrites:0,commits:0};
 const ref=(kind,sha,due=Number.MAX_SAFE_INTEGER)=>({kind,sha,due,id:sha.slice(0,8)+'x'.repeat(idLen-8)});
 const grant={approved:true,ops:['GATE','PLAN','SOURCE_SCAN','SOURCE','FINANCE','BACKUP','INITIALIZE']},scope=(g,r)=>g?.approved===true&&g.ops.includes(r.operation);
 const io={hash,bytes:s=>Buffer.byteLength(s),now:()=>now,readRoot:()=>clone(root),
  casRoot(old,next,g,op){if(!scope(g,op)||c(old)!==c(root))return false;root=clone(next);counts.commits++;if(lostOp===op.operation){lostOp=null;throw Error('ACK_LOST')}return true},
  verifyScope:scope,verifySeed:(s,g)=>g.approved===true&&s.policySha===hash('policy'),
  ensurePage(r,t,g,op){assert.ok(scope(g,op));const actual=ref(r.kind,r.sha,r.due);if(!pages.has(r.sha))pages.set(r.sha,t);if(hook){const fn=hook;hook=null;fn(r.kind)}return {verified:true,text:pages.get(r.sha),ref:actual}},
  readPage:r=>{counts.reads++;return pages.get(r.sha)??null},
  verifyPlan:(p,prior)=>p.planSha===hash(c([p.date,p.revision,p.inputStamp,p.specs]))&&(!prior||p.supersedes===prior.planSha||p.planSha===prior.planSha),
  verifyReuse:(s,r)=>!!r,verifyQuery:(s,g)=>g.approved===true&&s.route!=='unverified',
  query(s,a){counts.query++;now+=queryDelay;if(failStatus!==200)return {status:failStatus,retryAfter:now+2000};return {status:200,data:'identical official mock',observedAt:now}},
  readCapture(a){return captures.has(a.id)?{status:'FOUND',...clone(captures.get(a.id))}:{status:unknownCapture?'UNKNOWN':'ABSENT'}},
  saveCapture(a,s,r){const sha=hash(c([s.sourceDate.slice(0,7),r.data]));if(!physical.has(sha)){physical.set(sha,r.data);counts.rawWrites++}
   const v={key:hash(c([epoch,s.asset,s.source,s.sourceDate,s.contractSha,s.calendarSha])),sourceDate:s.sourceDate,attemptId:a.id,rawSha:sha,rawRef:ref('rawBlob',sha),receipt:ref('receipt',hash(a.id+sha)),observedAt:r.observedAt};
   captures.set(a.id,v);if(lostCapture)throw Error('ACK_LOST');return v},
  verifyCapture:(r,a,s)=>r.attemptId===a.id&&r.sourceDate===s.sourceDate&&physical.has(r.rawSha)?{...r,verified:true}:null,
  verifyAbsent:(a,s,r)=>r?.status==='ABSENT',
  verifyFinance:(p,x,g,z)=>p.approved===true&&p.planSha===x.planSha&&p.date===x.date&&p.inputStamp===x.inputStamp&&p.workId===hash(p.date+x.planSha),
  verifyBackup:(p)=>p.restoreVerified===true};
 const api=ctx._makeC44State734_(io,cfg),head=ref('monthCommit',hash('seed')),seed={policySha:hash('policy'),policyUntil:now+30*86400000,financeHead:head,financeReceipt:hash('seed-receipt'),backupHead:head,backupReceipt:hash('backup'),displayRef:ref('displayView',hash('seed-view'))};
 api.initialize(grant,seed);
 const spec=(date,asset='F00001',route='official',source='KOFIA')=>({date,sourceDate:date,asset,source,route,contractSha:hash(source),calendarSha:hash(date+source),firstDue:now-1000,earliest:now-1000,retryMs:1000,session:'OPEN'});
 const plan=(date,specs,revision=1,supersedes=null)=>{const inputStamp=hash('ledger'+revision);return {date,specs,revision,inputStamp,supersedes,financeDue:0,planSha:hash(c([date,revision,inputStamp,specs]))}};
 const body=(r)=>JSON.parse(pages.get(r.sha)).body;
 const finish=(p,previous=head)=>({date:p.date,planSha:p.planSha,inputStamp:p.inputStamp,approved:true,previous,workId:hash(p.date+p.planSha),head:ref('monthCommit',hash(p.planSha+'committed')),display:ref('displayView',hash(p.planSha+'display'))});
 return {api,io,grant,counts,head,ref,spec,plan,finish,body,advance:n=>now+=n,now:()=>now,status:n=>failStatus=n,lost:v=>lostOp=v,lostRaw:v=>lostCapture=v,unknown:v=>unknownCapture=v,delay:v=>queryDelay=v,hook:v=>hook=v,root:()=>root};
}
test('C44 compact root: one read gate, zero object read or provider call when idle, maximum ref IDs',()=>{
 const f=c44Fixture(180),before=clone(f.counts);assert.ok(Buffer.byteLength(c(f.root()))<=3000);
 assert.equal(f.api.gate(f.grant).status,'IDLE');eq(f.counts,before);
 console.log('C44_COMPACT_ROOT_METER',JSON.stringify({bytes:Buffer.byteLength(c(f.root())),idlePayloadReads:0,idleProviderCalls:0}));
});
test('C44 source date not execution date, one durable raw after ACK loss, duplicate no query',()=>{
 const f=c44Fixture(),d='2026-12-30',s=f.spec(d),p=f.plan(d,[s]);assert.equal(f.api.register(f.grant,p).status,'COMMITTED');
 f.lostRaw(true);const k=f.api.key(s);assert.equal(f.api.runSource(f.grant,d,k,f.now()+60000).status,'COMMITTED');
 assert.equal(f.api.runSource(f.grant,d,k,f.now()+60000).status,'NO_CHANGE');
 assert.equal(f.counts.query,1);assert.equal(f.counts.rawWrites,1);
 const raw=f.body(f.root().refs.raw);assert.equal(raw.months[0].month,'2026-12');
 assert.equal(f.api.commitFinance(f.grant,f.finish(p)).status,'COMMITTED');assert.equal(f.api.gate(f.grant).status,'IDLE');
});
test('C44 130 same-day replans: one active obligation with immutable prior history',()=>{
 const f=c44Fixture(),d='2026-12-30',s=f.spec(d);let old=null;
 for(let i=1;i<=130;i++){const p=f.plan(d,[s],i,old?.planSha??null);assert.equal(f.api.register(f.grant,p).status,'COMMITTED');old=p}
 const w=f.body(f.root().refs.work);assert.equal(w.active.length,1);let r=w.active[0].ref,n=0;
 while(r){n++;r=f.body(r).previous;}assert.equal(n,130);assert.equal(f.counts.query,0);
});
test('C44 denied route compact summary across dates, unrelated due work not starved',()=>{
 const f=c44Fixture(),d1='2026-12-30',d2='2027-01-04',a=f.spec(d1),b=f.spec(d2),fx=f.spec(d2,'USD','other','KMB');
 f.api.register(f.grant,f.plan(d1,[a]));f.api.register(f.grant,f.plan(d2,[b,fx]));
 f.status(403);assert.equal(f.api.runSource(f.grant,d1,f.api.key(a),f.now()+60000).status,'COMMITTED');
 assert.equal(f.counts.query,1);eq(f.api.due(f.grant).map(x=>x.key),[f.api.key(fx)]);
 assert.equal(f.api.runSource(f.grant,d2,f.api.key(b),f.now()+60000).status,'WAIT');
 f.status(200);assert.equal(f.api.runSource(f.grant,d2,f.api.key(fx),f.now()+60000).status,'COMMITTED');
 assert.equal(f.api.gate(f.grant).status,'IDLE');assert.equal(f.counts.query,2);
});
test('C44 lost attempt claim ACK: no duplicate query, confirmed absence then fresh authorized retry',()=>{
 const f=c44Fixture(),d='2026-12-30',s=f.spec(d),k=f.api.key(s);f.api.register(f.grant,f.plan(d,[s]));f.lost('SOURCE');
 assert.equal(f.api.runSource(f.grant,d,k,f.now()+20000).status,'CAPTURE_WAIT');assert.equal(f.counts.query,0);
 f.advance(20001);f.unknown(true);assert.equal(f.api.runSource(f.grant,d,k,f.now()+60000).status,'CAPTURE_WAIT');assert.equal(f.counts.query,0);
 f.unknown(false);assert.equal(f.api.runSource(f.grant,d,k,f.now()+60000).status,'COMMITTED');assert.equal(f.counts.query,0);
 f.advance(1001);assert.equal(f.api.runSource(f.grant,d,k,f.now()+60000).status,'COMMITTED');assert.equal(f.counts.query,1);
});
test('C44 chronological finance, source independent next date, lost finance ACK no duplicate',()=>{
 const f=c44Fixture(),d1='2026-12-30',d2='2027-01-04',a=f.spec(d1),b=f.spec(d2),p=f.plan(d1,[a]),q=f.plan(d2,[b]);
 f.api.register(f.grant,p);f.api.register(f.grant,q);
 f.api.runSource(f.grant,d2,f.api.key(b),f.now()+60000);assert.equal(f.api.commitFinance(f.grant,f.finish(q)).status,'WAIT');
 f.api.runSource(f.grant,d1,f.api.key(a),f.now()+60000);
 const first=f.finish(p);f.lost('FINANCE');assert.equal(f.api.commitFinance(f.grant,first).status,'READ_BACK');
 const second=f.finish(q,first.head);assert.equal(f.api.commitFinance(f.grant,second).status,'COMMITTED');
 const w=f.body(f.root().refs.work);assert.equal(w.active.length,0);assert.equal(w.months.length,2);assert.equal(f.counts.query,2);
 assert.equal(f.api.commitFinance(f.grant,second).status,'READ_BACK_EXISTING');
});
test('C44 same raw content one physical blob, two exact receipts and partitioned buckets',()=>{
 const f=c44Fixture(),d='2026-12-30',a=f.spec(d,'F00001'),b=f.spec(d,'F00002');
 f.api.register(f.grant,f.plan(d,[a,b]));for(const s of [a,b])assert.equal(f.api.runSource(f.grant,d,f.api.key(s),f.now()+60000).status,'COMMITTED');
 assert.equal(f.counts.query,2);assert.equal(f.counts.rawWrites,1);
 const raw=f.body(f.root().refs.raw),month=f.body(raw.months[0].ref);
 assert.equal(Object.values(month.rawBuckets).flatMap(r=>f.body(r).refs).length,1);
 assert.equal(Object.values(month.receiptBuckets).flatMap(r=>f.body(r).refs).length,2);
});
test('C44 independent backup CAS can rebase finance without recalculation; source-only scope cannot publish',()=>{
 const f=c44Fixture(),d='2026-12-30',p=f.plan(d,[]);f.api.register(f.grant,p);
 const staged=f.finish(p),b={target:f.head,receipt:hash('new-restore'),restoreVerified:true,nextDue:Number.MAX_SAFE_INTEGER};
 assert.equal(f.api.commitFinance({approved:true,ops:['SOURCE']},staged).status,'AUTHORITY_HELD');
 f.hook(()=>assert.equal(f.api.commitBackup(f.grant,b).status,'COMMITTED'));
 assert.equal(f.api.commitFinance(f.grant,staged).status,'COMMITTED');
 assert.equal(f.api.commitBackup(f.grant,b).status,'NO_CHANGE');
 assert.equal(f.body(f.root().refs.backup).receipt,b.receipt);
});
test('C44 unreviewed contract, expired approval and budget do not open provider access',()=>{
 const f=c44Fixture(),d='2026-12-30',a=f.spec(d,'F00001','unverified'),p=f.plan(d,[a]);f.api.register(f.grant,p);
 assert.equal(f.api.runSource(f.grant,d,f.api.key(a),f.now()+60000).status,'CONTRACT_HELD');
 assert.equal(f.api.runSource({approved:false,ops:[]},d,f.api.key(a),f.now()+60000).status,'AUTHORITY_HELD');assert.equal(f.counts.query,0);
});

test('C44 unreviewed route has one common hold and no repeated plan payload reads when idle',()=>{
 const f=c44Fixture(),d1='2026-12-30',d2='2027-01-04',a=f.spec(d1,'F00001','unverified'),b=f.spec(d2,'F00002','unverified');
 f.api.register(f.grant,f.plan(d1,[a]));f.api.register(f.grant,f.plan(d2,[b]));
 assert.equal(f.api.runSource(f.grant,d1,f.api.key(a),f.now()+60000).status,'CONTRACT_HELD');
 const before=clone(f.counts);assert.equal(f.api.gate(f.grant).status,'IDLE');eq(f.api.due(f.grant),[]);eq(f.counts,before);
});
test('C44 slow response after approved capture deadline cannot persist or publish',()=>{
 const f=c44Fixture(),d='2026-12-30',s=f.spec(d);f.api.register(f.grant,f.plan(d,[s]));f.delay(21000);
 assert.equal(f.api.runSource(f.grant,d,f.api.key(s),f.now()+20000).status,'CAPTURE_UNKNOWN');
 assert.equal(f.counts.query,1);assert.equal(f.counts.rawWrites,0);assert.equal(f.body(f.root().refs.work).active.length,1);
});
test('C44 durable capture unknown before approval expiry never manufactures financial completion',()=>{
 const f=c44Fixture(),d='2026-12-30',s=f.spec(d),p=f.plan(d,[s]);f.api.register(f.grant,p);f.lost('SOURCE');
 assert.equal(f.api.runSource(f.grant,d,f.api.key(s),f.now()+20000).status,'CAPTURE_WAIT');
 const r=f.api.commitFinance(f.grant,f.finish(p));assert.equal(r.status,'WAIT');assert.equal(f.counts.query,0);
});


// C45 unified candidate: exact existing RAW format and orchestrator fixtures.
vm.runInContext(load('confirmed-c45-unified-process734'),ctx);
function c45Fixture(n=2){
 const epoch='candidate_C45_test_123456',cfg={scope:'C45_ISOLATED734',epoch,maxBytes:8192};let now=Date.parse('2026-12-30T09:00:00+09:00');
 const pages=new Map(),pointers=new Map(),due=new Map(),attempts=new Map(),routes=new Map(),stats={query:0,headWrites:0,cas:0,rawWrites:0,backup:0,reads:0};
 let status=200,failAt=0,lost=false,lostAfterCapture=false,failSave=false,unknown=false,actualHead=null,deny=false,routeAllowed=true,routeRecovery=false;
 const g={approved:true},scope=(grant,r)=>grant.approved===true&&!deny,ref=(kind,sha)=>({kind,sha,id:'file-'+sha});
 const io={hash,bytes:t=>Buffer.byteLength(t),now:()=>now,verifyScope:scope,
  readGate:()=>({verified:true,nextDue:Math.min(Number.MAX_SAFE_INTEGER,...due.values())}),
  verifySeed:m=>m.pendingCount===3&&m.rawCount===4,readPointer:d=>clone(pointers.get(d)??null),
  casPointer(d,b,n,t,a,o){if(!scope(a,o)||c(pointers.get(d)??null)!==c(b))return false;pointers.set(d,clone(n));due.set(d,t);stats.cas++;if(lost){lost=false;throw Error('ACK_LOST')}return true},
  ensureLocal(r,t){assert.equal(hash(t),r.sha);if(!pages.has(r.sha)){pages.set(r.sha,t);if(r.kind==='rawPack')stats.rawWrites++}return {verified:true,ref:ref(r.kind,r.sha),text:pages.get(r.sha)}},
  readLocal:r=>{stats.reads++;return pages.get(r.sha)},
  verifyPlan:(p,old,g,reuse)=>p.specs.length>0||!!p.noDemandProof,verifyQuery:()=>routeAllowed,
  queryBatch(specs,g,ctx,end,consume){for(const s of specs)consume(s,()=>{stats.query++;const v=failAt&&stats.query===failAt?503:status;return v===200?{status:200,state:'VERIFIED',text:'official '+s.asset,date:s.sourceDate}:{status:v,scope:'ROUTE',retryAfter:now+10000}})},
  verifyObservation:(s,r,a,g,ctx)=>r.status===200?{verified:true,key:api.key(s),sourceDate:s.sourceDate,observedAt:now,rawSha:hash(r.text),encoding:'utf8',text:r.text,receipt:{date:s.sourceDate,asset:s.asset}}:null,
  readAttempt:id=>attempts.has(id)?{status:'FOUND',...clone(attempts.get(id))}:{status:unknown?'UNKNOWN':'ABSENT'},
  saveAttempt(id,p){if(failSave)throw Error('SAVE');assert.ok(!attempts.has(id)||c(attempts.get(id))===c(p));attempts.set(id,clone(p));if(lostAfterCapture)throw Error('ACK_LOST');return true},
  verifyAttempt:(x,a,s,g,ctx)=>x.key===api.key(s)&&x.sourceDate===s.sourceDate&&x.planGeneration===ctx.generation&&pages.has(x.receipt.sha)?{verified:true,attemptId:a.id,...x}:null,
  verifyAbsence:(a,s,x)=>x?.status==='ABSENT',routeState:k=>routes.get(k)??null,
  noteRoute(k,v){routes.set(k,v);for(const d of pointers.keys()){const body=JSON.parse(pages.get(pointers.get(d).sha)).body;
   const values=body.items.filter(x=>x.state!=='VERIFIED'&&x.state!=='BLOCKED').map(x=>Math.max(x.nextDue,x.attempt?0:routes.get(api.route(x.spec))?.until??0));
   due.set(d,body.finance.status==='VERIFIED'?Number.MAX_SAFE_INTEGER:body.items.every(x=>x.state==='VERIFIED')?0:Math.min(Number.MAX_SAFE_INTEGER,...values));}return true},
  verifyRouteRecovery:()=>routeRecovery,dueDates:()=>[...due.entries()].filter(x=>x[1]<=now).map(x=>x[0]).slice(0,32),
  financeFrontier:()=>[...pointers.entries()].filter(([d,r])=>JSON.parse(pages.get(r.sha)).body.finance.status!=='VERIFIED').map(x=>x[0]).sort()[0]??null,
  financeWork:b=>({workSha:hash(c([b.date,b.planSha,b.generation,b.items.map(i=>i.proof)])),date:b.date}),
  verifyFinanceWork:(w,b)=>b.items.every(i=>i.state==='VERIFIED'),
  finishFinance:(r,w)=>r.head?.sha===actualHead?.sha&&r.workSha===w.workSha,
  verifyRaw:r=>hash(r.text)===r.rawSha,findVerifiedMember:()=>null,verifyMember:()=>false};
 const rt={apply(w){if(actualHead?.workSha===w.workSha)return {status:'NO_CHANGE',head:actualHead,workSha:w.workSha};actualHead={kind:'monthCommit',sha:hash(w.workSha),workSha:w.workSha};stats.headWrites++;return {status:'COMMITTED',head:actualHead,workSha:w.workSha}},backupStep(){stats.backup++;return {status:'IDLE'}}};
 const api=ctx._makeC45Unified734_(io,cfg,rt),d='2026-12-30',spec=(i=0,route='common')=>({date:d,sourceDate:d,asset:'asset'+i,classId:'class'+i,source:'official',route,contractSha:hash('contract'),calendarSha:hash('calendar'),authorityGeneration:hash('scope1'),session:'OPEN',firstDue:now-1000,retryMs:1000,costMs:1000});
 const plan=(ss=Array.from({length:n},(_,i)=>spec(i)),gen=1,prior=null)=>{const p={date:d,generation:gen,previousPlanSha:prior,inputStamp:hash('ledger'+gen),financeVersion:hash('calc'),specs:ss};p.planSha=api.identity(p);return p};
 const deadline=()=>({hardEnd:now+60000,claimUntil:now+60000,leaseUntil:now+60000,saveReserveMs:10000,financeCostMs:1000});
 return {api,io,g,d,spec,plan,deadline,stats,rt,body:()=>JSON.parse(pages.get(pointers.get(d).sha)).body,
  advance:n=>now+=n,status:n=>status=n,failAt:n=>failAt=n,lost:()=>lost=true,lostCapture:()=>lostAfterCapture=true,
  failSave:()=>failSave=true,unknown:()=>unknown=true,deny:()=>deny=true,routeAllowed:v=>routeAllowed=v,recover:()=>routeRecovery=true};
}
test('C45 common normal 12-source batch, durable RAW then single finance generation, idle no duplicate',()=>{
 const f=c45Fixture(12);assert.equal(f.api.register(f.g,f.plan()).status,'COMMITTED');const p=f.api.run(f.g,{role:'DISPATCH'},f.deadline());
 assert.equal(p.status,'PROCESSED');assert.equal(f.stats.query,12);assert.equal(f.stats.headWrites,1);assert.equal(f.body().items.filter(i=>i.state==='VERIFIED').length,12);
 assert.equal(f.api.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');assert.equal(f.stats.query,12);assert.equal(f.stats.headWrites,1);
});
test('C45 two due routes both execute in one shared dispatcher run',()=>{
 const f=c45Fixture();assert.equal(f.api.register(f.g,f.plan([f.spec(0,'a'),f.spec(1,'b')])).status,'COMMITTED');
 f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,2);assert.equal(f.stats.headWrites,1);
});
test('C45 503 common route backoff stops after first failed source, no fake completion',()=>{
 const f=c45Fixture(12);f.api.register(f.g,f.plan());f.status(503);f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,0);
 assert.equal(f.body().items.filter(i=>i.state==='READY').length,11);
});
test('C45 partial source group checkpoint preserves first verified result',()=>{
 const f=c45Fixture(12);f.api.register(f.g,f.plan());f.failAt(3);f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,3);assert.equal(f.body().items.filter(i=>i.state==='VERIFIED').length,2);assert.equal(f.stats.headWrites,0);
});
test('C45 lost claim ACK does not issue source query; later proven absence retries bounded',()=>{
 const f=c45Fixture(1);f.api.register(f.g,f.plan());f.lost();assert.equal(f.api.step(f.g,f.d,f.deadline()).status,'READ_BACK');assert.equal(f.stats.query,0);
 f.advance(60000);assert.equal(f.api.step(f.g,f.d,f.deadline()).status,'COMMITTED');assert.equal(f.stats.query,0);
 f.advance(1000);f.api.step(f.g,f.d,f.deadline());assert.equal(f.stats.query,1);
});
test('C45 durable capture lost ACK is resolved without second source query',()=>{
 const f=c45Fixture(1);f.api.register(f.g,f.plan());f.lostCapture();f.api.step(f.g,f.d,f.deadline());assert.equal(f.body().items[0].state,'VERIFIED');assert.equal(f.stats.query,1);
 f.api.finance(f.g,f.d);assert.equal(f.stats.headWrites,1);
});
test('C45 unknown durable locator remains reconcile and no new provider query',()=>{
 const f=c45Fixture(1);f.api.register(f.g,f.plan());f.failSave();f.unknown();f.api.step(f.g,f.d,f.deadline());f.advance(60000);f.api.step(f.g,f.d,f.deadline());
 assert.equal(f.body().items[0].state,'RECONCILE');assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,0);
});
test('C45 plan generation changes exact attempt identity',()=>{
 const f=c45Fixture(1),s=f.spec(),p=f.plan([s]);f.api.register(f.g,p);f.api.step(f.g,f.d,f.deadline());const first=f.body().items[0].proof.sha;
 const p2=f.plan([s],2,p.planSha);f.api.register(f.g,p2);f.api.step(f.g,f.d,f.deadline());assert.notEqual(f.body().items[0].proof.sha,first);assert.equal(f.stats.query,2);
});
test('C45 terminal denial requires new approved recovery, does not repeat direct query',()=>{
 const f=c45Fixture(1),s=f.spec();f.api.register(f.g,f.plan([s]));f.status(403);f.api.step(f.g,f.d,f.deadline());assert.equal(f.stats.query,1);
 assert.equal(f.api.reauthorize(f.g,s,{}),false);f.advance(2000);f.api.step(f.g,f.d,f.deadline());assert.equal(f.stats.query,1);
 f.status(200);f.recover();assert.equal(f.api.reauthorize(f.g,s,{approved:true}),true);f.api.step(f.g,f.d,f.deadline());assert.equal(f.stats.query,2);
});
test('C45 source authority expired and backup role does not invoke financial writer',()=>{
 const f=c45Fixture();f.api.register(f.g,f.plan());f.api.run(f.g,{role:'BACKUP'},f.deadline());assert.equal(f.stats.backup,1);assert.equal(f.stats.query,0);assert.equal(f.stats.headWrites,0);
 f.deny();assert.equal(f.api.run(f.g,{role:'DISPATCH'},f.deadline()).status,'BLOCKED');assert.equal(f.stats.query,0);
});
test('C45 transition seed rejects incomplete continuity proof',()=>{
 const f=c45Fixture(),seed={schema:'C45_MIGRATION_V1',pendingSha:hash('pending'),rawSha:hash('raw'),financeSha:hash('finance'),backupSha:hash('backup'),displaySha:hash('display'),pendingCount:3,rawCount:4};
 assert.equal(f.api.validateSeed(f.g,seed),true);assert.equal(f.api.validateSeed(f.g,{...seed,pendingCount:0}),false);
});
test('C45 gate uses exact due, no payload read on idle',()=>{
 const f=c45Fixture(1);f.api.register(f.g,f.plan());f.api.run(f.g,{role:'DISPATCH'},f.deadline());const before=f.stats.reads;
 assert.equal(f.api.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');assert.equal(f.stats.reads,before);
});

test('C45 source receipts feed existing packed calculator and single read-only projection',()=>{
 const f=c45Fixture(2),epoch='candidate_C45_test_123456',date=f.d,sourceSpecs=[{...f.spec(0,'nh'),asset:'005930',classId:'005930',source:'NH'},{...f.spec(1,'nav'),asset:'F00001',classId:'HANWHA_2045_CRPE',source:'KOFIA'}];
 let head=null,commits=0;const backup=[];
 const runtime=ctx._makeC4PackedRuntime734_({hash,now:()=>f.io.now(),readHead:()=>clone(head),readLocal:f.io.readLocal,ensureLocal:f.io.ensureLocal,
  verifyWork:w=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),readHistoricalNavGroups:()=>({verified:true,refs:[]}),
  commitHead:(a,b,o)=>{if(c(a)!==c(head))return false;head=clone(b);commits++;backup.push(o.backup);return true},
  nextBackup:()=>null,verifyExternalBatch:()=>[],ensureExternal:()=>null,readExternal:()=>null,commitBackup:()=>false,verifyRestoreManifest:()=>false},{epoch,requirePhysicalIds:true});
 const api=ctx._makeC45Unified734_(f.io,{scope:'C45_ISOLATED734',epoch,maxBytes:8192},runtime);
 f.io.verifyObservation=(s,r,a,g,context)=>{const value=s.asset==='005930'?120:110,text=c({asset:s.asset,source:s.source,date:s.sourceDate,value});
  return {verified:true,key:api.key(s),sourceDate:s.sourceDate,observedAt:f.io.now(),rawSha:hash(text),encoding:'utf8',text,receipt:{date:s.sourceDate,asset:s.asset,value}}};
 f.io.financeWork=b=>{
  const vals={},refs=[];for(const i of b.items){const text=f.io.readLocal(i.proof);assert.equal(hash(text),i.proof.sha);const r=JSON.parse(text).body;
   const o=r.receipts[0];assert.equal(o.sourceDate,date);assert.equal(o.key,i.key);assert.equal(o.asset,i.spec.asset);vals[i.spec.asset]=o.value;refs.push(i.proof,...r.packs)}
  const inputs={ledger:[[date,'buy','','Domestic','005930',2,100,'주식','',0,'','','','trade-c45-1'],[date,'buy','','Fund','F00001',1,100,'펀드','',0,'','','','trade-c45-2']],
   nav:[[date,'F00001','Fund',vals.F00001,date,1000,vals.F00001,'','HANWHA_2045_CRPE']],fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',date,1000]],
   closingPrices:[[date,'005930','Domestic',vals['005930'],'','NH_CLOSE']],fx:[],referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}};
  return {status:'READY',scope:'C4_ISOLATED734',verified:true,date,base:clone(head),migration:!head,workSha:hash(c([b.planSha,refs])),sourceRefs:refs,changes:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{schema:schema[k],asOf:date,data:v}]))};
 };
 f.io.verifyFinanceWork=(w,b)=>w.sourceRefs.length===4&&b.items.every(i=>i.state==='VERIFIED');
 f.io.finishFinance=(r,w)=>c(r.head)===c(head)&&JSON.parse(f.io.readLocal(head)).body.workSha===w.workSha;
 const p=f.plan(sourceSpecs);assert.equal(api.register(f.g,p).status,'COMMITTED');
 api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(commits,1);assert.equal(backup.length,1);
 const view=ctx._makeC4ReadApi734_({hash,authenticate:t=>t==='private',readHead:()=>clone(head),readLocal:f.io.readLocal,readMonthPointer:()=>null,readDividendsMonth:()=>null},{epoch});
 const pc=view.request({action:'LATEST',token:'private'}),mobile=view.request({action:'LATEST',token:'private'});eq(pc.view.latest,mobile.view.latest);
 assert.equal(pc.view.latest.value,350);assert.equal(pc.view.latest.pnl,50);assert.equal(view.request({action:'LATEST',token:'private',knownSha:pc.sha}).status,'NOT_MODIFIED');
 assert.equal(api.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');assert.equal(commits,1);assert.equal(f.stats.query,2);
});

test('C45 independently authorized second route is not blocked by unreviewed first route',()=>{
 const f=c45Fixture(2),a=f.spec(0,'a'),b=f.spec(1,'b');f.api.register(f.g,f.plan([a,b]));
 f.io.verifyQuery=s=>s.route==='b';f.api.run(f.g,{role:'DISPATCH'},f.deadline());
 assert.equal(f.stats.query,1);assert.equal(f.body().items.find(i=>i.spec.route==='b').state,'VERIFIED');assert.equal(f.stats.headWrites,0);
});

test('C45 common outcome keeps unauthorized transport blocked and safe budget deferral distinct',()=>{
 const f=c45Fixture(1);assert.equal(f.api.normalize({status:503,reason:'ROUTE_CONTRACT_HELD'}),'BLOCKED');
 assert.equal(f.api.normalize({status:503,reason:'SCOPE_OR_BUDGET'}),'WAIT_UNTIL');
 assert.equal(f.api.normalize({status:403,state:'VERIFIED'}),'BLOCKED');assert.equal(f.api.normalize(null),'RECONCILE');
});

function c45IndexedFixture(n=2){
 const f=c45Fixture(n),epoch='candidate_C45_test_123456';let root=null,rootWrites=0,lost=false;
 const p={...f.io,readRoot:()=>clone(root),casRoot:(a,b)=>{if(c(a)!==c(root))return false;root=clone(b);rootWrites++;if(lost){lost=false;throw Error('ACK_LOST')}return true},
  verifySeed:m=>m.pendingCount===0||m.pendingCount===3,verifyArchive:()=>true,readArchivedMonth:(r,month)=>JSON.parse(f.io.readLocal(r)).body.month===month?JSON.parse(f.io.readLocal(r)).body.ref:null};
 const index=ctx._makeC45IndexedState734_(p,{scope:'C45_ISOLATED734',epoch});
 const seed={schema:'C45_MIGRATION_V1',pendingCount:0,rawCount:0,months:[]};assert.equal(index.initialize(f.g,seed),true);
 Object.assign(f.io,{readPointer:index.readPointer,casPointer:index.casPointer,routeState:index.routeState,noteRoute:index.noteRoute,readGate:index.readGate,dueDates:index.dueDates,financeFrontier:index.financeFrontier});
 return {...f,index,root:()=>root,rootWrites:()=>rootWrites,lostRoot:()=>lost=true,day:()=>JSON.parse(f.io.readLocal(index.readPointer(f.d))).body};
}
test('C45 concrete immutable monthly index, compact idle root, normal source and finance reuse',()=>{
 const f=c45IndexedFixture(2);assert.equal(f.api.register(f.g,f.plan()).status,'COMMITTED');assert.ok(Buffer.byteLength(c(f.root()))<4096);
 f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,2);assert.equal(f.stats.headWrites,1);assert.equal(f.day().finance.status,'VERIFIED');
 const n=f.stats.reads,w=f.rootWrites();assert.equal(f.api.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');assert.equal(f.stats.reads,n);assert.equal(f.rootWrites(),w);
});
test('C45 monthly index route block does not keep polling and recovery makes exact date due again',()=>{
 const f=c45IndexedFixture(2),s=f.spec();f.api.register(f.g,f.plan());f.status(403);f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,1);
 assert.equal(f.api.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');
 f.status(200);f.recover();f.advance(1000);assert.equal(f.api.reauthorize(f.g,s,{approved:true}),true);
 f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,3);assert.equal(f.stats.headWrites,1);
});
test('C45 immutable monthly index lost CAS acknowledgment never starts unknown claim',()=>{
 const f=c45IndexedFixture(1);f.api.register(f.g,f.plan());f.lostRoot();
 assert.equal(f.api.step(f.g,f.d,f.deadline()).status,'READ_BACK');assert.equal(f.stats.query,0);
});
test('C45 seed index rejects missing outstanding dates even when external seed verifier accepts',()=>{
 let root=null;const f=c45Fixture(),index=ctx._makeC45IndexedState734_({...f.io,readRoot:()=>root,casRoot:(a,b)=>{root=b;return true},verifySeed:()=>true},{scope:'C45_ISOLATED734',epoch:'candidate_C45_test_123456'});
 assert.equal(index.initialize(f.g,{schema:'C45_MIGRATION_V1',pendingCount:3,rawCount:4,months:[]}),false);assert.equal(root,null);
});
test('C45 archive does not move unresolved month and exact completed month remains readable',()=>{
 const f=c45IndexedFixture(1);f.api.register(f.g,f.plan());const before=f.index.readPointer(f.d);assert.equal(f.index.archiveMonth(f.g,'2026-12',{}),false);
 f.api.run(f.g,{role:'DISPATCH'},f.deadline());const r=f.root(),i=JSON.parse(f.io.readLocal(r.index)).body,m=i.months[0];
 const text=c({epoch:'candidate_C45_test_123456',kind:'sourceReceipt',body:{month:m.month,ref:m.ref}}),archive=f.io.ensureLocal({kind:'sourceReceipt',sha:hash(text)},text).ref;
 assert.equal(f.index.archiveMonth(f.g,m.month,{archiveRef:archive}),true);assert.ok(f.index.readPointer(f.d));assert.notEqual(f.index.readPointer(f.d).sha,before.sha);assert.equal(f.index.readGate().nextDue,Number.MAX_SAFE_INTEGER);
});

test('C45 later exact source acquisition is independent of earlier pending cumulative finance',()=>{
 const f=c45IndexedFixture(1),s=f.spec(0,'old'),p=f.plan([s]);f.api.register(f.g,p);f.io.verifyQuery=x=>x.route!=='old';f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,0);
 f.advance(86400000);const d='2026-12-31',s2={...f.spec(1,'new'),date:d,sourceDate:d},p2={...f.plan([s2]),date:d};p2.planSha=f.api.identity(p2);
 f.api.register(f.g,p2);f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,0);
 assert.equal(JSON.parse(f.io.readLocal(f.index.readPointer(d))).body.items[0].state,'VERIFIED');assert.equal(f.index.financeFrontier(),f.d);
 assert.equal(f.api.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');
});
test('C45 raw receipt set preserves existing canonical C4 receipt binding',()=>{
 const f=c45Fixture(1);f.api.register(f.g,f.plan());f.api.step(f.g,f.d,f.deadline());const d=f.body().items[0],q=JSON.parse(f.io.readLocal(d.proof)).body;
 assert.equal(q.receipts.length,1);assert.equal(q.manifest.bindings[0].record.receiptSha,hash(c(q.receipts[0])));assert.equal(q.manifest.bindings[0].record.provider,q.receipts[0].source);
 assert.equal(q.manifest.bindings[0].member.rawSha,q.receipts[0].rawSha);assert.equal(q.manifestSha,hash(c(q.manifest)));
});
test('C45 verified non-publication carry uses no provider request',()=>{
 const f=c45Fixture(1),s={...f.spec(),session:'CARRY',sourceDate:'2026-12-29',carry:{kind:'rawReceiptSet',sha:hash('verified previous')}};
 delete s.firstDue;delete s.costMs;delete s.retryMs;f.api.register(f.g,f.plan([s]));f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,0);assert.equal(f.stats.headWrites,1);
});


vm.runInContext(load('confirmed-c45-autonomous-control734'),ctx);
function c45AutoFixture(){
 const f=c45IndexedFixture(1),epoch='candidate_C45_test_123456',start=f.io.now();let controlState=null,stamp=hash('input1'),wait=false,lost=false,prepareCalls=0,renewals=0,admissions=0,holdDate=null,renewFailure=false;
 const roles={dispatch:'dispatch-uid',backup:'backup-uid'},p={verified:true,sha:hash('policy'),from:start-1000,until:start+4*86400000,roles,planRetryMs:60000,renewLeadMs:3600000};
 const event={role:'DISPATCH',triggerUid:roles.dispatch},backup={role:'BACKUP',triggerUid:roles.backup};
 const lease=(n)=>({refSha:hash('lease'+n),policySha:p.sha,until:Math.min(p.until,n+6*3600000),renewAt:Math.min(p.until,n+6*3600000)-3600000});
 const planDate=()=>new Date(f.io.now()+9*3600000).toISOString().slice(0,10);
 const makePlan=(d,gen=1,previous=null)=>{const sp={...f.spec(0),date:d,sourceDate:d,firstDue:f.io.now()-1000};
  const x={...f.plan([sp],gen,previous),date:d,inputStamp:stamp};x.planSha=f.api.identity(x);return x};
 const engine={...f.api,register(g,plan){admissions++;if(plan.date===holdDate)return {status:'RECONCILE'};return f.api.register(g,plan)}};
 const io={hash,bytes:s=>Buffer.byteLength(s),now:f.io.now,readControl:()=>clone(controlState),casControl:(a,b)=>{if(c(a)!==c(controlState))return false;controlState=clone(b);if(lost){lost=false;throw Error('ACK_LOST')}return true},
  readPolicy:()=>p,verifyPolicy:(x,e,n)=>x.sha===p.sha&&x.from<=n&&x.until>n,resolveGrant:()=>f.g,
  verifyGrant:(g,x,e,n)=>g.approved===true&&x.until>n,renewGrant:(x,l,e,n)=>{renewals++;if(renewFailure)throw Error('TRANSIENT');return lease(n)},
  verifyRenewal:(n,o,p)=>n.policySha===p.sha&&n.until>=o.until,readInputStamp:()=>stamp,
  preparePlans(ctx,p,g,n){prepareCalls++;if(wait)return {status:'WAIT',nextCheck:n+60000};const d=planDate(),next=Date.parse(d+'T00:00:00+09:00')+86400000;
   const plans=ctx.cursor!==d?[makePlan(d)]:[];return {status:'READY',inputStamp:stamp,cursorFrom:ctx.cursor,cursorTo:d,plans,nextCheck:next}},
  verifyPlanBatch:(b,x)=>b.cursorFrom===x.cursor&&b.inputStamp===x.inputStamp,ensureLocal:f.io.ensureLocal,readLocal:f.io.readLocal,verifySeed:()=>true};
 const auto=ctx._makeC45AutonomousControl734_(io,{scope:'C45_ISOLATED734',epoch},engine);
 assert.equal(auto.initialize({policySha:p.sha,lease:lease(start),inputStamp:stamp,cursor:null,nextPlanAt:start,queue:null,queueDue:Number.MAX_SAFE_INTEGER},p,event),true);
 return {...f,auto,event,backup,p,control:()=>controlState,metrics:()=>({prepareCalls,renewals,admissions}),setStamp:v=>stamp=hash(v),wait:v=>wait=v,
  lostControl:()=>lost=true,hold:d=>holdDate=d,renewFailure:v=>renewFailure=v};
}
test('C45 autonomous next date registers and processes without manual plan creation',()=>{
 const f=c45AutoFixture();f.auto.tick(f.event,f.deadline());assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,1);
 f.advance(86400000);const x=f.auto.tick(f.event,f.deadline());assert.equal(x.status,'CONTROLLED');assert.equal(f.stats.query,2);assert.equal(f.stats.headWrites,2);
 assert.equal(f.metrics().prepareCalls,2);assert.equal(f.metrics().renewals,1);
});
test('C45 independent control renewal occurs on idle day without source or plan reread',()=>{
 const f=c45AutoFixture();f.auto.tick(f.event,f.deadline());const before=f.metrics();f.advance(5*3600000);
 const r=f.auto.tick(f.event,f.deadline());assert.equal(r.dispatch.status,'IDLE');assert.equal(f.metrics().renewals,before.renewals+1);
 assert.equal(f.metrics().prepareCalls,before.prepareCalls);assert.equal(f.stats.query,1);
});
test('C45 unchanged input and plan time skip planning payload on repeated normal wakes',()=>{
 const f=c45AutoFixture();f.auto.tick(f.event,f.deadline());for(let i=0;i<5;i++){f.advance(60000);f.auto.tick(f.event,f.deadline())}
 assert.equal(f.metrics().prepareCalls,1);assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,1);
});
test('C45 verified input change waiting checkpoint prevents repeated full plan preparation',()=>{
 const f=c45AutoFixture();f.auto.tick(f.event,f.deadline());f.setStamp('input2');f.wait(true);f.auto.tick(f.event,f.deadline());
 const before=f.metrics().prepareCalls;for(let i=0;i<3;i++)f.auto.tick(f.event,f.deadline());
 assert.equal(f.metrics().prepareCalls,before);assert.equal(f.stats.query,1);
});
test('C45 pending older admission does not prevent next date staging',()=>{
 const f=c45AutoFixture();f.hold(f.d);f.auto.tick(f.event,f.deadline());assert.equal(f.stats.query,0);assert.ok(f.control().queue);
 f.advance(86400000);f.auto.tick(f.event,f.deadline());assert.equal(f.control().cursor,'2026-12-31');assert.ok(f.control().queue);assert.equal(f.stats.query,1);
 assert.equal(f.metrics().prepareCalls,2);
});
test('C45 lost control CAS acknowledgment reconciles exact queued plan before admission',()=>{
 const f=c45AutoFixture();f.lostControl();f.auto.tick(f.event,f.deadline());assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,1);
 f.auto.tick(f.event,f.deadline());assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,1);assert.equal(f.metrics().prepareCalls,1);
});
test('C45 backup dispatch is independent from planning and expired policy never renews',()=>{
 const f=c45AutoFixture();f.auto.tick(f.backup,f.deadline());assert.equal(f.stats.backup,1);assert.equal(f.metrics().prepareCalls,0);
 f.advance(5*86400000);assert.equal(f.auto.tick(f.event,f.deadline()).status,'BLOCKED');assert.equal(f.metrics().renewals,0);assert.equal(f.stats.query,0);
});
test('C45 wrong physical trigger role cannot activate control',()=>{
 const f=c45AutoFixture();assert.equal(f.auto.tick({role:'DISPATCH',triggerUid:'wrong'},f.deadline()).status,'BLOCKED');assert.equal(f.metrics().prepareCalls,0);assert.equal(f.stats.query,0);
});

function c45IssuerFixture(){
 const f=c45IndexedFixture(2),epoch='candidate_C45_test_123456',stamp=hash('ledger-v1'),date=f.d;let dates=[date],waitDate=null,carry=false,empty=false;
 const io={hash,readSchedule:ctx=>({status:'READY',cursorFrom:ctx.cursor,cursorTo:dates.at(-1)??ctx.cursor,dates:dates.slice(),scheduleSha:hash(c(dates)),nextCheck:f.io.now()+60000}),
  verifySchedule:(s,x)=>s.cursorFrom===x.cursor,readDemand:(d,inputStamp)=>d===waitDate?{status:'WAIT'}:{verified:true,date:d,inputStamp,financeVersion:hash('calc'),
   demandSha:hash(c([d,inputStamp])),requirements:empty?[]:[{asset:'005930',classId:'005930',currency:'KRW'},{asset:'F00001',classId:'HANWHA_2045_CRPE',currency:'KRW'}],...(empty?{noDemandProof:hash('verified no holdings')}:{})},
  verifyDemand:(d)=>d.verified===true,resolveContract:(item,d)=>({verified:true,...item,date:d,source:item.asset==='F00001'?'KOFIA':'NH',
   route:item.asset==='F00001'?'nav':'nh',sourceDate:carry?'2026-12-29':d,contractSha:hash(item.asset+'contract'),calendarSha:hash(d+item.asset),authorityGeneration:hash('scope'),
   session:carry?'CARRY':'OPEN',firstDue:Date.parse(d+'T00:00:00+09:00')+3600000*8,retryMs:1000,costMs:1000,...(carry?{carry:{kind:'rawReceiptSet',sha:hash('old'+item.asset)}}:{})}),
  verifyContract:(v,item)=>v.asset===item.asset&&v.classId===item.classId,readDate:d=>{const r=f.index.readPointer(d);return r?JSON.parse(f.io.readLocal(r)).body:null},
  verifyReuse:()=>true,verifyBatchProof:()=>true};
 const issuer=ctx._makeC45PlanIssuer734_(io,{scope:'C45_ISOLATED734',epoch},f.api),context=(inputStamp=stamp)=>({cursor:null,inputStamp,pending:[]});
 return {...f,issuer,context,dates:x=>dates=x,waitDate:d=>waitDate=d,carry:()=>carry=true,empty:()=>empty=true};
}
test('C45 plan issuer derives exact domestic and fund demand without unrelated FX',()=>{
 const f=c45IssuerFixture(),ctx=f.context(),b=f.issuer.preparePlans(ctx,{},f.g,f.io.now(),f.deadline());assert.equal(b.plans.length,1);
 eq(b.plans[0].specs.map(s=>s.asset).sort(),['005930','F00001']);assert.ok(f.issuer.verifyPlanBatch(b,ctx,{},f.g));
 assert.equal(f.api.register(f.g,b.plans[0]).status,'COMMITTED');const same=f.issuer.preparePlans(ctx,{},f.g,f.io.now(),f.deadline());assert.equal(same.plans.length,0);
});
test('C45 independent issuer does not drop unverified earlier date or prevent later plan',()=>{
 const f=c45IssuerFixture();f.dates(['2026-12-30','2026-12-31']);f.waitDate('2026-12-30');const b=f.issuer.preparePlans(f.context(),{},f.g,f.io.now(),f.deadline());
 eq(b.waiting,['2026-12-30']);assert.equal(b.cursorTo,null);assert.equal(b.plans.length,1);assert.equal(b.plans[0].date,'2026-12-31');
});
test('C45 plan issuer preserves verified non-publication and verified zero-demand proof',()=>{
 const f=c45IssuerFixture();f.carry();let b=f.issuer.preparePlans(f.context(),{},f.g,f.io.now(),f.deadline());
 assert.ok(b.plans[0].specs.every(s=>s.session==='CARRY'&&s.sourceDate==='2026-12-29'));f.empty();b=f.issuer.preparePlans(f.context(),{},f.g,f.io.now(),f.deadline());
 assert.equal(b.plans[0].specs.length,0);assert.ok(b.plans[0].noDemandProof);
});
test('C45 plan issuer reuses verified exact source evidence after input generation change',()=>{
 const f=c45IssuerFixture(),b=f.issuer.preparePlans(f.context(),{},f.g,f.io.now(),f.deadline());f.api.register(f.g,b.plans[0]);f.api.run(f.g,{role:'DISPATCH'},f.deadline());
 const p=f.issuer.preparePlans(f.context(hash('ledger-v2')),{},f.g,f.io.now(),f.deadline()).plans[0];assert.equal(p.generation,2);assert.equal(p.reuseKeys.length,2);
 f.api.register(f.g,p);f.api.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,2);
});

test('C45 autonomous controller uses independent plan issuer then exact source/store/finance chain',()=>{
 const f=c45IssuerFixture(),epoch='candidate_C45_test_123456',start=f.io.now(),stamp=hash('input'),event={role:'DISPATCH',triggerUid:'dispatch'};
 const p={verified:true,sha:hash('policy-auto-issuer'),from:start-1000,until:start+3*86400000,roles:{dispatch:'dispatch',backup:'backup'},planRetryMs:60000,renewLeadMs:3600000};
 let state=null;const lease=n=>({refSha:hash('lease'+n),policySha:p.sha,until:n+6*3600000,renewAt:n+5*3600000});
 // The fixture schedule is the independently authorized calendar source;
 // its exact next date is not derived from the financial head.
 const issuer=f.issuer,auto=ctx._makeC45AutonomousControl734_({hash,bytes:s=>Buffer.byteLength(s),now:f.io.now,readControl:()=>clone(state),casControl:(a,b)=>{if(c(a)!==c(state))return false;state=clone(b);return true},
  readPolicy:()=>p,verifyPolicy:()=>true,resolveGrant:()=>f.g,verifyGrant:()=>true,renewGrant:(p,l,e,n)=>lease(n),verifyRenewal:()=>true,readInputStamp:()=>stamp,
  preparePlans:issuer.preparePlans,verifyPlanBatch:issuer.verifyPlanBatch,ensureLocal:f.io.ensureLocal,readLocal:f.io.readLocal,verifySeed:()=>true},{scope:'C45_ISOLATED734',epoch},f.api);
 assert.equal(auto.initialize({policySha:p.sha,lease:lease(start),inputStamp:stamp,cursor:null,nextPlanAt:start,queue:null,queueDue:Number.MAX_SAFE_INTEGER},p,event),true);
 auto.tick(event,f.deadline());assert.equal(f.stats.query,2);assert.equal(f.stats.headWrites,1);
 f.advance(86400000);f.dates(['2026-12-31']);auto.tick(event,f.deadline());assert.equal(f.stats.query,4);assert.equal(f.stats.headWrites,2);
 assert.equal(state.cursor,'2026-12-31');assert.equal(state.queue,null);
});

test('C45 current input drift cannot publish stale cumulative finance without exact continuity proof',()=>{
 const f=c45Fixture(1),p=f.plan();f.api.register(f.g,p);f.api.step(f.g,f.d,f.deadline());
 const stamp=hash('new verified ledger pointer');
 assert.equal(f.api.finance(f.g,f.d,{inputStamp:stamp}).status,'WAIT_UNTIL');assert.equal(f.stats.headWrites,0);
 f.io.verifyInputContinuity=(b,s)=>s===stamp&&b.date===f.d;
 assert.equal(f.api.finance(f.g,f.d,{inputStamp:stamp}).status,'COMMITTED');assert.equal(f.stats.headWrites,1);
});

test('C45 transient renewal waits while independently valid existing lease continues; expiry never bypassed',()=>{
 const f=c45AutoFixture();f.auto.tick(f.event,f.deadline());f.advance(5*3600000);f.renewFailure(true);
 const r=f.auto.tick(f.event,f.deadline());assert.equal(r.status,'CONTROLLED');assert.equal(r.dispatch.status,'IDLE');const n=f.metrics().renewals;
 f.auto.tick(f.event,f.deadline());assert.equal(f.metrics().renewals,n);
 f.advance(3600000);assert.equal(f.auto.tick(f.event,f.deadline()).status,'BLOCKED');
});


// C45 concrete physical persistence and exact reviewed source bridge.
vm.runInContext(load('confirmed-c45-physical-connection734'),ctx);
function c45PhysicalFixture(){
 const epoch='candidate_C45_physical_123456',cfg={scope:'C45_ISOLATED734',epoch,projectId:'private-project',maxBytes:8192},g={approved:true};
 let now=Date.parse('2026-12-30T09:00:00+09:00'),closed=false,denied=false,lostCreate=false,incomplete=false,serial=0;
 const props=new Map(),files=new Map(),data=new Map(),stats={writes:0,creates:0,lookups:0,reads:0};
 const ref=(kind,sha)=>({kind,sha,id:'file-'+sha});
 const io={hash,bytes:t=>Buffer.byteLength(t),now:()=>now,projectId:()=>cfg.projectId,getProperty:k=>props.get(k)??null,setProperty:(k,v)=>{props.set(k,v);stats.writes++},atomic:fn=>fn(),
  verifyScope:(g)=>g.approved===true&&!denied,verifyControlWrite:(p,e)=>!denied&&e.triggerUid==='control',
  findExact:(name,parent)=>{stats.lookups++;return {complete:!incomplete,files:[...files.values()].filter(x=>x.name===name&&x.spaces.includes(parent))}},
  create:(name,text,parent)=>{const id='marker-000000000000'+(++serial),f={id,name,trashed:false,spaces:[parent]};files.set(id,f);data.set(id,text);stats.creates++;if(lostCreate){lostCreate=false;throw Error('ACK_LOST')}return f},
  readBytes:id=>{stats.reads++;return data.get(id)},ensureLocal:(r,t)=>{assert.equal(hash(t),r.sha);const q=ref(r.kind,r.sha);if(!data.has(q.id)){data.set(q.id,t);files.set(q.id,{id:q.id,name:'portfolio-c4-'+cfg.epoch+'-'+r.kind+'-'+r.sha+'.json',trashed:false,spaces:['appDataFolder']});}return {verified:true,ref:q,text:data.get(q.id)}},
  readLocal:r=>{stats.reads++;return data.get(r.id)},verifyRaw:r=>hash(r.text)===r.rawSha,verifyAttemptWriter:()=>!denied,verifyAttemptClosed:()=>closed,
  verifyObservationReceipt:(r,restored,s,a)=>r.asset===s.asset&&r.attemptId===a.id&&hash(restored.text)===r.rawSha};
 const api=ctx._makeC45PhysicalPersistence734_(io,cfg),date='2026-12-30',spec={asset:'005930',source:'NH',classId:'005930',sourceDate:date,date,contractSha:hash('contract'),calendarSha:hash('calendar')},context={date,generation:1,planSha:hash('plan')};
 function packet(id=hash('attempt1')){
  const key=hash(c([spec.asset,spec.source,spec.sourceDate,spec.classId,spec.contractSha,spec.calendarSha])),text='official exact fixture',rawSha=hash(text),
   r={asset:spec.asset,source:spec.source,sourceDate:date,date,key,rawSha,contractSha:spec.contractSha,calendarSha:spec.calendarSha,attemptId:id,planGeneration:1,observedAt:now},
   record={provider:r.source,asset:r.asset,sourceDate:date,effectiveDate:date,receiptSha:hash(c(r)),rawSha,encoding:'utf8',text};
  const codec=ctx._makeC4RawPack734_({hash,bytes:t=>Buffer.byteLength(t),verifyRaw:io.verifyRaw,findVerifiedMember:()=>null,verifyMember:()=>false},{epoch,maxBytes:8192}),p=codec.plan([record]);
  const packs=p.packs.map(z=>io.ensureLocal(z.ref,c(z.envelope)).ref),body={schema:'C45_RECEIPT_SET_V1',packs,receipts:[r],manifest:p.manifest,manifestSha:p.manifestSha},
   t=c({epoch,kind:'rawReceiptSet',body}),receipt=io.ensureLocal({kind:'rawReceiptSet',sha:hash(t)},t).ref;
  return {id,receipt,key,sourceDate:date,planGeneration:1,pack:packs[0]};
 }
 return {api,io,cfg,g,context,spec,packet,stats,props,files,data,advance:n=>now+=n,close:()=>closed=true,deny:()=>denied=true,lost:()=>lostCreate=true,incomplete:()=>incomplete=true};
}
test('C45 physical compact CAS stays in private candidate namespace and checks exact expected revision',()=>{
 const f=c45PhysicalFixture(),r={schema:'C45_INDEX_ROOT_V1',epoch:f.cfg.epoch,revision:0,nextDue:0,index:{kind:'sourceReceipt',sha:hash('idx'),id:'file-'+hash('idx')}};
 const a={...r,checksum:hash(c(r))};assert.equal(f.api.casRoot(null,a,f.g,'PLAN',{}),true);eq(f.api.readRoot(),a);assert.equal(f.stats.writes,1);
 assert.equal(f.api.casRoot(null,a,f.g,'PLAN',{}),false);assert.equal(f.stats.writes,1);assert.ok([...f.props.keys()].every(k=>k.includes(f.cfg.epoch)));
 f.deny();const b={...r,revision:1};assert.equal(f.api.casRoot(a,{...b,checksum:hash(c(b))},f.g,'PLAN',{}),false);
});
test('C45 attempt marker lost create acknowledgment, exact readback, no duplicate creation',()=>{
 const f=c45PhysicalFixture(),p=f.packet();f.lost();assert.equal(f.api.saveAttempt(p.id,p,f.g,f.context),true);assert.equal(f.stats.creates,1);
 assert.equal(f.api.saveAttempt(p.id,p,f.g,f.context),true);assert.equal(f.stats.creates,1);
 const found=f.api.readAttempt(p.id,f.g,f.context),a={id:p.id,expires:f.io.now()+1000};const proof=f.api.verifyAttempt(found,a,f.spec,f.g,f.context);
 assert.equal(proof.verified,true);assert.equal(proof.receipt.sha,p.receipt.sha);
});
test('C45 deterministic absence needs complete lookup and closed lease, not speculative retry',()=>{
 const f=c45PhysicalFixture(),id=hash('missing'),a={id,expires:f.io.now()+1000};let v=f.api.readAttempt(id,f.g,f.context);
 assert.equal(v.status,'ABSENT');assert.equal(f.api.verifyAbsence(a,f.spec,v,f.g,f.context),false);
 f.advance(1000);assert.equal(f.api.verifyAbsence(a,f.spec,v,f.g,f.context),false);f.close();assert.equal(f.api.verifyAbsence(a,f.spec,v,f.g,f.context),true);
 assert.equal(f.api.verifyAbsence(a,f.spec,{...v,lookupSha:hash('forged')},f.g,f.context),false);f.incomplete();assert.equal(f.api.readAttempt(id,f.g,f.context).status,'UNKNOWN');
});
test('C45 rejected scope and corrupted marker never create or confirm evidence',()=>{
 const f=c45PhysicalFixture(),p=f.packet();assert.equal(f.api.saveAttempt(p.id,p,f.g,f.context),true);const marker=[...f.files.values()].find(x=>x.name.endsWith('-attempt-'+p.id+'.json'));f.data.set(marker.id,'invalid json');
 const v=f.api.readAttempt(p.id,f.g,f.context);assert.equal(v.invalid,true);assert.equal(f.api.saveAttempt(p.id,p,f.g,f.context),false);assert.equal(f.stats.creates,1);
 f.deny();assert.equal(f.api.saveAttempt(hash('other'),{...p,id:hash('other')},f.g,f.context),false);assert.equal(f.stats.creates,1);
});
test('C45 actual RAW bytes are independently checked when recovering exact physical marker',()=>{
 const f=c45PhysicalFixture(),p=f.packet();f.api.saveAttempt(p.id,p,f.g,f.context);const v=f.api.readAttempt(p.id,f.g,f.context);
 f.data.set(p.pack.id,'corrupted RAW');assert.equal(f.api.verifyAttempt(v,{id:p.id,expires:f.io.now()+1000},f.spec,f.g,f.context),null);
});
function c45SourceBridgeFixture(){
 const f=c45PhysicalFixture(),calls={network:0,batches:0};let denied=false;
 const io={hash,now:f.io.now,verifyQueryContract:()=>!denied,mapReviewedSpec:s=>({verified:true,classId:s.classId,spec:{...s,key:hash(c([s.asset,s.source,s.date,s.contractSha,s.calendarSha]))}}),
  verifyBatchScope:(mapped,original,g,ctx,end)=>({verified:true,until:end}),
  sourcePort:{batch(ss,end,consume,g){calls.batches++;consume(ss,s=>{calls.network++;return {status:200,value:100}})}},
  parseExact:(s,r)=>{const text='original '+s.asset;return {verified:true,asset:s.asset,source:s.source,classId:s.classId,date:s.date,sourceDate:s.sourceDate,contractSha:s.contractSha,calendarSha:s.calendarSha,observedAt:f.io.now(),rawSha:hash(text),encoding:'utf8',text,receipt:{value:r.value}}},
  verifyParsed:()=>true,verifyRaw:r=>hash(r.text)===r.rawSha};
 const bridge=ctx._makeC45ReviewedSourceBridge734_(io,f.cfg);return {...f,bridge,calls,denyRoute:()=>denied=true};
}
test('C45 reviewed source adapter uses one authorized session and only acknowledged request closures',()=>{
 const f=c45SourceBridgeFixture(),a={...f.spec,firstDue:f.io.now()-1000},b={...a,asset:'000660',classId:'000660'};
 let observations=0;f.bridge.queryBatch([a,b],f.g,f.context,f.io.now()+10000,(s,request)=>{if(s.asset===a.asset){const r=request({id:hash('attempt')},f.io.now()+5000);assert.equal(f.bridge.verifyObservation(s,r,{},f.g,f.context).verified,true);observations++}});
 assert.equal(f.calls.batches,1);assert.equal(f.calls.network,1);assert.equal(observations,1);
});
test('C45 source bridge denied contract never opens actual source session',()=>{
 const f=c45SourceBridgeFixture();f.denyRoute();assert.equal(f.bridge.verifyQuery(f.spec,f.g,f.context),false);
 assert.throws(()=>f.bridge.queryBatch([f.spec],f.g,f.context,f.io.now()+10000,()=>{}),/CONTRACT/);assert.equal(f.calls.batches,0);assert.equal(f.calls.network,0);
});

test('C45 bound candidate connects verified date issuer, physical marker, monthly state, old packed finance and view',()=>{
 const f=c45PhysicalFixture(),date=f.spec.date,stamp=hash('ledger-root'),start=f.io.now(),g=f.g,event={role:'DISPATCH',triggerUid:'control'};
 let head=null,net=0,commits=0,backup=[];const p={verified:true,sha:hash('policy'),from:start-1000,until:start+3*86400000,roles:{dispatch:'control',backup:'backup'},planRetryMs:60000,renewLeadMs:3600000};
 const lease={refSha:hash('lease'),policySha:p.sha,until:start+6*3600000,renewAt:start+5*3600000};
 f.io.verifyControlWrite=(p,e)=>e.triggerUid==='control';
 const persist={...f.io,...f.api,beginInvocation(){}};
 const host={verifySeed:()=>true,verifyIndexSeed:()=>true,verifyPlan:()=>true,verifyRouteRecovery:()=>false,
  verifyPreparedIndex:()=>true,verifyPreparedControl:()=>true,verifyInputContinuity:()=>false,findVerifiedMember:()=>null,verifyMember:()=>false,resolveRawRef:()=>null,
  financeWork:b=>{
   const values={},refs=[];for(const i of b.items){const r=JSON.parse(persist.readLocal(i.proof)).body;values[i.spec.asset]=r.receipts[0].value;refs.push(i.proof,...r.packs)}
   const inputs={ledger:[[date,'buy','','Domestic','005930',2,100,'주식','',0,'','','','trade-physical-1'],[date,'buy','','Fund','F00001',1,100,'펀드','',0,'','','','trade-physical-2']],
    nav:[[date,'F00001','Fund',values.F00001,date,1000,values.F00001,'','HANWHA_2045_CRPE']],fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',date,1000]],
    closingPrices:[[date,'005930','Domestic',values['005930'],'','NH_CLOSE']],fx:[],referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}};
   return {status:'READY',scope:'C4_ISOLATED734',verified:true,date,base:clone(head),migration:!head,workSha:hash(c([b.planSha,refs])),sourceRefs:refs,changes:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{schema:schema[k],asOf:date,data:v}]))};
  },verifyFinanceWork:(w,b)=>w.sourceRefs.length===4&&b.items.every(i=>i.state==='VERIFIED'),finishFinance:(r,w)=>c(r.head)===c(head)&&JSON.parse(persist.readLocal(head)).body.workSha===w.workSha,
  financialPorts:{readHead:()=>clone(head),verifyWork:w=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),readHistoricalNavGroups:()=>({verified:true,refs:[]}),
   commitHead:(a,b,o)=>{if(c(a)!==c(head))return false;head=clone(b);commits++;backup.push(o.backup);return true},nextBackup:()=>null,verifyExternalBatch:()=>[],ensureExternal:()=>null,readExternal:()=>null,commitBackup:()=>false,verifyRestoreManifest:()=>false},
  planPorts:{readSchedule:ctx=>({status:'READY',cursorFrom:ctx.cursor,cursorTo:date,dates:[date],nextCheck:start+86400000,scheduleSha:hash('day')}),
   verifySchedule:()=>true,readDemand:(d,inputStamp)=>({verified:true,date:d,inputStamp,demandSha:hash('demand'),financeVersion:hash('calc'),requirements:[{asset:'005930',classId:'005930',currency:'KRW'},{asset:'F00001',classId:'HANWHA_2045_CRPE',currency:'KRW'}]}),verifyDemand:()=>true,
   resolveContract:(x,d)=>({verified:true,...x,date:d,sourceDate:d,source:x.asset==='005930'?'NH':'KOFIA',route:x.asset==='005930'?'nh':'nav',contractSha:hash(x.asset+'contract'),calendarSha:hash('calendar'),authorityGeneration:hash('scope'),session:'OPEN',firstDue:start-1000,retryMs:1000,costMs:1000}),
   verifyContract:()=>true,readDate:()=>null,verifyReuse:()=>false,verifyBatchProof:()=>true},
  controlPorts:{readPolicy:()=>p,verifyPolicy:()=>true,resolveGrant:()=>g,verifyGrant:()=>true,renewGrant:()=>null,verifyRenewal:()=>false,readInputStamp:()=>stamp,verifySeed:()=>true},
  sourcePorts:{verifyQueryContract:()=>true,mapReviewedSpec:s=>({verified:true,classId:s.classId,spec:{...s,key:hash(c([s.asset,s.source,s.date]))}}),verifyBatchScope:(m,o,g,ctx,end)=>({verified:true,until:end}),
   sourcePort:{batch(ss,end,consume){consume(ss,s=>{net++;return {status:200,value:s.asset==='005930'?120:110}})}},
   parseExact:(s,r)=>{const text=c({asset:s.asset,date:s.date,value:r.value});return {verified:true,asset:s.asset,source:s.source,classId:s.classId,date:s.date,sourceDate:s.sourceDate,contractSha:s.contractSha,calendarSha:s.calendarSha,observedAt:f.io.now(),rawSha:hash(text),encoding:'utf8',text,receipt:{value:r.value}}},verifyParsed:()=>true}};
 const bound=ctx._makeC45BoundCandidate734_(f.cfg,host,persist);
 const seed={schema:'C45_MIGRATION_V1',pendingCount:0,rawCount:0,pendingSha:hash('pending'),rawSha:hash('raw'),financeSha:hash('finance'),backupSha:hash('backup'),displaySha:hash('display'),months:[],
  control:{policySha:p.sha,lease,inputStamp:stamp,cursor:null,nextPlanAt:start,queue:null,queueDue:Number.MAX_SAFE_INTEGER}};
 assert.equal(bound.prepare(g,seed,p,event).status,'PREPARED');
 const deadline={hardEnd:start+60000,claimUntil:start+60000,leaseUntil:start+60000,saveReserveMs:10000,financeCostMs:1000};
 const run=bound.tick(event,deadline);assert.equal(run.status,'CONTROLLED');assert.equal(net,2);assert.equal(commits,1);assert.equal(backup.length,1);
 const reader=ctx._makeC4ReadApi734_({hash,authenticate:t=>t==='private',readHead:()=>head,readLocal:persist.readLocal,readMonthPointer:()=>null,readDividendsMonth:()=>null},{epoch:f.cfg.epoch});
 const view=reader.request({token:'private',action:'LATEST'});assert.equal(view.view.latest.value,350);assert.equal(view.view.latest.pnl,50);
 bound.tick(event,deadline);assert.equal(net,2);assert.equal(commits,1);
 });

test('C45 verified same-invocation marker readback avoids redundant exact lookup',()=>{
 const f=c45PhysicalFixture(),p=f.packet();f.api.saveAttempt(p.id,p,f.g,f.context);const n=f.stats.lookups;
 assert.equal(f.api.readAttempt(p.id,f.g,f.context,{sameInvocationVerified:true}).status,'FOUND');assert.equal(f.stats.lookups,n);
 f.api.clearAttemptLookups();assert.equal(f.api.readAttempt(p.id,f.g,f.context,{sameInvocationVerified:true}).status,'FOUND');assert.equal(f.stats.lookups,n+1);
});


vm.runInContext(load('confirmed-c46-independent-lanes734'),ctx);
vm.runInContext(load('confirmed-c46-native734'),ctx);
function c46IndexedFixture(){
 const f=c45Fixture(1),epoch='candidate_C45_test_123456',cfg={scope:'C45_ISOLATED734',epoch,integration:'C46',maxBytes:8192,financeRetryMs:900000};
 let root=null,rootWrites=0,financeCalls=0,externalWrites=0,financeReady=false;const ext=new Map();
 const ports={...f.io,readRoot:()=>clone(root),casRoot:(a,b)=>{if(c(a)!==c(root))return false;root=clone(b);rootWrites++;return true},verifySeed:()=>true};
 const index=ctx._makeC45IndexedState734_(ports,cfg);
 assert.equal(index.initialize(f.g,{schema:'C45_MIGRATION_V1',pendingCount:0,rawCount:0,months:[],integration:'C46',activeRawJobs:0,activeRawPending:0,activeValuationPending:0}),true);
 Object.assign(f.io,index);
 const intents=new Map(),legacyRead=f.io.readAttempt;
 f.io.saveCaptureIntent=(id,v)=>{if(intents.has(id))return c(intents.get(id))===c(v);intents.set(id,clone(v));return true};
 f.io.readAttempt=(id,...args)=>intents.has(id)?{status:'CAPTURE',attemptId:id,intent:clone(intents.get(id))}:legacyRead(id,...args);
 f.io.recoverCapture=(found,a,s,g,x,hint)=>{
  const v=found.intent,refs=v.refs.map(r=>({...r,id:'file-'+r.sha}));
  if(refs.some(r=>typeof f.io.readLocal(r)!=='string'))return {status:'UNKNOWN'};
  const body={schema:'C45_RECEIPT_SET_V1',packs:refs,receipts:[v.observation],manifest:v.manifest,manifestSha:v.manifestSha};
  const text=c({epoch,kind:'rawReceiptSet',body}),ref={kind:'rawReceiptSet',sha:hash(text)};
  const receipt=hint??f.io.ensureLocal(ref,text).ref;
  return {verified:true,attemptId:a.id,key:v.key,sourceDate:v.sourceDate,planGeneration:v.planGeneration,receipt};
 };
 const daily=ctx._makeC46DailyProjection734_({hash,dailyWork:(b,g,x)=>{
  const d=b.date,inputs={ledger:[[d,'buy','A','Domestic','005930',2,100,'주식','',0,'','','','trade-valuation']],nav:[],fundUnits:[],
   closingPrices:[[d,'005930','Domestic',120,'','NH_CLOSE']],fx:[],referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX']],settings:{}}};
  return {status:'READY',date:d,inputStamp:x.currentInputStamp,planSha:b.planSha,basisSha:hash(c(inputs)),required:b.items.map(i=>[i.key,i.proof]).sort((a,b)=>a[0].localeCompare(b[0])),
   manifest:{components:Object.fromEntries(Object.entries(schema).map(([k,s])=>[k,{schema:s,confirmed:true,asOf:d}]))},inputs,genesis:true};
 },verifyDailyWork:(w,b)=>b.items.every(i=>i.state==='VERIFIED')&&w.required.length===b.items.length,verifyNoPositions:()=>true},cfg);
 const raw=ctx._makeC46RawBackup734_({...f.io,canBackup:()=>true,readExternal:r=>ext.get(r.sha),
  verifyExternalBatch:rs=>rs.filter(r=>ext.has(r.sha)),ensureExternalBatch:(pairs,canWrite)=>pairs.map(x=>{assert.ok(canWrite());ext.set(x.ref.sha,x.text);externalWrites++;return {...x,verified:true}})},cfg);
 Object.assign(f.io,{dailyProjection:daily.project,verifyDailyProjection:daily.verify,rawBackup:raw.copy,verifyRawBackup:raw.verify,
  financeWork:b=>{financeCalls++;return financeReady?{workSha:hash(c([b.date,b.planSha])),date:b.date}:null}});
 const engine=ctx._makeC45Unified734_(f.io,cfg,f.rt),spec=(d=f.d,r='common')=>({...f.spec(0,r),date:d,sourceDate:d,asset:'005930',classId:'005930'}),
  plan=(d=f.d,r='common',gen=1,prior=null,reuseKeys=[])=>{const p={...f.plan([spec(d,r)],gen,prior),date:d,reuseKeys};p.planSha=engine.identity(p);return p};
 return {...f,index,engine,cfg,raw,ext,plan,spec,root:()=>root,day:(d=f.d)=>JSON.parse(f.io.readLocal(index.readPointer(d))).body,
  metrics:()=>({rootWrites,financeCalls,externalWrites}),ready:()=>financeReady=true,
  read:()=>ctx._makeC46ReadApi734_({hash,authenticate:t=>t==='token',readLatestDaily:index.readLatestDaily,readLocal:f.io.readLocal},cfg)};
}
test('C46 complete source evidence permits exact current valuation while cumulative finance waits',()=>{
 const f=c46IndexedFixture(),old=f.plan(f.d,'old');f.engine.register(f.g,old);f.io.verifyQuery=s=>s.route!=='old';
 f.engine.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,0);
 f.advance(86400000);const d='2026-12-31',newer=f.plan(d,'new');f.engine.register(f.g,newer);f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 assert.equal(f.stats.query,1);assert.equal(f.stats.headWrites,0);assert.equal(f.day(d).valuation.status,'VERIFIED');assert.equal(f.day(d).finance.status,'READY');
 const view=f.read().request({token:'token',action:'LATEST'});assert.equal(view.view.date,d);assert.equal(view.view.valuation.value,240);assert.equal(view.view.valuation.pnl,40);
 assert.equal(f.index.financeFrontier(),f.d);assert.equal(f.engine.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');
});
test('C46 unchanged finance prerequisite does not repeatedly read or calculate',()=>{
 const f=c46IndexedFixture();f.engine.register(f.g,f.plan());f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 assert.equal(f.day().finance.status,'WAIT_UNTIL');const n=f.metrics().financeCalls,reads=f.stats.reads;
 for(let i=0;i<5;i++){f.advance(60000);assert.equal(f.engine.run(f.g,{role:'DISPATCH'},f.deadline()).status,'IDLE');}
 assert.equal(f.metrics().financeCalls,n);assert.equal(f.stats.reads,reads);assert.equal(f.stats.query,1);
 f.ready();f.advance(900000);f.engine.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.headWrites,1);
});
test('C46 pending RAW backup completes independently and exact original bytes restore before finance',()=>{
 const f=c46IndexedFixture();f.engine.register(f.g,f.plan());f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 assert.equal(f.stats.headWrites,0);assert.equal(f.day().rawJobs.length,1);assert.equal(f.day().rawJobs[0].status,'READY');
 const b=f.engine.run(f.g,{role:'BACKUP'},f.deadline());assert.equal(b.raw.copied,1);assert.equal(f.stats.headWrites,0);
 const j=f.day().rawJobs[0];assert.equal(j.status,'VERIFIED');assert.equal(f.raw.restore(j.ref).raw.text,'official 005930');
 const n=f.metrics().externalWrites;f.engine.run(f.g,{role:'BACKUP'},f.deadline());assert.equal(f.metrics().externalWrites,n);
});
test('C46 past valuation repair never replaces newer daily view and stale cache invalidates',()=>{
 const f=c46IndexedFixture(),p=f.plan();f.engine.register(f.g,p);f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 const first=f.read().request({token:'token',action:'LATEST'});
 const revised=f.plan(f.d,'common',2,p.planSha,[f.engine.key(p.specs[0])]);f.engine.register(f.g,revised);
 const stale=f.read().request({token:'token',action:'LATEST',knownSha:first.sha});assert.equal(stale.status,'STALE');assert.notEqual(stale.sha,first.sha);
 f.engine.run(f.g,{role:'DISPATCH'},f.deadline());f.advance(86400000);const d='2026-12-31',p2=f.plan(d,'new');f.engine.register(f.g,p2);f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 const latest=f.read().request({token:'token',action:'LATEST'});assert.equal(latest.view.date,d);
 const p3=f.plan(f.d,'common',3,revised.planSha,[f.engine.key(revised.specs[0])]);f.engine.register(f.g,p3);f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 assert.equal(f.read().request({token:'token',action:'LATEST'}).view.date,d);
});
test('C46 candidate run lease fences overlapping dispatch and requires prior closure',()=>{
 const f=c45PhysicalFixture();f.cfg.integration='C46';let closed=false;f.io.verifyRunPermit=()=>true;f.io.verifyRunClosed=()=>closed;
 const api=ctx._makeC45PhysicalPersistence734_(f.io,f.cfg),event={role:'DISPATCH',triggerUid:'dispatch'},start=f.io.now();
 const deadline=()=>({hardEnd:f.io.now()+60000,claimUntil:f.io.now()+60000,leaseUntil:f.io.now()+60000,saveReserveMs:10000});
 const first=api.claimRun(event,deadline());assert.ok(first);assert.equal(api.claimRun(event,deadline()),null);
 f.advance(61000);assert.equal(api.claimRun(event,deadline()),null);closed=true;
 const next=api.claimRun(event,deadline());assert.ok(next);assert.notEqual(first.token,next.token);assert.equal(api.releaseRun(event,first,deadline()),false);
 assert.equal(api.releaseRun(event,next,deadline()),true);assert.ok(api.claimRun(event,deadline()));
});
test('C46 pending plan draft replacement uses admitted and queued generation, not duplicate generation',()=>{
 const f=c45IssuerFixture(),epoch='candidate_C45_test_123456',start=f.io.now(),event={role:'DISPATCH',triggerUid:'dispatch'},g=f.g;
 let state=null,stamp=hash('ledger1'),held=true,admitted=[];
 const p={verified:true,sha:hash('policy-queue-recover'),from:start-1000,until:start+3*86400000,roles:{dispatch:'dispatch',backup:'backup'},planRetryMs:60000,renewLeadMs:3600000};
 const lease={refSha:hash('lease'),policySha:p.sha,until:start+6*3600000,renewAt:start+5*3600000};
 const engine={...f.api,register(grant,plan){admitted.push(plan.generation);return held?{status:'RECONCILE'}:f.api.register(grant,plan)}};
 const ctrl=ctx._makeC45AutonomousControl734_({hash,bytes:s=>Buffer.byteLength(s),now:f.io.now,readControl:()=>clone(state),casControl:(a,b)=>{if(c(a)!==c(state))return false;state=clone(b);return true},
  readPolicy:()=>p,verifyPolicy:()=>true,resolveGrant:()=>g,verifyGrant:()=>true,renewGrant:()=>null,verifyRenewal:()=>false,readInputStamp:()=>stamp,
  preparePlans:f.issuer.preparePlans,verifyPlanBatch:f.issuer.verifyPlanBatch,ensureLocal:f.io.ensureLocal,readLocal:f.io.readLocal,verifySeed:()=>true},{scope:'C45_ISOLATED734',epoch,integration:'C46'},engine);
 assert.equal(ctrl.initialize({policySha:p.sha,lease,inputStamp:stamp,cursor:null,nextPlanAt:start,queue:null,queueDue:Number.MAX_SAFE_INTEGER},p,event),true);
 ctrl.tick(event,f.deadline());const q1=JSON.parse(f.io.readLocal(state.queue)).body.entries[0];assert.equal(q1.generation,1);
 stamp=hash('ledger2');f.advance(1000);held=false;ctrl.tick(event,f.deadline());assert.equal(state.queue,null);eq(admitted,[1,2]);assert.equal(f.day().generation,2);
});

test('C46 migration rejects omitted active RAW or valuation totals even with permissive external seed verifier',()=>{
 const f=c45Fixture(),epoch='candidate_C45_test_123456';let root=null;
 const index=ctx._makeC45IndexedState734_({...f.io,readRoot:()=>root,casRoot:(a,b)=>{root=b;return true},verifySeed:()=>true},{scope:'C45_ISOLATED734',epoch,integration:'C46'});
 assert.equal(index.initialize(f.g,{schema:'C45_MIGRATION_V1',integration:'C46',pendingCount:0,rawCount:1,months:[],activeRawJobs:1,activeRawPending:0,activeValuationPending:0}),false);
 assert.equal(root,null);
});
function c46PreflightFixture(cfg,now,seedSha=hash('seed'),policy=null){
 const n=now(),next=policy?.roles??{dispatch:'D',backup:'B'},old={...next,control:'legacy-control'};
 let calls=0,currentCalls=0,drift=false,drained=true,active=1,prepared=true;
 const v={projectId:cfg.projectId,candidateEpoch:cfg.epoch,candidateSha:cfg.candidateSha,oldSourceSha:hash('old-source'),
  oldHeadSha:hash('old-head'),sourceGeneration:16,roles:{old,next,retire:[old.control]},activeWriterCount:1,oldDrained:true,pendingAttempts:0,
  migration:{schema:'C46_MIGRATION_PROOF_V1',pendingCount:0,rawCount:0,rawPendingCount:0,seedSha,
   lineageAudit:{schema:'C46_LINEAGE_COVERAGE_V1',inventorySha:hash('inventory'),verifierSha:hash('verifier'),coverageSha:hash('coverage'),total:3,verified:3,blocked:0,waiting:0},
   ...Object.fromEntries(['pendingSha','rawSha','financeSha','backupSha','displaySha'].map(k=>[k,hash(k)]))},
  policy:{sha:policy?.sha??hash('policy'),from:policy?.from??n-1000,until:policy?.until??n+1000,projectId:cfg.projectId,epoch:cfg.epoch,roles:next},
  demand:{sha:hash('exact-demand'),keys:['NH','NAV']},contracts:['NH','NAV'].map(key=>({key,contractSha:hash(key),calendarSha:hash(key+'calendar')})),
  connectionSha:hash('connection'),rollbackSha:hash('rollback')};
 const host={verifyPreflight:(x,b)=>{calls++;return {verified:true,readOnly:true,subjectSha:b.subjectSha,proofSha:hash(c(['proof',b.subjectSha])),
  checkedAt:now(),validUntil:x.policy.until,sections:['ACTUAL_READ','HISTORICAL_LINEAGE','CONTRACTS','CONNECTION','RECOVERY','AUTHORITY']}},
 verifyCurrent:(r,phase,expected)=>{currentCalls++;return {verified:true,readOnly:true,anchorSha:drift?hash('changed'):r.binding.anchorSha,
  immutableSha:r.binding.immutableSha,proofSha:r.proofSha,seedSha:r.binding.seedSha,policySha:r.binding.policySha,connectionSha:r.binding.connectionSha,rollbackSha:r.binding.rollbackSha,prepared,preparedSeedSha:r.binding.seedSha,preparedSha:hash('real inactive fingerprint'),
  leaseRefSha:expected.leaseRefSha,leaseUntil:expected.leaseUntil,leaseRenewAt:expected.leaseRenewAt,checkedAt:now(),activeWriterCount:active,oldDrained:drained,pendingAttempts:drained?0:1}}};
 const review=ctx._makeC46TransitionReview734_({...host,hash,now},cfg),expected={candidateSha:cfg.candidateSha,seedSha,policySha:v.policy.sha,leaseRefSha:hash('lease'),leaseUntil:v.policy.until,leaseRenewAt:v.policy.until-100};
 return {v,host,review,expected,counts:()=>[calls,currentCalls],drift:()=>drift=true,drain:x=>drained=x,writers:x=>active=x,prepared:x=>prepared=x};
}
test('C46 read-only preflight holds legacy 3 role policy and cannot authorize cutover',()=>{
 const cfg={integration:'C46',epoch:'candidate_C45_test_123456',projectId:'project',candidateSha:hash('candidate')},n=Date.parse('2026-12-31T00:00:00Z');
 const f=c46PreflightFixture(cfg,()=>n),v=f.v,r=f.review;
 const held=r.review({...v,policy:{...v.policy,roles:v.roles.old}});assert.equal(held.status,'HELD');assert.ok(held.missing.includes('AUTHORITY'));
 const incomplete=r.review({...v,migration:{...v.migration,lineageAudit:{...v.migration.lineageAudit,verified:2,blocked:1}}});assert.ok(incomplete.missing.includes('HISTORICAL_LINEAGE'));
 const noAudit=r.review({...v,migration:{...v.migration,lineageAudit:undefined}});assert.ok(noAudit.missing.includes('HISTORICAL_LINEAGE'));
 const noContracts=r.review({...v,contracts:[]});assert.ok(noContracts.missing.includes('CONTRACTS'));eq(f.counts(),[0,0]);
 const ready=r.review(v);assert.equal(ready.status,'READY_FOR_SEPARATE_APPROVAL');assert.equal(ready.readOnly,true);assert.equal(ready.activationAuthorized,false);
 const drift=r.review({...v,activeWriterCount:2});assert.ok(drift.missing.includes('WRITER_DRAIN'));eq(f.counts(),[1,0]);
});
test('C46 preflight receipt binds candidate, exact old source, seed, demand and rollback in one proof',()=>{
 const cfg={integration:'C46',epoch:'candidate_C45_test_123456',projectId:'project',candidateSha:hash('candidate')},n=Date.parse('2026-12-31T00:00:00Z');
 const f=c46PreflightFixture(cfg,()=>n),r=f.review,v=f.v,one=r.review(v);
 const two=r.review({...v,oldSourceSha:hash('different original')});
 assert.notEqual(one.reviewSha,two.reviewSha);assert.notEqual(one.binding.anchorSha,two.binding.anchorSha);
 const three=r.review({...v,rollbackSha:hash('different rollback')});assert.notEqual(one.binding.immutableSha,three.binding.immutableSha);
 const wrong=r.recheck(one,'PREPARE',{...f.expected,seedSha:hash('different seed')});assert.equal(wrong.status,'HELD');eq(f.counts(),[3,0]);
 const altered={...one,binding:{...one.binding,anchorSha:hash('fabricated anchor')}};assert.equal(r.recheck(altered,'CUTOVER',f.expected).status,'HELD');eq(f.counts(),[3,0]);
});
test('C46 shared preflight permits inactive preparation, not a live cutover until exact writer drain',()=>{
 const cfg={integration:'C46',epoch:'candidate_C45_test_123456',projectId:'project',candidateSha:hash('candidate')};let n=Date.parse('2026-12-31T00:00:00Z');
 const f=c46PreflightFixture(cfg,()=>n);f.drain(false);const receipt=f.review.review({...f.v,oldDrained:false,pendingAttempts:1});
 assert.equal(receipt.status,'READY_FOR_PREPARE');assert.equal(f.review.recheck(receipt,'PREPARE',f.expected).status,'READY_FOR_PREPARE');
 const held=f.review.recheck(receipt,'CUTOVER',f.expected);assert.ok(held.missing.includes('WRITER_DRAIN'));
 f.drain(true);f.prepared(false);assert.ok(f.review.recheck(receipt,'CUTOVER',f.expected).missing.includes('INACTIVE_PREPARATION'));f.prepared(true);const ready=f.review.recheck(receipt,'CUTOVER',f.expected);assert.equal(ready.status,'READY_FOR_SEPARATE_APPROVAL');assert.equal(ready.activationAuthorized,false);eq(f.counts(),[1,4]);
 f.drift();assert.ok(f.review.recheck(receipt,'CUTOVER',f.expected).missing.includes('CURRENT_DRIFT'));
 n+=1001;assert.ok(f.review.recheck(receipt,'CUTOVER',f.expected).missing.includes('BINDING_OR_EXPIRY'));eq(f.counts(),[1,5]);
});
test('C46 routine lease renewal reuses immutable preflight but exact live lease must verify',()=>{
 const cfg={integration:'C46',epoch:'candidate_C45_test_123456',projectId:'project',candidateSha:hash('candidate')},n=100000;
 const seed={schema:'C45_MIGRATION_V1',pendingSha:hash('pending'),financeSha:hash('finance'),control:{policySha:hash('policy'),lease:{refSha:hash('old lease'),until:n+500},cursor:null,queue:null}};
 const next={...seed,control:{...seed.control,lease:{refSha:hash('new lease'),until:n+900}}};
 const seedSha=ctx._c46PreflightSeedSha734_(seed,hash);assert.equal(seedSha,ctx._c46PreflightSeedSha734_(next,hash));
 assert.notEqual(seedSha,ctx._c46PreflightSeedSha734_({...next,pendingSha:hash('changed pending')},hash));
 const f=c46PreflightFixture(cfg,()=>n,seedSha),receipt=f.review.review(f.v);
 const renewed={...f.expected,leaseRefSha:next.control.lease.refSha,leaseUntil:next.control.lease.until,leaseRenewAt:next.control.lease.until-100};
 assert.equal(f.review.recheck(receipt,'PREPARE',renewed).status,'READY_FOR_PREPARE');eq(f.counts(),[1,1]);
 const invalid={...renewed,leaseRefSha:undefined};assert.equal(f.review.recheck(receipt,'PREPARE',invalid).status,'HELD');eq(f.counts(),[1,1]);
 const badHost={...f.host,verifyCurrent:(r,p,e)=>({...f.host.verifyCurrent(r,p,e),leaseUntil:n})};const check=ctx._makeC46TransitionReview734_({...badHost,hash,now:()=>n},cfg);
 assert.ok(check.recheck(receipt,'PREPARE',renewed).missing.includes('CURRENT_DRIFT'));
});

test('C46 bound physical candidate composes raw, daily valuation, existing packed finance, lease and authenticated view',()=>{
 const f=c45PhysicalFixture();f.cfg.integration='C46';f.cfg.projectId='project';f.cfg.candidateSha=hash('candidate');f.io.verifyRunPermit=()=>true;f.io.verifyRunClosed=()=>true;f.io.verifyCaptureIntentWriter=()=>true;const date=f.spec.date,stamp=hash('ledger-root'),start=f.io.now(),g=f.g,event={role:'DISPATCH',triggerUid:'control'};
 let head=null,net=0,commits=0,backup=[];const p={verified:true,sha:hash('policy'),from:start-1000,until:start+3*86400000,roles:{dispatch:'control',backup:'backup'},planRetryMs:60000,renewLeadMs:3600000};
 const lease={refSha:hash('lease'),policySha:p.sha,until:start+6*3600000,renewAt:start+5*3600000};
 f.io.verifyControlWrite=(p,e)=>e.triggerUid==='control';
 const external=new Map();const persist={...f.io,...f.api,beginInvocation(){},readExternal:r=>external.get(r.sha),verifyExternalBatch:rs=>rs.filter(r=>external.has(r.sha)),ensureExternalBatch:(pairs,permit)=>pairs.map(x=>{assert.ok(permit());external.set(x.ref.sha,x.text);return {...x,verified:true}})};
 const host={verifySeed:()=>true,verifyIndexSeed:()=>true,verifyPlan:()=>true,verifyRouteRecovery:()=>false,
  verifyPreparedIndex:()=>true,verifyPreparedControl:()=>true,verifyInputContinuity:()=>false,findVerifiedMember:()=>null,verifyMember:()=>false,resolveRawRef:()=>null,
  financeWork:b=>{
   const values={},refs=[];for(const i of b.items){const r=JSON.parse(persist.readLocal(i.proof)).body;values[i.spec.asset]=r.receipts[0].value;refs.push(i.proof,...r.packs)}
   const inputs={ledger:[[date,'buy','','Domestic','005930',2,100,'주식','',0,'','','','trade-physical-1'],[date,'buy','','Fund','F00001',1,100,'펀드','',0,'','','','trade-physical-2']],
    nav:[[date,'F00001','Fund',values.F00001,date,1000,values.F00001,'','HANWHA_2045_CRPE']],fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',date,1000]],
    closingPrices:[[date,'005930','Domestic',values['005930'],'','NH_CLOSE']],fx:[],referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}};
   return {status:'READY',scope:'C4_ISOLATED734',verified:true,date,base:clone(head),migration:!head,workSha:hash(c([b.planSha,refs])),sourceRefs:refs,changes:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{schema:schema[k],asOf:date,data:v}]))};
  },verifyFinanceWork:(w,b)=>w.sourceRefs.length===4&&b.items.every(i=>i.state==='VERIFIED'),finishFinance:(r,w)=>c(r.head)===c(head)&&JSON.parse(persist.readLocal(head)).body.workSha===w.workSha,
  financialPorts:{readHead:()=>clone(head),verifyWork:w=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),readHistoricalNavGroups:()=>({verified:true,refs:[]}),
   commitHead:(a,b,o)=>{if(c(a)!==c(head))return false;head=clone(b);commits++;backup.push(o.backup);return true},nextBackup:()=>null,verifyExternalBatch:()=>[],ensureExternal:()=>null,readExternal:()=>null,commitBackup:()=>false,verifyRestoreManifest:()=>false},
  planPorts:{readSchedule:ctx=>({status:'READY',cursorFrom:ctx.cursor,cursorTo:date,dates:[date],nextCheck:start+86400000,scheduleSha:hash('day')}),
   verifySchedule:()=>true,readDemand:(d,inputStamp)=>({verified:true,date:d,inputStamp,demandSha:hash('demand'),financeVersion:hash('calc'),requirements:[{asset:'005930',classId:'005930',currency:'KRW'},{asset:'F00001',classId:'HANWHA_2045_CRPE',currency:'KRW'}]}),verifyDemand:()=>true,
   resolveContract:(x,d)=>({verified:true,...x,date:d,sourceDate:d,source:x.asset==='005930'?'NH':'KOFIA',route:x.asset==='005930'?'nh':'nav',contractSha:hash(x.asset+'contract'),calendarSha:hash('calendar'),authorityGeneration:hash('scope'),session:'OPEN',firstDue:start-1000,retryMs:1000,costMs:1000}),
   verifyContract:()=>true,readDate:()=>null,verifyReuse:()=>false,verifyBatchProof:()=>true},
  controlPorts:{readPolicy:()=>p,verifyPolicy:()=>true,resolveGrant:()=>g,verifyGrant:()=>true,renewGrant:()=>null,verifyRenewal:()=>false,readInputStamp:()=>stamp,verifySeed:()=>true},
  sourcePorts:{verifyQueryContract:()=>true,mapReviewedSpec:s=>({verified:true,classId:s.classId,spec:{...s,key:hash(c([s.asset,s.source,s.date]))}}),verifyBatchScope:(m,o,g,ctx,end)=>({verified:true,until:end}),
   sourcePort:{batch(ss,end,consume){consume(ss,s=>{net++;return {status:200,value:s.asset==='005930'?120:110}})}},
   parseExact:(s,r)=>{const text=c({asset:s.asset,date:s.date,value:r.value});return {verified:true,asset:s.asset,source:s.source,classId:s.classId,date:s.date,sourceDate:s.sourceDate,contractSha:s.contractSha,calendarSha:s.calendarSha,observedAt:f.io.now(),rawSha:hash(text),encoding:'utf8',text,receipt:{value:r.value}}},verifyParsed:()=>true}};
 host.verifyRunPermit=f.io.verifyRunPermit;host.verifyRunClosed=f.io.verifyRunClosed;host.verifyCaptureIntentWriter=f.io.verifyCaptureIntentWriter;
 host.c46Ports={canBackup:()=>true,verifyRestorePermit:()=>true,verifyDailyWork:()=>true,verifyNoPositions:()=>false,
  dailyWork(b,g,x){const w=host.financeWork(b);return {status:'READY',date:b.date,inputStamp:x.currentInputStamp,planSha:b.planSha,basisSha:hash(c(w.changes)),
   required:b.items.map(i=>[i.key,i.proof]).sort((a,b)=>a[0].localeCompare(b[0])),manifest:{components:Object.fromEntries(Object.entries(w.changes).map(([k,v])=>[k,{...v,confirmed:true}]))},
   inputs:Object.fromEntries(Object.entries(w.changes).map(([k,v])=>[k,v.data])),genesis:true};}};
 const seed={schema:'C45_MIGRATION_V1',pendingCount:0,rawCount:0,pendingSha:hash('pending'),rawSha:hash('raw'),financeSha:hash('finance'),backupSha:hash('backup'),displaySha:hash('display'),months:[],integration:'C46',activeRawJobs:0,activeRawPending:0,activeValuationPending:0,
  control:{policySha:p.sha,lease,inputStamp:stamp,cursor:null,nextPlanAt:start,queue:null,queueDue:Number.MAX_SAFE_INTEGER}};
 const common=c46OwnerAdapterFixture(f.cfg,f.io.now(),ctx._c46PreflightSeedSha734_(seed,hash),p,seed);
 common.live.lease={refSha:lease.refSha,until:lease.until,renewAt:lease.renewAt};
 host.ownerPreflightPorts=common.io;
 const proofSeen=[];host.verifySeed=(_s,_g,proof)=>{proofSeen.push(proof.reviewSha);return true};host.verifyIndexSeed=(_s,_g,proof)=>{proofSeen.push(proof.reviewSha);return true};
 host.controlPorts.verifySeed=(_s,_p,_e,proof)=>{proofSeen.push(proof.reviewSha);return true};
 const bound=ctx._makeC45BoundCandidate734_(f.cfg,host,persist);
 assert.equal(bound.prepare(g,seed,p,event).status,'BLOCKED');assert.equal(bound.index.readGate(),null);
 const prepared=bound.prepareVerified(g,seed,p,event,common.v),receipt=prepared.receipt;assert.equal(receipt.status,'READY_FOR_SEPARATE_APPROVAL');
 assert.equal(prepared.status,'PREPARED');assert.equal(proofSeen.length,3);assert.ok(proofSeen.every(x=>x===receipt.reviewSha));
 eq(common.counts,{capture:1,evidence:1,current:1});
 const restarted=ctx._makeC45BoundCandidate734_(f.cfg,host,persist);
 assert.equal(restarted.checkCutover(receipt,seed,p).status,'READY_FOR_SEPARATE_APPROVAL');
 eq(common.counts,{capture:1,evidence:1,current:2});
 assert.equal(restarted.checkCutover(receipt,seed,p).activationAuthorized,false);
 const deadline={hardEnd:start+60000,claimUntil:start+60000,leaseUntil:start+60000,saveReserveMs:10000,financeCostMs:1000};
 const run=bound.tick(event,deadline);assert.equal(run.status,'CONTROLLED');assert.equal(net,2);assert.equal(commits,1);assert.equal(backup.length,1);
 const reader=ctx._makeC4ReadApi734_({hash,authenticate:t=>t==='private',readHead:()=>head,readLocal:persist.readLocal,readMonthPointer:()=>null,readDividendsMonth:()=>null},{epoch:f.cfg.epoch});
 const view=reader.request({token:'private',action:'LATEST'});assert.equal(view.view.latest.value,350);assert.equal(view.view.latest.pnl,50);
 const latest=bound.reader(t=>t==='private').request({token:'private',action:'LATEST'});assert.equal(latest.view.valuation.value,350);assert.equal(latest.view.valuation.pnl,50);
 const raw=bound.tick({role:'BACKUP',triggerUid:'backup'},deadline);assert.equal(raw.raw.copied,2);
 const day=JSON.parse(persist.readLocal(bound.index.readPointer(date))).body;assert.ok(day.rawJobs.every(j=>j.status==='VERIFIED'));assert.equal(bound.restoreRaw(day.rawJobs[0].ref,{}).verified,true);
 bound.tick(event,deadline);assert.equal(net,2);assert.equal(commits,1);
 assert.equal(bound.index.readPreflightProof(receipt.proofSha).body.pairSha,seed.pairSha);
});

test('C46 capture locator precedes RAW and exact recovery never repeats provider after receipt write loss',()=>{
 const f=c46IndexedFixture();f.engine.register(f.g,f.plan());
 const old=f.io.ensureLocal;let failed=false;f.io.ensureLocal=(r,t)=>{if(r.kind==='rawReceiptSet'&&!failed){failed=true;throw Error('LOST_RECEIPT_WRITE')}return old(r,t)};
 f.engine.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,1);assert.equal(f.stats.rawWrites,1);assert.equal(f.day().items[0].state,'RECONCILE');
 f.advance(61000);f.engine.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(f.stats.query,1);assert.equal(f.stats.rawWrites,1);
 assert.equal(f.day().items[0].state,'VERIFIED');assert.equal(f.day().rawJobs.length,1);
});
test('C46 physical deterministic locator survives lost create ACK and restores previously written RAW without receipt marker',()=>{
 const f=c45PhysicalFixture();f.cfg.integration='C46';f.io.verifyCaptureIntentWriter=()=>true;
 const api=ctx._makeC45PhysicalPersistence734_(f.io,f.cfg),p=f.packet(),q=JSON.parse(f.io.readLocal(p.receipt)).body;
 const intent={key:p.key,sourceDate:p.sourceDate,planGeneration:p.planGeneration,observation:q.receipts[0],manifest:q.manifest,manifestSha:q.manifestSha,refs:q.packs.map(r=>({kind:r.kind,sha:r.sha}))};
 const raw=f.data.get(p.pack.id);f.data.delete(p.receipt.id);f.files.delete(p.receipt.id);
 f.data.delete(p.pack.id);f.files.delete(p.pack.id);
 f.lost();assert.equal(api.saveCaptureIntent(p.id,intent,f.g,f.context),true);assert.equal(f.stats.creates,1);
 const a={id:p.id,expires:f.io.now()+1000},s={...f.spec,firstDue:f.io.now()-1000};
 let found=api.readAttempt(p.id,f.g,f.context);assert.equal(found.status,'CAPTURE');
 assert.equal(api.recoverCapture(found,a,s,f.g,f.context).status,'UNKNOWN');
 f.io.ensureLocal({kind:p.pack.kind,sha:p.pack.sha},raw);
 api.clearAttemptLookups();found=api.readAttempt(p.id,f.g,f.context);
 const r=api.recoverCapture(found,a,s,f.g,f.context);assert.equal(r.verified,true);assert.equal(r.receipt.sha,p.receipt.sha);assert.equal(f.stats.creates,1);
 assert.equal(hash(f.io.readLocal(r.receipt)),p.receipt.sha);
});
test('C46 capture incomplete only retries after complete exact absence and independently closed lease',()=>{
 const f=c45PhysicalFixture();f.cfg.integration='C46';f.io.verifyCaptureIntentWriter=()=>true;
 const api=ctx._makeC45PhysicalPersistence734_(f.io,f.cfg),p=f.packet(),q=JSON.parse(f.io.readLocal(p.receipt)).body;
 const intent={key:p.key,sourceDate:p.sourceDate,planGeneration:p.planGeneration,observation:q.receipts[0],manifest:q.manifest,manifestSha:q.manifestSha,refs:q.packs.map(r=>({kind:r.kind,sha:r.sha}))};
 f.data.delete(p.pack.id);f.files.delete(p.pack.id);assert.equal(api.saveCaptureIntent(p.id,intent,f.g,f.context),true);
 const a={id:p.id,expires:f.io.now()+1000},s={...f.spec,firstDue:f.io.now()-1000};
 f.advance(2000);let found=api.readAttempt(p.id,f.g,f.context);assert.equal(api.recoverCapture(found,a,s,f.g,f.context).status,'UNKNOWN');
 f.close();found=api.readAttempt(p.id,f.g,f.context);const r=api.recoverCapture(found,a,s,f.g,f.context);
 assert.equal(r.status,'INCOMPLETE');assert.equal(r.absenceVerified,true);
 f.incomplete();found=api.readAttempt(p.id,f.g,f.context);assert.equal(found.status,'UNKNOWN');
});

function c46LineageFixture(){
 const type=['FINANCE','RAW','HISTORY'],versions=type.map((l,i)=>({id:'original-'+i,version:'v1',dependencySha:hash(l+'-deps')}));
 const source={sourceGeneration:14,manifestSha:hash('original-gen14')},archiveRef={id:'archive',sha:hash('archive')},p={proofSha:hash('continuity'),source,archiveSha:archiveRef.sha};
 const record={kind:'joint-cash-evidence-734',date:'2026-12-28',source,continuity:p,closeoutArchive:{source,archiveRef},proofs:{}};
 for(const kind of ['ledger','fundUnits','referenceData']){
  const refs=[archiveRef],proofSha=hash(c({kind,date:record.date,source,refs,continuitySha:p.proofSha}));
  record.proofs[kind]={kind,date:record.date,status:'UNCHANGED_VERIFIED',refs,proofSha};
 }
 record.proofs.ledger.proofSha=hash('wrong digest');
 const texts=[c({generation:16,archive:'finance'}),c({generation:14,raw:'original'}),c(record)];
 const refs=type.map((lane,i)=>({lane,id:versions[i].id,name:'original-'+i+'.json',sha:hash(texts[i]),sourceGeneration:i===0?16:14,sourceSha:hash(i===0?'head16':'original-gen14')}));
 const inventory={schema:'C46_LINEAGE_PAGE_V1',page:'2026-12',refs};let calls=0,allowReuse=true,failRead=false,wrongSource=false,wrongVersion=false;
 const io={hash,verifyInventory:()=>true,verifyPrior:()=>allowReuse,versions:()=>clone(versions),
  readExact:(r,v)=>{calls++;if(failRead&&r.lane==='RAW')throw Error('transient');return {id:r.id,name:r.name,version:wrongVersion?'drift':v,text:texts[refs.indexOf(r)]}},
  verifyOriginal:(r,_text,context)=>r.lane==='HISTORY'?{verified:false,deterministic:'LOCAL_DIGEST',dependencySha:context.dependencySha}:
   {verified:true,readOnly:true,sourceGeneration:wrongSource?17:r.sourceGeneration,sourceSha:r.sourceSha,proofSha:hash(r.sha+'restore'),dependencySha:context.dependencySha}};
 const cfg={integration:'C46',verifierSha:hash('proof-schema')},api=ctx._makeC46LineageAudit734_(io,cfg);
 return {api,inventory,versions,record,io,cfg,calls:()=>calls,noReuse:()=>{allowReuse=false},fail:()=>{failRead=true},badSource:()=>{wrongSource=true},badVersion:()=>{wrongVersion=true}};
}
test('C46 unified lineage keeps finance and RAW proof while historical component mismatch is not completion',()=>{
 const f=c46LineageFixture(),r=f.api.audit(f.inventory);
 assert.equal(r.reads,3);assert.equal(r.receipt.complete,false);assert.equal(r.receipt.counts.FINANCE.verified,1);
 assert.equal(r.receipt.counts.RAW.verified,1);assert.equal(r.receipt.counts.HISTORY.blocked,1);
 assert.equal(r.receipt.entries[2].diagnostic.components[0].kind,'ledger');
 assert.equal(r.receipt.entries[2].diagnostic.components[0].reason,'COMPONENT_DIGEST');
 const again=f.api.audit(f.inventory,r.receipt);assert.equal(again.reads,0);assert.equal(again.reused,3);assert.equal(again.receipt.complete,false);
 f.versions[1].dependencySha=hash('changed archive dependency');
 const changed=f.api.audit(f.inventory,again.receipt);assert.equal(changed.reads,1);assert.equal(changed.reused,2);
});
test('C46 lineage refuses unverified prior, changed verifier, source or external version',()=>{
 const f=c46LineageFixture(),r=f.api.audit(f.inventory);f.noReuse();assert.equal(f.api.audit(f.inventory,r.receipt).reads,3);
 const fresh=ctx._makeC46LineageAudit734_(f.io,{...f.cfg,verifierSha:hash('new verifier')});assert.equal(fresh.audit(f.inventory,r.receipt).reads,3);
 f.badSource();let result=f.api.audit(f.inventory);assert.equal(result.receipt.counts.FINANCE.waiting,1);assert.equal(result.receipt.counts.RAW.waiting,1);
 f.badVersion();result=f.api.audit(f.inventory);assert.equal(result.receipt.counts.HISTORY.waiting,1);assert.equal(result.receipt.complete,false);
});
test('C46 unknown version or transient restore does not block independent lane or cache false completion',()=>{
 const f=c46LineageFixture();f.fail();f.versions[2].version=null;
 const first=f.api.audit(f.inventory);assert.equal(first.receipt.counts.FINANCE.verified,1);assert.equal(first.receipt.counts.RAW.waiting,1);assert.equal(first.receipt.counts.HISTORY.waiting,1);
 const second=f.api.audit(f.inventory,first.receipt);assert.equal(second.reused,1);assert.equal(second.reads,1);
 assert.throws(()=>f.api.audit({...f.inventory,refs:[f.inventory.refs[0],f.inventory.refs[0]]}),/DUPLICATE/);
});
test('C46 historical digest diagnostics preserve historical source and distinguish unsupported schema',()=>{
 const f=c46LineageFixture(),v=f.record,inspect=x=>ctx._c46JointComponentAudit734_(x,hash),q=v.proofs.ledger;
 q.proofSha=hash(c({kind:q.kind,date:v.date,source:v.source,refs:q.refs,continuitySha:v.continuity.proofSha}));
 assert.equal(inspect(v).status,'DIGEST_MATCH_ONLY');
 v.proofs.ledger.rebinding=[];assert.equal(inspect(v).components[0].reason,'SCHEMA_REVIEW');
 delete q.rebinding;v.closeoutArchive.source={sourceGeneration:16,manifestSha:hash('new head')};assert.equal(inspect(v).status,'SOURCE_BINDING');
});

test('C46 shared backup budget counts partial attempts across dates instead of successful copies',()=>{
 const f=c46IndexedFixture();
 for(let i=0;i<2;i++){if(i)f.advance(86400000);const d=i?'2026-12-31':f.d,p=f.plan(d);
  p.specs=[{...f.spec(d),asset:'005930',classId:'005930'},{...f.spec(d),asset:'000660',classId:'000660'}];p.planSha=f.engine.identity(p);
  f.engine.register(f.g,p);f.engine.step(f.g,d,f.deadline());
 }
 let attempted=0;f.io.rawBackup=()=>{attempted++;return {verified:false,progress:null}};
 const z=f.engine.rawBackupStep(f.g,{...f.deadline(),backupLimit:2});
 assert.equal(attempted,2);assert.equal(z.attempted,2);assert.equal(z.copied,0);assert.equal(z.status,'RESUME');
});
test('C46 both backup lanes receive a bounded opportunity and independent failure cannot hide other progress',()=>{
 const f=c46IndexedFixture();f.engine.register(f.g,f.plan());f.engine.step(f.g,f.d,f.deadline());
 let fin=0,raw=0;f.rt.backupStep=(limit,sameRun,budget)=>{fin++;assert.equal(sameRun,true);assert.ok(budget.allow());assert.equal(limit,4);return {status:'RESUME'}};
 f.io.rawBackup=()=>{raw++;f.advance(41000);return {verified:false,progress:null}};
 const z=f.engine.run(f.g,{role:'BACKUP'},f.deadline());assert.equal(fin,1);assert.equal(raw,1);assert.equal(z.financial.status,'RESUME');
 const g=c46IndexedFixture();g.engine.register(g.g,g.plan());g.engine.step(g.g,g.d,g.deadline());
 g.rt.backupStep=()=>{throw Error('C4_STORAGE_HASH')};let count=0;g.io.rawBackup=()=>{count++;return {verified:false}};
 const fail=g.engine.run(g.g,{role:'BACKUP'},g.deadline());assert.equal(fail.financial.status,'HELD');assert.equal(fail.financial.reason,'C4_STORAGE_HASH');assert.equal(count,1);
});
test('C46 over-budget historical work cannot permanently exclude exact latest valuation',()=>{
 const f=c46IndexedFixture();
 for(let i=0;i<32;i++){const d=new Date(Date.parse('2026-11-20T00:00:00Z')+i*86400000).toISOString().slice(0,10);
  const p=f.plan(d,'old'+i);p.specs[0].costMs=90000;p.planSha=f.engine.identity(p);f.engine.register(f.g,p);}
 f.engine.register(f.g,f.plan(f.d,'today'));
 const r=f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 assert.ok(r.out.some(x=>x.date===f.d));assert.equal(f.stats.query,1);assert.equal(f.day().valuation.status,'VERIFIED');
 assert.equal(f.index.financeFrontier(),'2026-11-20');assert.equal(f.stats.headWrites,0);
});
test('C46 latest date reservation retains historical due-order service without extra source requests',()=>{
 const f=c46IndexedFixture();
 for(let i=0;i<3;i++){const d='2026-12-'+(27+i),p=f.plan(d,'old'+i);f.engine.register(f.g,p);}
 f.engine.register(f.g,f.plan(f.d,'today'));
 const a=f.index.dueDates(f.index.readGate(),f.g,3,50000);
 eq(a,[f.d,'2026-12-27','2026-12-28']);
 const z=f.engine.run(f.g,{role:'DISPATCH'},f.deadline());assert.equal(z.out[0].date,f.d);
 assert.equal(f.stats.query,4);assert.equal(f.day().valuation.status,'VERIFIED');
});

test('C46 packed financial backup obeys shared admission and does not advance cursor on budget exhaustion',()=>{
 const f=runtimeFixture(true),machine=ctx._makeC4PackedRuntime734_(f.io,{epoch:'synthetic-c4',requirePhysicalIds:true});
 assert.equal(machine.backupStep(2,true,{allow:()=>false}).reason,'TIME_BUDGET');
 assert.equal(f.stats.externalChecks,0);
 const first=machine.apply(f.req(prev,segment(fixture(),null,prev),{migration:true,seal:true}));
 assert.ok(['COMMITTED','RECONCILED'].includes(first.status));assert.equal(f.queue.length,1);
 const prior=f.stats.externalChecks,result=machine.backupStep(2,true,{allow:()=>f.stats.externalChecks===prior});
 assert.equal(result.reason,'TIME_BUDGET');assert.equal(f.queue[0].cursor,0);assert.equal(f.stats.externalWrites,0);
 const retry=machine.backupStep(2,true,{allow:()=>true});assert.ok(['RESUME','BACKED_UP'].includes(retry.status));assert.ok(f.stats.externalWrites>0);
});

function c46OwnerAdapterFixture(cfg={integration:'C46',epoch:'candidate_C45_test_123456',projectId:'project',candidateSha:hash('candidate')}, initial=10000,seedSha=hash('seed'),policy=null,boundSeed=null,ahead=false){
 let clock=initial, permit=true, verified=true, currentVerified=true, drift=false, still=true;
 const base=c46PreflightFixture(cfg,()=>clock,seedSha,policy),v=base.v,expected=base.expected;
 const source={sourceGeneration:16,manifestSha:v.oldSourceSha},valuationSource=ahead?{sourceGeneration:14,manifestSha:hash('historical14')}:source;
 const cap={kind:'C42_LEGACY_READ_ONLY',readOnly:true,coherent:!ahead,bundle:{generation:16},snapshot:{source:valuationSource,generation:ahead?23:25}};
 cap.basis={source,snapshotSource:valuationSource,head:{revision:40},bundleSha:hash(c(cap.bundle)),snapshotSha:hash(c(cap.snapshot))};
 cap.basisSha=hash(c(cap.basis));v.oldHeadSha=hash(c(cap.basis.head));
 const historical={verified:true,readOnly:true,archiveSha:hash('historical archive'),bundle:{generation:valuationSource.sourceGeneration}};
 const plan={schema:'COMMON_RECONCILIATION_V1',source,valuationSource,pendingSha:v.migration.pendingSha,requiredDates:ahead?['2026-12-24','2026-12-28']:[],pendingDates:ahead?['2026-12-24']:[]};
 const pairIo={hash,manifest:b=>({source:b.generation===16?source:{...valuationSource,sourceGeneration:b.generation}}),verifyHistorical:x=>c(x)===c(historical),
  verifySnapshot:s=>c(s)===c(cap.snapshot),verifyReconciliation:p=>c(p)===c(plan)};
 const pair=ctx._verifyCommonMigrationPair734_(pairIo,cap,historical,plan);
 v.migration.pairSha=pair.proofSha;
 if(boundSeed){boundSeed.pairSha=pair.proofSha;boundSeed.requiredDates=pair.pendingDates;v.migration.seedSha=ctx._c46PreflightSeedSha734_(boundSeed,hash);expected.seedSha=v.migration.seedSha;}
 const b=ctx._c46PreflightBinding734_(v,hash),sections={ACTUAL_READ:b.anchorSha,HISTORICAL_LINEAGE:hash(c(v.migration)),CONTRACTS:hash(c([v.demand,v.contracts.slice().sort((a,b)=>a.key.localeCompare(b.key))])),CONNECTION:v.connectionSha,RECOVERY:v.rollbackSha,AUTHORITY:hash(c(v.policy))};
 const bundle={schema:'C46_OWNER_EVIDENCE_V1',captureSha:cap.basisSha,readOnly:true,projection:clone(v),checkedAt:clock,validUntil:v.policy.until,pairInput:{historical:clone(historical),plan:clone(plan)},
  sections:Object.entries(sections).map(([section,subjectSha])=>({section,subjectSha,proofSha:hash(section+'proof'),verified:true,readOnly:true}))};
 const live={schema:'C46_OWNER_CURRENT_V1',readOnly:true,projection:clone(v),lease:{refSha:expected.leaseRefSha,until:expected.leaseUntil,renewAt:expected.leaseRenewAt},
  prepared:true,preparedSeedSha:expected.seedSha,preparedSha:hash('inactive')};
 const counts={capture:0,evidence:0,current:0};
 const io={...pairIo,hash,now:()=>clock,verifyStoredProof:(p,_r,origin)=>!!origin&&p.pairSha===pair.proofSha&&typeof origin.rootSha==='string',verifyReadPermit:()=>permit,captureRead:()=>{counts.capture++;return clone(cap)},stillCurrent:()=>still,
  readEvidence:()=>{counts.evidence++;return {...clone(bundle),checkedAt:clock}},verifyEvidence:()=>verified,
  readCurrent:()=>{counts.current++;return {...clone(live),checkedAt:clock}},verifyCurrentRead:()=>currentVerified};
 const make=()=>ctx._makeC46TransitionReview734_({...ctx._makeC46OwnerPreflightPorts734_(io,cfg),hash,now:io.now},cfg);
 return {cfg,v,expected,cap,bundle,live,io,counts,pair,plan,historical,make,review:make(),deny:()=>permit=false,unverified:()=>verified=false,currentInvalid:()=>currentVerified=false,headDrift:()=>still=false,advance:n=>clock+=n};
}
test('C46 owner adapter captures actual original once and reuses verified proof for compact current checks',()=>{
 const f=c46OwnerAdapterFixture(),r=f.review.review(f.v);assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');
 assert.equal(f.review.recheck(r,'PREPARE',f.expected).status,'READY_FOR_PREPARE');
 const renewed={...f.expected,leaseRefSha:hash('renewed'),leaseRenewAt:f.expected.leaseRenewAt+1};
 f.live.lease={refSha:renewed.leaseRefSha,until:renewed.leaseUntil,renewAt:renewed.leaseRenewAt};
 assert.equal(f.review.recheck(r,'CUTOVER',renewed).status,'READY_FOR_SEPARATE_APPROVAL');
 eq(f.counts,{capture:1,evidence:1,current:2});
});
test('C46 owner adapter denies missing permit and mismatched original or incomplete section without declaring readiness',()=>{
 const a=c46OwnerAdapterFixture();a.deny();assert.equal(a.review.review(a.v).status,'HELD');eq(a.counts,{capture:0,evidence:0,current:0});
 const b=c46OwnerAdapterFixture();b.cap.basis.source.manifestSha=hash('wrong original');b.cap.basisSha=hash(c(b.cap.basis));assert.equal(b.review.review(b.v).status,'HELD');assert.equal(b.counts.evidence,0);
 const d=c46OwnerAdapterFixture();d.bundle.sections[2].subjectSha=hash('wrong contract');assert.equal(d.review.review(d.v).status,'HELD');
 const e=c46OwnerAdapterFixture();e.unverified();assert.equal(e.review.review(e.v).status,'HELD');
 const g=c46OwnerAdapterFixture();g.headDrift();assert.equal(g.review.review(g.v).status,'HELD');
});
test('C46 owner adapter rejects current connection drift, false readback, forged or unauthenticated receipt',()=>{
 const f=c46OwnerAdapterFixture(),r=f.review.review(f.v);assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');
 f.live.projection.connectionSha=hash('drift');assert.equal(f.review.recheck(r,'CUTOVER',f.expected).status,'HELD');
 f.live.projection.connectionSha=f.v.connectionSha;f.currentInvalid();assert.equal(f.review.recheck(r,'PREPARE',f.expected).status,'HELD');
 const g=c46OwnerAdapterFixture(),rec=g.review.review(g.v),cold=g.make();
 assert.equal(cold.recheck(rec,'PREPARE',g.expected).status,'HELD');eq(g.counts,{capture:1,evidence:1,current:0});
 const {reviewSha,...body}=rec;body.proofSha=hash('forged proof');
 assert.equal(g.review.recheck({...body,reviewSha:hash(c(body))},'PREPARE',g.expected).status,'HELD');assert.equal(g.counts.current,0);
});
test('C46 owner adapter requires actual drain and correct inactive preparation, despite unchanged immutable proof',()=>{
 const f=c46OwnerAdapterFixture(),r=f.review.review(f.v);
 f.live.projection.oldDrained=false;f.live.projection.pendingAttempts=1;
 assert.equal(f.review.recheck(r,'PREPARE',f.expected).status,'READY_FOR_PREPARE');
 assert.equal(f.review.recheck(r,'CUTOVER',f.expected).missing[0],'WRITER_DRAIN');
 f.live.projection.oldDrained=true;f.live.projection.pendingAttempts=0;f.live.prepared=false;
 assert.equal(f.review.recheck(r,'CUTOVER',f.expected).missing[0],'INACTIVE_PREPARATION');
 f.live.prepared=true;assert.equal(f.review.recheck(r,'CUTOVER',f.expected).status,'READY_FOR_SEPARATE_APPROVAL');
 f.advance(1001);assert.equal(f.review.recheck(r,'CUTOVER',f.expected).status,'HELD');
 eq(f.counts,{capture:1,evidence:1,current:4});
});

test('C46 common pair covers source ahead and current without weakening historical identity or exact plan',()=>{
 const cfg={integration:'C46',epoch:'candidate_C45_test_123456',projectId:'project',candidateSha:hash('candidate')};
 const f=c46OwnerAdapterFixture(cfg,10000,hash('seed'),null,null,true);
 const r=f.review.review(f.v);assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');
 assert.equal(f.pair.basis.source.sourceGeneration,16);assert.equal(f.pair.basis.valuationSource.sourceGeneration,14);
 eq(f.pair.pendingDates,['2026-12-24','2026-12-28']);assert.equal(f.pair.confirmedSnapshotUnchanged,true);
 const g=c46OwnerAdapterFixture(cfg,10000,hash('seed'),null,null,true);g.bundle.pairInput.plan.requiredDates=[];
 assert.equal(g.review.review(g.v).status,'HELD');
 const k=c46OwnerAdapterFixture(cfg,10000,hash('seed'),null,null,true);k.bundle.pairInput.historical.bundle.generation=13;
 assert.equal(k.review.review(k.v).status,'HELD');
});
test('C46 common index seed preserves every required work date and stores proof with existing root',()=>{
 const f=c46IndexedFixture(),d=f.d,d2='2026-12-31';
 f.engine.register(f.g,f.plan(d));f.advance(86400000);f.engine.register(f.g,f.plan(d2));
 const i=JSON.parse(f.io.readLocal(f.root().index)).body,refs=i.months.map(x=>x.ref);
 let root=null,writes=0;
 const make=()=>ctx._makeC45IndexedState734_({...f.io,readRoot:()=>clone(root),casRoot:(a,b)=>{if(c(a)!==c(root))return false;root=clone(b);writes++;return true},verifySeed:()=>true},f.cfg);
 const idx=make(),pairSha=hash('pair'),body={schema:'C46_OWNER_PREFLIGHT_PROOF_V1',pairSha,requiredDatesSha:hash(c([d,d2].sort())),subjectSha:hash('subject')},
  cap={proofSha:hash(c(body)),body};
 const seed={schema:'C45_MIGRATION_V1',pendingCount:2,rawCount:0,months:refs,integration:'C46',activeRawJobs:0,activeRawPending:0,activeValuationPending:2,pairSha,requiredDates:[d,d2]};
 assert.equal(idx.initialize(f.g,{...seed,requiredDates:[d]},cap),false);assert.equal(writes,0);
 const missing={...body,requiredDatesSha:hash(c([d,'2027-01-04'].sort()))};
 assert.equal(idx.initialize(f.g,{...seed,requiredDates:[d,'2027-01-04']},{body:missing,proofSha:hash(c(missing))}),false);assert.equal(writes,0);
 assert.equal(idx.initialize(f.g,seed,cap),true);assert.equal(writes,1);
 const restored=make().readPreflightProof(cap.proofSha);eq(restored.body,body);assert.equal(restored.revision,0);
 assert.equal(make().readPreflightProof(hash('fake')),null);
 assert.ok(f.io.bytes(c(root))<=4096);
});

function commonLineageFixture(g,date='2026-12-17',previous='2026-12-16'){
 const epoch='offline-common-lineage-734',cfg={epoch,projectId:'offline-project',cloudAppId:'offline-owner',packageSha:hash('package')},
  c=g._confirmedInputCanonical_,h=x=>hash(c(x)),oldDate='2026-12-15',map=new Map(),external=new Map(),counts={read:0,write:0,predecessor:0,witness:0};
 let id=0;
 function record(kind,fields){const text=JSON.stringify({...cfg,kind,...fields}),sha=hash(text),ref={id:'offline-lineage-record-'+(++id),name:'portfolio-owner-'+epoch+'-'+kind+'-'+sha+'.json',sha};map.set(ref.id,{name:ref.name,text});return ref;}
 const sourceData={ledger:[[oldDate,'buy','A','Domestic','005930',2,100,'주식','',0,'','','','trade-1']],nav:[],fundUnits:[],
  closingPrices:[[oldDate,'005930','Domestic',110,'','KRX']],fx:[[oldDate,'USD',1400,'KMB','MAR_2026']],
  referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX']],settings:{}}};
 const evidence=(data,d,revision)=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,{revision,schema:schema[k],origin:'synthetic',asOf:d,
  marketDates:{KRX:k==='closingPrices'?d:null,US:k==='closingPrices'?d:null,FX:k==='fx'?d:null},confirmed:true,contentSha:h(v)}]));
 const prior=g._prepareConfirmedSourcePublication_(sourceData,evidence(sourceData,oldDate,'original'),null,hash).bundle,oldSource=g._confirmedInputManifest_(prior,hash).source;
 const data=clone(sourceData);data.closingPrices.push([previous,'005930','Domestic',120,'','KRX']);data.fx.push([previous,'USD',1401,'KMB','MAR_2026']);
 const ev=evidence(data,previous,'predecessor'),next=g._prepareConfirmedSourcePublication_(data,ev,prior,hash),current=next.source;
 const rows=g._makeConfirmedFinancialCalculator_()({kind:'DAILY_CLOSE',date:previous,calculationVersion:next.bundle.calculationVersion,
  manifest:g._confirmedInputManifest_(next.bundle,hash).manifest,inputs:data}).rows;
 assert.ok(rows.length);
 const pub=record('publication',{ownerReviewed:true,sourceEvidenceVerified:true,expectedSource:oldSource,targetDates:[previous],data,evidence:ev});
 const text=JSON.stringify({epoch,kind:'input',value:prior}),inputRef={id:'offline-lineage-input-object',name:'old-input.json',sha:hash(text)};
 const payload={schema:1,epoch,current:{epoch,input:inputRef},evidence:{pending:false},objects:[{ref:inputRef,text}]},archiveSha=h(payload);
 const archiveRef={id:'offline-lineage-archive-object',name:'portfolio-backup-'+epoch+'-'+archiveSha+'.json',sha:archiveSha};
 external.set(archiveRef.id,{name:archiveRef.name,text:JSON.stringify({archiveSha,payload})});
 const capturedAt=Date.parse(date+'T22:10:00+09:00'),midnight=Date.parse(date+'T00:00:00+09:00')+86400000;
 const witness={...cfg,date,state:'MIDNIGHT_VERIFIED',startedAt:capturedAt,lastAt:midnight+1000,lastControlSha:hash('prior control'),coveredThrough:midnight+900000,
  archiveSha,inputObjectSha:inputRef.sha,source:oldSource,witnessSha:hash('witness chain'),observedThrough:midnight+1000};
 const planRef=record('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,jobs:[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDayStatus:'OPEN',runDate:date,targetDate:date}]});
 const controlSha=hash('control'),anchor={date,previousDate:previous,oldSource,currentSource:current,controlSha,publicationSha:pub.sha,
  predecessorRowsSha:h(rows),archiveSha,witnessSha:h(witness),planSha:planRef.sha};
 const continuity={verified:true,date,archiveSha,source:current,controlSha,coveredThrough:witness.observedThrough,proofSha:h(anchor)};
 const keys=['ledger','fundUnits','referenceData'],components=Object.fromEntries(keys.map(k=>[k,{sha:prior.inputs[k].contentSha,asOf:prior.inputs[k].asOf}]));
 const closeoutArchive={date,capturedAt,archiveRef,inputObjectSha:inputRef.sha,components,source:current,originalSource:oldSource,sourceRebinding:anchor};
 const bytes='synthetic fx receipt',fxRef=record('kmb-fx-source',{rawSha:hash(bytes),base64:Buffer.from(bytes).toString('base64')});
 const proofs={fx:{kind:'fx',date,status:'CHANGED_VERIFIED',refs:[fxRef],rebinding:[{...anchor,kind:'fx',basis:'EXISTING_CURRENT_GENERATION_EXACT_RECEIPT',originalReceiptSha:fxRef.sha,replaySha:h(data.fx)}]}};
 proofs.fx.proofSha=g._commonJointComponentProofSha734_(hash,'fx',date,current,proofs.fx.refs,undefined,proofs.fx.rebinding);
 for(const k of keys){const q={kind:k,date,status:'UNCHANGED_VERIFIED',refs:[archiveRef],rebinding:[{...anchor,kind:k,originalReceiptSha:archiveSha,replaySha:h([anchor.witnessSha,components[k].sha])}]};
  q.proofSha=g._commonJointComponentProofSha734_(hash,k,date,current,q.refs,continuity.proofSha,q.rebinding);proofs[k]=q;}
 const v={...cfg,kind:'joint-cash-evidence-734',date,source:current,controlSha,closeoutArchive,continuity,proofs,extractRefs:[fxRef]};
 if(date!=='2026-12-17'){v.draftSha=hash('rolling draft');v.rollingPolicy=true;v.policyRef=record('joint-year-end-policy-734',{});}
 const root=record('joint-cash-evidence-734',v);
 const backup={read:r=>{counts.read++;const x=external.get(r.id);if(!x)throw Error('ABSENT');return x;},create:(name,text)=>{counts.write++;const ref={id:'offline-lineage-copy-'+(++id),name};external.set(ref.id,{name,text});return ref;}};
 const lookup={publication:sha=>sha===pub.sha?{ref:pub,text:map.get(pub.id).text}:null,witness:sha=>sha===anchor.witnessSha?witness:null,plan:sha=>sha===planRef.sha?{ref:planRef,text:map.get(planRef.id).text}:null};
 const io={hash,hashBase64:b64=>hash(Buffer.from(b64,'base64')),read:r=>map.get(r.id),resolveMarketReceipt:()=>null,
  resolvePredecessorPublication:sha=>{counts.predecessor++;return sha===pub.sha?pub:null},resolveLineageWitness:(d,sha)=>{counts.witness++;return d===date&&sha===anchor.witnessSha?witness:null},assertStable:()=>true,roots:[root,planRef]};
 return {g,c,h,cfg,root,planRef,v,backup,lookup,io,counts,witness,anchor,pub,map,external,current,oldSource};
}

function commonLineageVm(){
 const g=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS')},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS')}});
 for(const n of ['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication','confirmed-financial-calculator','confirmed-portable-backup','confirmed-c46-common-lineage734'])vm.runInContext(load(n),g);
 return g;
}
test('C46 common lineage original archive and predecessor independently replay on a regular rolling date',()=>{
 const f=commonLineageFixture(commonLineageVm(),'2027-01-04','2026-12-24'),g=f.g;
 const r=g._verifyJointCashBackupCloseout734_(f.cfg,f.v,f.backup,hash,f.lookup);
 assert.equal(r.readOnly,true);assert.equal(r.originalSource.sourceGeneration,1);assert.equal(r.currentSource.sourceGeneration,2);assert.equal(f.counts.read,1);assert.equal(f.counts.write,0);
 const broken=clone(f.v);broken.proofs.ledger.proofSha=hash('wrong');
 assert.throws(()=>g._verifyJointCashBackupCloseout734_(f.cfg,broken,f.backup,hash,f.lookup),/COMPONENT_DIGEST/);
 assert.throws(()=>g._verifyJointCashBackupCloseout734_(f.cfg,f.v,f.backup,hash,{...f.lookup,witness:()=>null}),/WITNESS/);
 assert.throws(()=>g._verifyJointCashBackupCloseout734_(f.cfg,f.v,f.backup,hash,{...f.lookup,publication:()=>null}),/PREDECESSOR/);
 assert.throws(()=>g._verifyJointCashBackupCloseout734_(f.cfg,f.v,f.backup,hash,{...f.lookup,plan:()=>null}),/PLAN/);
});
test('C46 common lineage retains exact predecessor leaf and witness in existing manifest and restores independently',()=>{
 const f=commonLineageFixture(commonLineageVm()),g=f.g;
 const plan=g._confirmedPortableEvidencePlan734_(f.cfg,f.io.roots,f.io);
 assert.equal(plan.lineageWitnesses.length,1);assert.equal(plan.objects.filter(x=>x.lineagePredecessor).length,1);
 assert.equal(f.counts.predecessor,1);assert.equal(f.counts.witness,1);
 const result=g._writeConfirmedPortableEvidencePlan734_(f.cfg,hash('financial archive'),{source:f.current},f.backup,f.io,plan);
 assert.equal(result.result.kind,'CONFIRMED_PORTABLE_EVIDENCE_VERIFIED');
 const manifest=JSON.parse(f.external.get(result.ref.id).text),r=g._openConfirmedPortableEvidence734_(f.cfg,manifest,f.backup,{hash,hashBase64:f.io.hashBase64});
 assert.equal(r.complete,true);assert.equal(r.readOnly,true);
 const altered=clone(manifest);delete altered.payload.lineageWitnesses;altered.sha=f.h(altered.payload);
 assert.throws(()=>g._openConfirmedPortableEvidence734_(f.cfg,altered,f.backup,{hash,hashBase64:f.io.hashBase64}),/WITNESS/);
});
test('C46 common lineage missing predecessor or changed witness cannot fabricate a completed plan or historical audit',()=>{
 const f=commonLineageFixture(commonLineageVm()),g=f.g;
 assert.throws(()=>g._confirmedPortableEvidencePlan734_(f.cfg,[f.root],{...f.io,resolvePredecessorPublication:()=>null}),/PREDECESSOR_UNAVAILABLE/);
 assert.throws(()=>g._confirmedPortableEvidencePlan734_(f.cfg,[f.root],{...f.io,resolveLineageWitness:()=>({...f.witness,observedThrough:0})}),/WITNESS_UNAVAILABLE/);
 const port=g._makeC46CommonHistoricalVerifier734_(f.cfg,{hash,readArchived:f.backup.read,lookupPredecessor:f.lookup.publication,lookupWitness:f.lookup.witness,lookupPlan:f.lookup.plan});
 const record=f.map.get(f.root.id),ref={...f.root,lane:'HISTORY',sourceGeneration:f.current.sourceGeneration,sourceSha:f.current.manifestSha};
 assert.equal(port(ref,record.text,{dependencySha:hash('dep')}).verified,true);
 const incomplete=g._makeC46CommonHistoricalVerifier734_(f.cfg,{hash,readArchived:f.backup.read,lookupPredecessor:()=>null,lookupWitness:f.lookup.witness,lookupPlan:f.lookup.plan});
 assert.equal(incomplete(ref,record.text,{dependencySha:hash('dep')}).verified,false);
});

test('C46 common lineage invalidates old audit receipts and cannot substitute generic verified history for joint proof',()=>{
 const f=commonLineageFixture(commonLineageVm()),g=f.g,ref={...f.root,lane:'HISTORY',sourceGeneration:f.current.sourceGeneration,sourceSha:f.current.manifestSha};
 const inventory={schema:'C46_LINEAGE_PAGE_V1',page:'test',refs:[ref]},dep=hash('dependencies');
 const io={hash,verifyInventory:()=>true,verifyPrior:()=>true,versions:()=>[{id:ref.id,version:'1',dependencySha:dep}],
  readExact:()=>({id:ref.id,name:ref.name,version:'1',text:f.map.get(ref.id).text}),
  verifyOriginal:()=>({verified:true,readOnly:true,sourceGeneration:ref.sourceGeneration,sourceSha:ref.sourceSha,dependencySha:dep,proofSha:hash('generic')})};
 const cfg={integration:'C46',verifierSha:hash('old code')};
 const a=g._makeC46LineageAudit734_(io,cfg).audit(inventory);
 assert.equal(a.receipt.complete,false);assert.equal(a.receipt.counts.HISTORY.waiting,1);
 const actual=g._makeC46LineageAudit734_({...io,legacyConfig:f.cfg,commonHistoryPorts:{hash,readArchived:f.backup.read,lookupPredecessor:f.lookup.publication,lookupWitness:f.lookup.witness,lookupPlan:f.lookup.plan}},cfg);
 const b=actual.audit(inventory,a.receipt);assert.equal(b.receipt.complete,true);assert.equal(b.reads,1);
 const reused=actual.audit(inventory,b.receipt);assert.equal(reused.reads,0);assert.equal(reused.reused,1);
 assert.notEqual(b.receipt.verifierSha,cfg.verifierSha);
});


function c46CommonConnectionFixture(cfg={integration:'C46',commonConnection:true,verifierSha:hash('common verifier'),epoch:'candidate_C45_test_123456',projectId:'project',candidateSha:hash('candidate')},initial=10000,policy=null,seed=null,ahead=true){
 const f=c46OwnerAdapterFixture(cfg,initial,hash('seed'),policy,seed,ahead);
 if(seed)f.v.migration.seedSha=ctx._c46CommonSeedSha734_(seed,hash);
 f.v.native={headSha:f.v.oldHeadSha,historySha:hash('native roots'),pendingSha:hash('native pending'),roleSha:hash('native roles'),storeSha:hash('native store'),archiveVersionSha:hash('archive-version')};
 f.cap.native=clone(f.v.native);f.live.schema='C46_COMMON_CURRENT_V1';f.live.projection=clone(f.v);
 f.live.preparedSeedSha=f.v.migration.seedSha;
 const counts={metadata:0,capture:0,sections:[]};let stored=null,allowStored=true,valid=true;
 const io={...f.io,readCurrent:r=>{counts.metadata++;return {...clone(f.live),checkedAt:f.io.now()}},
  captureRead:r=>{counts.capture++;return clone(f.cap)},verifyCurrentRead:(v,r)=>valid&&v.readOnly===true,
  readSection:(r,cap,n,parents)=>{counts.sections.push(n.name);return {name:n.name,subject:n.subject,dependencySha:hash(c(parents)),
   proofSha:n.name==='SOURCE_PAIR'?f.v.migration.pairSha:hash(c([n.name,n.subject,parents])),
   ...(n.name==='SOURCE_PAIR'?{pairInput:{historical:clone(f.historical),plan:clone(f.plan)}}:{})}},
  verifySection:(e,r,cap,n,parents)=>valid&&e.name===n.name&&e.subject===n.subject&&e.dependencySha===hash(c(parents)),
  readVerifiedProof:sha=>stored&&(!sha||hash(c(stored))===sha)?clone(stored):null,
  verifyStoredProof:(p,r,origin)=>allowStored&&(origin?hexFixture(origin.rootSha):stored!==null&&c(stored)===c(p))};
 const make=()=>ctx._makeC46CommonTransition734_(io,cfg);
 const expected=()=>({candidateSha:cfg.candidateSha,seedSha:f.live.projection.migration.seedSha,policySha:f.live.projection.policy.sha,leaseRefSha:f.live.lease.refSha,leaseUntil:f.live.lease.until,leaseRenewAt:f.live.lease.renewAt});
 const sync=()=>{f.live.projection=clone(f.v);f.cap.native=clone(f.v.native);};
 return {...f,io,counts,make,review:make(),expected,sync,store:p=>stored=clone(p),denyStored:()=>allowStored=false,invalidate:()=>valid=false};
}
function hexFixture(x){return typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)}
test('C46 common native proof survives authorization renewal without historical read or expiry bypass',()=>{
 const f=c46CommonConnectionFixture(),r=f.review.review();
 assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');eq(r.verification,{verified:5,reused:0});assert.equal(f.counts.capture,1);
 const before=f.review.recheck(r,'PREPARE',f.expected());assert.equal(before.status,'READY_FOR_PREPARE');f.store(before.verifiedProof);
 f.advance(1100);assert.equal(f.review.recheck(r,'CUTOVER',f.expected()).status,'HELD');
 f.live.projection.policy={...f.live.projection.policy,sha:hash('new scope approval'),from:f.io.now()-1,until:f.io.now()+1000};
 f.live.lease={refSha:hash('new valid lease'),until:f.io.now()+900,renewAt:f.io.now()+700};
 const cold=f.make(),rr=cold.review();
 assert.equal(rr.status,'READY_FOR_SEPARATE_APPROVAL');eq(rr.verification,{verified:0,reused:5});assert.equal(rr.proofSha,r.proofSha);
 const check=cold.recheck(r,'CUTOVER',f.expected());assert.equal(check.status,'READY_FOR_SEPARATE_APPROVAL');assert.equal(check.activationAuthorized,false);
 assert.equal(f.counts.capture,1);assert.equal(f.counts.sections.length,5);
});
test('C46 common dependency graph rechecks only changed evidence and its actual children',()=>{
 const f=c46CommonConnectionFixture(),r=f.review.review();assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');
 f.v.native.historySha=hash('changed original root');f.sync();const q=f.review.review();
 assert.equal(q.status,'READY_FOR_SEPARATE_APPROVAL');eq(q.verification,{verified:2,reused:3});
 eq(f.counts.sections.slice(5),['HISTORY','RECOVERY']);
 assert.equal(f.review.recheck(r,'CUTOVER',f.expected()).status,'HELD');
 f.v.contracts[0].contractSha=hash('new contract');f.sync();const z=f.review.review();
 assert.equal(z.status,'READY_FOR_SEPARATE_APPROVAL');eq(z.verification,{verified:2,reused:3});
 eq(f.counts.sections.slice(7),['CONTRACTS','CONNECTION']);
});
test('C46 common authorization proof and exact migration pair cannot be forged or substituted',()=>{
 const f=c46CommonConnectionFixture(),r=f.review.review();assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');
 const x=f.review.recheck(r,'PREPARE',f.expected());assert.equal(x.status,'READY_FOR_PREPARE');f.store(x.verifiedProof);
 f.denyStored();assert.equal(f.make().recheck(r,'CUTOVER',f.expected()).status,'HELD');
 f.live.projection.pendingAttempts=1;f.live.projection.oldDrained=false;
 assert.equal(f.review.recheck(r,'CUTOVER',f.expected()).status,'HELD');
 f.live.projection.pendingAttempts=0;f.live.projection.oldDrained=true;f.live.prepared=false;
 assert.equal(f.review.recheck(r,'CUTOVER',f.expected()).status,'HELD');
 const bad=c46CommonConnectionFixture();bad.cap.basis.source.manifestSha=hash('wrong');
 assert.equal(bad.review.review().status,'HELD');
 const missing=c46CommonConnectionFixture();missing.plan.requiredDates=[];assert.equal(missing.review.review().status,'HELD');
 const incomplete=c46CommonConnectionFixture();incomplete.live.projection.migration.lineageAudit.waiting=1;incomplete.live.projection.migration.lineageAudit.verified=2;
 assert.equal(incomplete.review.review().status,'HELD');
});
test('C46 common proof is candidate and verifier specific; seed excludes only live approval and lease',()=>{
 const f=c46CommonConnectionFixture(),r=f.review.review();assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');
 const p=f.review.recheck(r,'PREPARE',f.expected()).verifiedProof;f.store(p);
 const switched=ctx._makeC46CommonTransition734_(f.io,{...f.cfg,verifierSha:hash('new verifier')});
 const q=switched.review();assert.equal(q.status,'READY_FOR_SEPARATE_APPROVAL');eq(q.verification,{verified:5,reused:0});
 assert.notEqual(q.proofSha,r.proofSha);
 const seed={months:[],control:{policySha:hash('old'),lease:{until:1},inputStamp:hash('input'),queue:null}};
 assert.equal(ctx._c46CommonSeedSha734_(seed,hash),ctx._c46CommonSeedSha734_({...seed,control:{...seed.control,policySha:hash('new'),lease:{until:2}}},hash));
 assert.notEqual(ctx._c46CommonSeedSha734_(seed,hash),ctx._c46CommonSeedSha734_({...seed,control:{...seed.control,inputStamp:hash('other')}},hash));
});
test('C46 native compact connection derives owner scope, actual three roles and exact pinned inventory, no financial or provider calls',t=>{
 const f=c46CommonConnectionFixture(),legacy={epoch:'legacy_C15_test_123456',projectId:'project',maxObjectBytes:500000};
 const head={epoch:legacy.epoch,revision:40,input:{seq:16},snapshot:{seq:25}},ref=(kind,x)=>{const sha=hash(x);return {id:'offline-native-'+x+'-12345678',name:'portfolio-owner-'+legacy.epoch+'-'+kind+'-'+sha+'.json',sha}};
 let reads=0,leaseReads=0,derive=0,denied=false,pending=null,modified=false,version='1',versionReads=0;
 const archiveSha=hash('financial archive'),archiveRef={id:'offline-native-financial-archive',name:'portfolio-backup-'+legacy.epoch+'-'+archiveSha+'.json',sha:archiveSha,version:'1'};
 const plan=ref('market-source-plan','active-stage'),roots=[ref('publication','pub'),ref('schedule-approval','scope'),plan,clone(plan)],pendingRefs=[];
 const job={index:1,kind:'NAV'},jobSha=hash(c(job)),outcome='PROVIDER_UNAVAILABLE';
 const receipt=c({...legacy,kind:'market-source-result',job,jobSha,outcome,result:{outcome,reason:'INDEPENDENT_NAV_FALLBACK_UNAVAILABLE'},
  confirmed:false,scope:'SOURCE_COLLECTION_ONLY',sourceEvidenceVerified:false});
 pendingRefs.push({jobSha,ref:{...ref('market-source-result',receipt),id:'offline-native-retained-123456'}});
 const triggers=[{handler:'runConfirmedC15Dispatcher734',uid:'D',eventType:'CLOCK'},{handler:'ownerRefreshSingleWriterClock734',uid:'legacy-control',eventType:'CLOCK'},{handler:'runConfirmedPortableBackup2230',uid:'B',eventType:'CLOCK'}];
 const port={hash,bytes:x=>x.length,getHead:()=>clone(head),getPending:()=>pending,lock:fn=>fn(),readObject:()=>{throw Error('UNEXPECTED_FINANCIAL_READ')}};
 const ownerIo={withVerifiedReadFence:fn=>{leaseReads++;return fn()},readOwnerControl:()=>({ownerVerified:true,projectId:'project',epoch:legacy.epoch,routeActive:true,newWritersOpen:true,legacyExcluded:true}),
  readBackupPolicy:()=>({folderId:'private-folder-12345',seed:{epoch:legacy.epoch,revision:1},retention:'KEEP_ALL_UNTIL_OWNER_REVIEW'}),
  readBackupEvidenceCapture:()=>{reads++;return {roots:modified?[...roots,ref('dividend-history','new')]:roots,pendingMarketReceipts:pendingRefs,hash,read:r=>({name:r.name,text:receipt}),controlChanged:()=>false}},
  listOwnerTriggers:()=>clone(triggers),openExternalBackup:()=>({read:()=>{throw Error('UNEXPECTED_ARCHIVE_MEDIA')}}),now:f.io.now};
 const owner={...f.io,verifyArchiveRef:()=>true,verifyReadPermit:()=>!denied,
  deriveCurrent:(r,b)=>{derive++;const v=clone(f.live);v.schema='C46_COMMON_CURRENT_V1';v.checkedAt=f.io.now();v.originalArchiveRef=archiveRef;v.projection.native={...b.native,archiveVersionSha:hash(c(archiveRef))};v.projection.oldHeadSha=b.native.headSha;v.projection.roles.old=b.old;return v},
  verifyCurrentRead:(v,r,b)=>v.projection.native.headSha===hash(c(b.head))};
 let rawVersion='1';
 vm.runInContext(load('confirmed-c46-common-lineage734').match(/^function _c46FinancialArchiveVersion734_\([\s\S]*?^}/m)[0],ctx);
 ctx.Drive={Files:{get(id){
  if(id==='private-folder-12345')return {id,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:false,trashed:false,spaces:['drive']};
  assert.equal(id,archiveRef.id);versionReads++;return {...archiveRef,version,parents:['private-folder-12345'],ownedByMe:true,shared:false,trashed:false,spaces:['drive']};
 },list:q=>{
  assert.equal(q.spaces,'appDataFolder');assert.ok(q.q.includes(pendingRefs[0].ref.name));
  return {files:pendingRefs.map(({ref:r})=>({name:r.name,id:r.id,version:rawVersion,sha256Checksum:r.sha,trashed:false,spaces:[q.spaces]}))};
 }}};
 t.after(()=>{delete ctx.Drive});
 const native=ctx._makeC46NativeReadConnection734_(legacy,f.cfg,owner,port,ownerIo);
 const req={purpose:'C46_COMMON_TRANSITION_READ_ONLY',phase:'REVIEW',projectId:'project',epoch:f.cfg.epoch,candidateSha:f.cfg.candidateSha};
 const one=native.readCurrent(req);assert.equal(native.verifyCurrentRead(one,req),true);assert.equal(reads,1);assert.equal(leaseReads,1);assert.equal(derive,1);assert.equal(versionReads,1);
 const history=one.projection.native.historySha;roots.pop();
 const keys=v=>Object.fromEntries(ctx._c46CommonTransitionNodes734_(f.cfg,v.projection,hash).map(n=>[n.name,n.key]));
 rawVersion='2';const moved=native.readCurrent(req);
 assert.notEqual(keys(one).HISTORY,keys(moved).HISTORY);assert.equal(keys(one).SOURCE_PAIR,keys(moved).SOURCE_PAIR);
 const other=clone(moved);other.projection.native.headSha=hash('later');other.projection.native.archiveVersionSha=hash('later-archive');
 assert.equal(keys(moved).HISTORY,keys(other).HISTORY);assert.notEqual(keys(moved).RECOVERY,keys(other).RECOVERY);

 const dedup=native.readCurrent(req);assert.equal(dedup.projection.native.historySha,history);
 roots[1]=ref('schedule-approval','renewal');
 const two=native.readCurrent(req);assert.equal(two.projection.native.historySha,history);
 modified=true;assert.notEqual(native.readCurrent(req).projection.native.historySha,history);
 version='2';assert.throws(()=>native.readCurrent(req),/ARCHIVE_VERSION/);version='1';
 modified=false;roots.push({...plan,id:'different-physical-id-123456'});assert.throws(()=>native.readCurrent(req),/EVIDENCE_COLLISION/);roots.pop();
 pending={inflight:true};assert.throws(()=>native.readCurrent(req),/LEGACY_ROUTE/);pending=null;denied=true;
 assert.throws(()=>native.readCurrent(req),/PERMIT/);assert.equal(native.verifyCurrentRead(one,req),false);
});

test('C46 common connection bound candidate persists proof in existing root and resumes raw, finance and view',()=>{
 const f=c45PhysicalFixture();f.cfg.integration='C46';f.cfg.commonConnection=true;f.cfg.verifierSha=hash('common verifier');f.cfg.projectId='project';f.cfg.candidateSha=hash('candidate');f.io.verifyRunPermit=()=>true;f.io.verifyRunClosed=()=>true;f.io.verifyCaptureIntentWriter=()=>true;const date=f.spec.date,stamp=hash('ledger-root'),start=f.io.now(),g=f.g,event={role:'DISPATCH',triggerUid:'control'};
 let head=null,net=0,commits=0,backup=[];const p={verified:true,sha:hash('policy'),from:start-1000,until:start+3*86400000,roles:{dispatch:'control',backup:'backup'},planRetryMs:60000,renewLeadMs:3600000};
 const lease={refSha:hash('lease'),policySha:p.sha,until:start+6*3600000,renewAt:start+5*3600000};
 f.io.verifyControlWrite=(p,e)=>e.triggerUid==='control';
 const external=new Map();const persist={...f.io,...f.api,beginInvocation(){},readExternal:r=>external.get(r.sha),verifyExternalBatch:rs=>rs.filter(r=>external.has(r.sha)),ensureExternalBatch:(pairs,permit)=>pairs.map(x=>{assert.ok(permit());external.set(x.ref.sha,x.text);return {...x,verified:true}})};
 const host={verifySeed:()=>true,verifyIndexSeed:()=>true,verifyPlan:()=>true,verifyRouteRecovery:()=>false,
  verifyPreparedIndex:()=>true,verifyPreparedControl:()=>true,verifyInputContinuity:()=>false,findVerifiedMember:()=>null,verifyMember:()=>false,resolveRawRef:()=>null,
  financeWork:b=>{
   const values={},refs=[];for(const i of b.items){const r=JSON.parse(persist.readLocal(i.proof)).body;values[i.spec.asset]=r.receipts[0].value;refs.push(i.proof,...r.packs)}
   const inputs={ledger:[[date,'buy','','Domestic','005930',2,100,'주식','',0,'','','','trade-physical-1'],[date,'buy','','Fund','F00001',1,100,'펀드','',0,'','','','trade-physical-2']],
    nav:[[date,'F00001','Fund',values.F00001,date,1000,values.F00001,'','HANWHA_2045_CRPE']],fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',date,1000]],
    closingPrices:[[date,'005930','Domestic',values['005930'],'','NH_CLOSE']],fx:[],referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KRX'],['F00001','Fund','펀드','','KRW','KRX']],settings:{}}};
   return {status:'READY',scope:'C4_ISOLATED734',verified:true,date,base:clone(head),migration:!head,workSha:hash(c([b.planSha,refs])),sourceRefs:refs,changes:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,{schema:schema[k],asOf:date,data:v}]))};
  },verifyFinanceWork:(w,b)=>w.sourceRefs.length===4&&b.items.every(i=>i.state==='VERIFIED'),finishFinance:(r,w)=>c(r.head)===c(head)&&JSON.parse(persist.readLocal(head)).body.workSha===w.workSha,
  financialPorts:{readHead:()=>clone(head),verifyWork:w=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),readHistoricalNavGroups:()=>({verified:true,refs:[]}),
   commitHead:(a,b,o)=>{if(c(a)!==c(head))return false;head=clone(b);commits++;backup.push(o.backup);return true},nextBackup:()=>null,verifyExternalBatch:()=>[],ensureExternal:()=>null,readExternal:()=>null,commitBackup:()=>false,verifyRestoreManifest:()=>false},
  planPorts:{readSchedule:ctx=>({status:'READY',cursorFrom:ctx.cursor,cursorTo:date,dates:[date],nextCheck:start+86400000,scheduleSha:hash('day')}),
   verifySchedule:()=>true,readDemand:(d,inputStamp)=>({verified:true,date:d,inputStamp,demandSha:hash('demand'),financeVersion:hash('calc'),requirements:[{asset:'005930',classId:'005930',currency:'KRW'},{asset:'F00001',classId:'HANWHA_2045_CRPE',currency:'KRW'}]}),verifyDemand:()=>true,
   resolveContract:(x,d)=>({verified:true,...x,date:d,sourceDate:d,source:x.asset==='005930'?'NH':'KOFIA',route:x.asset==='005930'?'nh':'nav',contractSha:hash(x.asset+'contract'),calendarSha:hash('calendar'),authorityGeneration:hash('scope'),session:'OPEN',firstDue:start-1000,retryMs:1000,costMs:1000}),
   verifyContract:()=>true,readDate:()=>null,verifyReuse:()=>false,verifyBatchProof:()=>true},
  controlPorts:{readPolicy:()=>p,verifyPolicy:()=>true,resolveGrant:()=>g,verifyGrant:()=>true,renewGrant:()=>null,verifyRenewal:()=>false,readInputStamp:()=>stamp,verifySeed:()=>true},
  sourcePorts:{verifyQueryContract:()=>true,mapReviewedSpec:s=>({verified:true,classId:s.classId,spec:{...s,key:hash(c([s.asset,s.source,s.date]))}}),verifyBatchScope:(m,o,g,ctx,end)=>({verified:true,until:end}),
   sourcePort:{batch(ss,end,consume){consume(ss,s=>{net++;return {status:200,value:s.asset==='005930'?120:110}})}},
   parseExact:(s,r)=>{const text=c({asset:s.asset,date:s.date,value:r.value});return {verified:true,asset:s.asset,source:s.source,classId:s.classId,date:s.date,sourceDate:s.sourceDate,contractSha:s.contractSha,calendarSha:s.calendarSha,observedAt:f.io.now(),rawSha:hash(text),encoding:'utf8',text,receipt:{value:r.value}}},verifyParsed:()=>true}};
 host.verifyRunPermit=f.io.verifyRunPermit;host.verifyRunClosed=f.io.verifyRunClosed;host.verifyCaptureIntentWriter=f.io.verifyCaptureIntentWriter;
 host.c46Ports={canBackup:()=>true,verifyRestorePermit:()=>true,verifyDailyWork:()=>true,verifyNoPositions:()=>false,
  dailyWork(b,g,x){const w=host.financeWork(b);return {status:'READY',date:b.date,inputStamp:x.currentInputStamp,planSha:b.planSha,basisSha:hash(c(w.changes)),
   required:b.items.map(i=>[i.key,i.proof]).sort((a,b)=>a[0].localeCompare(b[0])),manifest:{components:Object.fromEntries(Object.entries(w.changes).map(([k,v])=>[k,{...v,confirmed:true}]))},
   inputs:Object.fromEntries(Object.entries(w.changes).map(([k,v])=>[k,v.data])),genesis:true};}};
 const seed={schema:'C45_MIGRATION_V1',pendingCount:0,rawCount:0,pendingSha:hash('pending'),rawSha:hash('raw'),financeSha:hash('finance'),backupSha:hash('backup'),displaySha:hash('display'),months:[],integration:'C46',activeRawJobs:0,activeRawPending:0,activeValuationPending:0,
  control:{policySha:p.sha,lease,inputStamp:stamp,cursor:null,nextPlanAt:start,queue:null,queueDue:Number.MAX_SAFE_INTEGER}};
 const common=c46CommonConnectionFixture(f.cfg,f.io.now(),p,seed,false);
 common.live.lease={refSha:lease.refSha,until:lease.until,renewAt:lease.renewAt};
 host.ownerPreflightPorts=common.io;
 const proofSeen=[];host.verifySeed=(_s,_g,proof)=>{proofSeen.push(proof.reviewSha);return true};host.verifyIndexSeed=(_s,_g,proof)=>{proofSeen.push(proof.reviewSha);return true};
 host.controlPorts.verifySeed=(_s,_p,_e,proof)=>{proofSeen.push(proof.reviewSha);return true};
 const bound=ctx._makeC45BoundCandidate734_(f.cfg,host,persist);
 assert.equal(bound.prepare(g,seed,p,event).status,'BLOCKED');assert.equal(bound.index.readGate(),null);
 const prepared=bound.prepareVerified(g,seed,p,event),receipt=prepared.receipt;assert.equal(receipt.status,'READY_FOR_SEPARATE_APPROVAL');
 assert.equal(prepared.status,'PREPARED');assert.equal(proofSeen.length,3);assert.ok(proofSeen.every(x=>x===receipt.reviewSha));
 assert.equal(common.counts.capture,1);assert.equal(common.counts.sections.length,5);assert.equal(common.counts.metadata,2);
 const restarted=ctx._makeC45BoundCandidate734_(f.cfg,host,persist);
 assert.equal(restarted.checkCutover(receipt,seed,p).status,'READY_FOR_SEPARATE_APPROVAL');
 assert.equal(common.counts.capture,1);assert.equal(common.counts.sections.length,5);assert.equal(common.counts.metadata,3);
 assert.equal(restarted.checkCutover(receipt,seed,p).activationAuthorized,false);
 assert.ok(restarted.index.readPreflightProof(receipt.proofSha).body.schema==='C46_OWNER_PREFLIGHT_PROOF_V2');
 assert.equal(net,0);assert.equal(commits,0);
 const deadline={hardEnd:start+60000,claimUntil:start+60000,leaseUntil:start+60000,saveReserveMs:10000,financeCostMs:1000};
 const roles={DISPATCH:event.triggerUid,BACKUP:'backup',CONTROL:'renewal'};
 const binding={preparedSha:hash(c(prepared)),seedSha:hash(c(seed)),proofSha:receipt.proofSha};
 const authority={until:deadline.hardEnd,subject:hash(c(binding))};
 let state={schema:'C46_SINGLE_ROUTE_V1',projectId:f.cfg.projectId,epoch:f.cfg.epoch,candidateSha:f.cfg.candidateSha,
  roles,revision:0,mode:'LEGACY',claims:{},binding:null};
 const route=ctx._makeC46OperatingRoute734_({hash,now:f.io.now,read:()=>state,
  cas(a,b){if(c(a)!==c(state))return false;state=b;return true},
  verifyTransition:(_,g,s,b)=>g===authority&&g.until>f.io.now()&&hash(c(b))===g.subject,
  checkPrepared:b=>c(b)===c(binding)&&restarted.checkCutover(receipt,seed,p).status==='READY_FOR_SEPARATE_APPROVAL',
  verifyClosed:(_,role,claim,proof)=>claim.id===proof,verifyRollback:()=>commits===0,
  legacy:()=>assert.fail(),candidate:(role,e,d,b,id)=>({result:restarted.tick(e,d),closeProof:id})},{...f.cfg,roles});
 assert.equal(route.drain(binding,null).status,'HELD');
 assert.equal(route.drain(binding,authority).status,'DRAINING');
 assert.equal(route.run('DISPATCH',event,deadline).status,'INERT');
 assert.equal(route.rollback(binding,authority).status,'LEGACY');
 assert.equal(route.drain(binding,authority).status,'DRAINING');
 assert.equal(route.activate(binding,authority).status,'ACTIVE');
 const run=route.run('DISPATCH',event,deadline).outcome;assert.equal(run.status,'CONTROLLED');assert.equal(net,2);assert.equal(commits,1);assert.equal(backup.length,1);
 const reader=ctx._makeC4ReadApi734_({hash,authenticate:t=>t==='private',readHead:()=>head,readLocal:persist.readLocal,readMonthPointer:()=>null,readDividendsMonth:()=>null},{epoch:f.cfg.epoch});
 const view=reader.request({token:'private',action:'LATEST'});assert.equal(view.view.latest.value,350);assert.equal(view.view.latest.pnl,50);
 const latest=bound.reader(t=>t==='private').request({token:'private',action:'LATEST'});assert.equal(latest.view.valuation.value,350);assert.equal(latest.view.valuation.pnl,50);
 const raw=route.run('BACKUP',{role:'BACKUP',triggerUid:'backup'},deadline).outcome;assert.equal(raw.raw.copied,2);
 const day=JSON.parse(persist.readLocal(bound.index.readPointer(date))).body;assert.ok(day.rawJobs.every(j=>j.status==='VERIFIED'));assert.equal(bound.restoreRaw(day.rawJobs[0].ref,{}).verified,true);
 route.run('DISPATCH',event,deadline);assert.equal(net,2);assert.equal(commits,1);
 assert.equal(route.rollback(binding,authority).status,'HELD');
 assert.equal(bound.index.readPreflightProof(receipt.proofSha).body.pairSha,seed.pairSha);
});

test('C46 common required closure permits only preserved unrelated history obligations, not missing required evidence',()=>{
 const f=c46CommonConnectionFixture(),a=hash('active'),b=hash('predecessor'),x=hash('unrelated'),job=hash('retained job'),raw=hash('raw pack'),date='2026-12-24',
  ref={id:'offline-original-receipt-123456789',name:'original',sha:hash('receipt')};
 const es=[{key:a,parents:[b],status:'VERIFIED'},{key:b,parents:[],status:'VERIFIED'},{key:x,parents:[],status:'WAIT',jobSha:job,rawJobSha:raw,date,receiptRef:ref,retentionProofSha:hash('original verified retention')}].sort((a,b)=>a.key.localeCompare(b.key));
 const wait=es.filter(e=>e.status==='WAIT'),sort=x=>x.slice().sort();
 f.v.migration.lineageAudit={schema:'C46_LINEAGE_COVERAGE_V2',total:3,verified:2,waiting:1,blocked:0,verifierSha:hash('coverage verifier'),
  inventorySha:hash(c(sort(es.map(e=>e.key)))),coverageSha:hash(c(es)),requiredRootsSha:hash(c([a])),requiredKeysSha:hash(c(sort([a,b]))),requiredCount:2,
  retainedPendingSha:hash(c(wait.map(e=>[e.key,e.jobSha,e.receiptRef.sha,e.rawJobSha,e.date,e.retentionProofSha]))),retainedRawJobsSha:hash(c([[date,raw]])),retainedRawJobsCount:1};
 f.cap.evidence={pendingMarketReceipts:[{ref,jobSha:job}]};f.sync();
 const base=f.io.readSection;f.io.readSection=(r,cap,n,parents)=>({...base(r,cap,n,parents),...(n.name==='HISTORY'?{coverage:{entries:clone(es),requiredRoots:[a]}}:{})});
 const rec=f.review.review();assert.equal(rec.status,'READY_FOR_SEPARATE_APPROVAL');const proof=f.review.recheck(rec,'PREPARE',f.expected()).verifiedProof;
 assert.equal(proof.retainedRawJobsCount,1);assert.equal(proof.retainedRawJobsSha,hash(c([[date,raw]])));
 // Changing the dependency closure to require an unverified item must hold
 // even when the unverified raw object remains durably recorded.
 es.find(e=>e.key===a).parents=[b,x];f.v.migration.lineageAudit.coverageSha=hash(c(es));f.v.migration.lineageAudit.requiredCount=3;
 f.sync();assert.equal(f.review.review().status,'HELD');
 // No authority can make an absent original receipt eligible for transfer.
 const g=c46CommonConnectionFixture();es.find(e=>e.key===a).parents=[b];
 g.v.migration.lineageAudit={...f.v.migration.lineageAudit,requiredCount:2,coverageSha:hash(c(es))};g.sync();g.cap.evidence={pendingMarketReceipts:[]};
 const gb=g.io.readSection;g.io.readSection=(r,cap,n,parents)=>({...gb(r,cap,n,parents),...(n.name==='HISTORY'?{coverage:{entries:clone(es),requiredRoots:[a]}}:{})});
 assert.equal(g.review.review().status,'HELD');
});
test('C46 common inactive root refuses to lose exact transferred raw obligations',()=>{
 const f=c46IndexedFixture(),d=f.d;f.engine.register(f.g,f.plan(d));f.engine.run(f.g,{role:'DISPATCH'},f.deadline());
 const body=f.day(d),job=body.rawJobs[0].ref.sha,idxBody=JSON.parse(f.io.readLocal(f.root().index)).body,month=idxBody.months[0],pairSha=hash('pair');
 const cfg={...f.cfg,commonConnection:true,verifierSha:hash('verifier')};let root=null;
 const index=ctx._makeC45IndexedState734_({...f.io,readRoot:()=>clone(root),casRoot:(a,b)=>{if(c(a)!==c(root))return false;root=clone(b);return true},verifySeed:()=>true},cfg);
 const seed={schema:'C45_MIGRATION_V1',pendingCount:1,rawCount:1,months:[month.ref],integration:'C46',activeRawJobs:1,activeRawPending:1,
  activeValuationPending:month.summary.valuationPending,pairSha,requiredDates:[d],retainedRawJobs:[[d,job]]};
 const proof={schema:'C46_OWNER_PREFLIGHT_PROOF_V2',pairSha,requiredDatesSha:hash(c([d])),retainedRawJobsSha:hash(c([[d,job]])),retainedRawJobsCount:1};
 const receipt={body:proof,proofSha:hash(c(proof))};
 assert.equal(index.initialize(f.g,{...seed,retainedRawJobs:[]},receipt),false);assert.equal(root,null);
 assert.equal(index.initialize(f.g,{...seed,retainedRawJobs:[[d,hash('other')]]},receipt),false);assert.equal(root,null);
 assert.equal(index.initialize(f.g,seed,receipt),true);assert.equal(index.readPreflightProof(null).body.retainedRawJobsSha,proof.retainedRawJobsSha);
 assert.ok(f.io.bytes(c(root))<=4096);
});

test('C46 native source-pair opens the exact old external financial archive with the existing independent restore',()=>{
 const f=legacyPortFixture(),ref={...f.proof.ref,sha:f.archive.archiveSha,version:'7'};let reads=0;
 const backup={read:(r,version)=>{eq(r,ref);assert.equal(version,true);reads++;return {...f.stored,version:'7'}}};
 const restored=ctx._openC46NativeHistoricalArchive734_(f.cfg,ref,backup,hash);
 assert.equal(restored.archiveSha,f.archive.archiveSha);assert.equal(restored.verified,true);assert.equal(restored.readOnly,true);assert.equal(restored.routeChanged,false);assert.equal(reads,1);
 eq(restored.head,f.head());
 assert.throws(()=>ctx._openC46NativeHistoricalArchive734_(f.cfg,ref,{read:()=>({...f.stored,version:'8'})},hash),/ARCHIVE_READ/);
 const bad=JSON.parse(f.stored.text);bad.payload.objects[0].text+=' ';
 assert.throws(()=>ctx._openC46NativeHistoricalArchive734_(f.cfg,ref,{read:()=>({...f.stored,version:'7',text:JSON.stringify(bad)})},hash),/ARCHIVE_HASH/);
});

test('C46 common archive version change invalidates the source pair and dependent history/recovery, not contracts',()=>{
 const f=c46CommonConnectionFixture(),r=f.review.review();assert.equal(r.status,'READY_FOR_SEPARATE_APPROVAL');
 f.v.native.archiveVersionSha=hash('changed archive version');f.sync();const next=f.review.review();assert.equal(next.status,'READY_FOR_SEPARATE_APPROVAL');
 eq(next.verification,{verified:3,reused:2});eq(f.counts.sections.slice(5),['SOURCE_PAIR','HISTORY','RECOVERY']);
 assert.equal(f.review.recheck(r,'CUTOVER',f.expected()).status,'HELD');
});

test('common evidence registry folds repeated exact physical refs but rejects same SHA or ID conflicts',()=>{
 const epoch='offline-common-refs-734',cfg={epoch},sha=hash('owner plan'),ref={id:'offline-owner-plan-1234567',name:'portfolio-owner-'+epoch+'-market-source-plan-'+sha+'.json',sha},
  anotherSha=hash('other plan'),next={id:'offline-owner-next-1234567',name:'portfolio-owner-'+epoch+'-market-source-plan-'+anotherSha+'.json',sha:anotherSha};
 eq(ctx._confirmedCanonicalEvidenceRefSet734_(cfg,[ref,clone(ref),next,clone(next)]),[ref,next]);
 assert.throws(()=>ctx._confirmedCanonicalEvidenceRefSet734_(cfg,[ref,{...ref,id:next.id}]),/EVIDENCE_COLLISION/);
 assert.throws(()=>ctx._confirmedCanonicalEvidenceRefSet734_(cfg,[ref,{...next,id:ref.id}]),/EVIDENCE_COLLISION/);
});
test('common lineage evidence plan shares identical root reference and preserves all proven dependencies',()=>{
 const f=commonLineageFixture(commonLineageVm());
 const one=f.g._confirmedPortableEvidencePlan734_(f.cfg,f.io.roots,f.io);
 const two=f.g._confirmedPortableEvidencePlan734_(f.cfg,[...f.io.roots,clone(f.root),clone(f.planRef)],f.io);
 eq(one,two);
 assert.throws(()=>f.g._confirmedPortableEvidencePlan734_(f.cfg,[...f.io.roots,{...f.planRef,id:'different-plan-copy-123456'}],f.io),/EVIDENCE_COLLISION/);
});
test('native C46 GAS connection does not silently fall back to old isolated preflight path',()=>{
 assert.throws(()=>ctx._makeC45GasPersistence734_({integration:'C46'},{}),/C46_COMMON_GAS_REQUIRED/);
});


test('C46 exhaustive pinned receipt inventory rejects omitted, extra, duplicate and unproved classifications',()=>{
 const ref=n=>({id:'offline-original-receipt-'+n,name:'original-'+n,sha:hash('receipt-'+n)}),job=n=>hash('job-'+n);
 const a=hash('active'),b=hash('backup'),x=hash('wait'),date='2027-01-01',raw=hash('raw-job');
 const entries=[{key:a,parents:[b],status:'VERIFIED'},
  {key:b,parents:[],status:'VERIFIED',jobSha:job(1),receiptRef:ref(1),receiptProofSha:hash('independent backup')},
  {key:x,parents:[],status:'WAIT',jobSha:job(2),receiptRef:ref(2),rawJobSha:raw,date,retentionProofSha:hash('retention')}];
 const pendingMarketReceipts=[{jobSha:job(1),ref:ref(1)},{jobSha:job(2),ref:ref(2)}];
 function audit(es,known=pendingMarketReceipts,retainedReport){
  const ordered=es.slice().sort((a,b)=>a.key.localeCompare(b.key)),wait=ordered.filter(e=>e.status==='WAIT');
  const summary={schema:'C46_LINEAGE_COVERAGE_V2',total:ordered.length,verified:ordered.length-wait.length,waiting:wait.length,
   inventorySha:hash(c(ordered.map(e=>e.key).sort())),coverageSha:hash(c(ordered)),requiredRootsSha:hash(c([a])),
   requiredKeysSha:hash(c([a,b].sort())),requiredCount:2,retainedPendingSha:hash(c(wait.map(e=>[e.key,e.jobSha,e.receiptRef.sha,e.rawJobSha,e.date,e.retentionProofSha]))),
   retainedRawJobsSha:hash(c(wait.map(e=>[e.date,e.rawJobSha]))),retainedRawJobsCount:wait.length};
  return ctx._verifyC46CommonCoverage734_({hash},{evidence:{pendingMarketReceipts:known},retainedReport},summary,{entries:ordered,requiredRoots:[a]});
 }
 const report={rows:pendingMarketReceipts.map((p,i)=>({...p,type:'RETAINED',localStatus:i?'WAIT':'RETAINED',
  status:i?'WAIT':'VERIFIED',archiveProofSha:i?null:hash('witness')}))};
 assert.equal(audit(entries,undefined,report).rawJobsCount,1);
 report.rows[0].localStatus='WAIT';
 assert.throws(()=>audit(entries,undefined,report),/RETENTION_UNVERIFIED/);
 assert.equal(audit(entries).rawJobsCount,1);
 assert.equal(audit(entries,[...pendingMarketReceipts,clone(pendingMarketReceipts[0])]).rawJobsCount,1);
 assert.throws(()=>audit(entries.slice(0,2)),/UNCLASSIFIED_PENDING/);
 assert.throws(()=>audit(entries,[...pendingMarketReceipts,{jobSha:job(3),ref:ref(3)}]),/UNCLASSIFIED_PENDING/);
 assert.throws(()=>audit(entries,[pendingMarketReceipts[0]]),/PENDING_CLASSIFICATION/);
 assert.throws(()=>audit([...entries,{...entries[1],key:hash('another entry')}]),/PENDING_CLASSIFICATION/);
 const unproved=clone(entries);delete unproved[1].receiptProofSha;
 assert.throws(()=>audit(unproved),/VERIFIED_RECEIPT_PROOF/);
 assert.throws(()=>ctx._verifyC46CommonCoverage734_({hash},{evidence:{pendingMarketReceipts}},{schema:'C46_LINEAGE_COVERAGE_V1'},{}),/UNCLASSIFIED_PENDING/);
});

test('C46 common operating route drains all existing callbacks, atomically changes one route and restores only with verified continuity',()=>{
 const cfg={integration:'C46',commonConnection:true,projectId:'project',epoch:'candidate_route',candidateSha:hash('route code'),
  roles:{DISPATCH:'d',BACKUP:'b',CONTROL:'c'}};
 const p={proofSha:hash('proof'),seedSha:hash('seed'),preparedSha:hash('prepared')};
 let state={schema:'C46_SINGLE_ROUTE_V1',projectId:cfg.projectId,epoch:cfg.epoch,candidateSha:cfg.candidateSha,roles:cfg.roles,revision:0,mode:'LEGACY',binding:null,claims:{}};
 let route,old=0,next=0,closed=true,reverse=true,canPrepare=true,deny=false,nested=false;
 const auth='owner-grant',io={hash,now:()=>1000,read:()=>clone(state),cas:(a,b)=>{if(c(a)!==c(state))return false;state=clone(b);return true},
  verifyTransition:(_k,x)=>!deny&&x===auth,checkPrepared:()=>canPrepare,verifyClosed:(_s,_r,a,proof)=>closed&&a.id===proof,
  verifyRollback:()=>reverse,
  legacy:(role,e,d,b,id)=>{old++;if(nested){assert.equal(route.drain(p,auth).status,'DRAINING');assert.equal(route.activate(p,auth).status,'HELD');assert.equal(route.run('BACKUP',{triggerUid:'b'}).status,'INERT');}return {result:role,closeProof:id}},
  candidate:(role,e,d,b,id)=>{next++;eq(b,p);return {result:role,closeProof:id}}};
 route=ctx._makeC46OperatingRoute734_(io,cfg);
 assert.equal(route.run('DISPATCH',{triggerUid:'d'}).status,'EXECUTED');
 assert.throws(()=>route.run('DISPATCH',{triggerUid:'b'}),/TRIGGER/);
 assert.equal(route.drain(p,'wrong').status,'HELD');
 canPrepare=false;assert.equal(route.drain(p,auth).status,'HELD');canPrepare=true;
 nested=true;assert.equal(route.run('DISPATCH',{triggerUid:'d'}).status,'EXECUTED');nested=false;
 assert.equal(route.activate(p,auth).status,'ACTIVE');assert.equal(route.run('CONTROL',{triggerUid:'c'}).status,'INERT');
 assert.equal(route.run('DISPATCH',{triggerUid:'d'}).status,'EXECUTED');assert.equal(route.run('BACKUP',{triggerUid:'b'}).status,'EXECUTED');
 assert.equal(old,2);assert.equal(next,2);
 closed=false;assert.equal(route.run('DISPATCH',{triggerUid:'d'}).status,'CLOSE_HELD');
 assert.equal(route.run('DISPATCH',{triggerUid:'d'}).status,'BUSY_OR_HELD');
 assert.equal(route.rollback(p,auth).status,'HELD');
 closed=true;assert.equal(route.close('DISPATCH',state.claims.DISPATCH.id,state.claims.DISPATCH.id),true);
 reverse=false;assert.equal(route.rollback(p,auth).status,'HELD');reverse=true;
 assert.equal(route.rollback(p,auth).status,'LEGACY');assert.equal(route.run('CONTROL',{triggerUid:'c'}).status,'EXECUTED');
 assert.equal(old,3);assert.equal(next,3);
});
