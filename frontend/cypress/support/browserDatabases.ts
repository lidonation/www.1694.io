// Test isolation clears localStorage but not IndexedDB, so without this the
// settings and draft databases hand one test's state to the next.
beforeEach(() => {
  for (const name of ['1694', 'profile-drafts'])
    cy.wrap(
      new Cypress.Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      }),
      { log: false },
    );
});
