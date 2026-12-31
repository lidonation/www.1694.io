'use client';

import { useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Link } from '@/components/ui/Link';
import type { Locale } from '@/constants/locales';
import { useItemActions, useSavedList } from '@/hooks/useSavedItems';
import type { ItemTarget } from '@/lib/offline/items';
import { ItemState, SaveFailure, SaveLabel } from './ItemState';
import { OnlineButton } from './OnlineOnly';

/** Keeps a proposal or DRep on the device, with all of its page (#898). */
export function SaveForOffline(target: Omit<ItemTarget, 'locale'>) {
  const t = useTranslations('savedItems');
  const locale = useLocale() as Locale;
  const list = useSavedList(target.id);
  const box = useRef<HTMLDivElement>(null);
  const { progress, problem, save, remove } = useItemActions({
    ...target,
    locale,
  });
  const item = list?.items.find(
    ({ kind, id, locale: language }) =>
      kind === target.kind && id === target.id && language === locale,
  );
  const held = Boolean(item && item.savedAt !== null);
  let idle: 'save' | 'saveAgain' | 'tryAgain' = item ? 'saveAgain' : 'save';
  if (problem && problem !== 'removeFailed') idle = 'tryAgain';
  // The pressed button goes away, so the focus moves to what replaces it.
  const then = async (work: Promise<unknown>) => {
    const inside = box.current?.contains(document.activeElement);
    await work;
    if (inside) box.current?.focus();
  };
  return (
    <div
      ref={box}
      tabIndex={-1}
      data-save-offline=""
      className="type-body-small gap-space-2 flex max-w-100 min-w-0 flex-col items-start outline-none"
    >
      <div role="status" className="text-text-secondary">
        {item && <ItemState item={item} />}
        {progress && <span className="sr-only">{t('savingStart')}</span>}
      </div>
      {problem && <SaveFailure problem={problem} earlier={held} />}
      <div className="gap-space-3 flex flex-wrap items-center">
        {!held && (
          <OnlineButton
            variant="secondary"
            disabled={progress !== null}
            onClick={() => void then(save())}
          >
            <Icon name="download" size={16} />
            <SaveLabel progress={progress} idle={t(idle)} />
          </OnlineButton>
        )}
        {item && progress === null && (
          <Button variant="text" onClick={() => void then(remove(item.url))}>
            {t('remove')}
          </Button>
        )}
        {item && <Link href="/saved">{t('seeAll')}</Link>}
      </div>
    </div>
  );
}
