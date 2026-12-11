import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TbHelp } from 'react-icons/tb';
import { useT } from '../../Locale';
import { Button } from './Button';

export function HelpPopover({
  title,
  children,
  label,
  className,
}: {
  title: string;
  children: ReactNode;
  label?: string;
  className?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerLabel = label ?? t('helpGuide');

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="kc-help-anchor">
      <Button
        type="button"
        size="icon"
        variant="outline"
        className={`kc-help-trigger${className ? ` ${className}` : ''}`}
        aria-label={triggerLabel}
        aria-expanded={open}
        title={triggerLabel}
        onClick={() => setOpen((prev) => !prev)}
      >
        <TbHelp size={17} aria-hidden="true" />
      </Button>
      {open && (
        <div className="kc-help-popover" role="dialog" aria-label={title}>
          <strong className="kc-help-popover__title">{title}</strong>
          <div className="kc-help-popover__body">{children}</div>
        </div>
      )}
    </div>
  );
}
