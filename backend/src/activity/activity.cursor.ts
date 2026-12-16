import { ACTIVITY_KINDS } from './activity.types';
import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { ActivityPosition } from './activity.types';

const positionSchema = z.object({
  time: z.string().regex(/^\d{1,18}$/),
  kind: z.enum(ACTIVITY_KINDS),
  id: z.string().min(1).max(128),
});
const cursorSchema = z
  .object({
    v: z.literal(1),
    scope: z.string().max(128),
    position: positionSchema,
  })
  .strict();

export function encodeActivityCursor(
  position: ActivityPosition,
  scope: string,
): string {
  return Buffer.from(JSON.stringify({ v: 1, scope, position })).toString(
    'base64url',
  );
}
export function decodeActivityCursor(
  token: string,
  scope?: string,
): ActivityPosition {
  try {
    if (!/^[A-Za-z0-9_-]{1,768}$/.test(token)) throw new Error('encoding');
    const bytes = Buffer.from(token, 'base64url');
    if (bytes.toString('base64url') !== token) throw new Error('encoding');
    const value = cursorSchema.parse(JSON.parse(bytes.toString('utf8')));
    if (scope !== undefined && value.scope !== scope) throw new Error('scope');
    return value.position;
  } catch {
    throw new BadRequestException('Malformed or incompatible activity cursor');
  }
}
