import { useEffect, useState, type FormEvent } from 'react';
import { PageHeading } from '../components/ui/PageHeading';
import { apiMessage } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { useToast } from '../components/ui/Toast';
import { useT } from '../Locale';
import { hideRequestLabels } from '../moderation/HideRequestPanel';
import {
  decideHideRequest,
  listHideRequests,
  type AdminHideRequest,
  type HideRequestStatus,
} from '../moderation/moderation-api';
import { AdminSlideOverDrawer, AdminStatusBadge } from './admin-ui';

export function AdminHideRequestsPage({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const t = useT();
  const toast = useToast();
  const [status, setStatus] = useState<HideRequestStatus>('PENDING');
  const [items, setItems] = useState<AdminHideRequest[]>([]);
  const [selected, setSelected] = useState('');
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listHideRequests(status, cursor)
      .then(({ data, meta }) => {
        if (active) {
          setItems(data.items);
          setNextCursor(meta.nextCursor ?? null);
        }
      })
      .catch((cause) => {
        if (active) {
          setItems([]);
          setNextCursor(null);
          toast.error(apiMessage(cause));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [status, cursor, revision]);

  const request = items.find((item) => item.id === selected);
  const stale =
    !!request?.templateId &&
    request.template?.practiceTarget?.publishedTemplateVersionId !==
      request.contentVersionId;

  function reload() {
    setSelected('');
    setCursor(undefined);
    setPageNum(1);
    setRevision((value) => value + 1);
  }

  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request || saving) return;
    const data = new FormData(
      event.currentTarget,
      event.nativeEvent instanceof SubmitEvent
        ? event.nativeEvent.submitter
        : undefined,
    );
    const decision = data.get('decision');
    const reason = String(data.get('reason') ?? '').trim();
    if (decision !== 'APPROVED' && decision !== 'REJECTED') return;
    if (!reason) {
      toast.error(t('adminEnterReason'));
      return;
    }
    setSaving(true);
    try {
      await decideHideRequest(request.id, decision, reason);
      toast.success(t('adminSaved'));
      reload();
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className={embedded ? 'admin-embedded' : 'page admin-page'}
      style={{ display: 'grid', gap: '1rem' }}
    >
      {!embedded && <PageHeading title={t('hideRequests')} />}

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
              disabled={saving}
              onChange={(event) => {
                setStatus(event.target.value as HideRequestStatus);
                reload();
              }}
            >
              {Object.entries(hideRequestLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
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
            {t('adminLoading')}
          </p>
        ) : (
          <div className="kc-admin-table-wrap">
            <table className="kc-admin-table">
              <thead>
                <tr>
                  <th>{t('hideRequests')}</th>
                  <th>Type</th>
                  <th>Requester</th>
                  <th>Version</th>
                  <th>{t('adminStatus')}</th>
                  <th style={{ textAlign: 'right' }}>{t('adminEdit')}</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="kc-admin-table__empty">
                      {t('adminEmpty')}
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr
                      key={item.id}
                      className="is-clickable"
                      onClick={() => {
                        if (!saving) setSelected(item.id);
                      }}
                    >
                      <td>
                        <button
                          type="button"
                          disabled={saving}
                          className="kc-admin-table__title-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(item.id);
                          }}
                        >
                          {item.template?.title ?? item.requester.username}
                        </button>
                        <div className="kc-admin-list-sub">
                          {item.reason.slice(0, 72)}
                          {item.reason.length > 72 ? '…' : ''}
                        </div>
                      </td>
                      <td>
                        {t(
                          item.templateId
                            ? 'templateHideRequest'
                            : 'accountHideRequest',
                        )}
                      </td>
                      <td>{item.requester.username}</td>
                      <td className="font-mono-typing">
                        {item.contentVersion
                          ? `v${item.contentVersion.versionNo}`
                          : '—'}
                      </td>
                      <td>
                        <AdminStatusBadge
                          status={item.status}
                          label={t(hideRequestLabels[item.status])}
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
        disabled={loading || saving}
        prevLabel={`← ${t('adminFirstPage')}`}
        nextLabel={`${t('adminNextPage')} →`}
        onFirst={reload}
        onNext={() => {
          if (nextCursor) {
            setSelected('');
            setCursor(nextCursor);
            setPageNum((p) => p + 1);
          }
        }}
      />

      {/* Slide-over Drawer: Hide Request Detail & Decision */}
      <AdminSlideOverDrawer
        open={!!request && !loading}
        onOpenChange={(open) => {
          if (!open) setSelected('');
        }}
        title={
          request ? (request.template?.title ?? request.requester.username) : ''
        }
        subtitle={
          request
            ? `${request.requester.username}${request.contentVersion ? ` · v${request.contentVersion.versionNo}` : ''}`
            : undefined
        }
        badge={
          request ? (
            <AdminStatusBadge
              status={request.status}
              label={t(hideRequestLabels[request.status])}
            />
          ) : undefined
        }
        closeLabel={t('cancel')}
      >
        {request && (
          <>
            <dl className="kc-admin-meta-grid">
              <div className="kc-admin-meta-item">
                <dt>{t('adminReason')}</dt>
                <dd>{request.reason}</dd>
              </div>
              {request.decisionReason && (
                <div className="kc-admin-meta-item">
                  <dt>{t('hideDecisionReason')}</dt>
                  <dd>{request.decisionReason}</dd>
                </div>
              )}
            </dl>

            {request.status === 'PENDING' && (
              <div className="kc-drawer-section">
                <form key={request.id} onSubmit={decide}>
                  {stale && <p className="notice">{t('staleHideRequest')}</p>}
                  <label>
                    {t('hideDecisionReason')}
                    <textarea name="reason" maxLength={500} rows={3} required />
                  </label>
                  <div className="kc-admin-modal-footer">
                    <Button
                      type="submit"
                      variant="accent"
                      name="decision"
                      value="APPROVED"
                      disabled={saving || stale}
                    >
                      {t('adminApprove')}
                    </Button>
                    <Button
                      type="submit"
                      name="decision"
                      value="REJECTED"
                      variant="outline"
                      disabled={saving}
                    >
                      {t('adminReject')}
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </>
        )}
      </AdminSlideOverDrawer>
    </section>
  );
}
