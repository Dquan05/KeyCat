import { PageHeading } from '../components/ui/PageHeading';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, apiMessage, type Account } from '../auth/auth-api';
import { useT } from '../Locale';
import { Search } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { deviceSupported, saveAttempt } from '../practice/PracticePages';
import { startAttempt } from '../practice/practice-api';
import {
  getExplore,
  listExplore,
  reportTemplate,
  type ExploreDetail,
  type ExploreItem,
} from './explore-api';

const reasons = {
  ABUSE: 'reportAbuse',
  COPYRIGHT: 'reportCopyright',
  SPAM: 'reportSpam',
  OTHER: 'reportOther',
} as const;
const detailPath = (id: string) => `/explore/${encodeURIComponent(id)}`;

function Counts({ item }: { item: ExploreItem }) {
  const t = useT();
  return (
    <dl className="explore-counts">
      <div>
        <dt>{t('exploreStarted')}</dt>
        <dd>{item.started}</dd>
      </div>
      <div>
        <dt>{t('exploreCompleted')}</dt>
        <dd>{item.completed}</dd>
      </div>
    </dl>
  );
}

export function ExplorePage() {
  const t = useT();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('newest');
  const [cursor, setCursor] = useState('');
  const [next, setNext] = useState<string | null>(null);
  const [items, setItems] = useState<ExploreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ sort });
    if (type) params.set('type', type);
    if (query) params.set('query', query);
    if (cursor) params.set('cursor', cursor);
    setLoading(true);
    setError('');
    void listExplore(params)
      .then(({ data, meta }) => {
        if (!active) return;
        setItems(data.items);
        setNext(meta.nextCursor ?? null);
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
  }, [query, type, sort, cursor, retry]);

  return (
    <section className="page">
      <PageHeading title={t('explore')} />
      <form
        className="explore-filters card member-filters"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setCursor('');
          setQuery(input.trim());
        }}
      >
        <label>
          {t('exploreSearch')}
          <Input
            value={input}
            maxLength={100}
            onChange={(event) => setInput(event.target.value)}
          />
        </label>
        <label>
          {t('templateType')}
          <select
            value={type}
            onChange={(event) => {
              setCursor('');
              setType(event.target.value);
            }}
          >
            <option value="">{t('all')}</option>
            <option value="TEXT">{t('templateText')}</option>
            <option value="GAME_CONTENT">{t('templateGame')}</option>
          </select>
        </label>
        <label>
          {t('templateSort')}
          <select
            value={sort}
            onChange={(event) => {
              setCursor('');
              setSort(event.target.value);
            }}
          >
            <option value="newest">{t('newest')}</option>
            <option value="oldest">{t('oldest')}</option>
            <option value="popular">{t('popular')}</option>
          </select>
        </label>
        <Button type="submit">
          <Search size={17} aria-hidden="true" />
          {t('search')}
        </Button>
      </form>
      {loading && <p role="status">{t('loading')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => {
              setCursor('');
              setRetry((value) => value + 1);
            }}
          >
            {t('retry')}
          </button>
        </p>
      )}
      {!loading &&
        !error &&
        (items.length ? (
          <ul className="template-list">
            {items.map((item) => (
              <li key={item.id} className="card template-row">
                <div>
                  <h2>
                    <Link to={detailPath(item.id)}>{item.title}</Link>
                  </h2>
                  <p>
                    {item.author} ·{' '}
                    {t(item.type === 'TEXT' ? 'templateText' : 'templateGame')}
                  </p>
                </div>
                <Counts item={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-state">{t('noTemplates')}</p>
        ))}
      {!loading && !error && (
        <div className="actions">
          {cursor && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setCursor('')}
            >
              {t('firstPage')}
            </button>
          )}
          {next && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setCursor(next)}
            >
              {t('nextPage')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function ExploreTemplatePage({ account }: { account: Account | null }) {
  const { templateId = '' } = useParams();
  return (
    <ExploreTemplate
      key={`${templateId}:${account?.id ?? 'guest'}`}
      id={templateId}
      account={account}
    />
  );
}

function ExploreTemplate({
  id,
  account,
}: {
  id: string;
  account: Account | null;
}) {
  const t = useT();
  const navigate = useNavigate();
  const [item, setItem] = useState<ExploreDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void getExplore(id)
      .then((value) => {
        if (active) setItem(value);
      })
      .catch((cause) => {
        if (active) {
          setItem(null);
          setError(apiMessage(cause));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, retry]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.code === 'RATE_LIMITED'
          ? t('reportLimit')
          : apiMessage(cause),
      );
    } finally {
      setBusy(false);
    }
  }

  function start() {
    if (
      !item?.targetId ||
      !item.contentVersionId ||
      !account?.emailVerified ||
      !deviceSupported() ||
      busy
    )
      return;
    const { targetId, contentVersionId, type } = item;
    void perform(async () => {
      const attempt = await startAttempt(
        targetId,
        type === 'TEXT' ? 'TEMPLATE_TEXT' : 'TEMPLATE_GAME_CONTENT',
        contentVersionId,
      );
      saveAttempt(attempt, detailPath(id));
      navigate(`/practice/${attempt.attemptId}`);
    });
  }

  function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item?.contentVersionId || busy) return;
    const form = new FormData(event.currentTarget);
    void perform(async () => {
      await reportTemplate(
        item,
        String(form.get('reasonCode')),
        String(form.get('description')),
      );
      setReporting(false);
      setNotice(t('reportSent'));
    });
  }

  return (
    <section className="page narrow">
      <Link to="/explore">{t('explore')}</Link>
      {loading && <p role="status">{t('loading')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('retry')}
          </button>
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {!loading && item && (
        <>
          <h1>{item.title}</h1>
          <p>
            {item.author} ·{' '}
            {t(item.type === 'TEXT' ? 'templateText' : 'templateGame')}
          </p>
          <Counts item={item} />
          {item.sourceName && (
            <p>
              {t('source')} {item.sourceName}
            </p>
          )}
          {item.license && (
            <p>
              {t('license')} {item.license}
            </p>
          )}
          {item.attribution && <p>{item.attribution}</p>}
          {account && item.content ? (
            <>
              <pre className="review-content">{item.content.text}</pre>
              {!account.emailVerified && <p>{t('verifyToStart')}</p>}
              {!deviceSupported() && <p>{t('unsupported')}</p>}
              <div className="actions">
                <button
                  type="button"
                  className="button"
                  disabled={
                    busy || !account.emailVerified || !deviceSupported()
                  }
                  onClick={start}
                >
                  {t('start')}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  aria-expanded={reporting}
                  onClick={() => setReporting(!reporting)}
                >
                  {t('reportTemplate')}
                </button>
              </div>
              {reporting && (
                <form className="template-form" onSubmit={submitReport}>
                  <fieldset disabled={busy}>
                    <label>
                      {t('reportReason')}
                      <select name="reasonCode" defaultValue="" required>
                        <option value="" disabled>
                          {t('reportReason')}
                        </option>
                        {Object.entries(reasons).map(([value, label]) => (
                          <option key={value} value={value}>
                            {t(label)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t('reportDescription')}
                      <textarea name="description" maxLength={1000} rows={3} />
                    </label>
                    <button type="submit" className="button">
                      {t('sendReport')}
                    </button>
                  </fieldset>
                </form>
              )}
            </>
          ) : (
            <>
              <p>{t('exploreSignIn')}</p>
              <Link
                className="button"
                to="/login"
                state={{ exploreReturn: detailPath(id) }}
              >
                {t('login')}
              </Link>
            </>
          )}
        </>
      )}
    </section>
  );
}
