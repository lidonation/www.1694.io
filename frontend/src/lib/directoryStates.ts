export type DirectoryMetadataStatus =
  'loaded' | 'unavailable' | 'none' | 'unverified';

export function hasUnavailableNames(
  rows: readonly { metadataStatus?: DirectoryMetadataStatus }[],
) {
  return (
    rows.length > 0 &&
    rows.filter((row) => row.metadataStatus === 'unavailable').length * 2 >=
      rows.length
  );
}
