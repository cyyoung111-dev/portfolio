// 원문 키/토큰 없이, 이 기기의 복구 요청과 전송 여부만 연결별로 보존한다.
const PORTFOLIO_RECOVERY_RECEIPTS_KEY = 'portfolio_recovery_receipts_v1';
function _hasPortfolioReceiptProtocol(targetUrl) {
  return window._portfolioReceiptTargets?.[targetUrl] === true;
}
function _hasTradeFxMetadataProtocol(targetUrl) {
  return window._tradeFxMetadataTargets?.[targetUrl] === true;
}
// The live v9.284 connection must never acquire v2 capabilities by guessing
// from its version label. Only a matching Bootstrap 14-column schema/revision
// pinned to this exact target and generation can unlock v2.
function _tradeV2PinnedBaseline(targetUrl,generation) {
  const proof=window._tradeLedgerV2BaselineTargets?.[targetUrl];
  if(!proof || proof.protocol!==2 || !/^[0-9a-f]{64}$/.test(String(proof.revision||''))
      || !Array.isArray(proof.trades)
      || (Number.isInteger(generation)&&proof.generation!==generation)
      || String(proof.targetUrl)!==String(targetUrl))return null;
  return proof;
}
function _tradeV2NormalizeCode(raw) {
  let code=String(raw||'').trim().toUpperCase();
  if(!code)return '';
  if(/^[0-9]+$/.test(code))return code.padStart(6,'0');
  if(/^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(code)
      &&code.length<=30&&/[A-Z]/.test(code))return code;
  return '';
}
// Identical to GAS _tradeV2CanonicalRow_(_tradeV2RowsFromTrades_()).
// ratio/fractionalCash=0 must round-trip as blank: the GAS writer stores ''.
function _tradeV2BrowserCanonical(t) {
  const id=String(t?.id||'');
  const numeric=(v,emptyAsBlank)=>{
    if(v===undefined||v===null||v==='')return '';
    const n=Number(v);
    if(!Number.isFinite(n))throw Error('TRADE_NUMBER_INVALID');
    return emptyAsBlank&&!n?'':n;
  };
  const raw=numeric(t?.priceRaw,false),rate=numeric(t?.fxRateAtBuy,false);
  if((raw==='')!==(rate===''))throw Error('TRADE_FX_METADATA_INCOMPLETE');
  if(raw!==''&&(!Number.isFinite(raw)||raw<=0||rate<=0
      ||Math.round(raw*rate)!==Number(t?.price)))
    throw Error('TRADE_FX_METADATA_PRICE_MISMATCH');
  return [id,String(t?.date||'').slice(0,10),String(t?.tradeType||''),
    String(t?.acct||''),String(t?.name||''),
    _tradeV2NormalizeCode(t?.code),numeric(t?.qty??0,false),
    numeric(t?.price??0,false),String(t?.assetType||'주식'),String(t?.memo||''),
    numeric(t?.ratio,true),numeric(t?.fractionalCash,true),raw,rate];
}
async function _tradeV2BrowserSha256(value) {
  if(typeof crypto==='undefined'||!crypto.subtle||typeof TextEncoder==='undefined')
    throw Error('TRADE_V2_CRYPTO_UNAVAILABLE');
  const data=new TextEncoder().encode(JSON.stringify(value));
  const digest=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
// Fail closed on an undeclared delete. A missing row is NEVER interpreted
// as a delete merely because the current device has a partial ledger.
async function _prepareTradeV2SyncContract(baseline,localTrades,declaredDeleteIds) {
  if(!baseline||!/^[0-9a-f]{64}$/.test(String(baseline.revision||''))
      ||!Array.isArray(baseline.trades)||!Array.isArray(localTrades))
    throw Error('TRADE_V2_BASELINE_UNVERIFIED');
  const deletes=new Set(declaredDeleteIds||[]);
  if(deletes.size!==(declaredDeleteIds||[]).length)throw Error('TRADE_DELETE_INTENT_DUPLICATE');
  const idOk=id=>/^(tr|srv)_[A-Za-z0-9_-]{6,128}$/.test(String(id||''));
  const indexed=rows=>{
    const m=new Map();
    for(const trade of rows) {
      const id=String(trade?.id||'');
      if(!idOk(id))throw Error('TRADE_ID_MISSING_OR_INVALID');
      if(m.has(id))throw Error('TRADE_ID_DUPLICATE');
      m.set(id,trade);
    }
    return m;
  };
  const old=indexed(baseline.trades),now=indexed(localTrades),intents=[];
  for(const [id,t] of old) {
    const next=now.get(id);
    if(!next) {
      if(!deletes.has(id))throw Error('TRADE_DELETE_INTENT_REQUIRED');
      intents.push({type:'delete',id,beforeHash:await _tradeV2BrowserSha256(_tradeV2BrowserCanonical(t))});
      deletes.delete(id);
      continue;
    }
    if(deletes.has(id))throw Error('TRADE_DELETE_INTENT_INVALID');
    const prev=_tradeV2BrowserCanonical(t),updated=_tradeV2BrowserCanonical(next);
    if(prev[12]!==''&&(updated[12]===''||updated[13]===''))
      throw Error('TRADE_FX_METADATA_LOSS_RISK');
    if(JSON.stringify(prev)!==JSON.stringify(updated))
      intents.push({type:'update',id,beforeHash:await _tradeV2BrowserSha256(prev)});
  }
  if(deletes.size)throw Error('TRADE_DELETE_INTENT_INVALID');
  for(const [id,t] of now) {
    _tradeV2BrowserCanonical(t);
    if(!old.has(id))intents.push({type:'create',id});
  }
  return {
    data:JSON.stringify(localTrades),
    targetRevision:await _tradeV2BrowserSha256(localTrades.slice().sort((a,b)=>
      String(a.date||'').localeCompare(String(b.date||''))).map(_tradeV2BrowserCanonical)),
    tradeLedgerProtocolVersion:'2',
    expectedLedgerRevision:baseline.revision,
    intents:JSON.stringify(intents)
  };
}

// Resolve an earlier v2 write BEFORE deriving a later CAS contract. A lost
// ACK may have advanced the server while this device still holds the old
// preimage. Never use that old preimage for a new edit.
// ACK COMPLETE is NOT equivalent to a readback-confirmed ledger.
// Persist this terminal proof only after the full GET + hash + dirty-journal
// acknowledgement. Older completed-only receipts still require recovery.
function _markTradeV2ReadbackConfirmed_(targetUrl,expectedParams,revision) {
  const records=_readPortfolioRecoveryReceipts();
  const record=records?.[targetUrl]?.syncTradesV2;
  if(!record||record.action!=='syncTradesV2'||!record.attempted
      ||record.completed!==true
      ||JSON.stringify(record.params)!==JSON.stringify(expectedParams)
      ||!/^[0-9a-f]{64}$/.test(String(revision||'')))return false;
  record.readbackConfirmedRevision=revision;
  return _savePortfolioRecoveryReceipts(records);
}

async function _recoverOutstandingTradeV2Receipt(targetUrl,generation,baseline) {
  const records=_readPortfolioRecoveryReceipts();
  const record=records?.[targetUrl]?.syncTradesV2;
  if(!record?.attempted) return {ok:true,baseline,consumedDeleteIds:[]};
  // A completed-and-verified prior write no longer owns the current
  // baseline. Another device can advance the server and this local client
  // can later restore that newer authoritative ledger safely.
  if(record.readbackConfirmedRevision){
    if(record.completed!==true||
        !/^[0-9a-f]{64}$/.test(String(record.readbackConfirmedRevision)))
      return {ok:false,errorCode:'TRADE_V2_TERMINAL_RECEIPT_INVALID'};
    return {ok:true,baseline,consumedDeleteIds:[]};
  }
  if(record.action!=='syncTradesV2'||!record.id||!record.params
      ||record.params.tradeLedgerProtocolVersion!=='2')
    return {ok:false,errorCode:'TRADE_V2_RECEIPT_INVALID'};
  const expected=String(record.params.expectedLedgerRevision||'');
  let rows,targetRevision,consumedDeleteIds=[];
  try {
    const changes=JSON.parse(record.params.intents||'[]');
    if(!Array.isArray(changes))throw Error('INVALID_INTENTS');
    consumedDeleteIds=changes.filter(x=>x?.type==='delete')
      .map(x=>String(x.id||''));
  }catch(ignore){return {ok:false,errorCode:'TRADE_V2_RECEIPT_INTENTS_INVALID'};}
  try{
    rows=JSON.parse(record.params.data||'[]');
    if(!Array.isArray(rows))throw Error('TRADE_V2_RECEIPT_ROWS_INVALID');
    targetRevision=await _tradeV2BrowserSha256(rows.slice().sort((a,b)=>
      String(a.date||'').localeCompare(String(b.date||'')))
      .map(_tradeV2BrowserCanonical));
  }catch(ignore){return {ok:false,errorCode:'TRADE_V2_RECEIPT_ROWS_INVALID'};}
  // A proven durable dirty-journal ACK is evidence of this operation's
  // *historical* successful readback. A later device may validly advance
  // the current server ledger, which makes the old server receipt CHANGED.
  // Finalize ONLY this old local receipt; never rebase the current ledger
  // from a historical target or silently discard a true in-flight write.
  if(record.completed===true && typeof lsGet==='function'
      && typeof PORTFOLIO_REMOTE_DIRTY_KEY!=='undefined'){
    const saved=lsGet(PORTFOLIO_REMOTE_DIRTY_KEY,{})?.[targetUrl]?.tradeV2Baseline;
    if(saved?.targetUrl===targetUrl && saved.protocol===2
        && saved.revision===targetRevision && Array.isArray(saved.trades)
        && saved.trades.length===rows.length){
      let verified=false;
      try{
        verified=(await _tradeV2BrowserSha256(
          saved.trades.slice().sort((a,b)=>
            String(a.date||'').localeCompare(String(b.date||'')))
            .map(_tradeV2BrowserCanonical)))===targetRevision;
      }catch(ignore){verified=false;}
      const journal=lsGet(PORTFOLIO_REMOTE_DIRTY_KEY,{})?.[targetUrl];
      const pendingDeletes=new Set(journal?.tradeV2DeleteIds||[]);
      if(verified&&consumedDeleteIds.every(id=>!pendingDeletes.has(id))){
        record.readbackConfirmedRevision=targetRevision;
        if(!_savePortfolioRecoveryReceipts(records))
          return {ok:false,errorCode:'TRADE_V2_RECEIPT_LOCAL_BACKUP_FAILED'};
        // Preserve the caller's *new* baseline; that may be a legitimate
        // later revision from another client. The old operation is terminal.
        return {ok:true,baseline,consumedDeleteIds};
      }
    }
  }
  if(expected!==baseline.revision&&targetRevision!==baseline.revision)
    return {ok:false,errorCode:'TRADE_V2_RECOVERY_BASELINE_CONFLICT'};
  // Even a previously no-op write must have a durable server receipt
  // before a following mutation can be prepared.
  const query=()=>requestGsheetFormJson('getPortfolioSyncReceipt',{
    kind:record.action,operationId:record.id,...record.params
  },{targetUrl,timeoutMs:15000,retry:0,preserveError:true});
  let result=await query();
  const sameReceipt=x=>x?.status==='ok'&&x.operationId===record.id
    &&x.kind===record.action;
  // "attempted" is a write-ahead record, not proof that HTTP reached
  // Apps Script. A confirmed NOT_FOUND may be replayed exactly once with
  // the ORIGINAL operationId, request hash, source CAS and payload.
  // GAS holds ScriptLock and de-duplicates that same id under lock.
  // Never replay UNKNOWN/BUSY/PARTIAL/FAILED or a changed baseline.
  if(sameReceipt(result)&&result.receiptState==='NOT_FOUND'){
    if(expected!==baseline.revision)
      return {ok:false,errorCode:'TRADE_V2_NOT_FOUND_BASELINE_CHANGED'};
    if(typeof isGsheetConnectionCurrent==='function'
        &&!isGsheetConnectionCurrent(targetUrl,generation))
      return {ok:false,errorCode:'TRADE_V2_CONNECTION_CHANGED'};
    await requestGsheetFormJson('syncTradesV2',{
      ...record.params,operationId:record.id
    },{targetUrl,timeoutMs:60000,retry:0,preserveError:true});
    // The retry response can itself be lost; ALWAYS verify the server
    // receipt, then GET and verify the exact financial ledger.
    if(typeof isGsheetConnectionCurrent==='function'
        &&!isGsheetConnectionCurrent(targetUrl,generation))
      return {ok:false,errorCode:'TRADE_V2_CONNECTION_CHANGED'};
    result=await query();
  }
  if(!sameReceipt(result)||result.receiptState!=='COMPLETE')
    return {ok:false,errorCode:'TRADE_V2_RECEIPT_'+
      String(result?.receiptState||result?.errorCode||'UNCONFIRMED')};
  // Do not equate a matching in-memory revision with verified durable
  // readback. This also handles a crash after dirty ACK persistence but
  // before the terminal receipt marker was durably written.
  {
    const readback=await requestGsheetActionJson('getTrades',{},{
      targetUrl,timeoutMs:20000,retry:0,preserveError:true
    });
    if(readback?.status!=='ok'||readback.tradeLedgerProtocolVersion!==2
        ||readback.ledgerRevision!==targetRevision
        ||!Array.isArray(readback.trades)
        ||readback.trades.length!==rows.length)
      return {ok:false,errorCode:'TRADE_V2_RECOVERY_READBACK_UNVERIFIED'};
    const computed=await _tradeV2BrowserSha256(
      readback.trades.slice().sort((a,b)=>
        String(a.date||'').localeCompare(String(b.date||'')))
        .map(_tradeV2BrowserCanonical));
    if(computed!==targetRevision)
      return {ok:false,errorCode:'TRADE_V2_RECOVERY_READBACK_HASH'};
    if(typeof isGsheetConnectionCurrent==='function'
        &&!isGsheetConnectionCurrent(targetUrl,generation))
      return {ok:false,errorCode:'TRADE_V2_CONNECTION_CHANGED'};
    // A past ACK can already be present in the durable journal when the
    // terminal receipt write alone failed. Do not acknowledge it twice.
    if(targetRevision!==baseline.revision
        &&typeof _acknowledgePortfolioTradeV2Sync==='function'
        &&!_acknowledgePortfolioTradeV2Sync(targetUrl,baseline,{
          revision:targetRevision,trades:readback.trades
        }))return {ok:false,errorCode:'TRADE_V2_RECOVERY_ACK_PERSIST_FAILED'};
    if(targetRevision===baseline.revision
        &&Array.isArray(baseline.trades)){
      const known=await _tradeV2BrowserSha256(
        baseline.trades.slice().sort((a,b)=>
          String(a.date||'').localeCompare(String(b.date||'')))
          .map(_tradeV2BrowserCanonical));
      if(known!==targetRevision)
        return {ok:false,errorCode:'TRADE_V2_RECOVERY_LOCAL_BASELINE_MISMATCH'};
    }
    baseline={...baseline,revision:targetRevision,
      trades:readback.trades.map(t=>({...t}))};
    window._tradeLedgerV2BaselineTargets={
      ...(window._tradeLedgerV2BaselineTargets||{}),[targetUrl]:baseline
    };
  }
  record.completed=true;
  record.readbackConfirmedRevision=targetRevision;
  if(!_savePortfolioRecoveryReceipts(records))
    return {ok:false,errorCode:'TRADE_V2_RECEIPT_LOCAL_BACKUP_FAILED'};
  return {ok:true,baseline,consumedDeleteIds};
}

// Single read-only/replay-safe gate shared by direct trade sync and
// target-serialized dirty recovery. The GAS receipt owns the operation's
// durable status; the browser journal only pins the original CAS preimage.
async function _preflightTradeV2Receipt(targetUrl,generation,baselineOverride) {
  const record=typeof _readPortfolioRecoveryReceipts==='function'
    ?_readPortfolioRecoveryReceipts()?.[targetUrl]?.syncTradesV2:null;
  const baseline=baselineOverride||
    (typeof _tradeV2PinnedBaseline==='function'
      ?_tradeV2PinnedBaseline(targetUrl,generation):null);
  if(!record?.attempted || record.readbackConfirmedRevision)
    return {ok:true,baseline,consumedDeleteIds:[]};
  if(!baseline)return {ok:false,errorCode:'TRADE_V2_BASELINE_REQUIRED'};
  if(typeof _recoverOutstandingTradeV2Receipt!=='function')
    return {ok:false,errorCode:'TRADE_V2_RECOVERY_UNAVAILABLE'};
  try {
    return await _recoverOutstandingTradeV2Receipt(targetUrl,generation,baseline);
  }catch(ignore){
    return {ok:false,errorCode:'TRADE_V2_PREFLIGHT_UNAVAILABLE'};
  }
}

// Terminal FAILED is not permission to replay or discard a v2 transaction.
// This opt-in local-only recovery is allowed ONLY when the original attempted
// full payload, current browser ledger and TWO authoritative remote readbacks
// are byte-equivalent after the production v2 canonicalization rules.
// Remote calls are read-only. The failed receipt is archived before updating
// its LOCAL terminal marker; if any doubt remains, leave it untouched.
async function _reconcileFailedTradeV2ReceiptWithoutRemoteWrite(options) {
  const targetUrl=String(options?.targetUrl || GSHEET_API_URL || '').trim();
  const generation=typeof getGsheetConnectionGeneration==='function'
    ?getGsheetConnectionGeneration():null;
  const isCurrent=()=>!!targetUrl&&(typeof isGsheetConnectionCurrent!=='function'
    ||isGsheetConnectionCurrent(targetUrl,generation));
  const fail=(code,details={})=>({ok:false,code,...details,remoteWrites:0});
  if(!isCurrent())return fail('CONNECTION_CHANGED');
  const dirty=typeof _getPortfolioRemoteDirty==='function'
    ?_getPortfolioRemoteDirty():null;
  // An interrupted normal save always creates a full dirty journal. Merely
  // finding one is not a data mismatch; never delete or replay it blindly.
  // A dirty recovery is allowed only after verifying financial source rows
  // AND the separate fund settings / holdings against the GAS readbacks.
  if(dirty&&(dirty.target!==targetUrl||dirty.receiptProtocol!==1
      ||dirty.legacyUntracked===true||!Array.isArray(dirty.trades)
      ||!Array.isArray(dirty.holdings)||!dirty.epoch))
    return fail('DIRTY_JOURNAL_FORMAT_UNVERIFIED');
  if(dirty&&(dirty.tradeV2DeleteIds||[]).length)
    return fail('PENDING_TRADE_DELETE_INTENT');
  if(typeof _getPendingExplicitEmptyTradeSync==='function'
      &&_getPendingExplicitEmptyTradeSync(targetUrl))
    return fail('PENDING_EXPLICIT_DELETE');
  const activeSync=typeof _saveHoldingsGasTimer!=='undefined'
      &&!!_saveHoldingsGasTimer
    ||typeof _portfolioRemoteSyncQueuesByTarget!=='undefined'
      &&_portfolioRemoteSyncQueuesByTarget.has(targetUrl)
    ||typeof _pendingExplicitEmptyTradeSyncFlightsByTarget!=='undefined'
      &&_pendingExplicitEmptyTradeSyncFlightsByTarget.has(targetUrl);
  if(activeSync||(!dirty&&typeof _isPortfolioRemoteSyncPending==='function'
      &&_isPortfolioRemoteSyncPending()))
    return fail('LOCAL_SYNC_BUSY');
  const records=_readPortfolioRecoveryReceipts();
  const record=records?.[targetUrl]?.syncTradesV2;
  if(!record||record.action!=='syncTradesV2'||record.attempted!==true
      ||!record.id||!record.params
      ||record.params.tradeLedgerProtocolVersion!=='2')
    return fail('FAILED_V2_RECEIPT_NOT_FOUND');
  // A crash can occur after persisting the terminal receipt but before
  // clearing the separately archived dirty snapshot. Resume only this
  // finishing step, with all remote financial source readbacks still required.
  const finishingArchivedDirty=!!(dirty&&record.readbackConfirmedRevision);
  if(record.readbackConfirmedRevision&&!finishingArchivedDirty)
    return fail('ALREADY_RECONCILED');
  if(finishingArchivedDirty&&(record.completed!==true
      ||!/^[0-9a-f]{64}$/.test(String(record.readbackConfirmedRevision))))
    return fail('TERMINAL_RECEIPT_MARKER_INVALID');
  if(!Array.isArray(rawTrades)||!rawTrades.length)
    return fail('LOCAL_LEDGER_UNAVAILABLE');
  let attemptedRows;
  try {
    attemptedRows=JSON.parse(record.params.data);
    if(!Array.isArray(attemptedRows)||attemptedRows.length!==rawTrades.length)
      return fail('LOCAL_AND_RECEIPT_COUNT_DIFFER', {
        localCount:rawTrades.length,
        attemptedCount:Array.isArray(attemptedRows)?attemptedRows.length:0
      });
  }catch(ignore){return fail('ATTEMPTED_ROWS_UNREADABLE');}
  if(typeof _tradeV2BrowserSha256!=='function'
      ||typeof _tradeV2BrowserCanonical!=='function')
    return fail('V2_CANONICALIZER_UNAVAILABLE');
  const digest=async rows=>{
    const ids=new Set();
    for(const trade of rows){
      const id=String(trade?.id||'');
      if(!/^(tr|srv)_[A-Za-z0-9_-]{6,128}$/.test(id)||ids.has(id))
        throw Error('UNIQUE_ID_CHECK');
      ids.add(id);
    }
    return _tradeV2BrowserSha256(rows.slice().sort((a,b)=>
      String(a.date||'').localeCompare(String(b.date||'')))
      .map(_tradeV2BrowserCanonical));
  };
  let attemptedRevision,localRevision;
  try {
    attemptedRevision=await digest(attemptedRows);
    localRevision=await digest(rawTrades);
  }catch(ignore){return fail('LOCAL_V2_CANONICAL_INVALID');}
  if(localRevision!==attemptedRevision)
    return fail('LOCAL_UNSENT_CHANGE_DIFFERS_FROM_FAILED_RECEIPT',{
      localCount:rawTrades.length,attemptedCount:attemptedRows.length
    });
  // The pinned full local journal is financial data, not just a restart
  // marker. Preserve it if it differs from the receipt or live PC memory.
  const initialDirty=dirty?JSON.stringify(dirty):'';
  if(dirty){
    try{
      if(dirty.trades.length!==attemptedRows.length
          ||await digest(dirty.trades)!==attemptedRevision
          ||JSON.stringify(rawHoldings)!==JSON.stringify(dirty.holdings)
          ||JSON.stringify(fundDirect||{})!==JSON.stringify(dirty.fundDirect||{}))
        return fail('DIRTY_SNAPSHOT_DIFFERS_FROM_PC_OR_RECEIPT');
    }catch(ignore){return fail('DIRTY_CANONICAL_UNVERIFIED');}
  }
  // The server's getHoldings is aggregated by name; the PC stores
  // per-account holdings. Match the exact quantity and cost by holding,
  // then independently require current fundDirect settings to match.
  const holdingSignature=(rows,funds,local)=>{
    if(!Array.isArray(rows))throw Error('INVALID_HOLDINGS');
    const entries=new Map();
    for(const h of rows){
      const name=String(h?.name||'').trim(),qty=Number(h?.qty||0);
      if(!name||!Number.isFinite(qty)||qty<0)throw Error('INVALID_HOLDING_ROW');
      if(!(qty>0))continue;
      const hasExact=h.costAmt!==undefined&&h.costAmt!==null&&h.costAmt!=='';
      const cost=hasExact?Number(h.costAmt):Number(h.cost||0)*qty;
      if(!Number.isFinite(cost)||cost<0)throw Error('INVALID_HOLDING_COST');
      const old=entries.get(name)||{name,qty:0,costAmt:0};
      old.qty+=qty;old.costAmt+=cost;entries.set(name,old);
    }
    if(local){
      for(const [name,f] of Object.entries(funds||{})){
        const cost=Number(f?.cost||0);
        if(!(cost>0)||entries.has(name))continue;
        entries.set(name,{name,qty:1,costAmt:cost});
      }
    }
    return [...entries.values()].sort((a,b)=>a.name.localeCompare(b.name));
  };
  const sameHoldings=(a,b)=>a.length===b.length&&a.every((x,i)=>
    x.name===b[i].name&&Math.abs(x.qty-b[i].qty)<1e-7
    &&Math.abs(x.costAmt-b[i].costAmt)<0.000001);
  const settingsFunds=object=>JSON.stringify(Object.entries(object||{})
    .map(([name,x])=>[name,Number(x?.cost||0),Number(x?.eval||0),String(x?.type||'')])
    .sort((a,b)=>a[0].localeCompare(b[0])));
  const expectedHoldings=dirty
    ?holdingSignature(dirty.holdings,dirty.fundDirect,true):null;
  const expectedFunds=dirty?settingsFunds(dirty.fundDirect):null;
  const requestOptions={targetUrl,generation,timeoutMs:20000,retry:0,preserveError:true};
  const receiptQuery=()=>requestGsheetFormJson('getPortfolioSyncReceipt',{
    ...record.params,kind:record.action,operationId:record.id
  },requestOptions);
  const sameFailedReceipt=r=>r?.status==='ok'
    &&r.kind===record.action&&r.operationId===record.id
    &&r.receiptState==='FAILED';
  let initialReceipt;
  try{initialReceipt=await receiptQuery();}
  catch(ignore){return fail('SERVER_RECEIPT_QUERY_FAILED');}
  if(!isCurrent())return fail('CONNECTION_CHANGED');
  if(!sameFailedReceipt(initialReceipt))
    return fail('SERVER_RECEIPT_NOT_STABLE_FAILED');
  // GAS can be cold and 338-row authoritative reads may exceed the normal
  // 20s UI timeout. These are READ-ONLY requests; do not retry any writes.
  const financialReadOptions={...requestOptions,timeoutMs:60000,retry:0};
  const checkRemote=async()=>{
    let readback;
    try{readback=await requestGsheetActionJson('getTrades',{},financialReadOptions);}
    catch(ignore){throw Error('SERVER_TRADES_NETWORK_UNVERIFIED');}
    if(!isCurrent())throw Error('CONNECTION_CHANGED');
    if(readback?.status!=='ok') {
      const code=String(readback?.errorCode||'');
      if(code==='CLIENT_TIMEOUT')throw Error('SERVER_TRADES_TIMEOUT');
      if(code==='HTTP_401'||code==='HTTP_403'||readback?.message==='인증 실패')
        throw Error('SERVER_TRADES_AUTH_REJECTED');
      throw Error('SERVER_TRADES_RESPONSE_UNVERIFIED');
    }
    if(readback.tradeLedgerProtocolVersion!==2
        ||!/^[0-9a-f]{64}$/.test(String(readback.ledgerRevision||''))
        ||!Array.isArray(readback.trades))
      throw Error('SERVER_TRADES_SCHEMA_UNVERIFIED');
    let verified;
    try{verified=await digest(readback.trades);}
    catch(ignore){throw Error('SERVER_TRADES_CANONICAL_UNVERIFIED');}
    if(verified!==readback.ledgerRevision)
      throw Error('SERVER_TRADES_HASH_MISMATCH');
    if(dirty){
      const response=await requestGsheetActionJson('getHoldings',{},financialReadOptions);
      if(!isCurrent())throw Error('CONNECTION_CHANGED');
      if(response?.status!=='ok'||!Array.isArray(response.holdings))
        throw Error('SERVER_HOLDINGS_UNVERIFIED');
      const actualHoldings=holdingSignature(response.holdings,null,false);
      if(!sameHoldings(expectedHoldings,actualHoldings))
        throw Error('SERVER_AND_PC_HOLDINGS_DIFFER');
      const settings=await requestGsheetActionJson('getSettings',{},financialReadOptions);
      if(!isCurrent())throw Error('CONNECTION_CHANGED');
      if(settings?.status!=='ok'||!settings.settings
          ||typeof settings.settings!=='object')
        throw Error('SERVER_FUND_SETTINGS_UNVERIFIED');
      if(settingsFunds(settings.settings.fundDirect)!==expectedFunds)
        throw Error('SERVER_AND_PC_FUND_SETTINGS_DIFFER');
    }
    return {hash:verified,count:readback.trades.length};
  };
  let remote1,remote2;
  try{remote1=await checkRemote();}
  catch(error){
    const code=String(error?.message||'');
    return fail(/^SERVER_(?:TRADES_(?:TIMEOUT|NETWORK_UNVERIFIED|AUTH_REJECTED|RESPONSE_UNVERIFIED|SCHEMA_UNVERIFIED|CANONICAL_UNVERIFIED|HASH_MISMATCH)|HOLDINGS_UNVERIFIED|AND_PC_HOLDINGS_DIFFER|FUND_SETTINGS_UNVERIFIED|AND_PC_FUND_SETTINGS_DIFFER)$/.test(code)
      ?code:'SERVER_LEDGER_UNVERIFIED');
  }
  if(remote1.hash!==attemptedRevision||remote1.count!==attemptedRows.length)
    return fail('SERVER_AND_PC_LEDGER_DIFFER',{
      serverCount:remote1.count,localCount:rawTrades.length
    });
  try{
    remote2=await checkRemote();
    if(!sameFailedReceipt(await receiptQuery()))return fail('SERVER_RECEIPT_CHANGED');
  }catch(error){
    const code=String(error?.message||'');
    return fail(/^SERVER_(?:TRADES_(?:TIMEOUT|NETWORK_UNVERIFIED|AUTH_REJECTED|RESPONSE_UNVERIFIED|SCHEMA_UNVERIFIED|CANONICAL_UNVERIFIED|HASH_MISMATCH)|HOLDINGS_UNVERIFIED|AND_PC_HOLDINGS_DIFFER|FUND_SETTINGS_UNVERIFIED|AND_PC_FUND_SETTINGS_DIFFER)$/.test(code)
      ?code:'SECOND_READBACK_UNVERIFIED');
  }
  if(!isCurrent())return fail('CONNECTION_CHANGED');
  if(remote2.hash!==attemptedRevision||remote2.count!==attemptedRows.length)
    return fail('SERVER_CHANGED_DURING_VERIFICATION');
  // Do not discard unverified newer edits or any concurrent local request.
  const latest=_readPortfolioRecoveryReceipts()?.[targetUrl]?.syncTradesV2;
  const currentDirty=typeof _getPortfolioRemoteDirty==='function'
    ?_getPortfolioRemoteDirty():null;
  if(!latest||JSON.stringify(latest)!==JSON.stringify(record)
      ||(dirty
        ?JSON.stringify(currentDirty)!==initialDirty
        :!!currentDirty)
      ||(dirty&&(
        JSON.stringify(rawHoldings)!==JSON.stringify(dirty.holdings)
        ||JSON.stringify(fundDirect||{})!==JSON.stringify(dirty.fundDirect||{})))
      ||(typeof _saveHoldingsGasTimer!=='undefined'&&!!_saveHoldingsGasTimer)
      ||(typeof _portfolioRemoteSyncQueuesByTarget!=='undefined'
          &&_portfolioRemoteSyncQueuesByTarget.has(targetUrl))
      ||(Array.isArray(rawTrades)?await digest(rawTrades):'')!==attemptedRevision)
    return fail('LOCAL_STATE_CHANGED_DURING_VERIFICATION');
  // Keep full original failed input in durable, local-only backup. Never
  // mutate it or the financial server; fail if the backup cannot be read.
  const archiveKey='pf_v6_failed_trade_v2_recovery_archive';
  if(finishingArchivedDirty){
    const backup=lsGet(archiveKey,{})?.[targetUrl];
    if(!backup?.priorDirtyJournal||!backup?.priorReceipt
        ||backup.priorReceipt.id!==record.id
        ||backup.priorReceipt.action!==record.action
        ||backup.priorReceipt.attempted!==true
        ||backup.priorReceipt.completed===true
        ||backup.verifiedRevision!==attemptedRevision
        ||record.readbackConfirmedRevision!==attemptedRevision
        ||JSON.stringify(backup.priorDirtyJournal)!==initialDirty)
      return fail('ARCHIVED_DIRTY_RECOVERY_PROOF_MISMATCH');
    if(typeof _clearPortfolioRemoteDirty!=='function'
        ||!_clearPortfolioRemoteDirty(dirty.epoch,targetUrl)
        ||(typeof _getPortfolioRemoteDirty==='function'&&_getPortfolioRemoteDirty()))
      return fail('VERIFIED_DIRTY_JOURNAL_ARCHIVED_BUT_NOT_CLEARED');
    return {ok:true,code:'ARCHIVED_DIRTY_JOURNAL_CLEANUP_RESUMED',
      revision:attemptedRevision,serverCount:remote2.count,
      localCount:rawTrades.length,remoteWrites:0};
  }
  const oldArchive=lsGet(archiveKey,{});
  const archive=oldArchive&&typeof oldArchive==='object'
    &&!Array.isArray(oldArchive)?oldArchive:{};
  const saved=JSON.parse(JSON.stringify(record));
  const proposed={...archive,[targetUrl]:{
    priorReceipt:saved,priorDirtyJournal:dirty
      ?JSON.parse(JSON.stringify(dirty)):null,
    priorHoldingsReceipt:dirty
      ?JSON.parse(JSON.stringify(records?.[targetUrl]?.syncHoldings||null)):null,
    verifiedRevision:attemptedRevision,
    verifiedRowCount:attemptedRows.length,archivedAt:new Date().toISOString()
  }};
  try{lsSave(archiveKey,proposed);}
  catch(ignore){return fail('LOCAL_BACKUP_WRITE_FAILED');}
  if(JSON.stringify(lsGet(archiveKey,{}))!==JSON.stringify(proposed))
    return fail('LOCAL_BACKUP_READBACK_FAILED');
  record.completed=true;
  record.readbackConfirmedRevision=attemptedRevision;
  if(!_savePortfolioRecoveryReceipts(records))
    return fail('LOCAL_TERMINAL_MARKER_SAVE_FAILED');
  const persisted=_readPortfolioRecoveryReceipts()?.[targetUrl]?.syncTradesV2;
  if(persisted?.completed!==true
      ||persisted.readbackConfirmedRevision!==attemptedRevision)
    return fail('LOCAL_TERMINAL_MARKER_READBACK_FAILED');
  if(dirty){
    if(typeof _clearPortfolioRemoteDirty!=='function'
        ||!_clearPortfolioRemoteDirty(dirty.epoch,targetUrl)
        ||(typeof _getPortfolioRemoteDirty==='function'&&_getPortfolioRemoteDirty()))
      return fail('VERIFIED_DIRTY_JOURNAL_ARCHIVED_BUT_NOT_CLEARED');
    // Removal is only allowed after original journal and receipt are backed
    // up, and exact server financial ledgers and fund settings were verified.
    const archived=lsGet(archiveKey,{})?.[targetUrl];
    if(!archived?.priorDirtyJournal||archived.priorDirtyJournal.epoch!==dirty.epoch)
      return fail('LOCAL_DIRTY_ARCHIVE_READBACK_FAILED');
  }
  return {ok:true,code:'MATCHED_FAILED_RECEIPT_RECONCILED_LOCAL_ONLY',
    revision:attemptedRevision,serverCount:remote2.count,
    localCount:rawTrades.length,remoteWrites:0};
}

// Explicit two-step recovery for a terminal FAILED request with later local edits.
// Never replay or mark the failed request COMPLETE. Only the standard v2 writer
// can commit a newly reviewed no-delete delta against the verified preimage.
const _tradeRepairArchiveKey='pf_trade_v2_rebase_archive_v1';
let _tradeRepairPreview=null;
let _tradeRepairBusy=false;
async function _repairFailedTradeV2Delta(apply=false) {
  if(_tradeRepairBusy)return {ok:false,code:'LOCAL_SYNC_BUSY'};
  _tradeRepairBusy=true;
  const approved=apply?_tradeRepairPreview:null;
  _tradeRepairPreview=null; // every attempt consumes its one-use review
  let submitted=false;
  const fail=code=>({ok:false,code,submitted});
  try {
    if(apply&&!approved)return fail('PREVIEW_REQUIRED');
    const target=String(GSHEET_API_URL||'').trim();
    const generation=getGsheetConnectionGeneration();
    const current=()=>!!target&&isGsheetConnectionCurrent(target,generation);
    const localBusy=()=>!!_saveHoldingsGasTimer||_portfolioRemoteSyncQueuesByTarget.has(target)
      ||_pendingExplicitEmptyTradeSyncFlightsByTarget.has(target)
      ||!!_getPendingExplicitEmptyTradeSync(target);
    if(!current()||localBusy())return fail('LOCAL_SYNC_BUSY');
    const records=_readPortfolioRecoveryReceipts(), group=records[target]||{};
    const old=group.syncTradesV2, dirty=_getPortfolioRemoteDirty();
    if(!old?.attempted||old.completed===true||old.action!=='syncTradesV2'
        ||old.readbackConfirmedRevision||!old.id||old.params?.tradeLedgerProtocolVersion!=='2'
        ||String(old.params.explicitEmpty||'')==='1'
        ||Object.values(group).some(v=>v!==old&&v?.attempted&&v.completed!==true))
      return fail('UNRESOLVED_RECEIPT');
    if(!dirty||dirty.target!==target||dirty.receiptProtocol!==1||dirty.legacyUntracked===true
        ||!dirty.epoch||!Array.isArray(dirty.trades)||!Array.isArray(dirty.holdings)
        ||!Array.isArray(dirty.tradeV2DeleteIds)||dirty.tradeV2DeleteIds.length)
      return fail('UNVERIFIED_LOCAL_JOURNAL');
    const base=dirty.tradeV2Baseline;
    if(base?.protocol!==2||base.targetUrl!==target||!Array.isArray(base.trades)
        ||!/^[a-f0-9]{64}$/.test(String(base.revision||''))
        ||old.params.expectedLedgerRevision!==base.revision)
      return fail('FAILED_PREIMAGE_UNVERIFIED');
    const oldIntents=JSON.parse(old.params.intents||'null');
    if(!Array.isArray(oldIntents)||oldIntents.some(x=>!['create','update'].includes(x?.type)))
      return fail('FAILED_INTENTS_UNVERIFIED');
    const sort=rows=>rows.slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
    const hash=rows=>_tradeV2BrowserSha256(sort(rows).map(_tradeV2BrowserCanonical));
    const snapshot=JSON.stringify(dirty),receipts=JSON.stringify(records);
    const rows=JSON.parse(JSON.stringify(dirty.trades));
    const localRevision=await hash(rows);
    const stable=async()=>current()&&!localBusy()
      &&JSON.stringify(_getPortfolioRemoteDirty())===snapshot
      &&JSON.stringify(_readPortfolioRecoveryReceipts())===receipts
      &&await hash(rawTrades)===localRevision
      &&current()&&!localBusy()
      &&JSON.stringify(_getPortfolioRemoteDirty())===snapshot
      &&JSON.stringify(_readPortfolioRecoveryReceipts())===receipts;
    if(await hash(base.trades)!==base.revision||!await stable())
      return fail('LOCAL_OR_BASELINE_CHANGED');
    const opt={targetUrl:target,generation,timeoutMs:60000,retry:0,preserveError:true};
    const readReceipt=()=>requestGsheetFormJson('getPortfolioSyncReceipt',{
      ...old.params,kind:old.action,operationId:old.id
    },{...opt,timeoutMs:20000});
    const failed=x=>x?.status==='ok'&&x.kind===old.action&&x.operationId===old.id
      &&x.receiptState==='FAILED';
    const readLedger=async expected=>{
      const x=await requestGsheetActionJson('getTrades',{},opt);
      if(!current()||x?.status!=='ok'||x.tradeLedgerProtocolVersion!==2
          ||x.ledgerRevision!==expected||!Array.isArray(x.trades)||await hash(x.trades)!==expected)
        throw Error('SERVER_LEDGER_CHANGED_OR_UNVERIFIED');
      return x.trades;
    };
    if(!failed(await readReceipt()))return fail('FAILED_RECEIPT_NOT_CONFIRMED');
    const remote=await readLedger(base.revision);
    const contract=await _prepareTradeV2SyncContract({revision:base.revision,trades:remote},rows,[]);
    const intents=JSON.parse(contract.intents);
    if(!intents.length||intents.length>25
        ||intents.some(i=>!['create','update'].includes(i.type)))
      return fail('NO_OR_OVERSIZED_CHANGE');
    const pinned={target,generation,oldId:old.id,epoch:dirty.epoch,base:base.revision,
      destination:contract.targetRevision,intents:contract.intents,
      proof:await _tradeV2BrowserSha256([snapshot,receipts])};
    if(!await stable())return fail('LOCAL_OR_BASELINE_CHANGED');
    const priorById=new Map(remote.map(x=>[x.id,x]));
    const nextById=new Map(rows.map(x=>[x.id,x]));
    const comparable=x=>JSON.stringify(_tradeV2BrowserCanonical(x).slice(1,8));
    const existing=new Set(remote.map(comparable));
    const newFingerprints=new Set();
    for(const i of intents.filter(x=>x.type==='create')){
      const fingerprint=comparable(nextById.get(i.id));
      if(existing.has(fingerprint)||newFingerprints.has(fingerprint))
        return fail('POSSIBLE_DUPLICATE_TRADE');
      newFingerprints.add(fingerprint);
    }
    const fields=['거래일','매수/매도','계좌','종목명','종목코드','수량','단가','자산유형',
      '메모','비율','단주정산','외화단가','매입환율'];
    const summary={adds:intents.filter(i=>i.type==='create').length,
      updates:intents.filter(i=>i.type==='update').length,
      changes:intents.map(i=>{
        const next=nextById.get(i.id),previous=priorById.get(i.id);
        const canonical=_tradeV2BrowserCanonical(next);
        const before=previous?_tradeV2BrowserCanonical(previous):null;
        const changes=fields.flatMap((key,j)=>!before||before[j+1]===canonical[j+1]
          ?[]:[{key,before:before[j+1],after:canonical[j+1]}]);
        return {type:i.type,date:next.date,name:next.name,code:next.code,changes,
          acct:next.acct,side:next.tradeType,qty:next.qty,price:next.price};
      })};
    if(!apply){_tradeRepairPreview=pinned;return {ok:true,...summary};}
    if(JSON.stringify(pinned)!==JSON.stringify(approved))return fail('PREVIEW_CHANGED');

    // One last independent read, keep the original failed payload and the
    // entire dirty journal in local backup before releasing the active slot.
    await readLedger(base.revision);
    if(!failed(await readReceipt())||!await stable())return fail('FINAL_RECHECK_CHANGED');
    const archive=lsGet(_tradeRepairArchiveKey,{});
    if(!archive||typeof archive!=='object'||Array.isArray(archive))
      return fail('LOCAL_ARCHIVE_UNVERIFIED');
    const key=JSON.stringify([target,old.id,dirty.epoch,pinned.destination]);
    if(archive[key]&&(JSON.stringify(archive[key].priorReceipt)!==JSON.stringify(old)
        ||JSON.stringify(archive[key].priorDirtyJournal)!==snapshot))
      return fail('LOCAL_ARCHIVE_CONFLICT');
    const saved={...archive,[key]:{priorReceipt:old,priorDirtyJournal:dirty,
      serverRevision:base.revision,reviewedRevision:contract.targetRevision}};
    lsSave(_tradeRepairArchiveKey,saved);
    if(JSON.stringify(lsGet(_tradeRepairArchiveKey,null))!==JSON.stringify(saved))
      return fail('LOCAL_ARCHIVE_WRITE_FAILED');
    if(!current()||localBusy()||JSON.stringify(_getPortfolioRemoteDirty())!==snapshot
        ||JSON.stringify(_readPortfolioRecoveryReceipts())!==receipts)
      return fail('LOCAL_OR_BASELINE_CHANGED');
    const remaining={...group};
    delete remaining.syncTradesV2;
    if(!_savePortfolioRecoveryReceipts({...records,[target]:remaining}))
      return fail('LOCAL_RECEIPT_RELEASE_FAILED');
    const {targetRevision,...request}=contract;
    const params={...request,explicitEmpty:'',rebuildFrom:''};
    submitted=true;
    const response=await _requestPortfolioRecoveryWrite('syncTradesV2',params,{
      ...opt,recoveryScope:'trade-v2-repair:'+old.id
    });
    if(response?.status!=='ok'||response.receiptState!=='COMPLETE'){
      // If write-ahead never advanced to attempted, restore the old active
      // pointer after re-reading the journal. Once attempted, leave the new
      // receipt in place for the regular read-only result check.
      const now=_readPortfolioRecoveryReceipts(), nowTarget=now[target]||{};
      const pending=nowTarget.syncTradesV2;
      if(current()&&(!pending||pending.attempted===false&&pending.scope==='trade-v2-repair:'+old.id)
          &&JSON.stringify(_getPortfolioRemoteDirty())===snapshot
          &&_savePortfolioRecoveryReceipts({...now,[target]:{...nowTarget,syncTradesV2:old}})) {
        submitted=false;
        return fail('NEW_SAVE_NOT_STARTED');
      }
      return fail('NEW_SAVE_NOT_CONFIRMED');
    }
    const verified=await readLedger(targetRevision);
    if(verified.length!==rows.length||_getPortfolioRemoteDirty()?.epoch!==dirty.epoch
        ||!_acknowledgePortfolioTradeV2Sync(target,base,{revision:targetRevision,trades:verified})
        ||!_markTradeV2ReadbackConfirmed_(target,params,targetRevision))
      return fail('NEW_SAVE_LOCAL_ACK_UNVERIFIED');
    window._tradeLedgerV2BaselineTargets={...(window._tradeLedgerV2BaselineTargets||{}),
      [target]:{targetUrl:target,generation,protocol:2,revision:targetRevision,trades:verified}};
    // Do not upload or discard holdings, fund settings, or other local work.
    return {ok:true,submitted:true,count:verified.length,...summary};
  } catch(error) {
    const code=String(error?.message||'');
    return fail(/^(SERVER_LEDGER_CHANGED_OR_UNVERIFIED|TRADE_[A-Z0-9_]+)$/.test(code)
      ?code:'REPAIR_VALIDATION_FAILED');
  } finally {_tradeRepairBusy=false;}
}

function _readPortfolioRecoveryReceipts() {
  const value = lsGet(PORTFOLIO_RECOVERY_RECEIPTS_KEY, {});
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function _savePortfolioRecoveryReceipts(records) {
  lsSave(PORTFOLIO_RECOVERY_RECEIPTS_KEY, records);
  return JSON.stringify(lsGet(PORTFOLIO_RECOVERY_RECEIPTS_KEY, null)) === JSON.stringify(records);
}
async function _requestPortfolioRecoveryWrite(action, params, options) {
  const targetUrl = options.targetUrl;
  const scope = String(options.recoveryScope || '');
  const current = () => typeof isGsheetConnectionCurrent !== 'function'
    || isGsheetConnectionCurrent(targetUrl, options.generation);
  const fail = state => ({status:'error',errorCode:'SYNC_RECEIPT_'+state});
  if (!current()) return fail('CONNECTION_CHANGED');
  let records = _readPortfolioRecoveryReceipts();
  let target = records[targetUrl] || {};
  const query = async record => {
    const response = await requestGsheetFormJson('getPortfolioSyncReceipt', {
      kind:record.action,operationId:record.id,...record.params
    }, {targetUrl,timeoutMs:15000,retry:0,preserveError:true});
    if (!current()) return 'CONNECTION_CHANGED';
    return response?.status === 'ok' && (response.receiptState === 'BUSY'
      || (response.operationId === record.id && response.kind === record.action))
      ? response.receiptState : 'UNAVAILABLE';
  };
  // 다른 단계의 이전 요청도 먼저 확인한다. 확인 전에는 새 원장 쓰기를 시작하지 않는다.
  for (const previous of Object.values(target)) {
    if (!previous?.attempted || (previous.completed === true && previous.scope !== scope)) continue;
    const state = await query(previous);
    if (state !== 'COMPLETE') return fail(state || 'UNKNOWN');
    previous.completed = true;
  }
  let record = target[action];
  if (record?.completed === true && record.scope !== scope) record = null;
  const signature = JSON.stringify(params);
  if (record?.attempted && JSON.stringify(record.params) === signature) {
    if (!_savePortfolioRecoveryReceipts(records)) return fail('LOCAL_BACKUP_FAILED');
    return {status:'ok',saveState:'success',receiptState:'COMPLETE',replayed:true};
  }
  record = {action,scope,completed:false,id:'pr_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)+'_'+Math.random().toString(36).slice(2),params,attempted:false};
  target = {...target,[action]:record};
  records = {...records,[targetUrl]:target};
  if (!_savePortfolioRecoveryReceipts(records)) return fail('LOCAL_BACKUP_FAILED');
  const before = await query(record);
  if (before !== 'NOT_FOUND') return fail(before || 'UNKNOWN');
  if (!current()) return fail('CONNECTION_CHANGED');
  record.attempted = true;
  if (!_savePortfolioRecoveryReceipts(records)) return fail('LOCAL_BACKUP_FAILED');
  const response = await requestGsheetFormJson(action,{...params,operationId:record.id},
    {...options,timeoutMs:60000,retry:0,preserveError:true});
  if (!current()) return fail('CONNECTION_CHANGED');
  if (response?.status === 'ok' && response.receiptState === 'COMPLETE' && response.operationId === record.id) {
    record.completed = true;
    return _savePortfolioRecoveryReceipts(records) ? response : fail('LOCAL_BACKUP_FAILED');
  }
  // ACK 유실은 쓰기 재시도 대신 읽기 전용 확인으로만 복구한다.
  const after = await query(record);
  if (after !== 'COMPLETE') return fail(after || 'UNKNOWN');
  record.completed = true;
  return _savePortfolioRecoveryReceipts(records)
    ? {status:'ok',saveState:'success',receiptState:after,replayed:true} : fail('LOCAL_BACKUP_FAILED');
}

// ════════════════════════════════════════════════════════════════
//  settings_sync.js — GAS 종목코드·보유현황·거래이력 동기화
//  의존: settings.js, data.js
// ════════════════════════════════════════════════════════════════
function _normalizeSyncCode(code) {
  if (typeof normalizeStockCode === 'function') return normalizeStockCode(code);
  return String(code || '').trim();
}

function _syncWarn(...args) {
  if (typeof logWarn === 'function') logWarn('SETTINGS_SYNC', ...args);
  else console.warn('[SETTINGS_SYNC]', ...args);
}

async function syncIssuesToGsheet(source, issues, options) {
  const targetUrl = String(options?.targetUrl || GSHEET_API_URL || '').trim();
  const generation = Number.isInteger(options?.generation) ? options.generation : null;
  if (!targetUrl || !Array.isArray(issues) || issues.length === 0) return null;
  if (!isGsheetPortfolioWriteReady({
    targetUrl,
    generation,
    allowDuringRestore: options?.allowDuringRestore === true
  })) return null;
  try {
    const data = await requestGsheetFormJson(
      'saveSyncIssues',
      { source: source || 'unknown', data: JSON.stringify(issues) },
      { timeoutMs: 15000, retry: 1, targetUrl }
    );
    if (!data) { _syncWarn('[saveSyncIssues] 네트워크 오류'); return null; }
    if (data.status !== 'ok') { _syncWarn('[saveSyncIssues] GAS 오류:', data); return null; }
    return data;
  } catch (e) {
    _syncWarn('[saveSyncIssues]', e.message);
    return null;
  }
}

// ── 구글시트 종목코드 목록 로드
let _gsheetCodeList = []; // [{code, name}]
let _gsheetCodeListSourceId = ''; // authoritative workbook scope

function applyGsheetCodeList(codes, sourceId) {
  if (!Array.isArray(codes)) return false;
  _gsheetCodeListSourceId = String(sourceId || '').trim();
  _gsheetCodeList = codes
    .map(item => ({
      code: _normalizeSyncCode(item?.code),
      name: String(item?.name || '').trim(),
      type: String(item?.type || '').trim(),
      sector: String(item?.sector || '').trim(),
      currency: String(item?.currency || '').trim().toUpperCase(),
      market: String(item?.market || '').trim().toUpperCase(),
    }))
    .filter(item => item.code && item.name);
  return true;
}

async function loadGsheetCodeList(options) {
  const targetUrl = String(options?.targetUrl || GSHEET_API_URL || '').trim();
  const generation = Number.isInteger(options?.generation)
    ? options.generation
    : (typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : 0);
  if (!targetUrl) return false;
  if (typeof _gsPortfolioRestoreRequired !== 'undefined'
      && _gsPortfolioRestoreRequired
      && options?.allowDuringRestore !== true) return false;
  try {
    const data = await requestGsheetActionJson(
      'getCodeList',
      {},
      { timeoutMs: 10000, retry: 1, targetUrl }
    );
    if (typeof isGsheetConnectionCurrent === 'function'
        && !isGsheetConnectionCurrent(targetUrl, generation)) return false;
    if (data?.status === 'ok' && applyGsheetCodeList(data.codes, data.codeMasterSourceId)) {
      // ⚠️ STOCK_CODE는 건드리지 않음 — HTML 직접 입력이 항상 우선
      // GSheet 코드는 _gsheetCodeList에만 보관, lookupNameByCode()에서 3순위 참고용으로만 사용
      return true;
    }
  } catch(e) {
  }
  return false;
}

// Settings 저장이 과거 오류로 실패했어도 종목코드 시트 동기화가 성공했다면
// 코드·유형·섹터·통화 정보를 복구할 수 있도록 별도 시트 값을 기초정보에 병합합니다.
function reconcileEditablesFromGsheetCodeList() {
  if (!Array.isArray(_gsheetCodeList) || _gsheetCodeList.length === 0) return 0;
  const byCode = new Map();
  const byName = new Map();
  _gsheetCodeList.forEach(item => {
    if (item.code) byCode.set(_normalizeSyncCode(item.code), item);
    if (item.name) byName.set(item.name, item);
  });

  let changed = 0;
  EDITABLE_PRICES.forEach(ep => {
    const remote = byCode.get(_normalizeSyncCode(ep.code)) || byName.get(ep.name);
    if (!remote) return;
    const nextType = remote.type || '';
    const nextSector = remote.sector || '';
    const nextCurrency = (remote.currency || '').toUpperCase();
    const nextMarket = (remote.market || '').toUpperCase();
    if (nextType && nextType !== (ep.assetType || ep.type || '주식')) {
      ep.assetType = nextType;
      changed++;
    }
    if (nextSector && nextSector !== (ep.sector || '기타')) {
      ep.sector = nextSector;
      changed++;
    }
    if (nextCurrency && nextCurrency !== (ep.currency || 'KRW').toUpperCase()) {
      ep.currency = nextCurrency;
      changed++;
    }
    if (nextMarket && nextMarket !== (ep.market || '').toUpperCase()) { ep.market = nextMarket; changed++; }
  });
  const localCodes = new Set(EDITABLE_PRICES.map(ep => _normalizeSyncCode(ep.code)).filter(Boolean));
  const localNames = new Set(EDITABLE_PRICES.map(ep => ep.name).filter(Boolean));
  _gsheetCodeList.forEach(remote => {
    const code = _normalizeSyncCode(remote.code);
    if (!remote.name || !code || localCodes.has(code) || localNames.has(remote.name)) return;
    EDITABLE_PRICES.push({
      name: remote.name,
      code,
      assetType: remote.type || '주식',
      sector: remote.sector || '기타',
      ...(remote.currency && remote.currency !== 'KRW' ? { currency: remote.currency } : {}),
      ...(remote.market ? { market: remote.market } : {}),
    });
    if (typeof STOCK_CODE !== 'undefined') STOCK_CODE[remote.name] = code;
    localCodes.add(code);
    localNames.add(remote.name);
    changed++;
  });
  if (changed > 0) {
    if (typeof _invalidateEPIndex === 'function') _invalidateEPIndex();
    if (typeof lsSave === 'function' && typeof EDITABLES_KEY !== 'undefined') lsSave(EDITABLES_KEY, EDITABLE_PRICES);
  }
  return changed;
}


// Emergency READ-ONLY master recovery for a browser with zero EDITABLE_PRICES.
// This never authorizes writes or changes the trade/holdings ledger. When a
// connection switch requires authoritative portfolio restore, it deliberately
// does not mix a new master with the previous account's in-memory trades.
function isStockMasterWriteBlocked() {
  return !!GSHEET_API_URL && (!_gsBootRestored || _gsPortfolioRestoreRequired);
}
function captureStockMasterEditSession() {
  return {
    targetUrl: String(GSHEET_API_URL || '').trim(),
    generation: typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : 0,
    sourceId: String(typeof _gsCodeMasterSourceIdentity !== 'undefined' ? _gsCodeMasterSourceIdentity || '' : '')
  };
}
function isStockMasterEditSessionCurrent(session) {
  const currentTarget=String(GSHEET_API_URL || '').trim();
  const currentSource=String(typeof _gsCodeMasterSourceIdentity !== 'undefined'
    ? _gsCodeMasterSourceIdentity || '' : '').trim();
  return !!session && !isStockMasterWriteBlocked()
    && session.targetUrl === currentTarget
    && session.generation === (typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : 0)
    // Offline-only edits have no remote source identity. This never grants
    // permission to edit a connected workbook without its pinned source ID.
    && (currentTarget
      ? !!session.sourceId && session.sourceId === currentSource
      : !session.sourceId && !currentSource);
}
function preventUnsafeStockMasterEdit() {
  if (!isStockMasterWriteBlocked()) return false;
  if (typeof showToast === 'function') showToast('전체 설정 복원 완료 전에는 종목 관리 변경을 할 수 없습니다.', 'warn');
  return true;
}
let _stockMasterReadOnlyRecoveryPromise = null;
async function recoverMissingStockMasterReadOnly() {
  if (EDITABLE_PRICES.length > 0) return EDITABLE_PRICES.length;
  const targetUrl = String(GSHEET_API_URL || '').trim();
  if (!targetUrl) return 0;
  if (_stockMasterReadOnlyRecoveryPromise) return _stockMasterReadOnlyRecoveryPromise;
  const generation = getGsheetConnectionGeneration();
  const run = (async () => {
    // Avoid racing with the authoritative bootstrap that is already running.
    if (_gsBootPromise) {
      try { await _gsBootPromise; } catch(ignore) {}
    }
    if (EDITABLE_PRICES.length > 0) return EDITABLE_PRICES.length;
    if (!isGsheetConnectionCurrent(targetUrl, generation)
        || _gsPortfolioRestoreRequired) return 0;
    const loaded = await loadGsheetCodeList({
      targetUrl, generation, allowDuringRestore: true
    });
    if (!loaded || !isGsheetConnectionCurrent(targetUrl, generation)
        || _gsPortfolioRestoreRequired || EDITABLE_PRICES.length > 0) return 0;
    // Existing getCodeList source has code, name, type, sector, currency,
    // market, and is safe to merge only while the local master is empty.
    const restored = reconcileEditablesFromGsheetCodeList();
    return restored > 0 ? EDITABLE_PRICES.length : 0;
  })();
  _stockMasterReadOnlyRecoveryPromise = run;
  try { return await run; }
  finally { if (_stockMasterReadOnlyRecoveryPromise === run) _stockMasterReadOnlyRecoveryPromise = null; }
}

// Serialize browser writes of the stock master by target. The latest UI
// state is sampled INSIDE this queue, so an already queued syncCodes request
// cannot re-add a code removed by the user.
const _gsheetStockMasterWriteQueues = new Map();
function _queueGsheetStockMasterWrite(targetUrl, work) {
  const target = String(targetUrl || '').trim();
  if (!target) return Promise.resolve(null);
  const previous = _gsheetStockMasterWriteQueues.get(target) || Promise.resolve();
  const next = previous.catch(() => null).then(work);
  _gsheetStockMasterWriteQueues.set(target, next);
  return next.finally(() => {
    if (_gsheetStockMasterWriteQueues.get(target) === next) {
      _gsheetStockMasterWriteQueues.delete(target);
    }
  });
}

async function deleteStockMasterCodeAfterPendingWrites(item, session, options) {
  const targetUrl = String(session?.targetUrl || '').trim();
  const generation = session?.generation;
  const sourceId = String(session?.sourceId || '').trim();
  const code = _normalizeSyncCode(item?.code || '');
  const name = String(item?.name || '').trim();
  if (!targetUrl || !sourceId || !name || !code) return false;
  // Conversion is different from removal: the *same object* still carries
  // the old code until the queued server CAS has been verified. Never allow
  // a second/re-added object to inherit this permission.
  const conversionItem=options?.conversionItem || null;
  const conversion=options?.conversion || null;
  // A code-less conversion must be persisted by the SERVER transaction
  // before Codes can disappear. Ordinary smDelete omits this payload.
  if (conversionItem && (!conversion || !String(conversion.name||'').trim()
      || _normalizeSyncCode(conversion.code||'')
      || !['TDF','펀드','FUND'].includes(String(conversion.assetType||'').toUpperCase())))
    return false;
  const localIntentIsCurrent=()=>{
    const matches=EDITABLE_PRICES.filter(ep=>ep?.name===name
      && _normalizeSyncCode(ep?.code||'')===code);
    return conversionItem
      ? matches.length===1 && matches[0]===conversionItem
        && EDITABLE_PRICES.includes(conversionItem)
        && typeof isStockMasterEditSessionCurrent==='function'
        && isStockMasterEditSessionCurrent(session)
      : matches.length===0;
  };
  return _queueGsheetStockMasterWrite(targetUrl, async () => {
    if (!isGsheetConnectionCurrent(targetUrl, generation)
        || String(_gsCodeMasterSourceIdentity || '') !== sourceId) return false;
    // A new edit/re-add in the same session supersedes an earlier deletion.
    if (!localIntentIsCurrent()) return false;
    // Read the post-queue server master before deletion. A separate browser
    // may have edited the same code's metadata; do not remove that newer item
    // merely because its old name/code are still identical.
    const before = await requestGsheetActionJson('getCodeList', {}, {
      targetUrl, timeoutMs:15000, retry:1, preserveError:true
    });
    if (!isGsheetConnectionCurrent(targetUrl, generation)
        || String(_gsCodeMasterSourceIdentity || '') !== sourceId
        || before?.status !== 'ok' || before.codeMasterSourceId !== sourceId
        || !Array.isArray(before.codes)) return false;
    const matching = before.codes.filter(ep =>
      _normalizeSyncCode(ep?.code || '') === code
      || String(ep?.name || '').trim() === name);
    if (matching.length===0 && conversionItem) {
      // A pair that was previously observed on this workbook is NOT a
      // harmless local NEW entry: it may have been remotely converted in a
      // prior interrupted request. Require Bootstrap instead of a false ACK.
      if (_gsheetCodeListSourceId===sourceId && _gsheetCodeList.some(row=>
        _normalizeSyncCode(row?.code)===code || String(row?.name||'').trim()===name))
        return false;
      // A still-unposted NEW local pair may be converted to a code-less
      // fund without a server delete. Replacement edits cannot take this
      // shortcut while their true previous server identity still exists.
      const journal=typeof _getSameTargetLocalCodeAdditions==='function'
        ? _getSameTargetLocalCodeAdditions(targetUrl,sourceId) : [];
      if (journal.some(ep=>ep.name===name
          && _normalizeSyncCode(ep.code)===code && ep.replaces)) return false;
      if (!localIntentIsCurrent()) return false;
      applyGsheetCodeList(before.codes,sourceId);
      return true;
    }
    if (matching.length !== 1) return false;
    const remote = matching[0];
    const normalizeType = ep => String(ep?.assetType || ep?.type || '주식').trim();
    const normalizeSector = ep => String(ep?.sector || '기타').trim();
    const normalizeCurrency = ep => String(ep?.currency || 'KRW').trim().toUpperCase();
    const normalizeMarket = ep => String(ep?.market || '').trim().toUpperCase();
    // The user may have re-added the same asset while the GET was pending.
    if (!localIntentIsCurrent()) return false;
    if (_normalizeSyncCode(remote.code) !== code
        || String(remote.name || '').trim() !== name
        || normalizeType(remote) !== normalizeType(item)
        || normalizeSector(remote) !== normalizeSector(item)
        || normalizeCurrency(remote) !== normalizeCurrency(item)
        || normalizeMarket(remote) !== normalizeMarket(item)) return false;
    // The server performs a full compare-and-delete under its ScriptLock.
    // Changes by another tab between this GET and POST fail closed.
    const res = await requestGsheetFormJson('deleteUnreferencedCode', {
      data:JSON.stringify({
        name, code, expectedSourceId:sourceId, expectedCodes:before.codes,
        ...(conversionItem ? {conversion} : {})
      })
    }, {timeoutMs:20000,retry:0,targetUrl});
    if (res?.status !== 'ok' || !isGsheetConnectionCurrent(targetUrl, generation)
        || (conversionItem && !localIntentIsCurrent())) return false;
    const checked = await requestGsheetActionJson('getCodeList', {}, {
      targetUrl, timeoutMs:15000, retry:1, preserveError:true
    });
    const verified = isGsheetConnectionCurrent(targetUrl, generation)
      && checked?.status === 'ok' && checked.codeMasterSourceId === sourceId
      && Array.isArray(checked.codes)
      && !checked.codes.some(ep => _normalizeSyncCode(ep?.code || '') === code
        || String(ep?.name || '').trim() === name);
    if (!verified || !localIntentIsCurrent()) return false;
    if (conversionItem) {
      // Codes readback alone cannot prove preservation of user Settings.
      // Server's crash-safe conversion must already contain this code-less
      // destination before the local edit is reported as successful.
      const settings=await requestGsheetActionJson('getSettings',{},{
        targetUrl,timeoutMs:15000,retry:1,preserveError:true
      });
      const rows=settings?.settings?.EDITABLE_PRICES;
      const matches=Array.isArray(rows) ? rows.filter(ep=>
        String(ep?.name||'').trim()===String(conversion.name).trim()
        && !_normalizeSyncCode(ep?.code||'')
        && String(ep?.assetType||ep?.type||'').trim()===String(conversion.assetType)
      ) : [];
      if (!isGsheetConnectionCurrent(targetUrl,generation)
          || !localIntentIsCurrent() || settings?.status!=='ok'
          || matches.length!==1) return false;
      // A confirmed server conversion has created a new fund row. Replace
      // the pre-conversion CAS baseline with this exact verified readback,
      // otherwise the next legitimate local save would reject its own fund.
      if (typeof adoptVerifiedCodelessFundBaselineFromSettings==='function')
        adoptVerifiedCodelessFundBaselineFromSettings(settings.settings,targetUrl,generation,conversion.name);
      // Server Settings (not a stale other-tab browser copy) is the
      // authoritative source of allocation/notes and future custom fields.
      // Refresh ONLY non-master fields: smSave still owns name/type/currency
      // and the old code until the verified CAS promise returns.
      const masterKeys=new Set(['name','code','type','assetType','sector','currency','market']);
      for (const key of Object.keys(conversionItem))
        if (!masterKeys.has(key)) delete conversionItem[key];
      for (const [key,value] of Object.entries(matches[0]))
        if (!masterKeys.has(key)) conversionItem[key]=value;
    }
    // Subsequent local edits must use the confirmed post-delete revision.
    applyGsheetCodeList(checked.codes, sourceId);
    return true;
  });
}


// Track ONLY successful same-window code-master CAS readbacks. A fresh
// getCodeList is not permission to overwrite another tab's newer metadata.
let _gsheetStockMasterConfirmedSeq = 0;
const _gsheetStockMasterConfirmedTransitions = new Map();
function _stockMasterSyncFingerprint(items) {
  if (!Array.isArray(items)) return '';
  const rows = [], codes = new Set(), names = new Set();
  for (const item of items) {
    const code = _normalizeSyncCode(item?.code || '');
    const name = String(item?.name || '').trim();
    if (!code || !name || codes.has(code) || names.has(name)) return '';
    codes.add(code); names.add(name);
    rows.push([code,name,String(item.type || item.assetType || '주식').trim(),
      String(item.sector || '기타').trim(),String(item.currency || 'KRW').trim().toUpperCase(),
      String(item.market || '').trim().toUpperCase()]);
  }
  rows.sort((a,b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  return JSON.stringify(rows);
}
function _stockMasterHasOnlyConfirmedQueueChanges(target, sourceId, seqAtCall, before, after) {
  if (!before || !after) return false;
  if (before === after) return true;
  let fingerprint = before;
  for (const step of _gsheetStockMasterConfirmedTransitions.get(target) || []) {
    if (step.seq <= seqAtCall || step.sourceId !== sourceId) continue;
    if (step.before !== fingerprint) return false;
    fingerprint = step.after;
    if (fingerprint === after) return true;
  }
  return false;
}
// A metadata-only partial commit must reference an actual changed row,
// never an unrelated first row that another tab could later delete.
// Confirmed code-sheet changes that can be rebased without a rename:
// - metadata-only edits of existing exact pairs;
// - appended exact pairs backed by this workbook's durable NEW-asset journal.
// Reject removals, pair renames, and unproven additions. A metadataOnly marker
// is a request for Settings-only master CAS, NOT a replacement identity.
function _stockMasterMetadataOnlyRepairProof(beforeCodes, afterCodes, authorizedAdditions) {
  if (!Array.isArray(beforeCodes) || !Array.isArray(afterCodes)
      || afterCodes.length < beforeCodes.length
      || !_stockMasterSyncFingerprint(beforeCodes)
      || !_stockMasterSyncFingerprint(afterCodes)) return null;
  const previous = new Map(beforeCodes.map(row => [
    JSON.stringify([String(row.name || '').trim(), _normalizeSyncCode(row.code)]),row
  ]));
  const authorized = new Set((authorizedAdditions || [])
    .filter(item => item && !item.replaces)
    .map(item => JSON.stringify([
      String(item.name || '').trim(),_normalizeSyncCode(item.code)
    ])));
  const metadata = item => JSON.stringify([
    String(item.type || item.assetType || '주식').trim(),
    String(item.sector || '기타').trim(),
    String(item.currency || 'KRW').trim().toUpperCase(),
    String(item.market || '').trim().toUpperCase()
  ]);
  const repairs=[];
  let matched=0;
  for (const row of afterCodes) {
    const name=String(row.name || '').trim(), code=_normalizeSyncCode(row.code);
    const pair=JSON.stringify([name,code]), original=previous.get(pair);
    if (!original) {
      if (!authorized.has(pair)) return null;
      const journal=(authorizedAdditions||[]).find(entry =>
        !entry?.replaces && String(entry.name||'').trim()===name
          && _normalizeSyncCode(entry.code)===code);
      repairs.push({previousName:name,previousCode:code,name,code,metadataOnly:true,
        ...(journal?.userFields ? {userFields:journal.userFields} : {})});
    } else {
      matched++;
      if (metadata(original)!==metadata(row))
        repairs.push({previousName:name,previousCode:code,name,code,metadataOnly:true});
    }
  }
  if (matched!==beforeCodes.length) return null; // never infer deletion
  return repairs.length ? repairs : null;
}
function _rememberConfirmedCodeMasterChange(target, sourceId, before, after) {
  if (!before || !after || before === after) return;
  const transitions = _gsheetStockMasterConfirmedTransitions.get(target) || [];
  transitions.push({seq:++_gsheetStockMasterConfirmedSeq,sourceId,before,after});
  _gsheetStockMasterConfirmedTransitions.set(target,transitions.slice(-64));
}

// A process can die after GAS flushes A->B but before its failed Settings
// response/readback. In that case ONLY the durable original A->B edit journal
// survives. Promote it to a Settings repair debt BEFORE Bootstrap applies the
// stale Settings A. Never reinterpret a committed rename as an append.
function stageConfirmedSameTargetCodeReplacementRepairs(targetUrl, sourceId, masterCodes) {
  if (!targetUrl || !sourceId || !_stockMasterSyncFingerprint(masterCodes)
      || typeof _getSameTargetLocalCodeAdditions !== 'function'
      || typeof _rememberSameTargetCodeSettingsRepairs !== 'function') return false;
  const entries=_getSameTargetLocalCodeAdditions(targetUrl,sourceId);
  const debt=[];
  for (const entry of entries) {
    const name=String(entry?.name || '').trim();
    const code=_normalizeSyncCode(entry?.code);
    if (!entry?.replaces) {
      // A previous process may have died after append flush but before
      // recording repair debt or receiving the server response. Its durable
      // same-source NEW-asset journal can prove a committed exact pair.
      if (name && code && masterCodes.some(row =>
          String(row.name || '').trim()===name
          && _normalizeSyncCode(row.code)===code))
        debt.push({previousName:name,previousCode:code,name,code,metadataOnly:true,
          ...(entry?.userFields ? {userFields:entry.userFields} : {})});
      continue;
    }
    const oldName=String(entry.replaces.name || '').trim();
    const oldCode=_normalizeSyncCode(entry.replaces.code);
    const confirmed=masterCodes.some(row => String(row.name || '').trim()===name
      && _normalizeSyncCode(row.code)===code);
    const oldAbsent=!masterCodes.some(row =>
      (oldName!==name && String(row.name || '').trim()===oldName)
      || (oldCode!==code && _normalizeSyncCode(row.code)===oldCode));
    // Uncommitted replacements still need their original provenance; a
    // server conflict must not be promoted to a migration or silently erased.
    if (name && code && oldName && oldCode
        && (name!==oldName || code!==oldCode)
        && confirmed && oldAbsent) {
      debt.push({previousName:oldName,previousCode:oldCode,name,code});
    }
  }
  return !debt.length || _rememberSameTargetCodeSettingsRepairs(targetUrl,sourceId,debt);
}

// A committed A->B replacement can later be deleted by ANOTHER tab. The
// full, source-pinned master CAS may then contain neither A nor B. There is
// no metadata left to transfer: a Settings-only rebase must prune stale A.
// Ambiguous aliases (reused old/new names or codes) still fail closed.
function _classifyPinnedCodeSettingsRepairDebt(debts, master) {
  if (!Array.isArray(debts) || !Array.isArray(master)
      || !_stockMasterSyncFingerprint(master)) return null;
  const proofs=[];
  for (const step of debts) {
    const oldName=String(step?.previousName || '').trim(),
      oldCode=_normalizeSyncCode(step?.previousCode),
      newName=String(step?.name || '').trim(),
      newCode=_normalizeSyncCode(step?.code);
    if (!oldName || !oldCode || !newName || !newCode) return null;
    const exact=master.some(row =>
      String(row.name || '').trim()===newName
      && _normalizeSyncCode(row.code)===newCode);
    if (step.metadataOnly === true) {
      if (oldName!==newName || oldCode!==newCode
          || (!exact && master.some(row =>
            String(row.name || '').trim()===newName
            || _normalizeSyncCode(row.code)===newCode))) return null;
      // Keep this exact proof for GAS. It authorizes only its OWN identity.
      proofs.push({...step,metadataOnly:true});
      continue;
    }
    if (oldName===newName && oldCode===newCode) return null;
    const oldAlias=master.some(row =>
      (oldName!==newName && String(row.name || '').trim()===oldName)
      || (oldCode!==newCode && _normalizeSyncCode(row.code)===oldCode));
    const targetAlias=master.some(row =>
      String(row.name || '').trim()===newName
      || _normalizeSyncCode(row.code)===newCode);
    if (exact && !oldAlias) proofs.push(step);
    else if (!exact && !oldAlias && !targetAlias) {
      // A->B commit was followed by B deletion; only its explicit pinned
      // tombstone can authorize pruning a stale original Settings row.
      proofs.push({...step,retired:true});
    } else return null;
  }
  return proofs;
}


// Bootstrap must settle a saved Settings migration BEFORE applying stale
// getBootstrap Settings to EDITABLE_PRICES or declaring the restore complete.
// This path uses only the pinned workbook's server master, never local state.
async function repairPinnedSameTargetCodeSettingsBeforeRestore(options) {
  const targetUrl=String(options?.targetUrl || '').trim();
  const sourceId=String(options?.sourceId || '').trim();
  const generation=options?.generation;
  const expectedFingerprint=_stockMasterSyncFingerprint(options?.masterCodes);
  if (!targetUrl || !sourceId || !expectedFingerprint
      || !isGsheetConnectionCurrent(targetUrl,generation)) return null;
  return _queueGsheetStockMasterWrite(targetUrl,async () => {
    if (!isGsheetConnectionCurrent(targetUrl,generation)) return null;
    const debts=typeof _getSameTargetCodeSettingsRepairs==='function'
      ? _getSameTargetCodeSettingsRepairs(targetUrl,sourceId) : [];
    if (!debts.length) return null;
    const now=await requestGsheetActionJson('getCodeList',{},{
      targetUrl,timeoutMs:15000,retry:1,preserveError:true
    });
    if (!isGsheetConnectionCurrent(targetUrl,generation)
        || now?.status!=='ok' || now.codeMasterSourceId!==sourceId
        || _stockMasterSyncFingerprint(now.codes)!==expectedFingerprint) return null;
    const transferable=_classifyPinnedCodeSettingsRepairDebt(debts,now.codes);
    if (!transferable) return null;
    const canonical=Object.fromEntries(now.codes.map(row => [
      String(row.name || '').trim(),{
        code:_normalizeSyncCode(row.code),type:row.type || '주식',
        sector:row.sector || '기타',currency:(row.currency || 'KRW').toUpperCase(),
        market:(row.market || '').toUpperCase()
      }
    ]));
    const repaired=await requestGsheetFormJson('syncCodes',{
      codes:JSON.stringify(canonical),expectedSourceId:sourceId,
      expectedCodes:JSON.stringify(now.codes),replacements:'[]',
      settingsReplacements:JSON.stringify(transferable),
      forceSettingsRebase:'1'
    },{timeoutMs:20000,retry:0,targetUrl});
    if (repaired?.status!=='ok' || !isGsheetConnectionCurrent(targetUrl,generation)) return null;
    const readback=await requestGsheetActionJson('getCodeList',{},{
      targetUrl,timeoutMs:15000,retry:1,preserveError:true
    });
    if (!isGsheetConnectionCurrent(targetUrl,generation)
        || readback?.status!=='ok' || readback.codeMasterSourceId!==sourceId
        || _stockMasterSyncFingerprint(readback.codes)!==expectedFingerprint) return null;
    if (typeof _rebaseConfirmedSameTargetCodeReplacements==='function'
        && !_rebaseConfirmedSameTargetCodeReplacements(targetUrl,sourceId,
          transferable.filter(step=>step.metadataOnly!==true && step.retired!==true)))
      return null;
    if (typeof _forgetSameTargetCodeSettingsRepairs==='function'
        && !_forgetSameTargetCodeSettingsRepairs(targetUrl,sourceId,debts))
      return null;
    if (typeof _forgetSameTargetLocalCodeAddition==='function'
        && typeof _getSameTargetLocalCodeAdditions==='function') {
      for (const step of debts) {
        if (_getSameTargetLocalCodeAdditions(targetUrl,sourceId).some(entry =>
            entry.name===step.name && _normalizeSyncCode(entry.code)===_normalizeSyncCode(step.code)))
          if (!_forgetSameTargetLocalCodeAddition(step.name,step.code,targetUrl,sourceId))
            return null;
      }
    }
    return {fingerprint:expectedFingerprint,codes:readback.codes};
  });
}

// ── 종목코드 GSheet 자동 등록
async function syncCodesToGsheet(options) {
  const targetUrl = String(options?.targetUrl || GSHEET_API_URL || '').trim();
  // Bind the queued operation to the exact originating connection. A missing
  // caller generation must NEVER mean an unrestricted stale write.
  const generation = Number.isInteger(options?.generation)
    ? options.generation : getGsheetConnectionGeneration();
  const sourceId = String(typeof _gsCodeMasterSourceIdentity !== 'undefined'
    ? _gsCodeMasterSourceIdentity || '' : '').trim();
  const duringRestore = options?.allowDuringRestore === true;
  if (!targetUrl || !isGsheetConnectionCurrent(targetUrl, generation)
      || (!duringRestore && !sourceId)
      || !isGsheetPortfolioWriteReady({
        targetUrl, generation, allowDuringRestore:duringRestore
      })) return null;
  // Snapshot the actual submitted code map before entering the per-target
  // queue. Never dereference the mutable master of a different GAS connection
  // after waiting behind another sync or deletion.
  const codeMap = {};
  const sourceItems = Array.isArray(options?.codeItemsOverride)
    ? options.codeItemsOverride : EDITABLE_PRICES;
  // Preserve fresh custom fields in durable exact-source NEW-asset journal
  // before any network request, including crashes after code-row flush.
  if (!Array.isArray(options?.codeItemsOverride)
      && typeof _refreshSameTargetPendingAppendFields==='function'
      && !_refreshSameTargetPendingAppendFields(targetUrl,sourceId,sourceItems)) {
    _syncWarn('[syncCodes] 신규 종목 저널 영속 확인 실패: 서버 쓰기 중단');
    return null;
  }
  sourceItems.forEach(i => {
    if (!i?.name) return;
    codeMap[i.name] = {
      code:     _normalizeSyncCode(i.code),
      type:     i.assetType || i.type || '주식',
      sector:   i.sector || '기타',
      currency: (i.currency || 'KRW').toUpperCase(),
      market:   (i.market || '').toUpperCase(),
      userFields:typeof _stockPendingAppendUserFields==='function'
        ? _stockPendingAppendUserFields(i) : {}
    };
  });
  if (Object.keys(codeMap).length === 0) {
    _syncWarn('[syncCodes] 전송할 코드 없음');
    return null;
  }
  // Pin the workbook identity now; the expected code master is acquired inside the queue.
  if (!sourceId || sourceId !== _gsheetCodeListSourceId) {
    _syncWarn('[syncCodes] 서버 종목 마스터 스냅샷 미확인');
    return null;
  }
  const fingerprintAtCall = _stockMasterSyncFingerprint(_gsheetCodeList);
  const seqAtCall = _gsheetStockMasterConfirmedSeq;
  if (!fingerprintAtCall) return null;
  return _queueGsheetStockMasterWrite(targetUrl, async () => {
    if (!isGsheetConnectionCurrent(targetUrl, generation)
        || (!duringRestore && sourceId !== String(_gsCodeMasterSourceIdentity || ''))
        || !isGsheetPortfolioWriteReady({
          targetUrl, generation, allowDuringRestore:duringRestore
        })) return null;
    try {
    // Serialize first, THEN acquire a current same-workbook master. An
    // earlier queued A->B confirmation may have rebased a later A->C journal
    // to B->C; pre-queue snapshots would reject every retry permanently.
    const fresh = await requestGsheetActionJson('getCodeList', {}, {
      targetUrl, timeoutMs:15000, retry:1, preserveError:true
    });
    if (!isGsheetConnectionCurrent(targetUrl, generation)
        || String(_gsCodeMasterSourceIdentity || '') !== sourceId
        || fresh?.status !== 'ok' || fresh.codeMasterSourceId !== sourceId
        || !Array.isArray(fresh.codes)) return null;
    const freshFingerprint = _stockMasterSyncFingerprint(fresh.codes);
    if (!_stockMasterHasOnlyConfirmedQueueChanges(
      targetUrl,sourceId,seqAtCall,fingerprintAtCall,freshFingerprint)) {
      _syncWarn('[syncCodes] 호출 이후 타 탭 마스터 변경: 오래된 payload 쓰기 차단');
      return null;
    }
    // A process can stop after append flush but before recording failed
    // Settings. Promote ONLY a same-source exact committed journal pair.
    if (typeof stageConfirmedSameTargetCodeReplacementRepairs==='function'
        && !stageConfirmedSameTargetCodeReplacementRepairs(targetUrl,sourceId,fresh.codes))
      return null;
    // Resolve an earlier fully committed code write whose Settings update
    // failed BEFORE allowing any later rename. Its provenance must survive
    // subsequent B->C edits and browser reloads as a separate durable debt.
    const repairDebt = typeof _getSameTargetCodeSettingsRepairs === 'function'
      ? _getSameTargetCodeSettingsRepairs(targetUrl, sourceId) : [];
    if (repairDebt.length) {
      const current = fresh.codes;
      const transferable=_classifyPinnedCodeSettingsRepairDebt(repairDebt,current);
      if (!transferable) {
        _syncWarn('[syncCodes] 미완료 Settings 이전 대상 변경: 재동기화 차단');
        return null;
      }
      const canonical=Object.fromEntries(current.map(row => [
        String(row.name || '').trim(), {
          code:_normalizeSyncCode(row.code),type:row.type || '주식',
          sector:row.sector || '기타',currency:(row.currency || 'KRW').toUpperCase(),
          market:(row.market || '').toUpperCase()
        }
      ]));
      const repair = await requestGsheetFormJson('syncCodes', {
        codes:JSON.stringify(canonical),expectedSourceId:sourceId,
        expectedCodes:JSON.stringify(current),replacements:'[]',
        settingsReplacements:JSON.stringify(transferable),
        forceSettingsRebase:'1'
      }, {timeoutMs:20000,retry:0,targetUrl});
      if (repair?.status !== 'ok' || !isGsheetConnectionCurrent(targetUrl,generation)
          || String(_gsCodeMasterSourceIdentity || '') !== sourceId) return null;
      const verified=await requestGsheetActionJson('getCodeList', {}, {
        targetUrl,timeoutMs:15000,retry:1,preserveError:true
      });
      if (verified?.status !== 'ok' || verified.codeMasterSourceId !== sourceId
          || !Array.isArray(verified.codes)
          || _stockMasterSyncFingerprint(verified.codes)!==freshFingerprint) return null;
      // A browser may have restarted AFTER the code commit and durable
      // Settings debt save but BEFORE the edit journal rebase was persisted.
      // Rebase any old A->C root now from independently verified B.
      if (typeof _rebaseConfirmedSameTargetCodeReplacements==='function'
          && !_rebaseConfirmedSameTargetCodeReplacements(targetUrl,sourceId,
            transferable.filter(step=>step.metadataOnly!==true && step.retired!==true)))
        return null;
      if (typeof _forgetSameTargetCodeSettingsRepairs === 'function'
          && !_forgetSameTargetCodeSettingsRepairs(targetUrl,sourceId,repairDebt))
        return null;
      // Only the identity that has already been verified on the server can
      // retire. Never discard a newer edited C while repairing prior A->B.
      if (typeof _forgetSameTargetLocalCodeAddition === 'function'
          && typeof _getSameTargetLocalCodeAdditions === 'function') {
        for (const step of repairDebt.filter(item => !item.metadataOnly)) {
          if (_getSameTargetLocalCodeAdditions(targetUrl,sourceId).some(entry =>
              entry.name===step.name && _normalizeSyncCode(entry.code)===_normalizeSyncCode(step.code)))
            if (!_forgetSameTargetLocalCodeAddition(step.name,step.code,targetUrl,sourceId))
            return null;
        }
      }
    }
    applyGsheetCodeList(fresh.codes, sourceId);
  const expectedCodes = _gsheetCodeList.map(item => ({...item}));
  const expectedByCode = new Set(expectedCodes.map(item => _normalizeSyncCode(item.code)));
  const expectedByName = new Set(expectedCodes.map(item => item.name));
  const localAdditions = typeof _getSameTargetLocalCodeAdditions === 'function'
    ? _getSameTargetLocalCodeAdditions(targetUrl, sourceId) : [];
  // Normal sync must not resurrect a code deleted in another tab. Newly
  // introduced name/code pairs require explicit same-workbook UI provenance.
  // A replacement journal is NEVER authorization to append. It must prove
  // the original pair exists in the same immutable pre-write master.
  const authorizedAdditions = new Set(localAdditions
    .filter(item => !item.replaces)
    .map(item => JSON.stringify([
      String(item.name || '').trim(), _normalizeSyncCode(item.code)
    ])));
  const replacements = [];
  const settingsReplacements = [];
  let needsSettingsRebase = false;
  for (const item of localAdditions) {
    if (!item.replaces || _normalizeSyncCode(codeMap[item.name]?.code) !== _normalizeSyncCode(item.code)) continue;
    const oldName = String(item.replaces.name || '').trim();
    const oldCode = _normalizeSyncCode(item.replaces.code || '');
    const originalMatches = oldName && oldCode && expectedCodes.some(prev =>
      prev.name === oldName && _normalizeSyncCode(prev.code) === oldCode);
    if (!originalMatches || (oldName === item.name && oldCode === _normalizeSyncCode(item.code))) {
      // A previous request may have committed its code row but failed while
      // writing Settings. A same-workbook readback proving the exact new pair
      // and absence of its old identity may repair Settings, never append.
      const confirmed = expectedCodes.some(prev =>
        prev.name === item.name && _normalizeSyncCode(prev.code) === _normalizeSyncCode(item.code));
      const oldAbsent = !expectedCodes.some(prev =>
        prev.name === oldName || _normalizeSyncCode(prev.code) === oldCode);
      if (confirmed && oldAbsent && !(oldName === item.name && oldCode === _normalizeSyncCode(item.code))) {
        needsSettingsRebase = true;
        settingsReplacements.push({
          previousName:oldName,previousCode:oldCode,
          name:String(item.name).trim(),code:_normalizeSyncCode(item.code)
        });
        continue;
      }
      _syncWarn('[syncCodes] 원본과 매칭되지 않는 교체 이력은 신규 추가로 전환하지 않음');
      return null;
    }
    replacements.push({
      previousName:oldName,
      previousCode:oldCode,
      name:String(item.name).trim(),
      code:_normalizeSyncCode(item.code)
    });
  }
  const authorizedReplacements = new Set(replacements.map(item =>
    JSON.stringify([item.name, item.code])));
  for (const [name, item] of Object.entries(codeMap)) {
    const code = _normalizeSyncCode(item.code);
    if (!code || expectedByCode.has(code) || expectedByName.has(name)) continue;
    const pair = JSON.stringify([name, code]);
    if (!authorizedAdditions.has(pair) && !authorizedReplacements.has(pair)) {
      _syncWarn('[syncCodes] 근거 없는 신규 코드 추가 차단:', name);
      return null;
    }
  }
    // A previous request may already have changed the code sheet while
    // leaving Settings stale. Repair Settings using the canonical SERVER
    // rows FIRST; never combine no-op recovery with a pending code mutation.
    let data = null;
    const submittedCoded=Object.entries(codeMap)
      .filter(([,item]) => _normalizeSyncCode(item.code))
      .map(([name,item]) => ({name,...item}));
    const hasPendingCodeChange = _stockMasterSyncFingerprint(submittedCoded)!==freshFingerprint;
    if (needsSettingsRebase) {
      const canonical = Object.fromEntries(expectedCodes.map(row => [
        String(row.name || '').trim(), {
          code:_normalizeSyncCode(row.code), type:row.type || '주식',
          sector:row.sector || '기타', currency:(row.currency || 'KRW').toUpperCase(),
          market:(row.market || '').toUpperCase()
        }
      ]));
      const repaired = await requestGsheetFormJson('syncCodes', {
        codes:JSON.stringify(canonical), expectedSourceId:sourceId,
        expectedCodes:JSON.stringify(expectedCodes), replacements:'[]',
        settingsReplacements:JSON.stringify(settingsReplacements),
        forceSettingsRebase:'1'
      }, {timeoutMs:20000,retry:0,targetUrl});
      if (repaired?.status !== 'ok') {
        // Already committed B cannot become an appendable A->B journal.
        // Save the verified Settings-only repair evidence for the next sync.
        if (typeof _rememberSameTargetCodeSettingsRepairs === 'function')
          _rememberSameTargetCodeSettingsRepairs(targetUrl,sourceId,settingsReplacements);
        return null;
      }
      if (!hasPendingCodeChange) data = repaired;
    }
    // Any new mutation is independent and still uses the same full-master CAS.
    if (!data) data = await requestGsheetFormJson(
      'syncCodes',
      { codes: JSON.stringify(codeMap), expectedSourceId:sourceId,
        expectedCodes:JSON.stringify(expectedCodes), replacements:JSON.stringify(replacements),
        forceSettingsRebase:'', settingsReplacements:'[]' },
      { timeoutMs: 20000, retry: 1, targetUrl }
    );
    let repairProof=[];
    if (data?.status !== 'ok') {
      // A failed or timed-out response could have completed the first sheet
      // write. Check exact same-workbook code/name pairs before a bounded
      // Settings-only repair, never reapply stale code payloads.
      const partial = await requestGsheetActionJson('getCodeList', {}, {
        targetUrl, timeoutMs:15000, retry:1, preserveError:true
      });
      if (!isGsheetConnectionCurrent(targetUrl, generation)
          || String(_gsCodeMasterSourceIdentity || '') !== sourceId
          || partial?.status !== 'ok' || partial.codeMasterSourceId !== sourceId
          || !Array.isArray(partial.codes)) return null;
      const currentByName = new Map(partial.codes.map(item =>
        [String(item.name || '').trim(), _normalizeSyncCode(item.code)]));
      const expectedByFullCode = Object.fromEntries(Object.entries(codeMap)
        .filter(([,item]) => _normalizeSyncCode(item.code)));
      const fullyApplied = _stockMasterSyncFingerprint(partial.codes)
        && partial.codes.length === Object.keys(expectedByFullCode).length
        && partial.codes.every(row => {
          const item = expectedByFullCode[String(row.name || '').trim()];
          return item && _normalizeSyncCode(item.code) === _normalizeSyncCode(row.code)
            && String(item.type || '주식') === String(row.type || '주식')
            && String(item.sector || '기타') === String(row.sector || '기타')
            && String(item.currency || 'KRW').toUpperCase() === String(row.currency || 'KRW').toUpperCase()
            && String(item.market || '').toUpperCase() === String(row.market || '').toUpperCase();
        })
        && [...replacements,...settingsReplacements].every(step => !partial.codes.some(row =>
          (step.previousCode !== step.code && _normalizeSyncCode(row.code) === step.previousCode)
          || (step.previousName !== step.name && String(row.name || '').trim() === step.previousName)));
      if (!fullyApplied) {
        _syncWarn('[syncCodes] 원격 부분 변경 또는 충돌: 자동 재전송 차단');
        return null;
      }
      // A successful code-row readback is authoritative EVEN IF the
      // follow-up Settings repair fails. Publish the confirmed transition
      // and rebase a queued A->C journal to B->C before any early return.
      const partialFingerprint=_stockMasterSyncFingerprint(partial.codes);
      if (partialFingerprint!==freshFingerprint) {
        // A later other-tab delete of an unrelated first row must not
        // permanently block restoring Settings after a metadata-only commit.
        repairProof=[...replacements,...settingsReplacements];
        if (!repairProof.length) {
          const changed=_stockMasterMetadataOnlyRepairProof(fresh.codes,partial.codes,localAdditions);
          if (!changed) {
            _syncWarn('[syncCodes] 메타데이터 전용 복구 근거 없는 구조 변경: 중단');
            return null;
          }
          repairProof.push(...changed);
        }
        if (repairProof.length && typeof _rememberSameTargetCodeSettingsRepairs === 'function'
            && !_rememberSameTargetCodeSettingsRepairs(targetUrl,sourceId,repairProof)) return null;
        _rememberConfirmedCodeMasterChange(targetUrl,sourceId,freshFingerprint,partialFingerprint);
        if (typeof _rebaseConfirmedSameTargetCodeReplacements==='function'
            && !_rebaseConfirmedSameTargetCodeReplacements(targetUrl,sourceId,replacements))
          return null;
        // Never erase newer pending C. The committed B is already tracked
        // separately as an unfinished Settings migration.
        if (typeof _getSameTargetLocalCodeAdditions === 'function'
            && typeof _forgetSameTargetLocalCodeAddition === 'function')
          for (const step of replacements) {
            if (_getSameTargetLocalCodeAdditions(targetUrl,sourceId).some(entry =>
                entry.name===step.name && _normalizeSyncCode(entry.code)===_normalizeSyncCode(step.code)))
              if (!_forgetSameTargetLocalCodeAddition(step.name,step.code,targetUrl,sourceId))
            return null;
          }
      }
      applyGsheetCodeList(partial.codes, sourceId);
      // Rebase Settings from the already confirmed SERVER master, not stale
      // local metadata. Server enforces full-master CAS and ScriptLock again.
      const canonical = Object.fromEntries(partial.codes.map(row => [
        String(row.name || '').trim(), {
          code:_normalizeSyncCode(row.code), type:row.type || '주식',
          sector:row.sector || '기타', currency:(row.currency || 'KRW').toUpperCase(),
          market:(row.market || '').toUpperCase()
        }
      ]).filter(([name,row]) => name && row.code));
      data = await requestGsheetFormJson('syncCodes', {
        codes:JSON.stringify(canonical), expectedSourceId:sourceId,
        expectedCodes:JSON.stringify(partial.codes), replacements:'[]',
        settingsReplacements:JSON.stringify(repairProof),
        forceSettingsRebase:'1'
      }, {timeoutMs:20000,retry:0,targetUrl});
      if (data?.status !== 'ok') {
        _syncWarn('[syncCodes] 코드 반영 후 Settings 복구 미완료: Settings 복구 증거 별도 보존', data);
        return null;
      }
      // A successful repair is not verified until the final authoritative
      // readback. Retire the entire durable evidence (including metadataOnly)
      // only AFTER the code-master CAS result is confirmed below.
    }
    // ACK alone is insufficient to retire additions or refresh the revision.
    // Read back the exact same workbook and verify every submitted coded row.
    const checked = await requestGsheetActionJson('getCodeList', {}, {
      timeoutMs:15000, retry:1, preserveError:true, targetUrl
    });
    if (!isGsheetConnectionCurrent(targetUrl, generation)
        || String(_gsCodeMasterSourceIdentity || '') !== sourceId
        || checked?.status !== 'ok' || checked.codeMasterSourceId !== sourceId
        || !Array.isArray(checked.codes)) return null;
    // A code/name-only ACK could hide a concurrent metadata rewrite and
    // incorrectly record it as an authorized in-window transition.
    const submittedRows=Object.entries(codeMap).filter(([,item]) => _normalizeSyncCode(item.code));
    const submittedByName=new Map(submittedRows);
    const consistent=checked.codes.length===submittedRows.length && checked.codes.every(remote => {
      const name=String(remote.name || '').trim(), item=submittedByName.get(name);
      return !!item && _normalizeSyncCode(remote.code)===_normalizeSyncCode(item.code)
        && String(remote.type || '주식')===String(item.type || '주식')
        && String(remote.sector || '기타')===String(item.sector || '기타')
        && String(remote.currency || 'KRW').toUpperCase()===String(item.currency || 'KRW').toUpperCase()
        && String(remote.market || '').toUpperCase()===String(item.market || '').toUpperCase();
    });
    if (!consistent || replacements.some(replacement => checked.codes.some(remote =>
          (replacement.previousCode !== replacement.code
            && _normalizeSyncCode(remote.code) === replacement.previousCode)
          || (replacement.previousName !== replacement.name
            && String(remote.name || '').trim() === replacement.previousName)))) {
      _syncWarn('[syncCodes] 서버 마스터/메타데이터 확인 실패');
      return null;
    }
    const checkedFingerprint = _stockMasterSyncFingerprint(checked.codes);
    if (!checkedFingerprint) return null;
    if (typeof _rebaseConfirmedSameTargetCodeReplacements==='function'
        && !_rebaseConfirmedSameTargetCodeReplacements(targetUrl,sourceId,replacements))
      return null;
    if (repairProof.length && typeof _forgetSameTargetCodeSettingsRepairs === 'function'
        && !_forgetSameTargetCodeSettingsRepairs(targetUrl,sourceId,repairProof))
      return null;
    applyGsheetCodeList(checked.codes, sourceId);
    _rememberConfirmedCodeMasterChange(targetUrl,sourceId,freshFingerprint,checkedFingerprint);
    // Verified normal code sync retires only matching registrations;
    // otherwise a stale registration could later resurrect a removed stock.
    if (!Array.isArray(options?.codeItemsOverride)
        && typeof _getSameTargetLocalCodeAdditions === 'function'
        && typeof _forgetSameTargetLocalCodeAddition === 'function') {
      const source = String(typeof _gsCodeMasterSourceIdentity !== 'undefined' ? _gsCodeMasterSourceIdentity || '' : '');
      for (const item of _getSameTargetLocalCodeAdditions(targetUrl, source)) {
        if (_normalizeSyncCode(codeMap[item.name]?.code) === _normalizeSyncCode(item.code)) {
          if (!_forgetSameTargetLocalCodeAddition(item.name, item.code, targetUrl, source))
            return null;
        }
      }
    }
    return data; // { synced, updated, removed, total }
  } catch(e) {
    _syncWarn('[GSheet 동기화] 예외:', e);
    return null;
    }
  });
}

// ★ v8.1 — 보유현황 GSheet 동기화 (트리거 자동 스냅샷을 위해 필요)
// rawHoldings(수량·원금)를 GSheet 보유현황 시트에 저장
async function syncHoldingsToGsheet(options) {
  const targetUrl = String(options?.targetUrl || GSHEET_API_URL || '').trim();
  if (!targetUrl) return null;
  const allowEmpty = options?.allowEmpty === true;
  const generation = Number.isInteger(options?.generation) ? options.generation : null;
  if (!isGsheetPortfolioWriteReady({
    targetUrl,
    generation,
    allowDuringRestore: options?.allowDuringRestore === true
  })) return null;
  try {
    // 재시도/복구 경로는 호출 시점의 보유현황 payload를 고정할 수 있습니다.
    // 강제 복원 중에는 이전 연결의 rawHoldings가 메모리에 남을 수 있으므로 override가 중요합니다.
    const sourceHoldings = Array.isArray(options?.holdingsOverride) ? options.holdingsOverride : rawHoldings;
    const hasFundDirectOverride = Object.prototype.hasOwnProperty.call(options || {}, 'fundDirectOverride');
    const sourceFundDirect = hasFundDirectOverride
      ? ((options.fundDirectOverride && typeof options.fundDirectOverride === 'object') ? options.fundDirectOverride : {})
      : fundDirect;
    // Do not use the prior connection's getEP/STOCK_CODE when a holding lacks
    // its own code during authoritative restoration. Use the SAME Bootstrap
    // master that passed full-payload preflight.
    const pinnedMaster = options?.allowDuringRestore === true
      && Array.isArray(options?.masterCodesOverride) ? options.masterCodesOverride : null;
    const pinnedByName = pinnedMaster ? new Map() : null;
    (pinnedMaster || []).forEach(item => {
      const name = String(item?.name || '').trim();
      if (name && !pinnedByName.has(name)) pinnedByName.set(name, item);
    });
    // rows에서 종목별 합산 데이터 추출 (계좌 합산 기준)
    const holdMap = {};
    sourceHoldings.forEach(h => {
      if (!h.name || h.qty <= 0) return;
      const ep = pinnedByName ? null : getEP(h.name);
      const pinned = pinnedByName ? pinnedByName.get(String(h.name || '').trim()) : null;
      // During restore, never backfill a missing code/type from stale local EP.
      // The complete restore preflight rejects mismatched holding names/codes.
      const code = _normalizeSyncCode(pinnedByName
        ? (h.code || pinned?.code || '')
        : (h.code || ep?.code || STOCK_CODE[h.name] || ''));
      const assetType = pinnedByName
        ? (pinned?.type || pinned?.assetType || h.assetType || h.type || '주식')
        : (h.assetType || h.type || getEPType(ep, '주식'));
      const key  = h.name;
      if (!holdMap[key]) holdMap[key] = { code, name: h.name, qty: 0, costAmt: 0, assetType, accts: [] };
      if (h.acct && !holdMap[key].accts.includes(h.acct)) holdMap[key].accts.push(h.acct);
      holdMap[key].qty += h.qty;
      // The trade reducer preserves exact outstanding acquisition cost in costAmt.
      // Multiplying an independently rounded average unit cost by quantity loses
      // original won amounts (e.g. 1,948 shares can drift by hundreds of won).
      // Older saved holdings lack costAmt: retain the historical fallback only then.
      const hasExactCost = h.costAmt !== undefined && h.costAmt !== null && h.costAmt !== '';
      const parsedExactCost = hasExactCost ? Number(h.costAmt) : Number.NaN;
      const exactCost = Number.isFinite(parsedExactCost) && parsedExactCost >= 0
        ? parsedExactCost : h.qty * (h.cost || 0);
      holdMap[key].costAmt += exactCost;
    });
    // ★ fundDirect(TDF/펀드) 항목 추가 — qty 개념 없으므로 qty=1, costAmt=cost로 저장
    Object.entries(sourceFundDirect).forEach(([name, fd]) => {
      if (!name || !fd || fd.cost <= 0) return;
      if (holdMap[name]) return; // rawHoldings에 이미 있으면 중복 스킵
      holdMap[name] = { code: '', name, qty: 1, costAmt: fd.cost || 0, assetType: fd.type || 'TDF' };
    });
    // accts 배열 → acct 문자열로 변환 (쉼표 연결)
    Object.values(holdMap).forEach(h => { h.acct = (h.accts||[]).join(','); delete h.accts; });
    const holdings = Object.values(holdMap).filter(h => h.qty > 0);
    // 확인된 마지막 거래 삭제에서 실제 보유도 0이 된 경우에만 원격 보유현황 [] 삭제를 허용합니다.
    // 초기 복원 실패 등 일반 빈 상태에서는 기존 원격 보유현황을 보존합니다.
    if (holdings.length === 0 && !allowEmpty) {
      // Explicitly distinguish intentional empty-payload protection from
      // network/auth failures for the manual-sync controller. All other
      // call sites keep the existing undefined return contract.
      return options?.reportEmptySkip === true
        ? { status: 'skipped', reason: 'EMPTY_HOLDINGS_PROTECTED' } : undefined;
    }

    const writeHoldings = options?.recoveryWrite === true && _hasPortfolioReceiptProtocol(targetUrl)
      ? _requestPortfolioRecoveryWrite : requestGsheetFormJson;
    const data = await writeHoldings(
      'syncHoldings',
      { data: JSON.stringify(holdings) },
      { timeoutMs: options?.allowDuringRestore === true ? 60000 : 20000, retry: options?.allowDuringRestore === true ? 0 : 1, targetUrl, generation, recoveryScope: options?.recoveryScope, preserveError: true }
    );
    if (!data) { _syncWarn('[보유현황 동기화] 네트워크 오류'); return null; }
    if (data.status === 'ok') {
      _syncWarn('[보유현황 동기화] ✅', data.synced + '개');
      return data;
    }
    _syncWarn('[보유현황 동기화] 응답 오류', data);
    return data;
  } catch(e) {
    _syncWarn('[보유현황 동기화]', e.message);
    return null;
  }
}

// Pure preflight before a restore retry starts ANY remote holdings/trades
// writes. A partial or mismatched pinned ledger cannot be posted while the
// second concurrent request modifies holdings.
// Code-less TDF/direct-fund transactions are legal ledger entries but GAS
// getCodeItems returns only assets with a stock code. Never impose the coded
// stock-master invariant on those entries, and never use this exception when
// any code (including an unknown one) is supplied.
function isCodeLessDirectFundTrade(t) {
  const type = String(t?.assetType || t?.type || '').trim().toUpperCase();
  return !_normalizeSyncCode(t?.code || '') && (type === 'TDF' || type === '펀드' || type === 'FUND');
}

function isPinnedRestoreTradeMasterComplete(trades, codes) {
  if (!Array.isArray(trades) || !Array.isArray(codes)) return false;
  const serverByCode = new Map(), serverByName = new Map();
  // Every coded master row MUST have one unambiguous identity. A forEach
  // callback return cannot signal a conflict to its enclosing validator.
  for (const item of codes) {
    const code = _normalizeSyncCode(item?.code || '');
    const name = String(item?.name || '').trim();
    if (!code || !name) continue;
    if (serverByCode.has(code) || serverByName.has(name)) return false;
    serverByCode.set(code, name);
    serverByName.set(name, code);
  }
  return trades.every(t => {
    const name = String(t?.name || '').trim();
    if (!name || !t.tradeType || !t.date) return false;
    if (isCodeLessDirectFundTrade(t)) return true;
    const code = _normalizeSyncCode(t.code || '');
    return code ? serverByCode.get(code) === name : serverByName.has(name);
  });
}

/**
 * Validate ALL payloads against a master pinned to this Bootstrap response
 * before the first holdings, trades, or settings write on authoritative restore.
 */
function isPinnedRestorePortfolioMasterComplete(trades, holdings, directFunds, codes) {
  if (!Array.isArray(trades) || !Array.isArray(holdings) || !Array.isArray(codes)
      || !directFunds || typeof directFunds !== 'object' || Array.isArray(directFunds)) return false;
  if (!isPinnedRestoreTradeMasterComplete(trades, codes)) return false;
  const codedByCode = new Map(), codedNames = new Set(), codeLessFunds = new Set();
  const fundTypes = new Set(['TDF', '펀드', 'FUND']);
  codes.forEach(item => {
    const name = String(item?.name || '').trim();
    const code = _normalizeSyncCode(item?.code || '');
    if (!name) return;
    if (code) {
      codedByCode.set(code, name);
      codedNames.add(name);
    } else if (fundTypes.has(String(item?.type || item?.assetType || '').trim().toUpperCase())) {
      codeLessFunds.add(name);
    }
  });
  const validHolding = h => {
    if (!h || typeof h !== 'object') return false;
    const name = String(h.name || '').trim();
    const code = _normalizeSyncCode(h.code || '');
    if (!name) return false;
    if (code) return codedByCode.get(code) === name;
    const type = String(h.assetType || h.type || '').trim().toUpperCase();
    return fundTypes.has(type) ? codeLessFunds.has(name) : codedNames.has(name);
  };
  return trades.every(t => !isCodeLessDirectFundTrade(t)
      || codeLessFunds.has(String(t.name || '').trim()))
    && holdings.every(validHolding)
    && Object.entries(directFunds).every(([name, fd]) => {
      const type = String(fd?.type || '').trim().toUpperCase();
      return !!String(name).trim() && fd && typeof fd === 'object' && !Array.isArray(fd)
        && fundTypes.has(type) && codeLessFunds.has(String(name).trim());
    });
}


// Recovery of a new code whose normal syncCodes POST failed. Provenance must be
// supplied by the SAME remote Settings or by an explicit stock-management edit
// journal recorded while that target's bootstrap was previously successful.
// Never use unproven EDITABLE_PRICES as an authority to add codes to a sheet.
async function recoverPinnedMissingPortfolioCodes(options) {
  const targetUrl = String(options?.targetUrl || '').trim();
  const generation = options?.generation;
  const masterCodes = options?.masterCodes;
  const dirty = options?.dirty;
  if (!targetUrl || !Array.isArray(masterCodes) || !dirty
      || typeof isGsheetConnectionCurrent !== 'function'
      || !isGsheetConnectionCurrent(targetUrl, generation)) return masterCodes;
  const refs = [
    ...(Array.isArray(dirty.trades) ? dirty.trades : []),
    ...(Array.isArray(dirty.holdings) ? dirty.holdings : [])
  ].map(row => ({ name:String(row?.name || '').trim(), code:_normalizeSyncCode(row?.code || '') }))
    .filter(row => row.code);
  const existingByCode = new Map(), existingByName = new Map();
  for (const item of masterCodes) {
    const code = _normalizeSyncCode(item?.code || '');
    const name = String(item?.name || '').trim();
    if (!code || !name) continue;
    if (existingByCode.has(code) && existingByCode.get(code) !== name) return masterCodes;
    if (existingByName.has(name) && existingByName.get(name) !== code) return masterCodes;
    existingByCode.set(code, name);
    existingByName.set(name, code);
  }
  const remoteEntries = Array.isArray(options?.remoteSettings?.EDITABLE_PRICES)
    ? options.remoteSettings.EDITABLE_PRICES : [];
  const trustedLocal = typeof _getSameTargetLocalCodeAdditions === 'function'
    ? _getSameTargetLocalCodeAdditions(targetUrl, options?.expectedSourceId) : [];
  // Only an explicit local NEW registration may authorize append. A rename
  // journal is proof of a replacement, never authorization to resurrect a
  // deleted old identity or append an already committed new pair.
  const proven = [...remoteEntries, ...trustedLocal.filter(entry => !entry.replaces)];
  const additions = new Map();
  for (const row of refs) {
    if (!row.name) return masterCodes;
    if (existingByCode.has(row.code) || existingByName.has(row.name)) {
      // A known code with the wrong name (or vice versa) is not a new asset.
      if (existingByCode.get(row.code) !== row.name
          || existingByName.get(row.name) !== row.code) return masterCodes;
      continue;
    }
    const candidate = proven.find(ep =>
      String(ep?.name || '').trim() === row.name
      && _normalizeSyncCode(ep?.code || '') === row.code);
    if (!candidate) return masterCodes;
    if ([...additions.values()].some(e => e.name === row.name && e.code !== row.code
      || e.code === row.code && e.name !== row.name)) return masterCodes;
    additions.set(row.code, {
      name:row.name, code:row.code,
      type:String(candidate.assetType || candidate.type || '주식'),
      sector:String(candidate.sector || '기타'),
      currency:String(candidate.currency || 'KRW').toUpperCase(),
      market:String(candidate.market || '').toUpperCase()
    });
  }
  // A stock-management addition may not yet have any trades or holdings.
  // Its code still must be recoverable after reload if syncCodes failed.
  // Only explicit same-target registration evidence (not arbitrary browser
  // editable prices or unrelated server Settings) authorizes code-only repair.
  for (const entry of trustedLocal) {
    if (entry?.replaces) continue; // Always repair full-pair migration first.
    const code = _normalizeSyncCode(entry?.code || '');
    const name = String(entry?.name || '').trim();
    if (!name || !code) continue;
    if (existingByCode.get(code) === name) {
      // Code may be committed while its Settings write is still missing.
      // Bootstrap stages/settles the durable NEW-asset journal before retiring.
      continue;
    }
    // Any collision belongs to a human reconciliation, not auto-recovery.
    if (existingByCode.has(code) || existingByName.has(name)) continue;
    if (additions.has(code) && additions.get(code).name !== name) return masterCodes;
    if ([...additions.values()].some(e => e.name === name && e.code !== code)) return masterCodes;
    if (!additions.has(code)) additions.set(code, {
      name, code,
      type:String(entry.assetType || entry.type || '주식'),
      sector:String(entry.sector || '기타'),
      currency:String(entry.currency || 'KRW').toUpperCase(),
      market:String(entry.market || '').toUpperCase()
    });
  }
  if (!additions.size) return masterCodes;
  const proposed = [...masterCodes, ...additions.values()];
  if (!isPinnedRestorePortfolioMasterComplete(
      dirty.trades, dirty.holdings, dirty.fundDirect, proposed)) return masterCodes;
  if (!isGsheetConnectionCurrent(targetUrl, generation)) return null;
  // Atomic compare-and-append on GAS under the SAME ScriptLock used by
  // ordinary syncCodes. Unlike syncCodes, this action cannot rename an
  // existing code or overwrite an existing name, even if another tab writes
  // between getBootstrap and this request.
  const response = await requestGsheetFormJson('syncCodesAppendOnly', {
    codes:JSON.stringify(Object.fromEntries([...additions.values()].map(item => [
      item.name, { code:item.code, type:item.type, sector:item.sector,
        currency:item.currency, market:item.market }
    ]))),
    expectedCodes:JSON.stringify(masterCodes.filter(item => _normalizeSyncCode(item?.code || ''))),
    expectedSourceId:String(options?.expectedSourceId || '')
  }, {timeoutMs:20000,retry:0,targetUrl});
  if (response?.status !== 'ok' || !isGsheetConnectionCurrent(targetUrl, generation)) return null;
  // An ACK is insufficient: read the exact target again and prove identity.
  const checked = await requestGsheetActionJson('getCodeList', {}, {
    targetUrl, timeoutMs:15000, retry:1, preserveError:true
  });
  if (!isGsheetConnectionCurrent(targetUrl, generation)
      || checked?.status !== 'ok' || !Array.isArray(checked.codes)
      || !options?.expectedSourceId || checked.codeMasterSourceId !== options.expectedSourceId) return null;
  const actualByCode = new Map();
  for (const item of checked.codes) {
    const code = _normalizeSyncCode(item?.code || '');
    const name = String(item?.name || '').trim();
    if (code && name) {
      if (actualByCode.has(code) && actualByCode.get(code) !== name) return null;
      actualByCode.set(code, name);
    }
  }
  for (const [code,name] of existingByCode) {
    if (actualByCode.get(code) !== name) return null;
  }
  for (const item of additions.values()) {
    if (actualByCode.get(item.code) !== item.name) return null;
  }
  const verified = [
    ...checked.codes,
    ...masterCodes.filter(item => !_normalizeSyncCode(item?.code || ''))
  ];
  if (!isPinnedRestorePortfolioMasterComplete(
      dirty.trades, dirty.holdings, dirty.fundDirect, verified)) return null;
  // Append-only GAS writes only Codes, not EDITABLE_PRICES. Durably
  // stage same-source journal as Settings repair debt. Bootstrap must settle
  // Settings-only CAS and read back BOTH stores before clearing the journal.
  if (typeof stageConfirmedSameTargetCodeReplacementRepairs !== 'function'
      || !stageConfirmedSameTargetCodeReplacementRepairs(targetUrl,
        String(options?.expectedSourceId || ''),checked.codes)) return null;
  return verified;
}

// ★ v8.2 — 거래이력 GSheet 동기화 (backfillMonth 소급 계산용)
async function syncTradesToGsheet(options) {
  const targetUrl = String(options?.targetUrl || GSHEET_API_URL || '').trim();
  if (!targetUrl) return null;
  const allowEmpty = options?.allowEmpty === true;
  const generation = Number.isInteger(options?.generation) ? options.generation : null;
  if (!isGsheetPortfolioWriteReady({
    targetUrl,
    generation,
    allowDuringRestore: options?.allowDuringRestore === true
  })) return null;
  const rebuildFrom = allowEmpty ? String(options?.rebuildFrom || '').trim() : '';
  const hasTradesOverride = Array.isArray(options?.tradesOverride);
  // 재시도/복구 경로는 호출 직전에 캡처한 payload를 사용할 수 있습니다.
  // 빈 override는 아래 allowEmpty 가드 때문에 일반 동기화에서 원격 삭제 권한이 되지 않습니다.
  const sourceTrades = hasTradesOverride ? options.tradesOverride : rawTrades;
  // 초기 부트스트랩 실패/미완료로 거래가 비어 있는 상태에서는 원격 원장을 절대 비우지 않습니다.
  // 확인된 마지막 거래 삭제 경로가 전달한 1회성 allowEmpty만 예외입니다.
  if (sourceTrades.length === 0 && !allowEmpty) return;
  try {
    // Bootstrap's code list belongs to the same authenticated connection and
    // is available BEFORE EDITABLE_PRICES is restored. A pending trade retry
    // must not treat a complete server master as missing merely because the
    // browser's in-memory master has not yet been applied.
    const restoreMaster = options?.allowDuringRestore === true
      && Array.isArray(options?.masterCodesOverride) ? options.masterCodesOverride : null;
    const serverByCode = new Map(), serverByName = new Map();
    (restoreMaster || []).forEach(item => {
      const code = _normalizeSyncCode(item?.code || '');
      const name = String(item?.name || '').trim();
      const type = String(item?.type || item?.assetType || '').trim().toUpperCase();
      // Only code-less funds/TDFs from this same Bootstrap settings qualify.
      // Other code-less objects must never authorize trading-ledger rewrites.
      if (!name || (!code && !['TDF', '펀드', 'FUND'].includes(type))) return;
      if (code) serverByCode.set(code, item);
      if (!serverByName.has(name)) serverByName.set(name, item);
    });
    const unmatchedTrades = [];
    const trades = sourceTrades
      .filter(t => t.name && t.tradeType && t.date)
      .map(t => {
        const tCode = _normalizeSyncCode(t.code || '');
        const epByCode = tCode ? getEPByCode(tCode) : null;
        const epByName = getEP(t.name);
        const isDirectFund = !!restoreMaster && isCodeLessDirectFundTrade(t);
        // A known server code/name is a valid restoration match even if the
        // local master is still empty. Local canonical data wins when present.
        // A supplied but unknown code must never be silently reassigned by
        // a coincidentally matching name. Only code-less trades use name lookup.
        const remote = isDirectFund ? null
          : ((tCode ? serverByCode.get(tCode) : null)
            || (!tCode ? serverByName.get(String(t.name || '').trim()) : null));
        // During an authoritative retry the browser's local master may
        // belong to the previous connection. Never let that local value
        // override a code verified from this connection's Bootstrap result.
        const ep = restoreMaster ? null : (epByCode || epByName);
        if (!ep && !remote && !isDirectFund) {
          unmatchedTrades.push({ date: t.date || '', name: t.name || '', code: tCode || '' });
        }
        // Do not import a stale browser STOCK_CODE into legitimate code-less
        // fund trades, even when a code-bearing stock shares the same name.
        const baseCode = isDirectFund ? ''
          : (ep?.code || remote?.code || STOCK_CODE[ep?.name || t.name] || '');
        const code = isDirectFund ? '' : _normalizeSyncCode(baseCode || t.code || '');
        return {
          id:        t.id || '',
          date:      t.date,
          tradeType: t.tradeType,
          acct:      t.acct      || '',
          name:      isDirectFund ? t.name : (ep?.name || remote?.name || t.name),
          code:      code,
          qty:       t.qty       || 0,
          price:     t.price     || 0,
          assetType: isDirectFund ? (t.assetType || t.type || '펀드')
            : getEPType(ep, remote?.type || t.assetType || '주식'),
          memo:      t.memo      || '',
          tradeFxSchemaVersion: 1,
          ratio:     t.ratio || 0,
          fractionalCash: t.fractionalCash || 0,
          ...(t.priceRaw != null && t.priceRaw !== ''
             ? {priceRaw: t.priceRaw} : {}),
          ...(t.fxRateAtBuy != null && t.fxRateAtBuy !== ''
             ? {fxRateAtBuy: t.fxRateAtBuy} : {}),
        };
      });
    // Never persist a truncated dirty ledger during authoritative restore:
    // filtering even one malformed row would silently erase that transaction.
    if (restoreMaster && trades.length !== sourceTrades.length) {
      _syncWarn('[거래이력 동기화] 복원 원장 유효성 부족 · 서버 저장 보류');
      return { status:'error', errorCode:'RESTORE_TRADE_PAYLOAD_INCOMPLETE', saveState:'failed' };
    }
    // 유효한 원본 거래가 있는데 필터 결과만 0건인 경우와 권한 없는 빈 상태는 전체 삭제를 막습니다.
    if (trades.length === 0 && (sourceTrades.length > 0 || !allowEmpty)) return;
    // A master supplied by this very Bootstrap is authoritative for the retry.
    // Unknown transactions must not be silently committed to the server. Keep
    // the dirty payload for a later recovery; other callers preserve their
    // previous unmatched-warning behavior.
    if (restoreMaster && unmatchedTrades.length) {
      _syncWarn('[거래이력 동기화] 서버 기초정보 확인 실패 · 저장 보류:',
        unmatchedTrades.map(t => ({ name:t.name, code:t.code })));
      return { status:'error', errorCode:'RESTORE_MASTER_UNMATCHED', saveState:'failed' };
    }
    if (unmatchedTrades.length > 0) {
      const uniq = Array.from(new Set(unmatchedTrades.map(t => `${t.name}|${t.code}`)));
      _syncWarn('[거래이력 동기화] 기초정보 미매칭 거래 포함:', unmatchedTrades);
      if (typeof showToast === 'function') {
        showToast(`⚠️ 기초정보 미매칭 거래 ${uniq.length}건 포함 (동기화 전 기초정보 점검 권장)`, 'warn');
      }
      syncIssuesToGsheet('syncTradesToGsheet', unmatchedTrades, {
        targetUrl,
        generation,
        allowDuringRestore: options?.allowDuringRestore === true
      }).catch(()=>{});
    }

    // v2 stays completely inactive on the approved GAS 9.284 endpoint.
    // Activate only when the SAME Bootstrap supplied 14-column IDs and
    // revision, with exact URL + generation provenance.
    const v2Generation=Number.isInteger(generation)?generation:
      (typeof getGsheetConnectionGeneration==='function'
        ?getGsheetConnectionGeneration():-1);
    let v2Baseline=_tradeV2PinnedBaseline(targetUrl,v2Generation);
    if(window._tradeLedgerV2RequiredTargets?.[targetUrl]===true && !v2Baseline)
      return {status:'error',errorCode:'TRADE_V2_BASELINE_REQUIRED',
        saveState:'failed'};
    if(v2Baseline){
      const recovered=await _preflightTradeV2Receipt(
        targetUrl,v2Generation,v2Baseline);
      if(!recovered.ok)return {status:'error',
        errorCode:recovered.errorCode,saveState:'partial',
        followupRequired:true};
      v2Baseline=recovered.baseline;
      // A filtered/malformed local ledger must not become an implicit delete.
      if(trades.length!==sourceTrades.length)
        return {status:'error',errorCode:'TRADE_V2_TRUNCATED_LOCAL_LEDGER',
          saveState:'failed'};
      // A read-only recovery may consume old deletion IDs in the durable
      // journal *within this very call*. Never reuse the options array
      // captured before that recovery.
      const latestDirty=typeof _getPortfolioRemoteDirty==='function'
        ?_getPortfolioRemoteDirty():null;
      const idsFromJournal=options?.recoveryWrite===true
        &&latestDirty?.target===targetUrl
        &&Array.isArray(latestDirty.tradeV2DeleteIds)
        ?latestDirty.tradeV2DeleteIds:null;
      const pendingIds=idsFromJournal||
        (Array.isArray(options?.tradeV2DeleteIds)?options.tradeV2DeleteIds:
          (allowEmpty&&trades.length===0
            ?v2Baseline.trades.map(t=>String(t.id)):[]));
      const recoveredDeletes=new Set(recovered.consumedDeleteIds||[]);
      const declaredDeleteIds=pendingIds.filter(id=>
        !recoveredDeletes.has(String(id)));
      let contract;
      try{
        contract=await _prepareTradeV2SyncContract(
          v2Baseline,trades,declaredDeleteIds);
      }catch(err){
        const code=String(err?.message||'TRADE_V2_LOCAL_CONTRACT_FAILED');
        _syncWarn('[거래 v2] 쓰기 전 검증 실패:',code);
        return {status:'error',errorCode:code,saveState:'failed'};
      }
      const targetRevision=contract.targetRevision;
      const {targetRevision:ignoreComputed,...request}=contract;
      const response=await _requestPortfolioRecoveryWrite('syncTradesV2',{
        ...request,explicitEmpty:allowEmpty?'1':'',rebuildFrom
      },{
        targetUrl,generation:v2Generation,
        recoveryScope:'trade-v2:'+v2Baseline.revision,
        timeoutMs:60000,retry:0,preserveError:true
      });
      if(response?.status!=='ok'||response.receiptState!=='COMPLETE'){
        _syncWarn('[거래 v2] 영수증 확정 전 추가 쓰기 차단:',
          response?.errorCode||'SYNC_RECEIPT_UNCONFIRMED');
        return response||{status:'error',errorCode:'TRADE_V2_RECEIPT_UNAVAILABLE',
          saveState:'partial',followupRequired:true};
      }
      // An ACK or read-only receipt alone is not enough to advance the
      // browser baseline. Re-fetch the exact financial ledger after saving.
      const verified=await requestGsheetActionJson('getTrades',{},{
        targetUrl,timeoutMs:20000,retry:0,preserveError:true
      });
      const connectionOk=typeof isGsheetConnectionCurrent!=='function'
        ||isGsheetConnectionCurrent(targetUrl,v2Generation);
      if(!connectionOk||verified?.status!=='ok'
          ||verified.tradeLedgerProtocolVersion!==2
          ||verified.ledgerRevision!==targetRevision
          ||!Array.isArray(verified.trades)
          ||verified.trades.length!==trades.length
          ||verified.trades.some(t=>!t?.id)){
        return {status:'error',errorCode:'TRADE_V2_READBACK_UNVERIFIED',
          saveState:'partial',followupRequired:true};
      }
      let readbackDigest;
      try {
        readbackDigest=await _tradeV2BrowserSha256(
          verified.trades.slice().sort((a,b)=>
            String(a.date||'').localeCompare(String(b.date||'')))
            .map(_tradeV2BrowserCanonical));
      }catch(ignore){
        return {status:'error',errorCode:'TRADE_V2_READBACK_INVALID',
          saveState:'partial',followupRequired:true};
      }
      if(readbackDigest!==targetRevision)
        return {status:'error',errorCode:'TRADE_V2_READBACK_HASH_MISMATCH',
          saveState:'partial',followupRequired:true};
      if(typeof isGsheetConnectionCurrent==='function'
          &&!isGsheetConnectionCurrent(targetUrl,v2Generation))
        return {status:'error',errorCode:'TRADE_V2_CONNECTION_CHANGED',
          saveState:'partial',followupRequired:true};
      // The trading ledger is already verified on the server. Persist the
      // new preimage and consume acknowledged deletion IDs BEFORE returning
      // to a caller that may still fail in its Holdings/Settings step.
      if(typeof _acknowledgePortfolioTradeV2Sync==='function' &&
          !_acknowledgePortfolioTradeV2Sync(targetUrl,v2Baseline,{
            revision:targetRevision,trades:verified.trades
          }))
        return {status:'error',errorCode:'TRADE_V2_DIRTY_ACK_PERSIST_FAILED',
          saveState:'partial',followupRequired:true};
      // Journal ACK has already advanced durably. Update in-memory
      // baseline BEFORE writing the terminal marker, so a one-off marker
      // failure cannot strand a stale in-memory preimage and double-ACK.
      window._tradeLedgerV2BaselineTargets={
        ...(window._tradeLedgerV2BaselineTargets||{}),
        [targetUrl]:{...v2Baseline,revision:targetRevision,
          trades:verified.trades.map(t=>({...t}))}
      };
      if(!_markTradeV2ReadbackConfirmed_(targetUrl,{
          ...request,explicitEmpty:allowEmpty?'1':'',rebuildFrom
        },targetRevision))
        return {status:'error',
          errorCode:'TRADE_V2_READBACK_RECEIPT_PERSIST_FAILED',
          saveState:'partial',followupRequired:true};
      return {...response,saveState:'success',
        tradeLedgerProtocolVersion:2,tradeFxMetadataVersion:1,
        ledgerRevision:targetRevision};
    }

    // Older GAS versions silently discard the foreign currency/unit-price
    // fields. Never send such a ledger to an endpoint that did not explicitly
    // advertise 13-column round-trip support on THIS exact connection.
    const hasFxMetadata = trades.some(t =>
      t.priceRaw !== undefined || t.fxRateAtBuy !== undefined);
    if (hasFxMetadata && !_hasTradeFxMetadataProtocol(targetUrl)) {
      _syncWarn('[거래이력 동기화] 서버의 외화원단가·매입환율 보존 지원 미확인, 원본 덮어쓰기 차단');
      if (typeof showToast === 'function')
        showToast('외화 거래 원단가·매입환율 서버 보존 미확인 · 거래 저장을 보류했습니다.', 'warn', 7000);
      return {status:'error', errorCode:'TRADE_FX_METADATA_UNSUPPORTED',saveState:'failed'};
    }
    const writeTrades = options?.recoveryWrite === true && _hasPortfolioReceiptProtocol(targetUrl)
      ? _requestPortfolioRecoveryWrite : requestGsheetFormJson;
    const data = await writeTrades(
      'syncTrades',
      {
        data: JSON.stringify(trades),
        explicitEmpty: allowEmpty ? '1' : '',
        rebuildFrom
      },
      { timeoutMs: options?.allowDuringRestore === true ? 60000 : 30000, retry: options?.allowDuringRestore === true ? 0 : 1, targetUrl, generation, recoveryScope: options?.recoveryScope, preserveError: true }
    );
    if (!data) { _syncWarn('[거래이력 동기화] 네트워크 오류'); return; }
    if (data.status === 'ok') {
      _syncWarn('[거래이력 동기화] ✅', data.synced + '건');
      return data;
    }
    if (data.saveState === 'partial') {
      const range = data.affectedTo ? `${data.affectedFrom || '-'} ~ ${data.affectedTo}` : (data.affectedFrom || '-');
      const message = `일부 반영: 거래원장은 저장됐지만 과거 평가 재계산이 완료되지 않았습니다 · 영향기간 ${range}`;
      _syncWarn('[거래이력 동기화]', message, data);
      if (typeof showToast === 'function') showToast(message, 'warn', 7000);
      return data;
    }
    const message = data.message || '거래이력 저장 실패';
    _syncWarn('[거래이력 동기화]', message, data);
    if (typeof showToast === 'function') showToast(message, 'warn', 7000);
    return data;
  } catch(e) {
    _syncWarn('[거래이력 동기화]', e.message);
    return null;
  }
}

async function lookupOfficialStockByCode(code) {
  if (!code) return null;
  const trimCode = _normalizeSyncCode(code);
  if (!trimCode || !GSHEET_API_URL) return null;
  if (!window.GAS_API_KEY_STATUS?.publicDataApiKeyConfigured) return null;
  try {
    const data = await requestGsheetActionJson('name', { code: trimCode }, { timeoutMs: 8000, retry: 1 });
    if (!data || data.status === 'error') return null;
    const name = String(data.officialName || data.name || '').trim();
    if (!name) return null;
    return {
      code: trimCode,
      name,
      officialName: String(data.officialName || name).trim(),
      crno: String(data.crno || '').trim(),
      market: String(data.market || '').trim(),
      source: String(data.source || '').trim(),
    };
  } catch(e) { return null; }
}

async function lookupNameByCode(code) {
  if (!code) return '';
  const trimCode = _normalizeSyncCode(code);
  // 1. EDITABLE_PRICES 역방향 검색 (최우선)
  const epItem = getEPByCode(trimCode);
  if (epItem) return epItem.name;
  // 2. 로컬 STOCK_CODE 역방향 검색
  const localEntry = Object.entries(STOCK_CODE).find(([n,c]) => _normalizeSyncCode(c) === trimCode);
  if (localEntry) return localEntry[0];
  // 3. GSheet 캐시 검색
  const gItem = _gsheetCodeList.find(item => item.code === trimCode);
  if (gItem) return gItem.name;
  // 4. GSheet API 조회 (공공데이터 KRX상장종목정보 우선, GOOGLEFINANCE fallback)
  if (!GSHEET_API_URL) return '';
  try {
    const params = { code: trimCode };
    if (typeof getPublicDataApiKey === 'function') {
      const key = getPublicDataApiKey();
      if (key) params.serviceKey = key;
    }
    const data = await requestGsheetActionJson('name', params, { timeoutMs: 8000, retry: 1 });
    if (!data || data.status === 'error') return '';
    return data.name || data.officialName || '';
  } catch(e) { return ''; }
}

function getKrxAuthKey() {
  // All server-side API credentials live in GAS Script Properties; never in localStorage.
  return '';
}

// KST previous weekday is a suggestion only. KRX holiday dates are editable.
function getDefaultKrxProbeDate(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now).map(p => [p.type, p.value]));
  const current = Date.parse(parts.year + '-' + parts.month + '-' + parts.day + 'T00:00:00Z');
  for(let i=1;i<=7;i++) {
    const d=new Date(current-i*86400000);
    if(d.getUTCDay()!==0&&d.getUTCDay()!==6)return d.toISOString().slice(0,10);
  }
  return '';
}

function _setGASKeyConfigured(type, configured) {
  const current=window.GAS_API_KEY_STATUS||{};
  window.GAS_API_KEY_STATUS={...current,[type]:configured===true};
  const badge=$el(type==='krxAuthKeyConfigured'?'krxConfiguredBadge':'publicDataConfiguredBadge');
  if(badge) {
    badge.textContent=configured?'키 저장됨 (GAS)':'키 미설정 (GAS)';
    badge.style.color=configured?'var(--green-lt)':'var(--amber)';
  }
  if(type==='krxAuthKeyConfigured') {
    const source=$el('krxSourceStatus');
    if(source)source.textContent='실제 조회: 미확인 · 마지막 확인: 없음 · 원천: GAS → KRX 공식 API';
  }
}

async function saveKrxAuthKeyFromUI() {
  const input=$el('krxAuthKeyInput');
  const key=String(input?.value||'').trim();
  const status=$el('krxAuthKeyStatus');
  const inform=(message,ok)=>{if(status){status.textContent=message;status.style.color=ok?'var(--green-lt)':'var(--amber)';}};
  if(!key||key==='-') {
    inform('빈 입력은 저장하거나 삭제하지 않습니다. 삭제하려면 별도 삭제 버튼을 사용하세요.',false);
    return false;
  }
  if(!GSHEET_API_URL||typeof requestGsheetFormJson!=='function') {
    inform('GAS 연결 확인 후 저장할 수 있습니다.',false);return false;
  }
  inform('KRX 인증키를 GAS에 저장 중…',true);
  const target=String(GSHEET_API_URL);
  const data=await requestGsheetFormJson('saveKrxAuthKey',{key},{timeoutMs:10000,retry:0});
  if(target!==String(GSHEET_API_URL)) {
    inform('GAS 연결이 변경되어 응답을 적용하지 않았습니다.',false);return false;
  }
  if(data?.status==='ok'&&data.saved===true&&data.cleared===false) {
    if(input)input.value='';
    if(typeof lsRemove==='function')lsRemove('krx_auth_key');
    window.__PF_KRX_SOURCE_CHECK=null;
    _setGASKeyConfigured('krxAuthKeyConfigured',true);
    inform('GAS 키 저장됨 · 실제 KRX API 조회는 아래 연결 진단으로 확인하세요.',true);
    if(typeof showToast==='function')showToast('KRX 키를 GAS에 저장했습니다','ok');
    return true;
  }
  inform('GAS 저장 미확인 · 기존 키 상태를 변경하지 않았습니다.',false);
  return false;
}

async function clearKrxAuthKeyFromUI() {
  const status=$el('krxAuthKeyStatus');
  if(typeof window.confirm!=='function'
      ||!window.confirm('GAS에 저장된 KRX 인증키를 삭제하시겠습니까? GitHub Secrets는 삭제되지 않습니다.'))return false;
  if(!GSHEET_API_URL||typeof requestGsheetFormJson!=='function') {
    if(status)status.textContent='GAS 연결 확인 후 삭제할 수 있습니다.';return false;
  }
  const target=String(GSHEET_API_URL);
  // The legacy GAS API uses "-" as an explicit removal marker. Never send it
  // from the regular save action; this path requires a separate button+confirm.
  const data=await requestGsheetFormJson('saveKrxAuthKey',{key:'-'},{timeoutMs:10000,retry:0});
  if(target!==String(GSHEET_API_URL))return false;
  if(data?.status==='ok'&&data.cleared===true&&data.saved===false) {
    window.__PF_KRX_SOURCE_CHECK=null;
    _setGASKeyConfigured('krxAuthKeyConfigured',false);
    if(status)status.textContent='GAS의 KRX 키를 삭제했습니다. GitHub Secrets는 그대로 유지됩니다.';
    if(typeof showToast==='function')showToast('GAS KRX 키 삭제 완료','warn');
    return true;
  }
  if(status)status.textContent='GAS 키 삭제 실패 · 기존 설정 유지';
  return false;
}

async function diagnoseKrxSourceFromUI() {
  const status=$el('krxSourceStatus');
  const date=String($el('krxProbeDate')?.value||'').trim();
  const setStatus=(message,ok)=>{if(status){status.textContent=message;status.style.color=ok?'var(--green-lt)':'var(--amber)';}};
  const parsedDate=Date.parse(date+'T00:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)
    ||!Number.isFinite(parsedDate)
    ||new Date(parsedDate).toISOString().slice(0,10)!==date) {
    setStatus('조회할 KRX 거래일을 선택하세요.',false);return null;
  }
  if(!GSHEET_API_URL||typeof requestGsheetActionJson!=='function') {
    setStatus('GAS 웹앱이 먼저 연결되어야 합니다.',false);return null;
  }
  const url=String(GSHEET_API_URL);
  const generation=typeof getGsheetConnectionGeneration==='function'
    ?getGsheetConnectionGeneration():null;
  setStatus(date+' 공식 정규장 자료를 GAS에서 읽기 전용 조회 중…',true);
  let data;
  try{
    data=await requestGsheetActionJson('getKrxSourceDiagnostics',{date},
      {timeoutMs:35000,retry:0,preserveError:true});
  }catch{data=null;}
  if(url!==String(GSHEET_API_URL)
     ||(generation!==null&&generation!==getGsheetConnectionGeneration())) {
    setStatus('연결이 변경되어 조회 결과를 폐기했습니다.',false);return null;
  }
  const checkedAt=new Intl.DateTimeFormat('ko-KR',{
    timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hour12:false
  }).format(new Date());
  const markets=Array.isArray(data?.markets)?data.markets:[];
  const validMarkets=['KOSPI','KOSDAQ','ETF'];
  const confirmed=markets.filter(x=>validMarkets.includes(x?.market)
    &&x.httpStatus===200&&x.parseStatus==='ROWS'
    &&Number.isSafeInteger(x.exactDateRows)&&x.exactDateRows>0);
  const all=confirmed.length===3;
  const partial=confirmed.length>0&&!all;
  const configured=data?.keyConfigured===true;
  const validResponse=data?.status==='ok'&&data.requestedDate===date
    &&configured&&markets.length===3&&new Set(markets.map(x=>x.market)).size===3;
  const healthy=validResponse&&all;
  const summary=healthy
    ?'GAS → KRX 공식 API 조회 확인 (3/3 시장)'
    :validResponse&&partial
    ?'일부 확인 ('+confirmed.length+'/3 시장) · 누락 시장 점검 필요'
    :configured?'GAS 키는 있으나 공식 일봉 조회 미확인':'GAS 인증키 또는 진단 응답 미확인';
  window.__PF_KRX_SOURCE_CHECK={
    url,sourceDate:date,checkedAt,verified:healthy,summary
  };
  setStatus(summary+' · 거래일 '+date+' · 확인 '+checkedAt+' KST',healthy);
  return window.__PF_KRX_SOURCE_CHECK;
}

async function saveNhConfigFromUI() {
  const target = $el('nhConfigStatus');
  const key = String($el('nhAppKeyInput')?.value || '').trim();
  const secret = String($el('nhAppSecretInput')?.value || '').trim();
  if (!key || !secret) { if (target) target.textContent = 'NH App Key와 App Secret을 모두 입력해주세요.'; return; }
  if (target) target.textContent = 'NH 연결 및 현재가 조회 중…';
  try {
    const data = await requestGsheetFormJson('saveNhConfig', { data: JSON.stringify({ key, secret }) }, { timeoutMs: 90000, retry: 0 });
    if (!data || data.status !== 'ok' || !data.nh?.enabled) throw new Error(data?.message || 'NH 전환 미확인');
    window.GAS_API_KEY_STATUS = { ...(window.GAS_API_KEY_STATUS || {}), nh: data.nh };
    if (target) target.textContent = 'NH 운영 연결 완료. 가격을 갱신해주세요.';
  } catch (error) {
    if (target) target.textContent = 'NH 연결 실패: ' + (error.message || '응답 오류');
  } finally {
    if ($el('nhAppKeyInput')) $el('nhAppKeyInput').value = '';
    if ($el('nhAppSecretInput')) $el('nhAppSecretInput').value = '';
  }
}

// Only genuine dated NH regular closes qualify for a numeric confirmation.
function _formatNhVerifiedCloseSample(code,row) {
  const date=String(row?.usedDate||row?.marketDate||'');
  const source=String(row?.source||''),currency=String(row?.currency||''),price=Number(row?.price);
  if(!row||!Number.isFinite(price)||price<=0||!/^\d{4}-\d{2}-\d{2}$/.test(date)
    ||row.marketDate!==date||row.usedDate!==date||row.priceType!=='REGULAR_CLOSE'
    ||row.status!=='CONFIRMED'||source!=='NH_REGULAR_CLOSE'
    ||!['KRW','USD'].includes(currency))return code+' NH 확정종가 미확보';
  return code+' '+price.toLocaleString('ko-KR',{maximumFractionDigits:4})+' '+currency+' · '+date+' · NH 정규장';
}

async function diagnoseNhFromUI() {
  const target=$el('nhConfigStatus');
  if(target)target.textContent='NH 한국·미국 연결 확인 중…';
  try {
    const data=await requestGsheetFormJson('diagnoseNhMarketData',{}, {timeoutMs:90000,retry:0});
    if(data?.status!=='ok'||data.readOnly!==true||data.provider!=='NH')
      throw new Error(data?.message||'NH 진단 응답 오류');
    const lines=[
      data.quotesConnected?'NH 한국·미국 현재가 표본 연결':'NH 현재가 표본 일부 미확인',
      _formatNhVerifiedCloseSample('005930',data.closes?.['005930']),
      _formatNhVerifiedCloseSample('AAPL',data.closes?.AAPL),
      data.closeSampleComplete?'정규장 종가 표본 2/2 확보':'정규장 종가 표본 전체 미확인',
      '읽기 전용 표본 진단 · 전체 보유종목 및 평가손익 검증과 별개'
    ];
    if(target){target.textContent=lines.join('\n');target.style.whiteSpace='pre-line';}
  }catch(error){if(target)target.textContent='NH 연결 미확인: '+(error.message||'응답 오류');}
}
