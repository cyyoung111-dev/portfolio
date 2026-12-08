// Offline review composer. It never changes the published web source.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gitBlob} from './prepare-gas9319-close-queue-release.mjs';

const start = '// The verified 9.319 GET handlers';
const end = 'let _manualPriceRefreshInFlight';
const replacement = 
    "// Do not fall back to generic getHoldings/getPriceHistory: their transport\n" +
    "// enters the writer gate. The capability probe itself has no credential.\n" +
    "async function _readServerStoredPriceLookup(date, stillCurrent, targetUrl, generation) {\n" +
    "  const protocol = 'portfolio-stored-price-read-v1';\n" +
    "  const validDay = day => {\n" +
    "    if (typeof day !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(day)) return false;\n" +
    "    const t = Date.parse(day + 'T00:00:00Z');\n" +
    "    return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === day;\n" +
    "  };\n" +
    "  if (!validDay(date) || date > getDateStr(0)) return {errorCode:'INVALID_DATE'};\n" +
    "  if (!stillCurrent()) return null;\n" +
    "  const token = getGsheetAccessToken();\n" +
    "  if (!token) return {errorCode:'AUTH_REQUIRED'};\n" +
    "  const options = {targetUrl,generation,retry:0,preserveError:true,waitForBody:true};\n" +
    "  const marker = await requestJsonWithPolicy(\n" +
    "    buildGsheetActionUrl('getWriterGateStatus',{storedPriceRead:'1'},targetUrl),\n" +
    "    {...options,action:'storedPriceCapability',timeoutMs:7000,fetchOptions:{cache:'no-store'}});\n" +
    "  if (!stillCurrent()) return null;\n" +
    "  if (marker?.priceReadProtocol !== protocol || marker.status !== 'ok' || marker.available !== true)\n" +
    "    return {errorCode:marker?.errorCode || 'READ_UNSUPPORTED'};\n" +
    "  const data = await requestGsheetFormJson('readStoredPriceLookup',{date},\n" +
    "    {...options,timeoutMs:16000,accessTokenOverride:token});\n" +
    "  if (!stillCurrent()) return null;\n" +
    "  if (data?.priceReadProtocol !== protocol) return {errorCode:data?.errorCode || 'READ_UNSUPPORTED'};\n" +
    "  if (data.status !== 'ok') return {errorCode:data.errorCode || 'READ_UNAVAILABLE'};\n" +
    "  const {rows,eligible,excluded} = data;\n" +
    "  if (data.date !== date || !Number.isInteger(eligible) || !Number.isInteger(excluded) ||\n" +
    "    eligible<0 || excluded<0 || eligible+excluded>120 || !Array.isArray(rows) || rows.length>eligible)\n" +
    "    return {errorCode:'INVALID_RESPONSE'};\n" +
    "  const from = new Date(Date.parse(date + 'T00:00:00Z') - 6*86400000).toISOString().slice(0,10);\n" +
    "  const seen = new Set();\n" +
    "  for (const row of rows) {\n" +
    "    if (typeof row?.code!=='string' || !/^[A-Z0-9]+(?:[.-][A-Z0-9]+)*$/.test(row.code) ||\n" +
    "      row.code.length>16 || seen.has(row.code) ||\n" +
    "      (/^F0000[123]$/.test(row.code) ? row.kind!=='fund' : row.kind!=='unit'||/^F\\d{5}$/.test(row.code)) ||\n" +
    "      !validDay(row.day) || row.day<from || row.day>date ||\n" +
    "      typeof row.price!=='number' || !Number.isFinite(row.price) || row.price<=0) return {errorCode:'INVALID_RESPONSE'};\n" +
    "    seen.add(row.code);\n" +
    "  }\n" +
    "  return {rows,eligible,excluded};\n" +
    "}\n" +
    "\n" +
    "async function _showServerStoredPriceLookup(dateInput, selectedDate) {\n" +
    "  const target = String(GSHEET_API_URL || '').trim();\n" +
    "  const generation = getGsheetConnectionGeneration();\n" +
    "  const epoch = _gsSettingsLoadEpoch;\n" +
    "  const sameConnection = () => isGsheetConnectionCurrent(target,generation)\n" +
    "    && _gsSettingsLoadEpoch === epoch;\n" +
    "  const stillCurrent = () => sameConnection() && !document.hidden\n" +
    "    && $el('quickDateInput') === dateInput\n" +
    "    && (dateInput?.value || getDateStr(0)) === selectedDate;\n" +
    "  setStatusLabel('⏳ 서버 저장 가격 확인 중 · 저장 작업 없음', 'loading');\n" +
    "  let result = null;\n" +
    "  try { result = await _readServerStoredPriceLookup(selectedDate,stillCurrent,target,generation); }\n" +
    "  catch (_) {}\n" +
    "  if (!stillCurrent()) {\n" +
    "    if (sameConnection()) setStatusLabel('⚠️ 조회 조건이 바뀌어 결과를 표시하지 않았습니다', 'warn');\n" +
    "    return false;\n" +
    "  }\n" +
    "  if (!result?.rows?.length) {\n" +
    "    const errors = {\n" +
    "      READ_BUSY: '서버 저장값 확인 대기 · 저장값이 안정적인지 확인하지 못했습니다',\n" +
    "      AUTH_REQUIRED: '서버 저장값 확인 불가 · 외부연동 접속 인증을 확인해주세요',\n" +
    "      READ_UNSUPPORTED: '서버 저장값 확인 불가 · 조회 전용 서버가 아직 적용되지 않았습니다',\n" +
    "      INVALID_DATE: '서버 저장값 확인 불가 · 조회 날짜를 확인해주세요',\n" +
    "      CLIENT_TIMEOUT: '서버 저장값 확인 시간 초과',\n" +
    "      READ_LIMIT: '서버 저장값 확인 불가 · 조회 범위 한도를 넘었습니다'\n" +
    "    };\n" +
    "    const reason = errors[result?.errorCode] || (result?.rows\n" +
    "      ? '선택일 이전 7일(선택일 포함)에 표시할 수 있는 서버 저장값 없음'\n" +
    "      : '서버 저장값 확인 불가');\n" +
    "    setStatusLabel('⚠️ '+reason+' · 기존 평가와 저장 상태는 변경하지 않았습니다', 'warn');\n" +
    "    return false;\n" +
    "  }\n" +
    "  const count = result.rows.length;\n" +
    "  const total = result.eligible;\n" +
    "  const fmt = new Intl.NumberFormat('ko-KR',{maximumFractionDigits:8});\n" +
    "  const groups = [['unit','일반 종목 · 저장 단가'],['fund','펀드 · 저장 총 평가액(NAV 아님)']];\n" +
    "  const detail = groups.map(([kind,label]) => {\n" +
    "    const subset = result.rows.filter(r=>r.kind===kind);\n" +
    "    return subset.length ? '<strong>'+label+'</strong><ul>'+subset.map(r =>\n" +
    "      '<li>'+r.code+' · '+fmt.format(r.price)+' · 기준일 '+r.day+'</li>').join('')+'</ul>' : '';\n" +
    "  }).join('');\n" +
    "  // Every dynamic HTML value is strict ASCII code, strict ISO date or a formatted finite number.\n" +
    "  const summary = '서버 저장값 '+count+'/'+total+'건';\n" +
    "  setStatusLabel(_priceStatusLayout('⚠️ '+summary,\n" +
    "    '', '실시간 가격·환산·평가 재계산 아님 · 미저장 거래와 저장 보호 유지'\n" +
    "     +(result.excluded?' · 종목 유형 미확인 '+result.excluded+'건 제외':''),\n" +
    "    '<details class=\"price-lookup-summary\" aria-label=\"서버 저장값 조회 상세\"><summary class=\"price-lookup-summary-head\">'+summary+' 보기</summary>'+detail+'</details>'), 'warn');\n" +
    "  return true;\n" +
    "}\n" +
    "\n";

export function composePcMobileStoredPriceWebReview(base = fs.readFileSync(new URL('../reference/pc-mobile-stored-price-web-1585.js.txt',import.meta.url),'utf8')) {
  assert.equal(gitBlob(base),'1560900abcded147f3571887bbeabea7ea20f2eb','reviewed web source drift');
  assert.equal(base.split(start).length,2);
  assert.equal(base.split(end).length,2);
  assert.ok(base.indexOf(end)>base.indexOf(start));
  const candidate=base.slice(0,base.indexOf(start))+replacement+base.slice(base.indexOf(end));
  new vm.Script(candidate,{filename:'pc-mobile-stored-price-web-review.js'});
  return candidate;
}
