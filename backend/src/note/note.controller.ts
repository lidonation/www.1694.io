import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { createNoteDto } from 'src/dto';
import { NoteUpdate } from './note-update.contract';
import { NoteService } from './note.service';
import { Request } from 'express';
import { SessionUser } from 'src/auth/session.contract';
import { OptionalSessionGuard } from 'src/auth/guards/optional-session.guard';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';

@Controller('notes')
export class NoteController {
  constructor(private noteService: NoteService) {}
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(OptionalSessionGuard)
  @Get('/all')
  async getAllNotes(
    @Req() req: Request & { user?: SessionUser },
    @Query('currentNoteCursor') currentNote?: number,
    @Query('request') request?: string,
  ) {
    return this.noteService.getAllNotes(
      req.user?.stakeKey,
      currentNote,
      request,
    );
  }
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(OptionalSessionGuard)
  @Get('/:id/single')
  getSingleNote(
    @Param('id') noteId: string,
    @Req() req: Request & { user?: SessionUser },
  ) {
    return this.noteService.getSingleNote(noteId, req.user?.stakeKey);
  }

  @UseGuards(JwtAuthGuard)
  @Post('/new')
  addNote(@Body() note: createNoteDto) {
    return this.noteService.registerNote(note);
  }

  @UseGuards(JwtAuthGuard)
  @Post('/:id/update')
  updateNote(
    @Param('id') noteId: string,
    @Body() note: NoteUpdate,
    @Req() req: Request & { user: SessionUser },
  ) {
    return this.noteService.updateNoteInfo(noteId, note, req.user.stakeKey);
  }
}
