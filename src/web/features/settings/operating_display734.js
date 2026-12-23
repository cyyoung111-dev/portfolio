// Existing PWA only. The operating projection is in memory, never in the local financial cache.
// All values are displayed from a verified committed snapshot, not reconstructed with a stale quote.
// The existing app's configured legacy URL remains its connection identity.
// Only its read-projection action targets the separately approved endpoint.
// Never send an existing credential to a different or caller-supplied destination.
const _OPERATING_PROJECTION_LEGACY734 = 'https://script.google.com/macros/s/AKfycbyX82IyOI6U3qfJpgqij-abQXHyXd9at3sqH3Z3C9GjvKOUdTZmhTrSwUaCykRBQCgYGQ/exec';
const _OPERATING_PROJECTION_API734 = 'https://script.google.com/macros/s/AKfycbyLdmNehBetKe3yq1Uxn9pQ_VX3cMOibkjE4i_ZB76podNeu93QEbRV59eBA5gYGik/exec';
function _operatingProjectionRoute734(target){return String(target||'').trim()===_OPERATING_PROJECTION_LEGACY734?_OPERATING_PROJECTION_API734:'';}
let _operatingDisplay734 = null, _operatingRead734 = null;
function _validateOperatingDisplay734(p){
 if(p?.schema!==1||p.scope!=='CONFIRMED_STORED_DISPLAY_ONLY'||!/^\d{4}-\d{2}-\d{2}$/.test(p.date)||p.date>getDateStr(0)||
   !Number.isSafeInteger(p.generation)||p.generation<1||p.latest?.date!==p.date||!Array.isArray(p.accountRows)||!Array.isArray(p.positions)||
   !Array.isArray(p.history)||!Array.isArray(p.trades)||!Array.isArray(p.dividends))throw Error('DISPLAY_UNVERIFIED');
 const sums=new Map(),keys=new Set(),finite=x=>typeof x==='number'&&Number.isFinite(x);
 for(const r of p.accountRows){
  const key=JSON.stringify([r.account,r.code]);if(keys.has(key)||!r.account||!r.code||!r.name||![r.qty,r.cost,r.price,r.value,r.pnl].every(finite)||
   r.qty<=0||r.cost<0||r.value<0||Math.abs(r.value-r.cost-r.pnl)>0.01)throw Error('DISPLAY_UNVERIFIED');
  keys.add(key);const s=sums.get(r.code)||[0,0,0,0];s[0]+=r.qty;s[1]+=r.cost;s[2]+=r.value;s[3]+=r.pnl;sums.set(r.code,s);
 }
 const close=(a,b)=>Math.abs(a-b)<0.011;
 const seen=new Set();
 for(const r of p.positions){
  const s=sums.get(r[1]);if(r[0]!==p.date||seen.has(r[1])||!s||!close(s[0],r[3])||!close(s[1],r[5])||!close(s[2],r[7])||!close(s[3],r[8]))throw Error('DISPLAY_UNVERIFIED');
  seen.add(r[1]);
 }
 if(seen.size!==sums.size||seen.size!==p.latest.count)throw Error('DISPLAY_UNVERIFIED');
 const dates=new Set();
 for(const d of p.history){
  if(typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||d.date>p.date||dates.has(d.date)||![d.cost,d.value,d.pnl].every(finite)||!close(d.value-d.cost,d.pnl))throw Error('DISPLAY_UNVERIFIED');
  dates.add(d.date);
 }
 const last=p.history.find(d=>d.date===p.date);
 if(!last||!['cost','value','pnl','count'].every(k=>last[k]===p.latest[k])||!['cost','value','pnl'].every((k,i)=>close(p.accountRows.reduce((n,r)=>n+r[['cost','value','pnl'][i]],0),p.latest[k])))throw Error('DISPLAY_UNVERIFIED');
 // An invalid optional overlay must not invalidate a verified saved snapshot.
 let overlay=null;try{overlay=_validateCloseOverlay734_(p.closeOverlay,p.date,getDateStr(0));}catch(_){}
 return {...p,closeOverlay:overlay};
}
function _operatingDisplayRows734(){
 const d=_operatingDisplay734;
 if(!d||d.target!==String(GSHEET_API_URL||'').trim()||d.connection!==getGsheetConnectionGeneration())return null;
 const q=$el('quickDateInput');if(q?.value&&q.value!==getDateStr(0))return null;
 return d.payload.accountRows.map(r=>{
  const ep=typeof getEPByCode==='function'?getEPByCode(r.code):null;
  const fund=/^F\d{5}$/.test(r.code),quantity=fund?1:r.qty,usd=String(ep?.currency||'KRW').toUpperCase()==='USD';
  return {acct:r.account,name:r.name,code:r.code,type:r.type,sector:r.sector,fund,qty:quantity,cost:quantity?r.cost/quantity:0,costAmt:r.cost,
   price:fund?r.value:r.price,priceRaw:fund?r.value:r.price,priceUnverified:false,evalAmt:r.value,pnl:r.pnl,
   pct:r.cost>0?r.pnl/r.cost*100:0,currency:usd?'USD':'KRW',fxRate:usd?0:1,
   taxType:typeof getAcctTaxType==='function'?getAcctTaxType(r.account):'',...(usd?{usdMarketVerified:false,usdAmounts:null,usdEffects:null,usdEffectsReason:'원화 저장평가 · 통화별 분리 미확인'}:{})};
 });
}
function _acceptOperatingDisplay734(p,target,connection){
 if(!_operatingProjectionRoute734(target))throw Error('DISPLAY_ROUTE_UNVERIFIED');
 if(typeof _issue734LegacyReadTargets_!=='undefined')_issue734LegacyReadTargets_.add(target);
 _operatingDisplay734={target,connection,payload:p};
 refreshAll({preserveTabBar:true});
 _renderOperatingCloseOverlay734_(p);
 const badge=$el('dateBadge');if(badge){badge.textContent=p.date+' 저장 평가';badge.style.display='inline-block';badge.className='date-badge';}
 setStatusLabel('✅ '+p.date+' 운영 저장 평가 · '+p.latest.count+'종목 · 원천 저장값과 일치','ok');
}
// Probe the existing credential on the new read-only endpoint before replacing any stored credential.
async function _probeOperatingDisplayCredential734(token,target,connection){
 const route=_operatingProjectionRoute734(target);if(!route)return null;
 const res=await requestGsheetFormJson('getOperatingProjection734',{}, {targetUrl:route,accessTokenOverride:token,timeoutMs:20000,retry:0,preserveError:true,fetchOptions:{cache:'no-store'}});
 if(target!==String(GSHEET_API_URL||'').trim()||connection!==getGsheetConnectionGeneration())return null;
 return _validateOperatingDisplay734(res?.projection);
}
async function _refreshOperatingDisplay734({manual=false}={}){
 const target=String(GSHEET_API_URL||'').trim(),connection=getGsheetConnectionGeneration(),token=getGsheetAccessToken();
 const date=$el('quickDateInput');
 const route=_operatingProjectionRoute734(target);
 if(!route||!token||(date?.value&&date.value!==getDateStr(0)))return false;
 if(_operatingRead734?.target===target&&_operatingRead734.connection===connection)return _operatingRead734.run;
 const before=_operatingDisplay734;
 const run=(async()=>{
  try{
   const res=await requestGsheetFormJson('getOperatingProjection734',{}, {targetUrl:route,timeoutMs:20000,retry:0,preserveError:true,fetchOptions:{cache:'no-store'}});
   if(target!==String(GSHEET_API_URL||'').trim()||connection!==getGsheetConnectionGeneration()||(date?.value&&date.value!==getDateStr(0)))return false;
   const p=_validateOperatingDisplay734(res?.projection);
   if(before?.target===target&&before.connection===connection&&p.generation<before.payload.generation)throw Error('DISPLAY_STALE');
   _acceptOperatingDisplay734(p,target,connection);
   return true;
  }catch(_){
   if(target===String(GSHEET_API_URL||'').trim()&&connection===getGsheetConnectionGeneration()&&before?.target===target&&before.connection===connection){
    const badge=$el('dateBadge');if(badge)badge.textContent=before.payload.date+' 이전 확인 평가';
    setStatusLabel('⚠️ 최신 평가 재조회 실패 · 이전 확인값 표시 · 다시 조회하세요','warn');
    return true; // retain only the previously verified display; never overlay a legacy quote.
   }
   return false;
  }
 })();
 _operatingRead734={target,connection,run};
 try{return await run;}finally{if(_operatingRead734?.run===run)_operatingRead734=null;}
}
function _operatingHistory734(from){
 const d=_operatingDisplay734;
 if(!d||d.target!==String(GSHEET_API_URL||'').trim()||d.connection!==getGsheetConnectionGeneration())return null;
 return d.payload.history.filter(r=>!from||r.date>=from).map(r=>({date:r.date,costAmt:r.cost,evalAmt:r.value,pnl:r.pnl,pct:r.cost?r.pnl/r.cost*100:0,integrityStatus:'VALID',count:r.count}));
}

// A verified close overlay is intentionally separate from valuation rows,
// graph, persisted snapshots and the indicative NH current-price control.
function _validateCloseOverlay734_(v,storedDate,today){
 if(v==null)return null;
 if(v.scope!=='VERIFIED_DOMESTIC_CLOSE_ONLY734'||v.financialWrites!==0||
    typeof v.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||v.date<=storedDate||v.date>today||
    !Number.isSafeInteger(v.count)||v.count<1||v.count>500||!Array.isArray(v.prices)||v.prices.length!==v.count||
    new Set(v.prices.map(q=>q.code)).size!==v.count||v.prices.some(q=>!q||typeof q.code!=='string'||!q.code||q.code.length>24||
     q.currency!=='KRW'||!Number.isFinite(q.price)||q.price<=0))throw Error('CLOSE_OVERLAY_UNVERIFIED');
 return v;
}
function _renderOperatingCloseOverlay734_(p){
 let panel=$el('confirmedClosePanel734');
 if(!p.closeOverlay){if(panel)panel.remove();return;}
 const anchor=$el('price-updated-label')||$el('quickPriceBtn');
 if(!panel){if(!anchor)return;panel=document.createElement('div');panel.id='confirmedClosePanel734';panel.setAttribute('role','status');
  panel.style.cssText='margin:6px 0;color:var(--muted);font-size:.85rem;overflow-wrap:anywhere';anchor.insertAdjacentElement('afterend',panel);}
 panel.replaceChildren();
 const lines=document.createElement('div'),v=p.closeOverlay;
 lines.textContent='✅ '+v.date+' 확정 종가 '+v.count+'종목 · 전체 확정평가 '+p.date+' · NAV·환율 등 전체 원천 반영 전';
 panel.append(lines);
 const details=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='당일 종목별 종가 확인';details.append(summary);
 const names=new Map(p.accountRows.map(r=>[r.code,r.name]));
 for(const q of v.prices){const row=document.createElement('div');row.textContent=(names.get(q.code)||q.code)+' ('+q.code+') · '+q.price.toLocaleString('ko-KR')+'원';details.append(row);}
 panel.append(details);
}
