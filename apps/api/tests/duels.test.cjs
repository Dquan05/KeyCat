const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client');
const { DuelsService } = require('../dist/duels/duels.service');
const { DuelBanks } = require('../dist/duels/duel-banks');
const {
  ProgressService,
  lessonStreak,
} = require('../dist/progress/progress.service');
const { seedLessons } = require('../dist/seed/lesson-seed');
const {
  LeaderboardsService,
} = require('../dist/leaderboards/leaderboards.service');
const {
  activityDayKey,
  recordDailyFish,
} = require('../dist/cat-house/cat-house.service');
const {
  eloChange,
  INTERMISSION_MS,
  SUBMIT_MS,
  roundTiming,
  scoreProof,
  standings,
} = require('../dist/duels/duel-rules');

test('duel timings leave time to submit and give each of three rounds a full minute', () => {
  const match = {
    startedAt: new Date(1000),
    durationSeconds: 60,
    roundCount: 3,
  };
  const first = roundTiming(match, 0);
  assert.deepEqual(first, {
    startsAt: 1000,
    endsAt: 61000,
    submitUntil: 61000 + SUBMIT_MS,
  });
  const third = roundTiming(match, 2);
  assert.equal(third.startsAt, first.startsAt + 2 * (60000 + INTERMISSION_MS));
  assert.equal(third.endsAt - third.startsAt, 60000);
  const event = { seq: 1, kind: 'INSERT', char: 'a', activeTimeMs: 50 };
  assert.deepEqual(scoreProof('abc', [event], 60_000), {
    correct: 1,
    accuracy: 10_000,
  });
  assert.throws(() =>
    scoreProof('abc', [{ ...event, activeTimeMs: 60_001 }], 60_000),
  );
  assert.throws(() => scoreProof('abc', [event, { ...event, seq: 2 }], 60_000));
  assert.throws(() => scoreProof('abc', [{ ...event, kind: 'PAUSE' }], 60_000));
});

test('standings use round wins first and keep an unsubmitted result distinct from zero', () => {
  const result = standings(
    [
      {
        userId: 'a',
        name: 'A',
        scores: [
          { round: 1, correct: 2, accuracy: 10000 },
          { round: 2, correct: 2, accuracy: 10000 },
        ],
      },
      {
        userId: 'b',
        name: 'B',
        scores: [
          { round: 1, correct: 2, accuracy: 9000 },
          { round: 3, correct: 50, accuracy: 10000 },
        ],
      },
    ],
    3,
  );
  assert.deepEqual(
    result.totals.map(({ userId, wins }) => [userId, wins]),
    [
      ['a', 2],
      ['b', 1],
    ],
  );
  assert.equal(result.rounds[1].results[1].score, null);
});

test('quick ties ignore aggregate characters and private ties split position points', () => {
  const players = (groups) =>
    groups.map((scores, index) => ({
      userId: String(index),
      name: String(index),
      scores: scores.map((correct, round) => ({
        round: round + 1,
        correct,
        accuracy: 10_000,
      })),
    }));
  const draw = standings(
    players([
      [40, 2, 4],
      [3, 5, 4],
    ]),
    3,
  );
  assert.deepEqual(draw.winnerIds, ['0', '1']);
  assert.deepEqual(
    draw.totals.map((player) => player.rank),
    [1, 1],
  );
  assert.deepEqual(draw.rounds[2].winnerIds, []);
  const oldMatch = standings(
    players([
      [40, 2, 4],
      [3, 5, 4],
    ]),
    3,
    {
      legacy: true,
    },
  );
  assert.deepEqual(oldMatch.winnerIds, ['0']);
  const room = standings(players([[8], [4], [4], []]), 1, { room: true });
  assert.deepEqual(
    room.totals.map(({ rank, points }) => [rank, points]),
    [
      [1, 3],
      [2, 1.5],
      [2, 1.5],
      [4, 0],
    ],
  );
  assert.equal(eloChange(1000, 1000, 1), 12);
});

const url =
  process.env.TEST_DATABASE_URL && new URL(process.env.TEST_DATABASE_URL);
const isolated =
  url &&
  ['localhost', '127.0.0.1'].includes(url.hostname) &&
  /(?:_test|_ci)/.test(url.pathname);
const db = isolated
  ? new PrismaClient({
      adapter: new PrismaPg({ connectionString: url.href, max: 1 }),
    })
  : null;
test.after(async () => db?.$disconnect());

async function removeFixtures(ids) {
  await db.duelMatch.deleteMany({
    where: { players: { some: { userId: { in: ids } } } },
  });
  await db.fishEntry.deleteMany({ where: { userId: { in: ids } } });
  await db.fishWallet.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

test(
  'duels persist custom lobbies and pair two players into all three quick rounds',
  { skip: !isolated },
  async (t) => {
    const duels = new DuelsService(db);
    const ids = Array.from({ length: 3 }, randomUUID);
    const [a, b, c] = ids;
    let now = new Date(
      `${activityDayKey(new Date())}T12:00:00+07:00`,
    ).getTime();
    t.mock.method(Date, 'now', () => now);
    t.after(() => removeFixtures(ids));
    await db.user.createMany({
      data: ids.map((id) => ({
        id,
        email: id + '@duels.example',
        username: id,
        emailVerifiedAt: new Date(now),
      })),
    });
    const settings = { capacity: 3, roundCount: 2, durationSeconds: 90 };
    const lobby = (await duels.action(a, { action: 'create', ...settings }))
      .match;
    const loaded = (await new DuelsService(db).state(a, lobby.id)).match;
    assert.equal(loaded.roomCode, lobby.roomCode);
    await duels.action(b, {
      action: 'join',
      roomCode: lobby.roomCode.toLowerCase(),
    });
    await duels.action(c, { action: 'join', roomCode: lobby.roomCode });
    await assert.rejects(
      duels.action(b, { action: 'start', matchId: lobby.id }),
      { status: 409 },
    );
    for (const id of ids)
      await duels.action(id, {
        action: 'ready',
        matchId: lobby.id,
        ready: true,
      });
    const configured = (
      await duels.action(a, {
        action: 'configure',
        matchId: lobby.id,
        ...settings,
        durationSeconds: 30,
      })
    ).match;
    assert.equal(configured.durationSeconds, 30);
    assert.equal(
      configured.players.some((player) => player.ready),
      false,
    );
    await duels.action(a, { action: 'leave', matchId: lobby.id });
    assert.equal((await duels.state(b, lobby.id)).match.hostId, b);
    await duels.action(b, { action: 'leave', matchId: lobby.id });
    await duels.action(c, { action: 'leave', matchId: lobby.id });
    const searches = await Promise.all([
      duels.action(a, { action: 'search' }),
      duels.action(b, { action: 'search' }),
    ]);
    const match = searches.find(({ match }) => match)?.match;
    assert.ok(match);
    assert.equal(match.roundCount, 3);
    assert.equal(match.durationSeconds, 60);
    assert.equal(match.round.text, null);
    assert.equal((await duels.state(a)).match.id, match.id);
    await assert.rejects(duels.state(c, match.id), { status: 404 });
    assert.equal(
      await db.$transaction((tx) => recordDailyFish(tx, a, new Date(now))),
      2,
    );
    for (let number = 1; number <= 3; number++) {
      const before = (await duels.state(a, match.id)).match;
      assert.equal(before.round.number, number);
      assert.equal(before.round.text, null);
      now = before.round.startsAt;
      const playing = (await duels.state(a, match.id)).match;
      assert.equal(playing.phase, 'PLAYING');
      assert.equal(
        playing.round.text,
        (await duels.state(b, match.id)).match.round.text,
      );
      const proof = {
        round: number,
        events: [
          {
            seq: 1,
            kind: 'INSERT',
            char: playing.round.text[0],
            activeTimeMs: 50,
          },
        ],
      };
      await assert.rejects(duels.finish(a, match.id, proof), { status: 409 });
      now = before.round.endsAt;
      assert.equal(
        (await duels.finish(a, match.id, proof)).match.round.submitted,
        true,
      );
      await duels.finish(a, match.id, { round: number, events: [] });
      now = before.round.submitUntil;
      await assert.rejects(duels.finish(b, match.id, proof), { status: 409 });
    }
    const result = (await duels.state(a, match.id)).match;
    assert.equal(result.phase, 'FINISHED');
    assert.deepEqual(result.winnerIds, [a]);
    assert.equal(result.totals[0].wins, 3);
    assert.equal(result.totals[0].correct, 3);
    assert.equal(result.totals[1].played, 0);
    assert.equal(result.rewards.dailyFish, 0);
    assert.equal(result.rewards.ratingDelta, null);
    assert.equal(
      await db.fishEntry.count({
        where: { userId: a, entryType: 'DAILY_STREAK' },
      }),
      1,
    );
    assert.equal((await duels.state(a)).match, null);

    const eligible = (await duels.action(c, { action: 'search' }))
      .queueExpiresAt;
    assert.ok(eligible);
    const second = (await duels.action(b, { action: 'search' })).match;
    const schedule = {
      startedAt: new Date(second.round.startsAt),
      durationSeconds: 60,
      roundCount: 3,
    };
    await db.duelScore.createMany({
      data: [1, 2].map((round) => ({
        matchId: second.id,
        userId: c,
        round,
        correct: 1,
        accuracy: 10_000,
      })),
    });
    const final = roundTiming(schedule, 2);
    now = final.startsAt;
    const text = (await duels.state(c, second.id)).match.round.text;
    now = final.endsAt;
    await duels.finish(c, second.id, {
      round: 3,
      events: [{ seq: 1, kind: 'INSERT', char: text[0], activeTimeMs: 50 }],
    });
    now = final.submitUntil;
    assert.equal((await duels.state(c, second.id)).match.rewards.dailyFish, 0);
    assert.equal(
      await db.fishWallet.findUnique({ where: { userId: c } }),
      null,
    );
  },
);

test(
  'legacy ratings are atomic, limit the same pair, and wallet entries do not give lesson stars',
  { skip: !isolated },
  async (t) => {
    const ids = [randomUUID(), randomUUID()];
    const [a, b] = ids;
    const duels = new DuelsService(db);
    const boards = new LeaderboardsService(db);
    t.after(() => removeFixtures(ids));
    await db.user.createMany({
      data: ids.map((id) => ({
        id,
        email: id + '@duels.example',
        username: id,
        emailVerifiedAt: new Date(),
      })),
    });
    await db.fishEntry.createMany({
      data: [
        {
          userId: a,
          entryType: 'DAILY_STREAK',
          referenceId: activityDayKey(new Date()),
          delta: 2,
        },
        {
          userId: a,
          entryType: 'DAILY_STREAK',
          referenceId: '2001-01-01',
          delta: 7,
        },
        {
          userId: b,
          entryType: 'PAYMENT_TOPUP',
          referenceId: 'test-payment',
          delta: 100,
        },
      ],
    });
    const matches = [];
    for (const [index, date] of [
      '2001-01-01',
      '2001-01-01',
      '2001-01-01',
      '2001-01-02',
      '2001-01-02',
      '2001-01-03',
    ].entries()) {
      const startedAt = new Date(`${date}T00:${10 + index}:00+07:00`);
      const schedule = { startedAt, durationSeconds: 60, roundCount: 3 };
      matches.push(
        await db.duelMatch.create({
          data: {
            ...schedule,
            capacity: 2,
            texts: ['abcd', 'abcd', 'abcd'],
            activeUntil: new Date(roundTiming(schedule, 2).submitUntil),
            players: {
              create: ids.map((userId, player) => ({
                userId,
                seat: player + 1,
                scores: {
                  create: [1, 2, 3].map((round) => ({
                    round,
                    correct: player === 0 ? 2 : 1,
                    accuracy: 10_000,
                  })),
                },
              })),
            },
          },
        }),
      );
      if (index === 1) {
        await duels.state(a, matches.at(-1).id);
        assert.equal(
          (await boards.list({ boardKey: 'DUELS_RATING' }, 'r', a)).data.myRank,
          null,
        );
      }
    }
    const results = await Promise.all(
      ids.map((id) => duels.state(id, matches.at(-1).id)),
    );
    assert.ok(results[0].match.rewards.rating > 1000);
    assert.ok(results[1].match.rewards.rating < 1000);
    assert.equal(
      (await duels.state(a, matches[2].id)).match.rewards.ratingDelta,
      null,
    );
    assert.equal(
      (await db.duelRating.findUnique({ where: { userId: a } })).matches,
      5,
    );
    assert.equal(
      (await boards.list({ boardKey: 'DUELS_RATING' }, 'r', a)).data.myMetric,
      results[0].match.rewards.rating,
    );
    assert.equal(
      (await boards.list({ boardKey: 'DILIGENCE' }, 'r', a)).data.myMetric,
      null,
    );
    assert.equal(
      (await boards.list({ boardKey: 'DILIGENCE', period: 'weekly' }, 'r', a))
        .data.myMetric,
      null,
    );
    assert.equal(
      (await boards.list({ boardKey: 'DILIGENCE' }, 'r', b)).data.myMetric,
      null,
    );
  },
);

test('lesson streak preserves yesterday and stops at the first missed day', () => {
  const morning = new Date('2026-12-15T00:05:00+07:00');
  assert.equal(
    lessonStreak(
      ['2026-12-14', '2026-12-13', '2026-12-13', '2026-12-11'],
      morning,
    ),
    2,
  );
  assert.equal(lessonStreak(['2026-12-15', '2026-12-14'], morning), 2);
  assert.equal(lessonStreak(['2026-12-13'], morning), 0);
});

test(
  'race pools pin shared stages, require exact replay, separate language Elo and credit Fish once',
  { skip: !isolated },
  async (t) => {
    const [a, b] = [randomUUID(), randomUUID()];
    const ids = [a, b];
    const duels = new DuelsService(db);
    const banks = new DuelBanks(db);
    const boards = new LeaderboardsService(db);
    let now = new Date(
      `${activityDayKey(new Date())}T12:00:00+07:00`,
    ).getTime();
    t.mock.method(Date, 'now', () => now);
    t.after(() => removeFixtures(ids));
    await db.user.createMany({
      data: ids.map((id) => ({
        id,
        username: id,
        email: id + '@race.example',
        emailVerifiedAt: new Date(now),
      })),
    });
    const initial = (await banks.list()).banks.find(
      (row) => row.language === 'vi' && row.difficulty === 'easy',
    );
    assert.ok(initial.entries.includes('mèo'));
    const data = {
      banks: [{ language: 'vi', difficulty: 'easy', entries: ['mèo', 'mướp'] }],
    };
    assert.equal((await banks.preview(data)).banks[0].added, 1);
    const published = (await banks.import(data)).banks.find(
      (row) => row.language === 'vi' && row.difficulty === 'easy',
    );
    assert.ok(published.entries.includes('mướp'));
    await assert.rejects(banks.save(initial), { status: 409 });
    await assert.rejects(
      banks.import({
        banks: [{ language: 'en', difficulty: 'easy', entries: ['mèo'] }],
      }),
      { status: 400 },
    );
    await banks.save({ ...published, entries: ['mèo', 'trăng'] });
    t.after(async () => {
      const latest = (await banks.list()).banks.find(
        (row) => row.language === 'vi' && row.difficulty === 'easy',
      );
      await banks.save({ ...latest, entries: initial.entries });
    });
    assert.equal(
      (await duels.action(a, { action: 'search', language: 'vi' })).match,
      null,
    );
    assert.equal(
      (await duels.action(b, { action: 'search', language: 'en' })).match,
      null,
    );
    let race = (await duels.action(b, { action: 'search', language: 'vi' }))
      .match;
    const first = race.id;
    assert.equal(race.race.language, 'vi');
    assert.equal(race.race.stage, null);
    assert.deepEqual(
      (await db.duelMatch.findUnique({ where: { id: first } })).difficulties,
      ['easy', 'medium', 'hard'],
    );
    const proof = (text) =>
      Array.from(text, (char, index) => ({
        seq: index + 1,
        activeTimeMs: index + 1,
        kind: 'INSERT',
        char,
      }));
    now = race.race.startsAt + 5000;
    let aView = (await duels.state(a, first)).match.race.stage;
    const bView = (await duels.state(b, first)).match.race.stage;
    assert.equal(aView.text, bView.text);
    assert.match(aView.text, /^(mèo|trăng)( (mèo|trăng))+$/);
    assert.equal(aView.number, 1);
    await assert.rejects(
      duels.finish(a, first, { round: 2, events: proof(aView.text) }),
      { status: 409 },
    );
    await assert.rejects(
      duels.finish(a, first, {
        round: 1,
        events: proof(aView.text.slice(0, -1)),
      }),
      { status: 400 },
    );
    const typed = `x${aView.text}`;
    const corrected = [
      { seq: 1, kind: 'INSERT', char: typed[0], activeTimeMs: 1 },
      { seq: 2, kind: 'BACKSPACE', activeTimeMs: 2 },
      ...proof(aView.text).map((event) => ({
        ...event,
        seq: event.seq + 2,
        activeTimeMs: event.activeTimeMs + 2,
      })),
    ];
    aView = (await duels.finish(a, first, { round: 1, events: corrected }))
      .match.race.stage;
    assert.equal(aView.number, 2);
    assert.equal((await duels.state(b, first)).match.race.stage.number, 1);
    async function finish(player, id) {
      let view = (await duels.state(player, id)).match;
      while (view.race.stage) {
        now += 10_000;
        const stage = view.race.stage;
        view = (
          await duels.finish(player, id, {
            round: stage.number,
            events: proof(stage.text),
          })
        ).match;
      }
      return view;
    }
    const winner = await finish(a, first);
    assert.equal(winner.phase, 'FINISHED');
    assert.deepEqual(winner.winnerIds, [a]);
    assert.equal(winner.rewards.dailyFish, 2);
    assert.equal(winner.rewards.rating, 1012);
    const loser = (await duels.state(b, first)).match;
    assert.equal(loser.race.stage, null);
    assert.deepEqual(
      loser.race.players.find((player) => player.userId === b),
      {
        userId: b,
        completedStages: 0,
        finishMs: null,
        rank: 2,
        forfeited: false,
      },
    );
    assert.equal(loser.rewards.dailyFish, 0);
    assert.equal(loser.rewards.rating, 988);
    await assert.rejects(
      duels.finish(b, first, { round: 1, events: proof(bView.text) }),
      { status: 409 },
    );

    for (const expectedDelta of [11, null]) {
      await duels.action(a, { action: 'search', language: 'vi' });
      race = (await duels.action(b, { action: 'search', language: 'vi' }))
        .match;
      const resigned = (
        await duels.action(b, { action: 'leave', matchId: race.id })
      ).match;
      assert.equal(resigned.phase, 'FINISHED');
      assert.deepEqual(resigned.winnerIds, [a]);
      assert.deepEqual(
        resigned.race.players.map(({ rank, forfeited }) => [rank, forfeited]),
        [
          [1, false],
          [2, true],
        ],
      );
      const survivor = (await duels.state(a, race.id)).match;
      assert.equal(survivor.rewards.dailyFish, 0);
      assert.equal(survivor.rewards.ratingDelta, expectedDelta);
      assert.equal(survivor.rewards.ratingSettled, true);
      assert.deepEqual(
        (await duels.action(b, { action: 'leave', matchId: race.id })).match
          .race.players,
        resigned.race.players,
      );
    }

    await duels.action(a, { action: 'search', language: 'en' });
    race = (await duels.action(b, { action: 'search', language: 'en' })).match;
    now = race.race.startsAt + 10_000;
    assert.equal((await finish(b, race.id)).rewards.dailyFish, 2);
    assert.equal((await finish(a, race.id)).rewards.rating, 988);
    assert.equal(await db.duelRaceRating.count({ where: { userId: a } }), 2);

    await duels.action(a, { action: 'search', language: 'vi' });
    race = (await duels.action(b, { action: 'search', language: 'vi' })).match;
    now = race.race.startsAt + 10_000;
    assert.equal((await finish(b, race.id)).rewards.dailyFish, 0);
    assert.equal(
      await db.fishEntry.count({
        where: { userId: { in: [a, b] }, entryType: 'DUEL_COMPLETION' },
      }),
      2,
    );
    assert.equal(
      (await boards.list({ boardKey: 'DILIGENCE' }, 'r', a)).data.myMetric,
      null,
    );
  },
);

test(
  'completion rooms reserve the lowest ranks for forfeits and stop after the penultimate finisher',
  { skip: !isolated },
  async (t) => {
    const duels = new DuelsService(db);
    const ids = Array.from({ length: 5 }, randomUUID);
    const [a, b, c, d, e] = ids;
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    t.after(() => removeFixtures(ids));
    await db.user.createMany({
      data: ids.map((id) => ({
        id,
        username: id,
        email: id + '@room.example',
        emailVerifiedAt: new Date(),
      })),
    });
    const lobby = (
      await duels.action(a, {
        action: 'create',
        language: 'en',
        capacity: 5,
        roundCount: 1,
      })
    ).match;
    const { id: matchId, roomCode } = lobby;
    for (const userId of ids.slice(1))
      await duels.action(userId, { action: 'join', roomCode });
    for (const userId of ids)
      await duels.action(userId, { action: 'ready', matchId, ready: true });
    const race = (await duels.action(a, { action: 'start', matchId })).match
      .race;
    now = race.startsAt + 5_000;

    async function finish(player) {
      const { stage } = (await duels.state(player, matchId)).match.race;
      now += 5_000;
      return (
        await duels.finish(player, matchId, {
          round: stage.number,
          events: Array.from(stage.text, (char, index) => ({
            seq: index + 1,
            activeTimeMs: index + 1,
            kind: 'INSERT',
            char,
          })),
        })
      ).match;
    }

    assert.equal((await finish(a)).phase, 'PLAYING');
    const firstQuit = (await duels.action(b, { action: 'leave', matchId }))
      .match;
    assert.equal(firstQuit.phase, 'PLAYING');
    assert.equal(firstQuit.race.stage, null);
    assert.equal(
      firstQuit.race.players.find((player) => player.userId === b).rank,
      5,
    );
    assert.equal((await duels.state(b)).match, null);
    await assert.rejects(duels.finish(b, matchId, { round: 1, events: [] }), {
      status: 409,
    });
    const secondQuit = (await duels.action(c, { action: 'leave', matchId }))
      .match;
    assert.equal(secondQuit.phase, 'PLAYING');
    assert.equal(
      secondQuit.race.players.find((player) => player.userId === c).rank,
      4,
    );

    const result = await finish(d);
    assert.equal(result.phase, 'FINISHED');
    assert.deepEqual(result.winnerIds, [a]);
    assert.deepEqual(
      result.race.players.map(({ rank, forfeited }) => [rank, forfeited]),
      [
        [1, false],
        [5, true],
        [4, true],
        [2, false],
        [3, false],
      ],
    );
    assert.equal(result.rewards, null);
    assert.equal((await duels.state(e, matchId)).match.race.stage, null);
    assert.deepEqual(
      (await duels.state(b, matchId)).match.race.players,
      result.race.players,
    );
  },
);

test(
  'Diligence keeps the highest verified stars per lesson and streak ignores wallet entries',
  { skip: !isolated },
  async (t) => {
    const id = randomUUID();
    const attemptIds = [];
    t.after(async () => {
      await db.practiceResult.deleteMany({
        where: { attemptId: { in: attemptIds } },
      });
      await db.practiceAttempt.deleteMany({
        where: { id: { in: attemptIds } },
      });
      await removeFixtures([id]);
    });
    await seedLessons(db);
    const targets = await db.practiceTarget.findMany({
      where: {
        lessonId: { not: null },
        currentContentVersionId: { not: null },
        lesson: { lessonType: { not: 'INTRO' } },
      },
      take: 2,
    });
    assert.equal(targets.length, 2);
    await db.user.create({
      data: {
        id,
        username: id,
        email: id + '@lesson.example',
        emailVerifiedAt: new Date(),
      },
    });
    const now = Date.now();
    const today = new Date(
      `${activityDayKey(new Date(now))}T00:00:00+07:00`,
    ).getTime();
    for (const [index, stars, day, verified] of [
      [0, 1, -1, true],
      [0, 3, 0, true],
      [1, 2, 0, true],
      [1, 3, 0, false],
    ]) {
      const endedAt = new Date(today + day * 86_400_000);
      const target = targets[index];
      const row = await db.practiceAttempt.create({
        data: {
          userId: id,
          targetId: target.id,
          contentVersionId: target.currentContentVersionId,
          mode: 'LESSON',
          status: 'COMPLETED',
          configSnapshot: {},
          scoringVersion: 'test',
          typingCoreVersion: 'test',
          endedAt,
          expiresAt: new Date(now + 60_000),
          result: {
            create: {
              stars,
              verified,
              eligibleForRanking: false,
              scoringVersion: 'test',
              finalizedAt: endedAt,
            },
          },
        },
      });
      attemptIds.push(row.id);
    }
    assert.equal(
      (
        await new LeaderboardsService(db).list(
          { boardKey: 'DILIGENCE' },
          'r',
          id,
        )
      ).data.myMetric,
      5,
    );
    assert.equal((await new ProgressService(db).stats({}, id)).lessonStreak, 2);
  },
);
