const assert = require('node:assert/strict');
const test = require('node:test');
const {
  coachMetrics,
  guideTopic,
  guidanceFor,
  makeCoaching,
  validCoaching,
} = require('../dist/practice/assessment-coach.js');

test('analysis sanitizes aggregate input and omits a comparison without a best result', () => {
  const latest = coachMetrics({
    effectiveWpm: 25,
    firstTryAccuracy: 90,
    durationMs: 12000,
    correctCharacters: 30,
    email: 'internal@example.test',
    completedAt: 'exact timestamp',
    rawText: 'private input',
    keyErrors: [
      { key: 'q', attempts: 4, mistakes: 4 },
      { key: 'a', attempts: 8, mistakes: 3 },
      { key: 'q', attempts: 8, mistakes: 9 },
      { key: '<tag>', attempts: 8, mistakes: 4 },
    ],
  });
  assert.deepEqual(latest.keyErrors, [{ key: 'a', attempts: 8, mistakes: 3 }]);
  assert.equal(
    'email' in latest || 'completedAt' in latest || 'rawText' in latest,
    false,
  );
  const guidance = guidanceFor('en', guideTopic(latest), 'lesson:home-row-1');
  const response = makeCoaching({ locale: 'en', latest, best: null, guidance });
  assert.ok(response.observations.every(({ kind }) => kind !== 'comparison'));
  assert.equal(validCoaching(response, guidance), true);
  assert.equal(
    validCoaching(
      {
        ...response,
        drills: [{ ...response.drills[0], sourceRefs: ['guide:untrusted'] }],
      },
      guidance,
    ),
    false,
  );
  assert.equal(
    validCoaching(
      { ...response, drills: [{ ...response.drills[0], minutes: 11 }] },
      guidance,
    ),
    false,
  );
  assert.equal(
    validCoaching({ ...response, extra: 'extra field' }, guidance),
    false,
  );
});
