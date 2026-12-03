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
export function morningMarketContext({sessionDate,spx,sox,vix,fx,fxDate}={}){
 const broad=datum(spx,'S&P 500',sessionDate),chip=datum(sox,'SOX',sessionDate),
   vol=datum(vix,'VIX',sessionDate),won=datum(fx,'원·달러',fxDate);
 const same=[broad,chip,vol],counts=same.filter(Boolean).length;
 const up=sign([broad,chip],1)&&vol?.move<0,down=sign([broad,chip],-1)&&vol?.move>0;
 const reason=counts>=2?'배경(관측): '+samples(same)+' ['+sessionDate+'] · '+
  (up?'주가·반도체 상승에 변동성 하락 동행':down?'주가·반도체 하락에 변동성 상승 동행':'지표 간 방향이 엇갈리거나 일부 확인 제한')
   +'. 직접 원인 미확인.'
  :'배경: 같은 미국 거래일의 비교 지표가 부족해 원인 판단 보류.';
 const fxHint=won?' 원·달러 '+pct(won.move)+' ['+fxDate+']도 확인.':'';
 const outlook=up?'투자판단: 장초반 국내 반도체·상승 종목 수가 함께 늘면 강세 시나리오. 원·달러 급등이나 상승폭 반납 시 재평가.'
  :down?'투자판단: 장초반 외국인 매도와 원·달러 상승이 겹치면 약세 시나리오. 매도 완화와 반도체 반등 시 재평가.'
   :'투자판단: 개장 후 반도체 강세·외국인 매수 동반 시 반등 가능. 원화 약세·순매도 동반 시 하락 위험.';
 return {reason,outlook:outlook+fxHint};
}
const flowText=(n)=>Number.isFinite(n)?(n<0?'−':'+')+
 Math.round(Math.abs(n)/1e8).toLocaleString('en-US')+'억 원':'';
export function closeMarketContext({date,kospi,kosdaq,verifiedFlows,verifiedFutures=[]}={}){
 const a=datum(kospi,'KOSPI',date),b=datum(kosdaq,'KOSDAQ',date);
 const good=[a,b].filter(Boolean);
 let judgement=sign([a,b],1)?'국내 양시장 상승':sign([a,b],-1)?'국내 양시장 하락':
  good.length===2?'국내 양시장 등락 방향이 엇갈림':'동일 기준일 비교 지표 부족';
 const flows=verifiedFlows?.date===date&&verifiedFlows?.provisional===true
  ?verifiedFlows.markets?.find(x=>x.market==='KOSPI'&&x.date===date):null;
 const f=flowText(flows?.foreignKrw),i=flowText(flows?.institutionKrw);
 const reason=(good.length?'배경(관측): '+samples(good)+' ['+date+'] · '+judgement+
  (f&&i?' · 코스피 잠정 순매수 외국인 '+f+'/기관 '+i:'')+'. 직접 원인 미확인.'
  :'배경: 검증된 국내 종가 등락이 부족해 원인 판단 보류.');
 const strong=sign([a,b],1),weak=sign([a,b],-1);
 const es=datum(verifiedFutures.find(x=>x.id==='ES'||x.symbol==='ES=F'),'ES',date);
 const nq=datum(verifiedFutures.find(x=>x.id==='NQ'||x.symbol==='NQ=F'),'NQ',date);
 const next='다음 장(조건부): '+(strong
   ?'미국 기술주 강세와 원·달러 안정이 동행하면 국내 강세 지속 가능. 반대면 재평가.'
   :weak?'미국 기술주 약세와 원·달러 상승이 겹치면 국내 약세 지속 가능. 둘이 완화되면 재평가.'
    :'미국 기술주 강세·원화 안정 시 반등 가능. 기술주 약세·외국인 매도 동반 시 하락 위험.');
 return {reason,outlook:next+(es&&nq?' 장후 지연 선물 참고: '+samples([es,nq])+'.':'')};
}
