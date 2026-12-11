import { useT } from '../Locale';
import { useEffect, useState } from 'react';
import { TbRefresh } from 'react-icons/tb';
import { Button } from '../components/ui/Button';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { PageHeading } from '../components/ui/PageHeading';
import { useToast } from '../components/ui/Toast';
import { ApiError, apiMessage } from '../auth/auth-api';
import { AdminSlideOverDrawer, AdminStatusBadge } from './admin-ui';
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

export function AdminTemplateReviewsPage({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const t = useT();
  const toast = useToast();
  const [status, setStatus] = useState<ReviewStatus>('PENDING_REVIEW');
  const [items, setItems] = useState<ReviewSummary[]>([]);
  const [cursor, setCursor] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [selected, setSelected] = useState<ReviewSummary | null>(null);
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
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
        if (active) toast.error(apiMessage(cause));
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
        if (active) toast.error(apiMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [selected, revision]);

  function select(item: ReviewSummary | null) {
    setSelected(item);
    setDetail(null);
    setReason('');
  }

  function refresh() {
    select(null);
    setCursor('');
    setPageNum(1);
    setRevision((current) => current + 1);
  }

  async function act(action: 'APPROVE' | 'REJECT' | 'HIDE') {
    if (!detail || busy) return;
    const message = reason.trim();
    if (action !== 'APPROVE' && !message) {
      toast.error(t('adminEnterReason'));
      return;
    }
    setBusy(true);
    try {
      if (action === 'HIDE') await hideTemplate(detail, message);
      else await decideReview(detail, action, message);
      toast.success(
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
        toast.error(t('adminReviewChanged'));
      } else toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const canHide =
    detail?.status === 'APPROVED' &&
    detail.publishedContentVersionId === detail.contentVersionId;

  return (
    <section
      className={embedded ? 'admin-embedded' : 'page admin-page'}
      style={{ display: 'grid', gap: '1rem' }}
    >
      {!embedded && <PageHeading title={t('adminReviews')} />}

      {/* Filter Toolbar */}
      <div className="kc-admin-toolbar">
        <div className="kc-admin-toolbar__group">
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.82rem',
              fontWeight: 700,
              color: 'var(--muted)',
            }}
          >
            {t('adminStatus')}
            <select
              value={status}
              disabled={busy}
              onChange={(event) => {
                select(null);
                setCursor('');
                setPageNum(1);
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={refresh}
          >
            <TbRefresh size={15} aria-hidden="true" />
            {t('adminReload')}
          </Button>
        </div>

        {!loading && (
          <span className="kc-admin-count-pill font-mono-typing">
            {items.length}
          </span>
        )}
      </div>

      {/* Full-width Data Table */}
      <div className="kc-admin-table-card">
        {loading ? (
          <p role="status" className="kc-admin-table__empty">
            {t('adminLoadingReviews')}
          </p>
        ) : (
          <div className="kc-admin-table-wrap">
            <table className="kc-admin-table">
              <thead>
                <tr>
                  <th>{t('adminReviews')}</th>
                  <th>Version</th>
                  <th>Author</th>
                  <th>{t('adminStatus')}</th>
                  <th style={{ textAlign: 'right' }}>{t('adminEdit')}</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="kc-admin-table__empty">
                      {t('adminEmptyReviews')}
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr
                      key={item.id}
                      className="is-clickable"
                      onClick={() => {
                        if (!busy) select(item);
                      }}
                    >
                      <td>
                        <button
                          type="button"
                          disabled={busy}
                          className="kc-admin-table__title-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            select(item);
                          }}
                        >
                          {item.title}
                        </button>
                      </td>
                      <td>
                        <span className="kc-admin-id-pill font-mono-typing">
                          v{item.versionNo}
                        </span>
                      </td>
                      <td>{item.author}</td>
                      <td>
                        <AdminStatusBadge
                          status={item.status}
                          label={t(statusLabels[item.status])}
                        />
                      </td>
                      <td
                        style={{ textAlign: 'right' }}
                        className="kc-admin-table__action"
                      >
                        {t('adminApprove')} / {t('adminReject')} →
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <KeyCatPagination
        mode="cursor"
        page={pageNum}
        hasPrev={Boolean(cursor)}
        hasNext={Boolean(nextCursor)}
        disabled={loading || busy}
        prevLabel={`← ${t('adminFirstPage')}`}
        nextLabel={`${t('adminNextPage')} →`}
        onFirst={() => {
          select(null);
          setCursor('');
          setPageNum(1);
        }}
        onNext={() => {
          if (nextCursor) {
            select(null);
            setCursor(nextCursor);
            setPageNum((p) => p + 1);
          }
        }}
      />

      {/* Slide-over Drawer: Review Detail & Decision */}
      <AdminSlideOverDrawer
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) select(null);
        }}
        title={detail?.title ?? selected?.title ?? ''}
        subtitle={
          selected ? `${selected.author} · v${selected.versionNo}` : undefined
        }
        badge={
          selected ? (
            <AdminStatusBadge
              status={detail?.status ?? selected.status}
              label={t(statusLabels[detail?.status ?? selected.status])}
            />
          ) : undefined
        }
        closeLabel={t('cancel')}
      >
        {selected && !detail && (
          <p role="status">{t('adminLoadingVersion')}</p>
        )}
        {detail && (
          <>
            {detail.type === 'GAME_CONTENT' && (
              <div className="kc-drawer-section">
                <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                  {t('adminSpeedTest')}: {detail.content.config.mode} ·{' '}
                  {detail.content.config.preset}
                </span>
              </div>
            )}

            {(detail.sourceName ||
              detail.sourceUrl ||
              detail.license ||
              detail.attribution ||
              detail.reason) && (
              <dl className="kc-admin-meta-grid">
                {(detail.sourceName || detail.sourceUrl) && (
                  <div className="kc-admin-meta-item">
                    <dt>{t('adminSource')}</dt>
                    <dd>{detail.sourceName || detail.sourceUrl}</dd>
                  </div>
                )}
                {detail.license && (
                  <div className="kc-admin-meta-item">
                    <dt>{t('adminLicense')}</dt>
                    <dd>{detail.license}</dd>
                  </div>
                )}
                {detail.attribution && (
                  <div className="kc-admin-meta-item">
                    <dt>Attribution</dt>
                    <dd>{detail.attribution}</dd>
                  </div>
                )}
                {detail.reason && (
                  <div className="kc-admin-meta-item">
                    <dt>{t('adminReason')}</dt>
                    <dd>{detail.reason}</dd>
                  </div>
                )}
              </dl>
            )}

            <div className="kc-drawer-section">
              <pre
                className="review-content font-mono-typing"
                style={{ margin: 0 }}
              >
                {detail.content.text}
              </pre>
            </div>

            {(detail.status === 'PENDING_REVIEW' || canHide) && (
              <div className="kc-drawer-section">
                <label>
                  {t('adminReason')}
                  <textarea
                    value={reason}
                    rows={3}
                    disabled={busy}
                    maxLength={500}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <div className="kc-admin-modal-footer">
                  {detail.status === 'PENDING_REVIEW' && (
                    <>
                      <Button
                        type="button"
                        variant="accent"
                        disabled={busy}
                        onClick={() => void act('APPROVE')}
                      >
                        {t('adminApprove')}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void act('REJECT')}
                      >
                        {t('adminReject')}
                      </Button>
                    </>
                  )}
                  {canHide && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void act('HIDE')}
                    >
                      {t('adminHide')}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </AdminSlideOverDrawer>
    </section>
  );
}
