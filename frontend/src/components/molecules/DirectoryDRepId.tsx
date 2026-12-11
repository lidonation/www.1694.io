'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@ui-sdk/react/button';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import { useTranslations } from 'next-intl';
import { handleCopyText } from '@/lib/utils';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { Badge } from '../ui/Badge';
import { Icon } from '../ui/Icon';
import { cx, focusRing } from '../ui/classes';

type DirectoryDRepIdProps = {
  id: string;
  name?: string | null;
  kind?: 'drep' | 'stake';
};

export default function DirectoryDRepId(props: DirectoryDRepIdProps) {
  return <IdControls key={`${props.kind ?? 'drep'}:${props.id}`} {...props} />;
}

function IdControls({ id, name, kind = 'drep' }: DirectoryDRepIdProps) {
  const t = useTranslations(
    kind === 'stake' ? 'delegators.idControls' : 'directory.idControls',
  );
  const shortId = shortenDRepId(id);
  const label = name?.trim() ? `${name.trim()} (${shortId})` : shortId;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const lifetime = useRef({
    active: true,
    request: 0,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    focusTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  });
  const restoreFocus = useRef(false);

  useEffect(() => {
    const scope = lifetime.current;
    scope.active = true;
    return () => {
      scope.active = false;
      scope.request++;
      clearTimeout(scope.timer);
      clearTimeout(scope.focusTimer);
    };
  }, []);

  const copy = () => {
    const scope = lifetime.current;
    const request = ++scope.request;
    return handleCopyText(
      id,
      () => {
        if (!scope.active || request !== scope.request) return;
        setCopied(true);
        clearTimeout(scope.timer);
        scope.timer = setTimeout(() => setCopied(false), 2000);
      },
      () => {
        if (scope.active && request === scope.request) setOpen(true);
      },
    );
  };

  const copyControl = (inPanel = false) => {
    let content = <Icon name="copy" size={16} />;
    if (inPanel) content = <>{t('copy')}</>;
    if (copied)
      content = (
        <span aria-hidden="true">
          <Badge kind="success">{t('copied')}</Badge>
        </span>
      );
    let accessibleName = t('copyFor', { name: label });
    if (inPanel) accessibleName = t('copyFullFor', { name: label });
    if (copied) accessibleName = t('copiedFor', { name: label });
    return (
      <Button
        type="button"
        onClick={copy}
        disabled={copied}
        focusableWhenDisabled
        aria-label={accessibleName}
        className={cx(
          'type-caption text-action-primary gap-space-1 rounded-small px-space-2 inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center data-disabled:cursor-default',
          focusRing,
        )}
      >
        {content}
      </Button>
    );
  };

  return (
    <div className="text-text-secondary gap-space-1 flex min-w-0 items-center">
      <Popover
        open={open}
        modal={false}
        openOnHover={false}
        presentation="popover"
        onOpenChange={(next, details) => {
          restoreFocus.current =
            !next &&
            (['escape-key', 'outside-press'].includes(details.reason) ||
              (details.reason === 'focus-out' &&
                details.source !== 'keyboard'));
          setOpen(next);
        }}
        onOpenChangeComplete={(next) => {
          if (!next && restoreFocus.current) {
            restoreFocus.current = false;
            const scope = lifetime.current;
            clearTimeout(scope.focusTimer);
            // Native pointer focus defaults run after the microtask checkpoint.
            // Restore only when focus was lost to the body or a non-tabbable
            // container such as <main tabIndex={-1}>, never from a control or
            // another open panel the person pressed (another ID, search, a link).
            scope.focusTimer = setTimeout(() => {
              const button = trigger.current;
              const active = button?.ownerDocument.activeElement;
              const lost =
                !(active instanceof HTMLElement) ||
                active === active.ownerDocument.body ||
                (active.tabIndex < 0 && !active.closest('[role="dialog"]'));
              if (scope.active && lost) button?.focus();
            }, 0);
          }
        }}
      >
        <PopoverTrigger
          ref={trigger}
          type="button"
          aria-label={t('showFor', { name: shortId })}
          aria-description={name?.trim() || undefined}
          className={cx(
            'type-mono rounded-small min-h-10 min-w-0 cursor-pointer underline decoration-dotted underline-offset-4',
            focusRing,
          )}
        >
          <span dir="ltr">{shortId}</span>
        </PopoverTrigger>
        <PopoverContent
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={16}
          initialFocus="content"
          finalFocus="none"
          className={cx(
            'border-border-control bg-surface-raised text-text-primary gap-space-2 rounded-medium p-space-4 z-50 m-0 flex w-80 max-w-[calc(100vw-32px)] flex-col border shadow-lg',
            focusRing,
          )}
        >
          <PopoverTitle className="type-caption-strong">
            {t('title')}
          </PopoverTitle>
          <p
            dir="ltr"
            className="type-mono m-0 wrap-anywhere whitespace-normal select-text"
          >
            {id}
          </p>
          <div className="self-start">{copyControl(true)}</div>
        </PopoverContent>
      </Popover>
      {copyControl()}
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {copied ? t('copiedFor', { name: label }) : ''}
      </span>
    </div>
  );
}
