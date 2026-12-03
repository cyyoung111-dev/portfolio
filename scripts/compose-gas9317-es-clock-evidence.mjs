import assert from 'node:assert/strict';
import {composeGas9316EsResponse} from './compose-es-hours-pilot.mjs';
const evidence = String.raw`
    if (params.clockEvidence==='true') {
      function clockEvidence(value) {
        if(value===undefined)return {shape:'MISSING'};
        if(value===null)return {shape:'NULL'};
        if(typeof value!=='string')return {shape:'NON_STRING'};
        if(value.length>32)return {shape:'TOO_LONG'};
        var v=value.trim();
        if(!v)return {shape:'EMPTY'};
        var m=/^(\d{2}):?(\d{2})(?::?(\d{2}))?$/.exec(v);
        if(m && (/^\d{4}$|^\d{6}$|^\d{2}:\d{2}(?::\d{2})?$/.test(v))){
          var h=Number(m[1]),p=Number(m[2]),s=Number(m[3]||'00');
          if(p>59||s>59||h>47)return {shape:'RANGE_INVALID'};
          if(h>=24)return {shape:'EXTENDED_HOUR_UNVERIFIED',sample:v};
          return {shape:'STANDARD_CLOCK',sample:v};
        }
        if(/^(?:[0-3]\d|4[0-7])[0-5]\d[0-5]\d\d{3}$/.test(v))return {shape:'NINE_DIGITS_UNVERIFIED',sample:v};
        if(/^(?:[0-3]\d|4[0-7])(?::[0-5]\d:[0-5]\d|[0-5]\d[0-5]\d)\.\d{1,3}$/.test(v))return {shape:'FRACTIONAL_FORMAT_UNVERIFIED',sample:v};
        return {shape:'OTHER_FORMAT',pattern:v.slice(0,16).replace(/\d/g,'D').replace(/[^D:.,+\-]/g,'X')};
      }
      return jsonOk({sampleState:'NH_ES_CLOCK_EVIDENCE',provider:'NH',product:'ES',date:params.date,
        readOnly:true,requestCount:1,tokenIssued:false,financialWrites:0,sessionVerified:false,
        clocks:{openLocal:clockEvidence(r.mpn_lcl_hur),closeLocal:clockEvidence(r.mls_lcl_hur),
          openKst:clockEvidence(r.mpn_kor_hur),closeKst:clockEvidence(r.mls_kor_hur),
          openKstDst:clockEvidence(r.mpn_kor_smi_hur),closeKstDst:clockEvidence(r.mls_kor_smi_hur)},
        dst:r.smi_yn==='Y'||r.smi_yn==='N'?r.smi_yn:null});
    }
`;
export function composeGas9317EsClockEvidence(){
 const source=composeGas9316EsResponse().replaceAll('9.316','9.317');
 const hook='    var r=rows[0];\n    function normalizedClock(value)';
 assert.equal(source.split(hook).length,2);
 return source.replace(hook,'    var r=rows[0];\n'+evidence+'    function normalizedClock(value)');
}
