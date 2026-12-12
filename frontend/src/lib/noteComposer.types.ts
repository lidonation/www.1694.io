import type { UploadReceipt } from '../../../backend/src/attachment/upload-contract';

/** Mirrors NOTE_VISIBILITIES in backend/src/dto/createNoteDto.ts (not imported: server Zod DTOs stay out of the frontend bundle). */
export const NOTE_SHARING = ['everyone', 'delegators', 'myself'] as const;
export type NoteSharing = (typeof NOTE_SHARING)[number];
export const isNoteSharing = (value: unknown): value is NoteSharing =>
  (NOTE_SHARING as readonly unknown[]).includes(value);
/** Mirrors the create-note limits in backend/src/dto/createNoteDto.ts. */
export const NOTE_LIMITS = {
  titleMin: 3,
  titleMax: 255,
  textMin: 10,
  textMax: 50_000,
  tagMax: 64,
  linkTextMax: 255,
  linkUrlMax: 2048,
  items: 20,
} as const;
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
