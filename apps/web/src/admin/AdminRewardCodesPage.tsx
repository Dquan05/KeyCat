import { useContext, useState, type FormEvent } from 'react';
import { TbCheck, TbCopy, TbHourglass, TbPlus, TbTicket } from 'react-icons/tb';
import * as Dialog from '@radix-ui/react-dialog';
import { apiRequest } from '../auth/auth-api';
import { rewardCodeMessage } from '../cat-house/reward-codes-api';
import { Button } from '../components/ui/Button';
import { LocaleContext, useT } from '../Locale';
import {
  AdminDataTable,
  AdminDialogFooter,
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

type RewardCode = {
  id: string;
  code: string;
  fish: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
};
const path = '/admin/reward-codes';

export function AdminRewardCodesPage() {
  const locale = useContext(LocaleContext);
  const t = useT();
  const number = new Intl.NumberFormat(locale);
  const list = useAdminCommerceList<RewardCode>(path);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [feedback, setFeedback] = useState<{
    message: string;
    error?: boolean;
  } | null>(null);
  const now = Date.now();
  const rows = list.items.map((item) => ({
    ...item,
    state:
      Date.parse(item.expiresAt) <= now
        ? 'expired'
        : item.usedCount >= item.maxUses
          ? 'full'
          : 'active',
  }));
  const active = rows.filter((row) => row.state === 'active').length;
  const busy = list.loading || list.loadingMore;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const values = new FormData(event.currentTarget);
    setCreating(true);
    setCreateError('');
    setFeedback(null);
    try {
      const { data } = await apiRequest<RewardCode>(path, {
        method: 'POST',
        body: {
          code: values.get('code'),
          fish: Number(values.get('fish')),
          maxUses: Number(values.get('maxUses')),
          expiresAt: new Date(String(values.get('expiresAt'))).toISOString(),
        },
      });
      list.setItems((current) => [
        data,
        ...current.filter(({ id }) => id !== data.id),
      ]);
      setOpen(false);
      setFeedback({ message: t('rewardCodeCreated') });
    } catch (cause) {
      setCreateError(rewardCodeMessage(cause, t));
    } finally {
      setCreating(false);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setFeedback({ message: t('adminRewardCopied') });
    } catch {
      setFeedback({ message: t('adminRewardCopyFailed'), error: true });
    }
  }

  return (
    <section className="page admin-commerce-page">
      <AdminCommerceMetrics
        loading={list.loading || Boolean(list.error && !list.items.length)}
        items={[
          {
            label: t('rewardCodeActive'),
            value: number.format(active),
            icon: TbTicket,
            tone: 'green',
          },
          {
            label: t('rewardCodeUsage'),
            value: number.format(
              rows.reduce((sum, row) => sum + row.usedCount, 0),
            ),
            icon: TbCheck,
            tone: 'slate',
          },
          {
            label: t('adminRewardClosed'),
            value: number.format(rows.length - active),
            icon: TbHourglass,
            tone: 'amber',
          },
        ]}
      />
      <section
        className="admin-commerce-panel"
        aria-labelledby="admin-reward-list"
        aria-busy={busy}
      >
        <div className="admin-commerce-panel-heading">
          <h1 id="admin-reward-list">{t('adminRewardList')}</h1>
          <div className="admin-commerce-actions">
            <AdminCommerceRefresh disabled={busy} onClick={list.refresh} />
            <AdminFormModal
              open={open}
              onOpenChange={(next) => {
                if (!creating) {
                  setCreateError('');
                  setOpen(next);
                }
              }}
              title={t('rewardCodeCreate')}
              subtitle={t('adminRewardCreationHint')}
              closeLabel={t('adminCommerceClose')}
              trigger={
                <Button type="button" disabled={busy}>
                  <TbPlus size={17} aria-hidden="true" />
                  {t('rewardCodeCreate')}
                </Button>
              }
            >
              <form className="admin-commerce-reward-form" onSubmit={create}>
                <div className="admin-commerce-field-wide">
                  <label>
                    {t('rewardCodeInput')}
                    <input
                      name="code"
                      autoComplete="off"
                      autoCapitalize="characters"
                      pattern="[A-Za-z0-9][A-Za-z0-9\-]{3,39}"
                      maxLength={40}
                      required
                      aria-describedby="admin-reward-format"
                    />
                  </label>
                  <small id="admin-reward-format">
                    {t('adminRewardFormat')}
                  </small>
                </div>
                <label>
                  {t('rewardCodeFish')}
                  <input
                    name="fish"
                    type="number"
                    min="1"
                    max="100000"
                    required
                  />
                </label>
                <label>
                  {t('rewardCodeLimit')}
                  <input
                    name="maxUses"
                    type="number"
                    min="1"
                    max="1000000"
                    required
                  />
                </label>
                <label className="admin-commerce-field-wide">
                  {t('rewardCodeExpiresAt')}
                  <input name="expiresAt" type="datetime-local" required />
                </label>
                {createError && (
                  <p
                    className="admin-commerce-field-wide notice notice-error"
                    role="alert"
                  >
                    {createError}
                  </p>
                )}
                <div className="admin-commerce-field-wide">
                  <AdminDialogFooter>
                    <Dialog.Close asChild>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={creating}
                      >
                        {t('cancel')}
                      </Button>
                    </Dialog.Close>
                    <Button type="submit" disabled={creating}>
                      {t(creating ? 'loading' : 'rewardCodeCreate')}
                    </Button>
                  </AdminDialogFooter>
                </div>
              </form>
            </AdminFormModal>
          </div>
        </div>
        {feedback && (
          <p
            className={`admin-commerce-feedback notice${feedback.error ? ' notice-error' : ''}`}
            role={feedback.error ? 'alert' : 'status'}
          >
            {feedback.message}
          </p>
        )}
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
        {!list.loading && !list.error && !rows.length && (
          <p className="admin-commerce-state">{t('rewardCodeEmpty')}</p>
        )}
        {rows.length > 0 && (
          <>
            <AdminDataTable
              className="admin-commerce-table"
              aria-labelledby="admin-reward-list"
              role="table"
            >
              <thead role="rowgroup">
                <tr role="row">
                  {(
                    [
                      'rewardCodeInput',
                      'rewardCodeFish',
                      'rewardCodeUsage',
                      'rewardCodeExpiresAt',
                      'status',
                      'adminRewardCopy',
                    ] as const
                  ).map((key) => (
                    <th key={key} scope="col" role="columnheader">
                      {t(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {rows.map((row) => (
                  <tr key={row.id} role="row">
                    <th
                      scope="row"
                      role="rowheader"
                      className="admin-commerce-item-key"
                    >
                      <code className="admin-commerce-code">{row.code}</code>
                    </th>
                    <td role="cell" data-label={t('rewardCodeFish')}>
                      <strong className="admin-commerce-numbers">
                        {number.format(row.fish)}
                      </strong>{' '}
                      {t('fishCoins')}
                    </td>
                    <td role="cell" data-label={t('rewardCodeUsage')}>
                      <span className="admin-commerce-numbers">
                        {number.format(row.usedCount)} /{' '}
                        {number.format(row.maxUses)}
                      </span>
                      <progress
                        className="admin-commerce-progress"
                        value={row.usedCount}
                        max={row.maxUses}
                        aria-label={`${t('rewardCodeUsage')} ${row.code}`}
                      />
                    </td>
                    <td role="cell" data-label={t('rewardCodeExpiresAt')}>
                      {formatAdminDate(row.expiresAt, locale)}
                    </td>
                    <td
                      role="cell"
                      className="admin-commerce-item-status"
                      data-label={t('status')}
                    >
                      <AdminStatusBadge
                        status={
                          row.state === 'active'
                            ? 'ACTIVE'
                            : row.state === 'full'
                              ? 'PENDING'
                              : 'CLOSED'
                        }
                        label={t(
                          row.state === 'active'
                            ? 'rewardCodeActive'
                            : row.state === 'full'
                              ? 'rewardCodeFull'
                              : 'paymentExpired',
                        )}
                      />
                    </td>
                    <td role="cell" className="admin-commerce-item-action">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => void copy(row.code)}
                        aria-label={`${t('adminRewardCopy')} ${row.code}`}
                        title={t('adminRewardCopy')}
                      >
                        <TbCopy size={18} aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </AdminDataTable>
            <AdminCommerceListFooter
              count={rows.length}
              more={!!list.cursor}
              loading={list.loadingMore}
              onMore={() => void list.loadMore()}
            />
          </>
        )}
      </section>
    </section>
  );
}
