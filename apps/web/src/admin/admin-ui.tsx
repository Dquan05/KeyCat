import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { TbInbox, TbX } from 'react-icons/tb';
import { Card } from '../components/ui/Card';

type StatusTone = 'success' | 'warning' | 'danger' | 'neutral';

const STATUS_TONES: Record<string, StatusTone> = {
  ACTIVE: 'success',
  PUBLISHED: 'success',
  APPROVED: 'success',
  ON: 'success',
  SUCCESS: 'success',
  OK: 'success',
  DRAFT: 'warning',
  PENDING: 'warning',
  PENDING_REVIEW: 'warning',
  OPEN: 'warning',
  FALLBACK: 'warning',
  SUSPENDED: 'danger',
  REJECTED: 'danger',
  DELETED: 'danger',
  HIDDEN: 'danger',
  ERROR: 'danger',
  FAILED: 'danger',
  ARCHIVED: 'neutral',
  CLOSED: 'neutral',
  REVIEWED: 'neutral',
  WITHDRAWN: 'neutral',
  OFF: 'neutral',
};

export function AdminStatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const tone = STATUS_TONES[status.toUpperCase()] ?? 'neutral';
  return (
    <span className={`kc-admin-badge kc-admin-badge--${tone}`}>
      <span className="kc-admin-badge__dot" aria-hidden="true" />
      <span>{label ?? status}</span>
    </span>
  );
}

export function AdminEmptyDetail({
  title,
  description,
  icon,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
}) {
  return (
    <Card className="kc-admin-empty-detail">
      <div className="kc-admin-empty-detail__icon" aria-hidden="true">
        {icon ?? <TbInbox size={26} />}
      </div>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
    </Card>
  );
}

export function formatAdminDate(value: unknown, locale: string): string {
  if (typeof value !== 'string' || !value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function AdminFormModal({
  open,
  onOpenChange,
  title,
  subtitle,
  badge,
  wide = false,
  closeLabel = 'Đóng',
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  wide?: boolean;
  closeLabel?: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="kc-admin-overlay" />
        <Dialog.Content
          className={`kc-admin-modal${wide ? ' kc-admin-modal--wide' : ''}`}
          aria-describedby={undefined}
        >
          <div className="kc-admin-dialog-header">
            <div className="kc-admin-dialog-heading">
              <div className="kc-admin-dialog-title-row">
                <Dialog.Title className="kc-admin-dialog-title">
                  {title}
                </Dialog.Title>
                {badge}
              </div>
              {subtitle && (
                <p className="kc-admin-dialog-subtitle">{subtitle}</p>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="kc-admin-dialog-close"
                aria-label={closeLabel}
                title={closeLabel}
              >
                <TbX size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <div className="kc-admin-modal-body">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function AdminSlideOverDrawer({
  open,
  onOpenChange,
  title,
  subtitle,
  badge,
  wide = false,
  closeLabel = 'Đóng',
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  wide?: boolean;
  closeLabel?: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="kc-admin-overlay" />
        <Dialog.Content
          className={`kc-admin-drawer${wide ? ' kc-admin-drawer--wide' : ''}`}
          aria-describedby={undefined}
        >
          <div className="kc-admin-dialog-header">
            <div className="kc-admin-dialog-heading">
              <div className="kc-admin-dialog-title-row">
                <Dialog.Title className="kc-admin-dialog-title">
                  {title}
                </Dialog.Title>
                {badge}
              </div>
              {subtitle && (
                <p className="kc-admin-dialog-subtitle">{subtitle}</p>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="kc-admin-dialog-close"
                aria-label={closeLabel}
                title={closeLabel}
              >
                <TbX size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <div className="kc-admin-drawer-body">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
