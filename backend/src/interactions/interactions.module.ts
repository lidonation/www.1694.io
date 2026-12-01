import { Module } from '@nestjs/common';
import { NoteModule } from '../note/note.module';
import { InteractionService } from './interactions.service';
@Module({
  imports: [NoteModule],
  providers: [InteractionService],
  exports: [InteractionService],
})
export class InteractionsModule {}
