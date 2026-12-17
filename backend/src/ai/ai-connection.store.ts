import { createHash } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { openGovtool, sealGovtool } from '../auth/govtool-session.crypto';
import type { AiProviderId } from './ai-provider';

/** Whose connection: a verified Voting Center role and its credential. */
export type AiConnectionOwner = {
  role: 'drep' | 'committee';
  credential: string;
};

export interface AiConnection {
  provider: AiProviderId;
  /** SHA-256 of the key in lowercase hex, which providers use to link to the key's settings. */
  keyHash: string;
  connectedAt: string;
}

const ownerId = ({ role, credential }: AiConnectionOwner) =>
  `${role}:${credential}`;
/** Binds each sealed key to its owner and provider, so a row copied to another owner cannot be opened. */
const binding = (owner: AiConnectionOwner, provider: AiProviderId) =>
  `ai-connection:${provider}:${ownerId(owner)}`;

/**
 * People's own provider keys, sealed with AES-256-GCM. Without
 * AI_CONNECTION_ENCRYPTION_KEY the feature is off rather than storing keys in the clear.
 */
@Injectable()
export class AiConnectionStore {
  private readonly key: Buffer | null;

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    config: ConfigService,
  ) {
    const encoded = config.get<string>('AI_CONNECTION_ENCRYPTION_KEY') ?? '';
    this.key = /^[a-fA-F0-9]{64}$/.test(encoded)
      ? Buffer.from(encoded, 'hex')
      : null;
  }

  get enabled() {
    return this.key !== null;
  }

  private requireKey(): Buffer {
    if (!this.key)
      throw new ServiceUnavailableException({
        code: 'ai_assist_unavailable',
        message: 'ai_assist_unavailable',
      });
    return this.key;
  }

  async list(owner: AiConnectionOwner): Promise<AiConnection[]> {
    this.requireKey();
    const rows: {
      provider: AiProviderId;
      key_hash: string;
      connected_at: Date;
    }[] = await this.db.query(
      `SELECT provider, key_hash, connected_at FROM ai_provider_connection
       WHERE owner = $1 ORDER BY provider`,
      [ownerId(owner)],
    );
    return rows.map((row) => ({
      provider: row.provider,
      keyHash: row.key_hash,
      connectedAt: new Date(row.connected_at).toISOString(),
    }));
  }

  async save(
    owner: AiConnectionOwner,
    provider: AiProviderId,
    secret: string,
  ): Promise<AiConnection> {
    const sealed = sealGovtool(
      this.requireKey(),
      binding(owner, provider),
      secret,
    );
    const keyHash = createHash('sha256').update(secret).digest('hex');
    const [row]: { connected_at: Date }[] = await this.db.query(
      `INSERT INTO ai_provider_connection (owner, provider, sealed_key, key_hash)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (owner, provider) DO UPDATE
         SET sealed_key = EXCLUDED.sealed_key, key_hash = EXCLUDED.key_hash,
             connected_at = now()
       RETURNING connected_at`,
      [ownerId(owner), provider, sealed, keyHash],
    );
    return {
      provider,
      keyHash,
      connectedAt: new Date(row.connected_at).toISOString(),
    };
  }

  /** The owner's key, or null when they have not connected this provider. */
  async secret(
    owner: AiConnectionOwner,
    provider: AiProviderId,
  ): Promise<string | null> {
    const key = this.requireKey();
    const [row]: { sealed_key: string }[] = await this.db.query(
      `SELECT sealed_key FROM ai_provider_connection WHERE owner = $1 AND provider = $2`,
      [ownerId(owner), provider],
    );
    if (!row) return null;
    try {
      return openGovtool<string>(key, binding(owner, provider), row.sealed_key);
    } catch {
      // Sealed under a rotated key: the person reconnects.
      await this.db.query(
        `DELETE FROM ai_provider_connection WHERE owner = $1 AND provider = $2 AND sealed_key = $3`,
        [ownerId(owner), provider, row.sealed_key],
      );
      return null;
    }
  }

  /** Only remove the key used by the failed request, never a later reconnect. */
  async removeRejected(
    owner: AiConnectionOwner,
    provider: AiProviderId,
    secret: string,
  ) {
    await this.db.query(
      `DELETE FROM ai_provider_connection WHERE owner = $1 AND provider = $2 AND key_hash = $3`,
      [
        ownerId(owner),
        provider,
        createHash('sha256').update(secret).digest('hex'),
      ],
    );
  }

  async remove(owner: AiConnectionOwner, provider: AiProviderId) {
    await this.db.query(
      `DELETE FROM ai_provider_connection WHERE owner = $1 AND provider = $2`,
      [ownerId(owner), provider],
    );
  }
}
