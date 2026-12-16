import { BadRequestException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  generateSpeedText,
  MAX_EVENTS,
  MAX_PROOF_BYTES,
  metrics,
  replayEvents,
  type TypingEvent,
} from '../../../../packages/typing-core/dist/index';
import { SPEED_WORDS } from '../seed/speed-seed';

export const QUICK_SETTINGS = {
  capacity: 2,
  roundCount: 3,
  durationSeconds: 60,
};
export const COUNTDOWN_MS = 4_000;
export const SUBMIT_MS = 6_000;
export const INTERMISSION_MS = 10_000;
export const QUEUE_MS = 90_000;
export const LOBBY_MS = 30 * 60_000;
export const PLACEMENT_MATCHES = 5;

export function eloChange(
  rating: number,
  opponentRating: number,
  result: 0 | 0.5 | 1,
) {
  const expected = 1 / (1 + 10 ** ((opponentRating - rating) / 400));
  const change = 24 * (result - expected);
  return Math.sign(change) * Math.round(Math.abs(change));
}

export function invalid(message = 'Invalid duel request') {
  return new BadRequestException({ code: 'DUEL_INVALID', message });
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw invalid();
  return value as Record<string, unknown>;
}

export function integer(value: unknown, min: number, max: number) {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw invalid();
  return value;
}

export function roomSettings(input: Record<string, unknown>) {
  const { capacity, roundCount, durationSeconds } = input;
  if (![30, 60, 90, 120].includes(durationSeconds as number)) throw invalid();
  return {
    capacity: integer(capacity, 2, 6),
    roundCount: integer(roundCount, 1, 5),
    durationSeconds: durationSeconds as number,
  };
}

type Schedule = {
  startedAt: Date | null;
  durationSeconds: number;
  roundCount: number;
};

export function roundTiming(match: Schedule, index: number) {
  const duration = match.durationSeconds * 1_000;
  const startsAt =
    match.startedAt!.getTime() + index * (duration + INTERMISSION_MS);
  const endsAt = startsAt + duration;
  return { startsAt, endsAt, submitUntil: endsAt + SUBMIT_MS };
}

export function roundTexts(roundCount: number, durationSeconds: number) {
  return Array.from({ length: roundCount }, () =>
    generateSpeedText(
      [...SPEED_WORDS],
      randomInt(1, 0x100000000),
      durationSeconds * 8,
      false,
      false,
    ),
  );
}

export function scoreProof(
  text: string,
  value: unknown,
  durationMs: number,
  complete = false,
) {
  if (
    !Array.isArray(value) ||
    value.length > MAX_EVENTS ||
    Buffer.byteLength(JSON.stringify(value)) > MAX_PROOF_BYTES
  )
    throw invalid('Invalid typing proof');
  let previousTime = -1;
  const events = value.map((item): TypingEvent => {
    const input = record(item);
    const activeTimeMs = integer(input.activeTimeMs, 0, durationMs);
    if (activeTimeMs <= previousTime) throw invalid('Invalid event timing');
    previousTime = activeTimeMs;
    const seq = integer(input.seq, 1, MAX_EVENTS);
    if (
      input.kind === 'INSERT' &&
      typeof input.char === 'string' &&
      input.char.length === 1
    )
      return { seq, activeTimeMs, kind: 'INSERT', char: input.char };
    if (input.kind === 'BACKSPACE' && input.char === undefined)
      return { seq, activeTimeMs, kind: 'BACKSPACE' };
    throw invalid('Invalid typing event');
  });
  try {
    const result = metrics(replayEvents(text, events));
    if (complete && !result.completed)
      throw invalid('Correct every character before finishing');
    return {
      correct: result.scoredCorrectCount,
      accuracy: Math.round(result.firstTryAccuracy * 100),
    };
  } catch {
    throw invalid('Invalid typing proof');
  }
}

export function standings(
  players: {
    userId: string;
    name: string;
    scores: { round: number; correct: number; accuracy: number }[];
  }[],
  settledRounds: number,
  { room = false, legacy = false } = {},
) {
  const totals = players.map(({ userId, name }) => ({
    userId,
    name,
    wins: 0,
    correct: 0,
    played: 0,
    points: 0,
    rank: 0,
  }));
  const rounds = Array.from({ length: settledRounds }, (_, index) => {
    const number = index + 1;
    const results = players.map((player) => {
      const score = player.scores.find((entry) => entry.round === number);
      return {
        userId: player.userId,
        name: player.name,
        points: 0,
        score: score
          ? { correct: score.correct, accuracy: score.accuracy / 100 }
          : null,
      };
    });
    const ranked = results
      .filter((entry) => (entry.score?.correct ?? 0) > 0)
      .sort(
        (a, b) =>
          b.score!.correct - a.score!.correct ||
          b.score!.accuracy - a.score!.accuracy,
      );
    const best = ranked[0]?.score;
    let winners =
      best && best.correct > 0
        ? ranked.filter(
            ({ score }) =>
              score!.correct === best.correct &&
              score!.accuracy === best.accuracy,
          )
        : [];
    if (!room && !legacy && winners.length !== 1) winners = [];
    if (room && !legacy) {
      let start = 0;
      while (start < ranked.length) {
        let end = start + 1;
        const score = ranked[start].score!;
        while (
          end < ranked.length &&
          ranked[end].score!.correct === score.correct &&
          ranked[end].score!.accuracy === score.accuracy
        )
          end++;
        const points = players.length - 1 - (start + end - 1) / 2;
        ranked.slice(start, end).forEach((entry) => {
          entry.points = points;
        });
        start = end;
      }
    } else {
      winners.forEach((entry) => {
        entry.points = 1;
      });
    }
    for (const [playerIndex, entry] of results.entries()) {
      const total = totals[playerIndex];
      total.correct += entry.score?.correct ?? 0;
      total.played += Number(entry.score !== null);
      total.wins += Number(winners.includes(entry));
      total.points += entry.points;
    }
    return {
      number,
      results,
      winnerIds: winners.map((winner) => winner.userId),
    };
  });
  const compare = (a: (typeof totals)[number], b: (typeof totals)[number]) =>
    b.points - a.points || (legacy ? b.correct - a.correct : 0);
  totals.sort(compare);
  totals.forEach((total, index) => {
    const previous = totals[index - 1];
    total.rank =
      previous && compare(previous, total) === 0 ? previous.rank : index + 1;
  });
  const hasResult = totals.some((total) =>
    legacy ? total.wins > 0 : total.correct > 0,
  );
  return {
    rounds,
    totals,
    winnerIds: hasResult
      ? totals.filter((total) => total.rank === 1).map((total) => total.userId)
      : [],
  };
}
