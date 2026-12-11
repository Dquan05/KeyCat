import type { ComponentProps } from 'react';
import { cn } from './utils';

const controlBase =
  'w-full min-w-0 rounded-[0.625rem] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] transition-all duration-150 placeholder:text-[var(--muted)] hover:border-[#f18f4c]/55 focus:border-[#f18f4c] focus:outline-none focus:ring-[3px] focus:ring-[#f18f4c]/25 disabled:cursor-not-allowed disabled:opacity-60';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn('ui-input', controlBase, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select className={cn('ui-select', controlBase, className)} {...props} />
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn('ui-textarea leading-relaxed', controlBase, className)}
      {...props}
    />
  );
}
