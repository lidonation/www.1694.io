// Test isolation clears localStorage but not IndexedDB, so without this the
// settings database hands one test's preferences to the next.
beforeEach(() => {
  cy.wrap(
    new Cypress.Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('1694');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    }),
    { log: false },
  );
});
