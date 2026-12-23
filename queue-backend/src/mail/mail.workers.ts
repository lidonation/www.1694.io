import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { databaseFailure } from '../common/database-failure';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import { EntityMessageDelivery } from './entity-message-delivery';
import {
  expireFeedbackContacts,
  FeedbackMailDelivery,
} from './feedback-mail-delivery';

/**
 * Runs one batch. Mail errors are counted by the senders, so anything thrown is the database.
 * A run that left mail unsent fails its job (#807), after the whole batch was tried.
 */
async function runMail<
  R extends { sent: number; parked: number; unreachable: number },
>(label: string, batch: Promise<R | { skipped: string }>) {
  const run = await batch.catch((error: unknown) => {
    throw databaseFailure(label, error);
  });
  if ('skipped' in run || !(run.unreachable || run.parked)) return run;
  throw new Error(
    `${label}: ${run.unreachable} could not reach the mail server, ${run.parked} given up on, ${run.sent} sent`,
  );
}

@Injectable()
@Processor(Queues.ENTITY_MAIL, { metrics: WORKER_METRICS })
export class EntityMailWorker extends WorkerHost {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly settings: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super();
  }

  process() {
    return runMail(
      'Entity mail',
      new EntityMessageDelivery(this.db, this.config, this.settings).drain(),
    );
  }
}

@Injectable()
@Processor(Queues.FEEDBACK_MAIL, { metrics: WORKER_METRICS })
export class FeedbackMailWorker extends WorkerHost {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly settings: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super();
  }

  process() {
    return runMail(
      'Feedback mail',
      new FeedbackMailDelivery(this.db, this.config, this.settings).send(),
    );
  }
}

/** Reads no setting: contact data is deleted on time even while mail is switched off. */
@Injectable()
@Processor(Queues.FEEDBACK_EXPIRY, { metrics: WORKER_METRICS })
export class FeedbackExpiryWorker extends WorkerHost {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {
    super();
  }

  process() {
    return expireFeedbackContacts(this.db).catch((error: unknown) => {
      throw databaseFailure('Feedback contact clean-up', error);
    });
  }
}
