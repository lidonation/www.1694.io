const hydrationError =
  /(?:hydration|hydrat(?:e|ed|ing)|Minified React error #(?:418|419|421|422|423|425)\b)/i;

/**
 * Collects React hydration errors and warnings from a page. Call it in
 * `onBeforeLoad`, before React starts; the returned list fills as they arrive.
 */
export function recordHydrationReports(win: Cypress.AUTWindow): string[] {
  const reports: string[] = [];
  function record(value: unknown) {
    const message = String(value);
    if (hydrationError.test(message)) reports.push(message);
  }
  win.addEventListener('error', (event) =>
    record(event.error ?? event.message),
  );
  for (const method of ['error', 'warn'] as const) {
    const original = win.console[method].bind(win.console);
    Cypress.sinon.stub(win.console, method).callsFake((...args: unknown[]) => {
      args.forEach(record);
      original(...args);
    });
  }
  return reports;
}
