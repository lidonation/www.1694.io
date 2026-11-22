import { z } from 'zod';

export const NOTIFICATION_TYPES = ['info', 'warning', 'error'] as const;

/** Body of POST /notifications/:recipientId/new. Unknown keys stripped. */
export const createNotificationSchema = z.object({
  title: z.string().min(1),
  message: z.string().min(1),
  type: z.enum(NOTIFICATION_TYPES),
  isRead: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  isPersistent: z.boolean().optional(),
});

export type createNotificationDto = z.infer<typeof createNotificationSchema>;
