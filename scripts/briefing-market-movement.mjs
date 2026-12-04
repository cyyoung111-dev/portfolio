// Render movement only from an already verified price/reference row.
// An exact previous close is preferred. Percent-only sources can imply
// an approximate absolute change; never represent the reconstructed value
// as a provider-reported exact previous close.
const signed=(value,digits)=>{
 const n=Number(value.toFixed(digits));
 return (n>=0?'+':'-')+Math.abs(n).toLocaleString('en-US',{
  minimumFractionDigits:digits,maximumFractionDigits:digits});
};
export function formatMarketMovement(row,unit='pt',{digits=2,yieldRate=false}={}){
 const value=row?.value,pct=row?.changePercent,prior=row?.previousClose;
 if(!Number.isFinite(value)||value<=0||!Number.isFinite(pct)||pct<=-100)return '';
 const exact=Number.isFinite(prior)&&prior>0;
 if(prior!=null&&!exact)return '';
 const reconstructed=value/(1+pct/100);
 if(exact&&Math.abs((value/prior-1)*100-pct)>0.005001)return '';
 const baseline=exact?prior:reconstructed;
 if(!Number.isFinite(baseline)||baseline<=0)return '';
 const delta=value-baseline;
 if(!Number.isFinite(delta))return '';
 if(yieldRate)return ' ('+(exact?'':'≈')+signed(delta*100,1)+'bp)';
 return ' ('+signed(pct,2)+'%) '+(exact?'':'≈')+signed(delta,digits)+unit;
}
export function marketMovementUnit(id){
 if(['SAMSUNG','SKHYNIX','USDKRW'].includes(id))return '원';
 if(['NVDA','MU','BTC','WTI','BRENT','GOLD'].includes(id))return 'USD';
 if(id==='COPPER')return 'USD/lb';
 return 'pt';
}
export function formatDatedMarketMovement(row,id){
 return formatMarketMovement(row,marketMovementUnit(id),{
  digits:id==='COPPER'?4:2,yieldRate:id==='UST10Y'});
}
export function formatExactMarketMovement(value,previousClose,unit='pt',options={}){
 if(!Number.isFinite(value)||!Number.isFinite(previousClose)||previousClose<=0)return '';
 return formatMarketMovement({value,previousClose,changePercent:(value/previousClose-1)*100},unit,options);
}

// Keep only an independently present and arithmetically consistent baseline.
export function verifiedMovementFields(row){
 const value=row?.value,previousClose=row?.previousClose,pct=row?.changePercent;
 return Number.isFinite(value)&&value>0&&Number.isFinite(previousClose)&&previousClose>0
  &&Number.isFinite(pct)&&Math.abs((value/previousClose-1)*100-pct)<=0.005001
  ?{previousClose}:{};
}

// Show the actual baseline only when it reconciles with the sourced change.
export function formatVixMovement(row){
 const change=formatMarketMovement(row,'pt');
 return change&&verifiedMovementFields(row).previousClose!==undefined
  ?change+' / 전일 '+row.previousClose.toFixed(2)+'pt':change;
}
