import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { GatewaySurveys, SurveyDetail } from './gateway-surveys';
import { publicResponse } from './survey-response-record';
import { SURVEY_PAGE_SIZE, surveyCursor } from './surveys-read.contract';

export const responsePageCursor = /^[0-9]{1,2}:[A-Za-z0-9._~-]{0,1024}$/;
type Row = ReturnType<typeof publicResponse>;

export async function surveyResponsePage(
  gateway: Pick<GatewaySurveys, 'responsePage'>,
  survey: SurveyDetail,
  filter: { after?: string; role?: string; status?: string; reason?: string },
) {
  const [offset, cursor] = filter.after?.split(':') ?? ['0', ''];
  let skip = Number(offset);
  let after = cursor || undefined;
  if (
    skip >= SURVEY_PAGE_SIZE ||
    (after && !surveyCursor.safeParse(after).success)
  )
    throw new BadRequestException('Survey response cursor is invalid');
  const data: Row[] = [];
  const unreadable: Row[] = [];
  const filtered = Boolean(filter.role || filter.status || filter.reason);
  // Sparse filters may need many ledger pages. Continue in the next request
  // rather than holding a public read open for the entire survey.
  const pageBudget = filtered ? 5 : 1;
  let next_cursor: string | null = null;
  const seen = new Set([after]);
  for (let i = 0; i < pageBudget; i++) {
    const page = await gateway.responsePage(
      survey.tx_hash,
      survey.survey_index,
      {
        ...(after && { after }),
        ...(filter.role && { role: filter.role }),
        ...(filter.status && {
          counted:
            filter.status === 'counted' || filter.status === 'replaced'
              ? 'true'
              : 'false',
        }),
      },
    );
    if (skip > 0 && skip >= page.data.length)
      throw new BadRequestException(
        'Survey response cursor is no longer available',
      );
    if (page.next_cursor && (seen.has(page.next_cursor) || !page.data.length))
      throw new ServiceUnavailableException(
        'The survey response cursor did not advance',
      );
    for (let ix = skip; ix < page.data.length; ix++) {
      const row = publicResponse(page.data[ix], survey);
      if (row.status === 'unreadable') {
        if (unreadable.length < SURVEY_PAGE_SIZE) unreadable.push(row);
      } else if (
        (!filter.status || filter.status === row.status) &&
        (!filter.reason || filter.reason === row.reason)
      ) {
        data.push(row);
      }
      if (
        data.length === SURVEY_PAGE_SIZE ||
        unreadable.length === SURVEY_PAGE_SIZE
      ) {
        if (ix + 1 < page.data.length)
          return { data, unreadable, next_cursor: `${ix + 1}:${after ?? ''}` };
        return {
          data,
          unreadable,
          next_cursor: page.next_cursor ? `0:${page.next_cursor}` : null,
        };
      }
    }
    if (!page.next_cursor) return { data, unreadable, next_cursor: null };
    skip = 0;
    after = page.next_cursor;
    seen.add(after);
    next_cursor = `0:${after}`;
  }
  return { data, unreadable, next_cursor };
}
