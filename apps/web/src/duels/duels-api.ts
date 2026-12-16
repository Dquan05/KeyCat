import type { TypingEvent } from '../../../../packages/typing-core/src/index';
import { apiRequest, openApiStream } from '../auth/auth-api';

export type RoomSettings = {
  capacity: number;
  roundCount: number;
  durationSeconds: number;
};
export type RaceLanguage = 'vi' | 'en';
export type RaceStage = {
  number: number;
  text: string;
  difficulty: string;
  startedAt: number;
};
export type DuelRound = {
  number: number;
  startsAt: number;
  endsAt: number;
  submitUntil: number;
  text: string | null;
  submitted: boolean;
};
export type DuelMatch = RoomSettings & {
  id: string;
  roomCode: string | null;
  hostId: string | null;
  scoringVersion: number;
  phase:
    | 'LOBBY'
    | 'EXPIRED'
    | 'COUNTDOWN'
    | 'PLAYING'
    | 'SUBMITTING'
    | 'BREAK'
    | 'FINISHED';
  round: DuelRound | null;
  race: {
    language: RaceLanguage;
    startsAt: number | null;
    endsAt: number;
    stage: RaceStage | null;
    players: {
      userId: string;
      completedStages: number;
      finishMs: number | null;
      rank: number | null;
      forfeited: boolean;
    }[];
  } | null;
  players: { userId: string; name: string; ready: boolean }[];
  totals: {
    userId: string;
    name: string;
    wins: number;
    correct: number;
    played: number;
    points: number;
    rank: number;
  }[];
  rounds: {
    number: number;
    winnerIds: string[];
    results: {
      userId: string;
      name: string;
      points: number;
      score: { correct: number; accuracy: number } | null;
    }[];
  }[];
  winnerIds: string[];
  rewards: {
    dailyFish: number;
    rating: number | null;
    ratingDelta: number | null;
    ratingSettled: boolean;
  } | null;
};
export type DuelState = {
  userId: string;
  serverNow: number;
  queueExpiresAt: number | null;
  queueLanguage: RaceLanguage | null;
  match: DuelMatch | null;
};
export type DuelProgress = {
  type: 'progress';
  matchId: string;
  round: number;
  playerId: string;
  correct: number;
  total?: number;
};
type DuelUpdate = DuelProgress | { type: 'changed' | 'ping' };

export async function duelState(matchId?: string) {
  return (await apiRequest<DuelState>(matchId ? `/duels/${matchId}` : '/duels'))
    .data;
}

export async function duelAction(body: Record<string, unknown>) {
  return (
    await apiRequest<DuelState>('/duels/actions', { method: 'POST', body })
  ).data;
}

export async function sendDuelProgress(
  id: string,
  round: number,
  correct: number,
) {
  await apiRequest(`/duels/${id}/progress`, {
    method: 'POST',
    body: { round, correct },
  });
}

export async function finishDuelRound(
  id: string,
  round: number,
  events: TypingEvent[],
) {
  return (
    await apiRequest<DuelState>(`/duels/${id}/finish`, {
      method: 'POST',
      body: { round, events },
    })
  ).data;
}

export async function watchDuels(
  signal: AbortSignal,
  receive: (update: DuelUpdate) => void,
) {
  const response = await openApiStream('/duels/updates', signal);
  if (!response.ok || !response.body)
    throw new Error('Duel updates unavailable');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += value;
      let boundary = pending.indexOf('\n\n');
      while (boundary >= 0) {
        const event = pending.slice(0, boundary);
        pending = pending.slice(boundary + 2);
        const data = event
          .split('\n')
          .find((line) => line.startsWith('data: '));
        if (data) receive(JSON.parse(data.slice(6)) as DuelUpdate);
        boundary = pending.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}
