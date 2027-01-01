import 'cypress-axe';
import en from '../../messages/en.json';
import de from '../../messages/de.json';
import sw from '../../messages/sw.json';
import vi from '../../messages/vi.json';
import ja from '../../messages/ja.json';
import zh from '../../messages/zh.json';
import { PROFILE_LIMITS } from '../../src/tests/fixtures/profileLimits';
import {
  fixtureDRep,
  fixtureStake,
  setThemePreference,
  stubDRepSession,
} from '../support/accountFixtures';

const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const api = () => Cypress.expose('backendUrl');
function fits(width: number) {
  cy.document().should((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(width),
  );
  cy.get('main button:visible').each(($button) => {
    const button = $button[0];
    if (!button.textContent?.trim()) return;
    expect(button.scrollWidth, button.textContent || 'button').to.be.at.most(
      button.clientWidth + 2,
    );
  });
}
const capture = Cypress.expose('weblateCapture') === true;
function picture(name: string) {
  if (capture)
    cy.weblate(
      name.replace(/^317-en-/, 'profile-').replace(/-(375|1280)$/, ''),
    );
  else cy.screenshot(name, { capture: 'fullPage' });
}
for (const [locale, messages] of Object.entries(
  capture ? { en } : { en, de, sw, vi, ja, zh },
)) {
  for (const width of [375, 1280]) {
    it(`${locale} public profile, delegators and voter at ${width}px`, () => {
      cy.viewport(width, 1000);
      // Opt the profile record into the fixture API; support fails unstubbed calls.
      cy.intercept('GET', `${api()}/dreps/*/voter`, (request) =>
        request.continue(),
      );
      cy.intercept('GET', `${api()}/dreps/*/governance-participation`, {
        participation: 41,
        total_actions: 46,
        non_participation: 5,
        rate: 89.13,
        reason: null,
        window: { kind: 'since_registration', registration_epoch: 500 },
      });
      cy.intercept('GET', `${api()}/dreps/*/delegators*`, {
        currentEpoch: 600,
        data: [
          {
            stakeAddress: fixtureStake,
            votingPower: '4218402.11',
            delegationEpoch: 599,
            delegationTime: '2026-03-14T12:00:00Z',
          },
        ],
        currentPage: 1,
        itemsPerPage: 24,
        totalPages: 1,
        totalItems: 1,
      });
      (capture ? cy.weblateVisit : cy.visit)(`/${locale}/dreps/${id}`, {
        onBeforeLoad(win) {
          setThemePreference(win, 'light');
        },
      });
      cy.get('html').should('have.attr', 'lang', locale);
      cy.get('main h1')
        .should('have.text', 'Ada Lovelace')
        .and('have.attr', 'translate', 'no')
        .and('have.attr', 'lang', '');
      cy.title().should('contain', messages.profileFrame.tabs.profile);
      cy.contains('main', messages.profilePublic.provenance).should(
        'be.visible',
      );
      cy.contains('Published biography visible without JavaScript.')
        .closest('[translate="no"]')
        .should('have.attr', 'lang', '');
      fits(width);
      picture(`317-${locale}-profile-${width}`);
      (capture ? cy.weblateVisit : cy.visit)(
        `/${locale}/dreps/${id}/delegators`,
      );
      cy.contains('main', messages.delegators.address).should('be.visible');
      cy.contains(
        'main time:visible',
        new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date('2026-03-14T12:00:00Z')),
      ).should('be.visible');
      fits(width);
      cy.intercept(
        'GET',
        `${api()}/voters/${fixtureStake}/payments-before-governance`,
        { payments: [] },
      );
      cy.intercept('GET', `${api()}/voters/${fixtureStake}`, {
        address: fixtureStake,
        stake_address: fixtureStake,
        total_stake: 2960000,
        drep_id: id,
        isDelegated: true,
        history_available: true,
        current_delegation: { kind: 'drep', drep_id: id, source: 'blockfrost' },
        delegationHistory: [
          {
            drep_id: id,
            drep_name: '山田 Amina Nguyễn',
            is_current: true,
            delegation_epoch: 599,
            timestamp: '2026-03-14T12:00:00Z',
          },
        ],
      });
      (capture ? cy.weblateVisit : cy.visit)(
        `/${locale}/voters/${fixtureStake}`,
      );
      cy.contains('main', messages.voter.liveStake).should('be.visible');
      cy.contains('main span[translate="no"]', '山田 Amina Nguyễn').should(
        'have.attr',
        'lang',
        '',
      );
      cy.title().should('contain', messages.voter.voter);
      fits(width);
      cy.injectAxe();
      cy.checkA11y('main');
      picture(`317-${locale}-voter-${width}`);
    });
    it(`${locale} Edit, Advanced, validation, Review and hosting at ${width}px`, () => {
      cy.viewport(width, 1000);
      cy.intercept('GET', `${api()}/**`, []);
      stubDRepSession();
      cy.intercept('GET', `${api()}/dreps/metadata/limits`, PROFILE_LIMITS);
      cy.intercept('GET', `${api()}/dreps/*/is-registered`, {
        registered: true,
      });
      cy.intercept('GET', `${api()}/dreps/*/voter`, {
        drep_id: 1,
        type: 'drep',
        metadata: {
          hash: 'base',
          json_metadata: {
            body: { givenName: 'Ada', objectives: 'Governance' },
          },
        },
      });
      (capture ? cy.weblateVisit : cy.visit)(
        `/${locale}/dreps/workflow/profile/update/step1`,
        {
          onBeforeLoad(win) {
            win.indexedDB.deleteDatabase('profile-drafts');
            win.localStorage.setItem(
              `account-draft:0:${fixtureStake}:drep_id_claim_data`,
              JSON.stringify(fixtureDRep),
            );
            setThemePreference(win, 'light');
          },
        },
      );
      cy.get('#profileName').should('have.value', 'Ada').clear().type('   ');
      cy.contains('button', messages.profileEdit.review).click();
      cy.contains('a', messages.profileEdit.requiredName)
        .should('be.visible')
        .click();
      cy.get('#profileName').should('be.focused').clear().type('Ada updated');
      cy.contains('summary', messages.profileEdit.advanced).click();
      cy.contains('main', messages.profileMetadata.compatibility).should(
        'be.visible',
      );
      fits(width);
      if (capture) cy.weblate('profile-edit-advanced');
      cy.contains('button', messages.profileEdit.review).click();
      cy.contains('h1', messages.profileReview.title).should('be.visible');
      cy.contains('main', messages.profileReview.public).should('be.visible');
      cy.contains('main', messages.profileReview.hosting).should('be.visible');
      cy.contains('main', messages.profileReview.transaction).should(
        'be.visible',
      );
      fits(width);
      picture(`317-${locale}-review-${width}`);
      cy.contains('button', messages.profileReview.continue).click();
      cy.contains('h1', messages.profileHosting.title).should('be.visible');
      cy.contains('label', messages.profileHosting.self).click();
      cy.contains('button', messages.profileHosting.prepare).click();
      cy.contains('button', messages.profileHosting.download).should(
        'not.be.disabled',
      );
      cy.intercept('POST', `${api()}/dreps/metadata/validate`, {
        valid: false,
        status: 'URL_NOT_FOUND',
      });
      cy.get('input[type=url]').type('https://public.example/profile.jsonld');
      cy.contains('button', messages.profileHosting.check).click();
      cy.contains('main', messages.profileHosting.states.unreachable).should(
        'be.visible',
      );
      cy.contains('button', messages.profileHosting.continue).should(
        'be.disabled',
      );
      fits(width);
      cy.injectAxe();
      cy.checkA11y('main');
      picture(`317-${locale}-hosting-${width}`);
    });
  }
}
