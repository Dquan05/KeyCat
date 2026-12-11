const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');
const argon2 = require('argon2');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client.js');

const testUrl = process.env.TEST_DATABASE_URL;
const isolated =
  testUrl &&
  ['localhost', '127.0.0.1'].includes(new URL(testUrl).hostname) &&
  /(?:_test|_ci)/.test(new URL(testUrl).pathname);

test(
  'template HTTP flow protects private data, pins review versions, and audits publication decisions',
  { skip: !isolated && 'Use isolated local TEST_DATABASE_URL' },
  async () => {
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testUrl }),
    });
    const users = [];
    let child;
    try {
      const marker = randomUUID().slice(0, 8);
      const password = 'templates integration password';
      const passwordHash = await argon2.hash(password);
      for (const label of ['owner', 'other', 'reviewer_a', 'reviewer_b']) {
        users.push(
          await db.user.create({
            data: {
              username: `${label}_${marker}`,
              email: `${label}-${marker}@example.test`,
              passwordHash,
              role: label.startsWith('reviewer') ? 'ADMIN' : 'MEMBER',
              emailVerifiedAt: new Date(),
            },
          }),
        );
      }
      const listener = createServer().listen(0, '127.0.0.1');
      await once(listener, 'listening');
      const port = listener.address().port;
      await new Promise((resolve) => listener.close(resolve));
      child = spawn(process.execPath, ['dist/main.js'], {
        cwd: path.resolve(__dirname, '..'),
        env: { ...process.env, DATABASE_URL: testUrl, API_PORT: String(port) },
        stdio: 'ignore',
      });
      const base = `http://127.0.0.1:${port}/v1`;
      let ready = false;
      for (let i = 0; i < 100; i++) {
        try {
          ready = (await fetch(`${base}/health`)).ok;
        } catch {
          /* API is starting */
        }
        if (ready || child.exitCode !== null) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.ok(ready, 'API did not start');

      async function call(endpoint, token, method = 'GET', body, key) {
        const response = await fetch(base + endpoint, {
          method,
          headers: {
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(body ? { 'content-type': 'application/json' } : {}),
            ...(key ? { 'idempotency-key': key } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return {
          status: response.status,
          ...(response.status === 204 ? {} : await response.json()),
        };
      }
      async function login(user) {
        const response = await call('/auth/login', null, 'POST', {
          email: user.email,
          password,
        });
        assert.equal(response.status, 200);
        return response.data.accessToken;
      }
      const owner = await login(users[0]);
      const other = await login(users[1]);
      const reviewers = await Promise.all(users.slice(2).map(login));
      const create = (body) => call('/templates', owner, 'POST', body);
      async function seedLegacyGame(title, content) {
        const id = await db.$transaction(async (tx) => {
          const template = await tx.customTemplate.create({
            data: { creatorId: users[0].id, title, type: 'GAME_CONTENT' },
          });
          const target = await tx.practiceTarget.create({
            data: { kind: 'CUSTOM_TEMPLATE', customTemplateId: template.id },
          });
          const version = await tx.contentVersion.create({
            data: {
              targetId: target.id,
              versionNo: 1,
              contentKind: 'GAME_CONTENT',
              contentText: content.text,
              contentHash: createHash('sha256')
                .update(content.text)
                .digest('hex'),
              configJson: { mode: content.mode, preset: content.preset },
              createdById: users[0].id,
            },
          });
          await tx.practiceTarget.update({
            where: { id: target.id },
            data: { currentContentVersionId: version.id },
          });
          return template.id;
        });
        const loaded = await call(`/templates/${id}`, owner);
        assert.equal(loaded.status, 200);
        return loaded.data;
      }
      const start = (template, token = owner, mode = 'TEMPLATE_GAME_CONTENT') =>
        call('/practice/attempts', token, 'POST', {
          targetId: template.targetId,
          requestedMode: mode,
        });
      async function finish(attempt, delay, timeout, token = owner) {
        await db.practiceAttempt.update({
          where: { id: attempt.attemptId },
          data: { createdAt: new Date(Date.now() - 120_000) },
        });
        const events = [...attempt.content.text].map((char, index) => [
          'INSERT',
          (index + 1) * delay,
          char,
        ]);
        if (timeout) events.push(['TIMEOUT', timeout]);
        const response = await call(
          `/practice/attempts/${attempt.attemptId}/finish`,
          token,
          'POST',
          { eventLogVersion: 3, events },
          randomUUID(),
        );
        assert.equal(response.status, 200, JSON.stringify(response.error));
        assert.equal(response.data.result.eligibleForRanking, false);
        assert.equal(response.data.result.verified, true);
        return response.data.result;
      }

      assert.equal((await call('/templates')).status, 401);
      assert.equal(
        (
          await create({
            title: 'Text',
            type: 'TEXT',
            content: { text: '<script>alert(1)</script>' },
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await create({
            title: 'Text',
            type: 'TEXT',
            content: { text: 'a'.repeat(5001) },
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await create({
            title: 'Text',
            type: 'TEXT',
            content: { text: 'é'.repeat(20) },
          })
        ).status,
        422,
      );
      const original = await create({
        title: 'Text',
        type: 'TEXT',
        content: { text: 'a'.repeat(5000) },
      });
      assert.equal(original.status, 201);
      const text = original.data;
      const textPath = `/templates/${text.id}`;
      assert.equal((await call(textPath, other)).status, 403);
      assert.equal(
        (await call(`${textPath}/clone`, other, 'POST', {})).status,
        403,
      );
      assert.equal((await call(textPath, other, 'DELETE')).status, 403);
      assert.equal((await call('/templates', other)).data.items.length, 0);
      assert.equal((await start(text, other, 'TEMPLATE_TEXT')).status, 403);
      const oldAttempt = await start(text, owner, 'TEMPLATE_TEXT');
      assert.equal(oldAttempt.status, 201);
      const edits = await Promise.all(
        ['one', 'two'].map((title) =>
          call(textPath, owner, 'PATCH', {
            title,
            expectedVersionId: text.draftContentVersionId,
          }),
        ),
      );
      assert.deepEqual(edits.map((edit) => edit.status).sort(), [200, 409]);
      const nextAttempt = await start(text, owner, 'TEMPLATE_TEXT');
      assert.equal(nextAttempt.status, 201);
      assert.equal(
        oldAttempt.data.contentVersionId,
        text.draftContentVersionId,
      );
      assert.notEqual(
        nextAttempt.data.contentVersionId,
        oldAttempt.data.contentVersionId,
      );
      assert.equal((await call(textPath, owner, 'DELETE')).status, 204);
      assert.equal((await start(text, owner, 'TEMPLATE_TEXT')).status, 404);
      assert.equal((await call(textPath, owner)).status, 404);
      await finish(oldAttempt.data, 10);

      const first25 = Array.from({ length: 25 }, (_, index) =>
        index < 2 ? 'repeat' : `word${index}`,
      ).join('  ');
      const wordsBody = {
        title: 'Ordered words',
        type: 'GAME_CONTENT',
        gameTypeKey: 'SPEED_TEST',
        content: { text: `${first25} excluded`, mode: 'WORDS', preset: 25 },
      };
      assert.equal(
        (await create({ ...wordsBody, gameTypeKey: 'BALLOON' })).status,
        422,
      );
      assert.equal(
        (
          await create({
            ...wordsBody,
            content: { ...wordsBody.content, shuffle: true },
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await create({
            ...wordsBody,
            content: {
              text: 'too few words for the preset',
              mode: 'WORDS',
              preset: 25,
            },
          })
        ).status,
        422,
      );
      assert.equal((await create(wordsBody)).status, 422);
      assert.equal(
        await db.customTemplate.count({
          where: { creatorId: users[0].id, type: 'GAME_CONTENT' },
        }),
        0,
      );
      const words = await seedLegacyGame(wordsBody.title, wordsBody.content);
      const gamePath = `/templates/${words.id}`;
      assert.equal((await start(words, owner, 'TEMPLATE_TEXT')).status, 404);
      const first = await start(words);
      assert.equal(first.status, 201);
      assert.equal(first.data.content.text, first25);
      const fast = await finish(first.data, 100);
      const second = await start(words);
      const slow = await finish(second.data, 200);
      assert.ok(fast.effectiveWpm > slow.effectiveWpm);
      const detail = await call(gamePath, owner);
      assert.equal(detail.data.personalBest.attemptId, first.data.attemptId);
      const history = await call('/me/history', owner);
      assert.equal(history.status, 200);
      assert.ok(
        history.data.items.some(
          (item) => item.attemptId === oldAttempt.data.attemptId,
        ),
      );
      assert.ok(
        history.data.items.every(
          (item) => item.mode !== 'TEMPLATE_GAME_CONTENT',
        ),
      );
      const clone = await call(`${gamePath}/clone`, owner, 'POST', {
        title: 'Clone',
      });
      assert.equal(clone.status, 422);
      assert.equal(
        await db.customTemplate.count({
          where: { creatorId: users[0].id, type: 'GAME_CONTENT' },
        }),
        1,
      );
      const legacyCopy = await seedLegacyGame('Legacy copy', wordsBody.content);
      assert.notEqual(
        legacyCopy.draftContentVersionId,
        words.draftContentVersionId,
      );
      assert.deepEqual(legacyCopy.content, words.content);
      await assert.rejects(
        db.practiceTarget.update({
          where: { id: words.targetId },
          data: {
            publishedTemplateVersionId: legacyCopy.draftContentVersionId,
          },
        }),
        { code: 'P2003' },
      );
      assert.equal(
        (await call(gamePath, owner)).data.publishedContentVersionId,
        null,
      );
      assert.equal(
        (await call(`/templates/${legacyCopy.id}`, owner)).data.personalBest,
        null,
      );
      const firstPage = await call(
        '/templates?type=GAME_CONTENT&limit=1',
        owner,
      );
      assert.equal(firstPage.meta.hasMore, true);
      const secondPage = await call(
        `/templates?type=GAME_CONTENT&limit=1&cursor=${firstPage.meta.nextCursor}`,
        owner,
      );
      assert.notEqual(firstPage.data.items[0].id, secondPage.data.items[0].id);
      const time = await seedLegacyGame('Legacy timed passage', {
        text: 'one two three four five',
        mode: 'TIME',
        preset: 60,
      });
      const timed = await start(time);
      assert.equal(timed.status, 201);
      assert.equal(timed.data.content.text, time.content.text);
      assert.equal((await finish(timed.data, 100, 60_000)).durationMs, 60_000);
      const submitPath = `${gamePath}/submit-review`;
      const submission = { contentVersionId: words.draftContentVersionId };
      assert.equal(
        (await call(submitPath, other, 'POST', submission)).status,
        403,
      );
      assert.equal(
        (
          await call(submitPath, owner, 'POST', {
            contentVersionId: legacyCopy.draftContentVersionId,
          })
        ).status,
        409,
      );
      const submissions = await Promise.all([
        call(submitPath, owner, 'POST', submission),
        call(submitPath, owner, 'POST', submission),
      ]);
      assert.ok(submissions.every(({ status }) => status === 201));
      assert.equal(submissions[0].data.reviewId, submissions[1].data.reviewId);
      assert.equal(submissions[0].data.status, 'PENDING_REVIEW');
      assert.equal(submissions[0].data.visibility, 'PRIVATE');
      assert.equal(submissions[0].data.publishedContentVersionId, null);
      assert.equal(
        submissions[0].data.pendingContentVersionId,
        words.draftContentVersionId,
      );
      const edited = await call(gamePath, owner, 'PATCH', {
        title: 'A later draft',
        content: { ...words.content, text: `${words.content.text} altered` },
        expectedVersionId: words.draftContentVersionId,
      });
      assert.equal(edited.status, 200);
      assert.notEqual(
        edited.data.draftContentVersionId,
        words.draftContentVersionId,
      );
      assert.equal(
        edited.data.pendingContentVersionId,
        words.draftContentVersionId,
      );
      const review = await db.templateReview.findUniqueOrThrow({
        where: { id: submissions[0].data.reviewId },
      });
      assert.equal(review.title, words.title);
      assert.equal(review.contentVersionId, words.draftContentVersionId);
      assert.equal(
        (
          await call(submitPath, owner, 'POST', {
            contentVersionId: edited.data.draftContentVersionId,
          })
        ).error.code,
        'REVIEW_CONFLICT',
      );
      assert.equal(
        (await call('/templates?status=PENDING_REVIEW', owner)).data.items[0]
          .id,
        words.id,
      );
      assert.equal(
        (await start(words)).data.contentVersionId,
        edited.data.draftContentVersionId,
      );

      const adminPath = `/admin/templates/${words.id}`;
      const queuePath = '/admin/templates/review-queue';
      const detailPath = `${adminPath}/reviews/${review.id}`;
      const decisionPath = `${adminPath}/decision`;
      const discovery = '/explore/templates';
      const listing = `${discovery}/${words.id}`;
      assert.equal((await call(listing, null)).status, 404);
      const [reviewer, secondReviewer] = reviewers;
      const approval = {
        reviewId: review.id,
        contentVersionId: review.contentVersionId,
        expectedStatus: 'PENDING_REVIEW',
        decision: 'APPROVE',
      };
      assert.equal((await call(queuePath, null)).status, 401);
      assert.equal((await call(queuePath, owner)).status, 403);
      assert.equal(
        (await call(decisionPath, owner, 'POST', approval)).status,
        403,
      );
      const queued = await call(queuePath, reviewer);
      assert.equal(queued.status, 200);
      assert.ok(
        queued.data.items.some(
          (item) =>
            item.id === review.id &&
            item.contentVersionId === words.draftContentVersionId,
        ),
      );
      const exact = await call(detailPath, reviewer);
      assert.equal(exact.status, 200);
      assert.equal(exact.data.title, words.title);
      assert.equal(exact.data.content.text, words.content.text);
      assert.equal(
        (
          await call(decisionPath, reviewer, 'POST', {
            ...approval,
            contentVersionId: edited.data.draftContentVersionId,
          })
        ).error.code,
        'TEMPLATE_VERSION_CONFLICT',
      );
      const simultaneous = await Promise.all(
        reviewers.map((token) => call(decisionPath, token, 'POST', approval)),
      );
      assert.deepEqual(
        simultaneous.map(({ status }) => status).sort(),
        [201, 409],
      );
      assert.equal(
        simultaneous.find(({ status }) => status === 409).error.code,
        'REVIEW_CONFLICT',
      );
      const published = await call(gamePath, owner);
      assert.equal(
        published.data.draftContentVersionId,
        edited.data.draftContentVersionId,
      );
      assert.equal(
        published.data.publishedContentVersionId,
        words.draftContentVersionId,
      );
      assert.equal(published.data.visibility, 'PUBLIC');
      const archivePublic = await call(gamePath, owner, 'DELETE');
      assert.equal(archivePublic.status, 409);
      assert.equal(archivePublic.error.code, 'REVIEW_CONFLICT');
      assert.equal((await call(gamePath, other)).status, 403);
      const hidePath = `${gamePath}/hide-request`;
      const firstHide = {
        contentVersionId: words.draftContentVersionId,
        reason: 'Please hide this edition',
      };
      assert.equal(
        (await call(hidePath, other, 'POST', firstHide)).status,
        404,
      );
      const requests = await Promise.all([
        call(hidePath, owner, 'POST', firstHide),
        call(hidePath, owner, 'POST', firstHide),
      ]);
      assert.deepEqual(
        requests.map(({ status }) => status),
        [201, 201],
      );
      assert.equal(requests[0].data.id, requests[1].data.id);
      const staleRequestPath = `/admin/hide-requests/${requests[0].data.id}`;
      assert.equal((await call(hidePath, owner)).data.status, 'PENDING');

      const guest = await call(listing, null);
      assert.equal(guest.status, 200, JSON.stringify(guest.error));
      assert.equal(guest.data.title, words.title);
      assert.equal('content' in guest.data, false);
      assert.equal('targetId' in guest.data, false);
      assert.equal(guest.data.started, 0);
      const member = await call(listing, other);
      assert.equal(member.data.content.text, words.content.text);
      assert.equal(member.data.contentVersionId, words.draftContentVersionId);
      const filtered = await call(
        `${discovery}?type=GAME_CONTENT&sort=popular&query=Ordered`,
        null,
      );
      assert.equal(filtered.status, 200, JSON.stringify(filtered.error));
      assert.ok(filtered.data.items.some((item) => item.id === words.id));
      assert.ok(filtered.data.items.every((item) => !('content' in item)));
      const publicStart = (token, version = words.draftContentVersionId) =>
        call('/practice/attempts', token, 'POST', {
          targetId: words.targetId,
          requestedMode: 'TEMPLATE_GAME_CONTENT',
          publicContentVersionId: version,
        });
      assert.equal((await publicStart(null)).status, 401);
      assert.equal(
        (await publicStart(other, edited.data.draftContentVersionId)).status,
        409,
      );
      const ownPublic = await publicStart(owner);
      const otherPublic = await publicStart(other);
      assert.equal(ownPublic.status, 201, JSON.stringify(ownPublic.error));
      assert.equal(otherPublic.status, 201);
      assert.equal(
        otherPublic.data.contentVersionId,
        words.draftContentVersionId,
      );
      assert.equal((await call(listing, null)).data.started, 2);
      await finish(ownPublic.data, 100);
      assert.equal((await call(listing, null)).data.contributors, 0);
      await finish(otherPublic.data, 100, undefined, other);
      const played = await call(listing, null);
      assert.deepEqual(
        [played.data.started, played.data.completed, played.data.contributors],
        [2, 2, 1],
      );

      const reportPath = `${gamePath}/report`;
      const report = {
        reasonCode: 'COPYRIGHT',
        expectedContentVersionId: words.draftContentVersionId,
      };
      assert.equal((await call(reportPath, null, 'POST', report)).status, 401);
      assert.equal(
        (
          await call(reportPath, other, 'POST', {
            ...report,
            expectedContentVersionId: edited.data.draftContentVersionId,
          })
        ).status,
        409,
      );
      const reports = await Promise.all(
        Array.from({ length: 6 }, () =>
          call(reportPath, other, 'POST', report),
        ),
      );
      assert.deepEqual(
        reports.map(({ status }) => status).sort(),
        [201, 201, 201, 201, 201, 429],
      );
      const savedReport = await db.templateReport.findUniqueOrThrow({
        where: {
          id: reports.find(({ status }) => status === 201).data.reportId,
        },
      });
      assert.equal(savedReport.contentVersionId, words.draftContentVersionId);
      assert.equal((await call(listing, null)).status, 200);
      const adminReports = '/admin/templates/reports';
      assert.equal((await call(adminReports, owner)).status, 403);
      const reportQueue = await call(adminReports, reviewer);
      assert.ok(
        reportQueue.data.items.some(
          (item) =>
            item.id === savedReport.id &&
            item.contentVersion.contentText === words.content.text,
        ),
      );
      const handled = await call(
        `${adminReports}/${savedReport.id}`,
        reviewer,
        'PATCH',
        { status: 'REVIEWED', notes: 'Checked exact submitted version' },
      );
      assert.equal(handled.status, 200);
      assert.equal(handled.data.status, 'REVIEWED');
      assert.equal((await call(listing, null)).status, 200);

      const nextDraft = await call(gamePath, owner, 'PATCH', {
        title: 'Public template with a newer draft',
        expectedVersionId: edited.data.draftContentVersionId,
      });
      assert.equal(nextDraft.status, 200);
      assert.equal(
        nextDraft.data.publishedContentVersionId,
        words.draftContentVersionId,
      );
      const nextReview = await call(submitPath, owner, 'POST', {
        contentVersionId: nextDraft.data.draftContentVersionId,
      });
      assert.equal(nextReview.status, 201);
      assert.equal(
        nextReview.data.publishedContentVersionId,
        words.draftContentVersionId,
      );
      const reject = {
        ...approval,
        reviewId: nextReview.data.reviewId,
        contentVersionId: nextDraft.data.draftContentVersionId,
        decision: 'REJECT',
      };
      assert.equal(
        (await call(decisionPath, reviewer, 'POST', reject)).status,
        422,
      );
      assert.equal(
        (
          await call(decisionPath, reviewer, 'POST', {
            ...reject,
            reason: 'Revise the sample wording',
          })
        ).status,
        201,
      );
      const rejected = await call(gamePath, owner);
      assert.equal(rejected.data.status, 'REJECTED');
      assert.equal(rejected.data.reviewReason, 'Revise the sample wording');
      assert.equal(
        rejected.data.publishedContentVersionId,
        words.draftContentVersionId,
      );

      const replacement = await call(gamePath, owner, 'PATCH', {
        title: 'Revised sample',
        expectedVersionId: nextDraft.data.draftContentVersionId,
      });
      const replacementBody = {
        contentVersionId: replacement.data.draftContentVersionId,
      };
      assert.equal(
        (await call(submitPath, owner, 'POST', replacementBody)).status,
        429,
      );
      await db.templateReview.update({
        where: { id: reject.reviewId },
        data: { reviewedAt: new Date(Date.now() - 7 * 60 * 60 * 1000) },
      });
      const replacementReview = await call(
        submitPath,
        owner,
        'POST',
        replacementBody,
      );
      const approved = await call(decisionPath, secondReviewer, 'POST', {
        ...approval,
        reviewId: replacementReview.data.reviewId,
        contentVersionId: replacement.data.draftContentVersionId,
      });
      assert.equal(approved.status, 201);
      assert.equal(
        approved.data.publishedContentVersionId,
        replacement.data.draftContentVersionId,
      );
      const contributors = '/leaderboards?boardKey=CONTRIBUTORS';
      const ranked = await call(contributors, owner);
      assert.equal(ranked.status, 200);
      assert.equal(ranked.data.myRank, 1);
      assert.equal(
        ranked.data.items.find(
          (item) => item.user.username === users[0].username,
        ).contributors,
        1,
      );
      assert.equal(
        (await call('/leaderboards/speed-configs', null)).status,
        200,
      );
      assert.equal(
        (
          await call(staleRequestPath, reviewer, 'PATCH', {
            decision: 'APPROVED',
            reason: 'Attempt to approve outdated version',
          })
        ).status,
        409,
      );
      assert.equal(
        (
          await call(staleRequestPath, reviewer, 'PATCH', {
            decision: 'REJECTED',
            reason: 'Public version changed',
          })
        ).status,
        200,
      );

      const visibility = `/admin/users/${users[0].id}/visibility`;
      assert.equal(
        (
          await call(visibility, reviewer, 'PATCH', {
            action: 'HIDE',
            reason: 'Temporarily hide the author',
          })
        ).status,
        200,
      );
      assert.equal((await call(listing, null)).status, 404);
      assert.equal(
        (await publicStart(other, replacement.data.draftContentVersionId))
          .status,
        404,
      );
      assert.equal(
        (await call(contributors, other)).data.items.some(
          (item) => item.user.username === users[0].username,
        ),
        false,
      );
      assert.equal(
        (
          await call(visibility, reviewer, 'PATCH', {
            action: 'RESTORE',
            reason: 'Restore author without changing the approved version',
          })
        ).status,
        200,
      );
      assert.equal((await call(listing, null)).status, 200);
      assert.equal((await call(gamePath, owner)).status, 401);
      const activeOwner = await login(users[0]);
      const fourthDraft = await call(gamePath, activeOwner, 'PATCH', {
        title: 'Fourth submission',
        expectedVersionId: replacement.data.draftContentVersionId,
      });
      assert.equal(fourthDraft.status, 200);
      assert.equal(
        (
          await call(submitPath, activeOwner, 'POST', {
            contentVersionId: fourthDraft.data.draftContentVersionId,
          })
        ).status,
        429,
      );
      for (let index = 0; index < 5; index++) {
        const draft = await call('/templates', activeOwner, 'POST', {
          type: 'TEXT',
          content: { text: 'one two three four five' },
          title: `Quota template ${index}`,
        });
        assert.equal(draft.status, 201);
        const queued = await call(
          `/templates/${draft.data.id}/submit-review`,
          activeOwner,
          'POST',
          {
            contentVersionId: draft.data.draftContentVersionId,
          },
        );
        assert.equal(queued.status, index < 4 ? 201 : 429);
      }
      assert.equal(
        (
          await call(`${adminPath}/hide`, reviewer, 'POST', {
            expectedContentVersionId: words.draftContentVersionId,
            reason: 'Checked an outdated review',
          })
        ).status,
        409,
      );
      const activeRequest = await call(hidePath, activeOwner, 'POST', {
        contentVersionId: replacement.data.draftContentVersionId,
        reason: 'Hide this public version',
      });
      assert.equal(activeRequest.status, 201);
      const hidden = await call(
        `/admin/hide-requests/${activeRequest.data.id}`,
        reviewer,
        'PATCH',
        {
          decision: 'APPROVED',
          reason: 'Author requested removal',
        },
      );
      assert.equal(hidden.status, 200);
      assert.equal(hidden.data.status, 'APPROVED');
      assert.equal((await call(hidePath, activeOwner)).data.status, 'APPROVED');
      assert.equal((await call(contributors, activeOwner)).data.myRank, null);
      assert.equal((await call(gamePath, activeOwner)).data.status, 'HIDDEN');
      assert.equal(
        (
          await call('/practice/attempts', activeOwner, 'POST', {
            targetId: words.targetId,
            requestedMode: 'TEMPLATE_GAME_CONTENT',
          })
        ).status,
        404,
      );
      assert.equal((await call(listing, null)).status, 404);
      assert.equal(
        (await publicStart(other, replacement.data.draftContentVersionId))
          .status,
        404,
      );
      const audits = await db.adminAuditLog.findMany({
        where: { targetType: 'TEMPLATE', targetId: words.id },
      });
      assert.equal(
        audits.filter((item) => item.action === 'TEMPLATE_APPROVE').length,
        2,
      );
      assert.ok(
        audits.some(
          (item) =>
            item.action === 'TEMPLATE_REJECT' &&
            item.afterJson.reason === 'Revise the sample wording',
        ),
      );
      assert.ok(
        audits.some(
          (item) =>
            item.action === 'TEMPLATE_HIDE' &&
            item.beforeJson.publishedContentVersionId ===
              replacement.data.draftContentVersionId,
        ),
      );
    } finally {
      if (child) child.kill();
      const userIds = users.map((user) => user.id);
      const templates = await db.customTemplate.findMany({
        where: { creatorId: { in: userIds } },
        select: { id: true, practiceTarget: { select: { id: true } } },
      });
      const targets = templates.flatMap(({ practiceTarget }) =>
        practiceTarget ? [practiceTarget.id] : [],
      );
      const attempts = await db.practiceAttempt.findMany({
        where: { targetId: { in: targets } },
        select: { id: true },
      });
      const byAttempt = { attemptId: { in: attempts.map(({ id }) => id) } };
      try {
        await db.$transaction([
          db.moderationRequest.deleteMany({
            where: { requesterId: { in: userIds } },
          }),
          db.attemptFinalizationRequest.deleteMany({ where: byAttempt }),
          db.practiceKeyStat.deleteMany({ where: byAttempt }),
          db.practiceResult.deleteMany({ where: byAttempt }),
          db.templatePlayEvent.deleteMany({ where: byAttempt }),
          db.templateReport.deleteMany({
            where: { reporterId: { in: userIds } },
          }),
          db.practiceAttempt.deleteMany({
            where: { targetId: { in: targets } },
          }),
          db.practiceTarget.updateMany({
            where: { id: { in: targets } },
            data: {
              currentContentVersionId: null,
              publishedTemplateVersionId: null,
            },
          }),
          db.templateReview.deleteMany({
            where: { targetId: { in: targets } },
          }),
          db.contentVersion.deleteMany({
            where: { targetId: { in: targets } },
          }),
          db.practiceTarget.deleteMany({ where: { id: { in: targets } } }),
          db.customTemplate.deleteMany({
            where: { creatorId: { in: userIds } },
          }),
          db.refreshSession.deleteMany({ where: { userId: { in: userIds } } }),
          db.adminAuditLog.deleteMany({ where: { actorId: { in: userIds } } }),
          db.user.deleteMany({ where: { id: { in: userIds } } }),
        ]);
      } finally {
        await db.$disconnect();
      }
    }
  },
);
