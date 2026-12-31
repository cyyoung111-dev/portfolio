import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS')},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS')}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-c4-checkpoint-calculator734','confirmed-c4-month-runtime734','confirmed-c4-replay734','confirmed-c4-migration734'].map(load).join('\n'),ctx);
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
function runtimeFixture(){
 const local=new Map(),external=new Map(),queue=[],backed=new Set(),navIndex=new Map();
 let head=null,lost=false;const stats={localReads:0,localWrites:0,externalChecks:0,externalWrites:0,externalReads:0,headWrites:0,localBytes:0,externalBytes:0};
 const readMap=(map,r,isExternal)=>{const t=map.get(r.sha);if(isExternal){stats.externalReads++;stats.externalBytes+=Buffer.byteLength(t||'')}else{stats.localReads++;stats.localBytes+=Buffer.byteLength(t||'')}return t??null};
 const io={hash,now:()=>1000,readHead:()=>clone(head),readLocal:r=>readMap(local,r,false),readExternal:r=>readMap(external,r,true),
 ensureLocal(r,t){assert.equal(hash(t),r.sha);if(!local.has(r.sha)){stats.localWrites++;local.set(r.sha,t)}return {ref:r,text:local.get(r.sha),verified:true}},
 verifyWork:(w)=>w,verifyInput:(k,x)=>({verified:true,kind:k,component:x}),
 readHistoricalNavGroups(keys){const refs=keys.map(k=>navIndex.get(c(k)));return {verified:refs.every(Boolean),refs}},
 commitHead(expected,next,obligation){if(c(head)!==c(expected))return false;head=clone(next);stats.headWrites++;queue.push({head:clone(obligation.backup),cursor:0});if(lost){lost=false;throw Error('ACK_LOST')}return true},
 nextBackup:()=>queue.length?clone(queue[0]):null,
 verifyExternalBatch(rs){stats.externalChecks++;return rs.filter(r=>external.has(r.sha)&&hash(external.get(r.sha))===r.sha)},
 ensureExternal(r,t){if(external.has(r.sha)&&external.get(r.sha)!==t)throw Error('EXTERNAL_CONFLICT');if(!external.has(r.sha)){stats.externalWrites++;external.set(r.sha,t)}return {ref:r,text:external.get(r.sha),verified:true}},
 verifyRestoreManifest(r,m,refs){return refs.every(x=>external.has(x.sha)&&hash(external.get(x.sha))===x.sha)&&(!m.previous||backed.has(m.previous.sha))},
 commitBackup(job,cursor,done){assert.equal(c(job),c(queue[0]));if(done){backed.add(job.head.sha);queue.shift()}else queue[0].cursor=cursor;return true}
 };
 const machine=ctx._makeC4MonthlyRuntime734_(io,{epoch:'synthetic-c4'});
 function req(d,data,extra={}){const changes=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,{schema:schema[k],asOf:d,data:v}]));return {status:'READY',scope:'C4_ISOLATED734',verified:true,date:d,base:clone(head),workSha:hash(c([d,changes,extra])),changes,sourceRefs:[],...extra}}
 function drain(){let n=0;while(queue.length){assert.ok(++n<30);machine.backupStep(3)}return n}
 function navGroup(g){const body=c({epoch:'synthetic-c4',kind:'navGroup',body:g}),r={kind:'navGroup',sha:hash(body)};local.set(r.sha,body);navIndex.set(c({code:g.code,sourceDate:g.sourceDate}),r);return r}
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
