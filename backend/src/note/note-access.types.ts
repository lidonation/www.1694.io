/** Server-resolved on every request. Never populate from query/body values. */
export interface NoteReader {
  ownedDrepIds: number[];
  delegatedDrepIds: number[];
  delegationCheckFailed: boolean;
}

export interface NoteAuthor {
  drepId: number;
  voterId: string | null;
}
