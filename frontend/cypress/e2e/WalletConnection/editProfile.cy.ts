import 'cypress-axe';
import {
  fixtureDRep,
  fixtureStake,
  setThemePreference,
  stubDRepSession,
} from '../../support/accountFixtures';
import { PROFILE_LIMITS } from '../../../src/tests/fixtures/profileLimits';
const api = () => Cypress.expose('backendUrl');
function setup(theme = 'light') {
  cy.intercept('GET', `${api()}/**`, []);
  stubDRepSession();
  cy.intercept('GET', `${api()}/dreps/metadata/limits`, PROFILE_LIMITS);
  cy.intercept('GET', `${api()}/dreps/*/is-registered`, { registered: true });
  cy.intercept('GET', `${api()}/dreps/*/voter`, {
    drep_id: 1,
    type: 'drep',
    metadata: {
      hash: 'published-hash',
      json_metadata: {
        body: {
          givenName: 'Ada Lovelace',
          objectives: 'Make governance understandable',
          motivations: 'Participation',
          qualifications: 'Community work',
          references: [{ label: 'Website', uri: 'https://example.org' }],
        },
      },
    },
  });
  return (win: Cypress.AUTWindow) => {
    win.indexedDB.deleteDatabase('profile-drafts');
    win.localStorage.setItem(
      `account-draft:0:${fixtureStake}:drep_id_claim_data`,
      JSON.stringify(fixtureDRep),
    );
    setThemePreference(win, theme);
  };
}
const edit = '/en/dreps/workflow/profile/update/step1';
const name = () => cy.get('#profileName', { timeout: 10000 });
const home = () => cy.get('header a[href="/en"]').first();
describe('Unified profile editor, isolated API', () => {
  for (const width of [320, 375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`details, links, errors, and leave protection at ${width} in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit(edit, { onBeforeLoad: setup(theme) });
        name().should('have.value', 'Ada Lovelace');
        cy.get('form').should('contain.text', 'Links');
        if (width === 1536)
          cy.get('#profile_form').should((el) =>
            expect(el[0].getBoundingClientRect().width).to.be.at.most(720),
          );
        cy.get('#paymentAddress').should('have.value', '');
        cy.get('[aria-label="Profile progress"] li').should('have.length', 2);
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.injectAxe();
        cy.checkA11y('#profile_form');
        cy.screenshot(`edit-profile-${width}-${theme}`, {
          capture: 'fullPage',
        });
        name().clear().type('   ');
        cy.contains('button', 'Review changes').click();
        cy.get('[role="alert"][aria-labelledby="profile-errors-title"]').should(
          'be.focused',
        );
        cy.contains('a', 'Profile name is required').click();
        name().should('be.focused');
        name().clear().type('Ada draft');
        home().click();
        cy.get('[role="alertdialog"]').should('be.visible');
        cy.contains('button', 'Keep editing').click();
        name().should('have.value', 'Ada draft');
        cy.contains('button', 'Save draft').click();
        cy.get('[aria-label="Draft status"]').should(
          'contain.text',
          'Saved at',
        );
        home().click();
        cy.location('pathname').should('eq', '/en');
      });
    }
  it('legacy links deep link focuses Links; latest values survive Review and Back', () => {
    cy.viewport(1280, 900);
    cy.visit('/en/dreps/workflow/profile/update/step3', {
      onBeforeLoad: setup(),
    });
    cy.location('pathname').should('eq', edit);
    cy.get('#profile-links').should('be.focused');
    cy.contains('button', 'Add link').click();
    cy.get('[id="references.1.label"]').type('Website');
    cy.get('[id="references.1.uri"]').type('ipfs://bafyexample/profile');
    name().clear().type('Latest name');
    cy.contains('button', 'Review changes').click();
    cy.location('pathname').should('include', '/step4');
    cy.go('back');
    name().should('have.value', 'Latest name');
    cy.get('[id="references.1.uri"]').should(
      'have.value',
      'ipfs://bafyexample/profile',
    );
    cy.contains('button', 'Discard draft').click();
    cy.contains('button', 'Discard saved draft').click();
    name().should('have.value', 'Ada Lovelace');
  });
  it('a German legacy URL retains its locale and translated controls', () => {
    cy.visit('/de/dreps/workflow/profile/update/step3', {
      onBeforeLoad: setup(),
    });
    cy.location('pathname').should(
      'eq',
      '/de/dreps/workflow/profile/update/step1',
    );
    cy.get('#profileName').should('have.value', 'Ada Lovelace');
    cy.contains('h1', 'Profil bearbeiten').should('be.visible');
    cy.contains('button', 'Änderungen prüfen').should('exist');
    cy.get('nav[aria-label="Breadcrumb"] a[href="/de/dreps"]').should('exist');
  });
  it('ownership failure never mounts an editor', () => {
    const onBeforeLoad = setup();
    cy.intercept('GET', `${api()}/dreps/verify-ownership*`, {
      result: false,
      signatures: [],
    });
    cy.intercept('GET', `${api()}/dreps/my-claimed-profiles`, []);
    cy.intercept('GET', `${api()}/dreps/*/claimed-profiles`, []);
    cy.visit(edit, { onBeforeLoad });
    cy.contains('h1', 'You cannot edit this profile', {
      timeout: 10000,
    }).should('be.visible');
    cy.get('#profile_form').should('not.exist');
  });
});

describe('Advanced metadata and JSON-LD', () => {
  for (const width of [320, 375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`round trip and validation at ${width} in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit(edit, { onBeforeLoad: setup(theme) });
        name().should('have.value', 'Ada Lovelace');
        cy.get('#advanced-metadata').should('not.have.attr', 'open');
        cy.get('#advanced-metadata summary').click();
        cy.contains('Anything here is published and can be copied').should(
          'be.visible',
        );
        name().clear().type('Form name');
        cy.contains('button', 'Edit as JSON-LD').click();
        cy.get('#profile_form').should('not.be.visible');
        cy.get('#profile-jsonld')
          .should('be.focused')
          .invoke('val')
          .then((text) => {
            const document = JSON.parse(String(text));
            expect(document.body.givenName).to.eq('Form name');
            document.body.givenName = {
              '@value': 'Raw name',
              '@language': 'en',
            };
            document.body.bio = 'Advanced biography';
            document.body.extension = {
              x: [false, null, 42, { '@value': 'kept' }],
            };
            // Use the native setter so React's controlled value follows the event.
            cy.get('#profile-jsonld').then(($input) => {
              const input = $input[0] as HTMLTextAreaElement;
              const setter = Object.getOwnPropertyDescriptor(
                input.ownerDocument.defaultView!.HTMLTextAreaElement.prototype,
                'value',
              )!.set!;
              setter.call(input, JSON.stringify(document));
              input.dispatchEvent(
                new input.ownerDocument.defaultView!.Event('input', {
                  bubbles: true,
                }),
              );
            });
          });
        cy.contains('button', 'Apply JSON-LD changes').click();
        name().should('have.value', 'Raw name');
        cy.get('#extra-0').should('exist');
        cy.contains('button', 'Edit as JSON-LD').click();
        cy.get('#profile-jsonld')
          .clear()
          .type('{\n"body": }', { parseSpecialCharSequences: false });
        cy.contains('button', 'Apply JSON-LD changes').click();
        cy.get('[role="alert"]')
          .should('contain.text', 'line 2')
          .and('be.focused');
        cy.injectAxe();
        cy.checkA11y('main');
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`advanced-jsonld-${width}-${theme}`, {
          capture: 'fullPage',
        });
        cy.contains('button', 'Cancel JSON-LD editing').click();
        cy.contains('button', 'Save draft').click();
        cy.get('[aria-label="Draft status"]').should(
          'contain.text',
          'Saved at',
        );
        cy.reload();
        name().should('have.value', 'Raw name');
        cy.get('#advanced-metadata summary').click();
        cy.contains('button', 'Edit as JSON-LD').click();
        cy.get('#profile-jsonld')
          .invoke('val')
          .then((text) => {
            const document = JSON.parse(String(text));
            expect(document.body.extension).to.deep.eq({
              x: [false, null, 42, { '@value': 'kept' }],
            });
            expect(document.body.givenName).to.deep.eq({
              '@value': 'Raw name',
              '@language': 'en',
            });
          });
      });
    }
});

describe('Review and publish, isolated API', () => {
  for (const width of [320, 375, 768, 1024, 1280, 1536])
    for (const theme of ['light', 'dark']) {
      it(`readable changes and consequences at ${width} in ${theme}`, () => {
        cy.viewport(width, 900);
        cy.visit(edit, { onBeforeLoad: setup(theme) });
        cy.get('#objectives')
          .clear()
          .type('Clear decisions and open participation');
        cy.contains('button', 'Review changes').click();
        cy.contains('h2', 'Changes to your profile').should('be.visible');
        if (width === 1536)
          cy.get('section[aria-labelledby=profile-review-title]').should(
            (el) => {
              const style = getComputedStyle(el[0]);
              expect(
                el[0].clientWidth -
                  parseFloat(style.paddingLeft) -
                  parseFloat(style.paddingRight),
              ).to.be.at.most(720);
            },
          );
        cy.contains('p', 'Make governance understandable').should('be.visible');
        cy.contains('p', 'Clear decisions and open participation').should(
          'be.visible',
        );
        cy.contains('li', 'Name — unchanged').should('be.visible');
        cy.contains('h2', 'What publishing means').should('be.visible');
        cy.contains('button', 'Continue').should('have.length', 1);
        cy.document().should((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.injectAxe();
        cy.checkA11y('section[aria-labelledby="profile-review-title"]');
        cy.screenshot(`review-profile-${width}-${theme}`, {
          capture: 'fullPage',
        });
        cy.contains('a', 'Back to editing').click();
        cy.get('#objectives').should(
          'have.value',
          'Clear decisions and open participation',
        );
      });
    }
  it('unchanged Edit has no publishing action or success navigation', () => {
    cy.visit(edit, { onBeforeLoad: setup() });
    name().should('have.value', 'Ada Lovelace');
    cy.contains('button', 'Review changes').click();
    cy.contains('h2', 'No changes to publish').should('be.visible');
    cy.contains('button', 'Continue').should('not.exist');
    cy.contains('a', 'Back to profile').should('exist');
    cy.location('pathname').should('include', '/step4');
  });
  it('Review without a matching draft returns to Edit', () => {
    cy.visit('/en/dreps/workflow/profile/update/step4', {
      onBeforeLoad: setup(),
    });
    cy.location('pathname').should('eq', edit);
    name().should('have.value', 'Ada Lovelace');
  });
  it('stale anchors block Continue until the current version is explicitly reviewed', () => {
    cy.visit(edit, { onBeforeLoad: setup() });
    name().should('have.value', 'Ada Lovelace');
    cy.get('#objectives').clear().type('My draft objectives');
    cy.intercept('GET', `${api()}/dreps/*/voter`, {
      metadata: {
        hash: 'new-anchor',
        json_metadata: {
          body: {
            givenName: 'Ada Lovelace',
            objectives: 'Someone else changed this',
          },
        },
      },
    });
    cy.contains('button', 'Review changes').click();
    cy.contains('h2', 'This profile changed since you started').should(
      'be.visible',
    );
    cy.contains('button', 'Continue').should('not.exist');
    cy.contains('p', 'Someone else changed this').should('be.visible');
    cy.contains('button', 'Review against current details').click();
    cy.contains('h2', 'This profile changed since you started').should(
      'not.exist',
    );
    cy.contains('button', 'Continue').should('exist');
  });
  it('contact changes are public and Advanced returns with the draft intact', () => {
    cy.visit(edit, { onBeforeLoad: setup() });
    name().should('have.value', 'Ada Lovelace');
    cy.get('#advanced-metadata > summary').click();
    cy.get('#profileEmail').type('ada@example.org');
    cy.contains('button', 'Review changes').click();
    cy.contains('dt', 'Email').should('be.visible');
    cy.contains('p', 'ada@example.org').should('be.visible');
    cy.contains('a', 'Open Advanced in Edit').click();
    cy.get('#advanced-metadata').should('have.attr', 'open');
    cy.get('#advanced-metadata').should('be.focused');
    cy.get('#profileEmail').should('have.value', 'ada@example.org');
  });
  it('keeps recovery controls inside the viewport when the profile check fails', () => {
    cy.viewport(320, 900);
    cy.visit(edit, { onBeforeLoad: setup() });
    name().should('have.value', 'Ada Lovelace').clear().type('Saved edit');
    cy.intercept('GET', `${api()}/dreps/*/voter`, { statusCode: 503 });
    cy.contains('button', 'Review changes').click();
    cy.contains('h1', 'Could not check the published profile').should(
      'be.visible',
    );
    for (const [selector, label] of [
      ['button', 'Try again'],
      ['a', 'Back to editing'],
    ]) {
      cy.contains(selector, label).should(($control) => {
        const box = $control[0].getBoundingClientRect();
        expect(box.left).to.be.at.least(0);
        expect(box.right).to.be.at.most(320);
      });
    }
    cy.contains('a', 'Back to editing').click();
    name().should('have.value', 'Saved edit');
  });
  it('Continue opens the dedicated hosting page only after review, never a success page', () => {
    cy.visit(edit, { onBeforeLoad: setup() });
    name().should('have.value', 'Ada Lovelace');
    cy.get('#objectives').clear().type('Reviewed values');
    cy.contains('button', 'Review changes').click();
    cy.contains('h2', 'Changes to your profile').should('be.visible');
    cy.get('[role="dialog"]').should('not.exist');
    cy.contains('button', 'Continue').click();
    cy.location('pathname').should('include', '/update/hosting');
    cy.contains('h1', 'Where to host the metadata').should('be.focused');
    cy.get('[role="dialog"]').should('not.exist');
    cy.contains('button', 'Continue to signing').should('be.disabled');
    cy.contains('a', 'Back to review').click();
    cy.contains('p', 'Reviewed values').should('be.visible');
    cy.location('pathname').should('include', '/step4');
  });
});

// Stop at the hosting handoff: these fixtures cannot prove wallet signing.
describe('Owner journey to hosting (#318)', () => {
  for (const choice of ['IPFS', 'self-hosted']) {
    it(`edits, saves locally, reviews and prepares ${choice} without sending a transaction`, () => {
      const requests: string[] = [];
      cy.intercept({ url: `${api()}/**`, middleware: true }, (request) => {
        if (request.method !== 'GET' && request.method !== 'OPTIONS')
          requests.push(`${request.method} ${new URL(request.url).pathname}`);
      });
      cy.visit(edit, { onBeforeLoad: setup() });
      name().should('have.value', 'Ada Lovelace').clear().type('Ada reviewed');
      cy.contains('button', 'Save draft').click();
      cy.get('[aria-label="Draft status"]').should('contain.text', 'Saved at');
      cy.then(() =>
        expect(requests, 'Save draft sends no mutation').to.deep.eq([]),
      );
      cy.contains('button', 'Review changes').click();
      cy.contains('h2', 'Changes to your profile').should('be.visible');
      cy.contains('p', 'Ada reviewed').should('be.visible');
      cy.contains('button', 'Continue').click();
      cy.contains('h1', 'Where to host the metadata').should('be.focused');
      cy.contains('button', 'Continue to signing').should('be.disabled');
      if (choice === 'IPFS') {
        cy.intercept('POST', `${api()}/dreps/metadata/save`, (request) => {
          expect(JSON.parse(request.body.metadataText).body.givenName).to.eq(
            'Ada reviewed',
          );
          request.reply({ content: 'bafyFixtureOnly' });
        }).as('prepare');
        cy.contains('button', 'Upload metadata').click();
        cy.contains(
          'dd',
          'https://ipfs.2lovelaces.com/cid/bafyFixtureOnly',
        ).should('be.visible');
      } else {
        cy.contains('label', 'Use my own URL').click();
        cy.contains('button', 'Prepare metadata file').click();
        cy.contains('button', 'Download metadata').should('not.be.disabled');
        cy.intercept('POST', `${api()}/dreps/metadata/validate`, {
          valid: true,
        }).as('prepare');
        cy.get('input[type=url]').type('https://public.example/fixture.jsonld');
        cy.contains('button', 'Check URL').click();
      }
      cy.wait('@prepare');
      cy.contains('button', 'Continue to signing').should('not.be.disabled');
      cy.get('[role="dialog"]').should('not.exist');
      cy.then(() => {
        expect(requests).to.have.length(1);
        expect(requests[0]).to.match(/\/dreps\/metadata\/(save|validate)$/);
      });
      cy.contains('a', 'Back to review').click();
      cy.contains('a', 'Back to editing').click();
      name().should('have.value', 'Ada reviewed');
    });
  }
});
