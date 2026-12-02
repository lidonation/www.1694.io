'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@ui-sdk/react/button';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { Link } from '@/navigation';
import { PATHS } from '@/constants/paths';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { readGlobalNotesPage } from '@/services/requests/readGlobalNotesPage';
import type { ReadableGlobalNotes } from '@/services/requests/globalNotes.contract';
import { NoteListCard } from './NoteListCard';

const control = cx(
  'type-action rounded-pill inline-flex min-h-11 items-center justify-center px-4',
  outlinedControl,
);

export function GlobalNotesContent({
  list,
  failed,
  signedIn,
  ownerConfirmed,
  onRetry,
  onSignIn,
}: {
  list: ReadableGlobalNotes | null;
  failed: boolean;
  signedIn: boolean;
  ownerConfirmed: boolean;
  onRetry: () => void;
  onSignIn: () => void;
}) {
  const t = useTranslations('globalNotes');
  const renderContent = () => {
    if (failed)
      return (
        <section
          className="border-border-subtle bg-surface-raised rounded-large flex max-w-[720px] flex-col items-start gap-4 border p-6"
          aria-labelledby="global-notes-error"
        >
          <h2 id="global-notes-error" className="type-title-sm">
            {t('error')}
          </h2>
          <Button className={control} onClick={onRetry}>
            {t('retry')}
          </Button>
        </section>
      );
    if (!list)
      return (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </LoadingPlaceholder>
      );
    if (list.notes.length === 0)
      return (
        <section className="border-border-subtle bg-surface-raised rounded-large max-w-[720px] space-y-3 border p-6">
          <h2 className="type-title-sm">{t('emptyTitle')}</h2>
          <p className="type-body text-text-secondary">{t('emptyBody')}</p>
        </section>
      );
    return (
      <>
        <h2 className="sr-only">{t('list')}</h2>
        <p className="type-body-small text-text-secondary" role="status">
          {t('showing', { shown: list.notes.length, total: list.total })}
        </p>
        <ol
          role="list"
          className="grid list-none grid-cols-1 gap-6 min-[1536px]:grid-cols-2"
        >
          {list.notes.map((note) => {
            const id = note.author.voterId;
            const authorPath = `/dreps/${encodeURIComponent(id)}/notes`;
            return (
              <li key={note.id} className="min-w-0">
                <NoteListCard
                  note={{ ...note, createdAt: note.publishedAt }}
                  href={`${authorPath}/${note.id}`}
                  authorIdentity={{
                    name: note.author.displayName.trim(),
                    id,
                    href: authorPath,
                  }}
                />
              </li>
            );
          })}
        </ol>
      </>
    );
  };
  return (
    <div
      data-global-notes
      className="text-text-primary py-space-6 flex min-w-0 flex-col gap-6"
    >
      <nav aria-label={t('breadcrumb')} className="tablet:block hidden">
        <ol className="type-body-small flex flex-wrap items-center gap-2">
          <li>
            <Link
              href="/"
              className={cx('text-action-primary hover:underline', focusRing)}
            >
              {t('home')}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page">{t('title')}</li>
        </ol>
      </nav>
      <div className="mx-auto flex w-full max-w-[852px] min-w-0 flex-col gap-6 min-[1536px]:max-w-[1092px]">
        <header className="flex min-w-0 flex-col items-start gap-3">
          <h1 className="type-title-xl">{t('title')}</h1>
          <p className="type-body-large text-text-secondary">{t('lead')}</p>
          <p className="type-body text-text-secondary">
            {t(signedIn ? 'signedIn' : 'anonymous')}
          </p>
          {!signedIn && (
            <Button className={control} onClick={onSignIn}>
              {t('signIn')}
            </Button>
          )}
          {signedIn && ownerConfirmed && (
            <Link href={PATHS.newNote} className={control}>
              {t('write')}
            </Link>
          )}
          {signedIn && list?.delegationCheckFailed && (
            <p role="status" className="type-body text-text-secondary">
              {t('unchecked')}
            </p>
          )}
        </header>
        {renderContent()}
      </div>
    </div>
  );
}

export default function NotesPage({
  opening,
}: {
  opening: ReadableGlobalNotes | null;
}) {
  const { isAuthenticated, isAuthenticating, accountInfo } = useAuth();
  const generation = sessionGeneration();
  const signedIn = isAuthenticated && !isAuthenticating && generation !== null;
  const ownership = useProfileOwnership(
    signedIn ? accountInfo?.dRepInfo?.dRepIdBech32 || '' : '',
  );
  return (
    <NotesReader
      key={`${signedIn}:${generation}:${accountInfo?.stakeKeyBech32 || ''}`}
      opening={opening}
      signedIn={signedIn}
      generation={generation}
      ownerConfirmed={signedIn && ownership.state === 'owner-claimed'}
    />
  );
}

function NotesReader({
  opening,
  signedIn,
  generation,
  ownerConfirmed,
}: {
  opening: ReadableGlobalNotes | null;
  signedIn: boolean;
  generation: number | null;
  ownerConfirmed: boolean;
}) {
  const { requestSignIn } = useAuth();
  // Anonymous readers already have the public first page from the server.
  const serverPage = signedIn ? null : opening;
  const [list, setList] = useState(serverPage);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (serverPage && attempt === 0) return;
    const controller = new AbortController();
    void readGlobalNotesPage(
      signedIn ? 'include' : 'omit',
      AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
    ).then(
      (result) => {
        if (!controller.signal.aborted && generation === sessionGeneration())
          setList(result);
      },
      () => {
        if (!controller.signal.aborted) {
          setList(null);
          setFailed(true);
        }
      },
    );
    return () => controller.abort();
  }, [signedIn, generation, attempt, serverPage]);
  const retry = () => {
    setList(null);
    setFailed(false);
    setAttempt((value) => value + 1);
  };
  return (
    <GlobalNotesContent
      list={list}
      failed={failed}
      signedIn={signedIn}
      ownerConfirmed={ownerConfirmed}
      onRetry={retry}
      onSignIn={() => requestSignIn()}
    />
  );
}
