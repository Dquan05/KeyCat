const assert = require('node:assert/strict');
const { Buffer } = require('node:buffer');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const sharp = require('sharp');
const { AuthService } = require('../dist/auth/auth.service.js');
const {
  RewardCodesService,
} = require('../dist/cat-house/reward-codes.service.js');
const { CatalogService } = require('../dist/catalog/catalog.service.js');
const { ExploreService } = require('../dist/explore/explore.service.js');
const { prepareImage } = require('../dist/media/media.service.js');
const { PaymentsService } = require('../dist/payments/payments.service.js');
const { PrismaService } = require('../dist/persistence/prisma.service.js');
const { ProgressService } = require('../dist/progress/progress.service.js');
const {
  CoachKnowledgeService,
} = require('../dist/practice/coach-knowledge.service.js');
const {
  AssessmentAnalysisService,
} = require('../dist/practice/assessment-analysis.service.js');

const url = process.env.TEST_DATABASE_URL;
const isolated =
  !!url &&
  ['localhost', '127.0.0.1'].includes(new URL(url).hostname) &&
  /(?:_test|_ci)/.test(new URL(url).pathname);

test('upload converts a valid image to WebP and drops EXIF', async () => {
  const jpeg = await sharp({
    create: { width: 20, height: 10, channels: 3, background: 'red' },
  })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  const image = await sharp(await prepareImage(jpeg)).metadata();
  assert.equal(image.format, 'webp');
  assert.equal(image.height, 20);
  assert.equal(image.width, 10);
  assert.equal(image.exif, undefined);
  await assert.rejects(
    prepareImage(Buffer.from('not an image')),
    (error) => error.getStatus() === 400,
  );
});

test(
  'a Google member can set a local password and keep a current session',
  { skip: !isolated },
  async (t) => {
    process.env.DATABASE_URL = url;
    process.env.AUTH_JWT_SECRET ??=
      'test only audit upgrade session signing key';
    const db = new PrismaService();
    const auth = new AuthService(db, {});
    const marker = randomUUID();
    const result = await auth.loginWithGoogleProfile({
      sub: marker,
      email: `keycat-${marker}@gmail.com`,
      name: 'New Google member',
    });
    const id = result.user.id;
    t.after(async () => {
      await db.$executeRaw`DELETE FROM refresh_sessions WHERE user_id = ${id}::uuid`;
      await db.oAuthAccount.deleteMany({ where: { userId: id } });
      await db.user.delete({ where: { id } });
      await db.$disconnect();
    });
    const google = await auth.getMe(id);
    assert.equal(google.emailVerified, true);
    assert.equal(google.hasPassword, false);
    assert.deepEqual(google.linkedProviders, ['GOOGLE']);
    assert.equal((await db.user.findUnique({ where: { id } })).onlineStreak, 1);
    const { accessToken } = await auth.refresh(result.refreshToken);
    const current = await auth.authenticate(`Bearer ${accessToken}`);
    const password = 'New local password for this member';
    const changed = await auth.changePassword(id, current.sessionId, {
      newPassword: password,
    });
    assert.equal(
      (await auth.authenticate(`Bearer ${changed.accessToken}`)).userId,
      id,
    );
    assert.equal((await auth.unlinkGoogle(id)).hasPassword, true);
    assert.equal(
      (await auth.login({ email: google.email, password }, marker)).user.id,
      id,
    );
  },
);

test(
  'online streak counts once per Vietnam day and resets after a gap',
  { skip: !isolated },
  async (t) => {
    process.env.DATABASE_URL = url;
    process.env.AUTH_JWT_SECRET ??=
      'test only audit upgrade session signing key';
    const db = new PrismaService();
    const auth = new AuthService(db, {});
    const id = randomUUID();
    const user = await db.user.create({
      data: { id, email: `${id}@example.test`, username: id },
    });
    t.after(async () => {
      await db.user.delete({ where: { id } });
      await db.$disconnect();
    });

    const beforeMidnight = new Date('2026-12-15T16:59:59Z');
    const afterMidnight = new Date('2026-12-15T17:00:00Z');
    await auth.recordOnlineDay(user, beforeMidnight);
    await Promise.all([
      auth.recordOnlineDay(user, afterMidnight),
      auth.recordOnlineDay(user, afterMidnight),
    ]);
    let current = await db.user.findUnique({ where: { id } });
    assert.equal(current.onlineStreak, 2);
    assert.equal(current.onlineDay.toISOString(), '2026-12-16T00:00:00.000Z');
    await auth.recordOnlineDay(user, beforeMidnight);
    assert.equal((await db.user.findUnique({ where: { id } })).onlineStreak, 2);
    await auth.recordOnlineDay(current, new Date('2026-12-17T17:00:00Z'));
    current = await db.user.findUnique({ where: { id } });
    assert.equal(current.onlineStreak, 1);
    assert.equal(current.onlineDay.toISOString(), '2026-12-18T00:00:00.000Z');
  },
);

test(
  'reward codes enforce one use per account and a shared limit atomically',
  { skip: !isolated },
  async (t) => {
    process.env.DATABASE_URL = url;
    const db = new PrismaService();
    const service = new RewardCodesService(db);
    const ids = Array.from({ length: 4 }, randomUUID);
    const [admin, a, b, c] = ids;
    const code = `GIFT-${admin.slice(0, 12)}`;
    await db.user.createMany({
      data: ids.map((id) => ({
        id,
        email: `${id}@example.test`,
        username: id,
        role: id === admin ? 'ADMIN' : 'MEMBER',
      })),
    });
    t.after(async () => {
      await db.adminAuditLog.deleteMany({ where: { actorId: admin } });
      await db.rewardCode.deleteMany({
        where: { code: { startsWith: code.toUpperCase() } },
      });
      await db.user.deleteMany({ where: { id: { in: ids } } });
      await db.$disconnect();
    });
    const input = {
      code,
      maxUses: 2,
      fish: 40,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    const reward = await service.create(admin, input, admin);
    const hasCode = (expected) => (error) =>
      error.getResponse().code === expected;
    await assert.rejects(
      service.create(admin, input, admin),
      hasCode('REWARD_CODE_EXISTS'),
    );
    const first = await Promise.allSettled([
      service.redeem(a, { code }),
      service.redeem(a, { code: code.toUpperCase() }),
    ]);
    assert.deepEqual(
      first.find((entry) => entry.status === 'fulfilled').value,
      { fish: 40, balance: 40 },
    );
    assert.ok(
      hasCode('REWARD_CODE_USED')(
        first.find((entry) => entry.status === 'rejected').reason,
      ),
    );

    const last = await Promise.allSettled([
      service.redeem(b, { code }),
      service.redeem(c, { code }),
    ]);
    assert.equal(
      last.filter((entry) => entry.status === 'fulfilled').length,
      1,
    );
    assert.ok(
      hasCode('REWARD_CODE_EXHAUSTED')(
        last.find((entry) => entry.status === 'rejected').reason,
      ),
    );
    assert.equal(
      (await db.rewardCode.findUnique({ where: { id: reward.id } })).usedCount,
      2,
    );
    const credits = await db.fishEntry.findMany({
      where: { entryType: 'REWARD_CODE', referenceId: reward.id },
    });
    assert.equal(credits.length, 2);
    assert.ok(credits.every(({ delta }) => delta === 40));
    const draft = await service.create(
      admin,
      { ...input, code: `${code}-EXP` },
      admin,
    );
    await db.rewardCode.update({
      where: { id: draft.id },
      data: { expiresAt: new Date(0) },
    });
    await assert.rejects(
      service.redeem(a, { code: draft.code }),
      hasCode('REWARD_CODE_EXPIRED'),
    );
  },
);

test(
  'Sandbox serializes duplicate settlement and keeps credits in the ledger',
  { skip: !isolated },
  async (t) => {
    process.env.DATABASE_URL = url;
    const restore = process.env.PAYMENT_MODE;
    process.env.PAYMENT_MODE = 'sandbox';
    const db = new PrismaService();
    const marker = randomUUID();
    const user = await db.user.create({
      data: { email: `${marker}@example.test`, username: marker },
    });
    t.after(async () => {
      await db.$executeRaw`DELETE FROM payment_webhook_events WHERE order_id IN (SELECT id FROM payment_orders WHERE user_id = ${user.id}::uuid)`;
      await db.paymentOrder.deleteMany({ where: { userId: user.id } });
      await db.user.delete({ where: { id: user.id } });
      await db.$disconnect();
      if (restore === undefined) delete process.env.PAYMENT_MODE;
      else process.env.PAYMENT_MODE = restore;
    });
    const service = new PaymentsService(db);
    const key = randomUUID();
    const order = await service.start(user.id, 'demo-fish', key);
    assert.equal((await service.start(user.id, 'demo-fish', key)).id, order.id);
    await Promise.all([
      service.completeSandbox(user.id, order.id),
      service.completeSandbox(user.id, order.id),
    ]);
    const { data } = await service.ledger(user.id, {}, marker);
    assert.equal(data.balance, 100);
    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].entryType, 'PAYMENT_TOPUP');
    const paid = await service.orders(
      undefined,
      { status: 'PAID', search: user.email },
      marker,
    );
    assert.deepEqual(
      paid.data.items.map(({ id }) => id),
      [order.id],
    );
    assert.equal(paid.data.items[0].account.username, user.username);
    assert.equal(
      (
        await service.orders(
          undefined,
          { search: String(paid.data.items[0].code) },
          marker,
        )
      ).data.items[0].id,
      order.id,
    );
    assert.equal(
      (
        await service.orders(
          undefined,
          { status: 'PENDING', search: user.username },
          marker,
        )
      ).data.items.length,
      0,
    );
    const pro = await service.start(user.id, 'demo-pro', randomUUID());
    await service.completeSandbox(user.id, pro.id);
    assert.ok(
      (await service.ledger(user.id, {}, marker)).data.proUntil > new Date(),
    );
  },
);

test(
  'Postgres search accepts Vietnamese without accents and aggregates empty practice',
  { skip: !isolated },
  async (t) => {
    process.env.DATABASE_URL = url;
    const db = new PrismaService();
    const marker = randomUUID();
    const user = await db.user.create({
      data: { email: `${marker}@example.test`, username: marker },
    });
    const course = await db.course.create({
      data: {
        slug: marker,
        locale: 'vi',
        title: 'Khóa học',
        status: 'PUBLISHED',
      },
    });
    const section = await db.section.create({
      data: { courseId: course.id, title: 'Phần', orderIndex: 1 },
    });
    t.after(async () => {
      await db.lesson.deleteMany({ where: { courseId: course.id } });
      await db.section.delete({ where: { id: section.id } });
      await db.course.delete({ where: { id: course.id } });
      await db.user.delete({ where: { id: user.id } });
      await db.$disconnect();
    });
    const lesson = await db.lesson.create({
      data: {
        courseId: course.id,
        sectionId: section.id,
        courseOrdinal: 1,
        slug: marker,
        title: 'Độ chính xác',
        lessonType: 'KEY_DRILL',
        status: 'PUBLISHED',
        isActive: true,
      },
    });
    const catalog = await new CatalogService(db).lessons(
      { courseId: course.id, query: 'do chinh xac' },
      user.id,
      marker,
    );
    assert.deepEqual(
      catalog.data.items.map(({ id }) => id),
      [lesson.id],
    );
    for (const sort of ['newest', 'oldest', 'popular']) {
      const explore = await new ExploreService(db).list(
        { query: marker, sort },
        marker,
      );
      assert.deepEqual(explore.data.items, []);
    }
    assert.equal(
      (await new ProgressService(db).stats({}, user.id)).empty,
      true,
    );
    const sources = await new CoachKnowledgeService(db).retrieve(
      'member',
      {
        locale: 'vi',
        latest: { keyErrors: [{ key: 'j' }] },
        guidance: {
          ref: 'home',
          title: 'Hàng phím cơ sở',
          evidence: 'Hàng phím cơ sở',
        },
      },
      'home',
    );
    assert.equal(sources[0].title, 'Tư thế và hàng phím cơ sở');
  },
);

test(
  'Gemini coach validates and caches a structured provider response',
  { skip: !isolated },
  async (t) => {
    process.env.DATABASE_URL = url;
    const env = {
      ADMIN_AI_MODE: 'gemini',
      GEMINI_ADMIN_API_KEY: 'fixture-key',
      GEMINI_ADMIN_MODEL: randomUUID(),
    };
    const previous = Object.fromEntries(
      Object.keys(env).map((key) => [key, process.env[key]]),
    );
    Object.assign(process.env, env);
    const db = new PrismaService();
    const actor = { userId: randomUUID(), requestId: randomUUID() };
    t.after(async () => {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await db.assessmentAnalysisReceipt.deleteMany({
        where: { actorId: actor.userId },
      });
      await db.assessmentAnalysisTrace.deleteMany({
        where: { requestId: actor.requestId },
      });
      await db.$disconnect();
    });
    const provider = t.mock.method(
      globalThis,
      'fetch',
      async (_url, request) => {
        const payload = JSON.parse(
          JSON.parse(request.body).contents[0].parts[0].text,
        );
        const advice = {
          summary: 'Start slowly and keep a steady rhythm.',
          observations: [
            { kind: 'accuracy', text: 'Practise your weak keys.' },
          ],
          drills: [
            {
              title: 'Slow key pairs',
              minutes: 3,
              lessonRef: null,
              sourceRefs: [payload.sources[0].ref],
            },
          ],
          limitations: [],
        };
        return {
          ok: true,
          json: async () => ({
            candidates: [
              { content: { parts: [{ text: JSON.stringify(advice) }] } },
            ],
          }),
        };
      },
    );
    const service = new AssessmentAnalysisService(db);
    const analyze = () =>
      service.analyze(
        'admin',
        actor,
        { locale: 'en', fixture: 'baseline' },
        randomUUID(),
      );
    const first = await analyze();
    assert.equal(first.mode, 'gemini');
    assert.equal(first.fallback, false);
    assert.deepEqual(await analyze(), first);
    assert.equal(provider.mock.callCount(), 1);
  },
);
