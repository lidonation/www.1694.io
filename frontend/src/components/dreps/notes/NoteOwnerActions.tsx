'use client';

import { useTranslations } from 'next-intl';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { PATHS } from '@/constants/paths';
import { Link } from '@/navigation';
import { cx, focusRing } from '@/components/ui/classes';
import type { NoteSharing } from '@/lib/noteComposer.types';
import { NoteComposerMessages } from './NoteComposerMessages';
import { NoteRationaleEntry } from '@/components/votes/NoteRationaleEntry';

export function NoteOwnerActions({
  drepId,
  noteId,
  title,
  panel = false,
  sharing = 'everyone',
  audience = false,
  mobile = false,
}: {
  drepId: string;
  noteId: number;
  title: string;
  panel?: boolean;
  sharing?: NoteSharing;
  audience?: boolean;
  mobile?: boolean;
}) {
  const { state } = useProfileOwnership(drepId);
  const t = useTranslations('profileNotes');
  if (state !== 'owner-claimed') return null;
  return (
    <NoteComposerMessages>
      <OwnerControls
        drepId={drepId}
        noteId={noteId}
        title={title}
        panel={panel}
        sharing={sharing}
        audience={audience}
        mobile={mobile}
        editLabel={!panel && !mobile ? t('edit') : undefined}
        manageLabel={t('manage')}
      />
    </NoteComposerMessages>
  );
}
function OwnerControls({
  drepId,
  noteId,
  title,
  panel,
  sharing,
  audience,
  manageLabel,
  mobile,
  editLabel,
}: {
  drepId: string;
  noteId: number;
  title: string;
  panel: boolean;
  sharing: NoteSharing;
  audience: boolean;
  manageLabel: string;
  mobile: boolean;
  editLabel?: string;
}) {
  const t = useTranslations('noteComposer');
  if (audience)
    return (
      <Link
        href={`${PATHS.editNote(noteId)}?focus=sharing`}
        className={cx(
          'type-action text-action-primary inline-flex min-h-11 items-center underline',
          focusRing,
        )}
      >
        {t('changeAudience')}
      </Link>
    );
  const content = (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        href={PATHS.editNote(noteId)}
        className={cx(
          'type-action text-action-primary inline-flex min-h-11 items-center underline',
          focusRing,
        )}
      >
        {editLabel ?? t('editNote')}
      </Link>
      {!mobile && (
        <div className="space-y-2">
          <p
            className={cx(
              'type-body-small text-text-secondary',
              !panel && 'sr-only',
            )}
          >
            {t(sharing === 'myself' ? 'rationalePrivate' : 'rationalePublic')}
          </p>
          <NoteRationaleEntry drepId={drepId} noteId={noteId} title={title} />
        </div>
      )}
    </div>
  );
  if (!panel) return content;
  return (
    <section className="border-border-subtle bg-surface-raised rounded-large space-y-3 border p-5">
      <h2 className="type-title-sm">{manageLabel}</h2>
      {content}
    </section>
  );
}
