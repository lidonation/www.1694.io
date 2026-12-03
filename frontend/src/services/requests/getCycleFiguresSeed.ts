import { cache } from 'react';
import {
  cycleFiguresSchema,
  readCycleFigures,
} from '@/services/cycleFigures.schema';
import { getPublicJson } from './getPublicJson';
export const getCycleFiguresSeed = cache(
  async (group: string, cycle: string) => {
    try {
      return await readCycleFigures(group, cycle, (path) =>
        getPublicJson(path, cycleFiguresSchema),
      );
    } catch {
      return undefined;
    }
  },
);
