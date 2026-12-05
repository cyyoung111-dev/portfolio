// US AI value-chain watchlist: observations only, never a synthetic "AI index".
// This list is separate from the 21-series punctual market-briefing gate.
export const AI_EVENT_WATCH = Object.freeze([
  ['MU','마이크론','MEMORY','large'],['SKHY','SK하이닉스 ADR','MEMORY','medium'],
  ['TSM','TSMC','FOUNDRY','large'],['SNDK','샌디스크','NAND','medium'],
  ['CRWV','코어위브','NEOCLOUD','volatile'],['IREN','아이렌','NEOCLOUD','volatile'],
  ['MSFT','마이크로소프트','HYPERSCALER','large'],['AMZN','아마존','HYPERSCALER','large'],
  ['GOOGL','알파벳','HYPERSCALER','large'],['META','메타','HYPERSCALER','large'],
  ['SPCX','스페이스X','SPACE','volatile'],
  ['AMD','AMD','CPU','medium'],['INTC','인텔','CPU','medium'],
  ['ARM','ARM','CPU','medium'],['QCOM','퀄컴','CPU','large'],
  ['ANET','아리스타네트웍스','NETWORK','medium'],
  ['AAPL','애플','PLATFORM','large'],['TSLA','테슬라','PLATFORM','medium'],
  ['PLTR','팔란티어','SOFTWARE','medium'],['BE','블룸에너지','POWER','volatile'],
  ['GEV','GE버노바','POWER','medium'],['ORCL','오라클','CLOUD','medium'],
  ['ASML','ASML','EQUIPMENT','large'],
  // Additional upstream AI capacity, power, interconnect and software beneficiaries.
  ['NBIS','네비우스','NEOCLOUD','volatile'],['VRT','버티브','COOLING','medium'],
  ['ETN','이튼','POWER','large'],['MRVL','마벨','NETWORK','medium'],
  ['ALAB','아스테라랩스','INTERCONNECT','volatile'],['CEG','컨스텔레이션에너지','POWER','medium'],
  ['APLD','어플라이드디지털','DATA_CENTER','volatile'],['COHR','코히런트','OPTICAL','medium'],
  ['LITE','루멘텀','OPTICAL','medium'],
  // Secondary observation list: all four are also checked daily, not just saved.
  ['LRCX','램리서치','EQUIPMENT','large'],['WDC','웨스턴디지털','STORAGE','medium'],
  ['NOW','서비스나우','SOFTWARE','large'],['DDOG','데이터독','SOFTWARE','medium'],
  // Existing briefing core companies retained, not removed from original coverage.
  ['NVDA','엔비디아','GPU','large'],['AVGO','브로드컴','NETWORK','medium'],
  ['PANW','팔로알토 네트웍스','CYBERSECURITY','large'],['CRM','세일즈포스','SOFTWARE','large'],
  ['ANT','앤트로픽','AI_MODEL','volatile','2026-11-19']
].map(([symbol,label,sector,tier,firstSession])=>Object.freeze({symbol,label,sector,tier,...(firstSession?{firstSession}:{})})));

export const AI_MOVE_THRESHOLD=3;
export const aiWatchOnDate=date=>AI_EVENT_WATCH.filter(x=>!x.firstSession||x.firstSession<=date);
const validDay=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)
  &&Number.isFinite(Date.parse(date+'T00:00:00Z'))
  &&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
const pct=value=>(value>=0?'+':'')+value.toFixed(2)+'%';
const SECTOR_LABEL=Object.freeze({
 MEMORY:'메모리',FOUNDRY:'파운드리',NAND:'낸드',NEOCLOUD:'네오클라우드',
 HYPERSCALER:'하이퍼스케일러',SPACE:'우주·AI인프라',CPU:'CPU·설계',
 NETWORK:'네트워크',PLATFORM:'플랫폼',SOFTWARE:'소프트웨어',
 POWER:'전력',CLOUD:'클라우드',EQUIPMENT:'반도체 장비',GPU:'AI 반도체',
 COOLING:'전력·냉각',INTERCONNECT:'반도체 연결',DATA_CENTER:'데이터센터',
 OPTICAL:'광통신',STORAGE:'데이터 저장',CYBERSECURITY:'사이버보안',AI_MODEL:'AI 모델'
});

// Pure selector: a large stock move is an OBSERVATION, not proof of earnings
// news, contracts or improving AI demand. No stale, missing or duplicate rows.
export function selectAiEventHighlights({expectedUsDate,prices=[],marketChangePercent=null,limit=3}={}){
 if(!validDay(expectedUsDate)||!Array.isArray(prices))return [];
 const ndx=Number.isFinite(marketChangePercent)?Number(marketChangePercent):null;
 const ranked=[];
 for(const item of aiWatchOnDate(expectedUsDate)){
  const found=prices.filter(row=>row?.symbol===item.symbol&&row?.label===item.label
   &&row?.date===expectedUsDate
   &&row?.unit==='USD'&&['YAHOO_DAILY_REFERENCE','NASDAQ_DAILY_REFERENCE'].includes(row?.source)
   &&Number.isFinite(row.value)&&row.value>0
   &&Number.isFinite(row.changePercent)&&Math.abs(row.changePercent)<=300);
  if(found.length!==1)continue;
  const move=found[0].changePercent,threshold=AI_MOVE_THRESHOLD;
  if(Math.abs(move)<threshold)continue;
  const relative=ndx===null?null:move-ndx;
  ranked.push({...item,date:expectedUsDate,source:found[0].source,
   value:found[0].value,changePercent:move,
   relativeToNdxPp:relative,score:Math.abs(move)/threshold});
 }
 ranked.sort((a,b)=>b.score-a.score||Math.abs(b.changePercent)-Math.abs(a.changePercent)
   ||a.symbol.localeCompare(b.symbol));
 const max=Math.min(AI_EVENT_WATCH.length,Math.max(0,Math.trunc(Number(limit)||0)));
 return ranked.slice(0,max);
}

// Items must still match the completed, expected NY session when formatted.
// Do not add this optional section when no material movement was verified.
export function formatAiEventHighlights({expectedUsDate,events=[]}={}){
 if(!validDay(expectedUsDate)||!Array.isArray(events))return [];
 const allowed=new Set(AI_EVENT_WATCH.map(x=>x.symbol));
 const verified=events.filter(x=>x?.date===expectedUsDate&&allowed.has(x.symbol)
  &&Number.isFinite(x.value)&&x.value>0&&Number.isFinite(x.changePercent)
  &&Math.abs(x.changePercent)<=300).slice(0,3);
 if(!verified.length)return [];
 return ['■ AI 밸류체인 주요 변동 ('+expectedUsDate+' 미국 정규장)',
  ...verified.map(x=>'• '+x.label+' ('+x.symbol+') '+pct(x.changePercent)
   +' / USD '+x.value.toLocaleString('en-US',{maximumFractionDigits:2})
   +' — '+(SECTOR_LABEL[x.sector]||'AI 관련주')+' 변동'
   +(x.source==='NASDAQ_DAILY_REFERENCE'?' [Nasdaq 참고]':x.source==='YAHOO_DAILY_REFERENCE'?' [Yahoo 참고]':'')
   +(x.filing?.symbol===x.symbol&&x.filing.source==='SEC_EDGAR_SUBMISSIONS'
     &&['8-K','10-Q','10-K','6-K','20-F','40-F'].includes(x.filing.form)
     &&validDay(x.filing.filed)&&x.filing.filed<=expectedUsDate
     &&/^0\d{9}-\d{2}-\d{6}$/.test(x.filing.accession||'')
       ?' · SEC '+x.filing.form+' 공시 ['+x.filing.filed+']':'')
   +(Number.isFinite(x.relativeToNdxPp)?' · 나스닥100 대비 '
     +(x.relativeToNdxPp>=0?'+':'')+x.relativeToNdxPp.toFixed(2)+'%p':'') ),
  '※ 주가 변동만 검증됨. 실적·계약·공시 원인은 별도 확인 전 단정하지 않습니다.'];
}

// The complete material set is investigated upstream. Limit detailed display,
// not investigation; missing quotes and unavailable cause evidence are distinct.
export function appendAiWatchMoves(message,{watch,expectedUsDate,mode,maxLength=3900,marketChangePercent=null}={}){
 if(watch?.expectedUsDate!==expectedUsDate||!validDay(expectedUsDate)||!['morning','close'].includes(mode)||!Array.isArray(watch.events))return message;
 const config=aiWatchOnDate(expectedUsDate);
 if(!Number.isInteger(watch.verified)||watch.total!==config.length||watch.verified<0||watch.verified>watch.total||watch.events.length>watch.verified)return message;
 const seen=new Set();
 const events=[];
 for(const x of watch.events){
  const item=config.find(a=>a.symbol===x?.symbol&&a.label===x.label);
  if(!item||seen.has(item.symbol)||x.date!==expectedUsDate||!Number.isFinite(x.value)||x.value<=0
    ||!Number.isFinite(x.changePercent)||Math.abs(x.changePercent)<AI_MOVE_THRESHOLD||Math.abs(x.changePercent)>300
    ||!['NASDAQ_DAILY_REFERENCE','YAHOO_DAILY_REFERENCE'].includes(x.source))return message;
  seen.add(item.symbol);
  const status=['OFFICIAL_EVENT','CHECKED_NO_DIRECT_REASON','SOURCE_UNAVAILABLE','NOT_CHECKED'].includes(x.causeStatus)?x.causeStatus:'NOT_CHECKED';
  events.push({...item,date:x.date,value:x.value,source:x.source,changePercent:x.changePercent,
    relativeToNdxPp:Number.isFinite(marketChangePercent)?x.changePercent-marketChangePercent:null,
    filing:x.filing,causeStatus:status});
 }
 events.sort((a,b)=>((b.causeStatus==='OFFICIAL_EVENT')-(a.causeStatus==='OFFICIAL_EVENT'))
  ||Math.abs(b.changePercent)-Math.abs(a.changePercent)||a.symbol.localeCompare(b.symbol));
 const reason=x=>x.causeStatus==='OFFICIAL_EVENT'?'공시 있음·인과 미확인':x.causeStatus==='CHECKED_NO_DIRECT_REASON'?'공시 확인·직접 근거 없음':x.causeStatus==='SOURCE_UNAVAILABLE'?'공시 조회 불가':'원인 확인 미완료';
 const label=mode==='morning'?'한국장 참고':'오늘 밤 미국장 참고';
 const head='■ AI 밸류체인 주요 변동 · '+label+' ('+expectedUsDate+' 미국 정규장)';
 const coverage='시세 '+watch.verified+'/'+watch.total+' 확인'+(watch.verified<watch.total?' · '+(watch.total-watch.verified)+'종목 미확인':'')+
   (events.length?' · ±3% 이상 '+events.length+'종목':watch.verified?' · 확인분 중 ±3% 이상 없음':'');
 const sourceLink=x=>{
   const f=x.filing;
   if(x.causeStatus!=='OFFICIAL_EVENT'||f?.symbol!==x.symbol||f.source!=='SEC_EDGAR_SUBMISSIONS'
    ||!/^\d{10}$/.test(f.cik||'')||!/^0\d{9}-\d{2}-\d{6}$/.test(f.accession||''))return '';
   return ' https://www.sec.gov/Archives/edgar/data/'+String(Number(f.cik))+'/'
    +f.accession.replaceAll('-','')+'/'+f.accession+'-index.htm';
 };
 const detailed=x=>formatAiEventHighlights({expectedUsDate,events:[x]})[1]+' · '+reason(x)+sourceLink(x);
 for(let count=Math.min(3,events.length);count>=0;count--){
   const list=events.slice(count),compact=list.length?'기타: '+list.map(x=>x.symbol+' '+pct(x.changePercent)+'('+reason(x)+')').join(', '):'';
   const lines=[head,coverage,...events.slice(0,count).map(detailed),compact].filter(Boolean);
   if(message.length+2+lines.join('\n').length<=maxLength)return message+'\n\n'+lines.join('\n');
 }
 // One short honest note is preferable to crowding out primary market rows.
 const unfinished=events.filter(x=>x.causeStatus==='NOT_CHECKED'||x.causeStatus==='SOURCE_UNAVAILABLE').length;
 const summary='AI 감시: '+coverage+(unfinished?' · 원인 확인 미완료 '+unfinished+'종목':'');
 return message.length+1+summary.length<=maxLength?message+'\n'+summary:message;
}
