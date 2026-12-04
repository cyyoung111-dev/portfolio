// Editorial-only analysis from already validated observations. No fetching,
// price model, order advice, or inferred headline/causal claim.
import {formatMarketMovement} from './briefing-market-movement.mjs';
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const pct=n=>(n<0?'−':'+')+Math.abs(n).toFixed(2)+'%';
function datum(row,label,date){
 if(!day(date)||row?.date!==date||!formatMarketMovement(row)||Math.abs(row.changePercent)>99)return null;
 return {label,move:row.changePercent};
}
const samples=rows=>rows.filter(Boolean).map(x=>x.label+' '+pct(x.move)).join(' · ');
const sign=(rows,d)=>rows.every(x=>x&&Math.sign(x.move)===d);
function marketBackdrop({fx,fxDate,btc,btcDate,yield10,yieldDate,wti,wtiDate,gold,goldDate}){
 const dated=(row,date,label,suffix='')=>row?label+' '+pct(row.move)+suffix+' ['+date+']':'';
 const bitcoin=datum(btc,'BTC',btcDate);
 const won=datum(fx,'원·달러',fxDate);
 const yieldOk=day(yieldDate)&&yield10?.date===yieldDate&&Number.isFinite(yield10.value)
  &&yield10.value>0&&yield10.value<20;
 const rates=yieldOk?'미 10년물 '+yield10.value.toFixed(2)+'% ['+yieldDate+']':'';
 const oil=datum(wti,'WTI',wtiDate),metal=datum(gold,'금',goldDate);
 return [dated(won,fxDate,'원·달러'),rates,dated(bitcoin,btcDate,'BTC',' (위험선호 참고)'),
  Math.abs(oil?.move)>=1?dated(oil,wtiDate,'WTI',' (물가 점검)'):'',
  Math.abs(metal?.move)>=1?dated(metal,goldDate,'금',' (안전자산 수요 점검)'):'']
  .filter(Boolean).join(' · ');
}
export function morningMarketContext({sessionDate,spx,sox,vix,fx,fxDate,btc,btcDate,yield10,yieldDate,wti,wtiDate,gold,goldDate}={}){
 const broad=datum(spx,'S&P 500',sessionDate),chip=datum(sox,'SOX',sessionDate),
   vol=datum(vix,'VIX',sessionDate);
 const same=[broad,chip,vol],counts=same.filter(Boolean).length;
 const up=sign([broad,chip],1)&&vol?.move<0,down=sign([broad,chip],-1)&&vol?.move>0;
 const reason=counts>=2?'배경(관측): '+samples(same)+' ['+sessionDate+'] · '+
  (up?'주가·반도체 상승에 변동성 하락 동행':down?'주가·반도체 하락에 변동성 상승 동행':'지표 간 방향이 엇갈리거나 일부 확인 제한')
   +'. 직접 원인 미확인.'
  :'배경: 같은 미국 거래일의 비교 지표가 부족해 원인 판단 보류.';
 const backdrop=marketBackdrop({fx,fxDate,btc,btcDate,yield10,yieldDate,wti,wtiDate,gold,goldDate});
 const outlook=up?'투자판단: 장초반 국내 반도체 강세에 외국인 순매수가 붙으면 강세 시나리오. 원·달러 급등이나 상승폭 반납 시 재평가.'
  :down?'투자판단: 장초반 외국인 매도와 원·달러 상승이 겹치면 약세 시나리오. 매도 완화와 반도체 반등 시 재평가.'
   :'투자판단: 개장 후 반도체 강세·외국인 매수 동반 시 반등 가능. 원화 약세·순매도 동반 시 하락 위험.';
 return {reason,outlook:outlook+(backdrop?' 비교: '+backdrop+'.':'')};
}
const flowText=(n)=>Number.isFinite(n)?(n<0?'−':'+')+
 Math.round(Math.abs(n)/1e8).toLocaleString('en-US')+'억 원':'';
export function closeMarketContext({date,kospi,kosdaq,verifiedFlows,verifiedFutures=[],fx,btc,yield10,wti,gold}={}){
 const a=datum(kospi,'KOSPI',date),b=datum(kosdaq,'KOSDAQ',date);
 const good=[a,b].filter(Boolean);
 let judgement=sign([a,b],1)?'국내 양시장 상승':sign([a,b],-1)?'국내 양시장 하락':
  good.length===2?'국내 양시장 등락 방향이 엇갈림':'동일 기준일 비교 지표 부족';
 const flows=verifiedFlows?.date===date&&verifiedFlows?.provisional===true
  ?verifiedFlows.markets?.find(x=>x.market==='KOSPI'&&x.date===date):null;
 const f=flowText(flows?.foreignKrw),i=flowText(flows?.institutionKrw),p=flowText(flows?.retailKrw);
 const reason=(good.length?'배경(관측): '+samples(good)+' ['+date+'] · '+judgement+
  (f&&i?' · 코스피 잠정 순매수 외국인 '+f+'/기관 '+i+(p?'/개인 '+p:''):'')+'. 직접 원인 미확인.'
  :'배경: 검증된 국내 종가 등락이 부족해 원인 판단 보류.');
 const es=datum(verifiedFutures.find(x=>x.id==='ES'||x.symbol==='ES=F'),'ES',date);
 const nq=datum(verifiedFutures.find(x=>x.id==='NQ'||x.symbol==='NQ=F'),'NQ',date);
 const futures=[es,nq];
 const lean=sign(futures,1)?'선물 동반 강세. 나스닥 선물 강세가 미 10년물 안정과 함께 이어지면 기술주 우세, 금리 상승 시 재평가.'
   :sign(futures,-1)?'선물 동반 약세. 미 10년물까지 오르면 기술주 압박, 금리 안정과 선물 반등 시 재평가.'
   :es&&nq?'선물 방향 혼조. 나스닥 선물과 미 10년물의 방향을 확인한 뒤 판단.'
   :'선물 비교가 제한돼 방향 판단 보류. 미국 개장 후 나스닥과 10년물 금리 확인.';
 const backdrop=marketBackdrop({fx,fxDate:fx?.date,btc,btcDate:btc?.date,yield10,yieldDate:yield10?.date,wti,wtiDate:wti?.date,gold,goldDate:gold?.date});
 return {reason,outlook:'오늘 밤 미국장(조건부): '+lean+
  (futures.some(Boolean)?' 지연 선물 참고: '+samples(futures)+'.':'')+
  (backdrop?' 비교: '+backdrop+'.':'')};
}
export function briefingEditorialStatus(text){
 const lines=typeof text==='string'?text.split('\n'):[];
 return {background:lines.some(x=>/^배경(?:\(관측\))?:/.test(x)),
  outlook:lines.some(x=>/^(?:투자판단:|오늘 밤 미국장\(조건부\):)/.test(x))};
}
