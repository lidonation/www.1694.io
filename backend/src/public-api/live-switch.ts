import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  RuntimeConfigStore,
  type StoredRuntimeConfig,
} from '../runtime-config/runtime-config.store';
import {
  resolveRuntimeSetting,
  runtimeSetting,
  type RuntimeNetwork,
} from '../runtime-config/runtime-settings.contract';

const CHECK_EVERY_MS = 15_000;
/** The longest a request waits for the setting: a slow database must not stop `/v1`. */
const MAX_WAIT_MS = 1000;

/**
 * The live `public-api` setting. These pods cannot reach the CMS or write to the
 * database, so they read what the app's pods stored. A request starts the read
 * when the last one is too old, so an idle pod does nothing.
 */
@Injectable()
export class PublicApiSwitch {
  private readonly logger = new Logger('PublicApi');
  private stored: StoredRuntimeConfig = {
    revision: null,
    neverPublished: true,
    ageMs: null,
    lastError: null,
  };
  private nextCheck = 0;
  private reading: Promise<void> | undefined;
  private failed = false;

  constructor(
    private readonly config: ConfigService,
    private readonly store: RuntimeConfigStore,
  ) {}

  async isOn(): Promise<boolean> {
    // Without a CMS the app goes by its deployment values, so `/v1` does too.
    const live = this.config.get('PUBLIC_API_LIVE_SETTINGS') === 'true';
    if (live && Date.now() >= this.nextCheck) {
      this.reading ??= this.read().finally(() => (this.reading = undefined));
      await Promise.race([
        this.reading,
        sleep(MAX_WAIT_MS, undefined, { ref: false }),
      ]);
    }
    return resolveRuntimeSetting(
      runtimeSetting('public-api'),
      {
        ...this.stored,
        staleAfterMs: Infinity,
        failSafeAfterMs: Infinity,
        sourceConfigured: live,
      },
      { PUBLIC_API_ENABLED: this.config.get<string>('PUBLIC_API_ENABLED') },
      this.config.get<RuntimeNetwork>('CARDANO_NETWORK'),
    );
  }

  private async read() {
    try {
      this.stored = await this.store.load(
        this.config.get<RuntimeNetwork>('CARDANO_NETWORK'),
      );
      this.failed = false;
    } catch {
      // The last known value stays.
      if (!this.failed)
        this.logger.warn('The public-api setting cannot be read');
      this.failed = true;
    }
    this.nextCheck = Date.now() + CHECK_EVERY_MS;
  }
}
