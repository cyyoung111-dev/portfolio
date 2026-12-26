// ════════════════════════════════════════════════════════════════
//  views_history_utils.js — 히스토리 뷰 포맷/필터 공용 유틸
//  의존: 없음 (순수 함수)
// ════════════════════════════════════════════════════════════════

function _histDateKey(v) {
  // Legacy transactions can predate the bulk-import ISO migration.
  // Match trade-editor date semantics so their cash flows are not mistaken
  // for investment performance when the graph uses ISO Snapshot dates.
  const m = String(v || '').trim().match(/^(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})(?=$|[T\s])/);
  if (!m) return '';
  const [year, month, day] = m.slice(1).map(Number);
  const stamp = Date.UTC(year, month - 1, day);
  const check = new Date(stamp);
  if (!Number.isFinite(stamp) || check.getUTCFullYear() !== year
      || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) return '';
  return String(year).padStart(4, '0') + '-'
    + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function _fmtAxisKrw(v) {
  const abs = Math.abs(v);
  if (abs >= 1e8) return (v / 1e8).toFixed(1) + '억';
  if (abs >= 1e4) return (v / 1e4).toFixed(0) + '만';
  return Math.round(v).toLocaleString();
}

function _fmtKrw(v) {
  const abs = Math.abs(v), sign = v < 0 ? '-' : '';
  if (abs >= 1e8) {
    const uk = Math.floor(abs / 1e8);
    const man = Math.round((abs % 1e8) / 1e4);
    return man > 0 ? `${sign}${uk}억 ${man.toLocaleString()}만` : `${sign}${uk}억`;
  }
  if (abs >= 1e4) return sign + Math.round(abs / 1e4).toLocaleString() + '만';
  return sign + Math.round(abs).toLocaleString();
}

function _fmtHistDateShort(v) {
  const m = String(v || '').trim().match(/^(\d{4})[.-](\d{2})[.-](\d{2})/);
  if (!m) return '';
  return `${m[2]}.${m[3]}`;
}

function _fmtHistDateShortWeek(v) {
  const m = String(v || '').trim().match(/^(\d{4})[.-](\d{2})[.-](\d{2})/);
  if (!m) return '';
  return `${m[2]}.${m[3]}`;
}

function _fmtHistDateShortMonth(v) {
  const m = String(v || '').trim().match(/^(\d{4})[.-](\d{2})/);
  if (!m) return '';
  return `${m[1].slice(2)}.${m[2]}`;
}

function _normalizeHistDate(v) {
  // Snapshot and trade dates are calendar dates, not timezone-sensitive
  // instants. Reuse the strict, validated ISO/legacy date parser.
  const parsed = _histDateKey(v);
  if (parsed) return parsed;

  // Invalid date-like strings must not silently roll over (Feb 30 → Mar 2).
  // The Date fallback is reserved for actual Date objects from Sheets/UI,
  // and must use KST on both desktop and mobile regardless of device locale.
  if (Object.prototype.toString.call(v) !== '[object Date]'
      || !Number.isFinite(v.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(v).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

// 매수는 외부 자금 유입(+), 매도는 외부 자금 회수(-)로 분리해 기간별 수익률을 연결합니다.
// 단순 평가금액/원가 비율과 달리 추가 매수·매도로 포트폴리오 규모가 바뀌어도 수익으로 보지 않습니다.
function _buildCashflowAdjustedReturnIndex(snapshots, trades) {
  const byDate=new Map();
  for(const snapshot of Array.isArray(snapshots)?snapshots:[]){
    const date=_histDateKey(snapshot?.date||'');
    const evalAmt=[snapshot?.evalAmt,snapshot?.total,snapshot?.eval].filter(v=>typeof v==='number'||typeof v==='string'&&v.trim()!=='').map(Number).find(Number.isFinite);
    if(!date||!Number.isFinite(evalAmt)||evalAmt<0)continue;
    if(!byDate.has(date))byDate.set(date,{date,evalAmt});
    else if(byDate.get(date).evalAmt!==evalAmt)byDate.set(date,{date,evalAmt:null,conflict:true});
  }
  const values=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
  if (!values.length) return [];

  const cashflowByDate = {};
  (Array.isArray(trades) ? trades : []).forEach(trade => {
    const date = _histDateKey(trade?.date || '');
    const amount = Number(trade?.qty || 0) * Number(trade?.price || 0);
    const type = String(trade?.tradeType || '').toLowerCase();
    if (!date || !Number.isFinite(amount) || amount <= 0 || (type !== 'buy' && type !== 'sell')) return;
    cashflowByDate[date] = (cashflowByDate[date] || 0) + (type === 'buy' ? amount : -amount);
  });

  let returnIndex=values[0].conflict?null:100;
  const points=[{date:values[0].date,returnIndex,...(values[0].conflict?{reason:'DUPLICATE_SNAPSHOT_CONFLICT'}:{})}];
  const cashflows = Object.keys(cashflowByDate).sort().map(date => ({ date, amount: cashflowByDate[date] }));
  let cashflowIndex = 0;
  while (cashflowIndex < cashflows.length && cashflows[cashflowIndex].date <= values[0].date) cashflowIndex++;
  for (let i = 1; i < values.length; i++) {
    const previous = values[i - 1];
    const current = values[i];
    let netCashflow = 0;
    while (cashflowIndex < cashflows.length && cashflows[cashflowIndex].date <= current.date) {
      if (cashflows[cashflowIndex].date > previous.date) netCashflow += cashflows[cashflowIndex].amount;
      cashflowIndex++;
    }
    const growth=!previous.conflict&&!current.conflict&&previous.evalAmt>0?(current.evalAmt-netCashflow)/previous.evalAmt:NaN;
    if(!Number.isFinite(growth)||growth<0){
      returnIndex=null;points.push({date:current.date,returnIndex,reason:current.conflict?'DUPLICATE_SNAPSHOT_CONFLICT':previous.evalAmt===0?'ZERO_BASE':'UNVERIFIED_CASHFLOW_INTERVAL'});continue;
    }
    if(returnIndex===null){returnIndex=100*growth;points.push({date:current.date,returnIndex,restarted:true});}
    else{returnIndex*=growth;points.push({date:current.date,returnIndex});}
  }
  return points;
}

function _historyUtcDate(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
}

function _historyDateStr(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function _historyWeekStart(dateStr) {
  const date = _historyUtcDate(dateStr);
  if (!date) return '';
  const day = date.getUTCDay();
  date.setUTCDate(date.getUTCDate() - (day === 0 ? 6 : day - 1));
  return _historyDateStr(date);
}

// 금요일 자료가 없더라도 해당 주의 마지막 스냅샷을 사용합니다.
// 휴일·트리거 실패 때문에 주간 데이터가 통째로 사라지는 문제를 방지합니다.
function _filterWeeklyFriday(snapshots) {
  const weekMap = {};
  snapshots.forEach(s => {
    const key = _historyWeekStart(s.date || '');
    if (!key) return;
    if (!weekMap[key] || (s.date || '') > (weekMap[key].date || '')) weekMap[key] = s;
  });
  return Object.keys(weekMap).sort().map(k => weekMap[k]);
}

function _filterMonthEnd(snapshots) {
  const monthMap = {};
  snapshots.forEach(s => {
    const m = String(s.date || '').match(/^(\d{4})-(\d{2})/);
    if (!m) return;
    const key = `${m[1]}-${m[2]}`;
    if (!monthMap[key] || (s.date || '') > (monthMap[key].date || '')) monthMap[key] = s;
  });
  return Object.keys(monthMap).sort().map(k => monthMap[k]);
}

function _selectHistorySnapshots(snapshots, mode) {
  const list = Array.isArray(snapshots) ? snapshots : [];
  if (mode === 'day') return list.slice();
  if (mode === 'week') return _filterWeeklyFriday(list);
  if (mode === 'month') return _filterMonthEnd(list);
  return _filterWeeklyFriday(list);
}

function _historyTargetDate(periodStart, mode, maxDate) {
  const date = _historyUtcDate(periodStart);
  if (!date) return '';
  if (mode === 'week') date.setUTCDate(date.getUTCDate() + 4);
  else if (mode === 'month') date.setUTCMonth(date.getUTCMonth() + 1, 0);
  let day = _historyDateStr(date);
  if (maxDate && day > maxDate) {
    const bounded = _historyUtcDate(maxDate);
    if (!bounded) return '';
    date.setTime(bounded.getTime());
    day = _historyDateStr(date);
  }
  const first = mode === 'week' ? _historyWeekStart(periodStart)
    : mode === 'month' ? periodStart.slice(0,7) + '-01' : periodStart;
  if (mode === 'day') return _historyKrxSessionStatus(day) === 'OPEN' ? day : '';
  // A Friday/month-end can be a holiday. Only a prior verified OPEN day
  // in the same period is eligible for a restoration date.
  for(let tries=0;tries<15 && day>=first;tries++){
    const status=_historyKrxSessionStatus(day);
    if(status==='OPEN')return day;
    if(status==='UNKNOWN')return '';
    date.setUTCDate(date.getUTCDate()-1);
    day=_historyDateStr(date);
  }
  return '';
}

function _analyzeHistoryCoverage(snapshots, mode) {
  const normalizedMode = mode === 'day' ? 'day' : mode === 'month' ? 'month' : 'week';
  const dates = (Array.isArray(snapshots) ? snapshots : [])
    .map(s => _normalizeHistDate(s?.date || '')).filter(Boolean).sort();
  if(dates.length<2)return {missing:[],first:dates[0]||'',last:dates[0]||''};
  const today=typeof _kstTodayStr==='function' ? _kstTodayStr() : _normalizeHistDate(new Date());
  const now=typeof _kstNow==='function' ? _kstNow() : new Date();
  const mins=now.getUTCHours()*60+now.getUTCMinutes();
  let lastFinished=_historyUtcDate(today);
  if(lastFinished && (_historyKrxSessionStatus(today)!=='OPEN'||mins<19*60+15))
    lastFinished.setUTCDate(lastFinished.getUTCDate()-1);
  let coverageEnd=dates[dates.length-1];
  for(let i=0;lastFinished && i<15;i++){
    const candidate=_historyDateStr(lastFinished),status=_historyKrxSessionStatus(candidate);
    if(status==='UNKNOWN')break;
    if(status==='OPEN'){coverageEnd=candidate;break;}
    lastFinished.setUTCDate(lastFinished.getUTCDate()-1);
  }
  const expectedLast=coverageEnd>dates[dates.length-1]?coverageEnd:dates[dates.length-1];
  const periodKey=date=>normalizedMode==='day'?date
    :normalizedMode==='week'?_historyWeekStart(date):date.slice(0,7)+'-01';
  const present=new Set(dates.map(periodKey));
  let cursor=_historyUtcDate(periodKey(dates[0]));
  const endKey=periodKey(expectedLast),missing=[];
  while(cursor && _historyDateStr(cursor)<=endKey){
    const key=_historyDateStr(cursor);
    const targetDate=_historyTargetDate(key,normalizedMode,coverageEnd);
    if(targetDate && !present.has(key))
      missing.push({key,targetDate,label:normalizedMode==='day'?key.slice(5).replace('-','.')
        :normalizedMode==='week'?`${key.slice(5).replace('-','.')} 주`:key.slice(0,7).replace('-','.')});
    if(normalizedMode==='day')cursor.setUTCDate(cursor.getUTCDate()+1);
    else if(normalizedMode==='week')cursor.setUTCDate(cursor.getUTCDate()+7);
    else cursor.setUTCMonth(cursor.getUTCMonth()+1);
  }
  return {missing,first:dates[0],last:dates[dates.length-1],expectedLast:coverageEnd};
}

function _fmtHistDateCompact(v) {
  const m = String(v || '').trim().match(/^(\d{4})[.-](\d{2})[.-](\d{2})/);
  if (!m) return fmtDateDot(v || '');
  return `${m[1]}.${m[2]}.${m[3]}`;
}
