'use client';

import { useTranslations } from 'next-intl';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { PATHS } from '@/constants/paths';
import { Link } from '@/navigation';
import { cx, focusRing } from '@/components/ui/classes';
import { NoteRationaleEntry } from '@/components/votes/NoteRationaleEntry';

export function NoteOwnerActions({
  drepId,
  noteId,
  title,
  panel = false,
}: {
  drepId: string;
  noteId: number;
  title: string;
  panel?: boolean;
}) {
  const { state } = useProfileOwnership(drepId);
  const t = useTranslations('profileNotes');
  if (state !== 'owner-claimed') return null;
  const content = (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        href={PATHS.editNote(noteId)}
        className={cx(
          'type-action text-action-primary inline-flex min-h-11 items-center underline',
          focusRing,
        )}
      >
        {t('edit')}
      </Link>
      <NoteRationaleEntry drepId={drepId} noteId={noteId} title={title} />
    </div>
  );
  if (!panel) return content;
  return (
    <section className="border-border-subtle bg-surface-raised rounded-large space-y-3 border p-5">
      <h2 className="type-title-sm">{t('manage')}</h2>
      {content}
    </section>
  );
}
