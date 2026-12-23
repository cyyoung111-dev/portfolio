// Review-only transformer for the previously installed, owner-private Code.gs.
// No operation or provider call is performed by this module.
const HEADER='function _ownerRunScheduledMarketSourceGas734_(handler,event,ownerRetry,budget=null){';
const NEXT='\nfunction ';
export function patchOwnerCloseRetainedRaw734(source){
  if(typeof source!=='string')throw Error('RETAINED_CLOSE_SOURCE');
  const start=source.indexOf(HEADER),end=source.indexOf(NEXT,start+HEADER.length);
  if(start<0||end<0||source.indexOf(HEADER,start+HEADER.length)!==-1||source.includes('function _ownerResumeRetainedCloseRaw734_('))throw Error('RETAINED_CLOSE_SOURCE_ANCHOR');
  let fn=source.slice(start,end);
  const once=(a,b)=>{if(fn.split(a).length!==2)throw Error('RETAINED_CLOSE_BODY_ANCHOR');fn=fn.replace(a,()=>b);};
  once(HEADER+'\n if(!INDEPENDENT_MARKET_SOURCE_ROUTES_734_.includes(handler))return null;',
   HEADER.replace('budget=null)','budget=null,retainedCloseResume=false)')+'\n const resume=retainedCloseResume===true&&handler===\'runPendingTradeSnapshotRebuild\'&&ownerRetry===undefined;\n if(retainedCloseResume!==false&&!resume)throw Error(\'RETAINED_CLOSE_ROUTE\');\n if(!resume&&!INDEPENDENT_MARKET_SOURCE_ROUTES_734_.includes(handler))return null;');
  once(' });\n // Weekend collection never needs an input authority, a plan or a provider.',
   ' });\n // The actual hourly event was verified above. Only its source-plan lookup uses the regular close lane.\n if(resume){\n  if(new Date(env.now()+32400000).getUTCHours()<19)return {outcome:\'SOURCE_REPLAY_AWAITING_MATCHED_RECEIPT\',jobs:[]};\n  handler=\'runDailyPortfolioClose1900\';\n }\n // Weekend collection never needs an input authority, a plan or a provider.');
  once("mayStartProvider:kind=>typeof budget?.mayStart!=='function'||budget.mayStart(kind==='CLOSE'?105000:75000),",
   "mayStartProvider:kind=>!resume&&(typeof budget?.mayStart!=='function'||budget.mayStart(kind==='CLOSE'?105000:75000)),");
  once('  collectClose(request,job){\n   const cal=',"  collectClose(request,job){\n   if(resume)throw Error('RETAINED_CLOSE_PROVIDER_PROHIBITED');\n   const cal=");
  once('  collectNav(request,prior){return _ownerCollectIndependentNavRaw734_',
   "  collectNav(request,prior){if(resume)throw Error('RETAINED_CLOSE_PROVIDER_PROHIBITED');return _ownerCollectIndependentNavRaw734_");
  once(" if(!['SOURCE_COLLECTION_CHECKED','SOURCE_COLLECTION_PARTIAL_UNVERIFIED'].includes(collected.outcome))return collected;",
   " if(resume&&collected.outcome==='SCHEDULED_BUDGET_DEFERRED'&&!(collected.jobs||[]).length)return {...collected,outcome:'SOURCE_REPLAY_AWAITING_MATCHED_RECEIPT'};\n if(!['SOURCE_COLLECTION_CHECKED','SOURCE_COLLECTION_PARTIAL_UNVERIFIED'].includes(collected.outcome))return collected;");
  once("   if(_isSameDayNavRetry734_(jobs[0],handler)||jobs[0].navObservationThrough){",
   "   if(resume||_isSameDayNavRetry734_(jobs[0],handler)||jobs[0].navObservationThrough){");
  // The next function is deliberately preserved unchanged. The new entry is private and requires the actual registered event.
  const gate="\nfunction _ownerResumeRetainedCloseRaw734_(handler,event,budget){\n if(handler!=='runPendingTradeSnapshotRebuild'||!event||typeof budget?.mayStart!=='function')throw Error('RETAINED_CLOSE_ROUTE');\n return _ownerRunScheduledMarketSourceGas734_(handler,event,undefined,budget,true);\n}\n";
  return source.slice(0,start)+fn+gate+source.slice(end);
}
