export type DeletedNote = {
  id: number;
  title: string;
  draftClearFailed?: boolean;
};

export type DeleteNoteTarget = DeletedNote & {
  drepId: string;
  responseCount: number;
};
