import { Module } from '@nestjs/common';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { InteractionsModule } from '../interactions/interactions.module';
@Module({
  imports: [InteractionsModule],
  controllers: [CommentsController],
  providers: [CommentsService],
})
export class CommentsModule {}
