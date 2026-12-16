import type { Prisma } from '../generated/prisma/client';
import { activityDayKey } from '../cat-house/cat-house.service';
import { eloChange, standings } from './duel-rules';

type RatingMatch = {
  id: string;
  language: string | null;
  raceDecided: boolean;
  activeUntil: Date;
  roundCount: number;
  players: {
    userId: string;
    finishedAt: Date | null;
    forfeitRank: number | null;
    user: { status: string };
    scores: { round: number; correct: number; accuracy: number }[];
  }[];
};

export async function settleDuelRating(
  tx: Prisma.TransactionClient,
  match: RatingMatch,
) {
  const [a, b] = match.players;
  if (
    !a ||
    !b ||
    match.players.length !== 2 ||
    match.players.some(({ user }) => user.status !== 'ACTIVE')
  )
    return;
  if (!match.language || !match.raceDecided) {
    if (
      match.players.some(
        ({ scores }) =>
          scores.length !== match.roundCount ||
          scores.some((score) => score.correct === 0),
      ) ||
      (match.language && (!a.finishedAt || !b.finishedAt))
    )
      return;
  }

  const day = new Date(`${activityDayKey(match.activeUntil)}T00:00:00+07:00`);
  const repeats = await tx.duelMatch.count({
    where: {
      roomCode: null,
      language: match.language,
      activeUntil: { gte: day, lt: new Date(day.getTime() + 86_400_000) },
      players: { some: { userId: a.userId, ratingAfter: { not: null } } },
      AND: {
        players: { some: { userId: b.userId, ratingAfter: { not: null } } },
      },
    },
  });
  if (repeats >= 2) return;

  let winnerIds: string[];
  if (match.language) {
    if (a.forfeitRank !== null) winnerIds = [b.userId];
    else if (b.forfeitRank !== null) winnerIds = [a.userId];
    else {
      const aTime = a.finishedAt?.getTime() ?? Infinity;
      const bTime = b.finishedAt?.getTime() ?? Infinity;
      winnerIds = aTime === bTime ? [] : [aTime < bTime ? a.userId : b.userId];
    }
  } else {
    winnerIds = standings(
      match.players.map((player) => ({ ...player, name: '' })),
      match.roundCount,
    ).winnerIds;
  }
  const where = { userId: { in: [a.userId, b.userId] } };
  const ratings = match.language
    ? await tx.duelRaceRating.findMany({
        where: { ...where, language: match.language },
      })
    : await tx.duelRating.findMany({ where });
  const aRating =
    ratings.find((row) => row.userId === a.userId)?.rating ?? 1000;
  const bRating =
    ratings.find((row) => row.userId === b.userId)?.rating ?? 1000;
  const result =
    winnerIds.length !== 1 ? 0.5 : winnerIds[0] === a.userId ? 1 : 0;
  const change = eloChange(aRating, bRating, result);
  for (const { userId, ratingAfter, ratingDelta } of [
    { userId: a.userId, ratingAfter: aRating + change, ratingDelta: change },
    { userId: b.userId, ratingAfter: bRating - change, ratingDelta: -change },
  ]) {
    const create = { userId, rating: ratingAfter, matches: 1 };
    const update = { rating: ratingAfter, matches: { increment: 1 } };
    if (match.language) {
      const language = match.language;
      await tx.duelRaceRating.upsert({
        where: { userId_language: { userId, language } },
        create: { ...create, language },
        update,
      });
    } else {
      await tx.duelRating.upsert({ where: { userId }, create, update });
    }
    await tx.duelPlayer.update({
      where: { matchId_userId: { matchId: match.id, userId } },
      data: { ratingAfter, ratingDelta },
    });
  }
}
