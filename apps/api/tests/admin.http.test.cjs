const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const net = require('node:net');
const path = require('node:path');
const test = require('node:test');
const argon2 = require('argon2');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client.js');

const testUrl = process.env.TEST_DATABASE_URL;
const isolated = (() => {
  if (!testUrl) return false;
  const url = new URL(testUrl);
  return (
    ['localhost', '127.0.0.1'].includes(url.hostname) &&
    /(?:_test|_ci)/.test(url.pathname)
  );
})();
const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });

test(
  'ADMIN HTTP: RBAC, immutable publish, suspend, audit and metadata validation',
  { skip: !isolated && 'Use isolated local TEST_DATABASE_URL' },
  async () => {
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testUrl }),
    });
    const marker = randomUUID().slice(0, 8);
    const password = 'admin integration password';
    let child;
    const ids = {
      users: [],
      courses: [],
      sections: [],
      lessons: [],
      targets: [],
      attempts: [],
      speeds: [],
      themes: [],
      banners: [],
    };
    try {
      const admin = await db.user.create({
        data: {
          email: `admin-${marker}@example.test`,
          username: `admin_${marker}`,
          passwordHash: await argon2.hash(password),
          role: 'ADMIN',
          emailVerifiedAt: new Date(),
        },
      });
      ids.users.push(admin.id);
      const member = await db.user.create({
        data: {
          email: `member-${marker}@example.test`,
          username: `member_${marker}`,
          passwordHash: await argon2.hash(password),
          emailVerifiedAt: new Date(),
        },
      });
      ids.users.push(member.id);
      const port = await freePort();
      child = spawn(process.execPath, ['dist/main.js'], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, DATABASE_URL: testUrl, API_PORT: String(port) },
        stdio: 'ignore',
      });
      const base = `http://127.0.0.1:${port}/v1`;
      for (let i = 0; i < 100; i++) {
        try {
          if ((await fetch(`${base}/health`)).ok) break;
        } catch {
          /* starting */
        }
        if (i === 99) throw new Error('API did not start');
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      async function call(path, token, method = 'GET', body, key) {
        const response = await fetch(base + path, {
          method,
          headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(body ? { 'content-type': 'application/json' } : {}),
            ...(key ? { 'idempotency-key': key } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return { status: response.status, body: await response.json() };
      }
      async function login(user) {
        const response = await call('/auth/login', null, 'POST', {
          email: user.email,
          password,
        });
        assert.equal(response.status, 200);
        return response.body.data.accessToken;
      }
      const adminToken = await login(admin),
        memberToken = await login(member);
      assert.equal((await call('/admin/courses', null)).status, 401);
      assert.equal((await call('/admin/courses', memberToken)).status, 403);
      const course = await call('/admin/courses', adminToken, 'POST', {
        slug: `admin-${marker}`,
        title: 'Admin test',
        locale: 'en',
      });
      assert.equal(course.status, 201);
      ids.courses.push(course.body.data.id);
      const section = await call('/admin/sections', adminToken, 'POST', {
        courseId: course.body.data.id,
        title: 'Section',
        orderIndex: 1,
      });
      assert.equal(section.status, 201);
      ids.sections.push(section.body.data.id);
      const lesson = await call('/admin/lessons', adminToken, 'POST', {
        courseId: course.body.data.id,
        sectionId: section.body.data.id,
        courseOrdinal: 1,
        slug: 'first',
        title: 'First',
        lessonType: 'KEY_DRILL',
      });
      assert.equal(lesson.status, 201);
      ids.lessons.push(lesson.body.data.id);
      const target = await db.practiceTarget.findUnique({
        where: { lessonId: lesson.body.data.id },
      });
      ids.targets.push(target.id);
      assert.equal(
        (
          await call(
            `/admin/lessons/${lesson.body.data.id}/publish`,
            adminToken,
            'POST',
            { contentVersionId: randomUUID() },
          )
        ).status,
        404,
      );
      const draft = await call(
        `/admin/lessons/${lesson.body.data.id}`,
        adminToken,
        'PATCH',
        {
          contentText: 'asdf jkl; asdf jkl; fdsa ;lkj',
          goalWpm: 20,
          minAccuracy: 90,
          minPassWpm: 16,
        },
      );
      assert.equal(draft.status, 200);
      const publishLesson = () =>
        call(
          `/admin/lessons/${lesson.body.data.id}/publish`,
          adminToken,
          'POST',
          {
            contentVersionId: draft.body.data.draftVersionId,
            expectedStatus: 'DRAFT',
          },
        );
      const lessonPublishes = await Promise.all([
        publishLesson(),
        publishLesson(),
      ]);
      assert.deepEqual(
        lessonPublishes.map(({ status }) => status).sort(),
        [201, 409],
      );
      assert.equal(
        (
          await call(
            `/admin/courses/${course.body.data.id}`,
            adminToken,
            'PATCH',
            { status: 'PUBLISHED' },
          )
        ).status,
        200,
      );
      const first = await call('/practice/attempts', memberToken, 'POST', {
        targetId: target.id,
        requestedMode: 'LESSON',
      });
      assert.equal(first.status, 201);
      ids.attempts.push(first.body.data.attemptId);
      const firstAttemptId = first.body.data.attemptId;
      const firstAttemptPath = `/practice/attempts/${firstAttemptId}`;
      await db.practiceAttempt.update({
        where: { id: firstAttemptId },
        data: { createdAt: new Date(Date.now() - 120_000) },
      });
      const finish = await call(
        `${firstAttemptPath}/finish`,
        memberToken,
        'POST',
        {
          eventLogVersion: 1,
          events: [...first.body.data.content.text].map((char, index) => ({
            seq: index + 1,
            kind: 'INSERT',
            char,
            activeTimeMs: (index + 1) * 500,
          })),
        },
        `finish-${marker}`,
      );
      assert.equal(finish.status, 200);
      const firstResult = await call(firstAttemptPath, memberToken);
      assert.equal(firstResult.status, 200);
      assert.equal(firstResult.body.data.status, 'COMPLETED');
      assert.equal(firstResult.body.data.result.verified, true);
      const draft2 = await call(
        `/admin/lessons/${lesson.body.data.id}`,
        adminToken,
        'PATCH',
        {
          contentText: 'qwer uiop qwer uiop rewq poi u rewq poi u',
          goalWpm: 25,
          minAccuracy: 90,
          minPassWpm: 20,
        },
      );
      assert.equal(draft2.status, 200);
      assert.equal(
        (
          await call(
            `/admin/lessons/${lesson.body.data.id}/publish`,
            adminToken,
            'POST',
            {
              contentVersionId: draft2.body.data.draftVersionId,
              expectedStatus: 'PUBLISHED',
            },
          )
        ).status,
        201,
      );
      const second = await call('/practice/attempts', memberToken, 'POST', {
        targetId: target.id,
        requestedMode: 'LESSON',
      });
      assert.equal(second.status, 201);
      ids.attempts.push(second.body.data.attemptId);
      assert.equal(
        first.body.data.contentVersionId,
        draft.body.data.draftVersionId,
      );
      assert.equal(
        second.body.data.contentVersionId,
        draft2.body.data.draftVersionId,
      );
      assert.notEqual(
        first.body.data.content.text,
        second.body.data.content.text,
      );
      const historical = await call(firstAttemptPath, memberToken);
      assert.equal(historical.status, 200);
      assert.deepEqual(historical.body.data, firstResult.body.data);
      const laterLesson = await call('/admin/lessons', adminToken, 'POST', {
        courseId: course.body.data.id,
        sectionId: section.body.data.id,
        courseOrdinal: 2,
        slug: 'second',
        title: 'Second',
        lessonType: 'KEY_DRILL',
      });
      assert.equal(laterLesson.status, 201);
      ids.lessons.push(laterLesson.body.data.id);
      const laterTarget = await db.practiceTarget.findUnique({
        where: { lessonId: laterLesson.body.data.id },
      });
      ids.targets.push(laterTarget.id);
      const laterDraft = await call(
        `/admin/lessons/${laterLesson.body.data.id}`,
        adminToken,
        'PATCH',
        {
          contentText: 'zxcv m,./ zxcv m,./ vcxz /.,m vcxz /.,m',
          goalWpm: 20,
          minAccuracy: 90,
          minPassWpm: 16,
        },
      );
      assert.equal(laterDraft.status, 200);
      assert.equal(
        (
          await call(
            `/admin/lessons/${laterLesson.body.data.id}/publish`,
            adminToken,
            'POST',
            { contentVersionId: laterDraft.body.data.draftVersionId },
          )
        ).status,
        201,
      );
      const laterStart = await call('/practice/attempts', memberToken, 'POST', {
        targetId: laterTarget.id,
        requestedMode: 'LESSON',
      });
      assert.equal(laterStart.status, 201);
      ids.attempts.push(laterStart.body.data.attemptId);
      const speed = await call('/admin/speed-configs', adminToken, 'POST', {
        slug: `admin-speed-${marker}`,
        mode: 'TIME',
        timeLimitSec: 60,
        wordTarget: null,
        punctuationEnabled: false,
        numbersEnabled: false,
      });
      assert.equal(speed.status, 201);
      ids.speeds.push(speed.body.data.id);
      const speedTarget = await db.practiceTarget.findUnique({
        where: { speedConfigId: speed.body.data.id },
      });
      ids.targets.push(speedTarget.id);
      const speedDraft = await call(
        `/admin/speed-configs/${speed.body.data.id}`,
        adminToken,
        'PATCH',
        { timeLimitSec: 120, wordTarget: null },
      );
      assert.equal(speedDraft.status, 200);
      const publishSpeed = () =>
        call(
          `/admin/speed-configs/${speed.body.data.id}/publish`,
          adminToken,
          'POST',
          { contentVersionId: speedDraft.body.data.draftVersionId },
        );
      const speedPublishes = await Promise.all([
        publishSpeed(),
        publishSpeed(),
      ]);
      assert.deepEqual(
        speedPublishes.map(({ status }) => status).sort(),
        [201, 409],
      );
      const speedStart = await call('/practice/attempts', memberToken, 'POST', {
        targetId: speedTarget.id,
        requestedMode: 'SPEED_TIME',
      });
      assert.equal(speedStart.status, 201);
      ids.attempts.push(speedStart.body.data.attemptId);
      assert.equal(speedStart.body.data.configSnapshot.preset, 120);
      assert.equal(
        (
          await call(
            `/admin/speed-configs/${speed.body.data.id}`,
            adminToken,
            'PATCH',
            { status: 'ARCHIVED' },
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await call('/practice/attempts', memberToken, 'POST', {
            targetId: speedTarget.id,
            requestedMode: 'SPEED_TIME',
          })
        ).status,
        404,
      );
      const suspend = await call(
        `/admin/users/${member.id}/status`,
        adminToken,
        'PATCH',
        { status: 'SUSPENDED', reason: 'Admin test' },
      );
      assert.equal(suspend.status, 200);
      assert.equal(
        (
          await call('/practice/attempts', memberToken, 'POST', {
            targetId: target.id,
            requestedMode: 'LESSON',
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await call(`/admin/users/${admin.id}/status`, adminToken, 'PATCH', {
            status: 'SUSPENDED',
            reason: 'Admin test',
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await call('/admin/themes', memberToken, 'POST', {
            themeKey: 'light',
            name: 'Bad',
            tokensJson: {},
            isActive: true,
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await call('/admin/themes', adminToken, 'POST', {
            themeKey: 'light',
            name: 'Bad',
            tokensJson: { background: 'red' },
            isActive: true,
          })
        ).status,
        422,
      );
      const theme = await call('/admin/themes', adminToken, 'POST', {
        themeKey: 'light',
        name: 'Light',
        tokensJson: {
          background: '#ffffff',
          surface: '#eeeeee',
          text: '#111111',
          accent: '#338855',
        },
        isActive: true,
      });
      assert.equal(theme.status, 201);
      ids.themes.push(theme.body.data.id);
      assert.equal(
        (
          await call('/admin/banners', adminToken, 'POST', {
            title: 'Bad',
            imageUrl: 'https://example.test/track.png',
          })
        ).status,
        422,
      );
      const banner = await call('/admin/banners', adminToken, 'POST', {
        title: 'Info',
        imageUrl: '/assets/banner.png',
        targetUrl: '/lessons',
      });
      assert.equal(banner.status, 201);
      ids.banners.push(banner.body.data.id);
      assert.equal(
        (
          await call('/admin/site-settings', adminToken, 'PATCH', {
            jwtSecret: 'oops',
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await call('/admin/site-settings', adminToken, 'PATCH', {
            maintenanceNotice: 'Scheduled maintenance',
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await call('/admin/site-settings', adminToken, 'PATCH', {
            maintenanceNotice: '',
          })
        ).status,
        200,
      );
      const audit = await call('/admin/audit-logs', adminToken);
      assert.equal(audit.status, 200);
      assert.ok(
        audit.body.data.items.some(
          (item) =>
            item.action === 'USER_SUSPEND' && item.targetId === member.id,
        ),
      );
      assert.equal(JSON.stringify(audit.body).includes(password), false);
      const firstAuditPage = await call(
        '/admin/audit-logs?limit=1',
        adminToken,
      );
      assert.equal(firstAuditPage.status, 200);
      assert.equal(firstAuditPage.body.meta.hasMore, true);
      const secondAuditPage = await call(
        `/admin/audit-logs?limit=1&cursor=${encodeURIComponent(firstAuditPage.body.meta.nextCursor)}`,
        adminToken,
      );
      assert.equal(secondAuditPage.status, 200);
      assert.notEqual(
        firstAuditPage.body.data.items[0].id,
        secondAuditPage.body.data.items[0].id,
      );
      const firstUserPage = await call('/admin/users?limit=1', adminToken);
      assert.equal(firstUserPage.status, 200);
      assert.equal(firstUserPage.body.meta.hasMore, true);
      assert.equal(
        (await call('/admin/users?cursor=invalid', adminToken)).status,
        400,
      );
      const restore = await call(
        `/admin/users/${member.id}/status`,
        adminToken,
        'PATCH',
        { status: 'ACTIVE', reason: 'Review complete' },
      );
      assert.equal(restore.status, 200);
      assert.equal(restore.body.data.status, 'ACTIVE');
      const restoredToken = await login(member);
      const restoredStart = await call(
        '/practice/attempts',
        restoredToken,
        'POST',
        {
          targetId: target.id,
          requestedMode: 'LESSON',
        },
      );
      assert.equal(restoredStart.status, 201);
      ids.attempts.push(restoredStart.body.data.attemptId);
      const restoreAudit = await call(
        '/admin/audit-logs?action=USER_RESTORE',
        adminToken,
      );
      assert.equal(restoreAudit.status, 200);
      assert.ok(
        restoreAudit.body.data.items.some(
          (item) => item.targetId === member.id,
        ),
      );
      const requestPath = '/me/hide-request';
      const queuePath = '/admin/hide-requests';
      const visibility = `/admin/users/${member.id}/visibility`;
      const hiddenActivity = `/admin/users/${member.id}/hidden-activity`;
      assert.equal((await call(queuePath, restoredToken)).status, 403);
      assert.equal((await call(hiddenActivity, restoredToken)).status, 403);
      assert.equal((await call(hiddenActivity, adminToken)).status, 404);
      assert.equal(
        (
          await call(
            `/admin/users/${admin.id}/visibility`,
            adminToken,
            'PATCH',
            {
              action: 'HIDE',
              reason: 'Self-removal is forbidden',
            },
          )
        ).status,
        403,
      );
      const submitHide = () =>
        call(requestPath, restoredToken, 'POST', {
          reason: 'Remove my account',
        });
      const withdrawn = await submitHide();
      assert.equal(withdrawn.status, 201);
      assert.equal(
        (
          await call(
            `/me/hide-requests/${withdrawn.body.data.id}/withdraw`,
            restoredToken,
            'PATCH',
          )
        ).status,
        200,
      );
      const rejected = await submitHide();
      const decide = (request, decision) =>
        call(`${queuePath}/${request.body.data.id}`, adminToken, 'PATCH', {
          decision,
          reason: 'Account removal reviewed',
        });
      assert.equal((await decide(rejected, 'REJECTED')).status, 200);
      assert.equal(
        (await call(requestPath, restoredToken)).body.data.status,
        'REJECTED',
      );
      const pending = await submitHide();
      assert.equal((await call('/me', restoredToken)).status, 200);
      assert.ok(
        (await call(queuePath, adminToken)).body.data.items.some(
          ({ id }) => id === pending.body.data.id,
        ),
      );
      const decisions = await Promise.all([
        decide(pending, 'APPROVED'),
        decide(pending, 'APPROVED'),
      ]);
      assert.deepEqual(
        decisions.map(({ status }) => status).sort(),
        [200, 409],
      );
      assert.equal((await call('/me', restoredToken)).status, 401);
      const loginAfterHide = () =>
        call('/auth/login', null, 'POST', { email: member.email, password });
      assert.equal((await loginAfterHide()).status, 401);
      const activity = await call(hiddenActivity, adminToken);
      assert.equal(activity.status, 200);
      assert.ok(
        activity.body.data.items.some(({ id }) => id === firstAttemptId),
      );
      assert.ok(
        activity.body.data.audit.some(
          ({ action }) => action === 'USER_SOFT_DELETE',
        ),
      );
      assert.equal(JSON.stringify(activity.body).includes(password), false);
      const changeVisibility = (action) =>
        call(visibility, adminToken, 'PATCH', {
          action,
          reason: 'Admin account review',
        });
      assert.equal(
        (await changeVisibility('RESTORE')).body.data.status,
        'ACTIVE',
      );
      assert.equal((await call('/me', restoredToken)).status, 401);
      assert.equal((await loginAfterHide()).status, 200);
      assert.equal(
        (
          await call(`/admin/users/${member.id}/status`, adminToken, 'PATCH', {
            status: 'SUSPENDED',
            reason: 'Pending separate investigation',
          })
        ).status,
        200,
      );
      assert.equal(
        (await changeVisibility('HIDE')).body.data.status,
        'DELETED',
      );
      assert.equal(
        (await changeVisibility('RESTORE')).body.data.status,
        'SUSPENDED',
      );
      assert.equal((await loginAfterHide()).status, 423);
    } finally {
      if (child) child.kill();
      const attemptFixtures = { attemptId: { in: ids.attempts } };
      await db.moderationRequest.deleteMany({
        where: { requesterId: { in: ids.users } },
      });
      await db.lessonProgress.deleteMany({
        where: { userId: { in: ids.users }, lessonId: { in: ids.lessons } },
      });
      await db.attemptFinalizationRequest.deleteMany({
        where: attemptFixtures,
      });
      await db.practiceKeyStat.deleteMany({ where: attemptFixtures });
      await db.practiceResult.deleteMany({ where: attemptFixtures });
      await db.practiceAttempt
        .deleteMany({ where: { id: { in: ids.attempts } } })
        .catch(() => undefined);
      await db.adminAuditLog
        .deleteMany({ where: { actorId: { in: ids.users } } })
        .catch(() => undefined);
      await db.practiceTarget
        .updateMany({
          where: { id: { in: ids.targets } },
          data: { currentContentVersionId: null },
        })
        .catch(() => undefined);
      await db.contentVersion
        .deleteMany({ where: { targetId: { in: ids.targets } } })
        .catch(() => undefined);
      await db.practiceTarget
        .deleteMany({ where: { id: { in: ids.targets } } })
        .catch(() => undefined);
      await db.lesson
        .deleteMany({ where: { id: { in: ids.lessons } } })
        .catch(() => undefined);
      await db.speedTestConfig
        .deleteMany({ where: { id: { in: ids.speeds } } })
        .catch(() => undefined);
      await db.section
        .deleteMany({ where: { id: { in: ids.sections } } })
        .catch(() => undefined);
      await db.course
        .deleteMany({ where: { id: { in: ids.courses } } })
        .catch(() => undefined);
      await db.theme
        .deleteMany({ where: { id: { in: ids.themes } } })
        .catch(() => undefined);
      await db.banner
        .deleteMany({ where: { id: { in: ids.banners } } })
        .catch(() => undefined);
      await db.siteSetting
        .deleteMany({ where: { updatedBy: { in: ids.users } } })
        .catch(() => undefined);
      await db.refreshSession
        .deleteMany({ where: { userId: { in: ids.users } } })
        .catch(() => undefined);
      await db.user
        .deleteMany({ where: { id: { in: ids.users } } })
        .catch(() => undefined);
      await db.$disconnect();
    }
  },
);
