import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixture} from './confirmed-c-process734-candidate.test.mjs';
const load=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get PropertiesService(){throw Error('LIVE');},get ScriptApp(){throw Error('LIVE');},get Drive(){throw Error('LIVE');},get UrlFetchApp(){throw Error('LIVE');}});
vm.runInContext(['confirmed-input-manifest','confirmed-c-process734-dispatch-display','confirmed-c-process734-compact-queue'].map(load).join('\n'),ctx);
const digest=v=>hash(ctx._confirmedInputCanonical_(v)),DAY='2026-12-29',at=Date.parse(DAY+'T17:00:00+09:00');
const lanes=['KRX','US','F00001','F00002','FX'];
function make({f=fixture(),date=DAY,jobs=null,map=new Map()}={}){
 const req=f.req();jobs=jobs??lanes.map(l=>({...f.job(l),expiresAt:f.body.expiresAt}));
 const rev={scope:'C734_QUEUE_SHADOW_ONLY',epoch:f.cfg.epoch,policySha:req.policySha,expiresAt:f.body.expiresAt,
  jobKeys:jobs.map(f.c.jobKey),previewTargets:{[date]:jobs.map(f.c.jobKey)}};
 const body={schema:1,epoch:f.cfg.epoch,reviewSha:digest(rev),policySha:rev.policySha,revision:1,jobs};
 const state={body,sha:digest(body)};
 let locked=false,loss=false,deny=false,reads=0,writes=0,collects=0,recovers=0,replays=0,nonce=0,uncertain=false,hook=null;
 const lock=fn=>{assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}};
 const props={scope:'C734_COMPACT_SHADOW_ONLY',hash,byteLength:Buffer.byteLength,
  get(k){assert.ok(locked);reads++;return map.get(k)??null;},
  set(k,v){assert.ok(locked);writes++;if(deny)throw Error('quota');map.set(k,v);if(loss){loss=false;throw Error('lost ack');}}};
 const build=(defs=jobs,review=rev)=>ctx._makeConfirmedC734CompactQueue_(f.cfg,f.c,review,date,defs,props);
 let s=build();
 const proof=j=>({key:f.c.jobKey(j),claimId:j.claimId,date:j.date,lane:j.lane,provider:j.provider,outcome:'EXACT_SOURCE_RECEIPT',exactDate:j.date,rawReadback:true,rawSha:hash('raw'+j.lane),receiptSha:hash('receipt'+j.lane)});
 const io={scope:'C734_SYNTHETIC_QUEUE_ONLY',hash,now:f.now,lock,read:()=>s.read(),compareAndSet:(a,b)=>s.compareAndSet(a,b),
  canStart:()=>true,nonce:()=>String(++nonce),collect(j){assert.equal(locked,false);collects++;if(hook)hook(j);if(uncertain)throw Error('lost provider reply');return proof(j);},
  recover(j){assert.equal(locked,false);recovers++;return {...proof(j),independentReadback:true};},
  replay(j,source){assert.equal(locked,false);replays++;return {key:f.c.jobKey(j),date:j.date,provider:j.provider,receiptSha:j.receiptSha,rawSha:j.rawSha,verified:true,replaySha:hash('replay'+j.lane),source};}};
 const dispatch=()=>ctx._makeConfirmedC734DispatchCandidate_(f.cfg,f.c,io,rev);
 return {s,rev,req,jobs,state,f,map,build,lock,seed:()=>lock(()=>s.seed(state)),run:()=>clone(dispatch().run(req)),ready:()=>clone(dispatch().readyHint(req)),
  read:()=>lock(()=>clone(s.read())),restart:()=>{s=build();},counts:()=>({reads,writes,collects,recovers,replays}),
  loss:()=>loss=true,deny:()=>deny=true,uncertain:()=>uncertain=true,hook:x=>hook=x};
}
test('five lanes share one atomic property, survive restart, exactly roundtrip all proof states',()=>{
 const q=make(),s=q.seed();assert.ok(s.bytes<8192);assert.deepEqual(q.read(),q.state);
 for(let i=0;i<10;i++){q.restart();q.run();}
 const got=q.read();assert.ok(got.body.jobs.every(x=>x.status==='EXACT_REPLAY_VERIFIED'));
 assert.equal(q.counts().collects,5);assert.equal(q.counts().replays,5);assert.equal(q.ready().outcome,'PREVIEW_READY_HINT');
 assert.equal(q.map.size,1);assert.equal(q.run().outcome,'IDLE');assert.ok(Buffer.byteLength(q.map.get(s.shard))<8192);
});
test('missed tick, lost property ack and lost provider reply resume existing receipt once',()=>{
 const q=make({jobs:[{...fixture().job(),expiresAt:fixture().body.expiresAt}]});q.seed();q.loss();q.uncertain();
 assert.equal(q.run().actions[0].outcome,'COLLECTION_UNCERTAIN');q.restart();
 q.f.advance(at+5*60000);assert.equal(q.run().actions[0].outcome,'SOURCE_COLLECTED');
 assert.equal(q.run().actions[0].outcome,'EXACT_REPLAY_VERIFIED');assert.equal(q.counts().collects,1);assert.equal(q.counts().recovers,1);
});
test('concurrent tick sees persisted in-flight claim, no repeated source call',()=>{
 const f=fixture(),q=make({f,jobs:[{...f.job(),expiresAt:f.body.expiresAt}]});q.seed();
 q.hook(()=>{q.restart();assert.equal(q.run().outcome,'IDLE');});q.run();
 assert.equal(q.counts().collects,1);assert.equal(q.read().body.jobs[0].status,'SOURCE_COLLECTED');
});
test('missing, tampered, denied or reinitialized checkpoint fails closed before collection',()=>{
 const q=make();assert.throws(q.run,/MISSING_OR_LIMIT/);const s=q.seed();assert.throws(q.seed,/ALREADY_EXISTS/);
 q.deny();assert.throws(q.run,/CHECKPOINT_UNCERTAIN/);assert.equal(q.counts().collects,0);
 q.map.set(s.shard,q.map.get(s.shard).replace('WAITING_SOURCE','RETRY'));assert.throws(q.run,/CORRUPT/);
 q.map.delete(s.shard);assert.throws(q.run,/MISSING_OR_LIMIT/);assert.equal(q.counts().collects,0);
});
test('immutable time window is bound despite identical job identity; plan drift cannot revive claim',()=>{
 const q=make();q.seed();q.run();const changed=q.jobs.map((j,i)=>i===0?{...j,notBefore:j.notBefore+10}:j);
 assert.equal(q.f.c.jobKey(changed[0]),q.f.c.jobKey(q.jobs[0]));
 const bad=q.build(changed);assert.throws(()=>q.lock(()=>bad.read()),/CORRUPT/);
 assert.throws(()=>q.build([...q.jobs,q.jobs[0]]),/CONFIG/);
});
test('70 target-date shards / 350 fully replayed jobs fit each 8KiB value, exact reads only',()=>{
 const f=fixture(),map=new Map();let max=0,oldTotal=0,newTotal=0;
 for(let i=0;i<70;i++){
  const date=new Date(Date.parse(DAY+'T00:00:00Z')-i*86400000).toISOString().slice(0,10);
  const jobs=lanes.map(l=>({...f.job(l),date,notBefore:Date.parse(date+'T00:00:00+09:00'),expiresAt:f.body.expiresAt,
   status:'EXACT_REPLAY_VERIFIED',attempts:3,lastObservedAt:at,nextDue:at,rawSha:hash('raw'+date+l),receiptSha:hash('receipt'+date+l),
   replaySha:hash('replay'+date+l),replaySource:f.actual().source}));
  const q=make({f,date,jobs,map}),s=q.seed();assert.deepEqual(q.read(),q.state);
  max=Math.max(max,s.bytes);newTotal+=s.bytes;oldTotal+=Buffer.byteLength(ctx._confirmedInputCanonical_(q.state));
  assert.equal(q.counts().reads,3);
 }
 assert.equal(map.size,70);assert.ok(max<8192);assert.ok(newTotal<500*1024);assert.ok(newTotal<oldTotal);
 console.log('COMPACT350 '+JSON.stringify({jobs:350,shards:70,maxShardBytes:max,legacyShardedBytes:oldTotal,compactBytes:newTotal,propertyNamesBytes:[...map.keys()].reduce((n,k)=>n+Buffer.byteLength(k),0)}));
});
test('different source generations retain separate digests; corrupted source reference cannot be used',()=>{
 const f=fixture(),jobs=lanes.map((l,i)=>({...f.job(l),expiresAt:f.body.expiresAt,status:'EXACT_REPLAY_VERIFIED',
  rawSha:hash('raw'+l),receiptSha:hash('receipt'+l),replaySha:hash('replay'+l),
  replaySource:{...f.actual().source,sourceGeneration:i+1,manifestSha:hash('m'+i)}}));
 const q=make({f,jobs}),s=q.seed();assert.deepEqual(q.read(),q.state);assert.ok(s.bytes<8192);
 const parsed=JSON.parse(q.map.get(s.shard));assert.equal(parsed.body.sources.length,5);
 parsed.body.rows[0][1].replaySource=5;parsed.sha=digest(parsed.body);
 q.map.set(s.shard,ctx._confirmedInputCanonical_(parsed));
 assert.throws(q.run,/SOURCE_INDEX/);assert.equal(q.counts().collects,0);
 console.log('COMPACT_MIXED '+s.bytes);
});
