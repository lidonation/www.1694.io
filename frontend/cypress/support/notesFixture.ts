import {
  fixtureDRep,
  fixtureStake,
  stubDRepSession,
  setThemePreference,
} from './accountFixtures';
import { notesPage } from '../../src/tests/fixtures/profileNotes';
export { fixtureDRep, fixtureStake };
export const sampleNote = {
  id: 7,
  title: 'Maoni ya DRep 日本語',
  content: 'Original authored text, never translated.',
  visibility: 'delegators',
  version: 3,
  createdAt: '2026-07-07T00:00:00.000Z',
  publishedAt: '2026-07-07T00:00:00.000Z',
  editedAt: null,
  author: { drepId: 7, voterId: fixtureDRep },
  tag: ['Governance'],
  links: [],
  uploads: [],
  comments: [{ comments: [] }],
};
export function notesReads() {
  const api = Cypress.expose('backendUrl');
  stubDRepSession();
  cy.intercept('GET', `${api}/auth/oauth/providers*`, []);
  cy.intercept('GET', `${api}/dreps/*/metadata`, {});
  cy.intercept('GET', `${api}/dreps/*/governance-participation`, {
    participation: 41,
    total_actions: 46,
    non_participation: 5,
    rate: 89.13,
    reason: null,
    window: { kind: 'since_registration', registration_epoch: 500 },
  });
  cy.intercept('GET', `${api}/voters/*/delegation`, {});
  cy.intercept('GET', `${api}/misc/stake-addr/*/payment`, []);
  cy.intercept('GET', `${api}/dreps/*/voter`, {
    view: fixtureDRep,
    drep_id: 7,
    drep_name: 'Ada Lovelace',
  });
  cy.intercept('GET', `${api}/notes/7/single*`, sampleNote);
  cy.intercept('GET', `${api}/reactions/7/note`, []);
  cy.intercept('GET', `${api}/comments/7/note*`, {
    comments: [
      {
        id: 11,
        parentId: 7,
        parentEntity: 'note',
        voter: fixtureStake,
        content: 'Original response 日本語',
        createdAt: '2026-11-20T00:00:00.000Z',
        uploads: [],
        reactions: [],
        comments: [],
        identity: { isAuthor: true, claimedProfile: null },
      },
    ],
    total: 1,
    nextOffset: null,
  });
  const page = notesPage(12, 10, '2', 12);
  page.reader = 'owner';
  page.notes[0].title = sampleNote.title;
  cy.intercept('GET', `${api}/notes/drep/7*`, page);
}
export function visitNotes(url: string, capture = false, theme = 'light') {
  let cleared: Promise<void> = Promise.resolve();
  cy.intercept(
    'GET',
    `${Cypress.expose('backendUrl')}/auth/session`,
    (request) =>
      cleared.then(() =>
        request.reply({
          stakeKey: fixtureStake,
          loginMethod: 'cardano_signer',
          expiresAt: '2099-01-01T00:00:00.000Z',
        }),
      ),
  );
  const options = {
    onBeforeLoad(win: Cypress.AUTWindow) {
      cleared = new Promise<void>((resolve, reject) => {
        const deletion = win.indexedDB.deleteDatabase('profile-drafts');
        deletion.onsuccess = () => resolve();
        deletion.onerror = () => reject(deletion.error);
        deletion.onblocked = () =>
          reject(new Error('Fixture draft cleanup is blocked'));
      });
      win.cardano = {};
      setThemePreference(win, theme);
    },
  };
  if (capture) cy.weblateVisit(url, options);
  else cy.visit(url, options);
}
export function noNotesOverflow() {
  cy.document().then((doc) =>
    expect(doc.documentElement.scrollWidth).to.be.at.most(
      doc.documentElement.clientWidth,
    ),
  );
}
