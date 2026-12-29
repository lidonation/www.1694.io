'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Modal } from '@/components/ui/Modal';
import { StatePanel } from '@/components/ui/StatePanel';
import { languageNames } from '@/hooks/useShellLanguage';
import { useItemActions, useSavedList } from '@/hooks/useSavedItems';
import { removeEverything, type HeldItem } from '@/lib/offline/items';
import { ItemState, SaveFailure, SaveLabel } from './ItemState';
import { OnlineButton } from './OnlineOnly';

/** Every proposal and DRep a person chose to keep (#898). */
export function SavedItemsList() {
  const t = useTranslations('savedItems');
  const list = useSavedList();
  const heading = useRef<HTMLHeadingElement>(null);
  const [said, setSaid] = useState('');
  // The row with the focus is gone, so the focus goes back to the top.
  const removed = () => {
    setSaid(t('removed'));
    heading.current?.focus();
  };
  return (
    <div
      data-saved-items=""
      className="gap-space-5 py-space-7 flex max-w-3xl min-w-0 flex-col items-start"
    >
      <h1
        ref={heading}
        tabIndex={-1}
        className={cx('type-title-xl', focusRing)}
      >
        {t('title')}
      </h1>
      <p className="type-body text-text-secondary">{t('intro')}</p>
      <p role="status" className="sr-only">
        {said}
      </p>
      {list && !list.items.length && (
        <div role="status" className="w-full">
          <EmptyList reason={emptyReason(list)} />
        </div>
      )}
      {Boolean(list?.items.length) && (
        <>
          <ul className="border-border-subtle w-full border-t">
            {list!.items.map((item) => (
              <Row key={item.url} item={item} onRemoved={removed} />
            ))}
          </ul>
          <RemoveAll onRemoved={removed} />
        </>
      )}
    </div>
  );
}

const emptyReason = ({
  blocked,
  cleared,
}: {
  blocked: boolean;
  cleared: boolean;
}) => {
  if (blocked) return 'blocked';
  return cleared ? 'cleared' : 'empty';
};

function EmptyList({ reason }: { reason: 'blocked' | 'cleared' | 'empty' }) {
  const t = useTranslations('savedItems');
  if (reason === 'blocked')
    return (
      <StatePanel headingLevel={2} title={t('blockedTitle')}>
        {t('blocked')}
      </StatePanel>
    );
  return (
    <StatePanel headingLevel={2} title={t(`${reason}Title`)}>
      {t(`${reason}Body`)}
    </StatePanel>
  );
}

function Row({ item, onRemoved }: { item: HeldItem; onRemoved: () => void }) {
  const t = useTranslations('savedItems');
  const locale = useLocale();
  const { progress, problem, save, remove } = useItemActions(item);
  const { title } = item;
  return (
    <li
      data-saved-item=""
      className="border-border-subtle gap-space-3 py-space-4 flex min-w-0 flex-col border-b"
    >
      <div className="gap-space-2 flex flex-wrap items-center">
        <Badge kind="neutral">{t(item.kind)}</Badge>
        {item.locale !== locale && (
          <Badge kind="neutral" outlined>
            {languageNames[item.locale]}
          </Badge>
        )}
      </div>
      <h2 className="type-title-sm min-w-0 wrap-anywhere" translate="no">
        {/* A whole page load: page data cannot be fetched offline, and the
            address already carries its language. */}
        <a
          href={item.url}
          className={cx(
            'text-action-primary rounded-small underline underline-offset-4',
            focusRing,
          )}
        >
          {title}
        </a>
      </h2>
      <div role="status" className="type-body-small text-text-secondary">
        <ItemState item={item} />
        {progress && <span className="sr-only">{t('savingStart')}</span>}
      </div>
      {problem && (
        <div className="type-body-small">
          <SaveFailure problem={problem} earlier={item.savedAt !== null} />
        </div>
      )}
      <div className="gap-space-3 flex flex-wrap items-start">
        <OnlineButton
          variant="secondary"
          disabled={progress !== null}
          aria-label={progress ? undefined : t('updateItem', { title })}
          onClick={() => void save()}
        >
          <SaveLabel progress={progress} idle={t('update')} />
        </OnlineButton>
        <Button
          variant="text"
          disabled={progress !== null}
          aria-label={t('removeItem', { title })}
          onClick={async () => {
            if (await remove(item.url)) onRemoved();
          }}
        >
          {t('remove')}
        </Button>
      </div>
    </li>
  );
}

function RemoveAll({ onRemoved }: { onRemoved: () => void }) {
  const t = useTranslations('savedItems');
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      {failed && <SaveFailure problem="removeFailed" />}
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={t('removeAllTitle')}
        trigger={<Button variant="secondary">{t('removeAll')}</Button>}
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setOpen(false);
                setFailed(false);
                removeEverything().then(onRemoved, () => setFailed(true));
              }}
            >
              {t('removeAll')}
            </Button>
          </>
        }
      >
        <p>{t('removeAllBody')}</p>
      </Modal>
    </>
  );
}
