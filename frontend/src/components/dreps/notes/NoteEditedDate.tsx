import { DateValue } from '@/components/formatting/Values';

export function NoteEditedDate({ editedAt }: { editedAt?: string | null }) {
  return editedAt ? (
    <span>
      {' · '}Edited <DateValue value={editedAt} />
    </span>
  ) : null;
}
