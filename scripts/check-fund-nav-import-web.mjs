import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync('src/web/features/management/mgmt_editor.js', 'utf8');
assert.match(source, /function _fundNavImportOutcome\(result\)/, 'NAV 실제 저장 결과 formatter 연결');
assert.match(source, /result\?\.saveState === 'partial'/, '일부 저장 상태 표시');
assert.match(source, /error\.navImportResult = result/, 'GAS 오류 응답의 저장 결과를 catch까지 보존');
assert.match(source, /실제 저장 NAV/, 'NAV·가격이력·Snapshot 실제 저장 건수 표시');
const historySource = fs.readFileSync('src/web/views/views_history_pipeline.js', 'utf8');
const eventSource = fs.readFileSync('src/web/app/event_delegation.js', 'utf8');
const TEST_GSHEET_URL = 'https://script.google.com/macros/s/test/exec';
const context = vm.createContext({
  console,
  GSHEET_API_URL: TEST_GSHEET_URL,
  getGsheetConnectionGeneration: () => 1,
  isGsheetConnectionCurrent: (target, generation) => target === TEST_GSHEET_URL && generation === 1,
  XLSX: { SSF: { parse_date_code: value => value === 46000 ? { y:2025,m:12,d:9 } : null } }
});
vm.runInContext(source, context);
const clone = value => JSON.parse(JSON.stringify(value));
context._openEditorModal=()=>{};
context._loadFundUnitsEditor=()=>Promise.resolve();
vm.runInContext(`globalThis.seedRecoverySession=()=>{_fundUnitsStatus='old';_fundRecoveryRetryTargets=[{code:'F00001',date:'2026-09-01'}];_fundRecoveryDetailsText='old detail';_fundRecoveryDetailsOpen=true;};globalThis.readRecoverySession=()=>({status:_fundUnitsStatus,retries:_fundRecoveryRetryTargets.length,details:_fundRecoveryDetailsText,open:_fundRecoveryDetailsOpen});`,context);
context.seedRecoverySession();
context.openFundUnitsEditor();
assert.deepEqual(clone(context.readRecoverySession()),{status:'',retries:0,details:'',open:false},'좌수 편집기 재오픈은 이전 recovery session 상태 제거');

const parsed = clone(context._parseFundNavMatrix([
  ['상품코드','AQ018'],
  ['기준일자','기준가격(원)','수정기준가'],
  ['2025.01.02','1,000.25','9,999'],
  ['2025/01/03','1,250원','9,999'],
  [46000,1300,'9,999'],
], 'F00002'));
assert.deepEqual(parsed.rows.map(row => [row.date,row.nav]),[
  ['2025-01-02',1000.25],['2025-01-03',1250],['2025-12-09',1300]
]);
assert.equal(parsed.warnings.length,1,'20% 이상 NAV 변동은 경고만 표시');
assert.match(parsed.sourceText,/AQ018/);

const invalid = clone(context._parseFundNavMatrix([['Date','NAV'],['bad','0'],['2025-01-02','1,2x']], 'F00003'));
assert.equal(invalid.rows.length,2);
assert.equal(invalid.clientErrors.length,3);
assert.throws(()=>context._parseFundNavMatrix([['일자','수정기준가'],['2025-01-01',1000]],'F00002'),/컬럼을 찾지 못/);

const pasted = clone(context._parseFundNavPaste(`불필요한 안내 텍스트
기준일\t펀드규모(억원)\t수정기준가\t기준가\t과표기준가
26.09.10\t162\t3,135.81\t2,710.01\t998.51
26.09.09\t162\t3,086.51\t2,667.40\t998.57

26.09.08\t162\t3,104.44\t2,682.90\t998.62`, 'F00003'));
assert.deepEqual(pasted.rows.map(row=>[row.date,row.nav]),[
  ['2026-09-10',2710.01],['2026-09-09',2667.4],['2026-09-08',2682.9]
],'수정기준가·과표기준가가 아닌 정확한 기준가 열 사용');
const kofia = clone(context._parseFundNavPaste(`기준일자\t기준가격\t전일대비 등락\t과표기준가격\t설정원본\t기타 지표
2026-09-21\t2657.70\t70.18\t998.51\t100억원\t-
2026-09-18\t2587.52\t0.59\t998.57\t100억원\t-`, 'F00002'));
assert.deepEqual(kofia.rows.map(row=>[row.date,row.nav]),[['2026-09-21',2657.7],['2026-09-18',2587.52]],'금투협 표는 기준일자와 기준가격만 사용');
assert.equal(context._fundNavDate('26-01-01'),'2026-01-01');
assert.deepEqual(['2026-9-1','2026.9.1','2026/9/1','20260901','2026-09-01 12:30:00'].map(context._fundNavDate),Array(5).fill('2026-09-01'));
assert.deepEqual(['26.01.02','2026.01.03','26-01-04','2026-01-05'].map(context._fundNavDate),['2026-01-02','2026-01-03','2026-01-04','2026-01-05']);
assert.match(source,/button\.textContent = '복사됨'/,'복사 버튼 즉시 피드백');
assert.match(source,/_fundUnitsStatus = '저장 중\.\.\.'/,'좌수 저장 진행 피드백');
assert.match(source,/좌수가 저장되었습니다/,'좌수 저장 성공 피드백');
assert.match(source,/error\.fundUnitResult = result/,'좌수 저장 오류의 saveState를 UI catch까지 전달');
assert.match(source,/fundUnitResult\?\.saveState === 'partial'/,'원본 좌수 저장 후 파생 재계산 실패는 partial로 구분');
assert.match(source,/일부 반영:/,'partial 좌수 저장을 단순 저장 실패로 표시하지 않음');
assert.match(source,/await _loadFundUnitsEditor\((?:connection)?\)/,'partial 후 현재 연결에 고정해 저장된 좌수 원본을 다시 조회');
assert.match(source,/data-fund-nav-manual="date"/,'과거 기준일 수동 NAV 입력 제공');
assert.match(source,/data-fund-nav-warning-ack/,'WARNING 확인 후 반영');
assert.match(source,/const fundItems = \[\]/,'F코드를 일반 평가금액 수동 편집에서 제외');
const recoveryStatus = context._fundRecoverySummary('2026-01-01','2026-01-31',14,31,{
  F00001:{storedNav:2,apiRequested:1,apiSuccess:10,valuations:12,snapshots:11,zeroUnitsExcluded:0,apiErrors:[{from:'2026-01-10',to:'2026-01-14',message:'timeout'}]},
  F00002:{storedNav:8,valuations:8,prices:3,pricesExisting:5,snapshots:8,navMissing:1,noUnits:2,apiErrors:[]},
  F00003:{storedNav:5,valuations:5,snapshots:5,zeroUnitsExcluded:3,apiErrors:[]},
},25,24,'2026-01-01 ~ 2026-01-14 완료');
assert.match(recoveryStatus,/14\/31 펀드·일 \(45%\)/);
assert.match(recoveryStatus,/처리 시도 14\/31/,'진행률을 성공률이 아닌 처리 시도로 표시');
assert.match(recoveryStatus,/F00001 저장 NAV 2 · API 조회 1구간 · API 성공 10건/);
assert.match(recoveryStatus,/F00003.*0좌 제외 3/);
assert.match(recoveryStatus,/F00002.*가격이력 신규 3\/기존 5.*NAV 없음 1.*좌수 없음 2/);
assert.match(source,/\['F00002','F00003','F00001'\]/,'저장 NAV 펀드를 한화 API 펀드보다 먼저 독립 처리');
assert.match(source,/\['F00001','F00002','F00003'\]\.map\(code => `<button[\s\S]*?data-fund-code="\$\{code\}"[\s\S]*?\$\{code\} 업데이트/,'펀드별 개별 업데이트 제공');
assert.match(source,/NAV 입력 필요/,'누락 NAV 날짜 안내');
assert.match(source,/code: fundCode/,'복구 요청을 F코드별로 분리');
assert.match(source,/const chunkDays = 7;/,'클라이언트 timeout 전에 날짜별 결과를 보존하도록 7일 chunk 사용');
assert.match(source,/\[처리 요약\][\s\S]*\[정상 공시 완료\][\s\S]*\[정상 비공시\/직전 NAV 이월\][\s\S]*\[실제 NAV 미확정\][\s\S]*\[평가\/Snapshot 미완료\][\s\S]*\[결과 확인 필요\][\s\S]*\[실패\][\s\S]*\[재처리/,'날짜별 결과를 상태별로 구분');
const preservedRetries = clone(context._mergeFundRecoveryRetryTargets([
  {code:'F00001',date:'2026-09-16'},{code:'F00002',date:'2026-09-22'}
], {F00001:{dates:[{code:'F00001',date:'2026-09-16',navState:'EXISTING_CONFIRMED',evaluationState:'SAVED_OR_UPDATED',snapshotState:'SAVED_OR_UPDATED'}]}}));
assert.deepEqual(preservedRetries,[{code:'F00002',date:'2026-09-22'}],'한 날짜 성공 재처리 후 다른 실패 날짜 유지');
const retryRegression = clone(context._mergeFundRecoveryRetryTargets([], {F00001:{dates:[
  {code:'F00001',date:'2026-09-21',navState:'NON_PUBLICATION_CARRY',evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'},
  {code:'F00001',date:'2026-09-24',navState:'NON_PUBLICATION_CARRY',evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'},
  {code:'F00001',date:'2026-09-26',navState:'NON_PUBLICATION_CARRY',evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'},
  {code:'F00001',date:'2026-09-27',navState:'NON_PUBLICATION_CARRY',evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'},
  {code:'F00001',date:'2026-09-22',navState:'NAV_MISSING',evaluationState:'WRITE_REQUIRED',snapshotState:'WRITE_REQUIRED'},
]}}));
assert.deepEqual(retryRegression,[{code:'F00001',date:'2026-09-22'}],'월·목·주말 정상 비공시일은 제외하고 실제 미완료 공시일만 재처리');
assert.equal(context._fundRecoveryNeedsRetry({navState:'NON_PUBLICATION_CARRY',valuationRequired:false,evaluationState:'NOT_CREATED',snapshotState:'NOT_CREATED'}),false,'현재 정책상 평가 생성 대상이 아닌 비공시일은 재처리하지 않음');
assert.equal(context._fundRecoveryNeedsRetry({navState:'NON_PUBLICATION_CARRY',valuationRequired:true,evaluationState:'EXISTING_VALID',snapshotState:'NOT_CREATED'}),true,'실제 생성 대상 Snapshot 누락은 비공시 carry여도 재처리 유지');
assert.equal(context._fundRecoveryNeedsRetry({navState:'NAV_MISSING',valuationRequired:true,evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'}),true,'NAV 미확정은 파생 데이터 완료와 별도 재처리 상태 유지');
assert.match(source, /_fundRecoveryDetailsOpen \? `<details open>/, '복구 상세 날짜는 사용자가 열 때만 DOM에 생성');
assert.doesNotMatch(source, /실패·미확정 날짜만 재처리/, '정상 제외 날짜와 혼동되는 기존 대량 버튼 제목 제거');
const timeoutUnknown = Array.from({length:7},(_,index)=>({code:'F00001',date:`2026-09-${String(21+index).padStart(2,'0')}`,navState:'UNKNOWN_AFTER_CLIENT_ERROR',evaluationState:'UNKNOWN_AFTER_CLIENT_ERROR',snapshotState:'UNKNOWN_AFTER_CLIENT_ERROR'}));
assert.deepEqual(clone(context._mergeFundRecoveryRetryTargets([], {F00001:{dates:timeoutUnknown}})),[],'client timeout만으로 7일 전체를 retry target으로 만들지 않음');
context.requestGsheetActionJson = async () => ({status:'ok',fundResults:{F00001:{dates:timeoutUnknown.map((day,index)=>index === 1
  ? {...day,navState:'NAV_MISSING',evaluationState:'WRITE_REQUIRED',snapshotState:'WRITE_REQUIRED'}
  : {...day,navState:index === 0 || index === 3 || index >= 5 ? 'NON_PUBLICATION_CARRY' : 'EXISTING_CONFIRMED',evaluationState:'EXISTING_VALID',snapshotState:'EXISTING_VALID'})}}});
const reconciledTimeout = clone(await context._reconcileFundRecoveryRange('F00001','2026-09-21','2026-09-27'));
assert.deepEqual(clone(context._mergeFundRecoveryRetryTargets([], {F00001:{dates:reconciledTimeout}})),[{code:'F00001',date:'2026-09-22'}],'timeout 후 재검증에서 완료일을 제거하고 실제 미완료일만 유지');
assert.doesNotMatch(source,/GAS v9\.89 재배포/,'오래된 고정 버전 안내 제거');
assert.match(source,/data-fund-action="nav-date"/,'누락 날짜에서 수기 NAV 입력으로 바로 연결');
assert.match(source,/NAV 누락 현황/,'좌수 설정을 열 때 저장 자료 기반 NAV 현황 표시');
assert.match(source,/requestId !== _fundNavPasteRequestId/,'이전 붙여넣기 응답 폐기');
assert.match(source, /const cacheKey = `\$\{targetUrl\}\|\$\{generation\}\|\$\{dateStr\}\|/,
  '가격 편집기 이력 캐시는 GSheet URL+generation별로 격리');
assert.match(source, /isGsheetConnectionCurrent\(targetUrl, generation\)[\s\S]*연결 변경으로 이전 가격이력 응답 폐기/,
  '가격 편집기 stale 연결 응답을 적용하지 않음');
assert.match(source, /function _editorGsheetConnection\(\)[\s\S]*targetUrl[\s\S]*generation/,
  '관리 편집기 장시간 작업이 연결 target/generation 스냅샷을 캡처');
assert.match(source, /refreshFundValuations[\s\S]*targetUrl: connection\.targetUrl[\s\S]*_isEditorGsheetConnectionCurrent\(connection\)/,
  '펀드 복구 chunk는 동일 GSheet에 고정하고 연결 변경 시 응답 적용 중단');
assert.match(source, /catch \(error\) \{[\s\S]*if \(!_isEditorGsheetConnectionCurrent\(connection\)\) throw error;[\s\S]*_reconcileFundRecoveryRange/,
  '연결 변경은 펀드 복구의 다음 chunk/reconcile로 계속 진행하지 않고 즉시 중단');
assert.match(source, /batchSaveManualPrices[\s\S]*targetUrl: connection\.targetUrl[\s\S]*for \(const target of gasSaveTargets\)[\s\S]*_saveManualPriceWithRetry\(target, 1, connection\)/,
  '수동가격 batch와 건별 fallback이 하나의 연결에 고정');
assert.match(source, /_saveManualPriceWithRetry\(target, maxRetry, connection[\s\S]*targetUrl: connection\.targetUrl[\s\S]*_isEditorGsheetConnectionCurrent\(connection\)/,
  '수동가격 재시도 중 연결 변경 시 다음 연결로 재시도하지 않음');
assert.match(source,/const requestId = \+\+_fundNavPasteRequestId/,'붙여넣기 요청별 순서 토큰 발급');
assert.match(source,/handleFundNavImportFile[\s\S]*?requestId !== _fundNavPasteRequestId/,'펀드 변경 중 이전 파일 미리보기 응답 폐기');
assert.match(source,/preserveError: true/,'펀드 API 오류 원인 보존 요청');
assert.match(source,/refreshFundValuations[\s\S]*?diagnostic: 'true'/,'누락 평가금액 복구에서만 선택적 진단 활성화');
assert.match(source,/console\.info\('\[FUND_NAV_DIAGNOSTIC\]'/,'응답 진단을 브라우저 콘솔에 구조화 표시');
assert.match(historySource,/NAV 미확정 \$\{unique\.length\}건/,'손익그래프 상단에 NAV 미확정 건수 표시');
assert.match(historySource,/직전 확정 NAV를 사용한 임시 평가/,'손익그래프 임시 평가 안내');
assert.match(eventSource,/action === 'open-fund-nav'/,'손익그래프 경고에서 좌수 설정 수기입력 연결');
assert.match(eventSource,/action === 'marker-date'/,'차트 마커에서 날짜 상세 연결');
assert.match(fs.readFileSync('src/web/views/views_history.js','utf8'),/data-history-action="marker-date"/,'오렌지·최신 마커에 날짜 상세 동작 제공');

for (const [code,classCode,standardCode,className] of [
  ['F00001','C-RPe','확인되지 않음','C-RPe'],
  ['F00002','AQ018','KR5223AQ0185','S-T'], ['F00003','AP399','KR5235AP3996','S'],
]) {
  const template = clone(context._buildFundNavTemplateRows(code));
  assert.deepEqual(template.input,[['일자','기준가격']],`${code} NAV입력 시트는 두 열만 제공`);
  const guideText = template.guide.flat().join(' ');
  assert.match(guideText,new RegExp(code)); assert.match(guideText,new RegExp(classCode));
  assert.match(guideText,new RegExp(standardCode)); assert.match(guideText,new RegExp(className));
  assert.deepEqual(clone(context._parseFundNavMatrix([...template.input,['2025-01-02',1000]],code).rows),[{rowNumber:2,date:'2025-01-02',nav:1000}]);
}

const written=[];
context.XLSX.utils={book_new:()=>({sheets:[]}),aoa_to_sheet:rows=>({rows}),book_append_sheet:(book,sheet,name)=>book.sheets.push({sheet,name})};
context.XLSX.writeFile=(book,name)=>written.push({book,name}); context.showToast=()=>{};
context.loadPortfolioXlsxForAction=async()=>context.XLSX;
await context.downloadFundNavTemplate('F00001'); await context.downloadFundNavTemplate('F00002'); await context.downloadFundNavTemplate('F00003');
assert.deepEqual(written.map(item=>[item.name,...item.book.sheets.map(sheet=>sheet.name)]),[
  ['F00001_NAV_입력양식.xlsx','NAV입력','사용방법'],
  ['F00002_NAV_입력양식.xlsx','NAV입력','사용방법'],['F00003_NAV_입력양식.xlsx','NAV입력','사용방법']
]);
console.log('✅ 펀드 NAV xlsx/xls/csv 행 파싱·날짜·숫자·급변 경고 검사 통과');
