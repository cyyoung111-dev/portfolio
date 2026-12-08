export function normalizeReceiptCode(raw) {
  let code=String(raw||'').trim().toUpperCase();
  if(!code)return '';
  if(/^[0-9]+$/.test(code))return code.padStart(6,'0');
  if(/^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(code)
      &&code.length<=30&&/[A-Z]/.test(code))return code;
  return '';
}
// Identical to GAS _tradeV2CanonicalRow_(_tradeV2RowsFromTrades_()).
// ratio/fractionalCash=0 must round-trip as blank: the GAS writer stores ''.
function canonicalReceiptTrade(t) {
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
    normalizeReceiptCode(t?.code),numeric(t?.qty??0,false),
    numeric(t?.price??0,false),String(t?.assetType||'주식'),String(t?.memo||''),
    numeric(t?.ratio,true),numeric(t?.fractionalCash,true),raw,rate];
}
async function digestReceiptText(input) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}
// Rebuild the GAS receipt identity from the original attempted request, never
// from the current ledger. This has no network, repair, or storage-write path.
export async function readReceiptIdentityOne(readGroup) {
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
    let input, canonicalLedger;
    if (kind === 'syncTradesV2') {
      const revision = p.expectedLedgerRevision;
      if (String(p.tradeLedgerProtocolVersion) !== '2' || typeof revision !== 'string'
          || !/^[a-f0-9]{64}$/.test(revision) || typeof p.intents !== 'string'
          || p.intents.length > 5000000) return fail('INVALID');
      const intents = JSON.parse(p.intents);
      if (!Array.isArray(intents)) return fail('INVALID');
      // Server hashes the ordered canonical rows and original intent objects.
      const canonical = rows.slice().sort(byDate).map(r=>canonicalReceiptTrade({...r,qty:r.qty||0,price:r.price||0}));
      input = JSON.stringify([kind,canonical,revision,intents,p.rebuildFrom||'',p.explicitEmpty||'']);
      const ids = new Set(canonical.map(r=>r[0]));
      if (ids.size === canonical.length && [...ids].every(id=>/^(tr|srv)_[A-Za-z0-9_-]{6,128}$/.test(id))
          && (canonical.length > 0 || p.explicitEmpty === '1')) {
        canonicalLedger = JSON.stringify(canonical);
      }
    } else {
      const canonical = kind === 'syncHoldings'
        ? rows.map(r => [String(r.code||''),String(r.name||''),parseFloat(r.qty)||0,parseFloat(r.costAmt)||0,
          String(r.assetType||'주식'),String(r.acct||'')]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))
        : rows.slice().sort(byDate).map(r => {
          const fx = canonicalReceiptTrade(r).slice(12);
          const fields = [r.date,String(r.tradeType||''),String(r.acct||''),String(r.name||''),
            String(r.code||''),parseFloat(r.qty)||0,parseFloat(r.price)||0,String(r.assetType||'주식'),
            String(r.memo||''),parseFloat(r.ratio)||0,parseFloat(r.fractionalCash)||0];
          return fx[0] === '' ? fields : fields.concat(fx);
        });
      input = JSON.stringify(canonical)+'|'+(p.rebuildFrom||'')+'|'+(p.explicitEmpty||'');
    }
    // Legacy signatures hash the raw string, not JSON.stringify(string).
    const [requestHash,targetLedgerRevision] = await Promise.all([
      digestReceiptText(input), canonicalLedger === undefined ? null : digestReceiptText(canonicalLedger)
    ]);
    const latest = select();
    if (latest.length !== 1 || JSON.stringify(latest[0]) !== original) return fail('CHANGED');
    return {state:'READY',identity:{kind,operationId,requestHash,
      ...(targetLedgerRevision === null ? {} : {targetLedgerRevision})}};
  } catch (_) { return fail('INVALID'); }
}

const journalKey = 'portfolio_recovery_receipts_v1';
const connectionKey = 'gsheet_api_url';
const read = (storage,key) => JSON.parse(storage.getItem(key) || 'null');
// The diagnostic lives at the project root, outside the app's src/web
// service worker scope. Any controlling worker here is unexpected.
export function receiptWorkerAllowed(controller) {
  return !controller;
}

export function bindReceiptIdentityPage({document,storage,workers}) {
  const button = document.getElementById('receipt-one-show');
  const status = document.getElementById('receipt-one-status');
  const field = document.getElementById('receipt-one-value');
  const allowed = () => receiptWorkerAllowed(workers?.controller);
  const clear = () => { field.value = ''; field.hidden = true; };
  const blocked = '⚠️ 이전 화면 캐시가 남아 확인을 차단했습니다. 기존 포트폴리오 탭은 새로고침하지 마세요.';
  let epoch = 0;
  const controllerChanged = () => {
    epoch++;
    clear();
    button.disabled = !allowed();
    status.textContent = button.disabled ? blocked : '이 기기에 남은 요청 1건만 확인합니다.';
  };
  workers?.addEventListener('controllerchange',controllerChanged);
  controllerChanged();
  button.addEventListener('click',async () => {
    if (button.disabled || !allowed()) return;
    clear();
    button.disabled = true;
    const started = ++epoch;
    try {
      const target = read(storage,connectionKey);
      const stable = () => started === epoch && allowed()
        && typeof target === 'string' && target !== '' && read(storage,connectionKey) === target;
      const result = await readReceiptIdentityOne(() => {
        if (!stable()) return null;
        const journal = read(storage,journalKey);
        return journal && typeof journal === 'object' && Object.hasOwn(journal,target) ? journal[target] : null;
      });
      if (started !== epoch) return;
      if (!stable() || result.state === 'CHANGED') {
        status.textContent = '⚠️ 연결 또는 요청을 확인할 수 없거나 검사 중 바뀌어 표시하지 않았습니다.';
      } else if (result.state === 'READY') {
        field.value = JSON.stringify(result.identity);
        field.hidden = false;
        status.textContent = result.identity.targetLedgerRevision
          ? '✅ 식별값과 저장될 원장의 대조값만 표시했습니다. 현재 원장 일치와 재계산 완료는 아직 미확인입니다.'
          : '✅ 요청 식별값을 표시했습니다. 이 요청은 원장 대조값을 제공하지 않습니다.';
      } else {
        status.textContent = '⚠️ 이 브라우저에서 미확인 요청을 정확히 1건으로 특정하지 못했습니다.';
      }
    } catch (_) {
      if (started === epoch) status.textContent = '⚠️ 이 브라우저의 기록을 읽을 수 없습니다.';
    } finally {
      if (started === epoch) button.disabled = !allowed();
    }
  });
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  try {
    bindReceiptIdentityPage({document,storage:window.localStorage,workers:navigator.serviceWorker});
  } catch (_) {
    document.getElementById('receipt-one-status').textContent = '⚠️ 이 브라우저의 기록을 읽을 수 없습니다.';
  }
}
