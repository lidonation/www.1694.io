import { setThemePreference } from '../support/accountFixtures';
const publicProfilePath =
  '/en/dreps/drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';

describe('Public profile (#305)', () => {
  beforeEach(() => {
    cy.intercept('POST', '**/handles/lookup', {
      body: { results: { [drepId]: null }, pending: [] },
    });
    cy.intercept('GET', '**/analytics/dreps/*/voting-power*', {
      statusCode: 503,
      body: {},
    });
    cy.intercept('GET', '**/dreps/*/rationale-rate', {
      snapshotEpoch: 612,
      verified: 31,
      votes: 41,
    });
    cy.intercept('GET', '**/dreps/*/governance-participation', {
      participation: 41,
      total_actions: 46,
      non_participation: 5,
      rate: 89.1304347826,
      reason: null,
      window: { kind: 'since_registration', registration_epoch: 500 },
    });
  });
  for (const width of [320, 375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`keeps content and controls readable at ${width}px in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit(publicProfilePath, {
          onBeforeLoad(win) {
            setThemePreference(win, theme);
          },
        });
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.contains('41 of 46 actions').should('be.visible');
        cy.contains('h3', 'Scorecard')
          .parent()
          .within(() => {
            cy.contains(
              'Voted on 41 of 46 governance actions since registration',
            ).should('be.visible');
            cy.contains('Published a rationale with 31 of 41 votes').should(
              'be.visible',
            );
            cy.contains('Through the end of epoch 612').should('be.visible');
            cy.contains('a', 'See all votes')
              .should('have.attr', 'href')
              .and('match', /\/votes$/);
          });
        cy.get('main [data-profile-kind]').should('be.visible');
        cy.get('main progress').should(($bar) => {
          const progress = $bar[0] as HTMLProgressElement;
          expect(progress.value).to.eq(41);
          expect(progress.max).to.eq(46);
          expect(progress.getBoundingClientRect().height).to.eq(8);
        });
        cy.contains('Published biography visible without JavaScript.').should(
          'be.visible',
        );
        cy.get('main h1')
          .should('have.length', 1)
          .and('have.text', 'Ada Lovelace');
        cy.get('main').within(() => {
          cy.contains('button', 'Delegate').should('be.visible');
          cy.contains('3.12% of total').should('be.visible');
          cy.contains('↑ +0.42%').should('be.visible');
          cy.contains('dt', 'Total passed')
            .next('dd')
            .should('contain.text', '4 withdrawals')
            .find('[role="img"]')
            .invoke('attr', 'aria-label')
            .should('eq', '₳\u00a010.00');
        });
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`public-profile-${width}-${theme}`, {
          capture: 'fullPage',
        });
      });
    }
  it('opens the treasury explanation and closes with Escape, returning focus', () => {
    cy.visit(publicProfilePath);
    cy.contains('41 of 46 actions').should('be.visible');
    cy.get(
      'main button[aria-label="About Treasury withdrawals that passed"]',
    ).click();
    cy.get('[role="dialog"]')
      .filter(':visible')
      .should('contain', 'Each amount is the sum');
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('[role="dialog"]').should('not.exist');
    cy.get(
      'main button[aria-label="About Treasury withdrawals that passed"]',
    ).should('have.focus');
  });
  it('exposes definitions on keyboard focus', () => {
    cy.visit(publicProfilePath);
    cy.contains('41 of 46 actions').should('be.visible');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.get('main button[aria-label="About Voting power"]')
      .scrollIntoView()
      .focus();
    cy.get('[role="tooltip"]')
      .filter(':visible')
      .should('contain', 'last epoch boundary');
    cy.get('main button[aria-label="About Live stake"]')
      .scrollIntoView()
      .focus();
    cy.get('[role="tooltip"]')
      .filter(':visible')
      .should(
        'contain',
        'delegated to the DRep at the last successful refresh',
      );
  });
});

const drepId = publicProfilePath.split('/').at(-1)!;
const unnamedId = 'drep1ygpsxqcrqvpsxqcrqvpsxqcrqvpsxqcrqvpsxqcrqvpsxqcdzrvzl';
const stake = `stake_test1${'a'.repeat(53)}`;

function holdHandles(found: Record<string, string>) {
  const requested = new Set<string>();
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  cy.intercept('POST', '**/handles/lookup', async (request) => {
    const addresses = request.body.addresses as string[];
    for (const address of addresses) requested.add(address);
    await ready;
    request.reply({
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: {
        results: Object.fromEntries(
          addresses.map((id) => [
            id,
            found[id]
              ? {
                  handle: found[id],
                  kind: id.startsWith('drep') ? 'drep' : 'handle',
                  checkedAt: '2026-12-18T12:00:00Z',
                }
              : null,
          ]),
        ),
        pending: [],
      },
    });
  });
  return { release, requested };
}

function box(element: HTMLElement) {
  const { x, y, width, height } = element.getBoundingClientRect();
  const { scrollX = 0, scrollY = 0 } = element.ownerDocument.defaultView ?? {};
  return [x + scrollX, y + scrollY, width, height].map(
    (value) => Math.round(value * 10) / 10,
  );
}

function expectStableLookup(
  selectors: string,
  chip: string,
  release: () => void,
) {
  let before: number[][];
  cy.document().then((doc) => doc.fonts.ready.then(() => undefined));
  cy.get(selectors)
    .filter(':visible')
    .then(($nodes) => {
      before = Array.from($nodes, box);
      expect(before.length).to.be.greaterThan(1);
      release();
    });
  cy.get(chip).filter(':visible').should('be.visible');
  cy.get(selectors)
    .filter(':visible')
    .should(($nodes) => {
      expect(Array.from($nodes, box)).to.deep.equal(before);
    });
}

for (const [width, theme] of [
  [375, 'light'],
  [1280, 'dark'],
] as const) {
  describe(`ADA Handle placement at ${width}px in ${theme}`, () => {
    const visit = (path: string) => {
      cy.viewport(width, 900);
      cy.visit(path, { onBeforeLoad: (win) => setThemePreference(win, theme) });
      cy.get('html').should('have.attr', 'data-theme', theme);
    };

    it('does not move the named or unnamed directory rows when handles arrive', () => {
      const { release, requested } = holdHandles({
        [drepId]: 'named@drep',
        [unnamedId]: 'unnamed@drep',
      });
      visit('/en/dreps/list');
      cy.get('[data-testid^="drep-id-"]')
        .filter(':visible')
        .should('have.length', 2);
      const unnamed = () =>
        cy.get(`[data-testid^="drep-id-${unnamedId}"]`).filter(':visible');
      unnamed().scrollIntoView({ offset: { top: -250, left: 0 } });
      unnamed()
        .find('a')
        .should('contain.text', 'No name provided')
        .should(([link]) => {
          const { left, top, height } = link.getBoundingClientRect();
          const hit = link.ownerDocument.elementFromPoint(
            left + 8,
            top + height / 2,
          );
          expect(hit?.closest('a')).to.equal(link);
        });
      cy.wrap(requested).should((ids) => {
        expect(ids.has(unnamedId)).to.eq(true);
      });
      expectStableLookup(
        'main [data-testid^="drep-id-"], main [data-handle-slot], main button[aria-label^="Copy DRep ID"]',
        'main [title="$unnamed@drep"]',
        release,
      );
      cy.get(`[data-testid^="drep-id-${drepId}"]`)
        .filter(':visible')
        .scrollIntoView({ offset: { top: -250, left: 0 } });
      cy.get('main [title="$named@drep"]')
        .filter(':visible')
        .should('have.length', 1);
      unnamed()
        .find('[aria-hidden="true"]')
        .contains('No name provided')
        .should('not.be.visible');
    });

    it('does not move the profile or its delegator address and copy control', () => {
      const { release, requested } = holdHandles({
        [drepId]: 'named@drep',
        [stake]: 'holder',
      });
      cy.intercept('GET', /\/dreps\/[^/]+\/delegators\?/, {
        body: {
          data: [
            {
              stakeAddress: stake,
              votingPower: '10',
              delegationEpoch: 580,
              txHash: '0'.repeat(64),
            },
          ],
          nextCursor: null,
          stakeEpoch: 599,
          currentEpoch: 600,
          epoch: 600,
          updatedAt: '2026-12-18T12:00:00Z',
        },
      });
      visit(`${publicProfilePath}/delegators`);
      cy.get('main button[aria-label^="Copy stake address"]')
        .filter(':visible')
        .scrollIntoView({ offset: { top: -250, left: 0 } });
      cy.wrap(requested).should((ids) => {
        expect(ids.has(stake)).to.eq(true);
      });
      expectStableLookup(
        'main h1, main h1 [data-handle-slot], main section[aria-label="Delegators"] [data-handle-slot], main button[aria-label^="Show full stake address"], main button[aria-label^="Copy stake address"]',
        'main [title="$holder"]',
        release,
      );
      cy.get('main h1').scrollIntoView({ offset: { top: -150, left: 0 } });
      cy.get('main h1 [title="$named@drep"]').should('be.visible');
    });
  });
}
