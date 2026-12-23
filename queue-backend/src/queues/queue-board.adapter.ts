import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { QUEUE_LIST } from './queue-list';

const size = (value: unknown) =>
  Array.isArray(value) ? value.length : Object.keys(value as object).length;

/** Saved progress can hold captured records; the dashboard shows only how many. */
const progressCounts = (progress: unknown) =>
  progress && typeof progress === 'object'
    ? Object.fromEntries(
        Object.entries(progress)
          .filter(([, value]) => value && typeof value === 'object')
          .map(([key, value]) => [key, size(value)]),
      )
    : progress;

/** Shows a queue and its jobs under the plain names in the shared list. */
export class QueueBoardAdapter extends BullMQAdapter {
  constructor(
    ...[queue, options]: ConstructorParameters<typeof BullMQAdapter>
  ) {
    const info = QUEUE_LIST.find(({ name }) => name === queue.name);
    super(queue, {
      ...options,
      displayName: info?.title,
      description: info?.description,
    });
    this.setFormatter(
      'name',
      ({ name }: { name: string }) => info?.jobs[name] ?? name,
    );
    this.setFormatter('progress', progressCounts);
  }
}
