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
