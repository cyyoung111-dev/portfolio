import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';import vm from 'node:vm';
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
