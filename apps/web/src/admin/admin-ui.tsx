import * as Dialog from '@radix-ui/react-dialog';
import {
  useId,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { TbChevronRight, TbInbox, TbX } from 'react-icons/tb';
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

export function AdminPageToolbar({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="kc-admin-toolbar kc-admin-toolbar--page">
      <div className="kc-admin-toolbar__group">
        <h1 className="kc-admin-toolbar__title">{title}</h1>
        {children}
      </div>
      {actions}
    </div>
  );
}

export function AdminCollapsibleSection({
  title,
  badge,
  count,
  open,
  onToggle,
  actions,
  children,
}: {
  title: string;
  badge: ReactNode;
  count: number;
  open: boolean;
  onToggle: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const headingId = `${id}-heading`;
  const contentId = `${id}-content`;
  return (
    <section className="kc-chapter-card" aria-labelledby={headingId}>
      <div className="kc-chapter-card__head">
        <h2 id={headingId} className="kc-chapter-card__title">
          <button
            type="button"
            className="kc-chapter-toggle"
            aria-expanded={open}
            aria-controls={contentId}
            onClick={onToggle}
          >
            <span className="kc-chapter-toggle__chevron">
              <TbChevronRight size={15} aria-hidden="true" />
            </span>
            <span className="kc-chapter-badge font-mono-typing">{badge}</span>
            <span>{title}</span>
            <span className="kc-admin-list-sub">({count})</span>
          </button>
        </h2>
        {actions && <div className="kc-chapter-card__actions">{actions}</div>}
      </div>
      <div
        id={contentId}
        className="kc-chapter-card__content"
        data-open={open}
        aria-hidden={!open}
        inert={!open}
      >
        <div>{children}</div>
      </div>
    </section>
  );
}

export function AdminDataTable({
  className,
  ...props
}: ComponentProps<'table'>) {
  return (
    <div className="kc-admin-table-wrap">
      <table
        className={className ? `kc-admin-table ${className}` : 'kc-admin-table'}
        {...props}
      />
    </div>
  );
}

export function AdminEditableRow({
  onEdit,
  children,
}: {
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <tr
      className="is-clickable"
      onClick={(event) => {
        const target = event.target;
        if (
          !(target instanceof Element) ||
          !event.currentTarget.contains(target) ||
          target.closest(
            'button, a, input, select, textarea, label, [role="button"]',
          )
        )
          return;
        onEdit();
      }}
    >
      {children}
    </tr>
  );
}

export function AdminDialogFooter({ children }: { children: ReactNode }) {
  return <div className="kc-admin-modal-footer">{children}</div>;
}

export function AdminTableEditAction({
  label,
  ...props
}: Omit<ComponentProps<'button'>, 'children' | 'type' | 'className'> & {
  label: string;
}) {
  return (
    <button {...props} type="button" className="kc-admin-table__action">
      {label} <span aria-hidden="true">→</span>
    </button>
  );
}

export function AdminFormModal({
  open,
  onOpenChange,
  title,
  subtitle,
  badge,
  wide = false,
  closeLabel = 'Đóng',
  onCloseAutoFocus,
  trigger,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  wide?: boolean;
  closeLabel?: string;
  onCloseAutoFocus?: ComponentProps<typeof Dialog.Content>['onCloseAutoFocus'];
  trigger?: ReactElement;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="kc-admin-overlay" />
        <Dialog.Content
          className={`kc-admin-modal${wide ? ' kc-admin-modal--wide' : ''}`}
          aria-describedby={undefined}
          onCloseAutoFocus={onCloseAutoFocus}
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
  trigger,
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  wide?: boolean;
  closeLabel?: string;
  trigger?: ReactElement;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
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
          {footer && <div className="kc-admin-drawer-footer">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
