import { ConflictException } from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { messageLocaleSchema } from '../entity-messages/entity-message.contract';
import {
  governanceIdentitySchema,
  requestedVotingRole,
  type GovernanceIdentity,
} from '../auth/governance-session.contract';
import type { GovernanceSessionService } from '../auth/governance-session.service';

/** `locale` is the language being browsed; it only fills a missing preference. */
export const expectedNotificationOwnerSchema = governanceIdentitySchema
  .extend({ locale: messageLocaleSchema.optional() })
  .strict();
export type ExpectedNotificationOwner = z.infer<
  typeof expectedNotificationOwnerSchema
>;

// Expected identity is a stale-screen guard, never authority to select a recipient.
export function requireExpectedNotificationOwner(
  owner: GovernanceIdentity,
  expected: GovernanceIdentity,
) {
  if (owner.role !== expected.role || owner.credential !== expected.credential)
    throw new ConflictException(
      'Governance session changed; refresh before saving',
    );
  return owner;
}

/** A read for the role the request names (`?role=`), else the active role. */
export function notificationOwner(
  sessions: GovernanceSessionService,
  request: Request,
) {
  return sessions.requireNotificationOwner(
    request,
    requestedVotingRole(request.query?.role),
  );
}

/** A write for the expected owner, authorized by that role's own proof. */
export async function expectedNotificationOwner(
  sessions: GovernanceSessionService,
  request: Request,
  expected: GovernanceIdentity,
) {
  return requireExpectedNotificationOwner(
    await sessions.requireNotificationOwner(
      request,
      requestedVotingRole(expected.role),
    ),
    expected,
  );
}
