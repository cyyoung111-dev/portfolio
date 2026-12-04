import assert from 'node:assert/strict';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';

// Offline candidate only: do not select this source in any deployment route.
const hook='        var prevSavedAt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, \'yyyy-MM-dd HH:mm:ss\');\n';
export const closeQueueCheckpoint=String.raw`        // Protect exact-date scheduled CLOSE before the first price write.
        // A GAS timeout can bypass catch/finally and leave prices without Snapshot.
        // The existing summary handshake clears this date only after success.
        if (deferQueueCompletion && !targetDate && closeVerification.required
            && closeVerification.date === requestedCloseDate
            && closeVerification.expected > 0
            && closeVerification.confirmed === closeVerification.expected
            && _krxCalendarStatus_(requestedCloseDate) === 'OPEN'
            && _normalizeDate(props.getProperty('snapshot_last_success_date') || '') !== requestedCloseDate) {
          if (!_enqueuePendingKrxCloseDate_(props, requestedCloseDate, false, true))
            throw new Error('CLOSE_RECOVERY_QUEUE_NOT_PERSISTED');
        }
`;
export function composeGasCloseQueueCheckpointPreview(){
 const published=composeGas9318EsClockFormat();
 assert.equal(published.split(hook).length,2,'production CLOSE pre-write hook changed');
 const candidate=published.replace(hook,closeQueueCheckpoint+hook);
 assert.equal(candidate.replace(closeQueueCheckpoint,''),published);
 return candidate;
}
