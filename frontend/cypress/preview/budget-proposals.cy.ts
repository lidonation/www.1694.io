import 'cypress-axe';
import { setThemePreference } from '../support/accountFixtures';
import { headingViolations } from '../support/headingHierarchy';

/**
 * Read-only budget proposals checks against a deployed build (#390), signed
 * out. The checks write nothing, use no wallet and replace no response:
 * intercepts only observe. The signed-out app itself may send its own session
 * requests (Preview sent POST /auth/logout); C22 records every API request. Each test names the spec 09 section 18
 * criteria it bears on; observations go to the evidence file.
 */
const list = '/en/cardano-governance-proposals';
const groups = [
  ['intersect', 'Intersect'],
  ['amaru', 'Amaru'],
  ['cardano-builder-dao', 'Cardano Builder DAO'],
  ['alphagrowth', 'AlphaGrowth'],
] as const;
const locales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
// Proposal ids from the live site's list, standing in for bookmarks: the live
// sitemap lists no /proposals address (see the #390 verification record).
const bookmarks = ['12', '10', '13'];
const observations: Record<string, unknown> = {};
const observe = (key: string, value: unknown) => {
  observations[key] = value;
};
const settled = () =>
  cy
    .get(
      'main [data-cycle-summary-grid] [data-skeleton], main [aria-busy=true]',
      {
        timeout: 20_000,
      },
    )
    .should('not.exist');
function visitGroup(slug: string, theme = 'light') {
  cy.visit(`${list}?group=${slug}`, {
    onBeforeLoad: (win) => setThemePreference(win, theme),
  });
  cy.get('#proposal-group-name', { timeout: 20_000 }).should('be.visible');
  settled();
}
const mainText = () =>
  cy.get('main').then(($main) => $main[0].textContent ?? '');

const returnedCard = (cycle: string) => {
  cy.visit(`${list}?group=intersect&cycle=${cycle}`);
  cy.location('search').should((search) => {
    const scope = new URLSearchParams(search);
    expect(scope.get('group')).to.equal('intersect');
    expect(scope.get('cycle')).to.equal(cycle);
  });
  return cy
    .contains('main [data-cycle-summary-grid] h3', 'Returned to treasury')
    .closest('article');
};

describe('budget proposals on a deployed build (#390)', () => {
  it('C1, SEO: the bare list gains its group and cycle without a history entry, with a normalized canonical', () => {
    cy.visit('/en');
    cy.visit(list);
    cy.location('search', { timeout: 20_000 })
      .should('match', /^\?group=intersect&cycle=[a-z0-9-]+$/)
      .then((search) => observe('defaultScope', search));
    cy.go('back');
    cy.location('pathname').should('equal', '/en');
    cy.request(list).then(({ body, headers }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      const canonical = doc
        .querySelector('link[rel=canonical]')
        ?.getAttribute('href');
      const titles = [...doc.querySelectorAll('h3')].map((h) =>
        h.textContent?.trim(),
      );
      observe('listRawHtml', {
        canonical,
        title: [...doc.querySelectorAll('title')].at(-1)?.textContent,
        xRobotsTag: headers['x-robots-tag'] ?? null,
        robotsMeta: [...doc.querySelectorAll('meta[name=robots]')].map((m) =>
          m.getAttribute('content'),
        ),
        h1: [...doc.querySelectorAll('h1')].map((h) => h.textContent),
        serverRenderedCardTitles: titles.length,
        pagerLinks: [...doc.querySelectorAll('a[href*="page="]')].map((a) =>
          a.getAttribute('href'),
        ),
      });
      expect(canonical).to.match(
        /^https:\/\/www\.1694\.io\/en\/cardano-governance-proposals\?group=intersect&cycle=[a-z0-9-]+$/,
      );
      expect(body).to.contain('Budget proposals');
    });
  });

  it('C1, SEO: every old /proposals address redirects once, permanently, to its new address', () => {
    const redirects: object[] = [];
    const paths = [
      '/proposals',
      ...locales.map((locale) => `/${locale}/proposals`),
      ...bookmarks.map((id) => `/en/proposals/${id}`),
      '/proposals/20?page=2',
    ];
    for (const path of paths)
      cy.request({ url: path, followRedirect: false }).then((response) => {
        const location = String(response.headers.location ?? '');
        redirects.push({ path, status: response.status, location });
        expect(response.status, path).to.equal(308);
        const from = new URL(path, 'https://x');
        const to = new URL(location, Cypress.config('baseUrl')!);
        expect(to.pathname).to.equal(
          from.pathname.replace(/\/proposals/, '/cardano-governance-proposals'),
        );
        // A bookmark keeps its query, such as a comments page.
        expect(to.search, path).to.equal(from.search);
        cy.request({
          url: location,
          followRedirect: false,
          failOnStatusCode: false,
        }).then((destination) => {
          redirects.push({ path: location, status: destination.status });
          expect(destination.status, location).to.not.equal(308);
        });
      });
    cy.then(() => observe('redirects', redirects));
  });

  it('C2, C3, C21, C25, C27: each group shows its own record, one h1, nothing deeper than h3 and no research wording', () => {
    const seen: Record<string, object> = {};
    for (const [slug, name] of groups) {
      visitGroup(slug);
      cy.get('#proposal-group-name').should('have.text', name);
      cy.location('search').should('include', `group=${slug}`);
      cy.document().then((doc) => {
        expect(headingViolations(doc), slug).to.deep.equal([]);
        const text = doc.querySelector('main')?.textContent ?? '';
        expect(text, slug).not.to.match(/the research/i);
        seen[slug] = {
          address: doc.location.search,
          cards: doc.querySelectorAll('main [data-proposal-card]').length,
          headings: [...doc.querySelectorAll('main h1, main h2, main h3')].map(
            (h) => `${h.tagName} ${h.textContent?.trim().slice(0, 80)}`,
          ),
          state: text.includes('No source-dated cycle is published')
            ? 'no dated cycle'
            : 'cycle shown',
        };
      });
      if (slug === 'amaru')
        cy.contains('a', 'A project of: PRAGMA').should(
          'have.attr',
          'href',
          'https://pragma.io/',
        );
    }
    cy.then(() => observe('groups', seen));
  });

  it('C25: an unknown group is named, then the default group is shown', () => {
    cy.visit(`${list}?group=pragma`);
    cy.contains('Unknown group “pragma”', { timeout: 20_000 }).should(
      'be.visible',
    );
    cy.location('search').should('include', 'group=intersect');
  });

  it('C14: no poll control, review dialog or responses by DRep under a group without a DRep poll', () => {
    for (const [slug] of groups.slice(1)) {
      visitGroup(slug);
      mainText().then((text) => {
        for (const phrase of [
          'Review response',
          'Responses by DRep',
          'Respond to the poll',
        ])
          expect(text, `${slug}: ${phrase}`).not.to.contain(phrase);
      });
    }
  });

  it('C6: Intersect 2025 shows the measured return and what was scanned', () => {
    returnedCard('2025-cardano-budget')
      .should(($card) => {
        expect($card.text()).to.match(/₳\s*23,063,600\b/);
        expect($card.text()).to.contain('2025 withdrawal-related transactions');
        expect($card.find('[data-figure-state="not-imported"]')).to.have.length(
          0,
        );
      })
      .then(($card) => observe('returnedToTreasury2025', $card.text()));
  });

  it('C6: Intersect 2026 explains why the shared donations are not a cycle amount', () => {
    returnedCard('cardano-budget-2026')
      .should(($card) => {
        expect($card.find('[data-figure-state="not-imported"]')).to.have.length(
          1,
        );
        expect($card.text()).to.contain(
          'could not be attributed to this cycle',
        );
        expect($card.text()).not.to.match(/₳\s*\d/);
      })
      .then(($card) => observe('returnedToTreasury2026', $card.text()));
  });

  it('C15: a closed cycle without a stored snapshot shows no poll share or bar, and no stale warning', () => {
    visitGroup('intersect');
    mainText().then((text) => {
      observe('intersectCycleState', {
        closed: text.includes('Closed'),
        snapshotPending: text.includes(
          'voting-power snapshot has not been recorded',
        ),
      });
      if (!text.includes('voting-power snapshot has not been recorded')) return;
      expect(text).not.to.match(/\bYes \d+(\.\d+)?%|\bNo \d+(\.\d+)?%/);
      expect(text).not.to.contain('Data may be stale');
    });
    cy.get('main [data-testid=poll-bar]').should('not.exist');
  });

  it('C9, C11, C13: a proposal opened from its card is found, with its record and captured card links', () => {
    visitGroup('intersect');
    cy.get('main [data-proposal-card]').first().as('card');
    cy.get('@card')
      .find('a')
      .then(($links) =>
        observe(
          'firstCardLinks',
          [...$links].map(
            (a) => `${a.textContent?.trim()} -> ${a.getAttribute('href')}`,
          ),
        ),
      );
    cy.get('@card').contains('a', 'View proposal').click();
    cy.get('main [data-proposal-state]', { timeout: 20_000 })
      .should('not.have.attr', 'data-proposal-state', 'loading')
      .then(($state) =>
        observe('firstCardProposal', {
          address: $state[0].ownerDocument.location.pathname,
          state: $state.attr('data-proposal-state'),
          h1: $state.find('h1').text(),
        }),
      );
    cy.get('main [data-proposal-state]').should(
      'have.attr',
      'data-proposal-state',
      'found',
    );
  });

  it('C27: an Intersect 2026 on-chain proposal shows the corrected contract note', () => {
    const id =
      'b3d452bff7769d7f557ec6b8974760ee6c5e496c276652b654032966621e0ccf#1';
    cy.visit(`${list}/${encodeURIComponent(id)}`);
    cy.get('main [data-proposal-state="found"]', { timeout: 20_000 }).should(
      'be.visible',
    );
    cy.contains('#awardedDistributed h2', 'Awarded and distributed').should(
      'be.visible',
    );
    cy.contains(
      '#awardedDistributed p',
      '1694.io matched this governance action to the contract(s) using the project code and title; neither source explicitly links them.',
    ).should('be.visible');
    cy.get('main').should(($main) => {
      expect($main.text()).not.to.match(/the research/i);
    });
  });

  it('#566, C11: Preview keeps Intersect 2026 records without links to missing actions', function () {
    if (new URL(Cypress.config('baseUrl')!).hostname !== 'preview.1694.io')
      this.skip();
    const actionLink =
      'a[href*="/cardano-governance-actions/"], a[href*="/governance_actions/"], a[href*="/governances/"]';
    cy.visit(`${list}?group=intersect&cycle=cardano-budget-2026`);
    cy.get('#proposal-group-name', { timeout: 20_000 }).should('be.visible');
    settled();
    cy.get('main [data-proposal-card] [data-chain-icon="linked"]')
      .first()
      .closest('[data-proposal-card]')
      .as('linkedCard');
    cy.get('@linkedCard').find(actionLink).should('not.exist');
    cy.get('main .governance-reference')
      .contains('Mandate action')
      .should('be.visible');
    cy.get('main .governance-reference').find(actionLink).should('not.exist');
    cy.get('@linkedCard').contains('a', 'View proposal').click();
    cy.get('main [data-proposal-state="found"]', { timeout: 20_000 })
      .find(actionLink)
      .should('not.exist');
  });

  it('C4: the header and footer links to these routes land in every locale, and Proposals is current', () => {
    const landed: object[] = [];
    cy.viewport(1280, 900);
    visitGroup('intersect');
    cy.contains('header nav button', 'Proposals')
      .should('have.attr', 'aria-current', 'page')
      .click();
    cy.get('[data-slot="navigation-menu-content"][data-open] a').then(
      ($links) => {
        const items = [...$links].map((a) => a.textContent?.trim());
        observe('headerProposalsMenu', items);
        expect(items).to.include.members(['Off chain', 'On chain']);
      },
    );
    cy.get('body > div footer, footer:has(.footer-grid)')
      .last()
      .then(($footer) => {
        const labels = [...$footer[0].querySelectorAll('a')].map((a) =>
          a.textContent?.trim(),
        );
        expect(labels).to.include.members([
          'Off-chain proposals',
          'On-chain actions',
          'MBOs & Groups',
          'Cardano Entities',
        ]);
      });
    cy.get('header').should('not.contain.text', 'MBOs & Groups');
    cy.get('header').should('not.contain.text', 'Cardano Entities');
    for (const locale of locales)
      for (const path of [
        'cardano-governance-proposals',
        'cardano-governance-actions',
        'cardano-mbos-groups',
        'cardano-treasury-funded-entities',
      ])
        cy.request({ url: `/${locale}/${path}`, failOnStatusCode: false }).then(
          (response) => {
            landed.push({
              path: `/${locale}/${path}`,
              status: response.status,
            });
            expect(response.status, `/${locale}/${path}`).to.equal(
              path === 'cardano-treasury-funded-entities' ? 404 : 200,
            );
          },
        );
    cy.then(() => observe('navigationTargets', landed));
  });

  it('C21: placeholders carry one h1, nothing below it, and noindex', () => {
    for (const path of ['cardano-mbos-groups']) {
      cy.visit(`/en/${path}`);
      cy.get('main h1').should('have.length', 1);
      cy.get('main h2, main h3, main h4, main h5, main h6').should('not.exist');
      cy.request(`/en/${path}`).its('body').should('contain', 'noindex');
    }
  });

  it('C18, C20 limits: twelve cards a page at most, columns at each width and no sideways scroll at 320 px', () => {
    const layout: object[] = [];
    for (const width of [320, 375, 768, 1280, 1536]) {
      cy.viewport(width, 1000);
      visitGroup('intersect');
      cy.document().then((doc) => {
        const cards = [...doc.querySelectorAll('main [data-proposal-card]')];
        const columns = new Set(
          cards.map((card) => Math.round(card.getBoundingClientRect().left)),
        ).size;
        const rail = doc
          .querySelector('[data-proposal-filters=rail]')
          ?.getBoundingClientRect().width;
        layout.push({
          width,
          cards: cards.length,
          columns,
          rail: rail ?? null,
        });
        expect(cards.length).to.be.at.most(12);
        expect(doc.documentElement.scrollWidth, `${width}px`).to.be.at.most(
          width,
        );
        const expected = { 320: 1, 375: 1, 768: 2, 1280: 3, 1536: 3 }[width]!;
        if (cards.length >= 3) expect(columns, `${width}px`).to.equal(expected);
        if (width === 1536) expect(Math.round(rail ?? 0)).to.equal(304);
      });
    }
    cy.then(() => observe('layout', layout));
  });

  it('C19: the Group menu returns focus on Escape and each filter group has a name', () => {
    visitGroup('intersect');
    cy.contains('[role="combobox"]', 'Group:').focus();
    cy.contains('[role="combobox"]', 'Group:').trigger('keydown', {
      key: 'ArrowDown',
    });
    cy.get('[role="listbox"]').should('be.visible');
    cy.get('[role=option]').then(($options) => {
      const names = [...$options].map((o) => o.textContent?.trim());
      observe('groupMenu', names);
      expect(names).to.have.length(4);
    });
    cy.focused().type('{esc}');
    cy.contains('[role="combobox"]', 'Group:').should('have.focus');
    cy.viewport(1536, 1000);
    cy.get('[data-proposal-filters=rail] fieldset').each(($set) =>
      expect($set.find('legend').text().trim()).not.to.equal(''),
    );
  });

  for (const theme of ['light', 'dark'])
    it(`C20: axe, including contrast, passes on the list in ${theme}`, () => {
      cy.viewport(1280, 1000);
      visitGroup('intersect', theme);
      cy.get('html').should('have.attr', 'data-theme', theme);
      cy.injectAxe();
      cy.checkA11y('main', undefined, (violations) =>
        observe(
          `axe-${theme}`,
          violations.map((v) => ({ id: v.id, nodes: v.nodes.length })),
        ),
      );
    });

  it('C22, routes: no request sums voting power or carries a DRep id, and no filter or sort is stored', () => {
    const requests: string[] = [];
    cy.intercept({ url: /\/\/[^/]*api[^/]*\// }, (request) => {
      const body =
        typeof request.body === 'string'
          ? request.body
          : JSON.stringify(request.body ?? '');
      requests.push(`${request.method} ${request.url}`);
      expect(`${request.url} ${body}`).not.to.match(
        /voting[-_]?power|drep1[0-9a-z]{20,}/i,
      );
    });
    visitGroup('intersect');
    cy.get('[data-slot="proposal-toolbar"] input[type=search]')
      .filter(':visible')
      .type('Mithril{enter}');
    cy.location('search').should('include', 'search=Mithril');
    cy.contains('[role="combobox"]', 'Group:').click();
    cy.contains('[role="option"]', 'Amaru').click();
    cy.location('search').should('include', 'group=amaru');
    cy.go('back');
    cy.window().then((win) => {
      observe('localStorageKeys', Object.keys(win.localStorage));
      expect(win.localStorage.getItem('proposal_filters')).to.equal(null);
      expect(win.localStorage.getItem('proposal_sort')).to.equal(null);
    });
    cy.then(() => {
      observe('apiRequests', requests);
      // An API host the pattern misses would leave nothing to check.
      expect(requests, 'observed API requests').not.to.be.empty;
    });
  });
});

after(() => {
  const file = Cypress.expose('evidenceFile') as string | undefined;
  if (file)
    cy.writeFile(file, {
      baseUrl: Cypress.config('baseUrl'),
      recordedAt: new Date().toISOString(),
      observations,
    });
});
