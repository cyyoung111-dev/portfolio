import assert from 'node:assert/strict';
import {composeGas9312Nh} from './compose-gas9312-nh.mjs';

export function composeGas9313Nh() {
  const source = composeGas9312Nh();
  const start = source.indexOf('function handleGetNhCmeQuoteProbe(params)');
  assert.ok(start >= 0);
  let probe = source.slice(start);
  function replaceOnce(before, after) {
    assert.equal(probe.split(before).length, 2);
    probe = probe.replace(before, () => after);
  }

  replaceOnce("    function read(path,r){\n      if(path!=='/gbfuture/quote/v1/current'&&path!=='/gbfuture/quote/v1/symbolDetail')throw Error('NH_CME_PATH');",
    `    function read(path,r,priorDate){
      var daily=path==='/gbfuture/quote/v1/executionTrendDaily';
      if(!daily&&path!=='/gbfuture/quote/v1/current'&&path!=='/gbfuture/quote/v1/symbolDetail')throw Error('NH_CME_PATH');
      var input={exnm:'FCME',iem_cd:r.contract};
      if(daily) {
        if(!day(priorDate)||priorDate>=chi)throw Error('NH_CME_DAILY_DATE');
        input.ssymd=priorDate;
        input.quotyn='N';
        input.req_cnt='0002';
      }`);
  replaceOnce("payload:JSON.stringify({Input_0:{exnm:'FCME',iem_cd:r.contract}})",
    'payload:JSON.stringify({Input_0:input})');
  replaceOnce('      var out=body&&body.Output_0;', `      var out=body&&body.Output_0;
      if(daily) {
        if(!Array.isArray(out))return {state:'IDENTITY_UNVERIFIED'};
        var matches=out.filter(function(row) {
          return row&&String(row.iem_cd||'').trim()===r.contract&&row.tymd===priorDate;
        });
        if(matches.length!==1||!positive(matches[0].setp))return {state:'IDENTITY_UNVERIFIED'};
        return {state:'OK',row:{date:priorDate,price:Number(matches[0].setp),
          close:positive(matches[0].clos)?Number(matches[0].clos):null}};
      }`);
  replaceOnce('        results.push(result);\n        continue;\n      }\n      // Only fixed public quote fields.', `        if(result.quoteSample&&day(d.pymd)&&d.pymd<chi) {
          var daily=read('/gbfuture/quote/v1/executionTrendDaily',item,d.pymd);
          if(daily.state==='OK')result.settlementSample=daily.row;
          else result.settlementError=daily.state;
          if(terminal(daily.state)){results.push(result);stopped=daily.state;break;}
        }
        results.push(result);
        continue;
      }
      // Only fixed public quote fields.`);

  return (source.slice(0, start) + probe).replaceAll('9.312', '9.313');
}
