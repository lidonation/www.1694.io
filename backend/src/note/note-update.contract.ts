import { Note } from 'src/entities/note.entity';

export type NoteUpdate = Partial<
  Pick<Note, 'title' | 'content' | 'tag' | 'visibility'>
> & { drep?: string };
