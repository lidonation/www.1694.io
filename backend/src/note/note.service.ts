import { createHash } from 'node:crypto';
import type { Signature } from '../entities/signatures.entity';
import { noteResponse } from './note-writer';
import type {
  ProfileNotesQuery,
  ProfileNotesResponse,
} from './profile-notes.contract';
import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { getNoteReadDecision, resolveNoteReader } from './note-visibility';
import type { EntityManager } from 'typeorm';
import { createNoteDto, UpdateNoteDto } from 'src/dto';
import { CommentRepository } from 'src/repository/voltaire/comment.repository';
import { NoteRepository } from 'src/repository/voltaire/note.repository';
import { ReactionRepository } from 'src/repository/voltaire/reactions.repository';

import type { GetAllNotesQuery } from './note.schemas';
import type { GlobalNotesResponse } from './global-notes.contract';

@Injectable()
export class NoteService {
  constructor(
    private readonly noteRepository: NoteRepository,
    private readonly reactionsRepository: ReactionRepository,
    private readonly commentRepository: CommentRepository,
    private readonly blockfrostService: BlockfrostService,
  ) {}

  resolveReader(stakeKey?: string, manager?: EntityManager) {
    const delegation = async () => {
      let account: unknown;
      try {
        account = await this.blockfrostService.getStakeAddressInfo(stakeKey);
      } catch (error) {
        // An unregistered reward account has no delegation; it is not an outage.
        if (error instanceof HttpException && error.getStatus() === 404)
          return null;
        throw error;
      }
      return z.object({ drep_id: z.string().min(1).nullable() }).parse(account)
        .drep_id;
    };
    return manager
      ? resolveNoteReader(manager, stakeKey, delegation)
      : this.noteRepository.resolveReader(stakeKey, delegation);
  }

  async getProfileNotes(
    drepId: number,
    query: ProfileNotesQuery,
    sessionStakeKey?: string,
  ): Promise<ProfileNotesResponse> {
    const reader = await this.resolveReader(sessionStakeKey);
    const owner = reader.ownedDrepIds.includes(drepId);
    if (query.ownerOnly === 'true' && !owner)
      throw new NotFoundException('This note is not available.');
    let category: ProfileNotesResponse['reader'] = 'anonymous';
    if (owner) category = 'owner';
    else if (reader.delegationCheckFailed) category = 'unchecked';
    else if (reader.delegatedDrepIds.includes(drepId)) category = 'delegator';
    else if (sessionStakeKey) category = 'non-delegator';
    const updatedAt =
      sessionStakeKey && !reader.delegationCheckFailed
        ? new Date().toISOString()
        : null;
    const page = await this.noteRepository.getProfileNotes(
      drepId,
      reader,
      query,
    );
    return {
      ...page,
      reader: category,
      delegationCheckFailed: reader.delegationCheckFailed,
      updatedAt,
      epoch: null,
      chainEpoch: null,
    };
  }

  async getAllNotes(
    sessionStakeKey?: string,
    query: GetAllNotesQuery = {},
  ): Promise<GlobalNotesResponse> {
    const reader = await this.resolveReader(sessionStakeKey);
    const page = await this.noteRepository.getNotesWithVisibility(
      reader,
      query,
      sessionStakeKey,
    );
    const readerScope = createHash('sha256')
      .update(
        JSON.stringify([
          sessionStakeKey ?? null,
          [...reader.ownedDrepIds].sort((a, b) => a - b),
          [...reader.delegatedDrepIds].sort((a, b) => a - b),
          reader.delegationCheckFailed,
        ]),
      )
      .digest('hex');
    return {
      ...page,
      delegationCheckFailed: reader.delegationCheckFailed,
      readerScope,
    };
  }

  async getSingleNote(
    noteId: string,
    sessionStakeKey?: string,
    ownerOnly = false,
  ) {
    const reader = await this.resolveReader(sessionStakeKey);
    const target = await this.noteRepository.findReadTarget(Number(noteId));
    const unavailable = () =>
      new NotFoundException({
        statusCode: 404,
        error: 'Not Found',
        message: 'This note is not available.',
        delegationCheckFailed: reader.delegationCheckFailed,
      });
    if (!target || (ownerOnly && !reader.ownedDrepIds.includes(target.drepId)))
      throw unavailable();
    const decision = getNoteReadDecision(
      target.visibility,
      target.drepId,
      reader,
    );
    if (decision === 'not_available') throw unavailable();
    if (decision === 'for_delegators') {
      return {
        status: 'for_delegators',
        author: target.author,
        delegationCheckFailed: reader.delegationCheckFailed,
      };
    }
    // Re-apply permissions on the content query in case visibility changed after the target read.
    const note = await this.noteRepository.findReadableById(target.id, reader);
    if (!note) throw unavailable();
    const reactions = await this.reactionsRepository.findByParent(
      note.id,
      'note',
    );
    const comments =
      await this.commentRepository.getCommentsWithReactionsAndReplies(
        note.id,
        'note',
      );
    return {
      ...note,
      author: target.author,
      reactions,
      comments,
      delegationCheckFailed: reader.delegationCheckFailed,
    };
  }

  async registerNote(noteDto: createNoteDto, session: Signature) {
    const note = await this.noteRepository.write(session, noteDto);
    return {
      noteAdded: note.id,
      attachments: note.attachments,
      uploads: note.uploads,
      message: 'Note added successfully!',
      version: note.version,
    };
  }

  async updateNoteInfo(
    noteId: string,
    note: UpdateNoteDto,
    session: Signature,
  ) {
    const saved = await this.noteRepository.write(
      session,
      note,
      Number(noteId),
    );
    return noteResponse(saved);
  }
  deleteNote(noteId: number, session?: Signature) {
    return this.noteRepository.deleteOwnedNote(noteId, session);
  }
}
