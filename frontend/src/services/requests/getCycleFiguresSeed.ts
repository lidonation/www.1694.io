import { cache } from 'react';
import {
  cycleFiguresSchema,
  readCycleFigures,
} from '@/services/cycleFigures.schema';
import { summaryPath } from '@/services/cycleSummary.schema';
import { getPublicJson } from './getPublicJson';
export const getCycleFiguresSeed = cache(
  async (group: string, cycle: string) => {
    try {
      return await readCycleFigures(group, cycle, (scope, slug) =>
        getPublicJson(summaryPath(scope, slug), cycleFiguresSchema),
      );
    } catch {
      return undefined;
    }
  },
);
