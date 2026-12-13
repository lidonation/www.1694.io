import { Global, Injectable, Module } from '@nestjs/common';

/**
 * Platform wallet inputs spent by a survey batch that may still land. Held in
 * this process only: the backend runs one replica, and the survey publisher
 * waits one batch TTL after start before it spends again.
 */
@Injectable()
export class PlatformInputLocks {
  private held: { inputs: ReadonlySet<string>; until: number } | null = null;

  hold(inputs: readonly string[], untilSlot: number) {
    this.held = { inputs: new Set(inputs), until: untilSlot };
  }

  /** Inputs that must not be spent by a transaction valid at `slot`. */
  busy(slot: number): ReadonlySet<string> {
    return this.held && this.held.until >= slot ? this.held.inputs : new Set();
  }
}

@Global()
@Module({ providers: [PlatformInputLocks], exports: [PlatformInputLocks] })
export class PlatformInputLocksModule {}
