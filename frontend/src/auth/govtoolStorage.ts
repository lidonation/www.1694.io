export function clearLegacyGovtoolStorage() {
  if (typeof window === 'undefined') return;
  for (const name of ['sessionStorage', 'localStorage'] as const) {
    try {
      for (const key of ['pdfUserJwt', 'pdfUserRefreshToken'])
        window[name].removeItem(key);
    } catch {
      /* Storage can be disabled. */
    }
  }
}
