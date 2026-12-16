const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client.js');
const {
  LeaderboardsService,
} = require('../dist/leaderboards/leaderboards.service.js');
const { ProgressService } = require('../dist/progress/progress.service.js');

const testUrl = process.env.TEST_DATABASE_URL;
const isolated =
  testUrl &&
  ['localhost', '127.0.0.1'].includes(new URL(testUrl).hostname) &&
  /(?:_test|_ci)/.test(new URL(testUrl).pathname);

test(
  'leaderboards filter eligible results, share ranks, paginate and keep Speed groups separate',
  { skip: !isolated && 'Use isolated local TEST_DATABASE_URL' },
  async () => {
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: testUrl }),
    });
    const rollback = Error('rollback fixtures');
    try {
      await assert.rejects(
        db.$transaction(async (tx) => {
          await tx.user.updateMany({ data: { status: 'SUSPENDED' } });
          const marker = randomUUID();
          const players = [];
          for (let i = 0; i < 4; i++) {
            players.push(
              await tx.user.create({
                data: {
                  email: `${marker}-${i}@example.test`,
                  username: `${marker}-${i}`,
                  passwordHash: 'unused',
                  emailVerifiedAt: new Date(),
                  status: i === 3 ? 'SUSPENDED' : 'ACTIVE',
                },
              }),
            );
          }
          const course = await tx.course.create({
            data: {
              slug: marker,
              title: 'Ranked course',
              locale: 'en',
              status: 'PUBLISHED',
            },
          });
          const section = await tx.section.create({
            data: {
              title: 'Ranked section',
              courseId: course.id,
              orderIndex: 1,
            },
          });
          const lesson = await tx.lesson.create({
            data: {
              title: 'Ranked lesson',
              slug: marker,
              courseId: course.id,
              sectionId: section.id,
              courseOrdinal: 1,
              lessonType: 'PRACTICE',
              status: 'PUBLISHED',
            },
          });
          const lessonTarget = await tx.practiceTarget.create({
            data: { kind: 'LESSON', lessonId: lesson.id },
          });
          const config = await tx.speedTestConfig.create({
            data: {
              slug: marker,
              mode: 'TIME',
              timeLimitSec: 60,
              wordPoolVersion: marker,
              generatorVersion: 'test',
              status: 'PUBLISHED',
            },
          });
          const speedTarget = await tx.practiceTarget.create({
            data: { kind: 'SPEED_TEST', speedConfigId: config.id },
          });
          async function version(target, contentKind) {
            return tx.contentVersion.create({
              data: {
                targetId: target.id,
                versionNo: 1,
                contentKind,
                contentText: 'fixture',
                configJson: {},
                contentHash: 'fixture',
              },
            });
          }
          const lessonVersion = await version(lessonTarget, 'TEXT');
          const speedVersion = await version(speedTarget, 'SPEED_CONFIG');
          const [{ now }] = await tx.$queryRaw`SELECT CURRENT_TIMESTAMP AS now`;
          await tx.practiceTarget.update({
            where: { id: speedTarget.id },
            data: { currentContentVersionId: speedVersion.id },
          });
          async function finish(player, content, mode, stats) {
            const attempt = await tx.practiceAttempt.create({
              data: {
                userId: player.id,
                targetId: content.targetId,
                contentVersionId: content.id,
                mode,
                status: 'COMPLETED',
                configSnapshot: {},
                scoringVersion: 'test',
                typingCoreVersion: 'test',
                expiresAt: new Date(Date.now() + 60_000),
                result: {
                  create: {
                    verified: true,
                    eligibleForRanking: true,
                    durationMs: 1000,
                    scoringVersion: 'test',
                    finalizedAt: now,
                    ...stats,
                  },
                },
              },
            });
            if (mode === 'LESSON') {
              await new ProgressService(tx).recordLesson(
                tx, player.id, lesson.id, attempt.id, stats.score, stats.stars, 30, true, now, 1000,
              );
            }
            return attempt;
          }
          for (const [i, player] of players.entries()) {
            await finish(player, lessonVersion, 'LESSON', {
              score: [100, 100, 50, 140][i],
              stars: 4,
            });
          }
          await finish(players[0], lessonVersion, 'LESSON', {
            score: 20,
            stars: 3,
          });
          await finish(players[2], lessonVersion, 'LESSON', {
            score: 120,
            stars: 5,
            finalizedAt: new Date('2020-01-01'),
          });
          await finish(players[0], speedVersion, 'SPEED_TIME', {
            effectiveWpm: 80,
            firstTryAccuracy: 98,
            metricJson: { comparisonGroup: `TIME:60:0:0:${marker}` },
          });
          await finish(players[1], speedVersion, 'SPEED_TIME', {
            effectiveWpm: 99,
            firstTryAccuracy: 99,
            metricJson: { comparisonGroup: `TIME:120:0:0:${marker}` },
          });
          const boards = new LeaderboardsService(tx);
          const filter = {
            boardKey: 'LESSONS_TOTAL',
            period: 'monthly',
            limit: '1',
          };
          const first = await boards.list(filter, 'test', players[2].id);
          assert.equal(first.data.items[0].score, 100);
          assert.equal(first.data.items[0].rank, 1);
          assert.equal(first.data.myRank, 3);
          const next = await boards.list(
            { ...filter, cursor: first.meta.nextCursor },
            'test',
            null,
          );
          assert.equal(next.data.items[0].rank, 1);
          assert.notEqual(
            first.data.items[0].user.id,
            next.data.items[0].user.id,
          );
          const all = await boards.list(
            { boardKey: 'LESSONS_TOTAL' },
            'test',
            null,
          );
          assert.equal(all.data.items[0].user.id, players[2].id);
          assert.ok(
            !all.data.items.some((item) => item.user.id === players[3].id),
          );
          const speed = await boards.list(
            { boardKey: 'SPEED_TEST', speedConfigId: config.id },
            'test',
            null,
          );
          assert.deepEqual(
            speed.data.items.map((item) => item.effectiveWpm),
            [80],
          );
          const games = await boards.list(
            { boardKey: 'GAMES_TOTAL' },
            'test',
            null,
          );
          assert.equal(games.data.status, 'COMING_SOON');
          assert.deepEqual(games.data.items, []);
          throw rollback;
        }),
        (cause) => cause === rollback,
      );
    } finally {
      await db.$disconnect();
    }
  },
);
