import assert from 'node:assert/strict';
import {composeGas9313Nh} from './compose-gas9313-nh.mjs';

export function composeGas9314Nh() {
  const source = composeGas9313Nh();
  const start = source.indexOf('function handleGetNhCmeQuoteProbe(params)');
  assert.ok(start >= 0);
  let probe = source.slice(start);
  function replaceOnce(before, after) {
    assert.equal(probe.split(before).length, 2);
    probe = probe.replace(before, () => after);
  }

  replaceOnce("  if (String(params.mode||'')!=='contract')",
    "  var sessionOnly=params.mode==='session';\n  if (!sessionOnly&&String(params.mode||'')!=='contract')");
  replaceOnce("    function read(path,r,priorDate){\n      var daily=", `    function read(path,r,priorDate){
      var tick=path==='/gbfuture/quote/v1/executionTrendTick';
      var daily=`);
  replaceOnce("      if(!daily&&path", "      if(!daily&&!tick&&path");
  replaceOnce("      if(daily) {\n        if(!day(priorDate)", `      if(tick) {
        input.kymd=today.replace(/-/g,'');
        input.req_cnt='0200';
      }
      if(daily) {
        if(!day(priorDate)`);
  replaceOnce("      var out=body&&body.Output_0;\n      if(daily)", `      var out=body&&body.Output_0;
      if(tick) {
        if(!Array.isArray(out)||out.length>200)return {state:'IDENTITY_UNVERIFIED'};
        return {state:'OK',rows:out};
      }
      if(daily)`);
  replaceOnce("    function terminal(s)", `    // Pair the same contract, trade second and price across the current and tick endpoints.
    // Only accept explicitly labelled Korea/exchange clocks representing the same instant.
    function tradeClockEvidence(item,quote,ticks){
      var pairs={};
      ticks.forEach(function(row){
        if(!row||String(row.iem_cd||'').trim()!==item.contract||!positive(row.last)
          ||Number(row.last)!==Number(quote.last)||!day(row.kymd)||!day(row.xymd)||!day(row.tymd)
          ||!clock(row.khms)||!clock(row.xhms))return;
        var k=row.khms.slice(0,6),x=row.xhms.slice(0,6);
        if(row.kymd!==quote.bday||k!==quote.tdtm||row.xymd+x===row.kymd+k)return;
        var at=new Date(row.kymd.slice(0,4)+'-'+row.kymd.slice(4,6)+'-'+row.kymd.slice(6,8)
          +'T'+k.slice(0,2)+':'+k.slice(2,4)+':'+k.slice(4,6)+'+09:00');
        if(at.getTime()>Date.now()||Utilities.formatDate(at,'America/Chicago','yyyyMMddHHmmss')!==row.xymd+x)return;
        var evidence={koreaDate:row.kymd,koreaClock:k,exchangeDate:row.xymd,exchangeClock:x,tradeDate:row.tymd};
        pairs[JSON.stringify(evidence)]=evidence;
      });
      var keys=Object.keys(pairs);
      return keys.length===1?pairs[keys[0]]:null;
    }
    function terminal(s)`);
  replaceOnce("      var d=detail.row;\n      var invalid", `      var d=detail.row;
      if(sessionOnly){
        var tickRead=read('/gbfuture/quote/v1/executionTrendTick',item);
        var clockPair=tickRead.state==='OK'?tradeClockEvidence(item,q,tickRead.rows):null;
        result.status='SESSION_EVIDENCE';
        result.session={openDate:day(d.oymd)?d.oymd:null,closeDate:day(d.cymd)?d.cymd:null,
          detailTradeDate:day(d.tymd)?d.tymd:null,openClock:detailClock(d.frhm),closeClock:detailClock(d.tohm),
          detailUpdateDate:day(d.uymd)?d.uymd:null,detailUpdateClock:detailClock(d.uhms),
          quoteDate:q.bday,quoteClock:q.tdtm,clockPair:clockPair,tickState:tickRead.state};
        results.push(result);
        if(terminal(tickRead.state)){stopped=tickRead.state;break;}
        continue;
      }
      var invalid`);
  replaceOnce("mode:'CME_QUOTE_CONTRACT_ONLY'", "mode:sessionOnly?'CME_SESSION_ONLY':'CME_QUOTE_CONTRACT_ONLY'");

  return (source.slice(0, start) + probe).replaceAll('9.313', '9.314');
}
