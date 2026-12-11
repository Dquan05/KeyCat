import type { ComponentProps } from 'react';
import { cn } from './utils';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'ui-input w-full min-w-0 rounded-md border border-border bg-card text-foreground',
        className,
      )}
      {...props}
    />
  );
}
