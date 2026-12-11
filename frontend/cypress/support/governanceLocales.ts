import english from '../../messages/en.json';

export const actionBase = '/cardano-governance-actions';
export function resetGovernanceFixtures(controlled = false) {
  if (controlled)
    for (const endpoint of ['list', 'page'])
      cy.request(
        'POST',
        `${Cypress.expose('backendUrl')}/__action-${endpoint}-fixture`,
        {},
      );
  cy.intercept('**/auth/session', { statusCode: 401, body: {} });
  cy.intercept('**/epochs/latest/parameters', { epoch: 670 });
  cy.intercept('**/misc/epochs/first', { no: 0, start_time: 1506203091 });
}
export function noGovernanceOverflow(width: number) {
  cy.document().should((doc) => {
    expect(doc.documentElement.scrollWidth, 'document width').to.be.at.most(
      width + 1,
    );
    for (const element of doc.querySelectorAll(
      'main [role="combobox"], main h1, main h2, main [data-action-source], main [data-reference-labels]',
    )) {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      expect(rect.left, element.textContent ?? '').to.be.at.least(-1);
      expect(rect.right, element.textContent ?? '').to.be.at.most(width + 1);
    }
  });
}
function leaves(value: object): string[] {
  return Object.values(value).flatMap((entry) =>
    typeof entry === 'string' ? [entry] : leaves(entry),
  );
}
const invariants = new Set(['DReps', 'DRep', 'GovTool', '1694.io', 'ada']);
const englishCopy = new Set(
  Object.entries(english)
    .filter(([key]) => key.startsWith('governanceAction'))
    .flatMap(([, value]) => leaves(value))
    .filter(
      (value) =>
        !value.includes('{') && !value.includes('<') && !invariants.has(value),
    ),
);
export function noGovernanceFallback(locale: string) {
  cy.get('main').should((main) => {
    expect(main.text()).not.to.match(/governanceAction[A-Za-z]+\.[A-Za-z]/);
    if (locale === 'en') return;
    const doc = main[0].ownerDocument;
    const walker = doc.createTreeWalker(main[0], NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (
        !parent ||
        parent.closest('[translate="no"], [lang="und"], script, style')
      )
        continue;
      if (!parent.getBoundingClientRect().width) continue;
      const text = node.textContent?.trim() ?? '';
      expect(
        englishCopy.has(text),
        `${locale}: unexpected English UI text "${text}"`,
      ).to.equal(false);
    }
    expect(
      main.find('[lang="en"]').length,
      'English fallback language markers',
    ).to.equal(0);
  });
}
