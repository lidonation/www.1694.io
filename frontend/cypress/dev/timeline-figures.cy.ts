export {};
Cypress.config('defaultCommandTimeout', 30000);
const figures = {
  summary: {
    votes: {
      total: 1338,
      yes: 800,
      no: 400,
      abstain: 138,
      withRationale: 900,
      byEpoch: Array.from({ length: 6 }, (_, i) => ({
        epoch: 604 + i,
        count: i * 12,
      })),
    },
    delegationChanges: {
      joined: 12000,
      left: 10000,
      netLovelace: '2000000000',
      fromEpoch: 604,
      toEpoch: 609,
    },
  },
  network: 'preview',
  canonicalDrepId: 'id:drep_always_abstain',
  epoch: 609,
  sourceRevision: '1',
  sourceUpdatedAt: '2026-11-01T00:00:00Z',
  coverage: 'unknown',
};
function stubList() {
  let requests = 0;
  cy.intercept('GET', '**/dreps/drep_always_abstain/activity?*', (req) => {
    requests++;
    const older = req.query.cursor === '608';
    req.reply({
      epochs: [
        {
          epochNo: older ? 608 : 609,
          items: [
            { id: older ? 'older-entry' : 'visible-entry', type: 'delegation' },
          ],
        },
      ],
      nextCursor: older ? null : '608',
      prevCursor: null,
      hasActivity: true,
      matchingEventCount: 21,
      figuresRevision: '1',
    });
  }).as('list');
  return () => requests;
}
for (const width of [375, 1280]) {
  it(`renders and paginates before held figures settle, without figures layout shift at ${width}px`, () => {
    cy.viewport(width, 1000);
    const lists = stubList();
    let figuresRequests = 0;
    let release: () => void;
    cy.intercept(
      'GET',
      '**/dreps/drep_always_abstain/activity/figures',
      (req) => {
        figuresRequests++;
        return new Promise<void>((resolve) => {
          release = () => {
            req.reply(figures);
            resolve();
          };
        });
      },
    ).as('figures');
    cy.visit('/en/dev/timeline-figures');
    cy.wait('@list');
    cy.contains('visible-entry').should('be.visible');
    cy.contains('Loading figures…').should('exist');
    cy.then(() => expect(figuresRequests).to.equal(1));
    cy.contains('button', 'Load older activity').click();
    cy.wait('@list');
    cy.contains('older-entry').should('exist');
    cy.contains('button', 'Change filter').click();
    cy.wait('@list');
    cy.get('div[data-list-ready=filtered]').should('exist');
    cy.contains('button', 'Reading this timeline')
      .click()
      .should('have.attr', 'aria-expanded', 'true');
    cy.contains('Votes, delegations and on-chain profile updates').should(
      'be.visible',
    );
    let height = 0;
    cy.get('section[aria-label="Activity in numbers"]').then(($el) => {
      height = $el[0].getBoundingClientRect().height;
    });
    cy.then(() => {
      expect(lists()).to.equal(3);
      expect(figuresRequests).to.equal(1);
      release();
    });
    cy.wait('@figures');
    cy.contains('Votes cast · 1338').should('exist');
    cy.contains('p', 'Net voting power:')
      .find('[role=img]')
      .should('have.attr', 'aria-label', '₳\u00a02,000.00');
    cy.get('section[aria-label="Activity in numbers"]').then(($el) =>
      expect(
        Math.abs($el[0].getBoundingClientRect().height - height),
      ).to.be.lessThan(1),
    );
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(width),
    );
    cy.screenshot(`timeline-figures-${width}`);
  });
}
it('isolates failure and retry while list, tabs and reading disclosure remain usable', () => {
  cy.viewport(1280, 1000);
  const lists = stubList();
  let requests = 0;
  cy.intercept(
    'GET',
    '**/dreps/drep_always_abstain/activity/figures',
    (req) => {
      requests++;
      req.reply(
        requests === 1
          ? { statusCode: 500, body: { message: 'offline' } }
          : { body: figures },
      );
    },
  ).as('figures');
  cy.visit('/en/dev/timeline-figures');
  cy.wait('@list');
  cy.wait('@figures');
  cy.contains('The figures could not be loaded.').should('be.visible');
  cy.get('nav[aria-label="Profile tabs"] a')
    .first()
    .should('have.attr', 'href', '#profile');
  cy.contains('button', 'Reading this timeline')
    .click()
    .should('have.attr', 'aria-expanded', 'true');
  cy.contains('button', 'Reading this timeline').focus().should('have.focus');
  cy.press(Cypress.Keyboard.Keys.ENTER);
  cy.contains('button', 'Reading this timeline').should(
    'have.attr',
    'aria-expanded',
    'false',
  );
  cy.press(Cypress.Keyboard.Keys.SPACE);
  cy.contains('button', 'Reading this timeline').should(
    'have.attr',
    'aria-expanded',
    'true',
  );
  cy.contains('button', 'Try again').click();
  cy.wait('@figures');
  cy.contains('Votes cast · 1338').should('be.visible');
  cy.contains('The figures could not be loaded.').should('not.exist');
  cy.then(() => {
    expect(lists()).to.equal(1);
    expect(requests).to.equal(2);
  });
});

it('refreshes figures when an older page observes a newer source revision', () => {
  let requests = 0;
  cy.intercept('GET', '**/dreps/drep_always_abstain/activity?*', (req) => {
    const older = req.query.cursor === '608';
    req.reply({
      epochs: [
        {
          epochNo: older ? 608 : 609,
          items: [{ id: older ? 'older-entry' : 'visible-entry' }],
        },
      ],
      nextCursor: older ? null : '608',
      prevCursor: null,
      hasActivity: true,
      matchingEventCount: 21,
      figuresRevision: older ? '2' : '1',
    });
  }).as('list');
  cy.intercept(
    'GET',
    '**/dreps/drep_always_abstain/activity/figures',
    (req) => {
      requests++;
      req.reply({
        ...figures,
        sourceRevision: String(requests),
        summary: {
          ...figures.summary,
          votes: { ...figures.summary.votes, total: requests },
        },
      });
    },
  ).as('figures');
  cy.visit('/en/dev/timeline-figures');
  cy.wait('@list');
  cy.wait('@figures');
  cy.contains('Votes cast · 1').should('exist');
  cy.contains('button', 'Load older activity').click();
  cy.wait('@list');
  cy.wait('@figures');
  cy.contains('older-entry').should('exist');
  cy.contains('Votes cast · 2').should('exist');
  cy.then(() => expect(requests).to.equal(2));
});

for (const width of [375, 1280]) {
  it(`records browser first-list and figures distributions at ${width}px`, () => {
    cy.viewport(width, 1000);
    const samples: Array<{ firstList: number; figures: number }> = [];
    cy.intercept('GET', '**/dreps/drep_always_abstain/activity?*', {
      delay: 80,
      body: {
        epochs: [
          {
            epochNo: 609,
            items: [{ id: 'visible-entry', type: 'delegation' }],
          },
        ],
        nextCursor: null,
        prevCursor: null,
        hasActivity: true,
        matchingEventCount: 1,
        figuresRevision: '1',
      },
    });
    cy.intercept('GET', '**/dreps/drep_always_abstain/activity/figures', {
      delay: 250,
      body: figures,
    });
    for (let sample = 0; sample < 11; sample++) {
      const marks: Partial<{ firstList: number; figures: number }> = {};
      cy.visit('/en/dev/timeline-figures', {
        onBeforeLoad(win) {
          const scheduled = new Set<string>();
          const inspect = () => {
            for (const [key, selector] of [
              ['firstList', '[data-timeline-entry]'],
              ['figures', 'section[aria-label="Activity in numbers"] h4'],
            ] as const) {
              if (
                scheduled.has(key) ||
                !win.document.querySelector(selector)?.getClientRects().length
              )
                continue;
              scheduled.add(key);
              win.requestAnimationFrame(() =>
                win.requestAnimationFrame(() => {
                  marks[key] = win.performance.now();
                }),
              );
            }
          };
          const observer = new win.MutationObserver(inspect);
          observer.observe(win.document, { childList: true, subtree: true });
          win.addEventListener('load', inspect);
        },
      });
      cy.contains('Votes cast · 1338').should('exist');
      cy.contains('p', 'Net voting power:')
        .find('[role=img]')
        .should('have.attr', 'aria-label', '₳\u00a02,000.00');
      cy.wrap(marks).should('have.property', 'figures');
      cy.then(() => {
        expect(marks.firstList).to.be.a('number');
        samples.push(marks as { firstList: number; figures: number });
      });
    }
    cy.then(() => {
      const percentile = (field: 'firstList' | 'figures', p: number) =>
        samples
          .slice(1)
          .map((s) => s[field])
          .sort((a, b) => a - b)[Math.ceil(10 * p) - 1];
      cy.writeFile(`cypress/results/timeline-figures-${width}.json`, {
        width,
        samples,
        firstNavigation: samples[0],
        warm: {
          listP50: percentile('firstList', 0.5),
          listP95: percentile('firstList', 0.95),
          figuresP50: percentile('figures', 0.5),
          figuresP95: percentile('figures', 0.95),
        },
        conditions: {
          browser: Cypress.browser.displayName + ' ' + Cypress.browser.version,
          listDelayMs: 80,
          figuresDelayMs: 250,
          network:
            'loopback, unlimited bandwidth, artificial response delay, no CPU throttle',
          concurrency: 1,
        },
      });
    });
  });
}
