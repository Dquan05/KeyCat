import { BadRequestException, Injectable } from '@nestjs/common';
import { page, requireUuid } from '../catalog/catalog.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import { approvedSpeedConfig } from '../speed/speed.service';
import { PLACEMENT_MATCHES } from '../duels/duel-rules';

const boards = [
  'LESSONS_TOTAL',
  'SPEED_TEST',
  'CONTRIBUTORS',
  'GAMES_TOTAL',
  'DUELS_RATING',
  'DUELS_RATING_VI',
  'DUELS_RATING_EN',
  'DILIGENCE',
];
const periods = ['all_time', 'weekly', 'monthly'];
const invalid = (message: string) =>
  new BadRequestException({ code: 'INVALID_FILTER', message });

type Row = {
  id: string | null;
  username: string | null;
  rank: bigint | null;
  ownRank: bigint | null;
  ownMetric: Prisma.Decimal | bigint | null;
  metric: Prisma.Decimal | bigint | null;
  stars: bigint | null;
  duration: Prisma.Decimal | null;
  accuracy: Prisma.Decimal | null;
  achievedAt: Date | null;
  publicTemplates: bigint | null;
  missingCursor: boolean;
  updatedAt: Date;
};

function lessons(from: Prisma.Sql) {
  return Prisma.sql`
    SELECT user_id, sum(score) AS metric, sum(stars) AS stars, sum(duration_ms) AS duration,
      NULL::numeric AS accuracy, NULL::timestamptz AS achieved_at, NULL::bigint AS public_templates
    FROM (
      SELECT DISTINCT ON (attempt.user_id, lesson.id) attempt.user_id,
        result.score, result.stars, result.duration_ms
      FROM practice_results result
      JOIN practice_attempts attempt ON attempt.id = result.attempt_id
      JOIN practice_targets target ON target.id = attempt.target_id
      JOIN lessons lesson ON lesson.id = target.lesson_id
      JOIN courses course ON course.id = lesson.course_id
      JOIN users player ON player.id = attempt.user_id
      WHERE result.verified AND result.eligible_for_ranking AND result.score IS NOT NULL
        AND attempt.status = 'COMPLETED' AND attempt.mode = 'LESSON'
        AND lesson.status = 'PUBLISHED' AND lesson.is_active AND course.status = 'PUBLISHED'
        AND player.status = 'ACTIVE' AND player.deleted_at IS NULL
        AND result.finalized_at >= ${from} AND result.finalized_at <= CURRENT_TIMESTAMP
      ORDER BY attempt.user_id, lesson.id, result.score DESC, result.stars DESC NULLS LAST,
        result.duration_ms ASC NULLS LAST, attempt.id
    ) best
    GROUP BY user_id
  `;
}

const allTimeLessons = Prisma.sql`
  SELECT progress.user_id, sum(progress.ranking_score) AS metric,
    sum(progress.ranking_stars) AS stars, sum(progress.best_duration_ms) AS duration,
    NULL::numeric AS accuracy, NULL::timestamptz AS achieved_at, NULL::bigint AS public_templates
  FROM lesson_progress progress
  JOIN lessons lesson ON lesson.id = progress.lesson_id
  JOIN courses course ON course.id = lesson.course_id
  JOIN users player ON player.id = progress.user_id
  WHERE progress.ranking_score IS NOT NULL
    AND lesson.status = 'PUBLISHED' AND lesson.is_active AND course.status = 'PUBLISHED'
    AND player.status = 'ACTIVE' AND player.deleted_at IS NULL
  GROUP BY progress.user_id`;

const duelRatings = Prisma.sql`
  SELECT rating.user_id, rating.rating AS metric, NULL::bigint AS stars,
    NULL::numeric AS duration, NULL::numeric AS accuracy,
    NULL::timestamptz AS achieved_at, NULL::bigint AS public_templates
  FROM duel_ratings rating
  JOIN users player ON player.id = rating.user_id
  WHERE rating.matches >= ${PLACEMENT_MATCHES}
    AND player.status = 'ACTIVE' AND player.email_verified_at IS NOT NULL AND player.deleted_at IS NULL`;

function raceRatings(language: string) {
  return Prisma.sql`
    SELECT rating.user_id, rating.rating AS metric, NULL::bigint AS stars,
      NULL::numeric AS duration, NULL::numeric AS accuracy,
      NULL::timestamptz AS achieved_at, NULL::bigint AS public_templates
    FROM duel_race_ratings rating JOIN users player ON player.id = rating.user_id
    WHERE rating.language = ${language} AND rating.matches >= ${PLACEMENT_MATCHES}
      AND player.status = 'ACTIVE' AND player.email_verified_at IS NOT NULL AND player.deleted_at IS NULL`;
}

function diligence(from: Prisma.Sql) {
  return Prisma.sql`
    SELECT user_id, sum(stars) AS metric, NULL::bigint AS stars,
      NULL::numeric AS duration, NULL::numeric AS accuracy,
      NULL::timestamptz AS achieved_at, NULL::bigint AS public_templates
    FROM (
      SELECT attempt.user_id, target.lesson_id, max(result.stars) AS stars
      FROM practice_results result
      JOIN practice_attempts attempt ON attempt.id = result.attempt_id
      JOIN practice_targets target ON target.id = attempt.target_id
      JOIN users player ON player.id = attempt.user_id
      WHERE result.verified AND result.stars > 0 AND target.lesson_id IS NOT NULL
        AND attempt.status = 'COMPLETED' AND attempt.mode = 'LESSON'
        AND result.finalized_at BETWEEN ${from} AND CURRENT_TIMESTAMP
        AND player.status = 'ACTIVE' AND player.deleted_at IS NULL
      GROUP BY attempt.user_id, target.lesson_id
    ) best GROUP BY user_id`;
}

function speed(from: Prisma.Sql, comparisonGroup: string) {
  return Prisma.sql`
    SELECT DISTINCT ON (attempt.user_id) attempt.user_id, result.effective_wpm AS metric,
      NULL::bigint AS stars, NULL::numeric AS duration, result.first_try_accuracy AS accuracy,
      result.finalized_at AS achieved_at, NULL::bigint AS public_templates
    FROM practice_results result
    JOIN practice_attempts attempt ON attempt.id = result.attempt_id
    JOIN practice_targets target ON target.id = attempt.target_id
    JOIN users player ON player.id = attempt.user_id
    WHERE result.verified AND result.eligible_for_ranking AND result.effective_wpm IS NOT NULL
      AND target.kind = 'SPEED_TEST' AND attempt.mode IN ('SPEED_TIME', 'SPEED_WORDS')
      AND attempt.status = 'COMPLETED'
      AND player.status = 'ACTIVE' AND player.deleted_at IS NULL
      AND result.metric_json->>'comparisonGroup' = ${comparisonGroup}
      AND result.finalized_at >= ${from} AND result.finalized_at <= CURRENT_TIMESTAMP
    ORDER BY attempt.user_id, result.effective_wpm DESC, result.first_try_accuracy DESC NULLS LAST,
      result.finalized_at ASC, attempt.id
  `;
}

function contributors(from: Prisma.Sql) {
  return Prisma.sql`
    WITH published AS (
      SELECT template.id, template.creator_id
      FROM custom_templates template
      JOIN practice_targets target ON target.custom_template_id = template.id
      JOIN users author ON author.id = template.creator_id
      WHERE template.visibility = 'PUBLIC' AND template.status NOT IN ('ARCHIVED', 'HIDDEN')
        AND target.published_template_version_id IS NOT NULL
        AND author.status = 'ACTIVE' AND author.deleted_at IS NULL
    ), totals AS (
      SELECT creator_id, count(*) AS public_templates FROM published GROUP BY creator_id
    )
    SELECT template.creator_id AS user_id, count(DISTINCT event.user_id) AS metric,
      NULL::bigint AS stars, NULL::numeric AS duration, NULL::numeric AS accuracy,
      NULL::timestamptz AS achieved_at, totals.public_templates
    FROM published template
    JOIN totals ON totals.creator_id = template.creator_id
    JOIN template_play_events event ON event.template_id = template.id
    JOIN practice_results result ON result.attempt_id = event.attempt_id
    JOIN users player ON player.id = event.user_id
    WHERE event.event_type = 'COMPLETED' AND result.verified
      AND event.user_id <> template.creator_id
      AND player.status = 'ACTIVE' AND player.email_verified_at IS NOT NULL AND player.deleted_at IS NULL
      AND result.finalized_at >= ${from} AND result.finalized_at <= CURRENT_TIMESTAMP
    GROUP BY template.creator_id, totals.public_templates
  `;
}

@Injectable()
export class LeaderboardsService {
  constructor(private readonly db: PrismaService) {}

  async list(
    query: Record<string, string>,
    requestId: string,
    userId: string | null,
  ) {
    const { boardKey, period = 'all_time', speedConfigId } = query;
    const paging = page(
      query,
      ['boardKey', 'period', 'speedConfigId', 'cursor', 'limit'],
      'leaderboards',
    );
    if (!boards.includes(boardKey) || !periods.includes(period))
      throw invalid('Invalid leaderboard or period');
    if (boardKey.startsWith('DUELS_RATING') && period !== 'all_time')
      throw invalid('Duel Elo is an all-time leaderboard');
    if (
      (boardKey === 'SPEED_TEST') !== Boolean(speedConfigId) ||
      (boardKey !== 'SPEED_TEST' && speedConfigId !== undefined)
    )
      throw invalid('A speed configuration is required for Speed Test only');

    const scope = { period, ...(speedConfigId && { speedConfigId }) };
    const meta = { requestId, hasMore: false, nextCursor: null };
    if (boardKey === 'GAMES_TOTAL') {
      if (paging.cursor) throw invalid('Invalid cursor');
      return {
        data: {
          boardKey,
          scope,
          status: 'COMING_SOON',
          items: [],
          myRank: null,
          myMetric: null,
          updatedAt: new Date(),
        },
        meta,
      };
    }

    const from =
      period === 'all_time'
        ? Prisma.sql`'-infinity'::timestamptz`
        : Prisma.sql`date_trunc(${period === 'weekly' ? 'week' : 'month'}, CURRENT_TIMESTAMP, 'Asia/Ho_Chi_Minh')`;
    let scores = period === 'all_time' ? allTimeLessons : lessons(from);
    let order = Prisma.sql`metric DESC, stars DESC NULLS LAST, duration ASC NULLS LAST`;
    if (boardKey.startsWith('DUELS_RATING') || boardKey === 'DILIGENCE') {
      scores =
        boardKey === 'DILIGENCE'
          ? diligence(from)
          : boardKey === 'DUELS_RATING'
            ? duelRatings
            : raceRatings(boardKey === 'DUELS_RATING_VI' ? 'vi' : 'en');
      order = Prisma.sql`metric DESC`;
    }
    if (boardKey === 'CONTRIBUTORS') {
      scores = contributors(from);
      order = Prisma.sql`metric DESC, public_templates DESC`;
    }
    if (speedConfigId) {
      requireUuid(speedConfigId);
      const config = await this.db.speedTestConfig.findFirst({
        where: { id: speedConfigId, status: 'PUBLISHED' },
        include: { practiceTarget: true },
      });
      if (
        !config ||
        !config.practiceTarget?.currentContentVersionId ||
        !approvedSpeedConfig(config)
      )
        throw invalid('Invalid speed configuration');
      const preset =
        config.mode === 'TIME' ? config.timeLimitSec : config.wordTarget;
      scores = speed(
        from,
        [
          config.mode,
          preset,
          Number(config.punctuationEnabled),
          Number(config.numbersEnabled),
          config.wordPoolVersion,
        ].join(':'),
      );
      order = Prisma.sql`metric DESC, accuracy DESC NULLS LAST, achieved_at ASC`;
    }
    const cursor = paging.cursor ?? null;
    const rows = await this.db.$queryRaw<Row[]>`
      WITH scores AS (${scores}), ranked AS (
        SELECT *, rank() OVER (ORDER BY ${order}) AS rank,
          row_number() OVER (ORDER BY ${order}, user_id) AS position
        FROM scores
      ), anchor AS (
        SELECT position FROM ranked WHERE user_id = ${cursor}::uuid
      ), personal AS (
        SELECT rank, metric FROM ranked WHERE user_id = ${userId}::uuid
      )
      SELECT selected.*, player.username, personal.rank AS "ownRank", personal.metric AS "ownMetric", CURRENT_TIMESTAMP AS "updatedAt",
        (${cursor}::uuid IS NOT NULL AND anchor.position IS NULL) AS "missingCursor"
      FROM (SELECT 1) input
      LEFT JOIN anchor ON true
      LEFT JOIN personal ON true
      LEFT JOIN LATERAL (
        SELECT user_id AS id, rank, metric, stars, duration, accuracy, position,
          achieved_at AS "achievedAt", public_templates AS "publicTemplates"
        FROM ranked WHERE ${cursor}::uuid IS NULL OR position > anchor.position
        ORDER BY position LIMIT ${paging.limit + 1}
      ) selected ON true
      LEFT JOIN users player ON player.id = selected.id
      ORDER BY selected.position
    `;
    if (rows[0]?.missingCursor) throw invalid('Invalid cursor');
    const hasMore = rows.length > paging.limit;
    const items = rows.slice(0, paging.limit).flatMap((row) =>
      row.id
        ? [
            {
              rank: Number(row.rank),
              user: { id: row.id, username: row.username! },
              metric: Number(row.metric),
              ...(boardKey === 'LESSONS_TOTAL' && {
                score: Number(row.metric),
                stars: Number(row.stars),
                durationMs: Number(row.duration),
              }),
              ...(boardKey === 'SPEED_TEST' && {
                effectiveWpm: Number(row.metric),
                firstTryAccuracy:
                  row.accuracy === null ? null : Number(row.accuracy),
                achievedAt: row.achievedAt,
              }),
              ...(boardKey === 'CONTRIBUTORS' && {
                contributors: Number(row.metric),
                publicTemplates: Number(row.publicTemplates),
              }),
            },
          ]
        : [],
    );
    const ownRank = rows[0]?.ownRank;
    const ownMetric = rows[0]?.ownMetric;
    return {
      data: {
        boardKey,
        scope,
        status: 'AVAILABLE',
        items,
        myRank: ownRank == null ? null : Number(ownRank),
        myMetric: ownMetric == null ? null : Number(ownMetric),
        updatedAt: rows[0]?.updatedAt,
      },
      meta: {
        ...meta,
        hasMore,
        nextCursor: hasMore ? paging.next(items.at(-1)!.user.id) : null,
      },
    };
  }
}
