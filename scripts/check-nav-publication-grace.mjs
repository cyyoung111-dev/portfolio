import assert from 'node:assert/strict';
import {hasFundNavPublicationGrace,shouldCarryDuringNavPublicationWait} from './nav-publication-grace.mjs';
const grace=(date,today,latestPublishedDate='2026-11-12')=>
 hasFundNavPublicationGrace({date,today,latestPublishedDate});
assert.equal(grace('2026-11-13','2026-11-17'),true);
assert.equal(grace('2026-11-13','2026-11-18'),false);
assert.equal(grace('2026-12-24','2026-12-29','2026-12-23'),true);
assert.equal(grace('2026-12-24','2026-12-30','2026-12-23'),false);
assert.equal(grace('2026-11-13','2026-11-16','2026-11-13'),false,'published is not pending');
assert.equal(grace('2026-11-13','2026-11-16','2026-11-10'),false,'provider stale three open sessions');
assert.equal(grace('2026-11-13','2026-11-16','2026-11-16'),false,'newer published row cannot hide missing older date');
assert.equal(grace('2026-11-14','2026-11-16'),false,'closed day is not a missing publication');
assert.equal(grace('2028-01-04','2028-01-05','2028-01-03'),false,'unknown calendar must fail closed');
const env={closeDate:'2026-11-16',today:'2026-11-17',latestPublishedDate:'2026-11-12'};
const prior={date:'2026-11-13',navState:'NAV_MISSING',publicationExpected:true,
 valuationRequired:true,unitsApplied:true,reconciled:true,evaluationState:'EXISTING_VALID',
 snapshotState:'EXISTING_VALID'};
assert.equal(shouldCarryDuringNavPublicationWait(prior,env),true);
assert.equal(shouldCarryDuringNavPublicationWait({...prior,date:'2026-11-16',snapshotState:'WRITE_REQUIRED'},env),true);
assert.equal(shouldCarryDuringNavPublicationWait({...prior,reconciled:false},env),false);
assert.equal(shouldCarryDuringNavPublicationWait({...prior,unitsApplied:false},env),false);
assert.equal(shouldCarryDuringNavPublicationWait({...prior,date:'2026-11-17'},env),false);
assert.equal(shouldCarryDuringNavPublicationWait({...prior,navState:'EXISTING_CONFIRMED'},env),false);
console.log('NAV_PUBLICATION_GRACE_PASS two sessions, source/class gates, weekends and holidays');
