import { PageHeading } from '../components/ui/PageHeading';
import { useContext, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, apiMessage, apiRequest, type Account } from '../auth/auth-api';
import { LocaleContext, useStatusLabel, useT } from '../Locale';
import { HideRequestPanel } from '../moderation/HideRequestPanel';
import { Plus } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Card';
import { deviceSupported, saveAttempt } from '../practice/PracticePages';
import { startAttempt } from '../practice/practice-api';
import {
  cloneTemplate,
  createTemplate,
  getTemplate,
  listTemplates,
  submitTemplate,
  updateTemplate,
  type TemplateContent,
  type TemplateDetail,
  type TemplateStatus,
  type TemplateSummary,
  type TemplateType,
} from './templates-api';

const statuses = [
  'DRAFT_PRIVATE',
  'PENDING_REVIEW',
  'REJECTED',
  'APPROVED_PUBLISHED',
  'HIDDEN',
] as const;
const presets = { TIME: [60, 120], WORDS: [25, 50, 100] };
const templatePath = (id: string) => `/templates/${encodeURIComponent(id)}`;

export function TemplatesPage() {
  const t = useT();
  const locale = useContext(LocaleContext);
  const navigate = useNavigate();
  const statusLabel = useStatusLabel();
  const [type, setType] = useState<TemplateType | ''>('');
  const [status, setStatus] = useState<TemplateStatus | ''>('');
  const [sort, setSort] = useState('-createdAt');
  const [term, setTerm] = useState('');
  const [cursor, setCursor] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [items, setItems] = useState<TemplateSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ sort });
    if (type) query.set('type', type);
    if (status) query.set('status', status);
    if (cursor) query.set('cursor', cursor);
    if (term) query.set('query', term);
    setLoading(true);
    setError('');
    void listTemplates(query)
      .then(({ data, meta }) => {
        if (!active) return;
        setItems(
          cursor ? (previous) => [...previous, ...data.items] : data.items,
        );
        setNextCursor(meta.nextCursor ?? null);
      })
      .catch((cause) => {
        if (active) setError(apiMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [type, status, cursor, sort, reload, term]);

  function resetPage() {
    setItems([]);
    setCursor('');
    setNextCursor(null);
  }

  async function generateDrill() {
    setGenerating(true);
    setError('');
    try {
      const { data } = await apiRequest<TemplateSummary>('/templates/weak-key-drill', { method: 'POST', body: { locale } });
      navigate(templatePath(data.id));
    } catch (cause) {
      setError(cause instanceof ApiError && cause.code === 'INSUFFICIENT_KEY_STATS' ? t('weakDrillEmpty') : apiMessage(cause));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <section className="page templates-page">
      <PageHeading
        title={t('myTemplates')}
        actions={
          <>
          <Button variant="outline" disabled={generating} onClick={() => void generateDrill()}>{t('weakDrill')}</Button>
          <Button asChild>
            <Link to="/templates/new">
              <Plus size={17} aria-hidden="true" />
              {t('newTemplate')}
            </Link>
          </Button>
          </>
        }
      />
      <div className="template-filters card member-filters">
        <label>
          {t('search')}
          <input type="search" maxLength={100} value={term} onChange={(event) => {
            resetPage();
            setTerm(event.target.value);
          }} />
        </label>
        <label>
          {t('templateType')}
          <select
            value={type}
            onChange={(event) => {
              resetPage();
              setType(event.target.value as TemplateType | '');
            }}
          >
            <option value="">{t('all')}</option>
            <option value="TEXT">{t('templateText')}</option>
            <option value="GAME_CONTENT">{t('templateGame')}</option>
          </select>
        </label>
        <label>
          {t('status')}
          <select
            value={status}
            onChange={(event) => {
              resetPage();
              setStatus(event.target.value as TemplateStatus | '');
            }}
          >
            <option value="">{t('all')}</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {statusLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('templateSort')}
          <select
            value={sort}
            onChange={(event) => {
              resetPage();
              setSort(event.target.value);
            }}
          >
            <option value="-createdAt">{t('newest')}</option>
            <option value="createdAt">{t('oldest')}</option>
          </select>
        </label>
      </div>
      {loading && <p role="status">{t('loading')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <button type="button" onClick={() => setReload(reload + 1)}>
            {t('retry')}
          </button>
        </p>
      )}
      {!loading && !error && items.length === 0 && (
        <p className="empty-state">{t('noTemplates')}</p>
      )}
      {items.length > 0 && (
        <ul className="template-list">
          {items.map((item) => (
            <li key={item.id} className="card template-row">
              <div>
                <h2>
                  <Link to={templatePath(item.id)}>{item.title}</Link>
                </h2>
                <p>
                  {t(item.type === 'TEXT' ? 'templateText' : 'templateGame')}
                </p>
              </div>
              <span className="template-status">
                {statusLabel(item.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {nextCursor && !error && (
        <button
          className="button secondary"
          disabled={loading}
          onClick={() => setCursor(nextCursor)}
        >
          {t('viewMore')}
        </button>
      )}
    </section>
  );
}

type Draft = {
  title: string;
  type: TemplateType;
  text: string;
  mode: 'TIME' | 'WORDS';
  preset: number;
};
const emptyDraft: Draft = {
  title: '',
  type: 'TEXT',
  text: '',
  mode: 'TIME',
  preset: 60,
};

function makeDraft(item: TemplateDetail): Draft {
  const content = item.content;
  return {
    title: item.title,
    type: item.type,
    text: content.text,
    ...('mode' in content
      ? { mode: content.mode, preset: content.preset }
      : { mode: 'TIME', preset: 60 }),
  };
}

export function TemplatePage({ account }: { account: Account }) {
  const { templateId } = useParams();
  return (
    <TemplateEditor
      key={templateId ?? 'new'}
      id={templateId}
      account={account}
    />
  );
}

function TemplateEditor({ id, account }: { id?: string; account: Account }) {
  const t = useT();
  const statusLabel = useStatusLabel();
  const navigate = useNavigate();
  const [item, setItem] = useState<TemplateDetail | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [reload, setReload] = useState(0);
  const dirty =
    !!item && JSON.stringify(draft) !== JSON.stringify(makeDraft(item));
  const canStart = account.emailVerified && deviceSupported();
  const canSubmit =
    item &&
    item.status !== 'PENDING_REVIEW' &&
    item.status !== 'HIDDEN' &&
    item.draftContentVersionId !== item.publishedContentVersionId;

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError('');
    void getTemplate(id)
      .then((value) => {
        if (!active) return;
        setItem(value);
        setDraft(makeDraft(value));
      })
      .catch((cause) => {
        if (active) setError(apiMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, reload]);

  function edit(changes: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...changes }));
    setConfirming(false);
    setNotice('');
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof ApiError &&
          ['TEMPLATE_VERSION_CONFLICT', 'REVIEW_CONFLICT'].includes(cause.code)
          ? t('templateConflict')
          : apiMessage(cause),
      );
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (item && !dirty)) return;
    const content: TemplateContent =
      draft.type === 'TEXT'
        ? { text: draft.text }
        : { text: draft.text, mode: draft.mode, preset: draft.preset };
    void perform(async () => {
      const updated = item
        ? await updateTemplate(item, draft.title, content)
        : await createTemplate(draft.title, draft.type, content);
      if (!item) {
        navigate(templatePath(updated.id), { replace: true });
        return;
      }
      setItem(updated);
      setDraft(makeDraft(updated));
      setNotice(t('templateSaved'));
    });
  }

  function sendForReview() {
    if (!item || !canSubmit || dirty || busy) return;
    void perform(async () => {
      const submitted = await submitTemplate(item);
      setItem({ ...item, ...submitted });
      setConfirming(false);
      setNotice(t('reviewSubmitted'));
    });
  }

  function start() {
    if (!item || item.status === 'HIDDEN' || !canStart || dirty || busy) return;
    void perform(async () => {
      const attempt = await startAttempt(
        item.targetId,
        item.type === 'TEXT' ? 'TEMPLATE_TEXT' : 'TEMPLATE_GAME_CONTENT',
      );
      saveAttempt(attempt, templatePath(item.id));
      navigate(`/practice/${attempt.attemptId}`);
    });
  }

  return (
    <section className="page narrow templates-page">
      <Link to="/templates">{t('myTemplates')}</Link>
      <header className="templates-heading">
        <h1>{t(id ? 'editTemplate' : 'newTemplate')}</h1>
        {item && <Badge>{statusLabel(item.status)}</Badge>}
      </header>
      {loading && <p role="status">{t('loading')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          {id && (!item || error === t('templateConflict')) && (
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                setReload(reload + 1);
              }}
            >
              {t(item ? 'reloadSavedTemplate' : 'retry')}
            </button>
          )}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {(!id || item) && (
        <>
          <form className="template-form card member-form" onSubmit={save}>
            <fieldset disabled={busy || loading}>
              <label>
                {t('templateTitle')}
                <input
                  required
                  maxLength={200}
                  value={draft.title}
                  onChange={(event) => edit({ title: event.target.value })}
                />
              </label>
              {draft.type === 'GAME_CONTENT' && (
                <div className="template-filters">
                  <label>
                    {t('mode')}
                    <select
                      value={draft.mode}
                      onChange={(event) => {
                        const mode = event.target.value as Draft['mode'];
                        edit({ mode, preset: presets[mode][0] });
                      }}
                    >
                      <option value="TIME">{t('time')}</option>
                      <option value="WORDS">{t('words')}</option>
                    </select>
                  </label>
                  <label>
                    {t('templatePreset')}
                    <select
                      value={draft.preset}
                      onChange={(event) =>
                        edit({ preset: Number(event.target.value) })
                      }
                    >
                      {presets[draft.mode].map((preset) => (
                        <option key={preset} value={preset}>
                          {preset}{' '}
                          {t(
                            draft.mode === 'TIME' ? 'secondsUnit' : 'wordsUnit',
                          )}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <label>
                {t('templateContent')}
                <textarea
                  required
                  minLength={20}
                  maxLength={5000}
                  rows={6}
                  aria-describedby="template-content-hint"
                  value={draft.text}
                  onChange={(event) => edit({ text: event.target.value })}
                />
              </label>
              <p id="template-content-hint" className="muted">
                {t('templateLimit')}{' '}
                {draft.type === 'GAME_CONTENT' &&
                  draft.mode === 'WORDS' &&
                  t('templateWordsLimit')}
              </p>
              <button className="button" disabled={!!item && !dirty}>
                {t('saveTemplate')}
              </button>
            </fieldset>
          </form>
          {item && (
            <>
              {item.personalBest && (
                <p>
                  <strong>{t('personalBest')}</strong> ·{' '}
                  {item.personalBest.effectiveWpm} WPM{' '}
                  {item.personalBest.firstTryAccuracy === null
                    ? ''
                    : `· ${item.personalBest.firstTryAccuracy}%`}
                </p>
              )}
              {item.reviewReason && (
                <p className="notice">
                  {t('templateReviewReason')}: {item.reviewReason}
                </p>
              )}
              {item.pendingContentVersionId &&
                item.pendingContentVersionId !== item.draftContentVersionId && (
                  <p className="notice">{t('reviewEarlierVersion')}</p>
                )}
              {dirty && <p className="muted">{t('saveFirst')}</p>}
              {!canStart && (
                <p className="muted">
                  {t(account.emailVerified ? 'unsupported' : 'verifyToStart')}
                </p>
              )}
              <div className="actions">
                <button
                  className="button"
                  disabled={
                    busy ||
                    loading ||
                    dirty ||
                    !canStart ||
                    item.status === 'HIDDEN'
                  }
                  onClick={start}
                >
                  {t('start')}
                </button>
                {item.type === 'TEXT' && (
                  <button
                    className="button secondary"
                    disabled={busy || loading || dirty}
                    onClick={() =>
                      void perform(async () =>
                        navigate(
                          templatePath((await cloneTemplate(item.id)).id),
                        ),
                      )
                    }
                  >
                    {t('cloneTemplate')}
                  </button>
                )}
                <button
                  className="button secondary"
                  disabled={busy || loading || dirty || !canSubmit}
                  aria-expanded={confirming}
                  onClick={() => setConfirming(!confirming)}
                >
                  {t('submitTemplate')}
                </button>
              </div>
              {confirming && !dirty && (
                <div className="notice">
                  <p>
                    {t(
                      item.publishedContentVersionId
                        ? 'publicReviewNotice'
                        : 'reviewNotice',
                    )}
                  </p>
                  <div className="actions">
                    <button
                      className="button"
                      disabled={busy}
                      onClick={sendForReview}
                    >
                      {t('confirmSubmission')}
                    </button>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => setConfirming(false)}
                    >
                      {t('cancelAction')}
                    </button>
                  </div>
                </div>
              )}
              {account.role === 'MEMBER' &&
                (item.publishedContentVersionId ||
                  item.status === 'HIDDEN' ||
                  item.status === 'PENDING_REVIEW') && (
                  <HideRequestPanel
                    templateId={item.id}
                    contentVersionId={item.publishedContentVersionId}
                  />
                )}
            </>
          )}
        </>
      )}
    </section>
  );
}
