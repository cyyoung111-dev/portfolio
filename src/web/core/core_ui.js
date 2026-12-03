// Excel is optional: do not load or parse this library before an Excel action.
let _portfolioXlsxLoading = null;
function loadPortfolioXlsx() {
  const isReady = () => Boolean(window.XLSX?.utils && typeof window.XLSX.read === 'function' && typeof window.XLSX.writeFile === 'function');
  if (isReady()) return Promise.resolve(window.XLSX);
  if (_portfolioXlsxLoading) return _portfolioXlsxLoading;
  _portfolioXlsxLoading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('엑셀 기능을 불러오지 못했습니다. 연결을 확인하고 다시 시도해주세요.'));
    };
    const timer = setTimeout(fail, 12000);
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    script.integrity = 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw';
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      if (!isReady()) { fail(); return; }
      clearTimeout(timer);
      resolve(window.XLSX);
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).finally(() => { _portfolioXlsxLoading = null; });
  return _portfolioXlsxLoading;
}

async function loadPortfolioXlsxForAction() {
  try { return await loadPortfolioXlsx(); }
  catch (error) { showToast(error.message, 'warn', 5000); return null; }
}

// 필터 버튼 클래스 헬퍼
function _fBtnClass(active) { return active ? 'f-btn active' : 'f-btn'; }

function _escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


function _normalizeSearchText(text) {
  return String(text ?? '')
    .normalize('NFC')
    .trim()
    .toLocaleLowerCase('ko')
    .replace(/\s+/g, '');
}

function _searchIncludes(value, query) {
  const q = _normalizeSearchText(query);
  if (!q) return true;
  return _normalizeSearchText(value).includes(q);
}

// 토스트 알림 헬퍼 (alert 대체)
// type: 'ok' | 'error' | 'warn' | 'info'
function showToast(msg, type='info', duration=3200) {
  const container = $el('toast-container');
  if (!container) { alert(msg); return; }
  const icons = {ok:'✅', error:'❌', warn:'⚠️', info:'💡'};
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;

  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.textContent = icons[type] || 'ℹ️';

  const message = document.createElement('span');
  message.className = 'toast-msg';
  message.textContent = String(msg ?? '');

  t.append(icon, message);
  container.appendChild(t);
  setTimeout(() => {
    t.classList.add('toast-out');
    t.addEventListener('animationend', () => t.remove(), {once:true});
  }, duration);
}


// 날짜 표시 포맷 통일: YYYY.MM.DD
function fmtDateDot(v) {
  const raw = String(v || '').trim();
  if (!raw) return '';
  const m = raw.match(/^(\d{4})[.-](\d{2})[.-](\d{2})(.*)$/);
  if (!m) return raw;
  return `${m[1]}.${m[2]}.${m[3]}${m[4] || ''}`;
}

function formatDisplayDate(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (!match) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() + 1 !== Number(match[2]) || date.getUTCDate() !== Number(match[3])) return '';
  return `${match[1]}.${match[2]}.${match[3]}`;
}

function formatDisplayMonth(value) {
  const match = String(value || '').trim().match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return '';
  return `${match[1]}년 ${Number(match[2])}월`;
}

const BENCHMARK_LABELS = Object.freeze({ KOSPI:'KOSPI', KOSDAQ:'KOSDAQ', SP500:'S&P500', DOW:'DOW', NASDAQ:'NASDAQ', NASDAQ100:'NASDAQ100' });
function formatBenchmarkLabel(code) { return BENCHMARK_LABELS[String(code || '')] || String(code || ''); }
