import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { isUUID } from 'class-validator';
import { filter, map, merge, of, Subject, takeUntil, timer } from 'rxjs';
import type { Prisma } from '../generated/prisma/client';
import { recordRaceFish } from '../cat-house/cat-house.service';
import { PrismaService } from '../persistence/prisma.service';
import { settleDuelRating } from './duel-rating';
import { raceLanguage, raceTexts } from './duel-banks';
import {
  COUNTDOWN_MS,
  integer,
  invalid,
  LOBBY_MS,
  QUEUE_MS,
  QUICK_SETTINGS,
  record,
  roomSettings,
  roundTexts,
  roundTiming,
  scoreProof,
  standings,
} from './duel-rules';

const includeMatch = {
  players: {
    orderBy: { seat: 'asc' },
    include: {
      user: { select: { username: true, displayName: true, status: true } },
      scores: true,
    },
  },
} satisfies Prisma.DuelMatchInclude;
type Match = Prisma.DuelMatchGetPayload<{ include: typeof includeMatch }>;
type Progress = {
  matchId: string;
  playerId: string;
  round: number;
  correct: number;
  total?: number;
};
type Update = { recipients: string[]; progress?: Progress };
const conflict = (message: string) =>
  new ConflictException({ code: 'DUEL_CONFLICT', message });
const missing = () =>
  new NotFoundException({
    code: 'DUEL_NOT_FOUND',
    message: 'Duel room not found',
  });
const RACE_EXPIRY_MS = 15 * 60_000;

@Injectable()
export class DuelsService implements OnModuleInit, OnModuleDestroy {
  private readonly updates = new Subject<Update>();
  private readonly lastProgress = new Map<string, number>();
  private readonly logger = new Logger(DuelsService.name);
  private ratingTimer?: ReturnType<typeof setInterval>;
  private ratingBatch?: Promise<void>;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.ratingTimer = setInterval(() => {
      void this.rateDueMatches().catch(() =>
        this.logger.warn(
          'Duel ratings could not be updated; retrying on the next cycle',
        ),
      );
    }, 5_000);
    this.ratingTimer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.ratingTimer);
    await this.ratingBatch?.catch(() => {});
  }

  private rateDueMatches() {
    if (this.ratingBatch) return this.ratingBatch;
    this.ratingBatch = this.prisma
      .$transaction(
        async (tx) => {
          const now = new Date(Date.now());
          const lock = await tx.$queryRaw<
            { acquired: boolean }[]
          >`SELECT pg_try_advisory_xact_lock(1795204122) AS acquired`;
          if (!lock[0]?.acquired) return;
          const due = await tx.duelMatch.findMany({
            where: {
              roomCode: null,
              scoringVersion: 2,
              ratedAt: null,
              activeUntil: { lte: now },
            },
            orderBy: [{ activeUntil: 'asc' }, { id: 'asc' }],
            select: { id: true },
            take: 20,
          });
          for (const { id } of due) {
            await tx.$queryRaw`SELECT id FROM duel_matches WHERE id = ${id}::uuid FOR UPDATE`;
            const match = await tx.duelMatch.findUnique({
              where: { id },
              include: includeMatch,
            });
            if (!match || match.ratedAt) continue;
            await settleDuelRating(tx, match);
            await tx.duelMatch.update({
              where: { id },
              data: { ratedAt: now },
            });
          }
        },
        { timeout: 15_000 },
      )
      .finally(() => {
        this.ratingBatch = undefined;
      });
    return this.ratingBatch;
  }

  watch(userId: string) {
    return merge(
      of({ data: { type: 'changed' } }),
      timer(20_000, 20_000).pipe(map(() => ({ data: { type: 'ping' } }))),
      this.updates.pipe(
        filter((update) => update.recipients.includes(userId)),
        map(({ progress }) => ({
          data: progress
            ? { type: 'progress', ...progress }
            : { type: 'changed' },
        })),
      ),
    ).pipe(takeUntil(timer(120_000)));
  }

  private active(db: Prisma.TransactionClient, userId: string, now: number) {
    return db.duelMatch.findFirst({
      where: {
        activeUntil: { gt: new Date(now) },
        players: { some: { userId, forfeitRank: null } },
      },
      include: includeMatch,
    });
  }

  private async find(
    db: Prisma.TransactionClient,
    matchId: string,
    userId: string,
  ) {
    const match = await db.duelMatch.findFirst({
      where: { id: matchId, players: { some: { userId } } },
      include: includeMatch,
    });
    if (!match) throw missing();
    return match;
  }

  private snapshot(match: Match, userId: string, now: number) {
    let phase:
      | 'LOBBY'
      | 'EXPIRED'
      | 'COUNTDOWN'
      | 'PLAYING'
      | 'SUBMITTING'
      | 'BREAK'
      | 'FINISHED' = now >= match.activeUntil.getTime() ? 'EXPIRED' : 'LOBBY';
    let round = null;
    let settled = 0;
    if (match.startedAt && match.language) {
      phase =
        match.raceDecided || now >= match.activeUntil.getTime()
          ? 'FINISHED'
          : now < match.startedAt.getTime()
            ? 'COUNTDOWN'
            : 'PLAYING';
    } else if (match.startedAt) {
      phase = 'FINISHED';
      for (let index = 0; index < match.roundCount; index++) {
        const timing = roundTiming(match, index);
        if (now >= timing.submitUntil) {
          settled++;
          continue;
        }
        phase =
          now < timing.startsAt
            ? index === 0
              ? 'COUNTDOWN'
              : 'BREAK'
            : now < timing.endsAt
              ? 'PLAYING'
              : 'SUBMITTING';
        round = {
          number: index + 1,
          ...timing,
          text: now >= timing.startsAt ? match.texts[index] : null,
          submitted: match.players.some(
            (player) =>
              player.userId === userId &&
              player.scores.some((score) => score.round === index + 1),
          ),
        };
        break;
      }
    }
    const players = match.players.map(({ userId: id, ready, user }) => ({
      userId: id,
      ready,
      name: user.displayName || user.username,
    }));
    const scores = standings(
      players.map((player, index) => ({
        ...player,
        scores: match.players[index].scores,
      })),
      settled,
      { room: match.roomCode !== null, legacy: match.scoringVersion === 1 },
    );
    const self = match.players.find((player) => player.userId === userId)!;
    const finishers = match.language
      ? match.players
          .filter((player) => player.finishedAt)
          .sort((a, b) => a.finishedAt!.getTime() - b.finishedAt!.getTime())
      : [];
    const race = match.language
      ? {
          language: match.language,
          startsAt: match.startedAt?.getTime() ?? null,
          endsAt: match.activeUntil.getTime(),
          stage:
            self.forfeitRank === null &&
            self.scores.length < match.roundCount &&
            phase === 'PLAYING'
              ? {
                  number: self.scores.length + 1,
                  text: match.texts[self.scores.length],
                  difficulty: match.difficulties[self.scores.length],
                  startedAt: self.scores.reduce(
                    (latest, score) =>
                      Math.max(latest, score.completedAt?.getTime() ?? 0),
                    match.startedAt!.getTime(),
                  ),
                }
              : null,
          players: match.players.map((player) => ({
            userId: player.userId,
            completedStages: player.scores.length,
            forfeited: player.forfeitRank !== null,
            finishMs:
              player.finishedAt && match.startedAt
                ? player.finishedAt.getTime() - match.startedAt.getTime()
                : null,
            rank: player.finishedAt
              ? finishers.findIndex(
                  (finisher) =>
                    finisher.finishedAt!.getTime() ===
                    player.finishedAt!.getTime(),
                ) + 1
              : (player.forfeitRank ??
                (match.raceDecided ? finishers.length + 1 : null)),
          })),
        }
      : null;
    return {
      id: match.id,
      roomCode: match.roomCode,
      hostId: match.roomCode ? players[0]?.userId : null,
      capacity: match.capacity,
      roundCount: match.roundCount,
      durationSeconds: match.durationSeconds,
      scoringVersion: match.scoringVersion,
      phase,
      round,
      race,
      players,
      ...scores,
      winnerIds:
        phase !== 'FINISHED'
          ? []
          : race
            ? race.players
                .filter((player) => player.rank === 1)
                .map((player) => player.userId)
            : scores.winnerIds,
      rewards:
        match.scoringVersion === 2 &&
        match.roomCode === null &&
        (phase === 'FINISHED' || (race !== null && self.finishedAt !== null))
          ? {
              dailyFish: self.dailyFish,
              rating: self.ratingAfter,
              ratingDelta: self.ratingDelta,
              ratingSettled: match.ratedAt !== null,
            }
          : null,
    };
  }

  async state(userId: string, matchId?: string) {
    const now = Date.now();
    let match = matchId
      ? await this.find(this.prisma, matchId, userId)
      : await this.active(this.prisma, userId, now);
    if (
      match &&
      match.scoringVersion === 2 &&
      match.roomCode === null &&
      !match.ratedAt &&
      match.activeUntil.getTime() <= now
    ) {
      await this.rateDueMatches();
      match = await this.find(this.prisma, match.id, userId);
    }
    const queued =
      !match && (await this.prisma.duelQueue.findUnique({ where: { userId } }));
    const queueExpiresAt = queued ? queued.queuedAt.getTime() + QUEUE_MS : 0;
    return {
      serverNow: Date.now(),
      userId,
      queueExpiresAt: queueExpiresAt > now ? queueExpiresAt : null,
      queueLanguage: queued ? queued.language : null,
      match: match ? this.snapshot(match, userId, now) : null,
    };
  }

  private async schedule(
    db: Prisma.TransactionClient,
    settings: {
      durationSeconds: number;
      roundCount: number;
      language: string | null;
      roomCode?: string | null;
    },
    now: number,
  ) {
    const startedAt = new Date(now + COUNTDOWN_MS);
    if (settings.language) {
      const content = await raceTexts(
        db,
        raceLanguage(settings.language),
        settings.roundCount,
        !settings.roomCode,
      );
      return {
        ...content,
        startedAt,
        activeUntil: new Date(startedAt.getTime() + RACE_EXPIRY_MS),
      };
    }
    return {
      startedAt,
      texts: roundTexts(settings.roundCount, settings.durationSeconds),
      activeUntil: new Date(
        roundTiming({ ...settings, startedAt }, settings.roundCount - 1)
          .submitUntil,
      ),
    };
  }

  async action(userId: string, value: unknown) {
    const input = record(value);
    const committed = await this.prisma.$transaction(async (tx) => {
      // Serialize lobby membership changes and queue pairing across API processes.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1795204121)::text`;
      const now = Date.now();
      const active = await this.active(tx, userId, now);
      const recipients = active?.players.map((player) => player.userId) ?? [
        userId,
      ];
      switch (input.action) {
        case 'cancelSearch':
          await tx.duelQueue.deleteMany({ where: { userId } });
          return { recipients, matchId: active?.id };
        case 'search': {
          if (active) return { recipients, matchId: active.id };
          const language =
            input.language === undefined ? null : raceLanguage(input.language);
          await tx.duelQueue.deleteMany({
            where: { queuedAt: { lte: new Date(now - QUEUE_MS) } },
          });
          const queued = await tx.duelQueue.findUnique({ where: { userId } });
          await tx.duelQueue.upsert({
            where: { userId },
            create: { userId, queuedAt: new Date(now), language },
            update:
              queued?.language === language
                ? {}
                : { language, queuedAt: new Date(now) },
          });
          const opponent = await tx.duelQueue.findFirst({
            where: {
              userId: { not: userId },
              language,
              user: {
                status: 'ACTIVE',
                emailVerifiedAt: { not: null },
                duelPlayers: {
                  none: {
                    forfeitRank: null,
                    match: { activeUntil: { gt: new Date(now) } },
                  },
                },
              },
            },
            orderBy: [{ queuedAt: 'asc' }, { userId: 'asc' }],
          });
          if (!opponent) return { recipients };
          const ids = [opponent.userId, userId];
          const match = await tx.duelMatch.create({
            data: {
              ...QUICK_SETTINGS,
              language,
              ...(await this.schedule(
                tx,
                { ...QUICK_SETTINGS, language },
                now,
              )),
              players: {
                create: ids.map((id, index) => ({
                  userId: id,
                  seat: index + 1,
                  ready: true,
                })),
              },
            },
          });
          await tx.duelQueue.deleteMany({ where: { userId: { in: ids } } });
          return { recipients: ids, matchId: match.id };
        }
        case 'create': {
          if (active) throw conflict('Leave your current lobby first');
          const language =
            input.language === undefined ? null : raceLanguage(input.language);
          const settings = roomSettings(
            language ? { ...input, durationSeconds: 60 } : input,
          );
          const match = await tx.duelMatch.create({
            data: {
              ...settings,
              language,
              roomCode: randomBytes(5).toString('hex').toUpperCase(),
              activeUntil: new Date(now + LOBBY_MS),
              players: { create: { userId, seat: 1 } },
            },
          });
          await tx.duelQueue.deleteMany({ where: { userId } });
          return { recipients, matchId: match.id };
        }
        case 'join': {
          if (
            typeof input.roomCode !== 'string' ||
            !/^[0-9a-f]{10}$/i.test(input.roomCode)
          )
            throw invalid();
          const code = input.roomCode.toUpperCase();
          if (active?.roomCode === code)
            return { recipients, matchId: active.id };
          if (active) throw conflict('Leave your current lobby first');
          const match = await tx.duelMatch.findUnique({
            where: { roomCode: code },
            include: includeMatch,
          });
          if (!match || match.activeUntil.getTime() <= now) throw missing();
          if (match.startedAt || match.players.length >= match.capacity)
            throw conflict('This room is full or already started');
          await tx.duelPlayer.create({
            data: {
              matchId: match.id,
              userId,
              seat: (match.players.at(-1)?.seat ?? 0) + 1,
            },
          });
          await tx.duelQueue.deleteMany({ where: { userId } });
          return {
            recipients: [
              userId,
              ...match.players.map((player) => player.userId),
            ],
            matchId: match.id,
          };
        }
        case 'ready':
        case 'configure':
        case 'start':
        case 'leave': {
          if (
            input.action === 'leave' &&
            (!active || active.id !== input.matchId || active.startedAt)
          )
            return this.leaveRace(tx, userId, input.matchId);
          if (!active || active.id !== input.matchId || active.startedAt)
            throw conflict('Lobby is no longer open');
          const key = { matchId_userId: { matchId: active.id, userId } };
          if (input.action === 'leave') {
            await tx.duelPlayer.delete({ where: key });
            if (active.players.length === 1)
              await tx.duelMatch.delete({ where: { id: active.id } });
            return { recipients };
          }
          if (input.action === 'ready') {
            if (typeof input.ready !== 'boolean') throw invalid();
            await tx.duelPlayer.update({
              where: key,
              data: { ready: input.ready },
            });
          } else {
            if (active.players[0].userId !== userId)
              throw conflict('Only the host can do that');
            if (input.action === 'configure') {
              const language = active.language
                ? raceLanguage(input.language ?? active.language)
                : null;
              const settings = roomSettings(
                language ? { ...input, durationSeconds: 60 } : input,
              );
              if (settings.capacity < active.players.length)
                throw conflict('Capacity is below the current player count');
              await tx.duelMatch.update({
                where: { id: active.id },
                data: { ...settings, language },
              });
              await tx.duelPlayer.updateMany({
                where: { matchId: active.id },
                data: { ready: false },
              });
            } else {
              if (
                active.players.length < 2 ||
                active.players.some(
                  (player) => !player.ready || player.user.status !== 'ACTIVE',
                )
              )
                throw conflict('At least two active players must be ready');
              await tx.duelMatch.update({
                where: { id: active.id },
                data: await this.schedule(tx, active, now),
              });
            }
          }
          return { recipients, matchId: active.id };
        }
        default:
          throw invalid();
      }
    });
    this.updates.next({ recipients: committed.recipients });
    return this.state(userId, committed.matchId);
  }

  private async leaveRace(
    tx: Prisma.TransactionClient,
    userId: string,
    matchId: unknown,
  ) {
    if (typeof matchId !== 'string' || !isUUID(matchId)) throw invalid();
    await tx.$queryRaw`SELECT id FROM duel_matches WHERE id = ${matchId}::uuid FOR UPDATE`;
    const match = await this.find(tx, matchId, userId);
    if (!match.language || !match.startedAt)
      throw conflict('Lobby is no longer open');
    const self = match.players.find((player) => player.userId === userId)!;
    const recipients = match.players.map((player) => player.userId);
    const now = Date.now();
    if (
      self.forfeitRank !== null ||
      match.raceDecided ||
      now >= match.activeUntil.getTime()
    )
      return { recipients, matchId };
    if (self.finishedAt) throw conflict('You already finished the race');
    await tx.duelPlayer.update({
      where: { matchId_userId: { matchId, userId } },
      data: {
        forfeitRank: match.players.filter(
          (player) => player.forfeitRank === null,
        ).length,
      },
    });
    await this.closeDecidedRace(tx, match, userId);
    return { recipients, matchId };
  }

  private async closeDecidedRace(
    tx: Prisma.TransactionClient,
    match: Match,
    resolvedUserId: string,
  ) {
    const racing = match.players.filter(
      (player) =>
        player.userId !== resolvedUserId &&
        player.forfeitRank === null &&
        !player.finishedAt,
    );
    if (racing.length <= 1) {
      await tx.duelMatch.update({
        where: { id: match.id },
        data: {
          raceDecided: true,
          activeUntil: new Date(
            Math.min(Date.now(), match.activeUntil.getTime()),
          ),
        },
      });
    }
  }

  async progress(userId: string, matchId: string, value: unknown) {
    const now = Date.now();
    const last = this.lastProgress.get(userId) ?? 0;
    if (now - last < 450) return;
    this.lastProgress.set(userId, now);
    if (this.lastProgress.size > 500) {
      for (const [id, time] of this.lastProgress)
        if (now - time > 5_000) this.lastProgress.delete(id);
    }
    const input = record(value);
    const round = integer(input.round, 1, 5);
    const match = await this.find(this.prisma, matchId, userId);
    if (!match.startedAt || round > match.roundCount) return;
    if (match.language) {
      const self = match.players.find((player) => player.userId === userId)!;
      if (
        match.raceDecided ||
        self.forfeitRank !== null ||
        now < match.startedAt.getTime() ||
        now >= match.activeUntil.getTime() ||
        round !== self.scores.length + 1
      )
        return;
    } else {
      const { startsAt, endsAt } = roundTiming(match, round - 1);
      if (now < startsAt || now >= endsAt) return;
    }
    const correct = integer(input.correct, 0, match.texts[round - 1].length);
    this.updates.next({
      recipients: match.players.map((player) => player.userId),
      progress: {
        matchId,
        playerId: userId,
        round,
        correct,
        total: match.texts[round - 1].length,
      },
    });
  }

  async finish(userId: string, matchId: string, value: unknown) {
    const now = Date.now();
    const input = record(value);
    const round = integer(input.round, 1, 5);
    const match = await this.find(this.prisma, matchId, userId);
    if (!match.startedAt || round > match.roundCount) throw invalid();
    const key = { matchId, userId, round };
    if (
      match.players
        .find((player) => player.userId === userId)
        ?.scores.some((score) => score.round === round)
    )
      return this.state(userId, matchId);
    if (match.language) {
      await this.finishRaceStage(match, userId, round, input.events, now);
      this.updates.next({
        recipients: match.players.map((player) => player.userId),
      });
      return this.state(userId, matchId);
    }
    const { endsAt, submitUntil } = roundTiming(match, round - 1);
    if (now < endsAt || now >= submitUntil)
      throw conflict('The submission window is closed');
    const score = scoreProof(
      match.texts[round - 1],
      input.events,
      match.durationSeconds * 1_000,
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM duel_matches WHERE id = ${matchId}::uuid FOR UPDATE`;
      if (
        await tx.duelScore.findUnique({ where: { matchId_userId_round: key } })
      )
        return;
      const submittedAt = Date.now();
      if (submittedAt >= submitUntil)
        throw conflict('The submission window is closed');
      await tx.duelScore.create({ data: { ...key, ...score } });
    });
    this.updates.next({
      recipients: match.players.map((player) => player.userId),
    });
    return this.state(userId, matchId);
  }

  private async finishRaceStage(
    match: Match,
    userId: string,
    round: number,
    events: unknown,
    receivedAt: number,
  ) {
    const matchId = match.id;
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM duel_matches WHERE id = ${matchId}::uuid FOR UPDATE`;
      const fresh = await this.find(tx, matchId, userId);
      const self = fresh.players.find((player) => player.userId === userId)!;
      if (self.scores.some((score) => score.round === round)) return;
      const previous = self.scores.find((score) => score.round === round - 1);
      const startsAt =
        previous?.completedAt?.getTime() ?? fresh.startedAt!.getTime();
      if (
        fresh.raceDecided ||
        self.forfeitRank !== null ||
        round !== self.scores.length + 1 ||
        receivedAt < startsAt ||
        Date.now() >= fresh.activeUntil.getTime()
      )
        throw conflict('The race stage is not available');
      const score = scoreProof(
        fresh.texts[round - 1],
        events,
        receivedAt - startsAt + 1_000,
        true,
      );
      const completedAt = new Date(receivedAt);
      await tx.duelScore.create({
        data: { matchId, userId, round, ...score, completedAt },
      });
      if (round === fresh.roundCount) {
        const dailyFish =
          fresh.roomCode === null
            ? await recordRaceFish(tx, userId, completedAt)
            : 0;
        await tx.duelPlayer.update({
          where: { matchId_userId: { matchId, userId } },
          data: { finishedAt: completedAt, dailyFish },
        });
        await this.closeDecidedRace(tx, fresh, userId);
      }
    });
  }
}
