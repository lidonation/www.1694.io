import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/validation/zod-validation.pipe';
import archive from './data/pr-380.json';

const PAGE_SIZE = 20;

const pageQuery = z.object({
  page: z
    .string()
    .regex(/^[1-9]\d*$/)
    .default('1')
    .transform(Number)
    .refine(Number.isSafeInteger, 'Expected a safe positive page number'),
});

@Controller('cip1694/history')
export class HistoryController {
  @Get()
  getPage(
    @Query(new ZodValidationPipe(pageQuery)) query: z.output<typeof pageQuery>,
  ) {
    // slice() past the end yields an empty page for out-of-range requests.
    const start = (query.page - 1) * PAGE_SIZE;
    return {
      page: query.page,
      pageSize: PAGE_SIZE,
      total: archive.comments.length,
      comments: archive.comments.slice(start, start + PAGE_SIZE),
    };
  }
}
