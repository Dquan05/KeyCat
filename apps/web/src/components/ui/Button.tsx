import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './utils';

const buttonVariants = cva(
  'ui-button inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 active:scale-[0.98]',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-sm hover:-translate-y-0.5 hover:shadow-md',
        accent:
          'bg-[#2563EB] text-white shadow-lg shadow-blue-600/25 hover:-translate-y-0.5 hover:bg-[#1D4ED8]',
        terra:
          'bg-[#DC6B51] text-white shadow-lg shadow-[#DC6B51]/25 hover:-translate-y-0.5 hover:bg-[#E8846B]',
        secondary: 'bg-secondary text-foreground hover:bg-secondary/80',
        outline:
          'border border-border bg-card text-foreground hover:border-accent/50 hover:bg-secondary/70',
        ghost: 'bg-transparent text-foreground hover:bg-secondary/70',
      },
      size: {
        default: 'min-h-11 px-4',
        sm: 'min-h-9 px-3 text-xs',
        lg: 'min-h-12 px-6 text-base',
        icon: 'size-11',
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
