import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { NoticeContent } from './shared/notice-content';
import { createNotificationDto } from 'src/dto/createNotificationDto';
import { NotificationRepository } from 'src/repository/voltaire/notifications.repository';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly signatureRepository: SignatureRepository,
  ) {}

  async getNotifications(ownerId: string) {
    const notifications =
      await this.notificationRepository.findByRecipient(ownerId);

    // Sort by date(latest) and isRead
    notifications.sort((a, b) => {
      if (a.isRead && !b.isRead) {
        return 1;
      }
      if (!a.isRead && b.isRead) {
        return -1;
      }
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    return notifications;
  }

  async createNotification(
    content: createNotificationDto & { content?: NoticeContent },
    ownerId: number,
    creationTime?: Date,
  ) {
    // First check if the owner exists
    const owner = await this.signatureRepository.findById(ownerId);
    if (!owner) {
      throw new HttpException('Owner not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.createNotification({
      ...content,
      createdAt: creationTime || new Date(),
      recipient: Number(ownerId),
    });
  }

  async markNotificationAsRead(notificationId: string) {
    const notification =
      await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new HttpException('Notification not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.markAsRead(notificationId);
  }

  async markNotificationAsUnread(notificationId: string) {
    const notification =
      await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new HttpException('Notification not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.markAsUnread(notificationId);
  }

  async deleteNotification(notificationId: string) {
    const notification =
      await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new HttpException('Notification not found', HttpStatus.NOT_FOUND);
    }

    return this.notificationRepository.delete(notificationId);
  }
}
