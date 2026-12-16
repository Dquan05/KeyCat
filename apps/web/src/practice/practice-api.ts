import { apiRequest } from '../auth/auth-api';

export type Mode =
  | 'LESSON'
  | 'SPEED_TIME'
  | 'SPEED_WORDS'
  | 'TEMPLATE_TEXT'
  | 'TEMPLATE_GAME_CONTENT'
  | 'ASSESSMENT';
export type Result = {
  verified: boolean;
  eligibleForRanking: boolean;
  effectiveWpm: number | null;
  firstTryAccuracy: number | null;
  scoredCorrectCount?: number | null;
  fishEarned?: number;
  dailyFishEarned?: number;
  speedRecordFishEarned?: number;
  score: number | null;
  stars: number | null;
  passed: boolean | null;
  durationMs: number | null;
};
export type Attempt = {
  attemptId: string;
  targetId: string;
  mode: Mode;
  status: string;
  content: { kind: string; text: string };
  configSnapshot: {
    preset?: number;
    speedMode?: 'TIME' | 'WORDS';
    punctuationEnabled?: boolean;
    numbersEnabled?: boolean;
    keyboardLayout: string;
  };
  expiresAt: string;
  publicTemplateId?: string;
};
export type AttemptRead = {
  attemptId: string;
  targetId: string;
  mode: Mode;
  status: string;
  result: Result | null;
  expiresAt: string;
  publicTemplateId?: string | null;
  recorded?: boolean;
};

export type AssessmentResult = {
  completedAt: string;
  effectiveWpm: number;
  firstTryAccuracy: number;
  durationMs: number;
  correctCharacters: number;
  keyErrors: { key: string; attempts: number; mistakes: number }[];
};
export type Assessment = {
  analysisAvailable?: boolean;
  targetId: string;
  testVersionId: string;
  scoringVersion: string;
  latest: AssessmentResult | null;
  best: AssessmentResult | null;
};

export async function getAssessment() {
  return (await apiRequest<Assessment>('/typing-assessment')).data;
}

export async function startAttempt(
  targetId: string,
  mode: Mode,
  publicContentVersionId?: string,
) {
  return (
    await apiRequest<Attempt>('/practice/attempts', {
      method: 'POST',
      body: {
        targetId,
        requestedMode: mode,
        deviceSupported: true,
        ...(publicContentVersionId ? { publicContentVersionId } : {}),
      },
    })
  ).data;
}
export async function getAttempt(id: string) {
  return (
    await apiRequest<AttemptRead>(
      `/practice/attempts/${encodeURIComponent(id)}`,
    )
  ).data;
}
export async function finishAttempt(id: string, body: unknown, key: string) {
  return (
    await apiRequest<AttemptRead>(
      `/practice/attempts/${encodeURIComponent(id)}/finish`,
      {
        method: 'POST',
        body,
        idempotencyKey: key,
      },
    )
  ).data;
}
export async function abandonAttempt(id: string, key: string) {
  return (
    await apiRequest<AttemptRead>(
      `/practice/attempts/${encodeURIComponent(id)}/abandon`,
      {
        method: 'POST',
        body: {},
        idempotencyKey: key,
      },
    )
  ).data;
}
