// Existing PWA only. The operating projection is in memory, never in the local financial cache.
// All values are displayed from a verified committed snapshot, not reconstructed with a stale quote.
// The existing app's configured legacy URL remains its connection identity.
// Only its read-projection action targets the separately approved endpoint.
// Never send an existing credential to a different or caller-supplied destination.
const _OPERATING_PROJECTION_LEGACY734 = 'https://script.google.com/macros/s/AKfycbyX82IyOI6U3qfJpgqij-abQXHyXd9at3sqH3Z3C9GjvKOUdTZmhTrSwUaCykRBQCgYGQ/exec';
const _OPERATING_PROJECTION_API734 = 'https://script.google.com/macros/s/AKfycbyLdmNehBetKe3yq1Uxn9pQ_VX3cMOibkjE4i_ZB76podNeu93QEbRV59eBA5gYGik/exec';
function _operatingProjectionRoute734(target){return String(target||'').trim()===_OPERATING_PROJECTION_LEGACY734?_OPERATING_PROJECTION_API734:'';}
// Bind the already-reviewed transport denylist as soon as the exact route is known.
function _bindOperatingLegacyRead734_(){const target=typeof GSHEET_API_URL==='undefined'?'':String(GSHEET_API_URL||'').trim();if(_operatingProjectionRoute734(target)&&typeof _issue734LegacyReadTargets_!=='undefined')_issue734LegacyReadTargets_.add(target);}
_bindOperatingLegacyRead734_();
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
 if(!d||d.target!==String(GSHEET_API_URL||'').trim()||d.connection!==getGsheetConnectionGeneration())return null;
 return d.payload.accountRows.map(r=>{
  const ep=typeof getEPByCode==='function'?getEPByCode(r.code):null;
  const fund=/^F\d{5}$/.test(r.code),quantity=fund?1:r.qty;
   const explicit=String(r.currency||'').toUpperCase(),currency=explicit==='USD'||explicit==='KRW'?explicit:(String(ep?.currency||'').toUpperCase()==='USD'?'USD':fund||/^\d{4}[0-9A-Z]{2}$/.test(r.code)?'KRW':'UNKNOWN');
   const usd=currency==='USD',a=typeof _operatingAux734!=='undefined'&&_operatingAux734?.target===d.target&&_operatingAux734.connection===d.connection?_operatingAux734:null;
  return {acct:r.account,name:r.name,code:r.code,type:r.type,sector:r.sector,fund,qty:quantity,cost:quantity?r.cost/quantity:0,costAmt:r.cost,
   price:fund?r.value:r.price,priceRaw:fund?r.value:r.price,priceUnverified:false,evalAmt:r.value,pnl:r.pnl,directFund:fund,storedKrw:true,
   pct:r.cost>0?r.pnl/r.cost*100:0,currency,fxRate:currency==='KRW'?1:0,
   taxType:a?.taxTypes?.[r.account]||'',...(usd?{usdMarketVerified:false,usdAmounts:null,usdEffects:null,usdEffectsReason:'원화 저장평가 · 통화별 분리 미확인'}:{})};
 });
}
// Summary-only override: authenticated, newer provisional valuation; no storage/table writes.
function _operatingProvisionalSummary734_(){
 const d=_operatingDisplay734;
 if(!d||d.target!==String(GSHEET_API_URL||'').trim()||d.connection!==getGsheetConnectionGeneration())return null;
 const p=d.payload,v=p?.closeOverlay?.provisional;
 if(!v||v.date<=p.date)return null;
 try{return _validateProvisionalClose734_(v,p.closeOverlay.date);}catch(_){return null;}
}
function _operatingPendingPositions734_(a,overlay){
 if(!a)return [];
 const close=new Set(overlay.prices.map(r=>r.code));
 return a.positions.filter(r=>r.source.includes('_CARRY@')||(!close.has(r.code)&&!/^F\d{5}$/.test(r.code)&&a.fxAsOf&&a.fxAsOf<a.date));
}
function _setOperatingSummaryBadge734_(p,v,previous=false){
 const badge=$el('dateBadge');
 if(badge){badge.textContent=(v?v.date:p.date)+(previous?' 이전 확인':'')+(v?' 잠정 평가':' 확정 평가');badge.style.display='inline-block';badge.className='date-badge'+(v?' date-badge-provisional734':'');}
}
function _acceptOperatingDisplay734(p,target,connection,manual=false){
 if(!_operatingProjectionRoute734(target))throw Error('DISPLAY_ROUTE_UNVERIFIED');
 if(typeof _issue734LegacyReadTargets_!=='undefined')_issue734LegacyReadTargets_.add(target);
 // Invalidate quote only when the authenticated connection, generation or capability changes.
 if(!_operatingDisplay734||_operatingDisplay734.target!==target||_operatingDisplay734.connection!==connection||_operatingDisplay734.payload.generation!==p.generation||p.liveReady!==true)_clearOperatingLiveQuote734();
 const prev=_operatingDisplay734,viewKey=x=>JSON.stringify([x.date,x.generation,x.accountRows,x.trades,x.dividends,x.dividendReadStatus,x.history,x.closeOverlay,x.liveReady]);
 const changed=_operatingTradeStale734||!prev||prev.target!==target||prev.connection!==connection||viewKey(prev.payload)!==viewKey(p);
 _operatingTradeStale734=false;
 _operatingDisplay734={target,connection,payload:p};if(changed)_operatingReadRevision734++;
 if(typeof requestGsheetActionJson==='function')void _refreshOperatingAux734_(manual);
 if(changed)refreshAll({preserveTabBar:true});
 _setOperatingDisplayLabels734();
 if(typeof currentView!=='undefined'&&currentView==='gsheet'&&typeof renderView==='function'&&!$el('gsheetAccessTokenInput')?.value)renderView(true);
 _renderOwnerTradeLink734_();
 _renderOperatingCloseOverlay734_(p);
 const provisional=typeof _verifiedOperatingPricingRows734_==='function'&&_verifiedOperatingPricingRows734_()?_operatingProvisionalSummary734_():null;
 _setOperatingSummaryBadge734_(p,provisional);
 setStatusLabel(provisional?'🟠 '+provisional.date+' 잠정 평가 · '+provisional.count+'종목 · 확정 저장 '+p.date:'✅ '+p.date+' 확정 평가 · '+p.latest.count+'종목 · 원천 저장값과 일치',provisional?'warn':'ok');
}
// Probe the existing credential on the new read-only endpoint before replacing any stored credential.
async function _probeOperatingDisplayCredential734(token,target,connection){
 const route=_operatingProjectionRoute734(target);if(!route)return null;
 const res=await requestGsheetFormJson('getOperatingProjection734',{}, {targetUrl:route,accessTokenOverride:token,timeoutMs:20000,retry:0,preserveError:true,fetchOptions:{cache:'no-store'}});
 if(target!==String(GSHEET_API_URL||'').trim()||connection!==getGsheetConnectionGeneration())return null;
 return {..._validateOperatingDisplay734(res?.projection),liveReady:res?.capabilities?.nhLiveRead===true};
}
async function _refreshOperatingDisplay734({manual=false}={}){
 const target=String(GSHEET_API_URL||'').trim(),connection=getGsheetConnectionGeneration(),token=getGsheetAccessToken();
 const date=$el('quickDateInput');
 const route=_operatingProjectionRoute734(target);
 if(!route)return false;
 _setOperatingDisplayLabels734();
 if(!token){setStatusLabel('⚠️ 운영 조회 인증 미확인 · 원본 변경 없음','warn');return false;}
 if(_operatingRead734?.target===target&&_operatingRead734.connection===connection)return _operatingRead734.run;
 const before=_operatingDisplay734;
 const run=(async()=>{
  try{
   const res=await requestGsheetFormJson('getOperatingProjection734',{}, {targetUrl:route,timeoutMs:20000,retry:0,preserveError:true,fetchOptions:{cache:'no-store'}});
   if(target!==String(GSHEET_API_URL||'').trim()||connection!==getGsheetConnectionGeneration())return false;
   const p={..._validateOperatingDisplay734(res?.projection),liveReady:res?.capabilities?.nhLiveRead===true};
   if(before?.target===target&&before.connection===connection&&p.generation<before.payload.generation)throw Error('DISPLAY_STALE');
   _acceptOperatingDisplay734(p,target,connection,manual);
   return true;
  }catch(_){
   if(target===String(GSHEET_API_URL||'').trim()&&connection===getGsheetConnectionGeneration()&&before?.target===target&&before.connection===connection){
    _operatingTradeStale734=true;_operatingReadRevision734++;
    if(typeof renderView==='function'&&typeof currentView!=='undefined'&&currentView!=='history')renderView(true);
    _setOperatingSummaryBadge734_(before.payload,_operatingProvisionalSummary734_(),true);
    setStatusLabel('⚠️ 최신 평가 재조회 실패 · 이전 확인값 표시 · 다시 조회하세요','warn');
    return true; // retain only the previously verified display; never overlay a legacy quote.
   }
   setStatusLabel('⚠️ 운영 조회 자료 미확인 · 기존 원장으로 대체하지 않습니다','warn');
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

// Read-only live quotes are a distinct capability, never a fallback to a stored
// snapshot or to the old GAS current-price path. The provider adapter must be
// activated separately; the currently deployed saved-evaluation service alone
// does not imply the live capability is available.
function _operatingDisplayStatus734(target,connection){
 const d=_operatingDisplay734;
 if(!d||d.target!==target||d.connection!==connection||!_operatingProjectionRoute734(target))return null;
 const p=d.payload;
 const a=p.operatingStatus;
 const status=a?.state==='OWNER_LEASE_VERIFIED_NOT_FINANCIAL_PUBLICATION'&&a.storedGeneration===p.generation&&a.storedDate===p.date&&a.storedCount===p.latest.count&&a.operatingSchedules===8&&Number.isFinite(Date.parse(a.checkedAt))&&Date.parse(a.checkedAt)<=Date.now()&&Number.isSafeInteger(a.expiresAt)&&a.expiresAt>Date.now()?a:null;
 return {date:p.date,generation:p.generation,count:p.latest.count,liveReady:p.liveReady===true,operatingStatus:status};
}
function _setOperatingDisplayLabels734(){
 _bindOperatingLegacyRead734_();
 const full=$el('quickFetchBtn'),live=$el('quickPriceBtn'),date=$el('quickDateInput');
 const set=(el,label,title)=>{if(!el)return;const span=el.querySelector('span');if(span)span.textContent=label;else el.setAttribute('aria-label',label);el.title=title;el.setAttribute('aria-label',label);};
 if(date){date.value=getDateStr(0);date.disabled=true;date.dataset.operatingHeld734='1';date.title='과거일: 손익 그래프 특정일 조회';}
 set(full,'저장 평가 조회','검증된 마지막 금융 저장 평가를 다시 읽습니다. 저장/발행하지 않습니다.');
 set($el('btn-export-data'),'조회 보고서','복원용 백업이 아닌 인증 조회 자료입니다.');
 for(const id of ['btn-trigger-import','btn-open-reset-dialog']){const b=$el(id);if(b){b.disabled=true;b.dataset.operatingHeld734='1';b.title='조회 전용 앱에서는 금융 원장 복원·초기화를 사용하지 않습니다.';}}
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
 const summaryLine=document.createElement('summary');summaryLine.textContent=a?'잠정 평가 상세 · 이전 원천 '+pending.length+'종목':'잠정 평가 대기 · 확정 종가 '+v.count+'종목';overview.append(summaryLine);panel.append(overview);
 const note=document.createElement('div');note.className='source-close-note734';note.textContent='확정 저장 '+p.date+' · 아래 종목 목록·손익 그래프는 확정 저장 기준입니다.';overview.append(note);
 if(a){
  const fmt=n=>n.toLocaleString('ko-KR')+'원';
  const reason=document.createElement('div');reason.className='source-close-title734 source-close-note734';reason.textContent='잠정 평가는 확인된 종가와 아직 확정되지 않은 원천의 최근 저장값을 반영합니다. 확정 이력 미저장.';overview.append(reason);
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
  }else{const none=document.createElement('div');none.className='source-close-note734';none.textContent='이전 원천을 사용한 종목 없음 · 확정 저장 전까지 잠정 상태';overview.append(none);}
 }else{
  const held=document.createElement('div');held.className='source-close-note734';held.textContent='잠정 평가 대기 · 거래·NAV·환율 등 원천 검증 필요';overview.append(held);
 }
}

// Issue #734: both trade menus consume the already authenticated, verified
// display envelope; no legacy restore, local ledger mutation or writer call.
let _operatingTradeStale734=false;
const _operatingTradeFilters734={trades:{query:'',account:'',type:''},tradegroup:{query:'',account:'',type:''}};
function _operatingTradeModel734_(){
 const target=String(GSHEET_API_URL||'').trim();
 if(!_operatingProjectionRoute734(target))return null;
 const d=_operatingDisplay734;
 if(!d||d.target!==target||d.connection!==getGsheetConnectionGeneration())return {state:'unavailable',rows:[]};
 const p=d.payload;
 if(!p||!Array.isArray(p.trades)||!Number.isSafeInteger(p.generation)||p.generation<1||
    !/^\d{4}-\d{2}-\d{2}$/.test(p.date))return {state:'invalid',rows:[]};
 const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&
    !isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 if(p.trades.some(t=>!t||!validDate(t.date)||t.date>p.date||
   typeof t.tradeType!=='string'||!t.tradeType||typeof t.acct!=='string'||!t.acct||
   typeof t.name!=='string'||!t.name||!['string','number'].includes(typeof t.code)))
  return {state:'invalid',rows:[]};
 // Keep same-day source ordering; never invent IDs or deduplicate legitimate
 // identical transactions. Missing amounts stay unverified, not zero.
 const rows=p.trades.map((t,i)=>({...t,code:String(t.code),_displayOrder:i}))
   .sort((a,b)=>b.date.localeCompare(a.date)||b._displayOrder-a._displayOrder);
 return {state:'verified',date:p.date,generation:p.generation,rows,accountRows:p.accountRows||[],
  latest:rows[0]?.date||null,stale:_operatingTradeStale734};
}
function _operatingTradeType734_(kind){
 return ({buy:'매수',sell:'매도',split:'분할',merge:'병합',reverse_split:'병합'})[kind]||String(kind||'기타');
}
function _operatingTradeNumber734_(n){
 if(n===null||n===undefined||n===''||(typeof n!=='number'&&typeof n!=='string')||
   !Number.isFinite(Number(n)))return null;
 return Number(n);
}
function _operatingTradeFiltered734_(model,filter){
 const q=String(filter.query||'').toLocaleLowerCase('ko').trim().replace(/\s+/g,'');
 return model.rows.filter(t=>(!filter.account||t.acct===filter.account)&&
  (!filter.type||t.tradeType===filter.type)&&(!q||
   [t.name,t.code].some(v=>String(v).toLocaleLowerCase('ko').replace(/\s+/g,'').includes(q))));
}
function _operatingTradeTable734_(rows){
 const esc=_escapeHtml,n=x=>{const v=_operatingTradeNumber734_(x);return v===null?'미확인':esc(v.toLocaleString('ko-KR',{maximumFractionDigits:8}));};
 return '<div style="overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%;border:1px solid var(--border);border-radius:9px">'+
 '<table class="tbl-inner-sm" style="min-width:570px;width:100%"><thead><tr>'+
 ['일자','구분','계좌','종목 / 코드','수량','단가(원)','금액(원)'].map(x=>'<th style="white-space:nowrap;padding:8px;text-align:left">'+x+'</th>').join('')+
 '</tr></thead><tbody>'+rows.map(t=>{
  const q=_operatingTradeNumber734_(t.qty),p=_operatingTradeNumber734_(t.price),normal=['buy','sell'].includes(t.tradeType);
  const amount=normal&&q!==null&&p!==null&&Number.isFinite(q*p)?n(q*p):'—';
  const type=esc(_operatingTradeType734_(t.tradeType)),ratio=!normal&&_operatingTradeNumber734_(t.ratio)!==null?' · 비율 '+n(t.ratio):'';
  return '<tr data-operating-trade-row734="1" style="border-bottom:1px solid var(--border)">'+
   [esc(t.date),type+ratio,esc(t.acct),esc(t.name)+' <small>'+esc(t.code)+'</small>',n(t.qty),n(t.price),amount]
    .map((v,i)=>'<td style="padding:7px 8px;'+(i>=4?'text-align:right;white-space:nowrap':'')+'">'+v+'</td>').join('')+'</tr>';
 }).join('')+'</tbody></table></div>';
}
function _operatingTradeContents734_(model,filter,grouped){
 if(model.state!=='verified')return '<p class="empty-msg">'+(model.state==='invalid'?'거래 표시 자료 검증 실패. 원장 자체가 비어 있다는 뜻이 아닙니다.':'검증된 거래 조회 자료가 아직 없습니다. 조회하거나 소유자 원장에서 확인하세요.')+'</p>';
 const list=_operatingTradeFiltered734_(model,filter);
 const count=k=>model.rows.filter(x=>x.tradeType===k).length;
 const info='<p data-operating-trade-count734="1" style="margin:8px 0;line-height:1.5">전체 '+model.rows.length.toLocaleString()+'건 · 매수 '+count('buy')+'건 · 매도 '+count('sell')+'건 · 기타 '+(model.rows.length-count('buy')-count('sell'))+'건<br>검색 결과 '+list.length.toLocaleString()+'건</p>';
 if(!list.length)return info+'<p class="empty-msg">'+(model.rows.length?'검색 결과가 없습니다.':'확정 기준일까지 서버에 표시 가능한 거래가 없습니다.')+'</p>';
 if(!grouped)return info+_operatingTradeTable734_(list);
 const groups=new Map();
 for(const t of list){const key=t.code||('name:'+t.name);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t);}
 const esc=_escapeHtml;
 return info+[...groups.values()].sort((a,b)=>a[0].name.localeCompare(b[0].name,'ko')||a[0].code.localeCompare(b[0].code))
 .map(rs=>'<details data-operating-trade-group734="1"'+(groups.size===1&&filter.query?' open':'')+' style="margin:6px 0;border:1px solid var(--border);border-radius:9px;padding:10px">'+
  '<summary style="cursor:pointer;line-height:1.5;overflow-wrap:anywhere">'+esc(rs[0].name)+' <small>'+esc(rs[0].code)+'</small> · '+rs.length+'건</summary>'+
  _operatingTradeTable734_(rs)+'</details>').join('');
}
function _renderOperatingTrades734_(area,grouped=false){
 const model=_operatingTradeModel734_();if(model===null)return false;
 const mode=grouped?'tradegroup':'trades',f=_operatingTradeFilters734[mode],esc=_escapeHtml;
 const accounts=[...new Set(model.rows.map(t=>t.acct))].sort((a,b)=>a.localeCompare(b,'ko'));
 const types=[...new Set(model.rows.map(t=>t.tradeType))];
 if(f.account&&!accounts.includes(f.account))f.account='';
 if(f.type&&!types.includes(f.type))f.type='';
 const options=(items,selected,label)=>items.map(x=>'<option value="'+esc(x)+'"'+(x===selected?' selected':'')+'>'+esc(label(x))+'</option>').join('');
 area.innerHTML='<section data-operating-trade734="'+mode+'" class="p-0-4">'+
  '<h3 class="h3-section">'+(grouped?'종목별 거래내역':'거래 관리')+'</h3>'+
  '<p style="line-height:1.5" data-operating-trade-basis734="1">'+(model.state==='verified'?
    '확정 평가 기준 '+esc(model.date)+'까지 · 최근 표시 거래일 '+esc(model.latest||'없음')+(model.stale?' · 이전 확인 자료 (재조회 실패)':' · 검증된 서버 조회 자료'):
    '서버 거래 표시 자료 미확인')+'</p>'+
  '<p class="txt-muted-68" style="line-height:1.5">조회 전용입니다. 평가 기준일 이후 최신 거래·등록·정정은 소유자 원장에서 확인하세요. 거래 ID·메모 및 정확한 실현손익은 이 조회 자료에 포함되지 않습니다.</p>'+
  '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0"><button type="button" class="btn-sm" data-operating-trade-action734="refresh">서버 거래 조회</button>'+
  '<button type="button" class="btn-sm" data-operating-trade-action734="owner">최신 원장 · 등록/정정</button></div>'+
  '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px"><input type="search" aria-label="종목명·코드 검색" placeholder="종목명·코드 검색" data-operating-trade-filter734="query" value="'+esc(f.query)+'" style="flex:1;min-width:120px;max-width:100%">'+
  '<select aria-label="계좌" data-operating-trade-filter734="account"><option value="">전체 계좌</option>'+options(accounts,f.account,x=>x)+'</select>'+
  '<select aria-label="거래 구분" data-operating-trade-filter734="type"><option value="">전체 거래</option>'+options(types,f.type,_operatingTradeType734_)+'</select></div>'+
  '<div data-operating-trade-body734="1">'+_operatingTradeContents734_(model,f,grouped)+'</div></section>';
 if(!area._operatingTradeEvents734){
  area._operatingTradeEvents734=true;
  const filterEvent=e=>{
   const field=e.target.closest?.('[data-operating-trade-filter734]'),root=field?.closest('[data-operating-trade734]');
   if(!root||!area.contains(root)||e.isComposing)return;
   const key=field.dataset.operatingTradeFilter734,mode=root.dataset.operatingTrade734;
   if(!['query','account','type'].includes(key)||!_operatingTradeFilters734[mode])return;
   _operatingTradeFilters734[mode][key]=field.value;
   const current=_operatingTradeModel734_();
   if(current)root.querySelector('[data-operating-trade-body734]').innerHTML=_operatingTradeContents734_(current,_operatingTradeFilters734[mode],mode==='tradegroup');
  };
  area.addEventListener('input',filterEvent);area.addEventListener('change',filterEvent);
  area.addEventListener('compositionend',filterEvent);
  area.addEventListener('click',async e=>{
   const button=e.target.closest?.('[data-operating-trade-action734]'),root=button?.closest('[data-operating-trade734]');
   if(!root||!area.contains(root))return;
   if(button.dataset.operatingTradeAction734==='owner'){
    // Fixed same owner-only editor; no transaction mutation on this page.
    if(!_openOwnerTradeManagement734_())showToast('Google 소유자 원장 연결을 먼저 확인하세요.','warn');
   }else if(button.dataset.operatingTradeAction734==='refresh'){
    button.disabled=true;
    try{
     const ok=await _refreshOperatingDisplay734({manual:true});
     if(!ok)showToast('서버 거래 자료를 확인하지 못했습니다. 기준일·연결 상태를 확인하세요.','warn');
     if(area.contains(root))_renderOperatingTrades734_(area,root.dataset.operatingTrade734==='tradegroup');
    }finally{if(area.contains(button))button.disabled=false;}
   }
  });
 }
 return true;
}

// Common verified read context for all managed views. The projection is never
// written into the mutable legacy portfolio stores. Unknown is not zero.
let _operatingReadRevision734=0, _operatingAux734=null, _operatingAuxFlight734=null;
function _operatingManaged734_(){return !!_operatingProjectionRoute734(String(typeof GSHEET_API_URL==='undefined'?'':GSHEET_API_URL||'').trim());}
function _operatingReadContext734_(){
 if(!_operatingManaged734_())return null;
 const target=String(GSHEET_API_URL||'').trim(),connection=getGsheetConnectionGeneration(),d=_operatingDisplay734;
 const aux=_operatingAux734?.target===target&&_operatingAux734.connection===connection?_operatingAux734:null;
 if(!d||d.target!==target||d.connection!==connection||!d.payload)return {state:'unavailable',aux};
 const m=_operatingTradeModel734_(),p=d.payload;
 if(m?.state!=='verified'||!Array.isArray(p.accountRows))return {state:'invalid',aux};
 const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!isNaN(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
 const validDividend=x=>x&&typeof x.code==='string'&&x.code&&typeof x.name==='string'&&x.name&&
  validDay(x.recordDate)&&validDay(x.payDate)&&x.payDate>=x.recordDate&&typeof x.perShareKrw==='number'&&Number.isFinite(x.perShareKrw)&&x.perShareKrw>0&&typeof x.source==='string';
 const dividendValid=Array.isArray(p.dividends)&&p.dividends.every(validDividend)&&new Set(p.dividends.map(x=>JSON.stringify([x.code,x.recordDate,x.payDate,x.source]))).size===p.dividends.length;
 const dividends=dividendValid?p.dividends.slice().sort((a,b)=>b.payDate.localeCompare(a.payDate)||a.code.localeCompare(b.code)):null;
 const cashflowReady=m.rows.length>0&&m.rows.every(t=>['buy','sell'].includes(t.tradeType)?
  _operatingTradeNumber734_(t.qty)>0&&_operatingTradeNumber734_(t.price)>0:
  ['split','merge','reverse_split'].includes(t.tradeType)&&(_operatingTradeNumber734_(t.fractionalCash)??0)===0&&_operatingTradeNumber734_(t.ratio)>0);
 const accounts=[...new Set(p.accountRows.map(x=>x.account).concat(m.rows.map(x=>x.acct)))].sort((a,b)=>a.localeCompare(b,'ko'));
 const master=new Map();for(const t of m.rows)if(t.code&&!master.has(t.code))master.set(t.code,{code:t.code,name:t.name,type:t.assetType||'',held:false});
 for(const a of p.accountRows)master.set(a.code,{code:a.code,name:a.name,type:a.type||'',sector:a.sector||'',held:true});
 return {state:'verified',date:p.date,generation:p.generation,stale:m.stale,accounts,master:[...master.values()],
  latest:p.latest,accountRows:p.accountRows,trades:m.rows,dividends,history:Array.isArray(p.history)?p.history:null,
  closeOverlay:p.closeOverlay??null,cashflowTrades:cashflowReady?m.rows:null,dividendStatus:['VERIFIED','STALE','UNAVAILABLE'].includes(p.dividendReadStatus)?p.dividendReadStatus:null,aux};
}
function _operatingCashflowSource734_(){
 const c=_operatingReadContext734_();
 return c===null?undefined:c.state==='verified'?c.cashflowTrades:null;
}
function _operatingVerifiedPendingDate734_(){
 const c=_operatingReadContext734_(),v=c?.closeOverlay?.provisional;
 try{return c?.state==='verified'&&v&&v.date>c.date&&_validateProvisionalClose734_(v,c.closeOverlay.date)?v.date:null;}catch(_){return null;}
}
function _operatingNumber734_(n){const x=_operatingTradeNumber734_(n);return x!==null&&x>=0?x:null;}
function _operatingAuxFromSettings734_(s){
 if(!s||typeof s!=='object')return {state:'unavailable',property:null,loan:null,schedule:null,taxTypes:null};
 const r=s.REAL_ESTATE,l=s.LOAN,propertyValue=_operatingNumber734_(r?.currentValue),loanBalance=_operatingNumber734_(l?.balance),original=_operatingNumber734_(l?.originalAmt);
 // A default zero is never proof of a debt-free household or no property.
 const property=propertyValue>0?{value:propertyValue,name:String(r.name||'보유 부동산'),purchasePrice:_operatingNumber734_(r.purchasePrice)}:null;
 const loan=loanBalance>0||(loanBalance===0&&original>0&&_operatingNumber734_(l.remainingMonths)===0)?
  {balance:loanBalance,originalAmt:original,annualRate:_operatingNumber734_(l.annualRate),remainingMonths:_operatingNumber734_(l.remainingMonths)}:null;
 const schedule=Array.isArray(s.LOAN_SCHEDULE)&&s.LOAN_SCHEDULE.length>0&&s.LOAN_SCHEDULE.every(x=>x&&typeof x.date==='string'&&/^\d{4}-\d{2}$/.test(x.date)&&['balance','principal','interest'].every(k=>_operatingNumber734_(x[k])!==null))&&
  new Set(s.LOAN_SCHEDULE.map(x=>x.date)).size===s.LOAN_SCHEDULE.length?s.LOAN_SCHEDULE.map(x=>({date:x.date,balance:Number(x.balance),principal:Number(x.principal),interest:Number(x.interest)})).sort((a,b)=>a.date.localeCompare(b.date)):null;
 const classify=x=>{const k=String(x||'').trim().toUpperCase();return ({'일반':'일반',NORMAL:'일반',GENERAL:'일반',ISA:'ISA','연금':'연금저축','연금저축':'연금저축',PENSION:'연금저축',PENSION_SAVINGS:'연금저축',IRP:'IRP'})[k]||null;};
 const taxTypes=Object.create(null),conflicts=new Set(),put=(name,t)=>{const k=classify(t);if(typeof name!=='string'||!name||!k)return;if(taxTypes[name]&&taxTypes[name]!==k)conflicts.add(name);else taxTypes[name]=k;};
 if(s.ACCT_TAX_TYPES&&typeof s.ACCT_TAX_TYPES==='object'&&!Array.isArray(s.ACCT_TAX_TYPES))Object.entries(s.ACCT_TAX_TYPES).forEach(([n,t])=>put(n,t));
 if(Array.isArray(s.ACCOUNTS_MASTER))s.ACCOUNTS_MASTER.forEach(x=>put(x?.displayName,x?.taxType));
 conflicts.forEach(n=>delete taxTypes[n]);
 return {state:property&&loan?'verified':property||loan?'partial':'unavailable',property,loan,schedule,taxTypes:Object.keys(taxTypes).length?taxTypes:null};
}
function _mergeOperatingAux734_(before,result,target,connection,now){
 const next={target,connection,attemptAt:now,readAt:now,components:{},taxTypeFreshness:{}};
 for(const key of ['property','loan','schedule']){
  const received=result[key]!=null,old=before?.[key]??null;
  next[key]=received?result[key]:old;
  next.components[key]={readAt:received?now:(before?.components?.[key]?.readAt||before?.readAt||null),stale:!received&&old!==null,available:next[key]!==null};
 }
 const taxes=Object.create(null), names=new Set([...Object.keys(before?.taxTypes||{}),...Object.keys(result.taxTypes||{})]);
 for(const name of names){
  const received=Object.prototype.hasOwnProperty.call(result.taxTypes||{},name);
  taxes[name]=received?result.taxTypes[name]:before.taxTypes[name];
  next.taxTypeFreshness[name]={readAt:received?now:(before?.taxTypeFreshness?.[name]?.readAt||before?.readAt||null),stale:!received};
 }
 next.taxTypes=names.size?taxes:null;
 next.components.taxTypes={readAt:result.taxTypes?now:(before?.components?.taxTypes?.readAt||before?.readAt||null),stale:[...names].some(n=>next.taxTypeFreshness[n].stale),available:!!next.taxTypes};
 next.state=next.property&&next.loan?'verified':next.property||next.loan||next.schedule||next.taxTypes?'partial':'unavailable';
 next.stale=Object.values(next.components).some(c=>c.stale);
 return next;
}
async function _refreshOperatingAux734_(manual=false){
 if(!_operatingManaged734_()||typeof requestGsheetActionJson!=='function'||typeof getGsheetConnectionGeneration!=='function')return false;
 const target=String(GSHEET_API_URL||'').trim(),connection=getGsheetConnectionGeneration();
 if(_operatingAuxFlight734?.target===target&&_operatingAuxFlight734.connection===connection)return _operatingAuxFlight734.run;
 const before=_operatingAux734?.target===target&&_operatingAux734.connection===connection?_operatingAux734:null;
 const age=before?Date.now()-Date.parse(before.attemptAt||before.readAt):Infinity;
 if(!manual&&before&&age>=0&&age<(before.state==='verified'&&!before.stale?300000:60000))return before.state!=='unavailable';
 const run=(async()=>{
  let result;
  try{
   // This is the existing approved read action, NOT loadRealEstateSettings:
   // the latter may persist a recomputed loan balance during restoration.
   const r=await requestGsheetActionJson('getSettings',{}, {targetUrl:target,timeoutMs:10000,retry:0,preserveError:true});
   result=r?.status==='ok'?_operatingAuxFromSettings734_(r.settings):_operatingAuxFromSettings734_(null);
   if((!result.property||!result.loan)&&target===String(GSHEET_API_URL||'').trim()&&connection===getGsheetConnectionGeneration()){
    const a=await requestGsheetActionJson('getRealEstateSettings',{}, {targetUrl:target,timeoutMs:10000,retry:0,preserveError:true});
    if(a?.status==='ok'){const q=_operatingAuxFromSettings734_(a.settings),property=q.property||result.property,loan=q.loan||result.loan;result={...result,property,loan,schedule:q.schedule||result.schedule,state:property&&loan?'verified':property||loan?'partial':'unavailable'};}
   }
  }catch(_){result=_operatingAuxFromSettings734_(null);}
  if(target!==String(GSHEET_API_URL||'').trim()||connection!==getGsheetConnectionGeneration())return false;
  const now=new Date().toISOString();
  const next=_mergeOperatingAux734_(before,result,target,connection,now);
  const key=a=>JSON.stringify(a?[a.state,a.property,a.loan,a.schedule,a.taxTypes,a.stale,Object.fromEntries(Object.entries(a.components||{}).map(([k,v])=>[k,v.stale])),Object.fromEntries(Object.entries(a.taxTypeFreshness||{}).map(([k,v])=>[k,v.stale]))]:null);
  const changed=key(next)!==key(before);_operatingAux734=next;
  if(changed){_operatingReadRevision734++;if(typeof recomputeRows==='function')recomputeRows();if(typeof renderSummary==='function')renderSummary();
   if(typeof currentView!=='undefined'&&['asset','plan','stocks','acct','sector','merge','gsheet'].includes(currentView)&&typeof renderView==='function')renderView(true);
   if(typeof currentView!=='undefined'&&['acct','sector','merge'].includes(currentView)&&typeof renderDonut==='function')renderDonut();}
  return result.state!=='unavailable';
 })();
 _operatingAuxFlight734={target,connection,run};try{return await run;}finally{if(_operatingAuxFlight734?.run===run)_operatingAuxFlight734=null;}
}
function _operatingDividendQty734_(trades,code,date,account=''){
 const accounts=new Map();
 const list=trades.filter(t=>t.code===code&&t.date<=date&&(!account||t.acct===account)).sort((a,b)=>a.date.localeCompare(b.date)||a._displayOrder-b._displayOrder);
 for(const t of list){
  let qty=accounts.get(t.acct)||0;const n=_operatingNumber734_(t.qty);
  if(t.tradeType==='buy'||t.tradeType==='sell'){if(n===null)return null;qty+=t.tradeType==='buy'?n:-n;}
  else if(['split','merge','reverse_split'].includes(t.tradeType)){const ratio=_operatingNumber734_(t.ratio);if(!(ratio>0)||!(qty>0)||(t.fractionalCash!=null&&t.fractionalCash!==''&&Number(t.fractionalCash)!==0))return null;qty=t.tradeType==='split'?qty*ratio:qty/ratio;}
  else return null;
  if(qty< -1e-8||!Number.isFinite(qty))return null;
  accounts.set(t.acct,Math.max(0,qty));
 }
 return [...accounts.values()].reduce((n,v)=>n+v,0);
}
function _operatingDividendRows734_(c,account=''){
 if(c?.state!=='verified'||!Array.isArray(c.dividends))return null;
 return c.dividends.map(r=>({...r,qtyBasis:r.recordDate<=c.date?_operatingDividendQty734_(c.trades,r.code,r.recordDate,account):null}));
}
const _operatingSection734_=(title,body)=>'<section class="card-12-p20" style="max-width:100%;overflow:hidden"><h3 class="h3-section">'+title+'</h3>'+body+'</section>';
function _operatingBasisText734_(c){return c?.state==='verified'?'확정 저장 '+_escapeHtml(c.date)+' · 조회 전용'+(c.stale?' · 이전 확인 자료':''):'서버 조회 자료 미확인';}
function _operatingReadTable734_(headers,rows){
 return '<div style="overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch"><table class="tbl-inner-sm" style="min-width:540px;width:100%"><thead><tr>'+headers.map(v=>'<th style="white-space:nowrap;padding:7px">'+_escapeHtml(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(rs=>'<tr>'+rs.map(v=>'<td style="padding:7px;white-space:nowrap">'+_escapeHtml(String(v??'미확인'))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const _operatingFmt734_=x=>x===null||x===undefined||!Number.isFinite(Number(x))?'미확인':Number(x).toLocaleString('ko-KR',{maximumFractionDigits:4});
function _operatingAuxHtml734_(c){
 const a=c?.aux;
 const staleNames=Object.entries(a?.components||{}).filter(([,v])=>v.stale).map(([k])=>({property:'부동산',loan:'대출',schedule:'상환 일정',taxTypes:'계좌 세제유형'})[k]);
 return (staleNames.length?'<p style="color:var(--amber)">재조회 미확인 · 이전 설정 유지: '+staleNames.join(' · ')+'</p>':'')+'<p style="line-height:1.5">부동산·대출 설정: '+(a?.state==='verified'?(a.stale?'이전 확인 설정 · 재조회 실패, 실잔액 별도 확인':'기존 저장 설정 조회 (현재 시세·실제 상환 잔액 별도 확인)'):a?.state==='partial'?'일부 확인 · 나머지 미확인':'미확인 · 0원으로 계산하지 않음')+'</p>'+
  _operatingReadTable734_(['항목','저장 설정'],[['부동산 시가',_operatingFmt734_(a?.property?.value)],['부동산 취득가',_operatingFmt734_(a?.property?.purchasePrice)],['주담대 잔액',_operatingFmt734_(a?.loan?.balance)],['대출 금리',a?.loan?.annualRate!=null?_operatingFmt734_(a.loan.annualRate)+'%':'미확인'],['남은 기간',a?.loan?.remainingMonths!=null?_operatingFmt734_(a.loan.remainingMonths)+'개월':'미확인']])+
  '<p class="txt-muted-68">상환 일정 '+(a?.schedule?a.schedule.length+'개월 저장 자료':'미확인')+' · 금융 원본·설정은 변경하지 않습니다.</p>';
}
function _operatingCommonButtons734_(area){
 if(area._operatingCommonEvents734)return;area._operatingCommonEvents734=true;
 const markDraft=d=>{
  if(!d||!area.contains(d))return;
  _operatingPlanDraft734[d.dataset.operatingPlanInput734]=d.value;
  const result=d.closest('section')?.querySelector('[data-operating-scenario-result734]');
  if(result)result.textContent='입력 변경 · 가정 계산 버튼을 눌러 다시 계산하세요.';
 };
 area.addEventListener('input',e=>markDraft(e.target.closest?.('[data-operating-plan-input734]')));
 area.addEventListener('change',e=>{const draft=e.target.closest?.('[data-operating-plan-input734]');markDraft(draft);
  const d=e.target.closest?.('[data-operating-div-filter734]');if(d&&area.contains(d)){const k=d.dataset.operatingDivFilter734;if(['year','code','account'].includes(k)){_operatingDividendFilter734[k]=d.value;renderView(true);}}
  const a=e.target.closest?.('[data-operating-loan-filter734]');if(a&&area.contains(a)){_operatingLoanFilter734=a.value;renderView(true);}
 });
 area.addEventListener('click',async e=>{
  const calc=e.target.closest?.('[data-operating-scenario734]');if(calc&&area.contains(calc)){_renderOperatingScenarioResult734_(calc.dataset.operatingScenario734,area);return;}
  const b=e.target.closest?.('[data-operating-common734]');if(!b||!area.contains(b))return;
  const a=b.dataset.operatingCommon734;
  if(a==='owner'){if(!_openOwnerTradeManagement734_())showToast('소유자 원장 연결을 확인하세요.','warn');}
  if(a==='aux'){b.disabled=true;try{await _refreshOperatingAux734_(true);}finally{if(area.contains(b))b.disabled=false;}}
  if(a==='refresh'){b.disabled=true;try{await _refreshOperatingDisplay734({manual:true});if(typeof renderView==='function')renderView(true);}finally{if(area.contains(b))b.disabled=false;}}
  if(a==='export')_exportOperatingReport734_();
 });
}
function _operatingButton734_(key,label){return '<button type="button" class="btn-sm" data-operating-common734="'+key+'">'+label+'</button>';}
const _operatingDividendFilter734={year:'',code:'',account:''};
let _operatingLoanFilter734='ALL';
function _operatingSelect734_(attr,key,label,options,value){
 const esc=_escapeHtml;return '<label style="display:inline-flex;gap:5px;align-items:center;margin:4px">'+esc(label)+'<select aria-label="'+esc(label)+'" '+attr+'="'+esc(key)+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
}
function _operatingDividendFilteredRows734_(c,f){
 const ds=_operatingDividendRows734_(c,f.account);
 return ds===null?null:ds.filter(r=>(!f.year||r.payDate.startsWith(f.year+'-'))&&(!f.code||r.code===f.code)&&(!f.account||r.qtyBasis!==null&&r.qtyBasis>0));
}
function _renderOperatingDividends734_(area){
 const c=_operatingReadContext734_();if(c===null)return false;
 const all=_operatingDividendRows734_(c),symbols=all?new Set(all.map(x=>x.code)).size:null,f=_operatingDividendFilter734;
 const summary=all&&all.length?'공시 분배금 '+all.length+'건 / '+symbols+'종목'+(c.dividendStatus==='STALE'?' · 이전 확인 자료':''):c.dividendStatus==='VERIFIED'?'공시 분배금 0건 (확인 범위, 무배당 단정 아님)':'공시 분배금 자료 미확인 (무배당 아님)';
 const yrs=[...new Set((all||[]).map(r=>r.payDate.slice(0,4)))].sort().reverse(),codes=[...new Map((all||[]).map(r=>[r.code,r.name])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'ko')),accounts=c.accounts||[];
 if(f.year&&!yrs.includes(f.year))f.year='';if(f.code&&!codes.some(x=>x[0]===f.code))f.code='';if(f.account&&!accounts.includes(f.account))f.account='';
 const ds=_operatingDividendFilteredRows734_(c,f),known=(ds||[]).filter(x=>x.qtyBasis!==null);
 const unknown=(_operatingDividendRows734_(c,f.account)||[]).filter(r=>r.qtyBasis===null&&(!f.year||r.payDate.startsWith(f.year+'-'))&&(!f.code||r.code===f.code)),missing=unknown.length;
 const estimate=known.length?known.reduce((n,r)=>n+r.qtyBasis*r.perShareKrw,0):null;
 const selects=_operatingSelect734_('data-operating-div-filter734','year','지급연도',[['','전체'],...yrs.map(y=>[y,y])],f.year)+_operatingSelect734_('data-operating-div-filter734','code','배당 종목',[['','전체'],...codes.map(([code,name])=>[code,name+' '+code])],f.code)+_operatingSelect734_('data-operating-div-filter734','account','원장 참고 계좌',[['','전체'],...accounts.map(a=>[a,a])],f.account);
 area.innerHTML=_operatingSection734_('배당 · 분배금 이력','<p>'+_operatingBasisText734_(c)+'</p><p><strong data-operating-div-count734="1">'+summary+'</strong></p>'+
  '<p style="line-height:1.5">주당 공시 금액입니다. 기준일 원장 거래일 수량은 참고로, 결제일·실입금·원천세를 확인한 값이 아닙니다.</p>'+
  _operatingButton734_('refresh','서버 조회')+' '+_operatingButton734_('owner','소유자 원장')+'<div>'+selects+'</div>'+
  (ds===null?'<p>공시 자료 미확인</p>':'<p data-operating-div-filter-count734="1">검색 결과 '+(f.account?known.length:ds.length)+'건 · 원장 참고액 '+_operatingFmt734_(estimate)+'원'+(missing?' · 수량 미확인 '+missing+'건 제외':'')+' (실입금 아님)</p>')+
  (ds&&ds.length?_operatingReadTable734_(['종목 · 코드','기준일','지급일','주당(원)','원장 수량(참고)','단순 참고액(원)','원천'],ds.map(r=>[r.name+' '+r.code,r.recordDate,r.payDate,_operatingFmt734_(r.perShareKrw),_operatingFmt734_(r.qtyBasis),_operatingFmt734_(r.qtyBasis==null?null:r.qtyBasis*r.perShareKrw),r.source])):'<p>선택 조건에 해당하는 확인 자료가 없습니다.</p>')+
  (f.account&&unknown.length?'<p>계좌 권리수량 미확인 '+unknown.length+'건 (계좌별 건수·합계 제외)</p>'+_operatingReadTable734_(['종목 · 코드','기준일','지급일'],unknown.map(r=>[r.name+' '+r.code,r.recordDate,r.payDate])):'')+
  '<p>연간 예상액·실입금·세액·수익률: 미확인 자료는 계산 보류.</p>');
 _operatingCommonButtons734_(area);return true;
}
function _renderOperatingAsset734_(area){
 const c=_operatingReadContext734_();if(c===null)return false;
 const a=c.aux,s=a?.schedule,years=[...new Set((s||[]).map(r=>r.date.slice(0,4)))];
 const show=s?.filter(r=>_operatingLoanFilter734==='ALL'||r.date.startsWith(_operatingLoanFilter734+'-'));
 const ltv=a?.property?.value>0&&a?.loan?.balance!=null?a.loan.balance/a.property.value*100:null;
 area.innerHTML=_operatingSection734_('부동산 · 주담대 (저장 설정 조회)',_operatingBasisText734_(c)+' '+_operatingButton734_('aux','저장 설정 조회')+
  _operatingAuxHtml734_(c)+'<p>저장 설정 기준 담보잔액/시가: '+(ltv===null?'미확인':ltv.toFixed(1)+'% (실제 LTV 별도)')+'</p>'+(s?_operatingSelect734_('data-operating-loan-filter734','year','상환 연도',[['ALL','전체'],...years.map(y=>[y,y])],_operatingLoanFilter734)+'<p>선택 일정 '+show.length+'개월 / 전체 '+s.length+'개월</p>'+_operatingReadTable734_(['월','잔액','원금','이자'],show.map(x=>[x.date,_operatingFmt734_(x.balance),_operatingFmt734_(x.principal),_operatingFmt734_(x.interest)])):'')+
  '<p>실제 상환·시세 확인은 별도입니다. 검증되지 않은 대출·부동산은 순자산·LTV·상환 전망에 합산하지 않습니다.</p>');
 _operatingCommonButtons734_(area);return true;
}
function _renderOperatingMaster734_(area){
 const c=_operatingReadContext734_();if(c===null)return false;
 const ok=c.state==='verified';
 area.innerHTML=_operatingSection734_('기초정보 · 조회 전용','<p>'+_operatingBasisText734_(c)+'</p>'+
  (ok?'<p>보유·거래 기준 계좌 '+c.accounts.length+'개 · 보유 '+c.master.filter(x=>x.held).length+'종목 · 보유·거래 전체 '+c.master.length+'종목 (전체 등록 마스터와 구분)</p>'+
   _operatingReadTable734_(['계좌','저장 세제유형'],c.accounts.map(x=>[x,c.aux?.taxTypes?.[x]?(c.aux.taxTypes[x]+(c.aux.taxTypeFreshness?.[x]?.stale?' · 이전 설정':'')):'미확인']))+
   _operatingReadTable734_(['종목','코드','유형','섹터','상태'],c.master.map(x=>[x.name,x.code,x.type||'미확인',x.sector||'미확인',x.held?'보유':'거래 이력'])):'<p>원천 미확인 · 빈 등록 목록이 아닙니다.</p>')+
  _operatingButton734_('owner','소유자 원장 · 종목 등록')+' <p>계좌 분류와 실제 전체 마스터는 별도 원천이 필요합니다. 오래된 로컬 종목·거래를 동기화하지 않습니다.</p>');
 _operatingCommonButtons734_(area);return true;
}
function _operatingPlanOverview734_(){
 const c=_operatingReadContext734_();if(c===null)return null;
 const section=(title,body)=>_operatingSection734_(title,body).replace('<section ','<section id="plan-cashflow" data-plan-section="cashflow" ');
 if(c.state!=='verified')return section('투자계획 · 자료 미확인','검증된 서버 조회 자료가 필요합니다.');
 const ds=_operatingDividendRows734_(c),total=c.latest?.value,assets=c.aux?.property,loan=c.aux?.loan;
 const totals=Object.create(null);for(const a of c.accountRows)totals[a.account]=(totals[a.account]||0)+a.value;
 const tax=c.aux?.taxTypes||{},allClassified=Object.keys(totals).every(k=>Object.prototype.hasOwnProperty.call(tax,k)&&!c.aux?.taxTypeFreshness?.[k]?.stale),available=allClassified?Object.entries(totals).filter(([k])=>['일반','ISA'].includes(tax[k])).reduce((n,[,v])=>n+v,0):null;
 const restricted=allClassified?Object.entries(totals).filter(([k])=>['연금저축','IRP'].includes(tax[k])).reduce((n,[,v])=>n+v,0):null;
 return section('투자계획 · 검증된 자료','<p>'+_operatingBasisText734_(c)+'</p>'+
  _operatingReadTable734_(['항목','금액 / 상태'],[['확정 금융자산',_operatingFmt734_(total)],['부동산 시가',_operatingFmt734_(assets?.value)],['대출 잔액',_operatingFmt734_(loan?.balance)],['참고 통합 순자산',assets&&loan&&Number.isFinite(total)?_operatingFmt734_(total+assets.value-loan.balance):'미확인'],['공시 배당',ds&&ds.length?ds.length+'건 (주당 공시)':'미확인'],['일반+ISA 자산 (저장 분류 참고)',_operatingFmt734_(available)],['연금저축+IRP 자산 (저장 분류 참고)',_operatingFmt734_(restricted)],['입금·연간 전망·세액·은퇴 전망','계산 보류 · 실제 자료 확인 필요']])+
  _operatingReadTable734_(['계좌','확정 평가액','저장 세제 분류'],Object.entries(totals).map(([a,v])=>[a,_operatingFmt734_(v),tax[a]?(tax[a]+(c.aux?.taxTypeFreshness?.[a]?.stale?' · 이전 설정':'')):'미확인']))+
  _operatingButton734_('aux','부동산·대출 저장 설정 조회')+' '+_operatingButton734_('export','조회 보고서 내보내기'));
}
function _operatingPlanHeld734_(label){return _operatingSection734_(label,'<p>금융자산은 검증됐으나 계좌 세제·배당 실입금·부동산·대출 등 필수 원천이 미확인입니다. 0으로 대체하여 계산하지 않습니다.</p>');}
function _operatingReport734_(){
 const c=_operatingReadContext734_();if(c?.state!=='verified')return null;
 const a=c.aux;
 return {schema:'PORTFOLIO734_READ_ONLY_REPORT_V1',restorableBackup:false,valuationDate:c.date,generation:c.generation,
  notes:['확정 저장 조회 자료','거래 ID·메모·실입금 미포함, 계좌 세제유형은 저장 설정 참고','이 파일은 복원용 백업이 아닙니다.'],
  accountRows:c.accountRows,trades:c.trades.map(({_displayOrder,...t})=>t),dividends:c.dividends,dividendStatus:c.dividendStatus,history:c.history,
  assetSettings:a?{state:a.state,stale:!!a.stale,property:a.property,loan:a.loan,schedule:a.schedule,taxTypes:a.taxTypes,readAt:a.readAt}:null};
}
function _exportOperatingReport734_(){
 const data=_operatingReport734_();if(!data){showToast('검증된 서버 자료가 없어 내보낼 수 없습니다.','warn');return;}
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');
 const url=URL.createObjectURL(blob);a.href=url;a.download='portfolio_readonly_report_'+data.valuationDate+'.json';a.hidden=true;document.body.appendChild(a);
 try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
}

function _operatingPlanWeights734_(){
 const c=_operatingReadContext734_();if(c?.state!=='verified')return _operatingPlanHeld734_('종목별 비중 · 자료 미확인');
 const m=new Map();for(const a of c.accountRows){const r=m.get(a.code)||{name:a.name,value:0};r.value+=a.value;m.set(a.code,r);}
 const total=[...m.values()].reduce((n,r)=>n+r.value,0);
 return _operatingSection734_('확정 종목별 비중 · 조회 전용',_operatingReadTable734_(['종목','코드','평가금액','비중(%)'],[...m.entries()].sort((a,b)=>b[1].value-a[1].value).map(([code,r])=>[r.name,code,_operatingFmt734_(r.value),total>0?(r.value/total*100).toFixed(2):'미확인'])));
}

function _renderOperatingConnection734_(area){
 const context=_operatingReadContext734_();if(context===null)return false;
 const status=_operatingDisplayStatus734(String(GSHEET_API_URL||'').trim(),getGsheetConnectionGeneration()),lease=status?.operatingStatus;
 const good=context.state==='verified',aux=context.aux;
 const e=_escapeHtml,configured=typeof getGsheetAccessToken==='function'&&!!getGsheetAccessToken();
 area.innerHTML=_operatingSection734_('외부연동 · 독립 운영 조회 전용','<p>'+_operatingBasisText734_(context)+'</p>'+
  '<p>조회 연결: '+(good?'인증 검증 완료':'인증 또는 운영 자료 미확인')+' · NH 현재가: '+(status?.liveReady?'조회 가능 (실시간 성공은 별도)':'미확인 또는 보류')+'</p>'+
  '<p>운영 예약: '+(lease?'제어 검증 '+lease.operatingSchedules+'개 · '+e(new Date(Date.parse(lease.checkedAt)+32400000).toISOString().slice(0,16).replace('T',' '))+' KST':'현재 제어 증빙 미확인')+' (실제 백업 성공과 별개)</p>'+
  '<p>부동산·대출 설정: '+(aux?.stale?'이전 확인 자료':aux?.state==='verified'?'조회 확인':aux?.state==='partial'?'일부 확인':'미확인')+'</p>'+
  _operatingButton734_('refresh','운영 조회 새로고침')+' '+_operatingButton734_('aux','저장 설정 재조회')+' '+_operatingButton734_('owner','소유자 원장 열기')+
  '<p>거래·가격 저장, 복원, NAV/키/예약 변경은 이 조회 화면과 분리되어 있습니다. 기존 로컬 복구사본은 변경·삭제하지 않습니다.</p>'+(typeof _pendingLegacyJournal==='function'&&_pendingLegacyJournal()?'<p>이 기기의 미확인 구 기록 존재 · 원본 대조 전 보존</p><button id="btn-export-legacy-journal" type="button" class="btn-sm">구 로컬 기록 백업</button>':'')+
  '<details><summary>조회 인증 토큰 설정 (필요할 때만)</summary><label>접근 토큰 <input type="password" id="gsheetAccessTokenInput" autocomplete="off" placeholder="24자 이상의 토큰"></label> <button id="btn-save-gsheet-access-token" class="btn-purple-sm">저장 · 검증</button><p id="gsheetAccessTokenStatus">'+(configured?'이 기기에 토큰 설정됨':'토큰 미설정')+' · 원문은 표시하지 않습니다.</p></details>');
 _operatingCommonButtons734_(area);return true;
}

/* Hypothetical calculators; all supplied inputs remain in memory and never
 * become trades, holdings, settings, or verified cash/tax/pension data. */
const _operatingPlanDraft734=Object.create(null);
function _operatingScenarioNumber734_(v,min=0,max=1e15){
 if(v===null||v===undefined||String(v).trim()==='')return null;
 const n=Number(v);return Number.isFinite(n)&&n>=min&&n<=max?n:null;
}
function _operatingScenarioInput734_(key,label,min=0,max=1e15,step='any'){
 const val=_operatingPlanDraft734[key]??'';
 return '<label style="display:block;margin:6px 0">'+_escapeHtml(label)+' <input type="number" aria-label="'+_escapeHtml(label)+'" data-operating-plan-input734="'+_escapeHtml(key)+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+_escapeHtml(String(val))+'" style="width:100%;max-width:220px"></label>';
}
function _operatingScenarioBuy734_(c,d){
 if(c?.state!=='verified')return {error:'검증된 금융자산 미확인'};
 const cash=_operatingScenarioNumber734_(d.cash);if(cash===null)return {error:'가정 투자 금액을 입력하세요. 실제 현금 잔액은 확인되지 않았습니다.'};
 const map=new Map();for(const a of c.accountRows){const x=map.get(a.code)||{code:a.code,name:a.name,currentValue:0};x.currentValue+=a.value;map.set(a.code,x);}
 const items=[];for(const x of map.values()){const raw=d['w:'+x.code];if(raw===undefined||raw==='')continue;const targetPct=_operatingScenarioNumber734_(raw,0,100);if(targetPct===null)return {error:'목표 비중은 0~100% 범위입니다.'};items.push({...x,targetPct});}
 if(!items.some(x=>x.targetPct>0))return {error:'하나 이상의 가정 목표 비중을 직접 입력하세요.'};
 const res=PlanCalculations.calculateBuyingRecommendations({currentTotalValue:c.latest.value,newCash:cash,items});
 if(res.errors.length)return {error:res.errors.join(' ')};
 // Integer rounding must never over-allocate the explicitly assumed cash.
 let remaining=Math.floor(cash);const recommendations=res.recommendations.map(x=>{const buyAmount=Math.min(remaining,x.buyAmount);remaining-=buyAmount;return {...x,buyAmount};});
 return {recommendations,remaining,totalPct:res.targetTotal};
}
function _operatingScenarioTax734_(d){
 const n=(key,min=0)=>_operatingScenarioNumber734_(d[key],min),foreign=n('foreign',-1e15),isa=n('isa',-1e15),div=n('dividend'),sale=n('domesticSale');
 if([foreign,isa,div,sale].every(x=>x===null))return {error:'계산할 항목의 가정 금액을 하나 이상 입력하세요.'};
 // Existing 2026 rule snapshot, not actual tax reporting or a new law assertion.
 return {foreign:foreign===null?null:PlanCalculations.calculateForeignStockTax({realizedGain:foreign,year:2026}).estimatedTax,
   isa:isa===null?null:PlanCalculations.calculateIsaSettlementEstimate({realizedGain:isa,isaType:d.isaType==='special'?'special':'general',year:2026}).estimatedSettlementTax,
   normal:div===null?null:PlanCalculations.calculateNormalAccountTax({dividendIncome:div,year:2026}).withholdingReference,
   domestic:sale===null?null:PlanCalculations.calculateDomesticStockTax({saleValue:sale,year:2026}).saleTaxReference};
}
function _operatingScenarioRetire734_(c,d){
 if(c?.state!=='verified')return {error:'검증된 금융자산 미확인'};
 const fields={start:[0,1e15],age:[18,100],target:[18,100],years:[1,60],monthly:[0,1e12],living:[0,1e12],other:[0,1e12],pre:[0,30],post:[0,30],inflation:[0,20],loanAnnual:[0,1e12]};
 const v={};for(const [k,[min,max]] of Object.entries(fields)){v[k]=_operatingScenarioNumber734_(d[k],min,max);if(v[k]===null)return {error:'모든 은퇴 가정값을 입력하세요. 제외할 항목은 사용자가 직접 0을 입력합니다.'};}
 if(!['age','target','years'].every(k=>Number.isInteger(v[k]))||v.target<v.age)return {error:'연령과 기간은 정수이며 은퇴 연령은 현재 연령 이상이어야 합니다.'};
 // Annual loan amount is a user scenario, not an assertion about the actual schedule.
 const currentYear=Number(c.date.slice(0,4)),retirementYear=currentYear+v.target-v.age;
 const schedule=Array.from({length:v.years},(_,i)=>({date:(retirementYear+i)+'-12',principal:v.loanAnnual,interest:0,balance:0}));
 const res=PlanCalculations.calculateRetirementCashflow({currentYear,currentAge:v.age,retirementAge:v.target,retirementYears:v.years,availableAssets:v.start,
   monthlyInvestment:v.monthly,monthlyLivingExpense:v.living,annualOtherIncome:v.other,preRetirementReturnRate:v.pre,postRetirementReturnRate:v.post,inflationRate:v.inflation,
   loanSchedule:schedule,loanMode:'maintain',asOfDate:c.date});return res;
}
function _operatingPlanScenario734_(kind,c){
 const d=_operatingPlanDraft734,retired=kind==='retirement',buy=kind==='buy';
 if(c?.state!=='verified'&&kind!=='tax')return _operatingPlanHeld734_('가정 계산 · 운영 자료 미확인');
 let body='<p>사용자가 직접 입력하는 가정 계산입니다. 금융 원본·실제 현금·세금·연금 기록을 변경하지 않으며 결과를 자동 저장하지 않습니다.</p>';
 if(buy){
  body+=_operatingScenarioInput734_('cash','가정 추가 투자금 (원)');
  const map=new Map();for(const a of c.accountRows){const x=map.get(a.code)||{code:a.code,name:a.name,value:0};x.value+=a.value;map.set(a.code,x);}
  const items=[...map.values()].sort((a,b)=>b.value-a.value);
  body+='<p>입력한 목표만 계산합니다. ISA 납입 한도·현금 잔액·실제 매수 가능 수량은 별도 확인입니다.</p><details><summary>종목별 가정 목표 비중 입력</summary>'+items.map(x=>_operatingScenarioInput734_('w:'+x.code,x.name+' 목표 비중 (%)',0,100)).join('')+'</details>';
 }else if(kind==='tax'){
  body+='<p>기존 앱의 2026년 계산 규칙 참고. 실현손익·입금·세법 최신성 및 실제 신고세액은 별도 확인이 필요합니다. 미입력 항목은 산출하지 않습니다.</p>'+
  _operatingScenarioInput734_('foreign','해외주식 가정 순실현손익 (원)',-1e15)+_operatingScenarioInput734_('isa','ISA 가정 과세대상 순이익 (원)',-1e15)+
  '<label>ISA 가정 유형 <select aria-label="ISA 가정 유형" data-operating-plan-input734="isaType"><option value="general">일반형</option><option value="special"'+(d.isaType==='special'?' selected':'')+'>서민·농어민형</option></select></label>'+
  _operatingScenarioInput734_('dividend','일반 계좌 가정 과세 배당 (원)')+_operatingScenarioInput734_('domesticSale','국내주식 가정 매도액 (원)');
 }else{
  const tax=c.aux?.taxTypes||{},general=c.accountRows.every(x=>tax[x.account])?c.accountRows.filter(x=>tax[x.account]==='일반').reduce((n,x)=>n+x.value,0):null;
  body+='<p>저장 분류 참고 일반계좌 금융자산 '+_operatingFmt734_(general)+'원 (실제 가용 현금 아님). ISA·연금은 자동 합산하지 않습니다. 은퇴 후 기타 순수입에 사용자가 가정한 연금·배당을 포함할 수 있습니다.</p>'+
  _operatingScenarioInput734_('start','은퇴 계산 시작 가용자산 (원)')+_operatingScenarioInput734_('age','현재 나이',18,100,1)+_operatingScenarioInput734_('target','은퇴 나이',18,100,1)+_operatingScenarioInput734_('years','은퇴 기간 (년)',1,60,1)+
  _operatingScenarioInput734_('monthly','은퇴 전 월 투자액 (원)')+_operatingScenarioInput734_('living','현재 월 생활비 (원)')+_operatingScenarioInput734_('other','은퇴 후 연간 기타 순수입 (원)')+
  _operatingScenarioInput734_('loanAnnual','은퇴 후 연간 가정 대출 상환액 (원)')+_operatingScenarioInput734_('pre','은퇴 전 연 수익률 (%)',0,30)+_operatingScenarioInput734_('post','은퇴 후 연 수익률 (%)',0,30)+_operatingScenarioInput734_('inflation','연 물가상승률 (%)',0,20);
 }
 body+='<button type="button" class="btn-sm" data-operating-scenario734="'+kind+'">가정 계산</button><div role="status" data-operating-scenario-result734="'+kind+'">가정 입력 후 계산하세요.</div>';
 return _operatingSection734_(buy?'매수계획 · 가정 계산':retired?'은퇴 현금흐름 · 가정 계산':'세금 · 가정 계산',body);
}
function _renderOperatingScenarioResult734_(kind,area){
 const out=area.querySelector('[data-operating-scenario-result734="'+kind+'"]');if(!out)return;
 const c=_operatingReadContext734_(),d=_operatingPlanDraft734;
 const res=kind==='buy'?_operatingScenarioBuy734_(c,d):kind==='tax'?_operatingScenarioTax734_(d):_operatingScenarioRetire734_(c,d);
 if(res.error){out.textContent=res.error;return;}
 if(kind==='buy'){out.innerHTML='<p>목표 합계 '+res.totalPct.toFixed(2)+'% · 미배분 가정 현금 '+_operatingFmt734_(res.remaining)+'원</p>'+_operatingReadTable734_(['종목','목표비중(%)','가정 매수액(원)'],res.recommendations.map(x=>[x.name,x.targetPct,_operatingFmt734_(x.buyAmount)]));}
 else if(kind==='tax'){out.innerHTML=_operatingReadTable734_(['항목','가정 참조액(원)'],[['해외 양도세',_operatingFmt734_(res.foreign)],['ISA 정산세',_operatingFmt734_(res.isa)],['일반 배당 원천징수',_operatingFmt734_(res.normal)],['국내 매도세 참고',_operatingFmt734_(res.domestic)]]);}
 else{out.innerHTML='<p>은퇴 시작 가정 자산 '+_operatingFmt734_(res.projectedAssetsAtRetirement)+'원 · '+(res.depletionYear?'가정 소진 연도 '+res.depletionYear:'입력 기간 내 소진 없음 (가정)')+'</p>'+_operatingReadTable734_(['연도','가정 기말자산','생활비','연간 가정 상환'],res.rows.map(r=>[r.year,_operatingFmt734_(r.endingAssets),_operatingFmt734_(r.livingExpense),_operatingFmt734_(r.loanCashOutflow)]));}
}
