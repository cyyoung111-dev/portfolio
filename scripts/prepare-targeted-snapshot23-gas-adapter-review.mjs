import assert from 'node:assert/strict';
import vm from 'node:vm';
import {CANDIDATE_BLOB,gitBlob,prepareCloseQueueRelease} from './prepare-gas9319-close-queue-release.mjs';

const fragment=String.raw`
// Targeted Snapshot owner-maintenance candidate. Deliberately not mounted
// to doGet/doPost, menus, or triggers. No self-issued approval or auto-drain.
function _target23OwnerAdapterCandidate_(manifest, apply) {
  var counts={'2026-10-12':2,'2026-10-13':4,'2026-10-27':5,'2026-11-05':6,'2026-12-01':6};
  var cols=[3,4,5,7,8,9], openTime=Date.now(), props, lock, owned=false;
  var approvalKey='issue507_target23_approval_v1', ownerKey='issue507_target23_owner_pause_v1';
  var journalKey='issue507_target23_write_journal_v1';
  var state='START';
  function die(reason){throw Error(reason);}
  function plain(value){return JSON.stringify(value);}
  function eq(x,y){return plain(x)===plain(y);}
  function h(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,plain(value))
    .map(function(n){return ('0'+((n+256)%256).toString(16)).slice(-2);}).join('');}
  function date(value){
    if(typeof value==='number'&&Number.isFinite(value))return new Date(Date.UTC(1899,11,30)+Math.floor(value)*86400000).toISOString().slice(0,10);
    return String(value||'').trim();
  }
  function code(value){var s=String(value==null?'':value).trim().toUpperCase();return /^\d+$/.test(s)?s.padStart(6,'0'):s;}
  function rowKey(d,c){return d+'|'+c;}
  function finite(n){return typeof n==='number'&&Number.isFinite(n);}
  function numberCell(n){if(!finite(n))die('CELL_NOT_NUMERIC');return {userEnteredValue:{numberValue:n}};}
  function textCell(s){return {userEnteredValue:{stringValue:String(s)}};}
  function block(sheetId,row,col,values){
    return {updateCells:{start:{sheetId:sheetId,rowIndex:row-1,columnIndex:col},rows:[{values:values}],fields:'userEnteredValue'}};
  }
  function safelyParse(raw){try{return JSON.parse(raw||'null');}catch(ignored){return null;}}
  function gate(){
    var g=_issue507AssertDrain_(); // independently proves exclusion of GAS/legacy writers
    if(!lock.hasLock()||!g||g.activeCount!==0||g.proof!=='ADMISSION_BARRIER_AND_COMPLETION_RECEIPTS'
       ||props.getProperty(TRADE_LEDGER_WRITE_JOURNAL_KEY))die('WRITER_DRAIN_OR_LEDGER_UNVERIFIED');
    if(Date.now()-openTime>=110000)die('TIME_BUDGET_NO_NEW_WRITE');
    return g;
  }
  function attached(){
    return props.getProperty('SS_ID')===manifest.workbookId && typeof Sheets!=='undefined'&&
      Sheets.Spreadsheets&&Sheets.Spreadsheets.Values&&typeof Sheets.Spreadsheets.get==='function'&&
      typeof Sheets.Spreadsheets.batchUpdate==='function';
  }
  function snapshotIdOnly(){
    var v=Sheets.Spreadsheets.get(manifest.workbookId,{fields:'sheets(properties(sheetId,title)' + ')'});
    var a=(v.sheets||[]).filter(function(s){return s.properties&&s.properties.title==='스냅샷';});
    if(a.length!==1||a[0].properties.sheetId!==manifest.sheetId)die('WORKBOOK_OR_TAB_MISMATCH');
  }
  function values(ranges){
    var out=Sheets.Spreadsheets.Values.batchGet(manifest.workbookId,{ranges:ranges,valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'});
    if(!out||!Array.isArray(out.valueRanges)||out.valueRanges.length!==ranges.length)die('READBACK_SCOPE_MISSING');
    return out.valueRanges.map(function(x){return x.values||[];});
  }
  function capture() {
    snapshotIdOnly();
    var ids=values(["'스냅샷'!A2:B"])[0], wanted=[], actual={}, daily={};
    ids.forEach(function(a,i){
      var d=date(a[0]);if(!Object.prototype.hasOwnProperty.call(counts,d))return;
      var c=code(a[1]), k=rowKey(d,c);
      if(!/^[A-Z0-9]{6}$/.test(c)||actual[k])die('DUPLICATE_OR_UNKNOWN_SNAPSHOT_CODE');
      actual[k]=i+2;wanted.push(i+2);daily[d]=(daily[d]||0)+1;
    });
    if(Object.keys(counts).some(function(d){return daily[d]!==39;})||wanted.length!==195||wanted.length!==manifest.scopeRows.length||!eq(wanted,manifest.scopeRows))die('SNAPSHOT_SCOPE_CHANGED');
    var grouped=[];
    wanted.forEach(function(r){var z=grouped[grouped.length-1];if(z&&z[1]+1===r)z[1]=r;else grouped.push([r,r]);});
    if(grouped.length>36)die('SNAPSHOT_RANGE_FRAGMENTED');
    var mask='sheets(properties(sheetId,title),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue)))' + ')';
    var grid=Sheets.Spreadsheets.get(manifest.workbookId,{ranges:grouped.map(function(g){return "'스냅샷'!A"+g[0]+':L'+g[1];}),includeGridData:true,fields:mask});
    if(!grid||!Array.isArray(grid.sheets)||grid.sheets.length!==1||grid.sheets[0].properties.sheetId!==manifest.sheetId)die('SNAPSHOT_GRID_MISSING');
    var out=[];
    (grid.sheets[0].data||[]).forEach(function(block){
      if((block.startColumn||0)!==0)die('SNAPSHOT_COLUMN_ORIGIN');
      (block.rowData||[]).forEach(function(rd,i){
        var n=(block.startRow||0)+i+1;
        var cells=Array.from({length:12},function(_,j){var z=(rd.values||[])[j]||{};
          return [z.userEnteredValue||null,z.effectiveValue||null];});
        out.push({row:n,cells:cells});
      });
    });
    out.sort(function(a,b){return a.row-b.row;});
    if(!eq(out.map(function(r){return r.row;}),wanted))die('SNAPSHOT_GRID_SCOPE');
    // One bounded request: full ledger plus exact origin rows for 23 prices.
    // Confirmed catalog identities and price rows are part of the source digest.
    var data=values(["'거래이력'!A:N","'종목코드'!A:F"].concat(manifest.targets.map(function(r){return "'가격이력'!A"+r.priceRow+':F'+r.priceRow;})));
    if(data[0].length<2||data[1].length<2)die('SOURCE_EMPTY');
    var priceIndex=values(["'가격이력'!A2:B"])[0], verifiedPriceRows={};
    var needed={};manifest.targets.forEach(function(t){needed[rowKey(t.date,t.code)]=t.priceRow;});
    priceIndex.forEach(function(row,i){
      var k=rowKey(date(row[0]),code(row[1]));
      if(!Object.prototype.hasOwnProperty.call(needed,k))return;
      if(verifiedPriceRows[k]||needed[k]!==i+2)die('EXACT_PRICE_OR_CATALOG_UNVERIFIED');
      verifiedPriceRows[k]=i+2;
    });
    if(Object.keys(verifiedPriceRows).length!==23)die('EXACT_PRICE_OR_CATALOG_UNVERIFIED');
    var catalog={};
    data[1].slice(1).forEach(function(r){
      var k=code(r[0]);if(!k)return;
      if(catalog[k]&&manifest.targets.some(function(t){return t.code===k;}))die('EXACT_PRICE_OR_CATALOG_UNVERIFIED');
      catalog[k]=r;
    });
    var atRow={};out.forEach(function(r){atRow[r.row]=r;});
    var ops=[], after=JSON.parse(plain(out)), afterRow={};
    after.forEach(function(r){afterRow[r.row]=r;});
    manifest.targets.forEach(function(t,i){
      var r=atRow[t.row], k=rowKey(t.date,t.code), saved=r&&r.cells, seen=data[i+2];
      if(!r||actual[k]!==r.row||!saved[0][1]||date(saved[0][1].numberValue==null?saved[0][1].stringValue:saved[0][1].numberValue)!==t.date
        ||!saved[1][1]||code(saved[1][1].stringValue==null?saved[1][1].numberValue:saved[1][1].stringValue)!==t.code)die('TARGET_IDENTITY_MOVED');
      var meta=catalog[t.code], p=seen.length===1&&seen[0];
      var price=saved[6][1]&&saved[6][1].numberValue, source=saved[10][1]&&saved[10][1].stringValue;
      if(!meta||!['','KRW'].includes(String(meta[4]||'').trim().toUpperCase())
         ||!['KR','KRX','KOSPI','KOSDAQ','ETF'].includes(String(meta[5]||'').trim().toUpperCase())
         ||!p||date(p[0])!==t.date||code(p[1])!==t.code||p[5]!==t.source
         ||!(p[3]>0)||Math.round(p[3])!==t.price
         ||price!==t.price||source!==t.source)die('EXACT_PRICE_OR_CATALOG_UNVERIFIED');
      cols.forEach(function(col,j){
        if(!eq(saved[col][0],{numberValue:t.before[j]})||!eq(saved[col][1],{numberValue:t.before[j]}))die('TARGET_PREIMAGE_CHANGED_OR_FORMULA');
        var a={numberValue:t.after[j]};afterRow[t.row].cells[col]=[a,a];
      });
      ops.push(block(manifest.sheetId,t.row,3,t.after.slice(0,3).map(numberCell)));
      ops.push(block(manifest.sheetId,t.row,7,t.after.slice(3,6).map(numberCell)));
    });
    return {rows:out,scopeDigest:h(out),expectedDigest:h(after),sourceDigest:h(data),operations:ops};
  }
  function evidenceAlive(intent, name, now, min){
    var r=safelyParse(props.getProperty(name));
    if(!r||r.intent!==intent||!Number.isFinite(r.until)||r.until-now<min||
       r.until-now>300000||r.book!==manifest.workbookId)return false;
    if(name===ownerKey&&(r.kind!=='SOLE_OWNER_EDITING_PAUSED'||r.confirmed!==true))return false;
    return true;
  }
  function sameSource(a,b){return a.scopeDigest===b.scopeDigest&&a.sourceDigest===b.sourceDigest&&a.expectedDigest===b.expectedDigest;}
  function validate(){
    if(!manifest||!['object'].includes(typeof manifest)||!/^[-_0-9A-Za-z]{20,100}$/.test(manifest.workbookId)
       ||!Number.isSafeInteger(manifest.sheetId)||manifest.sheetId<1||!/^snap23-[0-9a-f]{16}$/.test(manifest.operationId)
       ||!Number.isSafeInteger(manifest.backupId)||manifest.backupId<1||manifest.backupId===manifest.sheetId
       ||!Array.isArray(manifest.scopeRows)||manifest.scopeRows.length!==195||manifest.scopeRows.some(function(r,i){return !Number.isSafeInteger(r)||r<2||r>50000||(i&&r<=manifest.scopeRows[i-1]);})
       ||!Array.isArray(manifest.targets)||manifest.targets.length!==23)die('EXACT_SCOPE_REQUIRED');
    var d={}, keys={}, rows={}, priceRows={};
    manifest.targets.forEach(function(t){
      if(!Object.prototype.hasOwnProperty.call(counts,t.date)||!/^[0-9A-Z]{6}$/.test(t.code)||
         keys[rowKey(t.date,t.code)]||rows[t.row]||!manifest.scopeRows.includes(t.row)
         ||!Number.isSafeInteger(t.priceRow)||t.priceRow<2||t.priceRow>50000||priceRows[t.priceRow]
         ||!Array.isArray(t.before)||!Array.isArray(t.after)||t.before.length!==6||t.after.length!==6
         ||!finite(t.price)||t.price<=0||!/^(KRX|KRX_OTP|KRX_CONFIRMED_CLOSE|NH_REGULAR_CLOSE)$/.test(t.source))die('TARGET_SCHEMA');
      keys[rowKey(t.date,t.code)]=true;rows[t.row]=true;priceRows[t.priceRow]=true;d[t.date]=(d[t.date]||0)+1;
      [t.before,t.after].forEach(function(v){
        if(v.some(function(x){return !finite(x);})||v[0]<=0||v[2]<=0||
           Number((v[2]/v[0]).toFixed(2))!==v[1]||Math.round(v[0]*t.price)!==v[3]||
           v[3]-v[2]!==v[4]||Number((v[4]/v[2]*100).toFixed(2))!==v[5])die('NUMERIC_INVARIANT');
      });
      if(t.before.some(function(v,i){return Object.is(v,t.after[i]);}))die('EXACT_SIX_CELL_SCOPE');
    });
    if(Object.keys(counts).some(function(k){return d[k]!==counts[k];}))die('DATE_COUNTS');
  }
  function addAndVerifyBackup(fresh,intent) {
    var title='__Snapshot23_'+manifest.operationId;
    var lines=[[intent,fresh.scopeDigest,fresh.sourceDigest]].concat(fresh.rows.map(function(r){return [String(r.row),plain(r.cells)];}));
    var headers={sheetId:manifest.backupId,title:title,hidden:true,gridProperties:{rowCount:196,columnCount:3}};
    var payload={requests:[{addSheet:{properties:headers}},{updateCells:{start:{sheetId:manifest.backupId,rowIndex:0,columnIndex:0},
      rows:lines.map(function(line){return {values:line.map(textCell)};}),fields:'userEnteredValue'}}]};
    Sheets.Spreadsheets.batchUpdate(payload,manifest.workbookId);
    var metadata=Sheets.Spreadsheets.get(manifest.workbookId,{fields:'sheets(properties(sheetId,title,hidden))'});
    var identified=(metadata.sheets||[]).filter(function(s){return s.properties&&s.properties.title===title;});
    if(identified.length!==1||identified[0].properties.sheetId!==manifest.backupId||identified[0].properties.hidden!==true)
      die('NEW_BACKUP_READBACK_UNVERIFIED');
    var actual=values(["'"+title+"'!A1:C196"])[0];
    if(!eq(actual,lines))die('NEW_BACKUP_READBACK_UNVERIFIED');
    return h(actual);
  }
  function mark(j){
    var s=plain(j);props.setProperty(journalKey,s);
    if(props.getProperty(journalKey)!==s)die('JOURNAL_READBACK_FAILED');
  }
  function readAfter(before) {
    // Reuse the full capture contract by swapping only internal expected
    // preimages. Prices, catalog, coordinates and source records are re-read.
    var patched=JSON.parse(plain(manifest));patched.targets.forEach(function(t){var r=t.before;t.before=t.after;t.after=r;});
    var original=manifest;manifest=patched;
    try {var now=capture();return now.scopeDigest===before.expectedDigest
        &&now.expectedDigest===before.scopeDigest&&now.sourceDigest===before.sourceDigest;}
    finally{manifest=original;}
  }
  try{
    if(apply!==false&&apply!==true)die('EXPLICIT_MODE_REQUIRED');
    validate();
    lock=LockService.getScriptLock();
    if(!lock.tryLock(1000))die('SCRIPT_LOCK_BUSY');owned=true;
    props=PropertiesService.getScriptProperties();
    var drain=gate();if(!attached())die('NATIVE_SHEETS_OR_BINDING_UNVERIFIED');
    var before=capture(), intent=h({gateRelease:drain.releaseId,barrierAt:drain.barrierAt,manifest:manifest,scope:before.scopeDigest,
      source:before.sourceDigest,expected:before.expectedDigest});
    if(!apply) return {status:'DRY_RUN',rows:23,cells:138,writeAuthorized:false,approvalBinding:intent};
    if(props.getProperty(journalKey))die('EXISTING_JOURNAL_REVIEW_REQUIRED');
    if(!evidenceAlive(intent,approvalKey,Date.now(),70000)||!evidenceAlive(intent,ownerKey,Date.now(),70000))die('APPROVAL_OR_OWNER_PAUSE_REQUIRED');
    var backupDigest=addAndVerifyBackup(before,intent);state='BACKUP_VERIFIED';
    var guarded=gate();if(guarded.barrierAt!==drain.barrierAt||guarded.releaseId!==drain.releaseId||!sameSource(before,capture()))die('SCOPE_OR_BARRIER_CHANGED');
    if(!evidenceAlive(intent,approvalKey,Date.now(),55000)||!evidenceAlive(intent,ownerKey,Date.now(),55000))die('APPROVAL_OR_OWNER_PAUSE_EXPIRED');
    var windowEndsAt=safelyParse(props.getProperty(ownerKey)).until;
    var j={operation:manifest.operationId,intent:intent,backupId:manifest.backupId,backupDigest:backupDigest,phase:'WRITING'};
    mark(j);
    props.deleteProperty(approvalKey);props.deleteProperty(ownerKey);
    if(props.getProperty(approvalKey)||props.getProperty(ownerKey))die('ONE_USE_CONSUME_UNVERIFIED');
    // Do not resend if RPC acknowledgement is lost. Keep the backup and
    // durable journal when the end state is not independently proven.
    state='WRITE_ATTEMPTED';
    try{Sheets.Spreadsheets.batchUpdate({requests:before.operations,includeSpreadsheetInResponse:false},manifest.workbookId);}catch(ignored){}
    if(!readAfter(before)||Date.now()>=windowEndsAt||!lock.hasLock())die('FINANCIAL_READBACK_UNVERIFIED_KEEP_BACKUP');
    j.phase='VERIFIED';mark(j);
    return {status:'VERIFIED',rows:23,cells:138,backupRetained:true};
  }catch(error){
    // No raw financial rows, origin keys, or provider error payloads escape.
    var message=String(error&&error.message||'');
    var known=/^(?:SCRIPT_LOCK_BUSY|WRITER_DRAIN_OR_LEDGER_UNVERIFIED|GATE_NOT_DRAINED|GATE_ROLLOUT_REQUIRED|NATIVE_SHEETS_OR_BINDING_UNVERIFIED|APPROVAL_OR_OWNER_PAUSE_REQUIRED|APPROVAL_OR_OWNER_PAUSE_EXPIRED|NEW_BACKUP_READBACK_UNVERIFIED|SCOPE_OR_BARRIER_CHANGED|FINANCIAL_READBACK_UNVERIFIED_KEEP_BACKUP|ONE_USE_CONSUME_UNVERIFIED|JOURNAL_READBACK_FAILED|EXISTING_JOURNAL_REVIEW_REQUIRED|TARGET_PREIMAGE_CHANGED_OR_FORMULA|SNAPSHOT_SCOPE_CHANGED|EXACT_PRICE_OR_CATALOG_UNVERIFIED|EXACT_SCOPE_REQUIRED|TIME_BUDGET_NO_NEW_WRITE|WORKBOOK_OR_TAB_MISMATCH|INVALID_TARGET|TARGET_SCHEMA|NUMERIC_INVARIANT|DATE_COUNTS|EXACT_SIX_CELL_SCOPE)$/;
    return {status:'BLOCKED',phase:state,reason:known.test(message)?message:'RECOVERY_ADAPTER_UNVERIFIED',writeAuthorized:false};
  }finally{if(owned)lock.releaseLock();}
}
`;

export function prepareTargetedSnapshot23GasAdapterReview({baseline=prepareCloseQueueRelease().candidate}={}){
 assert.equal(gitBlob(baseline),CANDIDATE_BLOB,'exact published predecessor required');
 for (const n of ['_issue507AssertDrain_','_issue507GateAtomic_'])
   assert.match(baseline,new RegExp('^function '+n+'\\(','m'));
 assert.doesNotMatch(baseline,/_target23OwnerAdapterCandidate_/);
 const candidate=baseline+'\n'+fragment;
 new vm.Script(candidate,{filename:'gas-targeted-23row-connection-review.gs'});
 return {candidate,fragment,manifest:{sourceOnly:true,deploymentAuthorized:false,financialWrites:0,baseBlob:CANDIDATE_BLOB,
   reviewBlob:gitBlob(candidate),scopeRows:23,scopeCells:138,manualEntryNotMounted:true}};
}
