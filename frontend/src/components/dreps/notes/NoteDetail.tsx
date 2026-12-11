'use client';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { Link } from '@/navigation';
import { Button } from '@/components/ui/Button';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Badge } from '@/components/ui/Badge';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import { cx, focusRing } from '@/components/ui/classes';
import { siteTitle } from '@/lib/brandMetadata';
import {
  getNoteDetail,
  type NoteDetail as DetailResult,
} from '@/services/requests/getNoteDetail';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import { noteAuthorFromDRep } from '@/lib/noteAuthor';
import type { NoteAuthorProfile } from '@/lib/noteAuthor';
import { NoteOwnerActions } from './NoteOwnerActions';
import { NoteAuthorRow, NoteReading } from './NoteReading';

export type NoteDetailProps = {
  noteId: string;
  author: NoteAuthorProfile;
  opening: DetailResult | null;
  returnHref?: string;
};
export function NoteDetail(props: NoteDetailProps) {
  const { isAuthenticated, accountInfo } = useAuth();
  const generation = sessionGeneration();
  const signedIn = isAuthenticated && generation !== null;
  const identity = `${props.author.id}:${props.noteId}:${isAuthenticated}:${accountInfo?.stakeKeyBech32 ?? ''}:${generation}`;
  const [openingIdentity] = useState(identity);
  return (
    <NoteReader
      key={identity}
      {...props}
      opening={!signedIn && identity === openingIdentity ? props.opening : null}
      signedIn={signedIn}
      generation={generation}
    />
  );
}
function NoteReader({
  noteId,
  author: originalAuthor,
  opening,
  signedIn,
  generation,
  returnHref,
}: NoteDetailProps & { signedIn: boolean; generation: number | null }) {
  const t = useTranslations('noteDetail');
  const { requestSignIn, accountInfo } = useAuth();
  const [author, setAuthor] = useState(originalAuthor);
  const [result, setResult] = useState<DetailResult | null>(opening);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const read = async () => {
      let profileId = originalAuthor.profileId;
      if (profileId === null) {
        const record = await getPublicDRep(originalAuthor.id);
        if (controller.signal.aborted) return;
        if (record.status === 'not-found') {
          setResult({ status: 'unavailable' });
          return;
        }
        if (record.status === 'failed') {
          setResult({ status: 'failed' });
          return;
        }
        const resolved = noteAuthorFromDRep(originalAuthor.id, record.drep);
        if (!resolved) {
          setResult({ status: 'unavailable' });
          return;
        }
        profileId = resolved.profileId;
        setAuthor(resolved);
      }
      const loaded = await getNoteDetail(
        noteId,
        profileId,
        signedIn ? 'include' : 'omit',
        AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
      );
      if (!controller.signal.aborted && generation === sessionGeneration())
        setResult(loaded);
    };
    // Revalidate even anonymous server data; never keep it after a failed or changed read.
    void read();
    const revalidate = () => {
      // Restricted content leaves the screen at once (another tab may have
      // signed out). Public text stays in place so returning readers keep
      // their scroll position; the next result still replaces it.
      setResult((current) =>
        current?.status === 'readable' && current.note.visibility === 'everyone'
          ? current
          : null,
      );
      setAttempt((value) => value + 1);
    };
    window.addEventListener('focus', revalidate);
    return () => {
      controller.abort();
      window.removeEventListener('focus', revalidate);
    };
  }, [noteId, originalAuthor, signedIn, generation, attempt]);
  const title = result?.status === 'readable' ? result.note.title : t('note');
  useLayoutEffect(() => {
    document.title = siteTitle(title);
    // Never leave an old authorized preview in the head after sign-out or a retry.
    for (const selector of [
      'meta[property="og:title"]',
      'meta[name="twitter:title"]',
    ])
      document
        .querySelector(selector)
        ?.setAttribute('content', siteTitle(title));
    for (const selector of [
      'meta[property="og:description"]',
      'meta[name="twitter:description"]',
      'meta[name="description"]',
    ])
      document.querySelector(selector)?.setAttribute('content', t('source'));
    return () => {
      document.title = siteTitle(t('note'));
    };
  }, [title, t]);
  const allNotes =
    returnHref || `/dreps/${encodeURIComponent(author.id)}/notes`;
  const retry = () => {
    setResult(null);
    setAttempt((value) => value + 1);
  };
  const renderResult = () => {
    if (!result)
      return (
        <div className="max-w-180">
          <h1 className="sr-only">{t('note')}</h1>
          <LoadingPlaceholder label={t('loading')}>
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-56 w-full" />
          </LoadingPlaceholder>
        </div>
      );
    if (result.status === 'readable')
      return (
        <div data-content-reveal>
          <NoteReading
            note={result.note}
            author={author}
            actions={
              signedIn && (
                <NoteOwnerActions
                  panel
                  drepId={author.id}
                  noteId={result.note.id}
                  title={result.note.title}
                  responseCount={result.note.responseCount}
                  sharing={result.note.visibility}
                />
              )
            }
          />
        </div>
      );
    if (result.status === 'for_delegators')
      return (
        <section className="mx-auto max-w-180 space-y-5">
          <NoteAuthorRow author={author} />
          <Badge kind="warning">{t('delegators')}</Badge>
          <h1 className="type-title-xl wrap-anywhere">
            {t(signedIn ? 'restrictedInTitle' : 'restrictedTitle', {
              name: author.name,
            })}
          </h1>
          <p className="type-body text-text-secondary wrap-anywhere">
            {signedIn
              ? t('restrictedIn', {
                  address:
                    accountInfo?.addressBech32 ||
                    accountInfo?.stakeKeyBech32 ||
                    t('signedInWallet'),
                })
              : t('restrictedOut', { name: author.name })}
          </p>
          <div className="flex flex-wrap gap-3">
            {!signedIn && (
              <Button onClick={() => requestSignIn()}>{t('signIn')}</Button>
            )}
            <Button href={allNotes} variant="secondary">
              {t('allNotes')}
            </Button>
          </div>
        </section>
      );
    return (
      <div className="mx-auto max-w-180">
        <StatePanel
          variant="page"
          headingLevel={1}
          title={t(
            result.status === 'failed' ? 'failedTitle' : 'unavailableTitle',
          )}
          actions={
            result.status === 'failed'
              ? [
                  { children: t('retry'), onClick: retry },
                  {
                    children: t('allNotes'),
                    href: allNotes,
                    variant: 'secondary',
                  },
                ]
              : [
                  {
                    children: t('allNotes'),
                    href: allNotes,
                    variant: 'secondary',
                  },
                ]
          }
        >
          {t(result.status === 'failed' ? 'failed' : 'unavailable')}
        </StatePanel>
      </div>
    );
  };
  return (
    <div
      data-note-detail=""
      className="text-text-primary min-w-0 space-y-6 py-6"
    >
      <div className="hidden min-w-0 md:block">
        <Breadcrumbs
          items={[
            { label: t('home'), href: '/' },
            { label: t('dreps'), href: '/dreps/list' },
            {
              label: author.name,
              href: `/dreps/${encodeURIComponent(author.id)}`,
            },
            { label: t('notes'), href: allNotes },
            {
              label: title,
              sourceLanguage:
                result?.status === 'readable'
                  ? result.note.language
                  : undefined,
            },
          ]}
        />
      </div>
      <Link
        href={allNotes}
        className={cx(
          'type-action text-action-primary inline-flex min-h-11 items-center underline md:hidden',
          focusRing,
        )}
      >
        {t('allNotes')}
      </Link>
      {renderResult()}
    </div>
  );
}
