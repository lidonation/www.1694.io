import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { createNotificationSchema } from 'src/dto/createNotificationDto';
import type { createNotificationDto } from 'src/dto/createNotificationDto';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';
import { numericIdString, ZodValidationPipe } from 'src/common/validation';

/** Signature / notification ids are numeric; kept as strings for the service. */
const idParam = new ZodValidationPipe(numericIdString);

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private notificationService: NotificationsService) {}

  @Get('/:recipientId/all')
  async getNotifications(@Param('recipientId', idParam) recipientId: string) {
    return this.notificationService.getNotifications(recipientId);
  }
  @Post('/:recipientId/new')
  async createNotification(
    @Param('recipientId', idParam) recipientId: string,
    @Body(new ZodValidationPipe(createNotificationSchema))
    content: createNotificationDto,
  ) {
    return this.notificationService.createNotification(
      content,
      Number(recipientId),
    );
  }

  @Post('/:notificationId/read')
  async markNotificationAsRead(
    @Param('notificationId', idParam) notificationId: string,
  ) {
    return this.notificationService.markNotificationAsRead(notificationId);
  }

  @Post('/:notificationId/unread')
  async markNotificationAsUnread(
    @Param('notificationId', idParam) notificationId: string,
  ) {
    return this.notificationService.markNotificationAsUnread(notificationId);
  }
}
