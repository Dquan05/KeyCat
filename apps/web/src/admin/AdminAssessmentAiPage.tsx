import { useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { PageHeading } from '../components/ui/PageHeading';
import { ApiError, apiMessage } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { LocaleContext, useT } from '../Locale';
import { AdviceContent } from '../practice/AssessmentAdvice';
import {
  getAnalysisOperations,
  runAnalysisFixture,
  type Advice,
  type AnalysisOperations,
} from '../practice/assessment-analysis-api';

const fixtures = {
  baseline: 'analysisFixtureBaseline',
  timeout: 'analysisFixtureTimeout',
  'invalid-output': 'analysisFixtureInvalid',
  'untrusted-guide': 'analysisFixtureUntrusted',
} as const;

export function AdminAssessmentAiPage() {
  const t = useT();
  const locale = useContext(LocaleContext);
  const [ops, setOps] = useState<AnalysisOperations | null>(null);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const running = useRef(false);
  const pending = useRef<{ selection: string; key: string } | null>(null);
  useEffect(() => {
    let active = true;
    void getAnalysisOperations()
      .then(({ data }) => {
        if (active) setOps(data);
      })
      .catch((cause) => {
        if (active) setError(apiMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [reload]);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running.current || !ops?.admin.enabled) return;
    const fixture = new FormData(event.currentTarget).get('fixture');
    if (typeof fixture !== 'string') return;
    const selection = `${locale}:${fixture}`;
    const key =
      pending.current?.selection === selection
        ? pending.current.key
        : crypto.randomUUID();
    pending.current = { selection, key };
    running.current = true;
    setBusy(true);
    setError('');
    setAdvice(null);
    try {
      const { data } = await runAnalysisFixture(locale, fixture, key);
      pending.current = null;
      setAdvice(data);
      setReload((value) => value + 1);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'IDEMPOTENCY_CONFLICT')
        pending.current = null;
      setError(apiMessage(cause));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="page admin-page">
      <PageHeading title={t('analysisOperations')} />
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => {
              setError('');
              setReload((value) => value + 1);
            }}
          >
            {t('retry')}
          </button>
        </p>
      )}
      {!ops && !error && <p role="status">{t('loading')}</p>}
      {ops && (
        <>
          <Card as="section" className="assessment-advice-card">
            <h2>{t('analysisQuota')}</h2>
            <ul>
              <li>
                Member · {ops.member.used}/{ops.member.project} ·{' '}
                {ops.member.account} {t('analysisPerMember')}
                {!ops.member.enabled && ` · ${t('analysisDisabled')}`}
              </li>
              <li>
                Admin · {ops.admin.used}/{ops.admin.project}
                {!ops.admin.enabled && ` · ${t('analysisDisabled')}`}
              </li>
            </ul>
          </Card>
          {ops.admin.enabled && (
            <Card as="section" className="assessment-advice-card">
              <h2>{t('analysisFixture')}</h2>
              <form onSubmit={run}>
                <label>
                  {t('analysisScenario')}
                  <select name="fixture">
                    {Object.entries(fixtures).map(([value, label]) => (
                      <option key={value} value={value}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                </label>
                <Button disabled={busy}>
                  {t(busy ? 'analysisRunning' : 'analysisRunFixture')}
                </Button>
              </form>
              {advice && <AdviceContent advice={advice} />}
            </Card>
          )}
          <Card as="section" className="assessment-advice-card">
            <h2>{t('analysisTrace')}</h2>
            {ops.traces.length ? (
              <ul className="analysis-traces">
                {ops.traces.map((trace) => (
                  <li key={trace.id}>
                    <strong>
                      {trace.channel} · {trace.status}
                    </strong>
                    <time dateTime={trace.createdAt}>
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: 'short',
                        timeStyle: 'medium',
                      }).format(new Date(trace.createdAt))}
                    </time>
                    <span>
                      {trace.mode} · {trace.model} · {trace.promptVersion} ·{' '}
                      {trace.durationMs} ms
                    </span>
                    <span>{trace.sourceRefs.join(', ')}</span>
                    <code>{trace.requestId}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t('adminEmpty')}</p>
            )}
          </Card>
        </>
      )}
    </section>
  );
}
