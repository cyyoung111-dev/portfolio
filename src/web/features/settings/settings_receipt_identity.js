// Rebuild the GAS receipt identity from the original attempted request, never
// from the current ledger. This has no network, repair, or storage-write path.
async function _portfolioReceiptIdentityOne_(readGroup) {
  const fail = state => ({state});
  const select = () => Object.values(readGroup() || {})
    .filter(r => r?.attempted === true && r.completed !== true);
  const first = select();
  if (first.length !== 1) return fail(first.length ? 'MULTIPLE' : 'MISSING');
  const {action:kind,id:operationId,params:p} = first[0];
  const kinds = ['syncTradesV2','syncTrades','syncHoldings'];
  if (!kinds.includes(kind) || typeof operationId !== 'string'
      || !/^[A-Za-z0-9_-]{16,100}$/.test(operationId)
      || typeof p?.data !== 'string' || p.data.length > 5000000) return fail('INVALID');
  const date = s => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s+'T00:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0,10) === s;
  };
  try {
    const original = JSON.stringify(first[0]);
    const rows = JSON.parse(p.data);
    if (!Array.isArray(rows) || rows.length > 10000 || rows.some(r => !r || typeof r !== 'object'
        || Array.isArray(r) || (kind !== 'syncHoldings' && !date(r.date)))) return fail('INVALID');
    if ((p.rebuildFrom && !date(p.rebuildFrom)) || (p.explicitEmpty && p.explicitEmpty !== '1'))
      return fail('INVALID');
    const byDate = (a,b) => a.date.localeCompare(b.date);
    let input;
    if (kind === 'syncTradesV2') {
      const revision = p.expectedLedgerRevision;
      if (String(p.tradeLedgerProtocolVersion) !== '2' || typeof revision !== 'string'
          || !/^[a-f0-9]{64}$/.test(revision) || typeof p.intents !== 'string'
          || p.intents.length > 5000000) return fail('INVALID');
      const intents = JSON.parse(p.intents);
      if (!Array.isArray(intents)) return fail('INVALID');
      // Server hashes the ordered canonical rows and original intent objects.
      input = JSON.stringify([kind,rows.slice().sort(byDate).map(r=>_tradeV2BrowserCanonical({...r,qty:r.qty||0,price:r.price||0})),
        revision,intents,p.rebuildFrom||'',p.explicitEmpty||'']);
    } else {
      const canonical = kind === 'syncHoldings'
        ? rows.map(r => [String(r.code||''),String(r.name||''),parseFloat(r.qty)||0,parseFloat(r.costAmt)||0,
          String(r.assetType||'주식'),String(r.acct||'')]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))
        : rows.slice().sort(byDate).map(r => {
          const fx = _tradeV2BrowserCanonical(r).slice(12);
          const fields = [r.date,String(r.tradeType||''),String(r.acct||''),String(r.name||''),
            String(r.code||''),parseFloat(r.qty)||0,parseFloat(r.price)||0,String(r.assetType||'주식'),
            String(r.memo||''),parseFloat(r.ratio)||0,parseFloat(r.fractionalCash)||0];
          return fx[0] === '' ? fields : fields.concat(fx);
        });
      input = JSON.stringify(canonical)+'|'+(p.rebuildFrom||'')+'|'+(p.explicitEmpty||'');
    }
    // Legacy signatures hash the raw string, not JSON.stringify(string).
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
    const requestHash = Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
    const latest = select();
    if (latest.length !== 1 || JSON.stringify(latest[0]) !== original) return fail('CHANGED');
    return {state:'READY',identity:{kind,operationId,requestHash}};
  } catch (_) { return fail('INVALID'); }
}

async function showPortfolioReceiptIdentityOne(button) {
  const status = document.getElementById('portfolioReceiptIdentityStatus');
  const field = document.getElementById('portfolioReceiptIdentityValue');
  if (!button || button.disabled || !status || !field) return;
  field.value = '';
  field.hidden = true;
  button.disabled = true;
  const target = GSHEET_API_URL;
  const generation = typeof getGsheetConnectionGeneration === 'function' ? getGsheetConnectionGeneration() : null;
  const stillCurrent = () => target && GSHEET_API_URL === target
    && (generation === null || getGsheetConnectionGeneration() === generation);
  try {
    const result = await _portfolioReceiptIdentityOne_(() =>
      stillCurrent() ? _readPortfolioRecoveryReceipts()?.[target] : null);
    if (!button.isConnected || !status.isConnected || !field.isConnected) return;
    if (!stillCurrent() || result.state === 'CHANGED') status.textContent = '⚠️ 조회 중 기록이 바뀌어 표시하지 않았습니다.';
    else if (result.state === 'READY') {
      field.value = JSON.stringify(result.identity);
      field.hidden = false;
      status.textContent = '✅ 대조용 식별값만 표시했습니다. 저장이 확인된 것은 아닙니다. 본인의 비공개 대화에서만 공유하세요.';
    } else status.textContent = '⚠️ 이 브라우저에서 시도한 미확인 요청 1건을 특정하지 못했습니다. 저장은 실행하지 않았습니다.';
  } finally { button.disabled = false; }
}
