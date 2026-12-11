const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash, randomUUID } = require('node:crypto');
const {
  AdminOperationsService,
} = require('../dist/admin/admin-operations.service.js');
const {
  AdminContentService,
} = require('../dist/admin/admin-content.service.js');
const {
  record,
  speed,
  themeTokens,
  safeUrl,
} = require('../dist/admin/admin.validation.js');

test('admin input rejects unsupported fields, presets, tokens and URLs', () => {
  assert.throws(
    () => record({ role: 'ADMIN' }, ['title']),
    /Unsupported field/,
  );
  assert.throws(
    () =>
      speed({
        mode: 'TIME',
        timeLimitSec: 30,
        wordTarget: null,
        punctuationEnabled: false,
        numbersEnabled: false,
      }),
    /Unsupported Speed preset/,
  );
  assert.throws(
    () =>
      themeTokens({
        background: '#ffffff',
        surface: '#ffffff',
        text: 'red',
        accent: '#00ff00',
      }),
    /Invalid text/,
  );
  assert.throws(
    () => safeUrl('javascript:alert(1)', 'targetUrl'),
    /Invalid targetUrl/,
  );
});

test('suspend revokes refresh sessions and records a redacted audit entry', async () => {
  const userId = randomUUID(),
    actorId = randomUUID();
  const user = {
    id: userId,
    email: 'member@example.test',
    username: 'member',
    displayName: null,
    role: 'MEMBER',
    status: 'ACTIVE',
    emailVerifiedAt: new Date(),
    createdAt: new Date(),
  };
  const calls = [];
  const tx = {
    user: {
      findUnique: async () => user,
      update: async ({ data }) => {
        calls.push(['user', data]);
        return { ...user, status: data.status };
      },
      count: async () => 1,
    },
    refreshSession: {
      updateMany: async ({ where, data }) => {
        calls.push(['sessions', where, data]);
      },
    },
    adminAuditLog: {
      create: async ({ data }) => {
        calls.push(['audit', data]);
      },
    },
  };
  const service = new AdminOperationsService({ $transaction: (fn) => fn(tx) });
  const result = await service.userStatus(
    userId,
    { status: 'SUSPENDED', reason: 'Policy violation' },
    { userId: actorId, requestId: 'req-test' },
  );
  assert.equal(result.status, 'SUSPENDED');
  assert.equal(result.emailVerified, true);
  assert.equal(calls[1][0], 'sessions');
  assert.equal(calls[1][1].userId, userId);
  assert.equal(calls[2][1].action, 'USER_SUSPEND');
  assert.equal(JSON.stringify(calls).includes('passwordHash'), false);
});

test('last active admin cannot be suspended', async () => {
  const id = randomUUID();
  const tx = {
    user: {
      findUnique: async () => ({ id, role: 'ADMIN', status: 'ACTIVE' }),
      count: async () => 1,
      update: async () => {
        throw new Error('Must not update');
      },
    },
    refreshSession: {
      updateMany: async () => {
        throw new Error('Must not revoke');
      },
    },
  };
  const service = new AdminOperationsService({ $transaction: (fn) => fn(tx) });
  await assert.rejects(
    service.userStatus(
      id,
      { status: 'SUSPENDED', reason: 'test' },
      { userId: id, requestId: 'req-test' },
    ),
    /Cannot suspend the last active Admin/,
  );
});

test('lesson publish changes pointer and effective policy without mutating old version', async () => {
  const id = randomUUID(),
    targetId = randomUUID(),
    versionId = randomUUID(),
    oldId = randomUUID();
  const text = 'asdf jkl; asdf jkl; fdsa ;lkj';
  const hash = createHash('sha256').update(text).digest('hex');
  const calls = [];
  const tx = {
    lesson: {
      findUnique: async () => ({
        id,
        lessonType: 'KEY_DRILL',
        status: 'PUBLISHED',
        practiceTarget: { id: targetId, currentContentVersionId: oldId },
      }),
      update: async ({ data }) => {
        calls.push(['lesson', data]);
        return { id, ...data };
      },
    },
    contentVersion: {
      findFirst: async () => ({
        id: versionId,
        targetId,
        contentKind: 'TEXT',
        contentText: text,
        contentHash: hash,
        configJson: { goalWpm: 25, minAccuracy: 90, minPassWpm: 20 },
        publishedAt: null,
      }),
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where, { id: versionId, publishedAt: null });
        calls.push(['version', data]);
        return { count: 1 };
      },
    },
    practiceTarget: {
      update: async ({ data }) => {
        calls.push(['pointer', data]);
      },
    },
    adminAuditLog: {
      create: async ({ data }) => {
        calls.push(['audit', data]);
      },
    },
  };
  const service = new AdminContentService({ $transaction: (fn) => fn(tx) });
  const result = await service.publishLesson(
    id,
    { contentVersionId: versionId, expectedStatus: 'PUBLISHED' },
    { userId: randomUUID(), requestId: 'req-test' },
  );
  assert.equal(result.contentVersionId, versionId);
  assert.deepEqual(Object.keys(calls[0][1]), ['publishedAt']);
  assert.equal(calls[1][1].currentContentVersionId, versionId);
  assert.equal(calls[2][1].goalWpm, 25);
  assert.equal(calls[3][1].beforeJson.versionId, oldId);
});
