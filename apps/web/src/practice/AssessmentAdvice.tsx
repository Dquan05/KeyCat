import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, apiMessage } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useT, type Language } from '../Locale';
import { getAdvice, type Advice } from './assessment-analysis-api';

export function AdviceContent({
  advice,
  practice = false,
}: {
  advice: Advice;
  practice?: boolean;
}) {
  const t = useT();
  return (
    <div className="assessment-advice">
      {advice.fallback && <p className="notice">{t('analysisFallback')}</p>}
      <p>{advice.analysis.summary}</p>
      {advice.analysis.observations.length > 0 && (
        <ul>
          {advice.analysis.observations.map(({ kind, text }) => (
            <li key={kind}>{text}</li>
          ))}
        </ul>
      )}
      <h3>{t('analysisDrills')}</h3>
      <ul>
        {advice.analysis.drills.map((drill) => (
          <li key={drill.title}>
            {drill.title} · {drill.minutes} {t('analysisMinutes')}
            {!practice &&
              advice.lesson &&
              drill.lessonRef === advice.lesson.ref && (
                <>
                  {' '}
                  ·{' '}
                  <Link to={`/lessons/${encodeURIComponent(advice.lesson.id)}`}>
                    {advice.lesson.title}
                  </Link>
                </>
              )}
          </li>
        ))}
      </ul>
      {practice && advice.lesson && (
        <Button variant="outline" asChild>
          <Link to={`/lessons/${encodeURIComponent(advice.lesson.id)}`}>
            {t('assessmentPracticeKeys')} · {advice.lesson.title}
          </Link>
        </Button>
      )}
      {advice.analysis.limitations.map((line) => (
        <p className="muted" key={line}>
          {line}
        </p>
      ))}
      {advice.sources.length > 0 && (
        <details>
          <summary>{t('analysisSources')}</summary>
          <ul>
            {advice.sources.map(({ ref, title, excerpt }) => (
              <li key={ref}>
                <strong>{title}</strong> · {excerpt}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function AssessmentAdvice({ locale }: { locale: Language }) {
  const t = useT();
  const running = useRef(false);
  const requestKey = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [advice, setAdvice] = useState<Advice | null>(null);

  async function analyze() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      requestKey.current ??= crypto.randomUUID();
      const { data } = await getAdvice(locale, requestKey.current);
      setAdvice(data);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'IDEMPOTENCY_CONFLICT')
        requestKey.current = null;
      setError(apiMessage(cause));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <Card as="section" className="assessment-advice-card">
      <h2>{t('analysisTitle')}</h2>
      <p className="muted">{t('analysisLocalDescription')}</p>
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {advice ? (
        <AdviceContent advice={advice} practice />
      ) : (
        <Button disabled={busy} onClick={() => void analyze()}>
          {t(busy ? 'analysisRunning' : 'analysisStart')}
        </Button>
      )}
    </Card>
  );
}
