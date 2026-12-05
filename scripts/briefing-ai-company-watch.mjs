// Optional public-source context; no credentials, storage, or delivery authority.
const COMPANIES=[
 {id:'anthropic',label:'Anthropic',url:'https://www.anthropic.com/news',path:/^\/news\/[a-z0-9-]+\/?$/},
 {id:'openai',label:'OpenAI',url:'https://openai.com/news/',path:/^\/index\/[a-z0-9-]+\/?$/}
];
// First verified Nasdaq regular session; no historical query before listing.
const ANT_FIRST_SESSION='2026-11-19';
const EVENTS=/\b(ipo|s-1|funding|fundrais\w*|series [a-z]|acqui\w*|partner\w*|agreement|contract|chip\w*|compute|data cent(?:er|re)\w*|model\w*|claude (?:opus|haiku|sonnet|fable|mythos)|gpt[- ]\d[.\d]*|launch\w*)\b/i;
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const text=s=>s.replace(/<[^>]+>/g,' ').replace(/&(?:amp|quot|apos|nbsp|#39);/g,x=>({'&amp;':'&','&quot;':'"','&apos;':"'",'&nbsp;':' ','&#39;':"'"})[x]).replace(/[\s\u200b]+/g,' ').trim();
const short=s=>[...s].slice(0,103).join('')+([...s].length>103?'…':'');
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function parseCardDate(html,targetDay){
 const iso=html.match(/<time\b[^>]*\bdatetime=["'](\d{4}-\d{2}-\d{2})(?:T[^"']*)?["']/i)?.[1];
 const human=text(html).match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) (\d{1,2}),? (\d{4})\b/i);
 const candidate=iso|| (human?`${human[3]}-${String(months.findIndex(m=>m.toLowerCase()===human[1].slice(0,3).toLowerCase())+1).padStart(2,'0')}-${human[2].padStart(2,'0')}`:null);
 if(!day(candidate)||!day(targetDay)||candidate>targetDay||Date.parse(targetDay)-Date.parse(candidate)>86400000)return null;
 return candidate;
}
function officialUrl(company,raw){
 try{const u=new URL(raw,company.url);if(u.origin===new URL(company.url).origin&&company.path.test(u.pathname)&&!u.username&&!u.password)return u.origin+u.pathname;}catch{}
 return null;
}
export function parseAiCompanyNews(companyId,html,targetDay){
 const c=COMPANIES.find(v=>v.id===companyId);
 if(!c||typeof html!=='string'||html.length>3000000)return [];
 const candidates=new Map();
 // Accept an unambiguous date in the same link or article card, not page-wide dates.
 const anchors=/<a\b[^>]*\bhref=["']([^"'#]+)["'][^>]*>([\s\S]{0,6500}?)<\/a>/gi;
 const scan=(body,card)=>{
  const links=[...body.matchAll(anchors)];
  const distinct=new Set(links.map(m=>officialUrl(c,m[1])).filter(Boolean));
  for(const m of links){
   const url=officialUrl(c,m[1]); if(!url||candidates.has(url))continue;
   const heading=m[2].match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1];
   const title=text(heading||m[2]).replace(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? \d{4}\b/gi,'').trim();
   if(title.length<8||title.length>240||!EVENTS.test(title))continue;
   const date=parseCardDate(m[2],targetDay)||(card&&distinct.size===1?parseCardDate(body,targetDay):null);
   if(date)candidates.set(url,{company:c.id,title:short(title),url,date});
  }
 };
 scan(html,false);
 for(const m of html.matchAll(/<article\b[^>]*>([\s\S]{0,18000}?)<\/article>/gi))scan(m[1],true);
 return [...candidates.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,1);
}
function checkedQuote(row,expected){
 if(expected<ANT_FIRST_SESSION||row?.symbol!=='ANT'||row?.date!==expected||row?.unit!=='USD'||row?.source!=='YAHOO_DAILY_REFERENCE'||!(row.value>0)||!Number.isFinite(row.value)||!Number.isFinite(row.changePercent)||Math.abs(row.changePercent)>300)return null;
 return {symbol:'ANT',date:row.date,unit:'USD',source:row.source,value:row.value,changePercent:row.changePercent};
}
export async function readAiCompanyWatch({date,expectedUsDate,now,fetchImpl=fetch,fetchDaily,budgetMs=1200}={}){
 if(!day(date)||!day(expectedUsDate)||!Number.isInteger(budgetMs)||budgetMs<1||budgetMs>1500)return null;
 const ctl=new AbortController(), result={asOfKst:date,expectedUsDate,items:[],quote:null,sourceStatus:{anthropic:'UNVERIFIED',openai:'UNVERIFIED',ANT:'UNVERIFIED'}};let timer;
 const optionalFetch=(url,options={})=>fetchImpl(url,{...options,signal:AbortSignal.any([ctl.signal,...(options.signal?[options.signal]:[])]),redirect:'error'});
 const tasks=COMPANIES.map(async c=>{
  try{const page=await optionalFetch(c.url);if(page.ok&&!ctl.signal.aborted){const html=await page.text();if(!ctl.signal.aborted){const items=parseAiCompanyNews(c.id,html,date);result.items.push(...items);
    result.sourceStatus[c.id]=items.length?'VERIFIED_EVENT':'NO_VERIFIED_MATCH';}}}catch{}
 });
 if(expectedUsDate>=ANT_FIRST_SESSION&&typeof fetchDaily==='function')tasks.push((async()=>{
  try{const v=await fetchDaily('Anthropic','ANT',date,{fetchImpl:optionalFetch,now,expectedSessionDate:expectedUsDate,requireUsd:true});if(!ctl.signal.aborted){result.quote=checkedQuote(v,expectedUsDate);if(result.quote)result.sourceStatus.ANT='VERIFIED_CLOSE';}}catch{}
 })());
 try{await Promise.race([Promise.all(tasks),new Promise(r=>{timer=setTimeout(r,budgetMs);})]);return {...result,items:[...result.items],sourceStatus:{...result.sourceStatus}};}
 finally{clearTimeout(timer);ctl.abort();}
}
export function appendAiCompanyWatch(message,{date,expectedUsDate,mode,watch,maxLength=3900}={}){
 if(watch?.asOfKst!==date||watch?.expectedUsDate!==expectedUsDate||!day(date)||!day(expectedUsDate)||!['morning','close'].includes(mode))return message;
 const lines=[];
 const quote=checkedQuote(watch.quote,expectedUsDate);
 if(quote)lines.push(`• Anthropic(ANT) 미국 정규장 ${quote.date}: USD ${quote.value.toFixed(2)} (${quote.changePercent>=0?'+':''}${quote.changePercent.toFixed(2)}%)`);
 for(const c of COMPANIES){
  const item=Array.isArray(watch.items)?watch.items.find(x=>x?.company===c.id&&typeof x.url==='string'&&officialUrl(c,x.url)===x.url&&day(x.date)&&x.date<=date&&Date.parse(date)-Date.parse(x.date)<=86400000&&typeof x.title==='string'&&EVENTS.test(x.title)):null;
  if(item)lines.push('• '+c.label+' 공식 발표 ('+item.date+', 원문 표기): '+short(text(item.title))+' '+item.url);
 }
 if(!lines.length)return message;
 const heading=mode==='morning'?'■ AI 기업 동향 | 한국장 관전':'■ AI 기업 동향 | 오늘 밤 미국장 관전';
 const lens=mode==='morning'?'확인할 것: 반도체 상대강도·외국인 수급.':'확인할 것: 반도체·클라우드 관련주와 나스닥 선물 반응.';
 const section=['',heading,...lines,lens].join('\n');
 if(message.length+section.length<=maxLength)return message+section;
 // Preserve the required data and the lead editorial if there is no space.
 return message;
}
