'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
} from '@ui-sdk/react/drawer';
import { useTranslations } from 'next-intl';
import { focusRing } from '@/components/ui/classes';
import { IconButton } from '@/components/ui/IconButton';
import { usePreferences } from '@/hooks/usePreferences';
import { useScreenDimension } from '@/hooks/useScreenDimension';

// The sheet's spring runs in script, where the site's Reduce motion CSS does not reach.
const instant = { response: 0.01, dampingRatio: 1 };

/** Beside the picture from 1024 px, and below that a sheet that leaves the picture in view. */
export function DetailsPanel({
  id,
  title,
  takesFocus,
  opener,
  onClose,
  children,
}: {
  /** The node it shows. */
  id: string;
  title: ReactNode;
  /** A reader opened it here. One that an address opened leaves the focus alone. */
  takesFocus: boolean;
  /** Where the focus goes back to. */
  opener: () => HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const close = useTranslations('common')('close');
  const { isDesktop } = useScreenDimension();
  const { reduceMotion } = usePreferences().preferences;
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef({ id, takesFocus });
  // The panel stays open from one node to the next, so its own opening focus runs only once.
  useEffect(() => {
    const { id: before, takesFocus: took } = shown.current;
    if (before === id && took === takesFocus) return;
    shown.current = { id, takesFocus };
    if (takesFocus) heading.current?.focus();
  }, [id, takesFocus]);

  const popup = {
    open: true,
    modal: false,
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  } as const;
  const content = {
    initialFocus: takesFocus ? () => heading.current : 'none',
    finalFocus: opener,
  } as const;
  const titleProps = {
    ref: heading,
    tabIndex: -1,
    className: `type-title-md rounded-small min-w-0 wrap-anywhere ${focusRing}`,
  };
  const header = 'gap-space-3 flex min-w-0 items-start justify-between';
  const closeButton = <IconButton icon="x" label={close} tooltipSide="left" />;

  if (isDesktop)
    return (
      <Dialog {...popup}>
        <DialogContent
          {...content}
          inline
          data-network-details
          className="lg:sticky-rail border-border-subtle bg-surface-raised text-text-primary rounded-large gap-space-5 p-space-5 m-0 flex w-full max-w-none min-w-0 flex-col overflow-y-auto border"
        >
          <div className={header}>
            <DialogTitle {...titleProps}>{title}</DialogTitle>
            <DialogClose render={closeButton} />
          </div>
          {children}
        </DialogContent>
      </Dialog>
    );
  return (
    <Drawer
      {...popup}
      side="bottom"
      physics={reduceMotion === 'on' ? instant : undefined}
    >
      <DrawerContent
        {...content}
        data-network-details
        className="border-border-subtle bg-surface-raised text-text-primary rounded-t-large m-0 flex max-h-[55dvh] w-full max-w-none flex-col border-x-0 border-t border-b-0 p-0 shadow-lg"
      >
        <span
          aria-hidden="true"
          className="bg-border-control rounded-pill mt-space-2 h-1 w-10 shrink-0 self-center"
        />
        <div className={`${header} px-space-4 pt-space-2 pb-space-3`}>
          <DrawerTitle {...titleProps}>{title}</DrawerTitle>
          <DrawerClose render={closeButton} />
        </div>
        <div className="px-space-4 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(var(--spacing-space-5),env(safe-area-inset-bottom))]">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
