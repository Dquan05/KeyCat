import { useT } from '../Locale';
import { useEffect, useState } from 'react';
import { PageHeading } from '../components/ui/PageHeading';
import { ApiError, apiMessage } from '../auth/auth-api';
import {
  decideReview,
  getReview,
  hideTemplate,
  listReviews,
  type ReviewDetail,
  type ReviewStatus,
  type ReviewSummary,
} from './template-review-api';

const statusLabels = {
  PENDING_REVIEW: 'adminPendingReview',
  APPROVED: 'adminApproved',
  REJECTED: 'adminRejected',
} as const;

export function AdminTemplateReviewsPage() {
  const t = useT();
  const [status, setStatus] = useState<ReviewStatus>('PENDING_REVIEW');
  const [items, setItems] = useState<ReviewSummary[]>([]);
  const [cursor, setCursor] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReviewSummary | null>(null);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listReviews(status, cursor)
      .then(({ data, meta }) => {
        if (!active) return;
        setItems(data.items);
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
  }, [status, cursor, revision]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    void getReview(selected)
      .then((review) => {
        if (active) setDetail(review);
      })
      .catch((cause) => {
        if (active) setError(apiMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [selected, revision]);

  function select(item: ReviewSummary | null) {
    setSelected(item);
    setDetail(null);
    setReason('');
    setError('');
  }

  function refresh() {
    select(null);
    setCursor('');
    setRevision((current) => current + 1);
  }

  async function act(action: 'APPROVE' | 'REJECT' | 'HIDE') {
    if (!detail || busy) return;
    const message = reason.trim();
    if (action !== 'APPROVE' && !message) {
      setError(t('adminEnterReason'));
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action === 'HIDE') await hideTemplate(detail, message);
      else await decideReview(detail, action, message);
      setNotice(
        action === 'APPROVE'
          ? t('adminVersionApproved')
          : action === 'REJECT'
            ? t('adminVersionRejected')
            : t('adminVersionHidden'),
      );
      refresh();
    } catch (cause) {
      if (
        cause instanceof ApiError &&
        ['REVIEW_CONFLICT', 'TEMPLATE_VERSION_CONFLICT'].includes(cause.code)
      ) {
        refresh();
        setError(t('adminReviewChanged'));
      } else setError(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const canHide =
    detail?.status === 'APPROVED' &&
    detail.publishedContentVersionId === detail.contentVersionId;
  return (
    <section className="page admin-page">
      <PageHeading title={t('adminReviews')} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <button type="button" disabled={busy} onClick={refresh}>
            {t('adminReload')}
          </button>
        </p>
      )}
      <div className="admin-layout">
        <div>
          <label className="review-filter">
            {t('adminStatus')}
            <select
              value={status}
              disabled={busy}
              onChange={(event) => {
                select(null);
                setCursor('');
                setStatus(event.target.value as ReviewStatus);
              }}
            >
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          {loading ? (
            <p role="status">{t('adminLoadingReviews')}</p>
          ) : items.length ? (
            <ul className="admin-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={selected?.id === item.id}
                    onClick={() => {
                      if (selected?.id !== item.id) select(item);
                    }}
                  >
                    <strong>{item.title}</strong>
                    <span>
                      {item.author} · v{item.versionNo}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            !error && <p className="empty-state">{t('adminEmptyReviews')}</p>
          )}
          <div className="actions">
            {cursor && (
              <button
                type="button"
                disabled={loading || busy}
                onClick={() => {
                  select(null);
                  setCursor('');
                }}
              >
                {t('adminFirstPage')}
              </button>
            )}
            {nextCursor && (
              <button
                type="button"
                disabled={loading || busy}
                onClick={() => {
                  select(null);
                  setCursor(nextCursor);
                }}
              >
                {t('adminNextPage')}
              </button>
            )}
          </div>
        </div>
        <div className="admin-editor">
          {selected && !detail && !error && (
            <p role="status">{t('adminLoadingVersion')}</p>
          )}
          {detail && (
            <>
              <h2>{detail.title}</h2>
              <p>
                {detail.author} · v{detail.versionNo} ·{' '}
                {t(statusLabels[detail.status])}
              </p>
              {detail.type === 'GAME_CONTENT' && (
                <p>
                  {t('adminSpeedTest')} {detail.content.config.mode} ·{' '}
                  {detail.content.config.preset}
                </p>
              )}
              <pre className="review-content">{detail.content.text}</pre>
              {(detail.sourceName || detail.sourceUrl) && (
                <p>
                  {t('adminSource')} {detail.sourceName || detail.sourceUrl}
                </p>
              )}
              {detail.license && (
                <p>
                  {t('adminLicense')} {detail.license}
                </p>
              )}
              {detail.attribution && <p>{detail.attribution}</p>}
              {detail.reason && (
                <p>
                  {t('adminReason')}: {detail.reason}
                </p>
              )}
              {(detail.status === 'PENDING_REVIEW' || canHide) && (
                <>
                  <label className="review-filter">
                    {t('adminReason')}{' '}
                    <textarea
                      value={reason}
                      rows={3}
                      disabled={busy}
                      maxLength={500}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                  <div className="actions">
                    {detail.status === 'PENDING_REVIEW' && (
                      <>
                        <button
                          className="button"
                          type="button"
                          disabled={busy}
                          onClick={() => void act('APPROVE')}
                        >
                          {t('adminApprove')}
                        </button>
                        <button
                          className="button secondary"
                          type="button"
                          disabled={busy}
                          onClick={() => void act('REJECT')}
                        >
                          {t('adminReject')}
                        </button>
                      </>
                    )}
                    {canHide && (
                      <button
                        className="button secondary"
                        type="button"
                        disabled={busy}
                        onClick={() => void act('HIDE')}
                      >
                        {t('adminHide')}
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
