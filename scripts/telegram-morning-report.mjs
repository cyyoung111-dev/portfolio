import {appendAiCompanyWatch} from './briefing-ai-company-watch.mjs';
import {formatVixMovement} from './briefing-market-movement.mjs';
import {morningMarketContext} from './briefing-market-context.mjs';
import {krxSessionStatus} from './krx-session-calendar.mjs';
import {usSessionStatus} from './us-market-session-calendar.mjs';
import {fitAiFinancialEvidenceForBudget} from './briefing-financial-evidence.mjs';
import {formatSemiconductorCompanyMetrics} from './briefing-semiconductor-company-views.mjs';
import {yahoo52WeekRequested,formatMorningYahoo52WeekRanges}
 from './briefing-yahoo-52week-range.mjs';

// Original multi-asset morning briefing structure, rendered in one Telegram message.
// Numbers are sourced from dated observations only. Missing inputs remain missing.
import {formatFearGreed} from './briefing-fear-greed.mjs';
import {formatAiEventHighlights} from './briefing-ai-event-watch.mjs';
import {verifiedK200NightChange,formatK200NightChange,verifiedK200PriorNightChange,formatK200PriorNightChange} from './briefing-k200-night-change.mjs';
import {formatDatedMarketMovement} from './briefing-market-movement.mjs';
import {calculateSkhyParity,formatSkhyParity,formatSkhyQuote} from './briefing-skhy-adr-parity.mjs';

export const MORNING_SERIES = Object.freeze([
  {id:'KOSPI',label:'KOSPI',symbol:'^KS11'},
  {id:'KOSDAQ',label:'KOSDAQ',symbol:'^KQ11'},
  {id:'KOSPI200',label:'KOSPI200',symbol:'^KS200'},
  {id:'SAMSUNG',label:'삼성전자',symbol:'005930.KS'},
  {id:'SKHYNIX',label:'SK하이닉스',symbol:'000660.KS'},
  {id:'SPX',label:'S&P 500',symbol:'^GSPC'},
  {id:'DOW',label:'다우존스',symbol:'^DJI'},
  {id:'NDX',label:'NASDAQ100',symbol:'^NDX'},
  {id:'NASDAQ',label:'NASDAQ',symbol:'^IXIC'},
  {id:'SOX',label:'SOX',symbol:'^SOX'},
  {id:'NVDA',label:'엔비디아',symbol:'NVDA'},
  {id:'MU',label:'마이크론',symbol:'MU'},
  {id:'VIX',label:'VIX',symbol:'^VIX'},
  {id:'USDKRW',label:'원/달러',symbol:'KRW=X'},
  {id:'DXY',label:'DXY',symbol:'DX-Y.NYB'},
  {id:'UST10Y',label:'미 10년물',symbol:'^TNX'},
  {id:'WTI',label:'WTI',symbol:'CL=F'},
  {id:'BRENT',label:'Brent',symbol:'BZ=F'},
  {id:'GOLD',label:'금',symbol:'GC=F'},
  {id:'COPPER',label:'구리',symbol:'HG=F'},
  {id:'BTC',label:'BTC',symbol:'BTC-USD'},
]);

// The 07:30 KST briefing must not quietly mix October 28 closes with
// October 29 US session closes. Missing an expected candle is NOT permission
// to roll back to an older valid number. US market holidays need separate
// confirmation; until confirmed, show unavailable rather than invent a close.
const KR_IDS = new Set(['KOSPI','KOSDAQ','KOSPI200','SAMSUNG','SKHYNIX']);
export function expectedMorningDate(id,date,now=null){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||'')))return null;
  const cursor=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(cursor.getTime())||cursor.toISOString().slice(0,10)!==date)return null;
  for(let i=0;i<12;i++){
    cursor.setUTCDate(cursor.getUTCDate()-1);
    const candidate=cursor.toISOString().slice(0,10);
    if(id==='BTC'){
      // The UTC day cannot be FINAL before its midnight boundary.
      // At 07:40 KST the prior KST date is still the CURRENT UTC day.
      if(now instanceof Date&&Number.isFinite(now.getTime())
        &&candidate>=now.toISOString().slice(0,10)){
        cursor.setUTCDate(cursor.getUTCDate()-1);
        return cursor.toISOString().slice(0,10);
      }
      return candidate;
    }
    if(KR_IDS.has(id)){
      const state=krxSessionStatus(candidate);
      if(state==='OPEN')return candidate;
      if(state==='UNKNOWN')return null;
      continue;
    }
    if(id==='UST10Y'){
      const state=usSessionStatus(candidate,'BOND');
      if(state==='OPEN')return candidate;
      if(state==='UNKNOWN')return null;
      continue;
    }
    if(['SPX','DOW','NDX','NASDAQ','SOX','NVDA','MU','VIX'].includes(id)){
      const state=usSessionStatus(candidate,'EQUITY');
      if(state==='OPEN')return candidate;
      if(state==='UNKNOWN')return null;
      continue;
    }
    if(![0,6].includes(cursor.getUTCDay()))return candidate; // FX/commodity existing policy
  }
  return null;
}
export function hasExpectedMorningDate(item,date,row,now=null){
  return !!row && row.symbol===item.symbol && row.label===item.label
    && typeof row.date==='string' && row.date===expectedMorningDate(item.id,date,now)
    && Number.isFinite(row.value) && row.value>0;
}
export async function collectMorningSeries(date,{fetchDaily,now=new Date(),fetchImpl=fetch,
 concurrency=4,skipSymbols=new Set(),onDiagnostic=()=>{}}={}) {
 if(typeof fetchDaily!=='function')throw Error('MORNING_FETCHER_REQUIRED');
 const list=Array(MORNING_SERIES.length).fill(null);
 let index=0;
 // Status-only diagnostics: emit fixed IDs/reasons, never quotes or responses.
 const emit=(item,status,primaryReason=null,backupReason=null)=>{
  try{onDiagnostic({kind:'YAHOO_MORNING_DAILY_READ',id:item.id,
   status,primaryReason,backupReason});}catch{}
 };
 async function worker(){
  while(index<MORNING_SERIES.length){
   const i=index++;
   const item=MORNING_SERIES[i];
   if(skipSymbols.has(item.symbol))continue;
   let primary=null,primaryReason='NO_ROW';
   try{
    primary=await fetchDaily(item.label,item.symbol,date,{now,fetchImpl,
     include52Week:yahoo52WeekRequested(item.id),
     expectedSessionDate:expectedMorningDate(item.id,date,now)});
    if(hasExpectedMorningDate(item,date,primary,now)){
     list[i]={...primary};emit(item,'PRIMARY_VERIFIED');continue;
    }
    if(primary!==null&&primary!==undefined)primaryReason='UNVERIFIED_DATE_OR_VALUE';
   }catch{primaryReason='REQUEST_THROWN';}
   // The original outer try/catch skipped the backup altogether on a thrown
   // primary request. Retry once even when primary throws/has malformed data,
   // without broadening the exact completed-session date gate.
   let backup=null,backupReason='NO_ROW';
   try{
    backup=await fetchDaily(item.label,item.symbol,date,
     {now,fetchImpl,host:'query2.finance.yahoo.com',
      include52Week:yahoo52WeekRequested(item.id),
      expectedSessionDate:expectedMorningDate(item.id,date,now)});
    if(hasExpectedMorningDate(item,date,backup,now)){
     list[i]={...backup};
     emit(item,'BACKUP_VERIFIED',primaryReason);continue;
    }
    if(backup!==null&&backup!==undefined)backupReason='UNVERIFIED_DATE_OR_VALUE';
   }catch{backupReason='REQUEST_THROWN';}
   emit(item,'BOTH_UNVERIFIED',primaryReason,backupReason);
  }
 }
 await Promise.all(Array.from({length:Math.min(Math.max(1,concurrency),4)},()=>worker()));
 return list.filter(Boolean);
}

function signal(row){return Number.isFinite(row?.changePercent)?Number(row.changePercent):null;}
function entry(map,id,options={}){
  const info=MORNING_SERIES.find(x=>x.id===id), r=info?map.get(info.symbol):null;
  if(!r || r.date==null || !Number.isFinite(Number(r.value)) || Number(r.value)<=0){
  return info?.label+': 미확보';
 }
  let amount=Number(r.value);
  let unit='';
  // Yahoo chart ^TNX now delivers percent yields directly (e.g. 4.929).
  // Do not divide by ten. A 10x-scaled index-level observation is ambiguous
  // and must fail closed rather than silently printing an incorrect yield.
  if(id==='UST10Y'){
    if(!(amount>0&&amount<20))return info.label+': 미확보 (금리 단위 검증 필요)';
    unit='% (Yahoo ^TNX 직접 표기)';
  }
  else if(id==='WTI'||id==='BRENT'||id==='GOLD')unit=' USD';
  else if(id==='COPPER')unit=' USD/lb';
  else if(id==='BTC')unit=' USD';
  const v=amount.toLocaleString('en-US',{maximumFractionDigits:id==='UST10Y'?3:2});
  const change=id==='VIX'?formatVixMovement(r):formatDatedMarketMovement(r,id);
  const reference=r.source==='NH_INDEX_DAILY'||r.source==='NH_REGULAR_CLOSE'?'':
    r.referenceOnly===true&&r.source==='Yahoo Finance 일봉'&&['SPX','NASDAQ','NDX'].includes(id)?' · Yahoo 일봉 대체':
    r.source==='KRX_OFFICIAL'?' · KRX':r.source==='MARKET_MASTER'?' · 자료원장 참고':
    r.source==='FDR_KRX_CACHE'?' · FDR 참고':
    id==='VIX'&&r.source==='CBOE_VIX_DAILY'?' · CBOE 참고':' · Yahoo 참고';
  return info.label+': '+v+unit+change+' ['+r.date+reference+']';
}
function evidence(map,id){
  const symbol=MORNING_SERIES.find(x=>x.id===id)?.symbol;
  const r=symbol?map.get(symbol):null;
  return r && Number.isFinite(r.changePercent)?r:null;
}
function regime(map) {
  const spx=evidence(map,'SPX'),sox=evidence(map,'SOX'),vix=evidence(map,'VIX');
  const fx=evidence(map,'USDKRW');
  if(!spx||!sox||!vix)return '판단 보류 — 미국지수·반도체·변동성 중 필수 데이터 부족';
  const up=spx.changePercent>0 && sox.changePercent>0 && vix.changePercent<0;
  const down=spx.changePercent<0 && sox.changePercent<0 && vix.changePercent>0;
  const word=up?'위험선호 신호 우세':down?'위험회피 신호 우세':'혼조 — 방향성 확인 필요';
  return word+(fx && Math.abs(fx.changePercent)>=0.5?' / 원·달러 변동 유의':'')+' (전일 일봉 기준)';
}
// Compact, evidence-bounded AI market signals. Investor-specific commentary
// is omitted to retain sourced market supplements within Telegram limits.
function morningAiMarketLens(map,reportDate,now=null,financialEvidence=null) {
  const ndx=evidence(map,'NDX'), sox=evidence(map,'SOX'), vix=evidence(map,'VIX');
  const pct=x=>(x>=0?'+':'')+x.toFixed(2)+'%';
  let relative='SOX·NASDAQ100 동시 확정 일봉 부족 → 반도체 상대강도 판단 보류';
  if(sox&&ndx) {
    const spread=sox.changePercent-ndx.changePercent;
    relative='SOX '+pct(sox.changePercent)+' / NASDAQ100 '+pct(ndx.changePercent)
      +' (격차 '+(spread>=0?'+':'')+spread.toFixed(2)+'%p)';
  }
  const trend=sox&&ndx&&vix
    ?sox.changePercent>0&&ndx.changePercent>0&&vix.changePercent<0
      ?'가격·변동성은 위험선호에 우호적(실제 AI 수요 확증 아님)'
      :sox.changePercent<0&&ndx.changePercent<0&&vix.changePercent>0
        ?'가격·변동성은 위험회피 경계(실적 악화 확정 아님)'
        :'가격·변동성 혼조, 단일 방향 판단 유보'
    :'미국 반도체·기술주·VIX 중 검증값 부족 → 종합판단 유보';
  return [
    '■ 8. AI 산업·반도체 종합평가 (전일 일봉 기반)',
    '• 상대강도: '+relative,
    '• 종합: '+trend,
    '• 실수요: 빅테크 CAPEX·GPU/HBM 주문·AI 수익화·재고 실측 미연결 → 업황 확정 불가.',
    '',
    ...formatSemiconductorCompanyMetrics({
      date:reportDate,period:'morning',stocks:[...map.values()],financialEvidence
    }),
    ''
  ];
}
export function formatFullMorningBriefing(date,reference,rows=[],options={}) {
  options={...options,reportDate:date};
  const map=new Map(rows.filter(x=>{const item=MORNING_SERIES.find(i=>i.symbol===x?.symbol);return item&&hasExpectedMorningDate(item,date,x,options?.now||null);}).map(x=>[x.symbol,x]));
  // Presentation-only same-session public closes, never financial source writes.
  const fallbackRows=Array.isArray(options.supplements?.usReferences)?options.supplements.usReferences:[];
  let fallbackCount=0;
  for(const item of MORNING_SERIES.filter(x=>['SPX','NASDAQ','NDX'].includes(x.id))){
   if(map.has(item.symbol))continue;
   const matches=fallbackRows.filter(r=>r?.symbol===item.symbol);
   if(matches.length!==1)continue;
   const row=matches[0];
   if(row.source!=='Yahoo Finance 일봉'||row.referenceOnly!==true
      ||!hasExpectedMorningDate(item,date,row,options.now||null))continue;
   const movement=formatDatedMarketMovement(row,item.id);
   map.set(item.symbol,{...row,changePercent:movement?row.changePercent:null});
   fallbackCount++;
  }
  const verifiedDisplayed=MORNING_SERIES.filter(item=>{
   const r=map.get(item.symbol);
   return r&&(item.id!=='UST10Y'||(r.value>0&&r.value<20));
  }).length;
  const nightMove=formatK200NightChange(verifiedK200NightChange(reference,options.nightBaseline,{date}))
    ||formatK200PriorNightChange(verifiedK200PriorNightChange(reference,options.priorNightReference,{date}));
  const editorial=morningMarketContext({sessionDate:expectedMorningDate('SPX',date,options.now||null),
    spx:evidence(map,'SPX'),sox:evidence(map,'SOX'),vix:evidence(map,'VIX'),fx:evidence(map,'USDKRW'),
    fxDate:expectedMorningDate('USDKRW',date,options.now||null),
    btc:evidence(map,'BTC'),btcDate:expectedMorningDate('BTC',date,options.now||null),
    yield10:map.get('^TNX'),yieldDate:expectedMorningDate('UST10Y',date,options.now||null),
    wti:evidence(map,'WTI'),wtiDate:expectedMorningDate('WTI',date,options.now||null),
    gold:evidence(map,'GOLD'),goldDate:expectedMorningDate('GOLD',date,options.now||null)});
  const lines=['[한국장 장전 종합 브리핑 | '+date+']','기준: 07:30 KST · 기준일별 종가 / 외부 참고값만 출처 표시 · ≈는 등락률 역산','',
  '■ 1. 오늘의 결론 / 시장 국면',regime(map)+(fallbackCount?' · Yahoo 대체 일봉 포함':''),editorial.reason,
  '■ 10. 오늘의 시나리오 (조건부, 확률 미산정)',editorial.outlook,'',
  '■ 4. 코스피200 야간선물 (06:00)',
  reference && Number.isFinite(reference.value) && reference.value>0
    ?'코스피200 야간선물: '+reference.value.toFixed(2)+'pt [06:00 확인 · '+reference.tradingDate+'] · 마지막 체결값, 거래소 정산가 아님'
    :'코스피200 야간선물: 당일 참고값 미확보',
  ...(reference?(nightMove?[nightMove]:['전일 야간선물 비교: 동일 월물 검증값 미확보']):[]),
  ...(options.supplements?.futures?[options.supplements.futures]:[]),entry(map,'USDKRW',options),'',

  '■ 2. 밤사이 미국장 / 반도체',
  ...['SPX','DOW','NDX','NASDAQ','SOX','NVDA','MU'].map(id=>entry(map,id,options)),'',
  '■ 3. 전일 한국장',...['KOSPI','KOSDAQ','KOSPI200','SAMSUNG','SKHYNIX'].map(id=>entry(map,id,options)),
  ...(options.supplements?.turnover?[options.supplements.turnover]:[]),
  ...(options.supplements?.breadth?[options.supplements.breadth]:[]),
  ...(options.supplements?.investors?[options.supplements.investors]:[]),'',
  ...(options.supplements?.liquidity
   ?['■ 7. 시장자금 (공표 기준일)',options.supplements.liquidity,'']:[]),
  '■ 5. 환율 / 금리 / 변동성',
  ...['VIX','DXY','UST10Y'].map(id=>entry(map,id,options)),
  ...(options.supplements?.treasury?[options.supplements.treasury]:[]),
  ...(options.supplements?.vkospi?[options.supplements.vkospi]:[]),'',
  '■ 6. 원자재 / 가상자산',
  ...['WTI','BRENT','GOLD','COPPER','BTC'].map(id=>entry(map,id,options)),'',
  ...morningAiMarketLens(map,date,options?.now||null,options?.financialEvidence||null),
  '■ QC: 기준 거래일과 일치한 일봉 '+verifiedDisplayed+'/'+MORNING_SERIES.length
   +' · 야간선물 '+(reference?'확보':'미확보'),
  ...(fallbackCount?['미국 NH 지수 '+['SPX','NASDAQ','NDX'].filter(id=>map.get(MORNING_SERIES.find(x=>x.id===id).symbol)?.source==='NH_INDEX_DAILY').length+'/3 · Yahoo 대체 '+fallbackCount+'/3']:[]),
  '일봉은 각 항목 [날짜] 기준이며 현재가·KRX 공식 정산가와 다릅니다.'];
  // Keep sentiment optional: the original market report and 07:40 gate take priority.
  const sentiment=formatFearGreed(options?.fearGreed,{now:options?.now||new Date()});
  const insertAt=lines.indexOf('■ 6. 원자재 / 가상자산');
  const baseline=lines.join('\n');
  if(insertAt>=0&&baseline.length+sentiment.length+1<=3900)
    lines.splice(insertAt,0,sentiment);
  // Extra read-only indicators must never cancel the 07:40 briefing when
  // all 21 dated core rows and the investment commentary are present.
  // Remove optional supplemental lines only; never truncate a verified close,
  // the session date, the delivery QC, or the 06:00 NH reference.
  // Read-only pre-fetched financial appendix is never allowed to delay the
  // punctual briefing or exceed the Telegram message length budget.
  const financialLines=options?.financialEvidence?.asOfKst===date
   &&options.financialEvidence.usSessionDate===expectedMorningDate('SPX',date)
    ?fitAiFinancialEvidenceForBudget(options.financialEvidence,
      3900-lines.join('\n').length-2):[];
  const evidenceIndex=lines.findIndex(line=>line.startsWith('■ QC:'));
  if(financialLines.length&&evidenceIndex>=0
   &&lines.join('\n').length+financialLines.join('\n').length+2<=3900)
    lines.splice(evidenceIndex,0,...financialLines,'');
  // Optional, independently dated Yahoo OHLC ranges never displace a
  // verified close, financial evidence, the 21-series QC, or 07:40 delivery.
  const trendLines=formatMorningYahoo52WeekRanges(map,date,
   (id,session)=>expectedMorningDate(id,session,options?.now||null),{maxLines:4});
  const trendAt=lines.indexOf('■ 8. AI 산업·반도체 종합평가 (전일 일봉 기반)');
  if(trendLines.length&&trendAt>=0
    &&lines.join('\n').length+trendLines.join('\n').length+2<=3700)
   lines.splice(trendAt,0,...trendLines,'');
  // Optional early-armed watch highlights: a material US price move, not
  // a claim that news, orders or earnings have changed. Never replace core rows.
  const expectedWatchDate=expectedMorningDate('NVDA',date,options?.now||null);
  const watch=options?.watchEvidence;
  if(watch?.expectedUsDate===expectedWatchDate&&Array.isArray(watch.events)){
    const ndx=evidence(map,'NDX');
    const events=watch.events.map(row=>({
      ...row,relativeToNdxPp:ndx&&Number.isFinite(ndx.changePercent)
        ?row.changePercent-ndx.changePercent:null
    }));
    const watchLines=formatAiEventHighlights({
      expectedUsDate:expectedWatchDate,events
    });
    const watchAt=lines.indexOf('■ 8. AI 산업·반도체 종합평가 (전일 일봉 기반)');
    if(watchLines.length&&watchAt>=0){
      // Prefer 3 events, gracefully reduce to 1 before dropping the section.
      // Never displace source dates, NH night reference, prices or QC.
      for(let count=watchLines.length-2;count>=1;count--){
        const chosen=[watchLines[0],...watchLines.slice(1,1+count),watchLines.at(-1)];
        const candidate=lines.slice(),genericIndex=candidate.findIndex(line=>
          line.startsWith('• 실수요: 빅테크 CAPEX'));
        if(genericIndex>=0)candidate.splice(genericIndex,1);
        const insertAt=candidate.indexOf('■ 8. AI 산업·반도체 종합평가 (전일 일봉 기반)');
        candidate.splice(insertAt,0,...chosen,'');
        if(candidate.join('\n').length<=3900){
          lines.splice(0,lines.length,...candidate);
          break;
        }
      }
    }
  }
  // Optional independently dated SKHY ADR to KRX share comparison. This is
  // never a forecast for the KRX opening price or a synchronized market quote.
  const parity=formatSkhyParity(calculateSkhyParity({
    skhyQuote:options?.watchEvidence?.skhyQuote,
    ordinaryClose:map.get('000660.KS'),fxClose:map.get('KRW=X'),
    usDate:expectedMorningDate('NVDA',date,options?.now||null),
    ordinaryDate:expectedMorningDate('SKHYNIX',date,options?.now||null),
    fxDate:expectedMorningDate('USDKRW',date,options?.now||null)
  }));
  const skhyQuote=formatSkhyQuote(options?.watchEvidence?.skhyQuote,
    expectedMorningDate('NVDA',date,options?.now||null));
  const skhyLines=parity.length?parity:skhyQuote?[skhyQuote]:[];
  if(skhyLines.length){
    const candidate=lines.slice();
    const insertAt=candidate.indexOf('■ 3. 전일 한국장');
    if(insertAt>=0){
      candidate.splice(insertAt,0,...skhyLines,'');
      if(candidate.join('\n').length>3900){
        const note=candidate.findIndex(line=>line.startsWith('• 실수요: 빅테크 CAPEX'));
        if(note>=0)candidate.splice(note,1);
      }
      if(candidate.join('\n').length<=3900)
        lines.splice(0,lines.length,...candidate);
    }
  }
  let message=lines.join('\n');
  // The top editorial and verified prices are not budget-cut candidates.
  const lowerPriorityNotes=[
    /^• 실수요: 빅테크 CAPEX/,
    /^일봉은 각 항목 \[날짜\] 기준/
  ];
  for(const pattern of lowerPriorityNotes){
    if(message.length<=3900)break;
    const i=lines.findIndex(line=>pattern.test(line));
    if(i>=0)lines.splice(i,1);
    message=lines.join('\n');
  }
  // Prefer today's displayed amounts over longer history when the report is dense.
  for(const name of ['investors','liquidity']){
    if(message.length<=3900)break;
    const supplemental=options.supplements?.[name];
    if(!supplemental?.includes('\n'))continue;
    const index=lines.indexOf(supplemental);
    if(index>=0)lines[index]=supplemental.split('\n')[0];
    message=lines.join('\n');
  }
  const optional=[
    /^시장폭 A\/D:/,/^미국 선물 참고:/,/^미 국채 2Y /,
    /^지수 구성종목 거래대금:/,/^VKOSPI:/,/^시장 수급 \[/
  ];
  for(const pattern of optional){
    if(message.length<=3900)break;
    const i=lines.findIndex(line=>pattern.test(line));
    if(i>=0)lines.splice(i,1);
    message=lines.join('\n');
  }
  if(message.length>3900)throw Error('TELEGRAM_FULL_BRIEFING_TOO_LONG');
  return appendAiCompanyWatch(message,{date,expectedUsDate:expectedWatchDate,mode:'morning',watch:options.aiCompanyWatch});
}
