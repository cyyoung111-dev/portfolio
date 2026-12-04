// No secrets or services: exact GAS source with in-memory sheet and ScriptProperties.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';
import {prepareTradeSnapshotSourceProofPreview} from './prepare-trade-snapshot-source-proof-preview.mjs';
import {prepareTradeSnapshotRelease} from './prepare-gas9320-trade-snapshot-release.mjs';

const original=prepareCloseQueueRelease().candidate;
const release=process.argv.includes('--release-9320');
const proposal=release ? {source:prepareTradeSnapshotRelease({baseline:original}).candidate,deploymentAuthorized:false}
  : prepareTradeSnapshotSourceProofPreview({baseline:original});
assert.equal(proposal.deploymentAuthorized,false);
const t0={id:'tr_change001',date:'2026-08-28',tradeType:'buy',acct:'fixture',
  name:'SYNTHETIC',code:'000001',qty:1,price:1000,assetType:'주식',memo:''};
const t1={...t0,date:'2026-09-01'};
const toRow=t=>[t.date,t.tradeType,t.acct,t.name,t.code,t.qty,t.price,t.assetType,t.memo,'','','','',t.id];

function scenario(source,{older='',mode='error',known=true,bulk=false}={}){
  const row0=toRow(t0),row1=toRow(t1);
  const base=bulk?Array.from({length:337},(_,i)=>({...t0,id:'tr_base'+String(i).padStart(4,'0'),date:'2026-01-02'})):[];
  const newTrades=bulk?Array.from({length:12},(_,i)=>({...t0,id:'tr_append'+String(i).padStart(4,'0'),date:i<8?'2026-09-29':'2026-12-03'})):[];
  let rows=[...base.map(toRow),row0.slice()],rebuildInvoked=0,writes=0;
  const map=new Map(older?[['queue',JSON.stringify({from:older})]]:[]);
  let afterWrite=false;
  const props={getProperty:k=>map.get(k)??null,setProperty:(k,v)=>{
    if(mode==='fingerprint-write-failure'&&k==='sha'&&afterWrite)
      throw Error('fixture ScriptProperties save failed');
    map.set(k,String(v));
  },
    deleteProperty:k=>map.delete(k)};
  const snapshot={getLastRow:()=>3,getRange:()=>({getValues:()=>[['2025-12-31'],['2026-12-03']]})};
  const wb={getId:()=> 'fixture',getSpreadsheetTimeZone:()=> 'Asia/Seoul',
    getSheetByName:name=>name==='snap'?snapshot:sheet};
  const sheet={getLastRow:()=>rows.length+1,getLastColumn:()=>14,getParent:()=>wb,
    clearContents(){if(mode==='interrupted-write')throw Error('fixture interrupted write');rows=[];writes++;},
    getRange(r,c,n,m){
      const range={setBackground:()=>range,setFontColor:()=>range,setFontWeight:()=>range,
        setValues(data){
          if(r===2){rows=data.map(v=>v.slice());afterWrite=true;}
          return range;
        },
        getValues(){
          const result=rows.slice(r-2,r-2+n).map(v=>v.slice(c-1,c-1+m));
          if(mode==='bad-readback'&&afterWrite&&m===14)result[0][13]='different-id';
          return result;
        }};
      return range;
    }};
  const ctx=vm.createContext({JSON,Date,Number,String,Math,Array,isFinite,
    _issue507GateInside_:true,TRADE_V2_ID_RE:/^(tr|srv)_[A-Za-z0-9_-]{6,128}$/,
    TRADE_LEDGER_FINGERPRINT_KEY:'sha',TRADE_SNAPSHOT_REBUILD_PENDING_KEY:'queue',
    TRADE_LEDGER_WRITE_JOURNAL_KEY:'dirty', CONFIG:{SHEET_TRADES:'trades',SHEET_SNAPSHOT:'snap',TIMEZONE:'Asia/Seoul'},
    PropertiesService:{getScriptProperties:()=>props}, LockService:{getScriptLock:()=>({})},
    SpreadsheetApp:{flush:()=>{}},Utilities:{Charset:{UTF_8:'UTF_8'},DigestAlgorithm:{SHA_256:'SHA_256'},
      computeDigest:(_alg,x)=>[...createHash('sha256').update(x).digest()]},
    getss:()=>wb,getCodeItems:()=>[],_portfolioLedgerMasterConflict_:()=>'',_setCodeColumnText:()=>{},
    _normalizeDate:v=>String(v??''),_portfolioSyncDigest_:x=>createHash('sha256').update(x).digest('hex'),
    _backupSheetBeforeWrite:()=>({name:'test backup'}),_markSnapshotBackupStatus:()=>{},_cleanupCurrentSystemBackup:()=>null,
    _latestConfirmedSnapshotDate:()=> '2026-12-03',_touchSnapshotIntegritySourceRevision:()=>{},
    _markTradeLedgerWriteUnverified_:()=>props.setProperty('dirty','1'),
    _clearTradeLedgerWriteJournal_:()=>props.deleteProperty('dirty'),
    _tradeV2CheckpointVerified_:()=>{}, // independent receipt checkpoint: do not mark successful on failed rebuild
    jsonOk:x=>({status:'ok',...x}),jsonError:(msg,x)=>({status:'error',message:msg,...x}),
    rebuildDailySnapshots(){
      rebuildInvoked++;
      if(mode==='external-edit')rows[0][8]='external edit after readback';
      if(mode==='throw')throw Error('fixture snapshot halt');
      return {errors:mode==='success'?[]:[{date:'2026-08-31',message:'fixture failure'}]};
    }});
  const funcs=['_cleanCode','_normalizeCodeRows','_portfolioTradeFxMetadata_','_tradeV2CanonicalRow_',
    '_tradeV2RowsFromTrades_','_tradeV2Utf8Digest_','_tradeV2RowHash_','_tradeV2Revision_','_tradeV2ValidateMutation_',
    'handleSyncTrades','_earliestChangedTradeDate','_verifyTradeWrittenRange',
    '_tradeLedgerWriteUnverified_','_readPendingTradeSnapshotRebuild','_setPendingTradeSnapshotRebuild',
    '_clearPendingTradeSnapshotRebuild','_tradeSnapshotRebuildFromSheetEdit','_tradeLedgerContentFingerprint_',
    '_recordTradeLedgerFingerprint_','_detectExternalTradeLedgerChanges_'];
  if(source.includes('function _tradeLedgerRowsFingerprint_('))funcs.push('_tradeLedgerRowsFingerprint_');
  vm.runInContext(funcs.map(name=>{
    const i=source.indexOf('function '+name+'('),j=source.indexOf('\n}',i);
    assert(i>=0&&j>i,name);
    return source.slice(i,j+2);
  }).join('\n'),ctx);
  const prior=ctx._tradeLedgerContentFingerprint_(wb);
  if(known)props.setProperty('sha',prior);
  const target=[...base,{...t1},...newTrades];
  const args=[JSON.stringify(target),'',false,true,target,{
    tradeLedgerProtocolVersion:2,expectedLedgerRevision:ctx._tradeV2Revision_(rows),
    intents:[{type:'update',id:t1.id,beforeHash:ctx._tradeV2RowHash_(row0)},...newTrades.map(x=>({type:'create',id:x.id}))]
  }];
  const saved=ctx.handleSyncTrades(...args);
  const readBack=rows.length?rows[base.length].slice():null;
  const partial={saved,readBack,queueBefore:ctx._readPendingTradeSnapshotRebuild()?.from||null,
    shaChanged:props.getProperty('sha')!==prior,dirty:ctx._tradeLedgerWriteUnverified_(),rebuildInvoked,writes};
  if(!partial.dirty&&saved.saveState==='partial'&&mode!=='fingerprint-write-failure'){
    partial.nextSourceState=ctx._detectExternalTradeLedgerChanges_(wb).state;
    partial.queueAfter=ctx._readPendingTradeSnapshotRebuild()?.from||null;
  }
  if(['error','throw','success'].includes(mode)){
    assert.deepEqual(JSON.parse(JSON.stringify(rows)),target.map(toRow),'same verified 14-column ledger');
    assert.deepEqual(JSON.parse(JSON.stringify(readBack)),row1);
  }
  return partial;
}
const before=scenario(original);
assert.equal(before.saved.saveState,'partial');
assert.equal(before.queueBefore,'2026-08-28');
assert.equal(before.nextSourceState,'CHANGED');
assert.equal(before.queueAfter,'2025-12-31');
for(const mode of ['error','throw']){
 const after=scenario(proposal.source,{mode});
 assert.equal(after.saved.saveState,'partial');
 assert.equal(after.nextSourceState,'UNCHANGED');
 assert.equal(after.queueAfter,'2026-08-28');
}
const older=scenario(proposal.source,{older:'2026-01-01'});
assert.equal(older.queueAfter,'2026-01-01');
const probe=scenario(proposal.source,{known:false});
assert.equal(probe.nextSourceState,'BASELINED');
assert.equal(probe.queueAfter,'2025-12-31');
const external=scenario(proposal.source,{mode:'external-edit'});
assert.equal(external.nextSourceState,'CHANGED');
assert.equal(external.queueAfter,'2025-12-31');
for(const mode of ['bad-readback','interrupted-write']){
 const unfinished=scenario(proposal.source,{mode});
 assert.equal(unfinished.dirty,true);
 assert.equal(unfinished.shaChanged,false);
 assert.equal(unfinished.rebuildInvoked,0);
}
const bulk=scenario(proposal.source,{bulk:true});
assert.equal(bulk.saved.synced,350);
assert.equal(bulk.queueAfter,'2026-08-28');
const transient=scenario(proposal.source,{mode:'fingerprint-write-failure'});
assert.equal(transient.saved.saveState,'partial');
assert.equal(transient.queueBefore,'2026-08-28');
assert.equal(transient.dirty,false,'ledger readback was completed before this fault');
assert.equal(transient.rebuildInvoked,0);
const done=scenario(proposal.source,{mode:'success'});
assert.equal(done.saved.saveState,'success');
assert.equal(done.queueBefore,null);
console.log((release?'9.320':'9.319')+' V2 저장·실제 변경 감지 격리 회귀: 11개 시나리오 통과');
