import {
  int4IdString,
  profileNotesQuerySchema,
} from './profile-notes.contract';
import type { ProfileNotesQuery } from './profile-notes.contract';
import {
  Body,
  Controller,
  Get,
  Header,
  Req,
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
import type { Request } from 'express';
import type { Signature } from 'src/entities/signatures.entity';
import { OptionalJwtAuthGuard } from 'src/auth/guards/optional-jwt.guard';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';

@Controller('notes')
export class NoteController {
  constructor(private noteService: NoteService) {}
  @Get('/all')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  getAllNotes(
    @Query(new ZodValidationPipe(getAllNotesQuerySchema))
    { currentNoteCursor: currentNote, request }: GetAllNotesQuery,
    @Req() req: Request & { user?: Signature },
  ) {
    return this.noteService.getAllNotes(
      req.user?.stakeKey,
      currentNote,
      request,
    );
  }

  @Get('/drep/:id')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  getProfileNotes(
    @Param('id', new ZodValidationPipe(int4IdString)) id: string,
    @Query(new ZodValidationPipe(profileNotesQuerySchema))
    query: ProfileNotesQuery,
    @Req() req: Request & { user?: Signature },
  ) {
    return this.noteService.getProfileNotes(
      Number(id),
      query,
      req.user?.stakeKey,
    );
  }

  @Get('/:id/single')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  getSingleNote(
    @Param('id', new ZodValidationPipe(noteIdParamsSchema.shape.id))
    noteId: string,
    @Query(
      'ownerOnly',
      new ZodValidationPipe(profileNotesQuerySchema.shape.ownerOnly),
    )
    ownerOnly: 'true' | 'false' | undefined,
    @Req() req: Request & { user?: Signature },
  ) {
    return this.noteService.getSingleNote(
      noteId,
      req.user?.stakeKey,
      ownerOnly === 'true',
    );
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
