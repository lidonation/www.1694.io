'use client';
import { useState, type ReactNode } from 'react';
import { NoteOwnerActions } from './NoteOwnerActions';
import { NoteConversation } from './NoteConversation';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { Badge } from '@/components/ui/Badge';
import { ActivityDRepIdentity } from '@/components/timeline/ActivityHandleIdentity';
import { cx, focusRing } from '@/components/ui/classes';
import {
  noteFileUrl,
  noteLink,
  type NoteUpload,
  type ReadableNote,
} from '@/services/requests/getNoteDetail';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { drepInitials } from '@/lib/drepListIdentity';
import { drepLinkPath } from '@/lib/profileTabs';
import type { NoteAuthorProfile } from '@/lib/noteAuthor';

export function NoteAuthorRow({ author }: { author: NoteAuthorProfile }) {
  const t = useTranslations('noteDetail');
  const [failed, setFailed] = useState(false);
  return (
    <div className="border-border-subtle flex min-w-0 flex-wrap items-center gap-3 border-y py-4">
      {author.image && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Published author image, not note Markdown; retain the shared identity fallback.
        <img
          src={author.image}
          alt=""
          onError={() => setFailed(true)}
          className="size-11 rounded-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="bg-surface-sunken flex size-11 shrink-0 items-center justify-center rounded-full"
        >
          {drepInitials(author.name)}
        </span>
      )}
      <div className="type-label min-w-0 flex-1" translate="no">
        <ActivityDRepIdentity
          id={author.id}
          name={author.publishedName}
          fallback={author.name}
          rowKey={`note-author:${author.id}`}
        />
      </div>
      <Link
        href={drepLinkPath(author.id)}
        className={cx(
          'type-action text-action-primary inline-flex min-h-11 items-center underline',
          focusRing,
        )}
      >
        {t('viewProfile')}
      </Link>
    </div>
  );
}
export function NoteAudience({
  sharing,
  name,
  controls,
}: {
  controls?: ReactNode;
  sharing: ReadableNote['visibility'];
  name: string;
}) {
  const t = useTranslations('noteDetail');
  let audience = 'audienceMyself';
  if (sharing === 'everyone') audience = 'audienceEveryone';
  if (sharing === 'delegators') audience = 'audienceDelegators';
  return (
    <aside
      aria-labelledby="note-audience"
      className="border-border-subtle bg-surface-raised rounded-large h-fit min-w-0 space-y-3 border p-5"
    >
      <h2 id="note-audience" className="type-title-sm">
        {t('audience')}
      </h2>
      <Badge kind={sharing === 'everyone' ? 'neutral' : 'warning'}>
        {t(sharing)}
      </Badge>
      <p className="type-body-small text-text-secondary wrap-anywhere">
        {t(audience, { name })}
      </p>
      {controls}
    </aside>
  );
}
export function middleFilename(name: string) {
  const chars = Array.from(name);
  return chars.length > 44
    ? `${chars.slice(0, 25).join('')}…${chars.slice(-15).join('')}`
    : name;
}
function fileSize(
  format: ReturnType<typeof useFormatter>,
  bytes: number,
): string {
  const mega = bytes >= 1_000_000;
  return format.number(bytes / (mega ? 1_000_000 : 1_000), {
    style: 'unit',
    unit: mega ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: mega ? 2 : 1,
  });
}
function NoteFile({ file }: { file: NoteUpload }) {
  const t = useTranslations('noteDetail');
  const format = useFormatter();
  const [failed, setFailed] = useState(false);
  const href = noteFileUrl(file.url);
  if (!href) return null;
  if (file.mediaType.startsWith('image/'))
    return (
      <figure className="space-y-2">
        {!failed ? (
          // eslint-disable-next-line @next/next/no-img-element -- Never put private attachments through the public Next image optimizer.
          <img
            src={href}
            crossOrigin="use-credentials"
            alt={file.caption || file.name}
            onError={() => setFailed(true)}
            className="block h-auto max-w-full rounded"
          />
        ) : (
          <p className="type-body-small">{t('fileUnavailable')}</p>
        )}
        <figcaption
          className="type-caption text-text-secondary wrap-anywhere"
          translate="no"
        >
          {file.caption || file.name}
        </figcaption>
      </figure>
    );
  return (
    <div className="border-border-subtle flex min-w-0 flex-wrap items-center justify-between gap-3 rounded border p-4">
      <div className="min-w-0 flex-1">
        <p
          className="type-label wrap-anywhere"
          translate="no"
          title={file.name}
        >
          <span aria-hidden="true">{middleFilename(file.name)}</span>
          <span className="sr-only">{file.name}</span>
        </p>
        <p className="type-caption text-text-secondary">
          {file.mediaType} · {fileSize(format, file.sizeBytes)}
        </p>
      </div>
      <a
        href={href}
        download={file.name}
        aria-label={t('downloadNamed', { name: file.name })}
        className={cx(
          'type-action text-action-primary inline-flex min-h-11 items-center underline',
          focusRing,
        )}
      >
        {t('download')}
      </a>
    </div>
  );
}
export function NoteReading({
  note,
  author,
  actions,
}: {
  actions?: ReactNode;
  note: ReadableNote;
  author: NoteAuthorProfile;
}) {
  const t = useTranslations('noteDetail');
  const format = useFormatter();
  const date = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <div className="wide:grid-cols-[45rem_35rem] wide:justify-between lg:max-wide:grid-rows-[auto_1fr] grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,45rem)_minmax(0,18.75rem)] lg:justify-center">
      <article className="w-full max-w-180 min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
        <header className="space-y-3">
          <p className="type-caption text-text-secondary">{t('source')}</p>
          <h1
            className="type-title-xl wrap-anywhere"
            translate="no"
            lang={note.language}
          >
            {note.title}
          </h1>
          <p className="type-caption text-text-secondary flex flex-wrap gap-x-3 gap-y-1">
            <time dateTime={note.createdAt}>{date(note.createdAt)}</time>
            {note.editedAt && (
              <span>
                {t.rich('edited', {
                  date: () => (
                    <time dateTime={note.editedAt!}>
                      {date(note.editedAt!)}
                    </time>
                  ),
                })}
              </span>
            )}
          </p>
          <NoteAuthorRow author={author} />
          {actions && (
            <div className="lg:hidden">
              <NoteOwnerActions
                mobile
                drepId={author.id}
                noteId={note.id}
                title={note.title}
                sharing={note.visibility}
              />
            </div>
          )}
        </header>
        <div
          lang={note.language}
          translate="no"
          className="type-body min-w-0 wrap-anywhere"
        >
          <UserMarkdown source={note.content} uploads={note.uploads} />
        </div>
        {note.uploads.some((file) => noteFileUrl(file.url)) && (
          <section aria-labelledby="note-attachments" className="space-y-4">
            <h2 id="note-attachments" className="type-title-md">
              {t('attachments')}
            </h2>
            {note.uploads.map((file) => (
              <NoteFile key={file.id} file={file} />
            ))}
          </section>
        )}
        {note.links.length > 0 && (
          <section aria-labelledby="note-links" className="space-y-3">
            <h2 id="note-links" className="type-title-md">
              {t('links')}
            </h2>
            <ul role="list" className="list-none space-y-3">
              {note.links.map((link, index) => {
                const url = noteLink(link.url);
                return (
                  <li
                    key={index}
                    className="min-w-0 wrap-anywhere"
                    translate="no"
                  >
                    {url ? (
                      <>
                        <a
                          href={url.href}
                          target="_blank"
                          rel="noopener noreferrer nofollow ugc"
                          title={url.href}
                          className={cx(
                            'type-label text-action-primary underline',
                            focusRing,
                          )}
                        >
                          {link.text} <span aria-hidden="true">↗</span>
                          <span className="sr-only"> ({t('newTab')})</span>
                        </a>
                        <p className="type-caption text-text-secondary">
                          {url.host}
                        </p>
                      </>
                    ) : (
                      <p>
                        {link.text} — {link.url}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {note.tag.length > 0 && (
          <section aria-labelledby="note-tags" className="space-y-3">
            <h2 id="note-tags" className="type-title-md">
              {t('tags')}
            </h2>
            <ul
              role="list"
              className="flex list-none flex-wrap gap-2"
              translate="no"
            >
              {[...new Set(note.tag)].map((tag) => (
                <li
                  key={tag}
                  className="type-caption bg-surface-sunken rounded-pill max-w-full px-3 py-1 wrap-anywhere"
                >
                  {tag}
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
      <div className="wide:sticky-rail wide:flex wide:flex-col wide:gap-6 contents min-w-0">
        <div className="lg:max-wide:sticky-rail min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <NoteAudience
            sharing={note.visibility}
            name={author.name}
            controls={
              actions && (
                <NoteOwnerActions
                  audience
                  drepId={author.id}
                  noteId={note.id}
                  title={note.title}
                  sharing={note.visibility}
                />
              )
            }
          />
          {actions}
        </div>
        <div
          data-note-conversation=""
          className="wide:col-start-2 wide:max-w-140 w-full max-w-180 min-w-0 lg:col-start-1 lg:row-start-2"
        >
          {note.visibility !== 'myself' && (
            <NoteConversation noteId={note.id} />
          )}
          {note.visibility === 'myself' && (
            <p className="type-body-small text-text-secondary">
              {t('privateInteractions')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
