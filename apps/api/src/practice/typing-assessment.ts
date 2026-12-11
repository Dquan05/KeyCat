import type {
  Metrics,
  TypingState,
} from '../../../../packages/typing-core/dist/index';
import { Prisma } from '../generated/prisma/client';

export const ASSESSMENT_SCORING_VERSION = 'assessment-v1';

type Summary = {
  completedAt: string;
  effectiveWpm: number;
  firstTryAccuracy: number;
  durationMs: number;
  correctCharacters: number;
  keyErrors: { key: string; attempts: number; mistakes: number }[];
};

export function assessmentSummary(
  calculated: Metrics,
  replay: TypingState,
  completedAt: Date,
): Summary {
  const counts = new Map<
    string,
    { key: string; attempts: number; mistakes: number }
  >();
  replay.firstTry.forEach((correct, index) => {
    if (correct === null) return;
    const key = replay.text[index];
    const count = counts.get(key) ?? { key, attempts: 0, mistakes: 0 };
    count.attempts++;
    count.mistakes += Number(!correct);
    counts.set(key, count);
  });
  return {
    completedAt: completedAt.toISOString(),
    effectiveWpm: calculated.effectiveWpm,
    firstTryAccuracy: calculated.firstTryAccuracy,
    durationMs: calculated.durationMs,
    correctCharacters: calculated.scoredCorrectCount,
    keyErrors: [...counts.values()].filter(({ attempts }) => attempts >= 5),
  };
}

export async function recordAssessment(
  tx: Prisma.TransactionClient,
  userId: string,
  targetId: string,
  testVersionId: string,
  summary: Summary,
) {
  const [target] = await tx.$queryRaw<{ versionId: string | null }[]>`
    SELECT current_content_version_id AS "versionId" FROM practice_targets
    WHERE id = ${targetId}::uuid AND kind = 'ASSESSMENT' FOR SHARE
  `;
  if (target?.versionId !== testVersionId) return false;

  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  const previous = await tx.typingAssessment.findUnique({ where: { userId } });
  const prior =
    previous?.testVersionId === testVersionId &&
    previous.scoringVersion === ASSESSMENT_SCORING_VERSION
      ? previous
      : null;
  const priorLatest = prior?.latest as Summary | undefined;
  const latest =
    priorLatest && priorLatest.completedAt > summary.completedAt
      ? priorLatest
      : summary;
  const incumbent = prior?.best ? (prior.best as Summary) : priorLatest;
  const keepBest =
    incumbent &&
    (incumbent.effectiveWpm > summary.effectiveWpm ||
      (incumbent.effectiveWpm === summary.effectiveWpm &&
        (incumbent.firstTryAccuracy > summary.firstTryAccuracy ||
          (incumbent.firstTryAccuracy === summary.firstTryAccuracy &&
            incumbent.completedAt <= summary.completedAt))));
  const best = keepBest ? incumbent : summary;
  const data = {
    testVersionId,
    scoringVersion: ASSESSMENT_SCORING_VERSION,
    latest,
    best: best && best !== latest ? best : Prisma.DbNull,
  };
  await tx.typingAssessment.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  return true;
}
