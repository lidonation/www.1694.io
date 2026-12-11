export {};
const fixture = () => Cypress.expose('pulseFixtureUrl') as string;
const control = (state: object) => cy.request('POST', fixture(), state);
const open = (query = '') => {
  cy.visit('/en/cardano-governance-pulse' + query);
  cy.get('[data-pulse-hydrated=true]').should('exist');
};
const bottom = () => cy.get('.pulse-edge').last().scrollIntoView();
describe('Governance Pulse', () => {
  beforeEach(() => {
    control({ reset: true });
    cy.viewport(1280, 900);
  });
  it('loads twenty pages through observed ends, joins epochs, bounds mounted content, and releases without moving the reader', () => {
    open();
    const more = (remaining: number) => {
      if (!remaining) return;
      bottom();
      cy.get('[data-pulse-cursor]')
        .its('length')
        .then((n) => {
          cy.get('[data-pulse-cursor]', { timeout: 15000 }).should(
            'have.length.greaterThan',
            n,
          );
          more(remaining - 1);
        });
    };
    more(20);
    cy.get('[data-entry-id]').should('have.length.at.most', 240);
    cy.get('[data-released-entry]').should('exist');
    cy.get('[data-epoch-header] h3').then((headings) => {
      const ids = [...headings].map((el) => el.id);
      expect(new Set(ids).size).to.eq(ids.length);
    });
    cy.get('[data-entry-id]')
      .last()
      .focus()
      .then((el) => {
        const top = el[0].getBoundingClientRect().top;
        cy.wait(100).then(() =>
          expect(el[0].getBoundingClientRect().top).to.be.closeTo(top, 1),
        );
      });
    cy.request(fixture()).then(({ body }) => {
      const reads = body.requests.filter(
        (r: { path: string; query: Record<string, string> }) =>
          r.path.endsWith('/misc/activity'),
      );
      expect(reads.length).to.be.greaterThan(20);
      expect(
        reads.every(
          (r: { query: Record<string, string> }) =>
            r.query.groupSmallDelegations === 'true',
        ),
      ).to.eq(true);
    });
  });
  it('releases far-end bodies while the first visible focused entry stays at the same pixel', () => {
    open();
    cy.get('[data-entry-id="note:0"]')
      .focus()
      .then((entry) => {
        const top = entry[0].getBoundingClientRect().top;
        const load = (remaining: number) => {
          if (!remaining) return;
          cy.get('[data-pulse-cursor]')
            .its('length')
            .then((n) => {
              cy.contains('button', 'Load older events').then((button) =>
                button[0].click(),
              );
              cy.get('[data-pulse-cursor]').should(
                'have.length.greaterThan',
                n,
              );
              load(remaining - 1);
            });
        };
        load(11);
        cy.get('[data-released-entry]').should('exist');
        cy.get('[data-entry-id]').should('have.length.at.most', 240);
        cy.get('[data-entry-id="note:0"]')
          .should('be.focused')
          .then((current) =>
            expect(current[0].getBoundingClientRect().top).to.be.closeTo(
              top,
              1,
            ),
          );
      });
  });
  it('restores a shared position and prepends without native scroll anchoring or focus movement', () => {
    open('?at=' + Cypress.expose('pulseAnchor'));
    cy.document().then((doc) => {
      const style = doc.createElement('style');
      style.textContent = '*{overflow-anchor:none!important}';
      doc.head.append(style);
    });
    cy.get('[data-entry-id="note:240"]')
      .should('be.focused')
      .then((entry) => {
        const top = entry[0].getBoundingClientRect().top;
        cy.contains('button', 'Load newer events').then((button) =>
          button[0].click(),
        );
        cy.get('[data-entry-id="note:216"]').should('exist');
        cy.get('[data-entry-id="note:240"]')
          .should('be.focused')
          .then((el) =>
            expect(el[0].getBoundingClientRect().top).to.be.closeTo(top, 1),
          );
      });
    cy.location('search').should('contain', 'at=');
  });
  it('retains the list on a failed end, retries, pauses auto paging and skips to the footer', () => {
    open();
    control({ fail: 'older' });
    bottom();
    cy.contains('Could not load older events.').should('be.visible');
    cy.get('[data-entry-id="note:0"]').should('exist');
    cy.contains('button', 'Try again').click();
    cy.get('[data-entry-id="note:47"]').should('exist');
    cy.contains('button', 'Pause updates').click({ force: true });
    cy.contains('button', 'Skip the feed').click({ force: true });
    cy.get('footer').should('be.focused');
    cy.contains('Paused').should('exist');
  });
  it('holds arrivals while reading and uses one count control to return to latest', () => {
    open();
    cy.get('[data-entry-id="note:10"]').scrollIntoView();
    control({ live: 2 });
    cy.contains('button', '2 new events ↑', { timeout: 20000 }).should(
      'be.visible',
    );
    cy.get('[data-entry-id="note:-1"]').should('not.exist');
    cy.contains('button', '2 new events ↑').filter(':visible').click();
    cy.get('[data-entry-id="note:-2"]').should('exist');
    cy.get('h2').contains('Activity').should('be.focused');
  });
  it('reflows at 375, 768 and 1536 in both themes with reduced motion and captures the states', () => {
    cy.then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Emulation.setEmulatedMedia',
        params: {
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        },
      }),
    );
    for (const width of [375, 768, 1536])
      for (const theme of ['light', 'dark']) {
        cy.viewport(width, 900);
        open();
        cy.window().then((win) =>
          expect(
            win.matchMedia('(prefers-reduced-motion: reduce)').matches,
          ).to.eq(true),
        );
        cy.document().then((doc) => {
          doc.documentElement.dataset.theme = theme;
          doc.documentElement.style.setProperty('scroll-behavior', 'auto');
        });
        cy.document().then((doc) =>
          expect(doc.documentElement.scrollWidth).to.be.at.most(width),
        );
        cy.screenshot(`pulse-${width}-${theme}`, { capture: 'viewport' });
      }
  });
  it('keeps the figures below the bar after 1400px, fits Reading at 900px and gives figures priority in short windows', () => {
    open();
    cy.contains('[data-pulse-figures] h2', 'Epoch 594 so far').should('exist');
    cy.scrollTo(0, 1400);
    cy.get('.pulse-side').then((el) => {
      const aside = el[0].getBoundingClientRect();
      const bar = el[0].ownerDocument
        .querySelector('.pulse-bar')!
        .getBoundingClientRect();
      expect(aside.top).to.be.greaterThan(bar.bottom);
      expect(aside.bottom).to.be.at.most(900);
    });
    cy.viewport(1280, 650);
    cy.get('[data-pulse-figures]').then((el) => {
      expect(el[0].getBoundingClientRect().top).to.be.greaterThan(0);
      expect(el[0].getBoundingClientRect().bottom).to.be.at.most(650);
    });
    cy.screenshot('pulse-figures-short', { capture: 'viewport' });
  });
  it('keeps loading and loaded cards the same height, and recovers a figures failure independently of the feed', () => {
    control({ figuresDelay: 2500 });
    open();
    cy.get('[data-pulse-figures] .type-title-md')
      .first()
      .should('have.text', '—');
    cy.get('.pulse-figure-card').then((cards) => {
      const heights = [...cards].map((c) => c.getBoundingClientRect().height);
      cy.contains('[data-pulse-figures] h2', 'Epoch 594 so far').should(
        'exist',
      );
      cy.get('.pulse-figure-card').then((loaded) => {
        [...loaded].forEach((c, i) =>
          expect(c.getBoundingClientRect().height).to.eq(heights[i]),
        );
      });
    });
    control({ figuresDelay: 0, figuresError: true });
    open();
    cy.contains('Could not load the figures.').should('be.visible');
    cy.get('[data-entry-id="note:0"]').should('exist');
    cy.get('.pulse-figure-card').then((cards) => {
      const heights = [...cards].map((c) => c.getBoundingClientRect().height);
      control({ figuresError: false });
      cy.contains('button', 'Refresh').click();
      cy.contains('[data-pulse-figures] h2', 'Epoch 594 so far').should(
        'exist',
      );
      cy.get('.pulse-figure-card').then((loaded) =>
        [...loaded].forEach((c, i) =>
          expect(c.getBoundingClientRect().height).to.eq(heights[i]),
        ),
      );
    });
  });
  it('reflows three cards without horizontal clipping at 375px with German stress labels and at 768px', () => {
    for (const width of [375, 768]) {
      cy.viewport(width, 900);
      open();
      cy.contains('[data-pulse-figures] h2', 'Epoch 594 so far').should(
        'exist',
      );
      cy.get('.pulse-figure-card h3').then((labels) => {
        ['Abstimmungen', 'Delegationen', 'Notizen'].forEach((text, i) => {
          labels[i].textContent = text;
        });
      });
      cy.get('.pulse-figure-card').then((cards) => {
        const tops = [...cards].map((c) => c.getBoundingClientRect().top);
        expect(Math.max(...tops) - Math.min(...tops)).to.be.lessThan(1);
        [...cards].forEach((c) => {
          const label = c.querySelector('h3')!;
          expect(label.scrollWidth).to.be.at.most(label.clientWidth);
          expect(label.getBoundingClientRect().height).to.be.at.most(
            Number.parseFloat(getComputedStyle(label).lineHeight) + 1,
          );
          expect(c.scrollWidth).to.be.at.most(c.clientWidth);
        });
      });
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(width),
      );
      cy.get('.pulse-side').should('have.css', 'position', 'static');
      cy.screenshot(`pulse-figures-${width}-german-stress`, {
        capture: 'viewport',
      });
    }
  });
});
