import { PageHeading } from '../components/ui/PageHeading';
import { useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { LocaleContext, useT } from '../Locale';
import { apiMessage, type Account } from '../auth/auth-api';
import { deviceSupported, saveAttempt } from './PracticePages';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { AssessmentAdvice } from './AssessmentAdvice';
import {
  getAssessment,
  startAttempt,
  type Assessment,
  type AssessmentResult,
} from './practice-api';

function AssessmentMetrics({
  title,
  result,
}: {
  title: string;
  result: AssessmentResult;
}) {
  const t = useT();
  const language = useContext(LocaleContext);
  const number = new Intl.NumberFormat(language);
  const date = new Intl.DateTimeFormat(language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <Card as="section" className="assessment-metrics">
      <h2>{title}</h2>
      <p>
        <time dateTime={result.completedAt}>
          {date.format(new Date(result.completedAt))}
        </time>
      </p>
      <dl className="result-grid">
        <div>
          <dt>WPM</dt>
          <dd>{number.format(result.effectiveWpm)}</dd>
        </div>
        <div>
          <dt>{t('firstAccuracy')}</dt>
          <dd>{number.format(result.firstTryAccuracy)}%</dd>
        </div>
        <div>
          <dt>{t('duration')}</dt>
          <dd>{number.format(Math.round(result.durationMs / 1000))} s</dd>
        </div>
        <div>
          <dt>{t('assessmentCorrect')}</dt>
          <dd>{number.format(result.correctCharacters)}</dd>
        </div>
      </dl>
    </Card>
  );
}

export function TypingAssessmentPage({ account }: { account: Account }) {
  const t = useT();
  const locale = useContext(LocaleContext);
  const navigate = useNavigate();
  const { state } = useLocation();
  const [profile, setProfile] = useState<Assessment | null>(null);
  const [loadError, setLoadError] = useState('');
  const [startError, setStartError] = useState('');
  const [reload, setReload] = useState(0);
  const [starting, setStarting] = useState(false);
  const supported = deviceSupported();

  useEffect(() => {
    let active = true;
    void getAssessment()
      .then((data) => {
        if (active) setProfile(data);
      })
      .catch((cause: unknown) => {
        if (active) setLoadError(apiMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [reload]);

  async function start() {
    if (!profile || !deviceSupported() || starting) return;
    setStarting(true);
    setStartError('');
    try {
      const attempt = await startAttempt(profile.targetId, 'ASSESSMENT');
      saveAttempt(attempt, '/typing-assessment');
      navigate(`/practice/${attempt.attemptId}`);
    } catch (cause) {
      setStartError(apiMessage(cause));
      setStarting(false);
    }
  }

  return (
    <section className="page narrow">
      <PageHeading
        title={t('assessmentTitle')}
        description={t('assessmentDescription')}
      />
      {state?.assessmentVersionChanged === true && (
        <p className="notice" role="status">
          {t('assessmentVersionChanged')}
        </p>
      )}
      {state?.assessmentExpired === true && (
        <p className="notice" role="status">
          {t('expiredAttempt')}
        </p>
      )}
      {!supported && <p className="notice">{t('unsupported')}</p>}
      {!account.emailVerified && <p className="notice">{t('verifyToStart')}</p>}
      {startError && (
        <p className="notice notice-error" role="alert">
          {startError}
        </p>
      )}
      {loadError ? (
        <div className="notice notice-error" role="alert">
          {loadError}{' '}
          <button
            type="button"
            onClick={() => {
              setLoadError('');
              setReload((value) => value + 1);
            }}
          >
            {t('retry')}
          </button>
        </div>
      ) : profile ? (
        <>
          <div className="actions">
            <Button
              type="button"
              onClick={() => void start()}
              disabled={!supported || !account.emailVerified || starting}
            >
              {starting ? t('loading') : t('assessmentStart')}
            </Button>
          </div>
          {profile.latest ? (
            <AssessmentMetrics
              title={t(
                profile.best ? 'assessmentLatest' : 'assessmentLatestBest',
              )}
              result={profile.latest}
            />
          ) : (
            <p>{t('assessmentEmpty')}</p>
          )}
          {profile.best && (
            <AssessmentMetrics
              title={t('assessmentBest')}
              result={profile.best}
            />
          )}
          {profile.analysisAvailable && profile.latest && (
            <AssessmentAdvice
              key={`${locale}:${profile.latest.completedAt}`}
              locale={locale}
            />
          )}
        </>
      ) : (
        <p role="status">{t('loading')}</p>
      )}
    </section>
  );
}
