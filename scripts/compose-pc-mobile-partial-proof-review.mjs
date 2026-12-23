import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';
import {preparePcMobileCombinedReview} from './prepare-pc-mobile-combined-review.mjs';

function replaceOne(s,a,b){
  assert.equal(s.split(a).length,2,'partial proof source anchor drift');
  return s.replace(a,()=>b);
}
const GAS=String.raw`
function _pcReadLedgerDigestOnly_(params, duplicateField) {
  function fail(code){return _storedPriceJson_('error',{errorCode:code});}
  if(duplicateField||Object.keys(params).some(function(k){
    return ['action','accessToken','projection','expectedDigest'].indexOf(k)===-1;
  })||['withIds','noIds'].indexOf(params.projection)===-1||
    !/^[a-f0-9]{64}$/.test(params.expectedDigest||''))return fail('INVALID_REQUEST');
  var previous=_issue507GateInside_; _issue507GateInside_=true;
  try {
    if(!_nhProxyAuthenticated_(params))return fail('AUTH_REQUIRED');
    var props=PropertiesService.getScriptProperties(),first=_storedPriceEpoch_(props);
    if(!first||_tradeLedgerWriteUnverified_())return fail('READ_BUSY');
    var sheet=getss().getSheetByName(CONFIG.SHEET_TRADES);
    if(!sheet||sheet.getLastColumn()!==14||sheet.getLastRow()<2||sheet.getLastRow()>2001)
      return fail('LEDGER_UNVERIFIED');
    var last=sheet.getLastRow(), data=sheet.getRange(1,1,last,14).getValues();
    var header=['날짜','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형','메모','비율','단주정산','외화단가','매입환율','거래ID'];
    if(!Array.isArray(data)||data.length!==last||JSON.stringify(data[0])!==JSON.stringify(header))
      return fail('LEDGER_UNVERIFIED');
    var seen=Object.create(null);
    var rows=data.slice(1).map(function(r){
      if(!Array.isArray(r)||r.length!==14||!TRADE_V2_ID_RE.test(r[13])||seen[r[13]]||
        typeof r[1]!=='string'||!r[1]||!String(r[3]||'').trim()||
        !Number.isFinite(_storedPriceNumeric_(r[5]))||!Number.isFinite(_storedPriceNumeric_(r[6])))
        throw Error('LEDGER_UNVERIFIED');
      seen[r[13]]=true;
      if(r[11]!==''||r[12]!=='')_portfolioTradeFxMetadata_({price:r[6],priceRaw:r[11],fxRateAtBuy:r[12]});
      var c=_tradeV2CanonicalRow_(r);
      if(!_storedPriceDay_(c[1]))throw Error('LEDGER_UNVERIFIED');
      return c;
    });
    var proof=_tradeV2Utf8Digest_(JSON.stringify(rows));
    // Keep the original browser stable ascending-date comparison, retaining
    // same-date ordering and all original fields. Only legacy omits IDs.
    var ordered=rows.slice().sort(function(a,b){return a[1].localeCompare(b[1]);});
    var matched=_tradeV2Utf8Digest_(JSON.stringify(params.projection==='withIds'
      ?ordered:ordered.map(function(row){return row.slice(1); })))===params.expectedDigest;
    var after=_storedPriceEpoch_(props);
    if(!after||JSON.stringify(first)!==JSON.stringify(after)||_tradeLedgerWriteUnverified_()
      ||sheet.getLastRow()!==last)return fail('READ_BUSY');
    if(!_nhProxyAuthenticated_(params))return fail('AUTH_REQUIRED');
    if(!matched)return fail('LEDGER_MISMATCH');
    return _storedPriceJson_('ok',{ledgerProof:true,ledgerRevision:proof,projection:params.projection});
  } catch (_) {return fail('LEDGER_UNVERIFIED');}
  finally {_issue507GateInside_=previous;}
}
`;

const PREVIEW=String.raw`
let _partialStoredPricePreviewBusy = false;
async function previewPartialPortfolioStoredPricesReadOnly() {
  if(_partialStoredPricePreviewBusy)return;
  const status=document.getElementById('portfolioPartialStoredPriceStatus');
  if(!status)return;
  const target=String(GSHEET_API_URL||'').trim(),generation=getGsheetConnectionGeneration();
  const epoch=_gsSettingsLoadEpoch, token=getGsheetAccessToken(),date=getDateStr(0);
  const current=()=>!!target&&!!token&&isGsheetConnectionCurrent(target,generation)
    &&epoch===_gsSettingsLoadEpoch&&!document.hidden&&date===getDateStr(0)
    &&document.getElementById('portfolioPartialStoredPriceStatus')===status;
  const say=text=>{if(document.getElementById('portfolioPartialStoredPriceStatus')===status)status.textContent=text;};
  const fail=()=>say('⚠️ 거래원장 일치와 저장값을 함께 확인하지 못했습니다. 미저장 기록은 유지했습니다.');
  _partialStoredPricePreviewBusy=true;
  try{
    if(!current())return fail();
    say('⏳ 보존된 거래원장 일치 및 서버 저장값 확인 중');
    const pending=()=>Object.values(_readPortfolioRecoveryReceipts()?.[target]||{})
      .filter(r=>r?.attempted===true&&r.completed!==true);
    const [record,...others]=pending(), dirty=_getPortfolioRemoteDirty();
    if(others.length||!record||!['syncTrades','syncTradesV2'].includes(record.action)
      ||!/^[A-Za-z0-9_-]{16,100}$/.test(record.id||'')||typeof record.params?.data!=='string'
      ||record.params.data.length>250000||!dirty||dirty.target!==target||!dirty.epoch
      ||!Array.isArray(dirty.trades)||!Array.isArray(dirty.holdings))return fail();
    const dirtySig=JSON.stringify(dirty), recordSig=JSON.stringify(record);
    const stable=()=>current()&&JSON.stringify(_getPortfolioRemoteDirty())===dirtySig&&
      JSON.stringify(pending())===JSON.stringify([JSON.parse(recordSig)]);
    const kind=record.action, usesIds=kind==='syncTradesV2';
    if(usesIds&&record.params.tradeLedgerProtocolVersion!=='2')return fail();
    const canonical=rows=>{
      if(!Array.isArray(rows)||!rows.length||rows.length>2000)throw Error('INVALID_LEDGER');
      const seen=new Set();
      return [...rows].sort((a,b)=>String(a?.date||'').localeCompare(String(b?.date||''))).map(t=>{
        if(typeof t?.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)
          ||new Date(t.date+'T00:00:00Z').toISOString().slice(0,10)!==t.date
          ||typeof t.tradeType!=='string'||!t.tradeType||!String(t.name||'').trim()
          ||t.qty==null||t.qty===''||t.price==null||t.price==='')throw Error('INVALID_ROW');
        const row=_tradeV2BrowserCanonical(t);
        if(usesIds&&(!/^(tr|srv)_[A-Za-z0-9_-]{6,128}$/.test(row[0])||seen.has(row[0])))throw Error('INVALID_ID');
        if(usesIds)seen.add(row[0]);
        return usesIds?row:row.slice(1);
      });
    };
    const local=canonical(dirty.trades);
    if(JSON.stringify(local)!==JSON.stringify(canonical(JSON.parse(record.params.data))))return fail();
    const expectedDigest=await _tradeV2BrowserSha256(local);
    if(!stable())return fail();
    const opts={targetUrl:target,generation,timeoutMs:16000,retry:0,preserveError:true,waitForBody:true};
    const marker=await requestJsonWithPolicy(
      buildGsheetActionUrl('getWriterGateStatus',{storedPriceRead:'1'},target),
      {...opts,action:'partialPriceProofCapability',timeoutMs:7000,fetchOptions:{cache:'no-store'}});
    if(!stable()||marker?.status!=='ok'||marker.priceReadProtocol!=='portfolio-stored-price-read-v1'
      ||marker.receiptReasonAvailable!==true||marker.ledgerProofAvailable!==true)return fail();
    const proof=async()=>{
      if(!stable())return null;
      const p=await requestGsheetFormJson('readPortfolioLedgerDigest',
        {expectedDigest,projection:usesIds?'withIds':'noIds'},{...opts,accessTokenOverride:token});
      return stable()&&p?.status==='ok'&&p.priceReadProtocol==='portfolio-stored-price-read-v1'
        &&p.ledgerProof===true&&p.projection===(usesIds?'withIds':'noIds')
        &&/^[a-f0-9]{64}$/.test(p.ledgerRevision||'')?p.ledgerRevision:null;
    };
    const partial=async()=>{
      if(!stable())return false;
      const fields=['data','rebuildFrom','explicitEmpty','tradeLedgerProtocolVersion','intents','expectedLedgerRevision'];
      const p=await requestGsheetFormJson('getPortfolioSyncReceipt',{
        ...Object.fromEntries(fields.filter(k=>Object.hasOwn(record.params,k)).map(k=>[k,record.params[k]])),
        kind,operationId:record.id,includePartialReason:'1'
      },{...opts,accessTokenOverride:token});
      return stable()&&p?.status==='ok'&&p.kind===kind&&p.operationId===record.id&&p.receiptState==='PARTIAL';
    };
    const first=await proof();
    if(!first||!await partial())return fail();
    const saved=await _readServerStoredPriceLookup(date,stable,target,generation);
    if(!stable()||!Array.isArray(saved?.rows)||!await partial()||await proof()!==first||!stable())return fail();
    const types=new Map();
    for(const row of local){
      const code=row[usesIds?5:4],type=String(row[usesIds?8:7]||'').trim().toUpperCase();
      if(!types.has(code))types.set(code,new Set());
      types.get(code).add(type);
    }
    const allowed=new Set(dirty.holdings.map(row=>_tradeV2NormalizeCode(row?.code)).filter(code=>types.has(code)));
    const byKind={unit:[],fund:[]};
    const fmt=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:8});
    for(const row of saved.rows){
      if(!allowed.has(row.code))continue;
      const hints=[...types.get(row.code)];
      const fundType=x=>/^(?:펀드|TDF|FUND|MUTUAL[ _-]?FUND)$/.test(x);
      const expected=/^F0000[123]$/.test(row.code)?'fund'
        :hints.some(fundType)||/^F\d{5}$/.test(row.code)?'unknown':'unit';
      if(row.kind!==expected)continue;
      byKind[row.kind].push(row.code+' · '+fmt.format(row.price)+' · 기준일 '+row.day);
    }
    const count=byKind.unit.length+byKind.fund.length;
    if(!count)return say('⚠️ 일치한 종목의 표시 가능한 서버 저장값이 없습니다. 미저장 기록은 유지했습니다.');
    say('✅ 서버 저장값 '+count+'건 · 거래원장 대조 확인 · 실시간 가격이나 저장 완료가 아닙니다.');
    for(const [k,title] of [['unit','일반 종목 · 저장 단가'],['fund','펀드 · 저장 총 평가액(NAV 아님)']]){
      if(!byKind[k].length)continue;
      const label=document.createElement('strong');label.textContent=title;status.appendChild(label);
      const entries=document.createElement('ul');
      for(const value of byKind[k]){const li=document.createElement('li');li.textContent=value;entries.appendChild(li);}
      status.appendChild(entries);
    }
  }catch(_){fail();}
  finally{_partialStoredPricePreviewBusy=false;}
}
`;

export function composePcMobilePartialProofReview(review=preparePcMobileCombinedReview()) {
  assert.equal(gitBlob(review.candidate),'1ce903adbaed50d86637b37a30c92fdf1b9369e8','combined holdings GAS drift');
  // Combined receipt fixture retains its original diagnostics plus the separately reviewed display-status branch.
  assert.equal(gitBlob(review.webReceipt),'bddea91be42f1ba1351423a350eb82d53f17c1a9','combined holdings web drift');
  let gas=replaceOne(review.candidate,'holdingsReceiptAvailable:true','holdingsReceiptAvailable:true,ledgerProofAvailable:true');
  const readGet="  if (e&&e.parameter&&e.parameter.action==='readStoredPriceLookup')";
  gas=replaceOne(gas,readGet,"  if (e&&e.parameter&&e.parameter.action==='readPortfolioLedgerDigest') return _storedPriceJson_('error',{errorCode:'POST_ONLY'});\n"+readGet);
  const dispatch="  if (params.action==='readStoredPriceLookup')";
  gas=replaceOne(gas,dispatch,"  if (params.action==='readPortfolioLedgerDigest') return _pcReadLedgerDigestOnly_(params,duplicateField);\n"+dispatch);
  const helper='function _dispatchPortfolioPost_(params) {';
  gas=replaceOne(gas,helper,GAS+helper);
  let web=review.webReceipt;
  const a=web.indexOf('async function previewPartialPortfolioStoredPricesReadOnly() {');
  const b=web.indexOf('async function diagnosePortfolioReceiptsReadOnly() {');
  assert(a>=0&&b>a);
  assert.match(web.slice(a,b),/저장값 미표시/);
  web=web.slice(0,a)+PREVIEW+'\n'+web.slice(b);
  web=replaceOne(web,'<button type="button" disabled class="btn-purple-sm">서버 저장값 보기 · 검증 대기</button>',
    '<button type="button" data-status-action="portfolio-partial-stored-prices" class="btn-purple-sm">서버 저장값 보기 · 읽기 전용</button>');
  web=replaceOne(web,'id="portfolioPartialStoredPriceStatus" role="status" class="gsheet-copy">⚠️ 거래원장 일치 검증을 확인하기 전까지 이 조회는 사용할 수 없습니다.',
    'id="portfolioPartialStoredPriceStatus" role="status" class="gsheet-copy">원장 일치 확인 후 저장 가격만 표시합니다.');
  new vm.Script(gas); new vm.Script(web);
  return {candidate:gas,webReceipt:web,webPrice:review.webPrice,rollback:review.rollback,
    manifest:{baseline:review.manifest.baseline,candidate:gitBlob(gas),webReceipt:gitBlob(web),
      webPrice:gitBlob(review.webPrice),reviewOnly:true,deployAuthorized:false,savedDataRepaired:false}};
}
