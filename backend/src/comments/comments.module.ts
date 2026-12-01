import { AttachmentModule } from '../attachment/attachment.module';
import { Module } from '@nestjs/common';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { NotificationsService } from 'src/notifications/notifications.service';

@Module({
  imports: [AttachmentModule],
  controllers: [CommentsController],
  providers: [CommentsService, NotificationsService],
})
export class CommentsModule {}
