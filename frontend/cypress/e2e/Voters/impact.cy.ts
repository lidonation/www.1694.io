import 'cypress-axe';
import {
  impactPage,
  impactRow,
  impactPeriod,
  IMPACT_ADDRESS,
  OTHER_DREP,
} from '../../../src/tests/fixtures/impact';
import { VOTES_DREP } from '../../../src/tests/fixtures/votes';
import type { VoterData } from '../../../types/api';
import { setThemePreference } from '../../support/accountFixtures';
const path = `/en/voters/${IMPACT_ADDRESS}/impact`;
let state = 'ready';
let calls: string[] = [];
function fixture() {
  const data = impactPage();
  if (['never', 'unknown', 'empty', 'pageEnd', 'unknownDrep'].includes(state)) {
    data.data = [];
    data.totalItems = 0;
    data.totalPages = 0;
  }
  if (state === 'long')
    data.data = Array.from({ length: 8 }, (_, i) => impactRow(i + 1));
  if (state === 'never') data.history.state = 'never_delegated';
  if (state === 'unknown') {
    data.history.state = 'unknown';
    data.periods = [];
  }
  if (state === 'null') {
    data.aggregates.byType = null;
    data.aggregates.treasury = null;
  }
  if (state === 'period') data.periods[0].usable = false;
  if (state === 'reference') data.data[0].proposal.title = null;
  if (state === 'stale') {
    data.updatedAt = '2020-01-01T00:00:00Z';
    data.epoch = 595;
  }
  if (state === 'auto') {
    data.current_delegation = {
      kind: 'always_abstain',
      drep_id: 'drep_always_abstain',
      source: 'blockfrost',
    };
    const period = impactPeriod({
      id: 'automatic',
      kind: 'always_abstain',
      drep_id: 'drep_always_abstain',
      drep_name: null,
    });
    const row = impactRow(2);
    row.row_kind = 'counted';
    row.view = null;
    row.vote = 'counted_abstain';
    row.time_voted = null;
    row.delegation_period = period;
    data.periods.unshift(period);
    data.data.unshift(row);
    data.summary.byAutomatic = [
      { kind: 'always_abstain', actions: 4, is_current: true },
    ];
  }
  return data;
}
beforeEach(() => {
  state = 'ready';
  calls = [];
  const backend = Cypress.expose('backendUrl') as string;
  cy.intercept('GET', `${backend}/auth/session`, { statusCode: 401, body: {} });
  const voter: VoterData = {
    address: IMPACT_ADDRESS,
    stake_address: IMPACT_ADDRESS,
    drep_id: VOTES_DREP,
    total_stake: 2960000,
    isDelegated: true,
    history_available: true,
    current_delegation: {
      kind: 'drep',
      drep_id: VOTES_DREP,
      source: 'blockfrost',
    },
    delegationHistory: [
      {
        drep_id: VOTES_DREP,
        drep_name: 'Ada Lovelace',
        has_script: false,
        is_current: true,
      },
    ],
  };
  cy.intercept('GET', `${backend}/voters/${IMPACT_ADDRESS}`, { body: voter });
  cy.intercept('GET', `${backend}/epochs/latest/parameters`, { epoch: 600 });
  cy.intercept(
    'GET',
    `${backend}/voters/${IMPACT_ADDRESS}/governance-actions*`,
    (req) => {
      calls.push(req.url);
      const params = new URL(req.url).searchParams;
      if (state === 'failed') return req.reply({ statusCode: 503, body: {} });
      const data = fixture();
      if (params.get('drep')) {
        data.data = data.data.filter((row) => row.row_kind === 'cast');
        data.summary.byDrep = [data.summary.byDrep[0]];
        data.summary.dreps = 1;
      }
      data.currentPage = Number(params.get('page') || 1);
      req.reply({
        statusCode: 200,
        body: data,
        delay: state === 'loading' ? 30000 : 0,
      });
    },
  ).as('impact');
});
for (const width of [320, 375, 768, 1024, 1280, 1536])
  for (const theme of ['light', 'dark']) {
    it(`reflows and aligns at ${width}px ${theme}`, () => {
      cy.viewport(width, 1000);
      cy.visit(path, { onBeforeLoad: (win) => setThemePreference(win, theme) });
      cy.wait('@impact');
      cy.contains('h3', 'Votes this delegation counted in').should(
        'be.visible',
      );
      cy.get('nav[aria-label="Voter navigation"] a')
        .last()
        .should('have.attr', 'aria-current', 'page');
      cy.get('[data-impact-main] article').should('have.length', 1);
      cy.document().then((doc) => {
        expect(doc.documentElement.scrollWidth).to.be.at.most(width);
        const type = doc
          .querySelector('.impact-types')!
          .getBoundingClientRect();
        const by = doc
          .querySelector('.impact-by-drep')!
          .getBoundingClientRect();
        if (width >= 1024)
          expect(Math.abs(type.top - by.top)).to.be.lessThan(2);
        else expect(type.top).to.be.greaterThan(by.top);
        const typeRow = doc.querySelector('.impact-type-row')!;
        if (type.width < 600)
          expect(
            typeRow.children[1].getBoundingClientRect().top,
          ).to.be.greaterThan(typeRow.children[0].getBoundingClientRect().top);
      });
      cy.injectAxe();
      cy.checkA11y('main');
      cy.screenshot(`impact-${width}-${theme}`, { capture: 'fullPage' });
    });
  }
it('holds the Impact rail as votes scroll and releases it on mobile', () => {
  state = 'long';
  cy.viewport(1280, 640);
  cy.visit(path);
  cy.wait('@impact');
  cy.get('[data-impact-main] article').should('have.length', 8);
  const rail = '[data-impact-side]';
  cy.get(rail).then(($rail) => {
    const win = $rail[0].ownerDocument.defaultView!;
    const start = win.scrollY + $rail[0].getBoundingClientRect().top;
    for (const distance of [200, 600]) {
      cy.scrollTo(0, start + distance);
      cy.get(rail).should(([el]) => {
        const box = el.getBoundingClientRect();
        expect(box.top).to.be.closeTo(24, 1);
        expect(box.bottom).to.be.at.most(win.innerHeight);
      });
    }
  });
  cy.get(rail).scrollTo('bottom', { ensureScrollable: false });
  cy.get('.impact-sources').should('be.visible');
  cy.viewport(390, 844);
  cy.get(rail).should('have.css', 'position', 'static');
  cy.get(rail).should('have.css', 'display', 'contents');
});

it('filter resets page, survives reload and back, and By DRep keeps all DReps', () => {
  cy.visit(`${path}?page=3&keep=yes`);
  cy.wait('@impact');
  cy.get('[role="combobox"]').click();
  cy.contains('[role="option"]', OTHER_DREP).click();
  cy.location('search')
    .should('include', `drep=${OTHER_DREP}`)
    .and('not.include', 'page=');
  cy.contains('.impact-by-drep', OTHER_DREP).should('be.visible');
  cy.contains('.impact-by-drep', 'Ada Lovelace').should('be.visible');
  cy.reload();
  cy.location('search').should('include', `drep=${OTHER_DREP}`);
  cy.contains('Votes this delegation counted in').should('be.visible');
  cy.go('back');
  cy.location('search').should('include', 'page=3');
});
it('bubble opens by keyboard below whole title row; Escape returns focus', () => {
  cy.viewport(375, 1000);
  cy.visit(path);
  cy.wait('@impact');
  cy.get('button[aria-label="About treasury withdrawals that passed"]')
    .scrollIntoView()
    .focus()
    .should('have.focus');
  cy.then(async () => {
    // Native key events exercise the button's default activation, unlike .type.
    for (const type of ['keyDown', 'keyUp'])
      await Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchKeyEvent',
        params: {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          ...(type === 'keyDown' ? { text: '\r' } : {}),
        },
      });
  });
  cy.get('[role="dialog"]')
    .should('be.visible')
    .then(($dialog) => {
      const title = $dialog[0].ownerDocument
        .querySelector('.impact-treasury h3')!
        .getBoundingClientRect();
      expect($dialog[0].getBoundingClientRect().top).to.be.greaterThan(
        title.bottom,
      );
    });
  cy.press(Cypress.Keyboard.Keys.ESC);
  cy.get('button[aria-label="About treasury withdrawals that passed"]').should(
    'have.focus',
  );
});
it('loading includes sidebar and keeps all three titles without figures', () => {
  state = 'loading';
  cy.visit(path);
  cy.get('.impact-by-drep[aria-busy="true"]').should('be.visible');
  cy.get('[data-impact-vote-placeholder]').should('have.length', 3);
  cy.contains('37 votes').should('not.exist');
});
it('null aggregates do not suppress the votes', () => {
  state = 'null';
  cy.visit(path);
  cy.wait('@impact');
  cy.contains('.impact-types', 'Not available right now').should('be.visible');
  cy.get('article').should('have.length', 1);
  cy.get('.impact-types [role="table"]').should('not.exist');
});
it('automatic row is undated, has no caster or rationale, and DRep filter hides it', () => {
  state = 'auto';
  cy.visit(path);
  cy.wait('@impact');
  cy.contains('article', 'Counted as Abstain').within(() => {
    cy.contains('nobody cast this vote').should('be.visible');
    cy.get('a[href*="/dreps/"]').should('not.exist');
  });
  cy.get('.impact-types').should('not.exist');
  cy.get('[role="combobox"]').click();
  cy.contains('[role="option"]', 'Ada Lovelace').click();
  cy.contains('Counted as Abstain').should('not.exist');
});
it('initial failure retries, while refresh failure retains stale content', () => {
  state = 'failed';
  cy.visit(path);
  cy.contains('We could not load the votes for this address').should(
    'be.visible',
  );
  cy.then(() => {
    state = 'stale';
  });
  cy.contains('button', 'Try again').click();
  cy.contains('article', 'Governance action').should('be.visible');
  cy.then(() => {
    state = 'failed';
  });
  cy.contains('button', 'Check again').click();
  cy.contains('The record could not be refreshed').should('be.visible');
  cy.get('article').should('have.length', 1);
  cy.then(() => {
    state = 'ready';
  });
  cy.contains('button', 'Check again').click();
  cy.contains('The record could not be refreshed').should('not.exist');
});
it('bad DRep and past-end recovery preserve the intended URL state', () => {
  cy.visit(`${path}?drep=unknown&page=999`);
  cy.contains('This DRep is not in this address’s record').should('be.visible');
  cy.contains('button', 'Show all DReps').click();
  cy.location('search').should('eq', '');
  cy.then(() => {
    state = 'pageEnd';
  });
  cy.visit(`${path}?drep=${VOTES_DREP}&page=999`);
  cy.contains('This page is past the end').should('be.visible');
  cy.contains('button', 'Go to the first page').click();
  cy.location('search')
    .should('include', `drep=${VOTES_DREP}`)
    .and('not.include', 'page=');
});
for (const [scenario, text] of [
  ['never', 'This address has never delegated'],
  ['unknown', 'No delegation on record for this address'],
  ['empty', 'No votes counted yet'],
  ['period', 'Dates unconfirmed'],
  ['reference', 'Some action titles are unavailable'],
]) {
  it(`distinguishes ${scenario}`, () => {
    state = scenario;
    cy.visit(path);
    cy.contains(text).should('be.visible');
  });
}
