import { useEffect, useState } from 'react';
import {
  TbArrowLeft,
  TbArrowRight,
  TbFish,
  TbRotateClockwise,
} from 'react-icons/tb';
import { Link, useParams } from 'react-router';
import { apiMessage } from '../auth/auth-api';
import { CountUp, TappoAvatar } from '../cat-house/TappoAvatar';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeading } from '../components/ui/PageHeading';
import { getLessons, type Lesson } from '../lessons/lessons-api';
import { useStatusLabel, useT } from '../Locale';
import {
  deviceSupported,
  isTemplate,
  readStored,
  saveAttempt,
} from './PracticePages';
import {
  getAttempt,
  startAttempt,
  type AttemptRead,
  type Result,
} from './practice-api';

function ResultView({
  result,
  showScore,
}: {
  result: Result;
  showScore: boolean;
}) {
  const t = useT();
  return (
    <div className="result-grid">
      <p>
        <strong className="font-mono-typing">
          {result.effectiveWpm ?? '—'}
        </strong>
        <span>{t('officialWpm')}</span>
      </p>
      <p>
        <strong className="font-mono-typing">
          {result.firstTryAccuracy === null
            ? '—'
            : `${result.firstTryAccuracy}%`}
        </strong>
        <span>{t('firstAccuracy')}</span>
      </p>
      {showScore && result.score !== null && (
        <p>
          <strong className="font-mono-typing">{result.score}</strong>
          <span>{t('score')}</span>
        </p>
      )}
      {result.stars !== null && (
        <p>
          <strong className="font-mono-typing">{result.stars}/5</strong>
          <span>{t('stars')}</span>
        </p>
      )}
      <p>
        <strong>{result.verified ? t('verified') : t('unverified')}</strong>
        <span>{t('status')}</span>
      </p>
    </div>
  );
}

export function ResultPage({ avatarUrl }: { avatarUrl?: string | null }) {
  const t = useT();
  const statusLabel = useStatusLabel();
  const { attemptId = '' } = useParams();
  const [data, setData] = useState<AttemptRead | null>(null);
  const [nextLesson, setNextLesson] = useState<Lesson | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [startingNext, setStartingNext] = useState(false);
  const stored = readStored(attemptId);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const attempt = await getAttempt(attemptId);
      setData(attempt);
      if (attempt.mode === 'LESSON') {
        void getLessons()
          .then(({ data: list }) => {
            const idx = list.items.findIndex(
              (item) => item.practiceTargetId === attempt.targetId,
            );
            const candidate =
              idx >= 0
                ? list.items
                    .slice(idx + 1)
                    .find((item) => Boolean(item.practiceTargetId))
                : list.items.find(
                    (item) => Boolean(item.practiceTargetId) && !item.best,
                  );
            setNextLesson(candidate ?? null);
          })
          .catch(() => undefined);
      }
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  async function retry() {
    if (!data || !deviceSupported()) return;
    setRetrying(true);
    setError('');
    try {
      const attempt = await startAttempt(data.targetId, data.mode);
      saveAttempt(
        attempt,
        stored?.source ||
          (isTemplate(data.mode)
            ? '/templates'
            : data.mode === 'LESSON'
              ? '/lessons'
              : '/speed-test'),
      );
      window.location.assign(`/practice/${attempt.attemptId}`);
    } catch (cause) {
      setError(apiMessage(cause));
      setRetrying(false);
    }
  }

  async function startNextLesson() {
    if (!nextLesson?.practiceTargetId || !deviceSupported()) return;
    setStartingNext(true);
    setError('');
    try {
      const attempt = await startAttempt(nextLesson.practiceTargetId, 'LESSON');
      saveAttempt(attempt, `/lessons/${nextLesson.id}`);
      window.location.assign(`/practice/${attempt.attemptId}`);
    } catch (cause) {
      setError(apiMessage(cause));
      setStartingNext(false);
    }
  }

  useEffect(() => {
    void load();
  }, [attemptId]);

  const celebrated =
    data?.status === 'COMPLETED' && data.result?.verified ? data.result : null;

  return (
    <section className="page">
      <PageHeading title={t('result')} />
      {loading && <p role="status">{t('loadingResult')}</p>}
      {error && (
        <div className="notice notice-error" role="alert">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {data && !loading && (
        <>
          {celebrated && (
            <Card as="section" className="tappo-result">
              <TappoAvatar avatarUrl={avatarUrl} pose="celebrate" />
              <div>
                <h2>
                  {t(
                    celebrated.passed === false
                      ? 'tappoKeepGoing'
                      : 'tappoComplete',
                  )}
                </h2>
                <dl>
                  {celebrated.scoredCorrectCount != null && (
                    <div>
                      <dt>{t('tappoCorrect')}</dt>
                      <dd className="font-mono-typing">
                        <CountUp
                          key={attemptId + '-typed'}
                          value={celebrated.scoredCorrectCount}
                        />
                      </dd>
                    </div>
                  )}
                  {celebrated.score !== null && (
                    <div>
                      <dt>{t('score')}</dt>
                      <dd className="font-mono-typing">
                        <CountUp
                          key={attemptId + '-score'}
                          value={celebrated.score}
                        />
                      </dd>
                    </div>
                  )}
                </dl>
                {celebrated.fishEarned ? (
                  <Link to="/cat-house" className="tappo-result__reward">
                    <TbFish size={18} aria-hidden="true" />+
                    {celebrated.fishEarned} {t('fish')} · {t('catHouse')}
                  </Link>
                ) : null}
              </div>
            </Card>
          )}
          <p className="muted">
            {t('status')}: <strong>{statusLabel(data.status)}</strong>
          </p>
          {data.result ? (
            <ResultView result={data.result} showScore={!celebrated} />
          ) : (
            <p className="empty-state">{t('noOfficial')}</p>
          )}
          <div className="actions">
            {!data.publicTemplateId && (
              <Button
                type="button"
                variant="outline"
                disabled={retrying || startingNext || !deviceSupported()}
                onClick={() => void retry()}
              >
                <TbRotateClockwise size={17} aria-hidden="true" />
                {retrying ? t('loading') : t('retryPractice')}
              </Button>
            )}

            {data.mode === 'LESSON' && nextLesson && (
              <Button
                type="button"
                variant="accent"
                disabled={startingNext || retrying || !deviceSupported()}
                onClick={() => void startNextLesson()}
              >
                <span>
                  {startingNext
                    ? t('loading')
                    : `${t('nextLesson')}: ${nextLesson.title}`}
                </span>
                <TbArrowRight size={17} aria-hidden="true" />
              </Button>
            )}

            {data.mode === 'LESSON' && (
              <Button variant="ghost" asChild>
                <Link to="/lessons">
                  <TbArrowLeft size={17} aria-hidden="true" />
                  {t('backToLessons')}
                </Link>
              </Button>
            )}

            {data.publicTemplateId ? (
              <Link
                to={`/explore/${encodeURIComponent(data.publicTemplateId)}`}
              >
                {t('explore')}
              </Link>
            ) : isTemplate(data.mode) ? (
              <Link to={stored?.source || '/templates'}>
                {t('myTemplates')}
              </Link>
            ) : (
              <Link to="/history">{t('history')}</Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}
