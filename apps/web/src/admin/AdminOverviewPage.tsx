import { useEffect, useState } from 'react';
import {
  TbArrowRight,
  TbBook2,
  TbShoppingBag,
  TbUsers,
} from 'react-icons/tb';
import { Link } from 'react-router';
import { apiRequest } from '../auth/auth-api';
import { Card } from '../components/ui/Card';
import { PageHeading } from '../components/ui/PageHeading';
import { useT } from '../Locale';
import { adminGroups } from './admin-navigation';

type OverviewCounts = {
  users: number | null;
  lessons: number | null;
  shopItems: number | null;
};

export function AdminOverviewPage() {
  const t = useT();
  const [counts, setCounts] = useState<OverviewCounts>({
    users: null,
    lessons: null,
    shopItems: null,
  });

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      apiRequest<{ items: unknown[] }>('/admin/users?limit=100'),
      apiRequest<{ items: unknown[] }>('/admin/lessons?limit=100'),
      apiRequest<{ items: unknown[] }>('/admin/shop-items'),
    ]).then(([usersRes, lessonsRes, shopRes]) => {
      if (!active) return;
      setCounts({
        users:
          usersRes.status === 'fulfilled'
            ? usersRes.value.data.items.length
            : null,
        lessons:
          lessonsRes.status === 'fulfilled'
            ? lessonsRes.value.data.items.length
            : null,
        shopItems:
          shopRes.status === 'fulfilled'
            ? shopRes.value.data.items.length
            : null,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const kpis = [
    {
      label: t('adminUsers'),
      value: counts.users,
      to: '/admin/users',
      icon: TbUsers,
      accent: 'blue',
    },
    {
      label: t('adminLessons'),
      value: counts.lessons,
      to: '/admin/lessons',
      icon: TbBook2,
      accent: 'emerald',
    },
    {
      label: t('adminShopItems'),
      value: counts.shopItems,
      to: '/admin/shop-items',
      icon: TbShoppingBag,
      accent: 'terra',
    },
  ] as const;

  return (
    <section className="page admin-page">
      <PageHeading
        title={t('admin')}
        description={t('adminOverviewDescription')}
      />

      <div className="kc-admin-kpis">
        {kpis.map(({ label, value, to, icon: Icon, accent }) => (
          <Link to={to} key={to} className="kc-admin-kpi-link">
            <Card spotlight className="kc-admin-kpi-card">
              <span className={`kc-kpi-icon kc-kpi-icon--${accent}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <div>
                <small>{label}</small>
                <strong className="font-mono-typing">
                  {value == null ? '—' : value}
                </strong>
              </div>
              <TbArrowRight size={17} className="kc-admin-kpi-arrow" aria-hidden="true" />
            </Card>
          </Link>
        ))}
      </div>

      <div className="admin-overview">
        {adminGroups.map(({ title, items }) => (
          <Card
            as="section"
            spotlight
            aria-labelledby={title}
            className="admin-overview-group"
            key={title}
          >
            <h2 id={title}>{t(title)}</h2>
            <ul>
              {items.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <Link to={to}>
                    <Icon size={18} aria-hidden="true" />
                    <span>{t(label)}</span>
                    <TbArrowRight size={16} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </section>
  );
}
