import type {
  ConstitutionBlock,
  ConstitutionVersionWithText,
} from './constitution.types';

export interface ComparisonLocation {
  slug: string;
  heading: string | null;
  part: { slug: string; label: string; title: string | null };
}

export interface ComparisonRun {
  kind: 'equal' | 'added' | 'removed';
  text: string;
  /** One-based index shared by all runs of a single change. */
  changeNumber?: number;
}

export interface ComparisonBlock {
  before: ConstitutionBlock | null;
  after: ConstitutionBlock | null;
  runs: ComparisonRun[];
}

export interface ComparisonSection extends ComparisonLocation {
  id: string;
  kind: 'same' | 'changed' | 'added' | 'removed' | 'moved';
  moved: boolean;
  was: ComparisonLocation | null;
  wordingNowIn: ComparisonLocation | null;
  /** A whole-section addition or removal is one change, even with many blocks. */
  changeNumber?: number;
  blocks: ComparisonBlock[];
}

export interface ConstitutionComparison {
  /** Summary categories are disjoint: changed-and-moved counts under moved. */
  counts: Record<'changed' | 'added' | 'removed' | 'moved', number>;
  changeCount: number;
  sections: ComparisonSection[];
}

export interface ConstitutionComparisonResponse extends ConstitutionComparison {
  state: 'compared' | 'same_version' | 'no_differences' | 'unavailable';
  from: Omit<ConstitutionVersionWithText, 'text'>;
  to: Omit<ConstitutionVersionWithText, 'text'>;
  unavailable: ('from' | 'to')[];
}
