import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { page, requireUuid } from '../catalog/catalog.service';
import { PrismaService } from '../persistence/prisma.service';
import { activityDayKey } from '../cat-house/cat-house.service';

export function lessonStreak(days: string[], now: Date): number {
  const active = new Set(days);
  const dayMs = 86_400_000;
  let time = now.getTime();
  if (!active.has(activityDayKey(now))) time -= dayMs;
  let count = 0;
  while (active.has(activityDayKey(new Date(time)))) {
    count++;
    time -= dayMs;
  }
  return count;
}

const bad = (message: string): never => {
  throw new BadRequestException({ code: 'INVALID_FILTER', message });
};
function dates(query: Record<string, string>) {
  const parse = (value: string | undefined) => {
    if (value === undefined) return undefined;
    const date = new Date(value);
    if (!/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(date.getTime()))
      bad('Invalid date');
    return date;
  };
  const from = parse(query.from);
  const to = parse(query.to);
  if (from && to && from > to) bad('from must precede to');
  return { from, to };
}

@Injectable()
export class ProgressService {
  constructor(private readonly prisma: PrismaService) {}

  async recordLesson(
    tx: Prisma.TransactionClient,
    userId: string,
    lessonId: string,
    attemptId: string,
    score: number,
    stars: number,
    wpm: number,
    passed: boolean,
    now: Date,
    rankingDuration?: number,
  ) {
    const best = await tx.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId } },
    });
    const isBetter =
      best?.bestScore === null ||
      best?.bestScore === undefined ||
      score > best.bestScore;
    const rankingBest =
      rankingDuration !== undefined &&
      (best?.rankingScore == null ||
        score > best.rankingScore ||
        (score === best.rankingScore &&
          (best.rankingStars == null || stars > best.rankingStars)) ||
        (score === best.rankingScore &&
          stars === best.rankingStars &&
          (best.bestDurationMs === null ||
            BigInt(rankingDuration) < best.bestDurationMs)))
        ? {
            rankingScore: score,
            rankingStars: stars,
            bestDurationMs: BigInt(rankingDuration),
          }
        : {};
    await tx.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      create: {
        userId,
        lessonId,
        attemptsCount: 1,
        bestScore: score,
        bestStars: stars,
        bestWpm: wpm,
        bestAttemptId: attemptId,
        passedAt: passed ? now : null,
        ...rankingBest,
      },
      update: {
        attemptsCount: { increment: 1 },
        ...rankingBest,
        ...(isBetter
          ? {
              bestScore: score,
              bestStars: stars,
              bestWpm: wpm,
              bestAttemptId: attemptId,
            }
          : {}),
        ...(!best?.passedAt && passed ? { passedAt: now } : {}),
      },
    });
  }

  async history(
    query: Record<string, string>,
    userId: string,
    requestId: string,
  ) {
    const p = page(
      query,
      ['cursor', 'limit', 'mode', 'status', 'from', 'to'],
      'history',
    );
    const { from, to } = dates(query);
    if (
      query.mode &&
      !['LESSON', 'SPEED_TIME', 'SPEED_WORDS', 'TEMPLATE_TEXT'].includes(
        query.mode,
      )
    )
      bad('Invalid mode');
    if (
      query.status &&
      ![
        'READY',
        'RUNNING',
        'PAUSED',
        'COMPLETED',
        'FAILED',
        'ABANDONED',
        'EXPIRED',
      ].includes(query.status)
    )
      bad('Invalid status');
    const now = new Date();
    const where: Prisma.PracticeAttemptWhereInput = {
      userId,
      mode: query.mode
        ? (query.mode as Prisma.EnumAttemptModeFilter['equals'])
        : { notIn: ['TEMPLATE_GAME_CONTENT', 'ASSESSMENT'] },
      ...(query.status === 'EXPIRED'
        ? {
            OR: [
              { status: 'EXPIRED' },
              {
                status: { in: ['READY', 'RUNNING', 'PAUSED'] },
                expiresAt: { lte: now },
              },
            ],
          }
        : query.status
          ? {
              status: query.status as Prisma.EnumAttemptStatusFilter['equals'],
              ...(['READY', 'RUNNING', 'PAUSED'].includes(query.status)
                ? { expiresAt: { gt: now } }
                : {}),
            }
          : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    };
    if (
      p.cursor &&
      !(await this.prisma.practiceAttempt.findFirst({
        where: { ...where, id: p.cursor },
      }))
    )
      bad('Invalid cursor');
    const rows = await this.prisma.practiceAttempt.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: p.limit + 1,
      ...(p.cursor ? { cursor: { id: p.cursor }, skip: 1 } : {}),
      include: {
        result: true,
        target: {
          include: {
            lesson: { select: { title: true } },
            speedConfig: { select: { slug: true } },
            customTemplate: { select: { title: true } },
          },
        },
      },
    });
    const hasMore = rows.length > p.limit;
    const items = rows.slice(0, p.limit).map((row) => ({
      attemptId: row.id,
      targetId: row.targetId,
      mode: row.mode,
      status:
        ['READY', 'RUNNING', 'PAUSED'].includes(row.status) &&
        row.expiresAt <= now
          ? 'EXPIRED'
          : row.status,
      title:
        row.target.lesson?.title ??
        row.target.speedConfig?.slug ??
        row.target.customTemplate?.title ??
        null,
      createdAt: row.createdAt.toISOString(),
      endedAt: row.endedAt?.toISOString() ?? null,
      result: row.result
        ? {
            verified: row.result.verified,
            eligibleForRanking: row.result.eligibleForRanking,
            effectiveWpm: row.result.effectiveWpm?.toNumber() ?? null,
            firstTryAccuracy: row.result.firstTryAccuracy?.toNumber() ?? null,
            score: row.result.score,
            stars: row.result.stars,
            passed: row.result.passed,
          }
        : row.status === 'ABANDONED'
          ? { score: 0, eligibleForRanking: false }
          : null,
    }));
    return {
      data: { items },
      meta: {
        requestId,
        hasMore,
        nextCursor: hasMore ? p.next(rows[p.limit - 1].id) : null,
      },
    };
  }

  async stats(query: Record<string, string>, userId: string) {
    page(query, ['from', 'to'], 'stats');
    const { from, to } = dates(query);
    const verified = Prisma.sql`
      SELECT attempt.id, attempt.ended_at, attempt.target_id,
        result.effective_wpm, result.first_try_accuracy, result.duration_ms, result.passed
      FROM practice_attempts attempt
      JOIN practice_results result ON result.attempt_id = attempt.id
      WHERE attempt.user_id = ${userId}::uuid AND attempt.status = 'COMPLETED'
        AND attempt.mode NOT IN ('TEMPLATE_GAME_CONTENT', 'ASSESSMENT') AND result.verified
        ${from ? Prisma.sql`AND attempt.ended_at >= ${from}` : Prisma.empty}
        ${to ? Prisma.sql`AND attempt.ended_at <= ${to}` : Prisma.empty}
    `;
    type StatsRow = {
      day: string | null;
      attempts: number;
      wpm: number | null;
      accuracy: number | null;
      lessonsPracticed: number;
      lessonsPassed: number;
      totalActiveMs: number;
    };
    const [rows, studyDates, weakKeys] = await Promise.all([
      this.prisma.$queryRaw<StatsRow[]>`
        WITH verified AS (${verified}), measured AS (
          SELECT *, to_char(ended_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
            effective_wpm IS NOT NULL AND first_try_accuracy IS NOT NULL AS measured
          FROM verified
        )
        SELECT day, (CASE WHEN grouping(day) = 1 THEN count(*)
          ELSE count(*) FILTER (WHERE measured) END)::int AS attempts,
          round(avg(effective_wpm) FILTER (WHERE measured), 2)::float8 AS wpm,
          round(avg(first_try_accuracy) FILTER (WHERE measured), 2)::float8 AS accuracy,
          count(DISTINCT target.lesson_id)::int AS "lessonsPracticed",
          count(DISTINCT target.lesson_id) FILTER (WHERE passed)::int AS "lessonsPassed",
          coalesce(sum(duration_ms), 0)::float8 AS "totalActiveMs"
        FROM measured
        JOIN practice_targets target ON target.id = measured.target_id
        GROUP BY GROUPING SETS ((), (day))
        HAVING grouping(day) = 1 OR (day IS NOT NULL AND bool_or(measured))
        ORDER BY grouping(day) DESC, day
      `,
      this.prisma.$queryRaw<{ day: string }[]>`
        SELECT DISTINCT to_char(attempt.ended_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day
        FROM practice_attempts attempt JOIN practice_results result ON result.attempt_id = attempt.id
        WHERE attempt.user_id = ${userId}::uuid AND attempt.mode = 'LESSON'
          AND attempt.status = 'COMPLETED' AND result.verified
          AND attempt.ended_at IS NOT NULL AND attempt.ended_at <= CURRENT_TIMESTAMP
      `,
      this.prisma.$queryRaw<
        { key: string; attempts: number; mistakeRate: number }[]
      >`
        WITH verified AS (${verified})
        SELECT stat.key_label AS key, sum(stat.attempts)::float8 AS attempts,
          round(100.0 * sum(stat.mistakes) / sum(stat.attempts), 2)::float8 AS "mistakeRate"
        FROM practice_key_stats stat JOIN verified ON verified.id = stat.attempt_id
        GROUP BY stat.key_label
        HAVING sum(stat.attempts) >= 5
        ORDER BY "mistakeRate" DESC, stat.key_label ASC LIMIT 10
      `,
    ]);
    const [summary, ...daily] = rows;
    return {
      attemptsCompleted: summary.attempts,
      lessonsPracticed: summary.lessonsPracticed,
      lessonsPassed: summary.lessonsPassed,
      totalActiveMs: summary.totalActiveMs,
      averageWpm: summary.wpm,
      averageFirstTryAccuracy: summary.accuracy,
      lessonStreak: lessonStreak(
        studyDates.map(({ day }) => day),
        new Date(),
      ),
      chart: daily.map((row) => ({
        day: row.day!,
        attempts: row.attempts,
        averageWpm: row.wpm!,
        averageFirstTryAccuracy: row.accuracy!,
      })),
      weakKeys,
      empty: summary.attempts === 0,
    };
  }

  async lessons(
    query: Record<string, string>,
    userId: string,
    requestId: string,
  ) {
    const p = page(query, ['courseId', 'cursor', 'limit'], 'progress');
    if (query.courseId) requireUuid(query.courseId);
    const where: Prisma.LessonProgressWhereInput = {
      userId,
      lesson: {
        status: 'PUBLISHED',
        isActive: true,
        course: { status: 'PUBLISHED' },
        ...(query.courseId ? { courseId: query.courseId } : {}),
      },
    };
    if (
      p.cursor &&
      !(await this.prisma.lessonProgress.findFirst({
        where: { ...where, lessonId: p.cursor },
      }))
    )
      bad('Invalid cursor');
    const rows = await this.prisma.lessonProgress.findMany({
      where,
      orderBy: [{ lesson: { courseOrdinal: 'asc' } }, { lessonId: 'asc' }],
      take: p.limit + 1,
      ...(p.cursor
        ? {
            cursor: { userId_lessonId: { userId, lessonId: p.cursor } },
            skip: 1,
          }
        : {}),
      include: {
        lesson: {
          select: { title: true, courseId: true, courseOrdinal: true },
        },
      },
    });
    const hasMore = rows.length > p.limit;
    const items = rows.slice(0, p.limit).map((row) => ({
      lessonId: row.lessonId,
      courseId: row.lesson.courseId,
      title: row.lesson.title,
      courseOrdinal: row.lesson.courseOrdinal,
      bestScore: row.bestScore,
      bestStars: row.bestStars,
      bestWpm: row.bestWpm?.toNumber() ?? null,
      bestAttemptId: row.bestAttemptId,
      passedAt: row.passedAt?.toISOString() ?? null,
      attemptsCount: row.attemptsCount,
    }));
    return {
      data: { items },
      meta: {
        requestId,
        hasMore,
        nextCursor: hasMore ? p.next(rows[p.limit - 1].lessonId) : null,
      },
    };
  }
}
