import { checkHandoffs } from '../support/phase8Handoffs';

const network = Cypress.expose('network') as 'preview' | 'mainnet';
const profile = `/en/dreps/${Cypress.expose('drep') as string}`;
const pages = [
  { path: '/en', content: 'main h1' },
  { path: '/en/dreps/list', content: 'main h1' },
  { path: '/en/learn/cip-1694', content: '#ongoing-workstreams' },
  { path: `${profile}/timeline`, content: '[data-timeline-hydrated] article' },
  {
    path: `${profile}/votes`,
    content: '[data-votes-hydrated] [data-reference-links] a',
  },
];

for (const { path, content } of pages) {
  it(`${network}: checks external hosts on ${path}`, () => {
    cy.visit(path);
    cy.location('pathname').should('eq', path);
    cy.get(content, { timeout: 15_000 }).first().should('exist');
    cy.document().then((document) => {
      const { hosts, violations } = checkHandoffs(document, network);
      cy.log(`External hosts: ${hosts.join(', ')}`);
      expect(violations, path).to.deep.equal([]);
    });
  });
}
