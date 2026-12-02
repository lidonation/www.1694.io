import type { UploadReceipt } from '../../../backend/src/attachment/upload-contract';

export type NoteSharing = 'everyone' | 'delegators' | 'myself';
export type NoteLink = { text: string; url: string };
export type NoteComposerValues = {
  postTitle: string;
  postText: string;
  postTag: string[];
  postVisibility: NoteSharing;
  links: NoteLink[];
  uploads: UploadReceipt[];
};
export const emptyNote: NoteComposerValues = {
  postTitle: '',
  postText: '',
  postTag: [],
  postVisibility: 'everyone',
  links: [],
  uploads: [],
};
export const NOTE_PUBLISH_TIMEOUT = 30_000;
