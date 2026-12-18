import { QueryFailedError } from 'typeorm';
import { ProviderDeferred } from '../blockfrost/request-budget';

/** The bounded, credential-free text stored in `budget_upstream_source.last_error`. */
export function errorSummary(error: unknown) {
  if (error instanceof ProviderDeferred)
    return `${error.scope} deferred: ${error.reason}`;
  if (error instanceof QueryFailedError)
    return 'Could not publish upstream data to PostgreSQL';
  return error instanceof Error
    ? error.message.slice(0, 500)
    : 'Unknown upstream sync error';
}
