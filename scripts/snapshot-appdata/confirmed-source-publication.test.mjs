import test from 'node:test';
import './confirmed-nav-rotation734.test.mjs';
import './confirmed-historical-nav-recovery.test.mjs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex'),clone=v=>JSON.parse(JSON.stringify(v));
const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET');},get UrlFetchApp(){throw Error('LIVE_NETWORK');}});
vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-input-authority','confirmed-financial-calculator','confirmed-calculation-coordinator','confirmed-portfolio-runtime','confirmed-source-publication','confirmed-historical-nav-recovery']
 .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
const canonical=v=>ctx._confirmedInputCanonical_(v),manifest=v=>clone(ctx._confirmedInputManifest_(v,hash));
const date='2026-12-10',prev='2026-12-09';
const layouts=vm.runInContext('CONFIRMED_SOURCE_LAYOUT_',ctx);
function fixture(extraDomestic=false,extraFunds=false,rollingExisting=[]){
 const sheets={};
 const rows={
  ledger:[[prev,'buy','','Domestic',5930,10,100,'주식','','','','','','fixture-trade-1'],[date,'sell','','Domestic',5930,2,110,'주식','','','','','','fixture-trade-2'],[prev,'buy','','US stock','NVDA',2,7000,'주식','','','',5,1400,'fixture-trade-3']],
  nav:[],fundUnits:[],
  closingPrices:[[date,5930,'Domestic',120,'','KRX'],[prev,'NVDA','US stock',6,'','NH_CLOSE']],
  fx:[[prev,'USD',1400,'synthetic-official-fx','MAR']],
  referenceData:[[5930,'Domestic','주식','','','KR'],['NVDA','US stock','주식','','USD','US']]
 };
 if(extraDomestic){rows.referenceData.push(['000660','Second Domestic','주식','','','KR']);rows.closingPrices.push([date,'000660','Second Domestic',150,'','KRX']);}
 if(extraFunds)rows.referenceData.push(['F00001','Hanwha Fund','펀드','','KRW','KR'],['F00002','KB Fund','펀드','','KRW','KR']);
 if(rollingExisting.includes('F00001'))rows.nav.push(['2026-12-17','F00001','Hanwha Fund',1200,'2026-12-17',1000,1200,'','HANWHA_2045_CRPE']);
 if(rollingExisting.includes('F00002'))rows.nav.push(['2026-12-18','F00002','KB Fund',1200,'2026-12-18',1000,1200,'','KB_VALUE_ST']);
 if(rollingExisting.includes('CLOSE'))rows.closingPrices.push(['2026-12-21','005930','Domestic',130,'','NH_CLOSE']);
 for(const [n,spec] of Object.entries(layouts))sheets[spec.sheet]=[Array.from(spec.header),...rows[n]];
 let reads=0,objectReads=0,writes=0,locked=false,sourceFence=false,head=null,pending=null,objects=new Map(),seq=0;
 const ss={getId:()=>'synthetic-sheet',getSheetByName(name){
  assert.ok(sourceFence,'source capture must hold verified fence');
  assert.notEqual(name,'설정');reads++;
  const v=sheets[name];if(!v)return null;
  return {getLastRow:()=>v.length,getLastColumn:()=>v[0].length,getRange:(r,c,n,w)=>({getValues:()=>clone(v.slice(r-1,r-1+n).map(x=>x.slice(c-1,c-1+w)))})};
 }};
 const port={hash,bytes:s=>Buffer.byteLength(s),lock(fn){assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  getHead:()=>clone(head),setHead:v=>{head=clone(v);},getPending:()=>clone(pending),setPending:v=>{pending=clone(v);},
  createObject(name,text){const id='source_fixture_object_'+(++seq);objects.set(id,{name,text});return {id,name};},readObject:r=>{objectReads++;return objects.get(r.id);}};
 const epoch='source-fixture-epoch',cfg={epoch,maxObjectBytes:1000000};
 const authority=ctx._makeConfirmedInputAuthority_(port,cfg);
 const runtime={publishInputs(bundle,expected){assert.equal(sourceFence,true);writes++;return authority.publishInputs(bundle,expected);}};
 const io={spreadsheetId:'synthetic-sheet',targetDate:date,hash,formatDate(){throw Error('unexpected date');},
  withVerifiedReadFence(fn){sourceFence=true;try{return fn();}finally{sourceFence=false;}},
  readVerifiedEvidence(data){return Object.fromEntries(Object.entries(data).map(([n,v])=>{
   // Rolling regression fixtures include already committed rows beyond the
   // initial valuation date. Evidence must cover those actual fixture rows.
   const asOf=['nav','closingPrices'].includes(n)?[date,...v.map(r=>r[0])].sort().at(-1):date;
   const krx=n==='closingPrices'?[date,...v.filter(r=>r[5]==='KRX'||(r[5]==='NH_CLOSE'&&/^[0-9][0-9A-Z]{5}$/.test(r[1]))).map(r=>r[0])].sort().at(-1):null;
   return [n,{schema:layouts[n].schema,revision:'rev-'+hash(canonical(v)).slice(0,16),origin:'synthetic-provider',asOf,confirmed:true,
    marketDates:{KRX:krx,US:n==='closingPrices'?prev:null,FX:n==='fx'?prev:null},contentSha:hash(canonical(v))}];
  }));}};
 const capture=()=>io.withVerifiedReadFence(()=>ctx._captureConfirmedLegacySheets_(ss,io.spreadsheetId,io.formatDate));
 const data=capture(),initial=ctx._prepareConfirmedSourcePublication_(data,io.readVerifiedEvidence(data),null,hash).bundle;
 const m=manifest(initial),rowsSeed=clone(ctx._makeConfirmedFinancialCalculator_()({kind:'DAILY_CLOSE',date,manifest:m.manifest,inputs:data,calculationVersion:initial.calculationVersion})).rows;
 authority.initialize(initial,{schema:1,epoch,generation:1,digest:hash(JSON.stringify(rowsSeed)),source:m.source,rows:rowsSeed,journal:[]});
 const publish=(prior=initial)=>ctx._publishConfirmedLegacyInputs_(runtime,ss,prior,io);
 return {sheets,ss,io,initial,authority,capture,publish,port,epoch,objectReads:()=>objectReads,count:()=>seq,writes:()=>writes,reads:()=>reads,head:()=>clone(head)};
}
test('read-only actual source layout normalization and verified no-op preserve generation',()=>{
 const f=fixture(),d=f.capture();assert.equal(d.ledger[0][4],'005930');assert.equal(d.referenceData.codeRows[0][0],'005930');
 assert.deepEqual(clone(d.referenceData.settings),{});
 const first=f.head();assert.equal(f.publish().outcome,'UNCHANGED');assert.deepEqual(f.head(),first);assert.equal(f.count(),2);
});
test('confirmed FX change publishes one input generation, preserving previous snapshot and rejecting stale publication',()=>{
 const f=fixture(),initial=f.head();f.sheets['환율이력'][1][2]=1500;
 const result=f.publish();assert.equal(result.outcome,'PERSISTED');assert.equal(result.source.sourceGeneration,2);assert.equal(f.count(),3);
 assert.deepEqual(f.head().snapshot,initial.snapshot);
 f.sheets['환율이력'][1][2]=1600;assert.throws(()=>f.publish(),/STALE_INPUT/);assert.equal(f.count(),3);
});
test('mismatched evidence, wrong header, source drift and missing FX are stopped before publishing',()=>{
 for(const type of ['hash','header','drift','fx']){
  const f=fixture(),before=f.head(),original=f.io.readVerifiedEvidence;
  let expected;
  if(type==='hash'){f.io.readVerifiedEvidence=d=>{const e=original(d);e.fx.contentSha='0'.repeat(64);return e;};expected=/EVIDENCE_MISMATCH/;}
  if(type==='header'){f.sheets['거래이력'][0][0]='wrong';expected=/HEADER/;}
  if(type==='drift'){f.io.readVerifiedEvidence=d=>{const e=original(d);f.sheets['환율이력'][1][2]=1500;return e;};expected=/SOURCE_DRIFT/;}
  if(type==='fx'){f.sheets['환율이력'].splice(1);expected=/확정 환율 없음/;}
  assert.throws(()=>f.publish(),expected);assert.deepEqual(f.head(),before);assert.equal(f.count(),2);assert.equal(f.writes(),0);
 }
});

test('legacy fund-unit ISO timestamp normalizes to KST across midnight without changing effective date',()=>{
 const f=fixture();
 const row=['F00001','Fund','HANWHA_2045_CRPE',date,1000,'2026-12-10T16:04:05.678Z'];
 f.sheets['펀드좌수'].push(row);
 f.io.formatDate=(d,pattern)=>{
  assert.equal(pattern,'yyyy-MM-dd HH:mm:ss');
  return new Date(d.getTime()+9*3600000).toISOString().slice(0,19).replace('T',' ');
 };
 const first=f.capture();
 assert.equal(first.fundUnits[0][3],date);
 assert.equal(first.fundUnits[0][5],'2026-12-11 01:04:05');
 assert.equal(row[5],'2026-12-10T16:04:05.678Z');
 row[5]='2026-12-11 01:04:05';assert.equal(hash(canonical(first)),hash(canonical(f.capture())));
 for(const invalid of ['2026-02-30T16:04:05.678Z','2026-12-10T16:04:05','2026-12-10 24:00:00','2026-12-10 12:60:00']){
  row[5]=invalid;assert.throws(()=>f.capture(),/TIMESTAMP/);
 }
});

test('live-layout extra transaction and FX provenance columns survive capture and change the confirmed input hash',()=>{
 const f=fixture(),d=f.capture();
 assert.equal(d.ledger[2][11],5);assert.equal(d.ledger[2][12],1400);assert.equal(d.ledger[2][13],'fixture-trade-3');
 assert.equal(d.fx[0][3],'synthetic-official-fx');assert.equal(d.fx[0][4],'MAR');
 const initial=f.head();f.sheets['환율이력'][1][3]='synthetic-official-fx-corrected';
 const result=f.publish();assert.equal(result.outcome,'PERSISTED');
 assert.notEqual(result.source.manifestSha,manifest(f.initial).source.manifestSha);
 assert.deepEqual(f.head().snapshot,initial.snapshot);
});

test('market delta prepares verified append-only candidate without publishing or changing FX or ledger',()=>{
 const f=fixture(),prior=clone(f.initial),expectedSource=manifest(prior).source;
 const rows=[[date,'NVDA','US stock',7,'','NH_CLOSE']],ref={sha:hash('verified-extract')};
 const p={confirmed:true,sourceEvidenceVerified:true,receiptSha:ref.sha,kind:'closingPrices',rawSha:hash('raw'),rowsSha:hash(canonical(rows)),provider:'NH',sourceDate:date,rows};
 const req={expectedSource,extractRefs:[ref],targetDates:[date]};
 const io={hash,readVerifiedExtract:()=>p,calculate:ctx._makeConfirmedFinancialCalculator_(),
  verifyCoverage({data}){return {confirmed:true,coverageSha:hash('coverage'),evidence:f.io.readVerifiedEvidence(data)};}};
 const result=clone(ctx._prepareConfirmedMarketDelta734_(prior,req,io));
 assert.equal(result.outcome,'PREPARED_NOT_LINKED');assert.equal(result.nextSource.sourceGeneration,2);
 assert.deepEqual(result.data.fx,prior.inputs.fx.data);assert.deepEqual(result.data.ledger,prior.inputs.ledger.data);
 assert.equal(result.data.closingPrices.length,prior.inputs.closingPrices.data.length+1);
 assert.equal(result.impacts.length,1);assert.equal(f.count(),2);
 assert.throws(()=>ctx._prepareConfirmedMarketDelta734_(prior,{...req,expectedSource:{...expectedSource,sourceGeneration:2}},io),/REQUEST/);
 assert.throws(()=>ctx._prepareConfirmedMarketDelta734_(prior,req,{...io,verifyCoverage:()=>null}),/COVERAGE/);
 p.rows=[[date,'005930','Domestic',999,'','KRX']];p.rowsSha=hash(canonical(p.rows));
 assert.throws(()=>ctx._prepareConfirmedMarketDelta734_(prior,req,io),/CONFLICT/);assert.equal(f.count(),2);
});

test('independent NAV primary uses exact class endpoints, excludes same day and skips weekend without fetching',()=>{
 const req={today:'2026-12-14',from:'2026-12-04',to:'2026-12-11',closed:[],code:'F00001'};
 let calls=0,body=JSON.stringify({list:[{wkdate:'20261210',price:'1,234.56'},{wkdate:'20261214',price:'9999'}]});
 const io={hash,hashBytes:hash,get(url,referer){calls++;assert.match(url,/fundCd=008942/);assert.match(referer,/hanwhafund/);return {status:200,bytes:body,text:body};}};
 assert.equal(ctx._collectIndependentNavPrimary734_({...req,today:'2026-12-12'},io).outcome,'NON_COLLECTION_DAY');
 assert.equal(calls,0);
 const r=clone(ctx._collectIndependentNavPrimary734_(req,io));assert.deepEqual(r.rows,[{date:'2026-12-10',nav:1234.56}]);
 assert.equal(r.rawSha,hash(body));assert.equal(calls,1);
 body=JSON.stringify([{gijunYmd:'20261210',gijunGa:2020.81}]);
 const kb=clone(ctx._collectIndependentNavPrimary734_({...req,code:'F00002'},{...io,get(url){assert.match(url,/fundCd=KR5223AQ0185/);return {status:200,bytes:body,text:body};}}));
 assert.equal(kb.rows[0].nav,2020.81);
 assert.equal(ctx._collectIndependentNavPrimary734_(req,{...io,get:()=>({status:403})}).outcome,'PROVIDER_UNAVAILABLE');
 assert.throws(()=>ctx._collectIndependentNavPrimary734_({...req,to:req.today},io),/REQUEST/);
});
test('Hanwha exclusive transport start keeps the exact approved NAV date and does not broaden accepted rows',()=>{
 const req={today:'2026-12-17',from:'2026-12-15',to:'2026-12-15',closed:[],code:'F00001'};
 let requests=0;
 const io={hash,hashBytes:hash,get(url){
  requests++;const q=new URL(url);
  assert.equal(q.searchParams.get('fundCd'),'008942');
  assert.equal(q.searchParams.get('startDate'),'2026-12-14');
  assert.equal(q.searchParams.get('endDate'),req.to);
  const body=JSON.stringify({list:[{wkdate:'2026-12-14',price:'1001.00'},{wkdate:'2026-12-15',price:'1002.34'},{wkdate:'2026-12-16',price:'1003.00'}]});
  return {status:200,bytes:body,text:body};
 }};
 const result=clone(ctx._collectIndependentNavPrimary734_(req,io));
 assert.equal(result.outcome,'SOURCE_ONLY');
 assert.deepEqual(result.rows,[{date:req.to,nav:1002.34}]);
 assert.equal(requests,1);
});
test('approved NAV normalization uses committed active fund units and checks actual public-date conflicts',()=>{
 const f=fixture(),b=clone(f.initial);
 b.inputs.referenceData.data.codeRows.push(['F00001','Fund','펀드','','KRW','KR']);
 b.inputs.fundUnits.data.push(['F00001','Fund','HANWHA_2045_CRPE',prev,2000,'']);
 for(const n of ['referenceData','fundUnits'])b.inputs[n].contentSha=hash(canonical(b.inputs[n].data));
 const rows=[{date,effectiveDate:date,nav:1200}];
 const proof={code:'F00001',provider:'HANWHA_2045_CRPE',classId:'008942',confirmed:true,sourceEvidenceVerified:true,
  receiptSha:hash('fixture receipt'),rawSha:hash('fixture raw'),rows,rowsSha:hash(canonical(rows))};
 const r=clone(ctx._normalizeIndependentNavExtract734_(b,proof,hash));
 assert.deepEqual(r.rows,[[date,'F00001','Fund',1200,date,2000,2400,'','HANWHA_2045_CRPE']]);
 b.inputs.nav.data.push([date,'F00001','Fund',1199,date,2000,2398,'','HANWHA_2045_CRPE']);
 b.inputs.nav.contentSha=hash(canonical(b.inputs.nav.data));
 assert.throws(()=>ctx._normalizeIndependentNavExtract734_(b,proof,hash),/SOURCE_CONFLICT/);
 b.inputs.nav.data[0][3]=1200;b.inputs.nav.contentSha=hash(canonical(b.inputs.nav.data));
 assert.equal(ctx._normalizeIndependentNavExtract734_(b,proof,hash).rows.length,0);
});

test('independent KB fallback verifies exact class, three raw receipts and overlap; weekend never calls',()=>{
 const req={today:'2026-12-14',from:'2026-12-04',to:'2026-12-11',closed:[],code:'F00002'};
 const ds=['2026-12-09','2026-12-10','2026-12-11'],code='KR5223AQ0185';
 const grid=ds.map((d,i)=>({TRD_DT:d.replace(/-/g,'.'),STD_PRC:String(1000+i)}));
 const naver={fundCode:code,prices:ds.map((d,i)=>({tradeDate:d,basePrice:1000+i}))};
 const info={Data:[[{FUND_CD:code,FUND_NM:'KB 밸류포커스 S-T',TRD_DT:'20261211',STD_PRC:'1002'}]]};
 let calls=0;
 const io={hash,hashBytes:hash,get(url){calls++;if(url.includes('funetf'))return {status:403};
  const body=JSON.stringify(url.includes('GetFundInfo')?info:url.includes('GetFundRateGrid')?{Data:[grid]}:naver);
  return {status:200,bytes:body,text:body};}};
 assert.equal(ctx._collectIndependentNav734_({...req,today:'2026-12-12'},io).outcome,'NON_COLLECTION_DAY');assert.equal(calls,0);
 const r=clone(ctx._collectIndependentNav734_(req,io));assert.equal(r.source,'NAVER_FUNDGUIDE_ST');assert.equal(r.raw.length,3);assert.equal(r.rows.length,3);assert.equal(calls,4);
 const single={...req,from:'2026-12-11'};
 assert.deepEqual(clone(ctx._collectIndependentNav734_(single,io)).rows,[{date:'2026-12-11',nav:1002}]);
 // Three prior agreed anchors remain available even if Friday is absent
 // from Naver. No candidate may be emitted for the single requested date.
 grid.unshift({TRD_DT:'2026.12.08',STD_PRC:'999'});
 naver.prices.unshift({tradeDate:'2026-12-08',basePrice:999});
 const friday=naver.prices.pop();
 const missing=clone(ctx._collectIndependentNav734_(single,io));
 assert.equal(missing.outcome,'NO_PUBLISHED_ROWS');assert.equal(missing.raw.length,3);assert.deepEqual(missing.rows,[]);
 naver.prices.push(friday);
 naver.prices[0].basePrice=998;assert.throws(()=>ctx._collectIndependentNav734_(single,io),/PRICE_CONFLICT/);
 naver.prices[0].basePrice=999;naver.prices.splice(0,2);
 assert.throws(()=>ctx._collectIndependentNav734_(single,io),/OVERLAP/);
});
test('regular close extract requires exact open session, unadjusted quote and verified receipt',()=>{
 const f=fixture(),b=clone(f.initial);
 const rows=[{date,code:'005930',price:120,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'}];
 const p={confirmed:true,sourceEvidenceVerified:true,sourceDate:date,sessionStatus:'OPEN',provider:'NH_REGULAR_CLOSE',
  rawSha:hash('raw'),receiptSha:hash('receipt'),sessionEvidenceSha:hash('session'),rows,rowsSha:hash(canonical(rows))};
 const r=clone(ctx._normalizeIndependentCloseExtract734_(b,p,hash));assert.deepEqual(r.identical,['005930']);assert.equal(r.rows.length,0);
 b.inputs.closingPrices.data=b.inputs.closingPrices.data.filter(x=>x[1]!=='005930');
 b.inputs.closingPrices.contentSha=hash(canonical(b.inputs.closingPrices.data));
 const next=clone(ctx._normalizeIndependentCloseExtract734_(b,p,hash));assert.deepEqual(next.rows,[[date,'005930','Domestic',120,'','NH_CLOSE']]);
 assert.throws(()=>ctx._normalizeIndependentCloseExtract734_(b,{...p,sessionStatus:'CLOSED'},hash),/EVIDENCE/);
 rows[0].unadjustedVerified=false;p.rowsSha=hash(canonical(rows));assert.throws(()=>ctx._normalizeIndependentCloseExtract734_(b,p,hash),/ROW/);
});


test('independent NH close retains provider byte hashes, exact dates and missing coverage without approving publication',()=>{
 const req={date:'2026-12-11',codes:['005930','000660']};
 let calls=0,invalid=false;
 const io={hash,hashBytes:hash,now:()=> '2026-12-12T09:00:00Z',
  session:d=>({date:d,market:'KRX',verified:true,status:'OPEN',evidenceSha:hash('official session fixture')}),
  post(path,p){calls++;assert.equal(path,'/krstock/quote/v1/currentDaily');
   assert.equal(p.market_cd,'KRX');if(p.iem_cd==='000660')return {status:429};
   const body=JSON.stringify({Output_0:[{bsop_date:'20261210',stck_clpr:'99'},
    {bsop_date:'20261211',iem_cd:invalid?'999999':p.iem_cd,stck_clpr:'120'}]});
   return {status:200,bytes:body,text:body,unadjustedVerified:true};}};
 const r=clone(ctx._collectIndependentNhClose734_(req,io));
 assert.equal(r.outcome,'PARTIAL_SOURCE_ONLY');assert.equal(r.confirmed,false);assert.equal(r.sourceEvidenceVerified,false);
 assert.deepEqual(r.missing,['000660']);assert.equal(r.rows[0].price,120);assert.equal(r.raw.length,1);
 assert.equal(r.rawSha,hash(canonical(r.raw)));assert.equal(r.rowsSha,hash(canonical(r.rows)));assert.equal(calls,2);
 assert.equal(ctx._collectIndependentNhClose734_({...req,date:'2026-12-12'},io).outcome,'NON_COLLECTION_DAY');assert.equal(calls,2);
 assert.equal(ctx._collectIndependentNhClose734_({...req,date:'2026-12-14'},io).outcome,'SESSION_NOT_READY');assert.equal(calls,2);
 invalid=true;assert.throws(()=>ctx._collectIndependentNhClose734_(req,io),/IDENTITY/);
 assert.throws(()=>ctx._collectIndependentNhClose734_(req,{...io,session:()=>null}),/SESSION_EVIDENCE/);
});


test('domestic provider orchestration stops all NH batches after auth/rate limit and uses verified KRX raw readback for missing codes',()=>{
 const codes=Array.from({length:37},(_,i)=>String(100000+i)),date='2026-12-11';
 const stored=new Map();let nh=0,krx=0;
 const body=(data)=>{const text=JSON.stringify(data);return {status:200,bytes:text,text,unadjustedVerified:true};};
 const io={hash,hashBytes:hash,decodeRaw:x=>x,now:()=> '2026-12-14T02:00:00Z',
  session:d=>({date:d,market:'KRX',verified:true,status:'OPEN',evidenceSha:hash('session')}),
  post(path,p){nh++;if(nh===2)return {status:429};return body({Output_0:[{bsop_date:'20261211',iem_cd:p.iem_cd,stck_clpr:'120'}]});},
  krxReleased:()=>true,getKrx(path,p){krx++;assert.equal(p.basDd,'20261211');
   return body({OutBlock_1:krx===1?codes.slice(1).map(c=>({BAS_DD:'20261211',ISU_CD:c,TDD_CLSPRC:'1,200'})):[]});},
  storePrivateRaw(meta,bytes){const ref=meta.provider+':'+meta.scope;stored.set(ref,bytes);return ref;},readPrivateRaw:ref=>stored.get(ref)};
 const r=clone(ctx._collectIndependentDomesticClose734_({date,codes},io));
 assert.equal(r.outcome,'SOURCE_ONLY');assert.equal(r.rows.length,37);assert.equal(r.missing.length,0);
 assert.equal(r.blockedStatus,429);assert.equal(nh,2);assert.equal(krx,3);assert.equal(r.retained.length,4);
 assert.equal(r.confirmed,false);assert.equal(r.extracts.length,2);assert.equal(r.extracts[1].provider,'KRX_OFFICIAL');
 nh=0;krx=0;const partial=clone(ctx._collectIndependentDomesticClose734_({date,codes},{...io,krxReleased:()=>false}));
 assert.equal(partial.missing.length,36);assert.equal(nh,2);assert.equal(krx,0);
 nh=0;assert.throws(()=>ctx._collectIndependentDomesticClose734_({date,codes},{...io,readPrivateRaw:()=> 'tampered'}),/RAW_READBACK/);
 nh=0;krx=0;assert.equal(ctx._collectIndependentDomesticClose734_({date:'2026-12-12',codes},io).outcome,'NON_COLLECTION_DAY');
 assert.equal(nh,0);assert.equal(krx,0);
});


test('owner transport binds independent project credentials and private immutable raw objects without granting publication',()=>{
 const objects=new Map(),props={confirmed_install_config_v1:JSON.stringify({epoch:'new-project-epoch',projectId:'new-project'}),
  NHPLUG_APP_KEY:'fixture-key',NHPLUG_APP_SECRET:'fixture-secret',krx_auth_key:'fixture-primary',krx_api_key:'fixture-alt'};
 const calls=[];let tokenCalls=0,sleep=0;
 const env={hash,hashBytes:hash,now:()=>Date.parse('2026-12-14T02:00:00Z'),projectId:()=> 'new-project',
  get:k=>props[k],sleep:n=>sleep+=n,encodeRaw:s=>Buffer.from(s).toString('base64'),decodeBase64:s=>Buffer.from(s,'base64').toString(),
  decodeRaw:s=>s,withUserLock:fn=>fn(),find:n=>[...objects.values()].filter(x=>x.name===n),
  create(name,text){const v={id:'private_source_object_'+(objects.size+1),name,text};objects.set(v.id,v);return v;},
  readAppData:r=>objects.get(r.id),fetch(url,opt){calls.push([url,opt]);if(url.includes('/oauth2/token')){tokenCalls++;return {status:200,text:JSON.stringify({access_token:'fixture-token',expires_in:3600})};}
   if(url.includes('nhplug'))return {status:200,bytes:'{}',text:'{}'};
   return {status:opt.headers.AUTH_KEY==='fixture-primary'?403:200,bytes:'{}',text:'{}'};}};
 const calendar={session:()=>null,krxReleased:()=>false,nhUnadjustedReviewed:true,krxUnadjustedReviewed:true};
 const io=ctx._makeIndependentCloseOwnerIo734_(env,calendar);
 const input={market_cd:'KRX',iem_cd:'005930',array_cnt:'200',view_main_yn:'Y'};
 assert.equal(io.post('/krstock/quote/v1/currentDaily',input).unadjustedVerified,true);
 io.post('/krstock/quote/v1/currentDaily',input);assert.equal(tokenCalls,1);assert.equal(sleep,2000);
 assert.equal(io.getKrx('/svc/apis/sto/stk_bydd_trd',{basDd:'20261211'}).status,200);
 assert.equal(calls.length,5);
 const bytes='{}',meta={provider:'NH_REGULAR_CLOSE',scope:'005930',date:'2026-12-11',rawSha:hash(bytes)};
 const ref=io.storePrivateRaw(meta,bytes);assert.equal(io.readPrivateRaw(ref),bytes);
 assert.equal(io.storePrivateRaw(meta,bytes),ref);assert.equal(objects.size,1);
 assert.throws(()=>io.post('/unapproved',input),/NH_REQUEST/);
 assert.throws(()=>ctx._makeIndependentCloseOwnerIo734_({...env,projectId:()=> 'other'},calendar),/PROJECT/);
 props.NHPLUG_APP_KEY='';assert.equal(ctx._makeIndependentCloseOwnerIo734_(env,calendar).post('/krstock/quote/v1/currentDaily',input).status,401);
});

test('actual NH YY/MM/DD date representation matches only exact Gregorian year-first date',()=>{
 const req={date:'2026-12-11',codes:['102970']};
 const io={hash,hashBytes:hash,now:()=> '2026-12-12T11:05:00Z',
  session:d=>({date:d,market:'KRX',verified:true,status:'OPEN',evidenceSha:hash('session')})};
 const run=(dates)=>ctx._collectIndependentNhClose734_(req,{...io,post(){
  const body=JSON.stringify({Output_0:dates.map(d=>({bsop_date:d,stck_clpr:'120'}))});
  return {status:200,bytes:body,text:body,unadjustedVerified:true};}});
 assert.equal(run(['26/12/10','26/12/11','25/12/11']).rows.length,1);
 assert.equal(run(['26/12/10','25/12/11']).rows.length,0);
 assert.equal(run(['20261211']).rows.length,1);
 assert.equal(run(['2026-12-11']).rows.length,1);
 assert.equal(run(['12/11/26']).rows.length,0); // no month-first guessing
 assert.throws(()=>run(['26/12/11','20261211']),/DUPLICATE_DATE/);
 for(const d of ['26/02/30','26/13/11','26/12/1','2026/12/11','2026--12-11','26-12-11','',null,20261211])
  assert.throws(()=>run([d]),/DATE_FORMAT/);
});

test('existing source schedule collects reviewed jobs, skips repeat and never confirms publication',()=>{
 const f=fixture(),prior=f.initial,date='2026-12-11',now=Date.parse('2026-12-14T10:00:00Z'),handler='runDailyPortfolioClose1900';
 const job={runDate:'2026-12-14',handler,kind:'CLOSE',targetDate:date,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),nhContractSha:hash('NH contract'),nhUnadjustedReviewed:true,session:{date,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')}};
 const nav={runDate:job.runDate,handler,kind:'NAV',code:'F00001',from:'2026-12-04',to:date,closed:[],calendarEvidenceSha:job.calendarEvidenceSha,runDayStatus:'OPEN'};
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:now+3600000,receiptSha:hash('plan'),jobs:[job,nav]};
 const receipts=new Map();let calls=0;
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  collectClose(req){calls++;assert.equal(req.date,date);assert.equal(req.codes[0],'005930');return {outcome:'SOURCE_ONLY',rows:[],confirmed:false};},
  collectNav(req){calls++;assert.equal(req.code,'F00001');return {outcome:'SOURCE_ONLY',rows:[],confirmed:false};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const req={handler,today:'2026-12-14'};
 const result=ctx._runIndependentScheduledSource734_(req,io);
 assert.equal(result.outcome,'SOURCE_COLLECTION_CHECKED');assert.equal(result.confirmed,false);assert.equal(calls,2);
 assert.equal(ctx._runIndependentScheduledSource734_(req,io).jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');assert.equal(calls,2);
 assert.equal(ctx._runIndependentScheduledSource734_(req,{...io,readPlan:()=>null}).outcome,'SOURCE_PLAN_NOT_CONFIGURED');
 assert.equal(ctx._runIndependentScheduledSource734_({...req,today:'2026-12-12'},{...io,now:()=>Date.parse('2026-12-12T10:00:00Z')}).outcome,'NON_COLLECTION_DAY');
 assert.throws(()=>ctx._runIndependentScheduledSource734_(req,{...io,readPlan:()=>({...plan,jobs:[job,job]})}),/AMBIGUOUS_JOB/);
 assert.equal(f.writes(),0);
});

test('a later collection failure preserves the first independently stored receipt and stops without publication or retry',()=>{
 const f=fixture(),prior=f.initial,today='2026-12-14',now=Date.parse(today+'T00:00:00Z'),handler='runPortfolioMorningKrxBackfill0845';
 const jobs=['F00001','F00002'].map(code=>({runDate:today,handler,kind:'NAV',code,from:'2026-12-11',to:'2026-12-11',closed:[],calendarEvidenceSha:hash('calendar'),runDayStatus:'OPEN'}));
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:now+3600000,receiptSha:hash('plan'),jobs};
 let calls=[],saved=[],receipts=new Map(),failAt='PROVIDER_COLLECTION';
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  collectClose(){throw Error('unexpected CLOSE');},collectNav(req){calls.push(req.code);
   if(req.code==='F00002'&&failAt==='PROVIDER_COLLECTION')throw Error('private transport error');
   return {outcome:'SOURCE_ONLY',confirmed:false};},
  saveReceipt(k,v){saved.push(v.job.code);if(v.job.code==='F00002'&&failAt==='RECEIPT_WRITE')throw Error('uncertain storage');
   const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const req={handler,today};
 for(const stage of ['PROVIDER_COLLECTION','RECEIPT_WRITE']){
  calls=[];saved=[];receipts=new Map();failAt=stage;const r=ctx._runIndependentScheduledSource734_(req,io);
  assert.equal(r.outcome,'SOURCE_COLLECTION_PARTIAL_UNVERIFIED');assert.equal(r.failureStage,stage);
  assert.equal(r.jobs.length,1);assert.equal(r.jobs[0].outcome,'SOURCE_ONLY');
  assert.equal(receipts.size,1);assert.deepEqual(calls,['F00001','F00002']);
  assert.deepEqual(saved,stage==='RECEIPT_WRITE'?['F00001','F00002']:['F00001']);
  assert.equal(r.confirmed,false);assert.equal(r.sourceEvidenceVerified,false);
  assert.doesNotMatch(JSON.stringify(r),/private|uncertain storage/);
 }
 assert.throws(()=>ctx._runIndependentScheduledSource734_(req,{...io,readReceipt:()=>null,collectNav:()=>{throw Error('first job failed')}}),/first job failed/);
 assert.equal(f.writes(),0);
 calls=[];saved=[];receipts=new Map();failAt=null;let admitted=0;
 const lowBudget=ctx._runIndependentScheduledSource734_(req,{...io,mayStartProvider:()=>++admitted===1});
 assert.equal(lowBudget.outcome,'SOURCE_COLLECTION_PARTIAL_UNVERIFIED');
 assert.equal(lowBudget.failureStage,'EXECUTION_BUDGET');
 assert.deepEqual(calls,['F00001']);
 const resumed=ctx._runIndependentScheduledSource734_(req,io);
 assert.equal(resumed.outcome,'SOURCE_COLLECTION_CHECKED');
 assert.equal(resumed.jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');
 assert.deepEqual(calls,['F00001','F00002']);
 assert.deepEqual(saved,calls);
 assert.equal(f.writes(),0);
});

test('scheduled NH replay validates retained bytes, all codes and prior official anchor without external reads',()=>{
 const f=fixture(),prior=f.initial,target='2026-12-11',runDate='2026-12-14',observedAt=Date.parse('2026-12-14T10:00:00Z');
 const code='005930',session={date:target,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')};
 const job={kind:'CLOSE',runDate,runDayStatus:'OPEN',targetDate:target,calendarEvidenceSha:hash('calendar'),session,nhContractSha:hash('NH'),nhUnadjustedReviewed:true};
 const spec={kind:'CLOSE',date:target,codes:[code],sessionSha:session.evidenceSha,nhContractSha:job.nhContractSha};
 const bytes=JSON.stringify({Output_0:[{bsop_date:'26/12/10',iem_cd:code,stck_clpr:'120'},{bsop_date:'26/12/11',iem_cd:code,stck_clpr:'123'}]});
 const row={date:target,code,price:123,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'};
 const result={outcome:'SOURCE_ONLY',sourceDate:target,sessionEvidenceSha:session.evidenceSha,blockedStatus:null,rows:[row],missing:[],
  rowsSha:hash(canonical([row])),retained:[{provider:'NH_REGULAR_CLOSE',scope:code,date:target,rawSha:hash(bytes),ref:'private'}],confirmed:false,sourceEvidenceVerified:false};
 const record={scope:'SOURCE_COLLECTION_ONLY',source:manifest(prior).source,receiptSha:hash('receipt'),planSha:hash('plan'),job:spec,jobSha:hash(canonical(spec)),observedAt,outcome:'SOURCE_ONLY',result,confirmed:false,sourceEvidenceVerified:false};
 const io={hash,hashBytes:hash,readPrivateRaw:()=>bytes,decodeRaw:x=>x};
 const run=(r=record,j=job,ports=io)=>clone(ctx._replayScheduledMarketResult734_(prior,r,j,ports));
 const out=run();assert.equal(out.publicationAuthorized,false);assert.deepEqual(out.extracts[0].rows,[[target,code,'Domestic',123,'','NH_CLOSE']]);assert.equal(f.writes(),0);
 assert.throws(()=>run(record,job,{...io,readPrivateRaw:()=>bytes+' '}),/RAW_HASH/);
 assert.throws(()=>run({...record,source:{...record.source,sourceGeneration:99}}),/RECEIPT/);
 const bad=clone(record);bad.result.rows[0].price=999;bad.result.rowsSha=hash(canonical(bad.result.rows));assert.throws(()=>run(bad),/REPLAY_ROWS/);
 const altered=bytes.replace('"120"','"121"'),anchor=clone(record);anchor.result.retained[0].rawSha=hash(altered);
 assert.throws(()=>run(anchor,job,{...io,readPrivateRaw:()=>altered}),/ANCHOR/);
 // Same exact dated bytes from a reviewed hourly observation: original
 // CLOSE identity stays unchanged; early release witness is mandatory.
 const start=Date.parse(target+'T16:59:00+09:00'),window={verified:true,earliestAt:Date.parse(target+'T16:00:00+09:00'),
  latestAt:Date.parse(target+'T18:30:00+09:00'),releaseEvidenceSha:hash('reviewed source release')};
 const earlyJob={...job,runDate:target,handler:'runDailyPortfolioClose1900',earlyCloseObservation:window};
 const earlyRecord={...record,observedAt:start+1000,earlyCloseStartedAt:start,observationRoute:'runPendingTradeSnapshotRebuild',earlyCloseEvidenceSha:window.releaseEvidenceSha};
 assert.equal(ctx._replayScheduledMarketResult734_(prior,earlyRecord,earlyJob,io,true).publicationAuthorized,false);
 assert.throws(()=>ctx._replayScheduledMarketResult734_(prior,{...earlyRecord,earlyCloseEvidenceSha:hash('wrong')},earlyJob,io,true),/EARLY_CLOSE_BINDING/);
 assert.throws(()=>ctx._replayScheduledMarketResult734_(prior,earlyRecord,{...earlyJob,earlyCloseObservation:undefined},io,true),/EARLY_CLOSE_BINDING/);
 assert.throws(()=>ctx._replayScheduledMarketResult734_(prior,{...earlyRecord,earlyCloseStartedAt:start-4*3600000},earlyJob,io,true),/EARLY_CLOSE_BINDING/);
});

function suite(issue,canonical,hash,eq,throws){
 const cfg={epoch:'fixture-date-734',projectId:'fixture_project_123456789',cloudAppId:'fixture_cloud_123456789',packageSha:hash('pkg')},source={sourceGeneration:4,manifestSha:hash('source')},receipt=hash('receipt'),job=hash('job');
 const make=(date,nav)=>{const rows=[[date,'F00002','Fund',nav,date,1000,nav,'','KB_VALUE_ST']];return {kind:'nav',provider:'KB_VALUE_ST',sourceDate:date,receiptSha:receipt,rawSha:hash('raw'),rows,rowsSha:hash(canonical(rows)),confirmed:true,sourceEvidenceVerified:true};};
 function fixture(extracts,changes={}){
  const record={...cfg,kind:'market-source-replay',scope:'VERIFIED_RAW_REPLAY_ONLY',source,receiptSha:receipt,jobSha:job,extracts,reviewSha:hash(canonical({source,receiptSha:receipt,extracts})),publicationAuthorized:false,...changes};
  const text=JSON.stringify(record),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-market-source-replay-'+sha+'.json',ref={id:'fixture_replay_123456789',name,sha};
  let creates=0;const files=new Map([[ref.id,{name,text}]]);
  const env={hash,readAppData:r=>files.get(r.id),find:n=>[...files].filter(([id,v])=>v.name===n).map(([id,v])=>({id,name:v.name})),create(n,t){creates++;const id='fixture_date_'+creates+'_123456789';files.set(id,{name:n,text:t});return {id,name:n}}};
  return {env,ref,files,creates:()=>creates,go:(s=source)=>issue(env,cfg,ref,s)};
 }
 let n=0;function check(a,b,label){eq(a,b,label);n++;}
 const a=make('2026-12-10',1000),b=make('2026-12-11',1001);
 let f=fixture([a,b]),out=f.go();check(out.length,2,'two dates');check(out[0].ref.sha===out[1].ref.sha,false,'separate immutable identities');check(f.creates(),2,'two objects');
 check(canonical(f.go()),canonical(out),'idempotent');check(f.creates(),2,'no duplicate objects');
 check(JSON.parse(f.files.get(out[0].ref.id).text).publicationAuthorized,false,'not publication permission');
 check(JSON.parse(f.files.get(out[0].ref.id).text).sourceReceiptSha,receipt,'parent receipt preserved');
 check(JSON.parse(f.files.get(out[0].ref.id).text).replayRef.sha,f.ref.sha,'parent replay bound');
 throws(()=>f.go({...source,sourceGeneration:5}),/REPLAY/);n++;
 for(const [e,p] of [[{...a,receiptSha:hash('other')},/EXTRACT/],[{...a,rowsSha:hash('wrong')},/EXTRACT/],[{...a,sourceDate:'2026-02-30'},/EXTRACT/],[{...a,sourceDate:'2026-12-09'},/ROW/],[{...a,confirmed:false},/EXTRACT/]]){
  f=fixture([b,e]);throws(()=>f.go(),p);n++;check(f.creates(),0,'batch validation before writes');
 }
 f=fixture([a,a]);throws(()=>f.go(),/DUPLICATE_DATE/);n++;check(f.creates(),0,'no duplicate writes');
 f=fixture([a],{publicationAuthorized:true});throws(()=>f.go(),/REPLAY/);n++;
 f=fixture([a]);f.files.get(f.ref.id).text+=' ';throws(()=>f.go(),/DIGEST/);n++;
 f=fixture([]);check(f.go().length,0,'already covered NAV');check(f.creates(),0,'zero objects');
 const close={kind:'closingPrices',provider:'NH_REGULAR_CLOSE',sourceDate:'2026-12-11',receiptSha:receipt,rawSha:hash('close raw'),rows:[],rowsSha:hash(canonical([])),identical:['005930'],confirmed:true,sourceEvidenceVerified:true};
 f=fixture([close]);check(f.go().length,0,'already covered close');check(f.creates(),0,'zero close objects');
 return n;
}
test('scheduled date extract records: immutable, idempotent, no publication permission',()=>assert.equal(suite(ctx._ownerIssueMarketDateExtracts734_,canonical,hash,(a,b,label)=>assert.equal(a,b,label),(fn,p)=>assert.throws(fn,p)),27));


function scheduledLinkFixture({identical=false,extraFunds=false,rollingExisting=[]}={}){
 const f=fixture(false,extraFunds,rollingExisting),prior=clone(f.initial),expectedSource=manifest(prior).source;
 const when=Date.parse('2026-12-11T01:30:00Z'),runDate='2026-12-11',after=when+9*3600000;
 const cfg={epoch:'private-market-fixture',projectId:'fixture-project-market',cloudAppId:'fixture-cloud-market',packageSha:hash('package')};
 const prefix='confirmed_install_'+cfg.epoch+'_',props=new Map(),files=new Map();let seq=0,links=0,calculations=[];
 const put=(kind,fields)=>{
  const text=JSON.stringify({...fields,...cfg,kind}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',id='private_market_fixture_'+(++seq);
  files.set(id,{name,text});return {id,name,sha};
 };
 const set=(k,v)=>props.set(prefix+k,JSON.stringify(v));
 const env={hash,now:()=>after,projectId:()=>cfg.projectId,get:k=>props.get(k)??null,readAppData:r=>files.get(r.id)};
 const effective=identical?date:prev,expected={sha:hash('control')};
 set('control_ref',expected);
 const sessionSha=hash('session'),nhContractSha=hash('contract'),spec={kind:'CLOSE',date:effective,codes:['005930'],sessionSha,nhContractSha};
 const jobSha=hash(canonical(spec));
 const job={kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),
  targetDate:effective,nhContractSha,session:{date:effective,market:'KRX',status:'OPEN',verified:true,evidenceSha:sessionSha}};
 const plan=put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',jobs:[job],expiresAt:after+10000});set('market_source_plan_ref',plan);
 const receipt=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',
  source:expectedSource,jobSha,planSha:plan.sha,job:spec,observedAt:when});
 set('market_source_'+jobSha,receipt);
 const rows=[[effective,'005930','Domestic',identical?120:115,'',identical?'KRX':'NH_CLOSE']];
 const e={kind:'closingPrices',provider:'NH_REGULAR_CLOSE',sourceDate:effective,receiptSha:receipt.sha,
  rows,rowsSha:hash(canonical(rows)),rawSha:hash('raw'),confirmed:true,sourceEvidenceVerified:true};
 const replay=put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,source:expectedSource,jobSha,
  receiptSha:receipt.sha,extracts:[e],reviewSha:hash(canonical({source:expectedSource,receiptSha:receipt.sha,extracts:[e]}))});
 set('market_replay_'+jobSha,replay);
 const extract=put('market-date-extract',{scope:'VERIFIED_RAW_REPLAY_EXTRACT_ONLY',publicationAuthorized:false,
  source:expectedSource,replayRef:replay,jobSha,sourceReceiptSha:receipt.sha,extract:e});
 const targetDates=['2026-12-08',prev,date],request={expectedSource,extractRefs:[extract],targetDates};
 const calculate=args=>{calculations.push(args.date);return ctx._makeConfirmedFinancialCalculator_()(args)};
 const data=clone(Object.fromEntries(Object.entries(prior.inputs).map(([name,v])=>[name,v.data])));
 if(!identical)data.closingPrices.push(rows[0]);
 const evidence=f.io.readVerifiedEvidence(data);
 const next=ctx._prepareConfirmedSourcePublication_(data,evidence,prior,hash).source;
 const ownReview={ownerReviewed:true,sourceEvidenceVerified:true,expiresAt:after+7000,expectedSource,
  data,evidence,targets:[prev,date].map(d=>({route:'DEVICE',date:d,source:next,confirmed:true,reviewSha:hash(d)}))};
 const cover={ownerReviewed:true,scope:'EXACT_SIX_INPUTS_MARKET_BATCH',expiresAt:after+8500,
  controlSha:expected.sha,expectedSource,planSha:plan.sha,extractRefs:[extract],targetDates,
  candidateDataSha:hash(canonical(data)),extractsSha:hash(canonical([{
   kind:e.kind,receiptSha:extract.sha,rawSha:e.rawSha,rowsSha:e.rowsSha,provider:e.provider,sourceDate:e.sourceDate}])),evidence};
 const setReview=(co={},rv={})=>set('market_coverage_review_ref',put('market-coverage-review',{
   ...cover,...co,publicationReviewRef:put('publication-review',{...ownReview,...rv})}));
 if(!identical)setReview();
 const call=()=>clone(ctx._ownerPrepareAndLinkScheduledMarket734_(env,cfg,f.authority,expected,request,calculate,
  (got,approval)=>{assert.equal(got.sha,expected.sha);assert.ok(approval.sha);links++;return {outcome:'LINKED',linked:true}}));
 return {f,env,expected,cfg,expectedSource,jobSha,extract,files,set,put,setReview,call,links:()=>links,calc:()=>calculations.slice(),request,replay,plan,receipt};
}
test('archived original market evidence uses the observation window, not the current plan lease',()=>{
 const x=scheduledLinkFixture(),date=JSON.parse(x.files.get(x.extract.id).text).extract.sourceDate;
 const observed=Date.parse('2026-12-11T01:30:00Z'),later=Date.parse('2026-12-20T07:00:00+09:00');
 let now=later,writes=0;
 const env={...x.env,now:()=>now,set(){writes++;},create(){writes++;}};
 const archive={planRef:x.plan,date,expectedSource:x.expectedSource,expiresAt:later+60000};
 const reader=(proof=archive)=>ctx._makeVerifiedScheduledMarketExtractReader734_(env,x.cfg,x.expectedSource,proof);
 assert.throws(()=>reader(null),/MARKET_EXTRACT_READ734_PLAN$/);
 const wrongPlan=x.put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',jobs:[],expiresAt:later+600000});
 x.set('market_source_plan_ref',wrongPlan);
 const original=clone(reader().readPilotBinding(x.extract));
 assert.equal(original.planSha,x.plan.sha);
 assert.equal(original.extract.sourceDate,date);
 assert.equal(original.sourceReceiptSha,x.receipt.sha);
 assert.throws(()=>reader({ ...archive,planRef:wrongPlan }).readPilotBinding(x.extract),/SOURCE_RESULT/);
 assert.throws(()=>reader({...archive,date:'2026-12-12'}).readPilotBinding(x.extract),/BINDING/);
 assert.throws(()=>reader({...archive,expectedSource:{...x.expectedSource,sourceGeneration:999}}),/PLAN$/);
 assert.throws(()=>reader({...archive,expiresAt:now}),/PLAN$/);
 const cachedReader=reader();
 now=archive.expiresAt;
 assert.throws(()=>cachedReader.readPilotBinding(x.extract),/PLAN_DRIFT/);
 now=later;
 const untouched=x.files.get(x.extract.id);
 x.files.set(x.extract.id,{...untouched,text:untouched.text+' '});
 assert.throws(()=>reader().readPilotBinding(x.extract),/DIGEST/);
 x.files.set(x.extract.id,untouched);
 assert.equal(ctx._archivedMarketObservationInPlan734_({notBefore:observed,expiresAt:observed+10},observed,later),true);
 assert.equal(ctx._archivedMarketObservationInPlan734_({notBefore:observed+1,expiresAt:observed+10},observed,later),false);
 assert.equal(ctx._archivedMarketObservationInPlan734_({expiresAt:observed},observed,later),false);
 assert.equal(ctx._archivedMarketObservationInPlan734_({expiresAt:later+100},later+1,later),false);
 assert.equal(writes,0);assert.equal(x.links(),0);
});

test('private reader verifies immutable replay, published plan and real exact-six link entry; keeps possible carry-forward dates',()=>{
 const x=scheduledLinkFixture(),head=x.f.head();const r=x.call();
 assert.equal(r.outcome,'LINKED');assert.equal(x.links(),1);assert.deepEqual(r.impactDates,[prev,date]);
 assert.deepEqual(x.calc(),[prev,date]);assert.deepEqual(x.f.head(),head); // fixture linker, no publication
});
test('identical market rows do not invoke coverage, calculator or new generation',()=>{
 const x=scheduledLinkFixture({identical:true}); const prior=x.f.initial;
 const reader=ctx._makeVerifiedScheduledMarketExtractReader734_(x.env,x.cfg,x.expectedSource);
 const nope=()=>{throw Error('unexpected work')};
 const result=ctx._prepareConfirmedMarketDelta734_(prior,x.request,{hash,readVerifiedExtract:reader.readVerifiedExtract,verifyCoverage:nope,calculate:nope});
 assert.equal(result.outcome,'UNCHANGED');assert.equal(result.impacts.length,0);assert.equal(x.links(),0);
});
test('active plan/replay and immutable bytes are revalidated before linking',()=>{
 for(const type of ['plan','replay','digest','source-result']){
  const x=scheduledLinkFixture(), fix=x.files.get(x.extract.id);
  if(type==='plan')x.set('market_source_plan_ref',null);
  if(type==='replay')x.set('market_replay_'+x.jobSha,null);
  if(type==='digest')fix.text+=' ';
  if(type==='source-result')x.set('market_source_'+x.jobSha,null);
  assert.throws(()=>x.call(),/MARKET_EXTRACT_READ734/);assert.equal(x.links(),0);assert.equal(x.calc().length,0);
 }
});
test('replay alone cannot link; mismatched six input proofs and next-generation readiness stop linking',()=>{
 const a=scheduledLinkFixture();a.set('market_coverage_review_ref',null);
 assert.equal(a.call().outcome,'OWNER_REVIEW_REQUIRED');assert.equal(a.links(),0);
 const b=scheduledLinkFixture();b.setReview({evidence:{nav:{}}});assert.throws(()=>b.call(),/SIX_INPUT_COVERAGE/);assert.equal(b.links(),0);
 const c=scheduledLinkFixture();c.setReview({},{targets:[{route:'DEVICE',date,source:c.expectedSource}]});
 assert.throws(()=>c.call(),/PUBLICATION_REVIEW/);assert.equal(c.links(),0);
});
test('verified weekday holiday exits before reading prior or calling providers',()=>{
 const handler='runDailyPortfolioClose1900',today='2026-12-25',now=Date.parse(today+'T11:00:00Z');
 const no=()=>{throw Error('unexpected work')};
 const io={hash,now:()=>now,readPlan:()=>({ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('fixture-plan'),
  expiresAt:now+1000,jobs:[{runDate:today,handler,kind:'CLOSE',runDayStatus:'CLOSED',calendarEvidenceSha:hash('verified-calendar')}]}),
  readPrior:no,collectClose:no,collectNav:no,readReceipt:no,saveReceipt:no};
 assert.equal(ctx._runIndependentScheduledSource734_({handler,today},io).outcome,'NON_COLLECTION_DAY');
});

test('short nonpublication cooldown is scoped to exact NAV plan, day, source and job',()=>{
 const f=fixture(),handler='runDailyPortfolioClose1900',today='2026-12-11',now=Date.parse(today+'T10:00:00Z');
 const job={kind:'NAV',handler,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),
  code:'F00001',from:date,to:date,closed:[]};
 const spec={kind:'NAV',code:job.code,from:date,to:date},jobSha=hash(canonical(spec)),receiptSha=hash('result');
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('plan'),expiresAt:now+1000,jobs:[job]};
 const previous={job:spec,jobSha,source:manifest(f.initial).source,scope:'SOURCE_COLLECTION_ONLY',confirmed:false,
  sourceEvidenceVerified:false,receiptSha,planSha:plan.receiptSha,observedAt:now-1000,outcome:'NO_PUBLISHED_ROWS',result:{outcome:'NO_PUBLISHED_ROWS'}};
 let fetches=0,saves=0;
 const no=()=>{throw Error('unexpected close')};
 let old=previous;
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>f.initial,readReceipt:()=>old,collectClose:no,
  collectNav(){fetches++;return {outcome:'NO_PUBLISHED_ROWS',confirmed:false,sourceEvidenceVerified:false};},saveReceipt(){saves++;return receiptSha;}};
 const run=()=>ctx._runIndependentScheduledSource734_({handler,today},io);
 const r=run();assert.equal(r.jobs[0].reused,true);assert.equal(fetches,0);assert.equal(saves,0);
 old={...previous,observedAt:now-1200000};assert.equal(run().jobs[0].reused,undefined);assert.equal(fetches,1);
 old={...previous,planSha:hash('other-plan')};run();assert.equal(fetches,2);
 old={...previous,outcome:'PROVIDER_UNAVAILABLE'};run();assert.equal(fetches,3);
});


function krxReplayFixture(mixed=false){
 const f=fixture(mixed),prior=clone(f.initial),source=manifest(prior).source,codes=mixed?['005930','000660']:['005930'];
 const target='2026-12-11',observedAt=Date.parse('2026-12-14T01:00:00Z');
 const release=observedAt-3600000,sessionSha=hash('krx-day'),contract=hash('nh-reviewed');
 const job={kind:'CLOSE',runDate:'2026-12-14',runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),
  targetDate:target,session:{date:target,market:'KRX',status:'OPEN',verified:true,evidenceSha:sessionSha},
  nhContractSha:contract,nhUnadjustedReviewed:true,krxUnadjustedReviewed:true,krxReleaseAt:release,krxReleaseEvidenceSha:hash('krx-release')};
 const spec={kind:'CLOSE',date:target,codes,sessionSha,nhContractSha:contract},jobSha=hash(canonical(spec));
 const rows=[{date:target,code:'005930',price:1234,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'KRX_OFFICIAL'}];
 const bytes=JSON.stringify({OutBlock_1:[{BAS_DD:'20261211',ISU_CD:'KR7005930003',ISU_SRT_CD:'005930',TDD_CLSPRC:'1,234'}]});
 const retained=[{provider:'KRX_OFFICIAL',scope:'KOSPI',date:target,rawSha:hash(bytes),ref:'raw-krx'}];
 const nhBytes=JSON.stringify({Output_0:[{bsop_date:'26/12/10',iem_cd:'000660',stck_clpr:'150'},{bsop_date:'26/12/11',iem_cd:'000660',stck_clpr:'155'}]});
 if(mixed){rows.unshift({date:target,code:'000660',price:155,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'});
  retained.unshift({provider:'NH_REGULAR_CLOSE',scope:'000660',date:target,rawSha:hash(nhBytes),ref:'raw-nh'});}
 const receipt={scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',receiptSha:hash('receipt'),
  planSha:hash('plan'),source,job:spec,jobSha,observedAt,result:{outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false,
    rows,rowsSha:hash(canonical(rows)),retained,missing:[],blockedStatus:429,sourceDate:target,sessionEvidenceSha:sessionSha}};
 let reads=0;
 const io={hash,hashBytes:hash,readPrivateRaw(id){reads++;if(mixed&&id==='raw-nh')return nhBytes;assert.equal(id,'raw-krx');return bytes;},decodeRaw:x=>x};
 return {prior,receipt,job,io,reads:()=>reads};
}
test('official KRX fallback retained bytes connect to approved date-extract flow with no provider request',()=>{
 const x=krxReplayFixture(),r=clone(ctx._replayScheduledMarketResult734_(x.prior,x.receipt,x.job,x.io));
 assert.equal(r.publicationAuthorized,false);assert.equal(x.reads(),1);assert.equal(r.extracts.length,1);
 assert.equal(r.extracts[0].releaseEvidenceSha,x.job.krxReleaseEvidenceSha);
 assert.deepEqual(r.extracts[0].rows,[['2026-12-11','005930','Domestic',1234,'','KRX']]);
});
test('KRX replay stops unreleased, unapproved, stale and tampered observations',()=>{
 for(const [kind,err] of [['release',/APPROVED_RELEASE/],['contract',/APPROVED_RELEASE/],['date',/RAW_DATE/],['tamper',/RAW_HASH/],['rows',/COVERAGE_OR_ROWS/],['duplicate',/RAW_SCOPE/]]){
  const x=krxReplayFixture();
  if(kind==='release')x.job.krxReleaseAt=x.receipt.observedAt+1;
  if(kind==='contract')x.job.krxUnadjustedReviewed=false;
  if(kind==='date')x.receipt.result.retained[0].date='2026-12-10';
  if(kind==='tamper')x.io.readPrivateRaw=()=>'{tampered}';
  if(kind==='rows'){x.receipt.result.rows[0].price++;x.receipt.result.rowsSha=hash(canonical(x.receipt.result.rows));}
  if(kind==='duplicate')x.receipt.result.retained.push({...x.receipt.result.retained[0]});
  assert.throws(()=>ctx._replayScheduledMarketResult734_(x.prior,x.receipt,x.job,x.io),err);
 }
});
test('KRX row parser rejects contradictory short codes and cross-date archives',()=>{
 const call=(x)=>ctx._readIndependentKrxOfficialRows734_(JSON.stringify({OutBlock_1:[x]}),'2026-12-11',new Set(['005930']));
 assert.throws(()=>call({BAS_DD:'20261211',ISU_CD:'005930',ISU_SRT_CD:'000660',TDD_CLSPRC:'100'}),/KRX_CODE/);
 assert.throws(()=>call({BAS_DD:'20261210',ISU_SRT_CD:'005930',TDD_CLSPRC:'100'}),/KRX_DATE/);
});

test('impact and publication-progress reads reuse one authenticated capture, not a second storage pass',()=>{
 const f=fixture(),credential='synthetic-owner-credential-000000000000000',auth={epoch:f.epoch,credential};
 const runtime=ctx._makeConfirmedPortfolioRuntime_(f.port,{epoch:f.epoch,maxObjectBytes:1000000,
  credentialSha:hash(credential),legacyCredentialSha:hash('unrelated-legacy')});
 const count=fn=>{const before=f.objectReads();const result=fn();return [f.objectReads()-before,result]};
 const [normal,view]=count(()=>runtime.readForDevice(auth)),[mutation,impact]=count(()=>runtime.readMutationImpact(auth));
 const [progress,queue]=count(()=>runtime.readObservationProgress(auth,{source:view.currentInput,dates:[date]}));
 assert.ok(normal>0);assert.equal(mutation,normal);assert.equal(progress,normal);
 assert.equal(impact.pendingCount,0);assert.equal(queue.nextDate,date);
 assert.deepEqual(clone(impact.checkpoint),clone(view.checkpoint));assert.equal(f.count(),2);
 assert.throws(()=>runtime.readObservationProgress(auth,{source:{...view.currentInput,sourceGeneration:2},dates:[date]}),/OBSERVATION_STALE/);
 assert.throws(()=>runtime.readMutationImpact({...auth,credential:'not-authorized'}),/AUTH_DENIED/);
});

test('mixed NH and KRX replay preserves separate provenance and checks the NH historical anchor',()=>{
 const x=krxReplayFixture(true);
 const r=clone(ctx._replayScheduledMarketResult734_(x.prior,x.receipt,x.job,x.io));
 assert.deepEqual(r.extracts.map(x=>x.provider),['NH_REGULAR_CLOSE','KRX_OFFICIAL']);
 assert.deepEqual(r.extracts[0].rows,[['2026-12-11','000660','Second Domestic',155,'','NH_CLOSE']]);
 assert.equal(x.reads(),2);
 const get=x.io.readPrivateRaw,changed=get('raw-nh').replace('"150"','"149"');x.receipt.result.retained[0].rawSha=hash(changed);
 assert.throws(()=>ctx._replayScheduledMarketResult734_(x.prior,x.receipt,x.job,{...x.io,readPrivateRaw:id=>id==='raw-nh'?changed:get(id)}),/ANCHOR/);
});
test('domestic batch cannot advance the approved foreign close or FX dates on its own',()=>{
 const f=fixture(),prior=f.initial,x=krxReplayFixture(),target=x.job.targetDate;
 const ref={sha:hash('domestic-foreign-guard')},rows=[[target,'005930','Domestic',1234,'','KRX']];
 const extract={confirmed:true,sourceEvidenceVerified:true,receiptSha:ref.sha,kind:'closingPrices',rawSha:hash('raw'),rowsSha:hash(canonical(rows)),provider:'KRX_OFFICIAL',sourceDate:target,rows};
 for(const name of ['fx','closingPrices']){
  const io={hash,readVerifiedExtract:()=>extract,calculate:()=>{throw Error('should not calculate');},
   verifyCoverage({data}){const e=f.io.readVerifiedEvidence(data);e[name].marketDates[name==='fx'?'FX':'US']=target;
    return {confirmed:true,coverageSha:hash('coverage'),evidence:e};}};
  assert.throws(()=>ctx._prepareConfirmedMarketDelta734_(prior,{expectedSource:manifest(prior).source,extractRefs:[ref],targetDates:[target]},io),/FOREIGN_COVERAGE_REQUIRES_SEPARATE_SOURCE/);
 }
});


function scheduledOwnerWeekendFixture({today='2026-12-13',now=Date.parse(today+'T03:00:00Z'),paused=false,badTrigger=false}={}){
 const calls=[];
 const c=vm.createContext({
  Utilities:{formatDate:()=>today},
  _confirmedInstalledPorts_:()=>({cfg:{epoch:'fixture-epoch'},ownerIo:{
   withVerifiedReadFence(fn){calls.push('fence');return fn();},
   readOwnerControl(){calls.push('control');return {routeActive:true,newWritersOpen:!paused,legacyExcluded:true};}},
   operatingIo:{}}),
  _ownerControlRecordGasEnv1680_:()=>({now:()=>now,get(){calls.push('plan');return null;},hash}),
  _confirmExistingSnapshotTrigger_(){calls.push('trigger');if(badTrigger)throw Error('FIXTURE_TRIGGER');},
  _confirmedInputGasPort_(){calls.push('input-port');return {};},
  _makeConfirmedInputAuthority_(){calls.push('authority');return {io:{lock(){throw Error('UNEXPECTED_INPUT_READ');}}};}
 });
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),c);
 return {calls,run:(handler='runPortfolioMorningKrxBackfill0845')=>clone(c._ownerRunScheduledMarketSourceGas734_(handler,{}))};
}
test('owner weekend collection verifies writer and trigger but skips input authority and plan',()=>{
 for(const today of ['2026-12-12','2026-12-13']){
  for(const handler of ['runPortfolioMorningKrxBackfill0845','runDailyPortfolioClose1900','runPortfolioCloseBackfill2210']){
   const x=scheduledOwnerWeekendFixture({today});
   assert.deepEqual(x.run(handler),{outcome:'NON_COLLECTION_DAY',jobs:[]});
   assert.deepEqual(x.calls,['fence','control','trigger']);
  }
 }
});
test('owner weekend shortcut preserves paused writer, invalid trigger and KST rollover rejection',()=>{
 const a=scheduledOwnerWeekendFixture({paused:true});assert.throws(()=>a.run(),/INDEPENDENT_SOURCE_PAUSED/);assert.deepEqual(a.calls,['fence','control']);
 const b=scheduledOwnerWeekendFixture({badTrigger:true});assert.throws(()=>b.run(),/FIXTURE_TRIGGER/);assert.deepEqual(b.calls,['fence','control','trigger']);
 const c=scheduledOwnerWeekendFixture({today:'2026-12-13',now:Date.parse('2026-12-13T15:00:00Z')});assert.throws(()=>c.run(),/INDEPENDENT_SCHEDULED_SOURCE_CLOCK/);assert.deepEqual(c.calls,['fence','control','trigger']);
});
test('Monday owner collection retains existing plan path and unsupported routes are ignored',()=>{
 const x=scheduledOwnerWeekendFixture({today:'2026-12-14'});
 assert.deepEqual(x.run(),{outcome:'SOURCE_PLAN_NOT_CONFIGURED',jobs:[]});
 assert.deepEqual(x.calls,['fence','control','trigger','input-port','authority','plan']);
 const y=scheduledOwnerWeekendFixture();assert.equal(y.run('runPendingTradeSnapshotRebuild'),null);assert.deepEqual(y.calls,[]);
});


test('identical NAV job under a new plan or observation day gets a new immutable collection receipt',()=>{
 const f=fixture(),prior=f.initial,handler='runPortfolioMorningKrxBackfill0845';
 let today='2026-12-14',now=Date.parse(today+'T00:00:00Z'),calls=0;
 const job={kind:'NAV',handler,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),code:'F00002',from:'2026-12-11',to:'2026-12-11',closed:[]};
 let plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('plan-a'),expiresAt:now+3*86400000,jobs:[job]};
 const ptr=new Map(),archive=new Map();
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>ptr.get(k)||null,
  collectClose(){throw Error('unexpected close');},collectNav(req){calls++;assert.equal(req.code,'F00002');return {outcome:'SOURCE_ONLY',confirmed:false};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v)),r={...v,receiptSha};archive.set(receiptSha,r);ptr.set(k,r);return receiptSha;}};
 const run=()=>ctx._runIndependentScheduledSource734_({handler,today},io).jobs[0];
 const first=run();assert.equal(run().receiptSha,first.receiptSha);assert.equal(calls,1);
 plan={...plan,receiptSha:hash('plan-b')};
 const second=run();assert.notEqual(second.receiptSha,first.receiptSha);assert.equal(archive.get(first.receiptSha).planSha,hash('plan-a'));assert.equal(archive.get(second.receiptSha).planSha,plan.receiptSha);
 assert.equal(run().outcome,'SOURCE_ALREADY_COLLECTED');assert.equal(calls,2);
 today='2026-12-15';now+=86400000;plan={...plan,jobs:[{...job,runDate:today}]};
 const third=run();assert.notEqual(third.receiptSha,second.receiptSha);assert.equal(calls,3);assert.equal(archive.size,3);assert.equal(f.writes(),0);
});
test('receipt reuse rejects another job, plan, source, observation day or unverified receipt identity',()=>{
 const now=Date.parse('2026-12-14T00:00:00Z'),expected={jobSha:hash('job'),planSha:hash('plan'),source:{sourceGeneration:4},job:{kind:'NAV',code:'F00002'}};
 const old={...expected,scope:'SOURCE_COLLECTION_ONLY',outcome:'SOURCE_ONLY',confirmed:false,sourceEvidenceVerified:false,receiptSha:hash('receipt'),observedAt:now-1000};
 const reuse=(x)=>ctx._sameScheduledSourceReceipt734_(x,expected,now);
 assert.equal(reuse(old),true);
 for(const patch of [{jobSha:hash('other')},{planSha:hash('other')},{source:{sourceGeneration:5}},{job:{kind:'NAV',code:'F00001'}},{observedAt:now-86400000},{observedAt:now+1},{receiptSha:'bad'},{confirmed:true},{sourceEvidenceVerified:true},{outcome:'NO_PUBLISHED_ROWS'}])
  assert.equal(reuse({...old,...patch}),false);
});


function ownerScheduledReceiptStoreFixture({samePlan=false,driftBefore=false,driftAfterCreate=false,expiredBefore=false,expiredAfterCreate=false,retainedOld=false,retainedNew=false,retainOnly=false,failPin=false}={}){
 const cfg={epoch:'fixture-epoch',projectId:'fixture-project',cloudAppId:'fixture-app',packageSha:hash('package')};
 const prefix='confirmed_install_'+cfg.epoch+'_',start=Date.parse('2026-12-14T00:00:00Z');
 let now=start,creates=0,writes=0,seq=0;const files=new Map(),props=new Map();
 function store(kind,v){
  const body=JSON.stringify({...v,...cfg,kind}),sha=hash(body),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',id='fixture-object-'+(++seq);
  files.set(id,{name,text:body});return {id,name,sha};
 }
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:start+1000,jobs:[]};
 const a=store('market-source-plan',plan),b=store('market-source-plan',{...plan,expiresAt:start+2000});
 const job={kind:'NAV',code:'F00002',from:'2026-12-11',to:'2026-12-11'},jobSha=hash(canonical(job)),source={sourceGeneration:4};
 const value={scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',jobSha,job,source,planSha:b.sha,observedAt:start,result:{outcome:'SOURCE_ONLY'}};
 if(retainedOld)value.result.retained=[{ref:'fixture-raw-reference',rawSha:hash('raw')}];
 const old=store('market-source-result',{...value,planSha:samePlan?b.sha:a.sha,observedAt:start-1});
 if(retainedNew)value.result.retained=[{ref:'fixture-new-raw-reference',rawSha:hash('new raw')}];
 const key=prefix+'market_source_'+jobSha,planKey=prefix+'market_source_plan_ref';
 props.set(key,JSON.stringify(old));props.set(planKey,JSON.stringify(driftBefore?a:b));
 if(expiredBefore)now=start+2000;
 const env={now:()=>now,hash,get:k=>props.get(k)??null,withUserLock:fn=>fn(),readAppData:ref=>files.get(ref.id),
  find:name=>[...files].filter(([id,v])=>v.name===name).map(([id])=>({id})),
  create(name,text){creates++;const id='fixture-created-'+(++seq);files.set(id,{name,text});
   if(driftAfterCreate)props.set(planKey,JSON.stringify(a));if(expiredAfterCreate)now=start+2000;return {id};},
  set(k,v){writes++;if(failPin&&k.startsWith(prefix+'backup_market_receipt_'))return;props.set(k,v);}};
 const c=vm.createContext({
  _confirmedInputCanonical_:canonical,Utilities:{formatDate:()=>'2026-12-14'},
  _confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _ownerControlRecordGasEnv1680_:()=>env,_confirmExistingSnapshotTrigger_:()=>{},
  _confirmedInputGasPort_:()=>({}),_makeConfirmedInputAuthority_:()=>({io:{}}),
  fixtureCore:(req,io)=>retainOnly?(io.retainUnlinkedReceipt(jobSha,value),{outcome:'FIXTURE'}):
   ({outcome:'FIXTURE',receiptSha:io.saveReceipt(jobSha,value)})
 });
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8')+'\n_runIndependentScheduledSource734_=fixtureCore;',c);
 const oldBytes=files.get(old.id).text;
 return {run:()=>clone(c._ownerRunScheduledMarketSourceGas734_('runPortfolioMorningKrxBackfill0845',{})),
  counts:()=>[creates,writes],pointer:()=>JSON.parse(props.get(key)).sha,oldSha:old.sha,
  oldPreserved:()=>files.get(old.id)?.text===oldBytes,
  history:()=>JSON.parse(props.get(prefix+'backup_market_receipt_'+old.sha)||'null'),jobSha,
  histories:()=>[...props].filter(([k])=>k.startsWith(prefix+'backup_market_receipt_')).map(([,v])=>JSON.parse(v))};
}
test('owner receipt store preserves old immutable receipt and reuses only same-plan result',()=>{
 const a=ownerScheduledReceiptStoreFixture({samePlan:true});
 assert.equal(a.run().receiptSha,a.oldSha);assert.deepEqual(a.counts(),[0,0]);assert.equal(a.oldPreserved(),true);
 const b=ownerScheduledReceiptStoreFixture();
 const result=b.run();assert.notEqual(result.receiptSha,b.oldSha);assert.equal(b.pointer(),result.receiptSha);
 assert.deepEqual(b.counts(),[1,1]);assert.equal(b.oldPreserved(),true);
});
test('owner receipt store never advances pointer when plan changes or expires before or after immutable creation',()=>{
 for(const [options,counts] of [
  [{driftBefore:true},[0,0]],[{expiredBefore:true},[0,0]],
  [{driftAfterCreate:true},[1,0]],[{expiredAfterCreate:true},[1,0]]
 ]){
  const x=ownerScheduledReceiptStoreFixture(options);
  assert.throws(()=>x.run(),/INDEPENDENT_SOURCE_PLAN_DRIFT/);assert.deepEqual(x.counts(),counts);
  assert.equal(x.pointer(),x.oldSha);assert.equal(x.oldPreserved(),true);
 }
});

test('12/18 pilot admission is scoped, expires and never infers approval from collection',()=>{
 const h=x=>x.repeat(64), t=x=>Date.parse(x+'+09:00'), old='254c96ae0f40ca8d221de4629191157e00e68ee981d57ab6947bd7c195ef2655';
 const next=h('b'), policy={kind:'unattended-policy-734',policySha:h('a'),state:'ACTIVE',notBefore:t('2026-12-14T00:00:00'),expiresAt:t('2026-12-18T23:59:00'),followupPlanSha:next};
 const src={ledgerSha:h('c'),navSha:h('d'),manifestSha:h('e'),sourceGeneration:5}, controlSha=h('1');
 const run={runDate:'2026-12-14',targetDate:'2026-12-11',kind:'NAV',route:'runPortfolioMorningKrxBackfill0845',planSha:old,expectedSource:src,controlSha};
 const proof={provider:'KB_VALUE_ST',classId:'KR5223AQ0185',publishedDate:'2026-12-11',effectiveDate:'2026-12-11',
  outcome:'VERIFIED_CHANGED',rawSha:h('2'),resultSha:h('3'),calendarSha:h('4'),coverageSha:h('5'),impactSha:h('6'),providerReceiptSha:h('7'),source:src,planSha:old};
 const state={activePolicySha:policy.policySha,activePlanSha:old,controlSha,source:src,pending:false,mode:'CONFIRMED',singleWriter:true,priorOutcome:'NOT_STARTED'};
 const a=(p={},q={},r={},s={},at='2026-12-14T08:45:00')=>ctx._dec18UnattendedAdmission734_({...policy,...p},{...run,...q},{...proof,...r},{...state,...s},t(at));
 assert.equal(a().outcome,'ELIGIBLE_NOT_LINKED');
 assert.equal(a({}, {}, {provider:'HANWHA_2045_CRPE',classId:'008942'}).reason,'NAV_SCOPE');
 assert.equal(a({}, {}, {classId:'WRONG'}).reason,'NAV_SCOPE');
 assert.equal(a({}, {}, {outcome:'SOURCE_ONLY'}).reason,'SOURCE_PROOF');
 assert.equal(a({}, {}, {outcome:'UNCHANGED'}).reason,'SOURCE_PROOF');
 assert.equal(a({state:'REVOKED'}).reason,'POLICY_WINDOW');
 assert.equal(a({expiresAt:t('2026-12-19T00:00:00')}).reason,'POLICY_WINDOW');
 assert.equal(a({}, {}, {}, {},'2026-12-18T23:59:00').reason,'POLICY_WINDOW');
 assert.equal(a({}, {}, {}, {activePolicySha:h('c')}).reason,'LIVE_STATE');
 assert.equal(a({}, {}, {}, {source:{...src,sourceGeneration:6}}).reason,'LIVE_STATE');
 assert.equal(a({}, {}, {}, {pending:true}).reason,'LIVE_STATE');
 assert.equal(a({}, {}, {}, {priorOutcome:'RESULT_UNKNOWN'}).reason,'LIVE_STATE');
 assert.equal(a({}, {}, {}, {priorOutcome:'PERSISTED'}).reason,'LIVE_STATE');
 const q={runDate:'2026-12-15',targetDate:'2026-12-14',planSha:next};
 const p={planSha:next,publishedDate:'2026-12-14',effectiveDate:'2026-12-14',provider:'HANWHA_2045_CRPE',classId:'008942'};
 assert.equal(a({},q,p,{activePlanSha:next},'2026-12-15T08:45:00').reason,'PLAN_TRANSITION');
 const live={activePlanSha:next,previousBatchReadback:true};
 assert.equal(a({},q,p,live,'2026-12-15T08:45:00').outcome,'ELIGIBLE_NOT_LINKED');
 const close={...q,kind:'CLOSE',route:'runDailyPortfolioClose1900',targetDate:'2026-12-15'};
 const c={...p,provider:'NH_REGULAR_CLOSE',market:'KRX',session:'REGULAR_FINAL',publishedDate:'2026-12-15',effectiveDate:'2026-12-15'};
 assert.equal(a({},close,c,live,'2026-12-15T19:20:00').outcome,'ELIGIBLE_NOT_LINKED');
 assert.equal(a({},close,{...c,session:'INTRADAY'},live,'2026-12-15T19:20:00').reason,'CLOSE_SCOPE');
 const fx={...close,kind:'FX',route:'runPortfolioCloseBackfill2210'};
 const f={...c,provider:'KMB_MAR_2026',currency:'USD',method:'MAR',effectiveDateProofSha:h('8')};
 assert.equal(a({},fx,f,live,'2026-12-15T22:10:00').outcome,'ELIGIBLE_NOT_LINKED');
 assert.equal(a({},fx,{...f,method:'TWAP'},live,'2026-12-15T22:10:00').reason,'FX_SCOPE');
 assert.equal(a({},fx,{...f,publishedDate:'2026-12-00'},live,'2026-12-15T22:10:00').reason,'FX_SCOPE');
 assert.equal(a({},fx,{...f,effectiveDateProofSha:null},live,'2026-12-15T22:10:00').reason,'FX_SCOPE');
 const mondayFx={...fx,runDate:'2026-12-14',targetDate:'2026-12-14'},mondayProof={...f,publishedDate:'2026-12-14',effectiveDate:'2026-12-14'};
 assert.equal(a({},mondayFx,mondayProof,live,'2026-12-14T22:10:00').outcome,'ELIGIBLE_NOT_LINKED');
 assert.equal(a({},mondayFx,mondayProof,{activePlanSha:next},'2026-12-14T22:10:00').reason,'PLAN_TRANSITION');
});

test('pilot policy reader binds immutable owner record to actual application, expiry and pointer',()=>{
 const cfg={epoch:'pilot-test',projectId:'test-project',cloudAppId:'test-cloud',packageSha:'a'.repeat(64)};
 const now=Date.parse('2026-12-14T08:45:00+09:00');
 const body={...cfg,kind:'unattended-policy-734',ownerApproved:true,approvalReceipt:'issue734-comment-7666075047',
  state:'ACTIVE',notBefore:Date.parse('2026-12-14T00:00:00+09:00'),expiresAt:Date.parse('2026-12-18T23:59:00+09:00'),followupPlanSha:'b'.repeat(64)};
 function fixture(changes={},override={}){
  const raw=JSON.stringify({...body,...changes}),sha=hash(raw),name='portfolio-owner-'+cfg.epoch+'-unattended-policy-734-'+sha+'.json';
  const ref=JSON.stringify({id:'synthetic_policy_record_123',sha,name});
  const env={get:k=>{assert.equal(k,'confirmed_install_pilot-test_unattended_policy_ref');return ref;},
   readAppData:r=>({name,text:raw}),hash,now:()=>now,projectId:()=>cfg.projectId,...override};
  return {env,sha,ref};
 }
 const a=fixture();assert.equal(ctx._readDec18UnattendedPolicy734_(a.env,cfg).policySha,a.sha);
 assert.equal(ctx._readDec18UnattendedPolicy734_({...a.env,get:()=>null},cfg),null);
 for(const changes of [{ownerApproved:false},{approvalReceipt:'unverified'},{policySha:'c'.repeat(64)},{epoch:'different'},{cloudAppId:'other'},{packageSha:'d'.repeat(64)}])
  assert.throws(()=>ctx._readDec18UnattendedPolicy734_(fixture(changes).env,cfg),/DEC18_POLICY_IDENTITY/);
 for(const changes of [{state:'REVOKED'},{expiresAt:now},{expiresAt:Date.parse('2026-12-19T00:00:00+09:00')},{followupPlanSha:null}])
  assert.throws(()=>ctx._readDec18UnattendedPolicy734_(fixture(changes).env,cfg),/DEC18_POLICY_WINDOW/);
 assert.throws(()=>ctx._readDec18UnattendedPolicy734_({...a.env,readAppData:r=>({name:r.name,text:'{}'})},cfg),/DEC18_POLICY_DIGEST/);
 let count=0;assert.throws(()=>ctx._readDec18UnattendedPolicy734_({...a.env,get:()=>++count===1?a.ref:null},cfg),/DEC18_POLICY_POINTER_DRIFT/);
});

test('staging pins the exact pilot policy but never replaces the live Monday plan',()=>{
 const h='a'.repeat(64), oldSha='254c96ae0f40ca8d221de4629191157e00e68ee981d57ab6947bd7c195ef2655';
 const cfg={epoch:'pilot-test',projectId:'test-project',cloudAppId:'test-cloud',packageSha:h};
 const start=Date.parse('2026-12-14T00:00:00+09:00'),end=Date.parse('2026-12-18T23:59:00+09:00');
 const jobs=[15,16,17,18].flatMap(d=>{
  const runDate='2026-12-'+d,prev='2026-12-'+(d-1),j={runDate,runDayStatus:'OPEN',calendarEvidenceSha:h};
  return ['F00001','F00002'].map(code=>({...j,kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',code,from:prev,to:prev,closed:[]}))
   .concat({...j,kind:'CLOSE',handler:'runDailyPortfolioClose1900',targetDate:runDate,nhUnadjustedReviewed:true,nhContractSha:h,
    session:{market:'KRX',date:runDate,verified:true,status:'OPEN',evidenceSha:h}});
 });
 const live=()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true});
 function fixture(jobs2=jobs){
  const oldText='synthetic fixed Monday plan',digest=s=>s===oldText?oldSha:hash(s);
  const build=(kind,id,text)=>{const sha=digest(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';
   return {id,name,sha};};
  const futureText=JSON.stringify({...cfg,kind:'market-source-plan',scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,expiresAt:end,jobs:jobs2});
  const old=build('market-source-plan','synthetic_active_plan_01',oldText), future=build('market-source-plan','synthetic_future_plan_02',futureText);
  const root='confirmed_install_'+cfg.epoch+'_',state=new Map([[root+'market_source_plan_ref',JSON.stringify(old)]]),
   files=new Map([[old.id,{name:old.name,text:oldText}],[future.id,{name:future.name,text:futureText}]]);
  let writes=0,creates=0,locked=false,now=start-1;
  const env={projectId:()=>cfg.projectId,now:()=>now,hash:digest,get:k=>state.has(k)?state.get(k):null,
   set(k,v){assert.ok(locked);assert.equal(k,root+'unattended_policy_ref');writes++;state.set(k,v);},
   withUserLock(f){assert.equal(locked,false);locked=true;try{return f();}finally{locked=false;}},
   readAppData:r=>files.get(r.id),
   find:n=>[...files].filter(([,v])=>v.name===n).map(([id,v])=>({id,name:v.name})),
   create(name,text){assert.ok(locked);creates++;const id='synthetic_policy_record_'+creates;files.set(id,{name,text});return {id};}};
  return {env,root,old,future,stats:()=>[writes,creates],later:()=>{now=start;}};
 }
 const f=fixture(),run=(f,v=live)=>ctx._ownerStageDec18Policy734_(f.env,cfg,f.old,f.future,v);
 const x=run(f);assert.equal(x.outcome,'PINNED');assert.equal(x.readback,true);assert.equal(x.followupPlanLinked,false);
 assert.equal(x.policyCurrentlyEligible,false);assert.equal(f.env.get(f.root+'market_source_plan_ref'),JSON.stringify(f.old));
 assert.equal(run(f).outcome,'ALREADY_PINNED');assert.deepEqual(f.stats(),[1,1]);
 assert.throws(()=>ctx._readDec18UnattendedPolicy734_(f.env,cfg),/DEC18_POLICY_WINDOW/);
 f.later();assert.equal(ctx._readDec18UnattendedPolicy734_(f.env,cfg).policySha,x.policySha);
 const dup=fixture(jobs.slice(0,-1).concat(jobs[0]));
 assert.throws(()=>run(dup),/DEC18_STAGE_PLAN_DUPLICATE/);assert.deepEqual(dup.stats(),[0,0]);
 const drift=fixture();assert.throws(()=>ctx._ownerStageDec18Policy734_(drift.env,cfg,drift.future,drift.old,live),/DEC18_STAGE_PLAN_REF/);
 const paused=fixture();assert.throws(()=>run(paused,()=>({...live(),legacyExcluded:false})),/DEC18_STAGE_WRITER_FENCE/);
 assert.deepEqual(paused.stats(),[0,0]);
});

test('pilot batch binds source replay, policy and exact later dates without issuing approval',()=>{
 const x=scheduledLinkFixture(),runDate='2026-12-15',now=Date.parse(runDate+'T19:20:00+09:00'),end=Date.parse('2026-12-18T23:59:00+09:00');
 const cfg=x.cfg,prior=x.f.initial,source=x.expectedSource,sessionSha=hash('pilot session'),nhContractSha=hash('pilot nh');
 const spec={kind:'CLOSE',date:runDate,codes:['005930'],sessionSha,nhContractSha},jobSha=hash(canonical(spec));
 const plan=x.put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:end,jobs:[{
  kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate,runDayStatus:'OPEN',calendarEvidenceSha:hash('pilot calendar'),
  targetDate:runDate,nhContractSha,session:{date:runDate,market:'KRX',status:'OPEN',verified:true,evidenceSha:sessionSha}}]});
 x.set('market_source_plan_ref',plan);
 const policy=x.put('unattended-policy-734',{ownerApproved:true,approvalReceipt:'issue734-comment-7666075047',state:'ACTIVE',
  notBefore:Date.parse('2026-12-14T00:00:00+09:00'),expiresAt:end,followupPlanSha:plan.sha});
 x.set('unattended_policy_ref',policy);
 const receipt=x.put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',
  source,jobSha,planSha:plan.sha,job:spec,observedAt:now});
 x.set('market_source_'+jobSha,receipt);
 const rows=[[runDate,'005930','Domestic',130,'','NH_CLOSE']];
 const e={kind:'closingPrices',provider:'NH_REGULAR_CLOSE',sourceDate:runDate,receiptSha:receipt.sha,
  rows,rowsSha:hash(canonical(rows)),rawSha:hash('pilot raw'),confirmed:true,sourceEvidenceVerified:true};
 const replay=x.put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,source,jobSha,
  receiptSha:receipt.sha,extracts:[e],reviewSha:hash(canonical({source,receiptSha:receipt.sha,extracts:[e]}))});
 x.set('market_replay_'+jobSha,replay);
 const extract=x.put('market-date-extract',{scope:'VERIFIED_RAW_REPLAY_EXTRACT_ONLY',publicationAuthorized:false,
  source,replayRef:replay,jobSha,sourceReceiptSha:receipt.sha,extract:e});
 const env={...x.env,now:()=>now},later='2026-12-16',head=x.f.head();
 const auth={inspect:()=>x.f.authority.inspect(),io:{lock:fn=>fn(),readCommittedInputs:()=>prior,
  readState:()=>({rows:[[runDate],[later],[date]]})}};
 const calc=args=>({confirmed:true,rows:[[args.date,'fixture']]});
 const run=refs=>clone(ctx._prepareDec18ScheduledMarketBatch734_(env,cfg,auth,x.expected,refs,calc));
 const out=run([extract]);assert.equal(out.outcome,'PREPARED_NOT_LINKED');assert.equal(out.linked,false);
 assert.equal(out.policySha,policy.sha);assert.equal(out.proofs[0].proof.providerReceiptSha,receipt.sha);
 assert.deepEqual(out.prepared.impacts.map(a=>a.date),[runDate,later]);
 // The committed fixture originates in a separate vm realm. Compare values, not prototypes.
 assert.deepEqual(out.prepared.data.ledger,clone(prior.inputs.ledger.data));
 assert.deepEqual(out.prepared.data.fx,clone(prior.inputs.fx.data));
 assert.deepEqual(out.prepared.evidence.fx,clone(Object.fromEntries(Object.entries(prior.inputs.fx).filter(([k])=>k!=='data'))));
 assert.equal(out.prepared.evidence.closingPrices.marketDates.KRX,runDate);
 assert.equal(out.prepared.evidence.closingPrices.marketDates.US,prior.inputs.closingPrices.marketDates.US);
 assert.deepEqual(x.f.head(),head);assert.equal(x.links(),0);
 assert.throws(()=>run([extract,extract]),/DUPLICATE/);
 x.set('market_replay_'+jobSha,null);assert.throws(()=>run([extract]),/MARKET_EXTRACT_READ734/);
});

test('distinct pilot authority is never an individual owner review and pins exact data and policy',()=>{
 const cfg={epoch:'pilot-test',projectId:'test-project',cloudAppId:'test-cloud',packageSha:hash('pkg')};
 const now=Date.parse('2026-12-15T19:00:00+09:00'),planSha=hash('plan'),policy={...cfg,kind:'unattended-policy-734',
  ownerApproved:true,approvalReceipt:'issue734-comment-7666075047',state:'ACTIVE',
  notBefore:Date.parse('2026-12-14T00:00:00+09:00'),expiresAt:Date.parse('2026-12-18T23:59:00+09:00'),followupPlanSha:planSha};
 const raw=JSON.stringify(policy),sha=hash(raw),policyRef={id:'synthetic_policy_record_123',sha,name:'portfolio-owner-'+cfg.epoch+'-unattended-policy-734-'+sha+'.json'};
 const src={sourceGeneration:5,manifestSha:hash('prior')},next={sourceGeneration:6,manifestSha:hash('next')};
 const data={nav:[]},evidence={nav:{}},targets=[{route:'DEVICE',date:'2026-12-15',source:next}];
 const proof={policyRef,acceptedAt:now,planSha,controlSha:hash('control'),expectedSource:src,nextSource:next,
  dataSha:hash(canonical(data)),evidenceSha:hash(canonical(evidence)),targetsSha:hash(canonical(targets)),
  proofsSha:hash('proofs'),extractRefs:[{sha:hash('extract')}]};
 const review={kind:'publication-review',ownerReviewed:false,approvalOrigin:'DEC18_OWNER_POLICY',policyApproval:proof,
  expectedSource:src,data,evidence,targets,expiresAt:policy.expiresAt};
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,
  get:k=>k.endsWith('unattended_policy_ref')?JSON.stringify(policyRef):JSON.stringify({sha:planSha}),
  readAppData:()=>({name:policyRef.name,text:raw})};
 assert.equal(ctx._approvedPublicationRecord734_(review),true);
 assert.equal(ctx._verifyDec18PolicyRecord734_(env,cfg,review,true),true);
 assert.equal(ctx._dec18PolicyFields734_(review).ownerReviewed,false);
 assert.throws(()=>ctx._verifyDec18PolicyRecord734_(env,cfg,{...review,data:{nav:[1]}},true),/PROVENANCE/);
 assert.throws(()=>ctx._verifyDec18PolicyRecord734_(env,cfg,{...review,ownerReviewed:true},true),/PROVENANCE/);
 const expired={...env,now:()=>policy.expiresAt+1};
 assert.equal(ctx._verifyDec18PolicyRecord734_(expired,cfg,review,false),true);
 assert.throws(()=>ctx._verifyDec18PolicyRecord734_(expired,cfg,review,true),/WINDOW|PROVENANCE/);
});

test('pilot batch impact identity survives fence renewal without accepting a different source review or date',()=>{
 const source={sourceGeneration:6,manifestSha:hash('manifest'),ledgerSha:hash('ledger'),navSha:hash('nav')};
 const batch={state:'PERSISTED',source,publicationSha:hash('before fence refresh'),
  sourceReviewSha:hash('immutable review'),impactDates:['2026-12-11','2026-12-14']};
 const impact={source,publicationSha:hash('after fence refresh'),sourceReviewSha:batch.sourceReviewSha,dates:batch.impactDates};
 assert.equal(ctx._dec18BatchImpactMatches734_(batch,impact),true);
 assert.equal(ctx._dec18BatchImpactMatches734_(batch,{...impact,sourceReviewSha:hash('different review')}),false);
 assert.equal(ctx._dec18BatchImpactMatches734_(batch,{...impact,source:{...source,sourceGeneration:7}}),false);
 assert.equal(ctx._dec18BatchImpactMatches734_(batch,{...impact,dates:['2026-12-14']}),false);
 assert.equal(ctx._dec18BatchImpactMatches734_({...batch,sourceReviewSha:undefined},impact),false);
 assert.equal(ctx._dec18BatchImpactMatches734_(batch,{...impact,dates:[]}),false);
});

test('KMB clock requires separate reviewed FX date evidence; missing or stale proof does not authorize a rate',()=>{
 vm.runInContext(readFileSync(new URL('./confirmed-owner-fx-publication734.gs.txt',import.meta.url),'utf8'),ctx);
 const cfg={epoch:'pilot-fx',projectId:'test-project',cloudAppId:'test-cloud',packageSha:hash('pkg')},today='2026-12-14';
 const now=Date.parse(today+'T22:10:00+09:00'),policy={policySha:hash('policy'),expiresAt:Date.parse('2026-12-18T23:59:00+09:00')};
 const original={...cfg,kind:'kmb-fx-date-proof',ownerReviewed:true,sourceEvidenceVerified:true,policySha:policy.policySha,
  scope:'EXACT_KMB_MAR_EVALUATION_DATE',provider:'KMB_MAR_2026',currency:'USD',method:'MAR',runDate:today,
  effectiveDate:today,referenceDate:today,publishedDate:today,calendarStatus:'OPEN',closed:[],
  calendarEvidenceSha:hash('fx calendar'),effectiveDateProofSha:hash('effective proof'),expiresAt:policy.expiresAt};
 function fixture(patch={}){
  const body=JSON.stringify({...original,...patch}),sha=hash(body),ref={id:'synthetic_fx_date_proof_123',sha,
   name:'portfolio-owner-'+cfg.epoch+'-kmb-fx-date-proof-'+sha+'.json'};
  return {now:()=>now,hash,get:()=>JSON.stringify(ref),readAppData:()=>({name:ref.name,text:body})};
 }
 const read=e=>ctx._readDec18KmbDateProof734_(e,cfg,policy,today);
 assert.equal(read({...fixture(),get:()=>null}),null);
 assert.equal(read(fixture()).body.effectiveDate,today);
 for(const patch of [{ownerReviewed:false},{sourceEvidenceVerified:false},{policySha:hash('other')},{effectiveDate:'2026-12-15'},
  {referenceDate:'2026-12-11'},{publishedDate:'2026-12-15'},{effectiveDateProofSha:null},{method:'TWAP'},
  {closed:[today]},{expiresAt:now}])assert.throws(()=>read(fixture(patch)),/DEC18_KMB_DATE_PROOF/);
 assert.equal(read(fixture({calendarStatus:'CLOSED',closed:[today]})).body.calendarStatus,'CLOSED');
});

test('KMB clock separates pilot, rolling policy lookup and not-yet-verified methodology',()=>{
 const code=readFileSync(new URL('./confirmed-owner-fx-publication734.gs.txt',import.meta.url),'utf8');
 let now=Date.parse('2026-12-13T23:59:59+09:00'),opens=0,lookups=0;
 class Clock extends Date{static now(){return now;}}
 const cfg={epoch:'t',projectId:'fixture'};
 const env={projectId:()=>cfg.projectId,now:()=>now,get:k=>{
  if(k==='confirmed_install_config_v1')return JSON.stringify(cfg);
  if(k==='confirmed_install_t_rolling_kmb_mar_policy_ref'){lookups++;return null;}
  throw Error('WRONG_PROPERTY');
 }};
 const sandbox=vm.createContext({Date:Clock,_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInstalledPorts_:()=>{opens++;throw Error('OWNER_PORT_OPENED');}});
 vm.runInContext(code,sandbox);
 const run=handler=>sandbox._ownerRunScheduledKmbFxGas734_(handler,{});
 const clock='runPortfolioCloseBackfill2210';
 assert.equal(run(clock).outcome,'FX_NOT_APPLICABLE');
 assert.equal(run('runDailyPortfolioClose1900').outcome,'FX_NOT_APPLICABLE');
 assert.equal(opens,0);assert.equal(lookups,0);
 now=Date.parse('2026-12-19T22:10:00+09:00');
 assert.equal(run(clock).outcome,'FX_NO_POLICY');assert.equal(opens,0);assert.equal(lookups,1);
 now=Date.parse('2027-01-01T22:10:00+09:00');
 assert.equal(run(clock).outcome,'FX_METHOD_UNVERIFIED');assert.equal(opens,0);assert.equal(lookups,2);
 now=Date.parse('2026-12-14T22:10:00+09:00');
 assert.throws(()=>run(clock),/OWNER_PORT_OPENED/);assert.equal(opens,1);assert.equal(lookups,2);
});

test('owner KMB proof pin validates exact retained evidence, is idempotent and refuses replacement',()=>{
 vm.runInContext(readFileSync(new URL('./confirmed-owner-fx-publication734.gs.txt',import.meta.url),'utf8'),ctx);
 const cfg={epoch:'pilot-fx',projectId:'test-project',cloudAppId:'test-cloud',packageSha:hash('pkg')};
 const date='2026-12-14',expiresAt=Date.parse('2026-12-18T23:59:00+09:00');
 const prefix='confirmed_install_'+cfg.epoch+'_',key=prefix+'kmb_fx_date_proof_'+date,policyKey=prefix+'unattended_policy_ref';
 const props=new Map(),files=new Map();let now=Date.parse(date+'T17:00:00+09:00'),sets=0,locked=false;
 function put(kind,fields){
  const text=JSON.stringify({...cfg,kind,...fields}),sha=hash(text);
  const ref={id:'synthetic_'+sha.slice(0,24),name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',sha};
  files.set(ref.id,{name:ref.name,text});return ref;
 }
 const policy=put('unattended-policy-734',{ownerApproved:true,approvalReceipt:'issue734-comment-7666075047',notBefore:Date.parse(date+'T00:00:00+09:00'),expiresAt,state:'ACTIVE',followupPlanSha:hash('followup')});
 props.set(policyKey,JSON.stringify(policy));
 const good={ownerReviewed:true,sourceEvidenceVerified:true,policySha:policy.sha,scope:'EXACT_KMB_MAR_EVALUATION_DATE',provider:'KMB_MAR_2026',currency:'USD',method:'MAR',runDate:date,effectiveDate:date,referenceDate:date,publishedDate:date,calendarStatus:'OPEN',closed:[],calendarEvidenceSha:hash('calendar'),effectiveDateProofSha:hash('effective'),expiresAt};
 const proof=patch=>put('kmb-fx-date-proof',{...good,...patch});
 const env={projectId:()=>cfg.projectId,now:()=>now,hash,get:k=>props.get(k)??null,readAppData:r=>files.get(r.id),
  set(k,v){assert.equal(locked,true);sets++;props.set(k,v);},withUserLock(fn){assert.equal(locked,false);locked=true;try{return fn()}finally{locked=false}}};
 const pin=r=>ctx._ownerPinDec18KmbDateProof734_(env,cfg,r);
 for(const patch of [{ownerReviewed:false},{sourceEvidenceVerified:false},{policySha:hash('wrong')},{effectiveDate:'2026-12-15'},{method:'TWAP'},{expiresAt:now}]){
  assert.throws(()=>pin(proof(patch)),/DEC18_KMB_DATE_PROOF/);
 }
 const valid=proof({});assert.throws(()=>pin({...valid,sha:hash('tampered')}),/DEC18_KMB_DATE_PROOF/);
 assert.equal(sets,0);assert.equal(props.has(key),false);
 assert.equal(pin(valid).outcome,'PINNED');assert.equal(sets,1);
 assert.equal(pin(valid).outcome,'ALREADY_PINNED');assert.equal(sets,1);
 assert.throws(()=>pin(proof({calendarEvidenceSha:hash('replacement')})),/DEC18_KMB_PIN_EXISTING_PIN/);
 assert.equal(sets,1);assert.equal(JSON.parse(props.get(key)).sha,valid.sha);
 now=Date.parse('2026-12-19T00:00:00+09:00');assert.throws(()=>pin(valid),/DEC18_KMB_PIN_DATE/);assert.equal(sets,1);
});

test('pilot publication and transition skip irrelevant dates and results before owner initialization',()=>{
 const code=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 let now=Date.parse('2026-12-13T23:59:59+09:00'),opens=0;
 class Clock extends Date{static now(){return now;}}
 const sandbox=vm.createContext({Date:Clock,_ownerControlRecordGasEnv1680_:()=>{opens++;throw Error('OWNER_PORT_OPENED');}});
 vm.runInContext(code,sandbox);
 const publish=(h,o)=>sandbox._ownerPublishDec18MarketGas734_(h,{outcome:o});
 for(const date of ['2026-12-13T23:59:59+09:00','2026-12-19T00:00:00+09:00','2027-01-01T22:10:00+09:00']){
  now=Date.parse(date);assert.equal(publish('runDailyPortfolioClose1900','SOURCE_COLLECTION_CHECKED').outcome,'PILOT_NOT_APPLICABLE');
  assert.equal(publish('runPortfolioCloseBackfill2210','KMB_PILOT_SOURCE_CHECKED').outcome,'PILOT_NOT_APPLICABLE');
  assert.equal(sandbox._ownerAdvanceDec18PlanGas734_().outcome,'TRANSITION_NOT_DUE');
 }
 now=Date.parse('2026-12-14T00:00:00+09:00');
 assert.equal(publish('runDailyPortfolioClose1900','SOURCE_COLLECTION_UNVERIFIED').outcome,'PILOT_NOT_APPLICABLE');
 assert.equal(publish('runPendingTradeSnapshotRebuild','SOURCE_COLLECTION_CHECKED').outcome,'PILOT_NOT_APPLICABLE');
 assert.equal(opens,0);
 assert.throws(()=>publish('runPortfolioCloseBackfill2210','KMB_PILOT_SOURCE_CHECKED'),/OWNER_PORT_OPENED/);
 assert.throws(()=>sandbox._ownerAdvanceDec18PlanGas734_(),/OWNER_PORT_OPENED/);
 assert.equal(opens,2);
});
test('pilot publication checks durable attempt before opening financial runtime',()=>{
 const code=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 const now=Date.parse('2026-12-14T22:10:00+09:00');
 class Clock extends Date{static now(){return now;}}
 const cfg={epoch:'test-epoch'};
 const env={now:()=>now,get:k=>k==='confirmed_install_config_v1'?JSON.stringify(cfg):
  k==='confirmed_install_test-epoch_pilot734_2026-12-14_runPortfolioCloseBackfill2210'?JSON.stringify({state:'STARTED'}):null,
  withUserLock:fn=>fn()};
 const sandbox=vm.createContext({Date:Clock,_ownerControlRecordGasEnv1680_:()=>env,_confirmedInputCanonical_:JSON.stringify,
  _makeConfirmedInstalledOwnerPorts_:()=>{throw Error('UNNECESSARY_RUNTIME');}});
 vm.runInContext(code,sandbox);
 const r=sandbox._ownerPublishDec18MarketGas734_('runPortfolioCloseBackfill2210',{outcome:'KMB_PILOT_SOURCE_CHECKED'});
 assert.equal(r.outcome,'PILOT_ALREADY_ATTEMPTED');assert.equal(r.state,'STARTED');
});

test('detached publication pilot audit still requires complete immutable journal and stable committed head',()=>{
 const source={sourceGeneration:5,manifestSha:hash('source')},head={revision:13};
 const plan={source,dates:['2026-12-11'],publicationSha:hash('historical'),sourceReviewSha:hash('review')};
 const state={source,head,pending:false};
 let pendingCount=0,drift=false,reads=0;
 const authority={inspect:()=>++reads>1&&drift?{...state,head:{revision:14}}:state};
 const ports={cfg:{epoch:'fixture'},operatingIo:{readOwnerCredential:()=> 'fixture',
  readPublishedImpact:()=>null,hash,readRecoveredImpactAudit(s,h){
   assert.deepEqual(s,source);assert.equal(h,hash(canonical(head)));return plan;
  }}};
 const runtime={readForDevice:()=>({currentInput:source,checkpoint:['stable']}),
  readObservationProgress:()=>({source,checkpoint:['stable'],pendingCount,verifiedCount:1-pendingCount})};
 const run=()=>{reads=0;return ctx._dec18VerifyCurrentImpact734_(ports,authority,runtime);};
 assert.equal(run().publicationSha,plan.publicationSha);
 pendingCount=1;assert.throws(run,/DEC18_PREVIOUS_IMPACT_PENDING/);
 pendingCount=0;drift=true;assert.throws(run,/DEC18_RECOVERED_IMPACT_DRIFT/);
});

function rollingDomesticFixture(){
 const cfg={epoch:'fixture',projectId:'project',cloudAppId:'app',packageSha:hash('package')};
 const window={from:'2026-12-19',to:'2026-12-21'};
 const days=['2026-12-19','2026-12-20'].map(date=>({date,status:'CLOSED',calendarEvidenceSha:hash(date)}));
 const date='2026-12-21';
 days.push({date,status:'OPEN',calendarEvidenceSha:hash(date),
  session:{date,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')},
  nhUnadjustedReviewed:true,nhContractSha:hash('nh'),nav:[
   {code:'F00002',classId:'KR5223AQ0185',targetDate:'2026-12-18',calendarEvidenceSha:hash('kb'),verified:true},
   {code:'F00001',classId:'008942',targetDate:'2026-12-17',calendarEvidenceSha:hash('hanwha'),verified:true}]});
 return {cfg,window,days};
}
test('rolling successor is review only, preserves separately verified fund dates and closed days',()=>{
 const {cfg,window,days}=rollingDomesticFixture();
 const run=()=>clone(ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash));
 const r=run();
 assert.equal(r.outcome,'REVIEW_REQUIRED');assert.equal(r.publicationAuthorized,false);
 assert.equal(r.plan.ownerReviewed,false);assert.equal(r.plan.jobs.length,7);
 assert.equal(r.plan.jobs.filter(j=>j.runDayStatus==='CLOSED').length,4);
 assert.deepEqual(r.plan.jobs.filter(j=>j.runDayStatus==='OPEN'&&j.kind==='NAV').map(j=>[j.code,j.from]),
  [['F00001','2026-12-17'],['F00002','2026-12-18']]);
 assert.equal(r.plan.expiresAt,Date.parse('2026-12-22T00:00:00+09:00'));
 days[2].nav.reverse();assert.deepEqual(run(),r);
});
test('rolling successor rejects incomplete calendar, unverified NAV, holiday collection and missing contracts',()=>{
 const edits=[
  x=>x.days.pop(),x=>x.days[1].date=x.days[0].date,
  x=>x.days[0].status='OPEN',x=>x.days[0].nav=[],
  x=>x.days[2].nav[0].verified=false,x=>x.days[2].nav[0].targetDate='2026-12-21',
  x=>x.days[2].nav[0].classId='wrong',x=>x.days[2].nav[0].code='F00001',
  x=>x.days[2].nhContractSha='',x=>x.window.from='2026-12-18',
  x=>x.days[2].session.verified=false];
 for(const edit of edits){const x=rollingDomesticFixture();edit(x);
  assert.throws(()=>ctx._prepareRollingDomesticPlan734_(x.cfg,x.window,x.days,hash),/ROLLING_DOMESTIC_PLAN_/);}
});
test('unapproved rolling plan cannot enter existing scheduled source collector',()=>{
 const {cfg,window,days}=rollingDomesticFixture(),r=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 const forbidden=()=>{throw Error('UNEXPECTED_PROVIDER_OR_WRITE');};
 assert.throws(()=>ctx._runIndependentScheduledSource734_({handler:'runDailyPortfolioClose1900',today:'2026-12-21'},
  {readPlan:()=>r.plan,readPrior:forbidden,hash,now:()=>Date.parse('2026-12-21T19:00:00+09:00'),
   collectClose:forbidden,collectNav:forbidden,readReceipt:forbidden,saveReceipt:forbidden}),/INDEPENDENT_SCHEDULED_SOURCE_PLAN/);
});

function rollingPolicyFixture(){
 const {cfg}=rollingDomesticFixture();
 const key='confirmed_install_'+cfg.epoch+'_rolling_domestic_policy_ref';
 const body={...cfg,kind:'rolling-domestic-policy-734',scope:'DOMESTIC_NAV_CLOSE_ONLY',
  ownerApproved:true,approvalReceipt:'issue734-comment-123',state:'ACTIVE',maxPlanDays:31,
  notBefore:Date.parse('2026-12-19T00:00:00+09:00'),expiresAt:Date.parse('2027-12-19T00:00:00+09:00')};
 let now=Date.parse('2026-12-14T12:00:00+09:00'),raw=null,f=null,drift=false,reads=0;
 function pin(){const text=JSON.stringify(body),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+body.kind+'-'+sha+'.json';
  f={text,name};raw=JSON.stringify({id:'fixture-policy-0001',name,sha});}
 const env={projectId:()=>cfg.projectId,now:()=>now,hash,get:k=>{assert.equal(k,key);return drift&&reads++>0?null:raw;},
  readAppData:()=>f};
 return {body,pin,run:()=>clone(ctx._readRollingDomesticPolicy734_(env,cfg)),clock:t=>{now=t;},
  corrupt:()=>{f.text+=' ';},drift:()=>{drift=true;}};
}
test('standing domestic policy can be staged independently, is time bounded and supports revocation',()=>{
 const x=rollingPolicyFixture();assert.equal(x.run().outcome,'NOT_CONFIGURED');
 x.pin();assert.equal(x.run().outcome,'STAGED');assert.equal(x.run().eligible,false);
 x.clock(x.body.notBefore);assert.equal(x.run().outcome,'ACTIVE');assert.equal(x.run().eligible,true);
 x.clock(x.body.expiresAt);assert.equal(x.run().outcome,'EXPIRED');
 x.body.state='REVOKED';x.pin();assert.equal(x.run().outcome,'REVOKED');
});
test('standing policy reader rejects unapproved scope, pilot overlap, tampered bytes and pointer drift',()=>{
 for(const edit of [b=>b.ownerApproved=false,b=>b.scope='FX',b=>b.approvalReceipt='pilot',
  b=>b.notBefore-=86400000,b=>b.maxPlanDays=32,b=>b.policySha=hash('self'),b=>b.projectId='wrong']){
  const x=rollingPolicyFixture();edit(x.body);x.pin();
  assert.throws(x.run,/ROLLING_DOMESTIC_POLICY_/);
 }
 const a=rollingPolicyFixture();a.pin();a.corrupt();assert.throws(a.run,/ROLLING_DOMESTIC_POLICY_DIGEST/);
 const b=rollingPolicyFixture();b.pin();b.drift();assert.throws(b.run,/ROLLING_DOMESTIC_POLICY_POINTER_DRIFT/);
});

function reviewedRollingFixture(){
 const {cfg,window,days}=rollingDomesticFixture(),prefix='confirmed_install_'+cfg.epoch+'_';
 const p={...cfg,kind:'rolling-domestic-policy-734',scope:'DOMESTIC_NAV_CLOSE_ONLY',
  ownerApproved:true,approvalReceipt:'issue734-comment-123',state:'ACTIVE',maxPlanDays:31,
  notBefore:Date.parse('2026-12-19T00:00:00+09:00'),expiresAt:Date.parse('2027-12-19T00:00:00+09:00')};
 let now=Date.parse('2026-12-14T12:00:00+09:00'),drift=false,reads=0,seq=0;
 const props=new Map(),files=new Map();
 function pin(key,body){const text=JSON.stringify(body),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+body.kind+'-'+sha+'.json',id='fixture-review-object-'+(++seq);
  const ref={id,name,sha};files.set(id,{name,text});props.set(prefix+key,JSON.stringify(ref));return ref;}
 const pRef=pin('rolling_domestic_policy_ref',p),c=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 const review={...cfg,kind:'rolling-domestic-calendar-review-734',ownerReviewed:true,policySha:pRef.sha,
  reviewedAt:now,expiresAt:c.plan.expiresAt,window,days,evidenceSha:c.evidenceSha,candidateSha:c.candidateSha};
 const env={projectId:()=>cfg.projectId,now:()=>now,hash,get:k=>{
  if(k===prefix+'rolling_domestic_calendar_ref'&&drift&&reads++>0)return null;
  return props.get(k)??null;},readAppData:r=>files.get(r.id)};
 return {review,policy:p,pin:()=>pin('rolling_domestic_calendar_ref',review),
  pinPolicy:()=>pin('rolling_domestic_policy_ref',p),run:()=>clone(ctx._prepareReviewedRollingDomesticPlan734_(env,cfg)),
  clock:t=>{now=t;},drift:()=>{drift=true;}};
}
test('reviewed rolling calendar binds exact policy and regenerated plan without granting publication',()=>{
 const x=reviewedRollingFixture();
 assert.equal(x.run().outcome,'CALENDAR_NOT_CONFIGURED');x.pin();
 let r=x.run();assert.equal(r.outcome,'REVIEW_VERIFIED_NOT_LINKED');assert.equal(r.eligible,false);
 assert.equal(r.linked,false);assert.equal(r.candidate.plan.ownerReviewed,false);
 x.clock(x.policy.notBefore);r=x.run();assert.equal(r.eligible,true);
 assert.equal(r.candidate.publicationAuthorized,false);
 x.policy.state='REVOKED';x.pinPolicy();assert.equal(x.run().outcome,'POLICY_REVOKED');
});
test('reviewed rolling calendar rejects changed policy, candidate, evidence, expiry and pointer drift',()=>{
 for(const edit of [v=>v.policySha=hash('other'),v=>v.ownerReviewed=false,v=>v.candidateSha=hash('other'),
  v=>v.evidenceSha=hash('other'),v=>v.days[2].nav[0].targetDate='2026-12-16',
  v=>v.expiresAt=Date.parse('2026-12-20T00:00:00+09:00'),v=>v.reviewedAt+=86400000]){
  const x=reviewedRollingFixture();edit(x.review);x.pin();assert.throws(x.run,/ROLLING_DOMESTIC_REVIEW_/);
 }
 const x=reviewedRollingFixture();x.pin();x.drift();assert.throws(x.run,/ROLLING_DOMESTIC_REVIEW_DRIFT/);
 const y=reviewedRollingFixture();y.pin();y.policy.expiresAt+=86400000;y.pinPolicy();
 assert.throws(y.run,/ROLLING_DOMESTIC_REVIEW_CONTRACT/);
});

function stagedRollingFixture(closeOnly=false){
 const {cfg,window,days}=rollingDomesticFixture(),root='confirmed_install_'+cfg.epoch+'_',supplementDays=clone(days);
 if(closeOnly){delete days[2].nav;days[2].navStatus='UNVERIFIED';}
 let now=Date.parse('2026-12-14T12:00:00+09:00'),seq=0,creates=0,writes=0,reads=0,locked=false,drift=false,liveDrift=false,liveReads=0;
 const props=new Map(),files=new Map();
 function store(body){const text=JSON.stringify(body),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+body.kind+'-'+sha+'.json',id='fixture-staged-object-'+(++seq);
  files.set(id,{name,text});return {id,name,sha};}
 function pin(key,body){const ref=store(body);props.set(root+key,JSON.stringify(ref));return ref;}
 const p={...cfg,kind:'rolling-domestic-policy-734',scope:'DOMESTIC_NAV_CLOSE_ONLY',ownerApproved:true,
  approvalReceipt:'issue734-comment-123',state:'ACTIVE',maxPlanDays:31,
  notBefore:Date.parse('2026-12-19T00:00:00+09:00'),expiresAt:Date.parse('2027-12-19T00:00:00+09:00')};
 const policyRef=pin('rolling_domestic_policy_ref',p),candidate=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 const calendarRef=pin('rolling_domestic_calendar_ref',{...cfg,kind:'rolling-domestic-calendar-review-734',
  ownerReviewed:true,policySha:policyRef.sha,reviewedAt:now,expiresAt:candidate.plan.expiresAt,window,days,
  candidateSha:candidate.candidateSha,evidenceSha:candidate.evidenceSha});
 const active=pin('market_source_plan_ref',{...cfg,kind:'market-source-plan',scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,expiresAt:Date.parse('2026-12-18T23:59:00+09:00'),jobs:[]});
 const approval={...cfg,kind:'rolling-domestic-plan-approval-734',ownerApproved:true,scope:'STAGE_DOMESTIC_COLLECTION_ONLY',
  approvalReceipt:'issue734-comment-456',policyRef,calendarRef,expectedActivePlanRef:active,candidateSha:candidate.candidateSha,
  approvedAt:now,expiresAt:candidate.plan.expiresAt};
 const env={projectId:()=>cfg.projectId,now:()=>now,hash,get:k=>props.get(k)??null,
  withUserLock:fn=>{assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  set(k,v){assert.ok(locked);assert.ok([root+'rolling_domestic_staged_plan_ref',root+'market_source_plan_ref'].includes(k)||k.startsWith(root+'rolling_domestic_activation_'));writes++;props.set(k,v);},
  readAppData:r=>{reads++;return files.get(r.id);},
  find:name=>[...files].filter(([,f])=>f.name===name).map(([id])=>({id})),
  create(name,text){assert.ok(locked);creates++;const id='fixture-staged-object-'+(++seq);files.set(id,{name,text});
   if(drift)props.delete(root+'rolling_domestic_plan_approval_ref');return {id};}};
 const consumerSha=hash('consumer'),readLive=()=>({publicationReady:true,singleWriter:true,pending:false,consumerSha,
  controlSha:hash('control'),sourceSha:hash('source'),headSha:hash(liveDrift&&++liveReads>1?'changed':'head'),
  activePlanRef:JSON.parse(env.get(root+'market_source_plan_ref')),nextPlanRef:JSON.parse(env.get(root+'rolling_domestic_staged_plan_ref'))});
 return {approval,pin:()=>pin('rolling_domestic_plan_approval_ref',approval),run:()=>clone(ctx._ownerStageRollingDomesticPlan734_(env,cfg)),
  maintain:(auth=()=>{},ready=true)=>clone(ctx._maintainRollingDomesticPlan734_(env,cfg,auth,()=>({...readLive(),publicationReady:ready}))),
  counts:()=>[creates,writes],reads:()=>reads,active:()=>JSON.parse(env.get(root+'market_source_plan_ref')),original:active,
  staged:()=>env.get(root+'rolling_domestic_staged_plan_ref'),read:r=>JSON.parse(files.get(r.id).text),drift:()=>{drift=true;},
  clock:v=>{now=Date.parse(v);},liveDrift:()=>{liveDrift=true;},
  activeRead:(sha=consumerSha)=>clone(ctx._readActiveRollingDomesticPlan734_(env,cfg,sha)),
  revoke:()=>pin('rolling_domestic_policy_ref',{...p,state:'REVOKED'}),
  removeActivation:()=>props.delete(root+'rolling_domestic_activation_'+JSON.parse(env.get(root+'market_source_plan_ref')).sha),
  removeNextPins:()=>{for(const k of ['rolling_domestic_calendar_ref','rolling_domestic_plan_approval_ref','rolling_domestic_activation_ref'])props.delete(root+k);},
  prepareSuccessor:(from='2026-12-22',to='2026-12-22')=>{
   const nextDays=[{...days[2],date:from,calendarEvidenceSha:hash(from),
    session:{...days[2].session,date:from,evidenceSha:hash('session-'+from)}}];
   const w={from,to},next=ctx._prepareRollingDomesticPlan734_(cfg,w,nextDays,hash);
   const nextCalendar=pin('rolling_domestic_calendar_ref',{...cfg,kind:'rolling-domestic-calendar-review-734',
    ownerReviewed:true,policySha:policyRef.sha,reviewedAt:now,expiresAt:next.plan.expiresAt,window:w,days:nextDays,
    candidateSha:next.candidateSha,evidenceSha:next.evidenceSha});
   pin('rolling_domestic_plan_approval_ref',{...approval,calendarRef:nextCalendar,expectedActivePlanRef:JSON.parse(env.get(root+'market_source_plan_ref')),
    candidateSha:next.candidateSha,approvedAt:now,expiresAt:next.plan.expiresAt});
  },
  prepareNavSupplement:()=>{
   const active=JSON.parse(env.get(root+'market_source_plan_ref')),next=ctx._prepareRollingDomesticPlan734_(cfg,window,supplementDays,hash);
   const nextCalendar=pin('rolling_domestic_calendar_review_unused',{...cfg,kind:'rolling-domestic-calendar-review-734',ownerReviewed:true,policySha:policyRef.sha,reviewedAt:now,expiresAt:next.plan.expiresAt,window,days:supplementDays,candidateSha:next.candidateSha,evidenceSha:next.evidenceSha});
   props.set(root+'rolling_domestic_calendar_ref',JSON.stringify(nextCalendar));
   const nextApproval=pin('rolling_domestic_plan_approval_ref',{...approval,calendarRef:nextCalendar,expectedActivePlanRef:active,candidateSha:next.candidateSha,approvedAt:now,expiresAt:next.plan.expiresAt,navSupplementScope:'EXACT_FUTURE_NAV_OBSERVATION_ONLY_734'});
   return {active,nextCalendar,nextApproval};
  },
  rebind:review=>clone(ctx._ownerRebindStagedDomesticActivation734_(env,cfg,review,readLive)),
  activate:(ready=true)=>clone(ctx._ownerActivateRollingDomesticPlan734_(env,cfg,()=>({...readLive(),publicationReady:ready}))),
  pinActivation:edit=>{const a={...cfg,kind:'rolling-domestic-activation-734',ownerApproved:true,
   scope:'ACTIVATE_DOMESTIC_COLLECTION_AND_PUBLICATION',approvalReceipt:'issue734-comment-789',expectedActivePlanRef:active,
   nextPlanRef:JSON.parse(env.get(root+'rolling_domestic_staged_plan_ref')),policyRef,calendarRef,consumerSha,
   approvedAt:now,expiresAt:candidate.plan.expiresAt};if(edit)edit(a);return pin('rolling_domestic_activation_ref',a);}};
}
function rebindFixture(){
 const x=stagedRollingFixture();
 x.pin();x.run();const prior=x.pinActivation(a=>a.consumerSha=hash('pre-deploy-consumer'));
 x.clock('2026-12-21T04:00:00+09:00');
 return {x,request:{ownerApproved:true,approvalReceipt:'issue734-comment-790',
  previousApprovalSha:prior.sha,activePlanSha:x.original.sha,nextPlanSha:JSON.parse(x.staged()).sha,
  consumerSha:hash('consumer'),approvedAt:Date.parse('2026-12-21T04:00:00+09:00'),
  expiresAt:Date.parse('2026-12-21T10:00:00+09:00')}};
}
test('rebind exact eligible plan after live consumer drift; no activation or overwrite, normal clock still selects',()=>{
 const {x,request}=rebindFixture();
 assert.throws(()=>x.activate(),/LIVE_READINESS/);
 const before=x.counts(), staged=x.staged();
 const result=x.rebind(request);assert.equal(result.outcome,'REBOUND_NOT_SELECTED');
 assert.deepEqual(x.active(),x.original);assert.equal(x.staged(),staged);
 assert.equal(x.read(result.activationRef).consumerSha,request.consumerSha);
 assert.deepEqual(x.counts(),[before[0]+1,before[1]+1]);
 assert.equal(x.rebind(request).outcome,'ALREADY_REBOUND_NOT_SELECTED');
 assert.deepEqual(x.counts(),[before[0]+1,before[1]+1]);
 assert.equal(x.activate().outcome,'SELECTED_READBACK');
});
test('rebind rejects stale, reused, inexact or drifting authority before any new pointer',()=>{
 for(const [edit,code] of [
  [q=>q.ownerApproved=false,'APPROVAL'],[q=>q.approvalReceipt='issue734-comment-789','FRESH_APPROVAL'],
  [q=>q.previousApprovalSha=hash('unknown'),'FRESH_APPROVAL'],[q=>q.consumerSha=hash('not live'),'LIVE'],
  [q=>q.nextPlanSha=hash('not staged'),'STAGE'],[q=>q.expiresAt+=1,'TIME_OR_BINDING'],
  [q=>q.approvedAt=q.expiresAt,'TIME_OR_BINDING']]){
  const {x,request}=rebindFixture();edit(request);const c=x.counts();
  assert.throws(()=>x.rebind(request),new RegExp('ROLLING_REBIND_'+code));
  assert.deepEqual(x.counts(),c);assert.deepEqual(x.active(),x.original);
 }
 const {x,request}=rebindFixture(), c=x.counts();x.liveDrift();
 assert.throws(()=>x.rebind(request),/ROLLING_REBIND_DRIFT/);
 assert.deepEqual(x.counts(),c);assert.deepEqual(x.active(),x.original);
});
test('approved rolling successor stages privately before start and preserves active plan, idempotently',()=>{
 const x=stagedRollingFixture();assert.equal(x.run().outcome,'PLAN_APPROVAL_NOT_CONFIGURED');assert.deepEqual(x.counts(),[0,0]);assert.equal(x.reads(),0);
 x.pin();const r=x.run();assert.equal(r.outcome,'STAGED_NOT_LINKED');assert.equal(r.linked,false);
 assert.equal(x.read(r.planRef).ownerReviewed,true);assert.deepEqual(x.active(),x.original);assert.deepEqual(x.counts(),[1,1]);
 assert.equal(x.run().outcome,'ALREADY_STAGED');assert.deepEqual(x.counts(),[1,1]);
});
test('rolling stage rejects unapproved or changed candidate, active binding and approval drift before pin',()=>{
 for(const edit of [a=>a.ownerApproved=false,a=>a.candidateSha=hash('changed'),a=>a.expectedActivePlanRef.sha=hash('changed'),
  a=>a.scope='PUBLICATION',a=>a.expiresAt=a.approvedAt]){
  const x=stagedRollingFixture();edit(x.approval);x.pin();assert.throws(x.run,/ROLLING_DOMESTIC_STAGE_APPROVAL/);
  assert.deepEqual(x.counts(),[0,0]);assert.equal(x.staged(),null);
 }
 const x=stagedRollingFixture();x.pin();x.drift();assert.throws(x.run,/ROLLING_DOMESTIC_STAGE_DRIFT/);
 assert.deepEqual(x.counts(),[1,0]);assert.equal(x.staged(),null);assert.deepEqual(x.active(),x.original);
});

test('rolling activation does not select future plan, requires separate approval and live consumer, then single CAS',()=>{
 const x=stagedRollingFixture();x.pin();const s=x.run();
 assert.equal(x.activate().outcome,'ACTIVATION_NOT_CONFIGURED');x.pinActivation();
 assert.equal(x.activate().outcome,'NOT_ELIGIBLE');assert.deepEqual(x.active(),x.original);
 x.clock('2026-12-19T00:00:00+09:00');
 assert.throws(()=>x.activate(false),/ROLLING_DOMESTIC_ACTIVATE_LIVE_READINESS/);
 assert.deepEqual(x.counts(),[1,1]);assert.deepEqual(x.active(),x.original);
 const r=x.activate();assert.equal(r.outcome,'SELECTED_READBACK');assert.deepEqual(x.active(),s.planRef);
 assert.deepEqual(x.counts(),[1,3]);assert.equal(x.activate().outcome,'ALREADY_SELECTED');
 assert.deepEqual(x.counts(),[1,3]);
});
test('rolling activation refuses incorrect approval or changing live source before pointer write',()=>{
 for(const edit of [a=>a.scope='STAGE_DOMESTIC_COLLECTION_ONLY',a=>a.consumerSha=hash('wrong'),a=>a.nextPlanRef.sha=hash('wrong')]){
  const x=stagedRollingFixture();x.pin();x.run();x.pinActivation(edit);x.clock('2026-12-19T00:00:00+09:00');
  assert.throws(()=>x.activate(),/ROLLING_DOMESTIC_ACTIVATE_/);assert.deepEqual(x.active(),x.original);assert.deepEqual(x.counts(),[1,1]);
 }
 const x=stagedRollingFixture();x.pin();x.run();x.pinActivation();x.clock('2026-12-19T00:00:00+09:00');x.liveDrift();
 assert.throws(()=>x.activate(),/ROLLING_DOMESTIC_ACTIVATE_DRIFT/);assert.deepEqual(x.active(),x.original);assert.deepEqual(x.counts(),[1,1]);
});

test('rolling stage rotates only consumed staging slot for contiguous next window, preserving active bytes',()=>{
 const x=stagedRollingFixture();x.pin();const first=x.run();x.pinActivation();
 x.clock('2026-12-19T00:00:00+09:00');x.activate();
 const old=x.read(first.planRef);
 x.prepareSuccessor();const next=x.run();
 assert.equal(next.outcome,'SUCCESSOR_STAGED_NOT_LINKED');assert.notEqual(next.planRef.sha,first.planRef.sha);
 assert.deepEqual(x.active(),first.planRef);assert.deepEqual(x.read(first.planRef),old);
 assert.equal(x.read(next.planRef).notBefore,old.expiresAt);assert.deepEqual(x.counts(),[2,4]);
 assert.equal(x.run().outcome,'ALREADY_STAGED');assert.deepEqual(x.counts(),[2,4]);
});
test('rolling stage refuses unconsumed slot, overlapping or gapped successor windows',()=>{
 const a=stagedRollingFixture();a.pin();const first=a.run();a.prepareSuccessor();
 assert.throws(a.run,/ROLLING_DOMESTIC_STAGE_STAGE_OCCUPIED/);
 assert.equal(JSON.parse(a.staged()).sha,first.planRef.sha);assert.deepEqual(a.counts(),[1,1]);
 for(const day of ['2026-12-21','2026-12-23']){
  const x=stagedRollingFixture();x.pin();const old=x.run();x.pinActivation();
  x.clock('2026-12-19T00:00:00+09:00');x.activate();x.prepareSuccessor(day,day);
  assert.throws(x.run,/ROLLING_DOMESTIC_STAGE_SUCCESSOR_WINDOW/);
  assert.deepEqual(x.active(),old.planRef);assert.equal(JSON.parse(x.staged()).sha,old.planRef.sha);
  assert.deepEqual(x.counts(),[1,3]);
 }
});

test('active publication preflight binds immutable evidence and survives successor staging or mutable pin removal',()=>{
 const x=stagedRollingFixture();x.pin();const first=x.run();x.pinActivation();
 x.clock('2026-12-19T00:00:00+09:00');x.activate();
 const a=x.activeRead();assert.equal(a.outcome,'ACTIVE_PLAN_VERIFIED');assert.deepEqual(a.planRef,first.planRef);
 x.prepareSuccessor();x.run();x.removeNextPins();
 assert.deepEqual(x.activeRead(),a);
 assert.throws(()=>x.activeRead(hash('different consumer')),/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
 x.revoke();assert.equal(x.activeRead().outcome,'POLICY_REVOKED');
});
test('active publication preflight denies missing activation evidence and expired policy window',()=>{
 const x=stagedRollingFixture();x.pin();x.run();x.pinActivation();
 x.clock('2026-12-19T00:00:00+09:00');x.activate();x.removeActivation();
 assert.equal(x.activeRead().outcome,'ACTIVATION_EVIDENCE_MISSING');
 x.clock('2026-12-22T00:00:00+09:00');
 assert.throws(()=>x.activeRead(),/ROLLING_DOMESTIC_ACTIVE_CALENDAR/);
});

function rollingAdmissionFixture(kind='NAV'){
 const x=stagedRollingFixture();x.pin();x.run();x.pinActivation();
 x.clock('2026-12-19T00:00:00+09:00');x.activate();x.clock('2026-12-21T19:00:00+09:00');
 const active=x.activeRead(),now=Date.parse('2026-12-21T19:00:00+09:00'),today='2026-12-21';
 const j=active.plan.jobs.find(j=>j.runDate===today&&j.kind===kind&&(kind!=='NAV'||j.code==='F00002'));
 const source={manifestSha:hash('manifest'),ledgerSha:hash('ledger'),navSha:hash('nav'),sourceGeneration:7};
 const targetDate=kind==='NAV'?j.from:j.targetDate;
 const run={kind,route:j.handler,runDate:today,targetDate,planSha:active.planRef.sha,controlSha:hash('control'),expectedSource:source};
 const proof={source,planSha:run.planSha,outcome:'VERIFIED_CHANGED',rawSha:hash('raw'),resultSha:hash('result'),
  calendarSha:j.calendarEvidenceSha,coverageSha:hash('coverage'),impactSha:hash('impact'),providerReceiptSha:hash('receipt'),
  publishedDate:targetDate,effectiveDate:targetDate,...(kind==='NAV'?{provider:'KB_VALUE_ST',classId:'KR5223AQ0185',
   navCalendarSha:j.navCalendarEvidenceSha}:{provider:'NH_REGULAR_CLOSE',market:'KRX',session:'REGULAR_FINAL',
   sessionSha:j.session.evidenceSha,nhContractSha:j.nhContractSha})};
 const inspect={activePlanSha:run.planSha,activePolicySha:active.policyRef.sha,activationSha:active.activationRef.sha,
  controlSha:run.controlSha,source,pending:false,mode:'CONFIRMED',singleWriter:true,priorOutcome:'NOT_STARTED',previousBatchReadback:true};
 return {active,run,proof,inspect,now,admit(){return clone(ctx._rollingDomesticAdmission734_(this.active,this.run,this.proof,this.inspect,this.now));}};
}
test('rolling admission uses individually reviewed NAV dates and exact close session contract',()=>{
 for(const kind of ['NAV','CLOSE']){
  const f=rollingAdmissionFixture(kind);
  assert.equal(f.admit().outcome,'ELIGIBLE_NOT_LINKED');
  if(kind==='NAV')assert.equal(f.run.targetDate,'2026-12-18');
  f.proof[kind==='NAV'?'navCalendarSha':'nhContractSha']=hash('wrong');
  assert.equal(f.admit().reason,'JOB_BINDING');
 }
});
test('rolling admission holds on policy, live state, receipt, dates, route or ambiguous jobs',()=>{
 for(const [edit,reason] of [
  [f=>{f.active.eligible=false;},'POLICY_WINDOW'],
  [f=>{f.inspect.pending=true;},'LIVE_STATE'],
  [f=>{f.inspect.previousBatchReadback=false;},'LIVE_STATE'],
  [f=>{f.inspect.activationSha=hash('wrong');},'LIVE_STATE'],
  [f=>{f.inspect.priorOutcome='STARTED';},'LIVE_STATE'],
  [f=>{f.run.runDate='2026-12-20';},'RUN_DATE'],
  [f=>{f.proof.rawSha='bad';},'SOURCE_PROOF'],
  [f=>{f.proof.classId='bad';},'NAV_SCOPE'],
  [f=>{f.run.route='runPortfolioCloseBackfill2210';},'ROUTE_SCOPE'],
  [f=>{const j=f.active.plan.jobs.find(j=>j.runDate==='2026-12-21'&&j.code==='F00002');f.active.plan.jobs.push(j);},'JOB_BINDING']
 ]){
  const f=rollingAdmissionFixture();edit(f);assert.equal(f.admit().reason,reason);
 }
});

function rollingBatchFixture({nav=false,existing=[],unchanged=[]}={}){
 const x=scheduledLinkFixture({extraFunds:nav,rollingExisting:existing}),cfg=x.cfg,prior=x.f.initial,source=x.expectedSource;
 const runDate='2026-12-21',now=Date.parse(runDate+'T19:20:00+09:00'),begin=Date.parse('2026-12-19T00:00:00+09:00');
 const {window,days}=rollingDomesticFixture(),consumerSha=hash('consumer');
 const policyRef=x.put('rolling-domestic-policy-734',{scope:'DOMESTIC_NAV_CLOSE_ONLY',ownerApproved:true,
  approvalReceipt:'issue734-comment-123',state:'ACTIVE',maxPlanDays:31,notBefore:begin,expiresAt:begin+31*86400000});
 x.set('rolling_domestic_policy_ref',policyRef);
 const c=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash),end=c.plan.expiresAt;
 const calendarRef=x.put('rolling-domestic-calendar-review-734',{ownerReviewed:true,policySha:policyRef.sha,
  reviewedAt:begin-1000,expiresAt:end,window,days,evidenceSha:c.evidenceSha,candidateSha:c.candidateSha});
 const expectedActivePlanRef=x.plan;
 const approvalRef=x.put('rolling-domestic-plan-approval-734',{ownerApproved:true,scope:'STAGE_DOMESTIC_COLLECTION_ONLY',
  approvalReceipt:'issue734-comment-456',policyRef,calendarRef,expectedActivePlanRef,candidateSha:c.candidateSha,
  approvedAt:begin-1000,expiresAt:end});
 const plan=x.put('market-source-plan',{...c.plan,ownerReviewed:true,rollingApproval:{approvalRef,policyRef,calendarRef,
  candidateSha:c.candidateSha,evidenceSha:c.evidenceSha,expectedActivePlanRef}});
 x.set('market_source_plan_ref',plan);
 const activation=x.put('rolling-domestic-activation-734',{ownerApproved:true,scope:'ACTIVATE_DOMESTIC_COLLECTION_AND_PUBLICATION',
  approvalReceipt:'issue734-comment-789',expectedActivePlanRef,nextPlanRef:plan,policyRef,calendarRef,consumerSha,
  approvedAt:begin-1000,expiresAt:end});
 x.set('rolling_domestic_activation_'+plan.sha,activation);
 const jobs=c.plan.jobs.filter(j=>j.runDate===runDate&&j.kind===(nav?'NAV':'CLOSE'));
 const objects=jobs.map(job=>{
  const isNav=job.kind==='NAV',hanwha=job.code==='F00001',provider=isNav?(hanwha?'HANWHA_2045_CRPE':'KB_VALUE_ST'):'NH_REGULAR_CLOSE';
  const target=isNav?job.from:runDate,marker=unchanged.includes(isNav?job.code:'CLOSE');
  const rawSha=hash('rolling raw '+provider),rawRows=isNav?[{date:target,nav:1200}]:
   [{date:target,code:'005930',price:130,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'}];
  const spec=isNav?{kind:'NAV',code:job.code,from:job.from,to:job.to,closed:[]}:
   {kind:'CLOSE',date:runDate,codes:['005930'],sessionSha:job.session.evidenceSha,nhContractSha:job.nhContractSha};
  const jobSha=hash(canonical(spec)),receipt=x.put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',
   confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',source,jobSha,planSha:plan.sha,job:spec,observedAt:now,
   result:{outcome:'SOURCE_ONLY',provider,rawSha,rows:rawRows,rowsSha:hash(canonical(rawRows)),
    ...(isNav?{classId:hanwha?'008942':'KR5223AQ0185',code:job.code}:{})}});
  x.set('market_source_'+jobSha,receipt);
  const rows=marker?[]:isNav?[[target,job.code,hanwha?'Hanwha Fund':'KB Fund',1200,target,1000,1200,'',provider]]:
   [[runDate,'005930','Domestic',130,'','NH_CLOSE']];
  const e={kind:isNav?'nav':'closingPrices',provider,sourceDate:target,receiptSha:receipt.sha,
   rows,rowsSha:hash(canonical(rows)),rawSha,confirmed:true,sourceEvidenceVerified:true,
   ...(marker?{rollingUnchanged:true,identical:[isNav?target:'005930']}:{})};
  const replay=x.put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,source,jobSha,
   receiptSha:receipt.sha,extracts:[e],reviewSha:hash(canonical({source,receiptSha:receipt.sha,extracts:[e]}))});
  x.set('market_replay_'+jobSha,replay);
  const extract=x.put('market-date-extract',{scope:'VERIFIED_RAW_REPLAY_EXTRACT_ONLY',publicationAuthorized:false,
   source,replayRef:replay,jobSha,sourceReceiptSha:receipt.sha,extract:e});
  return {job,receipt,extract,jobSha};
 });
 const {job,receipt,extract,jobSha}=objects[0];
 const env={...x.env,now:()=>now},later='2026-12-22';
 const authority={inspect:()=>x.f.authority.inspect(),io:{lock:fn=>fn(),readCommittedInputs:()=>prior,
  readState:()=>({rows:[[runDate],[later],[date]]})}};
 const calc=args=>({confirmed:true,rows:[[args.date,'fixture']]});
 return {x,job,receipt,activation,plan,policyRef,consumerSha,env,cfg,now,end,objects,run:(refs=objects.map(o=>o.extract),sha=consumerSha)=>clone(ctx._prepareRollingScheduledMarketBatch734_(env,cfg,authority,x.expected,refs,calc,sha)),
  extract,jobSha};
}
test('rolling batch prepares exact close evidence and all impacted dates, without linking or touching other inputs',()=>{
 const f=rollingBatchFixture(),head=f.x.f.head(),out=f.run();
 assert.equal(out.outcome,'PREPARED_NOT_LINKED');assert.equal(out.linked,false);
 assert.equal(out.activationSha,f.activation.sha);
 assert.equal(out.proofs[0].proof.sessionSha,f.job.session.evidenceSha);
 assert.equal(out.proofs[0].proof.nhContractSha,f.job.nhContractSha);
 assert.equal(out.proofs[0].proof.providerReceiptSha,f.receipt.sha);
 assert.deepEqual(out.prepared.impacts.map(a=>a.date),['2026-12-21','2026-12-22']);
 assert.deepEqual(out.prepared.data.fx,clone(f.x.f.initial.inputs.fx.data));
 assert.deepEqual(f.x.f.head(),head);assert.equal(f.x.links(),0);
});
test('rolling batch fails closed on missing replay, duplicate receipt, or wrong consumer',()=>{
 const a=rollingBatchFixture();assert.throws(()=>a.run([a.extract,a.extract]),/ROLLING_MARKET_BATCH_DUPLICATE/);
 const b=rollingBatchFixture();b.x.set('market_replay_'+b.jobSha,null);assert.throws(()=>b.run(),/MARKET_EXTRACT_READ734/);
 const c=rollingBatchFixture();assert.throws(()=>c.run([c.extract],hash('wrong')),/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
});

test('rolling NAV batch requires both approved funds and independently reviewed valuation dates',()=>{
 const f=rollingBatchFixture({nav:true}),head=f.x.f.head(),r=f.run();
 assert.equal(r.outcome,'PREPARED_NOT_LINKED');
 assert.deepEqual(r.proofs.map(p=>[p.proof.provider,p.run.targetDate,p.proof.navCalendarSha]),
  clone(f.objects.map(o=>[o.job.code==='F00001'?'HANWHA_2045_CRPE':'KB_VALUE_ST',o.job.from,o.job.navCalendarEvidenceSha])));
 assert.equal(r.prepared.data.nav.length,2);
 assert.deepEqual(r.prepared.data.closingPrices,clone(f.x.f.initial.inputs.closingPrices.data));
 assert.deepEqual(r.prepared.impacts.map(x=>x.date),['2026-12-17','2026-12-18','2026-12-21','2026-12-22']);
 assert.throws(()=>f.run([f.objects[0].extract]),/ROLLING_MARKET_BATCH_INCOMPLETE_BATCH/);
 assert.deepEqual(f.x.f.head(),head);assert.equal(f.x.links(),0);
});
test('rolling policy provenance binds actual accepted records and distinguishes historic read from live approval',()=>{
 const f=rollingBatchFixture(),b=f.run(),p=b.prepared,targets=p.impacts.map(x=>({route:'DEVICE',date:x.date}));
 const a={policyRef:f.policyRef,planRef:f.plan,planSha:f.plan.sha,activationRef:f.activation,consumerSha:f.consumerSha,
  sourceKind:'CLOSE',acceptedAt:f.now,expiresAt:f.end,controlSha:b.controlSha,expectedSource:p.expectedSource,nextSource:p.nextSource,
  dataSha:hash(canonical(p.data)),evidenceSha:hash(canonical(p.evidence)),targetsSha:hash(canonical(targets)),
  proofsSha:hash(canonical(b.proofs)),extractRefs:[f.extract]};
 const v={kind:'publication-review',ownerReviewed:false,approvalOrigin:'ROLLING_DOMESTIC_OWNER_POLICY',policyApproval:a,
  expiresAt:f.end,expectedSource:p.expectedSource,data:p.data,evidence:p.evidence,targets};
 assert.equal(ctx._rollingPolicyRecordShape734_(v),true);
 assert.equal(ctx._approvedPublicationRecord734_(v),true);
 assert.deepEqual(clone(ctx._dec18PolicyFields734_(v)),{ownerReviewed:false,approvalOrigin:v.approvalOrigin,policyApproval:a});
 assert.equal(ctx._verifyDec18PolicyRecord734_(f.env,f.cfg,v,true),true);
 assert.equal(ctx._verifyRollingPolicyRecord734_(f.env,f.cfg,v,true),true);
 assert.throws(()=>ctx._verifyRollingPolicyRecord734_(f.env,f.cfg,{...v,data:{nav:[]}},true),/PROVENANCE/);
 assert.throws(()=>ctx._verifyRollingPolicyRecord734_(f.env,f.cfg,{...v,ownerReviewed:true},true),/PROVENANCE/);
 const later={...f.env,now:()=>f.end+1,get:()=>null};
 assert.equal(ctx._verifyRollingPolicyRecord734_(later,f.cfg,v,false),true);
 assert.throws(()=>ctx._verifyRollingPolicyRecord734_(later,f.cfg,v,true),/PROVENANCE/);
});

test('rolling linker replay binds exact impacted dates and regular routes, never arbitrary target or proof',()=>{
 const f=rollingBatchFixture(),b=f.run(),p=b.prepared;
 const cfg={...f.cfg,triggers:Object.fromEntries(['a','b','c','d','e','f','runPortfolioCloseWatchdog2030','runConfirmedPortableBackup2230'].map(k=>[k,{}]))};
 const targets=clone(ctx._rollingPublicationTargets734_(cfg,b));
 assert.deepEqual(targets.filter(x=>x.route==='DEVICE').map(x=>x.date),p.impacts.map(x=>x.date));
 assert.equal(targets.length,p.impacts.length+6);
 const a={policyRef:f.policyRef,planRef:f.plan,planSha:f.plan.sha,activationRef:f.activation,consumerSha:f.consumerSha,
  sourceKind:'CLOSE',acceptedAt:f.now,expiresAt:f.end,controlSha:b.controlSha,expectedSource:p.expectedSource,nextSource:p.nextSource,
  dataSha:hash(canonical(p.data)),evidenceSha:hash(canonical(p.evidence)),targetsSha:hash(canonical(targets)),
  proofsSha:hash(canonical(b.proofs)),extractRefs:[f.extract]};
 const v={kind:'publication-review',ownerReviewed:false,approvalOrigin:'ROLLING_DOMESTIC_OWNER_POLICY',policyApproval:a,
  expiresAt:f.end,expectedSource:p.expectedSource,data:p.data,evidence:p.evidence,targets};
 assert.equal(ctx._verifyRollingPublicationReplay734_(cfg,b,v,hash),true);
 for(const edit of [x=>x.targets.pop(),x=>x.targets[0].date='2026-12-01',x=>x.policyApproval.proofsSha=hash('changed'),
  x=>x.policyApproval.activationRef.sha=hash('changed'),x=>x.policyApproval.sourceKind='NAV']){
  const bad=clone(v);edit(bad);
  assert.throws(()=>ctx._verifyRollingPublicationReplay734_(cfg,b,bad,hash),/ROLLING_PUBLICATION_REPLAY/);
 }
});

test('rolling scheduled entry requires every collected job and one unique replay extract per job',()=>{
 const handler='runPortfolioMorningKrxBackfill0845',f=rollingBatchFixture({nav:true});
 const collected={outcome:'SOURCE_COLLECTION_CHECKED',jobs:f.objects.map(o=>({outcome:'SOURCE_ONLY',jobSha:o.jobSha,receiptSha:o.receipt.sha})),
  replays:f.objects.map(o=>({outcome:'VERIFIED_RAW_REPLAY_ONLY',jobSha:o.jobSha,receiptSha:hash(o.jobSha),dateExtracts:[{ref:o.extract}]}))};
 const a=clone(ctx._rollingCollectedRefs734_(handler,collected));
 assert.deepEqual(a.refs,clone(f.objects.map(o=>o.extract)));
 assert.equal(a.receipts[0].sourceReceiptSha,f.objects[0].receipt.sha);
 for(const edit of [x=>x.jobs.pop(),x=>x.replays.pop(),x=>x.jobs[0].outcome='NO_PUBLISHED_ROWS',
  x=>x.replays[0].outcome='RAW_REPLAY_UNVERIFIED',x=>x.replays[0].dateExtracts=[],
  x=>x.replays[1].dateExtracts=x.replays[0].dateExtracts,x=>x.jobs[1].jobSha=x.jobs[0].jobSha]){
  const bad=clone(collected);edit(bad);assert.equal(ctx._rollingCollectedRefs734_(handler,bad),null);
 }
 assert.equal(ctx._rollingCollectedRefs734_('runPortfolioCloseBackfill2210',collected),null);
});

test('rolling complete no-change and mixed NAV batches retain evidence without inventing updates',()=>{
 const all=rollingBatchFixture({nav:true,existing:['F00001','F00002'],unchanged:['F00001','F00002']});
 const old=all.x.f.head();assert.equal(all.run().outcome,'UNCHANGED');assert.deepEqual(all.x.f.head(),old);
 const mixed=rollingBatchFixture({nav:true,existing:['F00001'],unchanged:['F00001']});
 const r=mixed.run();assert.equal(r.outcome,'PREPARED_NOT_LINKED');
 assert.equal(r.prepared.data.nav.length,2);
 assert.deepEqual(r.proofs.map(x=>x.proof.outcome),['VERIFIED_UNCHANGED','VERIFIED_CHANGED']);
 assert.deepEqual(r.prepared.impacts.map(x=>x.date),['2026-12-18','2026-12-21','2026-12-22']);
 assert.equal(mixed.x.links(),0);
 const bad=rollingBatchFixture({nav:true,unchanged:['F00001']});
 assert.throws(()=>bad.run(),/UNCHANGED_EVIDENCE|INDEPENDENT_NAV_NORMALIZE_UNITS/);
 const close=rollingBatchFixture({existing:['CLOSE'],unchanged:['CLOSE']});
 assert.equal(close.run().outcome,'UNCHANGED');assert.equal(close.x.links(),0);
});

test('scheduled rolling maintenance stages approved plans before expiry and selects only with live approval',()=>{
 const x=stagedRollingFixture();let checks=0;const auth=()=>{checks++;};
 assert.equal(x.maintain(auth).outcome,'ROLLING_PLAN_NOT_CONFIGURED');assert.equal(checks,0);
 x.pin();assert.equal(x.maintain(auth).outcome,'ROLLING_SUCCESSOR_STAGED');assert.equal(checks,1);
 assert.deepEqual(x.active(),x.original);assert.deepEqual(x.counts(),[1,1]);
 assert.equal(x.maintain(auth).outcome,'ROLLING_SUCCESSOR_STAGED');assert.equal(checks,1);
 x.clock('2026-12-19T00:00:00+09:00');assert.equal(x.maintain(auth).outcome,'ROLLING_ACTIVATION_NOT_CONFIGURED');
 x.pinActivation();assert.throws(()=>x.maintain(auth,false),/LIVE_READINESS/);
 assert.deepEqual(x.active(),x.original);assert.equal(x.maintain(auth).outcome,'SELECTED_READBACK');
 assert.equal(x.maintain(auth).outcome,'ROLLING_CURRENT_SELECTED');assert.deepEqual(x.counts(),[1,3]);
 x.prepareSuccessor();assert.equal(x.maintain(auth).outcome,'ROLLING_SUCCESSOR_STAGED');assert.deepEqual(x.counts(),[2,4]);
});
test('rolling readback records only actual matching publication and recovers a completed STARTED marker without replay',()=>{
 const f=rollingBatchFixture(),b=f.run(),p=b.prepared,targets=p.impacts.map(x=>({route:'DEVICE',date:x.date}));
 const a={policyRef:f.policyRef,planRef:f.plan,planSha:f.plan.sha,activationRef:f.activation,consumerSha:f.consumerSha,
  sourceKind:'CLOSE',acceptedAt:f.now,expiresAt:f.end,controlSha:b.controlSha,expectedSource:p.expectedSource,nextSource:p.nextSource,
  dataSha:hash(canonical(p.data)),evidenceSha:hash(canonical(p.evidence)),targetsSha:hash(canonical(targets)),
  proofsSha:hash(canonical(b.proofs)),extractRefs:[f.extract]};
 const fields={ownerReviewed:false,approvalOrigin:'ROLLING_DOMESTIC_OWNER_POLICY',policyApproval:a,
  expiresAt:f.end,expectedSource:p.expectedSource,data:p.data,evidence:p.evidence};
 const review=f.x.put('publication-review',{...fields,targets}),dates=p.impacts.map(x=>x.date);
 const pub=f.x.put('publication',{...fields,sourceReviewRef:review,targetDates:dates});
 const control=f.x.put('control',{publicationRef:pub});f.x.set('control_ref',control);
 const key='rolling734_2026-12-21_runDailyPortfolioClose1900';
 const j={state:'STARTED',planSha:f.plan.sha,policySha:f.policyRef.sha,source:p.expectedSource,nextSource:p.nextSource,
  reviewSha:review.sha,receipts:[{extractSha:f.extract.sha}],complete:true};
 f.x.set(key,j);let writes=0;
 const env={...f.env,set:(k,v)=>{writes++;f.x.set(k.slice(('confirmed_install_'+f.cfg.epoch+'_').length),JSON.parse(v));}};
 const impact={publicationSha:pub.sha,sourceReviewSha:review.sha,source:p.nextSource,dates};
 const go=v=>clone(ctx._rollingConfirmCurrentPublication734_(env,f.cfg,control,v));
 assert.throws(()=>go({...impact,sourceReviewSha:hash('wrong')}),/ROLLING_IMPACT_READBACK/);assert.equal(writes,0);
 assert.equal(go(impact).outcome,'ROLLING_IMPACT_VERIFIED_READBACK');assert.equal(writes,1);
 assert.equal(go(impact).outcome,'ROLLING_IMPACT_ALREADY_VERIFIED');assert.equal(writes,1);
});

test('rolling plan can explicitly hold unverified NAV without blocking independently reviewed domestic close',()=>{
 const {cfg,window,days}=rollingDomesticFixture();
 delete days[2].nav;days[2].navStatus='UNVERIFIED';
 const candidate=clone(ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash));
 assert.equal(candidate.publicationAuthorized,false);assert.equal(candidate.plan.ownerReviewed,false);
 const jobs=candidate.plan.jobs.filter(j=>j.runDate==='2026-12-21');
 assert.equal(jobs.length,2);assert.equal(jobs.find(j=>j.kind==='NAV').runDayStatus,'UNVERIFIED');
 assert.equal(jobs.find(j=>j.kind==='CLOSE').runDayStatus,'OPEN');
 assert.equal(jobs.find(j=>j.kind==='NAV').from,undefined);
 const f=fixture(),prior=f.initial,plan={...candidate.plan,ownerReviewed:true,receiptSha:hash('reviewed'),rollingApproval:{}};
 let calls=0;const forbidden=()=>{throw Error('UNEXPECTED_PROVIDER_OR_WRITE');};
 const io={hash,now:()=>Date.parse('2026-12-21T19:00:00+09:00'),readPlan:()=>plan,
  readPrior:()=>prior,collectNav:forbidden,readReceipt:()=>null,
  collectClose:()=>{calls++;return {outcome:'SOURCE_ONLY',confirmed:false};},saveReceipt:()=>hash('saved')};
 const run=(handler,ports=io)=>clone(ctx._runIndependentScheduledSource734_({handler,today:'2026-12-21'},ports));
 assert.deepEqual(run('runPortfolioMorningKrxBackfill0845',{...io,readPrior:forbidden,readReceipt:forbidden,saveReceipt:forbidden}),{outcome:'NAV_CALENDAR_UNVERIFIED',jobs:[]});
 assert.equal(calls,0);
 assert.equal(run('runDailyPortfolioClose1900').outcome,'SOURCE_COLLECTION_CHECKED');assert.equal(calls,1);
 assert.equal(f.writes(),0);
 for(const p of [{...plan,rollingApproval:null},{...plan,jobs:plan.jobs.map(j=>j.runDayStatus==='UNVERIFIED'?{...j,from:'2026-12-18'}:j)}])
  assert.throws(()=>run('runPortfolioMorningKrxBackfill0845',{...io,readPlan:()=>p,readPrior:forbidden}),/CALENDAR/);
 days[2].nav=[];assert.throws(()=>ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash),/NAV_UNVERIFIED_SCOPE/);
});

function firstCloseSetupFixture({initialPilot=false}={}){
 const {cfg}=rollingDomesticFixture(),root='confirmed_install_'+cfg.epoch+'_';let now=Date.parse('2026-12-14T12:00:00+09:00');
 const props=new Map(),files=new Map();let seq=0,writes=0,locked=false,creates=0;
 const store=(name,text)=>{const id='fixture-first-close-object-'+(++seq);files.set(id,{name,text});return {id};};
 const record=(kind,body)=>{const text=JSON.stringify({...cfg,kind,...body}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json';return {...store(name,text),sha,name};};
 const contract=hash('prior-reviewed-contract'),expiresAt=Date.parse('2026-12-18T23:59:00+09:00');
 const predecessor=record('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,expiresAt,
  jobs:[15,16,17,18].map(n=>({kind:'CLOSE',runDayStatus:'OPEN',runDate:'2026-12-'+n,targetDate:'2026-12-'+n,
   nhUnadjustedReviewed:true,nhContractSha:contract,session:{market:'KRX',verified:true}}))});
 const pilot=record('unattended-policy-734',{ownerApproved:true,approvalReceipt:'issue734-comment-7666075047',
  state:'ACTIVE',notBefore:Date.parse('2026-12-14T00:00:00+09:00'),expiresAt,followupPlanSha:predecessor.sha});
 // Mock only the known initial pilot's digest in this isolated fixture.
 // All new records and all other object bytes retain real SHA-256 checks.
 const initialText=JSON.stringify({...cfg,kind:'market-source-plan',scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,
  expiresAt:Date.parse('2026-12-14T23:59:00+09:00'),jobs:[]});
 const initialSha='254c96ae0f40ca8d221de4629191157e00e68ee981d57ab6947bd7c195ef2655';
 const initialName='portfolio-owner-'+cfg.epoch+'-market-source-plan-'+initialSha+'.json';
 const initial={...store(initialName,initialText),sha:initialSha,name:initialName};
 props.set(root+'market_source_plan_ref',JSON.stringify(initialPilot?initial:predecessor));props.set(root+'unattended_policy_ref',JSON.stringify(pilot));
 const env={projectId:()=>cfg.projectId,now:()=>now,hash:s=>s===initialText?initialSha:hash(s),get:k=>props.get(k)??null,
  withUserLock:fn=>{assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}},
  set(k,v){assert.equal(locked,true);assert.notEqual(k,root+'market_source_plan_ref');props.set(k,v);writes++;},
  readAppData:r=>files.get(r.id),
  find:name=>[...files].filter(([,f])=>f.name===name).map(([id])=>({id})),
  create(name,text){assert.equal(locked,true);creates++;return store(name,text);}};
 const review={ownerReviewed:true,approvalReceipt:'issue734-comment-7684260356',reviewedAt:now,
  window:{from:'2026-12-19',to:'2026-12-21'},
  krx:{ownerReviewed:true,url:'https://open.krx.co.kr/fixture',text:'synthetic reviewed calendar',sha:hash('synthetic reviewed calendar'),observedAt:now,
   days:[{date:'2026-12-19',status:'CLOSED'},{date:'2026-12-20',status:'CLOSED'},{date:'2026-12-21',status:'OPEN'}]},
  nh:{ownerReviewed:true,url:'https://www.nhplug.com/fixture',text:'synthetic reviewed contract',sha:hash('synthetic reviewed contract'),
   observedAt:now,market:'KRX',session:'REGULAR_FINAL',contractSha:contract,unadjustedReviewed:true}};
 const consumerSha=hash('installed-consumer'),live={ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true,pending:false,
  consumerSha,controlSha:hash('control')};
 const run=()=>clone(ctx._ownerPrepareFirstRollingClose734_(env,cfg,review,()=>live,consumerSha));
 const selectPredecessor=()=>props.set(root+'market_source_plan_ref',JSON.stringify({sha:predecessor.sha,name:predecessor.name,id:predecessor.id}));
 const maintain=()=>clone(ctx._maintainRollingDomesticPlan734_(env,cfg,()=>{},()=>{throw Error('UNEXPECTED_ACTIVATION');}));
 const selectFirst=r=>{
  now=Date.parse('2026-12-21T20:00:00+09:00');
  props.set(root+'market_source_plan_ref',JSON.stringify(r.planRef));
  props.set(root+'rolling_domestic_activation_'+r.planRef.sha,JSON.stringify(r.activationRef));
 };
 const successorReview=r=>({...clone(review),reviewedAt:now,expectedActivePlanRef:r.planRef,
  window:{from:'2026-12-22',to:'2026-12-31'},krx:{...clone(review.krx),days:Array.from({length:10},(_,i)=>({
   date:'2026-12-'+(i+22),status:[25,26,27,31].includes(i+22)?'CLOSED':'OPEN'}))}});
 return {review,live,run,props,files,root,predecessor,initial,selectPredecessor,maintain,selectFirst,successorReview,
  clock:t=>{now=Date.parse(t);},
  successor:r=>clone(ctx._ownerPrepareRollingCloseSuccessor734_(env,cfg,r,()=>live,live.consumerSha)),counts:()=>[creates,writes],
  activeRead:(sha=live.consumerSha)=>clone(ctx._readActiveRollingDomesticPlan734_(env,cfg,sha)),
  expireSelected(r,at='2026-12-21T11:50:00+09:00'){
   const body=JSON.parse(files.get(r.activationRef.id).text);
   const ref=record('rolling-domestic-activation-734',{...body,expiresAt:Date.parse(at)});
   props.set(root+'rolling_domestic_activation_'+r.planRef.sha,JSON.stringify(ref));
   props.set(root+'rolling_domestic_activation_ref',JSON.stringify(ref));return ref;
  },
  renew:r=>clone(ctx._ownerRenewSelectedDomesticClose734_(env,cfg,r,()=>live,live.consumerSha))};
}
test('initial close setup prepares exact immutable approval bundle, stages without selecting, and is idempotent',()=>{
 const f=firstCloseSetupFixture(),r=f.run();
 assert.equal(r.outcome,'FIRST_CLOSE_STAGED_NOT_SELECTED');assert.equal(r.activeChanged,false);assert.equal(r.navStatus,'UNVERIFIED');
 assert.equal(r.publicationAuthorized,false);assert.deepEqual(f.counts(),[5,5]);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'market_source_plan_ref')),f.predecessor);
 const p=JSON.parse(f.files.get(r.planRef.id).text);
 assert.equal(p.jobs.filter(j=>j.kind==='CLOSE'&&j.runDayStatus==='OPEN').length,1);
 assert.equal(p.jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='OPEN').length,0);
 f.selectPredecessor(); // equivalent pointer with a different key order
 const retry=f.run();assert.equal(retry.outcome,'FIRST_CLOSE_STAGED_NOT_SELECTED');assert.deepEqual(retry.planRef,r.planRef);
 assert.deepEqual(f.counts(),[5,5]);
 const activation=JSON.parse(f.files.get(r.activationRef.id).text);
 assert.deepEqual(activation.nextPlanRef,r.planRef);
});
test('initial close preparation survives the existing pilot transition without creating another plan',()=>{
 const f=firstCloseSetupFixture({initialPilot:true}),r=f.run();
 assert.equal(r.outcome,'FIRST_CLOSE_PREPARED_AWAITING_PILOT_TRANSITION');assert.deepEqual(f.counts(),[5,4]);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'market_source_plan_ref')),f.initial);
 assert.equal(f.maintain().outcome,'ROLLING_AWAITING_PILOT_TRANSITION');
 f.selectPredecessor();
 const m=f.maintain();assert.equal(m.outcome,'ROLLING_SUCCESSOR_STAGED');assert.deepEqual(m.staged.planRef,r.planRef);
 assert.deepEqual(f.counts(),[5,5]);
 const retry=f.run();assert.deepEqual(retry.planRef,r.planRef);assert.deepEqual(f.counts(),[5,5]);
 assert.deepEqual(JSON.parse(f.files.get(r.activationRef.id).text).nextPlanRef,r.planRef);
});
test('initial close setup blocks bad evidence, scope, approval and live fence before registering anything',()=>{
 for(const edit of [f=>f.review.krx.text+='!',f=>f.review.nh.contractSha=hash('wrong'),f=>f.review.approvalReceipt='issue734-comment-1',
  f=>f.review.krx.days[2].status='CLOSED',f=>f.review.window.to='2027-01-18',f=>f.live.pending=true]){
  const f=firstCloseSetupFixture();edit(f);assert.throws(f.run,/ROLLING_FIRST_CLOSE_/);assert.deepEqual(f.counts(),[0,0]);
 }
});

test('close successor stages a contiguous reviewed window only after first selection, without changing active approval or policy',()=>{
 const f=firstCloseSetupFixture(),first=f.run();
 assert.equal(f.successor(f.successorReview(first)).outcome,'CURRENT_PLAN_NOT_ELIGIBLE');
 assert.deepEqual(f.counts(),[5,5]);
 f.selectFirst(first);const review=f.successorReview(first),policy=f.props.get(f.root+'rolling_domestic_policy_ref');
 const r=f.successor(review);
 assert.equal(r.outcome,'CLOSE_SUCCESSOR_STAGED_NOT_SELECTED');assert.equal(r.publicationAuthorized,false);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'market_source_plan_ref')),first.planRef);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'rolling_domestic_activation_'+first.planRef.sha)),first.activationRef);
 assert.equal(f.props.get(f.root+'rolling_domestic_policy_ref'),policy);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'rolling_domestic_staged_plan_ref')),r.planRef);
 const p=JSON.parse(f.files.get(r.planRef.id).text);
 assert.equal(p.jobs.filter(j=>j.kind==='CLOSE'&&j.runDayStatus==='OPEN').length,6);
 assert.equal(p.jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='UNVERIFIED').length,6);
 assert.equal(p.expiresAt,Date.parse('2027-01-01T00:00:00+09:00'));
 assert.deepEqual(f.counts(),[9,9]);
 assert.equal(f.successor(review).outcome,'STAGING_SLOT_NOT_CONSUMED');assert.deepEqual(f.counts(),[9,9]);
});
test('close successor rejects changed contract, evidence, policy scope and noncontiguous windows before writing',()=>{
 for(const edit of [r=>r.nh.contractSha=hash('wrong'),r=>r.krx.text+='!',r=>r.approvalReceipt='issue734-comment-1',
   r=>{r.window.from='2026-12-23';r.krx.days.shift();},r=>r.expectedActivePlanRef.sha=hash('wrong')]){
  const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);const r=f.successorReview(first);edit(r);
  assert.throws(()=>f.successor(r),/ROLLING_CLOSE_SUCCESSOR_|ROLLING_DOMESTIC_PLAN_/);assert.deepEqual(f.counts(),[5,5]);
 }
});
function dec18TransitionFixture(){
 const codes=['F00001','F00002'],oldSha='254c96ae0f40ca8d221de4629191157e00e68ee981d57ab6947bd7c195ef2655';
 const cfg={epoch:'test-collect-plan',projectId:'project',cloudAppId:'cloud',packageSha:hash('pkg')};
 const props=new Map(),files=new Map(),writes=[],prefix='confirmed_install_'+cfg.epoch+'_';
 const start=Date.parse('2026-12-14T00:00:00+09:00'),end=Date.parse('2026-12-18T23:59:00+09:00');
 let now=Date.parse('2026-12-15T08:40:00+09:00'),source={sourceGeneration:6,manifestSha:hash('gen6')},refusePointer=false;
 const sourceReviewSha=hash('recovered original proof'),publicationSha=hash('publication');
 const name=(k,sha)=>'portfolio-owner-'+cfg.epoch+'-'+k+'-'+sha+'.json';
 function put(kind,data,over){
  const text=JSON.stringify({...cfg,...data,kind}),sha=over||hash(text),r={sha,id:'fixture-'+sha.slice(0,16),name:name(kind,sha)};
  files.set(r.id,{text,name:r.name});return r;
 }
 const original=put('market-source-plan',{fixture:'original preapproved commitment'},oldSha),oldfile=files.get(original.id);
 const jobs=[];
 for(let d=15;d<=18;d++){
  const date='2026-12-'+d,prev='2026-12-'+(d-1);
  const shared={runDate:date,runDayStatus:'OPEN',calendarEvidenceSha:hash(date)};
  for(const code of codes)jobs.push({...shared,code,kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',from:prev,to:prev,closed:[]});
  jobs.push({...shared,kind:'CLOSE',handler:'runDailyPortfolioClose1900',targetDate:date,nhUnadjustedReviewed:true,nhContractSha:hash('NH'),
   session:{market:'KRX',date,verified:true,status:'OPEN',evidenceSha:hash('session')}});
 }
 const follow=put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:end,jobs});
 const policy=put('unattended-policy-734',{ownerApproved:true,approvalReceipt:'issue734-comment-7666075047',state:'ACTIVE',notBefore:start,expiresAt:end,followupPlanSha:follow.sha});
 const pointer=prefix+'market_source_plan_ref',marker=prefix+'pilot734_plan_transition';
 props.set(pointer,JSON.stringify(original));props.set(prefix+'unattended_policy_ref',JSON.stringify(policy));props.set('confirmed_install_config_v1',JSON.stringify(cfg));
 const env={projectId:()=>cfg.projectId,now:()=>now,hash:s=>s===oldfile.text?oldSha:hash(s),withUserLock:f=>f(),get:k=>props.get(k)??null,
  set(k,v){writes.push(k);if(refusePointer&&k===pointer)throw Error('FIXTURE_POINTER_WRITE');props.set(k,v);},
  readAppData:r=>files.get(r.id),find:n=>n===follow.name?[follow]:[]};
 const sandbox=vm.createContext({Date:class extends Date{static now(){return now;}},_ownerControlRecordGasEnv1680_:()=>env,
  _confirmedInputCanonical_:JSON.stringify,_makeConfirmedInputAuthority_:()=>({}),_confirmedInputGasPort_:()=>({}),_openConfirmedPortfolioGasRuntime_:()=>({}),
  _makeConfirmedInstalledOwnerPorts_:()=>({ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})}})});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),sandbox);
 sandbox._dec18VerifyCurrentImpact734_=()=>({source,sourceReviewSha,publicationSha,dates:['2026-12-14']});
 const choose=(check=()=>true)=>sandbox._ownerSelectDec18CollectionPlan734_(env,cfg,check);
 const advance=()=>sandbox._ownerAdvanceDec18PlanGas734_();
 const receipts=()=>{
  const base={policySha:policy.sha,source,sourceReviewSha,publicationSha,impactDates:['2026-12-14'],complete:true};
  props.set(sandbox._dec18JournalKey734_(cfg,'2026-12-14','runPortfolioMorningKrxBackfill0845'),JSON.stringify({...base,state:'VERIFIED_READBACK'}));
  props.set(sandbox._dec18JournalKey734_(cfg,'2026-12-14','runDailyPortfolioClose1900'),JSON.stringify({...base,state:'PERSISTED'}));
 };
 return {props,files,pointer,marker,follow,original,choose,advance,receipts,writes,
  setNow:v=>{now=Date.parse(v);},drift:()=>{source={...source,sourceGeneration:7};},blockWrite:v=>{refusePointer=v;}};
}
test('Dec18 continuity selects only exact approved collection plan with no financial marker after midnight',()=>{
 const h=dec18TransitionFixture();
 h.setNow('2026-12-14T23:59:59+09:00');assert.equal(h.choose().outcome,'COLLECTION_TRANSITION_NOT_DUE');assert.equal(h.writes.length,0);
 h.setNow('2026-12-15T08:40:00+09:00');
 assert.equal(h.choose(()=>false).outcome,'COLLECTION_TRANSITION_FENCE_HELD');assert.equal(h.writes.length,0);
 assert.equal(h.choose().outcome,'COLLECTION_PLAN_SELECTED_NO_PUBLICATION');
 assert.deepEqual(JSON.parse(h.props.get(h.pointer)),h.follow);assert.equal(h.props.has(h.marker),false);
 assert.equal(h.choose().outcome,'COLLECTION_PLAN_ALREADY_SELECTED');assert.deepEqual(h.writes,[h.pointer]);
 assert.equal(h.advance().outcome,'TRANSITION_BATCHES_PENDING');assert.equal(h.props.has(h.marker),false);
 h.receipts();assert.equal(h.advance().outcome,'TRANSITION_VERIFIED');assert.equal(JSON.parse(h.props.get(h.marker)).state,'VERIFIED');
 assert.deepEqual(h.writes,[h.pointer,h.marker]);
 h.setNow('2026-12-19T00:00:00+09:00');assert.equal(h.advance().outcome,'TRANSITION_NOT_DUE');
});
test('Dec18 continuity reconciles marker-first failure only after both journals and live impact agree',()=>{
 const f=dec18TransitionFixture();f.receipts();f.blockWrite(true);
 assert.throws(f.advance,/FIXTURE_POINTER_WRITE/);assert.deepEqual(JSON.parse(f.props.get(f.pointer)),f.original);
 assert.equal(JSON.parse(f.props.get(f.marker)).state,'VERIFIED');
 assert.equal(f.choose().outcome,'COLLECTION_TRANSITION_MARKER_HELD');
 f.blockWrite(false);assert.equal(f.advance().outcome,'TRANSITION_POINTER_RECOVERED');
 assert.equal(f.advance().outcome,'TRANSITION_ALREADY_VERIFIED');
 const stale=dec18TransitionFixture();stale.receipts();stale.drift();
 assert.equal(stale.advance().outcome,'TRANSITION_IMPACT_UNVERIFIED');assert.equal(stale.writes.length,0);
 const bad=dec18TransitionFixture();bad.files.get(bad.follow.id).text+=' ';
 assert.throws(()=>bad.choose(),/DEC18_TRANSITION_PLAN_UNVERIFIED/);assert.equal(bad.writes.length,0);
});

test('superseded receipt with retained RAW stays reachable before pointer replacement',()=>{
 const f=ownerScheduledReceiptStoreFixture({retainedOld:true});
 const result=f.run();assert.notEqual(result.receiptSha,f.oldSha);
 assert.equal(f.pointer(),result.receiptSha);assert.deepEqual(f.counts(),[1,2]);
 assert.equal(f.history().jobSha,f.jobSha);assert.equal(f.history().ref.sha,f.oldSha);
 assert.equal(f.oldPreserved(),true);
 const unchanged=ownerScheduledReceiptStoreFixture({retainedOld:true,samePlan:true});
 assert.equal(unchanged.run().receiptSha,unchanged.oldSha);
 assert.equal(unchanged.history(),null);assert.deepEqual(unchanged.counts(),[0,0]);
 const failed=ownerScheduledReceiptStoreFixture({retainedOld:true,failPin:true});
 assert.throws(()=>failed.run(),/INDEPENDENT_SOURCE_HISTORY_PIN/);
 assert.equal(failed.pointer(),failed.oldSha);assert.equal(failed.oldPreserved(),true);
 const empty=ownerScheduledReceiptStoreFixture();
 empty.run();assert.equal(empty.history(),null);assert.deepEqual(empty.counts(),[1,1]);
});

test('a post-collection source drift or read failure retains evidence without publishing or recollecting',()=>{
 const f=fixture(),prior=f.initial,changed={...prior,generation:prior.generation+1},
  handler='runPortfolioMorningKrxBackfill0845',today='2026-12-14',now=Date.parse(today+'T00:00:00Z');
 const job={kind:'NAV',handler,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),
  code:'F00002',from:'2026-12-11',to:'2026-12-11',closed:[]};
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('plan'),expiresAt:now+3600000,jobs:[job]};
 for(const mode of ['drift','busy','empty']){
  let collected=0,published=0,retained=[];
  const raw={ref:'fixture-exact-raw',rawSha:hash('raw')};
  const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>{
   if(!collected)return prior;
   if(mode==='busy')throw Error('INPUT_AUTHORITY_BUSY');
   return changed;
  },readReceipt:()=>null,collectClose(){throw Error('unexpected close');},
   collectNav(){collected++;return {outcome:'SOURCE_ONLY',confirmed:false,retained:mode==='empty'?[]:[raw]};},
   saveReceipt(){published++;throw Error('unexpected publish');},
   retainUnlinkedReceipt(k,v){retained.push(clone({k,v}));}};
  assert.throws(()=>ctx._runIndependentScheduledSource734_({handler,today},io),mode==='busy'?/INPUT_AUTHORITY_BUSY/:/SOURCE_DRIFT/);
  assert.equal(collected,1);assert.equal(published,0);assert.equal(retained.length,mode==='empty'?0:1);
  if(retained.length){assert.deepEqual(retained[0].v.source,manifest(prior).source);assert.equal(retained[0].v.jobSha,retained[0].k);
   assert.deepEqual(retained[0].v.result.retained,[raw]);assert.equal(retained[0].v.confirmed,false);}
 }
});
test('retained new RAW remains history-only when the reviewed plan drifts before or after receipt creation',()=>{
 for(const options of [{driftBefore:true},{expiredBefore:true},{driftAfterCreate:true},{expiredAfterCreate:true},{retainOnly:true}]){
  const f=ownerScheduledReceiptStoreFixture({...options,retainedNew:true});
  if(options.retainOnly)assert.equal(f.run().outcome,'FIXTURE');
  else assert.throws(()=>f.run(),/INDEPENDENT_SOURCE_PLAN_DRIFT/);
  assert.equal(f.pointer(),f.oldSha);assert.equal(f.oldPreserved(),true);
  assert.deepEqual(f.counts(),[1,1]);assert.equal(f.histories().length,1);
  assert.notEqual(f.histories()[0].ref.sha,f.oldSha);assert.equal(f.histories()[0].jobSha,f.jobSha);
 }
});


function jointMarketFixture734(){
 const f=fixture(),prior=f.initial,target='2026-12-11',source=manifest(prior).source,controlSha=hash('joint-control'),refs=Object.keys(prior.inputs).map(kind=>({kind,ref:{sha:hash(kind)}}));
 let inFlight=false,runs=0,attempt='NOT_STARTED',later=false;
 const request={date:target,expectedSource:source,controlSha,refs};
 const verifyRetainedInput=({kind,ref,date,coverageThrough,priorInput})=>{
  const {data,...evidence}=priorInput;if(kind==='closingPrices'){data.push([date,'005930','Domestic',125,'','NH_CLOSE']);evidence.marketDates.KRX=date;}
  return {kind,date,source,controlSha,receiptSha:ref.sha,proofSha:hash(kind+'-checked'),data,
   status:kind==='closingPrices'?'CHANGED_VERIFIED':'UNCHANGED_VERIFIED',
   evidence:{...evidence,asOf:coverageThrough,contentSha:hash(canonical(data))}};
 };
 const io={hash,verifyRetainedInput,inspect:()=>({source,controlSha,pending:inFlight,singleWriter:true,priorAttempt:attempt,snapshotDates:later?['2026-12-12']:[date]}),
  calculate(p){runs++;return ctx._makeConfirmedFinancialCalculator_()(p);}};
 return {request,io,prior,f,runs:()=>runs,flight:v=>{inFlight=v;},attempt:v=>{attempt=v;},later:v=>{later=v;},
  run:(r=request,o=io)=>clone(ctx._prepareConfirmedJointMarketDay734_(prior,r,o))};
}
test('joint market day binds six independently verified inputs and evaluates once without a write',()=>{
 const x=jointMarketFixture734(),before=x.f.head(),r=x.run();
 assert.equal(r.outcome,'JOINT_PREPARED_NOT_LINKED');assert.equal(r.publicationAuthorized,false);
 assert.equal(r.proofs.length,6);assert.equal(r.nextSource.sourceGeneration,2);
 assert.match(r.impactSha,/^[a-f0-9]{64}$/);assert.equal(x.runs(),1);
 assert.deepEqual(x.f.head(),before);assert.equal(x.f.writes(),0);
});
test('joint market day keeps known evidence when delayed NAV is missing; later evidence completes the set',()=>{
 const x=jointMarketFixture734();
 const partial=x.run(x.request,{...x.io,verifyRetainedInput:p=>p.kind==='nav'?{status:'UNPUBLISHED'}:x.io.verifyRetainedInput(p)});
 assert.deepEqual(partial.missing,[{kind:'nav',reason:'UNPUBLISHED'}]);assert.equal(partial.verified.length,5);assert.equal(x.runs(),0);
 const missing=x.run({...x.request,refs:x.request.refs.filter(r=>r.kind!=='nav')});
 assert.deepEqual(missing.missing,[{kind:'nav',reason:'MISSING_EXACT_COVERAGE'}]);assert.equal(x.runs(),0);
 assert.equal(x.run().outcome,'JOINT_PREPARED_NOT_LINKED');assert.equal(x.runs(),1);
});
test('joint market day rejects unapproved carry, inherited date inflation, and mismatching bytes',()=>{
 const x=jointMarketFixture734();
 const run=change=>x.run(x.request,{...x.io,verifyRetainedInput:p=>p.kind==='fx'?change(x.io.verifyRetainedInput(p)):x.io.verifyRetainedInput(p)});
 assert.throws(()=>run(p=>({...p,status:'CARRY_VERIFIED',valueDate:'2026-12-09'})),/EVIDENCE_fx/);
 assert.throws(()=>run(p=>({...p,evidence:{...p.evidence,marketDates:{...p.evidence.marketDates,FX:x.request.date}}})),/EVIDENCE_fx/);
 assert.throws(()=>run(p=>({...p,data:[]})),/EVIDENCE_fx/);
 const held=run(()=>({status:'CLOSED_UNVERIFIED'}));assert.equal(held.outcome,'WAITING_FOR_INPUT_EVIDENCE');assert.equal(x.runs(),0);
});
test('joint market day covers every later snapshot, blocks duplicates, changed fence, and uncertain prior publication',()=>{
 const x=jointMarketFixture734();
 assert.throws(()=>x.run({...x.request,refs:x.request.refs.concat(x.request.refs[0])}),/REQUEST|DUPLICATE/);
 x.later(true);assert.deepEqual(x.run().impacts.map(p=>p.date),['2026-12-11','2026-12-12']);x.later(false);
 x.attempt('STARTED');assert.throws(()=>x.run(),/STATE/);x.attempt('NOT_STARTED');
 assert.throws(()=>x.run(x.request,{...x.io,calculate(p){x.flight(true);return x.io.calculate(p);}}),/DRIFT/);
 assert.equal(x.f.writes(),0);
});
test('pilot KMB retains approved raw when domestic financial transition is pending and never calls the publisher until verified',()=>{
 const kmb=readFileSync(new URL('./confirmed-owner-fx-publication734.gs.txt',import.meta.url),'utf8');
 const d='2026-12-15',now=Date.parse(d+'T22:10:00+09:00');class Clock extends Date{static now(){return now;}}
 const cfg={epoch:'pilot',projectId:'project'},policy={policySha:hash('policy'),followupPlanSha:hash('plan'),expiresAt:now+1000};
 const props=new Map(),key=n=>'confirmed_install_pilot_'+n,ref={sha:hash('retained')};let collects=0,pins=0,publishes=0,triggerCalls=0,dateProof=true,priorImpactPending=false;
 props.set(key('market_source_plan_ref'),JSON.stringify({sha:policy.followupPlanSha}));
 props.set(key('control_ref'),JSON.stringify({sha:hash('control')}));
 const env={projectId:()=>cfg.projectId,now:()=>now,get:k=>props.get(k)??null};
 const sandbox=vm.createContext({Date:Clock,Utilities:{base64Encode:()=>''},
  _confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _ownerControlRecordGasEnv1680_:()=>env,_readDec18UnattendedPolicy734_:()=>policy,
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false,source:{head:1}})}),_confirmedInputGasPort_:()=>({}),_confirmExistingSnapshotTrigger_:()=>{triggerCalls++;},
  _dec18VerifyCurrentImpact734_:()=>{throw Error('EVALUATION_REQUIRED_TOO_EARLY');},_openConfirmedPortfolioGasRuntime_:()=>({}),
  _dec18JournalKey734_:()=>key('journal'),_ownerCollectKmbDatedMar734_:()=>{},_confirmedPinStandaloneEvidence734_:()=>{pins++;},
  _ownerPublishDec18MarketGas734_:()=>{publishes++;if(priorImpactPending)throw Error('DEC18_PREVIOUS_IMPACT_PENDING');return {outcome:'HOLD_BY_EXISTING_FINANCIAL_GATE'};}});
 vm.runInContext(kmb,sandbox);
 sandbox._readDec18KmbDateProof734_=()=>dateProof?{body:{calendarStatus:'OPEN',closed:[],expiresAt:now+1000},ref:{sha:hash('exact date proof')}}:null;
 sandbox._ownerCollectReviewedKmbFx734_=(_e,_o,_a,_x,req,_c,_b,_h,pin)=>{
  collects++;assert.equal(req.target,d);pin(ref);return {outcome:'APPEND_CANDIDATE_ONLY',rawRef:ref};
 };
 const run=()=>sandbox._ownerRunScheduledKmbFxGas734_('runPortfolioCloseBackfill2210',{});
 dateProof=false;assert.equal(run().outcome,'FX_DATE_PROOF_REQUIRED');assert.equal(collects,0);dateProof=true;
 const held=run();assert.equal(held.outcome,'KMB_PILOT_RAW_RETAINED_PUBLICATION_HELD');assert.equal(held.rawRef.sha,ref.sha);
 assert.equal(collects,1);assert.equal(pins,1);assert.equal(publishes,0);
 props.set(key('pilot734_plan_transition'),JSON.stringify({state:'VERIFIED',policySha:policy.policySha,planSha:policy.followupPlanSha}));
 assert.equal(run().pilotPublication.outcome,'HOLD_BY_EXISTING_FINANCIAL_GATE');assert.equal(publishes,1);assert.equal(triggerCalls,2);
 priorImpactPending=true;assert.equal(run().pilotPublication.outcome,'FX_RAW_RETAINED_WAITING_FOR_PREVIOUS_IMPACT');
 props.set(key('journal'),JSON.stringify({state:'STARTED'}));
 assert.equal(run().outcome,'FX_ALREADY_ATTEMPTED');assert.equal(collects,3);
});

test('joint market cannot change an FX origin without an exact independently verified approval',()=>{
 const x=jointMarketFixture734();
 const verify=p=>{
  const original=x.io.verifyRetainedInput(p);if(p.kind!=='fx')return original;
  const data=original.data.concat([[p.date,'USD',1410,'KMB','MAR_2026']]);
  return {...original,data,status:'CHANGED_VERIFIED',evidence:{...original.evidence,origin:'KMB_MAR_2026',
   contentSha:hash(canonical(data)),marketDates:{...original.evidence.marketDates,FX:p.date}}};
 };
 assert.throws(()=>x.run(x.request,{...x.io,verifyRetainedInput:verify}),/FX_ORIGIN/);
 const ok=x.run(x.request,{...x.io,verifyRetainedInput:verify,verifyFxOriginChange:p=>p.from==='synthetic-provider'&&p.to==='KMB_MAR_2026'});
 assert.equal(ok.outcome,'JOINT_PREPARED_NOT_LINKED');assert.equal(x.f.writes(),0);
});
test('owner joint review reads exact immutable envelopes and rejects missing data/input review or incomplete impact routes',()=>{
 const x=jointMarketFixture734(),base=x.run(),d=x.request.date,scope='EXACT_JOINT_MARKET_DAY734';
 const triggers=Object.fromEntries(['route1','route2','route3','route4','route5','route6','runPortfolioCloseWatchdog2030','runConfirmedPortableBackup2230'].map(k=>[k,{}]));
 const cfg={epoch:'joint',projectId:'project',cloudAppId:'app',packageSha:hash('pkg'),triggers},control={sha:x.request.controlSha};
 const expected=x.request.expectedSource,objects=new Map(),asOf=d;
 const refs=Object.keys(x.prior.inputs).map(kind=>{
  const p=x.io.verifyRetainedInput({kind,ref:{sha:hash(kind)},date:d,coverageThrough:asOf,priorInput:clone(x.prior.inputs[kind])});
  const data={...cfg,kind:'joint-input-evidence-734',ownerReviewed:true,component:kind,targetDate:d,coverageThrough:asOf,
   controlSha:control.sha,expectedSource:expected,expiresAt:5000,independentEvidenceSha:p.proofSha,
   status:p.status,evidence:p.evidence,data:p.data};
  const text=JSON.stringify(data),sha=hash(text),id='synthetic_joint_'+kind,name='portfolio-owner-joint-joint-input-evidence-734-'+sha+'.json';
  objects.set(id,{name,text});return {kind,ref:{id,name,sha}};
 });
 const env={projectId:()=>cfg.projectId,now:()=>2000,hash,get:k=>k.endsWith('_control_ref')?JSON.stringify(control):null,readAppData:r=>objects.get(r.id)};
 const a={inspect:()=>({source:expected,pending:false,head:{seq:1}}),io:{lock:fn=>fn(),readCommittedInputs:()=>x.prior,readState:()=>({rows:[[date]]})}};
 const adapted=x.run({...x.request,refs}),data={},evidence={};
 for(const [key,v] of Object.entries(base.bundle.inputs)){const {data:rows,...meta}=v;data[key]=rows;evidence[key]=meta;}
 const review={ownerReviewed:true,expectedSource:expected,data,evidence,
  operatingReadinessRef:{sha:hash('readiness')},
  targets:['DEVICE','route1','route2','route3','route4','route5','route6'].map(route=>({route,date:d,source:adapted.nextSource,reviewSha:adapted.reviewSha})),
  jointMarketReview734:{scope,date:d,refs,impactSha:adapted.impactSha,reviewSha:adapted.reviewSha,controlSha:control.sha}};
 const go=r=>ctx._verifyOwnerJointMarketReview734_(env,cfg,a,control,r,x.io.calculate);
 assert.equal(go(review).outcome,'JOINT_PREPARED_NOT_LINKED');
 assert.throws(()=>go({...review,targets:[]}),/TARGETS/);
 assert.throws(()=>go({...review,targets:review.targets.slice(0,-1)}),/TARGETS/);
 assert.throws(()=>go({...review,operatingReadinessRef:null}),/TARGETS/);
 assert.throws(()=>go({...review,policyApproval:{}}),/SCOPE/);
 const ref=refs[0].ref;objects.get(ref.id).text+=' ';assert.throws(()=>go(review),/DIGEST/);
});


function exactHanwhaHistoricalFixture734(late=false){
 const initial=fixture(false,true).initial,bundle=clone(initial),nav=bundle.inputs.nav,units=bundle.inputs.fundUnits;
 const dates=late?['2026-12-22','2026-12-23','2026-12-24']:['2026-12-09','2026-12-10','2026-12-11'],target=late?'2026-12-28':'2026-12-14',today=late?'2026-12-29':'2026-12-15',code='F00001';
 nav.data=dates.map((d,i)=>[d,code,'Hanwha Fund',1000+i,d,1000,1000+i,'','HANWHA_2045_CRPE']);
 nav.asOf=dates.at(-1);nav.contentSha=hash(canonical(nav.data));
 units.data=[[code,'Hanwha Fund','HANWHA_2045_CRPE',dates[0],1000,'2026-12-09 00:00:00']];
 units.contentSha=hash(canonical(units.data));
 const secondary=dates.concat(target).map((d,i)=>({fundCd:'K55213C50702',gijunYmd:d.replace(/-/g,''),gijunGa:1000+i}));
 const spec={kind:'NAV',code,from:target,to:target},job={...spec,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),closed:[]};
 const req={today,code,from:target,to:target,closed:[]};
 let primaryStatus=200,secondaryStatus=200;
 const calls=[],raw=new Map();
 const io={hash,hashBytes:hash,storePrivateRaw(_meta,bytes){const id='fixture-'+raw.size;raw.set(id,bytes);return id;},
  readPrivateRaw:id=>raw.get(id),decodeRaw:v=>v,get(url){
   calls.push(url);const isPrimary=url.startsWith('https://www.hanwhafund.co.kr/');
   if(isPrimary&&primaryStatus!==200)return {status:primaryStatus};
   if(!isPrimary&&secondaryStatus!==200)return {status:secondaryStatus};
   const text=JSON.stringify(isPrimary?{list:[{wkdate:today,price:'1111.10'}]}:secondary);
   return {status:200,bytes:text,text};
  }};
 const collect=()=>clone(ctx._ownerCollectIndependentNavRaw734_(req,bundle,io));
 const receipt=result=>({scope:'SOURCE_COLLECTION_ONLY',outcome:result.outcome,
  confirmed:false,sourceEvidenceVerified:false,receiptSha:hash('immutable-hanwha-nav-receipt'),
  planSha:hash('archived-approved-plan'),source:manifest(bundle).source,job:spec,jobSha:hash(canonical(spec)),
  observedAt:Date.parse(today+'T10:00:00+09:00'),result});
 const replay=r=>clone(ctx._replayScheduledMarketResult734_(bundle,r,job,io,true));
 return {bundle,job,io,target,secondary,calls,raw,collect,receipt,replay,setPrimary:n=>{primaryStatus=n;},setSecondary:n=>{secondaryStatus=n;}};
}
test('Hanwha exact date uses bounded three-day checked anchors and replays both actual byte objects without provider calls',()=>{
 const f=exactHanwhaHistoricalFixture734(),r=f.collect();
 assert.equal(r.source,'FUNETF_CRPE_SECONDARY');assert.equal(r.primaryOutcome,'NO_PUBLISHED_ROWS');
 assert.deepEqual(r.rows,[{date:f.target,nav:1003}]);assert.equal(r.retained.length,2);assert.equal(f.calls.length,2);
 assert.match(f.calls[1],/schNavStDt=20261209&schNavEdDt=20261214/);
 const replay=f.replay(f.receipt(r));
 assert.equal(replay.publicationAuthorized,false);assert.equal(replay.extracts[0].sourceDate,f.target);
 assert.equal(replay.extracts[0].rows[0][3],1003);assert.equal(f.calls.length,2);
 f.raw.set(r.retained[0].ref,f.raw.get(r.retained[0].ref)+' ');
 assert.throws(()=>f.replay(f.receipt(r)),/RAW_HASH/);assert.equal(f.calls.length,2);
});
test('Hanwha preserves wrong-date RAW on provider failure or conflicts; does not call them nonpublication',()=>{
 for(const c of ['transport','anchor','class']){
  const f=exactHanwhaHistoricalFixture734();
  if(c==='transport')f.setSecondary(503);
  if(c==='anchor')f.secondary[0].gijunGa=9999;
  if(c==='class')f.secondary[3].fundCd='WRONG';
  const r=f.collect();
  assert.equal(r.outcome,c==='transport'?'PROVIDER_UNAVAILABLE':'PARTIAL_SOURCE_ONLY');
  assert.equal(r.retained.length,c==='transport'?1:2);assert.equal(r.confirmed,false);
  assert.throws(()=>f.replay(f.receipt(r)),/RECEIPT/);
 }
});
test('Hanwha exact-date absence remains nonpublication after three anchors and existing 403 fallback needs only secondary bytes',()=>{
 let f=exactHanwhaHistoricalFixture734();f.secondary.pop();
 let r=f.collect();assert.equal(r.outcome,'NO_PUBLISHED_ROWS');assert.deepEqual(r.rows,[]);assert.equal(r.retained.length,2);
 f=exactHanwhaHistoricalFixture734();f.setPrimary(403);r=f.collect();
 assert.equal(r.primaryOutcome,'PROVIDER_UNAVAILABLE');assert.equal(r.retained.length,1);
 assert.equal(f.replay(f.receipt(r)).extracts[0].sourceDate,f.target);assert.equal(f.calls.length,2);
});

test('regular joint candidate requires independent midnight continuity, then calculates six exact inputs without publication',()=>{
 const f=fixture(),prior=f.initial,target='2026-12-15',source=manifest(prior).source,controlSha=hash('candidate-control');
 const sandbox=vm.createContext({});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-source-publication']
  .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),sandbox);
 const env={hash,now:()=>Date.parse('2026-12-16T09:00:00+09:00')};
 const d={date:target,source,missing:[],refs:[
  {kind:'closingPrices',ref:{sha:hash('close')},rows:[[target,'005930','Domestic',125,'','NH_CLOSE']]},
  {kind:'F00001',ref:{sha:hash('nav1')},rows:[],unchanged:true},
  {kind:'F00002',ref:{sha:hash('nav2')},rows:[],unchanged:true}]};
 for(const r of d.refs)r.rowsSha=hash(canonical(r.rows));
 const keys=['ledger','fundUnits','referenceData'],continuity={date:target,source,archiveRef:{sha:hash('archive')},
  components:Object.fromEntries(keys.map(k=>[k,{sha:prior.inputs[k].contentSha}]))};
 const fx=prior.inputs.fx.data.concat([[target,'USD',1410,'synthetic-official-fx','MAR']]);
 const p={date:target,source,missing:[],continuity,components:{...Object.fromEntries(keys.map(k=>[k,{status:'UNCHANGED_VERIFIED',data:prior.inputs[k].data,contentSha:prior.inputs[k].contentSha}])),
  fx:{status:'CHANGED_VERIFIED',data:fx,proof:{retainedFxRef:{sha:hash('fx')},data:fx,evidence:{origin:prior.inputs.fx.origin,marketDates:{FX:target}}}}}};
 sandbox._readJointScheduledDomesticCoverage734_=(_e,_c,_p,_d,includeRows)=>{assert.equal(includeRows,true);return d;};
 sandbox._readJointScheduledArtifacts734_=()=>p;
 let proof=null,runs=0,pending=false;
 const io={inspect:()=>({source,controlSha,pending,singleWriter:true,priorAttempt:'NOT_STARTED',snapshotDates:[date]}),
  verifyCloseoutContinuity:()=>proof,calculate:q=>{runs++;return sandbox._makeConfirmedFinancialCalculator_()(q);}};
 const go=()=>sandbox._prepareJointScheduledCashCandidate734_(env,{},prior,target,{},io);
 assert.equal(go().missing[0].reason,'END_OF_DAY_CONTINUITY_UNVERIFIED');assert.equal(runs,0);
 proof={verified:true,proofSha:hash('continuity'),date:target,archiveSha:continuity.archiveRef.sha,source,controlSha,
  coveredThrough:Date.parse('2026-12-16T00:00:00+09:00')-1};
 assert.equal(go().missing[0].reason,'END_OF_DAY_CONTINUITY_UNVERIFIED');assert.equal(runs,0);
 proof.coveredThrough++;
 const before=f.head(),r=go();
 assert.equal(r.outcome,'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED');assert.equal(r.publicationAuthorized,false);
 assert.equal(r.nextSource.sourceGeneration,source.sourceGeneration+1);assert.equal(r.impacts.length,1);assert.equal(runs,1);
 assert.equal(Object.keys(r.proofs).length,6);assert.equal(r.evidence.closingPrices.marketDates.KRX,target);
 assert.equal(r.evidence.fx.marketDates.FX,target);assert.deepEqual(clone(r.data.ledger),clone(prior.inputs.ledger.data));
 d.refs[0].rows[0][3]++;assert.throws(go,/EXTRACT/);d.refs[0].rows[0][3]--;
 p.missing=[{kind:'fx',reason:'PROVIDER_UNAVAILABLE'}];assert.equal(go().missing[0].reason,'PROVIDER_UNAVAILABLE');assert.equal(runs,1);
 p.missing=[];pending=true;assert.throws(go,/FENCE/);
 assert.deepEqual(f.head(),before);assert.equal(f.writes(),0);
});


test('year-end six-input draft uses carryover reader, real candidate calculation and remains inactive',()=>{
 const f=fixture(),prior=f.initial,date='2026-12-18',source=manifest(prior).source,controlSha=hash('candidate-control');
 const sandbox=vm.createContext({});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','confirmed-source-publication']
  .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),sandbox);
 const env={hash,now:()=>Date.parse('2026-12-21T09:00:00+09:00')};
 const d={date,source,refs:[
  {kind:'closingPrices',ref:{sha:hash('close')},rows:[[date,'005930','Domestic',125,'','NH_CLOSE']]},
  {kind:'F00001',ref:{sha:hash('nav1')},rows:[],unchanged:true},{kind:'F00002',ref:{sha:hash('nav2')},rows:[],unchanged:true}]};
 for(const r of d.refs)r.rowsSha=hash(canonical(r.rows));
 const keys=['ledger','fundUnits','referenceData'],continuity={date,source,archiveRef:{sha:hash('archive')},
  components:Object.fromEntries(keys.map(k=>[k,{sha:prior.inputs[k].contentSha}]))};
 const fx=prior.inputs.fx.data.concat([[date,'USD',1410,'synthetic-official-fx','MAR']]);
 const p={date,source,missing:[],continuity,components:{...Object.fromEntries(keys.map(k=>[k,{status:'UNCHANGED_VERIFIED',data:prior.inputs[k].data,contentSha:prior.inputs[k].contentSha}])),
  fx:{status:'CHANGED_VERIFIED',data:fx,proof:{retainedFxRef:{sha:hash('fx')},data:fx,evidence:{origin:prior.inputs.fx.origin,marketDates:{FX:date}}}}}};
 let waiting=true,runs=0;
 sandbox._reviewJointYearEndCarryoverDomestic734_=()=>waiting?{outcome:'JOINT_YEAR_END_CARRYOVER_HELD',reason:'NAV_EVIDENCE_PENDING',missing:[{kind:'F00002',reason:'NO_PUBLISHED_ROWS'}]}:
  {...d,outcome:'JOINT_YEAR_END_DOMESTIC_CANDIDATE_NOT_APPROVED'};
 sandbox._readJointScheduledArtifacts734_=()=>p;
 const suppliers=Object.fromEntries(['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'].map(l=>[l,{
  firstObservationDate:l==='NH_REGULAR_CLOSE'?date:'2026-12-21',lastObservationDate:l==='NH_REGULAR_CLOSE'?date:'2026-12-22',calendarEvidenceSha:hash(l)}]));
 const draft={scope:'JOINT_YEAR_END_CONTINUITY_DRAFT_734',calendarEvidenceSha:hash('calendar'),targets:[{date,window:'DEC18_CARRYOVER',closeSessionSha:hash('close session'),suppliers}]};
 const proof={verified:true,proofSha:hash('continuity'),date,archiveSha:continuity.archiveRef.sha,source,controlSha,
  coveredThrough:Date.parse('2026-12-19T00:00:00+09:00')};
 const io={inspect:()=>({source,controlSha,pending:false,singleWriter:true,priorAttempt:'NOT_STARTED',snapshotDates:['2026-12-10']}),
  verifyCloseoutContinuity:()=>proof,calculate:q=>{runs++;return sandbox._makeConfirmedFinancialCalculator_()(q);}};
 const go=()=>sandbox._prepareJointYearEndCashCandidate734_(env,{},prior,date,{},io,draft);
 assert.equal(go().missing[0].reason,'NO_PUBLISHED_ROWS');assert.equal(runs,0);
 waiting=false;const x=go();
 assert.equal(x.outcome,'JOINT_YEAR_END_SIX_INPUT_CANDIDATE_NOT_APPROVED');assert.equal(x.publicationAuthorized,false);
 assert.equal(Object.keys(x.proofs).length,6);assert.equal(x.impacts.length,1);assert.equal(runs,1);assert.equal(x.draftSha,hash(canonical(draft)));
 assert.throws(()=>sandbox._stageJointCashScheduledReview734_(env,{},null,x,null,{sha:controlSha}),/JOINT_CASH_STAGE_SCOPE/);
 assert.equal(f.writes(),0);
});

test('successor admission requires a separately pinned exact policy and authentic source observation windows',()=>{
 const v=vm.createContext({});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-source-publication']
  .map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const t=d=>Date.parse(d+'+09:00'),cfg={epoch:'synthetic-734',projectId:'isolated',cloudAppId:'test-app',packageSha:hash('package')},
  props={},f={},key='confirmed_install_'+cfg.epoch+'_joint_year_end_policy_ref';
 let now=t('2026-12-21T09:00:00');
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,get:k=>props[k]??null,readAppData:r=>f[r.id]};
 const date='2026-12-18',planSha=hash('active plan'),oldPlan=hash('pilot plan'),fxPolicySha=hash('approved FX');
 const suppliers=Object.fromEntries(['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'].map((k,i)=>[k,{
  firstObservationDate:i===1||i===2?'2026-12-21':date,lastObservationDate:i===1||i===2?'2026-12-22':date,calendarEvidenceSha:hash(k)}]));
 const closeSessionSha=hash('KRX session');
 const draft={scope:'JOINT_YEAR_END_CONTINUITY_DRAFT_734',calendarEvidenceSha:hash('calendar'),targets:[
  {date,window:'DEC18_CARRYOVER',closeSessionSha,suppliers}
 ]};
 const sourceRef=(kind,sha)=>({id:'fixture-'+sha.slice(0,16),name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',sha});
 const body={...cfg,kind:'joint-year-end-policy-734',scope:'JOINT_YEAR_END_EXACT_SCHEDULED_734',
  planRefs:[sourceRef('market-source-plan',planSha)],fxPolicyRef:sourceRef('rolling-kmb-policy',hash('successor FX')),
  carryClosePlanRef:sourceRef('market-source-plan',oldPlan),carryFxPolicyRef:sourceRef('joint-cash-policy-734',fxPolicySha),
  ownerApproved:true,approvalReceipt:'issue734-comment-7777777777',approvedAt:t('2026-12-18T15:00:00'),
  notBefore:t('2026-12-19T00:00:00'),expiresAt:t('2027-01-01T00:00:00'),recoverThrough:t('2027-01-05T00:00:00'),
  recoveryScope:'EXACT_COMMITTED_IMPACT_ONLY',fxPolicySha:hash('successor FX'),carryFxPolicySha:fxPolicySha,carryClosePlanSha:oldPlan,planShas:[planSha],draft,draftSha:hash(canonical(draft)),
  routes:['runPortfolioMorningKrxBackfill0845','runPendingTradeSnapshotRebuild']};
 const put=o=>{const text=JSON.stringify(o),sha=hash(text),ref={id:sha.slice(0,24),name:'portfolio-owner-'+cfg.epoch+'-joint-year-end-policy-734-'+sha+'.json',sha};f[ref.id]={name:ref.name,text};return ref;};
 const ref=put(body);assert.equal(v._jointYearEndPolicy734_(env,cfg),null);
 props[key]=JSON.stringify(ref);
 const p=v._jointYearEndPolicy734_(env,cfg);
 assert.equal(p.ref.sha,ref.sha);
 assert.equal(v._jointYearEndPolicy734_(env,cfg,ref,t('2026-12-18T23:58:00'),false),null);
 props[key]=JSON.stringify(put({...body,approvedAt:t('2026-12-22T00:00:00')}));
 assert.throws(()=>v._jointYearEndPolicy734_(env,cfg),/SCOPE/);
 props[key]=JSON.stringify(put({...body,planRefs:[sourceRef('market-source-plan',oldPlan)]}));
 assert.throws(()=>v._jointYearEndPolicy734_(env,cfg),/SOURCE_REFS/);
 props[key]=JSON.stringify(ref);
 const input={sourceObservation:{domestic:[
  {kind:'closingPrices',planSha:oldPlan,sessionSha:closeSessionSha,calendarSha:hash('NH_REGULAR_CLOSE'),rawSha:hash('nh'),observedAt:t('2026-12-18T19:00:00')},
  {kind:'F00001',planSha,calendarSha:hash('HANWHA_2045_CRPE'),rawSha:hash('hanwha'),observedAt:t('2026-12-21T08:45:00')},
  {kind:'F00002',planSha,calendarSha:hash('KB_VALUE_ST'),rawSha:hash('kb'),observedAt:t('2026-12-21T08:45:00')}
 ],fx:{policySha:fxPolicySha,calendarSha:hash('KMB_MAR_2026'),rawSha:hash('fx'),observedAt:t('2026-12-18T22:10:00')}}};
 assert.equal(v._jointYearEndObservation734_(env,p,input,date,planSha),true);
 assert.equal(v._jointYearEndObservation734_(env,p,input,date,oldPlan),false);
 input.sourceObservation.domestic[2].observedAt=t('2026-12-22T08:45:00');
 assert.equal(v._jointYearEndObservation734_(env,p,input,date,planSha),false);
 input.sourceObservation.domestic[2].observedAt=t('2026-12-21T08:45:00');
 input.sourceObservation.fx.policySha=hash('other FX');
 assert.equal(v._jointYearEndObservation734_(env,p,input,date,planSha),false);
 assert.equal(v._jointYearEndTarget734_('2026-12-25'),false);
 assert.equal(v._jointYearEndTarget734_('2026-12-26'),false);
 assert.equal(v._jointYearEndTarget734_('2026-12-31'),false);
 props['confirmed_install_'+cfg.epoch+'_joint_market734_'+date]=JSON.stringify({state:'STARTED'});
 assert.deepEqual(clone(v._jointOutstandingCashDates734_(env,cfg,'2026-12-21')),[date]);
 now=t('2027-01-02T09:00:00');
 assert.equal(v._jointYearEndPolicy734_(env,cfg),null);
 assert.equal(v._jointYearEndPolicy734_(env,cfg,ref,t('2026-12-21T08:50:00'),false).ref.sha,ref.sha);
});


test('KRX closed day permits only independently reviewed exact NAV jobs',()=>{
 const cfg={epoch:'fixture-year-end',projectId:'fixture',cloudAppId:'fixture',packageSha:hash('pkg')},date='2026-12-31';
 const row={date,status:'CLOSED',calendarEvidenceSha:hash('closed'),navStatus:'OPEN_INDEPENDENT',
  nav:[{code:'F00001',classId:'008942',targetDate:'2026-12-30',calendarEvidenceSha:hash('hanwha'),verified:true},
       {code:'F00002',classId:'KR5223AQ0185',targetDate:'2026-12-30',calendarEvidenceSha:hash('kb'),verified:true}]};
 const go=x=>ctx._prepareRollingDomesticPlan734_(cfg,{from:date,to:date},[x],hash);
 const p=go(row);assert.equal(p.publicationAuthorized,false);
 assert.equal(p.plan.jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='OPEN').length,2);
 assert.equal(p.plan.jobs.find(j=>j.kind==='CLOSE').runDayStatus,'CLOSED');
 assert.throws(()=>go({...row,navStatus:undefined}),/CLOSED_SCOPE/);
 assert.throws(()=>go({...row,nav:row.nav.map(x=>({...x,verified:false}))}),/NAV_EVIDENCE/);
});
test('late year-end MAR terms require exact plan, approved source window and actual source policy',()=>{
 const v=vm.createContext({});
 vm.runInContext(['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734']
  .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const date='2026-12-18',at=Date.parse('2026-12-21T08:45:00+09:00'),plan={sha:hash('plan')},old={sha:hash('old')},fx={sha:hash('fx')};
 const w={firstObservationDate:'2026-12-21',lastObservationDate:'2026-12-22',calendarEvidenceSha:hash('actual calendar')};
 const policy={yearEnd:true,body:{notBefore:at-86400000,expiresAt:at+86400000*10,planRefs:[plan],carryFxPolicyRef:old,fxPolicyRef:fx,
  draft:{targets:[{date,suppliers:{KMB_MAR_2026:w}},{date:'2026-12-24',suppliers:{KMB_MAR_2026:{firstObservationDate:'2026-12-28',lastObservationDate:'2026-12-28',calendarEvidenceSha:fx.sha}}}]}}};
 let now=at;const env={now:()=>now};
 v._jointYearEndCarryFxPolicy734_=()=>old;
 v._verifyRollingKmbPolicyRef734_=()=>({days:[{runDate:'2026-12-24',calendarStatus:'OPEN'},{runDate:'2026-12-25',calendarStatus:'CLOSED'}]});
 const go=(d=date,p=plan)=>v._jointYearEndKmbTerms734_(env,{},policy,p,d,now);
 assert.equal(go().sourcePolicyRef.sha,old.sha);assert.equal(go().calendarSha,w.calendarEvidenceSha);
 assert.equal(go(date,{sha:hash('wrong')}),null);
 now=Date.parse('2026-12-23T08:45:00+09:00');assert.equal(go(),null);
 now=Date.parse('2026-12-28T08:45:00+09:00');assert.deepEqual(Array.from(go('2026-12-24').closed),['2026-12-25']);
 assert.equal(go('2026-12-25'),null);policy.body.expiresAt=now;assert.equal(go('2026-12-24'),null);
});

test('rolling domestic planning crosses the calendar year without inventing NAV dates or authorizing publication',()=>{
 const cfg={epoch:'fixture-cross-year',projectId:'fixture',cloudAppId:'fixture',packageSha:hash('pkg')};
 const window={from:'2026-12-31',to:'2027-01-05'};
 // Synthetic reviewed calendar: not a statement of actual exchange/fund opening dates.
 const closed=date=>({date,status:'CLOSED',calendarEvidenceSha:hash('calendar:'+date)});
 const open=date=>({date,status:'OPEN',calendarEvidenceSha:hash('calendar:'+date),
  session:{date,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session:'+date)},
  nhUnadjustedReviewed:true,nhContractSha:hash('NH contract')});
 const nav=(targetDate,code,classId)=>({code,classId,targetDate,calendarEvidenceSha:hash('NAV:'+code+':'+targetDate),verified:true});
 const days=[closed('2026-12-31'),closed('2027-01-01'),closed('2027-01-02'),closed('2027-01-03'),
  {...open('2027-01-04'),nav:[nav('2026-12-30','F00001','008942'),nav('2026-12-29','F00002','KR5223AQ0185')]},
  {...open('2027-01-05'),navStatus:'UNVERIFIED'}];
 const run=d=>ctx._prepareRollingDomesticPlan734_(cfg,window,d,hash);
 const before=JSON.stringify(days),result=run(days),jobs=result.plan.jobs;
 assert.equal(result.outcome,'REVIEW_REQUIRED');assert.equal(result.publicationAuthorized,false);
 assert.equal(result.plan.ownerReviewed,false);
 assert.equal(result.plan.notBefore,Date.parse('2026-12-31T00:00:00+09:00'));
 assert.equal(result.plan.expiresAt,Date.parse('2027-01-06T00:00:00+09:00'));
 assert.deepEqual(JSON.parse(JSON.stringify(jobs.filter(j=>j.kind==='CLOSE'&&j.runDayStatus==='OPEN').map(j=>j.targetDate))),['2027-01-04','2027-01-05']);
 const navJobs=jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='OPEN');
 assert.deepEqual(JSON.parse(JSON.stringify(navJobs.map(j=>[j.code,j.from,j.to,j.navCalendarEvidenceSha]))),[
  ['F00001','2026-12-30','2026-12-30',hash('NAV:F00001:2026-12-30')],
  ['F00002','2026-12-29','2026-12-29',hash('NAV:F00002:2026-12-29')]]);
 const pending=jobs.find(j=>j.kind==='NAV'&&j.runDate==='2027-01-05');
 assert.equal(pending.runDayStatus,'UNVERIFIED');assert.equal(pending.from,undefined);
 assert.equal(jobs.filter(j=>j.runDayStatus==='CLOSED').length,8);
 assert.equal(JSON.stringify(days),before);assert.equal(run(days).candidateSha,result.candidateSha);
 assert.throws(()=>run(days.slice(1)),/COVERAGE/);
 assert.throws(()=>run(days.map(d=>d.date==='2027-01-04'?{...d,nav:d.nav.map(n=>({...n,targetDate:'2027-01-04'}))}:d)),/NAV_EVIDENCE/);
});

// Synthetic reviewed source bytes and dates. No real publication-calendar assertion.
function successorNavReviewFixture(review){
 return [['F00001','008942','https://www.hanwhafund.co.kr/ko/fund/search/008942','2026-12-21','2026-12-30'],
  ['F00002','KR5223AQ0185','https://m.kbam.co.kr/fixture','2026-12-18','2026-12-29']].map(([code,classId,url,first,last])=>{
  const text='synthetic independent official observation calendar '+code;
  return {code,classId,url,text,sha:hash(text),observedAt:review.reviewedAt,ownerReviewed:true,
   observations:[{runDate:'2026-12-22',targetDate:first},{runDate:'2026-12-31',targetDate:last}]};
 });
}
test('successor stages reviewed NAV alongside close, preserving separate class dates and holiday observation',()=>{
 const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
 const review=f.successorReview(first);review.nav=successorNavReviewFixture(review);
 const r=f.successor(review),p=JSON.parse(f.files.get(r.planRef.id).text),cal=JSON.parse(f.files.get(r.calendarRef.id).text);
 assert.equal(r.navStatus,'INDEPENDENT_REVIEW');assert.equal(r.publicationAuthorized,false);
 assert.equal(r.activeChanged,false);assert.deepEqual(f.counts(),[9,9]);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'market_source_plan_ref')),first.planRef);
 assert.equal(p.jobs.filter(j=>j.kind==='CLOSE'&&j.runDayStatus==='OPEN').length,6);
 const nav=p.jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='OPEN');
 assert.deepEqual(nav.map(j=>[j.runDate,j.code,j.from]),[
  ['2026-12-22','F00001','2026-12-21'],['2026-12-22','F00002','2026-12-18'],
  ['2026-12-31','F00001','2026-12-30'],['2026-12-31','F00002','2026-12-29']]);
 assert.equal(new Set(nav.map(j=>j.navCalendarEvidenceSha)).size,4);
 assert.equal(p.jobs.find(j=>j.runDate==='2026-12-31'&&j.kind==='CLOSE').runDayStatus,'CLOSED');
 assert.equal(p.jobs.find(j=>j.runDate==='2026-12-23'&&j.kind==='NAV').runDayStatus,'UNVERIFIED');
 assert.deepEqual(cal.sourceEvidence.nav.map(x=>x.sha),review.nav.map(x=>x.sha));
});
test('successor rejects incomplete or invalid independent NAV evidence before creating anything',()=>{
 for(const edit of [r=>r.nav.pop(),r=>r.nav[0].classId='wrong',r=>r.nav[0].text+='!',
  r=>r.nav[0].url='https://untrusted.example/fixture',r=>r.nav[0].observations.pop(),
  r=>r.nav[0].observations.push({...r.nav[0].observations[0]}),
  r=>r.nav[0].observations[0].targetDate='2026-12-22',
  r=>r.nav.forEach(v=>v.observations[0].runDate='2026-12-26'),
  r=>r.nav[0].observedAt=r.reviewedAt+1]){
  const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
  const r=f.successorReview(first);r.nav=successorNavReviewFixture(r);edit(r);
  assert.throws(()=>f.successor(r),/ROLLING_CLOSE_SUCCESSOR_/);assert.deepEqual(f.counts(),[5,5]);
 }
});

test('missed rolling successor preparation can recover under still-valid standing approval without selecting or publishing',()=>{
 const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
 f.clock('2026-12-22T07:00:00+09:00');
 const r=f.successor(f.successorReview(first));
 assert.equal(r.outcome,'CLOSE_SUCCESSOR_STAGED_NOT_SELECTED');
 assert.equal(r.predecessorExpired,true);assert.equal(r.publicationAuthorized,false);
 assert.equal(r.activeChanged,false);assert.deepEqual(f.counts(),[9,9]);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'market_source_plan_ref')),first.planRef);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'rolling_domestic_activation_'+first.planRef.sha)),first.activationRef);
 const plan=JSON.parse(f.files.get(r.planRef.id).text);
 assert.equal(plan.notBefore,Date.parse('2026-12-22T00:00:00+09:00'));
 assert.equal(plan.expiresAt,Date.parse('2027-01-01T00:00:00+09:00'));
});
test('late successor preparation never extends standing approval, revives expired window or accepts stale review',()=>{
 for(const t of ['2027-01-01T00:00:00+09:00','2026-12-22T07:00:00+09:00']){
  const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);const stale=f.successorReview(first);
  f.clock(t);
  assert.throws(()=>f.successor(t.startsWith('2027')?f.successorReview(first):stale),/ROLLING_CLOSE_SUCCESSOR_(WINDOW|REVIEW)/);
  assert.deepEqual(f.counts(),[5,5]);
 }
 const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
 f.clock('2027-01-19T00:00:00+09:00');
 assert.equal(f.successor(f.successorReview(first)).outcome,'CURRENT_PLAN_NOT_ELIGIBLE');assert.deepEqual(f.counts(),[5,5]);
});
test('late successor preparation refuses altered predecessor or uncertain live control',()=>{
 for(const edit of [(f,r)=>{f.files.get(r.planRef.id).text+=' ';},f=>{f.live.pending=true;} ]){
  const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
  f.clock('2026-12-22T07:00:00+09:00');edit(f,first);
  assert.throws(()=>f.successor(f.successorReview(first)),/ROLLING_CLOSE_SUCCESSOR_(PREDECESSOR_DIGEST|FENCE)/);
  assert.deepEqual(f.counts(),[5,5]);
 }
});

test('existing rolling maintenance reports upcoming plan expiry and missing successor without writing or authenticating',()=>{
 const x=stagedRollingFixture();x.pin();x.run();x.pinActivation();
 x.clock('2026-12-19T00:00:00+09:00');x.activate();
 const before=x.counts(),auth=()=>{throw Error('UNEXPECTED_AUTH');};
 const r=x.maintain(auth);
 assert.equal(r.outcome,'ROLLING_CURRENT_SELECTED');
 assert.equal(r.continuity.nextAction,'PREPARE_SUCCESSOR');
 assert.equal(r.continuity.planExpiresAt,Date.parse('2026-12-22T00:00:00+09:00'));
 assert.equal(r.continuity.policyStatus,'ACTIVE');assert.equal(r.continuity.policyRenewalDue,false);
 assert.equal(r.continuity.publicationAuthorized,false);assert.deepEqual(x.counts(),before);
 x.clock('2026-12-22T00:00:00+09:00');
 const expired=x.maintain(auth);
 assert.equal(expired.outcome,'ROLLING_SUCCESSOR_NOT_CONFIGURED');
 assert.equal(expired.continuity.planExpired,true);assert.deepEqual(x.counts(),before);
});
test('rolling continuity distinguishes unverified activation from a staged plan and does not grant authority',()=>{
 const x=stagedRollingFixture();x.pin();x.run();x.pinActivation();
 x.clock('2026-12-19T00:00:00+09:00');x.activate();x.prepareSuccessor();
 const r=x.maintain();
 assert.equal(r.outcome,'ROLLING_SUCCESSOR_STAGED');
 assert.equal(r.continuity.successorStatus,'ACTIVATION_REVIEW_REQUIRED');
 assert.equal(r.continuity.nextAction,'REVIEW_SUCCESSOR_ACTIVATION');
 assert.equal(r.continuity.publicationAuthorized,false);
});
test('continuity lead window reads no policy far from expiry and flags expiring policy using actual timestamps',()=>{
 const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
 const cfg=JSON.parse(f.files.get(first.planRef.id).text),root=f.root,env={
  now:()=>Date.parse('2027-01-15T00:00:00+09:00'),hash,projectId:()=>cfg.projectId,
  get:k=>f.props.get(k)??null,readAppData:r=>f.files.get(r.id)};
 const a=ctx._rollingDomesticContinuity734_({...env,get:()=>{throw Error('UNEXPECTED_READ');}},
  cfg,{expiresAt:Date.parse('2027-01-24T00:00:00+09:00')},first.planRef,null);
 assert.deepEqual(clone(a),{});
 const b=ctx._rollingDomesticContinuity734_(env,cfg,{expiresAt:Date.parse('2027-01-19T00:00:00+09:00')},first.planRef,null);
 assert.equal(b.continuity.policyRenewalDue,true);
 assert.equal(b.continuity.nextAction,'REVIEW_SUCCESSOR_POLICY');
 assert.equal(b.continuity.policyExpiresAt,Date.parse('2027-01-19T00:00:00+09:00'));
 const c=ctx._rollingDomesticContinuity734_({...env,get:()=>null},cfg,{expiresAt:Date.parse('2027-01-19T00:00:00+09:00')},first.planRef,null);
 assert.equal(c.continuity.nextAction,'VERIFY_POLICY');
});

test('pilot joint publication reconsiders exact earlier reviewed dates without recollection or extending policy',()=>{
 const make=date=>{
  const runDate='2026-12-'+(Number(date.slice(-2))+1);
  return [{kind:'CLOSE',handler:'runDailyPortfolioClose1900',targetDate:date,runDate:date,runDayStatus:'OPEN',
   session:{date,verified:true},calendarEvidenceSha:hash(date)},
   ...['F00001','F00002'].map(code=>({kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDayStatus:'OPEN',runDate,from:date,to:date,code}))];
 };
 const d15=make('2026-12-15'),d16=make('2026-12-16'),d17=make('2026-12-17');
 const due=(jobs,today)=>clone(ctx._jointDuePilotCashDates734_({jobs},today));
 assert.deepEqual(due([...d17,...d16,...d15],'2026-12-17'),['2026-12-15','2026-12-16']);
 assert.deepEqual(due([...d16,...d15],'2026-12-16'),['2026-12-15']);
 assert.deepEqual(due([...d16,...d15.slice(0,2)],'2026-12-17'),['2026-12-16']);
 assert.deepEqual(due([...d15,d15[2],...d16],'2026-12-17'),['2026-12-16']);
 assert.deepEqual(due([...d15,...d16],'2026-12-19'),[]);
 assert.deepEqual(due([...d15,...d16],'2026-12-15'),[]);
});

test('KOFIA exact KB class/date evidence is read-only and never clears missing operations receipts',()=>{
 const url='https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrice.xml&divisionId=MDIS01004001000000&serviceId=SDIS01004001000';
 const q=(day,price)=>({date:'2026-12-'+day,url,observedAt:'2026-12-17T03:06:00Z',
  line:'케이비자산운용 KB밸류포커스소득공제증권전환형자투자신탁(주식)S-T 주식형 2014/04/23 740 '+price+' 1,016.72 0 0 0 KR5223AQ0185 A01031 202612'+day});
 const p=[q('15','1,973.36'),q('16','1,931.12')], state={pending:false,singleWriter:true,head:'before'};
 const make=(existing=()=>({journal:'NO_RECORD',snapshotRows:0,missing:[{kind:'fx',reason:'OLDER_DATES_REQUIRE_OWN_PROOF'},{kind:'F00002',reason:'SOURCE_RECEIPT_MISSING'}]}))=>({now:()=>Date.parse('2026-12-17T03:07:00Z'),hash,inspect:()=>state,existing});
 const run=(v,io)=>clone(ctx._previewKofiaDec1516Recovery734_(v,io));
 const v=run(p,make());
 assert.equal(v.publicationAuthorized,false);
 assert.equal(JSON.stringify(v.days.map(x=>[x.date,x.publicKbNav.standardNav,x.outcome])),JSON.stringify([['2026-12-15',1973.36,'HELD_UNVERIFIED_INPUTS'],['2026-12-16',1931.12,'HELD_UNVERIFIED_INPUTS']]));
 assert.equal(v.days[1].missing[0].reason,'OLDER_DATES_REQUIRE_OWN_PROOF');
 assert.equal(v.days[0].missing[1].reason,'SOURCE_RECEIPT_MISSING');
 assert.throws(()=>run([p[0],{...p[1],line:p[0].line}],make()),/CLASS_DATE_OR_VALUE/);
 assert.throws(()=>run([{...p[0],line:p[0].line.replace('AQ0185','AQ0177')},p[1]],make()),/CLASS_DATE_OR_VALUE/);
 assert.throws(()=>run([{...p[0],url:'https://example.com/'},p[1]],make()),/ROW/);
 assert.throws(()=>run([p[0],p[0]],make()),/ROW/);
 assert.throws(()=>run([{...p[0],observedAt:'2026-12-18T00:00:00Z'},p[1]],make()),/ROW/);
 assert.equal(run(p,make(()=>({journal:'PRESENT',snapshotRows:0,missing:[]}))).days[0].outcome,'JOURNAL_RECONCILIATION_REQUIRED');
 assert.equal(run(p,make(()=>({journal:'NO_RECORD',snapshotRows:20,missing:[]}))).days[0].outcome,'EXISTING_SNAPSHOT_VERIFY_ONLY');
 assert.equal(run(p,{...make(),inspect:()=>({...state,pending:true})}).outcome,'HELD_FENCE');
 let passes=0;
 assert.equal(run(p,{...make(),inspect:()=>({...state,head:++passes})}).outcome,'HELD_SOURCE_MOVED');
});

test('primary NAV parse rejection preserves verified RAW and does not suppress the other reviewed fund',()=>{
 const f=fixture(),prior=f.initial,today='2026-12-17',date='2026-12-16',now=Date.parse(today+'T10:00:00+09:00'),handler='runPortfolioMorningKrxBackfill0845';
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('plan'),expiresAt:now+60000,
  jobs:['F00001','F00002'].map(code=>({kind:'NAV',handler,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),code,from:date,to:date,closed:[]}))};
 const captures=new Map(),receipts=new Map(),calls=[];let fault=false,bad='not-json';
 const rawIo={hash,hashBytes:hash,decodeRaw:x=>x,storePrivateRaw(meta,bytes){
   if(fault)throw Error('RAW_STORAGE_UNCERTAIN');const ref=meta.rawSha;captures.set(ref,bytes);return ref;},
  readPrivateRaw:ref=>captures.get(ref),get(url){
   calls.push(url);const text=url.includes('hanwhafund.co.kr')?bad:JSON.stringify([{gijunYmd:'20261216',gijunGa:1931.12}]);
   return {status:200,bytes:text,text};}};
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,collectClose(){throw Error('unexpected close');},
  collectNav:(req,base)=>ctx._ownerCollectIndependentNavRaw734_(req,base,rawIo),
  readReceipt:()=>null,saveReceipt(k,v){receipts.set(v.job.code,clone(v));return hash(canonical(v));}};
 const run=()=>clone(ctx._runIndependentScheduledSource734_({handler,today},io));
 for(const input of ['not-json',JSON.stringify({list:[]}),JSON.stringify({list:[{wkdate:date,price:'invalid'}]})]){
  bad=input;receipts.clear();calls.length=0;
  const r=run();assert.equal(r.outcome,'SOURCE_COLLECTION_CHECKED');assert.equal(r.confirmed,false);
  assert.deepEqual(r.jobs.map(x=>x.outcome),['PARTIAL_SOURCE_ONLY','SOURCE_ONLY']);
  assert.equal(receipts.size,2);assert.equal(calls.length,2);
  const rejected=receipts.get('F00001').result;
  assert.equal(rejected.sourceEvidenceVerified,false);assert.equal(rejected.confirmed,false);
  assert.equal(rejected.retained.length,1);assert.equal(captures.get(rejected.retained[0].ref),bad);
  assert.equal(receipts.get('F00002').result.rows[0].nav,1931.12);
 }
 // An uncertain RAW write or invalid source configuration still blocks the
 // batch rather than starting a second provider or inventing a receipt.
 fault=true;receipts.clear();calls.length=0;assert.throws(run,/RAW_STORAGE_UNCERTAIN/);
 assert.equal(receipts.size,0);assert.equal(calls.length,1);
 assert.throws(()=>ctx._ownerCollectIndependentNavRaw734_({today,code:'BAD',from:date,to:date,closed:[]},prior,rawIo),/INDEPENDENT_NAV_RAW_PORT/);
 assert.equal(f.writes(),0);
});

test('owner immediate NAV retry admits only the two exact reviewed current-day jobs and source',()=>{
 const today='2026-12-17',targetDate='2026-12-16',now=Date.parse(today+'T05:00:00Z'),handler='runPortfolioMorningKrxBackfill0845';
 const source=manifest(fixture().initial).source,planSha=hash('followup'),request={scope:'EXACT_REVIEWED_NAV_SOURCE_ONLY_734',today,targetDate,planSha,expectedSource:source};
 const jobs=['F00001','F00002'].map(code=>({kind:'NAV',code,handler,runDate:today,runDayStatus:'OPEN',from:targetDate,to:targetDate,closed:[],calendarEvidenceSha:hash('calendar')}));
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:now+3600000,receiptSha:planSha,jobs};
 const policy={followupPlanSha:planSha,expiresAt:now+3600000};
 const run=(r=request,p=plan,s=source,a=policy,h=handler,n=now)=>ctx._assertOwnerNavSourceRetry734_(r,h,today,n,p,s,a);
 assert.equal(run(),true);
 for(const patch of [{scope:'ANY'},{today:'2026-12-16'},{targetDate:today},{planSha:'invalid'}])assert.throws(()=>run({...request,...patch}),/REQUEST/);
 assert.throws(()=>run({...request,targetDate:'2026-12-15'}),/EXACT_JOBS/);
 assert.throws(()=>run(request,{...plan,jobs:jobs.slice(0,1)}),/EXACT_JOBS/);
 assert.throws(()=>run(request,{...plan,jobs:[...jobs,{...jobs[0]}]}),/EXACT_JOBS/);
 assert.throws(()=>run(request,{...plan,jobs:[jobs[0],{...jobs[1],closed:[targetDate]}]}),/EXACT_JOBS/);
 assert.throws(()=>run(request,{...plan,expiresAt:now}),/PLAN/);
 assert.throws(()=>run(request,{...plan,rollingApproval:{}}),/PLAN/);
 assert.throws(()=>run(request,plan,{...source,sourceGeneration:99}),/SOURCE/);
 assert.throws(()=>run(request,plan,source,{...policy,followupPlanSha:hash('foreign')}),/PLAN/);
 assert.throws(()=>run(request,plan,source,{...policy,expiresAt:now}),/PLAN/);
 assert.throws(()=>run(request,plan,source,policy,'runDailyPortfolioClose1900'),/REQUEST/);
 assert.throws(()=>run(request,plan,source,policy,handler,now+86400000),/REQUEST/);
});

test('owner NAV retry bypasses only the clock identity, not plan, owner or source fences',()=>{
 const today='2026-12-17',target='2026-12-16',now=Date.parse(today+'T05:00:00Z'),handler='runPortfolioMorningKrxBackfill0845';
 const cfg={epoch:'fixture-epoch',projectId:'project',cloudAppId:'app',packageSha:hash('package')};
 const source=manifest(fixture().initial).source,base={...cfg,kind:'market-source-plan',ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:now+3600000,
  jobs:['F00001','F00002'].map(code=>({kind:'NAV',code,handler,runDate:today,runDayStatus:'OPEN',from:target,to:target,closed:[],calendarEvidenceSha:hash('calendar')}))};
 const body=JSON.stringify(base),sha=hash(body),ref={id:'fixture-object-0001',name:'portfolio-owner-'+cfg.epoch+'-market-source-plan-'+sha+'.json',sha};
 const request={scope:'EXACT_REVIEWED_NAV_SOURCE_ONLY_734',today,targetDate:target,planSha:sha,expectedSource:source};
 let verified=true,pending=false,actual=source,core=0,triggers=0,transitions=0;
 const c=vm.createContext({_confirmedInputCanonical_:canonical,Utilities:{formatDate:()=>today},
  _confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:verified,routeActive:true,newWritersOpen:true,legacyExcluded:true})}}),
  _ownerControlRecordGasEnv1680_:()=>({now:()=>now,hash,get:k=>JSON.stringify(ref),readAppData:()=>({name:ref.name,text:body})}),
  _confirmedInputGasPort_:()=>({}),_makeConfirmedInputAuthority_:()=>({inspect:()=>({pending,source:actual}),io:{}}),
  _confirmExistingSnapshotTrigger_:()=>{triggers++;throw Error('CLOCK');},
  fixtureTransition:()=>{transitions++;throw Error('TRANSITION');},
  fixturePolicy:()=>({followupPlanSha:sha,expiresAt:now+3600000}),
  fixtureCore:(req,io)=>{const p=io.readPlan();assert.equal(p.receiptSha,sha);assert.equal(req.handler,handler);core++;return {outcome:'FIXTURE_SOURCE_ONLY'};}});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8')+
  '\n_runIndependentScheduledSource734_=fixtureCore;_readDec18UnattendedPolicy734_=fixturePolicy;_ownerSelectDec18CollectionPlan734_=fixtureTransition;',c);
 const run=(r=request)=>c._ownerRetryReviewedNavSourceGas734_(r);
 assert.equal(run().outcome,'FIXTURE_SOURCE_ONLY');assert.equal(core,1);assert.equal(triggers,0);assert.equal(transitions,0);
 verified=false;assert.throws(()=>run(),/OWNER_NAV_SOURCE_RETRY734_OWNER/);verified=true;
 pending=true;assert.throws(()=>run(),/OWNER_NAV_SOURCE_RETRY734_PENDING/);pending=false;
 actual={...source,sourceGeneration:99};assert.throws(()=>run(),/OWNER_NAV_SOURCE_RETRY734_SOURCE/);actual=source;
 assert.throws(()=>run({...request,targetDate:'2026-12-15'}),/EXACT_JOBS/);
 assert.equal(core,1);assert.equal(triggers,0);assert.equal(transitions,0);
});

for(const pilot of [false,true])test('manual exact recovery authenticates owner, never skips the prior day and never repeats an attempt ('+(pilot?'installed pilot':'prototype')+')',()=>{
 const now=Date.parse('2026-12-17T17:00:00+09:00');
 const d1='2026-12-15',d2='2026-12-16',scope='OWNER_EXACT_DEC1516_JOINT_RECOVERY_734';
 const controlSha=hash('control'),policySha=hash('policy'),evidenceSha=hash('evidence'),impactSha=hash('impact');
 const source1={sourceGeneration:7,manifestSha:hash('s7')},source2={sourceGeneration:8,manifestSha:hash('s8')};
 const rows=[[d1,'fixture-row']],verified={state:'VERIFIED_READBACK',publicationSha:hash('published'),verifiedAt:now,
  intent:{date:d1,nextSource:source2,impacts:[{date:d1,rowsSha:hash(canonical(rows))}]}};
 let source=source1,first=null,owner=true,attempted=[],outcome='JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED',pending=false,stages=0,writes=0;
 const cfg={epoch:'fixture-epoch',projectId:'project'};
 const get=k=>k==='confirmed_install_config_v1'?JSON.stringify(cfg):
  k.endsWith('control_ref')?JSON.stringify({sha:controlSha}):
  k.endsWith('market_source_plan_ref')?'{}':
  k.endsWith('joint_market734_'+d1)?(first?JSON.stringify(first):null):null;
 const authority={inspect:()=>({source,pending}),io:{lock:fn=>fn(),readState:()=>({rows})}};
 const c=vm.createContext({_confirmedInputCanonical_:canonical,
  _ownerControlRecordGasEnv1680_:()=>({projectId:()=>cfg.projectId,now:()=>now,withUserLock:fn=>fn(),get,hash}),
  _makeConfirmedInstalledOwnerPorts_:()=>({ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({
   ownerVerified:owner,routeActive:true,newWritersOpen:true,legacyExcluded:true}),openExternalBackup:()=>({}),readBackupPolicy:()=>({})},
   operatingIo:{readOwnerCredential:()=>({})}}),
  _openConfirmedPortfolioGasRuntime_:()=>({}),_makeConfirmedInputAuthority_:()=>authority,_confirmedInputGasPort_:()=>({}),
  _confirmExistingSnapshotTrigger_:()=>{throw Error('NATURAL_CLOCK_REQUIRED');},fixtureVerifyImpact:()=>true,
  fixtureCashPolicy:()=>({ref:{sha:policySha}}), fixtureOutstanding:()=>attempted, fixtureRecord:()=>({}),
  fixtureDue:()=>[d1,d2],
  fixtureCandidate:(_e,_c,_a,_ctl,date)=>({outcome,date,controlSha,source,evidenceSha,impactSha,missing:[{kind:'nav',reason:'MISSING'}]}),
  fixtureStage:()=>{stages++;return {intent:{}};},fixtureOutcome:()=>{writes++;return {outcome:'FIXTURE_WRITER_HANDOFF'};}});
 const overlay=pilot?readFileSync(new URL('./confirmed-joint-recovery-pilot.gs.txt',import.meta.url),'utf8'):'';
 if(pilot){
  assert.equal(hash(overlay),'9d4c01ceed73076b468d7507427ba2482aa4034dfc27bb1707a73b6ff77d3eb7');
  assert.doesNotMatch(overlay,/_jointYearEndPolicy734_|_jointOutstandingCashDates734_/);
 }
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8')+'\n'+overlay+
  '\n_dec18VerifyCurrentImpact734_=fixtureVerifyImpact;_jointCashPolicy734_=fixtureCashPolicy;_jointOutstandingCashDates734_=fixtureOutstanding;_readJointCashRecord734_=fixtureRecord;'+
  '_jointDuePilotCashDates734_=fixtureDue;_prepareJointScheduledLiveCandidate734_=fixtureCandidate;'+
  '_stageJointCashScheduledReview734_=fixtureStage;_runJointScheduledOutcome734_=fixtureOutcome;',c);
 const inspect=(date=d1)=>c._ownerResumeExactDec1516JointGas734_({scope,date,mode:'INSPECT'});
 const execute=(over={})=>c._ownerResumeExactDec1516JointGas734_({scope,date:d1,mode:'EXECUTE',expectedSource:source,
  controlSha,policySha,evidenceSha,impactSha,...over});
 owner=false;assert.throws(()=>inspect(),/JOINT_CASH_CLOCK_FENCE/);owner=true;
 assert.throws(()=>c._ownerExecuteJointScheduledCashGas734_('runPortfolioMorningKrxBackfill0845',{}),/NATURAL_CLOCK_REQUIRED/);
 assert.equal(inspect(d2).outcome,'JOINT_DEC1516_SEQUENCE_HELD');
 assert.equal(inspect().outcome,'JOINT_DEC1516_VERIFIED_CANDIDATE_NO_WRITE');
 assert.equal(execute({evidenceSha:hash('different')}).outcome,'JOINT_DEC1516_EVIDENCE_CHANGED_NO_WRITE');
 assert.throws(()=>execute({expectedSource:source2}),/OWNER_SCOPE/);
 outcome='HELD';assert.equal(execute().outcome,'JOINT_CASH_EVIDENCE_HELD');
 outcome='JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED';
 if(pilot) first={state:'STARTED'};else attempted=[d1];
 assert.equal(execute().outcome,'JOINT_DEC1516_SEQUENCE_HELD');attempted=[];first=null;
 assert.equal(stages,0);assert.equal(writes,0);
 assert.equal(execute().outcome,'FIXTURE_WRITER_HANDOFF');assert.equal(stages,1);assert.equal(writes,1);
 first={state:'PERSISTED'};source=source2;assert.equal(inspect(d2).outcome,pilot?'JOINT_DEC1516_SEQUENCE_HELD':'JOINT_DEC1516_PREDECESSOR_HELD');
 first=verified;assert.equal(inspect(d2).outcome,'JOINT_DEC1516_VERIFIED_CANDIDATE_NO_WRITE');
 rows[0][1]='changed';assert.equal(inspect(d2).outcome,'JOINT_DEC1516_PREDECESSOR_HELD');
 assert.equal(stages,1);assert.equal(writes,1);
});

test('manual recovery exact window and scope fail closed without relaxing existing policy',()=>{
 const now=Date.parse('2026-12-17T16:30:18+09:00'),state={pending:false,source:{sourceGeneration:7,manifestSha:hash('source')}};
 const ctl={sha:hash('ctl')},policy={ref:{sha:hash('policy')}};
 const request={scope:'OWNER_EXACT_DEC1516_JOINT_RECOVERY_734',date:'2026-12-15',mode:'INSPECT'};
 const f=(r=request,n=now,s=state,p=policy)=>ctx._assertManualJointDec1516Request734_(r,n,s,ctl,p);
 assert.doesNotThrow(()=>f());
 for (const date of ['2026-12-14','2026-12-17','2027-01-01'])assert.throws(()=>f({...request,date}),/OWNER_SCOPE/);
 assert.throws(()=>f(request,now-1),/OWNER_SCOPE/);
 assert.throws(()=>f(request,Date.parse('2026-12-17T23:59:00+09:00')),/OWNER_SCOPE/);
 assert.throws(()=>f({...request,mode:'EXECUTE'}),/OWNER_SCOPE/);
 assert.throws(()=>f(request,now,{...state,pending:true}),/OWNER_SCOPE/);
 assert.throws(()=>f(request,now,state,{...policy,yearEnd:true}),/OWNER_SCOPE/);
});

test('rebinds an immutable exact close through the real retained-byte parser without a derivative receipt or any write',()=>{
 const f=fixture(),old=f.initial,next=clone(old),previousDate='2026-12-15',target='2026-12-16',code='005930';
 next.inputs.closingPrices.marketDates.KRX=previousDate;
 next.inputs.closingPrices.data.push([previousDate,code,'Domestic',124,'','NH_CLOSE']);
 next.inputs.closingPrices.asOf=previousDate;
 next.inputs.closingPrices.contentSha=hash(canonical(next.inputs.closingPrices.data));
 const source=manifest(old).source, observedAt=Date.parse(target+'T19:43:00+09:00');
 const cfg={epoch:'real-rebind',projectId:'fixture_project',cloudAppId:'fixture_cloud',packageSha:hash('package')};
 const session={date:target,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session')};
 const job={kind:'CLOSE',runDate:target,targetDate:target,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),session,nhContractSha:hash('NH'),nhUnadjustedReviewed:true};
 const spec={kind:'CLOSE',date:target,codes:[code],sessionSha:session.evidenceSha,nhContractSha:job.nhContractSha};
 const bytes=JSON.stringify({Output_0:['10:120','15:124','16:123'].map(pair=>{
   const [dd,price]=pair.split(':');return {bsop_date:'26/12/'+dd,iem_cd:code,stck_clpr:price};
 })});
 const row={date:target,code,price:123,priceType:'REGULAR_CLOSE',unadjustedVerified:true,source:'NH_REGULAR_CLOSE'};
 const result={outcome:'SOURCE_ONLY',sourceDate:target,sessionEvidenceSha:session.evidenceSha,blockedStatus:null,rows:[row],missing:[],
  rowsSha:hash(canonical([row])),retained:[{provider:'NH_REGULAR_CLOSE',scope:code,date:target,rawSha:hash(bytes),ref:'private'}],confirmed:false,sourceEvidenceVerified:false};
 const jobSha=hash(canonical(spec)),planSha=hash('plan');
 const record={...cfg,kind:'market-source-result',scope:'SOURCE_COLLECTION_ONLY',source,planSha,job:spec,jobSha,observedAt,outcome:'SOURCE_ONLY',result,confirmed:false,sourceEvidenceVerified:false};
 const text=JSON.stringify(record),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-market-source-result-'+sha+'.json';
 const ref={id:'immutable_original_fixture',name,sha}, pin=JSON.stringify(ref);
 let stable=true,mutation=false,rawReads=0;
 const env={hash,now:()=>observedAt+86400000,get:k=>k.endsWith('market_source_'+jobSha)?pin:null,readAppData:()=>({name,text:mutation?text+' ':text})};
 const routing={job,archivePrior:old,anchor:{oldSource:source,previousDate,planSha},planRef:{sha:planSha},stable:()=>stable};
 const raw={hash,hashBytes:hash,readPrivateRaw:()=>{rawReads++;return bytes;},decodeRaw:x=>x};
 const run=(p=next,r=raw)=>ctx._readCrossGenerationCloseForJoint734_(env,cfg,p,target,routing,r);
 const r=run();assert.deepEqual(clone(r.rows),[[target,code,'Domestic',123,'','NH_CLOSE']]);
 assert.equal(r.ref.sha,sha);assert.equal(r.sourceRebinding.originalReceiptSha,sha);assert.equal(rawReads,2);
 assert.equal(r.sourceRebinding.originalReplaySha,r.sourceRebinding.replaySha);assert.equal(f.writes(),0);
 const bad=clone(next);bad.inputs.closingPrices.data.at(-1)[3]=125;assert.throws(()=>run(bad),/ANCHOR/);
 assert.throws(()=>run(next,{...raw,readPrivateRaw:()=>bytes+' '}),/RAW_HASH/);
 stable=false;assert.equal(run(),null);stable=true;
 mutation=true;assert.throws(()=>run(),/EVIDENCE_DIGEST/);
 assert.equal(f.writes(),0);
});


// Preflight collision and cross-generation test fixtures, no live Apps Script APIs.
{
const run=(...args)=>clone(ctx._retryJointInitialAuthority734_(...args));
const busy=()=>{throw Error('INPUT_AUTHORITY_BUSY')};
test('releases and reacquires outer lock, then executes one writer',()=>{
 let n=0,held=false,writes=0;const delays=[];
 const result=run(read=>{
  assert.equal(held,false);held=true;
  try { const source=read(()=>++n<3?busy():9);writes++;return source; }
  finally {held=false;}
 },delay=>{assert.equal(held,false);delays.push(delay)});
 assert.deepEqual(delays,[500,1500]);assert.equal(result,9);assert.equal(writes,1);
});
test('persistent preflight contention defers; no writer',()=>{
 let count=0;
 const out=run(read=>{count++;return read(busy)},()=>{});
 assert.equal(count,3);assert.deepEqual(out,{outcome:'JOINT_CASH_DEFERRED_INPUT_AUTHORITY_BUSY',writerAttempted:false});
});
test('exact same error after writer admission does not retry',()=>{
 let n=0;
 assert.throws(()=>run(read=>{read(()=>true);n++;busy();},()=>assert.fail()),/INPUT_AUTHORITY_BUSY/);
 assert.equal(n,1);
});
test('source drift before writer is not silently retried',()=>{
 let n=0;
 assert.throws(()=>run(read=>read(()=>{n++;throw Error('SOURCE_DRIFT')}),()=>assert.fail()),/SOURCE_DRIFT/);
 assert.equal(n,1);
});
test('pending status remains unchanged without retry',()=>{
 const expected={outcome:'JOINT_CASH_HELD_PENDING'};
 assert.deepEqual(run(read=>read(()=>expected),()=>assert.fail()),expected);
});
}
{
const check=value=>clone(ctx._checkJointBoundary734_(value));
const h=c=>c.repeat(64), d='2026-12-17',g8={generation:8,sha:h('8')},g9={generation:9,sha:h('9')};
const t=s=>Date.parse(s+'+09:00'), v=()=>({ledger:h('a'),fundUnits:h('b'),referenceData:h('c')});
const p=()=>({date:d,now:t('2026-12-18T10:20:00'),
 oldClose:{verified:true,date:d,source:g8,archiveSha:h('1'),witnessSha:h('2'),components:v(),capturedAt:t('2026-12-17T22:29:00'),lastAt:t('2026-12-17T23:30:00'),coveredThrough:t('2026-12-17T23:48:00')},
 previousPublication:{date:'2026-12-16',state:'VERIFIED_READBACK',from:g8,to:g9,publicationSha:h('3'),rowsSha:h('4'),
 committedAt:t('2026-12-17T23:31:00'),verifiedAt:t('2026-12-17T23:32:14'),before:v(),after:v()},
 newBoundary:{verified:true,date:d,source:g9,triggerVerified:true,mode:'CONFIRMED',witnessSha:h('5'),components:v(),
 startAt:t('2026-12-17T23:34:00'),observedAt:t('2026-12-18T00:04:00'),coveredThrough:t('2026-12-18T00:20:00')}});
test('independently witnessed bridge produces evidence only',()=>{const out=check(p());assert.equal(out.verified,true);assert.equal(out.publicationAuthorized,false);});
for(const [label,mut,reason] of [
 ['no midnight witness',x=>x.newBoundary.verified=false,'UNVERIFIED_EVIDENCE'],
 ['coverage gap',x=>x.oldClose.coveredThrough=t('2026-12-17T23:33:30'),'TIME_GAP'],
 ['publication uncertain',x=>x.previousPublication.state='STARTED','UNVERIFIED_EVIDENCE'],
 ['late first verified lease',x=>x.newBoundary.startAt=t('2026-12-18T00:02:00'),'TIME_GAP'],
 ['archive digest mismatch',x=>x.oldClose.components.ledger=h('f'),'NONMARKET_CHANGED'],
 ['reference table changed',x=>x.previousPublication.after.referenceData=h('d'),'NONMARKET_CHANGED'],
 ['skip one generation',x=>{x.previousPublication.to={generation:10,sha:h('d')};x.newBoundary.source=x.previousPublication.to;},'SOURCE_CHAIN'],
 ['wrong provider project classed unverified',x=>x.newBoundary.triggerVerified=false,'UNVERIFIED_EVIDENCE'],
 ['wrong publication day',x=>x.previousPublication.date=d,'DATE'],
 ['now cannot precede witnessed time',x=>x.now=t('2026-12-18T00:03:00'),'TIME_GAP'],
])test(label,()=>{const x=p();mut(x);const o=check(x);assert.equal(o.verified,false);assert.equal(o.reason,reason);});
}

test('exact Dec17 anchor uses the archived original and actual predecessor journal, not a fabricated midnight flag',()=>{
 const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'), local=vm.createContext({});
 vm.runInContext(read('independent-writer-gate')+'\n'+read('confirmed-input-manifest')+'\n'+read('confirmed-source-publication')+'\n'+read('confirmed-exact-dec17-publication-binding'),local);
 const target='2026-12-17',previous='2026-12-16',cfg={epoch:'synthetic',projectId:'test-project',cloudAppId:'test-app',packageSha:hash('package')};
 const old=fixture().initial, current=clone(old);current.generation++;
 const from=manifest(old).source,to=manifest(current).source,controlSha=hash('control'),previousRows=[[previous,'verified row']];
 const journal={state:'VERIFIED_READBACK',publicationSha:hash('verified publication'),verifiedAt:Date.parse('2026-12-17T23:32:14+09:00'),
  intent:{date:previous,expectedSource:from,nextSource:to,impacts:[{date:previous,rowsSha:hash(canonical(previousRows))}]}};
 const oldInput=canonical({epoch:cfg.epoch,kind:'input',value:old}),inputRef={sha:hash(oldInput)};
 const payload={epoch:cfg.epoch,current:{input:inputRef},objects:[{ref:inputRef,text:oldInput}]};
 const archiveSha=hash(canonical(payload)),archiveRef={sha:archiveSha,id:'test backup',name:'immutable-backup'};
 const archive={source:from,date:target,capturedAt:Date.parse('2026-12-17T22:27:00+09:00'),inputObjectSha:inputRef.sha,archiveRef};
 const root='confirmed_install_'+cfg.epoch+'_',p={};let now=Date.parse('2026-12-18T18:25:00+09:00');
 const plan={...cfg,kind:'market-source-plan',scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,
  expiresAt:Date.parse('2026-12-18T23:59:00+09:00'),jobs:[{kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDayStatus:'OPEN',targetDate:target,runDate:target}]};
 const planText=JSON.stringify(plan),planSha=hash(planText),planRef={id:'plan-record-123456789',name:'portfolio-owner-'+cfg.epoch+'-market-source-plan-'+planSha+'.json',sha:planSha};
 p[root+'control_ref']=JSON.stringify({sha:controlSha});p[root+'market_source_plan_ref']=JSON.stringify(planRef);
 p[root+'joint_market734_'+previous]=JSON.stringify(journal);p[root+'joint_auto_closeout_'+target]=JSON.stringify(archive);
 const env={get:k=>p[k]??null,hash,now:()=>now,projectId:()=>cfg.projectId,readAppData:()=>({name:planRef.name,text:planText})};
 const a={io:{lock:fn=>fn(),readState:()=>({rows:previousRows})}};
 const verified=()=>local._verifiedJointRecoveryPredecessor734_(env,cfg,a,{sha:controlSha},{prior:current,dates:[previous]},target);
 const authority={pending:false,singleWriter:true,priorAttempt:'NOT_STARTED',controlSha};
 let backupText=JSON.stringify({archiveSha,payload});
 const backup={read:()=>({name:archiveRef.name,text:backupText})};
 const open=(direct,v=verified(),state=authority)=>local._openJointGenerationRebind734_(env,cfg,current,target,backup,state,to,v,direct);
 assert.equal(open(false),null,'normal scheduler still needs midnight witness');
 const good=open(true);
 assert.equal(good.anchor.mode,'EXACT_DEC17_ARCHIVE_REPLAY_734');
 assert.equal(good.anchor.previousDate,previous);
 assert.equal(good.seal,null);
 assert.equal(good.anchor.witnessSha,undefined);
 assert.equal(good.stable(),true);
 now=Date.parse('2026-12-20T07:00:00+09:00');
 const permit={scope:'OWNER_EXACT_DEC17_BACKUP_RECOVERY_734',mode:'INSPECT',ownerApproved:true,date:target,expectedSource:to,planRef,expiresAt:now+30000};
 delete p[root+'market_source_plan_ref'];
 const openArchived=(approval,direct=true)=>local._openJointGenerationRebind734_(env,cfg,current,target,backup,authority,to,verified(),direct,approval);
 assert.equal(open(true),null,'the default path does not substitute a historical plan');
 const recovered=openArchived(permit);
 assert.equal(recovered.planRef.sha,planRef.sha);
 assert.equal(recovered.archivedPlan.expiresAt,plan.expiresAt);
 assert.equal(recovered.stable(),true);
 assert.equal(openArchived(permit,false),null);
 assert.equal(openArchived({...permit,mode:'EXECUTE'}),null);
 assert.equal(openArchived({...permit,expiresAt:now}),null);
 const basis=hash('sealed basis'),impact=hash('sealed rows'),seal={sha:hash('sealed review')},
  manifestRef={sha:hash('verified manifest')},financialRef={sha:hash('verified financial')};
 const historical={status:'BACKUP_ONLY_STARTED',date:target,expectedSource:to,financialBasisSha:basis,
  impactSha:impact,backupOnlyReceipt:'issue734-comment-7000111'};
 const key=root+'joint_dec17_backup_basis_'+basis;
 p[key]=JSON.stringify(historical);
 const completed={status:'VERIFIED_ARCHIVAL_BACKUP_ONLY',startedSha:hash(p[key]),sealRef:seal,
  refs:{manifest:manifestRef,financial:financialRef}};
 p[key+'_archived_completion']=JSON.stringify(completed);
 const typed={scope:'OWNER_EXACT_DEC17_PUBLICATION_ARCHIVE_READ_734',manualOnly:true,ownerApproved:true,date:target,
  approvalReceipt:'issue734-comment-7000222',approvedAt:now,expiresAt:now+30000,expectedSource:to,planRef,planSha:planRef.sha,
  financialBasisSha:basis,impactSha:impact,backupSealRef:seal,backupManifestRef:manifestRef,financialArchiveRef:financialRef};
 for(const ctx of [typed,{...typed,scope:'OWNER_EXACT_DEC17_MANUAL_PUBLICATION_734'}]){
  const recovered=openArchived(ctx);
  assert.equal(recovered?.anchor.mode,'EXACT_DEC17_ARCHIVE_REPLAY_734');
  assert.equal(recovered?.stable(),true);
  for(const invalid of [{scope:'WRONG'},{ownerApproved:false},{approvalReceipt:historical.backupOnlyReceipt},
   {backupManifestRef:{sha:hash('other manifest')}},{planSha:hash('other plan')},{expectedSource:from},{expiresAt:now}]){
   assert.equal(openArchived({...ctx,...invalid}),null);
  }
  p[key+'_archived_completion']=JSON.stringify({...completed,status:'UNVERIFIED'});
  assert.equal(recovered.stable(),false);
  assert.equal(openArchived(ctx),null);
  p[key+'_archived_completion']=JSON.stringify(completed);
 }
 now=permit.expiresAt;assert.equal(recovered.stable(),false);
 now=Date.parse('2026-12-18T18:25:00+09:00');p[root+'market_source_plan_ref']=JSON.stringify(planRef);
 assert.equal(open(true,null),null);
 assert.equal(open(true,verified(),{...authority,priorAttempt:'UNCERTAIN'}),null);
 p[root+'joint_market734_'+previous]=JSON.stringify({...journal,state:'STARTED'});
 assert.equal(good.stable(),false);
 assert.equal(open(true),null);
 p[root+'joint_market734_'+previous]=JSON.stringify(journal);
 previousRows[0][1]='unexpected changed stored row';assert.equal(open(true),null);
 previousRows[0][1]='verified row';
 backupText=JSON.stringify({archiveSha,payload:{...payload,corrupted:true}});assert.equal(open(true),null);
 assert.equal(Object.hasOwn(p,root+'joint_auto_closeout_'+target+'_continuity'),false);
});

test('direct evidence permits only an exact-date six-input preview and fails closed on drift',()=>{
 const f=fixture(),prior=clone(f.initial),target='2026-12-17',controlSha=hash('active control');
 const prices=prior.inputs.closingPrices;prices.asOf='2026-12-16';prices.marketDates.US='2026-12-16';
 prices.data.push(['2026-12-16','NVDA','US stock',6,'','NH_CLOSE']);prices.contentSha=hash(canonical(prices.data));
 const source=manifest(prior).source;
 const mode='EXACT_DEC17_ARCHIVE_REPLAY_734',basis=hash('verified archive inputs');
 const anchor={mode,previousDate:'2026-12-16',currentSource:source,oldSource:{sourceGeneration:source.sourceGeneration-1,manifestSha:hash('old')},
  archiveBasisSha:basis,publicationSha:hash('pub'),predecessorRowsSha:hash('stored rows')};
 const proof={verified:true,mode,date:target,proofSha:hash(canonical(anchor)),archiveSha:hash('archive'),source,controlSha};
 const d={date:target,source,missing:[],refs:[
  {kind:'closingPrices',ref:{sha:hash('close')},rows:[[target,'005930','Domestic',125,'','NH_CLOSE']],sourceRebinding:anchor},
  {kind:'F00001',ref:{sha:hash('nav1')},rows:[],unchanged:true},
  {kind:'F00002',ref:{sha:hash('nav2')},rows:[],unchanged:true}]};
 for(const r of d.refs)r.rowsSha=hash(canonical(r.rows));
 const keys=['ledger','fundUnits','referenceData'],continuity={date:target,source,archiveRef:{sha:proof.archiveSha},
  sourceRebinding:anchor,originalSource:anchor.oldSource,components:Object.fromEntries(keys.map(k=>[k,{sha:prior.inputs[k].contentSha}]))};
 const fx=prior.inputs.fx.data.concat([[target,'USD',1410,'synthetic-official-fx','MAR']]);
 const p={date:target,source,missing:[],continuity,components:{...Object.fromEntries(keys.map(k=>[k,{status:'UNCHANGED_VERIFIED',data:prior.inputs[k].data,contentSha:prior.inputs[k].contentSha,sourceRebinding:anchor}])),
  fx:{status:'CHANGED_VERIFIED',data:fx,sourceRebinding:anchor,proof:{retainedFxRef:{sha:hash('fx')},data:fx,evidence:{origin:prior.inputs.fx.origin,marketDates:{FX:target}}}}}};
 let authority={source,controlSha,pending:false,singleWriter:true,priorAttempt:'NOT_STARTED',snapshotDates:['2026-12-16']};
 const env={hash,now:()=>Date.parse('2026-12-18T18:50:00+09:00')};
 const io={inspect:()=>authority,exactDec17ArchiveReplay:true,verifyCloseoutContinuity:()=>proof,calculate:ctx._makeConfirmedFinancialCalculator_()};
 const go=(extra={})=>ctx._prepareJointScheduledCashCandidate734_(env,{},prior,target,{}, {...io,...extra},()=>d,()=>p);
 const result=go();
 assert.equal(result.outcome,'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED');assert.equal(result.publicationAuthorized,false);
 assert.equal(result.continuity.coveredThrough,undefined);assert.equal(Object.keys(result.proofs).length,6);
 assert.equal(go({exactDec17ArchiveReplay:false}).missing[0].reason,'EXACT_ARCHIVE_REPLAY_UNVERIFIED');
 assert.equal(go({verifyCloseoutContinuity:()=>({...proof,coveredThrough:env.now()})}).missing[0].reason,'EXACT_ARCHIVE_REPLAY_UNVERIFIED');
 p.components.fundUnits.sourceRebinding={...anchor,archiveBasisSha:hash('unrelated')};
 assert.equal(go().missing[0].reason,'EXACT_ARCHIVE_REPLAY_UNVERIFIED');
 p.components.fundUnits.sourceRebinding=anchor;
 d.missing=[{kind:'F00001',reason:'SOURCE_RECEIPT_MISSING'}];assert.equal(go().missing[0].reason,'SOURCE_RECEIPT_MISSING');d.missing=[];
 authority={...authority,priorAttempt:'UNCERTAIN'};assert.throws(go,/FENCE/);
 assert.equal(f.writes(),0);
});

test('the old scheduled policy cannot substitute for separate owner approval of an exact Dec17 write',()=>{
 const cfg={epoch:'synthetic',projectId:'isolated',cloudAppId:'test-app',packageSha:hash('package')};
 const now=Date.parse('2026-12-18T18:40:00+09:00');
 const proposal={date:'2026-12-17',policySha:hash('policy'),controlSha:hash('control'),candidateSha:hash('candidate'),impactSha:hash('impact'),expectedSource:{sourceGeneration:9,manifestSha:hash('active')}};
 const policy={ref:{sha:proposal.policySha},body:{expiresAt:now+300000}};
 const kind='joint-dec17-execution-approval-734',body={...cfg,...proposal,kind,scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_WRITE_734',ownerApproved:true,
  approvalReceipt:'issue734-comment-1234567890',approvedAt:now-10,expiresAt:now+100000};
 const invoke=(v=body,expected=proposal,at=now,active=true)=>{
  const text=JSON.stringify(v),sha=hash(text),ref={sha,id:'signed-owner-approval-test',name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'};
  const env={hash,now:()=>now,readAppData:()=>({name:ref.name,text})};
  return ctx._verifyExactDec17ExecutionApproval734_(env,cfg,ref,expected,at,policy,active);
 };
 assert.equal(invoke(),true);
 for(const bad of [{ownerApproved:false},{approvalReceipt:'old policy'},{date:'2026-12-18'},{expiresAt:now-1},
  {controlSha:hash('another')},{approvedAt:now+1},{expectedSource:{...proposal.expectedSource,sourceGeneration:10}}])
  assert.throws(()=>invoke({...body,...bad}),/JOINT_DEC17_EXECUTION_APPROVAL/);
 const request={scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_734',mode:'EXECUTE',date:proposal.date,expectedSource:proposal.expectedSource,
  policySha:proposal.policySha,controlSha:proposal.controlSha,evidenceSha:proposal.candidateSha,impactSha:proposal.impactSha};
 const state={pending:false,source:proposal.expectedSource},ctl={sha:proposal.controlSha};
 assert.throws(()=>ctx._assertManualJointDec17Request734_(request,now,state,ctl,policy),/OWNER_SCOPE/);
 assert.doesNotThrow(()=>ctx._assertManualJointDec17Request734_({...request,mode:'INSPECT'},now,state,ctl,policy));
});

for(const surface of ['prototype','pilot','operating-pilot'])test('exact Dec17 preview and execute share the existing guarded Writer handoff ('+surface+')',()=>{
 const day='2026-12-17',scope='OWNER_EXACT_DEC17_ARCHIVE_REPLAY_734',mode='EXACT_DEC17_ARCHIVE_REPLAY_734';
 const now=Date.parse('2026-12-18T18:45:00+09:00'),cfg={epoch:'synthetic',projectId:'project'};
 const controlSha=hash('active control'),policySha=hash('existing policy'),evidenceSha=hash('exact data proof'),impactSha=hash('exact impact');
 const source={sourceGeneration:9,manifestSha:hash('verified current')},approval={sha:hash('separate owner approval')};
 const policy={ref:{sha:policySha},body:{expiresAt:now+3600000}};
 let state=null,stages=0,handoffs=0,asOwner=true,ready=true,natural=false,supplement=false,expectedArchive=null;
 const props=k=>k==='confirmed_install_config_v1'?JSON.stringify(cfg):k.endsWith('control_ref')?JSON.stringify({sha:controlSha}):
   k.endsWith('market_source_plan_ref')?'{}':k.endsWith('joint_market734_'+day)&&state!==null?JSON.stringify(state):null;
 const local=vm.createContext({_confirmedInputCanonical_:canonical,
  _ownerControlRecordGasEnv1680_:()=>({projectId:()=>cfg.projectId,now:()=>now,withUserLock:fn=>fn(),get:props,hash}),
  _makeConfirmedInstalledOwnerPorts_:()=>({ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({
   ownerVerified:asOwner,routeActive:true,newWritersOpen:true,legacyExcluded:true}),openExternalBackup:()=>({}),readBackupPolicy:()=>({})},
   operatingIo:{readOwnerCredential:()=>({})}}),
  _openConfirmedPortfolioGasRuntime_:()=>({}),_makeConfirmedInputAuthority_:()=>({inspect:()=>({source,pending:false}),io:{}}),_confirmedInputGasPort_:()=>({}),
  _confirmExistingSnapshotTrigger_:()=>{natural=true;},fixtureImpact:()=>true,
  fixturePolicy:()=>policy,fixtureOutstanding:()=>state?[day]:[],fixtureRecord:()=>({}),fixtureDue:()=>[day],
  fixtureCandidate:(_e,_c,_a,_ctl,date,_backup,_review,v)=>{
   if(natural){assert.ok(!v?.exactDec17ArchiveReplay);return {outcome:'HELD',missing:[]};}
   assert.equal(v.exactDec17ArchiveReplay,true);
   if(expectedArchive)assert.equal(v.dec17PublicationArchiveRead,expectedArchive);
   else assert.equal(v.dec17PublicationArchiveRead,undefined);
   return ready?{outcome:'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED',date,controlSha,source,evidenceSha,impactSha,continuity:{mode},archiveSupplementPreviewOnly:supplement}:{outcome:'HELD',missing:[{kind:'F00001',reason:'SOURCE_RECEIPT_MISSING'}]};
  },
  fixtureStage:(_e,_c,p,candidate)=>{assert.equal(p.executionApprovalRef.sha,approval.sha);assert.equal(candidate.date,day);stages++;return {intent:{date:day}};},
  fixtureOutcome:(d,intent)=>{assert.equal(d,day);assert.equal(intent.date,day);handoffs++;return {outcome:'SYNTHETIC_EXISTING_WRITER_HANDOFF'};}});
 const get=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
 const overlay=surface==='operating-pilot'?get('confirmed-joint-recovery-operating-dec17'):
  surface==='pilot'?get('confirmed-joint-recovery-pilot'):'';
 vm.runInContext(get('confirmed-source-publication')+'\n'+overlay+
  '\n_dec18VerifyCurrentImpact734_=fixtureImpact;_jointCashPolicy734_=fixturePolicy;_jointOutstandingCashDates734_=fixtureOutstanding;'+
  '_readJointCashRecord734_=fixtureRecord;_jointDuePilotCashDates734_=fixtureDue;_prepareJointScheduledLiveCandidate734_=fixtureCandidate;'+
  '_stageJointCashScheduledReview734_=fixtureStage;_runJointScheduledOutcome734_=fixtureOutcome;',local);
 const inspect=()=>local._ownerResumeExactDec17JointGas734_({scope,date:day,mode:'INSPECT'});
 const execute=(patch={})=>local._ownerResumeExactDec17JointGas734_({scope,date:day,mode:'EXECUTE',expectedSource:source,
  controlSha,policySha,evidenceSha,impactSha,executionApprovalRef:approval,...patch});
 asOwner=false;assert.throws(inspect,/CLOCK_FENCE/);asOwner=true;
 assert.equal(inspect().outcome,'JOINT_DEC17_VERIFIED_CANDIDATE_NO_WRITE');
 assert.equal(execute({impactSha:hash('changed')}).outcome,'JOINT_DEC17_EVIDENCE_CHANGED_NO_WRITE');
 assert.throws(()=>execute({executionApprovalRef:null}),/OWNER_SCOPE/);
 ready=false;assert.equal(execute().outcome,'JOINT_CASH_EVIDENCE_HELD');ready=true;
 state={state:'STARTED'};assert.equal(execute().outcome,'JOINT_DEC17_SEQUENCE_HELD');state=null;
 assert.equal(local._ownerExecuteJointScheduledCashGas734_('runPortfolioMorningKrxBackfill0845',{}).outcome,'JOINT_CASH_EVIDENCE_HELD');natural=false;
 if(surface!=='pilot'){
  supplement=true;assert.equal(inspect().archiveSupplementPreviewOnly,true);
  assert.equal(execute().outcome,'JOINT_DEC17_ARCHIVE_BACKUP_ADMISSION_REQUIRED_NO_WRITE');supplement=false;
 }
 assert.equal(stages,0);assert.equal(handoffs,0);
 assert.equal(execute().outcome,'SYNTHETIC_EXISTING_WRITER_HANDOFF');assert.equal(stages,1);assert.equal(handoffs,1);
 if(surface==='pilot')return; // Frozen pilot cannot interpret PREPARE_SEAL.
 const refs={manifest:{sha:hash('verified manifest')},financial:{sha:hash('actual current archive')}};
 let prepares=0,verified=0;
 local._makeExactDec17SealBackupPorts734_=()=>({verifiedOwnerTransport:true});
 local._prepareExactDec17SealBackup734_=(_env,_cfg,req,p,_currentPolicy,ports)=>{
  assert.equal(req.mode,'PREPARE_SEAL');assert.equal(req.executionApprovalRef,undefined);
  assert.equal(p.archiveSupplementPreviewOnly,true);assert.equal(ports.verifiedOwnerTransport,true);
  prepares++;return {outcome:'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE'};
 };
 local._verifyExactDec17ExternalSealGas734_=(_env,_cfg,_auth,_expected,_ports,_backup,req,p,given)=>{
  assert.equal(req.mode,'EXECUTE');assert.equal(req.executionApprovalRef.sha,approval.sha);
  assert.equal(p.archiveSupplementPreviewOnly,true);verified++;
  return given.manifest?.sha===refs.manifest.sha&&given.financial?.sha===refs.financial.sha?
   {outcome:'JOINT_DEC17_ARCHIVED_PRECHECK_VERIFIED_NO_WRITE',source,controlSha,executionApprovalSha:approval.sha,
    manifestSha:refs.manifest.sha,financialArchiveSha:refs.financial.sha,candidateSha:evidenceSha,impactSha}:null;
 };
 supplement=true;
 assert.equal(execute({mode:'PREPARE_SEAL',executionApprovalRef:undefined,backupOnlyReceipt:'issue734-comment-12345678'}).outcome,
  'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE');
 assert.equal(prepares,1);assert.equal(stages,1);assert.equal(handoffs,1);
 const financialBasisSha=hash('stable financial basis');
 const prepareBasis={mode:'PREPARE_SEAL',executionApprovalRef:undefined,backupOnlyReceipt:'issue734-comment-12345678',
  financialBasisSha,evidenceSha:hash('prior control candidate'),controlSha:hash('prior control')};
 assert.equal(execute(prepareBasis).outcome,'JOINT_DEC17_ARCHIVE_BACKUP_ADMISSION_REQUIRED_NO_WRITE');
 assert.equal(prepares,1);
 local._exactDec17FinancialBasis734_=()=>financialBasisSha;
 local._bindExactDec17BackupRequest734_=()=>{throw Error('The adapter, not the route, validates the basis');};
 assert.equal(inspect().financialBasisSha,financialBasisSha);
 assert.equal(execute(prepareBasis).outcome,'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE');
 assert.equal(prepares,2);assert.equal(stages,1);assert.equal(handoffs,1);
 assert.throws(()=>execute({financialBasisSha,controlSha:prepareBasis.controlSha}),/OWNER_SCOPE/);
 assert.equal(execute({sealRefs:{manifest:{sha:hash('wrong external manifest')},financial:refs.financial}}).outcome,
  'JOINT_DEC17_ARCHIVE_BACKUP_ADMISSION_REQUIRED_NO_WRITE');
 assert.equal(verified,1);assert.equal(handoffs,1);
 assert.equal(execute({sealRefs:refs}).outcome,'SYNTHETIC_EXISTING_WRITER_HANDOFF');
 assert.equal(verified,2);assert.equal(stages,2);assert.equal(handoffs,2);

 if(surface==='operating-pilot'){
  const freshRef={sha:hash('separate fresh policy'),name:'portfolio-owner-'+cfg.epoch+'-joint-dec17-manual-publication-policy-734-fixture'},
   fresh={...policy,ref:freshRef,body:{...policy.body,planRef:{sha:hash('retained plan')}}};
  expectedArchive=fresh.body;
  const patch={freshDec17PublicationRef:freshRef,policySha:freshRef.sha,sealRefs:refs};
  local._jointCashPolicy734_=()=>{throw Error('EXPIRED_PILOT_MUST_NOT_RUN');};
  let admitted=false,calls=0;
  local._readDec17FreshManualPolicy734_=(_env,_cfg,ref,approvalRef,_at,active)=>{
   assert.equal(ref.sha,freshRef.sha);assert.equal(approvalRef.sha,approval.sha);assert.equal(active,true);return fresh;
  };
  local._verifyDec17FreshPublicationAdmission734_=(_env,_cfg,_a,_ctl,_b,_f,_p,request)=>{
   assert.equal(request.freshDec17PublicationRef.sha,freshRef.sha);calls++;return admitted?{verified:true}:null;
  };
  assert.throws(()=>execute({...patch,mode:'INSPECT'}),/MANUAL_PUBLICATION_ROUTE/);
  assert.throws(()=>execute({...patch,date:'2026-12-18'}),/MANUAL_PUBLICATION_ROUTE/);
  assert.throws(()=>local._ownerExecuteJointScheduledCashGas734_('runPortfolioMorningKrxBackfill0845',{},{
   ...patch,scope,date:day,mode:'EXECUTE',executionApprovalRef:approval}),/MANUAL_PUBLICATION_ROUTE/);
  assert.equal(execute(patch).outcome,'JOINT_DEC17_ARCHIVE_BACKUP_ADMISSION_REQUIRED_NO_WRITE');
  assert.equal(calls,1);assert.equal(stages,2);assert.equal(handoffs,2);
  admitted=true;assert.equal(execute(patch).outcome,'SYNTHETIC_EXISTING_WRITER_HANDOFF');
  assert.equal(calls,2);assert.equal(stages,3);assert.equal(handoffs,3);
  const replayPorts=local._makeConfirmedInstalledOwnerPorts_();
  const review={data:{},evidence:{},policyApproval:{date:day,lane:mode,policyRef:freshRef,executionApprovalRef:approval,
   candidateSha:evidenceSha,impactSha,expectedSource:source,nextSource:source,controlSha,archiveSealRefs:refs,archiveProofSha:hash('archive proof')}};
  local._prepareJointScheduledLiveCandidate734_=(_e,_c,_a,_ctl,d,_backup,reviewSha,p)=>{
   assert.equal(d,day);assert.equal(reviewSha,'replay fixture');assert.equal(p.dec17PublicationArchiveRead,expectedArchive);
   return {outcome:'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED',evidenceSha,impactSha,nextSource:source,data:{},evidence:{},
    archiveSupplementPreviewOnly:supplement,continuity:{mode,proofSha:review.policyApproval.archiveProofSha}};
  };
  local._verifyDec17FreshPublicationAdmission734_=(_env,_cfg,_a,_ctl,_b,fence,_ports,request,_p,p,ref)=>{
   assert.equal(p,fresh);assert.equal(ref.sha,'replay fixture');assert.equal(request.executionApprovalRef,approval);
   return fence(()=>admitted);
  };
  const replay=()=>local._verifyJointCashActiveReplay734_({now:()=>now},cfg,{}, {sha:controlSha},review,{sha:'replay fixture'},replayPorts);
  assert.equal(replay().evidenceSha,evidenceSha);
  admitted=false;assert.throws(replay,/ARCHIVE_BACKUP_ADMISSION_REQUIRED/);
  supplement=false;assert.throws(replay,/MANUAL_ARCHIVE_REQUIRED/);
  assert.equal(stages,3);assert.equal(handoffs,3);
 }
});

test('operating pilot overlay explicitly retains the existing bounded pre-admission retry and does not load year-end dependencies',()=>{
 const text=readFileSync(new URL('./confirmed-joint-recovery-operating-dec17.gs.txt',import.meta.url),'utf8');
 assert.doesNotMatch(text,/_jointYearEnd|_prepareJointYearEnd|_jointOutstandingCashDates/);
 assert.match(text,/readBeforeAnyWrite\(\(\)=>a\.inspect\(\)\)/);
 assert.match(text,/return manual \? preflight\(fn=>fn\(\)\) : _retryJointInitialAuthority734_\(preflight/);
 assert.doesNotMatch(text,/ScriptApp\.newTrigger|deleteTrigger/);
});

test('exact Dec17 retained Hanwha is read from its immutable archive without replacing the failed observation',()=>{
 const day='2026-12-17',mode='EXACT_DEC17_ARCHIVE_REPLAY_734',cfg={epoch:'test-epoch-734',projectId:'test-project'};
 const source={sourceGeneration:9,manifestSha:hash('current')},planRef={sha:hash('plan')},failureRef={sha:hash('failed')};
 const job={kind:'NAV',code:'F00001',from:day,to:day,handler:'runPortfolioMorningKrxBackfill0845',runDate:'2026-12-18',
  runDayStatus:'OPEN',closed:[],calendarEvidenceSha:hash('calendar')};
 const spec={kind:'NAV',code:'F00001',from:day,to:day};
 const rawSha='80c909f12349e91ccb1494afe05e0251a078e867cddbe7c64c72c2110cf609ec';
 const body=JSON.parse(readFileSync(new URL('./owner-retained-hanwha-dec17.gs.txt',import.meta.url),'utf8')
   .match(/^ const raw=(".*");$/m)[1]);
 assert.equal(hash(body),rawSha);
 const raw={scope:'RETAINED_PUBLIC_RAW_ONLY_NO_PUBLICATION_734',targetDate:day,provider:'HANWHA_2045_CRPE',classId:'008942',
  sourceUrl:'https://www.hanwhafund.co.kr/api/fund/dailyPrice',rawSha,raw:body,publicationAuthorized:false,sourceEvidenceVerified:false};
 const failRecord={outcome:'PROVIDER_UNAVAILABLE',result:{outcome:'PROVIDER_UNAVAILABLE'},scope:'SOURCE_COLLECTION_ONLY',
  confirmed:false,sourceEvidenceVerified:false,source,job:spec,jobSha:hash(canonical(spec)),planSha:planRef.sha,
  observedAt:Date.parse('2026-12-18T08:45:00+09:00')};
 const core=vm.createContext({_confirmedInputCanonical_:canonical,_confirmedInputManifest_:()=>({source}),
   _readJointCashRecord734_(_env,_cfg,ref,kind){
    if(kind==='market-source-plan'){assert.equal(ref.sha,planRef.sha);return {jobs:[job]};}
    if(kind==='market-source-result'){assert.equal(ref.sha,failureRef.sha);return failRecord;}
    assert.equal(kind,'retained-hanwha-dec17-original-raw-734');assert.equal(ref.sha,'759d274072027226cf17dd2a7c945b38b5e11d9f30e16f55de3685136021d283');
    assert.equal(ref.id,'test-retained-nav-receipt');return raw;
   },
   _normalizeIndependentNavExtract734_(_prior,r){
    assert.deepEqual(clone(r.rows),[{date:day,effectiveDate:day,nav:1793.31}]);
    return {rows:[[day,'F00001','Fund',1793.31,day,100,179,'','HANWHA_2045_CRPE']],identical:[],rowsSha:hash('rows')};
   }});
 const script=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 const get=n=>script.match(new RegExp('^function '+n+'\\([^\\n]*\\)\\{\\n[\\s\\S]*?^\\}','m'))[0];
 vm.runInContext(get('_readRetainedDec17HanwhaJoint734_'),core);
 let founds=1,stable=true,drift=false,reads=0;
 const env={hash,projectId:()=>cfg.projectId,now:()=>Date.parse('2026-12-18T18:00:00+09:00'),
  get(k){assert.equal(k,'confirmed_install_test-epoch-734_market_source_'+hash(canonical(spec)));return drift&&reads++%2===1?null:JSON.stringify(failureRef);},
  find(n){assert.match(n,/retained-hanwha-dec17-original-raw-734-759d274072027226/);return Array.from({length:founds},()=>({id:'test-retained-nav-receipt'}));},
  create(){throw Error('MUST_NOT_WRITE');},set(){throw Error('MUST_NOT_WRITE');}};
 const args=()=>core._readRetainedDec17HanwhaJoint734_(env,cfg,{},day,{planRef,anchor:{date:day,mode,planSha:planRef.sha,currentSource:source},stable:()=>stable},true);
 const cooked=args();
 assert.equal(cooked.archiveSupplementPreviewOnly,true);
 assert.equal(cooked.observedAt,null);
 assert.equal(cooked.sourceRebinding.rejectedScheduledReceiptSha,failureRef.sha);
 for(const mutate of [()=>{founds=2;},()=>{founds=0;},()=>{raw.classId='wrong';},()=>{failRecord.outcome='NO_PUBLISHED_ROWS';},
  ()=>{failRecord.planSha=hash('other');},()=>{stable=false;},()=>{drift=true;} ]){
  founds=1;stable=true;drift=false;raw.classId='008942';failRecord.outcome='PROVIDER_UNAVAILABLE';failRecord.planSha=planRef.sha;
  mutate();assert.equal(args(),null);
 }
});

test('exact Dec17 rebinds only unchanged closeout objects and preserves independently verified current FX',()=>{
 const day='2026-12-17',kinds=['ledger','fundUnits','referenceData'],mode='EXACT_DEC17_ARCHIVE_REPLAY_734';
 const cfg={epoch:'test',projectId:'test-project'},now={sourceGeneration:9,manifestSha:hash('now')},
   old={sourceGeneration:8,manifestSha:hash('old')},fxRef={sha:hash('current exact FX')};
 const archive={archiveRef:{sha:hash('archive')},inputObjectSha:hash('input'),capturedAt:Date.parse(day+'T23:00:00+09:00')};
 const a={currentSource:now,oldSource:old,date:day,mode,archiveSha:archive.archiveRef.sha,archiveBasisSha:hash('archive proof')};
 const rows=Object.fromEntries(kinds.map(k=>[k,{data:[k],contentSha:hash(canonical([k])),asOf:day}]));
 const live={date:day,source:now,continuity:null,missing:kinds.map(kind=>({kind,reason:'CLOSEOUT_BASELINE_CHANGED'})),
   components:{fx:{status:'CHANGED_VERIFIED',data:[[day,'USD',1400]],proof:{targetDate:day,retainedFxRef:fxRef,
    historicalSource:now,evidence:{marketDates:{FX:day}}}}}};
 let pin={date:day,rawRef:fxRef,observedSource:now},drift=false,readCount=0,verifications=0;
 const core=vm.createContext({_confirmedInputCanonical_:canonical,_verifyJointCloseoutArchive734_(_cfg,g,_backup,_hash,prior,date,scheduled){
  assert.equal(g.expectedSource.manifestSha,old.manifestSha);assert.equal(prior.inputs.ledger.contentSha,rows.ledger.contentSha);
  assert.equal(date,day);assert.equal(scheduled,true);verifications++;return {source:old,archiveSha:a.archiveSha,components:g.components};
 }});
 const script=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 vm.runInContext(script.match(/^function _readJointCurrentFxArchive734_.*?^}/ms)[0],core);
 vm.runInContext(script.match(/^function _readExactDec17CloseoutWithCurrentFx734_\([^\n]*\)\{\n[\s\S]*?^\}/m)[0],core);
 const env={hash,get(k){assert.equal(k,'confirmed_install_test_joint_auto_kmb_'+day);return drift&&++readCount%2===0?null:JSON.stringify(pin);},
  set(){throw Error('MUST_NOT_WRITE');}};
 const go=(v=live,cur=rows,stable=true)=>core._readExactDec17CloseoutWithCurrentFx734_(env,cfg,{inputs:cur},day,
  {anchor:a,archive,archivePrior:{inputs:rows},stable:()=>stable},{},v);
 const seal={state:'MIDNIGHT_VERIFIED',witnessSha:hash('witness')};
 const rolling={anchor:{...a,mode:undefined,archiveBasisSha:undefined,witnessSha:hash(canonical(seal))},seal,
  archive,archivePrior:{inputs:rows},stable:()=>true};
 const readRolling=()=>core._readJointCurrentFxArchive734_(env,cfg,{inputs:rows},day,rolling,{},live);
 const bound=readRolling();assert.equal(bound.archiveSupplementPreviewOnly,undefined);
 assert.equal(bound.components.fx.proof,live.components.fx.proof);
 seal.witnessSha=hash('drift');assert.equal(readRolling(),null);assert.equal(verifications,1);
 const r=go();
 assert.equal(r.archiveSupplementPreviewOnly,true);assert.equal(r.missing.length,0);assert.equal(verifications,2);
 assert.equal(r.components.fx.proof,live.components.fx.proof);assert.equal(r.components.fx.sourceRebinding.basis,'EXISTING_CURRENT_GENERATION_EXACT_RECEIPT');
 assert.equal(r.continuity.originalSource.manifestSha,old.manifestSha);
 assert.equal(go({...live,missing:[...live.missing,{kind:'fx',reason:'SOURCE_REPLAY_REQUIRED'}]}),null);
 assert.equal(go(live,{...rows,ledger:{...rows.ledger,data:['different']}}),null);
 assert.equal(go(live,rows,false),null);
 pin={...pin,observedSource:old};assert.equal(go(),null);
 pin={...pin,observedSource:now};drift=true;assert.equal(go(),null);
});

for(const surface of ['prototype','operating-pilot'])test('fresh Dec17 permits cannot activate scheduled or financial execution ('+surface+')',()=>{
 const date='2026-12-17',scope='OWNER_EXACT_DEC17_ARCHIVE_REPLAY_734',kind='joint-dec17-backup-recovery-policy-734';
 const begin=Date.parse('2026-12-19T18:00:00+09:00'),until=begin+120000;
 const cfg={epoch:'policy-test',projectId:'project-exact',cloudAppId:'test-app',packageSha:hash('package')};
 const expectedSource={sourceGeneration:9,manifestSha:hash('original source')},controlSha=hash('live lease');
 const financialBasisSha=hash('current exact economic result'),impactSha=hash('calculated impact');
 const approvalReceipt='issue734-comment-1234567890';
 const planRef={id:'fictional-plan-734',sha:hash('plan')};
 const items=new Map();let now=begin,source=expectedSource,owner=true,pending=false,journal=null,uncertain=false;
 let prep=0,newPolicies=0,financialCalls=0,fences=0,candidateCalls=0,policyReads=0,allowDate=true,advanceAtCandidate=false,recordTitleOverride=null;
 const itemRef=(name,text)=>{const sha=hash(text),id='abcdefghijklmnop'+items.size;items.set(id,{name,text});return {id,name,sha};};
 const record=(body)=>{
  const text=JSON.stringify({...body,...cfg,kind}), sha=hash(text);
  return itemRef('portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',text);
 };
 const base={scope:'OWNER_EXACT_DEC17_BACKUP_RECOVERY_734',date,mode:'INSPECT',ownerApproved:true,approvalReceipt,
  approvedAt:begin,expiresAt:until,planRef,expectedSource};
 const find=name=>[...items].filter(([,f])=>f.name===name).map(([id])=>({id}));
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,withUserLock:fn=>fn(),find,
  readAppData:ref=>{policyReads++;assert.ok(items.has(ref.id));const f=items.get(ref.id);return recordTitleOverride?{...f,name:recordTitleOverride}:f;},
  create:(name,text)=>{newPolicies++;return itemRef(name,text);},
  get:key=>key==='confirmed_install_config_v1'?JSON.stringify(cfg):key.endsWith('control_ref')?JSON.stringify({sha:controlSha}):
   key.endsWith('joint_market734_'+date)?journal:key.includes('rolling734_')&&uncertain?JSON.stringify({state:'STARTED'}):null,
  set(){financialCalls++;throw Error('unexpected operational property write');}};
 const ctx=vm.createContext({_confirmedInputCanonical_:canonical,_ownerControlRecordGasEnv1680_:()=>env,
  _makeConfirmedInstalledOwnerPorts_:()=>({ownerIo:{withVerifiedReadFence:fn=>{fences++;return fn();},
   readOwnerControl:()=>({ownerVerified:owner,routeActive:true,newWritersOpen:true,legacyExcluded:true}),
   openExternalBackup:()=>({}),readBackupPolicy:()=>({})},operatingIo:{readOwnerCredential:()=>({})}}),
  _openConfirmedPortfolioGasRuntime_:()=>({}),_makeConfirmedInputAuthority_:()=>({inspect:()=>({source,pending})}),_confirmedInputGasPort_:()=>({}),
  _makeExactDec17SealBackupPorts734_:()=>({}),_exactDec17FinancialBasis734_:()=>financialBasisSha,_bindExactDec17BackupRequest734_:()=>null,
  fixtureOld:()=>null,fixtureOutstanding:()=>[],fixtureEnd:()=>null,fixtureDue:(_p,d)=>{
   assert.equal(d,'2026-12-18');return allowDate?[date]:[];},fixturePlan(){return {};},fixtureCalculate:(_e,_cfg,_a,_expected,d)=>{
   candidateCalls++;assert.equal(d,date);if(advanceAtCandidate)now=until;
   return {outcome:'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED',date,source,controlSha,impactSha,evidenceSha:hash('live evidence'),
    archiveSupplementPreviewOnly:true,continuity:{mode:'EXACT_DEC17_ARCHIVE_REPLAY_734'}};},
  fixtureFail(){financialCalls++;throw Error('financial path touched');},fixtureImpact:()=>true,
  _prepareExactDec17SealBackup734_:(_e,_cfg,v,_cand,p)=>{
   prep++;assert.equal(v.mode,'PREPARE_SEAL');assert.equal(v.financialBasisSha,financialBasisSha);
   assert.equal(p.exactDec17BackupRecovery,true);assert.equal(v.policySha,p.ref.sha);
   assert.equal(canonical(v.expectedSource),canonical(expectedSource));
   return {outcome:'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE'};}});
 const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
 vm.runInContext(read('confirmed-source-publication')+'\n'+(surface==='operating-pilot'?read('confirmed-joint-recovery-operating-dec17'):'')+
  '\nconst readRecordOriginal=_readJointCashRecord734_;'+
  '_readJointCashRecord734_=(e,c,r,k)=>k==="market-source-plan"?fixturePlan():readRecordOriginal(e,c,r,k);'+
  '_jointCashPolicy734_=fixtureOld;_jointYearEndPolicy734_=fixtureEnd;_jointOutstandingCashDates734_=fixtureOutstanding;'+
  '_jointDuePilotCashDates734_=fixtureDue;_prepareJointScheduledLiveCandidate734_=fixtureCalculate;'+
  '_stageJointCashScheduledReview734_=fixtureFail;_runJointScheduledOutcome734_=fixtureFail;_dec18VerifyCurrentImpact734_=fixtureImpact;',ctx);
 const inspectPolicy=ctx._ownerIssueExactDec17RecoveryPolicyGas734_(base);
 assert.equal(inspectPolicy.outcome,'JOINT_DEC17_RECOVERY_POLICY_ISSUED_NOT_EXECUTED');
 assert.equal(newPolicies,1);
 assert.equal(ctx._ownerIssueExactDec17RecoveryPolicyGas734_(base).ref.sha,inspectPolicy.ref.sha);
 assert.equal(newPolicies,1);
 const inspect={scope,date,mode:'INSPECT',recoveryPolicyRef:inspectPolicy.ref};
 const run=req=>ctx._ownerResumeExactDec17JointGas734_(req);
 assert.equal(run(inspect).financialBasisSha,financialBasisSha);
 if(surface==='operating-pilot'){
  const archivedManifestSha=hash('externally restored manifest');
  assert.throws(()=>run({...inspect,archivedManifestSha,recoveryPolicyRef:undefined}),/ARCHIVED_PREFLIGHT_ROUTE/);
  assert.throws(()=>run({...inspect,archivedManifestSha,mode:'EXECUTE'}),/ARCHIVED_PREFLIGHT_ROUTE/);
  assert.throws(()=>run({...inspect,archivedManifestSha,mode:'PREPARE_SEAL'}),/ARCHIVED_PREFLIGHT_ROUTE/);
  assert.equal(run({...inspect,archivedManifestSha}).outcome,'JOINT_DEC17_ARCHIVED_PREFLIGHT_NOT_INSTALLED_NO_WRITE');
  let checked=0;
  ctx._inspectExactDec17CompletedArchive734_=(_env,_cfg,candidate,manifest,expiresAt)=>{
   assert.equal(candidate.date,date);assert.equal(manifest,archivedManifestSha);assert.equal(expiresAt,until);
   checked++;return {outcome:'TEST_ARCHIVE_PREFLIGHT_NO_WRITE'};
  };
  assert.equal(run({...inspect,archivedManifestSha}).outcome,'TEST_ARCHIVE_PREFLIGHT_NO_WRITE');
  assert.equal(checked,1);assert.equal(financialCalls,0);assert.equal(prep,0);
 }

 const backupPolicy=ctx._ownerIssueExactDec17RecoveryPolicyGas734_({...base,mode:'PREPARE_SEAL',financialBasisSha,impactSha}).ref;
 const request={scope,date,mode:'PREPARE_SEAL',recoveryPolicyRef:backupPolicy,policySha:backupPolicy.sha,backupOnlyReceipt:approvalReceipt,
  financialBasisSha,impactSha};
 for(const claim of [{mode:'EXECUTE'},{executionApprovalRef:{sha:hash('approve')}},{sealRefs:{}},{resume:{}},{date:'2026-12-18'},
  {recoveryPolicyRef:inspectPolicy.ref},{financialBasisSha:hash('changed')},{impactSha:hash('wrong')},{backupOnlyReceipt:'issue734-comment-1234567891'}])
  assert.throws(()=>run({...request,...claim}),/RECOVERY_(ROUTE|REQUEST_SCOPE)/);
 assert.throws(()=>ctx._ownerExecuteJointScheduledCashGas734_('runPortfolioMorningKrxBackfill0845',{},inspect),/RECOVERY_ROUTE/);
 assert.equal(ctx._ownerExecuteJointScheduledCashGas734_('runPortfolioMorningKrxBackfill0845',{}),null);
 owner=false;assert.throws(()=>run(inspect),/CLOCK_FENCE/);assert.throws(()=>ctx._ownerIssueExactDec17RecoveryPolicyGas734_(base),/POLICY_FENCE/);owner=true;
 pending=true;assert.equal(run(inspect).outcome,'JOINT_CASH_HELD_PENDING');pending=false;
 source={...expectedSource,sourceGeneration:10};assert.throws(()=>run(inspect),/SOURCE_OR_WINDOW/);source=expectedSource;
 journal=JSON.stringify({state:'PERSISTED'});assert.equal(run(request).outcome,'JOINT_DEC17_SEQUENCE_HELD');journal=null;
 uncertain=true;assert.equal(run(request).outcome,'JOINT_CASH_HELD_INDEPENDENT_WRITE_UNCERTAIN');uncertain=false;
 allowDate=false;assert.throws(()=>run(inspect),/POLICY_SCOPE/);allowDate=true;
 recordTitleOverride='changed-title';assert.throws(()=>run(inspect),/EVIDENCE_DIGEST/);recordTitleOverride=null;
 for(const bad of [{ownerApproved:false},{expiresAt:begin+7*3600000},{approvedAt:begin-86400000},{date:'2026-12-18'},{mode:'EXECUTE'}])
  assert.throws(()=>run({...inspect,recoveryPolicyRef:record({...base,...bad})}),/POLICY_SCOPE/);
 now=until;assert.throws(()=>run(inspect),/POLICY_SCOPE/);now=begin;
 advanceAtCandidate=true;assert.equal(run(request).outcome,'JOINT_DEC17_RECOVERY_CANDIDATE_HELD_NO_WRITE');
 assert.equal(prep,0);advanceAtCandidate=false;now=begin;
 assert.equal(run({...request,expectedSource:{...expectedSource,sourceGeneration:8}}).outcome,'JOINT_DEC17_RECOVERY_SOURCE_CONFLICT_NO_WRITE');
 assert.equal(prep,0);
 assert.equal(run(request).outcome,'JOINT_DEC17_BACKUP_SEAL_VERIFIED_NO_FINANCIAL_WRITE');
 assert.equal(prep,1);assert.equal(financialCalls,0);assert.ok(fences>0&&policyReads>0&&candidateCalls>0);
});

test('verified Dec17 claim resumes evaluation/readback without another publication, with exact immutable review',()=>{
 const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
 const date='2026-12-17',now=Date.parse('2026-12-20T22:00:00+09:00');
 const from={sourceGeneration:9,manifestSha:hash('confirmed preceding financial input')};
 const to={sourceGeneration:10,manifestSha:hash('published confirmed input')};
 const policyRef={sha:hash('owner approved immutable manual policy')};
 const executionApprovalRef={sha:hash('owner approved execution binding')};
 const manifest={sha:hash('completed backup manifest')},financial={sha:hash('completed financial backup')};
 const bound={date,expiresAt:now+60000,controlSha:hash('active control'),candidateSha:hash('candidate evidence'),
  impactSha:hash('exact valuation rows'),expectedSource:from,backupManifestRef:manifest,financialArchiveRef:financial};
 const request={mode:'EXECUTE',date,controlSha:bound.controlSha,policySha:policyRef.sha,expectedSource:from,
  evidenceSha:bound.candidateSha,impactSha:bound.impactSha,executionApprovalRef,sealRefs:{manifest,financial}};
 const intent={date,policySha:policyRef.sha,reviewRef:{sha:hash('published review')},reviewSha:hash('published review'),
  evidenceSha:hash('joint evidence'),controlSha:bound.controlSha,expectedSource:from,nextSource:to,impacts:[{date,rowsSha:bound.impactSha}]};
 const proof={policyApproval:{date,policyRef,controlSha:bound.controlSha,candidateSha:bound.candidateSha,impactSha:bound.impactSha,
  expectedSource:from,nextSource:to,jointEvidenceRef:{sha:intent.evidenceSha},executionApprovalRef,archiveSealRefs:request.sealRefs}};
 let verify=0,publicationWrites=0,evaluations=0,tick=now,rowState='PENDING';
 const env={now:()=>tick};
 const local=vm.createContext({_confirmedInputCanonical_:canonical,readFixture:()=>proof,verifyFixture:()=>{verify++;return true;}});
 vm.runInContext(read('confirmed-source-publication')+'\n'+read('confirmed-joint-recovery-operating-dec17')+
  '\n_readJointCashRecord734_=readFixture;_verifyJointCashRecord734_=verifyFixture;',local);
 const ctl={sha:bound.controlSha},policy={ref:policyRef,body:bound},status={pending:false,singleWriter:true,source:to,controlSha:ctl.sha};
 let journal={state:'STARTED',intent,claimedAt:now-1000};
 const match=(r=request,p=policy,s=status,j=journal)=>local._matchDec17PublicationJournal734_(env,{},r,p,ctl,s,j);
 assert.equal(match(),true);
 assert.equal(match({...request,controlSha:hash('stale')}),false);
 assert.equal(match({...request,sealRefs:{manifest,financial:{sha:hash('different')}}}),false);
 assert.equal(match(request,policy,{...status,pending:true}),false);
 tick=bound.expiresAt;assert.equal(match(),false);tick=now;
 const published={verified:true,source:to,reviewSha:intent.reviewSha,publicationSha:hash('committed manifest'),dates:[date]};
 let committed=false;
 const ports={readJournal:()=>journal,writeJournal:x=>{journal=x;},inspect:()=>status,
  inspectCommit:()=>committed?published:null,verifyAdmission:()=>assert.fail('no new admission on readback'),
  readImpact:()=>({verified:true,source:to,publicationSha:published.publicationSha,
   checks:[{date,state:rowState,...(rowState==='VERIFIED'?{rowsSha:bound.impactSha}:{})}]}),
  publish:()=>{publicationWrites++;assert.fail('must not republish');},
  canEvaluate:()=>tick<bound.expiresAt,evaluate:()=>{evaluations++;rowState='VERIFIED';},now:env.now};
 assert.equal(local._runJointScheduledOutcome734_(date,null,ports).outcome,'WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION');
 committed=true;
 tick=bound.expiresAt;
 assert.equal(local._runJointScheduledOutcome734_(date,null,ports).outcome,'COMMITTED_IMPACT_APPROVAL_REQUIRED');
 assert.equal(journal.state,'PERSISTED');
 assert.equal(evaluations,0);
 tick=now;
 assert.equal(match(),true);
 assert.equal(local._runJointScheduledOutcome734_(date,null,ports).outcome,'VERIFIED_READBACK');
 assert.equal(local._runJointScheduledOutcome734_(date,null,ports).outcome,'ALREADY_VERIFIED');
 assert.equal(publicationWrites,0);
 assert.equal(evaluations,1);
 assert.equal(verify,2);
});

test('archived plan accepts exact dated jobs without changing the 12/18 scheduler eligibility',()=>{
 const read=n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8');
 const c=vm.createContext({});
 vm.runInContext(read('confirmed-source-publication')+'\n'+read('confirmed-exact-dec17-publication-binding'),c);
 const date='2026-12-17',next='2026-12-18';
 const close={kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDayStatus:'OPEN',targetDate:date,runDate:date,
  session:{date,verified:true},calendarEvidenceSha:hash('verified session')};
 const nav=['F00001','F00002'].map(code=>({kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',code,from:date,to:date,
  runDayStatus:'OPEN',runDate:next,closed:[],calendarEvidenceSha:hash('verified publication calendar '+code)}));
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:Date.parse(next+'T23:59:00+09:00'),jobs:[close,...nav]};
 assert.equal(c._dec17PublicationArchivedPlanMatches734_(plan,date),true);
 assert.deepEqual(clone(c._jointDuePilotCashDates734_(plan,next)),[date]);
 assert.equal(c._dec17PublicationArchivedPlanMatches734_({...plan,jobs:[close,nav[0],{...nav[1],runDate:'2026-12-21'}]},date),true);
 assert.deepEqual(clone(c._jointDuePilotCashDates734_({...plan,jobs:[close,nav[0],{...nav[1],runDate:'2026-12-21'}]},next)),[]);
 assert.equal(c._dec17PublicationArchivedPlanMatches734_({...plan,jobs:[close,nav[0],{...nav[1],closed:[date]}]},date),false);
 assert.equal(c._dec17PublicationArchivedPlanMatches734_({...plan,jobs:[close,...nav,nav[0]]},date),false);
 assert.equal(c._dec17PublicationArchivedPlanMatches734_(plan,next),false);
});

test('staged joint writer publishes once, evaluates once, and verifies independently',()=>{
 const date='2026-12-17',from={sourceGeneration:9,manifestSha:hash('from')},to={sourceGeneration:10,manifestSha:hash('to')};
 const reviewSha=hash('review'),rowsSha=hash('rows'),controlSha=hash('control');
 const intent={date,expectedSource:from,nextSource:to,reviewSha,reviewRef:{sha:reviewSha},policySha:hash('permit'),
  controlSha,evidenceSha:hash('proof'),impacts:[{date,rowsSha}]};
 const receipt={verified:true,source:to,reviewSha,publicationSha:hash('publication'),dates:[date]};
 let journal=null,source=from,snapshot=false,allowed=true,pretendMissing=false,writes=0,valuations=0,reads=0;
 const local=vm.createContext({_confirmedInputCanonical_:canonical});
 vm.runInContext(readFileSync(new URL('./confirmed-dec17-staged-publication-runtime.gs.txt',import.meta.url),'utf8'),local);
 const io={readJournal:()=>journal,writeJournal:v=>{journal=v;},
  inspect:()=>({source,pending:false,singleWriter:true,controlSha}),
  inspectCommit:()=>source===to&&!pretendMissing?receipt:null,
  verifyAdmission:()=>allowed,canEvaluate:()=>allowed,
  publish:()=>{writes++;source=to;},
  readImpact:()=>{reads++;return {verified:true,source,publicationSha:receipt.publicationSha,
   checks:[{date,state:snapshot?'VERIFIED':'PENDING',...(snapshot?{rowsSha}:{})}]};},
  evaluate:()=>{valuations++;snapshot=true;},now:()=>1234};
 const run=(phase,plan=intent)=>local._runJointScheduledOutcome734_(date,plan,{...io,phase}).outcome;
 assert.equal(run('VERIFY'),'NO_EXISTING_PUBLICATION_NO_WRITE');
 assert.equal(run('EVALUATE'),'NO_EXISTING_PUBLICATION_NO_WRITE');
 allowed=false;
 assert.equal(run('PUBLISH'),'ADMISSION_HELD_NO_WRITE');
 allowed=true;
 assert.equal(run('PUBLISH'),'PERSISTED_EVALUATION_REQUIRED');
 assert.equal(writes,1);assert.equal(valuations,0);assert.equal(reads,0);
 assert.equal(run('PUBLISH'),'PERSISTED_EVALUATION_REQUIRED');
 assert.equal(writes,1);
 assert.equal(run('VERIFY'),'IMPACT_PENDING_NO_WRITE');assert.equal(valuations,0);
 allowed=false;
 assert.equal(run('EVALUATE'),'COMMITTED_IMPACT_APPROVAL_REQUIRED');
 allowed=true;
 assert.equal(run('EVALUATE'),'EVALUATION_INVOKED_VERIFY_REQUIRED');
 assert.equal(journal.state,'PERSISTED');assert.equal(valuations,1);
 assert.equal(run('EVALUATE'),'EVALUATION_ALREADY_PRESENT_VERIFY_REQUIRED');
 assert.equal(valuations,1);
 assert.equal(run('VERIFY'),'VERIFIED_READBACK');
 assert.equal(run('VERIFY'),'ALREADY_VERIFIED');
 // A crash after the claim cannot be turned into a second write by PUBLISH.
 journal={state:'STARTED',intent,claimedAt:1234};pretendMissing=true;
 assert.equal(run('PUBLISH'),'WRITE_UNCERTAIN_READ_ONLY_RECONCILIATION');
 assert.equal(writes,1);
 pretendMissing=false;
 assert.equal(run('VERIFY'),'COMMIT_OBSERVED_JOURNAL_RECOVERY_REQUIRED_NO_WRITE');
 assert.equal(journal.state,'STARTED');
 assert.equal(run('EVALUATE'),'EVALUATION_ALREADY_PRESENT_VERIFY_REQUIRED');
 assert.equal(writes,1);assert.equal(valuations,1);
 assert.throws(()=>run('UNBOUND'),/PHASE/);
});

test('prepared publication handoff binds immutable review/readiness and exact dated rows',()=>{
 const date='2026-12-17',from={sourceGeneration:9,manifestSha:hash('bound source')},to={sourceGeneration:10,manifestSha:hash('next source')};
 const ref={sha:hash('review')},readiness={sha:hash('readiness')},policyRef={sha:hash('policy')},approval={sha:hash('approval')};
 const seals={manifest:{sha:hash('manifest')},financial:{sha:hash('archive')}};
 const rowsSha=hash('rows bytes'),impacts=[{date,rowsSha}],controlSha=hash('control'),candidateSha=hash('candidate'),impactSha=hash(canonical(impacts));
 const binding={date,lane:'EXACT_DEC17_ARCHIVE_REPLAY_734',controlSha,candidateSha,impactSha,policyRef,
  jointEvidenceRef:{sha:hash('evidence')},expectedSource:from,nextSource:to,executionApprovalRef:approval,archiveSealRefs:seals};
 const review={policyApproval:binding,expiresAt:10000,operatingReadinessRef:readiness},ready={policyApproval:binding,date,source:to,expiresAt:10000,rowsSha};
 const req={mode:'EXECUTE',publicationPhase:'PUBLISH',preparedReviewRef:ref,date,controlSha,policySha:policyRef.sha,
  expectedSource:from,evidenceSha:candidateSha,impactSha,executionApprovalRef:approval,sealRefs:seals};
 const policy={ref:policyRef,body:{date,expiresAt:10000,controlSha,candidateSha,impactSha,expectedSource:from,
  backupManifestRef:seals.manifest,financialArchiveRef:seals.financial}};
 let now=1,readyOverride=ready,reviewOverride=review;
 const env={now:()=>now,hash};
 const local=vm.createContext({_confirmedInputCanonical_:canonical,
  fixtureRead:(_e,_c,r,k)=>{assert.equal(r.sha,k==='publication-review'?ref.sha:readiness.sha);return k==='publication-review'?reviewOverride:readyOverride;},
  fixtureVerify:()=>true});
 vm.runInContext(readFileSync(new URL('./confirmed-joint-recovery-operating-dec17.gs.txt',import.meta.url),'utf8')+'\n'+
  readFileSync(new URL('./confirmed-dec17-staged-publication-runtime.gs.txt',import.meta.url),'utf8')+
  '\n_readJointCashRecord734_=fixtureRead;_verifyJointCashRecord734_=fixtureVerify;',local);
 const read=(r=req,s={pending:false,source:from})=>local._loadPreparedDec17PublicationIntent734_(env,{},r,policy,{sha:controlSha},s);
 assert.equal(canonical(read().impacts),canonical(impacts));
 assert.throws(()=>read({...req,publicationPhase:'EVALUATE'}),/PREPARED_REVIEW_SCOPE/);
 assert.throws(()=>read(req,{pending:true,source:from}),/PREPARED_REVIEW_BINDING/);
 readyOverride={...ready,rowsSha:hash('substitution')};
 assert.throws(()=>read(),/PREPARED_ROWS_BINDING/);
 readyOverride=ready;
 reviewOverride={...review,expiresAt:0};assert.throws(()=>read(),/PREPARED_REVIEW_BINDING/);
 reviewOverride=review;now=10000;assert.throws(()=>read(),/PREPARED_REVIEW_BINDING/);
});

test('the staged owner adapter refuses the old one-shot call and cross-route phase flags before any GAS access',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-dec17-staged-publication-runtime.gs.txt',import.meta.url),'utf8'),ctx);
 const run=(req)=>ctx._ownerExecuteJointScheduledCashGas734_('runPortfolioMorningKrxBackfill0845',null,req);
 const old={scope:'OWNER_EXACT_DEC17_ARCHIVE_REPLAY_734',mode:'EXECUTE',date:'2026-12-17',freshDec17PublicationRef:{sha:'a'},policySha:'a',executionApprovalRef:{sha:'b'}};
 assert.throws(()=>run(old),/PHASE_SCOPE/);
 assert.throws(()=>run({...old,publicationPhase:'PUBLISH'}),/PHASE_SCOPE/);
 assert.throws(()=>run({...old,publicationPhase:'VERIFY',preparedReviewRef:{sha:'c'}}),/PHASE_SCOPE/);
 assert.throws(()=>run({publicationPhase:'EVALUATE'}),/PHASE_SCOPE/);
});

test('already published generation 10 admits evaluation only when the archived exact receipt rehydrates',()=>{
 const date='2026-12-17',from={sourceGeneration:9,manifestSha:hash('from')},to={sourceGeneration:10,manifestSha:hash('to')};
 const ref={sha:hash('prior review')},readyRef={sha:hash('prior readiness')};
 const rowsSha=hash('rows'),impacts=[{date,rowsSha}],publicationSha=hash('stored publication receipt');
 const approval={lane:'EXACT_DEC17_ARCHIVE_REPLAY_734',date,policyRef:{sha:hash('past permit')},jointEvidenceRef:{sha:hash('evidence')},controlSha:hash('past control'),
  expectedSource:from,nextSource:to,impactSha:hash(canonical(impacts))};
 const review={policyApproval:approval,sourceEvidenceVerified:true,data:{one:'data'},evidence:{one:'proof'},
  targets:[{route:'DEVICE',date,source:to,confirmed:true,reviewSha:hash('target')}],operatingReadinessRef:readyRef};
 const pub={policyApproval:approval,sourceEvidenceVerified:true,data:review.data,evidence:review.evidence,
  targetDates:[date],expectedSource:from,sourceReviewRef:ref};
 const readiness={sourceEvidenceVerified:true,date,rowsSha,policyApproval:approval,source:to};
 const journal={state:'PERSISTED',publicationSha,intent:{date,reviewSha:ref.sha,reviewRef:ref,policySha:approval.policyRef.sha,
  controlSha:approval.controlSha,evidenceSha:approval.jointEvidenceRef.sha,expectedSource:from,nextSource:to,impacts}};
 const cfg={epoch:'test-epoch'},state={pending:false,source:to};let seen=[],found=1,r=pub,allowProvenance=true,ready=readiness;
 const env={hash,find:name=>{assert.equal(name,'portfolio-owner-test-epoch-publication-'+publicationSha+'.json');
  return Array.from({length:found},()=>({id:'verifiedAppDataObjectId',name}));}};
 const local=vm.createContext({_confirmedInputCanonical_:canonical,
  _readJointCashRecord734_:(_e,_c,_r,k)=>k==='publication'?r:k==='publication-review'?review:ready,
  _verifyJointCashRecord734_:(_e,_c,obj,active)=>{seen.push(active);return allowProvenance;}});
 vm.runInContext(readFileSync(new URL('./confirmed-exact-dec17-evaluation-only.gs.txt',import.meta.url),'utf8'),local);
 const read=(s=state,j=journal)=>local._dec17EvaluationOnlyEvidence734_(env,cfg,JSON.stringify(j),s);
 assert.equal(read().rowsSha,rowsSha);
 assert.deepEqual(seen,[false,false,false]); // Old authorization is audit evidence only.
 assert.throws(()=>read({pending:true,source:to}),/COMMIT_NOT_VERIFIED/);
 assert.throws(()=>read({pending:false,source:{...to,sourceGeneration:11}}),/COMMIT_NOT_VERIFIED/);
 assert.throws(()=>read(state,{...journal,state:'STARTED'}),/COMMIT_NOT_VERIFIED/);
 found=2;assert.throws(()=>read(),/COMMIT_NOT_VERIFIED/);found=1;
 r={...pub,targetDates:[date,'2026-12-18']};assert.throws(()=>read(),/COMMIT_NOT_VERIFIED/);
 r={...pub,sourceReviewRef:{sha:hash('not the original review')}};assert.throws(()=>read(),/COMMIT_NOT_VERIFIED/);
 r=pub;ready={...readiness,rowsSha:hash('not the reviewed rows')};assert.throws(()=>read(),/COMMIT_NOT_VERIFIED/);
 ready=readiness;allowProvenance=false;assert.throws(()=>read(),/COMMIT_NOT_VERIFIED/);
});

test('evaluation-only permit is fresh, narrow, single-use and blocks mismatching rows before snapshot write',()=>{
 const date='2026-12-17',source={sourceGeneration:10,manifestSha:hash('current source')},rows=[[date,'A','X',1,2,3,4,5,6,7,'KRW','']];
 const owner={fenceReceiptSha:hash('verified fence'),exclusionReceiptSha:hash('exclusive writer')};
 const b={date,source,publicationSha:hash('publication'),reviewSha:hash('review'),rowsSha:hash(canonical(rows)),
  intentSha:hash('journal intent'),journal:{state:'PERSISTED'}};
 const permit={scope:'DEC17_EVALUATION_ONLY_734',ownerApproved:true,date,expectedSource:source,approvalReceipt:'issue734-comment-7887945034',
  approvedAt:100,expiresAt:1200100,publicationSha:b.publicationSha,reviewSha:b.reviewSha,rowsSha:b.rowsSha,intentSha:b.intentSha,...owner};
 const local=vm.createContext({_confirmedInputCanonical_:canonical,_verifyIndependentSnapshotRows_:r=>r});
 vm.runInContext(readFileSync(new URL('./confirmed-exact-dec17-evaluation-only.gs.txt',import.meta.url),'utf8'),local);
 let now=101,claim=null,validOwner=owner,liveSource=source,rowCount=0,verifiedCount=0,savedSha=b.rowsSha,actualRows=rows,attempts=0,financialWrites=0,closure=0,losesFence=false;
 const io={now:()=>now,hash,guard:()=>validOwner,
  inspect:()=>({pending:false,source:liveSource,checkpoint:['epoch',18,hash('old snapshot'),10,source.manifestSha],
   rows:rowCount,verifiedCount,rowsSha:savedSha}),
  readClaim:()=>claim,writeClaim:x=>{claim=x;},
  valuation:()=>{if(losesFence)validOwner={...owner,fenceReceiptSha:hash('changed')};
   return {confirmed:true,rows:actualRows};},
  calculate:(_c,calculator)=>{attempts++;calculator({kind:'DAILY_CLOSE',date});financialWrites++;},
  closeJournal:()=>{closure++;}};
 const go=(mode,p=permit)=>local._runDec17EvaluationOnly734_(mode,p,hash('new permit'),b,io);
 assert.equal(go('VERIFY').outcome,'EVALUATION_NOT_SAVED_NO_WRITE');assert.equal(attempts,0);
 now=permit.expiresAt;assert.throws(()=>go('EVALUATE'),/PERMIT/);now=101;
 assert.throws(()=>go('EVALUATE',{...permit,expiresAt:permit.expiresAt+1}),/PERMIT/);
 assert.throws(()=>go('EVALUATE',{...permit,publicationSha:hash('wrong publication')}),/PERMIT/);
 liveSource={...source,manifestSha:hash('changed')};assert.throws(()=>go('EVALUATE'),/STATE_DRIFT/);liveSource=source;
 rowCount=1;assert.throws(()=>go('EVALUATE'),/PARTIAL_SNAPSHOT/);rowCount=0;
 actualRows=[[date,'wrong']];assert.throws(()=>go('EVALUATE'),/ROWS_DRIFT/);
 assert.equal(financialWrites,0);assert.equal(go('EVALUATE').outcome,'EVALUATION_ALREADY_ATTEMPTED_NO_RETRY');
 // Independent fixture lane: a fresh unclaimed run loses the writer fence after calculation.
 claim=null;actualRows=rows;losesFence=true;
 assert.throws(()=>go('EVALUATE'),/PERMIT/);assert.equal(financialWrites,0);
 claim=null;validOwner=owner;losesFence=false;
 assert.equal(go('EVALUATE').outcome,'EVALUATION_INVOKED_VERIFY_SEPARATELY');assert.equal(financialWrites,1);
 assert.equal(go('VERIFY').outcome,'EVALUATION_NOT_SAVED_NO_WRITE');assert.equal(closure,0);
 rowCount=1;verifiedCount=1;savedSha=hash('wrong saved rows');
 assert.throws(()=>go('VERIFY'),/PARTIAL_SNAPSHOT/);
 savedSha=b.rowsSha;
 assert.equal(go('EVALUATE').outcome,'EVALUATION_ALREADY_PRESENT_NO_WRITE');assert.equal(financialWrites,1);
 assert.equal(go('VERIFY').outcome,'EVALUATION_VERIFIED_READBACK');assert.equal(closure,1);
 assert.equal(attempts,3);
});

test('selected close requires a fresh owner receipt and preserves past evidence and the staged slot',()=>{
 const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
 const old=f.expireSelected(first),index=f.root+'rolling_domestic_activation_'+first.planRef.sha;
 const ts=t=>Date.parse('2026-12-21T'+t+'+09:00');
 const review={ownerApproved:true,approvalReceipt:'issue734-comment-7000000000',activePlanSha:first.planRef.sha,
  previousApprovalSha:old.sha,consumerSha:f.live.consumerSha,controlSha:f.live.controlSha,
  approvedAt:ts('09:45:00'),startsAt:ts('16:30:00'),expiresAt:ts('22:00:00')};
 f.clock('2026-12-21T11:50:00+09:00');
 assert.throws(f.activeRead,/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
 assert.throws(()=>f.renew(review),/ROLLING_CLOSE_RENEW_WINDOW/);
 f.clock('2026-12-21T16:30:00+09:00');
 for(const [edit,error] of [[{approvalReceipt:'issue734-comment-7684260356'},'FRESH_APPROVAL'],
  [{previousApprovalSha:hash('unrelated')},'FRESH_APPROVAL'],[{expiresAt:ts('19:00:00')},'WINDOW'],
  [{expiresAt:ts('23:00:00')},'WINDOW'],[{consumerSha:hash('wrong')},'APPROVAL'],[{controlSha:hash('wrong')},'LIVE']]){
  assert.throws(()=>f.renew({...review,...edit}),new RegExp('ROLLING_CLOSE_RENEW_'+error));
 }
 assert.deepEqual(f.counts(),[5,5]);
 f.live.pending=true;assert.throws(()=>f.renew(review),/ROLLING_CLOSE_RENEW_LIVE/);f.live.pending=false;
 const result=f.renew(review);assert.equal(result.outcome,'SELECTED_APPROVAL_RENEWED');assert.equal(result.published,false);
 assert.deepEqual(f.counts(),[6,6]);assert.equal(f.renew(review).outcome,'ALREADY_RENEWED');assert.deepEqual(f.counts(),[6,6]);
 assert.equal(JSON.parse(f.props.get(index)).sha,result.activationRef.sha);
 assert.deepEqual(JSON.parse(f.props.get(f.root+'rolling_domestic_activation_ref')),old);
 assert.equal(JSON.parse(f.files.get(old.id).text).expiresAt,ts('11:50:00'));
 f.clock('2026-12-21T19:00:00+09:00');assert.equal(f.activeRead().eligible,true);
 const next=f.successor(f.successorReview(first));
 assert.equal(next.outcome,'CLOSE_SUCCESSOR_STAGED_NOT_SELECTED');assert.notEqual(next.planRef.sha,first.planRef.sha);
 assert.equal(f.activeRead().activationRef.sha,result.activationRef.sha);
 f.clock('2026-12-21T22:00:00+09:00');assert.throws(f.activeRead,/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
});
test('successor preparation can follow a lapsed intraday approval without authorizing publication',()=>{
 const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);f.expireSelected(first);
 f.clock('2026-12-21T12:30:00+09:00');
 assert.throws(f.activeRead,/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
 const r=f.successor(f.successorReview(first));assert.equal(r.outcome,'CLOSE_SUCCESSOR_STAGED_NOT_SELECTED');
 assert.equal(r.publicationAuthorized,false);assert.throws(f.activeRead,/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
});

test('operating close-only overlay renews the selected approval, keeps NAV out of scope, and stages after intraday expiry',()=>{
 const names=['_ownerPrepareRollingCloseSuccessor734_','_ownerRenewSelectedDomesticClose734_','_ownerRenewSelectedDomesticCloseGas734_'];
 const prev=Object.fromEntries(names.map(n=>[n,ctx[n]]));
 const fingerprint=String(ctx._rollingPublicationConsumerSha734_);
 try{
  vm.runInContext(readFileSync(new URL('./confirmed-rolling-close-operating.review.gs.txt',import.meta.url),'utf8'),ctx);
  assert.equal(String(ctx._rollingPublicationConsumerSha734_),fingerprint);
  const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
  const old=f.expireSelected(first);
  f.clock('2026-12-21T12:30:00+09:00');
  assert.throws(f.activeRead,/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
  assert.throws(()=>f.successor({...f.successorReview(first),nav:[]}),/ROLLING_CLOSE_SUCCESSOR_NAV_SCOPE/);
  assert.deepEqual(f.counts(),[5,5]);
  f.clock('2026-12-21T16:30:00+09:00');
  const review={ownerApproved:true,approvalReceipt:'issue734-comment-7000000001',activePlanSha:first.planRef.sha,
    previousApprovalSha:old.sha,consumerSha:f.live.consumerSha,controlSha:f.live.controlSha,
    approvedAt:Date.parse('2026-12-21T10:00:00+09:00'),startsAt:Date.parse('2026-12-21T16:30:00+09:00'),
    expiresAt:Date.parse('2026-12-21T22:00:00+09:00')};
  const permit=f.renew(review);assert.equal(permit.outcome,'SELECTED_APPROVAL_RENEWED');assert.equal(permit.published,false);
  f.clock('2026-12-21T19:00:00+09:00');
  assert.equal(f.activeRead().activationRef.sha,permit.activationRef.sha);
  const next=f.successor(f.successorReview(first));
  assert.equal(next.navStatus,'UNVERIFIED');assert.equal(next.activeChanged,false);assert.equal(next.publicationAuthorized,false);
  const plan=JSON.parse(f.files.get(next.planRef.id).text);
  assert.equal(plan.jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='OPEN').length,0);
  assert.equal(f.activeRead().activationRef.sha,permit.activationRef.sha);
 }finally{Object.assign(ctx,prev);}
});

test('selected plan rebind keeps immutable old proof and applies new fingerprint only prospectively',()=>{
 const variants=['canonical','close-only operating overlay'];
 const names=['_ownerPrepareRollingCloseSuccessor734_','_ownerRenewSelectedDomesticClose734_','_ownerRenewSelectedDomesticCloseGas734_'];
 const originals=Object.fromEntries(names.map(n=>[n,ctx[n]]));
 for(const variant of variants){
  try{
   if(variant!=='canonical')vm.runInContext(readFileSync(new URL('./confirmed-rolling-close-operating.review.gs.txt',import.meta.url),'utf8'),ctx);
   const f=firstCloseSetupFixture(),first=f.run();f.selectFirst(first);
   const oldConsumer=f.live.consumerSha,newConsumer=hash('post-install reviewed consumer');
   const now=Date.parse('2026-12-22T20:05:00+09:00'),future=Date.parse('2026-12-31T22:00:00+09:00');
   const next=f.successor(f.successorReview(first));f.selectFirst(next);
   f.clock('2026-12-22T20:05:00+09:00');
   const previous=variant==='canonical'?next.activationRef:f.expireSelected(next,'2026-12-22T18:00:00+09:00');
   const previousText=f.files.get(previous.id).text,index=f.root+'rolling_domestic_activation_'+next.planRef.sha;
   const pinnedBefore=Object.fromEntries(f.props),countsBefore=f.counts(),fingerprint=String(ctx._rollingPublicationConsumerSha734_);
   f.live.consumerSha=newConsumer;
   const review={ownerApproved:true,approvalReceipt:'issue734-comment-7949000000',activePlanSha:next.planRef.sha,
    previousApprovalSha:previous.sha,previousConsumerSha:oldConsumer,consumerSha:newConsumer,controlSha:f.live.controlSha,
    approvedAt:now,startsAt:now,expiresAt:future};
   assert.throws(()=>f.activeRead(),/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
   if(variant==='canonical')assert.equal(f.activeRead(oldConsumer).eligible,true);
   else assert.throws(()=>f.activeRead(oldConsumer),/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
   for(const [edit,error] of [
    [{previousConsumerSha:hash('wrong prior')},'PREVIOUS_CONSUMER'],
    [{previousApprovalSha:hash('wrong approval')},'PREVIOUS_CONSUMER'],
    [{consumerSha:oldConsumer},'APPROVAL'],[{startsAt:now-1},'WINDOW'],
    [{approvedAt:now-1000,startsAt:now-2000},'WINDOW'],
    [{expiresAt:Date.parse('2027-01-01T01:00:00+09:00')},'WINDOW'],
    [{expiresAt:Date.parse('2026-12-22T23:00:00+09:00')},'WINDOW'],
    [{approvalReceipt:'issue734-comment-7684260356'},'FRESH_APPROVAL'],
    [{controlSha:hash('wrong control')},'LIVE']
   ])assert.throws(()=>f.renew({...review,...edit}),new RegExp('ROLLING_CLOSE_RENEW_'+error),variant+error);
   f.live.pending=true;assert.throws(()=>f.renew(review),/ROLLING_CLOSE_RENEW_LIVE/);f.live.pending=false;
   assert.deepEqual(f.counts(),countsBefore);assert.deepEqual(Object.fromEntries(f.props),pinnedBefore);
   const result=f.renew(review);assert.equal(result.outcome,'SELECTED_CONSUMER_REBOUND');assert.equal(result.published,false);
   assert.equal(String(ctx._rollingPublicationConsumerSha734_),fingerprint);
   const ref=result.activationRef,record=JSON.parse(f.files.get(ref.id).text);
   assert.equal(record.approvedAt,now);assert.equal(record.startsAt,now);
   assert.equal(record.previousConsumerSha,oldConsumer);assert.deepEqual(record.previousActivationRef,previous);
   assert.equal(record.replacesSha,previous.sha);assert.equal(f.files.get(previous.id).text,previousText);
   for(const [key,value] of Object.entries(pinnedBefore))if(key!==index)assert.equal(f.props.get(key),value);
   assert.equal(f.activeRead().activationRef.sha,ref.sha);assert.throws(()=>f.activeRead(oldConsumer),/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
   const countsAfter=f.counts();assert.equal(f.renew(review).outcome,'ALREADY_REBOUND_SELECTED');assert.deepEqual(f.counts(),countsAfter);
   // Prior activation must not be used to authorize already elapsed 19:00 close.
   f.clock('2026-12-22T19:59:59+09:00');assert.throws(()=>f.activeRead(),/ROLLING_DOMESTIC_ACTIVE_ACTIVATION/);
   f.clock('2026-12-22T20:05:01+09:00');
   const nextReview={...f.successorReview(next),reviewedAt:now,window:{from:'2027-01-01',to:'2027-01-04'},
    krx:{...f.review.krx,days:[{date:'2027-01-01',status:'CLOSED'},{date:'2027-01-02',status:'CLOSED'},
     {date:'2027-01-03',status:'CLOSED'},{date:'2027-01-04',status:'OPEN'}]}};
   const staged=f.successor(nextReview);assert.equal(staged.outcome,'CLOSE_SUCCESSOR_STAGED_NOT_SELECTED');
   assert.equal(staged.publicationAuthorized,false);assert.equal(f.activeRead().activationRef.sha,ref.sha);
   const stagedActivation=JSON.parse(f.files.get(staged.activationRef.id).text);
   assert.equal(stagedActivation.consumerSha,newConsumer);
  }finally{Object.assign(ctx,originals);}
 }
});
test('rolling joint calendar admits only explicitly reviewed open dates and authentic observation windows',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 const lanes=['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_TWAP_2027'],start='2027-01-04',closed='2027-01-05',end='2027-01-06';
 const calendarDays=[start,closed,end].map(date=>({date,status:date===closed?'CLOSED':'OPEN',evidenceSha:hash('calendar '+date)}));
 const targets=[start,end].map(date=>({date,window:'ROLLING_SUCCESSOR',closeSessionSha:hash('session '+date),
  suppliers:Object.fromEntries(lanes.map(l=>[l,{firstObservationDate:date,lastObservationDate:'2027-01-07',calendarEvidenceSha:l===lanes[0]?hash('calendar '+date):hash(l)}]))}));
 const draft={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:start,periodEnd:end,calendarEvidenceSha:hash('month calendar'),calendarDays,targets};
 assert.deepEqual(clone(v._jointRollingCalendar734_(draft).open),[start,end]);
 assert.equal(v._planJointRollingContinuity734_(draft,closed,closed).outcome,'JOINT_YEAR_END_TARGET_NOT_LISTED');
 assert.equal(v._planJointRollingContinuity734_(draft,start,start).publicationAuthorized,false);
 for(const mutate of [d=>{d.targets[0].suppliers.KMB_MAR_2026=d.targets[0].suppliers.KMB_TWAP_2027;delete d.targets[0].suppliers.KMB_TWAP_2027;},d=>d.calendarDays.pop(),d=>d.targets.pop(),d=>d.calendarDays[1].status='OPEN',d=>d.targets[0].suppliers.KB_VALUE_ST.lastObservationDate='2027-02-01']){
  const bad=clone(draft);mutate(bad);assert.throws(()=>v._jointRollingCalendar734_(bad),/JOINT_ROLLING_CALENDAR/);
 }
 const proofs=lanes.map(l=>({supplier:l,valuationDate:start,publicationDate:start,observationDate:'2027-01-06',calendarEvidenceSha:targets[0].suppliers[l].calendarEvidenceSha,rawSha:hash('raw '+l)}));
 assert.equal(v._planJointRollingContinuity734_(draft,start,end,proofs).outcome,'JOINT_YEAR_END_CANDIDATE_NOT_APPROVED');
 assert.equal(v._planJointRollingContinuity734_(draft,start,end,proofs).publicationAuthorized,false);
 proofs[1].valuationDate=end;
 assert.equal(v._planJointRollingContinuity734_(draft,start,end,proofs).outcome,'JOINT_YEAR_END_EVIDENCE_CONFLICT');
});

test('reviewed rolling joint queue selects by calendar across years, refuses expiration, drift and unverified FX',()=>{
 const cfg={epoch:'rolling-fixture',projectId:'fixture',cloudAppId:'fixture-cloud',packageSha:hash('pkg')},root='confirmed_install_'+cfg.epoch+'_';
 const props=new Map(),files=new Map(),v=vm.createContext({});let now=Date.parse('2027-01-04T09:00:00+09:00');
 vm.runInContext(['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734'].map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const env={hash,projectId:()=>cfg.projectId,now:()=>now,get:k=>props.get(k)??null,readAppData:r=>files.get(r.id),listJointJournalDates:()=>['2027-01-04','2027-01-05','2027-01-06']};
 const ref=(kind,s)=>({id:'fixture-'+s.slice(0,20),sha:s,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+s+'.json'});
 function put(kind,b){const text=JSON.stringify({...cfg,kind,...b}),r=ref(kind,hash(text));files.set(r.id,{name:r.name,text});return r;}
 const t=d=>Date.parse(d+'T00:00:00+09:00'),lanes=['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_TWAP_2027'];
 function make(date){
  const last=new Date(Date.parse(date)+86400000).toISOString().slice(0,10),dayRef=hash('calendar '+date);
  const draft={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:date,periodEnd:date,calendarEvidenceSha:hash('calendar'),calendarDays:[{date,status:'OPEN',evidenceSha:dayRef}],targets:[{date,window:'ROLLING_SUCCESSOR',closeSessionSha:hash('session'),suppliers:Object.fromEntries(lanes.map(l=>[l,{firstObservationDate:date,lastObservationDate:last,calendarEvidenceSha:l===lanes[0]?dayRef:hash(l)}]))}]};
  const planSha=hash('plan '+date),fxPolicySha=hash('fx '+date);
  return {scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',ownerApproved:true,approvalReceipt:'issue734-comment-7777777799',
   approvedAt:t('2027-01-03'),notBefore:t(date),expiresAt:t(last)+86400000,recoverThrough:t(last)+2*86400000,
   recoveryScope:'EXACT_COMMITTED_IMPACT_ONLY',planShas:[planSha],planRefs:[ref('market-source-plan',planSha)],
   fxPolicySha,fxPolicyRef:ref('rolling-kmb-policy',fxPolicySha),routes:['runPortfolioMorningKrxBackfill0845','runPendingTradeSnapshotRebuild'],draft,draftSha:hash(canonical(draft))};
 }
 const a=make('2027-01-04'),b=make('2027-01-06'),ra=put('joint-year-end-policy-734',a),rb=put('joint-year-end-policy-734',b);
 props.set(root+'joint_rolling_policy_refs',JSON.stringify([ra,rb]));
 // Production has no verified TWAP adapter. Neither this fixture nor the
 // calendar can turn a missing provider contract into a publication permit.
 assert.equal(v._kmbSourceContract734_('KMB_TWAP_2027'),null);
 assert.throws(()=>v._jointYearEndPolicy734_(env,cfg),/ROLLING_KMB_POLICY_UNVERIFIED|JOINT_ROLLING_POLICY_SCOPE/);
 // Isolated seam only: pretend future provider contract is independently
 // verified to check scheduler/date logic; no live source or approval is issued.
 v._verifyRollingKmbPolicyRef734_=()=>({start:'2027-01-01',end:'2027-01-31',provider:'KMB_TWAP_2027',method:'TWAP'});
 assert.equal(v._jointYearEndPolicy734_(env,cfg).ref.sha,ra.sha);
 now=t('2027-01-06')+60000;
 assert.equal(v._jointYearEndPolicy734_(env,cfg).ref.sha,rb.sha);
 assert.equal(v._jointYearEndPolicy734_(env,cfg,ra,t('2027-01-05'),true),null);
 assert.equal(v._jointYearEndPolicy734_(env,cfg,ra,t('2027-01-05'),false).ref.sha,ra.sha);
 props.set(root+'joint_market734_2027-01-04',JSON.stringify({state:'PERSISTED'}));
 props.set(root+'joint_market734_2027-01-05',JSON.stringify({state:'VERIFIED_READBACK'}));
 props.set(root+'joint_market734_2027-01-06',JSON.stringify({state:'STARTED'}));
 assert.deepEqual(clone(v._jointOutstandingCashDates734_(env,cfg,'2027-01-06')),['2027-01-04']);
 assert.throws(()=>v._jointOutstandingCashDates734_({...env,listJointJournalDates:undefined},cfg,'2027-01-06'),/UNBOUND/);
 now=t('2027-01-08');
 assert.equal(v._jointYearEndPolicy734_(env,cfg),null);
 assert.deepEqual(clone(v._jointOutstandingCashDates734_(env,cfg,'2027-01-08')),['2027-01-04','2027-01-06']);
 const overlap=put('joint-year-end-policy-734',{...a,approvalReceipt:'issue734-comment-7777777798'});
 props.set(root+'joint_rolling_policy_refs',JSON.stringify([ra,overlap]));
 assert.throws(()=>v._jointYearEndPolicy734_(env,cfg),/OVERLAP/);
});

test('rolling joint policy refuses close-only or mismatched NAV plan and closed-market source jobs',()=>{
 const v=vm.createContext({});vm.runInContext(['confirmed-input-manifest','confirmed-source-publication'].map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const date='2026-12-23',closed='2026-12-24',next='2026-12-24',lanes=['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'];
 const fxSha=hash('fx'),calendarSha=hash('calendar open'),sessionSha=hash('session'),navA=hash('navA'),navB=hash('navB');
 const draft={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:date,periodEnd:closed,calendarEvidenceSha:hash('calendar period'),
  calendarDays:[{date,status:'OPEN',evidenceSha:calendarSha},{date:closed,status:'CLOSED',evidenceSha:hash('closed')}],targets:[{date,window:'ROLLING_SUCCESSOR',closeSessionSha:sessionSha,
   suppliers:Object.fromEntries(lanes.map((l,i)=>[l,{firstObservationDate:date,lastObservationDate:next,calendarEvidenceSha:[calendarSha,navA,navB,fxSha][i]}]))}]};
 const close={kind:'CLOSE',handler:'runDailyPortfolioClose1900',targetDate:date,runDate:date,runDayStatus:'OPEN',session:{evidenceSha:sessionSha},calendarEvidenceSha:calendarSha};
 const nav=['F00001','F00002'].map((code,i)=>({kind:'NAV',code,from:date,to:date,runDate:next,handler:'runPortfolioMorningKrxBackfill0845',runDayStatus:'OPEN',navCalendarEvidenceSha:[navA,navB][i]}));
 let jobs=[close,...nav],fxDays=[{runDate:date,calendarStatus:'OPEN'}];
 v._readJointCashRecord734_=()=>({ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{},notBefore:Date.parse(date+'T00:00:00+09:00'),expiresAt:Date.parse(next+'T00:00:00+09:00')+86400000,jobs});
 v._verifyRollingKmbPolicyRef734_=()=>({days:fxDays,provider:'KMB_MAR_2026',method:'MAR'});
 const policy={rolling:true,body:{draft,planRefs:[{sha:hash('plan')}],fxPolicyRef:{sha:fxSha}}};
 const verify=()=>v._verifyJointYearEndPlanCoverage734_({}, {},policy);
 assert.equal(verify(),true);
 jobs=[close];assert.throws(verify,/PLAN_COVERAGE/);
 jobs=[close,nav[0],{...nav[1],navCalendarEvidenceSha:hash('wrong')}];assert.throws(verify,/PLAN_COVERAGE/);
 jobs=[close,...nav,{...close,runDate:closed,targetDate:closed}];assert.throws(verify,/PLAN_COVERAGE/);
 jobs=[close,...nav];fxDays=[];assert.throws(verify,/PLAN_COVERAGE/);
});

test('actual retiring MAR adapter refuses a synthetic post-2026 policy even with exact envelope hash',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-owner-fx-publication734.gs.txt',import.meta.url),'utf8'),v);
 const cfg={epoch:'fx-fixture',projectId:'fixture',cloudAppId:'cloud',packageSha:hash('pkg')},date='2027-01-04';
 const b={...cfg,kind:'rolling-kmb-policy',ownerApproved:true,approvalReceipt:'issue734-comment-7777777777',provider:'KMB_MAR_2026',method:'MAR',currency:'USD',handler:'runPortfolioCloseBackfill2210',
  start:date,end:date,expiresAt:Date.parse(date+'T00:00:00+09:00')+86400000,calendarEvidenceSha:hash('calendar'),
  days:[{runDate:date,calendarStatus:'OPEN',calendarDayEvidenceSha:hash('day'),effectiveDate:date,referenceDate:date,publishedDate:date,effectiveDateProofSha:hash('proof')}]};
 const make=()=>{const text=JSON.stringify(b),sha=hash(text),ref={id:'fixture-'+sha.slice(0,20),sha,name:'portfolio-owner-'+cfg.epoch+'-rolling-kmb-policy-'+sha+'.json'};
  return ()=>v._verifyRollingKmbPolicyRef734_({projectId:()=>cfg.projectId,readAppData:()=>({name:ref.name,text}),hash},cfg,ref);};
 assert.throws(make(),/ROLLING_KMB_POLICY_UNVERIFIED/);
 b.provider='KMB_TWAP_2027';b.method='TWAP';assert.throws(make(),/ROLLING_KMB_POLICY_UNVERIFIED/);
});

test('expired joint configuration keeps financial publication exclusive, without inventing a new approval',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 const cfg={epoch:'fixture'},root='confirmed_install_'+cfg.epoch+'_',p=new Map(),env={get:k=>p.get(k)??null};
 assert.equal(v._jointPolicyLaneReserved734_(env,cfg),false);
 p.set(root+'joint_year_end_policy_ref','historical');
 assert.equal(v._jointPolicyLaneReserved734_(env,cfg),true);
 p.delete(root+'joint_year_end_policy_ref');p.set(root+'joint_cash_policy_ref','expired pilot');
 assert.equal(v._jointPolicyLaneReserved734_(env,cfg),true);
 p.delete(root+'joint_cash_policy_ref');p.set(root+'joint_rolling_policy_refs','reviewed windows');
 assert.equal(v._jointPolicyLaneReserved734_(env,cfg),true);
});

test('contiguous joint target periods can overlap only in observation time; prior exact NAV wins and archived lane plans stay bound',()=>{
 const v=vm.createContext({});
 vm.runInContext(['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734'].map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const cfg={epoch:'fixture-joint-boundary',projectId:'project',cloudAppId:'app',packageSha:hash('pkg')},root='confirmed_install_'+cfg.epoch+'_';
 const props=new Map(),files=new Map(),fxBodies=new Map(),t=d=>Date.parse(d+'T00:00:00+09:00');
 let now=t('2026-12-22')+60000;
 const env={hash,projectId:()=>cfg.projectId,now:()=>now,get:k=>props.get(k)??null,readAppData:r=>files.get(r.id),listJointJournalDates:()=>[],
  set(){throw Error('NO_WRITES');},create(){throw Error('NO_WRITES');}};
 const ref=(kind,s)=>({id:'fixture-'+s.slice(0,20),sha:s,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+s+'.json'});
 function put(kind,b){const text=JSON.stringify({...cfg,kind,...b}),r=ref(kind,hash(text));files.set(r.id,{name:r.name,text});return r;}
 function make(date,last){
  const dayRef=hash('calendar '+date),session=hash('session '+date),navA=hash('hanwha '+date),navB=hash('kb '+date),fxRef=ref('rolling-kmb-policy',hash('fx '+date));
  const close=put('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,rollingApproval:{fixture:true},notBefore:t(date),expiresAt:t(last)+86400000,jobs:[
   {kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDayStatus:'OPEN',runDate:date,targetDate:date,calendarEvidenceSha:dayRef,session:{evidenceSha:session}}]});
  const nav=put('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,rollingApproval:{fixture:true},notBefore:t(last),expiresAt:t(last)+86400000,jobs:[
   ...[['F00001',navA],['F00002',navB]].map(([code,calendar])=>({kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDayStatus:'OPEN',runDate:last,code,from:date,to:date,navCalendarEvidenceSha:calendar}))]});
  const suppliers=Object.fromEntries([['NH_REGULAR_CLOSE',dayRef],['HANWHA_2045_CRPE',navA],['KB_VALUE_ST',navB],['KMB_MAR_2026',fxRef.sha]].map(([k,h])=>[k,{firstObservationDate:date,lastObservationDate:last,calendarEvidenceSha:h}]));
  const draft={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:date,periodEnd:date,calendarEvidenceSha:hash('calendar '+date),calendarDays:[{date,status:'OPEN',evidenceSha:dayRef}],targets:[{date,window:'ROLLING_SUCCESSOR',closeSessionSha:session,suppliers}]};
  const body={scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',ownerApproved:true,approvalReceipt:'issue734-comment-7777777799',approvedAt:t('2026-12-20'),notBefore:t(date),expiresAt:t(last)+86400000,recoverThrough:t(last)+2*86400000,recoveryScope:'EXACT_COMMITTED_IMPACT_ONLY',planShas:[close.sha,nav.sha],planRefs:[close,nav],fxPolicySha:fxRef.sha,fxPolicyRef:fxRef,routes:['runPortfolioMorningKrxBackfill0845','runPendingTradeSnapshotRebuild'],draft,draftSha:hash(canonical(draft))};
  fxBodies.set(fxRef.sha,{start:date,end:date,days:[{runDate:date,calendarStatus:'OPEN'}],provider:'KMB_MAR_2026',method:'MAR'});
  return {ref:put('joint-year-end-policy-734',body),body,close,nav,dayRef,session,navA,navB,fxRef};
 }
 const first=make('2026-12-21','2026-12-23'),second=make('2026-12-22','2026-12-24');
 props.set(root+'joint_rolling_policy_refs',JSON.stringify([first.ref,second.ref]));
 props.set(root+'market_source_plan_ref',JSON.stringify(second.close));
 // Isolated 2026 MAR scheduling fixtures: no live provider or financial write.
 assert.throws(()=>v._jointYearEndPolicy734_(env,cfg),/ROLLING_KMB_POLICY_UNVERIFIED/);
 v._verifyRollingKmbPolicyRef734_=(_env,_cfg,r)=>fxBodies.get(r.sha);
 assert.equal(v._jointRollingQueue734_(env,cfg).windows.length,2);
 assert.equal(v._jointYearEndPolicy734_(env,cfg).ref.sha,second.ref.sha);
 // C read-only successor readiness over actual existing immutable queue;
 // no approval creation and no future provider inference.
 vm.runInContext(readFileSync(new URL('./confirmed-c-process734-seal.gs.txt',import.meta.url),'utf8'),v);
 const succession=dates=>v._inspectConfirmedC734PolicySuccession_({...env,scope:'C734_POLICY_REHEARSAL_ONLY'},cfg,dates);
 const pre=succession(['2026-12-21','2026-12-22','2027-01-04']);
 assert.equal(pre.outcome,'SUCCESSOR_GAP_HELD');
 assert.deepEqual(clone(pre.checks.map(x=>x.outcome)),['REVIEWED_CURRENT_WINDOW','REVIEWED_CURRENT_WINDOW','NO_REVIEWED_WINDOW']);
 assert.equal(pre.providerWindowsChecked,2);assert.equal(pre.policyChanged,false);
 assert.equal(succession(['2026-12-21','2026-12-22']).outcome,'REVIEWED_WINDOWS_PRESENT');
 const oldFx=fxBodies.get(second.fxRef.sha);fxBodies.delete(second.fxRef.sha);
 assert.equal(succession(['2026-12-22']).checks[0].outcome,'PROVIDER_OR_PLAN_UNVERIFIED');fxBodies.set(second.fxRef.sha,oldFx);
 let pick=v._selectJointRollingDueDate734_(env,cfg,'2026-12-22');
 assert.equal(pick.policy.ref.sha,first.ref.sha);assert.equal(pick.planRef.sha,first.close.sha);
 const p=pick.policy, bindings=v._jointRollingTargetPlans734_(env,cfg,p,pick.date);
 assert.deepEqual(clone(bindings),{closingPrices:first.close,F00001:first.nav,F00002:first.nav});
 // Observations match original plan per lane, NOT the current pointer or a
 // single plan for both collection dates.
 const observation={sourceObservation:{domestic:[
  {kind:'closingPrices',planSha:first.close.sha,sessionSha:first.session,calendarSha:first.dayRef,rawSha:hash('close raw'),observedAt:t('2026-12-21')+20*3600000},
  {kind:'F00001',planSha:first.nav.sha,calendarSha:first.navA,rawSha:hash('nav A raw'),observedAt:now},
  {kind:'F00002',planSha:first.nav.sha,calendarSha:first.navB,rawSha:hash('nav B raw'),observedAt:now}],
  fx:{calendarSha:first.fxRef.sha,rawSha:hash('FX raw'),observedAt:now,policySha:first.fxRef.sha}}};
 assert.equal(v._jointYearEndObservation734_(env,p,observation,pick.date,first.close.sha,cfg),true);
 const wrong=clone(observation);wrong.sourceObservation.domestic[1].planSha=second.nav.sha;
 assert.equal(v._jointYearEndObservation734_(env,p,wrong,pick.date,first.close.sha,cfg),false);
 assert.equal(v._jointYearEndObservation734_(env,p,observation,pick.date,second.close.sha,cfg),false);
 const fxPick=v._selectJointRollingKmbTarget734_(env,cfg,'2026-12-22',second.close);
 assert.equal(fxPick.policy.ref.sha,first.ref.sha);assert.equal(fxPick.planRef.sha,first.close.sha);
 // The reviewed archived reader receives exact separate lane refs; any live
 // authority/plan drift is still checked by its existing reader.
 const source={manifestSha:hash('manifest'),sourceGeneration:10};let reads=[];
 v._confirmedInputManifest_=()=>({source});
 v._readJointScheduledDomesticCoverage734_=(e,c,prior,d,include,archive,kinds)=>{
  assert.equal(d,'2026-12-21');assert.deepEqual(clone(archive.expectedSource),source);assert.equal(archive.expiresAt,first.body.expiresAt);
  reads.push([kinds[0],archive.planRef.sha]);return {date:d,source,refs:[{kind:kinds[0]}],missing:[]};
 };
 const read=v._readJointRollingDomesticCoverage734_(env,cfg,{},pick.date,true,p);
 assert.equal(read.refs.length,3);assert.deepEqual(reads,[['closingPrices',first.close.sha],['F00001',first.nav.sha],['F00002',first.nav.sha]]);
 now=t('2026-12-23')+60000;
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-23').date,'2026-12-21');
 props.set(root+'joint_market734_2026-12-21',JSON.stringify({state:'VERIFIED_READBACK'}));
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-23').date,'2026-12-22');
 props.delete(root+'joint_market734_2026-12-21');now=t('2026-12-24')+60000;
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-24').outcome,'JOINT_CASH_PREDECESSOR_POLICY_EXPIRED');
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-24',false,(d,sha)=>d==='2026-12-21'&&sha===first.ref.sha).date,'2026-12-22');
 const retired=put('joint-rolling-retirement-734',{scope:'VERIFIED_ROLLING_RETIREMENT_734',through:first.body.draft.periodEnd,verifiedAt:now,windows:[{policyRef:first.ref,through:first.body.draft.periodEnd,proofs:[{date:'2026-12-21',rowsSha:hash('rows'),eventId:'job-'+hash('saved'),publicationSha:hash('publication')}]}]});
 props.set(root+'joint_rolling_policy_refs',JSON.stringify({schema:2,refs:[second.ref],retired}));
 assert.equal(v._jointRollingQueue734_(env,cfg).windows.length,1);
 assert.equal(v._jointRollingQueue734_(env,cfg).retired.through,first.body.draft.periodEnd);
 props.set(root+'joint_rolling_policy_refs',JSON.stringify({schema:2,refs:[first.ref,second.ref],retired}));
 assert.throws(()=>v._jointRollingQueue734_(env,cfg),/OVERLAP/);
 props.set(root+'joint_rolling_policy_refs',JSON.stringify([first.ref,second.ref]));
 // Source-only collection can proceed for the later eligible observation;
 // it does not confer permission to bypass the expired finance predecessor.
 assert.equal(v._selectJointRollingKmbTarget734_(env,cfg,'2026-12-24',second.close).target.date,'2026-12-22');
 const dup=put('joint-year-end-policy-734',{...first.body,approvalReceipt:'issue734-comment-7777777798'});
 props.set(root+'joint_rolling_policy_refs',JSON.stringify([first.ref,dup,second.ref]));
 assert.throws(()=>v._jointRollingQueue734_(env,cfg),/JOINT_ROLLING_POLICY_OVERLAP/);
 // Only a new immutable reviewed policy opts into first admission on the
 // existing hourly CLOCK. An old predecessor cannot be skipped or extended.
 const retry=body=>put('joint-year-end-policy-734',{...body,unstartedRetryScope:'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY'});
 const r1=retry(first.body),r2=retry(second.body),queue=root+'joint_rolling_policy_refs';
 const bad=put('joint-year-end-policy-734',{...first.body,unstartedRetryScope:'UNBOUNDED'});
 now=t('2026-12-22')+60000;
 assert.throws(()=>v._readJointRollingWindow734_(env,cfg,bad,true),/JOINT_ROLLING_POLICY_SCOPE/);
 props.set(queue,JSON.stringify([first.ref,r2]));
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-22',true),null);
 props.set(queue,JSON.stringify([r1,r2]));
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-22',true).date,'2026-12-21');
 now=t('2026-12-24')+60000;
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-24',true).outcome,'JOINT_CASH_PREDECESSOR_POLICY_EXPIRED');
 // Actual owner entry: source, review and writer are isolation seams. Keep
 // real window selection and journal checks; never touch live data.
 now=t('2026-12-22')+60000;
 props.set('confirmed_install_config_v1',JSON.stringify(cfg));
 props.set(root+'control_ref',JSON.stringify(put('control',{})));
 env.withUserLock=fn=>fn();env.listJointJournalDates=()=>['2026-12-21','2026-12-22'];
 let events=[],ready=true,paused=false,badTrigger=false,stage=0,handOff=0;
 v.Utilities={sleep(){}};
 v._ownerControlRecordGasEnv1680_=()=>env;
 v._makeConfirmedInstalledOwnerPorts_=()=>({ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:!paused,legacyExcluded:true}),openExternalBackup:()=>({}),readBackupPolicy:()=>({})},operatingIo:{readOwnerCredential:()=>({})}});
 v._openConfirmedPortfolioGasRuntime_=()=>({});v._makeConfirmedInputAuthority_=()=>({inspect:()=>({source,pending:false}),io:{}});v._confirmedInputGasPort_=()=>({});
 v._confirmExistingSnapshotTrigger_=(_cfg,e,route)=>{events.push('auth');assert.equal(route,'runPendingTradeSnapshotRebuild');assert.equal(e.triggerUid,'existing');if(badTrigger)throw Error('BAD_CLOCK');};
 v._dec18VerifyCurrentImpact734_=()=>true;
 v._prepareJointScheduledLiveCandidate734_=(_e,_c,_a,_ctl,d,_backup,_unused,policy)=>{events.push('candidate');assert.equal(d,'2026-12-21');assert.equal(policy.ref.sha,r1.sha);return ready?{...observation,outcome:'JOINT_YEAR_END_SIX_INPUT_CANDIDATE_NOT_APPROVED',date:d}:{outcome:'HELD',missing:['NAV']};};
 v._stageJointCashScheduledReview734_=(_e,_c,policy,candidate)=>{stage++;assert.equal(policy.ref.sha,r1.sha);assert.equal(candidate.date,'2026-12-21');return {intent:{date:candidate.date}};};
 v._runJointScheduledOutcome734_=(d,intent)=>{handOff++;assert.equal(d,'2026-12-21');return {outcome:intent?'SYNTHETIC_FIRST_WRITER_HANDOFF':'SYNTHETIC_EXACT_RECOVERY_HANDOFF'};};
 const run=(mayStart=()=>true)=>v._ownerExecuteJointScheduledCashGas734_('runPendingTradeSnapshotRebuild',{triggerUid:'existing'},undefined,{mayStart});
 props.set(queue,JSON.stringify([first.ref,r2]));assert.equal(run(),null);assert.deepEqual(events,[]);assert.equal(stage,0);
 props.set(queue,JSON.stringify([r1,r2]));
 paused=true;assert.throws(run,/JOINT_CASH_CLOCK_FENCE/);paused=false;
 badTrigger=true;assert.throws(run,/BAD_CLOCK/);badTrigger=false;
 events=[];assert.equal(run(()=>false).phase,'JOINT_CANDIDATE');assert.deepEqual(events,['auth']);assert.equal(stage,0);
 // Actual entry now observes fresh negative NAV pointers before expensive
 // readiness/candidate seams. The original positive handoff test explicitly
 // supplies source-only receipt pointers; full positive verification remains
 // simulated by its existing candidate seam.
 events=[];const held=run();assert.equal(held.negativeReceiptPreflight,true);
 assert.deepEqual(clone(held.missing.map(x=>x.kind)),['F00001','F00002','fx']);
 assert.deepEqual(events,['auth']);assert.equal(stage,0);assert.equal(handOff,0);
 for(const code of ['F00001','F00002']){
  const job={kind:'NAV',code,from:'2026-12-21',to:'2026-12-21'},jobSha=hash(v._confirmedInputCanonical_(job));
  props.set(root+'market_source_'+jobSha,JSON.stringify(put('market-source-result',{job,jobSha,planSha:first.nav.sha,source,
   scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,observedAt:now,outcome:'SOURCE_ONLY',result:{outcome:'SOURCE_ONLY'}})));
 }
 ready=false;assert.equal(run().outcome,'JOINT_CASH_EVIDENCE_HELD');assert.equal(stage,0);ready=true;
 assert.equal(run(ms=>ms>=150000).phase,'JOINT_REVIEW');assert.equal(stage,0);assert.equal(handOff,0);
 assert.equal(run().outcome,'SYNTHETIC_FIRST_WRITER_HANDOFF');assert.equal(stage,1);assert.equal(handOff,1);
 props.set(root+'joint_market734_2026-12-21',JSON.stringify({state:'STARTED'}));
 assert.equal(run().outcome,'SYNTHETIC_EXACT_RECOVERY_HANDOFF');assert.equal(stage,1);assert.equal(handOff,2);
 props.delete(root+'joint_market734_2026-12-21');now=t('2026-12-24')+60000;
 assert.equal(run().outcome,'JOINT_CASH_PREDECESSOR_POLICY_EXPIRED');assert.equal(stage,1);assert.equal(handOff,2);
});

test('rolling historical lane reads original immutable replay after mutable source plan switches, without a write',()=>{
 const f=rollingBatchFixture(),x=f.x,d=f.job.targetDate,prior=x.f.initial;
 const nextPlan=x.put('market-source-plan',{ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',expiresAt:f.end+86400000,jobs:[]});
 x.set('market_source_plan_ref',nextPlan);
 let now=f.end+1000;
 const env={...f.env,now:()=>now,find:name=>[...x.files].filter(([,r])=>r.name===name).map(([id])=>({id})),create(){throw Error('NO_WRITES');},set(){throw Error('NO_WRITES');}};
 const archive={date:d,expectedSource:x.expectedSource,planRef:f.plan,expiresAt:now+60000};
 // Build the fixture extract with the real immutable issuer's byte order.
 const replayRef=JSON.parse(env.get('confirmed_install_'+f.cfg.epoch+'_market_replay_'+f.jobSha));
 ctx._ownerIssueMarketDateExtracts734_({...env,create:(name,text)=>{
  const id='fixture-exact-extract-'+hash(text).slice(0,20);x.files.set(id,{name,text});return {id};
 }},f.cfg,replayRef,x.expectedSource);
 const r=ctx._readJointScheduledDomesticCoverage734_(env,f.cfg,prior,d,true,archive,['closingPrices']);
 assert.equal(r.outcome,'DOMESTIC_EVIDENCE_READY',JSON.stringify(r.missing));assert.equal(r.refs.length,1);assert.equal(r.refs[0].planRef.sha,f.plan.sha);
 assert.equal(r.refs[0].rows[0][0],d);assert.equal(r.publicationAuthorized,false);
 assert.throws(()=>ctx._readJointScheduledDomesticCoverage734_(env,f.cfg,prior,d,true,archive,['FX']),/LANE_SCOPE/);
 assert.throws(()=>ctx._readJointScheduledDomesticCoverage734_(env,f.cfg,prior,d,true,null,['closingPrices']),/PLAN|LANE_SCOPE/);
 const saved=x.files.get(f.receipt.id).text;x.files.get(f.receipt.id).text=saved+' ';
 assert.throws(()=>ctx._readJointScheduledDomesticCoverage734_(env,f.cfg,prior,d,true,archive,['closingPrices']),/DIGEST/);
 x.files.get(f.receipt.id).text=saved;now=archive.expiresAt;
 assert.throws(()=>ctx._readJointScheduledDomesticCoverage734_(env,f.cfg,prior,d,true,archive,['closingPrices']),/ARCHIVE_APPROVAL/);
});

test('new reviewed same-day NAV retry is bound into plan digest, excludes archived dates and cannot opt in on an unverified or closed day',()=>{
 const {cfg,window,days}=rollingDomesticFixture(),old=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 const day=days[2];day.date='2026-12-22';day.session.date=day.date;day.nav[0].targetDate='2026-12-21';day.nav[1].targetDate='2026-12-18';day.navRetryOnCloseBackfill=true;
 const retryWindow={from:day.date,to:day.date};const next=ctx._prepareRollingDomesticPlan734_(cfg,retryWindow,[day],hash);
 assert.notEqual(next.candidateSha,old.candidateSha);assert.notEqual(next.evidenceSha,old.evidenceSha);
 assert.deepEqual(clone(next.plan.jobs.filter(j=>j.navRetryOnCloseBackfill).map(j=>[j.code,j.from,j.handler])),[['F00002','2026-12-21','runPortfolioMorningKrxBackfill0845']]);
 assert.equal(next.publicationAuthorized,false);assert.equal(next.plan.ownerReviewed,false);
 day.navStatus='UNVERIFIED';delete day.nav;assert.throws(()=>ctx._prepareRollingDomesticPlan734_(cfg,retryWindow,[day],hash),/NAV_RETRY_SCOPE/);
 const closed=rollingDomesticFixture();closed.days[0].navRetryOnCloseBackfill=true;assert.throws(()=>ctx._prepareRollingDomesticPlan734_(closed.cfg,closed.window,closed.days,hash),/NAV_RETRY_SCOPE/);
});

test('22:10 exact reviewed morning NAV retry collects missing source only, with actual observation time and no success re-fetch',()=>{
 const f=fixture(),prior=f.initial,handler='runPortfolioCloseBackfill2210',morning='runPortfolioMorningKrxBackfill0845',today='2026-12-22';
 let now=Date.parse(today+'T22:10:00+09:00'),calls=[],source=manifest(prior).source;
 const open=code=>({kind:'NAV',handler:morning,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),navCalendarEvidenceSha:hash(code),navRetryOnCloseBackfill:true,code,from:'2026-12-21',to:'2026-12-21',closed:[]});
 const jobs=[open('F00001'),open('F00002'),{...open('F00001'),from:'2026-12-17',to:'2026-12-17'}];
 let plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{},receiptSha:hash('reviewed plan'),expiresAt:now+3600000,jobs};
 const receipts=new Map(),writes=[];
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  collectClose(){throw Error('UNEXPECTED_CLOSE');},collectNav(req){calls.push(req);return {outcome:'SOURCE_ONLY'};},
  saveReceipt(k,v){assert.equal(v.observedAt,now);assert.equal(v.confirmed,false);const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});writes.push(k);return receiptSha;}};
 const run=()=>ctx._runIndependentScheduledSource734_({handler,today},io);
 const spec={kind:'NAV',code:'F00001',from:'2026-12-21',to:'2026-12-21'},key=hash(canonical(spec));
 const kept={scope:'SOURCE_COLLECTION_ONLY',jobSha:key,job:spec,planSha:plan.receiptSha,source,observedAt:Date.parse(today+'T08:45:00+09:00'),outcome:'SOURCE_ONLY',result:{outcome:'SOURCE_ONLY'},confirmed:false,sourceEvidenceVerified:false,receiptSha:hash('kept')};
 receipts.set(key,kept);let out=run();assert.deepEqual(clone(out.jobs.map(j=>j.outcome)),['SOURCE_ALREADY_COLLECTED','SOURCE_ONLY']);
 assert.equal(calls.length,1);assert.equal(calls[0].code,'F00002');assert.equal(calls[0].today,today);assert.equal(writes.length,1);
 calls=[];out=run();assert.deepEqual(clone(out.jobs.map(j=>j.outcome)),['SOURCE_ALREADY_COLLECTED','SOURCE_ALREADY_COLLECTED']);assert.equal(calls.length,0);assert.equal(writes.length,1);
 receipts.set(key,{...kept,source:{sourceGeneration:123}});out=run();assert.equal(out.jobs[0].outcome,'SOURCE_RETAINED_REPLAY_REQUIRED');assert.equal(calls.length,0);assert.equal(writes.length,1);
 plan={...plan,rollingApproval:null};assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');assert.equal(calls.length,0);
 plan={...plan,rollingApproval:{},jobs:jobs.map(j=>({...j,navRetryOnCloseBackfill:undefined}))};assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');
 plan={...plan,jobs,expiresAt:now};assert.throws(run,/INDEPENDENT_SCHEDULED_SOURCE_PLAN/);assert.equal(calls.length,0);
});

test('owner 22:10 retry reuses exact immutable replay and reads back extracts without invoking provider or RAW parser',()=>{
 const f=fixture(),prior=f.initial,source=manifest(prior).source,cfg={epoch:'fixture-nav-retry',projectId:'project',cloudAppId:'app',packageSha:hash('pkg')};
 const root='confirmed_install_'+cfg.epoch+'_',today='2026-12-22',now=Date.parse(today+'T22:10:00+09:00'),handler='runPortfolioCloseBackfill2210';
 const props=new Map(),files=new Map();let seq=0,extracts=0,auth=0;
 function put(kind,b){const body=JSON.stringify({...cfg,kind,...b}),sha=hash(body),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',id='fixture-retry-'+String(++seq).padStart(12,'0');files.set(id,{name,text:body});return {id,sha,name};}
 const job={kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDate:today,runDayStatus:'OPEN',navRetryOnCloseBackfill:true,code:'F00002',from:'2026-12-21',to:'2026-12-21',closed:[],calendarEvidenceSha:hash('calendar')};
 const plan=put('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,rollingApproval:{},expiresAt:now+3600000,jobs:[job]});props.set(root+'market_source_plan_ref',JSON.stringify(plan));
 const spec={kind:'NAV',code:job.code,from:job.from,to:job.to},jobSha=hash(canonical(spec));
 const receipt=put('market-source-result',{scope:'SOURCE_COLLECTION_ONLY',jobSha,job:spec,planSha:plan.sha,source,observedAt:now-3600000,outcome:'SOURCE_ONLY',result:{outcome:'SOURCE_ONLY'},confirmed:false,sourceEvidenceVerified:false});props.set(root+'market_source_'+jobSha,JSON.stringify(receipt));
 const replay=put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',jobSha,source,receiptSha:receipt.sha,publicationAuthorized:false,extracts:[]});props.set(root+'market_replay_'+jobSha,JSON.stringify(replay));
 const env={now:()=>now,hash,get:k=>props.get(k)??null,withUserLock:fn=>fn(),readAppData:r=>files.get(r.id),find(){throw Error('NO_NEW_RECORD');},create(){throw Error('NO_NEW_RECORD');},set(){throw Error('NO_POINTER_WRITE');}};
 const c=vm.createContext({_confirmedInputCanonical_:canonical,Utilities:{formatDate:()=>today},
  _confirmedInstalledPorts_:()=>({cfg,ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _ownerControlRecordGasEnv1680_:()=>env,_confirmExistingSnapshotTrigger_:(_cfg,e,n)=>{assert.equal(e.triggerUid,'existing');assert.equal(n,handler);auth++;},
  _confirmedInputGasPort_:()=>({}),_makeConfirmedInputAuthority_:()=>({io:{lock:fn=>fn(),readCommittedInputs:()=>prior}}),
  fixtureSource:()=>source,fixtureActive:()=>({eligible:true,planRef:plan}),fixtureConsumer:()=>hash('consumer'),
  fixtureExtract:(_env,_cfg,r,s)=>{assert.equal(r.sha,replay.sha);assert.deepEqual(clone(s),source);extracts++;return [{sourceDate:job.to}]},
  forbidden:()=>{throw Error('NO_PROVIDER_OR_RAW_REPARSE');}});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8')+'\n_confirmedInputManifest_=()=>({source:fixtureSource()});_readActiveRollingDomesticPlan734_=fixtureActive;_rollingPublicationConsumerSha734_=fixtureConsumer;_ownerIssueMarketDateExtracts734_=fixtureExtract;_ownerIndependentMarketGasIo734_=forbidden;_replayScheduledMarketResult734_=forbidden;',c);
 const run=()=>clone(c._ownerRunScheduledMarketSourceGas734_(handler,{triggerUid:'existing'}));
 const out=run();assert.equal(auth,1);assert.equal(out.jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');assert.equal(out.replays[0].reused,true);assert.equal(out.replays[0].receiptSha,replay.sha);assert.equal(extracts,1);
});

test('completed rolling policy can retire only with exact snapshot receipt and rows; an expired archived day is historical evidence only',()=>{
 const cfg={epoch:'rolling-proof-fixture',projectId:'test',cloudAppId:'test',packageSha:hash('pkg')};
 const props=new Map(),files=new Map(),root='confirmed_install_'+cfg.epoch+'_',date='2027-01-04',now=Date.parse('2027-01-20');
 const env={get:k=>props.get(k)??null,hash,now:()=>now,readAppData:r=>files.get(r.id),projectId:()=>cfg.projectId};
 const source={manifestSha:hash('source'),sourceGeneration:12},policySha=hash('policy'),rows=[[date,100,200]],rowsSha=hash(canonical(rows));
 const j={dates:[date],outcome:'PERSISTED',source,eventId:ctx._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',date,source,hash),batchSha:hash(JSON.stringify([{date,rows}]))};
 const snapshot={rows,journal:[j]},key=root+'joint_market734_'+date;
 const terminal={state:'VERIFIED_READBACK',publicationSha:hash('publication'),verifiedAt:now-1,intent:{date,policySha,nextSource:source,impacts:[{date,rowsSha}]}};
 props.set(key,JSON.stringify(terminal));
 const window={ref:{sha:policySha},body:{recoverThrough:now-1,draft:{periodEnd:'2027-01-05',targets:[{date}]}}};
 assert.equal(ctx._jointRollingRetirablePrefix734_(env,cfg,[window],snapshot).length,1);
 for(const state of ['STARTED','PERSISTED']){props.set(key,JSON.stringify({...terminal,state}));assert.equal(ctx._jointRollingRetirablePrefix734_(env,cfg,[window],snapshot).length,0);}
 props.set(key,JSON.stringify(terminal));
 assert.equal(ctx._jointRollingRetirablePrefix734_(env,cfg,[window],{...snapshot,rows:[[date,101,200]]}).length,0);
 assert.equal(ctx._jointRollingRetirablePrefix734_(env,cfg,[{...window,body:{...window.body,recoverThrough:now+1}}],snapshot).length,0);
 props.delete(key);
 assert.equal(ctx._jointRollingSavedProof734_(env,cfg,date,snapshot,policySha),null);
 const a={...cfg,kind:'archive-day-save-734',scope:'EXACT_ARCHIVE_DAY_734',ownerReviewed:true,action:'save',date,reviewedAt:now-1000,notBefore:now-900,expiresAt:now-1,archiveSha:hash('backup'),proof:{date,rowsSha,source}};
 const text=JSON.stringify(a),sha=hash(text),ref={id:'fixture-record-'+sha.slice(0,20),sha,name:'portfolio-owner-'+cfg.epoch+'-archive-day-save-734-'+sha+'.json'};
 files.set(ref.id,{name:ref.name,text});props.set(root+'archive_day_'+date+'_save',JSON.stringify(ref));
 assert.equal(ctx._jointRollingSavedProof734_(env,cfg,date,snapshot,policySha).archiveApprovalSha,sha);
 assert.equal(ctx._jointRollingSavedProof734_(env,cfg,date,{...snapshot,journal:[]},policySha),null);
 props.set(key,JSON.stringify({...terminal,state:'STARTED'}));
 assert.equal(ctx._jointRollingSavedProof734_(env,cfg,date,snapshot,policySha),null);
});

// The deployed Dec17 overlay and the new rolling module must coexist.
// Strictly isolated: no provider read, Writer, or real owner records.
test('integrated dispatcher preserves the separate historical permit contexts and rolling routes',()=>{
 const held={outcome:'HELD',publicationAuthorized:false},seen=[];
 const source={sourceGeneration:9,manifestSha:hash('archived source')},now=20;
 const local=vm.createContext({_confirmedInputCanonical_:canonical,
  stubManifest:()=>({source}),stubRebind:(...args)=>{seen.push(['legacy',args[8],args[9]]);return null;},
  stubFinance:()=>null,stubPlain:()=>held,stubRaw:()=>({}),
  stubYear:(...args)=>{seen.push(['rolling',args[7]?.rolling??false]);return held;}});
 const text=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 vm.runInContext(text+'\n_jointRebindReadPorts734_=stubRebind;_confirmedInputManifest_=stubManifest;'+
  '_makeConfirmedFinancialCalculator_=stubFinance;_prepareJointScheduledCashCandidate734_=stubPlain;'+
  '_ownerIndependentMarketGasIo734_=stubRaw;_prepareJointYearEndCashCandidate734_=stubYear;',local);
 const authority={io:{lock:f=>f(),readCommittedInputs:()=>({}),readState:()=>({rows:[]})}};
 const run=(p,date='2026-12-17')=>local._prepareJointScheduledLiveCandidate734_({now:()=>now}, {epoch:'fixture'},authority,{},date,{},null,p);
 const permit={scope:'OWNER_EXACT_DEC17_BACKUP_RECOVERY_734',date:'2026-12-17'};
 const archive={date:'2026-12-17',expectedSource:source,planRef:{sha:hash('archived plan')},expiresAt:now+10};
 const manual={exactDec17ArchiveReplay:true,dec17PublicationArchiveRead:archive};
 assert.equal(run(null).outcome,'HELD');
 assert.equal(run({exactDec17ArchiveReplay:true,exactDec17BackupRecovery:true,body:permit}).outcome,'HELD');
 assert.equal(run(manual).outcome,'HELD');
 assert.equal(run({yearEnd:true,rolling:true,body:{draft:{}}},'2027-01-04').outcome,'HELD');
 assert.throws(()=>run({...manual,yearEnd:true}),/MANUAL_PUBLICATION_ARCHIVE_READ/);
 assert.throws(()=>run({...manual,exactDec17BackupRecovery:true}),/MANUAL_PUBLICATION_ARCHIVE_READ/);
 assert.throws(()=>run({...manual,dec17PublicationArchiveRead:{...archive,expiresAt:now}}),/MANUAL_PUBLICATION_ARCHIVE_READ/);
 assert.throws(()=>run(manual,'2026-12-18'),/MANUAL_PUBLICATION_ARCHIVE_READ/);
 assert.deepEqual(seen,[['legacy',false,null],['legacy',true,permit],['legacy',true,archive],['rolling',true]]);
});

test('integrated joint receipt validation selects exact fresh historical reader and never falls back',()=>{
 const called=[],cfg={epoch:'fixture'},policyRef={name:'portfolio-owner-fixture-joint-dec17-manual-publication-policy-734-'+hash('p')+'.json',sha:hash('p')};
 const body={planSha:hash('plan'),backupManifestRef:{sha:hash('backup')},financialArchiveRef:{sha:hash('archive')},expiresAt:1000};
 const local=vm.createContext({_confirmedInputCanonical_:canonical,stubShape:()=>true,
  stubOrd:()=>{called.push('ordinary');throw Error('ORDINARY')},stubYear:()=>{called.push('year');throw Error('YEAR')},
  stubFresh:()=>{called.push('fresh');return {body}},stubEvidence:()=>{throw Error('EVIDENCE_BOUNDARY')}});
 const text=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 vm.runInContext(text+'\n_jointCashRecordShape734_=stubShape;_jointCashPolicy734_=stubOrd;_jointYearEndPolicy734_=stubYear;_readJointCashRecord734_=stubEvidence;',local);
 const a={lane:'EXACT_DEC17_ARCHIVE_REPLAY_734',date:'2026-12-17',acceptedAt:Date.parse('2026-12-20T01:00:00Z'),policyRef,executionApprovalRef:{sha:hash('approval')},archiveSealRefs:{manifest:body.backupManifestRef,financial:body.financialArchiveRef},planSha:body.planSha};
 const run=row=>local._verifyJointCashRecord734_({},cfg,{policyApproval:row},false);
 assert.throws(()=>run(a),/JOINT_CASH_PUBLICATION_PROVENANCE/);
 local._readDec17FreshManualPolicy734_=local.stubFresh;
 assert.throws(()=>run({...a,lane:'YEAR_END_734'}),/JOINT_CASH_PUBLICATION_PROVENANCE/);
 assert.throws(()=>run({...a,archiveSealRefs:{}}),/JOINT_CASH_PUBLICATION_PROVENANCE/);
 assert.throws(()=>run(a),/EVIDENCE_BOUNDARY/);
 assert.deepEqual(called,['fresh','fresh']);
});

test('integrated active replay requires fresh admission and never invokes ordinary or rolling fallback',()=>{
 const cfg={epoch:'fixture'},policyRef={name:'portfolio-owner-fixture-joint-dec17-manual-publication-policy-734-'+hash('p')+'.json',sha:hash('p')};
 const approval={lane:'EXACT_DEC17_ARCHIVE_REPLAY_734',date:'2026-12-17',policyRef,executionApprovalRef:{sha:hash('approval')}};
 const calls=[];
 const local=vm.createContext({_confirmedInputCanonical_:canonical,stubFresh:()=>{calls.push('fresh');return {body:{archive:'bound'}}},
  stubVerify:()=>{throw Error('VERIFY_BOUNDARY')},stubCandidate:(...args)=>{calls.push(args[7]);throw Error('CANDIDATE_BOUNDARY')}});
 const text=readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8');
 vm.runInContext(text+'\n_prepareJointScheduledLiveCandidate734_=stubCandidate;',local);
 const ports={ownerIo:{withVerifiedReadFence:f=>f(),openExternalBackup:()=>({}),readBackupPolicy:()=>null}};
 const run=a=>local._verifyJointCashActiveReplay734_({now:()=>1234},cfg,{}, {},{policyApproval:a},{sha:hash('review')},ports);
 assert.throws(()=>run(approval),/MANUAL_ARCHIVE_REQUIRED/);
 local._readDec17FreshManualPolicy734_=local.stubFresh;
 local._verifyDec17FreshPublicationAdmission734_=local.stubVerify;
 assert.throws(()=>run({...approval,lane:'YEAR_END_734'}),/MANUAL_ARCHIVE_REQUIRED/);
 assert.throws(()=>run(approval),/CANDIDATE_BOUNDARY/);
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),['fresh',{exactDec17ArchiveReplay:true,dec17PublicationArchiveRead:{archive:'bound'}}]);
});

test('installed owner journal inventory exposes only scoped date keys, never values or writes',()=>{
 const text=readFileSync(new URL('./confirmed-installed-owner-ports.gs.txt',import.meta.url),'utf8');
 const fn=text.match(/^function _ownerControlRecordGasEnv1680_\(\)\{[\s\S]*?^}/m)[0];
 const root='confirmed_install_fixture_joint_market734_',keys=[root+'2026-12-18',root+'2026-12-21',root+'note',root+'2026-12-21-extra','confirmed_install_other_joint_market734_2026-12-22'];
 let reads=0;
 const local=vm.createContext({_confirmedInstalledOwnerGasEnv734_:()=>({withScheduledUserLock:()=>{throw Error('NO_LOCK')}}),
  PropertiesService:{getScriptProperties:()=>({getKeys:()=>{reads++;return keys.slice()},
   getProperty:()=>{throw Error('NO_VALUES')},setProperty:()=>{throw Error('NO_WRITES')}})},
  Utilities:{},ScriptApp:{},LockService:{},Drive:{},UrlFetchApp:{}});
 vm.runInContext(fn,local);
 const env=local._ownerControlRecordGasEnv1680_();
 assert.deepEqual(Array.from(env.listJointJournalDates(root)),['2026-12-18','2026-12-21']);
 assert.throws(()=>env.listJointJournalDates('other'),/JOINT_ROLLING_JOURNAL_PREFIX/);
 assert.equal(reads,1);
});

test('reviewed future NAV supplement preserves the active CLOSE plan and rejects late or broader changes',()=>{
 const v=vm.createContext({});vm.runInContext(['confirmed-input-manifest','confirmed-source-publication'].map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const t=d=>Date.parse(d+'T00:00:00+09:00'),day='2026-12-24',cal=hash('calendar');
 const close={kind:'CLOSE',runDate:'2026-12-23',runDayStatus:'OPEN',targetDate:'2026-12-23'};
 const unverified={kind:'NAV',runDate:day,runDayStatus:'UNVERIFIED',calendarEvidenceSha:cal};
 const old={notBefore:t('2026-12-22'),expiresAt:t('2027-01-05'),rollingApproval:{fixture:true},jobs:[close,unverified]};
 const nav=['F00001','F00002'].map(code=>({kind:'NAV',runDate:day,runDayStatus:'OPEN',calendarEvidenceSha:cal,navCalendarEvidenceSha:hash(code),code,from:'2026-12-23',to:'2026-12-23',handler:'runPortfolioMorningKrxBackfill0845'}));
 const next={...old,jobs:[close,...nav]},now=t('2026-12-23')+15*3600000;
 const check=(a,b,at=now)=>v._reviewedRollingNavSupplement734_(a,b,at);
 assert.equal(check(old,next),true);
 assert.equal(check(old,{...next,jobs:[{...close,targetDate:day},...nav]}),false);
 assert.equal(check(old,{...next,jobs:[close,nav[0]]}),false);
 assert.equal(check(old,{...next,jobs:[close,nav[0],{...nav[1],calendarEvidenceSha:hash('unreviewed')}]}),false);
 assert.equal(check(old,{...next,expiresAt:next.expiresAt+86400000}),false);
 assert.equal(check(old,next,t('2026-12-23')+19*3600000),false);
 assert.equal(check(old,next,t(day)+8*3600000+45*60000),false);
 assert.equal(check({...old,jobs:[close,unverified,{...nav[0],runDate:'2026-12-22'}]},next),false);
 assert.equal(check(old,old),false);
});
test('same-day prospective joint approval cannot backdate financial authorization or start after the close',()=>{
 const v=vm.createContext({});vm.runInContext(['confirmed-input-manifest','confirmed-source-publication'].map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const t=d=>Date.parse(d+'T00:00:00+09:00'),day='2026-12-23',last='2026-12-24',lanes=['NH_REGULAR_CLOSE','HANWHA_2045_CRPE','KB_VALUE_ST','KMB_MAR_2026'];
 const cfg={epoch:'fixture',projectId:'project',cloudAppId:'app',packageSha:hash('package')},cal=hash('calendar');
 const draft={scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734',periodStart:day,periodEnd:day,calendarEvidenceSha:cal,calendarDays:[{date:day,status:'OPEN',evidenceSha:cal}],targets:[{date:day,window:'ROLLING_SUCCESSOR',closeSessionSha:hash('session'),suppliers:Object.fromEntries(lanes.map(l=>[l,{firstObservationDate:day,lastObservationDate:last,calendarEvidenceSha:l===lanes[0]?cal:hash(l)}]))}]};
 const ref=(kind,sha)=>({id:'fixture-'+sha.slice(0,20),sha,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'});
 const plan=ref('market-source-plan',hash('plan')),fx=ref('rolling-kmb-policy',hash('fx'));
 const approvedAt=t(day)+14*3600000,notBefore=approvedAt+60000;
 let body={scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',ownerApproved:true,approvalReceipt:'issue734-comment-7777777777',
  approvedAt,notBefore,activationScope:'PROSPECTIVE_FIRST_CLOSE_734',expiresAt:t(last)+86400000,recoverThrough:t(last)+2*86400000,
  recoveryScope:'EXACT_COMMITTED_IMPACT_ONLY',planShas:[plan.sha],planRefs:[plan],fxPolicySha:fx.sha,fxPolicyRef:fx,
  routes:['runPortfolioMorningKrxBackfill0845','runPendingTradeSnapshotRebuild'],draft,draftSha:hash(canonical(draft))};
 const q=ref('joint-year-end-policy-734',hash('joint'));const env={projectId:()=>cfg.projectId,now:()=>t(day)+20*3600000,hash};
 v._readJointCashRecord734_=()=>body;v._verifyRollingKmbPolicyRef734_=()=>({start:day,end:last,provider:'KMB_MAR_2026',method:'MAR'});
 assert.equal(v._readJointRollingWindow734_(env,cfg,q).body.notBefore,notBefore);
 const original=body;for(const patch of [{activationScope:undefined},{approvedAt:notBefore+1},{notBefore:t(day)-1},{notBefore:t(day)+19*3600000}]){
  body={...original,...patch};assert.throws(()=>v._readJointRollingWindow734_(env,cfg,q),/JOINT_ROLLING_POLICY_SCOPE/);
 }
 body={...original,approvedAt:t(day)-1,notBefore:t(day),activationScope:undefined};
 assert.equal(v._readJointRollingWindow734_(env,cfg,q).body.notBefore,t(day));
});

test('regular KMB uses the exact active joint policy without a duplicate mutable registration',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-owner-fx-publication734.gs.txt',import.meta.url),'utf8'),v);
 const ref={sha:hash('reviewed FX policy')},exact={policySha:ref.sha,policyRef:ref},joint={rolling:true,body:{fxPolicyRef:ref}};
 let direct=null,active=joint,approved=exact;
 v._jointYearEndPolicy734_=()=>active;
 v._readRollingKmbPolicy734_=(_env,_cfg,r)=>r?(assert.equal(r.sha,ref.sha),approved):direct;
 assert.deepEqual(clone(v._readScheduledRollingKmbPolicy734_({},{})),exact);
 direct={...exact,previous:[]};assert.deepEqual(clone(v._readScheduledRollingKmbPolicy734_({},{})),direct);
 direct={policySha:hash('different')};assert.throws(()=>v._readScheduledRollingKmbPolicy734_({},{}),/ROLLING_KMB_JOINT_POLICY_DRIFT/);
 approved=null;assert.equal(v._readScheduledRollingKmbPolicy734_({},{}),null);
 active=null;assert.deepEqual(clone(v._readScheduledRollingKmbPolicy734_({},{})),direct);
});

test('the existing maintenance clock activates a reviewed NAV supplement without waiting for close-plan expiration',()=>{
 const x=stagedRollingFixture(true);x.pin();assert.equal(x.run().outcome,'STAGED_NOT_LINKED');x.pinActivation();
 x.clock('2026-12-19T00:01:00+09:00');assert.equal(x.activate().outcome,'SELECTED_READBACK');
 const old=x.active();assert.equal(x.activeRead().plan.jobs.some(j=>j.runDayStatus==='UNVERIFIED'),true);
 const n=x.prepareNavSupplement();assert.deepEqual(n.active,old);assert.equal(x.run().outcome,'SUCCESSOR_STAGED_NOT_LINKED');
 x.pinActivation(a=>{a.expectedActivePlanRef=old;a.calendarRef=n.nextCalendar;});
 assert.throws(()=>x.activate(),/ROLLING_DOMESTIC_ACTIVATE_APPROVAL/);assert.deepEqual(x.active(),old);
 x.pinActivation(a=>{a.expectedActivePlanRef=old;a.calendarRef=n.nextCalendar;a.navSupplementScope='EXACT_FUTURE_NAV_OBSERVATION_ONLY_734';});
 assert.equal(x.maintain().outcome,'SELECTED_READBACK');
 const live=x.activeRead();assert.equal(live.eligible,true);assert.equal(live.plan.jobs.filter(j=>j.kind==='NAV'&&j.runDayStatus==='OPEN').length,2);
 assert.deepEqual(x.read(old).jobs.filter(j=>j.kind==='CLOSE'),live.plan.jobs.filter(j=>j.kind==='CLOSE'));
});

test('reviewed NAV observation window retries exact old dates on existing clocks without refetching verified RAW',()=>{
 const f=fixture(false,true),prior=f.initial,handler='runPortfolioMorningKrxBackfill0845',first='2026-12-24',target='2026-12-23',through='2026-12-28';
 let today=first,now=Date.parse(today+'T09:00:00+09:00'),published=false,calls=[];
 const jobs=['F00001','F00002'].map(code=>({kind:'NAV',code,from:target,to:target,runDate:first,handler,
  runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),navCalendarEvidenceSha:hash(code),closed:[],navObservationThrough:through,navRetryOnCloseBackfill:true}));
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('observation plan'),rollingApproval:{fixture:true},
  expiresAt:Date.parse('2026-12-29T00:00:00+09:00'),jobs},receipts=new Map();
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  hasVerifiedReplay:(_key,p)=>p.outcome==='SOURCE_ONLY',
  collectClose(){throw Error('UNEXPECTED_CLOSE');},collectNav(req){calls.push([req.today,req.code,req.from,req.to]);return {outcome:published?'SOURCE_ONLY':'NO_PUBLISHED_ROWS'};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const run=()=>clone(ctx._runIndependentScheduledSource734_({handler,today},io));
 assert.deepEqual(run().jobs.map(j=>j.outcome),['NO_PUBLISHED_ROWS','NO_PUBLISHED_ROWS']);
 today='2026-12-25';now=Date.parse(today+'T09:00:00+09:00');published=true;
 assert.deepEqual(run().jobs.map(j=>j.outcome),['SOURCE_ONLY','SOURCE_ONLY']);
 assert.equal(calls.length,4);assert.ok(calls.every(x=>x[2]===target&&x[3]===target));
 today='2026-12-28';now=Date.parse(today+'T09:00:00+09:00');
 assert.deepEqual(run().jobs,[]);assert.equal(calls.length,4);
 const late=ctx._scheduledMarketJobs734_(plan,'runPortfolioCloseBackfill2210',today);
 assert.equal(late.length,2);assert.ok(late.every(j=>j.runDate===today&&j.to===target));
 assert.equal(ctx._effectiveRollingNavJob734_(jobs[0],'2026-12-29'),null);
 assert.equal(ctx._effectiveRollingNavJob734_(jobs[0],'2026-12-26'),null);
});
test('NAV window evidence cannot exceed the reviewed source plan or ten days',()=>{
 const {cfg,window,days}=rollingDomesticFixture();
 days[2].nav=days[2].nav.map(v=>({...v,observationThrough:'2026-12-21'}));
 const r=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 assert.equal(r.plan.jobs.filter(j=>j.navObservationThrough==='2026-12-21').length,2);
 days[2].nav[0].observationThrough='2026-12-22';
 assert.throws(()=>ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash),/NAV_OBSERVATION_WINDOW/);
});
test('prospective KMB policy authorizes exact source observation, never an invented publication date or standalone financial write',()=>{
 const v=vm.createContext({});vm.runInContext(['confirmed-input-manifest','confirmed-owner-fx-publication734'].map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const day='2026-12-23',at=Date.parse(day+'T15:00:00+09:00'),cfg={epoch:'fx-prospective',projectId:'project',cloudAppId:'cloud',packageSha:hash('pkg')};
 const base={...cfg,kind:'rolling-kmb-policy',ownerApproved:true,approvalReceipt:'issue734-comment-7777777777',provider:'KMB_MAR_2026',method:'MAR',currency:'USD',handler:'runPortfolioCloseBackfill2210',
  start:day,end:day,expiresAt:Date.parse(day+'T00:00:00+09:00')+86400000,calendarEvidenceSha:hash('calendar'),observationScope:'EXACT_DATED_MAR_SOURCE_ONLY_734',
  approvedAt:at,observationEvidenceSha:hash('reviewed provider date observation'),days:[{runDate:day,calendarStatus:'OPEN',calendarDayEvidenceSha:hash('day'),effectiveDate:day,referenceDate:day,effectiveDateProofSha:hash('reviewed observation scope')}]};
 function verify(b){const text=JSON.stringify(b),sha=hash(text),ref={id:'fixture-'+sha.slice(0,20),sha,name:'portfolio-owner-'+cfg.epoch+'-rolling-kmb-policy-'+sha+'.json'};return v._verifyRollingKmbPolicyRef734_({projectId:()=>cfg.projectId,now:()=>at,readAppData:()=>({name:ref.name,text}),hash},cfg,ref);}
 const policy=verify(base);assert.equal(v._selectRollingKmbPolicy734_([policy],at-1),null);assert.equal(v._selectRollingKmbPolicy734_([policy],at).policySha,policy.policySha);
 assert.throws(()=>verify({...base,approvedAt:at+1}),/ROLLING_KMB_POLICY_UNVERIFIED/);
 assert.throws(()=>verify({...base,observationScope:'OTHER'}),/ROLLING_KMB_POLICY_UNVERIFIED/);
 assert.throws(()=>verify({...base,days:[{...base.days[0],publishedDate:day}]}),/ROLLING_KMB_POLICY_UNVERIFIED/);
 assert.throws(()=>verify({...base,provider:'KMB_TWAP_2027',method:'TWAP'}),/ROLLING_KMB_POLICY_UNVERIFIED/);
 v._readRollingKmbPolicy734_=()=>policy;assert.equal(v._prepareDec18KmbBatch734_({now:()=>at},cfg,null,null,null,null,null,true).outcome,'JOINT_CASH_EXCLUSIVE');
});

test('retained terminal history needs exact immutable review and snapshot, never permits STARTED',()=>{
 const cfg={epoch:'terminal-fixture',projectId:'project',cloudAppId:'cloud',packageSha:hash('pkg')},root='confirmed_install_'+cfg.epoch+'_',props=new Map(),files=new Map();
 const v=vm.createContext({_confirmedInputCanonical_:canonical,fixtureWork:(e,k,d,s,h)=>h(canonical([e,k,d,s])),fixtureRows:x=>x,CONFIRMED_SOURCE_LAYOUT_:layouts});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8')+'\n_confirmedInputWorkKey_=fixtureWork;_verifyIndependentSnapshotRows_=fixtureRows;',v);
 const env={get:k=>props.get(k)??null,hash,now:()=>Date.parse('2026-12-23T07:00:00Z'),listJointJournalDates:()=>['2026-12-14','2026-12-17'],readAppData:r=>files.get(r.id)};
 const ref=(kind,value)=>{const text=JSON.stringify({...cfg,kind,...value}),sha=hash(text),r={id:'fixture-'+sha.slice(0,20),name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',sha};files.set(r.id,{name:r.name,text});return r;};
 const source={sourceGeneration:10,manifestSha:hash('source')},expectedSource={sourceGeneration:9,manifestSha:hash('prior')},policySha=hash('policy'),controlSha=hash('ctl'),date='2026-12-17',rows=[[date,100,200]],rowsSha=hash(canonical(rows));
 const evidence=ref('joint-cash-evidence-734',{date,policyRef:{sha:policySha},controlSha,source:expectedSource,nextSource:source});
 const review=ref('publication-review',{sourceEvidenceVerified:true,expectedSource,policyApproval:{sourceKind:'JOINT_CASH',date,policyRef:{sha:policySha},jointEvidenceRef:evidence,controlSha,expectedSource,nextSource:source},targets:[{route:'DEVICE',date,source,confirmed:true,reviewSha:evidence.sha}]});
 const intent={date,reviewRef:review,reviewSha:review.sha,policySha,evidenceSha:evidence.sha,controlSha,expectedSource,nextSource:source,impacts:[{date,rowsSha}]};
 const key=root+'joint_market734_'+date,terminal={state:'PERSISTED',intent,publicationSha:hash('publication')};
 const j={dates:[date],outcome:'PERSISTED',source,eventId:v._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',date,source,hash),batchSha:hash(JSON.stringify([{date,rows}]))};
 const snapshot={rows,journal:[j],digest:hash(JSON.stringify(rows)),source:{sourceGeneration:13,manifestSha:hash('current')}};
 props.set(key,JSON.stringify(terminal));
 assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,date,snapshot),true);
 const verify=d=>v._verifiedRetainedJointTerminal734_(env,cfg,d,snapshot);
 assert.deepEqual(clone(v._jointOutstandingCashDates734_(env,cfg,'2026-12-23',verify)),[]);
 assert.deepEqual(clone(v._jointOutstandingCashDates734_(env,cfg,'2026-12-23')),[date]);
 props.set(key,JSON.stringify({...terminal,state:'STARTED'}));
 assert.deepEqual(clone(v._jointOutstandingCashDates734_(env,cfg,'2026-12-23',()=>true)),[date]);
 props.set(key,JSON.stringify(terminal));
 assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,date,{...snapshot,journal:[]}),false);
 assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,date,{...snapshot,digest:hash('bad')}),false);
 assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,date,{...snapshot,journal:[{...j,batchSha:hash('bad')}]}),false);
 assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,date,{...snapshot,source}),false);
 files.delete(evidence.id);assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,date,snapshot),false);
 const legacyDay='2026-12-14',legacySource={sourceGeneration:7,manifestSha:hash('legacy source')},legacyRows=[[legacyDay,100,200]];
 const legacyReview=ref('publication-review',{ownerReviewed:true,sourceEvidenceVerified:true,
  jointMarketReview734:{scope:'EXACT_JOINT_MARKET_DAY734',date:legacyDay,reviewSha:hash('legacy review'),impactSha:hash('impact'),controlSha,refs:Object.keys(layouts).map(kind=>({kind}))},
  targets:[{route:'DEVICE',date:legacyDay,confirmed:true,reviewSha:hash('legacy review'),source:legacySource}]});
 const legacyKey=root+'joint_market734_'+legacyDay,legacy={state:'PERSISTED',targetDate:legacyDay,source:legacySource,policySha,followupPlanSha:hash('followup'),reviewRef:legacyReview,impactDates:[legacyDay]};
 props.set(legacyKey,JSON.stringify(legacy));
 const legacyReceipt={dates:[legacyDay],outcome:'PERSISTED',source:legacySource,eventId:v._confirmedInputWorkKey_(cfg.epoch,'DAILY_CLOSE',legacyDay,legacySource,hash),batchSha:hash(JSON.stringify([{date:legacyDay,rows:legacyRows}]))};
 const legacySnapshot={...snapshot,rows:legacyRows,journal:[legacyReceipt],digest:hash(JSON.stringify(legacyRows))};
 assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,legacyDay,legacySnapshot),true);
 props.set(legacyKey,JSON.stringify({...legacy,impactDates:[date]}));
 assert.equal(v._verifiedRetainedJointTerminal734_(env,cfg,legacyDay,legacySnapshot),false);
});

test('archive readiness does not turn past approvals into publication permissions',()=>{
 const cfg={epoch:'archive-readiness'},source={sourceGeneration:13,manifestSha:hash('source')};
 const state={source,pending:false,head:{archiveDay734:{}}},snap={source,rows:[['2026-12-22']]};
 let lineage={nextSource:source,chain:[{date:'2026-12-22'}]},published=null,view={currentInput:source},legacyCalls=0;
 const v=vm.createContext({_confirmedInputCanonical_:canonical,stubLineage:()=>lineage,stubLegacy:()=>{legacyCalls++;return {source,publicationSha:hash('real')};}});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8')+'\n_verifiedAtomicArchiveLineage734_=stubLineage;_dec18VerifyCurrentImpact734_=stubLegacy;',v);
 const env={get:()=>JSON.stringify({sha:hash('control')}),now:()=>Date.parse('2026-12-23T07:00:00Z')};
 const ports={cfg,operatingIo:{readPublishedImpact:()=>published,readOwnerCredential:()=>null}};
 const a={inspect:()=>state,io:{lock:f=>f(),readCommittedInputs:()=>({}),readState:()=>snap}},runtime={readForDevice:()=>view};
 const r=v._verifiedCurrentJointReadiness734_(env,ports,a,runtime);assert.equal(r.archiveBaseline,true);assert.equal(r.publicationSha,undefined);assert.equal(legacyCalls,0);
 lineage=null;assert.throws(()=>v._verifiedCurrentJointReadiness734_(env,ports,a,runtime),/ARCHIVE_IMPACT_UNVERIFIED/);
 lineage={nextSource:source,chain:[{date:'2026-12-22'}]};view={currentInput:{}};assert.throws(()=>v._verifiedCurrentJointReadiness734_(env,ports,a,runtime),/ARCHIVE_IMPACT_UNVERIFIED/);
 view={currentInput:source};published={};assert.equal(v._verifiedCurrentJointReadiness734_(env,ports,a,runtime).publicationSha,hash('real'));assert.equal(legacyCalls,1);
});

test('successor draft compiles approved CLOSE and independent NAV windows, retains a prior-year FX observation after New Year',()=>{
 const v=vm.createContext({});
 vm.runInContext(['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734'].map(x=>readFileSync(new URL('./'+x+'.gs.txt',import.meta.url),'utf8')).join('\n'),v);
 const cfg={epoch:'compile-year-boundary',projectId:'fixture',cloudAppId:'fixture-app',packageSha:hash('pkg')};
 const t=d=>Date.parse(d+'T00:00:00+09:00'),files=new Map(),props=new Map();let now=t('2026-12-23')+3600000;
 const put=(kind,b)=>{const text=JSON.stringify({...cfg,kind,...b}),sha=hash(text),ref={id:'fixture-'+sha.slice(0,24),sha,name:'portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json'};files.set(ref.id,{name:ref.name,text});return ref;};
 const days=['2026-12-28','2026-12-29','2026-12-30','2026-12-31'];
 const open=days.slice(0,3),navDays=['2026-12-29','2026-12-30','2027-01-04'];
 const jobs=days.map((date,i)=>({kind:'CLOSE',handler:'runDailyPortfolioClose1900',runDate:date,runDayStatus:i===3?'CLOSED':'OPEN',
  calendarEvidenceSha:hash('KRX '+date),...(i===3?{}:{targetDate:date,session:{date,market:'KRX',status:'OPEN',verified:true,evidenceSha:hash('session '+date)}})}));
 for(let i=0;i<open.length;i++)for(const code of ['F00001','F00002'])jobs.push({kind:'NAV',handler:'runPortfolioMorningKrxBackfill0845',runDate:navDays[i],
  runDayStatus:'OPEN',code,from:open[i],to:open[i],navCalendarEvidenceSha:hash(code+' '+open[i]),navObservationThrough:navDays[i]});
 const plan=put('market-source-plan',{scope:'SOURCE_COLLECTION_ONLY',ownerReviewed:true,rollingApproval:{fixture:true},notBefore:t(days[0]),expiresAt:t('2027-01-05'),jobs});
 const fx=put('rolling-kmb-policy',{ownerApproved:true,approvalReceipt:'issue734-comment-7777777799',provider:'KMB_MAR_2026',method:'MAR',currency:'USD',
  handler:'runPortfolioCloseBackfill2210',start:days[0],end:days[3],expiresAt:t('2027-01-01'),approvedAt:now-1000,
  observationScope:'EXACT_DATED_MAR_SOURCE_ONLY_734',observationEvidenceSha:hash('FX observation'),calendarEvidenceSha:hash('FX calendar'),
  days:days.map((date,i)=>({runDate:date,calendarStatus:i===3?'CLOSED':'OPEN',calendarDayEvidenceSha:hash('FX '+date),
   ...(i===3?{}:{effectiveDate:date,referenceDate:date,effectiveDateProofSha:hash('FX exact '+date)})}))});
 let writes=0,sets=0;
 const env={hash,projectId:()=>cfg.projectId,now:()=>now,get:k=>props.get(k)??null,readAppData:r=>files.get(r.id),
  set(k,value){sets++;props.set(k,value);},create(){writes++;throw Error('UNEXPECTED_CREATE');},withUserLock:fn=>fn(),listJointJournalDates:()=>[]};
 const request={periodStart:days[0],periodEnd:days[3],planRefs:[plan],fxPolicyRef:fx,
  fxObservationWindows:open.map(date=>({date,firstObservationDate:date,lastObservationDate:'2027-01-04'}))};
 const preview=query=>v._previewJointRollingSuccessorDraft734_(env,cfg,query);
 const p=preview(request);
 assert.equal(p.outcome,'JOINT_ROLLING_SUCCESSOR_DRAFT_NOT_APPROVED');
 assert.equal(p.publicationAuthorized,false);assert.equal(p.targetCount,3);assert.equal(p.lastObservationDate,'2027-01-04');
 assert.deepEqual(clone(p.draft.targets.map(r=>r.date)),open);
 assert.equal(p.draft.targets[2].suppliers.HANWHA_2045_CRPE.firstObservationDate,'2027-01-04');
 assert.equal(p.draft.targets[2].suppliers.KMB_MAR_2026.lastObservationDate,'2027-01-04');
 assert.equal(v._planJointRollingContinuity734_(p.draft,'2026-12-30','2027-01-04',[]).outcome,'JOINT_YEAR_END_AWAITING_OFFICIAL_EVIDENCE');
 assert.throws(()=>preview({...request,fxObservationWindows:request.fxObservationWindows.slice(1)}),/PREVIEW_SCOPE/);
 assert.equal(preview({...request,periodEnd:'2027-01-04'}).outcome,'JOINT_ROLLING_SPLIT_REQUIRED');
 assert.equal(preview({...request,periodStart:'2027-01-04',periodEnd:'2027-01-04'}).outcome,'FX_METHOD_UNVERIFIED');
 assert.equal(v._jointRollingFxProvider734_('2026-12-30'),'KMB_MAR_2026');
 assert.equal(v._jointRollingFxProvider734_('2027-01-04'),'KMB_TWAP_2027');
 assert.equal(sets,0);assert.equal(writes,0);
 // Prepare two immutable, individually approved windows and atomically
 // register them, without entering any financial execution path.
 const p1=preview({...request,periodEnd:days[0],fxObservationWindows:request.fxObservationWindows.slice(0,1)});
 const p2=preview({...request,periodStart:days[1],fxObservationWindows:request.fxObservationWindows.slice(1)});
 const policy=q=>put('joint-year-end-policy-734',{scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',ownerApproved:true,
  approvalReceipt:'issue734-comment-7777777799',approvedAt:now,notBefore:t(q.draft.periodStart),
  expiresAt:t(q.lastObservationDate)+86400000,recoverThrough:t(q.lastObservationDate)+2*86400000,
  recoveryScope:'EXACT_COMMITTED_IMPACT_ONLY',unstartedRetryScope:'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY',
  planRefs:q.planRefs,planShas:q.planRefs.map(r=>r.sha),fxPolicyRef:q.fxPolicyRef,fxPolicySha:q.fxPolicyRef.sha,
  routes:['runPortfolioMorningKrxBackfill0845','runPendingTradeSnapshotRebuild'],draft:q.draft,draftSha:q.draftSha});
 const r1=policy(p1),r2=policy(p2),bad={...r2,id:'invalid-reference'};
 const snapshot={source:{sourceGeneration:5,manifestSha:hash('input')},pending:false};
 props.set('confirmed_install_config_v1',JSON.stringify(cfg));
 v._ownerControlRecordGasEnv1680_=()=>env;
 v._makeConfirmedInstalledOwnerPorts_=()=>({ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true})}});
 v._makeConfirmedInputAuthority_=()=>({inspect:()=>snapshot});v._confirmedInputGasPort_=()=>({});
 assert.throws(()=>v._ownerStageJointRollingPolicyGas734_([r1,bad]),/DIGEST|REF/);assert.equal(sets,0);
 assert.throws(()=>v._ownerStageJointRollingPolicyGas734_([r1,r1]),/POLICY_BATCH/);assert.equal(sets,0);
 const done=v._ownerStageJointRollingPolicyGas734_([r2,r1]);
 assert.equal(done.outcome,'JOINT_ROLLING_POLICY_BATCH_STAGED_NOT_EXECUTED');assert.equal(sets,1);
 assert.deepEqual(clone(done.policyShas),[r1.sha,r2.sha]);
 assert.equal(v._ownerStageJointRollingPolicyGas734_([r1,r2]).outcome,'ALREADY_STAGED');assert.equal(sets,1);assert.equal(writes,0);
 // Gap warning is read-only and cannot jump past an omitted earlier date.
 const partial=[{body:{draft:p1.draft}},{body:{draft:{targets:[p.draft.targets[2]]}}}];
 const planBody=v._readJointCashRecord734_(env,cfg,plan,'market-source-plan');
 assert.equal(v._jointRollingUncoveredDay734_(planBody,partial,'2026-12-31'),'2026-12-29');
 assert.equal(v._jointRollingUncoveredDay734_(planBody,partial,'2026-12-31',d=>d==='2026-12-29'),null);
 assert.equal(v._jointRollingUncoveredDay734_(planBody,partial,'2026-12-29'),null);
 const p3=preview({...request,periodStart:days[2],fxObservationWindows:request.fxObservationWindows.slice(2)});
 const r3=policy(p3),root='confirmed_install_'+cfg.epoch+'_';
 props.set(root+'joint_rolling_policy_refs',JSON.stringify([r1,r3]));
 props.set(root+'market_source_plan_ref',JSON.stringify(plan));
 props.set(root+'joint_market734_'+days[0],JSON.stringify({state:'VERIFIED_READBACK'}));
 now=t('2026-12-31')+60000;
 assert.deepEqual(clone(v._selectJointRollingDueDate734_(env,cfg,'2026-12-31')),
  {outcome:'JOINT_CASH_SUCCESSOR_REQUIRED',date:'2026-12-29'});
 props.set(root+'joint_market734_'+days[1],JSON.stringify({state:'VERIFIED_READBACK'}));
 assert.equal(v._selectJointRollingDueDate734_(env,cfg,'2026-12-31').outcome,'JOINT_CASH_AWAITING_APPROVED_NAV_DATE');
 assert.equal(sets,1);assert.equal(writes,0);
});

test('the actual scheduled FX adapter refuses a future or mismatched methodology before opening owner ports',()=>{
 const code=readFileSync(new URL('./confirmed-owner-fx-publication734.gs.txt',import.meta.url),'utf8');
 const cfg={epoch:'method-gate',projectId:'fixture'},env={projectId:()=>cfg.projectId,get:k=>k==='confirmed_install_config_v1'?JSON.stringify(cfg):null};
 let now=Date.parse('2027-01-04T22:10:00+09:00'),opens=0;
 class Clock extends Date{static now(){return now;}}
 const v=vm.createContext({Date:Clock,_ownerControlRecordGasEnv1680_:()=>env,_confirmedInstalledPorts_:()=>{opens++;throw Error('OWNER_OPENED');}});
 vm.runInContext(code,v);
 v._readScheduledRollingKmbPolicy734_=()=>({provider:'KMB_TWAP_2027',method:'TWAP'});
 assert.equal(v._ownerRunScheduledKmbFxGas734_('runPortfolioCloseBackfill2210',{}).outcome,'FX_METHOD_UNVERIFIED');
 v._readScheduledRollingKmbPolicy734_=()=>({provider:'KMB_MAR_2026',method:'MAR'});
 assert.equal(v._ownerRunScheduledKmbFxGas734_('runPortfolioCloseBackfill2210',{}).outcome,'FX_METHOD_UNVERIFIED');
 now=Date.parse('2026-12-30T22:10:00+09:00');
 v._readScheduledRollingKmbPolicy734_=()=>({provider:'KMB_MAR_2026',method:'TWAP'});
 assert.equal(v._ownerRunScheduledKmbFxGas734_('runPortfolioCloseBackfill2210',{}).outcome,'FX_METHOD_UNVERIFIED');
 assert.equal(opens,0);
});

test('prospective exact same-day NAV opt-in is immutable, optional and bounded by fallback observation window',()=>{
 const {cfg,window,days}=rollingDomesticFixture(),date=days[2].date;
 window.to='2026-12-22';
 days.push({date:window.to,status:'CLOSED',calendarEvidenceSha:hash(window.to)});
 const old=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 days[2].navRetryOnCloseBackfill=true;
 days[2].nav=days[2].nav.map(v=>({...v,targetDate:date,sameDayObservation:true,observationThrough:window.to}));
 const go=()=>clone(ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash));
 const r=go(),jobs=r.plan.jobs.filter(j=>j.sameDayObservation===true);
 assert.equal(r.publicationAuthorized,false);assert.equal(jobs.length,2);
 assert.notEqual(r.candidateSha,old.candidateSha);assert.notEqual(r.evidenceSha,old.evidenceSha);
 const active={...r.plan,rollingApproval:{fixture:true}};
 assert.equal(ctx._scheduledMarketJobs734_(active,'runPortfolioMorningKrxBackfill0845',date).length,2);
 assert.equal(ctx._scheduledMarketJobs734_(active,'runPortfolioCloseBackfill2210',date).length,2);
 assert.equal(ctx._scheduledMarketJobs734_(active,'runDailyPortfolioClose1900',date).length,1);
 for(const edit of [
  v=>delete v.nav[0].sameDayObservation,
  v=>v.nav[0].sameDayObservation=false,
  v=>delete v.nav[0].observationThrough,
  v=>v.nav[0].observationThrough=date,
  v=>v.nav[0].targetDate=window.to,
  v=>delete v.navRetryOnCloseBackfill
 ]){
  const saved=clone(days[2]);edit(days[2]);assert.throws(go,/ROLLING_DOMESTIC_PLAN_/);days[2]=saved;
 }
 assert.deepEqual(go(),r);
});
test('same-day NAV source-only observation parses exact primary date, does not retry secondary or treat older row as today',()=>{
 const today='2026-12-21',req={today,code:'F00001',from:today,to:today,closed:[],sameDayObservation:true};
 let calls=0,rows=[{wkdate:'20261218',price:'1,234.56'}];
 const io={hash,hashBytes:b=>hash(b),get(){calls++;const text=JSON.stringify({list:rows});return {status:200,bytes:Buffer.from(text),text};}};
 const first=ctx._collectIndependentNav734_(req,io,null);
 assert.equal(first.outcome,'NO_PUBLISHED_ROWS');assert.equal(calls,1);
 rows.push({wkdate:'20261221',price:'1,235.67'});
 const second=ctx._collectIndependentNav734_(req,io,null);
 assert.equal(second.outcome,'SOURCE_ONLY');assert.deepEqual(clone(second.rows),[{date:today,nav:1235.67}]);
 assert.equal(calls,2);
 assert.throws(()=>ctx._collectIndependentNavPrimary734_({...req,sameDayObservation:undefined},io),/INDEPENDENT_NAV_REQUEST/);
 assert.throws(()=>ctx._collectIndependentNavPrimary734_({...req,from:'2026-12-18'},io),/INDEPENDENT_NAV_REQUEST/);
 assert.throws(()=>ctx._collectIndependentNavPrimary734_({...req,to:'2026-12-22'},io),/INDEPENDENT_NAV_REQUEST/);
 assert.equal(calls,2);
});
test('same-day scheduled NAV observes earliest existing clock, keeps older data separate, retries later and reuses exact verified RAW',()=>{
 const f=fixture(false,true),prior=f.initial,handler='runPortfolioMorningKrxBackfill0845',first='2026-12-21',through='2026-12-22';
 let today=first,route=handler,now=Date.parse(today+'T09:00:00+09:00'),published=false,calls=[];
 const jobs=['F00001','F00002'].map(code=>({kind:'NAV',code,from:first,to:first,runDate:first,handler,
  runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),navCalendarEvidenceSha:hash(code),closed:[],sameDayObservation:true,navObservationThrough:through,navRetryOnCloseBackfill:true}));
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('same-day observation plan'),rollingApproval:{fixture:true},
  expiresAt:Date.parse('2026-12-23T00:00:00+09:00'),jobs},receipts=new Map();
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  hasVerifiedReplay:(_key,p)=>p.outcome==='SOURCE_ONLY',
  collectClose(){throw Error('UNEXPECTED_CLOSE');},collectNav(req){calls.push(clone(req));return {outcome:published?'SOURCE_ONLY':'NO_PUBLISHED_ROWS'};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const run=()=>clone(ctx._runIndependentScheduledSource734_({handler:route,today},io));
 assert.deepEqual(run().jobs.map(j=>j.outcome),['NO_PUBLISHED_ROWS','NO_PUBLISHED_ROWS']);
 assert.ok(calls.every(x=>x.sameDayObservation===true&&x.from===first&&x.to===first));
 route='runPortfolioCloseBackfill2210';now=Date.parse(today+'T22:10:00+09:00');published=true;
 assert.deepEqual(run().jobs.map(j=>j.outcome),['SOURCE_ONLY','SOURCE_ONLY']);assert.equal(calls.length,4);
 today=through;route=handler;now=Date.parse(today+'T09:00:00+09:00');
 assert.deepEqual(run().jobs,[]);assert.equal(calls.length,4);
 assert.ok([...receipts.values()].every(x=>x.scope==='SOURCE_COLLECTION_ONLY'&&x.confirmed===false&&x.sourceEvidenceVerified===false));
 receipts.clear();today=first;now=Date.parse(today+'T09:00:00+09:00');delete plan.rollingApproval;
 assert.throws(run,/INDEPENDENT_SCHEDULED_SOURCE_NAV_REQUEST/);assert.equal(calls.length,4);
});

test('hourly KMB is limited to the exact reviewed unstarted target and actual route',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 const day='2026-12-23',handler='runPendingTradeSnapshotRebuild',event={triggerUid:'fixture'},ref={sha:'fixture'};
 let configured=true,legacy=null,target=day,allowed=true,routes=[handler],checks=0;
 const env={get:k=>k.endsWith('joint_rolling_policy_refs')?(configured?'[]':null):k.endsWith('market_source_plan_ref')?JSON.stringify(ref):null,now:()=>Date.parse('2026-12-24T09:00:00+09:00')};
 v._ownerControlRecordGasEnv1680_=()=>env;
 v._confirmedInstalledPorts_=()=>({cfg:{epoch:'fixture'},ownerIo:{withVerifiedReadFence:f=>f(),readOwnerControl:()=>({ownerVerified:true,routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}});
 v._jointCashPolicy734_=()=>legacy;v._jointYearEndPolicy734_=()=>null;
 v._confirmedInputGasPort_=()=>({});v._makeConfirmedInputAuthority_=()=>({inspect:()=>({pending:true})});
 v._confirmedInputCanonical_=JSON.stringify;v._rollingPublicationConsumerSha734_=()=>null;
 v._readActiveRollingDomesticPlan734_=()=>({eligible:true,planRef:ref});
 v._confirmExistingSnapshotTrigger_=(c,e,h)=>{assert.equal(e,event);assert.equal(h,handler);checks++;};
 v._selectJointRollingKmbTarget734_=()=>({target:{date:target},planRef:ref,policy:{rolling: true,body:{scope:'JOINT_ROLLING_EXACT_SCHEDULED_734',unstartedRetryScope:allowed?'EXACT_REVIEWED_UNSTARTED_TARGET_ONLY':null,routes}}});
 const run=(d=day)=>v._ownerCollectJointMorningKmbGas734_(handler,event,d);
 assert.equal(run('2026-02-30'),null);assert.equal(checks,0);
 configured=false;assert.equal(run(),null);configured=true;
 legacy={yearEnd:true};assert.equal(run(),null);legacy=null;
 target='2026-12-22';assert.equal(run(),null);target=day;
 allowed=false;assert.equal(run(),null);allowed=true;
 routes=['runPortfolioMorningKrxBackfill0845'];assert.equal(run(),null);routes=[handler];
 assert.equal(run().outcome,'KMB_WAIT_PENDING_SOURCE');assert.equal(checks,4);
});

test('independent NAV receipt preserves bounded HTTP diagnostic without retaining rejected bodies',()=>{
 const v=vm.createContext({});vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),v);
 v._collectIndependentNav734_=(request,io)=>{io.get('a');io.get('b');try{io.get('c');}catch(_){}throw Error('INDEPENDENT_NAV_FALLBACK_UNAVAILABLE');};
 let n=0;
 const io={get:()=>{n++;if(n===3)throw Error('private token');return {status:n===1?403:503,text:'private body'};},hash:()=>'',hashBytes:()=>'',storePrivateRaw:()=>{throw Error('unexpected store');},readPrivateRaw:()=>null,decodeRaw:()=>''};
 const r=v._ownerCollectIndependentNavRaw734_({code:'F00001'},null,io);
 assert.equal(r.outcome,'PROVIDER_UNAVAILABLE');assert.equal(r.retained.length,0);
 assert.deepEqual(JSON.parse(JSON.stringify(r.transport)),[{attempt:1,status:403,outcome:'HTTP_REJECTED'},{attempt:2,status:503,outcome:'HTTP_REJECTED'},{attempt:3,status:null,outcome:'TRANSPORT_EXCEPTION'}]);
 assert.doesNotMatch(JSON.stringify(r),/private/);
});

test('hourly NAV requires exact reviewed opt-in and suppresses authentication rejection and rate-limit retry',()=>{
 const f=fixture(false,true),prior=f.initial,day='2026-12-23',today='2026-12-24',hour='runPendingTradeSnapshotRebuild';
 let now=Date.parse(today+'T10:00:00+09:00'),calls=0,status=403;
 const job={kind:'NAV',code:'F00001',from:day,to:day,runDate:today,handler:'runPortfolioMorningKrxBackfill0845',
  runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),navCalendarEvidenceSha:hash('supplier'),closed:[],navObservationThrough:'2026-12-28'};
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('hourly-reviewed'),rollingApproval:{fixture:true},
  expiresAt:Date.parse('2026-12-29T00:00:00+09:00'),jobs:[job]},receipts=new Map();
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  collectClose(){throw Error('UNEXPECTED_CLOSE');},collectNav(){calls++;return {outcome:status===200?'SOURCE_ONLY':'PROVIDER_UNAVAILABLE',transport:[{status}]};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const run=(target=day)=>clone(ctx._runIndependentScheduledSource734_({handler:hour,today,retryTargetDate:target},io));
 assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');assert.equal(calls,0);
 job.navRetryOnHourly=true;
 assert.equal(run('2026-12-22').outcome,'NO_REVIEWED_SOURCE_JOB');assert.equal(calls,0);
 assert.equal(run().jobs[0].outcome,'PROVIDER_UNAVAILABLE');assert.equal(calls,1);
 now+=3600000;assert.equal(run().jobs[0].reused,true);assert.equal(calls,1);
 receipts.clear();status=429;run();assert.equal(calls,2);now+=3600000;assert.equal(run().jobs[0].reused,true);assert.equal(calls,2);
 now+=3600000;status=200;assert.equal(run().jobs[0].outcome,'SOURCE_ONLY');assert.equal(calls,3);
 assert.equal(run().jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');assert.equal(calls,3);
 assert.ok([...receipts.values()].every(x=>x.scope==='SOURCE_COLLECTION_ONLY'&&x.confirmed===false&&x.sourceEvidenceVerified===false));
});

test('reviewed NAV calendar includes hourly opt-in in the immutable evidence only when explicit',()=>{
 const {cfg,window,days}=rollingDomesticFixture(),d=days[2].date;
 window.to='2026-12-22';days.push({date:window.to,status:'CLOSED',calendarEvidenceSha:hash(window.to)});
 days[2].navRetryOnCloseBackfill=true;days[2].nav=days[2].nav.map(v=>({...v,targetDate:d,sameDayObservation:true,observationThrough:window.to}));
 const old=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 days[2].nav[0].navRetryOnHourly=true;const next=ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash);
 assert.notEqual(old.candidateSha,next.candidateSha);assert.notEqual(old.evidenceSha,next.evidenceSha);
 const active={...next.plan,rollingApproval:{fixture:true}};
 assert.equal(ctx._scheduledMarketJobs734_(active,'runPendingTradeSnapshotRebuild',d).length,1);
 delete days[2].nav[0].observationThrough;assert.throws(()=>ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash),/NAV_HOURLY_SCOPE/);
});

test('one-shot rolling owner NAV retry binds approved exact class, source, current plan and date',()=>{
 const today='2026-12-24',target='2026-12-23',now=Date.parse(today+'T10:30:00+09:00'),handler='runPortfolioMorningKrxBackfill0845',source={sourceGeneration:13,manifestSha:hash('fixture-source')};
 const jobs=['F00001','F00002'].map(code=>({kind:'NAV',code,from:target,to:target,runDate:today,handler,runDayStatus:'OPEN',calendarEvidenceSha:hash(code),closed:[],navObservationThrough:'2026-12-28'}));
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{fixture:true},receiptSha:hash('approved plan'),expiresAt:Date.parse('2026-12-29T00:00:00+09:00'),jobs};
 const r={scope:'EXACT_REVIEWED_ROLLING_NAV_SOURCE_ONLY_734',ownerReviewed:true,today,targetDate:target,code:'F00001',approvalReceipt:'issue734-comment-123',approvedAt:now-1000,expiresAt:now+60000,planSha:plan.receiptSha,expectedSource:source};
 assert.equal(ctx._assertOwnerRollingNavSourceRetry734_(r,handler,today,now,plan,source),true);
 for(const bad of [{...r,ownerReviewed:false},{...r,code:'F00003'},{...r,expiresAt:now},{...r,targetDate:today},{...r,planSha:hash('other')},{...r,expectedSource:{...source,sourceGeneration:14}}])
  assert.throws(()=>ctx._assertOwnerRollingNavSourceRetry734_(bad,handler,today,now,plan,source),/OWNER_NAV_SOURCE_RETRY734_/);
 // No different issuer/target can sneak through the preexisting reviewed clock.
 assert.throws(()=>ctx._assertOwnerRollingNavSourceRetry734_(r,'runPendingTradeSnapshotRebuild',today,now,plan,source),/REQUEST/);
 const f=fixture(false,true),prior=f.initial,receipts=new Map(),calls=[];
 const io={hash,now:()=>now,readPrior:()=>prior,readPlan:()=>plan,readReceipt:k=>receipts.get(k)||null,collectClose(){throw Error('UNEXPECTED_CLOSE');},
  collectNav(req){calls.push(req.code);return {outcome:'SOURCE_ONLY'};},saveReceipt(k,v){const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const run=()=>ctx._runIndependentScheduledSource734_({handler,today,ownerRetryTarget:{date:target,code:'F00001'}},io);
 assert.equal(run().jobs.length,1);assert.deepEqual(calls,['F00001']);run();assert.deepEqual(calls,['F00001']);
 assert.ok([...receipts.values()].every(x=>x.confirmed===false&&x.scope==='SOURCE_COLLECTION_ONLY'));
});


test('archived FX baseline resumes exact official KMB origin without changing retained historical rows',()=>{
 const local=vm.createContext({get UrlFetchApp(){throw Error('LIVE_NETWORK');}});
 vm.runInContext(['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-kmb-collector']
  .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),local);
 const cfg={epoch:'archive-fx',projectId:'isolated',cloudAppId:'fixture',packageSha:hash('fixture-package')},
  target='2026-12-23',previous='2026-12-22',now=Date.parse('2026-12-24T10:00:00+09:00'),root='confirmed_install_'+cfg.epoch+'_';
 const source={sourceGeneration:13,manifestSha:hash('committed archive')},props=new Map(),objects=new Map();
 const encode=body=>JSON.stringify(body),mk=(kind,body)=>{
  const text=encode({...body,...cfg,kind}),sha=hash(text),name='portfolio-owner-'+cfg.epoch+'-'+kind+'-'+sha+'.json',
   ref={sha,name,id:'fixture-record-'+sha.slice(0,20)};
  objects.set(ref.id,{name,text});return ref;
 };
 const priorRaw=mk('kmb-fx-source',{target:previous});
 const archiveRef=mk('archive-day-734',{scope:'ARCHIVE_REPLAY_ONLY',ownerReviewed:true,date:previous,fxRef:priorRaw});
 props.set(root+'archive_day_'+previous,encode(archiveRef));props.set(root+'backup_standalone_'+priorRaw.sha,encode(priorRaw));
 let prior={inputs:{fx:{origin:'ARCHIVE_EXACT_734',revision:'archive-'+archiveRef.sha,data:[[previous,'USD',1335,'KMB','MAR_2026']],marketDates:{FX:previous}}}};
 const rawBytes='official-envelope-fixture',policyRef={sha:hash('policy')},witnessRef={sha:hash('witness')};
 const rawRef=mk('kmb-fx-source',{target,expectedSource:source,sourceMode:'KMB_DATED_HTML_MAR_2026',provider:'KMB_MAR_2026',
  rawSha:hash(rawBytes),responseBytes:rawBytes.length,base64:rawBytes,first:previous,closed:[],calendarEvidenceSha:hash('calendar'),observedAt:new Date(now).toISOString()});
 const index={date:target,rawRef,policyRef,morningObservationRef:witnessRef,observedSource:source};
 props.set(root+'joint_auto_kmb_'+target,encode(index));
 local.stubSource=()=>({source});
 local.stubEnvelope=()=>[['일자','매매기준율'],['2026/12/22',1335],['2026/12/23',1337.6]];
 local.stubWitness=(_e,_c,i,r,s,d)=>{assert.equal(i.morningObservationRef.sha,witnessRef.sha);assert.equal(r.rawSha,hash(rawBytes));assert.equal(s.manifestSha,source.manifestSha);assert.equal(d,target);return true;};
 vm.runInContext('_confirmedInputManifest_=stubSource;_decodeKmbDatedEnvelope734_=stubEnvelope;_verifyJointMorningKmb734_=stubWitness;',local);
 const env={hash,now:()=>now,projectId:()=>cfg.projectId,get:k=>props.get(k)??null,readAppData:r=>objects.get(r.id)};
 const run=()=>clone(local._readJointScheduledArtifacts734_(env,cfg,prior,target,()=>{throw Error('NO_BACKUP_READ');},{decodeRaw:s=>s,hashBytes:hash}));
 const original=clone(prior),retainedProps=clone([...props]);
 const good=run().components.fx;
 assert.equal(good.proof.evidence.origin,'KMB_MAR_2026');assert.equal(good.proof.originTransition.archiveRef.sha,archiveRef.sha);
 assert.equal(good.proof.originTransition.source.manifestSha,source.manifestSha);
 assert.deepEqual(good.data,[...original.inputs.fx.data,[target,'USD',1337.6,'KMB','MAR_2026']]);
 assert.deepEqual(prior,original);assert.deepEqual([...props],retainedProps);
 for(const bad of [{origin:'unverified-provider'},{revision:'archive-'+hash('wrong prior')},{data:[[previous,'USD',1335,'OTHER','MAR_2026']]}]){
  prior={inputs:{fx:{...original.inputs.fx,...bad}}};assert.throws(run,/FX_CONTRACT/);
 }
 prior=clone(original);props.delete(root+'archive_day_'+previous);assert.throws(run,/FX_CONTRACT/);props.set(root+'archive_day_'+previous,encode(archiveRef));
 props.delete(root+'backup_standalone_'+priorRaw.sha);assert.throws(run,/FX_CONTRACT/);props.set(root+'backup_standalone_'+priorRaw.sha,encode(priorRaw));
 local.stubEnvelope=()=>[['일자','매매기준율'],['2026/12/22',1335.01],['2026/12/23',1337.6]];
 vm.runInContext('_decodeKmbDatedEnvelope734_=stubEnvelope;',local);
 assert.equal(run().missing.find(x=>x.kind==='fx').reason,'FX_BASELINE_CONFLICT');
 local.stubEnvelope=()=>[['일자','매매기준율'],['2026/12/22',1335],['2026/12/23',1337.6]];
 vm.runInContext('_decodeKmbDatedEnvelope734_=stubEnvelope;',local);
 prior.inputs.fx.origin='KMB_MAR_2026';
 assert.equal(run().components.fx.proof.originTransition,undefined);
});

test('scheduled candidate binds archive-to-KMB provenance transition to current source and one appended official row',()=>{
 const f=fixture(),prior=clone(f.initial),target='2026-12-23',previous='2026-12-22',controlSha=hash('active control');
 const archiveRef={sha:hash('recovered archive')},old=prior.inputs.fx;
 old.origin='ARCHIVE_EXACT_734';old.revision='archive-'+archiveRef.sha;old.asOf=previous;old.marketDates.FX=previous;
 old.data=[[previous,'USD',1335,'KMB','MAR_2026']];old.contentSha=hash(canonical(old.data));
 const source=manifest(prior).source,archiveSha=hash('closeout'),keys=['ledger','fundUnits','referenceData'];
 const continuity={date:target,source,archiveRef:{sha:archiveSha},components:Object.fromEntries(keys.map(k=>[k,{sha:prior.inputs[k].contentSha}]))};
 const d={date:target,source,missing:[],refs:[
  {kind:'closingPrices',ref:{sha:hash('close')},rows:[[target,'005930','Domestic',125,'','NH_CLOSE']]},
  {kind:'F00001',ref:{sha:hash('nav1')},rows:[],unchanged:true},
  {kind:'F00002',ref:{sha:hash('nav2')},rows:[],unchanged:true}]};
 for(const r of d.refs)r.rowsSha=hash(canonical(r.rows));
 const transition={scope:'EXACT_ARCHIVE_KMB_CONTINUITY_734',from:old.origin,to:'KMB_MAR_2026',previousDate:previous,
  archiveRef,previousRevision:old.revision,source};
 const fx=old.data.concat([[target,'USD',1337.6,'KMB','MAR_2026']]);
 const p={date:target,source,missing:[],continuity,components:{
  ...Object.fromEntries(keys.map(k=>[k,{status:'UNCHANGED_VERIFIED',data:prior.inputs[k].data,contentSha:prior.inputs[k].contentSha}])),
  fx:{status:'CHANGED_VERIFIED',data:fx,proof:{retainedFxRef:{sha:hash('fx')},data:fx,evidence:{origin:'KMB_MAR_2026',marketDates:{FX:target}},originTransition:transition}}
 }};
 const now=Date.parse('2026-12-24T10:00:00+09:00'),env={hash,now:()=>now};
 const before={source,controlSha,pending:false,singleWriter:true,priorAttempt:'NOT_STARTED',snapshotDates:[previous]};
 const io={inspect:()=>before,calculate:()=>({confirmed:true,rows:[[target,'fixture']]}),verifyCloseoutContinuity:()=>({
  verified:true,date:target,proofSha:hash('continuity'),archiveSha,source,controlSha,coveredThrough:Date.parse('2026-12-24T00:00:00+09:00')})};
 const go=()=>clone(ctx._prepareJointScheduledCashCandidate734_(env,{},prior,target,{},io,()=>d,()=>p));
 const good=go();assert.equal(good.outcome,'JOINT_SCHEDULED_CANDIDATE_NOT_APPROVED');assert.equal(good.publicationAuthorized,false);
 assert.equal(good.evidence.fx.origin,'KMB_MAR_2026');assert.deepEqual(good.proofs.fx.originTransition,transition);
 assert.deepEqual(good.data.fx,fx);assert.equal(prior.inputs.fx.origin,'ARCHIVE_EXACT_734');
 for(const bad of [{source:{...source,manifestSha:hash('other')}},{archiveRef:{sha:hash('other')}},{previousRevision:'wrong'},{to:'OTHER'}]){
  p.components.fx.proof.originTransition={...transition,...bad};assert.throws(go,/FX_SCOPE/);
 }
 p.components.fx.proof.originTransition=transition;
 const changed=old.data.concat([[target,'USD',1337.6,'OTHER','MAR_2026']]);p.components.fx.data=changed;p.components.fx.proof.data=changed;
 assert.throws(go,/FX_ROWS/);
 assert.equal(f.writes(),0);
});


test('all NAV collection routes skip the same exact denied receipt even after plan or input generation changes',()=>{
 const f=fixture(false,true),prior=clone(f.initial),today='2026-12-24',day='2026-12-23',morning='runPortfolioMorningKrxBackfill0845',night='runPortfolioCloseBackfill2210',hour='runPendingTradeSnapshotRebuild';
 const job={kind:'NAV',code:'F00001',from:day,to:day,runDate:today,handler:morning,runDayStatus:'OPEN',calendarEvidenceSha:hash('cal'),navCalendarEvidenceSha:hash('supplier'),closed:[],navObservationThrough:'2026-12-28',navRetryOnCloseBackfill:true,navRetryOnHourly:true};
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('first reviewed'),rollingApproval:{fixture:true},expiresAt:Date.parse('2026-12-29T00:00:00+09:00'),jobs:[job]},receipts=new Map();
 let now=Date.parse(today+'T10:00:00+09:00'),calls=0,pinChecks=0;
 const io={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  readNavAccessDenials(){pinChecks++;return {};},
  collectClose(){throw Error('CLOSE');},collectNav(){calls++;return {outcome:'PROVIDER_UNAVAILABLE',code:'F00001',transport:[{attempt:1,status:null,outcome:'TRANSPORT_EXCEPTION'},{attempt:2,status:403,outcome:'HTTP_REJECTED'}]};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 const run=(handler,extra={})=>clone(ctx._runIndependentScheduledSource734_({handler,today,...extra},io));
 const first=run(morning);assert.equal(first.jobs[0].outcome,'PROVIDER_UNAVAILABLE');assert.equal(calls,1);
 const preserved=clone([...receipts.values()]);
 now+=3600000;plan.receiptSha=hash('different reviewed successor');prior.generation++;
 for(const [route,extra] of [[morning,{}],[night,{}],[hour,{retryTargetDate:day}],[morning,{ownerRetryTarget:{date:day,code:'F00001'}}]]){
  const v=run(route,extra);assert.equal(v.jobs[0].accessDenied,true);assert.equal(v.jobs[0].receiptSha,first.jobs[0].receiptSha);assert.equal(calls,1);
 }
 assert.deepEqual(clone([...receipts.values()]),preserved);assert.equal(pinChecks,5);
});

test('read-only retained NAV denial is pinned by class and route across later plan windows',()=>{
 const cfg={epoch:'denial-fixture'},root='confirmed_install_'+cfg.epoch+'_',day='2026-12-23',now=Date.parse('2026-12-24T11:28:50+09:00');
 const code='F00001',spec={kind:'NAV',code,from:day,to:day},key=hash(canonical(spec)),receiptSha=hash('retained deny'),ref={sha:receiptSha,id:'mock-receipt'};
 const rec={scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'PROVIDER_UNAVAILABLE',job:spec,jobSha:key,planSha:hash('old plan'),receiptSha,observedAt:now-1000,result:{code,transport:[{attempt:1,status:null},{attempt:2,status:403}]}};
 const p=new Map([[root+'market_source_'+key,JSON.stringify(ref)]]);let writes=0;
 const env={hash,now:()=>now,get:k=>p.get(k)??null,set(k,v){writes++;p.set(k,v);},withUserLock:fn=>fn()};
 const read=(r,k)=>{assert.equal(k,'market-source-result');assert.equal(r.sha,receiptSha);return rec;};
 const oldPlan={jobs:[spec]},newPlan={jobs:[{...spec,from:'2026-12-24',to:'2026-12-24'}]};
 const go=plan=>clone(ctx._ownerReadScheduledNavDenials734_(env,cfg,plan,code,read));
 assert.deepEqual(go(oldPlan),{SECONDARY:receiptSha});assert.equal(writes,1);
 assert.deepEqual(go(newPlan),{SECONDARY:receiptSha});assert.equal(writes,1);
 assert.deepEqual(clone(ctx._ownerReadScheduledNavDenials734_(env,cfg,newPlan,'F00002',read)),{});
 assert.equal(p.get(root+'market_source_'+key),JSON.stringify(ref));
 rec.job={...spec,code:'F00002'};assert.throws(()=>go(newPlan),/DENIAL_EVIDENCE/);
});

test('new exact target uses unaffected official primary only, primary denial blocks just that class',()=>{
 const f=fixture(false,true),today='2026-12-28',day='2026-12-24',handler='runPortfolioMorningKrxBackfill0845',prior=f.initial;
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{fixture:true},receiptSha:hash('reviewed successor'),
  expiresAt:Date.parse('2027-01-04T00:00:00+09:00'),jobs:['F00001','F00002'].map(code=>({kind:'NAV',code,from:day,to:day,runDate:today,handler,runDayStatus:'OPEN',calendarEvidenceSha:hash(code),closed:[],navObservationThrough:'2026-12-30'}))};
 const receipts=new Map(),calls=[];let access={SECONDARY:hash('old denied secondary')};
 const io={hash,now:()=>Date.parse(today+'T10:00:00+09:00'),readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>receipts.get(k)||null,
  readNavAccessDenials:code=>code==='F00001'?access:{},collectClose(){throw Error('CLOSE');},collectNav(r){calls.push(clone(r));return {outcome:'SOURCE_ONLY'};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;}};
 let r=ctx._runIndependentScheduledSource734_({handler,today},io);
 assert.equal(r.jobs.length,2);assert.equal(calls.find(x=>x.code==='F00001').officialPrimaryOnly,true);assert.equal(calls.find(x=>x.code==='F00002').officialPrimaryOnly,undefined);
 receipts.clear();calls.splice(0);access={PRIMARY:hash('denied primary'),SECONDARY:hash('old secondary')};
 r=ctx._runIndependentScheduledSource734_({handler,today},io);
 assert.equal(r.jobs[0].accessDenied,true);assert.equal(r.jobs[0].accessDenialReceiptSha,access.PRIMARY);assert.equal(r.jobs[0].receiptSha,undefined);
 assert.deepEqual(calls.map(x=>x.code),['F00002']);
});

test('live NAV no longer invokes fallback after primary 401/403 or retained secondary denial',()=>{
 const request={code:'F00001',from:'2026-12-23',to:'2026-12-23',today:'2026-12-24',closed:[],enforceAccessPolicy:true};
 for(const status of [401,403,503]){
  let calls=0;const io={hash,hashBytes:hash,get(){calls++;return {status};}};
  const r=ctx._collectIndependentNav734_({...request,...(status===503?{officialPrimaryOnly:true}:{})},io,null);
  assert.equal(r.outcome,'PROVIDER_UNAVAILABLE');assert.equal(calls,1);
 }
 let calls=0;const body=JSON.stringify({list:[{wkdate:'20261223',price:'1,856.66'}]}),io={hash,hashBytes:hash,get(){calls++;return {status:200,text:body,bytes:body};}};
 const recovered=ctx._collectIndependentNav734_({...request,officialPrimaryOnly:true},io,null);
 assert.equal(recovered.outcome,'SOURCE_ONLY');assert.equal(recovered.source,'HANWHA_PRIMARY');assert.equal(calls,1);
 assert.deepEqual(clone(recovered.rows),[{date:request.to,nav:1856.66}]);
});


test('a denied NAV attempt retains the access receipt even when input source drifts before current pointer save',()=>{
 const f=fixture(false,true),today='2026-12-24',day='2026-12-23',handler='runPortfolioMorningKrxBackfill0845';
 let prior=clone(f.initial),saved=0,retained=null;
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',receiptSha:hash('approved source'),rollingApproval:{fixture:true},
  expiresAt:Date.parse('2026-12-29T00:00:00+09:00'),jobs:[{kind:'NAV',code:'F00001',from:day,to:day,runDate:today,handler,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),closed:[]}]};
 const io={hash,now:()=>Date.parse(today+'T10:00:00+09:00'),readPlan:()=>plan,readPrior:()=>prior,readReceipt:()=>null,
  collectClose(){throw Error('CLOSE');},collectNav(){prior=clone(prior);prior.generation++;return {outcome:'PROVIDER_UNAVAILABLE',code:'F00001',retained:[],transport:[{attempt:2,status:403}]};},
  saveReceipt(){saved++;throw Error('do not move pointer');},retainUnlinkedReceipt(jobSha,record){retained={jobSha,record:clone(record)};}};
 assert.throws(()=>ctx._runIndependentScheduledSource734_({handler,today},io),/SOURCE_DRIFT/);
 assert.equal(saved,0);assert.equal(retained.record.outcome,'PROVIDER_UNAVAILABLE');assert.deepEqual(retained.record.result.retained,[]);
 assert.equal(retained.record.result.transport[0].status,403);assert.equal(retained.record.source.sourceGeneration,f.initial.generation);
});

test('KOFIA official display receipt is distinct, exact-date and cross-checked against three committed anchors',()=>{
 const f=fixture(false,true),prior=clone(f.initial),date='2026-12-23',today='2026-12-24';
 prior.inputs.nav.data=['2026-12-18','2026-12-21','2026-12-22'].map((d,i)=>[d,'F00001','Hanwha Fund',1000+i,d,1000,1000+i,'','HANWHA_2045_CRPE']);
 const capture={schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',
  sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',
  observedAt:'2026-12-24T03:00:00.000Z',isin:'K55213C50702',shortCode:'C5070',
  fundName:'한화 LIFEPLUS 적격TDF 2045 증권 투자신탁(주식혼합-재간접형) C-RPE(퇴직연금)',targetDate:date,
  visibleRows:['2026/12/23 1,003.25 -1.1 100 50 0 0 0 0 0 K55213C50702','2026/12/22 1,002 0 100 50 0 0 0 0 0 K55213C50702','2026/12/21 1,001 0 100 50 0 0 0 0 0 K55213C50702','2026/12/18 1,000 0 100 50 0 0 0 0 0 K55213C50702']};
 const request={code:'F00001',from:date,to:date,today,closed:[]},now=Date.parse('2026-12-24T03:02:00.000Z');
 const text=JSON.stringify(capture),r=ctx._parseKofiaHanwhaDisclosure734_(request,prior,{hash},text,now);
 assert.equal(r.source,'KOFIA_OFFICIAL_DISPLAY');assert.equal(r.evidenceType,'RENDERED_OFFICIAL_TABLE_ROWS');
 assert.deepEqual(clone(r.rows),[{date,nav:1003.25}]);assert.equal(r.rawSha,hash(text));
 assert.equal(r.confirmed,false);assert.equal(r.sourceEvidenceVerified,false);
 for(const mutate of [
  p=>p.isin='WRONG',p=>p.shortCode='BAD',p=>p.captureType='HTTP_RAW',p=>p.targetDate=today,
  p=>p.observedAt='2026-12-25T03:00:00.000Z',p=>p.visibleRows[1]=p.visibleRows[1].replace('1,002','1,099'),
  p=>p.visibleRows[0]=p.visibleRows[0].replace('2026/12/23','2026/12/22'),
  p=>p.visibleRows.push(p.visibleRows[0]),p=>p.sourceUrl='https://other.example/'
 ]){
  const p=clone(capture);mutate(p);assert.throws(()=>ctx._parseKofiaHanwhaDisclosure734_(request,prior,{hash},JSON.stringify(p),now),/KOFIA_NAV_/);
 }
 const stored=new Map(),rawIo={hash,hashBytes:hash,decodeRaw:b=>String(b),storePrivateRaw(meta,b){stored.set('receipt',b);return 'receipt';},readPrivateRaw:r=>stored.get(r)};
 const result=ctx._ownerCollectKofiaHanwhaDisclosure734_(request,prior,rawIo,{text,bytes:text,sha:hash(text)},now);
 assert.equal(result.outcome,'SOURCE_ONLY');assert.equal(result.retained[0].evidenceType,'RENDERED_OFFICIAL_TABLE_ROWS');
 assert.equal(result.transport.length,0);assert.equal(stored.size,1);
 assert.equal(ctx._ownerCollectKofiaHanwhaDisclosure734_(request,prior,rawIo,{text,bytes:text,sha:hash('tampered')},now).outcome,'PARTIAL_SOURCE_ONLY');
});

test('KOFIA privately owned inbox verifies app-created mailbox digest, version, exact target and receipt digest',()=>{
 const file='file_987654321012345',date='2026-12-23',text='official display receipt';
 let payload=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[{date,sha:hash(text),text}]});
 const meta={id:file,name:'Portfolio734-KOFIA-NAV-Inbox-v1.json',mimeType:'application/json',ownedByMe:true,shared:false,trashed:false,spaces:['drive'],version:'1'};
 let reads=0,change=false;
 const io={metadata(id){assert.equal(id,file);reads++;return {...meta,version:change&&reads>1?'2':'1',size:String(payload.length),sha256Checksum:hash(payload)};},media:()=>payload,hashBytes:hash,decodeRaw:b=>b,encodeText:t=>t};
 assert.equal(ctx._readKofiaHanwhaDisclosureInbox734_(file,date,io).sha,hash(text));
 assert.equal(ctx._readKofiaHanwhaDisclosureInbox734_(file,'2026-12-24',io),null);
 reads=0;change=true;assert.throws(()=>ctx._readKofiaHanwhaDisclosureInbox734_(file,date,io),/KOFIA_INBOX_DRIFT/);change=false;
 payload=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[{date,sha:hash(text),text},{date,sha:hash(text),text}]});
 assert.throws(()=>ctx._readKofiaHanwhaDisclosureInbox734_(file,date,io),/KOFIA_INBOX_DUPLICATE/);
 payload=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[{date,sha:hash(text),text:'modified'}]});
 assert.throws(()=>ctx._readKofiaHanwhaDisclosureInbox734_(file,date,io),/KOFIA_INBOX_RECEIPT_DIGEST/);
 meta.shared=true;assert.throws(()=>ctx._readKofiaHanwhaDisclosureInbox734_(file,date,io),/KOFIA_INBOX_FILE/);
});

test('KOFIA source-only receipt can replace an unavailable exact target without retrying denied transport; other NAV remains independent',()=>{
 const f=fixture(false,true),today='2026-12-24',day='2026-12-23',handler='runPortfolioMorningKrxBackfill0845',prior=f.initial;
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{fixture:true},receiptSha:hash('reviewed source'),
  expiresAt:Date.parse('2026-12-29T00:00:00+09:00'),jobs:['F00001','F00002'].map(code=>({kind:'NAV',code,from:day,to:day,runDate:today,handler,runDayStatus:'OPEN',calendarEvidenceSha:hash(code),closed:[]}))};
 let reads=0,collectorCalls=0,primaryCalls=[],receipt={text:'separate proof'},saved=new Map();
 const io={hash,now:()=>Date.parse(today+'T10:00:00+09:00'),readPlan:()=>plan,readPrior:()=>prior,readReceipt:k=>saved.get(k)||null,
  readNavAccessDenials:code=>code==='F00001'?{PRIMARY:hash('old refusal'),SECONDARY:hash('old refusal2')}:{},
  readKofiaDisclosure(spec){assert.equal(spec.code,'F00001');reads++;return receipt;},
  collectKofiaDisclosure(r,p,e){assert.equal(e,receipt);collectorCalls++;return {outcome:'SOURCE_ONLY',source:'KOFIA_OFFICIAL_DISPLAY'};},
  collectClose(){throw Error('CLOSE');},collectNav(r){primaryCalls.push(r.code);return {outcome:'SOURCE_ONLY'};},
  saveReceipt(k,v){const receiptSha=hash(canonical(v));saved.set(k,{...v,receiptSha});return receiptSha;}};
 let result=ctx._runIndependentScheduledSource734_({handler,today},io);
 assert.equal(result.jobs[0].outcome,'SOURCE_ONLY');assert.equal(collectorCalls,1);assert.equal(reads,1);
 assert.deepEqual(primaryCalls,['F00002']);assert.equal(saved.size,2);
 result=ctx._runIndependentScheduledSource734_({handler,today},io);
 assert.equal(result.jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');assert.equal(reads,1);assert.equal(collectorCalls,1);
 saved.clear();receipt=null;result=ctx._runIndependentScheduledSource734_({handler,today},io);
 assert.equal(result.jobs[0].accessDenied,true);assert.equal(collectorCalls,1);assert.equal(reads,2);
 assert.deepEqual(primaryCalls,['F00002','F00002']);
});

test('KOFIA retained receipt replay reconstructs exact NAV extract, rejects changed bytes and never calls provider',()=>{
 const f=fixture(false,true),prior=clone(f.initial),date='2026-12-23',today='2026-12-24';
 prior.inputs.nav.data=['2026-12-18','2026-12-21','2026-12-22'].map((d,i)=>[d,'F00001','Hanwha Fund',1000+i,d,1000,1000+i,'','HANWHA_2045_CRPE']);
 prior.inputs.nav.contentSha=hash(canonical(prior.inputs.nav.data));prior.inputs.nav.asOf='2026-12-22';
 prior.inputs.fundUnits.data=[['F00001','Hanwha Fund','HANWHA_2045_CRPE','2026-12-09',1000,'']];
 prior.inputs.fundUnits.contentSha=hash(canonical(prior.inputs.fundUnits.data));
 const capture={schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',
  sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',
  observedAt:'2026-12-24T03:00:00.000Z',isin:'K55213C50702',shortCode:'C5070',fundName:'한화 LIFEPLUS 적격TDF 2045 증권 투자신탁(주식혼합-재간접형) C-RPE(퇴직연금)',targetDate:date,
  visibleRows:['2026/12/23 1,003.25 -1.1 100 50 0 0 0 0 0 K55213C50702','2026/12/22 1,002 0 100 50 0 0 0 0 0 K55213C50702','2026/12/21 1,001 0 100 50 0 0 0 0 0 K55213C50702','2026/12/18 1,000 0 100 50 0 0 0 0 0 K55213C50702']};
 const spec={kind:'NAV',code:'F00001',from:date,to:date},job={...spec,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('calendar'),closed:[]};
 const now=Date.parse('2026-12-24T03:02:00.000Z'),text=JSON.stringify(capture);
 let stored=text;const io={hash,hashBytes:hash,decodeRaw:b=>b,storePrivateRaw(meta,b){stored=b;return 'proof';},readPrivateRaw:()=>stored,get(){throw Error('LIVE_PROVIDER_MUST_NOT_RUN');}};
 const result=ctx._ownerCollectKofiaHanwhaDisclosure734_({...spec,today,closed:[]},prior,io,{bytes:text,text,sha:hash(text)},now);
 const source=manifest(prior).source,record={scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,outcome:'SOURCE_ONLY',receiptSha:hash('receipt'),planSha:hash('plan'),job:spec,jobSha:hash(canonical(spec)),source,observedAt:now,result};
 const replay=ctx._replayScheduledMarketResult734_(prior,record,job,io,true);
 assert.equal(replay.publicationAuthorized,false);assert.equal(replay.extracts.length,1);
 assert.equal(replay.extracts[0].rows[0][3],1003.25);assert.equal(replay.extracts[0].rows[0][6],1003);
 assert.equal(replay.extracts[0].rows[0][4],date);
 stored=text.replace('1,003.25','1,004.25');
 assert.throws(()=>ctx._replayScheduledMarketResult734_(prior,record,job,io,true),/RAW_HASH/);
});

test('scheduled joint recovery reconciles a lost evaluation response with exact readback and never republishes',()=>{
 const date='2026-12-23',from={sourceGeneration:13,manifestSha:hash('from')},to={sourceGeneration:14,manifestSha:hash('to')};
 const intent={date,expectedSource:from,nextSource:to,reviewSha:hash('review'),reviewRef:{sha:hash('review')},policySha:hash('policy'),controlSha:hash('control'),evidenceSha:hash('evidence'),impacts:[{date,rowsSha:hash('rows')}]};
 const publicationSha=hash('publication'),receipt={verified:true,source:to,reviewSha:intent.reviewSha,publicationSha,dates:[date]};
 const ctx=vm.createContext({_confirmedInputCanonical_:canonical});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),ctx);
 let journal,writes,evals,rows,trace,readBudget,mode;
 function reset(m){journal={state:'PERSISTED',intent,publicationSha};writes=0;evals=0;rows=false;trace=[];readBudget=true;mode=m;}
 const io={budget:{scheduled:true,mayStart:ms=>ms!==45000||readBudget,trace:(p,s)=>trace.push([p,s])},readJournal:()=>journal,
  writeJournal:v=>{journal=v;},inspect:()=>({source:to,pending:false,singleWriter:true,controlSha:intent.controlSha}),
  inspectCommit:()=>receipt,verifyAdmission:()=>assert.fail('already issued'),canEvaluate:()=>true,
  publish:()=>{writes++;assert.fail('never republish');},readImpact:()=>({verified:true,source:to,publicationSha,checks:[{date,state:rows?'VERIFIED':'PENDING',...(rows?{rowsSha:intent.impacts[0].rowsSha}:{})}]}),
  evaluate:()=>{evals++;if(mode==='lost-after-save'||mode==='budget-after-save')rows=true;if(mode==='budget-after-save')readBudget=false;throw Error('CONFIRMED_JOB_COMMIT_READBACK');},now:()=>1234};
 reset('lost-after-save');
 assert.equal(ctx._runJointScheduledOutcome734_(date,null,io).outcome,'VERIFIED_READBACK');
 assert.equal(journal.state,'VERIFIED_READBACK');assert.equal(evals,1);assert.equal(writes,0);
 assert.ok(trace.some(([p,s])=>p==='JOINT_EVALUATION'&&s==='FAILED'));
 assert.ok(trace.some(([p,s])=>p==='JOINT_EVALUATION_READBACK'&&s==='RETURNED'));
 assert.equal(ctx._runJointScheduledOutcome734_(date,null,io).outcome,'ALREADY_VERIFIED');assert.equal(evals,1);
 reset('not-saved');
 assert.throws(()=>ctx._runJointScheduledOutcome734_(date,null,io),/CONFIRMED_JOB_COMMIT_READBACK/);
 assert.equal(journal.state,'PERSISTED');assert.equal(evals,1);assert.equal(writes,0);
 reset('budget-after-save');
 assert.throws(()=>ctx._runJointScheduledOutcome734_(date,null,io),/CONFIRMED_JOB_COMMIT_READBACK/);
 assert.equal(journal.state,'PERSISTED');readBudget=true;
 assert.equal(ctx._runJointScheduledOutcome734_(date,null,io).outcome,'VERIFIED_READBACK');assert.equal(evals,1);assert.equal(writes,0);
});

// Synthetic display rows only. No operational RAW or provider calls.
function kbDisplay814(){
 const prior=clone(fixture(false,true).initial),date='2026-12-24',today='2026-12-28',code='F00002';
 const dates=['2026-12-21','2026-12-22','2026-12-23',date,today];
 const prices=['1,984.21','2,037.34','1,988.29','2,003.66','2,013.26'];
 prior.inputs.nav.data=dates.slice(0,3).map((d,i)=>{
  const v=Number(prices[i].replace(',',''));return [d,code,'KB Fund',v,d,1000,Math.round(v),'','KB_VALUE_ST'];
 });
 prior.inputs.nav.contentSha=hash(canonical(prior.inputs.nav.data));prior.inputs.nav.asOf=dates[2];
 prior.inputs.fundUnits.data=[[code,'KB Fund','KB_VALUE_ST','2026-12-09',1000,'']];
 prior.inputs.fundUnits.contentSha=hash(canonical(prior.inputs.fundUnits.data));
 const display={schema:'KOFIA_PUBLIC_DISCLOSURE_V1',captureType:'RENDERED_OFFICIAL_TABLE_ROWS',
  sourceUrl:'https://dis.kofia.or.kr/websquare/index.jsp?w2xPath=/wq/fundann/DISFundStdPrcStut.xml&divisionId=MDIS01004002000000&serviceId=SDIS01004002000',
  observedAt:'2026-12-28T06:50:00.000Z',targetDate:date,isin:'KR5223AQ0185',shortCode:'AQ018',
  fundName:'KB 밸류 포커스 소득공제 증권 전환형 자투자신탁(주식) S-T',
  visibleRows:dates.map((d,i)=>d.replaceAll('-','/')+' '+prices[i]+' 0 100 50 0 0 0 0 0 KR5223AQ0185')};
 const now=Date.parse('2026-12-28T07:00:00.000Z'),handler='runPortfolioMorningKrxBackfill0845';
 const spec={kind:'NAV',code,from:date,to:date},req={...spec,today,closed:[]};
 const job={...spec,handler,runDate:today,runDayStatus:'OPEN',calendarEvidenceSha:hash('cal'),closed:[],navObservationThrough:'2026-12-30'};
 const receipt=()=>{const text=JSON.stringify(display);return {text,bytes:text,sha:hash(text)};};
 const writes=[],io={hash,hashBytes:hash,decodeRaw:x=>x,readPrivateRaw:()=>writes.at(-1).bytes,
  storePrivateRaw(meta,bytes){writes.push({meta,bytes});return 'proof';},get(){assert.fail('no provider');}};
 const collect=()=>ctx._ownerCollectKofiaHanwhaDisclosure734_(req,prior,io,receipt(),now);
 return {prior,display,receipt,collect,io,writes,handler,job,spec,req,now,today,date};
}
test('KB KOFIA exact scheduled source, denied transports stay closed and retained bytes replay once',()=>{
 const f=kbDisplay814(),{prior,job,io,now,today,handler}=f;
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{fixture:true},receiptSha:hash('plan'),
  expiresAt:Date.parse('2026-12-31T00:00:00+09:00'),jobs:[job]};
 let saved=null,reads=0,network=0;
 const ports={hash,now:()=>now,readPlan:()=>plan,readPrior:()=>prior,readReceipt:()=>saved,
  readNavAccessDenials:()=>({PRIMARY:hash('403'),SECONDARY:hash('401')}),
  readKofiaKbDisclosure(){reads++;return f.receipt();},
  readKofiaDisclosure(){assert.fail('Hanwha');},
  collectKofiaDisclosure:(r,p,e)=>ctx._ownerCollectKofiaHanwhaDisclosure734_(r,p,io,e,now),
  collectNav(){network++;throw Error('denied');},collectClose(){assert.fail();},
  saveReceipt(k,v){saved={...v,receiptSha:hash(canonical(v))};return saved.receiptSha;}};
 const run=()=>ctx._runIndependentScheduledSource734_({handler,today},ports);
 assert.equal(run().jobs[0].outcome,'SOURCE_ONLY');
 assert.equal(saved.result.classId,'KR5223AQ0185');assert.equal(saved.result.sourceRequests,0);
 assert.equal(f.writes[0].meta.scope,'F00002R1');assert.equal(saved.result.confirmed,false);
 const replay=()=>ctx._replayScheduledMarketResult734_(prior,saved,job,io,true);
 const out=replay();assert.equal(out.publicationAuthorized,false);
 assert.equal(out.extracts.length,1);assert.equal(out.extracts[0].rows[0][3],2003.66);
 assert.equal(out.extracts[0].rows[0][4],f.date);
 run();assert.deepEqual([reads,network,f.writes.length],[1,0,1]);
 f.writes[0].bytes+=' ';assert.throws(replay,/RAW_HASH/);
 saved=null;ports.readKofiaKbDisclosure=()=>null;
 assert.equal(run().jobs[0].accessDenied,true);assert.equal(network,0);
});
test('KB KOFIA rejects wrong class, exact date, mismatched or absent anchors and conflicts before writing',()=>{
 for(const mutate of [
  f=>f.display.shortCode='C5070',f=>f.display.isin='K55213C50702',f=>f.display.fundName=f.display.fundName.replace('S-T','S'),
  f=>f.display.targetDate=f.today,f=>f.display.visibleRows.splice(3,1),f=>f.display.visibleRows.push(f.display.visibleRows[3]),
  f=>f.display.visibleRows[0]=f.display.visibleRows[0].replace('KR5223AQ0185','K55213C50702'),
  f=>f.display.observedAt='2026-12-28T07:00:01.000Z',f=>f.req.from='2026-12-23',f=>f.req.closed=[f.date],
  f=>f.prior.inputs.nav.data.pop(),f=>f.prior.inputs.nav.data[0][8]='HANWHA_2045_CRPE',
  ...[0,1,2].map(i=>f=>f.prior.inputs.nav.data[i][3]++),
  f=>f.prior.inputs.nav.data.push([f.date,'F00002','KB Fund',1234,f.date,1000,1234,'','KB_VALUE_ST'])
 ]){
  const f=kbDisplay814();mutate(f);const r=f.collect();
  assert.equal(r.outcome,'PARTIAL_SOURCE_ONLY');assert.equal(r.code,'F00002');assert.equal(f.writes.length,0);
 }
});
test('KB KOFIA requires matching private inbox and stable version alongside Hanwha V1',()=>{
 const f=kbDisplay814(),file='file_123456789012345',text=f.receipt().text;
 const payload=JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[{date:f.date,text,sha:hash(text)}]});
 let name='Portfolio734-KOFIA-AQ018-Inbox-v1.json',drift=false,n=0;
 const io={metadata:()=>({name,id:file,ownedByMe:true,shared:false,trashed:false,spaces:['drive'],mimeType:'application/json',
  version:drift&&n++?'2':'1',size:String(payload.length),sha256Checksum:hash(payload)}),media:()=>payload,hashBytes:hash,decodeRaw:x=>x,encodeText:x=>x};
 const read=code=>ctx._readKofiaHanwhaDisclosureInbox734_(file,f.date,io,code);
 assert.equal(read('F00002').sha,hash(text));assert.throws(()=>read('F00001'),/INBOX_FILE/);
 drift=true;assert.throws(()=>read('F00002'),/INBOX_DRIFT/);
 name='Portfolio734-KOFIA-NAV-Inbox-v1.json';assert.throws(()=>read('F00002'),/INBOX_FILE/);
 assert.equal(ctx._readKofiaHanwhaDisclosureGas734_({get:k=>{assert.ok(k.endsWith('_kofia_aq018_receipt_mailbox_id'));return null;}},{epoch:'e'},f.spec),null);
});
test('KB KOFIA refuses input digest mismatch and changed private readback',()=>{
 const f=kbDisplay814(),bad={...f.receipt(),sha:hash('wrong')};
 assert.equal(ctx._ownerCollectKofiaHanwhaDisclosure734_(f.req,f.prior,f.io,bad,f.now).reason,'KOFIA_NAV_DIGEST');
 assert.equal(f.writes.length,0);f.io.readPrivateRaw=()=>'';assert.throws(f.collect,/KOFIA_NAV_READBACK/);
});

function transferFixture734(){
 const f=kbDisplay814(),c=vm.createContext({_parseKofiaHanwhaDisclosure734_:ctx._parseKofiaHanwhaDisclosure734_,
  _readKofiaHanwhaDisclosureInbox734_:ctx._readKofiaHanwhaDisclosureInbox734_});
 vm.runInContext(readFileSync(new URL('./confirmed-kb-disclosure-transfer734.gs.txt',import.meta.url),'utf8'),c);
 const id='owner_private_exchange_734',req={...f.req,slot:'16:30',mailboxId:id};
 // Independent dates, no 12/24 production price replay.
 f.prior.inputs.nav.data.forEach((r,i)=>r[3]=101+i);
 f.display.visibleRows=f.display.visibleRows.map((s,i)=>s.replace(/ [0-9,.]+ /,' '+(101+i)+' '));
 let bytes=Buffer.from(JSON.stringify({schema:'KOFIA_PUBLIC_DISCLOSURE_MAILBOX_V1',receipts:[]}));
 const state={v:1,writes:0,observations:0,id};
 const io={mailboxId:()=>state.id,current:()=>true,conditionalUpdateVerified:true,lock:fn=>fn(),
  observation:r=>{state.observations++;const text=JSON.stringify(f.display,null,1);
   return {slot:r.slot,kind:f.display.captureType,targetDate:r.to,code:r.code,text,receiptSha:hash(text),completeRange:true};},
  hash,hashBytes:hash,encodeText:t=>Buffer.from(t),decodeRaw:b=>b.toString('utf8'),now:()=>f.now,
  metadata:()=>({id,name:'Portfolio734-KOFIA-AQ018-Inbox-v1.json',ownedByMe:true,isAppAuthorized:true,shared:false,
   trashed:false,mimeType:'application/json',spaces:['drive'],size:String(bytes.length),sha256Checksum:hash(bytes),
   version:String(state.v),etag:'"rev'+state.v+'"'}),
  media:()=>bytes,replaceIfMatch:(file,tag,b)=>{
   assert.equal(file,id);assert.equal(tag,'"rev'+state.v+'"');state.writes++;bytes=b;state.v++;return 200;
  }};
 const run=()=>c._transferKbObservedDisclosure734_(req,f.prior,io).outcome;
 return {run,req,io,state,f,c};
}
test('AQ018 transfer preserves exact bytes, next observation deduplicates, 22:10 reads only',()=>{
 const {run,req,io,state,f}=transferFixture734();
 assert.equal(run(),'INBOX_VERIFIED');req.slot='19:30';assert.equal(run(),'ALREADY_VERIFIED');
 req.slot='22:10';assert.equal(run(),'UNBOUND');
 const saved=ctx._readKofiaHanwhaDisclosureInbox734_(state.id,req.to,io,'F00002');
 assert.equal(saved.text,JSON.stringify(f.display,null,1));assert.equal(saved.sha,hash(saved.text));
 assert.equal(state.observations,1);assert.equal(state.writes,1);
 req.slot='19:30';req.expectedSha=hash('conflict');assert.equal(run(),'INBOX_CONFLICT');assert.equal(state.writes,1);
});
test('AQ018 transfer separates refusal, unpublished, temporary and unavailable observations',()=>{
 for(const status of [401,403,429,503]){
  const {io,run,state}=transferFixture734();io.observation=()=>({status});
  assert.equal(run(),status<429?'ACCESS_DENIED':'TRANSIENT');assert.equal(state.writes,0);
 }
 const x=transferFixture734();x.f.display.visibleRows.splice(3,1);assert.equal(x.run(),'UNPUBLISHED');
 x.io.observation=()=>null;assert.equal(x.run(),'OBSERVATION_UNAVAILABLE');assert.equal(x.state.writes,0);
});
test('AQ018 transfer fails closed on unverified CAS, ID, application ownership, anchor drift, race and conflicting update',()=>{
 for(const [alter,reason] of [
  [x=>x.io.conditionalUpdateVerified=false,'CAS_UNAVAILABLE'],
  [x=>x.state.id='another_mailbox_id','FENCE_CHANGED'],
  [x=>{const m=x.io.metadata;x.io.metadata=()=>({...m(),isAppAuthorized:false});},'INBOX_CONFLICT'],
  [x=>x.f.prior.inputs.nav.data[1][3]++,'EVIDENCE_INVALID'],
  [x=>x.io.lock=fn=>{x.state.v++;return fn();},'INBOX_CONFLICT'],
  [x=>x.io.replaceIfMatch=()=>412,'INBOX_CONFLICT'],
  [x=>x.io.replaceIfMatch=()=>403,'ACCESS_DENIED'],
  [x=>x.io.replaceIfMatch=()=>200,'WRITE_UNCERTAIN']
 ]){const x=transferFixture734();alter(x);assert.equal(x.run(),reason);assert.equal(x.state.writes,0);}
});
test('AQ018 transfer reads back lost acknowledgement next slot without rewriting',()=>{
 const x=transferFixture734(),send=x.io.replaceIfMatch;
 x.io.replaceIfMatch=(...args)=>{send(...args);throw Error('lost');};
 assert.equal(x.run(),'WRITE_UNCERTAIN');x.req.slot='19:30';
 assert.equal(x.run(),'ALREADY_VERIFIED');assert.equal(x.state.writes,1);
});
test('AQ018 transfer host unbound stays offline, registered file only and stale context cannot send',()=>{
 const {c,req,io,f,state}=transferFixture734(),cfg={epoch:'e',projectId:'p'},env={projectId:()=>cfg.projectId};
 assert.equal(c._deliverKbObservationGas734_(env,cfg,null).outcome,'UNBOUND');
 c._kbDisclosureTransferDrive734_=()=>io;
 const host={readApprovedObservation:()=>({request:req,prior:f.prior}),readCapturedReceipt:()=>io.observation(req),
  current:()=>false,hasVerifiedConditionalUpdate:()=>true};
 assert.equal(c._deliverKbObservationGas734_(env,cfg,host).outcome,'FENCE_CHANGED');
 assert.equal(state.writes,0);host.current=()=>true;
 assert.equal(c._deliverKbObservationGas734_(env,cfg,host).outcome,'INBOX_VERIFIED');
 assert.equal(state.writes,1);
});

function boundary734(){
 const c=vm.createContext({});
 for(const n of ['confirmed-input-manifest','confirmed-source-publication','confirmed-owner-fx-publication734',
  'confirmed-twap-readiness-candidate734','confirmed-installation-entry','owner-nh-live-readonly734'])
  vm.runInContext(readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8'),c);
 return c;
}
test('boundary734 effective date splits late MAR and binds inactive #1700 resume',()=>{
 const c=boundary734(),date='2027-01-04',end=Date.parse('2027-01-05T00:00:00+09:00');
 const preview=periodStart=>c._previewJointRollingSuccessorDraft734_({projectId:()=> 'p'},{projectId:'p'},
  {periodStart,periodEnd:date,planRefs:[{sha:hash('plan')}],fxPolicyRef:null,fxObservationWindows:periodStart===date?[]:
   [{date:'2026-12-30',firstObservationDate:'2026-12-31',lastObservationDate:date}]});
 const [mar,tw]=preview('2026-12-30').segments;
 assert.equal(mar.fxObservationWindows[0].lastObservationDate,date);assert.equal(tw.fxObservationWindows.length,0);
 assert.equal(preview(date).outcome,'FX_METHOD_UNVERIFIED');
 const from=end-6*3600000,policy={scope:'TWAP_READINESS_CANDIDATE_734',provider:tw.provider,method:'TWAP',currency:'USD/KRW',
  sourceId:'TEST_ONLY',sourceContractSha:hash('fixture'),calendarSha:hash('calendar'),start:tw.periodStart,end:date,expiresAt:end,
  days:[1,2,3].map(n=>({effectiveDate:'2027-01-0'+n,status:'CLOSED',dayEvidenceSha:hash('closed')}))};
 policy.days.push({effectiveDate:date,status:'OPEN',dayEvidenceSha:hash('open'),fixingDate:date,fixingTime:'16:00',
  fixingEvidenceSha:hash('test'),observeFrom:from,observeThrough:end-1});
 const expected={...policy,policySha:hash(canonical(policy))};
 const run=(t,cp=[],e=expected)=>c._previewYearBoundaryFxResume734_(tw,policy,e,cp,t,{hash});
 assert.equal(run(from-1).closed,3);assert.equal(run(from-1).next,null);assert.equal(run(from).next,date);
 assert.equal(run(end).items[3].state,'WINDOW_EXPIRED');assert.equal(run(from).publicationAuthorized,false);
 assert.equal(run(from,[],{...expected,calendarSha:hash('drift')}).outcome,'FX_BINDING_MISMATCH');
 assert.equal(run(from,[{}]).outcome,'FX_CHECKPOINT_HELD');
 assert.equal(run(from,[{effectiveDate:date,policySha:expected.policySha,state:'STARTED',at:from}]).items[3].state,'RECONCILE_REQUIRED');
});
test('boundary734 earlier approval and upper policy cutoffs survive schedule summary',()=>{
 const c=boundary734(),cfg={epoch:'e',projectId:'p',cloudAppId:'a',packageSha:hash('p')},active={sha:hash('a')};
 const end=Date.parse('2027-01-05T00:00:00+09:00'),files=new Map(),policyRef={sha:hash('r')},calendarRef={sha:hash('c')};
 const put=(kind,expiresAt)=>{
  const text=JSON.stringify({...cfg,kind,expiresAt,policyRef,calendarRef,ownerApproved:true,nextPlanRef:active,candidateSha:hash('plan')});
  const sha=hash(text),name='portfolio-owner-e-'+kind+'-'+sha+'.json';files.set(sha,{text,name});return {name,sha};
 };
 const act=put('rolling-domestic-activation-734',end),old={expiresAt:end+12*86400000,rollingApproval:{policyRef,calendarRef,
  candidateSha:hash('plan'),approvalRef:put('rolling-domestic-plan-approval-734',end+86400000)}};
 const run=(now,cap=old.expiresAt)=>{
  c._readRollingDomesticPolicy734_=()=>({outcome:'ACTIVE',policy:{expiresAt:cap},ref:policyRef});
  return c._confirmedScheduledPlanContinuity734_(c._rollingDomesticContinuity734_({now:()=>now,hash,get:()=>JSON.stringify(act),
   readAppData:r=>files.get(r.sha)},cfg,old,active,JSON.stringify(active)));
 };
 for(const delta of [-86400000,-1,0,1]){
  const r=run(end+delta);assert.equal(r.approvalCutoff,end);assert.equal(r.approvalWindowEnded,delta>=0);
  assert.equal(r.publicationAuthorized,false);assert.equal(r.nextAction,'PREPARE_SUCCESSOR');
 }
 assert.equal(run(end-100,end-10).approvalCutoff,end-10);
});
test('boundary734 provider observation calendar covers exchange closure and blocks holiday across handlers',()=>{
 const c=boundary734(),from='2026-12-31',to='2027-01-04',cfg={epoch:'e',projectId:'p',cloudAppId:'a',packageSha:hash('p')};
 const days=[from,'2027-01-01','2027-01-02','2027-01-03',to].map(date=>({date,status:'CLOSED',calendarEvidenceSha:hash(date)}));
 Object.assign(days[0],{navStatus:'OPEN_INDEPENDENT',navRetryOnCloseBackfill:true,nav:['008942','KR5223AQ0185'].map((classId,i)=>({
  code:'F0000'+(i+1),classId,verified:true,targetDate:'2026-12-30',observationThrough:to,providerOpenDates:[from,to],
  navRetryOnHourly:true,calendarEvidenceSha:hash(classId)}))});
 const build=()=>c._prepareRollingDomesticPlan734_(cfg,{from,to},days,hash),a=build(),plan={...a.plan,rollingApproval:{}};
 for(const h of ['runPortfolioMorningKrxBackfill0845','runPortfolioCloseBackfill2210','runPendingTradeSnapshotRebuild']){
  const jobs=d=>c._scheduledMarketJobs734_(plan,h,d).filter(j=>j.code);
  assert.equal(jobs(from).length,2);assert.equal(jobs('2027-01-01').length,0);assert.equal(jobs(to).length,2);
 }
 days[0].nav[0].providerOpenDates=[from];assert.notEqual(build().candidateSha,a.candidateSha);
 days[0].nav[0].providerOpenDates=[from,from];assert.throws(build,/NAV_PROVIDER_CALENDAR/);
});
test('boundary734 NH explicit IP refusal stops indicative batch without retry',()=>{
 const c=boundary734(),codes=['000001','000002'];let calls=0;
 const r=c._ownerNhIndicativeQuoteRead734_({scope:'OWNER_NH_INDICATIVE_READ_ONLY734',generation:1,codes},{
  withQuoteLease:f=>f(),session:{withBearer:(_,f)=>f('test',{reused:true})},now:()=>0,regularWindowClear:()=>true,takeQuoteBudget:()=>true,
  authorizedHoldingMaster:()=>({authenticated:true,pending:false,generation:1,items:codes.map(code=>({code,market:'KRX',currency:'KRW'}))}),
  postQuote:()=>{calls++;return {status:200,body:{code:'IGW40302'}};}});
 assert.equal(calls,1);assert.equal(r.reason,'NH_IP_REGISTRATION_HELD');
});

function earlyInbox734(){
 const f=kbDisplay814(),hour='runPendingTradeSnapshotRebuild',close='runDailyPortfolioClose1900';
 const job={...f.job,navRetryOnHourly:true,providerOpenDates:[f.today],earlyInboxRoutes:[hour,close],navRetryOnCloseBackfill:true};
 const plan={ownerReviewed:true,scope:'SOURCE_COLLECTION_ONLY',rollingApproval:{fixture:true},receiptSha:hash('early'),
  expiresAt:Date.parse('2026-12-31T00:00:00+09:00'),jobs:[job]};
 const state={reads:0,saves:0,busy:false};
 const ports={hash,now:()=>f.now,readPlan:()=>plan,readPrior:()=>f.prior,readReceipt:()=>state.saved||null,
  claimNavAttempt(){if(state.busy)return null;state.busy=true;return 'token';},releaseNavAttempt(){state.busy=false;},
  readNavAccessDenials:()=>({PRIMARY:hash('403')}),readKofiaKbDisclosure(){state.reads++;return f.receipt();},
  collectKofiaDisclosure:(r,p,e)=>ctx._ownerCollectKofiaHanwhaDisclosure734_(r,p,f.io,e,f.now),
  collectNav(){assert.fail('provider');},collectClose(){assert.fail('mixed');},
  saveReceipt(k,v){state.saves++;state.saved={...v,receiptSha:hash(canonical(v))};return state.saved.receiptSha;}};
 const run=(handler=hour,inboxOnly=true)=>ctx._runIndependentScheduledSource734_({handler,today:f.today,inboxOnly},ports);
 return {f,hour,close,job,plan,state,ports,run};
}
test('earlyInbox734 isolated close, hourly replay, 2210 recovery share one durable source',()=>{
 const {f,close,plan,state,run,job}=earlyInbox734();
 plan.jobs.push({handler:close,kind:'CLOSE',runDate:f.today});
 assert.equal(run(close).jobs[0].outcome,'SOURCE_ONLY');
 assert.equal(run().jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');
 assert.equal(run('runPortfolioCloseBackfill2210',false).jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');
 assert.equal(state.saves,1);assert.equal(state.reads,1);assert.equal(f.writes.length,1);
 assert.equal(ctx._replayScheduledMarketResult734_(f.prior,state.saved,job,f.io,true).scope,'VERIFIED_RAW_REPLAY_ONLY');
 f.writes[0].bytes+='x';assert.throws(()=>ctx._replayScheduledMarketResult734_(f.prior,state.saved,job,f.io,true));
});
test('earlyInbox734 missing, denied and invalid inbox do not advance RAW or erase prior evidence',()=>{
 const {ports,run,state,f}=earlyInbox734();
 ports.readKofiaKbDisclosure=()=>null;assert.equal(run().jobs[0].outcome,'INBOX_NOT_RECEIVED');
 for(const status of [401,403]){
  ports.readKofiaKbDisclosure=()=>{throw Error('KOFIA_INBOX_ACCESS_'+status);};
  assert.equal(run().jobs[0].outcome,'INBOX_ACCESS_DENIED');
 }
 ports.readKofiaKbDisclosure=()=>({...f.receipt(),sha:hash('wrong')});
 assert.equal(run().jobs[0].outcome,'INBOX_RAW_UNVERIFIED');
 assert.equal(state.saves,0);assert.equal(f.writes.length,0);assert.equal(state.busy,false);
});
test('earlyInbox734 concurrent claim and lost receipt acknowledgement resume without second capture',()=>{
 const {state,run,ports,f}=earlyInbox734(),save=ports.saveReceipt;
 ports.saveReceipt=(k,v)=>{assert.equal(run().failureStage,'NAV_ATTEMPT_IN_FLIGHT_OR_RECEIPT_DRIFT');save(k,v);throw Error('ACK');};
 assert.throws(()=>run(),/ACK/);assert.equal(run().jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');
 assert.equal(f.writes.length,1);assert.equal(state.saves,1);
});
test('earlyInbox734 explicit calendar routes, expiry and supplier year boundary',()=>{
 const {run,job,plan,hour,close,f}=earlyInbox734();
 job.earlyInboxRoutes=[close];assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');
 job.earlyInboxRoutes=[hour];job.navRetryOnHourly=false;assert.equal(run().outcome,'NO_REVIEWED_SOURCE_JOB');
 job.navRetryOnHourly=true;job.navObservationThrough='2027-01-04';job.providerOpenDates=[f.today,'2027-01-04'];
 assert.equal(ctx._scheduledMarketJobs734_(plan,hour,'2027-01-01',true).length,0);
 assert.equal(ctx._scheduledMarketJobs734_(plan,hour,'2027-01-04',true).length,1);
 plan.expiresAt=f.now;assert.throws(()=>run(),/PLAN/);
 const {cfg,window,days}=rollingDomesticFixture(),v=days[2].nav[0],d=days[2].date;
 Object.assign(v,{targetDate:'2026-12-19',observationThrough:d,providerOpenDates:[d],navRetryOnHourly:true});
 const build=()=>ctx._prepareRollingDomesticPlan734_(cfg,window,days,hash),before=build();
 v.earlyInboxRoutes=[hour];const after=build();assert.notEqual(before.candidateSha,after.candidateSha);assert.notEqual(before.evidenceSha,after.evidenceSha);
 v.earlyInboxRoutes=['other'];assert.throws(build,/EARLY_INBOX_SCOPE/);
});
test('earlyInbox734 isolated GAS receipt and replay restore after interruption without reopening KB',()=>{
 const c=boundary734(),{f,plan,close,hour}=earlyInbox734(),files=new Map(),props=new Map(),cfg={epoch:'fixture',projectId:'p',cloudAppId:'a',packageSha:hash('package')};
 const root='confirmed_install_fixture_',env={now:()=>f.now,hash,withUserLock:fn=>fn(),get:k=>props.get(k)??null,set:(k,v)=>props.set(k,v),
  find:name=>[...files.values()].filter(x=>x.name===name),readAppData:r=>files.get(r.id),
  create(name,text){const id='isolated-private-object-'+files.size;files.set(id,{name,text,id});return {id};}};
 const text=JSON.stringify({...cfg,...plan,kind:'market-source-plan'}),sha=hash(text),name='portfolio-owner-fixture-market-source-plan-'+sha+'.json';
 const planRef={...env.create(name,text),sha,name};env.set(root+'market_source_plan_ref',JSON.stringify(planRef));
 let reads=0,paused=true,eligible=true;
 Object.assign(c,{Utilities:{formatDate:()=>f.today},_ownerControlRecordGasEnv1680_:()=>env,_confirmedInstalledPorts_:()=>({cfg,
  ownerIo:{withVerifiedReadFence:fn=>fn(),readOwnerControl:()=>({routeActive:true,newWritersOpen:true,legacyExcluded:true})},operatingIo:{}}),
  _confirmExistingSnapshotTrigger_:(_,e,h)=>assert.equal(e.realHandler,h),_confirmedInputGasPort_:()=>({}),
  _makeConfirmedInputAuthority_:()=>({inspect:()=>({pending:false}),io:{lock:fn=>fn(),readCommittedInputs:()=>f.prior}}),
  _rollingPublicationConsumerSha734_:()=>hash('consumer'),_readActiveRollingDomesticPlan734_:()=>({eligible,planRef}),
  _ownerIndependentMarketGasIo734_:()=>f.io,_readKofiaHanwhaDisclosureGas734_:()=>{reads++;return f.receipt();},
  _ownerReadScheduledNavDenials734_:()=>({PRIMARY:hash('denied')})});
 const issue=c._ownerIssueMarketDateExtracts734_;
 c._ownerIssueMarketDateExtracts734_=(...args)=>{if(paused)throw Error('interrupted');return issue(...args);};
 const run=handler=>c._ownerRunScheduledMarketSourceGas734_({mode:'REVIEWED_INBOX_ONLY',handler},{realHandler:handler},undefined,{});
 assert.equal(run(close).replays[0].outcome,'RAW_REPLAY_UNVERIFIED');
 paused=false;const recovered=run(hour);assert.equal(recovered.replays[0].outcome,'VERIFIED_RAW_REPLAY_ONLY');
 assert.equal(recovered.replays[0].dateExtracts.length,1);
 assert.equal(run(hour).jobs.length,0);assert.equal(reads,1);assert.equal(f.writes.length,1);
 eligible=false;assert.throws(()=>run(hour),/NOT_AUTHORIZED/);
});

function currentDayInbox734(delayed=false){
 const x=earlyInbox734(),{f,plan,hour,close}=x,{cfg,days}=rollingDomesticFixture(),d=f.today,through='2026-12-29';
 const row=days[2];row.date=row.session.date=d;row.navRetryOnCloseBackfill=true;
 for(const v of row.nav)Object.assign(v,{targetDate:d,sameDayObservation:true,observationThrough:through,
  providerOpenDates:[d,through],earlyInboxRoutes:[hour,close],navRetryOnHourly:true});
 const prefix=[];
 if(delayed){
  const old=clone(row);old.date=old.session.date=f.date;delete old.nav[1].earlyInboxRoutes;
  for(const v of old.nav){v.targetDate=f.date;v.providerOpenDates=[f.date,d];}
  prefix.push(old,...['2026-12-25','2026-12-26','2026-12-27'].map(date=>({date,status:'CLOSED',calendarEvidenceSha:hash(date)})));
 }
 const build=()=>ctx._prepareRollingDomesticPlan734_(cfg,{from:delayed?f.date:d,to:through},
  [...prefix,row,{date:through,status:'CLOSED',calendarEvidenceSha:hash(through)}],hash);
 f.display.targetDate=d;
 const activate=()=>{
  const candidate=build();Object.assign(plan,candidate.plan,{ownerReviewed:true,receiptSha:hash(canonical(candidate.plan))});
  return candidate;
 };
 return {...x,build,activate,row,d,through};
}
test('exactDay734 plan fingerprints both supplier permissions and rejects incomplete opt-ins',()=>{
 const {row,build,activate,plan,d,close,hour}=currentDayInbox734(),a=activate();
 const jobs=h=>ctx._scheduledMarketJobs734_(plan,h,d,true);
 assert.equal(jobs(close).length,2);assert.equal(jobs(hour).length,2);
 assert.equal(ctx._scheduledMarketJobs734_(plan,close,d).every(j=>j.kind==='CLOSE'),true);
 row.nav[0].earlyInboxRoutes=[close];
 const b=activate();assert.notEqual(a.evidenceSha,b.evidenceSha);assert.notEqual(a.candidateSha,b.candidateSha);
 assert.equal(jobs(hour).length,1);assert.equal(jobs(close).length,2);
 for(const edit of [v=>delete v.sameDayObservation,v=>delete v.providerOpenDates,v=>v.observationThrough=d,
   v=>v.navRetryOnHourly=false,v=>v.providerOpenDates=['2026-12-29'],v=>v.targetDate='2026-12-29']){
  const y=currentDayInbox734();edit(y.row.nav[0]);assert.throws(y.build,/ROLLING_DOMESTIC_PLAN/);
 }
 row.navRetryOnCloseBackfill=false;assert.throws(build,/NAV_RETRY_SCOPE/);
});
test('exactDay734 independently deny synthetic today without reviewed same-day calendar',()=>{
 const {job,plan,hour,close,f}=earlyInbox734();job.from=job.to=f.today;
 const pick=h=>ctx._scheduledMarketJobs734_(plan,h,f.today,true).length;
 assert.equal(pick(close),0);job.sameDayObservation=true;assert.equal(pick(close),1);
 job.navRetryOnCloseBackfill=false;assert.equal(pick(close),0);job.navRetryOnCloseBackfill=true;
 job.navRetryOnHourly=false;assert.equal(pick(hour),0);assert.equal(pick(close),1);
 job.navObservationThrough=f.today;assert.equal(pick(close),0);
});

function exactInboxRun734(delayed=false){
 const x=currentDayInbox734(delayed),{row,ports,plan,f,d}=x;
 // Only the KB class has early permission in this synthetic calendar.
 delete row.nav[1].earlyInboxRoutes;x.activate();
 ports.now=()=>Date.parse(d+'T19:30:00+09:00');
 const receipts=new Map(),reads=[];
 const receipt=f.receipt,old=JSON.stringify({...f.display,targetDate:f.date});
 ports.readReceipt=k=>receipts.get(k)||null;
 ports.saveReceipt=(k,v)=>{const receiptSha=hash(canonical(v));receipts.set(k,{...v,receiptSha});return receiptSha;};
 ports.readKofiaKbDisclosure=spec=>{
  reads.push(spec.to);
  return spec.to===d?receipt():{bytes:old,text:old,sha:hash(old)};
 };
 const job=plan.jobs.find(j=>j.code==='F00002');
 return {...x,receipts,reads,job};
}
test('exactDay734 delayed 24 and current 28 remain independently keyed even on the same observation day',()=>{
 const {run,close,f,receipts,reads,d}=exactInboxRun734(true);
 const out=run(close);assert.equal(out.jobs.length,2);
 assert.deepEqual(reads,[f.date,d]);assert.equal(receipts.size,2);
 assert.deepEqual([...receipts.values()].map(v=>v.result.rows[0].date),[f.date,d]);
 assert.equal(run().jobs.every(j=>j.outcome==='SOURCE_ALREADY_COLLECTED'),true);
 assert.equal(f.writes.length,2);assert.equal(reads.length,2);
});
test('exactDay734 not published, premature timestamp and exchange closure never create current RAW',()=>{
 const {run,close,ports,f,receipts,d}=exactInboxRun734();
 const read=ports.readKofiaKbDisclosure;ports.readKofiaKbDisclosure=()=>null;
 assert.equal(run(close).jobs[0].outcome,'INBOX_NOT_RECEIVED');
 ports.readKofiaKbDisclosure=read;f.display.observedAt=new Date(f.now+1).toISOString();
 assert.equal(run().jobs[0].outcome,'INBOX_RAW_UNVERIFIED');
 assert.equal(receipts.size,0);assert.equal(f.writes.length,0);
 const y=currentDayInbox734();y.row.status='CLOSED';y.row.navStatus='OPEN_INDEPENDENT';
 delete y.row.nhContractSha;delete y.row.session;assert.equal(y.row.date,d);assert.throws(y.build,/NAV_EVIDENCE/);
});
test('exactDay734 19h receipt through scheduled journal, evaluation and private display exactly once in memory',()=>{
 const {run,close,job,f,d,receipts,reads,ports}=exactInboxRun734();
 assert.equal(run(close).jobs[0].outcome,'SOURCE_ONLY');
 const record=[...receipts.values()][0];
 const replay=ctx._replayScheduledMarketResult734_(f.prior,record,job,f.io,true);
 assert.equal(replay.scope,'VERIFIED_RAW_REPLAY_ONLY');
 assert.equal(run().jobs[0].outcome,'SOURCE_ALREADY_COLLECTED');
 ports.now=()=>Date.parse(d+'T22:10:00+09:00');
 const late=run('runPortfolioCloseBackfill2210',false);
 assert.equal(late.jobs.find(j=>j.jobSha===record.jobSha).outcome,'SOURCE_ALREADY_COLLECTED');
 assert.equal(reads.length,1);assert.equal(f.writes.length,1);
 const source=manifest(f.prior).source,controlSha=hash('control');
 const held=ctx._prepareJointScheduledCashCandidate734_({now:()=>f.now,hash},{},f.prior,d,null,{
  inspect:()=>({source,controlSha,pending:false,singleWriter:true,snapshotDates:[],priorAttempt:'NOT_STARTED'}),
  calculate:()=>assert.fail(),verifyCloseoutContinuity:()=>assert.fail()});
 assert.equal(held.missing[0].reason,'TARGET_DAY_NOT_ENDED');
 // Separate next-day authorization fixture. No live policy, finance or spreadsheet.
 const nextSource={sourceGeneration:source.sourceGeneration+1,manifestSha:hash('next')},publicationSha=hash('publication');
 const rows={date:d,count:1,fixture:true},rowsSha=hash(canonical(rows));
 const intent={date:d,controlSha,expectedSource:source,nextSource,reviewSha:hash('review'),policySha:hash('policy'),
  evidenceSha:hash(canonical(replay)),impacts:[{date:d,rowsSha}]};
 let journal=null,committed=false,snapshot=null,pubs=0,saves=0,copies=0,table=[['PORTFOLIO734_DISPLAY_ONLY',0,'',0,'']];
 const io={now:()=>Date.parse('2026-12-29T01:00:00+09:00'),budget:{scheduled:true},readJournal:()=>journal,writeJournal:v=>{journal=v;},
  inspect:()=>({source:committed?nextSource:source,pending:false,singleWriter:true,controlSha}),
  verifyAdmission:j=>j.evidenceSha===hash(canonical(replay)),publish:()=>{pubs++;committed=true;},
  inspectCommit:()=>({verified:committed,source:nextSource,publicationSha,reviewSha:intent.reviewSha,dates:[d]}),
  readImpact:()=>({verified:true,source:nextSource,publicationSha,checks:[snapshot?{date:d,state:'VERIFIED',rowsSha:hash(canonical(snapshot))}:{date:d,state:'PENDING'}]}),
  canEvaluate:()=>committed,evaluate:()=>{saves++;snapshot=clone(rows);}};
 const tick=()=>ctx._runJointScheduledOutcome734_(d,intent,io).outcome;
 assert.equal(tick(),'PERSISTED_EVALUATION_REQUIRED');assert.equal(saves,0);
 assert.equal(tick(),'VERIFIED_READBACK');assert.equal(tick(),'ALREADY_VERIFIED');
 const cfg={epoch:'e',projectId:'p'},c=vm.createContext({_confirmedInputCanonical_:canonical,
  PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'fixture'})},
  _confirmedInstalledPorts_:()=>({cfg,ownerIo:{readOwnerControl:()=>({...cfg,ownerVerified:true,routeActive:true,legacyExcluded:true})},
   operatingIo:{withExecutionLease:fn=>fn(),readOwnerCredential:()=> 'fixture'}}),
  _openConfirmedPortfolioGasRuntime_:()=>({inspect:()=>({pending:false,snapshotGeneration:1}),
   readForExistingAppDisplay734:()=>({scope:'CONFIRMED_STORED_DISPLAY_ONLY',schema:1,generation:1,date:d,latest:snapshot,dividends:[]})}),
  Drive:{Files:{get:()=>({ownedByMe:true,mimeType:'application/vnd.google-apps.spreadsheet',permissions:[{type:'user',role:'owner'}]})}},
  Sheets:{Spreadsheets:{get:()=>({sheets:[{properties:{title:'Display',sheetId:1}}]}),Values:{get:(_,r)=>({values:r.endsWith('E1')?table.slice(0,1):table})},
   batchUpdate:b=>{copies++;table=b.requests[0].updateCells.rows.map(r=>r.values.map(v=>Object.values(v.userEnteredValue)[0]));}}}});
 vm.runInContext(readFileSync(new URL('./existing-app-display-owner734.gs.txt',import.meta.url),'utf8'),c);
 c._operatingDisplayHash734_=hash;c._ownerReadCloseDisplayOverlay734_=()=>null;
 assert.equal(c._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_VERIFIED');
 assert.equal(c._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_UNCHANGED');
 assert.deepEqual(JSON.parse(table[1][0].slice(3)).latest,rows);
 assert.deepEqual([pubs,saves,copies],[1,1,1]);
});

function inboxSidecar734(){
 const x=earlyInbox734(),{job,plan,f,hour,close}=x;
 delete job.providerOpenDates;delete job.earlyInboxRoutes;delete job.navRetryOnHourly;
 job.navCalendarEvidenceSha=hash('original-date-proof');
 const next={...job,from:f.today,to:f.today,runDate:'2026-12-29',navCalendarEvidenceSha:hash('next-date-proof')};
 plan.jobs.push(next);
 const active={eligible:true,outcome:'ACTIVE_PLAN_VERIFIED',plan,expiresAt:plan.expiresAt,
  planRef:{sha:plan.receiptSha},policyRef:{sha:hash('policy')},activationRef:{sha:hash('activation')}};
 const consumer=hash('consumer'),approval={kind:'rolling-nav-inbox-observation-734',scope:'EXACT_NAV_INBOX_OBSERVATION_ONLY_734',
  ownerApproved:true,approvalReceipt:'issue734-comment-123',consumerSha:consumer,planRef:active.planRef,policyRef:active.policyRef,activationRef:active.activationRef,
  approvedAt:f.now-2000,notBefore:f.now-1000,expiresAt:f.now+60000,entries:[job,next].map((j,i)=>({
   code:j.code,targetDate:j.to,navCalendarEvidenceSha:j.navCalendarEvidenceSha,providerCalendarEvidenceSha:hash('provider-calendar'),
   source:'KOFIA_OFFICIAL_DISPLAY',routes:[hour,close],providerOpenDates:[f.today],...(i?{sameDayWitness:true}:{})}))};
 const scope=(a=approval,h=hour)=>ctx._reviewedEarlyNavInboxScope734_(active,a,h,f.today,f.now,consumer);
 return {...x,active,consumer,approval,next,scope};
}
test('earlySidecar734 exact past source preserves immutable plan and same-day is witness only',()=>{
 const {f,plan,job,hour,close,scope,run,state}=inboxSidecar734();
 const original=canonical(plan.jobs);assert.equal(ctx._scheduledMarketJobs734_(plan,close,f.today,true).length,0);
 const selected=scope();assert.equal(selected.past.length,1);assert.equal(selected.witness.length,1);assert.equal(selected.publicationAuthorized,false);
 plan.earlyInboxSupplement734=selected;
 assert.equal(ctx._scheduledMarketJobs734_(plan,close,f.today,true).length,0,'scope is exact handler-bound');
 assert.equal(ctx._scheduledMarketJobs734_(plan,hour,f.today,true).length,1);
 assert.equal(run().jobs[0].outcome,'SOURCE_ONLY');assert.equal(state.saved.planSha,plan.receiptSha);
 assert.equal(state.saved.job.from,f.date);assert.equal(state.saves,1);assert.equal(canonical(plan.jobs),original);
 assert.equal(ctx._replayScheduledMarketResult734_(f.prior,state.saved,job,f.io,true).publicationAuthorized,false);
 assert.equal(ctx._scheduledMarketJobs734_(plan,'runPortfolioMorningKrxBackfill0845',f.today).some(j=>j.to===f.today&&j.kind==='NAV'),false);
});
test('earlySidecar734 deny stale identity, mismatched binding, unreviewed route, date and duplicate',()=>{
 const {approval,scope,active,f}=inboxSidecar734();
 for(const change of [
  a=>a.ownerApproved=false,a=>a.consumerSha=hash('other'),a=>a.planRef={sha:hash('other')},
  a=>a.policyRef={sha:hash('other')},a=>a.activationRef={sha:hash('other')},a=>a.expiresAt=f.now,
  a=>a.expiresAt=active.expiresAt+1,a=>a.entries[0].routes=['runPortfolioCloseBackfill2210'],
  a=>a.entries[0].navCalendarEvidenceSha=hash('other'),a=>a.entries[0].providerOpenDates=['2026-12-27'],
  a=>a.entries[0].providerOpenDates=['2026-12-31'],a=>delete a.entries[1].sameDayWitness,
  a=>a.entries.push(a.entries[0]),a=>a.entries[0].targetDate='2026-12-25',a=>a.entries[0].source='OTHER'
 ]){const a=clone(approval);change(a);assert.throws(()=>scope(a),/EARLY_NAV_INBOX734_/);}
 assert.throws(()=>scope(approval,'runPortfolioCloseBackfill2210'),/EARLY_NAV_INBOX734_/);
});
test('earlySidecar734 validates durable official witness only, never writes or calls provider',()=>{
 const {f,scope}=inboxSidecar734();const w=scope().witness[0];f.display.targetDate=f.today;
 const check=r=>ctx._verifyEarlyNavInboxWitness734_(w,f.prior,f.io,r,f.today,f.now);
 const proof=check(f.receipt());assert.equal(proof.outcome,'EARLY_INBOX_OBSERVED_ONLY');
 assert.equal(proof.confirmed,false);assert.equal(proof.publicationAuthorized,false);assert.equal(proof.rawSha,f.receipt().sha);
 assert.equal(check(null).outcome,'EARLY_INBOX_NOT_RECEIVED');
 assert.equal(check({...f.receipt(),sha:hash('bad')}).outcome,'EARLY_INBOX_UNVERIFIED');
 f.display.observedAt=new Date(f.now+1).toISOString();assert.equal(check(f.receipt()).outcome,'EARLY_INBOX_UNVERIFIED');
 assert.equal(f.writes.length,0);
});
test('earlySidecar734 immutable pointer/file identity, digest and reread fence',()=>{
 const {f,active,approval,hour,consumer}=inboxSidecar734(),cfg={epoch:'synthetic',projectId:'p',cloudAppId:'a',packageSha:hash('pkg')};
 const body=JSON.stringify({...approval,...cfg}),sha=hash(body),ref={id:'fixture_early_scope_012345',sha,name:'portfolio-owner-'+cfg.epoch+'-rolling-nav-inbox-observation-734-'+sha+'.json'};
 const raw=JSON.stringify(ref);let current=raw,content=body;
 const env={now:()=>f.now,hash,get:()=>current,readAppData:()=>({name:ref.name,text:content})};
 const read=()=>ctx._readReviewedEarlyNavInboxScope734_(env,cfg,active,hour,f.today,consumer,raw);
 assert.equal(read().approvalSha,sha);current='changed';assert.throws(read,/DRIFT/);current=raw;content+=' ';assert.throws(read,/DIGEST/);
});

test('earlySidecar734 private inbox stays eligible during external provider cooldown without reopening provider',()=>{
 const x=inboxSidecar734(),{f,job,plan,ports,run,scope}=x;
 // Other approved exact dates compete for two slots. The oldest private
 // inbox must not lose its turn just because external provider had a 429.
 for(const d of ['2026-12-22','2026-12-23']){
  const proof=hash('calendar-'+d);plan.jobs.push({...job,from:d,to:d,navCalendarEvidenceSha:proof});
  x.approval.entries.push({...x.approval.entries[0],targetDate:d,navCalendarEvidenceSha:proof});
 }
 plan.earlyInboxSupplement734=scope();
 const key=hash(canonical(f.spec)),prev={outcome:'PROVIDER_UNAVAILABLE',scope:'SOURCE_COLLECTION_ONLY',confirmed:false,sourceEvidenceVerified:false,jobSha:key,job:f.spec,
  receiptSha:hash('previous-429'),planSha:plan.receiptSha,source:manifest(f.prior).source,
  observedAt:f.now-1000,result:{outcome:'PROVIDER_UNAVAILABLE',httpStatus:429}};
 ports.readReceipt=k=>k===key?prev:null;
 ports.readNavRotation=()=>({F00002:'2026-12-23',roundEnd:{F00002:f.date}});ports.advanceNavRotation=()=>{};
 const seen=[];ports.readKofiaKbDisclosure=spec=>{seen.push(spec.to);return spec.to===f.date?f.receipt():null;};
 const out=run();assert.equal(seen[0],f.date);assert.equal(out.jobs[0].outcome,'SOURCE_ONLY');
 assert.equal(f.writes.length,1);
});

// C source bridge uses the exact original plan/receipt/replay readers.
vm.runInContext(readFileSync(new URL('./confirmed-c-process734-existing-receipt.gs.txt',import.meta.url),'utf8'),ctx);
function cExistingFixture(lane='KRX'){
 const f=rollingBatchFixture({nav:lane!=='KRX'}),x=f.x;
 const obj=lane==='KRX'?f.objects[0]:f.objects.find(v=>v.job.code===lane),prior=x.f.initial;
 const cfg={...f.cfg,mode:'ISOLATED_CANDIDATE_ONLY'},original=JSON.parse(x.files.get(obj.receipt.id).text);
 // Original production NAV spec has no 'closed' field (the old rolling
 // batch fixture includes it); construct the exact real source key.
 const spec=lane==='KRX'?original.job:{kind:'NAV',code:lane,from:obj.job.from,to:obj.job.to};
 const jobSha=hash(canonical(spec)),date=lane==='KRX'?obj.job.targetDate:obj.job.from;
 const job={lane,date,provider:lane==='KRX'?'NH_REGULAR_CLOSE':lane==='F00001'?'HANWHA_2045_CRPE':'KB_VALUE_ST',planSha:f.plan.sha};
 const receipt=x.put('market-source-result',{...original,job:spec,jobSha});
 x.set('market_source_'+jobSha,receipt);
 const e0=JSON.parse(x.files.get(obj.extract.id).text).extract,e={...e0,receiptSha:receipt.sha};
 const replay=x.put('market-source-replay',{scope:'VERIFIED_RAW_REPLAY_ONLY',publicationAuthorized:false,source:x.expectedSource,
  jobSha,receiptSha:receipt.sha,extracts:[e],reviewSha:hash(canonical({source:x.expectedSource,receiptSha:receipt.sha,extracts:[e]}))});
 x.set('market_replay_'+jobSha,replay);
 let writes=0,reads=0,now=f.now,pointerReads=0;
 const env={...f.env,now:()=>now,get:k=>{pointerReads++;return f.env.get(k);},readAppData:r=>{reads++;return f.env.readAppData(r);},
  find:name=>[...x.files].filter(([,r])=>r.name===name).map(([id])=>({id})),
  create(){writes++;throw Error('NO_WRITES');},set(){writes++;throw Error('NO_WRITES');}};
 ctx._ownerIssueMarketDateExtracts734_({...env,create:(name,text)=>{
  const id='fixture-c-exact-'+hash(text).slice(0,24);x.files.set(id,{name,text});return {id};
 }},cfg,replay,x.expectedSource);
 const bridge=ctx._makeConfirmedC734ExistingReceipt_(cfg,env,prior,f.consumerSha);
 return {f,x,job,jobSha,receipt,replay,original,spec,e,env,bridge,probe:()=>bridge.probe(job,x.expectedSource),stats:()=>({writes,reads,pointerReads}),advance:t=>now=t};
}
test('C bridge reuses actual verified KRX and both NAV immutable receipts without provider or financial writes',()=>{
 for(const lane of ['KRX','F00001','F00002']){
  const q=cExistingFixture(lane),p=q.probe();
  assert.equal(p.outcome,'EXISTING_REPLAY_VERIFIED',lane);assert.equal(p.sourceJobSha,q.jobSha);
  assert.equal(p.receiptSha,q.receipt.sha);assert.equal(p.rawSha,q.e.rawSha);assert.equal(p.replaySha,q.replay.sha);
  assert.equal(p.providerCallAuthorized,false);assert.equal(p.publicationAuthorized,false);assert.equal(p.recheck(),true);
  assert.equal(q.stats().writes,0);assert.equal(q.x.links(),0);
 }
});
test('C bridge holds existing positive receipt from another plan or input generation, never recollects',()=>{
 for(const change of [{planSha:hash('previous plan')},{source:{manifestSha:hash('other source'),sourceGeneration:1}}]){
  const q=cExistingFixture('F00002'),r=q.x.put('market-source-result',{...q.original,job:q.spec,jobSha:q.jobSha,...change});
  q.x.set('market_source_'+q.jobSha,r);
  const out=q.probe();assert.equal(out.outcome,'RETAINED_REPLAY_REQUIRED');assert.equal(out.sourceJobSha,q.jobSha);
  assert.equal(out.receiptSha,r.sha);assert.equal(out.providerCallAuthorized,false);assert.equal(q.stats().writes,0);
 }
});
test('C bridge preserves negative receipt, missing replay, mismatched provider, and pointer/expiry fencing',()=>{
 const q=cExistingFixture('F00002'),n=q.x.put('market-source-result',{...q.original,job:q.spec,jobSha:q.jobSha,
  outcome:'PROVIDER_UNAVAILABLE',result:{outcome:'PROVIDER_UNAVAILABLE',httpStatus:403}});
 q.x.set('market_source_'+q.jobSha,n);assert.equal(q.probe().outcome,'EXISTING_NEGATIVE_RECEIPT');
 const r=cExistingFixture('F00001');r.x.set('market_replay_'+r.jobSha,null);assert.equal(r.probe().outcome,'RETAINED_REPLAY_REQUIRED');
 const s=cExistingFixture();const proof=s.probe();s.x.set('market_source_'+s.jobSha,null);assert.equal(proof.recheck(),false);
 const o=cExistingFixture();const p=o.probe();o.advance(o.f.end+1);assert.equal(p.recheck(),false);
 const a=cExistingFixture();a.job.provider='wrong';assert.equal(a.probe().outcome,'PROVIDER_HELD');
 assert.equal(a.bridge.probe({...a.job,lane:'FX'},a.x.expectedSource).outcome,'SEPARATE_SOURCE_ADAPTER_REQUIRED');
 assert.equal(q.stats().writes+r.stats().writes+s.stats().writes+o.stats().writes+a.stats().writes,0);
});
test('C bridge rejects corrupted immutable receipt and absent/changed active policy before positive reuse',()=>{
 const q=cExistingFixture();q.x.files.get(q.receipt.id).text+=' ';assert.throws(q.probe,/DIGEST/);
 const r=cExistingFixture();r.x.set('rolling_domestic_activation_'+r.f.plan.sha,null);assert.throws(r.probe,/ROLLING_DOMESTIC_ACTIVE_REFERENCE/);
 const s=cExistingFixture();s.job.planSha=hash('different plan');assert.equal(s.probe().outcome,'PLAN_HELD');
 assert.equal(q.stats().writes+r.stats().writes+s.stats().writes,0);
});

test('C compact dispatch directly adopts original exact receipt through real bridge, then stays idle after restart',()=>{
 vm.runInContext(['confirmed-c-process734-candidate','confirmed-c-process734-dispatch-display','confirmed-c-process734-compact-queue']
  .map(n=>readFileSync(new URL('./'+n+'.gs.txt',import.meta.url),'utf8')).join('\n'),ctx);
 const q=cExistingFixture('F00002'),t=q.f.now,cfg={...q.f.cfg,mode:'ISOLATED_CANDIDATE_ONLY',approvedUntil:q.f.end},source=q.x.expectedSource;
 const p={epoch:cfg.epoch,projectId:cfg.projectId,cloudAppId:cfg.cloudAppId,packageSha:cfg.packageSha,
  ownerReviewed:true,active:true,scope:'C734_SHADOW_POLICY_ONLY',notBefore:t-60000,expiresAt:t+60000,
  approvalReceiptSha:hash('approval'),routes:['test'],triggerUids:{test:'fixture'},dates:[q.job.date],consumerSha:q.f.consumerSha,
  externalExclusionSha:hash('excluded'),sourceFileIdSha:hash('file'),sourceVersion:'1',backupPolicySha:hash('backup')};
 const req={date:q.job.date,policySha:hash(canonical(p)),consumerSha:p.consumerSha,route:'test',triggerUid:'fixture',expectedSource:source};
 const deny=()=>{throw Error('NO_PROVIDER_OR_WRITER');};let policyReads=0;
 const core=ctx._makeConfirmedCProcess734Candidate_(cfg,{now:()=>t,hash,readPolicy:()=>{policyReads++;return {body:p,sha:req.policySha,version:1};},
  readPolicyPin:()=>({sha:req.policySha,version:1}),inspect:()=>({...p,triggerVerified:true,route:'test',triggerUid:'fixture',
   singleWriter:true,sourceFrozen:true,legacyExcluded:true,observedAt:t,headSha:hash('head'),source,pending:false}),
  readBundle:deny,readEvidence:deny,calculate:deny,readEvaluation:deny,readCloseout:deny});
 const job={...q.job,notBefore:t-60000,expiresAt:p.expiresAt,status:'WAITING_SOURCE',nextDue:t,attempts:0};
 const review={scope:'C734_QUEUE_SHADOW_ONLY',epoch:cfg.epoch,policySha:req.policySha,expiresAt:p.expiresAt,
  jobKeys:[core.jobKey(job)],previewTargets:{[job.date]:[core.jobKey(job)]}};
 const body={schema:1,epoch:cfg.epoch,reviewSha:hash(canonical(review)),policySha:req.policySha,revision:1,jobs:[job]};
 let prop=null,locked=false,calls=0,nonce=0;
 const lock=fn=>{assert.equal(locked,false);locked=true;try{return fn();}finally{locked=false;}};
 const storeIo={scope:'C734_COMPACT_SHADOW_ONLY',hash,byteLength:Buffer.byteLength,get(){assert.ok(locked);return prop;},set(_k,v){assert.ok(locked);prop=v;}};
 const open=()=>ctx._makeConfirmedC734CompactQueue_(cfg,core,review,job.date,[job],storeIo);
 let storage=open();lock(()=>storage.seed({body,sha:hash(canonical(body))}));
 const io={scope:'C734_SYNTHETIC_QUEUE_ONLY',hash,now:()=>t,lock,read:()=>storage.read(),compareAndSet:(prev,next)=>storage.compareAndSet(prev,next),
  canStart:()=>true,nonce:()=>String(++nonce),collect:deny,recover:deny,replay:deny,
  reuseExisting(j,s){assert.equal(locked,false);calls++;return q.bridge.probe(j,s);}};
 const dispatch=()=>ctx._makeConfirmedC734DispatchCandidate_(cfg,core,io,review);
 const r=dispatch().run(req);assert.equal(r.actions[0].outcome,'EXISTING_REPLAY_ADOPTED');assert.equal(r.actions[0].sourceJobSha,q.jobSha);
 assert.equal(lock(()=>storage.read()).body.jobs[0].receiptSha,q.receipt.sha);assert.equal(lock(()=>storage.read()).body.jobs[0].attempts,0);
 storage=open();const before=policyReads;assert.equal(dispatch().run(req).outcome,'IDLE');assert.equal(policyReads,before);
 assert.equal(dispatch().readyHint(req).outcome,'PREVIEW_READY_HINT');assert.equal(calls,1);assert.equal(q.stats().writes,0);
});

test('rolling joint leg replays immutable NAV on next inputs only under exact plan, date and live pins',()=>{
 const f=exactHanwhaHistoricalFixture734(true),cfg={epoch:'fixture',projectId:'fixture',cloudAppId:'fixture',packageSha:hash('pkg')};
 const files=new Map(),pins=new Map(),root='confirmed_install_fixture_market_',date=f.target;
 function store(name,text){
  const sha=hash(text),id='synthetic-file-'+sha;files.set(id,{name,text});return {id,sha,name};
 }
 function put(kind,data){
  const text=JSON.stringify({...cfg,kind,...data});
  return store('portfolio-owner-fixture-'+kind+'-'+hash(text)+'.json',text);
 }
 const now=Date.parse('2026-12-29T11:00:00+09:00'),env={hash,now:()=>now,projectId:()=>cfg.projectId,
  readAppData:r=>files.get(r.id),get:k=>pins.get(k)??null,create:store,
  find:name=>[...files].filter(([,v])=>v.name===name).map(([id])=>({id}))};
 const job={...f.job,handler:'runPortfolioMorningKrxBackfill0845',navCalendarEvidenceSha:hash('nav')};
 const planRef=put('market-source-plan',{jobs:[job],ownerReviewed:true,rollingApproval:true,expiresAt:now+1000,scope:'SOURCE_COLLECTION_ONLY'});
 const rec={...f.receipt(f.collect()),planSha:planRef.sha};delete rec.receiptSha;
 const receipt=put('market-source-result',rec),replay=f.replay({...rec,receiptSha:receipt.sha});
 const ref=put('market-source-replay',replay);
 pins.set(root+'source_'+rec.jobSha,JSON.stringify(receipt));pins.set(root+'replay_'+rec.jobSha,JSON.stringify(ref));
 ctx._ownerIssueMarketDateExtracts734_(env,cfg,ref,rec.source);
 env.create=()=>{throw Error('write');};
 const prior=clone(f.bundle);prior.generation++;
 const currentSource=manifest(prior).source,archive={date,planRef,expectedSource:currentSource,expiresAt:now+1000};
 const anchor={date,planSha:planRef.sha,oldSource:rec.source,currentSource},context={anchor,archivePrior:f.bundle,stable:()=>true,planRef};
 const run=()=>ctx._readJointRollingPriorLeg734_(env,cfg,prior,date,'F00001',archive,{context},f.io);
 const count=f.calls.length,size=files.size;
 assert.equal(ctx._readJointScheduledDomesticCoverage734_(env,cfg,prior,date,true,archive,['F00001']).missing[0].reason,'SOURCE_OR_PLAN_REPLAY_REQUIRED');
 const result=run();
 assert.equal(result.sourceRebinding.originalReplaySha,replay.reviewSha);
 assert.notEqual(result.sourceRebinding.replaySha,replay.reviewSha);
 assert.equal(result.rows[0][0],date);assert.equal(result.receiptRef.sha,receipt.sha);
 assert.equal(files.size,size);assert.equal(f.calls.length,count);
 archive.expiresAt=now;assert.equal(run(),null);archive.expiresAt++;
 archive.planRef={sha:hash('other')};assert.equal(run(),null);archive.planRef=planRef;
 context.stable=()=>false;assert.equal(run(),null);context.stable=()=>true;
 const read=f.io.readPrivateRaw;
 f.io.readPrivateRaw=id=>{pins.delete(root+'replay_'+rec.jobSha);return read(id);};assert.equal(run(),null);
 pins.set(root+'replay_'+rec.jobSha,JSON.stringify(ref));f.io.readPrivateRaw=()=>'';assert.throws(run,/RAW_HASH/);
});

test('live scheduled rolling entry defers archive until KB arrives, keeps missing FX held and rejects pending',()=>{
 const local=vm.createContext({});
 vm.runInContext(readFileSync(new URL('./confirmed-source-publication.gs.txt',import.meta.url),'utf8'),local);
 const day='2026-12-28',source={sourceGeneration:15,manifestSha:hash('source')},expected={sha:hash('ctl')},
  now=Date.parse('2026-12-29T11:00:00+09:00'),planRef={sha:hash('plan')},cfg={epoch:'fixture'},
  policy={yearEnd:true,rolling:true,ref:{sha:hash('policy')},body:{expiresAt:now+10000,planRefs:[planRef],draft:{scope:'JOINT_ROLLING_CONTINUITY_DRAFT_734'}}};
 let kb=false,pending=false,opens=0,fx=0;
 const env={hash,hourlyRolling734:true,now:()=>now,get:k=>k.endsWith('control_ref')?JSON.stringify(expected):null};
 const authority={inspect:()=>({source,pending}),io:{lock:f=>f(),readCommittedInputs:()=>({}),readState:()=>({rows:[]})}};
 Object.assign(local,{_confirmedInputCanonical_:canonical,_confirmedInputManifest_:()=>({source}),
  _makeConfirmedFinancialCalculator_:()=>()=>{throw Error('premature calculation');},_ownerIndependentMarketGasIo734_:()=>({}),
  _planJointRollingContinuity734_:()=>({outcome:'JOINT_YEAR_END_AWAITING_OFFICIAL_EVIDENCE'}),
  _jointYearEndPolicy734_:()=>policy,_jointRollingTargetPlans734_:()=>({F00001:planRef,F00002:planRef,closingPrices:planRef}),
  _readJointScheduledDomesticCoverage734_:(e,c,p,date,inc,a,[kind])=>{
   const reason=kind==='F00001'?'SOURCE_OR_PLAN_REPLAY_REQUIRED':kind==='F00002'&&!kb?'SOURCE_RECEIPT_MISSING':null;
   return {date,source,refs:reason?[]:[{kind}],missing:reason?[{kind,reason}]:[]};
  },
  _jointRebindReadPorts734_:(...args)=>{opens++;assert.equal(args[10],true);return {context:{}};},
  _readJointRollingPriorLeg734_:(e,c,p,d,kind)=>{assert.equal(kind,'F00001');return {kind};},
  _readJointScheduledArtifacts734_:()=>{fx++;return {source,date:day,components:{},missing:[{kind:'fx',reason:'NO_RETAINED_FX_RECEIPT'}]};}});
 const run=()=>local._prepareJointScheduledLiveCandidate734_(env,cfg,authority,expected,day,{},null,policy);
 assert.deepEqual(clone(run().missing.map(x=>x.kind)),['F00001','F00002','fx']);assert.equal(opens+fx,0);
 kb=true;assert.deepEqual(clone(run().missing.map(x=>x.kind)),['fx']);assert.equal(opens,1);assert.equal(fx,1);
 pending=true;assert.throws(run,/CANDIDATE734_FENCE/);assert.equal(opens,1);
});
