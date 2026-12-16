import { useContext, useRef, useState, type FormEvent } from 'react';
import { TbCheck, TbClock, TbSearch, TbWallet } from 'react-icons/tb';
import { Button } from '../components/ui/Button';
import { LocaleContext, useT, type CopyKey } from '../Locale';
import {
  AdminDataTable,
  AdminFormModal,
  AdminStatusBadge,
  formatAdminDate,
} from './admin-ui';
import {
  AdminCommerceListFooter,
  AdminCommerceMetrics,
  AdminCommerceRefresh,
} from './admin-commerce-ui';
import { useAdminCommerceList } from './use-admin-commerce-list';

type PaymentOrder = {
  id: string;
  code: number;
  amount: number;
  fish: number;
  status: string;
  provider: string;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  providerLink: string | null;
  userId: string;
  account?: { username: string; email: string };
};

const endpoint = '/admin/payment-orders';
const statuses: Record<string, CopyKey> = {
  PENDING: 'paymentPending',
  PAID: 'paymentPaid',
  EXPIRED: 'paymentExpired',
  CANCELLED: 'paymentCancelled',
};

export function AdminPaymentOrdersPage() {
  const t = useT();
  const locale = useContext(LocaleContext);
  const money = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'VND',
  });
  const number = new Intl.NumberFormat(locale);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [filters, setFilters] = useState('');
  const [selected, setSelected] = useState<PaymentOrder | null>(null);
  const detailsTrigger = useRef<HTMLButtonElement>(null);
  const list = useAdminCommerceList<PaymentOrder>(
    filters ? `${endpoint}?${filters}` : endpoint,
  );
  const paid = list.items.filter((order) => order.status === 'PAID');
  const received = paid.reduce(
    (total, order) =>
      order.provider === 'payos' ? total + order.amount : total,
    0,
  );
  const busy = list.loading || list.loadingMore;

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('status', status);
    if (params.toString() === filters) list.refresh();
    else setFilters(params.toString());
  }

  function clearFilters() {
    setSearch('');
    setStatus('');
    setFilters('');
  }

  const orderStatus = (value: string) => (
    <AdminStatusBadge
      status={value === 'PAID' ? 'SUCCESS' : value}
      label={statuses[value] ? t(statuses[value]) : value}
    />
  );
  const provider = (value: string) =>
    value === 'sandbox'
      ? t('adminPaymentSandbox')
      : value === 'payos'
        ? 'PayOS'
        : value;

  return (
    <section className="page admin-commerce-page">
      <AdminCommerceMetrics
        loading={list.loading || Boolean(list.error && !list.items.length)}
        items={[
          {
            label: t('paymentPaid'),
            value: number.format(paid.length),
            icon: TbCheck,
            tone: 'green',
          },
          {
            label: t('paymentPending'),
            value: number.format(
              list.items.filter((order) => order.status === 'PENDING').length,
            ),
            icon: TbClock,
            tone: 'amber',
          },
          {
            label: t('adminPaymentRealPaid'),
            value: money.format(received),
            icon: TbWallet,
            tone: 'slate',
          },
        ]}
      />

      <section
        className="admin-commerce-panel"
        aria-labelledby="admin-payment-list"
        aria-busy={busy}
      >
        <div className="admin-commerce-panel-heading">
          <h1 id="admin-payment-list">{t('adminPaymentList')}</h1>
          <AdminCommerceRefresh disabled={busy} onClick={list.refresh} />
        </div>
        <form className="admin-commerce-filters" onSubmit={applyFilters}>
          <label>
            {t('paymentSearch')}
            <span className="admin-commerce-search">
              <TbSearch size={17} aria-hidden="true" />
              <input
                type="search"
                maxLength={120}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </span>
          </label>
          <label>
            {t('paymentStatus')}
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">{t('paymentAllStatuses')}</option>
              {Object.entries(statuses).map(([value, key]) => (
                <option key={value} value={value}>
                  {t(key)}
                </option>
              ))}
            </select>
          </label>
          <div className="admin-commerce-actions">
            <Button type="submit" disabled={busy}>
              {t('paymentFilter')}
            </Button>
            {(filters || search || status) && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={clearFilters}
              >
                {t('adminCommerceClearFilters')}
              </Button>
            )}
          </div>
        </form>
        {list.loading && (
          <p className="admin-commerce-state" role="status">
            {t('loading')}
          </p>
        )}
        {list.error && (
          <p className="admin-commerce-state notice notice-error" role="alert">
            {list.error}
          </p>
        )}
        {!list.loading && !list.error && !list.items.length && (
          <p className="admin-commerce-state">
            {t(filters ? 'adminPaymentSearchEmpty' : 'paymentEmpty')}
          </p>
        )}
        {list.items.length > 0 && (
          <>
            <AdminDataTable
              className="admin-commerce-table"
              aria-labelledby="admin-payment-list"
              role="table"
            >
              <thead role="rowgroup">
                <tr role="row">
                  {(
                    [
                      'adminPaymentOrder',
                      'account',
                      'adminPaymentAmount',
                      'paymentStatus',
                      'adminCommerceDetails',
                    ] as const
                  ).map((key) => (
                    <th key={key} scope="col" role="columnheader">
                      {t(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {list.items.map((order) => (
                  <tr key={order.id} role="row">
                    <th
                      scope="row"
                      role="rowheader"
                      className="admin-commerce-item-key"
                    >
                      <strong className="admin-commerce-code">
                        #{order.code}
                      </strong>
                      <small>{formatAdminDate(order.createdAt, locale)}</small>
                    </th>
                    <td role="cell" data-label={t('account')}>
                      <strong>
                        {order.account?.username ?? order.userId ?? '—'}
                      </strong>
                      {order.account?.email && (
                        <small>{order.account.email}</small>
                      )}
                    </td>
                    <td role="cell" data-label={t('adminPaymentAmount')}>
                      <strong className="admin-commerce-numbers">
                        {money.format(order.amount)}
                      </strong>
                      <small>
                        {number.format(order.fish)} {t('fishCoins')}
                      </small>
                    </td>
                    <td
                      role="cell"
                      data-label={t('paymentStatus')}
                      className="admin-commerce-item-status"
                    >
                      {orderStatus(order.status)}
                      <small data-provider={order.provider}>
                        {provider(order.provider)}
                      </small>
                    </td>
                    <td role="cell" className="admin-commerce-item-action">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`${t('adminCommerceDetails')} #${order.code}`}
                        onClick={(event) => {
                          detailsTrigger.current = event.currentTarget;
                          setSelected(order);
                        }}
                      >
                        {t('adminCommerceDetails')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </AdminDataTable>
            <AdminCommerceListFooter
              count={list.items.length}
              more={!!list.cursor}
              loading={list.loadingMore}
              onMore={() => void list.loadMore()}
            />
          </>
        )}
      </section>
      <AdminFormModal
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          detailsTrigger.current?.focus();
        }}
        title={`${t('adminPaymentOrder')} #${selected?.code ?? ''}`}
        closeLabel={t('adminCommerceClose')}
        badge={selected && orderStatus(selected.status)}
      >
        {selected && (
          <dl className="admin-commerce-details">
            <div>
              <dt>{t('account')}</dt>
              <dd>
                {selected.account?.username ?? selected.userId ?? '—'}
                {selected.account?.email && (
                  <small>{selected.account.email}</small>
                )}
              </dd>
            </div>
            <div>
              <dt>{t('adminPaymentAmount')}</dt>
              <dd>
                {money.format(selected.amount)} · {number.format(selected.fish)}{' '}
                {t('fishCoins')}
              </dd>
            </div>
            <div>
              <dt>{t('adminPaymentProvider')}</dt>
              <dd>{provider(selected.provider)}</dd>
            </div>
            <div>
              <dt>{t('adminPaymentProviderRef')}</dt>
              <dd>{selected.providerLink || '—'}</dd>
            </div>
            <div>
              <dt>{t('adminPaymentCreated')}</dt>
              <dd>{formatAdminDate(selected.createdAt, locale)}</dd>
            </div>
            <div>
              <dt>{t('adminPaymentPaidAt')}</dt>
              <dd>{formatAdminDate(selected.paidAt, locale)}</dd>
            </div>
            <div>
              <dt>{t('adminPaymentExpires')}</dt>
              <dd>{formatAdminDate(selected.expiresAt, locale)}</dd>
            </div>
          </dl>
        )}
      </AdminFormModal>
    </section>
  );
}
