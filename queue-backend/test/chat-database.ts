import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { VotingCenterNotices1796426000000 } from '../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../../backend/src/migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../../backend/src/migrations/1797001007000-AdderNotifications';
import { NotificationPreferences1797001015000 } from '../../backend/src/migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../../backend/src/migrations/1797001016754-DiscordNotifications';
import { GovernanceActionNotices1797001101000 } from '../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { DelegatedDrepVoteNotices1797001104000 } from '../../backend/src/migrations/1797001104000-DelegatedDrepVoteNotices';
import { SignalNotifications1797001107000 } from '../../backend/src/migrations/1797001107000-SignalNotifications';
import { EmailNotifications1798092000000 } from '../../backend/src/migrations/1798092000000-EmailNotifications';
import { PushNotifications1798100769000 } from '../../backend/src/migrations/1798100769000-PushNotifications';
import { ChatJobDestinations1797001113000 } from '../../backend/src/migrations/1797001113000-ChatJobDestinations';
import { NotificationLanguage1797100001000 } from '../../backend/src/migrations/1797100001000-NotificationLanguage';
import { ChatChannelPause1797300000000 } from '../../backend/src/migrations/1797300000000-ChatChannelPause';

const url =
  process.env.ADDER_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

/** Creating and dropping a whole database waits on the disk, longer than a hook's default. */
export const DATABASE_TIMEOUT_MS = 60_000;

/**
 * A disposable database with the chat tables, or no `url` when none is configured. A
 * database of its own, because advisory locks are per database.
 */
export function chatTestDatabase() {
  const name = `test_chat_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url:
      url && Object.assign(new URL(url), { pathname: `/${name}` }).toString(),
  });
  const create = async () => {
    if (!url) return;
    await admin.initialize();
    await admin.query(`CREATE DATABASE ${name}`);
    await db.initialize();
    await db.query(`CREATE TABLE notification (id serial PRIMARY KEY, recipient text,
      title text NOT NULL, message text NOT NULL, type text NOT NULL DEFAULT 'info',
      "createdAt" timestamp NOT NULL DEFAULT now(), "isRead" boolean NOT NULL DEFAULT false,
      "isArchived" boolean NOT NULL DEFAULT false, "deletedAt" timestamp)`);
    const runner = db.createQueryRunner();
    try {
      for (const migration of [
        new VotingCenterNotices1796426000000(),
        new NotificationSubscriptions1797001006000(),
        new AdderNotifications1797001007000(),
        new DelegatedDrepVoteNotices1797001104000(),
        new DiscordNotifications1797001016754(),
        new GovernanceActionNotices1797001101000(),
        new SignalNotifications1797001107000(),
        new EmailNotifications1798092000000(),
        new PushNotifications1798100769000(),
        new NotificationPreferences1797001015000(),
        new ChatJobDestinations1797001113000(),
        new NotificationLanguage1797100001000(),
        new ChatChannelPause1797300000000(),
      ])
        await migration.up(runner);
    } finally {
      await runner.release();
    }
  };
  const drop = async () => {
    if (db.isInitialized) await db.destroy();
    if (!admin.isInitialized) return;
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.destroy();
  };
  return { url, db, create, drop };
}
