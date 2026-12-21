import { Module } from '@nestjs/common';
import { NoteController } from './note.controller';
import { NoteService } from './note.service';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { VoterModule } from 'src/voter/voter.module';
import { OgImagesModule } from 'src/og-images/og-images.module';

@Module({
  imports: [VoterModule, BlockfrostModule, OgImagesModule],
  exports: [NoteService],
  controllers: [NoteController],
  providers: [NoteService],
})
export class NoteModule {}
