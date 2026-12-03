import assert from 'node:assert/strict';
import {composeGas9317EsClockEvidence} from './compose-gas9317-es-clock-evidence.mjs';

// Narrowly accept the zero-suffixed nine-digit format observed for CME ES.
// Preserve the existing wall clock semantics; never infer a date or extended hour.
export const esClockFormatFragment=String.raw`      if(typeof value==='string'){
        var rawClock=value.trim();
        if(/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d000$/.test(rawClock))return rawClock.slice(0,6);
      }
`;
export function composeGas9318EsClockFormat(){
 const src=composeGas9317EsClockEvidence().replaceAll('9.317','9.318');
 const hook='    function normalizedClock(value) {\n';
 assert.equal(src.split(hook).length,2,'ES clock parser anchor changed');
 return src.replace(hook,hook+esClockFormatFragment);
}
