export type DirectoryMetadataStatus =
  'loaded' | 'unavailable' | 'none' | 'unverified';

// One or two DReps with a broken link are not a loading failure of the page.
const minUnavailableNames = 3;

export function hasUnavailableNames(
  rows: readonly { metadataStatus?: DirectoryMetadataStatus }[],
) {
  const unavailable = rows.filter(
    (row) => row.metadataStatus === 'unavailable',
  ).length;
  return unavailable >= minUnavailableNames && unavailable * 2 >= rows.length;
}
