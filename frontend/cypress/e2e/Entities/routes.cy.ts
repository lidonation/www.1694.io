import { staysInView } from '../../support/stickyRail';
import {
  claim as railClaim,
  counts as railCounts,
} from '../../../src/tests/fixtures/review';
import 'cypress-axe';
import { wcagAaScan } from '../../support/axe';
import { nativeEnter } from '../../support/nativeKeyboard';
import {
  setThemePreference,
  stubAccountReads,
  stubDRepSession,
} from '../../support/accountFixtures';

const entityRoot = '/cardano-treasury-funded-entities';
const entityLocales = ['en', 'de', 'ja', 'sw', 'zh', 'vi'];
const entitySuffixes = [
  '',
  '/kijani-labs',
  '/kijani-labs/record',
  '/kijani-labs/edit',
  '/kijani-labs/wallets',
  '/kijani-labs/claim',
  '/kijani-labs/dispute',
];

describe('entity routing infrastructure (#501)', () => {
  for (const locale of entityLocales) {
    it(`${locale}: the profile answers from its lookup (#504)`, () => {
      for (const method of ['GET', 'HEAD']) {
        const at = (slug: string) =>
          cy.request({
            method,
            url: `/${locale}${entityRoot}/${slug}?ref=list`,
            failOnStatusCode: false,
            followRedirect: false,
          });
        at('kijani-labs').its('status').should('equal', 200);
        at('old-kijani').then((response) => {
          expect(response.status).to.equal(308);
          expect(
            new URL(
              String(response.headers.location),
              Cypress.config('baseUrl')!,
            ).pathname,
          ).to.equal(`/${locale}${entityRoot}/kijani-labs`);
        });
        for (const [slug, status, state] of [
          ['nobody', 404, 'not-found'],
          ['broken', 503, 'failed'],
        ] as const)
          at(slug).then((response) => {
            expect(response.status).to.equal(status);
            expect(response.headers['x-robots-tag']).to.contain('noindex');
            if (method === 'GET')
              expect(
                new DOMParser()
                  .parseFromString(response.body, 'text/html')
                  .querySelector(`[data-entity-state="${state}"]`),
              ).not.to.equal(null);
          });
      }
    });
  }
  for (const prefix of ['', ...entityLocales.map((locale) => `/${locale}`)]) {
    it(`${prefix || 'bare'}: permanent redirects preserve every path and query for GET and HEAD`, () => {
      for (const suffix of [
        ...entitySuffixes,
        '/unknown/deep/path',
        '/logo.svg',
      ]) {
        for (const method of ['GET', 'HEAD']) {
          const query =
            '?q=Kijani%20%26%20friends&kind=company&profile=claimed&page=3&q=again';
          cy.request({
            method,
            url: `${prefix}/cardano-funded-entities${suffix}${query}`,
            followRedirect: false,
          }).then((response) => {
            expect(response.status).to.equal(308);
            const location = new URL(
              String(response.headers.location),
              Cypress.config('baseUrl')!,
            );
            expect(location.pathname).to.equal(
              `${prefix}${entityRoot}${suffix}`,
            );
            expect([...location.searchParams]).to.deep.equal([
              ...new URLSearchParams(query),
            ]);
          });
        }
      }
    });
  }
  for (const locale of entityLocales) {
    it(`${locale}: every unbuilt page returns a noindex 404 rather than a placeholder`, () => {
      for (const suffix of [
        ...entitySuffixes.filter(
          (suffix) =>
            suffix !== '' &&
            suffix !== '/kijani-labs' &&
            suffix !== '/kijani-labs/record' &&
            suffix !== '/kijani-labs/edit' &&
            suffix !== '/kijani-labs/wallets' &&
            suffix !== '/kijani-labs/dispute',
        ),
        '/unknown/deep/path',
      ]) {
        for (const method of ['GET', 'HEAD']) {
          cy.request({
            method,
            url: `/${locale}${entityRoot}${suffix}`,
            failOnStatusCode: false,
            followRedirect: false,
          }).then((response) => {
            expect(response.status).to.equal(404);
            if (method === 'GET') {
              const doc = new DOMParser().parseFromString(
                response.body,
                'text/html',
              );
              expect(
                doc
                  .querySelector('meta[name="robots"]')
                  ?.getAttribute('content'),
              ).to.contain('noindex');
              expect(
                doc.querySelector('[data-system-page="not-found"]'),
              ).not.to.equal(null);
            }
          });
        }
      }
    });
  }
  it('renders the shared site not-found page for an unbuilt entity page', () => {
    cy.visit(`/en${entityRoot}/kijani-labs/claim`, { failOnStatusCode: false });
    cy.get('[data-system-page="not-found"]').should('be.visible');
    cy.get('main h1')
      .should('have.length', 1)
      .and('contain.text', 'Page not found');
    cy.get('main').should('not.contain.text', 'Page to build later');
  });
});

describe('entity owner routes (#511)', () => {
  for (const tab of ['edit', 'wallets']) {
    it(`${tab}: signed out sees the profile and band, never a form`, () => {
      cy.visit(`/en${entityRoot}/kijani-labs/${tab}`);
      cy.get('main h1').should('have.text', 'Kijani Labs');
      cy.contains('h2', 'Is this you?').should('be.visible');
      cy.get('nav[aria-label="Entity sections"] a').should('have.length', 2);
      cy.get('main form').should('not.exist');
      // Next streams route metadata after the shell; it may live in the body.
      cy.get('meta[name="robots"]')
        .should('have.attr', 'content')
        .and('contain', 'noindex');
    });
  }
});

const ownClaim = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  state: 'approved',
  email: 'private@example.test',
  submittedAt: '2026-12-01T00:00:00+00:00',
  reviewStartedAt: '2026-12-02T00:00:00+00:00',
  decidedAt: '2026-12-03T00:00:00+00:00',
  reason: 'The address could not be confirmed. <script>not executable</script>',
};
describe('entity ownership band (#511)', () => {
  for (const width of [375, 1280])
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: claimant states, owner tabs, failed recheck and retry`, () => {
        cy.viewport(width, 900);
        stubAccountReads();
        cy.intercept('GET', '**/auth/oauth/providers*', []);
        stubDRepSession();
        // This read is enabled only after restoration has authenticated the session.
        cy.intercept('GET', '**/dreps/my-claimed-profiles', []).as(
          'restoredSession',
        );
        let answer: object = {
          state: 'manager',
          claimPending: false,
          claim: ownClaim,
          managers: [
            {
              name: 'Amina Otieno',
              role: 'Operations lead',
              since: ownClaim.decidedAt,
              you: true,
            },
          ],
          claimWaitingSince: null,
          secondManager: null,
        };
        let failed = false;
        let phase = 'approved';
        cy.intercept('GET', '**/entities/kijani-labs/me', (req) => {
          // Session restoration may make both anonymous and authenticated reads.
          // Alias the state, not the next request left in Cypress's alias queue.
          req.alias = `me-${phase}`;
          req.reply(
            failed
              ? { statusCode: 503, body: {} }
              : { statusCode: 200, body: answer },
          );
        });
        // The manager's Edit details form reads its details (#515).
        cy.intercept('GET', '**/entities/kijani-labs/details', {
          published: [],
          changes: [],
        });
        cy.visit(`/en${entityRoot}/kijani-labs/edit`, {
          onBeforeLoad(win) {
            setThemePreference(win, theme);
          },
        });
        cy.wait('@restoredSession');
        cy.wait('@me-approved');
        cy.contains('h2', 'Your claim was approved').should('be.visible');
        cy.get('nav[aria-label="Entity sections"] a').should('have.length', 4);
        cy.contains('a', 'Link a wallet').should('be.visible');
        cy.injectAxe();
        cy.checkA11y('main', wcagAaScan);
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`entity-ownership-${width}-${theme}`, {
          capture: 'viewport',
        });
        cy.then(() => {
          failed = true;
          phase = 'failed';
        });
        cy.reload();
        cy.wait('@restoredSession');
        cy.wait('@me-failed').its('response.statusCode').should('eq', 503);
        cy.contains('h2', 'Could not check who manages this profile').should(
          'be.visible',
        );
        cy.get('nav[aria-label="Entity sections"] a').should('have.length', 2);
        cy.get('main form').should('not.exist');
        cy.contains('button', 'Try again').focus().should('have.focus');
        cy.document().then((doc) => {
          // Switch the response on the explicit click, even if React replaces the button.
          const recover = (event: Event) => {
            const button = (event.target as Element | null)?.closest('button');
            if (button?.textContent?.trim() !== 'Try again') return;
            failed = false;
            phase = 'not-manager';
            answer = { state: 'managed_by_another', claimPending: false };
            doc.removeEventListener('click', recover, true);
          };
          doc.addEventListener('click', recover, true);
        });
        cy.contains('button', 'Try again', { timeout: 10000 }).click();
        cy.wait('@me-not-manager');
        cy.get('main').should('contain.text', 'You do not manage this profile');
        cy.contains('h2', 'You do not manage this profile').should(
          'be.visible',
        );
        for (const state of ['submitted', 'in_review', 'declined']) {
          cy.then(() => {
            phase = state;
            answer = {
              state: 'claim',
              claimPending: false,
              claim: { ...ownClaim, state },
            };
          });
          cy.reload();
          cy.wait('@restoredSession');
          cy.wait(`@me-${state}`);
          const heading = {
            submitted: 'Your claim was sent',
            in_review: 'Your claim is being checked',
            declined: 'Your claim was declined',
          }[state as 'submitted' | 'in_review' | 'declined'];
          // The private band settles only after session restoration and its re-keyed read.
          cy.contains('h2', heading, { timeout: 10000 }).should('be.visible');
          cy.get('nav[aria-label="Entity sections"] a').should(
            'have.length',
            2,
          );
          cy.get('main form').should('not.exist');
          if (state === 'declined') {
            cy.contains('main p', ownClaim.reason).should('be.visible');
            cy.get('main script').should('not.exist');
          }
        }
      });
    }
});

// The review API by path; the area asks it whether this session is a reviewer (spec 18 section 3).
const reviewClaimId = '854e0ad6-488f-4efb-81f9-41b45bd390d2';
const reviewEntity = {
  id: 'ent_kijani',
  slug: 'kijani-labs',
  name: 'Kijani Labs',
  kind: 'company',
  initials: 'KL',
  logo: null,
  managers: 0,
  domain: 'kijanilabs.example',
};
const reviewClaim = {
  id: reviewClaimId,
  entityId: 'ent_kijani',
  state: 'in_review',
  queueState: 'in_review',
  name: 'Amina Otieno',
  role: 'Operations lead',
  email: 'amina@kijanilabs.example',
  emailConfirmedAt: '2026-12-03T11:42:00Z',
  emailLinkSentAt: null,
  emailLinkExpiresAt: null,
  code: '1694-claim-7Q4K-M2XD',
  publishedCodeUrl: 'https://kijanilabs.example/news/1694-claim',
  note: '',
  stakeKey: 'stake1uxmsp56claimantxxxxxxxxxxxxxx5xe6x',
  submittedAt: '2026-12-03T10:00:00Z',
  reviewStartedAt: '2026-12-05T09:00:00Z',
  reviewStartedBy: 'stake1u8rvqreviewerxxxxxxxxxxxxxxq4lnz',
  decidedAt: null,
  reason: null,
  entity: reviewEntity,
};
const reviewAddresses = [
  '/review',
  '/review/claims',
  `/review/claims/${reviewClaimId}`,
  '/review/disputes',
  '/review/changes',
  '/review/changes/kijani-labs',
  '/review/plutus',
  '/review/ties',
  '/review/entities',
];
const reviewPlutusId = '7d2b6c1e-5a3f-4e8b-9c0d-1f2e3a4b5c6d';
const reviewPlutusHash =
  '5a1f0c3e9b7d2a4f6e8c1b3d5f7a9c2e4b6d8f0a1c3e5b7d9f2a4c6e8b0de2c9';
const reviewPlutus = {
  id: reviewPlutusId,
  entity: {
    id: 'ent_open_ledger',
    name: 'Open Ledger Tools',
    slug: 'open-ledger-tools',
  },
  action: {
    ref: `${reviewPlutusHash}#0`,
    id: 'gov_action1q8wl0vexamplexxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxa7tfz',
    title: 'Treasury withdrawal: Open Ledger Tools, 2027 maintenance',
    stakeAddress: 'stake17q9xk3dexamplexxxxxxxxxxxxxxxxxxxxxxxxxxpl0m4c2',
  },
  transaction: {
    hash: '9c41e2a7d3f5b8c0e2a4f6b8d0c2e4a6f8b0d2c4e6a8f0b2d4c6e8a0f2b4b07d',
    index: 3,
    blockHeight: 11482906,
    blockTime: '2026-12-03T14:08:00Z',
    metadata: {
      '1694': {
        entity: 'ent_open_ledger',
        action: [reviewPlutusHash, 0],
        nonce: '041608b12596a19178d9434cf1a2c4bc',
      },
    },
  },
  script: {
    hash: 'a3f9c0d2e4b6a8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2b441be77',
    version: 'plutusV3',
    size: 2184,
    cbor: '59088501000032323232'.repeat(40),
    explorerUrl:
      'https://preview.cardanoscan.io/transaction/9c41e2a7d3f5b8c0e2a4f6b8d0c2e4a6f8b0d2c4e6a8f0b2d4c6e8a0f2b4b07d',
  },
  issuedAt: '2026-12-02T18:40:00Z',
  foundAt: '2026-12-03T14:08:00Z',
};
function reviewApi(reviewer: boolean) {
  const api = Cypress.expose('backendUrl');
  cy.intercept(`${api}/entity-review/**`, { statusCode: 404, body: {} });
  if (!reviewer) return;
  cy.intercept('GET', `${api}/entity-review/queues`, {
    claims: 0,
    disputes: 2,
    changes: 1,
    plutus: 0,
    total: 3,
  });
  const page = (data: unknown[]) => ({
    data,
    totalItems: data.length,
    currentPage: 1,
    itemsPerPage: 24,
    totalPages: data.length ? 1 : 0,
  });
  cy.intercept('GET', `${api}/entity-review/claims?*`, page([reviewClaim]));
  cy.intercept(
    'GET',
    `${api}/entity-review/claims/${reviewClaimId}`,
    reviewClaim,
  );
  cy.intercept('GET', `${api}/entity-review/disputes?*`, {
    data: [],
    page: 1,
    pageSize: 24,
  });
  cy.intercept('GET', `${api}/entity-review/details?*`, page([]));
  cy.intercept('GET', `${api}/entity-review/plutus`, [reviewPlutus]);
  cy.intercept(
    'GET',
    `${api}/entity-review/plutus/${reviewPlutusId}`,
    reviewPlutus,
  );
  cy.intercept('POST', `${api}/entity-review/**`, () => {
    throw new Error('A review decision was sent');
  });
}

it('holds the left queue navigation and the right decision panel on the item route', () => {
  cy.viewport(1280, 520);
  cy.intercept('GET', '**/auth/session', { statusCode: 401 });
  cy.intercept('GET', '**/entity-review/queues', railCounts);
  cy.intercept('GET', '**/entity-review/claims?*', {
    data: Array.from({ length: 12 }, (_, i) => ({
      ...railClaim,
      id: railClaim.id.slice(0, -2) + String(i).padStart(2, '0'),
    })),
    totalPages: 1,
  }).as('rows');
  cy.intercept('GET', '**/entity-review/claims/' + railClaim.id, {
    body: railClaim,
  });
  cy.visit('/en/review/claims');
  cy.wait('@rows');
  staysInView('nav[aria-label="Review queues"]');
  cy.visit('/en/review/claims/' + railClaim.id);
  staysInView('[data-review-panel]');
  cy.viewport(390, 844);
  cy.get('[data-review-panel]').should('have.css', 'position', 'static');
});

describe('the review area (#615, spec 18 section 3)', () => {
  it('an account off the list gets the site not-found page at every address', () => {
    reviewApi(false);
    for (const address of reviewAddresses) {
      cy.visit(`/en${address}`, { failOnStatusCode: false });
      cy.get('[data-system-page="not-found"]').should('be.visible');
      cy.get('main h1').should('contain.text', 'Page not found');
      // Next streams route metadata after the shell; it may live in the body.
      cy.get('meta[name="robots"]')
        .should('have.attr', 'content')
        .and('contain', 'noindex');
    }
    cy.visit('/en/review/plutus/anything', { failOnStatusCode: false });
    cy.get('[data-system-page="not-found"]').should('be.visible');
  });

  it('/review opens the first queue with something waiting; the old changes address redirects', () => {
    reviewApi(true);
    cy.visit('/en/review');
    cy.location('pathname', { timeout: 10000 }).should(
      'eq',
      '/en/review/disputes',
    );
    cy.contains('main h2', 'No dispute is waiting').should('be.visible');
    cy.visit('/en/entity-review/changes');
    cy.location('pathname').should('eq', '/en/review/changes');
    cy.contains('main h1', 'Changes waiting').should('be.visible');
  });

  for (const width of [375, 1280])
    it(`${width}px: titles and breadcrumbs per queue and item; no header or footer link to the queues`, () => {
      cy.viewport(width, 900);
      reviewApi(true);
      for (const [path, title, crumbs] of [
        ['/review/claims', 'Claims · Review · 1694.io', ['Review', 'Claims']],
        [
          '/review/disputes',
          'Disputes · Review · 1694.io',
          ['Review', 'Disputes'],
        ],
        [
          '/review/changes',
          'Changes waiting · Review · 1694.io',
          ['Review', 'Changes waiting'],
        ],
        [
          '/review/plutus',
          'Plutus scripts · Review · 1694.io',
          ['Review', 'Plutus scripts'],
        ],
        [
          `/review/claims/${reviewClaimId}`,
          'Claim on Kijani Labs · Review · 1694.io',
          ['Review', 'Claims', 'Claim on Kijani Labs'],
        ],
        [
          `/review/plutus/${reviewPlutusId}`,
          'Plutus script: Open Ledger Tools · Review · 1694.io',
          ['Review', 'Plutus scripts', 'Open Ledger Tools'],
        ],
      ] as const) {
        cy.visit(`/en${path}`, {
          onBeforeLoad: (win) => setThemePreference(win, 'light'),
        });
        cy.get('main h1', { timeout: 10000 }).should('be.visible');
        cy.title().should('eq', title);
        cy.get('main nav[aria-label="Breadcrumb"] li')
          .filter(':visible')
          .then(($items) =>
            expect(
              [...$items].map((item) => item.innerText.replace('/', '').trim()),
            ).to.deep.equal(width < 768 ? [...crumbs] : ['Home', ...crumbs]),
          );
      }
      cy.get('header a[href*="/review"], footer a[href*="/review"]').should(
        'not.exist',
      );
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.injectAxe();
      cy.checkA11y('main', wcagAaScan);
    });

  it('keyboard only: decline with no reason lands on the alert, which leads to the field', () => {
    cy.viewport(1280, 900);
    reviewApi(true);
    cy.visit(`/en/review/claims/${reviewClaimId}`);
    cy.contains('main h1', 'Claim on Kijani Labs').should('be.visible');
    cy.get('[role="radio"]').first().focus();
    cy.press(Cypress.Keyboard.Keys.DOWN);
    cy.focused().should('have.attr', 'aria-checked', 'true');
    cy.contains('label', 'Reason (the claimant reads it)').should('be.visible');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('match', 'textarea');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('match', 'button').and('contain.text', 'Save decision');
    nativeEnter();
    cy.focused()
      .should('have.attr', 'data-review-notice', 'danger')
      .and('contain.text', 'Write a reason before you decline');
    cy.press(Cypress.Keyboard.Keys.TAB);
    cy.focused().should('have.text', 'Go to the field');
    nativeEnter();
    cy.focused()
      .should('match', 'textarea')
      .and('have.attr', 'aria-invalid', 'true');
  });

  it('Changes waiting: three changes saved in one request, with the logo measured in the browser', () => {
    cy.viewport(1280, 900);
    reviewApi(true);
    const api = Cypress.expose('backendUrl');
    const change = (
      id: string,
      field: string,
      oldValue: unknown,
      newValue: unknown,
    ) => ({
      id,
      entityId: 'ent_kijani',
      field,
      oldValue,
      newValue,
      submittedAt: '2026-12-04T10:00:00Z',
      state: 'pending',
      decidedAt: null,
      reason: null,
    });
    const ids = [1, 2, 3].map((n) => `0b9b1b0e-1111-4c1a-9a51-00000000000${n}`);
    cy.intercept('GET', `${api}/entity-review/details?*`, {
      data: [
        {
          entity: reviewEntity,
          checkedDomains: ['kijanilabs.example'],
          submittedAt: '2026-12-04T10:00:00Z',
          changes: [
            change(ids[0], 'name', 'Kijani Labs', 'Kijani Labs Ltd'),
            change(
              ids[1],
              'website',
              'https://kijanilabs.example',
              'https://kijani.example',
            ),
            change(ids[2], 'logo', null, {
              light: '/entity-logos/9f1d',
              dark: '/entity-logos/9f1d',
              permission:
                'I have the right to use this logo, and 1694.io may show it.',
            }),
          ],
        },
      ],
      totalItems: 1,
      currentPage: 1,
      itemsPerPage: 100,
      totalPages: 1,
    });
    cy.intercept('GET', `${api}/entity-logos/9f1d`, {
      fixture: 'review-logo.png,null',
      headers: { 'content-type': 'image/png' },
    });
    cy.intercept(
      'POST',
      `${api}/entity-review/details/entities/ent_kijani/decisions`,
      {
        decided: 3,
      },
    ).as('save');
    cy.visit('/en/review/changes/kijani-labs');
    cy.contains('main h1', 'Changes to Kijani Labs', { timeout: 10000 }).should(
      'be.visible',
    );
    cy.get('[data-review-logo-facts]').should(
      'have.text',
      'PNG, 4 × 3 px, 1 KB · “I have the right to use this logo” ticked',
    );
    cy.contains('The new domain is not the one the claim was checked against');
    cy.contains('[data-review-change="name"] label', 'Approve').click();
    cy.contains('[data-review-change="website"] label', 'Refuse').click();
    cy.contains('[data-review-change="logo"] label', 'Approve').click();
    cy.contains('[data-review-panel]', '2 to approve, 1 to refuse');
    cy.get('[data-review-change="website"] textarea').type(
      'Write to us from kijanilabs.example.',
    );
    cy.contains('button', 'Save decisions').click();
    cy.wait('@save')
      .its('request.body')
      .should('deep.equal', {
        changes: [
          { id: ids[0], decision: 'approve' },
          {
            id: ids[1],
            decision: 'refuse',
            reason: 'Write to us from kijanilabs.example.',
          },
          { id: ids[2], decision: 'approve' },
        ],
      });
    cy.contains('Decisions saved').should('be.visible');
    cy.contains('Name and logo show on the profile now and are in the Record.');
    cy.injectAxe();
    cy.checkA11y('main', wcagAaScan);
  });
});
