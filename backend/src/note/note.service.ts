import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { VoterService } from 'src/voter/voter.service';
import { NoteReader } from './note-reader.contract';
import { delegatedDrepIds, noteReadId } from './note-visibility';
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
    private readonly voterService: VoterService,
  ) {}

  async getAllNotes(
    stakeKeyBech32?: string,
    currentNote?: number,
    request?: string,
  ) {
    const allNotes = await this.noteRepository.getNotesWithVisibility(
      await this.getReader(stakeKeyBech32),
      currentNote,
      request,
    );

    return Promise.all(
      allNotes.map(async (note) => {
        const reactions = await this.reactionsRepository.findByParent(
          note.note_id,
          'note',
        );
        const comments =
          await this.commentRepository.getCommentsWithReactionsAndReplies(
            note.note_id,
            'note',
          );
        return { ...note, reactions, comments };
      }),
    );
  }

  async assertReadableNote(noteId: string | number, stakeKey?: string) {
    const id = noteReadId(noteId);
    const note =
      id &&
      (await this.noteRepository.findReadableById(
        id,
        await this.getReader(stakeKey),
      ));
    if (!note) throw new NotFoundException('Note not found!');
    return note;
  }

  private async getReader(stakeKey?: string): Promise<NoteReader> {
    if (!stakeKey) return { delegatedDrepIds: [] };
    try {
      const delegation =
        await this.voterService.getAdaHolderCurrentDelegation(stakeKey);
      return {
        stakeKey,
        delegatedDrepIds: delegatedDrepIds(delegation?.drep_view),
      };
    } catch {
      return { stakeKey, delegatedDrepIds: [] };
    }
  }

  async getSingleNote(noteId: string, stakeKey?: string) {
    const note = await this.assertReadableNote(noteId, stakeKey);
    const reactions = await this.reactionsRepository.findByParent(
      note.id,
      'note',
    );
    const comments =
      await this.commentRepository.getCommentsWithReactionsAndReplies(
        note.id,
        'note',
      );
    return { ...note, reactions: reactions, comments: comments };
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
