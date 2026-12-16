import type { IconType } from 'react-icons';
import { TbChevronDown, TbRefresh } from 'react-icons/tb';
import { Button } from '../components/ui/Button';
import { useT } from '../Locale';
import './admin-commerce.css';

export function AdminCommerceMetrics({
  items,
  loading,
}: {
  items: {
    label: string;
    value: string;
    icon: IconType;
    tone: 'green' | 'amber' | 'slate';
  }[];
  loading: boolean;
}) {
  const t = useT();
  return (
    <section
      className="admin-commerce-summary"
      aria-label={t('adminCommerceLoadedSummary')}
    >
      <p>{t('adminCommerceLoadedSummary')}</p>
      <dl className="admin-commerce-metrics" aria-busy={loading}>
        {items.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="admin-commerce-metric">
            <span className="admin-commerce-metric-icon" data-tone={tone}>
              <Icon size={20} aria-hidden="true" />
            </span>
            <div>
              <dt>{label}</dt>
              <dd>{loading ? '—' : value}</dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function AdminCommerceRefresh({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useT();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled}
      onClick={onClick}
    >
      <TbRefresh size={17} aria-hidden="true" />
      {t('adminCommerceRefresh')}
    </Button>
  );
}

export function AdminCommerceListFooter({
  count,
  more,
  loading,
  onMore,
}: {
  count: number;
  more: boolean;
  loading: boolean;
  onMore: () => void;
}) {
  const t = useT();
  return (
    <footer className="admin-commerce-list-footer">
      <p role="status">
        {t('adminCommerceLoadedCount')} <strong>{count}</strong>
      </p>
      {more && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={onMore}
        >
          {t(loading ? 'loading' : 'viewMore')}{' '}
          <TbChevronDown size={15} aria-hidden="true" />
        </Button>
      )}
    </footer>
  );
}
