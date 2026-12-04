import assert from 'node:assert/strict';
import {morningMarketContext,closeMarketContext,briefingEditorialStatus} from './briefing-market-context.mjs';
const date='2026-12-02',y='2026-12-01';
const row=(changePercent,d=date)=>({date:d,value:100,changePercent});
const open=morningMarketContext({sessionDate:date,spx:row(0.5),sox:row(1),vix:row(-2),
  fx:row(0.31,y),fxDate:y});
assert.match(open.reason,/S&P 500 \+0\.50%.*SOX \+1\.00%.*VIX −2\.00%.*동행/);
assert.match(open.reason,/직접 원인 미확인/);
assert.match(open.outlook,/외국인 순매수가 붙으면.*반납 시 재평가/);
assert.match(open.outlook,/원·달러 \+0\.31% \[2026-12-01\]/);
assert.match(morningMarketContext({sessionDate:date,spx:row(-1),sox:row(-2),vix:row(3)}).outlook,/약세 시나리오/);
const partial=morningMarketContext({sessionDate:date,spx:row(0.5),sox:row(4,y),vix:row(Infinity)});
assert.match(partial.reason,/비교 지표가 부족/);
assert.doesNotMatch(partial.reason,/\+4|Infinity/);
assert.match(partial.outlook,/반등 가능.*하락 위험/);
const close=closeMarketContext({date,kospi:row(-0.11),kosdaq:row(0.42),
 verifiedFlows:{date,provisional:true,markets:[{date,market:'KOSPI',foreignKrw:-1200000000,institutionKrw:500000000}]}});
assert.match(close.reason,/KOSPI −0\.11%.*KOSDAQ \+0\.42%.*엇갈림.*잠정 순매수 외국인 −12억 원\/기관 \+5억 원/);
assert.match(close.outlook,/오늘 밤 미국장\(조건부\).*방향 판단 보류/);
const noFlow=closeMarketContext({date,kospi:row(1),kosdaq:row(2),
 verifiedFlows:{date:y,provisional:true,markets:[{date:y,market:'KOSPI',foreignKrw:1200000000,institutionKrw:500000000}]}});
assert.doesNotMatch(noFlow.reason,/순매수|12억/);
assert.match(noFlow.outlook,/미국 개장 후 나스닥과 10년물/);
const futures=closeMarketContext({date,kospi:row(1),kosdaq:row(2),
 verifiedFutures:[{...row(0.32),id:'ES'},{...row(0.61),id:'NQ'}]});
assert.match(futures.outlook,/선물 동반 강세.*미 10년물 안정/);
assert.match(futures.outlook,/지연 선물 참고: ES \+0\.32% · NQ \+0\.61%/);
const contrary=closeMarketContext({date,kospi:row(1),kosdaq:row(2),
 verifiedFutures:[{...row(-0.32),id:'ES'},{...row(-0.61),id:'NQ'}]});
assert.match(contrary.outlook,/선물 동반 약세/);
assert.match(contrary.outlook,/기술주 압박/);
assert.doesNotMatch(contrary.outlook,/국내 강세 지속/);
assert.deepEqual(briefingEditorialStatus(open.reason+'\n'+open.outlook),{background:true,outlook:true});
assert.deepEqual(briefingEditorialStatus('old text'),{background:false,outlook:false});
assert.match(closeMarketContext({date}).reason,/원인 판단 보류/);
console.log('BRIEFING_MARKET_CONTEXT_PASS dated evidence, conditional view, no unsupported causation');
