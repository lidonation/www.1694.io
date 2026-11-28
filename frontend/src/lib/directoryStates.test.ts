import { expect, test } from 'vitest';
import {
  hasUnavailableNames,
  type DirectoryMetadataStatus,
} from './directoryStates';

test.each([
  [10, 5, true],
  [10, 4, false],
  [7, 4, true],
  [7, 3, false],
  [0, 0, false],
])(
  'names warning at %s rows with %s unavailable',
  (count, missing, expected) => {
    const rows = Array.from({ length: Number(count) }, (_, i) => ({
      metadataStatus: (i < Number(missing)
        ? 'unavailable'
        : 'none') as DirectoryMetadataStatus,
    }));
    expect(hasUnavailableNames(rows)).toBe(expected);
  },
);
