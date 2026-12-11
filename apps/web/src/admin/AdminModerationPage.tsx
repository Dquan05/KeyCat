import { useContext, useEffect, useState, type FormEvent } from 'react';
import { TbEyeOff, TbFileText, TbFlag, TbShield } from 'react-icons/tb';
import { useSearchParams } from 'react-router';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { PageHeading } from '../components/ui/PageHeading';
import { useToast } from '../components/ui/Toast';
import { LocaleContext, useT } from '../Locale';
import { AdminHideRequestsPage } from './AdminHideRequestsPage';
import { AdminTemplateReviewsPage } from './AdminTemplateReviewsPage';
import {
  AdminSlideOverDrawer,
  AdminStatusBadge,
  formatAdminDate,
} from './admin-ui';

type ModerationTab = 'reviews' | 'reports' | 'hide-requests';

type ReportRow = {
  id: string;
  templateId: string;
  contentVersionId: string;
  reasonCode: string;
  description: string | null;
  status: 'OPEN' | 'REVIEWED' | 'CLOSED';
  createdAt: string;
  reporter: { username: string };
  contentVersion: { versionNo: number; contentText: string | null };
  template?: {
    id: string;
    title: string;
    visibility: 'PRIVATE' | 'PUBLIC';
    status: string;
    practiceTarget: { publishedTemplateVersionId: string | null } | null;
  };
};

function TemplateReportsPanel({ onMutated }: { onMutated: () => void }) {
  const t = useT();
  const toast = useToast();
  const locale = useContext(LocaleContext);
  const [status, setStatus] = useState<'OPEN' | 'REVIEWED' | 'CLOSED'>('OPEN');
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [hideReason, setHideReason] = useState('');

  async function load(pageCursor?: string, nextPageNum = 1) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status });
      if (pageCursor) params.set('cursor', pageCursor);
      const res = await apiRequest<{ items: ReportRow[] }>(
        `/admin/templates/reports?${params}`,
      );
      setRows(res.data.items);
      setSelectedId((prev) =>
        res.data.items.some((r) => r.id === prev) ? prev : '',
      );
      setCursor(pageCursor ?? null);
      setNextCursor(res.meta.nextCursor ?? null);
      setPageNum(nextPageNum);
    } catch (cause) {
      toast.error(apiMessage(cause));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSelectedId('');
    void load(undefined, 1);
  }, [status]);

  const current = rows.find((r) => r.id === selectedId) ?? null;
  const isTemplatePublic =
    current?.template?.visibility === 'PUBLIC' &&
    Boolean(current.template.practiceTarget?.publishedTemplateVersionId);

  async function handleUpdateReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || busy) return;
    const fd = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await apiRequest(
        `/admin/templates/reports/${encodeURIComponent(current.id)}`,
        {
          method: 'PATCH',
          body: {
            status: fd.get('status'),
            notes: fd.get('notes'),
          },
        },
      );
      toast.success(t('adminSaved'));
      setSelectedId('');
      onMutated();
      await load(undefined, 1);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleHideAndClose(event: FormEvent) {
    event.preventDefault();
    if (!current || busy) return;
    const reason = hideReason.trim();
    if (!reason) {
      toast.error(t('adminEnterReason'));
      return;
    }
    setBusy(true);
    try {
      const publishedVersionId =
        current.template?.practiceTarget?.publishedTemplateVersionId ??
        undefined;
      await apiRequest(
        `/admin/templates/${encodeURIComponent(current.templateId)}/hide`,
        {
          method: 'POST',
          body: {
            reason,
            ...(publishedVersionId
              ? { expectedContentVersionId: publishedVersionId }
              : {}),
          },
        },
      );
      if (current.status !== 'CLOSED') {
        await apiRequest(
          `/admin/templates/reports/${encodeURIComponent(current.id)}`,
          {
            method: 'PATCH',
            body: {
              status: 'CLOSED',
              notes: `Hidden template: ${reason}`,
            },
          },
        );
      }
      setHideReason('');
      setSelectedId('');
      toast.success(t('adminVersionHidden'));
      onMutated();
      await load(undefined, 1);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-embedded" style={{ display: 'grid', gap: '1rem' }}>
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
            {t('adminReportStatus')}
            <select
              value={status}
              disabled={busy}
              onChange={(e) =>
                setStatus(e.target.value as 'OPEN' | 'REVIEWED' | 'CLOSED')
              }
            >
              <option value="OPEN">{t('adminNew')}</option>
              <option value="REVIEWED">{t('adminReviewed')}</option>
              <option value="CLOSED">{t('adminClosed')}</option>
            </select>
          </label>
        </div>

        {!loading && (
          <span className="kc-admin-count-pill font-mono-typing">
            {rows.length}
          </span>
        )}
      </div>

      {/* Full-width Data Table */}
      <div className="kc-admin-table-card">
        {loading ? (
          <p role="status" className="kc-admin-table__empty">
            {t('adminLoading')}
          </p>
        ) : (
          <div className="kc-admin-table-wrap">
            <table className="kc-admin-table">
              <thead>
                <tr>
                  <th>{t('adminReports')}</th>
                  <th>{t('adminReason')}</th>
                  <th>Reporter</th>
                  <th>Date</th>
                  <th>{t('adminStatus')}</th>
                  <th style={{ textAlign: 'right' }}>{t('adminEdit')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="kc-admin-table__empty">
                      {t('adminEmpty')}
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr
                      key={row.id}
                      className="is-clickable"
                      onClick={() => {
                        setSelectedId(row.id);
                        setHideReason('');
                      }}
                    >
                      <td>
                        <button
                          type="button"
                          className="kc-admin-table__title-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(row.id);
                            setHideReason('');
                          }}
                        >
                          {row.template?.title ?? row.reasonCode} (v
                          {row.contentVersion.versionNo})
                        </button>
                        {row.description && (
                          <div className="kc-admin-list-sub">
                            {row.description.slice(0, 72)}
                            {row.description.length > 72 ? '…' : ''}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="kc-admin-id-pill font-mono-typing">
                          {row.reasonCode}
                        </span>
                      </td>
                      <td>{row.reporter.username}</td>
                      <td className="kc-admin-list-sub">
                        {formatAdminDate(row.createdAt, locale)}
                      </td>
                      <td>
                        <AdminStatusBadge status={row.status} />
                      </td>
                      <td
                        style={{ textAlign: 'right' }}
                        className="kc-admin-table__action"
                      >
                        {t('adminUpdateReport')} →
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
        onFirst={() => void load(undefined, 1)}
        onNext={() => {
          if (nextCursor) void load(nextCursor, pageNum + 1);
        }}
      />

      {/* Slide-over Drawer: Report Inspection & Actions */}
      <AdminSlideOverDrawer
        open={!!current}
        onOpenChange={(open) => {
          if (!open) setSelectedId('');
        }}
        title={
          current
            ? `${current.template?.title ?? current.reasonCode} · v${current.contentVersion.versionNo}`
            : ''
        }
        subtitle={
          current
            ? `${current.reasonCode} · ${current.reporter.username} · ${formatAdminDate(current.createdAt, locale)}`
            : undefined
        }
        badge={
          current ? <AdminStatusBadge status={current.status} /> : undefined
        }
        closeLabel={t('cancel')}
      >
        {current && (
          <>
            {current.description && (
              <div className="kc-drawer-section kc-drawer-section--danger">
                <strong
                  className="font-mono-typing"
                  style={{ fontSize: '0.78rem' }}
                >
                  {current.reasonCode}
                </strong>
                <p style={{ margin: 0, fontSize: '0.86rem' }}>
                  {current.description}
                </p>
              </div>
            )}

            <div className="kc-drawer-section">
              <pre
                className="review-content font-mono-typing"
                style={{ margin: 0 }}
              >
                {current.contentVersion.contentText}
              </pre>
              {!isTemplatePublic && (
                <p className="kc-admin-field-hint" style={{ margin: 0 }}>
                  {t('adminTemplateAlreadyHidden')}
                </p>
              )}
            </div>

            {current.status !== 'CLOSED' && (
              <div className="kc-drawer-section">
                <h3 style={{ margin: 0, fontSize: '0.9rem' }}>
                  {t('adminUpdateReport')}
                </h3>
                <form
                  key={current.id}
                  onSubmit={(e) => void handleUpdateReport(e)}
                >
                  <label>
                    {t('adminNewStatus')}
                    <select name="status">
                      {current.status === 'OPEN' && (
                        <option value="REVIEWED">{t('adminReviewed')}</option>
                      )}
                      <option value="CLOSED">{t('adminClosed')}</option>
                    </select>
                  </label>
                  <label>
                    {t('adminNotes')}
                    <textarea name="notes" maxLength={1000} rows={3} />
                  </label>
                  <div>
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={busy || loading}
                    >
                      {t('adminUpdateReport')}
                    </Button>
                  </div>
                </form>
              </div>
            )}

            {isTemplatePublic && (
              <div className="kc-drawer-section kc-drawer-section--danger">
                <h3 style={{ margin: 0, fontSize: '0.9rem' }}>
                  {t('adminHideReportedTemplate')}
                </h3>
                <form onSubmit={(e) => void handleHideAndClose(e)}>
                  <label>
                    {t('adminReason')}
                    <textarea
                      rows={2}
                      maxLength={500}
                      required
                      value={hideReason}
                      placeholder={t('adminHideReasonPlaceholder')}
                      onChange={(e) => setHideReason(e.target.value)}
                    />
                  </label>
                  <div>
                    <Button type="submit" variant="accent" disabled={busy}>
                      <TbEyeOff size={16} aria-hidden="true" />
                      {t('adminHideReportedTemplate')}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </>
        )}
      </AdminSlideOverDrawer>
    </div>
  );
}

export function AdminModerationPage({
  defaultTab = 'reviews',
}: {
  defaultTab?: ModerationTab;
} = {}) {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab');
  const activeTab: ModerationTab =
    rawTab === 'reviews' || rawTab === 'reports' || rawTab === 'hide-requests'
      ? rawTab
      : defaultTab;

  const [counts, setCounts] = useState({
    reviews: 0,
    reports: 0,
    hideRequests: 0,
  });

  function loadCounts() {
    void apiRequest<{
      counts: {
        pendingTemplateReviews: number;
        openTemplateReports: number;
        pendingHideRequests: number;
      };
    }>('/admin/overview')
      .then((res) => {
        setCounts({
          reviews: res.data.counts.pendingTemplateReviews,
          reports: res.data.counts.openTemplateReports,
          hideRequests: res.data.counts.pendingHideRequests,
        });
      })
      .catch(() => undefined);
  }

  useEffect(() => {
    loadCounts();
  }, [activeTab]);

  function setTab(next: ModerationTab) {
    setParams(next === 'reviews' ? {} : { tab: next }, { replace: true });
  }

  const tabs: {
    key: ModerationTab;
    label: string;
    count: number;
    icon: typeof TbFileText;
  }[] = [
    {
      key: 'reviews',
      label: t('adminReviews'),
      count: counts.reviews,
      icon: TbFileText,
    },
    {
      key: 'reports',
      label: t('adminReports'),
      count: counts.reports,
      icon: TbFlag,
    },
    {
      key: 'hide-requests',
      label: t('hideRequests'),
      count: counts.hideRequests,
      icon: TbShield,
    },
  ];

  return (
    <section className="page admin-page">
      <PageHeading title={t('adminModerationCenter')} />

      <div className="kc-roadmap-tabs" role="tablist">
        {tabs.map(({ key, label, count, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className={activeTab === key ? 'is-active' : ''}
            onClick={() => setTab(key)}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
            {count > 0 && (
              <span className="kc-tab-badge font-mono-typing">{count}</span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'reviews' && <AdminTemplateReviewsPage embedded />}
      {activeTab === 'reports' && (
        <TemplateReportsPanel onMutated={loadCounts} />
      )}
      {activeTab === 'hide-requests' && <AdminHideRequestsPage embedded />}
    </section>
  );
}
