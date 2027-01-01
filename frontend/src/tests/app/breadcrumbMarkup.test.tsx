// @vitest-environment node
import { PassThrough } from 'node:stream';
import type { ReactNode } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { bech32 } from 'bech32';
import { beforeEach, expect, test, vi } from 'vitest';
import { locales, type Locale } from '@/constants/locales';
import { getLocaleMessages } from '@/i18n/messages';
import { constitutionHistorySchema } from '@/lib/constitutionHistory';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { searchers } from '@/lib/globalSearch';
import type { PageGraph } from '@/lib/webpageStructuredData';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { mboDetailFixture } from '../../../scripts/mbo-detail-fixture.mjs';
import constitution from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import entity from '../../../cypress/fixtures/entity-profile.json';
import actions from '../../../cypress/fixtures/governance-action-list.json';
import action from '../../../cypress/fixtures/governance-action-route.json';
import mboGroups from '../../../cypress/fixtures/mbo-groups.json';
import proposalList from '../../../cypress/fixtures/cycle-proposal-list.json';
import proposal from '../../../cypress/fixtures/proposal-detail.json';
import publicSeo from '../../../cypress/fixtures/publicSeo.json';
import AboutDrepsPage from '@/app/[locale]/dreps/page';
import EarlyTreasuryRoute from '@/app/[locale]/analytics/treasury-before-governance/page';
import AgentsRoute from '@/app/[locale]/learn/ai-agents/page';
import ApiRoute from '@/app/[locale]/learn/api/page';
import ActionPage from '@/app/[locale]/cardano-governance-actions/[id]/detail';
import ActionVotesPage from '@/app/[locale]/cardano-governance-actions/[id]/votes/content';
import ActionListPage, {
  generateMetadata as actionListMetadata,
} from '@/app/[locale]/cardano-governance-actions/page';
import ActionTypesPage from '@/app/[locale]/learn/cardano-governance-action-types/page';
import ConstitutionPage from '@/app/[locale]/learn/cardano-governance-constitution/page';
import DirectoryLayout from '@/components/directory/DirectoryLayout';
import DRepListPage, {
  generateMetadata as drepListMetadata,
} from '@/app/[locale]/dreps/list/page';
import SitemapPage from '@/app/[locale]/sitemap/page';
import EntityListPage, {
  generateMetadata as entityListMetadata,
} from '@/app/[locale]/cardano-treasury-funded-entities/page';
import EntityPage from '@/app/[locale]/cardano-treasury-funded-entities/[slug]/page';
import EntityWalletsPage from '@/app/[locale]/cardano-treasury-funded-entities/[slug]/wallets/page';
import EntityRecordPage from '@/app/[locale]/cardano-treasury-funded-entities/[slug]/record/page';
import MboListPage, {
  generateMetadata as mboListMetadata,
} from '@/app/[locale]/cardano-mbos-groups/page';
import MboPage from '@/app/[locale]/cardano-mbos-groups/[slug]/page';
import NotePage, {
  generateMetadata as noteMetadata,
} from '@/app/[locale]/dreps/[drepid]/notes/[noteid]/page';
import NotesPage from '@/app/[locale]/dreps/notes/page';
import ProfileLayout from '@/app/[locale]/dreps/[drepid]/(profile)/layout';
import ProfilePage from '@/app/[locale]/dreps/[drepid]/(profile)/page';
import ProfileNotesPage from '@/app/[locale]/dreps/[drepid]/(profile)/notes/page';
import TimelineLayout from '@/app/[locale]/dreps/[drepid]/(profile)/timeline/layout';
import VotesPage from '@/app/[locale]/dreps/[drepid]/(profile)/votes/page';
import DelegatorsLayout from '@/app/[locale]/dreps/[drepid]/(profile)/delegators/layout';
import RoadmapRoute, {
  generateMetadata as roadmapMetadata,
} from '@/app/[locale]/roadmap/page';
import ProposalLayout from '@/app/[locale]/cardano-governance-proposals/[id]/layout';
import ProposalPage from '@/app/[locale]/cardano-governance-proposals/[id]/page';
import ProposalListPage, {
  generateMetadata as proposalListMetadata,
} from '@/app/[locale]/cardano-governance-proposals/page';
import SurveyListPage, {
  generateMetadata as surveyListMetadata,
} from '@/app/[locale]/cardano-governance-surveys/page';
import SurveyDetailPage from '@/app/[locale]/cardano-governance-surveys/[tx_hash]/[index]/page';

/*
 * Renders each public page on the server and compares its schema.org trail with
 * the breadcrumb in the same HTML, level by level. Also compares the editorial
 * pages' description with the visible lead.
 */
const read = vi.hoisted(() => ({
  action: vi.fn(),
  actionFrame: vi.fn(),
  actionList: vi.fn(),
  constitutionText: vi.fn(),
  directory: vi.fn(),
  drep: vi.fn(),
  entities: vi.fn(),
  entity: vi.fn(),
  mbo: vi.fn(),
  mbos: vi.fn(),
  note: vi.fn(),
  notes: vi.fn(),
  proposal: vi.fn(),
  proposals: vi.fn(),
  survey: vi.fn(),
  surveys: vi.fn(),
  votes: vi.fn(),
}));
vi.mock('next-intl/server', () => ({
  getMessages: ({ locale }: { locale: Locale }) => getLocaleMessages(locale),
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: Locale;
    namespace?: string;
  }) =>
    createTranslator({
      locale,
      messages: await getLocaleMessages(locale),
      namespace: namespace as never,
    }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  usePathname: () => '/en',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: false, requestSignIn: vi.fn() }),
}));
vi.mock('@/hooks/useConnectedDRep', () => ({
  useConnectedDRep: () => ({ connected: false, owner: false }),
}));
vi.mock('@/services/requests/governanceActions', async (original) => ({
  ...(await original<object>()),
  getGovernanceAction: read.actionFrame,
  getGovernanceActionDetail: read.action,
  getGovernanceActions: read.actionList,
  getGovernanceActionVotes: read.votes,
}));
vi.mock('@/services/requests/getConstitutionHistory', () => ({
  getConstitutionHistory: async () =>
    constitutionHistorySchema.parse(constitution),
}));
vi.mock('@/services/requests/getConstitutionComparison', () => ({
  getConstitutionComparison: async () => undefined,
}));
vi.mock('@/services/requests/getConstitutionText', () => ({
  getConstitutionText: read.constitutionText,
}));
vi.mock('@/services/requests/getDirectoryPage', () => ({
  getDirectoryPage: read.directory,
}));
vi.mock('@/services/requests/getPublicDRep', () => ({
  getPublicDRep: read.drep,
}));
vi.mock('@/services/requests/getEntitiesPage', () => ({
  getEntitiesPage: read.entities,
}));
vi.mock('@/services/requests/getEntityProfile', () => ({
  getEntityProfile: read.entity,
  loadEntityProfile: read.entity,
}));
vi.mock('@/lib/entityClaimFeature', () => ({
  entityClaimsEnabled: async () => false,
}));
vi.mock('@/services/requests/getMboGroups', () => ({
  getMboGroups: read.mbos,
}));
vi.mock('@/services/requests/getMboGroupDetail', () => ({
  loadMboGroupDetail: read.mbo,
}));
vi.mock('@/services/requests/getNoteDetail', async (original) => ({
  ...(await original<object>()),
  getNoteDetail: read.note,
}));
vi.mock('@/services/requests/loadGlobalNotes', () => ({
  loadGlobalNotes: read.notes,
}));
vi.mock('@/services/requests/getProposalDetail', () => ({
  getProposalDetail: read.proposal,
  loadProposalDetail: read.proposal,
}));
vi.mock('@/services/requests/getProposalFrame', () => ({
  getProposalFrame: read.proposals,
}));
vi.mock('@/services/requests/getCycleFiguresSeed', () => ({
  getCycleFiguresSeed: async () => undefined,
}));
vi.mock('@/services/requests/surveyDetail', async (original) => ({
  ...(await original<object>()),
  readSurvey: read.survey,
}));
vi.mock('@/services/requests/surveys', async (original) => ({
  ...(await original<object>()),
  getSurveys: read.surveys,
}));
// The parts below the breadcrumb have their own tests.
vi.mock('@/components/molecules/DRepsTable', () => ({ default: () => null }));
vi.mock('@/components/molecules/DirectoryToolbar', () => ({
  default: () => null,
}));
vi.mock('@/components/directory/DirectoryFigures', () => ({
  DirectoryFigures: () => null,
}));
vi.mock('@/components/proposals/ProposalDecision', () => ({
  ProposalDecision: () => null,
}));
vi.mock('@/components/proposals/ProposalResponse', () => ({
  ProposalResponse: () => null,
}));
vi.mock('@/components/proposals/ProposalComments', () => ({
  default: () => null,
}));
vi.mock('@/components/surveys/SurveyList', () => ({ SurveyList: () => null }));
vi.mock('@/components/profiles/ProfilePageClient', () => ({
  ProfilePageClient: () => null,
}));
vi.mock('@/components/votes/VotesTab', () => ({ VotesTab: () => null }));
vi.mock('@/components/dreps/notes/ProfileNotesTab', () => ({
  ProfileNotesTab: () => null,
}));
vi.mock('@/components/dreps/notes/NotesOwnershipBand', () => ({
  NotesOwnershipBand: () => null,
}));
vi.mock('@/components/dreps/notes/NoteReading', () => ({
  NoteReading: () => null,
  NoteAuthorRow: () => null,
}));
vi.mock('@/components/dreps/notes/NotePublishBanner', () => ({
  NotePublishBanner: () => null,
}));

const actionList = {
  ...actions,
  totalItems: actions.data.length,
  totalPages: 1,
  currentPage: 1,
  itemsPerPage: 10,
};
const site = 'https://www.1694.io';
const actionId = action.record.id;
const drep = publicSeo.profile;
const drepId = drep.view;
const surveyTx = 'ab'.repeat(32);
const note = {
  id: 7,
  author: { drepId: 7, voterId: null },
  title: 'Why I voted yes',
  content: 'Text',
  visibility: 'everyone',
  createdAt: '2026-10-03T00:00:00.000Z',
  editedAt: null,
  language: 'sw',
  tag: [],
  links: [],
  uploads: [],
};
const survey = {
  tx_hash: surveyTx,
  survey_index: 3,
  spec_version: 5,
  valid: true,
  title: 'Where should the next budget go?',
  eligible_roles: null,
  end_epoch: null,
  closes_at: null,
  submission_mode: null,
  linked_actions: [],
  content_anchor: null,
  cancellation: null,
  questions: [],
};
const proposalValue = detailFromEnvelope(proposal)!;
// Lists link to the CIP-129 form of an ID; profiles declare the CIP-105 form.
const listedId = bech32.encode(
  'drep',
  bech32.toWords(bech32.fromWords(bech32.decode(drepId, 200).words).slice(-28)),
  200,
);
const otherDrep = (byte: number) =>
  bech32.encode('drep', bech32.toWords(new Array(28).fill(byte)), 200);
const listedDreps = [
  { view: drepId, given_name: ' Ada ', metadataStatus: 'loaded' },
  { view: otherDrep(1), given_name: null, metadataStatus: 'none' },
  { view: otherDrep(2), given_name: 'Unproven', metadataStatus: 'unverified' },
  { view: 'drep_always_abstain', given_name: null, metadataStatus: 'none' },
];
const listedNote = {
  ...note,
  author: { drepId: 7, voterId: drepId, displayName: 'Ada', imageUrl: null },
  publishedAt: note.createdAt,
  updatedAt: note.createdAt,
  tags: [],
  excerpt: 'Text',
  fileCount: 0,
  linkCount: 0,
  reactions: { like: 0, thumbsup: 0, thumbsdown: 0, rocket: 0 },
  responseCount: 0,
  viewerReactions: [],
};
const listedSurveys = [survey, { ...survey, survey_index: 4, title: null }];
const entityRow = {
  slug: 'kijani-labs',
  name: 'Kijani Labs',
  kind: 'company',
  status: 'unclaimed',
  logo: null,
  logoAllowed: false,
  awarded: { kind: 'not published' },
  governanceActionsCount: 0,
  offChainProposalsCount: 0,
  catalystGroup: null,
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 })),
  );
  read.action.mockResolvedValue({
    kind: 'ok',
    data: governanceActionDetailRecord.parse(action.record),
  });
  read.actionFrame.mockResolvedValue({ kind: 'ok', data: action.record });
  read.actionList.mockResolvedValue({ kind: 'ok', data: actionList });
  read.votes.mockResolvedValue({
    kind: 'ok',
    data: {
      items: [],
      counts: {},
      meta: { totalPages: 1, totalItems: 0, currentPage: 1, itemsPerPage: 50 },
    },
  });
  read.constitutionText.mockResolvedValue({
    textCheck: 'match',
    textSource: null,
    text: { title: null, parts: [] },
  });
  read.directory.mockResolvedValue({ data: listedDreps });
  read.drep.mockResolvedValue({
    status: 'found',
    drep,
  });
  read.entities.mockResolvedValue({
    data: [entityRow],
    totalEntities: 1,
    totalItems: 1,
    currentPage: 1,
    itemsPerPage: 24,
    totalPages: 0,
    readAt: '2026-12-02T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
    epoch: null,
    chainEpoch: 500,
    stale: false,
  });
  read.entity.mockResolvedValue({ status: 'found', value: entity });
  read.mbos.mockResolvedValue(mboGroups);
  read.mbo.mockImplementation(async (slug: string) => {
    const detail = mboDetailFixture(slug);
    return detail ? { status: 'ok', detail } : { status: 'not-found' };
  });
  read.note.mockResolvedValue({ status: 'readable', note });
  read.notes.mockResolvedValue({
    notes: [listedNote],
    total: 1,
    nextCursor: null,
    loadedPages: 1,
  });
  read.proposal.mockResolvedValue({ status: 'found', value: proposalValue });
  read.proposals.mockResolvedValue({ query: '', result: proposalList });
  read.survey.mockResolvedValue({
    kind: 'ok',
    survey,
    epoch: 600,
    presentation: { status: 'unavailable' },
  });
  read.surveys.mockResolvedValue({ kind: 'ok', data: { data: listedSurveys } });
});

async function html(element: ReactNode, locale: Locale) {
  const messages = await getLocaleMessages(locale);
  return new Promise<string>((resolve, reject) => {
    const output = new PassThrough();
    let body = '';
    output.on('data', (chunk) => (body += String(chunk)));
    output.on('end', () => resolve(body));
    const { pipe } = renderToPipeableStream(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider
          locale={locale}
          timeZone="UTC"
          messages={messages}
        >
          {element}
        </NextIntlClientProvider>
      </QueryClientProvider>,
      { onAllReady: () => pipe(output), onError: reject },
    );
  });
}

async function markup(element: ReactNode, locale: Locale) {
  const { document } = new JSDOM(await html(element, locale)).window;
  const scripts = [
    ...document.querySelectorAll('script[type="application/ld+json"]'),
  ];
  return {
    document,
    graphs: scripts.map(
      (script) => JSON.parse(script.textContent ?? '') as PageGraph,
    ),
  };
}

/** The visible levels that have an address; the last one is the page itself. */
function visibleTrail(document: Document, canonical: string) {
  const current = document.querySelector('nav ol [aria-current="page"]');
  const levels = [...(current?.closest('ol')?.querySelectorAll('li') ?? [])]
    .map((level) => {
      for (const hidden of level.querySelectorAll('[aria-hidden="true"]'))
        hidden.remove();
      const href = level.querySelector('a')?.getAttribute('href');
      return {
        name: level.textContent?.trim(),
        item: level.contains(current)
          ? canonical
          : href && new URL(href, site).href,
      };
    })
    .filter(({ item }) => item);
  return levels.map((level, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    ...level,
  }));
}

const search = (query: Record<string, string> = {}) => Promise.resolve(query);
const at = <Rest extends object>(locale: Locale, rest?: Rest) =>
  Promise.resolve({ locale, ...rest } as { locale: Locale } & Rest);

const drepAt = (locale: Locale) => at(locale, { drepid: drepId });
const profile = (tab: Promise<ReactNode> | ReactNode) =>
  Promise.resolve(tab).then((children) =>
    ProfileLayout({ children, params: drepAt('de') }),
  );

const pages: Record<
  string,
  {
    locale: Locale;
    /** The canonical address below the locale. */
    path: string;
    /** Every visible level, linked or not. */
    depth: number;
    /** The page type; WebPage unless stated. */
    type?: string;
    page: () => ReactNode | Promise<ReactNode>;
  }
> = {
  'About DReps': {
    locale: 'de',
    path: '/dreps',
    depth: 3,
    page: () => AboutDrepsPage({ params: at('de') }),
  },
  'treasury payments before governance': {
    locale: 'en',
    path: '/analytics/treasury-before-governance',
    depth: 3,
    page: () => EarlyTreasuryRoute({ params: at('en') }),
  },
  'AI agents': {
    locale: 'en',
    path: '/learn/ai-agents',
    depth: 3,
    page: () => AgentsRoute({ params: at('en') }),
  },
  API: {
    locale: 'en',
    path: '/learn/api',
    depth: 3,
    page: () => ApiRoute({ params: at('en') }),
  },
  Constitution: {
    locale: 'de',
    path: '/learn/cardano-governance-constitution',
    depth: 3,
    page: () => ConstitutionPage({ params: at('de'), searchParams: search() }),
  },
  // English, the only language of this page that publishes markup.
  'Governance action types': {
    locale: 'en',
    path: '/learn/cardano-governance-action-types',
    depth: 3,
    page: () => ActionTypesPage({ params: at('en') }),
  },
  'DRep directory, page 2': {
    locale: 'de',
    path: '/dreps/list?page=2',
    depth: 2,
    type: 'CollectionPage',
    page: async () => (
      <DirectoryLayout>
        {await DRepListPage({
          params: at('de'),
          searchParams: search({ page: '2' }),
        })}
      </DirectoryLayout>
    ),
  },
  'Public notes': {
    locale: 'de',
    path: '/dreps/notes',
    depth: 2,
    type: 'CollectionPage',
    page: () => NotesPage({ params: at('de'), searchParams: search() }),
  },
  Note: {
    locale: 'de',
    path: `/dreps/${drepId}/notes/7`,
    depth: 5,
    page: () =>
      NotePage({
        params: at('de', { drepid: drepId, noteid: '7' }),
        searchParams: search(),
      }),
  },
  'DRep profile': {
    locale: 'de',
    path: `/dreps/${drepId}`,
    depth: 3,
    type: 'ProfilePage',
    page: () => profile(ProfilePage({ params: drepAt('de') })),
  },
  'DRep timeline': {
    locale: 'de',
    path: `/dreps/${drepId}/timeline`,
    depth: 3,
    page: () =>
      profile(TimelineLayout({ children: null, params: drepAt('de') })),
  },
  'DRep votes': {
    locale: 'de',
    path: `/dreps/${drepId}/votes`,
    depth: 3,
    // Its votes cannot be read here, so it describes only itself.
    page: async () =>
      profile(
        await VotesPage({ params: drepAt('de'), searchParams: search() }),
      ),
  },
  'DRep delegators': {
    locale: 'de',
    path: `/dreps/${drepId}/delegators`,
    depth: 3,
    page: () =>
      profile(DelegatorsLayout({ children: null, params: drepAt('de') })),
  },
  'DRep notes': {
    locale: 'de',
    path: `/dreps/${drepId}/notes`,
    depth: 3,
    page: () => profile(ProfileNotesPage({ params: drepAt('de') })),
  },
  'Governance actions': {
    locale: 'en',
    path: '/cardano-governance-actions',
    depth: 3,
    type: 'CollectionPage',
    page: () => ActionListPage({ params: at('en'), searchParams: search() }),
  },
  'Governance action': {
    locale: 'en',
    path: `/cardano-governance-actions/${actionId}`,
    depth: 4,
    page: () => ActionPage({ params: at('en', { id: actionId }) }),
  },
  'Budget proposals': {
    locale: 'de',
    path: `/cardano-governance-proposals?group=${proposalList.group}&cycle=${proposalList.cycle}`,
    depth: 3,
    type: 'CollectionPage',
    page: () => ProposalListPage({ params: at('de'), searchParams: search() }),
  },
  'Budget proposal': {
    locale: 'de',
    path: '/cardano-governance-proposals/20',
    depth: 5,
    page: async () =>
      ProposalLayout({
        params: at('de', { id: '20' }),
        children: await ProposalPage({ params: at('de', { id: '20' }) }),
      }),
  },
  Surveys: {
    locale: 'en',
    path: '/cardano-governance-surveys',
    depth: 2,
    type: 'CollectionPage',
    page: () => SurveyListPage({ params: at('en'), searchParams: search() }),
  },
  Survey: {
    locale: 'de',
    path: `/cardano-governance-surveys/${surveyTx}/3`,
    depth: 2,
    page: () =>
      SurveyDetailPage({ params: at('de', { tx_hash: surveyTx, index: '3' }) }),
  },
  Entities: {
    locale: 'en',
    path: '/cardano-treasury-funded-entities',
    depth: 2,
    type: 'CollectionPage',
    page: () => EntityListPage({ params: at('en'), searchParams: search() }),
  },
  Entity: {
    locale: 'de',
    path: '/cardano-treasury-funded-entities/kijani-labs',
    depth: 3,
    page: () => EntityPage({ params: at('de', { slug: 'kijani-labs' }) }),
  },
  'Entity record': {
    locale: 'de',
    path: '/cardano-treasury-funded-entities/kijani-labs/record',
    depth: 3,
    page: () => EntityRecordPage({ params: at('de', { slug: 'kijani-labs' }) }),
  },
  Groups: {
    locale: 'en',
    path: '/cardano-mbos-groups',
    depth: 2,
    type: 'CollectionPage',
    page: () => MboListPage({ params: at('en'), searchParams: search() }),
  },
  Group: {
    locale: 'en',
    path: '/cardano-mbos-groups/pragma',
    depth: 3,
    page: () => MboPage({ params: at('en', { slug: 'pragma' }) }),
  },
};

test.each(Object.entries(pages))(
  '%s publishes the breadcrumb it shows',
  async (_, { locale, path, depth, page, type = 'WebPage' }) => {
    const { document, graphs } = await markup(await page(), locale);
    const canonical = `${site}/${locale}${path}`;
    const current = document.querySelector('nav ol [aria-current="page"]');
    expect(
      current?.closest('ol')?.querySelectorAll('li:not([aria-hidden])'),
    ).toHaveLength(depth);
    expect(graphs).toHaveLength(1);
    const [webpage, ...nodes] = graphs[0]['@graph'];
    expect(webpage).toMatchObject({
      '@type': type,
      '@id': canonical,
      url: canonical,
      breadcrumb: { '@id': `${canonical}#breadcrumbs` },
    });
    const heading = document.querySelector('h1') ?? current;
    expect(heading?.textContent).toContain(webpage.name);
    expect(nodes.filter((node) => node['@type'] === 'BreadcrumbList')).toEqual([
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonical}#breadcrumbs`,
        itemListElement: visibleTrail(document, canonical),
      },
    ]);
  },
);

test.each(locales.variants)(
  'About DReps in %s is described and defined by its visible lead',
  async (locale) => {
    const { document, graphs } = await markup(
      await AboutDrepsPage({ params: at(locale) }),
      locale,
    );
    const lead = document.querySelector('h1')?.nextElementSibling?.textContent;
    expect(lead).toBeTruthy();
    expect(graphs).toHaveLength(1);
    const [webpage, ...nodes] = graphs[0]['@graph'];
    expect(webpage).toMatchObject({
      '@type': 'WebPage',
      description: lead,
      inLanguage: locale,
      mainEntity: { '@id': `${site}/dreps#drep` },
    });
    expect(nodes.find((node) => node['@type'] === 'DefinedTerm')).toEqual({
      '@type': 'DefinedTerm',
      '@id': `${site}/dreps#drep`,
      name: 'DRep',
      description: lead,
    });
  },
);

test('the English roadmap is described by its visible title and lead only', async () => {
  const { document, graphs } = await markup(
    await RoadmapRoute({ params: at('en') }),
    'en',
  );
  const heading = document.querySelector('h1');
  expect(graphs).toHaveLength(1);
  const [webpage, ...nodes] = graphs[0]['@graph'];
  expect(webpage).toEqual({
    '@type': 'AboutPage',
    '@id': `${site}/en/roadmap`,
    url: `${site}/en/roadmap`,
    name: heading?.textContent,
    description: heading?.nextElementSibling?.textContent,
    inLanguage: 'en',
    publisher: { '@id': 'https://www.lidonation.com/#organization' },
  });
  expect(nodes.map((node) => node['@type'])).toEqual(['Organization']);
});

test.each(locales.variants.filter((locale) => locale !== 'en'))(
  'the unindexed %s AI agents page publishes nothing',
  async (locale) => {
    const { document, graphs } = await markup(
      await AgentsRoute({ params: at(locale) }),
      locale,
    );
    expect(document.querySelector('h1')?.textContent).toBeTruthy();
    expect(graphs).toEqual([]);
  },
);

test.each(locales.variants.filter((locale) => locale !== 'en'))(
  'the unindexed %s roadmap publishes nothing',
  async (locale) => {
    const params = at(locale);
    expect((await roadmapMetadata({ params })).robots).toMatchObject({
      index: false,
    });
    const { document, graphs } = await markup(
      await RoadmapRoute({ params }),
      locale,
    );
    expect(document.querySelector('h1')?.textContent).toBeTruthy();
    expect(graphs).toEqual([]);
  },
);

test('the grants of an operating group are listed like any other proposals', async () => {
  read.proposals.mockResolvedValue({
    query: '',
    result: {
      ...proposalList,
      cardContext: {
        groupName: 'AlphaGrowth',
        cycleLabel: null,
        cycleState: null,
        mechanism: 'operating-group',
        hasAwardReports: false,
        programmeRecord: null,
      },
    },
  });
  const { graphs } = await markup(await pages['Budget proposals'].page(), 'de');
  const list = graphs[0]['@graph'].find((node) => node['@type'] === 'ItemList');
  expect(list?.itemListElement).toHaveLength(proposalList.data.length);
});

const { page: actionPage } = pages['Governance action'];
test.each<[string, () => unknown, () => ReactNode | Promise<ReactNode>]>([
  [
    'a failed action read',
    () => read.action.mockResolvedValue({ kind: 'unavailable' }),
    actionPage,
  ],
  [
    'an action in a language that is not indexed',
    () => undefined,
    () => ActionPage({ params: at('de', { id: actionId }) }),
  ],
  [
    // The proxy sends a noindex header for this page.
    'the votes on an action',
    () => undefined,
    () =>
      ActionVotesPage({
        params: at('en', { id: actionId }),
        searchParams: search(),
      }),
  ],
  [
    'an empty action list',
    () =>
      read.actionList.mockResolvedValue({
        kind: 'ok',
        data: { ...actionList, data: [] },
      }),
    pages['Governance actions'].page,
  ],
  [
    'an empty DRep directory',
    () => read.directory.mockResolvedValue({ data: [] }),
    pages['DRep directory, page 2'].page,
  ],
  [
    'public notes without a note',
    () => read.notes.mockResolvedValue({ notes: [], loadedPages: 1 }),
    pages['Public notes'].page,
  ],
  [
    'an empty proposal list',
    () =>
      read.proposals.mockResolvedValue({
        query: '',
        result: { ...proposalList, data: [], total: 0 },
      }),
    pages['Budget proposals'].page,
  ],
  [
    'an empty survey list',
    () => read.surveys.mockResolvedValue({ kind: 'ok', data: { data: [] } }),
    pages.Surveys.page,
  ],
  [
    'an empty entity directory',
    async () =>
      read.entities.mockResolvedValue({
        ...(await read.entities()),
        data: [],
        totalItems: 0,
      }),
    pages.Entities.page,
  ],
  [
    'an empty group directory',
    () => read.mbos.mockResolvedValue([]),
    pages.Groups.page,
  ],
  [
    'an unread group directory',
    () => read.mbos.mockResolvedValue(undefined),
    pages.Groups.page,
  ],
  [
    'an unread action list',
    () => read.actionList.mockResolvedValue({ kind: 'unavailable' }),
    pages['Governance actions'].page,
  ],
  [
    'the sitemap in a language that is not indexed',
    () => undefined,
    () => SitemapPage({ params: at('de') }),
  ],
  [
    'a searched proposal list',
    () => undefined,
    () =>
      ProposalListPage({
        params: at('en'),
        searchParams: search({ search: 'ada' }),
      }),
  ],
  [
    'a failed proposal list',
    () => read.proposals.mockResolvedValue({ query: '' }),
    pages['Budget proposals'].page,
  ],
  [
    'a proposal whose source failed',
    () =>
      read.proposal.mockResolvedValue({
        status: 'found',
        value: { ...proposalValue, sourceFailed: true },
      }),
    pages['Budget proposal'].page,
  ],
  [
    'a failed survey',
    () => read.survey.mockResolvedValue({ kind: 'unavailable' }),
    pages.Survey.page,
  ],
  [
    'a survey we cannot interpret',
    () =>
      read.survey.mockResolvedValue({
        kind: 'ok',
        survey: { ...survey, spec_version: 6 },
        epoch: 600,
        presentation: { status: 'unavailable' },
      }),
    pages.Survey.page,
  ],
  [
    'a survey list in a language that is not indexed',
    () => undefined,
    () => SurveyListPage({ params: at('de'), searchParams: search() }),
  ],
  [
    'an unread survey list',
    () => read.surveys.mockResolvedValue({ kind: 'unavailable' }),
    pages.Surveys.page,
  ],
  [
    'an unread DRep directory',
    () => read.directory.mockResolvedValue(null),
    pages['DRep directory, page 2'].page,
  ],
  [
    'a filtered DRep directory',
    () => undefined,
    () =>
      DRepListPage({
        params: at('en'),
        searchParams: search({ s: 'ada' }),
      }),
  ],
  [
    'unread public notes',
    () => read.notes.mockRejectedValue(new Error('unavailable')),
    pages['Public notes'].page,
  ],
  [
    'a note for delegators only',
    () =>
      read.note.mockResolvedValue({
        status: 'readable',
        note: { ...note, visibility: 'delegators' },
      }),
    pages.Note.page,
  ],
  [
    'a note only its author may read',
    () =>
      read.note.mockResolvedValue({
        status: 'readable',
        note: { ...note, visibility: 'myself' },
      }),
    pages.Note.page,
  ],
  [
    'an unread DRep',
    () => read.drep.mockResolvedValue({ status: 'failed' }),
    pages['DRep timeline'].page,
  ],
  [
    'a DRep whose name is not verified',
    () =>
      read.drep.mockResolvedValue({
        status: 'found',
        drep: { ...drep, metadata: null, unverified_name: 'Impostor' },
      }),
    pages['DRep profile'].page,
  ],
  [
    'a tab of a DRep whose metadata could not be read',
    () =>
      read.drep.mockResolvedValue({
        status: 'found',
        drep: { ...drep, metadata: null, metadata_status: 'unavailable' },
      }),
    pages['DRep votes'].page,
  ],
  [
    'an automatic voting option',
    () =>
      read.drep.mockResolvedValue({
        status: 'found',
        drep: { ...drep, view: 'drep_always_abstain', type: 'voting_option' },
      }),
    pages['DRep timeline'].page,
  ],
  [
    'an unread entity',
    () => read.entity.mockResolvedValue({ status: 'failed' }),
    pages.Entity.page,
  ],
  [
    'the owner tab of an entity',
    () => undefined,
    () => EntityWalletsPage({ params: at('en', { slug: 'kijani-labs' }) }),
  ],
  [
    'page 2 of the entity directory',
    () => undefined,
    () =>
      EntityListPage({
        params: at('en'),
        searchParams: search({ page: '2' }),
      }),
  ],
  [
    'a filtered group directory',
    () => undefined,
    () =>
      MboListPage({
        params: at('en'),
        searchParams: search({ kind: 'dao' }),
      }),
  ],
  [
    'an unread entity directory',
    () => read.entities.mockRejectedValue(new Error('unavailable')),
    pages.Entities.page,
  ],
  [
    'a group missing from the directory read',
    () => read.mbos.mockResolvedValue(undefined),
    pages.Group.page,
  ],
  [
    'an unread constitution text',
    () => read.constitutionText.mockResolvedValue(undefined),
    pages.Constitution.page,
  ],
  [
    'a constitution text that does not match its hash',
    () =>
      read.constitutionText.mockResolvedValue({
        textCheck: 'mismatch',
        textSource: null,
        text: { title: null, parts: [] },
      }),
    pages.Constitution.page,
  ],
  [
    'the constitution comparison',
    () => undefined,
    () =>
      ConstitutionPage({
        params: at('en'),
        searchParams: search({ from: '1.0', to: '2.4' }),
      }),
  ],
])('%s publishes nothing', async (_, arrange, page) => {
  await arrange();
  expect((await markup(await page(), 'en')).graphs).toEqual([]);
});

/** The list a page publishes, as the address below the site and the name of each row. */
function listed([graph]: PageGraph[], canonical: string) {
  const [webpage, ...nodes] = graph['@graph'];
  expect(webpage).toMatchObject({
    '@type': 'CollectionPage',
    mainEntity: { '@id': `${canonical}#list` },
  });
  const list = nodes.find((node) => node['@id'] === `${canonical}#list`);
  expect(list?.['@type']).toBe('ItemList');
  const items = list?.itemListElement as {
    '@type': string;
    position: number;
    name?: string;
    url: string;
  }[];
  expect(items.map((item) => [item['@type'], item.position])).toEqual(
    items.map((_, index) => ['ListItem', index + 1]),
  );
  return items.map(({ name, url }) => [url.replace(site, ''), name]);
}

test.each<[keyof typeof pages, (string | undefined)[][]]>([
  [
    'DRep directory, page 2',
    [
      [`/de/dreps/${listedId}`, 'Ada'],
      // Neither a missing nor an unproven name is published.
      [`/de/dreps/${otherDrep(1)}`, undefined],
      [`/de/dreps/${otherDrep(2)}`, undefined],
      ['/de/dreps/drep_always_abstain', 'Immer enthalten'],
    ],
  ],
  ['Public notes', [[`/de/dreps/${listedId}/notes/7`, 'Why I voted yes']]],
  [
    'Governance actions',
    actions.data.map(({ id, title }) => [
      `/en/cardano-governance-actions/${id}`,
      title,
    ]),
  ],
  [
    'Budget proposals',
    proposalList.data.map(({ id, title }) => [
      `/de/cardano-governance-proposals/${encodeURIComponent(id)}`,
      title,
    ]),
  ],
  [
    'Surveys',
    [
      [`/en/cardano-governance-surveys/${surveyTx}/3`, survey.title],
      // "Untitled survey" is not a name.
      [`/en/cardano-governance-surveys/${surveyTx}/4`, undefined],
    ],
  ],
  [
    'Entities',
    [['/en/cardano-treasury-funded-entities/kijani-labs', 'Kijani Labs']],
  ],
  [
    // By name, as the directory shows them, not as they were read.
    'Groups',
    [
      ['alphagrowth', 'AlphaGrowth'],
      ['amaru', 'Amaru'],
      ['cardano-builder-dao', 'Cardano Builder DAO'],
      ['intersect', 'Intersect'],
      ['pragma', 'PRAGMA'],
    ].map(([slug, name]) => [`/en/cardano-mbos-groups/${slug}`, name]),
  ],
])('%s lists its rows in the order shown', async (kind, rows) => {
  const { locale, path, page } = pages[kind];
  const { graphs } = await markup(await page(), locale);
  expect(listed(graphs, `${site}/${locale}${path}`)).toEqual(rows);
});

test('the sitemap lists each page of this site once, in the order shown', async () => {
  const { document, graphs } = await markup(
    await SitemapPage({ params: at('en') }),
    'en',
  );
  const links = [...document.querySelectorAll('section li a')]
    .map((link) => [link.getAttribute('href'), link.textContent])
    .filter(([href]) => href?.startsWith('/'));
  expect(links.length).toBeGreaterThan(20);
  // "Claim your profile" also opens the DRep directory, which has its own name.
  const pages = links.filter(([, name]) => name !== 'Claim your profile');
  expect(pages).toHaveLength(links.length - 1);
  expect(listed(graphs, `${site}/en/sitemap`)).toEqual(pages);
});

test('a DRep without a name shows the placeholder in the trail but gives no page name', async () => {
  read.drep.mockResolvedValue({
    status: 'found',
    drep: { ...drep, metadata: null },
  });
  const { document, graphs } = await markup(
    await pages['DRep profile'].page(),
    'de',
  );
  const [webpage, trail] = graphs[0]['@graph'];
  expect(webpage).not.toHaveProperty('name');
  expect(trail.itemListElement).toEqual(
    visibleTrail(document, `${site}/de/dreps/${drepId}`),
  );
});

test('a note has one address, whichever form of the DRep ID was asked for', async () => {
  const hex = Buffer.from(
    bech32.fromWords(bech32.decode(drepId, 200).words).slice(-28),
  ).toString('hex');
  const params = at('de', { drepid: hex, noteid: '7' });
  const canonical = `${site}/de/dreps/${drepId}/notes/7`;
  expect(
    (await noteMetadata({ params, searchParams: search() })).alternates,
  ).toEqual({ canonical });
  const { document, graphs } = await markup(
    await NotePage({ params, searchParams: search() }),
    'de',
  );
  const [webpage, trail] = graphs[0]['@graph'];
  expect(webpage['@id']).toBe(canonical);
  expect(trail.itemListElement).toEqual(visibleTrail(document, canonical));
});

type ListRoute = (props: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string>>;
}) => ReactNode | Promise<ReactNode>;
type ListMetadata = (
  props: Parameters<ListRoute>[0],
) => Promise<{ robots?: unknown; alternates?: { canonical?: unknown } }>;
const lists: Record<
  (typeof searchers)[number]['kind'],
  [ListRoute, ListMetadata]
> = {
  drep: [DRepListPage, drepListMetadata],
  action: [ActionListPage, actionListMetadata],
  proposal: [ProposalListPage, proposalListMetadata],
  survey: [SurveyListPage, surveyListMetadata],
  entity: [EntityListPage, entityListMetadata],
  mbo: [MboListPage, mboListMetadata],
};

test.each(searchers)(
  'the $kind list publishes the search the header uses, and its results stay noindex',
  async ({ kind, moreHref }) => {
    const [page, metadata] = lists[kind];
    const visit = (query: Record<string, string> = {}) => ({
      params: at('en'),
      searchParams: search(query),
    });
    const { graphs } = await markup(await page(visit()), 'en');
    const { target } = graphs[0]['@graph'][0].potentialAction as {
      target: { urlTemplate: string };
    };
    const term = 'Ada & Söhne +1';
    const found = new URL(
      target.urlTemplate.replace(
        '{search_term_string}',
        encodeURIComponent(term),
      ),
    );
    const header = new URL(`/en${moreHref(term)}`, site);
    expect(found.origin + found.pathname).toBe(header.origin + header.pathname);
    expect([...found.searchParams]).toEqual([...header.searchParams]);

    expect((await metadata(visit())).robots).toMatchObject({ index: true });
    const results = visit(Object.fromEntries(found.searchParams));
    const { robots, alternates } = await metadata(results);
    expect(robots).toEqual({ index: false, follow: true });
    // Some lists are unindexed for any unknown parameter, so noindex alone does
    // not show that the term was read. Their canonical keeps only what they read.
    // The groups canonical has no query, but only a known filter unindexes it.
    const canonical = new URL(String(alternates?.canonical)).searchParams;
    expect(Object.fromEntries(canonical)).toMatchObject(
      kind === 'mbo' ? {} : Object.fromEntries(found.searchParams),
    );
    expect((await markup(await page(results), 'en')).graphs).toEqual([]);
  },
);
