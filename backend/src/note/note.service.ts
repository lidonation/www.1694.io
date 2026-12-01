import type {
  ProfileNotesQuery,
  ProfileNotesResponse,
} from './profile-notes.contract';
import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { getNoteReadDecision } from './note-visibility';
import { createNoteDto } from 'src/dto';
import { NotificationsService } from 'src/notifications/notifications.service';
import { CommentRepository } from 'src/repository/voltaire/comment.repository';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';
import { NoteRepository } from 'src/repository/voltaire/note.repository';
import { ReactionRepository } from 'src/repository/voltaire/reactions.repository';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';

@Injectable()
export class NoteService {
  constructor(
    private readonly noteRepository: NoteRepository,
    private readonly signatureRepository: SignatureRepository,
    private readonly drepRepository: DRepRepository,
    private readonly reactionsRepository: ReactionRepository,
    private readonly commentRepository: CommentRepository,
    private readonly notificationsService: NotificationsService,
    private readonly blockfrostService: BlockfrostService,
  ) {}

  private resolveReader(stakeKey?: string) {
    return this.noteRepository.resolveReader(stakeKey, async () => {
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
    });
  }

  async getProfileNotes(
    drepId: number,
    query: ProfileNotesQuery,
    sessionStakeKey?: string,
  ): Promise<ProfileNotesResponse> {
    const reader = await this.resolveReader(sessionStakeKey);
    if (query.ownerOnly === 'true' && !reader.ownedDrepIds.includes(drepId))
      throw new NotFoundException('This note is not available.');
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
      delegationCheckFailed: reader.delegationCheckFailed,
      updatedAt,
      epoch: null,
      chainEpoch: null,
    };
  }

  async getAllNotes(
    sessionStakeKey?: string,
    currentNote?: number,
    request?: string,
  ) {
    const reader = await this.resolveReader(sessionStakeKey);
    const page = await this.noteRepository.getNotesWithVisibility(
      reader,
      currentNote,
      request,
    );
    const notes = await Promise.all(
      page.notes.map(async (note) => ({
        ...note,
        reactions: await this.reactionsRepository.findByParent(
          note.note_id,
          'note',
        ),
        comments:
          await this.commentRepository.getCommentsWithReactionsAndReplies(
            note.note_id,
            'note',
          ),
      })),
    );
    return {
      ...page,
      notes,
      delegationCheckFailed: reader.delegationCheckFailed,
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

  async registerNote(noteDto: createNoteDto) {
    try {
      const isDRepPresent = await this.drepRepository.getSingleDrepViaVoterID(
        noteDto.drep,
      );
      const author = await this.signatureRepository.findByStakeKey(
        noteDto.stake_addr,
      );
      if (!author) {
        throw new NotFoundException('Author details not found!');
      }
      const modifiedNoteDto = {
        ...noteDto,
        drep: isDRepPresent.drep_id,
      };
      const res = await this.noteRepository.createNote(modifiedNoteDto);

      if (isDRepPresent && noteDto.visibility !== 'myself') {
        await this.notificationsService.processNewNoteNotificationsForDelegators(
          isDRepPresent.view,
          new Date(),
        );
      }
      return { noteAdded: res?.id, message: 'Note added successfully!' };
    } catch (error) {
      console.log(error);
      throw new HttpException(
        (error?.code == 23505 && 'Duplicate Note found') ||
          error?.message ||
          error?.status ||
          'An error occured',
        (error?.code == 23505 && 409) || 500,
      );
    }
  }

  async updateNoteInfo(noteId: string, note: createNoteDto) {
    const numifiedNoteId = Number(noteId);
    const foundNote = await this.noteRepository.findById(numifiedNoteId);
    if (!foundNote) {
      throw new NotFoundException('Note to be updated not found!');
    }
    const isPresent = await this.drepRepository.getSingleDrepViaVoterID(
      note.drep,
    );
    if (isPresent) {
      const modifiedNote = { ...note, drep: isPresent.drep_id };
      // Iterate through the properties of the note object
      Object.keys(modifiedNote).forEach((key) => {
        foundNote[key] = modifiedNote[key];
      });
      return await this.noteRepository.save(foundNote);
    } else {
      return new NotFoundException('DRep associated with note not found!');
    }
  }
}
