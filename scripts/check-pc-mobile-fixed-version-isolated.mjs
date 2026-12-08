import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {composePcMobilePartialProofReview} from './compose-pc-mobile-partial-proof-review.mjs';
import {assertGasReleaseReady} from './deploy-gas.mjs';

const {candidate,rollback,manifest}=composePcMobilePartialProofReview();
assert.equal(manifest.baseline,'bb3034c4689379bb8c035fe8287e8de76fe6a829');
assert.equal(manifest.candidate,'8c77dbcaa3578affe96020cd05ba032ea2b77599');
assert.throws(()=>assertGasReleaseReady(candidate),/GAS_RELEASE_SOURCE_NOT_APPROVED/);
const source376='published-manifest-fixture', headManifest='editor-manifest-with-sheets-v4-fixture';
const version376=Object.freeze({file:rollback,manifest:source376});
const initialHead=Object.freeze({file:rollback,manifest:headManifest});
const versions=new Map([[376,version376]]);
let editor=initialHead, published=376, cases=0, accesses=0, admissions=0;
function test(name,fn){fn();cases++;console.log('PASS '+name);}
const gateKey='issue507_writer_gate_v1', key='isolated-token', day='2026-12-08';
function runtime(version) {
  const gas=vm.createContext({
    Logger:{log(){}},
    Utilities:{formatDate:()=>day,DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()]},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>({
      getProperty(k){
        if(k==='access_token')return key;
        if(k===gateKey)return JSON.stringify({releaseId:gas.ISSUE507_GATE_RELEASE_ID,
          mode:'OPEN',active:{},completed:[],finished:1,barrierAt:1});
        return null;
      },
      setProperty(){assert.fail('property write in isolated read');},
      deleteProperty(){assert.fail('property delete in isolated read');}
    })},
    SpreadsheetApp:{getActiveSpreadsheet:()=>({
      getId:()=>'synthetic-no-google-resource',
      getSheetByName(n){
        const table=n===gas.CONFIG.SHEET_HOLD
          ? [['005930','TEST',2,'',0,'주식','TEST']] : n===gas.CONFIG.SHEET_PH
          ? [['2026-12-07','005930','TEST',42500,'']] : null;
        assert.ok(table,'unexpected sheet read');
        return {getLastRow:()=>2,getLastColumn:()=>table[0].length,getRange:()=>({
          getValues(){accesses++;return structuredClone(table);},
          setValues(){assert.fail('finance write');}
        })};
      }
    })},
    ContentService:{MimeType:{JSON:'application/json'},createTextOutput:s=>({
      setMimeType:()=>Object.defineProperty(JSON.parse(s),'getContent',{value:()=>s})
    })}
  });
  vm.runInContext(version.file,gas,{timeout:3000});
  gas._issue507GateInvoke_=name=>{
    if(name==='doPost') admissions++;
    return {status:'isolated-stop',gate:name}; // Do not run legacy admission/writes.
  };
  return gas;
}
const getCapability=gas=>gas.doGet({parameter:{action:'getWriterGateStatus',storedPriceRead:'1'},
  parameters:{action:['getWriterGateStatus'],storedPriceRead:['1']}});
const post=(gas,action,extra={})=>gas.doPost({postData:{contents:new URLSearchParams({
  action,accessToken:key,...extra
}).toString()}});
const markers=probe=>[probe.available===true&&probe.priceReadProtocol==='portfolio-stored-price-read-v1',probe.receiptReasonAvailable===true,probe.ledgerProofAvailable===true];
const activate=number=>{
  assert.equal(editor,initialHead,'HEAD must be restored before changing publication');
  assert.ok(versions.has(number));
  published=number;
};
let oldGas,newGas;
test('baseline fixed 376 has none of the new markers',()=>{
  oldGas=runtime(versions.get(published));
  assert.deepEqual(markers(getCapability(oldGas)),[false,false,false]);
});
test('staged candidate leaves old publication untouched; pins source and published manifest',()=>{
  editor=Object.freeze({file:candidate,manifest:source376});
  versions.set(377,editor);
  assert.equal(published,376);
  assert.equal(versions.get(published),version376);
  assert.throws(()=>activate(377),/HEAD must be restored/);
  editor=initialHead;
  assert.equal(editor.manifest,headManifest);
  assert.equal(versions.get(377).manifest,source376);
});
test('candidate deployed only after HEAD restored, exposes the three read capabilities',()=>{
  activate(377);
  newGas=runtime(versions.get(published));
  const probe=getCapability(newGas);
  assert.equal(probe.available,true);
  assert.equal(probe.priceReadProtocol,'portfolio-stored-price-read-v1');
  assert.equal(probe.receiptReasonAvailable,true);
  assert.equal(probe.ledgerProofAvailable,true);
});
test('candidate actual POST entry point returns saved price and rejects unauthorized reads',()=>{
  const a=post(newGas,'readStoredPriceLookup',{date:day});
  assert.equal(a.status,'ok',JSON.stringify(a));
  assert.match(JSON.stringify(a.rows),/42500/);
  assert.equal(post(newGas,'readStoredPriceLookup',{date:day,accessToken:'wrong'}).errorCode,'AUTH_REQUIRED');
  assert.ok(accesses>0);
  assert.equal(admissions,0);
});
test('rollback restores old marker and source, leaves editor manifest and candidate unchanged',()=>{
  activate(376);
  assert.equal(versions.get(published),version376);
  assert.equal(editor,initialHead);
  assert.equal(versions.get(377).file,candidate);
  assert.deepEqual(markers(getCapability(oldGas)),[false,false,false]);
  assert.equal(admissions,0);
});
test('mixed version: intentionally held request with new marker already read enters old writer admission',()=>{
  assert.equal(getCapability(newGas).ledgerProofAvailable,true);
  for(const action of ['readStoredPriceLookup','readPortfolioLedgerDigest','getPortfolioSyncReceipt']){
    assert.equal(post(oldGas,action,{date:day}).gate,'doPost');
  }
  assert.equal(admissions,3); // Entry only: isolated interceptor blocks all writes.
});
console.log(`PC_MOBILE_FIXED_VERSION_ISOLATED_PASS cases=${cases}; simulated deployment/rollback; liveWrites=0; mixedVersionAdmission=3`);
