import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  getNoteReadDecision,
  resolveNoteReader,
} from '../note/note-visibility';
import type { NoteReader } from '../note/note-access.types';

export const missingUpload = () =>
  new NotFoundException('Attachment not found');
export async function uploadNoteTarget(manager: EntityManager, noteId: number) {
  const [note] = await manager.query<
    { id: number; drepId: number; visibility: string }[]
  >(
    `SELECT id,"drepId",visibility FROM note WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE`,
    [noteId],
  );
  if (!note) throw missingUpload();
  return note;
}
export function requireUploadNoteRead(
  note: { drepId: number; visibility: string },
  reader: NoteReader,
  response = false,
) {
  if (
    (response && note.visibility === 'myself') ||
    getNoteReadDecision(note.visibility, note.drepId, reader) !== 'readable'
  )
    throw missingUpload();
}
@Injectable()
export class UploadAccess {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly blockfrost: BlockfrostService,
  ) {}
  reader(stakeKey?: string): Promise<NoteReader> {
    return resolveNoteReader(this.db, stakeKey, async () => {
      let account: unknown;
      try {
        account = await this.blockfrost.getStakeAddressInfo(stakeKey);
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() === 404)
          return null;
        throw error;
      }
      return z.object({ drep_id: z.string().min(1).nullable() }).parse(account)
        .drep_id;
    });
  }
}
