import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';import vm from 'node:vm';import {createHash} from 'node:crypto';
const fixtureHash=s=>createHash('sha256').update(s).digest('hex');
const load=n=>fs.readFileSync(new URL(n,import.meta.url),'utf8');
test('owner copy and legacy read module parse and reject mismatched view',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(load('./existing-app-display-owner734.gs.txt'),ctx);
 const base={latest:{date:'2026-12-22',count:1},checkpoint:['e',13,'digest',13,'manifest'],lastCommitInputMatchesCurrent:true,positions:[['2026-12-22','ABC','X',1,10,10,12,12,2,20,'proof','']],history:[]};
 const p={scope:'STORED_DATE_RECONCILED_ACCOUNT_READ_ONLY',checkpoint:base.checkpoint,date:base.latest.date,unverifiedCodes:[],verifiedCodes:['ABC'],accountRows:[{code:'ABC'}]};
 ctx.v=base;ctx.p=p;
 assert.equal(vm.runInContext('_operatingDisplayEnvelope734_(v,p,[],[]).generation',ctx),13);
 ctx.p={...p,unverifiedCodes:['ABC']};assert.throws(()=>vm.runInContext('_operatingDisplayEnvelope734_(v,p,[],[])',ctx),/NOT_RECONCILED/);
 assert.doesNotThrow(()=>new vm.Script(load('./existing-app-display-legacy734.gs.txt')));
});
test('missing or invalid token cannot acquire the display sheet',()=>{
 const result=(expected,provided)=>{
  let reads=0;const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='access_token'?expected:'private-display-id'})},
   jsonError:(m,v)=>({m,...v}),_issue734LegacyReadOnlyMode_:()=>true,_issue507GateInside_:true,
   SpreadsheetApp:{openById(){reads++;throw Error('no');}}});
  vm.runInContext(load('./existing-app-display-legacy734.gs.txt'),ctx);ctx.p={action:'getOperatingProjection734',accessToken:provided};
  return {out:vm.runInContext('_issue734ReadConfirmedAppDisplay_(p)',ctx),reads};
 };
 for(const x of [['',''],['secret','wrong!'],['secret','']]){const r=result(...x);assert.equal(r.out.errorCode,'AUTH_REQUIRED');assert.equal(r.reads,0);}
});

import {patchLegacyDisplay734} from './existing-app-display-legacy-patch734.mjs';
test('legacy patch requires deployed read fence and exact dispatch anchors',()=>{assert.throws(()=>patchLegacyDisplay734('function doPost(){}'),/READ_FENCE_REQUIRED/);});

test('initial display provisioning checks current owner control only inside its verified lease',()=>{
 let inside=false,creates=0;const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},_confirmedInstalledPorts_:()=>({ownerIo:{withVerifiedReadFence(fn){inside=true;try{return fn();}finally{inside=false;}},readOwnerControl(){assert.equal(inside,true);return {ownerVerified:false};}}}),Sheets:{Spreadsheets:{create(){creates++;throw Error('unexpected');}}}});
 vm.runInContext(load('./existing-app-display-owner734.gs.txt'),ctx);assert.throws(()=>vm.runInContext('ownerPrepareExistingAppDisplay734()',ctx),/DISPLAY_COPY_CONTROL/);assert.equal(creates,0);
});

test('verified exact domestic close overlay is separate from saved evaluation and rejects partial evidence',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(load('./existing-app-display-owner734.gs.txt'),ctx);
 const date='2026-12-23',stored='2026-12-22',codes=Array.from({length:37},(_,i)=>String(i+1).padStart(6,'0'));
 const rows=codes.map((c,i)=>[date,c,'fixture',100+i,'KRW','NH_CLOSE']);
 const base={date,outcome:'DOMESTIC_EVIDENCE_READY',publicationAuthorized:false,missing:[],refs:[{kind:'closingPrices',rows}]};
 const prior={inputs:{closingPrices:{data:[]}}};
 const make=(c=base,p=prior,d=date)=>ctx._verifiedCloseDisplayOverlay734_(d,stored,codes,c,p);
 const v=make();assert.equal(v.count,37);assert.equal(v.date,date);assert.equal(v.financialWrites,0);
 assert.equal(v.prices[0].price,100);assert.equal(make(base,prior,stored),null);
 for(const c of [{...base,missing:[{}]},{...base,outcome:'HELD'},{...base,publicationAuthorized:true},
  {...base,refs:[{kind:'closingPrices',rows:rows.slice(1)}]},
  {...base,refs:[{kind:'closingPrices',rows:[...rows,rows[0]]}]},
  {...base,refs:[{kind:'closingPrices',rows:[...rows.slice(1),[stored,...rows[0].slice(1)]]}]},
  {...base,refs:[{kind:'closingPrices',rows:[...rows.slice(1),[...rows[0].slice(0,5),'UNVERIFIED']]}]}])assert.equal(make(c),null);
 const identical=make({...base,refs:[{kind:'closingPrices',rows:rows.slice(1)}]},{inputs:{closingPrices:{data:[rows[0]]}}});assert.equal(identical.count,37);
 const web=vm.createContext({});vm.runInContext(load('../../src/web/features/settings/operating_display734.js'),web);
 assert.equal(web._validateCloseOverlay734_(v,stored,date).count,37);
 for(const bad of [{...v,date:stored},{...v,count:38},{...v,financialWrites:1},{...v,prices:[...v.prices.slice(1),v.prices[1]]}])
  assert.throws(()=>web._validateCloseOverlay734_(bad,stored,date),/CLOSE_OVERLAY_UNVERIFIED/);
});
test('same-generation display copy refreshes exact close overlay once without recomputing persisted valuation',()=>{
 const hash=s=>fixtureHash(s),date='2026-12-22',gen=22;
 // Test-only hash implementation via node crypto.
 const base={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',date,generation:gen,latest:{date,count:1},accountRows:[{code:'000001'}],positions:[],history:[],trades:[],dividends:[]};
 const ov={scope:'VERIFIED_DOMESTIC_CLOSE_ONLY734',date:'2026-12-23',count:1,prices:[{code:'000001',price:123,currency:'KRW'}],financialWrites:0};
 const body=JSON.stringify(base);let values=[['PORTFOLIO734_DISPLAY_ONLY',gen,hash(body),1,date],['v1:'+body]],writes=0;
 const pre={pending:false,snapshotGeneration:gen},cfg={epoch:'e',projectId:'fixture'};
 const ctx=vm.createContext({_confirmedInputCanonical_:JSON.stringify,PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'private-display-copy'})},
  _confirmedInstalledPorts_:()=>({cfg,operatingIo:{withExecutionLease:fn=>fn(),readOwnerCredential:()=> 'fixture'},ownerIo:{readOwnerControl:()=>({ownerVerified:true,routeActive:true,legacyExcluded:true,epoch:cfg.epoch,projectId:cfg.projectId})}}),
  _openConfirmedPortfolioGasRuntime_:()=>({inspect:()=>pre,readForExistingAppDisplay734:()=>{throw Error('UNEXPECTED_RECALCULATION');}}),
  Drive:{Files:{get:()=>({mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,trashed:false,permissions:[{type:'user',role:'owner'}]})}},
  Sheets:{Spreadsheets:{Values:{get:(_id,r)=>({values:r==='Display!A1:E1'?[values[0]]:values})},get:()=>({sheets:[{properties:{title:'Display',sheetId:1}}]}),batchUpdate:req=>{writes++;values=req.requests[0].updateCells.rows.map(row=>row.values.map(cell=>cell.userEnteredValue.stringValue??cell.userEnteredValue.numberValue));}}}
 });
 vm.runInContext(load('./existing-app-display-owner734.gs.txt'),ctx);ctx._operatingDisplayHash734_=hash;ctx._ownerReadCloseDisplayOverlay734_=()=>ov;
 assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_VERIFIED');assert.equal(writes,1);
 const saved=JSON.parse(values.slice(1).map(r=>r[0].slice(3)).join(''));assert.deepEqual(saved,{...base,closeOverlay:ov});
 assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_UNCHANGED');assert.equal(writes,1);
});

test('source display distinguishes verified observations from unverified receipt and does not imply publication',()=>{
 const server=vm.createContext({});vm.runInContext(load('./existing-app-display-owner734.gs.txt'),server);
 const web=vm.createContext({});vm.runInContext(load('../../src/web/features/settings/operating_display734.js'),web);
 const date='2026-12-23',at=Date.parse('2026-12-23T16:30:00+09:00'),now=at+60000;
 const coverage={date,outcome:'DOMESTIC_EVIDENCE_READY',publicationAuthorized:false,refs:[{kind:'closingPrices',observedAt:at}],missing:[]};
 const lane=server._ownerDisplaySourceLane734_(date,'closingPrices',coverage,now);
 assert.equal(lane.state,'VERIFIED');assert.equal(lane.observedAt,at);
 assert.equal(server._ownerDisplaySourceLane734_(date,'closingPrices',{...coverage,publicationAuthorized:true},now).state,'UNVERIFIED');
 assert.equal(server._ownerDisplaySourceLane734_(date,'closingPrices',{...coverage,refs:[{kind:'closingPrices',observedAt:now+1}]},now).state,'UNVERIFIED');
 const unavailable={date,publicationAuthorized:false,outcome:'HELD',refs:[],missing:[{kind:'F00001',reason:'NO_PUBLISHED_ROWS'}]};
 assert.equal(server._ownerDisplaySourceLane734_(date,'F00001',unavailable,now).state,'NOT_PUBLISHED_ON_OBSERVATION');
 const status={scope:'SOURCE_OBSERVATIONS_DISPLAY_ONLY734',date,financialWrites:0,lanes:[lane,
  {kind:'F00001',state:'NOT_PUBLISHED_ON_OBSERVATION',observedAt:null},
  {kind:'F00002',state:'UNVERIFIED',observedAt:null},
  {kind:'fx',state:'RECEIPT_RETAINED',observedAt:at}]};
 assert.equal(web._validateSourceDisplayStatus734_(status,date,now).lanes.length,4);
 for(const bad of [{...status,financialWrites:1},{...status,date:'2026-12-22'},{...status,lanes:status.lanes.map((r,i)=>i===3?{...r,state:'VERIFIED'}:r)}])
  assert.throws(()=>web._validateSourceDisplayStatus734_(bad,date,now),/SOURCE_DISPLAY_UNVERIFIED/);
 const info=web._sourceDisplayText734_(status,37,'2026-12-22',now);
 assert.match(info.summary,/전체 저장 평가 2026-12-22/);assert.match(info.rows[0],/16:30 KST/);
 assert.match(info.rows[1],/관측 당시 미공표/);assert.match(info.rows[2],/확정 여부 미확인/);
 assert.match(info.rows[3],/수집 기록 보관 · 검증 대기/);
 assert.match(web._sourceDisplayText734_(null,37,'2026-12-22',now).rows[0],/정확일 종가 원천 검증 완료/);
 assert.match(web._sourceDisplayText734_(null,0,'2026-12-22',now).rows[3],/개별 조회 기록 미제공/);
});

test('owner observation adapter reuses exact lane reads, retains only status metadata and never promotes FX receipt',()=>{
 const d='2026-12-23',at=Date.parse('2026-12-24T07:00:00+09:00'),source={sourceGeneration:13},calls=[];
 const c=vm.createContext({_confirmedInputCanonical_:JSON.stringify,
  _readJointScheduledDomesticCoverage734_:(_e,_cfg,_p,date,_rows,archive,kinds)=>{
   calls.push([date,archive.planRef,kinds[0]]);
   if(kinds[0]==='F00002')throw Error('NO_READ');
   return {date,source,publicationAuthorized:false,outcome:'DOMESTIC_EVIDENCE_READY',refs:[{kind:'F00001',observedAt:at}],missing:[]};
  },
  _readJointCashRecord734_:()=>({target:d,expectedSource:source,scope:'KMB_MAR_SOURCE_ONLY',provider:'KMB_MAR_2026',sourceMode:'KMB_DATED_HTML_MAR_2026',rawSha:'a'.repeat(64),observedAt:new Date(at).toISOString(),base64:'private fixture'})});
 vm.runInContext(load('./existing-app-display-owner734.gs.txt'),c);
 const env={now:()=>at+1000,get:()=>JSON.stringify({date:d,observedSource:source,rawRef:{sha:'b'.repeat(64)}})};
 const close={date:d,publicationAuthorized:false,outcome:'DOMESTIC_EVIDENCE_READY',refs:[{kind:'closingPrices',observedAt:at}],missing:[]};
 const out=c._ownerDisplaySourceStatus734_(env,{epoch:'fixture'},{},d,source,{body:{expiresAt:at+10000}},{F00001:'han',F00002:'kb'},close);
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),[[d,'han','F00001'],[d,'kb','F00002']]);
 assert.deepEqual(Array.from(out.lanes,r=>r.state),['VERIFIED','VERIFIED','UNVERIFIED','RECEIPT_RETAINED']);
 assert.equal(out.financialWrites,0);assert.doesNotMatch(JSON.stringify(out),/private|rawSha|sourceGeneration|rawRef/);
});

test('provisional close uses current ledger add/edit/sell and prior NAV, never confirms or changes financial rows',()=>{
 const ctx=vm.createContext({get SpreadsheetApp(){throw Error('LIVE_SHEET_ACCESS');},get UrlFetchApp(){throw Error('LIVE_NETWORK_ACCESS');}});
 vm.runInContext(['independent-writer-gate','confirmed-input-manifest','confirmed-financial-calculator','existing-app-display-owner734'].map(n=>load('./'+n+'.gs.txt')).join('\n'),ctx);
 const date='2026-12-23',prev='2026-12-22';
 const schema={ledger:'trade-rows-v2',nav:'fund-nav-rows-v1',fundUnits:'fund-unit-rows-v1',closingPrices:'price-history-rows-v1',fx:'fx-history-rows-v2',referenceData:'code-settings-v1'};
 const buy=(d,id,q,p)=>[d,'buy','ISA','Domestic','005930',q,p,'주식','',0,'','','',id];
 const input={ledger:[buy(prev,'fixture-trade-1',10,100),[prev,'buy','Pension','Fund','F00001',1,1000,'펀드','',0,'','','','fixture-trade-2']],
  nav:[[prev,'F00001','Fund',1200,prev,1000,1200,'','HANWHA_2045_CRPE']],
  fundUnits:[['F00001','Fund','HANWHA_2045_CRPE',prev,1000,'']],
  closingPrices:[[prev,'005930','Domestic',110,'','NH_CLOSE']],
  fx:[[prev,'USD',1400,'synthetic-official-fx','MAR']],
  referenceData:{codeRows:[['005930','Domestic','주식','','KRW','KR'],['F00001','Fund','펀드','','KRW','OTHER']],settings:{}}};
 const make=(data,generation=13)=>({generation,calculationVersion:'gas-history-source-954fd4ae-r2',inputs:Object.fromEntries(Object.entries(data).map(([n,d])=>[n,{schema:schema[n],asOf:n==='ledger'&&generation>13?date:prev,confirmed:true,
  revision:'r1',origin:'synthetic-confirmed',marketDates:{KRX:n==='closingPrices'?prev:null,US:null,FX:n==='fx'?prev:null},contentSha:fixtureHash(ctx._confirmedInputCanonical_(d)),data:d}]))});
 const price=[date,'005930','Domestic',120,'','NH_CLOSE'];
 const coverage={date,outcome:'DOMESTIC_EVIDENCE_READY',publicationAuthorized:false,missing:[],refs:[{kind:'closingPrices',rows:[price]}]};
 const clone=v=>JSON.parse(JSON.stringify(v));
 const calc=(d,gen)=>{
  const b=make(d,gen),before=JSON.stringify(b),manifest=ctx._confirmedInputManifest_(b,fixtureHash).manifest;
  const overlay=ctx._verifiedCloseDisplayOverlay734_(date,prev,['005930'],coverage,b);
  const r=clone(ctx._ownerProvisionalClose734_(b,manifest,overlay,coverage));
  assert.equal(JSON.stringify(b),before);
  return r;
 };
 const a=calc(input,13);
 assert.equal(a.confirmed,false);assert.equal(a.financialWrites,0);
 assert.equal(a.value,2400);assert.equal(a.cost,2000);assert.equal(a.pnl,400);
 assert.equal(a.positions.find(r=>r.code==='F00001').source,'FUND_NAV_CARRY@'+prev);
 // Add a real ledger-shaped trade, then replace the same immutable trade ID
 // (a quantity/price correction rather than a second purchase).
 const added=clone(input);added.ledger.push(buy(date,'fixture-trade-3',2,115));
 const b=calc(added,14);assert.equal(b.value,2640);assert.equal(b.cost,2230);assert.equal(b.pnl,410);
 const edited=clone(added);edited.ledger[2]=buy(date,'fixture-trade-3',3,125);
 const c=calc(edited,15);assert.equal(c.value,2760);assert.equal(c.cost,2375);assert.equal(c.pnl,385);
 assert.equal(c.positions.find(r=>r.code==='005930').qty,13);
 const sold=clone(edited);sold.ledger.push([date,'sell','ISA','Domestic','005930',1,130,'주식','',0,'','','','fixture-trade-4']);
 const d=calc(sold,16);assert.equal(d.positions.find(r=>r.code==='005930').qty,12);
 assert.equal(d.value,2640);assert.equal(d.sourceGeneration,16);
 const malformed=clone(edited);malformed.ledger.push(malformed.ledger[2].slice());
 assert.throws(()=>calc(malformed,16),/TRADE_ID_CONFLICT/);
 const noNav=clone(edited);noNav.nav=[];assert.throws(()=>calc(noNav,15),/확정 평가가격 없음/);
 // Existing writer factory still rejects noncurrent manifests. No provisional
 // result can accidentally acquire a confirmed:true flag.
 const old=make(edited,15),manifest=ctx._confirmedInputManifest_(old,fixtureHash).manifest;
 assert.throws(()=>ctx._makeConfirmedFinancialCalculator_()({kind:'DAILY_CLOSE',date,calculationVersion:old.calculationVersion,manifest,inputs:edited,verifiedCloseRows:[price]}),/INPUT_SCHEMA_OR_ASOF/);
 // Final snapshot uses only published inputs, and has a separate confirmed result.
 const finalInputs=clone(edited);finalInputs.closingPrices.push(price);
 finalInputs.nav.push([date,'F00001','Fund',1250,date,1000,1250,'','HANWHA_2045_CRPE']);
 const finalManifest=clone(manifest);for(const m of Object.values(finalManifest.components))m.asOf=date;
 const final=ctx._makeConfirmedFinancialCalculator_()({kind:'DAILY_CLOSE',date,calculationVersion:old.calculationVersion,manifest:finalManifest,inputs:finalInputs});
 assert.equal(final.confirmed,true);assert.equal(final.rows.reduce((n,r)=>n+r[7],0),2810);
 assert.throws(()=>ctx._makeConfirmedFinancialCalculator_()({kind:'PROVISIONAL_DISPLAY734',date,calculationVersion:old.calculationVersion,manifest:finalManifest,inputs:finalInputs,verifiedCloseRows:[price]}),/PROVISIONAL_SCOPE/);
 const web=vm.createContext({});vm.runInContext(load('../../src/web/features/settings/operating_display734.js'),web);
 assert.equal(web._validateProvisionalClose734_(c,date).value,2760);
 for(const bad of [{...c,confirmed:true},{...c,financialWrites:1},{...c,pnl:386},{...c,count:3}])assert.throws(()=>web._validateProvisionalClose734_(bad,date),/PROVISIONAL_DISPLAY_INVALID/);
 // Once the target is stored, even valid retained close evidence is no
 // longer an overlay. The next regular display reads the finalized snapshot.
 assert.equal(ctx._verifiedCloseDisplayOverlay734_(date,date,['005930'],coverage,old),null);
});

test('existing PWA transaction edit routes to fixed owner editor, never changes local ledger',()=>{
 let opened=null,refresh=0,focus=null,localChanges=0;
 const ctx=vm.createContext({document:{createElement(){return {click(){opened={href:this.href,target:this.target,rel:this.rel};}};}},
  window:{addEventListener(n,f){assert.equal(n,'focus');focus=f;}},$el:()=>({style:{}})});
 vm.runInContext(load('../../src/web/features/settings/operating_display734.js'),ctx);
 vm.runInContext("var GSHEET_API_URL=_OPERATING_PROJECTION_LEGACY734; _operatingDisplay734={}; _refreshOperatingDisplay734=()=>{globalThis.refresh=1;};",ctx);
 assert.equal(ctx._openOwnerTradeManagement734_(),true);
 assert.match(opened.href,/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec\?view=portfolio#sourcePanel$/);assert.equal(opened.target,'_blank');assert.equal(opened.rel,'noopener noreferrer');
 focus();assert.equal(ctx.refresh,1);
 const trade=load('../../src/web/features/trade/editor/mgmt_trade.js'),a=trade.indexOf('function saveTrade()'),b=trade.indexOf('function editTrade(',a);
 const c=vm.createContext({_ownerTradeManaged734_:()=>true,$el:()=>({style:{}}),get rawTrades(){localChanges++;throw Error('LOCAL_MUTATION');}});
 vm.runInContext(trade.slice(a,b),c);c.saveTrade();assert.equal(localChanges,0);
});

test('same financial generation refreshes independent dividend receipts; stale failure preserves rows and no originals write',()=>{
 const hash=s=>fixtureHash(s),date='2026-12-22',gen=22;
 const base={schema:1,scope:'CONFIRMED_STORED_DISPLAY_ONLY',date,generation:gen,latest:{date,count:1},accountRows:[{code:'000001'}],positions:[],history:[],trades:[],dividends:[]};
 const body=JSON.stringify(base);let values=[['PORTFOLIO734_DISPLAY_ONLY',gen,hash(body),1,date],['v1:'+body]],writes=0,reads=0;
 let signal={scope:'PER_SHARE_DISTRIBUTION_ONLY',available:true,actualCashAvailable:false,rows:[{code:'000001',name:'fixture',recordDate:'2026-12-01',payDate:'2026-12-24',perShareKrw:100,source:'SEIBRO'}]},drift=false,inspectCalls=0;
 const pre={pending:false,snapshotGeneration:gen},cfg={epoch:'e',projectId:'fixture'};
 const ctx=vm.createContext({_confirmedInputCanonical_:JSON.stringify,PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'private-display-copy'})},
 _confirmedInstalledPorts_:()=>({cfg,operatingIo:{withExecutionLease:fn=>fn(),readOwnerCredential:()=> 'fixture',readDividendHistory(){reads++;if(signal===null)throw Error('unavailable');return signal;}},ownerIo:{readOwnerControl:()=>({ownerVerified:true,routeActive:true,legacyExcluded:true,epoch:cfg.epoch,projectId:cfg.projectId})}}),
 _openConfirmedPortfolioGasRuntime_:()=>({inspect:()=>drift&&++inspectCalls>1?{...pre,snapshotGeneration:gen+1}:pre,readForExistingAppDisplay734:()=>{throw Error('UNEXPECTED_FINANCIAL_RECALCULATION');}}),
 Drive:{Files:{get:()=>({mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,trashed:false,permissions:[{type:'user',role:'owner'}]})}},
 Sheets:{Spreadsheets:{Values:{get:(id,r)=>{assert.equal(id,'private-display-copy');return {values:r==='Display!A1:E1'?[values[0]]:values};}},get:()=>({sheets:[{properties:{title:'Display',sheetId:1}}]}),batchUpdate:(req,id)=>{assert.equal(id,'private-display-copy');writes++;values=req.requests[0].updateCells.rows.map(row=>row.values.map(cell=>cell.userEnteredValue.stringValue??cell.userEnteredValue.numberValue));}}}
 });
 vm.runInContext(load('./existing-app-display-owner734.gs.txt'),ctx);ctx._operatingDisplayHash734_=hash;ctx._ownerReadCloseDisplayOverlay734_=()=>null;
 const read=()=>JSON.parse(values.slice(1).map(r=>r[0].slice(3)).join(''));
 assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_VERIFIED');
 assert.equal(read().dividends.length,1);assert.equal(read().dividendReadStatus,'VERIFIED');assert.equal(writes,1);
 assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_UNCHANGED');assert.equal(writes,1);assert.equal(reads,2);
 signal={...signal,rows:[{...signal.rows[0],perShareKrw:120}]};
 assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_VERIFIED');assert.equal(read().dividends[0].perShareKrw,120);assert.equal(writes,2);
 signal=null;assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_VERIFIED');assert.equal(read().dividendReadStatus,'STALE');assert.equal(read().dividends[0].perShareKrw,120);assert.equal(writes,3);
 assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_UNCHANGED');assert.equal(writes,3);
 signal={scope:'PER_SHARE_DISTRIBUTION_ONLY',available:true,actualCashAvailable:false,rows:[]};drift=true;inspectCalls=0;
 assert.throws(()=>ctx._ownerRefreshExistingAppDisplay734_(),/DISPLAY_COPY_PENDING/);assert.equal(writes,3);assert.equal(read().dividends.length,1);
 drift=false;assert.equal(ctx._ownerRefreshExistingAppDisplay734_().outcome,'DISPLAY_COPY_VERIFIED');assert.equal(read().dividends.length,0);assert.equal(read().dividendReadStatus,'VERIFIED');assert.equal(writes,4);
 const {dividends,dividendReadStatus,...unchanged}=read();const {dividends:old,...oldBase}=base;assert.deepEqual(unchanged,oldBase);
});
