import { ConfigService } from '@nestjs/config';
import { GovernanceReadOptions } from './governance-read.contract';

export function governanceReadOptions(
  config: ConfigService,
): GovernanceReadOptions {
  const mode =
    config.get<string>('GOVERNANCE_READ_SOURCE')?.trim() || 'current';
  if (mode === 'current') return { mode, voteCounts: false };
  if (mode !== 'dbsync' && mode !== 'compare') {
    throw new Error(
      'GOVERNANCE_READ_SOURCE must be current, compare, or dbsync',
    );
  }
  const voteCounts =
    config.get<string>('GOVERNANCE_DBSYNC_VOTES')?.trim() || 'false';
  if (voteCounts !== 'false' && voteCounts !== 'true') {
    throw new Error('GOVERNANCE_DBSYNC_VOTES must be true or false');
  }
  const url = config.get<string>('GOVERNANCE_DBSYNC_URL')?.trim();
  try {
    const parsed = new URL(url ?? '');
    if (
      !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
      !parsed.hostname ||
      !parsed.username ||
      !/^\/[^/]+$/.test(parsed.pathname)
    ) {
      throw new Error('Invalid connection URL');
    }
  } catch {
    throw new Error(
      'GOVERNANCE_DBSYNC_URL must be a PostgreSQL URL with user, host and database',
    );
  }
  return { mode, voteCounts: mode === 'dbsync' && voteCounts === 'true', url };
}
