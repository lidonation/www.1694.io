export const RATIONALE_CHARACTER_LIMIT = 10_000;

export type RationaleScope = {
  credential: string;
  actionRef: string;
  network: number;
};

export type RationaleDraft = {
  text: string;
  privateSource: boolean;
  publication: { url: string; hash: string } | null;
};
