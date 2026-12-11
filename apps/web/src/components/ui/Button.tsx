import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './utils';

const buttonVariants = cva(
  'ui-button inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[0.625rem] text-sm font-semibold transition-all duration-150 focus-visible:outline-none',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--primary)] text-[var(--primary-text)] border border-transparent shadow-[0_2px_0_rgba(27,34,48,0.28)] hover:-translate-y-0.5 hover:opacity-95 active:translate-y-[1px]',
        accent:
          'bg-[#f18f4c] text-[#1b2230] font-bold border border-[#f5a66e] shadow-[0_3px_0_#b5571e] hover:-translate-y-0.5 hover:bg-[#f59c5e] hover:shadow-[0_4px_0_#b5571e] active:translate-y-[2px] active:shadow-[0_1px_0_#b5571e]',
        terra:
          'bg-[#d97335] text-[#ffffff] font-bold border border-[#f18f4c] shadow-[0_3px_0_#9b4514] hover:-translate-y-0.5 hover:bg-[#e57f3c] active:translate-y-[2px] active:shadow-[0_1px_0_#9b4514]',
        secondary:
          'bg-[var(--surface-muted)] text-[var(--text-strong)] border border-[var(--border)] hover:border-[#f18f4c]/60 hover:bg-[var(--surface)]',
        outline:
          'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-strong)] shadow-[0_2px_0_var(--border)] hover:border-[#f18f4c] hover:bg-[var(--surface-muted)] active:translate-y-[1px]',
        ghost:
          'bg-transparent text-[var(--text)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-strong)]',
      },
      size: {
        default: 'min-h-10 px-4',
        sm: 'min-h-9 px-3 text-xs',
        lg: 'min-h-12 px-6 text-base',
        icon: 'size-10',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      data-variant={variant}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
