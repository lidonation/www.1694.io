import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { createNoteSchema } from 'src/dto';
import type { createNoteDto } from 'src/dto';
import { ZodValidationPipe } from 'src/common/validation';
import { getAllNotesQuerySchema, noteIdParamsSchema } from './note.schemas';
import type { GetAllNotesQuery } from './note.schemas';
import { NoteService } from './note.service';
import { VoterService } from 'src/voter/voter.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';

@Controller('notes')
export class NoteController {
  constructor(
    private noteService: NoteService,
    private voterService: VoterService,
  ) {}
  @Get('/all')
  async getAllNotes(
    @Query(new ZodValidationPipe(getAllNotesQuerySchema))
    { stakeKeys, currentNoteCursor: currentNote, request }: GetAllNotesQuery,
  ) {
    const { stakeKey, stakeKeyBech32 } = stakeKeys || {};

    let delegation = null;

    if (stakeKey) {
      delegation =
        await this.voterService.getAdaHolderCurrentDelegation(stakeKey);
    }

    return this.noteService.getAllNotes(
      stakeKeyBech32,
      delegation,
      currentNote,
      request,
    );
  }
  @Get('/:id/single')
  getSingleNote(
    @Param('id', new ZodValidationPipe(noteIdParamsSchema.shape.id))
    noteId: string,
  ) {
    return this.noteService.getSingleNote(noteId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('/new')
  addNote(@Body(new ZodValidationPipe(createNoteSchema)) note: createNoteDto) {
    return this.noteService.registerNote(note);
  }

  @UseGuards(JwtAuthGuard)
  @Post('/:id/update')
  updateNote(
    @Param('id', new ZodValidationPipe(noteIdParamsSchema.shape.id))
    noteId: string,
    @Body(new ZodValidationPipe(createNoteSchema)) note: createNoteDto,
  ) {
    return this.noteService.updateNoteInfo(noteId, note);
  }
}
