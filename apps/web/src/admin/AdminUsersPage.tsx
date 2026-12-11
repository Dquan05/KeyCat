import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import { TbCheck, TbSearch, TbShieldOff, TbX } from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { PageHeading } from '../components/ui/PageHeading';
import { useToast } from '../components/ui/Toast';
import { LocaleContext, useT } from '../Locale';
import {
  AdminSlideOverDrawer,
  AdminStatusBadge,
  formatAdminDate,
} from './admin-ui';

const HiddenAccountActivity = lazy(async () => ({
  default: (await import('./HiddenAccountActivity')).HiddenAccountActivity,
}));

type AdminUserRow = {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  role: 'MEMBER' | 'ADMIN';
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  emailVerified: boolean;
  createdAt: string;
};

export function AdminUsersPage({
  currentAdminId,
}: {
  currentAdminId?: string;
}) {
  const t = useT();
  const toast = useToast();
  const locale = useContext(LocaleContext);
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function load(pageCursor?: string, nextPageNum = 1) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (roleFilter) params.set('role', roleFilter);
      if (query) params.set('query', query);
      if (pageCursor) params.set('cursor', pageCursor);
      const res = await apiRequest<{ items: AdminUserRow[] }>(
        `/admin/users${params.size ? `?${params}` : ''}`,
      );
      setRows(res.data.items);
      setSelectedId((prev) =>
        res.data.items.some((u) => u.id === prev) ? prev : '',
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
  }, [statusFilter, roleFilter, query]);

  const current = rows.find((u) => u.id === selectedId) ?? null;

  async function handleStatusChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || busy) return;
    const fd = new FormData(event.currentTarget);
    const nextStatus = current.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    const reason = String(fd.get('reason') ?? '').trim();
    if (!reason) {
      toast.error(t('adminEnterReason'));
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/admin/users/${current.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, reason },
      });
      toast.success(t('adminSaved'));
      await load(cursor ?? undefined, pageNum);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleVisibilityChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || busy) return;
    const fd = new FormData(event.currentTarget);
    const reason = String(fd.get('reason') ?? '').trim();
    if (!reason) {
      toast.error(t('adminEnterReason'));
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/admin/users/${current.id}/visibility`, {
        method: 'PATCH',
        body: {
          action: current.status === 'DELETED' ? 'RESTORE' : 'HIDE',
          reason,
        },
      });
      toast.success(t('adminSaved'));
      await load(cursor ?? undefined, pageNum);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page admin-page">
      <PageHeading title={t('adminUsers')} />

      {/* Search-First Toolbar -> Filters -> Count */}
      <div className="kc-admin-toolbar" style={{ marginBottom: '1rem' }}>
        <div className="kc-admin-toolbar__group">
          <form
            className="kc-admin-toolbar__group"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(
                String(new FormData(e.currentTarget).get('query') ?? '').trim(),
              );
            }}
          >
            <Input
              key={query}
              name="query"
              defaultValue={query}
              placeholder={t('findAccount')}
              maxLength={100}
              style={{ width: '15rem' }}
            />
            <Button type="submit" variant="accent" size="sm" disabled={busy}>
              <TbSearch size={15} aria-hidden="true" />
              {t('search')}
            </Button>
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setQuery('')}
              >
                <TbX size={15} aria-hidden="true" />
              </Button>
            )}
          </form>

          <select
            aria-label={t('adminAccountStatus')}
            value={statusFilter}
            disabled={busy}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">{t('allAccountStatuses')}</option>
            <option value="ACTIVE">{t('activeAccount')}</option>
            <option value="SUSPENDED">{t('suspendedAccount')}</option>
            <option value="DELETED">{t('hiddenAccount')}</option>
          </select>

          <select
            aria-label={t('adminRole')}
            value={roleFilter}
            disabled={busy}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="">{t('adminAllRoles')}</option>
            <option value="MEMBER">{t('adminRoleMember')}</option>
            <option value="ADMIN">{t('adminRoleAdmin')}</option>
          </select>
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
                  <th>{t('adminUsers')}</th>
                  <th>Email</th>
                  <th>{t('adminRole')}</th>
                  <th>{t('adminEmailVerified')}</th>
                  <th>{t('adminCreatedAt')}</th>
                  <th>{t('adminStatus')}</th>
                  <th style={{ textAlign: 'right' }}>{t('adminEdit')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="kc-admin-table__empty">
                      {t('adminEmpty')}
                    </td>
                  </tr>
                ) : (
                  rows.map((user) => (
                    <tr
                      key={user.id}
                      className="is-clickable"
                      onClick={() => setSelectedId(user.id)}
                    >
                      <td>
                        <button
                          type="button"
                          className="kc-admin-table__title-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(user.id);
                          }}
                        >
                          {user.username}
                        </button>
                        {user.id === currentAdminId && (
                          <span
                            className="kc-role-chip"
                            style={{ marginLeft: '0.45rem' }}
                          >
                            YOU
                          </span>
                        )}
                      </td>
                      <td className="kc-admin-list-sub">{user.email}</td>
                      <td>
                        <span className="kc-role-chip">{user.role}</span>
                      </td>
                      <td>
                        {user.emailVerified ? (
                          <span className="kc-verified-yes">
                            <TbCheck size={15} /> {t('adminYes')}
                          </span>
                        ) : (
                          <span className="kc-admin-list-sub">
                            {t('adminNo')}
                          </span>
                        )}
                      </td>
                      <td className="kc-admin-list-sub">
                        {formatAdminDate(user.createdAt, locale)}
                      </td>
                      <td>
                        <AdminStatusBadge status={user.status} />
                      </td>
                      <td
                        style={{ textAlign: 'right' }}
                        className="kc-admin-table__action"
                      >
                        {t('adminEdit')} →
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

      {/* Slide-over Drawer: Account Details & Actions */}
      <AdminSlideOverDrawer
        open={!!current}
        onOpenChange={(open) => {
          if (!open) setSelectedId('');
        }}
        title={current ? current.displayName || current.username : ''}
        subtitle={
          current ? `@${current.username} · ${current.email}` : undefined
        }
        badge={
          current ? <AdminStatusBadge status={current.status} /> : undefined
        }
        closeLabel={t('cancel')}
      >
        {current && (
          <>
            <dl className="kc-admin-meta-grid">
              <div className="kc-admin-meta-item">
                <dt>{t('adminRole')}</dt>
                <dd>
                  <span className="kc-role-chip">{current.role}</span>
                </dd>
              </div>
              <div className="kc-admin-meta-item">
                <dt>{t('adminEmailVerified')}</dt>
                <dd>
                  {current.emailVerified ? (
                    <span className="kc-verified-yes">
                      <TbCheck size={15} /> {t('adminYes')}
                    </span>
                  ) : (
                    t('adminNo')
                  )}
                </dd>
              </div>
              <div className="kc-admin-meta-item">
                <dt>{t('adminCreatedAt')}</dt>
                <dd>{formatAdminDate(current.createdAt, locale)}</dd>
              </div>
              <div className="kc-admin-meta-item">
                <dt>ID</dt>
                <dd className="font-mono-typing">{current.id}</dd>
              </div>
            </dl>

            {current.status === 'DELETED' && (
              <Suspense fallback={<p role="status">{t('adminLoading')}</p>}>
                <HiddenAccountActivity key={current.id} id={current.id} />
              </Suspense>
            )}

            {current.id !== currentAdminId && current.status !== 'DELETED' && (
              <div
                className={`kc-drawer-section ${
                  current.status === 'SUSPENDED'
                    ? 'kc-drawer-section--success'
                    : 'kc-drawer-section--warning'
                }`}
              >
                <h3 style={{ margin: 0, fontSize: '0.92rem' }}>
                  {current.status === 'SUSPENDED'
                    ? t('adminRestore')
                    : t('adminSuspend')}
                </h3>
                <p className="kc-admin-list-sub" style={{ margin: 0 }}>
                  {t('adminUserStatusHelp')}
                </p>
                <form
                  key={`status-${current.id}-${current.status}`}
                  aria-label={t('adminAccountStatus')}
                  onSubmit={(e) => void handleStatusChange(e)}
                >
                  <label>
                    {t('adminReason')}
                    <input name="reason" required maxLength={500} />
                  </label>
                  <div>
                    <Button type="submit" variant="accent" disabled={busy}>
                      {current.status === 'SUSPENDED'
                        ? t('adminRestore')
                        : t('adminSuspend')}
                    </Button>
                  </div>
                </form>
              </div>
            )}

            {current.id !== currentAdminId && (
              <div
                className={`kc-drawer-section ${
                  current.status === 'DELETED'
                    ? 'kc-drawer-section--success'
                    : 'kc-drawer-section--danger'
                }`}
              >
                <h3 style={{ margin: 0, fontSize: '0.92rem' }}>
                  {t(
                    current.status === 'DELETED'
                      ? 'restoreHiddenAccount'
                      : 'softDeleteAccount',
                  )}
                </h3>
                <p className="kc-admin-list-sub" style={{ margin: 0 }}>
                  {t(
                    current.status === 'DELETED'
                      ? 'restoreHiddenDescription'
                      : 'softDeleteDescription',
                  )}
                </p>
                <form
                  key={`visibility-${current.id}-${current.status}`}
                  onSubmit={(e) => void handleVisibilityChange(e)}
                >
                  <label>
                    {t('adminReason')}
                    <input name="reason" required maxLength={500} />
                  </label>
                  <div>
                    <Button type="submit" variant="outline" disabled={busy}>
                      <TbShieldOff size={16} aria-hidden="true" />
                      {t('adminConfirm')}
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
