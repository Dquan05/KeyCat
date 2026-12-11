import * as Dialog from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { TbMenu2, TbX } from 'react-icons/tb';
import { Button } from './Button';

export function Sheet({
  title,
  closeLabel,
  open,
  onOpenChange,
  children,
  theme,
}: {
  title: string;
  closeLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  theme?: 'light' | 'dark';
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <Button
          className="mobile-menu-trigger"
          type="button"
          variant="outline"
          size="icon"
          aria-label={title}
        >
          <TbMenu2 size={20} aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay" />
        <Dialog.Content
          className="sheet-content"
          data-theme={theme}
          aria-describedby={undefined}
        >
          <div className="sheet-heading">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={closeLabel}
              >
                <TbX size={20} aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
