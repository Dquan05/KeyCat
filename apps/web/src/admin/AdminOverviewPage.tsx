import { useContext, useEffect, useState } from 'react';
import {
  TbArrowRight,
  TbBook2,
  TbFileText,
  TbFlag,
  TbGift,
  TbHistory,
  TbPaw,
  TbRefresh,
  TbSettings,
  TbShield,
  TbShoppingBag,
  TbStopwatch,
  TbUsers,
} from 'react-icons/tb';
import { Link } from 'react-router';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { HelpPopover } from '../components/ui/HelpPopover';
import { useToast } from '../components/ui/Toast';
import { LocaleContext, useT } from '../Locale';
import { AdminStatusBadge, formatAdminDate } from './admin-ui';

type OverviewResponse = {
  counts: {
    usersTotal: number;
    usersActive: number;
    usersSuspended: number;
    usersDeleted: number;
    coursesTotal: number;
    lessonsTotal: number;
    lessonsPublished: number;
    lessonsDraft: number;
    speedConfigsPublished: number;
    shopItemsTotal: number;
    pendingTemplateReviews: number;
    openTemplateReports: number;
    pendingHideRequests: number;
  };
  recentAuditLogs: {
    id: string;
    actorId: string;
    actor: { username: string; displayName: string | null } | null;
    action: string;
    targetType: string;
    targetId: string | null;
    createdAt: string;
  }[];
};

export function AdminOverviewPage() {
  const t = useT();
  const toast = useToast();
  const locale = useContext(LocaleContext);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  async function load(manual = false) {
    setLoading(true);
    try {
      const res = await apiRequest<OverviewResponse>('/admin/overview');
      setData(res.data);
      if (manual)
        toast.show({
          type: 'success',
          title: t('adminOverview'),
          desc: t('adminSaved'),
        });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const counts = data?.counts;
  const totalPending = counts
    ? counts.pendingTemplateReviews +
      counts.openTemplateReports +
      counts.pendingHideRequests
    : null;

  const kpis = [
    {
      label: t('adminUsers'),
      value: counts ? counts.usersTotal : null,
      to: '/admin/users',
      icon: TbUsers,
      accent: 'navy',
      priority: false,
    },
    {
      label: t('adminPublishedLessonsKpi'),
      value: counts ? counts.lessonsPublished : null,
      to: '/admin/curriculum',
      icon: TbBook2,
      accent: 'navy',
      priority: false,
    },
    {
      label: t('adminShopItems'),
      value: counts ? counts.shopItemsTotal : null,
      to: '/admin/shop-items',
      icon: TbShoppingBag,
      accent: 'navy',
      priority: false,
    },
    {
      label: t('adminPendingTasksKpi'),
      value: totalPending,
      to: '/admin/moderation',
      icon: TbShield,
      accent: 'orange',
      priority: (totalPending ?? 0) > 0,
    },
  ] as const;

  const quickShortcuts = [
    { to: '/admin/curriculum', label: t('adminCurriculum'), icon: TbBook2 },
    { to: '/admin/speed-configs', label: t('adminSpeedTest'), icon: TbStopwatch },
    { to: '/admin/shop-items', label: t('adminShopItems'), icon: TbShoppingBag },
    { to: '/admin/site-config', label: t('adminSiteConfig'), icon: TbSettings },
    { to: '/admin/payment-orders', label: t('adminTopUps'), icon: TbShoppingBag },
    { to: '/admin/reward-codes', label: t('rewardCodes'), icon: TbGift },
    { to: '/admin/coach-knowledge', label: t('coachKnowledge'), icon: TbSettings },
  ] as const;

  const queueItems = [
    {
      label: t('adminPendingReviewsKpi'),
      count: counts?.pendingTemplateReviews ?? 0,
      to: '/admin/moderation?tab=reviews',
      icon: TbFileText,
    },
    {
      label: t('adminOpenReportsKpi'),
      count: counts?.openTemplateReports ?? 0,
      to: '/admin/moderation?tab=reports',
      icon: TbFlag,
    },
    {
      label: t('adminPendingHideKpi'),
      count: counts?.pendingHideRequests ?? 0,
      to: '/admin/moderation?tab=hide-requests',
      icon: TbShield,
    },
  ];

  const recentLogs = (data?.recentAuditLogs ?? []).slice(0, 4);

  return (
    <section className="page admin-page">
      <h1 className="sr-only">{t('admin')}</h1>

      <div className="kc-bento-stack">
        {/* Bento Row 1: Theme-aware Hero Illustration (8 cols) + Quick Shortcuts (4 cols) */}
        <div className="kc-bento-row-top">
          <div className="kc-bento-hero-art">
            <img
              src="/assets/admin-hero-light.png"
              alt={t('adminOverview')}
              className="kc-bento-hero-art__img kc-bento-hero-art__img--light"
            />
            <img
              src="/assets/admin-hero-dark.png"
              alt={t('adminOverview')}
              className="kc-bento-hero-art__img kc-bento-hero-art__img--dark"
            />
            <div className="kc-bento-hero-art__actions">
              <HelpPopover title={t('adminOverview')}>
                <p>{t('adminOverviewDescription')}</p>
              </HelpPopover>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => void load(true)}
              >
                <TbRefresh size={15} aria-hidden="true" />
                {t('retry')}
              </Button>
            </div>
          </div>

          <Card as="section" className="kc-bento-shortcuts">
            <div className="kc-bento-shortcuts__head">
              <span>{t('adminQuickAccess')}</span>
              <TbPaw size={16} color="#dc6b51" aria-hidden="true" />
            </div>
            <div className="kc-bento-shortcut-grid">
              {quickShortcuts.map(({ to, label, icon: Icon }) => (
                <Link to={to} key={to} className="kc-bento-shortcut-link">
                  <Icon size={18} color="#dc6b51" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          </Card>
        </div>

        {/* Bento Row 2: 4 Uniform KPI Cards */}
        <div className="kc-admin-kpis" style={{ marginBottom: 0 }}>
          {kpis.map(({ label, value, to, icon: Icon, accent, priority }) => (
            <Link to={to} key={to} className="kc-admin-kpi-link">
              <Card
                className={`kc-admin-kpi-card${priority ? ' kc-admin-kpi-card--priority' : ''}`}
              >
                <span className={`kc-kpi-icon kc-kpi-icon--${accent}`}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                <div style={{ minWidth: 0 }}>
                  <small>{label}</small>
                  <strong className="font-mono-typing">
                    {loading ? '…' : value == null ? '—' : value}
                  </strong>
                </div>
                <TbArrowRight
                  size={17}
                  className="kc-admin-kpi-arrow"
                  aria-hidden="true"
                />
              </Card>
            </Link>
          ))}
        </div>

        {/* Bento Row 3: Pending Queue (5 cols) + Recent Activity (7 cols, max 4 items) */}
        <div className="kc-bento-split">
          <Card as="section" className="kc-admin-queue-card">
            <div className="kc-admin-card-header">
              <h2>{t('adminPendingQueueTitle')}</h2>
              {totalPending !== null && (
                <AdminStatusBadge
                  status={totalPending > 0 ? 'PENDING' : 'ACTIVE'}
                  label={String(totalPending)}
                />
              )}
            </div>
            <ul className="kc-admin-queue-list">
              {queueItems.map(({ label, count, to, icon: Icon }) => (
                <li key={to}>
                  <Link to={to} className="kc-admin-queue-row">
                    <span className="kc-admin-queue-row__left">
                      <Icon size={18} aria-hidden="true" />
                      <span>{label}</span>
                    </span>
                    <span className="kc-admin-queue-row__right">
                      <strong
                        className={`font-mono-typing${count > 0 ? ' is-pending' : ''}`}
                      >
                        {loading ? '…' : count}
                      </strong>
                      <TbArrowRight size={15} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card as="section" className="kc-admin-activity-card">
            <div className="kc-admin-card-header">
              <h2>{t('adminRecentActivityTitle')}</h2>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/admin/audit-logs">
                  <TbHistory size={16} aria-hidden="true" />
                  {t('adminAudit')}
                </Link>
              </Button>
            </div>
            {loading ? (
              <p role="status">{t('adminLoading')}</p>
            ) : recentLogs.length ? (
              <ul className="kc-admin-activity-list">
                {recentLogs.map((log) => (
                  <li key={log.id} className="kc-admin-activity-item">
                    <div>
                      <strong>{log.action}</strong>
                      <span className="kc-admin-list-sub">
                        {log.actor?.username ?? log.actorId.slice(0, 8)} ·{' '}
                        {log.targetType}
                      </span>
                    </div>
                    <time dateTime={log.createdAt} className="kc-admin-id-pill">
                      {formatAdminDate(log.createdAt, locale)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-state">{t('adminEmpty')}</p>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}
