import {
  BadGatewayException,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { budgetId } from './budget-interaction.schemas';

const record = z.object({
  id: budgetId,
  attributes: z.record(z.string(), z.unknown()),
});
const page = z.object({
  data: z.array(record),
  meta: z.object({
    pagination: z.object({
      page: z.number().int().positive(),
      pageCount: z.number().int().nonnegative(),
      total: z.number().int().nonnegative(),
    }),
  }),
});
export type BudgetRecord = z.output<typeof record>;
export function readBudgetPage(value: unknown) {
  const result = page.safeParse(value);
  if (!result.success)
    throw new BadGatewayException(
      'The proposal service returned an invalid page.',
    );
  return result.data;
}
export function readBudgetRecord(value: unknown) {
  const result = z.object({ data: record }).safeParse(value);
  if (!result.success)
    throw new BadGatewayException(
      'The proposal service returned an invalid response.',
    );
  return result.data.data;
}
/** A definitive upstream rejection: the write was not applied, so nothing is ambiguous. */
export class BudgetUpstreamRefusal extends HttpException {}
export function budgetUpstreamFailure(error: unknown): never {
  const status =
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    error.response &&
    typeof error.response === 'object' &&
    'status' in error.response
      ? error.response.status
      : null;
  if (typeof status === 'number' && [400, 401, 403, 404].includes(status))
    throw new BudgetUpstreamRefusal(
      'The proposal service refused this request.',
      status,
    );
  if (typeof status === 'number')
    throw new BadGatewayException(
      'The proposal service could not complete this request.',
    );
  throw new ServiceUnavailableException('The proposal service is unavailable.');
}
