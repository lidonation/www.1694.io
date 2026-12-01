import { Module } from '@nestjs/common';
import { NoteController } from './note.controller';
import { NoteService } from './note.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { VoterModule } from 'src/voter/voter.module';

@Module({
  imports: [VoterModule, BlockfrostModule],
  exports: [NoteService],
  controllers: [NoteController],
  providers: [NoteService, NotificationsService],
})
export class NoteModule {}
