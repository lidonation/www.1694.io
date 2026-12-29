'use client';

import { useRef, useState, type RefObject } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@/navigation';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import type { EntityProfile } from '@/lib/entityProfile';
import { entityPath } from '@/lib/entityRoutes';
import {
  ClaimRequestError,
  stopManaging,
} from '@/services/requests/entityClaims';
import {
  managersDisputePath,
  useEntityAccess,
  verbatim,
} from './EntityOwnership';
import { useEntityDate } from './useEntityDate';

/** Who manages the profile, and Stop managing (spec 18 sections 6.3 and 7). */
export function EntityManagers({ profile }: { profile: EntityProfile }) {
  const access = useEntityAccess();
  const t = useTranslations('entityEdit.managers');
  const date = useEntityDate();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const management = access?.isManager ? access.management : undefined;
  if (!management) return null;
  const only = management.managers.every((manager) => manager.you);
  return (
    <section
      aria-labelledby="entity-managers"
      className="gap-space-4 flex max-w-[40rem] min-w-0 flex-col"
      data-entity-managers
    >
      <div className="gap-space-1 flex flex-col">
        <h2 id="entity-managers" className="type-title-md">
          {t('title')}
        </h2>
        <p className="type-body-small text-text-secondary">{t('body')}</p>
      </div>
      <ul className="gap-space-3 flex flex-col">
        {management.managers.map((manager) => (
          <li
            key={`${manager.since}:${manager.name}:${manager.role}`}
            className="border-border-subtle bg-surface-raised rounded-medium gap-space-1 px-space-4 py-space-3 flex min-w-0 flex-col border wrap-anywhere"
          >
            <p className="type-body-strong">
              {manager.you
                ? t.rich('you', { name: manager.name, verbatim })
                : verbatim(manager.name)}
            </p>
            <p className="type-body-small text-text-secondary">
              {t.rich('since', {
                role: manager.role,
                date: date(manager.since),
                verbatim,
              })}
            </p>
          </li>
        ))}
      </ul>
      {only && <p className="type-body-small">{t('only')}</p>}
      <div className="flex [&_button]:min-h-11">
        <Button ref={trigger} variant="secondary" onClick={() => setOpen(true)}>
          {t('stop')}
        </Button>
      </div>
      <p className="type-body-small text-text-secondary">{t('disputeBody')}</p>
      <span className="inline-flex [&>a]:min-h-11">
        <Link href={managersDisputePath(profile.slug)}>{t('dispute')}</Link>
      </span>
      {open && (
        <StopManaging
          profile={profile}
          others={management.managers
            .filter((manager) => !manager.you)
            .map((manager) => manager.name)}
          trigger={trigger}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
}

function StopManaging({
  profile,
  others,
  trigger,
  onClose,
}: {
  profile: EntityProfile;
  others: string[];
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const t = useTranslations('entityEdit.managers');
  const record = useTranslations('entityRecord');
  const locale = useLocale();
  const date = useEntityDate();
  const client = useQueryClient();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const slug = profile.slug;
  const name = profile.identity.name.value;
  const last = others.length === 0;
  const today = date(new Date().toISOString());
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    others,
  );
  async function stop() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailed(false);
    const reread = () => {
      // The stop wrote a Record line: drop any page read before it.
      client.removeQueries({ queryKey: ['entity-record', slug] });
      return Promise.all([
        client.invalidateQueries({ queryKey: ['entity-me', slug] }),
        client.invalidateQueries({ queryKey: ['entity-profile', slug] }),
      ]);
    };
    try {
      await stopManaging(slug);
    } catch (error) {
      // A 404 means this account no longer manages the profile: show the server's answer.
      if (error instanceof ClaimRequestError && error.status === 404) {
        onClose();
        await reread();
        return;
      }
      setFailed(true);
      setPending(false);
      busy.current = false;
      return;
    }
    onClose();
    // The server's next answer removes the owner tabs; nothing is kept from the old one.
    await reread();
    router.replace(entityPath(slug));
  }
  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={t('dialogTitle', { name })}
      size="preferences"
      focusTitle
      largeTargets
      dismissible={!pending}
      hideCloseButton={pending}
      finalFocus={() => (trigger.current?.isConnected ? trigger.current : null)}
      actions={
        <>
          <Button
            pending={pending}
            pendingLabel={t('stopping')}
            onClick={() => void stop()}
            data-agent-confirm={t('dialogTitle', { name })}
          >
            {t('confirm')}
          </Button>
          <Button variant="text" disabled={pending} onClick={onClose}>
            {t('keep')}
          </Button>
        </>
      }
    >
      <div
        className="gap-space-4 flex min-w-0 flex-col wrap-anywhere"
        data-entity-stop-managing={last ? 'last' : 'other'}
      >
        {last ? (
          <Alert kind="warning" title={t('lastTitle', { name })}>
            {t('lastBody', { count: profile.linkedWallets.length })}
          </Alert>
        ) : (
          <p className="type-body">
            {t.rich('loses', {
              count: others.length,
              others: names,
              name,
              verbatim,
            })}
          </p>
        )}
        <div
          className="bg-surface-sunken rounded-medium gap-space-3 p-space-3 flex flex-col"
          data-entity-stop-writes
        >
          <h3 className="type-label">{t('writes')}</h3>
          <div className="gap-space-1 flex flex-col">
            <h4 className="type-caption-strong text-text-secondary">
              {t('inRecord')}
            </h4>
            <p className="type-body-small">
              {t('recordLine', {
                date: today,
                entry: record(
                  `templates.${last ? 'last_manager_stopped' : 'manager_stopped'}`,
                ),
                by: record('authors.entity'),
              })}
            </p>
          </div>
          <div className="gap-space-1 flex flex-col">
            <h4 className="type-caption-strong text-text-secondary">
              {last ? t('youTold') : t('othersTold', { count: others.length })}
            </h4>
            <p className="type-body-small">
              {last
                ? t('youWords', { name, date: today })
                : t.rich('othersWords', {
                    count: others.length,
                    others: names,
                    name,
                    date: today,
                    verbatim,
                  })}
            </p>
          </div>
        </div>
        {failed && (
          <Alert kind="danger" title={t('failedTitle')}>
            {t('failedBody', { name })}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
