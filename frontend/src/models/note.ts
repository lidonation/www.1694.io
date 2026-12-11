export interface noteInput {
  title: string;
  tag: string[];
  content: string;
  visibility: string;
  links?: { text: string; url: string }[];
  attachments?: number[];
}
export interface CreateNoteInput extends noteInput {
  idempotencyKey: string;
  profile?: string;
}
export interface UpdateNoteInput extends noteInput {
  version: number;
}
