import type { ComponentProps, MouseEvent } from 'react';
import { cn } from './utils';

export function Card({
  as: Element = 'div',
  spotlight = false,
  className,
  onMouseMove,
  ...props
}: ComponentProps<'div'> & {
  as?: 'div' | 'article' | 'section';
  spotlight?: boolean;
}) {
  function handleMouseMove(event: MouseEvent<HTMLDivElement>) {
    if (spotlight) {
      const rect = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty(
        '--mouse-x',
        `${event.clientX - rect.left}px`,
      );
      event.currentTarget.style.setProperty(
        '--mouse-y',
        `${event.clientY - rect.top}px`,
      );
    }
    onMouseMove?.(event);
  }

  return (
    <Element
      className={cn(
        'card bg-card text-card-foreground',
        spotlight && 'kc-spotlight',
        className,
      )}
      onMouseMove={spotlight ? handleMouseMove : onMouseMove}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-col gap-1.5', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<'h3'>) {
  return (
    <h3
      className={cn('font-bold tracking-tight', className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      className={cn('text-sm text-[var(--muted)]', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn(className)} {...props} />;
}

export function Badge({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'ui-badge inline-flex items-center gap-1.5 text-xs font-semibold',
        className,
      )}
      {...props}
    />
  );
}
