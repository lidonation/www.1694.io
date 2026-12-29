'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from './classes';
import type { InfoBubbleGeometry, InfoBubbleProps } from './feedback.types';
import { Icon } from './Icon';

export type { InfoBubbleProps } from './feedback.types';

const activeBubbles = new WeakMap<
  Document,
  { id: string; close: () => void }
>();

export function InfoBubble({
  label,
  title,
  children,
  cardRef,
}: InfoBubbleProps) {
  const t = useTranslations('common');
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [restoreFocus, setRestoreFocus] = useState(true);
  const [cardWidth, setCardWidth] = useState(320);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const card = cardRef.current;
    const measure = () => setCardWidth(card.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, [open, cardRef]);

  useEffect(() => {
    const doc = trigger.current?.ownerDocument;
    return () => {
      if (doc && activeBubbles.get(doc)?.id === id) activeBubbles.delete(doc);
    };
  }, [id]);

  const geometry: InfoBubbleGeometry = {
    '--info-card-width': `${cardWidth}px`,
  };

  return (
    <Popover
      open={open}
      modal={false}
      presentation="popover"
      openOnHover={false}
      onOpenChange={(next) => {
        const doc = trigger.current?.ownerDocument;
        if (doc) {
          if (next) {
            activeBubbles.get(doc)?.close();
            activeBubbles.set(doc, {
              id,
              close: () => {
                setRestoreFocus(false);
                setOpen(false);
              },
            });
            setRestoreFocus(true);
          } else if (activeBubbles.get(doc)?.id === id)
            activeBubbles.delete(doc);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger
        ref={trigger}
        aria-label={label}
        className={cx(
          "text-text-secondary ui-hover:text-action-primary rounded-small relative inline-flex size-6 shrink-0 cursor-pointer items-center justify-center before:absolute before:-inset-2.5 before:content-['']",
          focusRing,
        )}
      >
        <Icon name="info" size={20} />
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={12}
        collisionPadding={16}
        initialFocus="content"
        finalFocus={restoreFocus ? 'trigger' : 'none'}
        style={geometry}
        className={cx(
          'border-border-control bg-surface-raised text-text-primary gap-space-3 p-space-4 rounded-medium z-50 m-0 flex max-h-[calc(100dvh-32px)] w-[min(var(--info-card-width),calc(100vw-32px))] flex-col overflow-y-auto border wrap-anywhere md:w-80 md:max-w-[calc(100vw-32px)]',
          focusRing,
        )}
      >
        <PopoverTitle className="type-title-sm">{title}</PopoverTitle>
        <PopoverDescription className="type-body-small text-text-secondary">
          {children}
        </PopoverDescription>
        <PopoverClose
          className={cx(
            'type-label text-action-primary rounded-pill ui-hover:bg-surface-sunken px-space-5 inline-flex min-h-10 cursor-pointer items-center self-start',
            focusRing,
          )}
        >
          {t('close')}
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}
