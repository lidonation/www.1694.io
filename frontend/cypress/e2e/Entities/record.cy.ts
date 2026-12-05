import 'cypress-axe';
import record from '../../fixtures/entity-record.json';
import { wcagAaScan } from '../../support/axe';
import { headingViolations } from '../../support/headingHierarchy';
const profile = '/en/cardano-treasury-funded-entities/kijani-labs';
const api = '**/entities/kijani-labs/record?*';

describe('public entity record (#505)', () => {
  beforeEach(() => cy.intercept('GET', api, { body: record }));
  for (const width of [375, 767, 768, 1280]) {
    for (const theme of ['light', 'dark']) {
      it(`${width}px ${theme}: labels, reflow, semantics and axe`, () => {
        cy.viewport(width, 900);
        cy.visit(`${profile}/record`);
        cy.document().then((doc) => {
          doc.documentElement.dataset.theme = theme;
          doc.documentElement.style.colorScheme = theme;
        });
        cy.get('[data-entity-record-state="loaded"]').should('be.visible');
        cy.get('main h1')
          .should('have.length', 1)
          .and('have.text', 'Kijani Labs');
        cy.get('main table').should(
          width < 768 ? 'not.be.visible' : 'be.visible',
        );
        cy.get('main [aria-label="Profile record"] ul').should(
          width < 768 ? 'be.visible' : 'not.be.visible',
        );
        if (width < 768) {
          cy.get('main [aria-label="Profile record"] ul li')
            .first()
            .within(() => {
              cy.get('dt').then(($labels) =>
                expect([...$labels].map((x) => x.textContent)).to.deep.equal([
                  'When',
                  'What changed',
                  'By',
                ]),
              );
              cy.contains('The entity').should('be.visible');
            });
        }
        cy.document().then((doc) => {
          expect(doc.documentElement.scrollWidth).to.be.at.most(width);
          expect(headingViolations(doc.querySelector('main')!)).to.deep.equal(
            [],
          );
          expect(doc.querySelector('main script')).to.equal(null);
        });
        cy.injectAxe();
        cy.checkA11y('main', wcagAaScan);
      });
    }
  }
  it('Profile → Record → Profile works as links', () => {
    cy.visit(profile);
    cy.contains('a', /^Record$/).click();
    cy.location('pathname').should('equal', `${profile}/record`);
    cy.get('[data-entity-record-state="loaded"]').should('be.visible');
    cy.contains('a', /^Profile$/).click();
    cy.location('pathname').should('equal', profile);
    cy.get('[data-entity-section="identity"]').should('be.visible');
  });
  it('loading, failed read, retry, and only-first-entry state', () => {
    cy.intercept('GET', api, { statusCode: 503, delay: 600 }).as('read');
    cy.visit(`${profile}/record`);
    cy.get('[data-entity-record-state="loading"]').should('be.visible');
    cy.wait('@read');
    cy.contains('button', 'Try again').should('be.visible');
    cy.intercept('GET', api, {
      body: { ...record, data: [record.data[1]], totalItems: 1 },
    }).as('retry');
    cy.contains('button', 'Try again').click();
    cy.wait('@retry');
    cy.contains(
      'Nothing has changed since this profile was built from the public record on 2 December 2026.',
    ).should('be.visible');
    cy.get('main table').should('not.exist');
  });
  it('paginates without removing entries or displaying the wrong page', () => {
    const rows = Array.from({ length: 24 }, (_, i) => ({
      ...record.data[0],
      id: String(100 - i),
    }));
    cy.intercept('GET', api, (request) =>
      request.reply({
        body: {
          ...record,
          data: request.query.page === '2' ? [record.data[1]] : rows,
          currentPage: Number(request.query.page),
          totalItems: 25,
          totalPages: 2,
        },
      }),
    ).as('read');
    cy.visit(`${profile}/record`);
    cy.wait('@read');
    cy.get('main table tbody tr').should('have.length', 24);
    cy.contains('button', 'Next').click();
    cy.wait('@read').its('request.query.page').should('equal', '2');
    cy.get('main table tbody tr')
      .should('have.length', 1)
      .and('contain.text', 'Built from the public record');
  });
  for (const locale of ['de', 'ja']) {
    it(`${locale}: narrow translated labels, untranslated reason`, () => {
      cy.viewport(375, 900);
      cy.visit(
        `/${locale}/cardano-treasury-funded-entities/kijani-labs/record`,
      );
      cy.get('[data-entity-record-state="loaded"]').should('be.visible');
      cy.get('main [translate="no"]').should(
        'contain.text',
        record.data[0].reason,
      );
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(375),
      );
    });
  }
  it('every locale: GET and HEAD use the profile lookup, aliases keep the tab', () => {
    for (const locale of ['en', 'de', 'ja', 'sw', 'vi', 'zh']) {
      for (const method of ['GET', 'HEAD']) {
        const at = (slug: string) =>
          cy.request({
            method,
            url: `/${locale}/cardano-treasury-funded-entities/${slug}/record`,
            followRedirect: false,
            failOnStatusCode: false,
          });
        at('kijani-labs').its('status').should('equal', 200);
        at('old-kijani').then((r) => {
          expect(r.status).to.equal(308);
          expect(String(r.headers.location)).to.contain('/kijani-labs/record');
        });
        at('nobody').its('status').should('equal', 404);
        at('broken').its('status').should('equal', 503);
      }
    }
  });
});
