import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { TbSearch, TbX } from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { PageHeading } from '../components/ui/PageHeading';
import { useToast } from '../components/ui/Toast';
import { LocaleContext, useT } from '../Locale';
import { AdminSlideOverDrawer, formatAdminDate } from './admin-ui';

const AUDIT_ACTIONS = [
  'COURSE_CREATE',
  'COURSE_UPDATE',
  'SECTION_CREATE',
  'SECTION_UPDATE',
  'LESSON_CREATE',
  'LESSON_DRAFT',
  'LESSON_PUBLISH',
  'SPEED_CREATE',
  'SPEED_DRAFT',
  'SPEED_PUBLISH',
  'SPEED_ARCHIVE',
  'TEMPLATE_APPROVE',
  'TEMPLATE_REJECT',
  'TEMPLATE_HIDE',
  'TEMPLATE_REPORT_UPDATE',
  'REQUEST_APPROVED',
  'REQUEST_REJECTED',
  'USER_SUSPEND',
  'USER_RESTORE',
  'USER_SOFT_DELETE',
  'USER_RESTORE_DELETED',
  'THEME_CREATE',
  'THEME_UPDATE',
  'BANNER_CREATE',
  'BANNER_UPDATE',
  'SITE_SETTING_UPDATE',
  'SHOP_ITEM_CREATE',
  'SHOP_ITEM_UPDATE',
];

const QUICK_ACTION_CHIPS = [
  'LESSON_PUBLISH',
  'TEMPLATE_APPROVE',
  'USER_SUSPEND',
  'COURSE_CREATE',
  'SHOP_ITEM_UPDATE',
] as const;

type AuditRow = {
  id: string;
  actorId: string;
  actor?: { username: string; displayName: string | null } | null;
  action: string;
  targetType: string;
  targetId: string | null;
  beforeJson?: unknown;
  afterJson?: unknown;
  requestId?: string | null;
  createdAt: string;
};

export function AdminSystemLogsPage() {
  const t = useT();
  const toast = useToast();
  const locale = useContext(LocaleContext);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [rows, setRows] = useState<AuditRow[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [actionInput, setActionInput] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [loading, setLoading] = useState(true);

  const filteredActionOptions = useMemo(() => {
    const q = actionInput.trim().toUpperCase();
    return AUDIT_ACTIONS.filter((code) => !q || code.includes(q));
  }, [actionInput]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  async function load(pageCursor?: string, nextPageNum = 1) {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (actionFilter) q.set('action', actionFilter);
      if (pageCursor) q.set('cursor', pageCursor);
      const res = await apiRequest<{ items: AuditRow[] }>(
        `/admin/audit-logs${q.size ? `?${q}` : ''}`,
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
    void load(undefined, 1);
  }, [actionFilter]);

  const current = rows.find((r) => r.id === selectedId) ?? null;

  function applyAction(code: string) {
    setActionInput(code);
    setActionFilter(code);
    setDropdownOpen(false);
  }

  return (
    <section className="page admin-page">
      <PageHeading title={t('adminAudit')} />

      <div style={{ display: 'grid', gap: '1rem' }}>
        {/* Clean Toolbar: Bounded Action Filter Dropdown + Quick Chips + Count */}
        <div className="kc-admin-toolbar">
          <div style={{ display: 'grid', gap: '0.55rem', flex: '1 1 20rem' }}>
            <form
              className="kc-admin-toolbar__group"
              onSubmit={(e) => {
                e.preventDefault();
                setActionFilter(actionInput.trim());
                setDropdownOpen(false);
              }}
            >
              <div ref={dropdownRef} className="kc-action-select-wrap">
                <Input
                  aria-label={t('adminAction')}
                  name="action"
                  autoComplete="off"
                  value={actionInput}
                  placeholder={t('adminAction')}
                  maxLength={80}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setActionInput(e.target.value);
                    setDropdownOpen(true);
                  }}
                />
                {dropdownOpen && filteredActionOptions.length > 0 && (
                  <div className="kc-action-select-menu" role="listbox">
                    {filteredActionOptions.map((code) => (
                      <button
                        key={code}
                        type="button"
                        role="option"
                        aria-selected={actionFilter === code}
                        className={`kc-action-select-option font-mono-typing${actionFilter === code ? ' is-active' : ''}`}
                        onClick={() => applyAction(code)}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Button type="submit" variant="accent" size="sm">
                <TbSearch size={15} aria-hidden="true" />
                {t('search')}
              </Button>
              {(actionFilter || actionInput) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => applyAction('')}
                >
                  <TbX size={15} aria-hidden="true" />
                </Button>
              )}
            </form>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              {QUICK_ACTION_CHIPS.map((code) => (
                <button
                  key={code}
                  type="button"
                  className={`kc-pill-btn font-mono-typing${actionFilter === code ? ' is-active' : ''}`}
                  style={{ padding: '0.2rem 0.55rem', fontSize: '0.72rem' }}
                  onClick={() => applyAction(actionFilter === code ? '' : code)}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          {!loading && (
            <span className="kc-admin-count-pill font-mono-typing">
              {rows.length}
            </span>
          )}
        </div>

        {/* Full-width Audit Log Table */}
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
                    <th>{t('adminAction')}</th>
                    <th>{t('adminTarget')}</th>
                    <th>{t('adminActor')}</th>
                    <th>{t('adminCreatedAt')}</th>
                    <th>{t('adminRequestId')}</th>
                    <th style={{ textAlign: 'right' }}>Diff</th>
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
                        onClick={() => setSelectedId(row.id)}
                      >
                        <td>
                          <button
                            type="button"
                            className="kc-admin-table__title-btn font-mono-typing"
                            style={{ color: '#dc6b51' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(row.id);
                            }}
                          >
                            {row.action}
                          </button>
                        </td>
                        <td className="font-mono-typing">
                          {row.targetType}
                          {row.targetId ? ` · ${row.targetId.slice(0, 8)}` : ''}
                        </td>
                        <td>
                          {row.actor?.username
                            ? `@${row.actor.username}`
                            : row.actorId.slice(0, 8)}
                        </td>
                        <td className="kc-admin-list-sub">
                          {formatAdminDate(row.createdAt, locale)}
                        </td>
                        <td className="kc-admin-list-sub font-mono-typing">
                          {row.requestId ? row.requestId.slice(0, 12) : '—'}
                        </td>
                        <td
                          style={{ textAlign: 'right' }}
                          className="kc-admin-table__action"
                        >
                          Diff →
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
          disabled={loading}
          prevLabel={`← ${t('adminFirstPage')}`}
          nextLabel={`${t('adminNextPage')} →`}
          onFirst={() => void load(undefined, 1)}
          onNext={() => {
            if (nextCursor) void load(nextCursor, pageNum + 1);
          }}
        />

        {/* Slide-over Drawer: Audit Log Detail & JSON Diff */}
        <AdminSlideOverDrawer
          open={!!current}
          onOpenChange={(open) => {
            if (!open) setSelectedId('');
          }}
          title={current?.action ?? ''}
          subtitle={
            current
              ? `${current.targetType}${current.targetId ? ` · ${current.targetId}` : ''}`
              : undefined
          }
          badge={
            current ? (
              <time className="kc-admin-id-pill" dateTime={current.createdAt}>
                {formatAdminDate(current.createdAt, locale)}
              </time>
            ) : undefined
          }
          closeLabel={t('cancel')}
        >
          {current && (
            <>
              <dl className="kc-admin-meta-grid">
                <div className="kc-admin-meta-item">
                  <dt>{t('adminActor')}</dt>
                  <dd>
                    {current.actor?.username
                      ? `@${current.actor.username}`
                      : current.actorId}
                  </dd>
                </div>
                <div className="kc-admin-meta-item">
                  <dt>{t('adminTarget')}</dt>
                  <dd className="font-mono-typing">
                    {current.targetType}
                    {current.targetId ? ` · ${current.targetId}` : ''}
                  </dd>
                </div>
                {current.requestId && (
                  <div className="kc-admin-meta-item">
                    <dt>{t('adminRequestId')}</dt>
                    <dd className="font-mono-typing">{current.requestId}</dd>
                  </div>
                )}
              </dl>

              {(current.beforeJson !== undefined ||
                current.afterJson !== undefined) && (
                <div className="kc-admin-json-grid">
                  {current.beforeJson !== undefined && (
                    <div className="kc-admin-json-box">
                      <h3>{t('adminBefore')}</h3>
                      <pre className="kc-admin-json font-mono-typing">
                        {JSON.stringify(current.beforeJson, null, 2)}
                      </pre>
                    </div>
                  )}
                  {current.afterJson !== undefined && (
                    <div className="kc-admin-json-box">
                      <h3>{t('adminAfter')}</h3>
                      <pre className="kc-admin-json font-mono-typing">
                        {JSON.stringify(current.afterJson, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </AdminSlideOverDrawer>
      </div>
    </section>
  );
}
