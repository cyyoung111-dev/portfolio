import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {prepareTargetedSnapshot23GasAdapterReview} from './prepare-targeted-snapshot23-gas-adapter-review.mjs';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';

const baseline=prepareCloseQueueRelease().candidate;
const p=prepareTargetedSnapshot23GasAdapterReview({baseline});
assert.equal(p.manifest.manualEntryNotMounted,true);
assert.equal(p.manifest.deploymentAuthorized,false);
assert.equal(p.candidate.slice(0,baseline.length),baseline);
assert.throws(()=>prepareTargetedSnapshot23GasAdapterReview({baseline:baseline+' '}),/exact published/);
const pull=(n)=>p.candidate.match(new RegExp('^function '+n+'\\([^]*?^\\}','m'))?.[0]||assert.fail(n);
const dateSizes={'2026-10-12':2,'2026-10-13':4,'2026-10-27':5,'2026-11-05':6,'2026-12-01':6};
const sheet=211, backup=311, book='mock_portfolio_workbook_23_for_test';
const approval='issue507_target23_approval_v1', owner='issue507_target23_owner_pause_v1', journal='issue507_target23_write_journal_v1';
const ce=value=>({[typeof value==='number'?'numberValue':'stringValue']:value});
const cPair=value=>({userEnteredValue:ce(value),effectiveValue:ce(value)});
function make({active=0,barrier=420001,blockedLock=false,fault='',noService=false}={}){
 const props=new Map([['SS_ID',book]]);let activeLock=false, now=1000000;
 const state={releaseId:'fixture-release',barrierAt:now-barrier,active:active?{'another':{name:'worker'}}:{},finished:8,mode:'DRAINING'};
 const env={book,snap:[],source:['ledger'],prices:[],catalog:new Map(),backup:null,backupWrites:0,numericWrites:0,cells:0,rangeRead:0,lockTries:0};
 const manifest={workbookId:book,sheetId:sheet,backupId:backup,operationId:'snap23-abcdabcd0123abcd',scopeRows:[],targets:[]};
 function vals(q,u,price){let f=q*u,h=q*price,i=h-f;return [q,u,f,h,i,Number((i/f*100).toFixed(2))];}
 for(const [date,n] of Object.entries(dateSizes))for(let i=0;i<39;i++){
   const code=String(i+1).padStart(6,'0'),price=100+i,a=vals(4,12,price),b=vals(5,13,price);
   const row=env.snap.length+2;
   env.snap.push([date,code,'Synthetic',...a.slice(0,3),price,...a.slice(3),'KRX',''].map(cPair));
   env.catalog.set(code,[code,'Synthetic','equity','','','KR']);
   manifest.scopeRows.push(row);
   if(i<n){
     const priceRow=env.prices.length+2;
     env.prices.push([date,code,'Synthetic',price,'','KRX']);
     manifest.targets.push({row,date,code,priceRow,price,source:'KRX',before:a,after:b});
   }
 }
 const lock={hasLock:()=>activeLock,tryLock:()=>{env.lockTries++;if(blockedLock)return false;activeLock=true;return true;},
  waitLock:()=>assert.fail('a distinct lock should not be required'),releaseLock:()=>{activeLock=false;}};
 const propsService={getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)};
 const fakeAPI={
  Values:{batchGet:(id,options)=>{
   assert.equal(id,book);assert.equal(activeLock,true);assert.equal(options.valueRenderOption,'UNFORMATTED_VALUE');
   return {valueRanges:options.ranges.map(r=>{
     if(r==="'스냅샷'!A2:B")return {values:env.snap.map(x=>[x[0].effectiveValue.stringValue,x[1].effectiveValue.stringValue])};
     if(r==="'가격이력'!A2:B")return {values:env.prices.map(x=>x.slice(0,2))};
     if(r==="'거래이력'!A:N")return {values:[['header'],env.source]};
     if(r==="'종목코드'!A:F")return {values:[['header'],...env.catalog.values()]};
     if(r.endsWith('!A1:C196')){
       assert.ok(env.backup);const copy=structuredClone(env.backup);
       if(fault==='backup-readback')copy[1][1]+=' corrupted';return {values:copy};
     }
     const m=r.match(/^'가격이력'!A(\d+):F\1$/);assert.ok(m,r);return {values:[env.prices[+m[1]-2]]};
   })};
  }},
  get:(id,options)=>{
   assert.equal(id,book);assert.equal(activeLock,true);
   if(!options.includeGridData){
     const s=[{properties:{title:'스냅샷',sheetId:fault==='wrong-tab'?550:sheet}}];
     if(env.backup)s.push({properties:{title:'__Snapshot23_'+manifest.operationId,sheetId:fault==='backup-id'?666:backup,hidden:true}});
     return {sheets:s};
   }
   env.rangeRead++;
   return {sheets:[{properties:{sheetId:sheet},data:options.ranges.map(x=>{
     const m=x.match(/^'스냅샷'!A(\d+):L(\d+)$/);assert.ok(m,x);
     const a=+m[1],b=+m[2];
     return {startRow:a-1,rowData:env.snap.slice(a-2,b-1).map(row=>({values:structuredClone(row)}))};
   })}]};
  },
  batchUpdate:(body,id)=>{
   assert.equal(activeLock,true);assert.equal(id,book);
   if(body.requests[0].addSheet){
    env.backupWrites++;assert.equal(body.requests.length,2);assert.equal(body.requests[0].addSheet.properties.hidden,true);
    if(fault==='backup-rpc')throw Error('private backing failure');
    const rows=body.requests[1].updateCells.rows;
    env.backup=rows.map(x=>x.values.map(v=>{assert.equal(Object.keys(v.userEnteredValue).join(),'stringValue');return v.userEnteredValue.stringValue;}));
    if(fault==='changed-source')env.source=['changed ledger'];
    if(fault==='expire')now+=75000;
    if(fault==='break-drain')state.active.escape={name:'other'};
    return {};
   }
   env.numericWrites++;assert.equal(body.requests.length,46);assert.ok(props.get(journal));assert.ok(!props.get(approval));assert.ok(!props.get(owner));
   const seen=new Set();
   if(fault==='write-rejected')throw Error('write never applied');
   body.requests.forEach(({updateCells:r})=>{
     assert.equal(r.fields,'userEnteredValue');assert.equal(r.start.sheetId,sheet);assert.ok([3,7].includes(r.start.columnIndex));assert.equal(r.rows[0].values.length,3);
     r.rows[0].values.forEach((v,i)=>{const col=r.start.columnIndex+i,k=r.start.rowIndex+'|'+col;
       assert.ok(!seen.has(k));seen.add(k);assert.equal(Object.keys(v.userEnteredValue).join(),'numberValue');
       env.snap[r.start.rowIndex-1][col]=cPair(v.userEnteredValue.numberValue);});
   });
   env.cells=seen.size;
   if(fault==='unrelated-edit')env.snap[38][2]=cPair('concurrent drift');
   if(fault==='write-response-lost')throw Error('lost acknowledgment');
   if(fault==='owner-timeout-after')now+=130000;
   return {};
  }
 };
 const ctx=vm.createContext({
  Date: class extends Date {static now(){return now;}},
  TRADE_LEDGER_WRITE_JOURNAL_KEY:'ledger-write',
  LockService:{getScriptLock:()=>lock},
  PropertiesService:{getScriptProperties:()=>propsService},
  Utilities:{DigestAlgorithm:{SHA_256:'sha'},computeDigest:(_a,s)=>[...createHash('sha256').update(s).digest()]},
  _issue507GateRead_:()=>state,_issue507GateReconcile_:(_p,s)=>s,_issue507GateRollout_:()=>({verifiedAt:state.barrierAt-100})
 });
 if(!noService)ctx.Sheets={Spreadsheets:fakeAPI};
 // Real common lock entry and drain gate from the exact 9.319 release;
 // only their storage and runtime dependencies are the test fixtures above.
 for(const f of ['_issue507GateAtomic_','_issue507AssertDrain_','_target23OwnerAdapterCandidate_']) vm.runInContext(pull(f),ctx);
 return {manifest,props,env,original:structuredClone(env.snap),now:()=>now,call:(apply)=>ctx._target23OwnerAdapterCandidate_(manifest,apply)};
}
function authorize(x,ownerPresent=true,bindOverride=''){
 const r=x.call(false);assert.equal(r.status,'DRY_RUN',r.reason);assert.equal(r.writeAuthorized,false);
 x.props.set(approval,JSON.stringify({intent:bindOverride||r.approvalBinding,until:x.now()+115000,book}));
 if(ownerPresent)x.props.set(owner,JSON.stringify({intent:r.approvalBinding,until:x.now()+115000,book,kind:'SOLE_OWNER_EDITING_PAUSED',confirmed:true}));
}
let n=0;
const test=(label,fn)=>{try{fn();n++;}catch(e){e.message=label+': '+e.message;throw e;}};
test('dry-run has no writer and no backup',()=>{const f=make();assert.equal(f.call(false).status,'DRY_RUN');assert.equal(f.env.numericWrites,0);assert.equal(f.env.backupWrites,0);});
test('reject nonboolean intent',()=>{const f=make();assert.equal(f.call('true').status,'BLOCKED');assert.equal(f.env.numericWrites,0);});
test('real common lock is required',()=>{const f=make({blockedLock:true});assert.equal(f.call(false).reason,'SCRIPT_LOCK_BUSY');});
test('real gate denies active writer',()=>{const f=make({active:1});assert.equal(f.call(false).reason,'GATE_NOT_DRAINED');});
test('real gate denies recent drain',()=>{const f=make({barrier:419999});assert.equal(f.call(false).reason,'GATE_NOT_DRAINED');});
test('unverified trade write blocks',()=>{const f=make();f.props.set('ledger-write','on');assert.equal(f.call(false).reason,'WRITER_DRAIN_OR_LEDGER_UNVERIFIED');});
test('direct native service unavailable is fail closed',()=>{const f=make({noService:true});assert.equal(f.call(false).reason,'NATIVE_SHEETS_OR_BINDING_UNVERIFIED');});
test('wrong sheet is fail closed',()=>{const f=make({fault:'wrong-tab'});assert.equal(f.call(false).reason,'WORKBOOK_OR_TAB_MISMATCH');});
test('bound approval and separate sole-owner pause required',()=>{
 const f=make();authorize(f,false);assert.equal(f.call(true).reason,'APPROVAL_OR_OWNER_PAUSE_REQUIRED');assert.equal(f.env.backupWrites,0);
 const g=make();authorize(g,true,'mismatch');assert.equal(g.call(true).reason,'APPROVAL_OR_OWNER_PAUSE_REQUIRED');
});
test('zero unauthorized financial values',()=>{const f=make();assert.equal(f.call(true).reason,'APPROVAL_OR_OWNER_PAUSE_REQUIRED');assert.equal(f.env.numericWrites,0);});
test('date/code collision in price index stops preview',()=>{
 const f=make();f.env.prices.push([...f.env.prices[0]]);assert.equal(f.call(false).reason,'EXACT_PRICE_OR_CATALOG_UNVERIFIED');
});
test('target formula or current value changed stops preview',()=>{
 const f=make();f.env.snap[0][3].userEnteredValue={formulaValue:'=4'};
 assert.equal(f.call(false).reason,'TARGET_PREIMAGE_CHANGED_OR_FORMULA');assert.equal(f.env.numericWrites,0);
});
test('happy path verifies fresh backup, numeric scope, all other rows, burns approval, no repeated request',()=>{
 const f=make();authorize(f);const r=f.call(true);assert.equal(r.status,'VERIFIED',r.reason);
 assert.equal(f.env.backupWrites,1);assert.equal(f.env.numericWrites,1);assert.equal(f.env.cells,138);
 assert.equal(f.env.backup.length,196);assert.equal(JSON.parse(f.props.get(journal)).phase,'VERIFIED');
 assert.equal(f.env.snap.filter((r,i)=>JSON.stringify(r)===JSON.stringify(f.original[i])).length,172);
 for(let i=0;i<f.env.snap.length;i++)for(const col of [0,1,2,6,10,11])assert.deepEqual(f.env.snap[i][col],f.original[i][col]);
 assert.notEqual(f.call(true).status,'VERIFIED');assert.equal(f.env.numericWrites,1);
});
for(const [fault,reason] of [['backup-readback','NEW_BACKUP_READBACK_UNVERIFIED'],['backup-id','NEW_BACKUP_READBACK_UNVERIFIED'],['changed-source','SCOPE_OR_BARRIER_CHANGED'],['expire','APPROVAL_OR_OWNER_PAUSE_EXPIRED'],['break-drain','GATE_NOT_DRAINED']]){
 test(fault+' stops before first numeric write',()=>{const f=make({fault});authorize(f);const r=f.call(true);assert.equal(r.reason,reason);assert.equal(f.env.numericWrites,0);});
}
test('backup RPC failure does not leak message or change values',()=>{
 const f=make({fault:'backup-rpc'});authorize(f);const r=f.call(true);assert.equal(r.reason,'RECOVERY_ADAPTER_UNVERIFIED');assert.equal(f.env.numericWrites,0);
 assert.doesNotMatch(JSON.stringify(r),/private backing/);
});
test('lost RPC response verifies exact after state without retries',()=>{
 const f=make({fault:'write-response-lost'});authorize(f);assert.equal(f.call(true).status,'VERIFIED');assert.equal(f.env.numericWrites,1);
});
for(const fault of ['write-rejected','unrelated-edit','owner-timeout-after']){
 test(fault+' retains backup and unresolved receipt without reapplying',()=>{
  const f=make({fault});authorize(f);const r=f.call(true);assert.equal(r.status,'BLOCKED');assert.equal(f.env.numericWrites,1);
  assert.equal(JSON.parse(f.props.get(journal)).phase,'WRITING');assert.equal(f.env.backup.length,196);
 });
}
console.log('Targeted Snapshot GAS connection: '+n+' isolated scenarios passed, existing drain gate plus native Sheets adapter, no live calls.');
