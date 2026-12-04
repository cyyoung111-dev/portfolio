// CNN US equity Fear & Greed (not the cryptocurrency index).
// Public, undocumented CNN page-data endpoint. This is an optional, read-only
// reference: failed/blocked/old data must never delay or falsify a briefing.
export const CNN_FEAR_GREED_URL='https://production.dataviz.cnn.io/index/fearandgreed/graphdata';
const MAX_AGE_MS=5*86400000;
const LABELS=Object.freeze({
  'extreme fear':'극단적 공포',fear:'공포',neutral:'중립',
  greed:'탐욕','extreme greed':'극단적 탐욕'
});
const validScore=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100;
const timeValue=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(x)
  ?Date.parse(x):NaN;

// Used again at SEND time; stale PREPARE payloads cannot be called current.
export function verifyFearGreed(row,{now=new Date()}={}){
  const at=now instanceof Date?now.getTime():NaN;
  if(!row||typeof row!=='object'||Array.isArray(row)||!Number.isFinite(at))return null;
  const score=row.score,rating=row.rating,stamp=timeValue(row.observedAt);
  if(!validScore(score)||!Object.hasOwn(LABELS,rating)
    ||!Number.isFinite(stamp)||stamp>at+120000||at-stamp>MAX_AGE_MS)return null;
  const weekAgo=validScore(row.weekAgo)?row.weekAgo:null;
  const previousClose=validScore(row.previousClose)?Math.round(row.previousClose*10)/10:null;
  return {score:Math.round(score*10)/10,rating,observedAt:new Date(stamp).toISOString(),
    previousClose,weekAgo:weekAgo===null?null:Math.round(weekAgo*10)/10,source:'CNN_FEAR_GREED'};
}
export function parseFearGreed(data,{now=new Date()}={}){
  const current=data?.fear_and_greed;
  if(!current||typeof current!=='object')return null;
  return verifyFearGreed({
    score:current.score,rating:current.rating,observedAt:current.timestamp,
    previousClose:current.previous_close,weekAgo:current.previous_1_week
  },{now});
}
export async function readFearGreed({fetchImpl=fetch,now=()=>new Date()}={}){
  try{
    const response=await fetchImpl(CNN_FEAR_GREED_URL,{
      headers:{accept:'application/json, text/plain, */*',
        referer:'https://edition.cnn.com/markets/fear-and-greed',
        'user-agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'},
      redirect:'error',signal:AbortSignal.timeout(4500)
    });
    if(!response?.ok)return null;
    const length=Number(response.headers?.get?.('content-length')||0);
    if(length>4000000)return null;
    const data=await response.json();
    return parseFearGreed(data,{now:now()});
  }catch{return null;}
}
function kstStamp(iso){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
    timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',
    minute:'2-digit',hourCycle:'h23'
  }).formatToParts(new Date(iso)).map(p=>[p.type,p.value]));
  return `${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
}
export function formatFearGreed(input,{now=new Date()}={}){
  const row=verifyFearGreed(input,{now});
  if(!row)return 'CNN 미국주식 공포·탐욕: 미확보 (원천·시각 미검증)';
  const signed=(x,d)=>(x<0?'-':'+')+Math.abs(x).toFixed(d);
  const diff=row.previousClose===null?null:row.score-row.previousClose;
  const comparison=diff===null?'':` · 전일 ${row.previousClose.toFixed(1)} → ${signed(diff,1)}p`
    +(row.previousClose>0?` (${signed(diff/row.previousClose*100,2)}%)`:'');
  const week=row.weekAgo===null?'':` · 1주 ${row.score-row.weekAgo>=0?'+':''}${(row.score-row.weekAgo).toFixed(1)}p`;
  return `CNN 미국주식 공포·탐욕: ${row.score.toFixed(1)}/100 (${LABELS[row.rating]})${comparison}${week} [${kstStamp(row.observedAt)} KST]`;
}

/**
 * Classify only the final text passed to Telegram. Do not log public scores
 * or the message body; a prepared score may be omitted by the 3,900-char cap.
 */
export function fearGreedDisplayStatus(message){
  if(typeof message!=='string')return 'OMITTED';
  const prefix='CNN 미국주식 공포·탐욕: ';
  const lines=message.split('\n').filter(line=>line.startsWith(prefix));
  if(!lines.length)return 'OMITTED';
  if(lines.length!==1)return 'AMBIGUOUS';
  if(lines[0]===prefix+'미확보 (원천·시각 미검증)')return 'UNAVAILABLE';
  const scoreLine=/^CNN 미국주식 공포·탐욕: (?:100|[1-9]?\d)\.\d\/100 \((?:극단적 공포|공포|중립|탐욕|극단적 탐욕)\)(?: · 전일 (?:100\.0|[1-9]?\d\.\d) → [+-]\d+\.\dp(?: \([+-]\d+\.\d{2}%\))?)?(?: · 1주 [+-]?\d+\.\dp)? \[\d{2}\/\d{2} \d{2}:\d{2} KST\]$/;
  return scoreLine.test(lines[0])?'DISPLAYED':'UNVERIFIED_FORMAT';
}
