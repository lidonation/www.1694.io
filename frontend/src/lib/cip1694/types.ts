export type CipHeading = {
  id: string;
  text: string;
  depth: number;
  lang?: string;
};
export type CipDocument = {
  markdown: string;
  title: string;
  status: string;
  created: string;
  commit: string;
  changedAt: string;
  fetchedAt: string;
};
export type CipReaderState =
  { kind: 'ready'; document: CipDocument; stale: boolean } | { kind: 'error' };
