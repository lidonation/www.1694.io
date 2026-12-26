import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { FollowedVoteWriter } from '../governance-core/notifications/followed-vote-writer';
import type { AdderNotifications } from './adder-notifications';

/**
 * Stores a webhook delivery, then writes its follower notices as the queue job does.
 * Without label data the notices name DReps and actions by ID.
 */
export async function deliverVote(
  service: AdderNotifications,
  db: DataSource,
  config: ConfigService,
  deliveryId: string,
  input: unknown,
) {
  await service.ingest(deliveryId, input);
  await new FollowedVoteWriter(db, config, {
    read: () => Promise.resolve({ names: new Map(), titles: new Map() }),
  }).tellBatch();
}
