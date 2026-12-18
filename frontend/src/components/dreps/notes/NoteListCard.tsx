import { useId, type MouseEventHandler, type ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/navigation';
import { cx, focusRing } from '@/components/ui/classes';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { parseDisplayHandle } from '@/components/ui/ADAHandleChip';
import { StableHandleSlot } from '@/components/molecules/StableHandleSlot';
import { Icon, type IconName } from '@/components/ui/Icon';
import type { ProfileNoteCard } from '@/services/requests/getProfileNotes';

export const noteReactionIcons = {
  like: 'heart',
  thumbsup: 'thumbs-up',
  thumbsdown: 'thumbs-down',
  rocket: 'rocket',
} as const satisfies Record<keyof ProfileNoteCard['reactions'], IconName>;
export const noteReactionKinds = Object.keys(
  noteReactionIcons,
) as (keyof typeof noteReactionIcons)[];

interface Props {
  note: ProfileNoteCard;
  href: string;
  author?: string;
  actions?: ReactNode;
  authorIdentity?: { name: string; id: string; href: string };
  onRead?: MouseEventHandler<HTMLAnchorElement>;
}

/** One pill per tag, matched as the figures match them: spacing and case. */
function displayTags(tags: string[]) {
  const seen = new Map<string, string>();
  for (const raw of tags) {
    const tag = raw.replace(/\s+/g, ' ').trim();
    const key = tag.toLowerCase();
    if (tag && !seen.has(key)) seen.set(key, tag);
  }
  return [...seen.values()];
}

export function NoteListCard({
  note,
  href,
  author,
  authorIdentity,
  actions,
  onRead,
}: Props) {
  const heading = useId();
  const t = useTranslations('profileNotes');
  const format = useFormatter();
  const edited = note.editedAt;
  const tags = displayTags(note.tags);
  const date = (value: string) => (
    <time dateTime={value}>
      {format.dateTime(new Date(value), {
        dateStyle: 'medium',
        timeZone: 'UTC',
      })}
    </time>
  );
  return (
    <article
      id={`note-card-${note.id}`}
      tabIndex={-1}
      aria-labelledby={heading}
      className={cx(
        'border-border-subtle bg-surface-raised rounded-large min-w-0 border p-4 sm:p-6',
        authorIdentity
          ? 'flex h-full flex-col gap-3'
          : 'wide:flex wide:h-full wide:flex-col wide:gap-3 wide:space-y-0 space-y-3',
        focusRing,
      )}
    >
      {authorIdentity && <NoteListAuthor author={authorIdentity} />}
      <div className="type-caption text-text-secondary flex flex-wrap items-center gap-x-3 gap-y-2">
        {date(note.createdAt)}
        {edited && (
          <span>{t.rich('edited', { date: () => date(edited) })}</span>
        )}
        {note.sharing !== 'everyone' && (
          <span className="border-border-subtle bg-surface-sunken rounded-pill text-text-primary inline-flex items-center gap-1.5 border px-2 py-1">
            <Icon name="lock" size={16} />
            {t(note.sharing === 'myself' ? 'onlyYou' : 'delegatorsOnly')}
          </span>
        )}
      </div>
      <h3 id={heading} className="type-title-sm line-clamp-3 wrap-anywhere">
        <Link
          href={href}
          prefetch={false}
          onClick={onRead}
          className={cx('text-text-primary hover:underline', focusRing)}
        >
          {note.title}
        </Link>
      </h3>
      {author && (
        <p className="type-caption text-text-secondary wrap-anywhere">
          {t('author', { name: author })}
        </p>
      )}
      <p className="type-body text-text-secondary line-clamp-3 wrap-anywhere">
        {note.excerpt}
      </p>
      {(note.fileCount > 0 || note.linkCount > 0) && (
        <p className="type-body-small text-text-secondary flex flex-wrap gap-x-2">
          {note.fileCount > 0 && (
            <span>{t('files', { count: note.fileCount })}</span>
          )}
          {note.fileCount > 0 && note.linkCount > 0 && (
            <span aria-hidden="true">·</span>
          )}
          {note.linkCount > 0 && (
            <span>{t('links', { count: note.linkCount })}</span>
          )}
        </p>
      )}
      {tags.length > 0 && (
        <ul className="type-caption flex list-none flex-wrap gap-2">
          {tags.map((tag) => (
            <li
              key={tag}
              className="bg-surface-sunken rounded-pill min-w-0 px-2.5 py-1 wrap-anywhere"
            >
              {tag}
            </li>
          ))}
        </ul>
      )}
      <div
        className={cx(
          'border-border-subtle flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3',
          authorIdentity ? 'mt-auto' : 'wide:mt-auto',
        )}
      >
        <div className="type-body-small text-text-secondary flex flex-wrap items-center gap-x-3 gap-y-2">
          {note.sharing === 'myself' ? (
            <p>{t('privateInteractions')}</p>
          ) : (
            <>
              {noteReactionKinds.map((kind) => (
                <span key={kind} className="inline-flex items-center gap-1">
                  <Icon name={noteReactionIcons[kind]} size={16} />
                  <span className="sr-only">
                    {t('reactionLabel', { kind: t(kind) })}
                  </span>
                  {format.number(note.reactions[kind])}
                </span>
              ))}
              <span className="inline-flex items-center gap-1">
                <Icon name="message-circle" size={16} />
                {t('responses', { count: note.responseCount })}
              </span>
            </>
          )}
        </div>
        <Link
          href={href}
          prefetch={false}
          onClick={onRead}
          className={cx(
            'type-action text-accent-text inline-flex min-h-11 items-center gap-1 hover:underline',
            focusRing,
          )}
        >
          {t('read')}
          {authorIdentity && (
            <span className="sr-only">: {note.title}</span>
          )}{' '}
          <Icon name="arrow-right" size={16} />
        </Link>
        {actions}
      </div>
    </article>
  );
}

function NoteListAuthor({
  author,
}: {
  author: NonNullable<Props['authorIdentity']>;
}) {
  // The hook normalises DRep IDs and ignores anything that is not one.
  const { ref, result } = useVisibleAdaHandle(author.id);
  const name = author.name.trim();
  const publishedName = name === author.id ? '' : name;
  return (
    <header ref={ref} className="border-border-subtle border-b pb-3">
      <div className="flex h-[26px] min-w-0 items-center gap-2">
        {publishedName && (
          <Link
            href={author.href}
            prefetch={false}
            className={cx(
              'type-body-strong text-text-primary min-w-0 truncate hover:underline',
              focusRing,
            )}
          >
            {publishedName}
          </Link>
        )}
        <StableHandleSlot
          handle={parseDisplayHandle(result?.handle)}
          size="label"
          compact={Boolean(publishedName)}
        />
      </div>
      <Link
        href={author.href}
        prefetch={false}
        className={cx(
          'type-mono-small text-text-secondary wrap-anywhere hover:underline',
          focusRing,
        )}
      >
        {author.id}
      </Link>
    </header>
  );
}
