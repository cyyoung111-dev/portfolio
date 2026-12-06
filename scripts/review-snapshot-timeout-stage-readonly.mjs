// Review only: no network, credentials, deployment, or state updates.
// Live transport is intentionally not wired. Callers supply the independently
// observed timeout metadata and a read-only mirror of an existing GAS reply.
export const REVIEWED_VERSION = '9.319';
export const REVIEWED_RELEASE_BLOB = 'bb3034c4689379bb8c035fe8287e8de76fe6a829';
const WORKER = 'runPendingTradeSnapshotRebuild';
const MAX_ENTRY_LAG_MS = 15000;
const SHORT_TIME_PRECISION_MS = 999; // Execution UI truncates to whole seconds.
const PRE_DISCOVERY = new Set(['ENTRY','LEDGER_FINGERPRINT','QUEUE_READ','DATE_DISCOVERY','DATE_SOURCE_COLLECTION']);
const SHARED_DATE = new Set(['DATE_PRECHECK','DATE_PRECHECK_COMPLETE','DATE_REBUILD','DATE_REBUILD_COMPLETE','DATE_FAILURE_RECHECK','DATE_FAILURE_RECHECK_COMPLETE','DATE_POSTCHECK','DATE_POSTCHECK_COMPLETE']);
const MINUTE = 60000;
const fail = reason => ({status:'UNRESOLVED',reason});
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x);
function utc(value) {
 if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return NaN;
 const ms = Date.parse(value);
 return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN;
}

export function classifySnapshotTimeoutStage({execution, reply, checkedAt} = {}) {
 const start = utc(execution?.startedAt), observedAt = utc(checkedAt);
 if (execution?.source !== 'APPS_SCRIPT_EXECUTIONS_UI' || execution?.functionName !== WORKER ||
     execution?.triggerType !== 'TIME_DRIVEN' || execution?.terminalStatus !== 'TIMED_OUT' ||
     !Number.isFinite(start) || !Number.isFinite(observedAt) ||
     !Number.isSafeInteger(execution?.durationMs) || execution.durationMs < 5 * MINUTE ||
     execution.durationMs > 7 * MINUTE) return fail('EXECUTION_EVIDENCE_INVALID');
 const end = start + execution.durationMs;
 if (observedAt < end + SHORT_TIME_PRECISION_MS) return fail('EXECUTION_NOT_YET_TERMINAL');
 if (!plain(reply) || reply.status !== 'ok' || !plain(reply.automation)) return fail('STATUS_REPLY_UNVERIFIED');
 if (reply.gasVersion !== REVIEWED_VERSION || reply.automation.gasVersion !== REVIEWED_VERSION)
  return fail('GAS_VERSION_MISMATCH');
 const saved = reply.automation.tradeSnapshotWorkerLastResult;
 if (!plain(saved) || saved.status !== 'RUNNING') return fail('NO_MATCHABLE_HEARTBEAT');
 // The retained RUNNING heartbeat does not mean the worker is still running.
 // The separately observed terminal event wins; tie the saved phase to it.
 const run = utc(saved.runStartedAt), mark = utc(saved.at);
 if (!Number.isFinite(run) || !Number.isFinite(mark)) return fail('HEARTBEAT_TIME_INVALID');
 if (run < start || run > start + MAX_ENTRY_LAG_MS)
  return fail(run > end ? 'HEARTBEAT_OVERWRITTEN_BY_LATER_RUN' : 'DIFFERENT_EXECUTION');
 if (mark < run || mark > end + SHORT_TIME_PRECISION_MS || mark > observedAt)
  return fail('HEARTBEAT_OUTSIDE_EXECUTION');

 const p = saved.phase;
 const zone = PRE_DISCOVERY.has(p) ? 'BEFORE_1557_FAST_PATH'
  : p === 'DATE_DISCOVERY_COMPLETE' ? 'AT_DISCOVERY_BOUNDARY'
  : p === 'DATE_DIAGNOSTIC' ? 'AFTER_DISCOVERY_DATE_WORK'
  : SHARED_DATE.has(p) ? 'DATE_WORK_ROUTE_UNRESOLVED'
  : p === 'CURSOR_COMMIT' ? 'CURSOR_COMMIT'
  : p === 'DEFERRED_RETRY' ? 'DEFERRED_RETRY'
  : null;
 return zone ? {status:'MATCHED_TIMEOUT_HEARTBEAT',lastPhase:p,runStartedAt:saved.runStartedAt,zone}
  : fail('HEARTBEAT_PHASE_UNKNOWN');
}

// An injected fixture simulates exactly one allowed read. This function is
// not an operational entry point and never retries or logs raw replies.
export async function reviewSnapshotTimeoutOnce({execution, checkedAt, readFixture} = {}) {
 if (typeof readFixture !== 'function') return fail('NO_ISOLATED_READER');
 try {
  const reply = await readFixture('getAutomationStatus');
  return classifySnapshotTimeoutStage({execution, reply, checkedAt});
 } catch {
  return fail('READ_INCOMPLETE_NO_RETRY');
 }
}
