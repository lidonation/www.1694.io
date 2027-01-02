import type { KindSummary } from '@/services/requests/kindsOfWork';
import { kindOfWorkSchema, type KindOfWork } from './kindsOfWork';
import { shortDate, type Writes } from './reviewCopy';

const kinds: Record<KindOfWork, { label: string; description: string }> = {
  'core-protocol': {
    label: 'Core protocol',
    description:
      'The node, consensus, scaling and other parts that the network runs on.',
  },
  'developer-tools': {
    label: 'Developer tools',
    description:
      'Languages, libraries, data services and explorers that builders use.',
  },
  'wallets-apps': {
    label: 'Wallets and apps',
    description: 'Software for people who hold or use ada.',
  },
  research: {
    label: 'Research',
    description: 'Studies and specifications whose result is knowledge.',
  },
  governance: {
    label: 'Governance and administration',
    description: 'Running governance, committees and budgets.',
  },
  'community-events': {
    label: 'Community and events',
    description: 'Events, education, marketing and sponsorship.',
  },
  markets: {
    label: 'Markets and liquidity',
    description: 'Exchange listings, market making, stablecoins and loans.',
  },
  'grant-programmes': {
    label: 'Grant programmes',
    description: 'Money that is handed on to other teams.',
  },
  other: { label: 'Other', description: 'Anything that does not fit.' },
};
export const kindName = (kind: KindOfWork) => kinds[kind].label;
export const kindOptions = kindOfWorkSchema.options.map((value) => ({
  value,
  ...kinds[value],
}));

export const subjectNames: Record<KindSummary['subject'], string> = {
  project: 'Funded project',
  action: 'Open request',
  proposal: 'Budget proposal',
};
export const workTitle = (item: Pick<KindSummary, 'title' | 'ref'>) =>
  item.title?.trim() || item.ref;
export const appearedOn = (item: Pick<KindSummary, 'appearedAt'>) =>
  item.appearedAt ? shortDate(item.appearedAt) : 'No date';

export const kindWrites = (kind: KindOfWork): Writes => ({
  record: [],
  recordNote: `Nothing. Its public kind of work is then “${kindName(kind)}”. Your reason and your address stay private.`,
  told: [],
});
