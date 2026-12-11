const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client.js');
const {
  CatHouseService,
  recordLessonFish,
} = require('../dist/cat-house/cat-house.service.js');
const { validateShopConfig } = require('../dist/cat-house/shop-catalog.js');

test('validateShopConfig accepts optional backgroundImageUrl for THEME', () => {
  const withoutBg = validateShopConfig('THEME', {
    mode: 'dark',
    background: '#0b1220',
    backgroundImageUrl: '   ',
  });
  assert.equal('backgroundImageUrl' in withoutBg, false);

  const withBg = validateShopConfig('THEME', {
    mode: 'light',
    backgroundImageUrl: ' /api/v1/uploads/shop/bg-forest.webp ',
  });
  assert.equal(withBg.backgroundImageUrl, '/api/v1/uploads/shop/bg-forest.webp');

  assert.throws(
    () =>
      validateShopConfig('THEME', {
        mode: 'light',
        backgroundImageUrl: 'javascript:alert(1)',
      }),
    (err) => err?.getResponse?.().code === 'VALIDATION_ERROR',
  );
});

test('duplicate completion leaves the existing wallet untouched', async () => {
  const awarded = await recordLessonFish(
    { fishEntry: { createMany: async () => ({ count: 0 }) } },
    randomUUID(),
    randomUUID(),
    randomUUID(),
  );
  assert.equal(awarded, 0);
});

const testUrl = process.env.TEST_DATABASE_URL;
const isolated =
  testUrl &&
  ['localhost', '127.0.0.1'].includes(new URL(testUrl).hostname) &&
  /(?:_test|_ci)/.test(new URL(testUrl).pathname);

test(
  'PostgreSQL awards once per lesson and serializes redemption against the same wallet',
  { skip: !isolated && 'Use isolated local TEST_DATABASE_URL' },
  async () => {
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testUrl }),
    });
    const house = new CatHouseService(db);
    const userId = randomUUID();
    try {
      await db.user.create({
        data: {
          id: userId,
          username: 'fish-' + userId,
          email: userId + '@example.test',
          passwordHash: 'unusable-test-password',
        },
      });
      const award = (lessonId) =>
        db.$transaction((tx) =>
          recordLessonFish(tx, userId, lessonId, randomUUID()),
        );
      const lessonId = randomUUID();
      const duplicate = await Promise.all([award(lessonId), award(lessonId)]);
      assert.deepEqual(
        duplicate.sort((a, b) => a - b),
        [0, 10],
      );
      for (let i = 0; i < 5; i++) await award(randomUUID());
      assert.equal((await house.getCollection(userId)).balance, 60);

      const contention = await Promise.allSettled([
        house.redeem(userId, 'cloud'),
        house.redeem(userId, 'star'),
      ]);
      assert.equal(
        contention.filter(({ status }) => status === 'fulfilled').length,
        1,
      );
      assert.equal(
        contention
          .find(({ status }) => status === 'rejected')
          .reason.getResponse().code,
        'FISH_INSUFFICIENT',
      );
      const beforeRetry = await house.getCollection(userId);
      const owned = beforeRetry.avatars.filter(
        ({ price, owned }) => price > 0 && owned,
      );
      assert.equal(owned.length, 1);
      assert.equal(beforeRetry.balance, 60 - owned[0].price);
      await Promise.all([
        house.redeem(userId, owned[0].key),
        house.redeem(userId, owned[0].key),
      ]);
      assert.equal(
        (await house.getCollection(userId)).balance,
        beforeRetry.balance,
      );
      assert.equal(
        await db.fishEntry.count({
          where: { userId, avatarKey: { not: null } },
        }),
        1,
      );
    } finally {
      await db.user.deleteMany({ where: { id: userId } });
      await db.$disconnect();
    }
  },
);
