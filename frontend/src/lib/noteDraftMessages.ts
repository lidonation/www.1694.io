import { createTranslator } from 'next-intl';
import messages from '../../messages/note-draft.en.json';

// #354 supplies the translated catalog; English is shared by the shell dialogs.
export const noteDraftText = createTranslator({ locale: 'en', messages });

export function noteLeaveMessage(edit: boolean, saved: boolean) {
  if (!saved) return noteDraftText('leaveLost');
  return noteDraftText(edit ? 'editLeaveSaved' : 'leaveSaved');
}
export function noteSessionMessage(edit: boolean, saved: boolean) {
  if (!saved) return noteDraftText('sessionLost');
  return noteDraftText(edit ? 'editSession' : 'session');
}
