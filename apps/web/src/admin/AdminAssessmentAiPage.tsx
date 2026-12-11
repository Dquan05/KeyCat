import { useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { TbSparkles } from 'react-icons/tb';
import { PageHeading } from '../components/ui/PageHeading';
import { ApiError, apiMessage } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { useToast } from '../components/ui/Toast';
import { LocaleContext, useT } from '../Locale';
import { AdviceContent } from '../practice/AssessmentAdvice';
import {
  getAnalysisOperations,
  runAnalysisFixture,
  type Advice,
  type AnalysisOperations,
} from '../practice/assessment-analysis-api';
import { AdminStatusBadge } from './admin-ui';

const fixtures = {
  baseline: 'analysisFixtureBaseline',
  timeout: 'analysisFixtureTimeout',
  'invalid-output': 'analysisFixtureInvalid',
  'untrusted-guide': 'analysisFixtureUntrusted',
} as const;

const TRACE_PAGE_SIZE = 8;

export function AdminAssessmentAiPage({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const t = useT();
  const toast = useToast();
  const locale = useContext(LocaleContext);
  const [ops, setOps] = useState<AnalysisOperations | null>(null);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [tracePage, setTracePage] = useState(1);
  const [busy, setBusy] = useState(false);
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
        if (active) toast.error(apiMessage(cause));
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
    setAdvice(null);
    try {
      const { data } = await runAnalysisFixture(locale, fixture, key);
      pending.current = null;
      setAdvice(data);
      setReload((value) => value + 1);
      toast.success(t('analysisRunFixture'));
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'IDEMPOTENCY_CONFLICT')
        pending.current = null;
      toast.error(apiMessage(cause));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const pct = (used: number, total: number) =>
    total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;

  const traces = ops?.traces ?? [];
  const totalTracePages = Math.max(1, Math.ceil(traces.length / TRACE_PAGE_SIZE));
  const safeTracePage = Math.min(tracePage, totalTracePages);
  const pagedTraces = useMemo(
    () =>
      traces.slice(
        (safeTracePage - 1) * TRACE_PAGE_SIZE,
        safeTracePage * TRACE_PAGE_SIZE,
      ),
    [traces, safeTracePage],
  );

  return (
    <section className={embedded ? 'admin-embedded' : 'page admin-page'}>
      {!embedded && <PageHeading title={t('analysisOperations')} />}

      <div style={{ display: 'grid', gap: '1.1rem' }}>
        {/* Upcoming Admin AI Assistant Preview Banner */}
        <Card as="section" style={{ marginBlock: 0 }}>
          <div className="kc-admin-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <TbSparkles size={18} color="#dc6b51" aria-hidden="true" />
              <h2 style={{ margin: 0 }}>KeyCat Admin AI Assistant</h2>
            </div>
            <AdminStatusBadge status="DRAFT" label="Preview" />
          </div>
          <p className="kc-admin-list-sub" style={{ margin: '0 0 0.75rem' }}>
            {locale === 'vi'
              ? 'Không gian trợ lý AI quản trị (đang chờ tích hợp backend): hỗ trợ hỏi đáp dữ liệu hệ thống & nhật ký, tự động soạn giáo trình, gợi ý vật phẩm & banner, và phân tích triển khai marketing.'
              : 'Admin AI workspace (backend integration planned): system & audit log Q&A, curriculum drafting, shop item & banner generation, and marketing analytics.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {(locale === 'vi'
              ? [
                  'Hỏi đáp hệ thống & Log',
                  'Soạn giáo trình AI',
                  'Tạo vật phẩm & Banner',
                  'Phân tích Marketing',
                ]
              : [
                  'System & Log Q&A',
                  'Curriculum Drafting',
                  'Shop & Banner Studio',
                  'Marketing Insights',
                ]
            ).map((chip) => (
              <span key={chip} className="kc-admin-id-pill">
                {chip}
              </span>
            ))}
          </div>
        </Card>

        {!ops && <p role="status">{t('loading')}</p>}

        {ops && (
          <>
            <Card
              as="section"
              className="assessment-advice-card"
              style={{ marginBlock: 0 }}
            >
              <div className="kc-admin-card-header">
                <h2>{t('analysisQuota')}</h2>
              </div>
              <div className="kc-admin-quota-grid">
                <div className="kc-admin-quota-item">
                  <div className="kc-admin-quota-head">
                    <strong>Member</strong>
                    <AdminStatusBadge
                      status={ops.member.enabled ? 'ACTIVE' : 'OFF'}
                      label={
                        ops.member.enabled ? 'ON' : t('analysisDisabled')
                      }
                    />
                  </div>
                  <span className="font-mono-typing">
                    {ops.member.used} / {ops.member.project} ·{' '}
                    {ops.member.account} {t('analysisPerMember')}
                  </span>
                  <div className="kc-admin-quota-bar" aria-hidden="true">
                    <span
                      style={{
                        width: `${pct(ops.member.used, ops.member.project)}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="kc-admin-quota-item">
                  <div className="kc-admin-quota-head">
                    <strong>Admin</strong>
                    <AdminStatusBadge
                      status={ops.admin.enabled ? 'ACTIVE' : 'OFF'}
                      label={ops.admin.enabled ? 'ON' : t('analysisDisabled')}
                    />
                  </div>
                  <span className="font-mono-typing">
                    {ops.admin.used} / {ops.admin.project}
                  </span>
                  <div className="kc-admin-quota-bar" aria-hidden="true">
                    <span
                      style={{
                        width: `${pct(ops.admin.used, ops.admin.project)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </Card>

            {ops.admin.enabled && (
              <Card
                as="section"
                className="assessment-advice-card"
                style={{ marginBlock: 0 }}
              >
                <div className="kc-admin-card-header">
                  <h2>{t('analysisFixture')}</h2>
                </div>
                <form
                  onSubmit={run}
                  className="kc-admin-search-form"
                  style={{ marginBottom: advice ? '1rem' : 0 }}
                >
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
                  <Button variant="accent" disabled={busy}>
                    {t(busy ? 'analysisRunning' : 'analysisRunFixture')}
                  </Button>
                </form>
                {advice && <AdviceContent advice={advice} />}
              </Card>
            )}

            <Card
              as="section"
              className="assessment-advice-card"
              style={{ marginBlock: 0 }}
            >
              <div className="kc-admin-card-header">
                <h2>{t('analysisTrace')}</h2>
                <span className="kc-admin-count-pill font-mono-typing">
                  {traces.length}
                </span>
              </div>
              {pagedTraces.length ? (
                <>
                  <ul className="analysis-traces">
                    {pagedTraces.map((trace) => (
                      <li key={trace.id} className="kc-admin-trace-item">
                        <div className="kc-admin-trace-top">
                          <strong>{trace.channel}</strong>
                          <AdminStatusBadge status={trace.status} />
                          <time
                            className="kc-admin-id-pill"
                            dateTime={trace.createdAt}
                          >
                            {new Intl.DateTimeFormat(locale, {
                              dateStyle: 'short',
                              timeStyle: 'medium',
                            }).format(new Date(trace.createdAt))}
                          </time>
                        </div>
                        <span className="kc-admin-trace-meta">
                          {trace.mode} · {trace.model} · {trace.promptVersion} ·{' '}
                          {trace.durationMs} ms
                        </span>
                        {trace.sourceRefs.length > 0 && (
                          <span className="kc-admin-trace-meta">
                            {trace.sourceRefs.join(', ')}
                          </span>
                        )}
                        <code className="kc-admin-id-pill font-mono-typing">
                          {trace.requestId}
                        </code>
                      </li>
                    ))}
                  </ul>
                  <KeyCatPagination
                    page={safeTracePage}
                    totalPages={totalTracePages}
                    onPageChange={setTracePage}
                  />
                </>
              ) : (
                <p className="empty-state">{t('adminEmpty')}</p>
              )}
            </Card>
          </>
        )}
      </div>
    </section>
  );
}
