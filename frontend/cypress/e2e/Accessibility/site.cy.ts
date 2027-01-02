import 'cypress-axe';
import { canonicalGovernanceActionId } from '../../../src/lib/governanceActionId';
import { failWithViolations, motionSettled } from '../../support/axe';
import {
  scan,
  stubVotingCenter,
  visitInTheme,
} from '../../support/votingCenter';
import work from '../../fixtures/entity-body-of-work.json';
import profile from '../../fixtures/entity-profile.json';
import governanceAction from '../../fixtures/governance-action-route.json';

const timelineId = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const id = 'drep1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqua9udh';
const cases = [
  { name: 'home', path: '/en', ready: '[data-home-learn]' },
  { name: 'About DReps', path: '/en/dreps', ready: 'article h1' },
  {
    name: 'governance action types',
    path: '/en/learn/cardano-governance-action-types',
    ready: 'article h1',
  },
  { name: 'CIP-1694', path: '/en/learn/cip-1694', ready: '.cip-markdown' },
  { name: 'AI agents', path: '/en/learn/ai-agents', ready: 'article h1' },
  { name: 'API', path: '/en/learn/api', ready: 'article h1' },
  {
    name: 'entities',
    path: '/en/cardano-treasury-funded-entities',
    ready: '[data-catalyst-strip]',
  },
  {
    name: 'entities table',
    path: '/en/cardano-treasury-funded-entities?view=table',
    ready: '[data-entity-table] table',
  },
  {
    name: 'entities network picture',
    path: '/en/cardano-treasury-funded-entities?view=network&show=picture',
    ready: '[data-network-picture]',
  },
  {
    name: 'entities network list',
    path: '/en/cardano-treasury-funded-entities?view=network&show=list',
    ready: '[data-network-row]',
  },
  {
    name: 'payments before governance',
    path: '/en/analytics/treasury-before-governance',
    ready: 'dl [data-money]',
  },
  {
    name: 'DRep Timeline',
    path: `/en/dreps/${timelineId}/timeline`,
    ready: '[data-timeline-hydrated] [data-entry-id]',
  },
  {
    name: 'not found',
    path: '/en/a11y-missing',
    ready: '[data-system-page="not-found"]',
  },
  {
    name: 'unknown DRep',
    path: `/en/dreps/${id}`,
    ready: '[data-system-page="unknown-drep"]',
    voter: { statusCode: 404 },
  },
  {
    name: 'loading',
    path: `/en/dreps/${id}`,
    ready: '[data-route-skeleton="profile"]',
    voter: { statusCode: 404, delay: 120000 },
    status: 'Loading',
  },
  {
    name: 'error',
    path: `/en/dreps/${id}`,
    ready: '[data-system-page="error"]',
    voter: { statusCode: 503 },
    status: 'settings',
  },
] satisfies {
  name: string;
  path: string;
  ready: string;
  voter?: { statusCode: number; delay?: number };
  status?: string;
}[];
const widths = [320, 375, 768, 1024, 1280, 1440, 1535, 1536, 1920];

function stubCatalyst() {
  const api = Cypress.expose('backendUrl');
  cy.request('POST', `${api}/__entities`, {
    count: 5,
    stale: false,
    failed: false,
    catalyst: true,
  });
  cy.intercept('GET', `${api}/entities?*`, (request) => request.continue());
  cy.intercept('GET', `${api}/entities/network`, (request) =>
    request.continue(),
  );
  cy.intercept('GET', `${api}/entities/*/catalyst-proposals`, {
    groups: [
      {
        slug: 'sample',
        url: 'https://www.catalystexplorer.com/en/groups/sample/proposals',
      },
    ],
    summary: {
      total: 4,
      funded: 3,
      notFunded: 1,
      completed: 1,
      open: 1,
      didNotFinish: 1,
      funding: [],
    },
    proposals: [],
    readAt: '2026-12-17T20:00:00.000Z',
  });
}
/** The fixture server owns the Timeline; its delegations name the DRep they left. */
function stubTimeline() {
  const api = Cypress.expose('backendUrl');
  cy.intercept('GET', `${api}/dreps/*/**`, (request) => request.continue());
  cy.intercept('GET', `${api}/dreps/*/activity?*`, (request) =>
    request.continue((response) => {
      for (const epoch of response.body.epochs)
        for (const entry of epoch.items)
          for (const member of entry.items ?? [])
            member.from = { kind: 'drep', id, name: 'Ada' };
    }),
  );
}

function noOverflow() {
  cy.document().should((doc) => {
    expect(doc.documentElement.scrollWidth, 'page scroll width').to.be.at.most(
      doc.documentElement.clientWidth,
    );
    expect(doc.body.scrollWidth, 'body scroll width').to.be.at.most(
      doc.documentElement.clientWidth,
    );
  });
}
function grid(width: number) {
  cy.get('main > [data-grow] > .shell-container').should(($container) => {
    const rect = $container[0].getBoundingClientRect();
    const available = $container[0].ownerDocument.documentElement.clientWidth;
    let margin = 16;
    if (width >= 768) margin = 32;
    if (width >= 1024) margin = 40;
    if (width >= 1536) margin = 48;
    const expected = Math.min(
      width >= 1536 ? 1440 : 1200,
      available - margin * 2,
    );
    expect(rect.width, 'content cap').to.be.closeTo(expected, 1);
    expect(rect.left, 'centred content').to.be.closeTo(
      (available - expected) / 2,
      1,
    );
  });
}
function textSpacing() {
  cy.document().then((doc) => {
    const style = doc.createElement('style');
    style.textContent =
      '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }';
    doc.head.append(style);
  });
}

function readableText() {
  cy.document().should((doc) => {
    for (const block of doc.querySelectorAll<HTMLElement>(
      'main p, main h1, main h2, main h3, main h4, main button',
    )) {
      if (
        !block.checkVisibility() ||
        block.closest('.sr-only, [aria-hidden="true"]')
      )
        continue;
      const style = getComputedStyle(block);
      if (
        ['hidden', 'clip'].includes(style.overflowY) &&
        style.webkitLineClamp === 'none'
      )
        expect(
          block.scrollHeight,
          block.textContent?.slice(0, 60),
        ).to.be.at.most(block.clientHeight + 1);
      const previous = block.previousElementSibling;
      if (!previous?.matches('p,h1,h2,h3,h4') || !previous.checkVisibility())
        continue;
      if (
        getComputedStyle(block.parentElement!).display === 'flex' &&
        getComputedStyle(block.parentElement!).flexDirection === 'row'
      )
        continue;
      expect(
        previous.getBoundingClientRect().bottom,
        block.textContent?.slice(0, 60),
      ).to.be.at.most(block.getBoundingClientRect().top + 1);
    }
  });
}

/** Two live actions: one from a linked entity with a treasury record, one without an entity. */
function stubWhoIsAsking() {
  const [linked, unlinked] = ['a', 'b'].map((c) => `${c.repeat(64)}#0`);
  const queued = (action: string, title: string) => ({
    action,
    title,
    type: 'treasury-withdrawal',
    submittedAt: '2026-12-01T00:00:00Z',
    expiryEpoch: 613,
    closesAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    signals: {
      count: 0,
      yes: 0,
      no: 0,
      abstain: 0,
      lead: null,
      tooClose: false,
    },
    vote: null,
    status: { kind: 'open' },
  });
  const award = (n: number, date: string, reached?: string) => ({
    ...work.repositories[0].awards[0].award,
    id: canonicalGovernanceActionId(`${String(n).repeat(64)}#0`),
    record: {
      kind: 'governance-action',
      id: canonicalGovernanceActionId(`${String(n).repeat(64)}#0`),
    },
    round: { label: `${date.slice(0, 4)} Cardano Budget` },
    title: `Open-source tooling and maintenance, year ${n}`,
    date,
    amount: {
      availability: 'published',
      meaning: 'withdrawn',
      currency: 'ADA',
      value: '1984521',
    },
    shared: false,
    reached: reached && [{ currency: 'ADA', value: reached }],
  });
  const awards = [award(1, '2026-03-01', '476286'), award(2, '2025-08-01')];
  const credential = 'drep1yfixture';
  stubVotingCenter({ role: 'drep', credential });
  const actions = [
    queued(linked, 'Kijani Labs tooling 2027'),
    queued(unlinked, 'Community hub 2027'),
  ];
  cy.intercept('GET', '**/voting-center/queue', {
    drep: {
      id: credential,
      name: 'Kijani Governance',
      delegators: 412,
      stakeLovelace: '18400000000000',
    },
    epoch: 613,
    actions,
  });
  cy.intercept('GET', '**/voting-center/role-votes/queue', { actions });
  cy.intercept('GET', '**/voting-center/ballot*', { entries: [] });
  for (const [ref, entity] of [
    [
      linked,
      {
        slug: 'kijani-labs',
        name: 'Kijani Labs',
        status: 'unclaimed',
        logo: null,
        tie: { basis: 'public_record', recordedOn: '2026-12-01' },
      },
    ],
    [unlinked, null],
  ] as const) {
    const id = canonicalGovernanceActionId(ref)!;
    const { record } = governanceAction;
    cy.intercept('GET', `**/governance-actions/${id}`, {
      ...record,
      id,
      identity: { ...record.identity, entity },
    });
  }
  cy.intercept('GET', '**/entities/kijani-labs', profile);
  cy.intercept('GET', '**/entities/kijani-labs/awards', {
    kind: 'awards',
    awards,
    sources: [
      { source: 'cardano-treasury', availability: 'read' },
      { source: 'project-catalyst', availability: 'unavailable' },
    ],
  });
  cy.intercept('GET', '**/entities/kijani-labs/body-of-work', {
    ...work,
    repositories: [
      {
        ...work.repositories[0],
        awards: [
          {
            link: 'suggested',
            organisation: null,
            source: 'cardano-treasury',
            award: awards[1],
          },
        ],
        requests: [
          {
            link: 'confirmed',
            organisation: null,
            action: canonicalGovernanceActionId(linked),
          },
        ],
      },
    ],
  });
}

/** Goes through the open row with Tab. The pinned vote bar must not cover the focus. */
function focusStaysAboveBar() {
  cy.get('.cast-row-trigger').first().focus();
  const next = (left: number) => {
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get('.cast-card footer').then(($bar) => {
      const focused = $bar[0].ownerDocument.activeElement!;
      if (!focused.closest('.cast-rows')) return;
      expect(
        focused.getBoundingClientRect().bottom,
        `bottom of "${focused.textContent}"`,
      ).to.be.at.most($bar[0].getBoundingClientRect().top);
      if (left > 1) next(left - 1);
    });
  };
  next(20);
}

/** Opens every group and every row with the keyboard alone. */
function openNetworkList() {
  const group = '[data-network-group]';
  cy.get(`${group} h2 button`).each(($button) => {
    cy.wrap($button).focus();
    if ($button.attr('aria-expanded') === 'false')
      cy.press(Cypress.Keyboard.Keys.SPACE);
    cy.wrap($button).should('have.attr', 'aria-expanded', 'true');
  });
  // Six funding sources, the related entities, the people and the entities without a link.
  cy.get(group).should('have.length', 9);
  cy.get(`${group} button:contains("Show all")`).each(($button) => {
    cy.wrap($button).focus();
    cy.press(Cypress.Keyboard.Keys.SPACE);
  });
  // One row for each award, relationship, person and entity without a link.
  cy.get('[data-network-row]').should('have.length', 285 + 12 + 200 + 28);
  cy.get('[data-network-list] [data-link]').should('have.length', 497);
  cy.get('[data-network-list] [tabindex="-1"]').should('not.exist');
}

for (const theme of ['light', 'dark']) {
  describe(
    `site accessibility in ${theme}`,
    { defaultCommandTimeout: 10000 },
    () => {
      for (const page of cases) {
        it(`${page.name}: whole-page axe, reference widths and text-spacing reflow`, () => {
          const api = Cypress.expose('backendUrl');
          cy.intercept('GET', `${api}/dreps/*/metadata`, {
            statusCode: 404,
            body: {},
          });
          if ('voter' in page) {
            cy.request('POST', `${api}/__profile-fixture`, {
              id,
              status: page.name === 'loading' ? 503 : page.voter.statusCode,
            });
            cy.intercept('GET', `${api}/dreps/${id}/governance-participation`, {
              participation: null,
              total_actions: null,
              non_participation: null,
              rate: null,
              reason: 'unknown_drep',
              window: { kind: 'since_registration', registration_epoch: null },
            });
            cy.intercept('GET', `${api}/dreps/${id}/rationale-rate`, {
              snapshotEpoch: 594,
              verified: 0,
              votes: 0,
            });
            cy.intercept(
              'GET',
              `${api}/analytics/dreps/${id}/voting-power?*`,
              (request) => {
                const query = new URL(request.url).searchParams;
                request.reply({
                  source: 'dbsync',
                  unit: 'lovelace',
                  from: Number(query.get('from')),
                  to: Number(query.get('to')),
                  epochs: [],
                });
              },
            );
            cy.intercept('GET', `${api}/dreps/*/voter`, {
              ...page.voter,
              body: {},
            });
          }
          cy.viewport(1280, 900);
          if (page.name.startsWith('entities')) stubCatalyst();
          if (page.name === 'DRep Timeline') stubTimeline();
          if (page.name === 'payments before governance')
            cy.intercept('GET', `${api}/analytics/treasury-before-governance`, {
              fixture: 'early-treasury.json',
            });
          if (page.name === 'loading') {
            cy.fixture('drepresexample.json').then((sample) => {
              cy.intercept('GET', `${api}/dreps?*`, {
                ...sample,
                data: [{ ...sample.data[0], view: id, drep_hash_id: id }],
              });
            });
          }
          cy.visit(page.name === 'loading' ? '/en/dreps/list' : page.path, {
            failOnStatusCode: false,
            onBeforeLoad(win) {
              win.localStorage.setItem(
                '1694.preferences',
                JSON.stringify({ v: 1, theme }),
              );
            },
          });
          if (page.name === 'loading') {
            // Client navigation can recover from SSR failure; a document visit instead renders a 503.
            cy.get(`main a[href="${page.path}/timeline"]:visible`)
              .first()
              .click();
          }
          cy.get('html').should('have.attr', 'data-theme', theme);
          cy.get(page.ready, { timeout: 25000 }).should('be.visible');
          cy.document().then((doc) => doc.fonts.ready);
          if (page.name === 'home') {
            cy.contains('812 / 1,204').should('be.visible');
            cy.get('[aria-labelledby="governance-outlook"] dl').each(
              ($list) => {
                expect($list.find('dt').text().trim()).not.to.eq('');
                expect($list.find('dd').text().trim()).not.to.eq('');
              },
            );
            cy.get('[data-voting-segment]')
              .should('have.length', 3)
              .parent()
              .should('have.attr', 'aria-hidden', 'true');
          }
          cy.get('header').not('main header').should('have.length', 1);
          cy.get('main').should('have.length', 1);
          cy.get('footer').not('main footer').should('have.length', 1);
          cy.get('main h1').should('have.length', 1);
          if ('status' in page)
            cy.get('main [role="status"]').should('contain.text', page.status);
          if (page.name === 'DRep Timeline') {
            cy.contains('main button', 'Show all 14').click();
            cy.contains('main li a', 'Ada')
              .should('be.visible')
              .invoke('outerHeight')
              .should('be.at.least', 24);
          }
          motionSettled();
          cy.injectAxe();
          const axe = () =>
            cy.checkA11y(
              undefined,
              {
                includedImpacts: ['serious', 'critical'],
                // axe leaves this WCAG 2.2 AA rule off unless it is asked for.
                rules: { 'target-size': { enabled: true } },
              },
              failWithViolations,
            );
          axe();
          if (page.name === 'entities table') {
            // Its phone rows are other elements than the table.
            cy.viewport(375, 900);
            cy.contains('main li button', 'More figures').click();
            axe();
          }
          if (page.name === 'entities network list') {
            openNetworkList();
            axe();
          }
          for (const width of widths) {
            cy.viewport(width, 900);
            noOverflow();
            grid(width);
          }
          textSpacing();
          for (const width of [320, 640]) {
            cy.viewport(width, 900);
            noOverflow();
            cy.get('main').should('be.visible');
            readableText();
            cy.get('header button:visible').each(($button) => {
              const rect = $button[0].getBoundingClientRect();
              expect(rect.left).to.be.at.least(0);
              expect(rect.right).to.be.at.most(width);
            });
          }
        });
      }

      for (const [width, pinned] of [
        [1500, true],
        [375, false],
      ] as const) {
        it(`who is asking on the voting screen at ${width}px: whole-page axe and keyboard`, () => {
          const who = '.cast-row-trigger:contains("Who is asking")';
          const press = (selector: string) => {
            cy.get(selector).focus();
            cy.press(Cypress.Keyboard.Keys.SPACE);
          };
          cy.viewport(width, 900);
          stubWhoIsAsking();
          visitInTheme('/en/voting-center/vote', theme);
          cy.get(who, { timeout: 25000 }).should(
            'have.attr',
            'aria-expanded',
            String(pinned),
          );
          if (!pinned) {
            cy.get(who).should(
              'contain.text',
              'Kijani Labs · ₳\u00a03,969,042 awarded before',
            );
            press(who);
          }
          cy.get(who).should('have.attr', 'aria-expanded', 'true');
          cy.contains('24% of 2026 awards').should('be.visible');
          cy.contains('kijani/indexer was funded before').should('be.visible');
          press('button:contains("Show all 2 awards")');
          cy.contains('a', 'maintenance, year 2').should('be.visible');
          cy.get('.cast-card footer').should(($bar) => {
            expect(getComputedStyle($bar[0]).position === 'sticky').to.equal(
              pinned,
            );
          });
          scan();
          noOverflow();
          if (pinned) focusStaysAboveBar();

          cy.contains('button', 'Community hub 2027').click();
          // On a phone the reader opened the row, so it stays open.
          if (pinned) {
            cy.get(who)
              .should('contain.text', 'No linked entity')
              .and('have.attr', 'aria-expanded', 'false');
            press(who);
          }
          cy.contains('What the chain shows').should('be.visible');
          cy.contains('returns its deposit to the same address').should(
            'be.visible',
          );
          scan();
          noOverflow();
        });
      }
    },
  );
}

describe('text spacing at 320px in longer languages', () => {
  for (const { path, text } of [
    { path: '/de/voting-center', text: 'Abstimmungszentrum' },
    { path: '/sw', text: 'Fungua Kituo cha Kupigia Kura' },
  ])
    it(`${path} keeps "${text}" inside the page`, () => {
      cy.viewport(320, 900);
      cy.visit(path);
      cy.contains('main h1, main a', text).should('be.visible');
      cy.document().then((doc) => doc.fonts.ready);
      textSpacing();
      cy.contains('main h1, main a', text).should(($text) => {
        // A late hydration would drop the injected spacing and pass by accident.
        expect(
          parseFloat(getComputedStyle($text[0]).letterSpacing),
          'letter spacing',
        ).to.be.greaterThan(1);
        // Home clips sideways overflow, so the page width alone misses it.
        const { left, right } = $text[0].getBoundingClientRect();
        const page = $text[0].ownerDocument.documentElement.clientWidth;
        expect(left, 'left edge').to.be.at.least(0);
        expect(right, 'right edge').to.be.at.most(page);
        expect($text[0].scrollWidth, 'text width').to.be.at.most(
          $text[0].clientWidth,
        );
      });
      noOverflow();
    });
});

// The Testing Library name of a link can differ from the one Chrome exposes.
type FrameTree = {
  frame: { id: string; url: string };
  childFrames?: FrameTree[];
};
it('gives both Learn cards a name in Chrome’s accessibility tree', () => {
  cy.visit('/en');
  cy.get('.home-learn-link').should('have.length', 2);
  cy.location('href').then(async (href) => {
    const cdp = (command: string, params = {}) =>
      Cypress.automation('remote:debugger:protocol', { command, params });
    const find = (tree: FrameTree): string | undefined =>
      tree.frame.url === href
        ? tree.frame.id
        : tree.childFrames?.map(find).find(Boolean);
    const { frameTree } = await cdp('Page.getFrameTree');
    const frameId = find(frameTree);
    expect(frameId, 'page frame').to.be.a('string');
    const { nodes } = await cdp('Accessibility.getFullAXTree', { frameId });
    const names = (
      nodes as { role?: { value: string }; name?: { value: string } }[]
    )
      .filter(({ role }) => role?.value === 'link')
      .map(({ name }) => name?.value ?? '');
    for (const title of ['About DReps', 'CIP-1694'])
      expect(
        names.some((name) => name.startsWith(title) && name.includes('Read')),
        `link named from the ${title} card`,
      ).to.equal(true);
  });
});
