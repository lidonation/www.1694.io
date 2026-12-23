import { z } from 'zod';

export const messageLocaleSchema = z.enum(['en', 'de', 'ja', 'sw', 'vi', 'zh']);
export type MessageLocale = z.infer<typeof messageLocaleSchema>;
