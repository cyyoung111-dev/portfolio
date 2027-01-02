// Existing PWA only. The operating projection is in memory, never in the local financial cache.
// All values are displayed from a verified committed snapshot, not reconstructed with a stale quote.
// The existing app's configured legacy URL remains its connection identity.
// Only its read-projection action targets the separately approved endpoint.
// Never send an existing credential to a different or caller-supplied destination.
const _OPERATING_PROJECTION_LEGACY734 = 'https://script.google.com/macros/s/AKfycbyX82IyOI6U3qfJpgqij-abQXHyXd9at3sqH3Z3C9GjvKOUdTZmhTrSwUaCykRBQCgYGQ/exec';
const _OPERATING_PROJECTION_API734 = 'https://script.google.com/macros/s/AKfycbyLdmNehBetKe3yq1Uxn9pQ_VX3cMOibkjE4i_ZB76podNeu93QEbRV59eBA5gYGik/exec';
function _operatingProjectionRoute734(target){return String(target||'').trim()===_OPERATING_PROJECTION_LEGACY734?_OPERATING_PROJECTION_API734:'';}
// Keep the historically reviewed legacy transport file byte-for-byte. The
// C3 boundary wraps it only for the explicitly mapped operating connection.
// No fallback or call to a caller-selected alternate URL.
function _makeC3OperatingTransportFence734_(ports){
 const held=()=>({status:'error',errorCode:'LEGACY_READ_ONLY',message:'독립 조회 전용 연결',legacyReadOnly:true});
 const send=(kind,action,params,opts)=>{
  const o=opts||{},target=String(o.targetUrl||ports.current()||'').trim(),mapped=ports.route(target),fixed=ports.route(String(ports.current()||'').trim());
  if(mapped||fixed&&target===fixed){
   // The stored-read and explicit indicative-live requests are the only
   // actions admitted to the fixed projection copy. Both must use POST.
   if(['getOperatingProjection734','getOperatingLiveQuotes734'].includes(action)){
    const url=mapped||fixed;if(!url||url!==fixed)return Promise.resolve(held());
    const p=params||{},keys=Object.keys(p).sort().join(',');
    if(action==='getOperatingProjection734'&&!(keys===''||keys==='knownSha'&&/^[a-f0-9]{64}$/.test(p.knownSha||'')))return Promise.resolve(held());
    if(action==='getOperatingLiveQuotes734'&&keys!=='codes,generation')return Promise.resolve(held());
    const token=Object.prototype.hasOwnProperty.call(o,'accessTokenOverride')?String(o.accessTokenOverride||'').trim():ports.token();
    if(!token)return Promise.resolve(held());
    const form=new URLSearchParams();form.set('action',action);form.set('accessToken',token);
    for(const [k,v] of Object.entries(p))form.set(k,String(v));
    // Do not let caller fetchOptions override the authenticated POST contract.
    return ports.request(url,{...o,action,targetUrl:url,fetchOptions:{cache:'no-store',method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form.toString()}});
   }
   // Explicit legacy read-only settings supported by the old guarded
   // transport are unchanged; live/current price and all writes are closed.
   if(!mapped||action==='getPrices'||!ports.legacyRead({...params,action},'POST'))return Promise.resolve(held());
  }
  return (kind==='form'?ports.form:ports.action)(action,params,opts);
 };
 return {form:(a,p,o)=>send('form',a,p,o),action:(a,p,o)=>send('action',a,p,o)};
}
if(typeof requestGsheetFormJson==='function'&&typeof requestGsheetActionJson==='function'&&typeof requestJsonWithPolicy==='function'&&typeof _issue734LegacyReadPolicy_==='function'){
 const _c3Transport734=_makeC3OperatingTransportFence734_({route:_operatingProjectionRoute734,current:()=>GSHEET_API_URL,token:getGsheetAccessToken,
  legacyRead:_issue734LegacyReadPolicy_,form:requestGsheetFormJson,action:requestGsheetActionJson,request:requestJsonWithPolicy});
 requestGsheetFormJson=_c3Transport734.form;requestGsheetActionJson=_c3Transport734.action;
}

let _operatingDisplay734 = null, _operatingRead734 = null;
const _OWNER_TRADE_EDITOR734='https://script.google.com/macros/s/AKfycbzbC6cipbCiFX5IEkl8JtQ0Wrtc4h4M-z3BAqefrRswPRzenfGePHbfabNLoREfEJuw/exec?view=portfolio#sourcePanel';
function _ownerTradeManaged734_(){
 return !!_operatingProjectionRoute734(String(GSHEET_API_URL||'').trim());
}
function _openOwnerTradeManagement734_(){
 if(!_ownerTradeManaged734_())return false;
 const a=document.createElement('a');a.href=_OWNER_TRADE_EDITOR734;a.target='_blank';a.rel='noopener noreferrer';
 a.click();
 // A return from the owner editor only refreshes the read-only display.
 if(typeof window!=='undefined')window.addEventListener('focus',()=>{void _refreshOperatingDisplay734();},{once:true});
 return true;
}
function _renderOwnerTradeLink734_(){
 if(!_ownerTradeManaged734_()||$el('ownerTradeLink734'))return;
 const anchor=$el('quickFetchBtn')||$el('price-updated-label');if(!anchor)return;
 const link=document.createElement('button');link.type='button';link.id='ownerTradeLink734';
 link.textContent='거래 등록·수정'; link.setAttribute('aria-label','거래 등록·수정 (소유자 원장)');link.title='Google 소유자 인증 후 거래원장에 저장합니다; 조회 화면의 로컬 원장은 변경하지 않습니다.';
 link.onclick=()=>_openOwnerTradeManagement734_();anchor.insertAdjacentElement('afterend',link);
}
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
 if(!d||d.target!==String(GSHEET_API_URL||'').trim()||d.connection!==getGsheetConnectionGeneration())return _ownerTradeManaged734_()?[]:null;
 // The historical summary is obtained from the stored history list. The
 // holdings table remains explicitly the last confirmed stored evaluation.
 return d.payload.accountRows.map(r=>{
  const ep=typeof getEPByCode==='function'?getEPByCode(r.code):null;
  const fund=/^F\d{5}$/.test(r.code),quantity=fund?1:r.qty,usd=String(ep?.currency||'KRW').toUpperCase()==='USD';
  return {acct:r.account,name:r.name,code:r.code,type:r.type,sector:r.sector,fund,qty:quantity,cost:quantity?r.cost/quantity:0,costAmt:r.cost,
   price:fund?r.value:r.price,priceRaw:fund?r.value:r.price,priceUnverified:false,evalAmt:r.value,pnl:r.pnl,
   pct:r.cost>0?r.pnl/r.cost*100:0,currency:usd?'USD':'KRW',fxRate:usd?0:1,
   taxType:typeof getAcctTaxType==='function'?getAcctTaxType(r.account):'',...(usd?{usdMarketVerified:false,usdAmounts:null,usdEffects:null,usdEffectsReason:'원화 저장평가 · 통화별 분리 미확인'}:{})};
 });
}
// Summary-only override: authenticated, newer provisional valuation; no storage/table writes.
function _operatingProvisionalSummary734_(){
 const d=_operatingDisplay734;
 if(!d||d.target!==String(GSHEET_API_URL||'').trim()||d.connection!==getGsheetConnectionGeneration())return null;
 const q=$el('quickDateInput');if(q?.value&&q.value!==getDateStr(0))return null;
 const p=d.payload,v=p?.closeOverlay?.provisional;
 if(!v||v.date<=p.date)return null;
 try{return _validateProvisionalClose734_(v,p.closeOverlay.date);}catch(_){return null;}
}
function _operatingProvisionalStageLabel734_(v){
 return v?.sourceStage==='EXACT_SOURCE_PREVIEW734'?'원천 확인 · 일마감 대기':'잠정 평가';
}
function _operatingPendingPositions734_(a,overlay){
 if(!a||a.sourceStage==='EXACT_SOURCE_PREVIEW734')return [];
 const close=new Set(overlay.prices.map(r=>r.code));
 return a.positions.filter(r=>r.source.includes('_CARRY@')||(!close.has(r.code)&&!/^F\d{5}$/.test(r.code)&&a.fxAsOf&&a.fxAsOf<a.date));
}
function _setOperatingSummaryBadge734_(p,v,previous=false){
 const badge=$el('dateBadge');
 if(badge){badge.textContent=(v?v.date:p.date)+(previous?' 이전 확인':'')+(v?' '+_operatingProvisionalStageLabel734_(v):' 확정 평가');badge.style.display='inline-block';badge.className='date-badge'+(v?' date-badge-provisional734':'');}
}
function _acceptOperatingDisplay734(p,target,connection,meta={}){
 if(!_operatingProjectionRoute734(target))throw Error('DISPLAY_ROUTE_UNVERIFIED');
 if(typeof _issue734LegacyReadTargets_!=='undefined')_issue734LegacyReadTargets_.add(target);
 // Invalidate quote only when the authenticated connection, generation or capability changes.
 if(!_operatingDisplay734||_operatingDisplay734.target!==target||_operatingDisplay734.connection!==connection||_operatingDisplay734.payload.generation!==p.generation||_operatingDisplay734.projectionSha!==(meta.projectionSha||null)||p.liveReady!==true)_clearOperatingLiveQuote734();
 _operatingDisplay734={target,connection,payload:p,projectionSha:meta.projectionSha||null,conditionalReady:meta.conditionalReady===true,lastFullAt:Date.now(),lastCheckedAt:Date.now()};
 refreshAll({preserveTabBar:true});
 _setOperatingDisplayLabels734();
 _renderOwnerTradeLink734_();
 _renderOperatingCloseOverlay734_(p);
 const provisional=typeof _verifiedOperatingPricingRows734_==='function'&&_verifiedOperatingPricingRows734_()?_operatingProvisionalSummary734_():null;
 _setOperatingSummaryBadge734_(p,provisional);
 setStatusLabel(provisional?'🟠 '+provisional.date+' '+_operatingProvisionalStageLabel734_(provisional)+' · '+provisional.count+'종목 · 확정 저장 '+p.date:'✅ '+p.date+' 확정 평가 · '+p.latest.count+'종목 · 원천 저장값과 일치',provisional?'warn':'ok');
}
// Probe the existing credential on the new read-only endpoint before replacing any stored credential.
async function _probeOperatingDisplayCredential734(token,target,connection){
 const route=_operatingProjectionRoute734(target);if(!route)return null;
 const res=await requestGsheetFormJson('getOperatingProjection734',{}, {targetUrl:route,accessTokenOverride:token,timeoutMs:20000,retry:0,preserveError:true,fetchOptions:{cache:'no-store'}});
 if(target!==String(GSHEET_API_URL||'').trim()||connection!==getGsheetConnectionGeneration())return null;
 return {..._validateOperatingDisplay734(res?.projection),liveReady:res?.capabilities?.nhLiveRead===true};
}
function _renderOperatingUnavailable734_(){
 if(!_ownerTradeManaged734_())return;
 for(const id of ['s-total','s-cost','s-pnl','s-net']){const el=$el(id);if(el)el.textContent='—';}
 for(const id of ['s-total-sub','s-pnl-pct']){const el=$el(id);if(el)el.textContent='';}
 const badge=$el('dateBadge');if(badge){badge.textContent='저장 평가 미확인';badge.className='date-badge date-badge-initial';}
}
async function _refreshOperatingDisplay734({manual=false}={}){
 const target=String(GSHEET_API_URL||'').trim(),connection=getGsheetConnectionGeneration(),token=getGsheetAccessToken();
 const date=$el('quickDateInput');
 const route=_operatingProjectionRoute734(target);
 if(!route||!token||(date?.value&&date.value!==getDateStr(0))){if(route&&!token)_renderOperatingUnavailable734_();return false;}
 if(_operatingRead734?.target===target&&_operatingRead734.connection===connection){
  const active=_operatingRead734;
  if(!manual||active.manual)return active.run;
  await active.run;
  if(_operatingRead734?.run===active.run)_operatingRead734=null;
  return _refreshOperatingDisplay734({manual:true});
 }
 const before=_operatingDisplay734;
 const run=(async()=>{
  try{
   const conditional=!manual&&before?.target===target&&before.connection===connection&&before.conditionalReady===true&&
    /^[a-f0-9]{64}$/.test(before.projectionSha||'')&&!before.payload.closeOverlay&&Date.now()-before.lastFullAt>=0&&Date.now()-before.lastFullAt<600000;
   const res=await requestGsheetFormJson('getOperatingProjection734',conditional?{knownSha:before.projectionSha}:{}, {targetUrl:route,timeoutMs:20000,retry:0,preserveError:true,fetchOptions:{cache:'no-store'}});
   if(target!==String(GSHEET_API_URL||'').trim()||connection!==getGsheetConnectionGeneration()||(date?.value&&date.value!==getDateStr(0)))return false;
   if(res?.notModified===true){
    if(!conditional||res.status!=='ok'||res.projectionSha!==before.projectionSha||res.generation!==before.payload.generation||
       res.date!==before.payload.date||_operatingDisplay734!==before)throw Error('DISPLAY_CONDITIONAL_UNVERIFIED');
    before.lastCheckedAt=Date.now();
    _setOperatingSummaryBadge734_(before.payload,null);
    setStatusLabel('✅ '+before.payload.date+' 확정 평가 · 변경 없음','ok');
    return true;
   }
   const p={..._validateOperatingDisplay734(res?.projection),liveReady:res?.capabilities?.nhLiveRead===true};
   if(before?.target===target&&before.connection===connection&&p.generation<before.payload.generation)throw Error('DISPLAY_STALE');
   _acceptOperatingDisplay734(p,target,connection,{projectionSha:/^[a-f0-9]{64}$/.test(res?.projectionSha||'')?res.projectionSha:null,conditionalReady:res?.capabilities?.conditionalProjection===true});
   return true;
  }catch(_){
   if(target===String(GSHEET_API_URL||'').trim()&&connection===getGsheetConnectionGeneration()&&before?.target===target&&before.connection===connection){
    // A failed fresh read cannot keep a possibly invalidated provisional overlay.
    if(before.payload.closeOverlay){before.payload={...before.payload,closeOverlay:null};_clearOperatingLiveQuote734();refreshAll({preserveTabBar:true});_renderOperatingCloseOverlay734_(before.payload);}
    _setOperatingSummaryBadge734_(before.payload,null,true);
    setStatusLabel('⚠️ 최신 평가 재조회 실패 · 이전 확인값 표시 · 다시 조회하세요','warn');
    return true; // retain only the previously verified display; never overlay a legacy quote.
   }
   _renderOperatingUnavailable734_();return false;
  }
 })();
 _operatingRead734={target,connection,run,manual};
 try{return await run;}finally{if(_operatingRead734?.run===run)_operatingRead734=null;}
}
function _operatingHistory734(from){
 const d=_operatingDisplay734;
 if(!d||d.target!==String(GSHEET_API_URL||'').trim()||d.connection!==getGsheetConnectionGeneration())return _ownerTradeManaged734_()?[]:null;
 return d.payload.history.filter(r=>!from||r.date>=from).map(r=>({date:r.date,costAmt:r.cost,evalAmt:r.value,pnl:r.pnl,pct:r.cost?r.pnl/r.cost*100:0,integrityStatus:'VALID',count:r.count}));
}

// Read-only live quotes are a distinct capability, never a fallback to a stored
// snapshot or to the old GAS current-price path. The provider adapter must be
// activated separately; the currently deployed saved-evaluation service alone
// does not imply the live capability is available.
function _operatingDisplayStatus734(target,connection){
 const d=_operatingDisplay734;
 if(!d||d.target!==target||d.connection!==connection||!_operatingProjectionRoute734(target))return null;
 const p=d.payload;
 const a=p.operatingStatus;
 const status=a?.state==='OWNER_LEASE_VERIFIED_NOT_FINANCIAL_PUBLICATION'&&a.storedGeneration===p.generation&&a.storedDate===p.date&&a.storedCount===p.latest.count&&a.registryVerified===true&&Number.isSafeInteger(a.operatingSchedules)&&a.operatingSchedules>=1&&Number.isFinite(Date.parse(a.checkedAt))&&Date.parse(a.checkedAt)<=Date.now()&&Number.isSafeInteger(a.expiresAt)&&a.expiresAt>Date.now()?a:null;
 return {date:p.date,generation:p.generation,count:p.latest.count,liveReady:p.liveReady===true,operatingStatus:status};
}
function _setOperatingDisplayLabels734(){
 const full=$el('quickFetchBtn'),live=$el('quickPriceBtn');
 const set=(el,label,title)=>{if(!el)return;const span=el.querySelector('span');if(span)span.textContent=label;else el.setAttribute('aria-label',label);el.title=title;el.setAttribute('aria-label',label);};
 set(full,'저장 평가 조회','검증된 마지막 금융 저장 평가를 다시 읽습니다. 저장/발행하지 않습니다.');
 set(live,'현재가 조회','당일 검증 국내 종가 우선, 나머지는 NH 시세 확인. 연결 미완료 시 저장 평가 유지.');
}
function _nhQuoteMarketDate734(q){
 const d=q?.marketDate;if(d==null||d==='')return null;
 if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
 const ts=Date.parse(d+'T00:00:00Z');
 return Number.isFinite(ts)&&new Date(ts).toISOString().slice(0,10)===d&&d<=getDateStr(0)?d:false;
}
function _nhQuoteFetchedKst734(q){
 const at=Date.parse(q.fetchedAt);
 return Number.isFinite(at)?new Date(at+32400000).toISOString().slice(0,19).replace('T',' ')+' KST':'미확인';
}
function _liveQuoteEstimate734(payload,quotes){
 if(!payload||!Array.isArray(payload.accountRows)||!quotes||typeof quotes!=='object')return {eligible:0,quoted:0,estimate:null,navRows:0};
 const codes=new Set(),valid=new Set();let total=0,navRows=0,missing=false;
 for(const r of payload.accountRows){
  if(/^F\d{5}$/.test(r.code)){navRows++;total+=r.value;continue;}
  codes.add(r.code);const q=quotes[r.code];
  if(!q||q.code!==r.code||q.source!=='NH'||q.priceType!=='REALTIME_INDICATIVE'||!Number.isFinite(q.price)||q.price<=0||_nhQuoteMarketDate734(q)===false){missing=true;continue;}
  valid.add(r.code);
  // The HTTP response timestamp is not the exchange's trade date.
  // Never revalue all holdings using an unknown/stale date or invented FX.
  if(q.currency!=='KRW'||_nhQuoteMarketDate734(q)!==getDateStr(0)||!Number.isFinite(r.qty)){missing=true;continue;}
  total+=Math.round(r.qty*q.price);
 }
 return {eligible:codes.size,quoted:valid.size,estimate:missing||!codes.size||valid.size!==codes.size?null:total,navRows};
}
// A verified same-day domestic close is more useful than another NH request.
 // Never turn an older close or a provisional NAV into a current quote.
function _liveQuoteTargets734_(payload,today,at){
 const codes=[...new Set((payload?.accountRows||[]).map(r=>r.code).filter(c=>!/^F\d{5}$/.test(c)))];
 const hhmm=new Date(at+32400000).toISOString().slice(11,16);
 let overlay=null;
 try{overlay=_validateCloseOverlay734_(payload?.closeOverlay,payload?.date,today);}catch(_){}
 const closes=hhmm>='15:30'&&overlay?.date===today?overlay.prices.filter(q=>codes.includes(q.code)):[];
 const fixed=new Set(closes.map(q=>q.code));
 return {codes:codes.filter(c=>!fixed.has(c)),closes};
}
function _clearOperatingLiveQuote734(){ $el('nhLiveQuotePanel734')?.remove(); }
function _renderOperatingLiveQuote734(status,quotes,closes=[]){
 const d=_operatingDisplay734;if(!d)return;
 let panel=$el('nhLiveQuotePanel734');
 if(!panel){const base=$el('price-updated-label')||$el('quickPriceBtn');if(!base)return;panel=document.createElement('div');panel.id='nhLiveQuotePanel734';panel.setAttribute('role','status');panel.style.cssText='margin:6px 0;color:var(--muted);font-size:.82rem;overflow-wrap:anywhere';base.insertAdjacentElement('afterend',panel);}
 panel.replaceChildren();
 const msg=document.createElement('div');msg.textContent=status;panel.append(msg);
 if(closes.length){
  const label=document.createElement('div');label.textContent='국내 당일 검증 종가 '+closes.length+'종목 · NH 재조회 생략';panel.append(label);
  const detail=document.createElement('details'),summary=document.createElement('summary');summary.textContent='확인된 국내 종가';detail.append(summary);
  for(const q of closes){const row=document.createElement('div');row.textContent=q.code+' · '+q.price.toLocaleString()+'원 · '+getDateStr(0)+' 종가';detail.append(row);}panel.append(detail);
 }
 if(!quotes)return;
 const est=_liveQuoteEstimate734(d.payload,quotes),label=document.createElement('div');
 label.textContent='NH 조회 '+est.quoted+'/'+Math.max(0,est.eligible-closes.length)+'종목'+(est.estimate===null?' · 전체 원화 평가 추정 보류 (미확보·거래일·환율 확인 필요)':' · 시세 반영 추정 평가 '+fmtW(est.estimate)+'원 · 펀드 NAV '+est.navRows+'행은 저장값 기준')+' · 금융 저장값 변경 없음';panel.append(label);
 const list=document.createElement('details');const sum=document.createElement('summary');sum.textContent='NH 현재가 상세 · 거래일 / 조회시각';list.append(sum);
 for(const q of Object.values(quotes)){const row=document.createElement('div');row.textContent=q.code+' · '+q.price.toLocaleString()+' '+q.currency+' · 거래일 '+(_nhQuoteMarketDate734(q)||'미확인')+' · 조회 '+_nhQuoteFetchedKst734(q);list.append(row);}panel.append(list);
}
let _operatingLiveFlight734=null;
async function _refreshOperatingLiveQuotes734(){
 const target=String(GSHEET_API_URL||'').trim(),connection=getGsheetConnectionGeneration();
 const route=_operatingProjectionRoute734(target);
 if(!route)return false;
 const date=$el('quickDateInput'),today=getDateStr(0);
 if(date&&!date.dataset.nhDateBound734){date.dataset.nhDateBound734='1';date.addEventListener('change',()=>_clearOperatingLiveQuote734());}
 if(date?.value&&date.value!==today){_clearOperatingLiveQuote734();setStatusLabel('현재가는 오늘 날짜에서만 조회할 수 있습니다 · 과거 확정 평가 유지','warn');return false;}
 const d=_operatingDisplay734;
 if(!d||d.target!==target||d.connection!==connection){_clearOperatingLiveQuote734();setStatusLabel('⚠️ 저장 평가를 먼저 확인하세요. NH 실시간으로 표시하지 않습니다.','warn');return false;}
 const plan=_liveQuoteTargets734_(d.payload,today,Date.now());
 if(!plan.codes.length&&plan.closes.length){_renderOperatingLiveQuote734('당일 국내 종가 확인 · NH 재조회 필요 없음',null,plan.closes);return true;}
 if(d.payload.liveReady!==true){_renderOperatingLiveQuote734('NH 실시간 연결 미활성 · 저장 평가 유지',null,plan.closes);return false;}
 if(_operatingLiveFlight734)return _operatingLiveFlight734;
 const same=()=>target===String(GSHEET_API_URL||'').trim()&&connection===getGsheetConnectionGeneration()&&_operatingDisplay734?.target===target&&_operatingDisplay734?.connection===connection&&_operatingDisplay734?.payload.generation===d.payload.generation&&_operatingDisplay734?.payload.closeOverlay===d.payload.closeOverlay&&_operatingDisplay734?.payload.liveReady===true&&getDateStr(0)===today&&(!date?.value||date.value===today)&&!(typeof _fullPortfolioUpdateInProgress!=='undefined'&&_fullPortfolioUpdateInProgress);
 const btn=$el('quickPriceBtn');if(btn){btn.disabled=true;btn.setAttribute('aria-busy','true');}
 const run=(async()=>{
  const quotes=Object.create(null),codes=plan.codes;
  _renderOperatingLiveQuote734('NH 현재가 읽기 조회 중 · 저장값 변경 없음',null,plan.closes);
  let held=false;
  for(let i=0;i<codes.length;i+=12){
   if(!same()){_clearOperatingLiveQuote734();return false;}
   try{
    const chunk=codes.slice(i,i+12);
    const reply=await requestGsheetFormJson('getOperatingLiveQuotes734',{codes:JSON.stringify(chunk),generation:d.payload.generation},{targetUrl:route,timeoutMs:30000,retry:0,preserveError:true,fetchOptions:{cache:'no-store'}});
    if(!same()){_clearOperatingLiveQuote734();return false;}
    if(reply?.status!=='ok'||reply.scope!=='NH_INDICATIVE_ONLY734'||reply.generation!==d.payload.generation||reply.financialWrites!==0||reply.triggerChanges!==0){held=true;break;}
    for(const [code,q] of Object.entries(reply.prices||{})){
     const age=Date.now()-Date.parse(q?.fetchedAt);
     if(!chunk.includes(code)||q?.code!==code||q.source!=='NH'||q.priceType!=='REALTIME_INDICATIVE'||!Number.isFinite(q.price)||q.price<=0||!['KRW','USD'].includes(q.currency)||!Number.isFinite(age)||age<0||age>300000||_nhQuoteMarketDate734(q)===false)continue;
     quotes[code]=q;
    }
   }catch(_){held=true;break;}
  }
  if(!same()){_clearOperatingLiveQuote734();return false;}
  // A long-running multi-part request must not display an expired early batch.
  for(const [code,q] of Object.entries(quotes))if(Date.now()-Date.parse(q.fetchedAt)>300000)delete quotes[code];
  const n=Object.keys(quotes).length;
  _renderOperatingLiveQuote734(n?(held||n!==codes.length?'NH 현재가 일부 확보 · 참고 가격':'NH 공급자 현재가 · 참고 가격'):'NH 현재가 확인 보류 · 저장 평가 유지',n?quotes:null,plan.closes);
  return !held&&n>0&&n===codes.length;
 })();
 _operatingLiveFlight734=run;try{return await run;}finally{if(_operatingLiveFlight734===run)_operatingLiveFlight734=null;if(btn){btn.disabled=false;btn.removeAttribute('aria-busy');}}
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
 let sourceStatus=null;try{sourceStatus=_validateSourceDisplayStatus734_(v.sourceStatus,v.date,Date.now());}catch(_){}
 let provisional=null;try{provisional=_validateProvisionalClose734_(v.provisional,v.date);}catch(_){}
 return {...v,sourceStatus,provisional};
}
// Provisional rows never enter the stored evaluation table, graph, or cache.
function _validateProvisionalClose734_(v,date){
 if(v==null)return null;
 if(v.sourceStage!==undefined){
  const us=v.marketDates?.US;
  if(v.sourceStage!=='EXACT_SOURCE_PREVIEW734'||! /^[a-f0-9]{64}$/.test(v.previewFingerprint||'')||
     v.marketDates?.KRX!==date||v.marketDates?.FX!==date||v.fxAsOf!==date||
     !(us===null||typeof us==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(us)&&Number.isFinite(Date.parse(us+'T00:00:00Z'))&&new Date(us+'T00:00:00Z').toISOString().slice(0,10)===us&&us<=date))throw Error('PROVISIONAL_STAGE_INVALID');
 }
 if(v.scope!=='PROVISIONAL_DISPLAY_ONLY734'||v.confirmed!==false||v.financialWrites!==0||v.date!==date||
    !Number.isSafeInteger(v.sourceGeneration)||v.sourceGeneration<1||!Array.isArray(v.positions)||
    !Number.isSafeInteger(v.count)||v.count<1||v.count>500||v.count!==v.positions.length||
    ![v.cost,v.value,v.pnl].every(Number.isSafeInteger)||v.cost<0||v.value<0||v.value-v.cost!==v.pnl||
    new Set(v.positions.map(r=>r.code)).size!==v.count||
    v.positions.some(r=>!r.code||!r.name||typeof r.source!=='string'||!r.source||!Number.isFinite(r.qty)||r.qty<=0||
     ![r.cost,r.value,r.pnl].every(Number.isSafeInteger)||r.cost<0||r.value<0||r.value-r.cost!==r.pnl)||
    ['cost','value','pnl'].some(k=>v.positions.reduce((n,r)=>n+r[k],0)!==v[k])||
    !(v.fxAsOf===null||(typeof v.fxAsOf==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v.fxAsOf))))throw Error('PROVISIONAL_DISPLAY_INVALID');
 return v;
}
// Optional authenticated evidence is separate from prices and persisted
// valuation. A malformed observation does not invalidate the saved display.
function _validateSourceDisplayStatus734_(status,date,now){
 if(status==null)return null;
 const keys=['closingPrices','F00001','F00002','fx'];
 if(status.scope!=='SOURCE_OBSERVATIONS_DISPLAY_ONLY734'||status.date!==date||status.financialWrites!==0||
    !Array.isArray(status.lanes)||status.lanes.length!==keys.length||
    status.lanes.some((r,i)=>!r||r.kind!==keys[i]||
     !(i===3?['UNVERIFIED','RECEIPT_RETAINED']:['UNVERIFIED','VERIFIED','NOT_PUBLISHED_ON_OBSERVATION']).includes(r.state)||
     (['VERIFIED','RECEIPT_RETAINED'].includes(r.state)?
      !Number.isSafeInteger(r.observedAt)||r.observedAt<=0||r.observedAt>now:r.observedAt!==null)))
  throw Error('SOURCE_DISPLAY_UNVERIFIED');
 return status;
}
function _sourceDisplayText734_(status,closeCount,storedDate,now){
 const fmt=at=>new Date(at+32400000).toISOString().slice(0,16).replace('T',' ')+' KST';
 const names=['국내 종가','한화 TDF NAV','KB 펀드 NAV','원/달러 환율'];
 const windows=['당일 15:30 장 마감','당일 저녁~익영업일 오전 관측','당일 저녁~익영업일 오전 관측','익영업일 오전 관측 (MAR, 통상 08:30경)'];
 const label={VERIFIED:'원천 검증 완료',RECEIPT_RETAINED:'수집 기록 보관 · 검증 대기',NOT_PUBLISHED_ON_OBSERVATION:'관측 당시 미공표',UNVERIFIED:'확정 여부 미확인'};
 let v=null;try{v=_validateSourceDisplayStatus734_(status,status?.date,now);}catch(_){}
 return {summary:'전체 저장 평가 '+storedDate+' · 앱 조회 '+fmt(now),
  rows:names.map((name,i)=>{
   const r=v?.lanes[i],state=r?label[r.state]:i===0&&closeCount?'정확일 종가 원천 검증 완료':'개별 조회 기록 미제공';
   return name+' · '+state+(r?.observedAt?' · 원천 관측 '+fmt(r.observedAt):'')+' · '+windows[i];
  })};
}
function _renderOperatingSourceStatus734_(p,anchor){
 let panel=$el('operatingSourceStatus734');
 if(!panel){if(!anchor)return;panel=document.createElement('details');panel.id='operatingSourceStatus734';
  anchor.insertAdjacentElement('afterend',panel);}
 const wasOpen=panel.open;panel.replaceChildren();panel.open=wasOpen;
 const info=_sourceDisplayText734_(p.closeOverlay?.sourceStatus,p.closeOverlay?.count,p.date,Date.now());
 const title=document.createElement('summary');title.append(document.createTextNode('원천별 조회·확정 정보'));
 const stamp=document.createElement('span');stamp.className='source-read-time734';stamp.textContent='· '+info.summary.slice(-9)+' 조회';title.append(stamp);panel.append(title);
 const notice=document.createElement('div');notice.className='source-status-note734';notice.textContent=(p.closeOverlay?'조회 대상 '+p.closeOverlay.date+' · ':'')+info.summary+' · 관측 시각은 최초 공표 시각과 다릅니다.';panel.append(notice);
 for(const text of info.rows){const row=document.createElement('div');row.className='source-status-row734';
  const parts=text.split(' · '),name=document.createElement('span'),state=document.createElement('span'),meta=document.createElement('span');
  name.className='source-name734';name.textContent=parts.shift()||'';
  state.className='source-state734';state.textContent=parts.shift()||'';
  meta.className='source-meta734';meta.textContent=parts.join(' · ');
  row.append(name,state,meta);panel.append(row);}
}
function _renderOperatingCloseOverlay734_(p){
 let panel=$el('confirmedClosePanel734');
 const anchor=$el('price-updated-label')||$el('quickPriceBtn');
 _renderOperatingSourceStatus734_(p,anchor);
 if(!p.closeOverlay){if(panel)panel.remove();return;}
 if(!panel){if(!anchor)return;panel=document.createElement('div');panel.id='confirmedClosePanel734';panel.setAttribute('role','status');
  anchor.insertAdjacentElement('afterend',panel);}
 const v=p.closeOverlay,wasOpen=panel.querySelector('.source-close-overview734')?.open===true&&panel.dataset.date===v.date;
 panel.replaceChildren();panel.dataset.date=v.date;
 const overview=document.createElement('details');overview.className='source-close-overview734';overview.open=wasOpen;
 const a=v.provisional,pending=_operatingPendingPositions734_(a,v);
 const summaryLine=document.createElement('summary');summaryLine.textContent=a?(a.sourceStage==='EXACT_SOURCE_PREVIEW734'?'원천 확인 · 일마감 대기 상세':'잠정 평가 상세 · 이전 원천 '+pending.length+'종목'):'잠정 평가 대기 · 확정 종가 '+v.count+'종목';overview.append(summaryLine);panel.append(overview);
 const note=document.createElement('div');note.className='source-close-note734';note.textContent='확정 저장 '+p.date+' · 아래 종목 목록·손익 그래프는 확정 저장 기준입니다.';overview.append(note);
 if(a){
  const fmt=n=>n.toLocaleString('ko-KR')+'원';
  const reason=document.createElement('div');reason.className='source-close-title734 source-close-note734';reason.textContent=a.sourceStage==='EXACT_SOURCE_PREVIEW734'?'정확일 원천을 확인한 평가 후보입니다. 일마감 검증 및 확정 이력 저장 전입니다.':'잠정 평가는 확인된 종가와 아직 확정되지 않은 원천의 최근 저장값을 반영합니다. 확정 이력 미저장.';overview.append(reason);
  if(pending.length){
   for(const r of pending){
    const row=document.createElement('div');row.className='source-status-row734';
    const name=document.createElement('span'),amount=document.createElement('span'),meta=document.createElement('span');
    name.className='source-name734';name.textContent=r.name;
    amount.className='source-state734';amount.textContent=fmt(r.value);
    meta.className='source-meta734';
    const carry=r.source.includes('_CARRY@')?((r.source.startsWith('FUND_NAV')?'NAV':'종가')+' '+r.source.split('@')[1]):'';
    const fx=!/^F\d{5}$/.test(r.code)&&!v.prices.some(q=>q.code===r.code)&&a.fxAsOf&&a.fxAsOf<a.date?'환율 '+a.fxAsOf:'';
    meta.textContent='이전 원천 '+[carry,fx].filter(Boolean).join(' · ');
    row.append(name,amount,meta);overview.append(row);
   }
  }else{const none=document.createElement('div');none.className='source-close-note734';none.textContent=a.sourceStage==='EXACT_SOURCE_PREVIEW734'?'승인된 시장별 기준일 원천 확인 · 확정 저장 전':'이전 원천을 사용한 종목 없음 · 확정 저장 전까지 잠정 상태';overview.append(none);}
 }else{
  const held=document.createElement('div');held.className='source-close-note734';held.textContent='잠정 평가 대기 · 거래·NAV·환율 등 원천 검증 필요';overview.append(held);
 }
}
