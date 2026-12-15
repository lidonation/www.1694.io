import 'cypress-axe';
import { setThemePreference } from '../support/accountFixtures';
import { headingViolations } from '../support/headingHierarchy';

/**
 * Read-only MBOs & Groups checks against a deployed build (#537), signed out.
 * Spec 15 section 8 journeys by mouse, keyboard alone and at 375 px; reflow at
 * 320 px and 200% zoom; what assistive technology is given; group figures
 * against budget records and the chain; no sample record reachable. Nothing
 * is written and no response is replaced. Observations go to the evidence
 * file; a failing check is a finding about the deployed build.
 */
const directory = '/en/cardano-mbos-groups';
const detail = (slug: string) => `${directory}/${slug}`;
const records = '/en/cardano-governance-proposals';
const slugs = [
  'intersect',
  'pragma',
  'amaru',
  'cardano-builder-dao',
  'alphagrowth',
] as const;
type Mode = 'mouse' | 'keyboard' | 'narrow';
const modes: Mode[] = ['mouse', 'keyboard', 'narrow'];
const koios = 'https://api.koios.rest/api/v1';
// The deployed build's API, set beside CYPRESS_BASE_URL in the config.
const api = () => Cypress.expose('backendUrl') as string;

const observations: Record<string, unknown> = {};
const observe = (key: string, value: unknown) => {
  observations[key] = value;
};
type Step = {
  start: string;
  action: string;
  destination: string;
  focus: string;
  note?: string;
};
const journeys: Record<string, Step[]> = {};

const settled = () =>
  cy
    .get('main [data-skeleton], main [aria-busy=true]', { timeout: 30_000 })
    .should('not.exist');
const open = (path: string, theme = 'light') => {
  cy.visit(path, { onBeforeLoad: (win) => setThemePreference(win, theme) });
  cy.get('main h1', { timeout: 30_000 }).should('be.visible');
  settled();
};
const here = () =>
  cy.location().then(({ pathname, search }) => `${pathname}${search}`);
/** The element that has focus, as assistive technology would name it. */
const focusName = () =>
  cy.document().then((doc) => {
    const el = doc.activeElement as HTMLElement | null;
    if (!el || el === doc.body) return 'body';
    const role = el.getAttribute('role') ?? el.tagName.toLowerCase();
    const name = (
      el.getAttribute('aria-label') ??
      ((el as HTMLInputElement).labels?.[0]?.textContent || el.innerText) ??
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    return `${role}${el.id === 'content' ? '#content' : ''} "${name}"`;
  });
const size = (mode: Mode) =>
  mode === 'narrow' ? cy.viewport(375, 812) : cy.viewport(1280, 900);

/** Tabs forward until the target has focus; fails after `limit` presses. */
function tabTo(target: () => Cypress.Chainable<JQuery>, limit = 120) {
  const step = (left: number): Cypress.Chainable => {
    if (left === 0) throw new Error('target never received focus by Tab');
    return target().then(($t) =>
      cy.document().then((doc) => {
        if ($t[0] === doc.activeElement) return;
        cy.press(Cypress.Keyboard.Keys.TAB);
        return step(left - 1);
      }),
    );
  };
  return step(limit);
}
/**
 * Activates a link or button by the journey's input. Keyboard: Enter on a
 * link, Space on a button (cy.press sends Enter without the text a native
 * button needs to fire click, in any page; Space is an equal activation).
 */
function activate(mode: Mode, target: () => Cypress.Chainable<JQuery>) {
  if (mode === 'keyboard') {
    tabTo(target);
    target().then(($t) =>
      cy.press(
        $t.is('a') ? Cypress.Keyboard.Keys.ENTER : Cypress.Keyboard.Keys.SPACE,
      ),
    );
  } else target().scrollIntoView().click();
}
/** Chooses an option from a ui-sdk select by the journey's input. */
function choose(
  mode: Mode,
  trigger: () => Cypress.Chainable<JQuery>,
  option: string,
) {
  if (mode === 'keyboard') {
    tabTo(trigger);
    cy.press(Cypress.Keyboard.Keys.SPACE);
    trigger().should('have.attr', 'aria-expanded', 'true');
    const next = (left: number): Cypress.Chainable => {
      if (left === 0) throw new Error(`option ${option} never became active`);
      return cy.document().then((doc) => {
        const active = doc.activeElement;
        const id = active?.getAttribute('aria-activedescendant');
        const current = id ? doc.getElementById(id) : active;
        if (current?.textContent?.trim() === option) return;
        cy.press(Cypress.Keyboard.Keys.DOWN);
        return next(left - 1);
      });
    };
    next(12);
    cy.press(Cypress.Keyboard.Keys.ENTER);
  } else {
    trigger().scrollIntoView().click();
    cy.contains('[role="option"]', option).click();
  }
}
function record(
  key: string,
  start: string,
  action: string,
  check: () => void,
  note?: string,
) {
  check();
  // Read focus once the destination has settled, as a reader would meet it.
  settled();
  cy.wait(750);
  here().then((destination) =>
    focusName().then((focus) => {
      (journeys[key] ??= []).push({ start, action, destination, focus, note });
    }),
  );
}
const select = (label: string) => cy.contains('main [role="combobox"]', label);
const mainLink = (href: string) => cy.get(`main a[href="${href}"]`).first();

describe('MBOs & Groups journeys on a deployed build (#537)', () => {
  for (const mode of modes) {
    it(`J1 by ${mode}: footer → directory → MBO filter → PRAGMA → Amaru → budget records`, () => {
      const key = `J1-${mode}`;
      size(mode);
      open('/en');
      activate(mode, () => cy.get(`footer a[href="${directory}"]`));
      record(key, '/en', 'Footer link "MBOs & Groups"', () =>
        cy.location('pathname').should('eq', directory),
      );
      settled();
      choose(mode, () => select('Kind'), 'Member-based organisations');
      record(key, directory, 'Kind → Member-based organisations', () =>
        cy.location('search').should('eq', '?kind=mbo'),
      );
      cy.get('main [role="status"]').should('contain.text', '2 entries');
      cy.focused().should('have.attr', 'role', 'combobox');
      activate(mode, () => mainLink(detail('pragma')));
      record(key, `${directory}?kind=mbo`, 'PRAGMA card link', () =>
        cy.location('pathname').should('eq', detail('pragma')),
      );
      settled();
      activate(mode, () =>
        cy.contains(
          `main a[href="${detail('amaru')}"]`,
          'Related project: Amaru',
        ),
      );
      record(key, detail('pragma'), 'Related project: Amaru', () =>
        cy.location('pathname').should('eq', detail('amaru')),
      );
      settled();
      activate(mode, () => cy.contains('main a', 'View budget records'));
      record(
        key,
        detail('amaru'),
        'View budget records',
        () => {
          cy.location('pathname').should('eq', records);
          cy.location('search').should('match', /^\?group=amaru/);
          cy.contains(
            'main',
            'No source-dated cycle is published for this group yet.',
            {
              timeout: 30_000,
            },
          ).should('be.visible');
        },
        'Dates-unconfirmed panel shown: Amaru has no published cycle on this build.',
      );
    });

    it(`J2 by ${mode}: search "Amaru" → detail → PRAGMA → Back keeps the query`, () => {
      const key = `J2-${mode}`;
      size(mode);
      open(directory);
      if (mode === 'keyboard') tabTo(() => cy.get('main input[type=search]'));
      else cy.get('main input[type=search]').click();
      cy.focused().type('Amaru');
      record(key, directory, 'Type "Amaru" in Search names', () => {
        cy.location('search').should('eq', '?q=Amaru');
        cy.get('main [role="status"]').should('contain.text', '1 entry');
        cy.focused().should('have.attr', 'type', 'search');
      });
      activate(mode, () => cy.get(`main h3 a[href="${detail('amaru')}"]`));
      record(key, `${directory}?q=Amaru`, 'Amaru card link', () =>
        cy.location('pathname').should('eq', detail('amaru')),
      );
      settled();
      activate(mode, () =>
        cy.contains(
          `main a[href="${detail('pragma')}"]`,
          'A project of: PRAGMA',
        ),
      );
      record(key, detail('amaru'), 'A project of: PRAGMA', () =>
        cy.location('pathname').should('eq', detail('pragma')),
      );
      settled();
      cy.go('back');
      record(key, detail('pragma'), 'Browser Back', () =>
        cy.location('pathname').should('eq', detail('amaru')),
      );
      cy.go('back');
      record(key, detail('amaru'), 'Browser Back', () => {
        cy.location('pathname').should('eq', directory);
        cy.location('search').should('eq', '?q=Amaru');
        cy.get('main input[type=search]').should('have.value', 'Amaru');
      });
    });

    it(`J3 by ${mode}: Intersect → cycle → exact budget URL → mandate action`, () => {
      const key = `J3-${mode}`;
      size(mode);
      open(detail('intersect'));
      choose(mode, () => select('Cycle:'), '2025 Cardano Budget · Closed');
      record(key, detail('intersect'), 'Cycle → 2025 Cardano Budget', () =>
        cy.location('search').should('eq', '?cycle=2025-cardano-budget'),
      );
      settled();
      const exact = `${records}?group=intersect&cycle=2025-cardano-budget`;
      mainLink(exact).should('contain.text', 'View budget records');
      activate(mode, () => mainLink(exact));
      record(
        key,
        `${detail('intersect')}?cycle=2025-cardano-budget`,
        'View budget records',
        () => {
          cy.location().should(({ pathname, search }) =>
            expect(`${pathname}${search}`).to.eq(exact),
          );
          cy.contains('main [role="combobox"]', 'Cycle: 2025 Cardano Budget', {
            timeout: 30_000,
          }).should('be.visible');
        },
      );
      open(`${detail('intersect')}?cycle=2025-cardano-budget`);
      activate(mode, () =>
        cy
          .contains('main h2', 'Mandate action')
          .closest('article')
          .find('a')
          .last(),
      );
      record(
        key,
        `${detail('intersect')}?cycle=2025-cardano-budget`,
        'Mandate: View the action (1694.io view)',
        () =>
          cy
            .location('pathname')
            .should('match', /^\/en\/cardano-governance-actions\/gov_action1/),
      );
    });

    it(`J3 by ${mode}: the mandate action follows each governance action view`, () => {
      size(mode);
      const hrefs: Record<string, string[]> = {};
      for (const view of ['1694', 'govtool', 'adastat']) {
        cy.visit(`${detail('intersect')}?cycle=2025-cardano-budget`, {
          onBeforeLoad: (win) =>
            win.localStorage.setItem(
              '1694.preferences',
              JSON.stringify({
                v: 1,
                theme: 'light',
                governanceActionView: view,
              }),
            ),
        });
        settled();
        cy.contains('main h2', 'Mandate action', { timeout: 30_000 })
          .closest('article')
          .find('a')
          .then(($a) => {
            hrefs[view] = [...$a].map((a) => a.getAttribute('href') ?? '');
          });
      }
      cy.then(() => {
        observe(`J3-${mode}-mandateViews`, hrefs);
        expect(hrefs['1694'].join(' ')).to.match(
          /\/en\/cardano-governance-actions\/gov_action1/,
        );
        expect(hrefs.govtool.join(' ')).to.match(/gov\.tools/);
        expect(hrefs.adastat.join(' ')).to.match(/adastat/);
      });
    });

    it(`J4 by ${mode}: DAO and AlphaGrowth → discrepancy or coverage → source link`, () => {
      const key = `J4-${mode}`;
      const j4 = ['cardano-builder-dao', 'alphagrowth'];
      // What each group reports about itself, per the deployed API.
      type Figure = {
        value: string | number;
        mark: string;
        url: string;
        readAt: string;
      };
      const reported: Record<string, Figure[]> = {};
      const missing: Record<string, string[]> = {};
      cy.request(`${api()}/funding-groups`).then(({ body }) => {
        for (const e of body.entries as {
          slug: string;
          reportedFigures: Figure[];
        }[])
          if (j4.includes(e.slug))
            reported[e.slug] = e.reportedFigures.filter(
              ({ mark }) => mark === 'reported',
            );
        expect(reported, 'J4 groups in the API').to.have.all.keys(j4);
      });
      size(mode);
      for (const slug of j4) {
        open(detail(slug));
        const evidence = () =>
          cy.contains('main h2', 'Group funding evidence').closest('section');
        evidence().should('contain.text', 'On-chain coverage is incomplete');
        evidence().then(($section) => {
          const quotes = $section.find('q').toArray();
          expect(quotes).to.have.length(reported[slug].length);
          missing[slug] = [];
          for (const [index, figure] of reported[slug].entries()) {
            const quote = quotes[index];
            const value = String(figure.value);
            if (quote.textContent !== value) missing[slug].push(value);
            const row = Cypress.$(quote).closest('li');
            expect(row.text()).to.contain('Reported figure');
            expect(row.find('a').attr('href')).to.equal(figure.url);
            expect(row.find('time').attr('datetime')).to.equal(figure.readAt);
          }
        });
        cy.get('main').then(($main) => {
          const text = $main[0].innerText;
          observe(`J4-${slug}-claims`, {
            reportedFigures: reported[slug].map(({ value }) => value),
            reportedFiguresMissing: missing[slug],
            coverageShown: /coverage is incomplete/i.test(text),
            payoutClaim: /paid to recipients|distributed to recipients/i.test(
              text,
            ),
            applicationClaim:
              /apply now|applications? (are )?open|submit an application/i.test(
                text,
              ),
          });
          expect(text, 'no invented payout claim').not.to.match(
            /paid to recipients|distributed to recipients/i,
          );
          expect(text, 'no invented application claim').not.to.match(
            /apply now|applications? (are )?open|submit an application/i,
          );
          expect(text).to.match(/coverage is incomplete/i);
        });
        const source = () => evidence().find('a[target=_blank]').first();
        if (mode === 'keyboard') tabTo(source);
        else source().scrollIntoView().focus();
        source().then(($a) =>
          record(
            key,
            detail(slug),
            `Source link "${$a.attr('aria-label')}"`,
            () => {
              expect($a.attr('href')).to.equal(
                reported[slug][0]?.url ??
                  'https://alphagrowth.io/cardano-prime/',
              );
              expect($a.attr('rel') ?? '').to.contain('noopener');
            },
            `Opens ${$a.attr('href')} in a new tab; not followed.`,
          ),
        );
      }
      // Spec 15 section 5: every figure a group reports stays beside the chain
      // figures, so the journey's "source discrepancy" step needs each one on
      // the page. A group reporting none (AlphaGrowth) ends at its coverage.
      cy.then(() =>
        expect(missing, 'reported figures not shown').to.deep.equal({
          'cardano-builder-dao': [],
          alphagrowth: [],
        }),
      );
    });

    it(`J5 by ${mode}: empty search → Reset; invalid slug → directory`, () => {
      const key = `J5-${mode}`;
      size(mode);
      open(directory);
      if (mode === 'keyboard') tabTo(() => cy.get('main input[type=search]'));
      else cy.get('main input[type=search]').click();
      cy.focused().type('zz-no-such-group');
      record(key, directory, 'Search with no match', () => {
        cy.get('main [role="status"]').should('contain.text', '0 entries');
        cy.get('main ul[data-mbo-grid]').should('not.exist');
      });
      activate(mode, () =>
        cy.contains('main button', 'Reset filters').filter(':visible').first(),
      );
      record(key, `${directory}?q=zz-no-such-group`, 'Reset filters', () => {
        cy.location('search').should('eq', '');
        cy.get('main input[type=search]').should('have.value', '');
        cy.get('main [role="status"]').should('contain.text', '5 entries');
      });
      cy.visit(detail('not-a-group'), { failOnStatusCode: false });
      cy.get('[data-system-page="not-found"] h1').should('be.visible');
      activate(mode, () =>
        cy.get(`[data-system-page="not-found"] a[href="${directory}"]`).first(),
      );
      record(
        key,
        detail('not-a-group'),
        'Not-found page link to MBOs & Groups',
        () => cy.location('pathname').should('eq', directory),
      );
    });
  }
});

describe('Reflow at 320 px and 200% zoom (#537)', () => {
  const pages = [
    directory,
    `${directory}?q=zz-no-such-group`,
    ...slugs.map(detail),
    `${detail('intersect')}?cycle=2025-cardano-budget`,
  ];
  // 200% zoom of a 1280 px window lays out 640 CSS px.
  for (const [label, width] of [
    ['320', 320],
    ['zoom200', 640],
  ] as const)
    it(`no horizontal page scroll at ${label}`, () => {
      const result: Record<string, unknown> = {};
      cy.viewport(width, 800);
      for (const path of pages) {
        open(path);
        cy.document().then((doc) => {
          const root = doc.documentElement;
          const offenders = [...doc.querySelectorAll('main *')]
            .filter(
              (el) => el.getBoundingClientRect().right > root.clientWidth + 1,
            )
            .filter((el) => !el.closest('[data-slot="scroll-area"], table'))
            .slice(0, 5)
            .map(
              (el) =>
                `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 40)}"`,
            );
          result[path] = {
            scrollWidth: root.scrollWidth,
            clientWidth: root.clientWidth,
            offenders,
          };
        });
      }
      cy.then(() => {
        observe(`reflow-${label}`, result);
        for (const [path, r] of Object.entries(result) as [
          string,
          { scrollWidth: number; clientWidth: number },
        ][])
          expect(r.scrollWidth, `${path} at ${label}`).to.be.at.most(
            r.clientWidth,
          );
      });
    });

  it('long action IDs and source URLs wrap or stay inside the page at 320 px', () => {
    cy.viewport(320, 800);
    open(detail('intersect'));
    cy.contains('main h2', 'Mandate action')
      .closest('article')
      .then(($s) => {
        const id = [...$s[0].querySelectorAll('*')].find(
          (el) =>
            /gov_action1/.test(el.textContent ?? '') &&
            el.children.length === 0,
        );
        observe('mandateIdShown', id?.textContent);
        expect(id, 'mandate action ID').to.exist;
        expect(id?.getBoundingClientRect().right).to.be.at.most(
          $s[0].ownerDocument.documentElement.clientWidth,
        );
      });
  });
});

describe('What assistive technology is given (#537)', () => {
  const states: [string, string][] = [
    ['directory', directory],
    ['filtered', `${directory}?kind=dao`],
    ['empty', `${directory}?q=zz-no-such-group`],
    ...slugs.map((s) => [s, detail(s)] as [string, string]),
    ['intersect-2025', `${detail('intersect')}?cycle=2025-cardano-budget`],
  ];
  it('one h1 and an ordered outline in every state, including loading and not found', () => {
    const outline: Record<string, string[]> = {};
    for (const [name, path] of states) {
      open(path);
      cy.document().then((doc) => {
        outline[name] = headingViolations(doc);
      });
    }
    cy.visit(detail('not-a-group'), { failOnStatusCode: false });
    cy.get('[data-system-page="not-found"] h1').should('be.visible');
    cy.document().then(
      (doc) => (outline['not-found'] = headingViolations(doc)),
    );
    // The streamed loading fallback, before the content replaces it.
    cy.request(directory).then(({ body }) => {
      const doc = new DOMParser().parseFromString(body, 'text/html');
      const fallback = doc.querySelector('[data-system-page="loading"]');
      outline.loading = fallback
        ? fallback.querySelectorAll('h1').length === 1 &&
          doc.querySelectorAll('main h1').length === 1
          ? []
          : ['Loading fallback must carry exactly one h1']
        : ['no loading fallback in the streamed HTML'];
    });
    cy.then(() => {
      observe('headingViolations', outline);
      for (const [name, errors] of Object.entries(outline))
        expect(errors, name).to.deep.equal([]);
    });
  });

  it('the result count is in one polite live region and changes once per settled search', () => {
    open(directory);
    cy.get('main [role="status"], main [aria-live]').then(($live) => {
      const withCount = [...$live].filter((el) =>
        /\d+ entr/.test(el.textContent ?? ''),
      );
      observe(
        'liveRegions',
        [...$live].map((el) => ({
          role: el.getAttribute('role'),
          live: el.getAttribute('aria-live'),
          label: el.getAttribute('aria-label'),
          text: el.textContent,
        })),
      );
      expect(withCount, 'live regions carrying the count').to.have.length(1);
    });
    const changes: string[] = [];
    cy.get('main [role="status"]')
      .filter(':contains("entr")')
      .then(($s) => {
        new MutationObserver(() =>
          changes.push($s[0].textContent ?? ''),
        ).observe($s[0], {
          childList: true,
          characterData: true,
          subtree: true,
        });
      });
    cy.get('main input[type=search]').type('Am', { delay: 50 });
    cy.location('search').should('eq', '?q=Am');
    cy.get('main [role="status"]').should('contain.text', '1 entry');
    cy.wait(1500);
    cy.then(() => {
      observe('countMutationsWhileTyping', changes);
      expect(new Set(changes).size, 'distinct announcements').to.be.at.most(1);
    });
    cy.focused().should('have.attr', 'type', 'search');
  });

  it('menus and disclosures expose their state; Escape closes and returns focus', () => {
    const states: Record<string, string[]> = {};
    const triggers: [string, () => Cypress.Chainable<JQuery>][] = [
      ['kind select', () => select('Kind')],
      ['role select', () => select('Funding role')],
    ];
    open(directory);
    for (const [name, trigger] of triggers) {
      trigger().should('have.attr', 'aria-expanded', 'false').click();
      trigger().should('have.attr', 'aria-expanded', 'true');
      cy.get('[role="listbox"]').should('be.visible');
      cy.press(Cypress.Keyboard.Keys.ESC);
      trigger().should('have.attr', 'aria-expanded', 'false');
      trigger().then(($t) =>
        cy.focused().should(($f) => expect($f[0]).to.equal($t[0])),
      );
      states[name] = ['false', 'true', 'false (Escape, focus returned)'];
    }
    const sources = () =>
      cy.contains(
        'main button[data-slot="collapsible-trigger"]',
        'Sources for Intersect',
      );
    sources().should('have.attr', 'aria-expanded', 'false').click();
    sources().should('have.attr', 'aria-expanded', 'true');
    sources().click().should('have.attr', 'aria-expanded', 'false');
    states['sources disclosure'] = ['false', 'true', 'false'];
    open(detail('intersect'));
    select('Cycle:').should('have.attr', 'aria-expanded', 'false').click();
    select('Cycle:').should('have.attr', 'aria-expanded', 'true');
    cy.press(Cypress.Keyboard.Keys.ESC);
    select('Cycle:').should('have.attr', 'aria-expanded', 'false');
    select('Cycle:').then(($t) =>
      cy.focused().should(($f) => expect($f[0]).to.equal($t[0])),
    );
    states['cycle select'] = [
      'false',
      'true',
      'false (Escape, focus returned)',
    ];
    cy.then(() => observe('expandedStates', states));
  });

  for (const theme of ['light', 'dark'])
    it(`axe, including contrast, on every MBOs & Groups state in ${theme}`, () => {
      const found: Record<
        string,
        { id: string; impact?: string | null; nodes: number }[]
      > = {};
      for (const [name, path] of states) {
        open(path, theme);
        cy.get('html').should('have.attr', 'data-theme', theme);
        cy.injectAxe();
        cy.checkA11y(
          'main',
          { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
          (violations) => {
            found[name] = violations.map((v) => ({
              id: v.id,
              impact: v.impact,
              nodes: v.nodes.length,
            }));
          },
          true,
        );
      }
      cy.then(() => {
        observe(`axe-${theme}`, found);
        expect(Object.values(found).flat(), 'axe violations').to.deep.equal([]);
      });
    });
});

/** Values a group page shows in its cycle summary, keyed by card heading. */
const summary = (heading: string) =>
  cy.contains('main h2,main h3', heading).then(($h) => {
    const top = $h[0];
    const level = Number(top.tagName.slice(1));
    const all = [
      ...top.ownerDocument.querySelectorAll('main h2,main h3,main h4'),
    ];
    const out: Record<string, string> = {};
    for (const h of all.slice(all.indexOf(top) + 1)) {
      const current = Number(h.tagName.slice(1));
      if (current <= level) break;
      if (current !== level + 1) continue;
      out[(h.textContent ?? '').trim()] = (h.parentElement?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    }
    return out;
  });
const figures = (text: string) => ({
  ada: [...text.matchAll(/₳ ?([\d,]+\.\d\d)/g)].map((m) => m[1]),
  counts: [
    ...text.matchAll(/(\d+) enacted, (\d+) not ratified, (\d+) in voting/g),
  ].map((m) => m.slice(1).join('/')),
});

describe('Group figures against budget records and the chain (#537)', () => {
  // Every action of each cycle, from the 19 November 2026 research the
  // figures were built from (backend/src/funding-groups/data).
  const cycles = [
    [
      'cardano-budget-2026',
      ['b3d452bff7769d7f557ec6b8974760ee6c5e496c276652b654032966621e0ccf'],
      {
        linked: 11,
        enacted: 10,
        notRatified: 1,
        awardedLovelace: '36724179000000',
      },
    ],
    [
      '2025-cardano-budget',
      [
        '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e',
        '3cf29192a0ee1a77985054072edcdb566ac14707730637c4635d8fb6813cb4c9',
        '2c7f900b7ff68f317a7b0e42231d4aed36227660baf2ee9a4be7e880eb977313',
      ],
      {
        linked: 39,
        enacted: 37,
        notRatified: 2,
        awardedLovelace: '270531507000000',
      },
    ],
  ] as const;
  // Lovelace as the page writes ada: grouped, two decimals, never rounded.
  const whole = (lovelace: string) => {
    const n = BigInt(lovelace);
    const ada = (n / BigInt(1_000_000)).toLocaleString('en-US');
    const cents = ((n % BigInt(1_000_000)) / BigInt(10_000))
      .toString()
      .padStart(2, '0');
    return `${ada}.${cents}`;
  };
  for (const [cycle, , expected] of cycles)
    it(`Intersect ${cycle}: the group page and its budget records show the same figures`, () => {
      cy.viewport(1280, 1000);
      open(`${detail('intersect')}?cycle=${cycle}`);
      summary('Cycle summary').then((group) => {
        open(`${records}?group=intersect&cycle=${cycle}`);
        summary('Cycle summary').then((list) => {
          observe(`figures-intersect-${cycle}`, { group, records: list });
          expect(Object.keys(group)).to.deep.equal([
            'Reached the chain',
            'Governance outcome',
            'Awarded and distributed',
            'Returned to treasury',
          ]);
          // Each card reads the same on both pages, word for word.
          expect(group).to.deep.equal(list);
          // And carries the figures Koios gives (next test).
          // The card's figure, then its "No figure from the group" note.
          expect(group['Reached the chain']).to.match(
            new RegExp(`read \\d{1,2} \\w+ \\d{4}${expected.linked}No figure`),
          );
          expect(figures(group['Governance outcome']).counts).to.deep.equal([
            `${expected.enacted}/${expected.notRatified}/0`,
          ]);
          expect(figures(group['Awarded and distributed']).ada).to.include(
            whole(expected.awardedLovelace),
          );
        });
      });
    });

  for (const [cycle, hashes, expected] of cycles)
    it(`Intersect ${cycle}: actions, outcome and awarded match Koios`, () => {
      cy.request(
        `${koios}/proposal_list?proposal_tx_hash=in.(${hashes.join(',')})&select=proposal_tx_hash,proposal_index,enacted_epoch,expired_epoch,dropped_epoch,withdrawal`,
      ).then(({ body }) => {
        const rows = body as {
          enacted_epoch: number | null;
          expired_epoch: number | null;
          dropped_epoch: number | null;
          withdrawal: { amount: string }[] | null;
        }[];
        const enacted = rows.filter((r) => r.enacted_epoch);
        const awarded = enacted
          .flatMap((r) => r.withdrawal ?? [])
          .reduce((s, w) => s + BigInt(w.amount), BigInt(0));
        const chain = {
          linked: rows.length,
          enacted: enacted.length,
          notRatified: rows.filter(
            (r) => !r.enacted_epoch && (r.expired_epoch || r.dropped_epoch),
          ).length,
          awardedLovelace: awarded.toString(),
        };
        observe(`koios-intersect-${cycle}`, chain);
        // The same figures the group page and its budget records show.
        expect(chain).to.deep.equal(expected);
      });
    });

  it('Intersect 2025 Cardano Budget: both returns to the treasury match Koios', () => {
    cy.request('POST', `${koios}/tx_info`, {
      _tx_hashes: [
        'ce63f0c11391080ea89d50f84bd27f13ce56a591ea0cbb6b89ed097e3a4419d4',
        'c1a4d36ec88489fb834bb7d24e34bef518c0ea8901f82a06915f7427edc07555',
      ],
      _inputs: false,
      _metadata: false,
      _assets: false,
      _withdrawals: false,
      _certs: false,
      _scripts: false,
      _bytecode: false,
      _governance: false,
    }).then(({ body }) => {
      const total = (body as { treasury_donation: string }[]).reduce(
        (s, t) => s + BigInt(t.treasury_donation),
        BigInt(0),
      );
      observe('koios-intersect-2025-returned', total.toString());
      expect(total.toString()).to.equal('23063600000000');
    });
  });

  for (const slug of ['amaru', 'cardano-builder-dao', 'alphagrowth'])
    it(`${slug}: no cycle figure is shown on the group page or its budget records`, () => {
      open(detail(slug));
      cy.contains('main h3', 'Cycle dates are not yet confirmed').should(
        'be.visible',
      );
      cy.contains('main h2', 'Cycle figures').should('not.exist');
      cy.get('main')
        .invoke('text')
        .should('not.match', /₳ ?[\d,]+\.\d\d/);
      open(`${records}?group=${slug}`);
      cy.contains(
        'main',
        'No source-dated cycle is published for this group yet.',
        { timeout: 30_000 },
      ).should('be.visible');
      cy.get('main')
        .invoke('text')
        .then((text) => {
          observe(`figures-${slug}`, {
            groupPage: 'none',
            records: figures(text),
          });
          expect(figures(text).ada).to.deep.equal([]);
        });
    });
});

describe('No sample funding record is reachable (#537)', () => {
  it('no DEMO- record or TxPipe sample group in the directory, its search, a guessed address or the API', () => {
    cy.request(`${api()}/funding-groups`).then(({ body }) => {
      const slugsSeen = (body.entries as { slug: string; name: string }[]).map(
        (e) => e.slug,
      );
      observe('apiDirectorySlugs', slugsSeen);
      expect(slugsSeen.sort()).to.deep.equal([...slugs].sort());
      expect(JSON.stringify(body)).not.to.match(/DEMO-/);
    });
    for (const guess of ['txpipe', 'tx-pipe', 'demo'])
      cy.request({
        url: `${api()}/funding-groups/${guess}`,
        failOnStatusCode: false,
      })
        .its('status')
        .should('eq', 404);
    for (const guess of ['txpipe', 'demo-award-01'])
      cy.request({ url: detail(guess), failOnStatusCode: false })
        .its('status')
        .should('eq', 404);
    open(`${directory}?q=TxPipe`);
    cy.get('main [role="status"]').should('contain.text', '0 entries');
    const pages = [
      directory,
      ...slugs.map(detail),
      `${detail('intersect')}?cycle=2025-cardano-budget`,
      ...slugs.map((s) => `${records}?group=${s}`),
    ];
    for (const path of pages) {
      open(path);
      cy.get('body')
        .invoke('text')
        .should('not.match', /DEMO-(AWARD|ZERO|PROPOSAL)/);
    }
    cy.contains('[role="combobox"]', 'Group:').click();
    cy.get('[role="option"]').then(($o) => {
      const groups = [...$o].map((o) => o.textContent?.trim());
      observe('recordsGroupMenu', groups);
      expect(groups.join(' ')).not.to.match(/TxPipe|DEMO/i);
    });
  });
});

after(() => {
  const file = Cypress.expose('evidenceFile') as string | undefined;
  if (file)
    cy.writeFile(file, {
      baseUrl: Cypress.config('baseUrl'),
      recordedAt: new Date().toISOString(),
      browser: `${Cypress.browser.displayName} ${Cypress.browser.version}`,
      journeys,
      observations,
    });
});
