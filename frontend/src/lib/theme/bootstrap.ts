// Kept self-contained so the exact same function can run before React loads.
export function initializeTheme() {
  let preference = 'system';
  try {
    const stored = JSON.parse(
      localStorage.getItem('1694.preferences') || 'null',
    );
    if (
      stored?.v === 1 &&
      (stored.theme === 'light' || stored.theme === 'dark')
    ) {
      preference = stored.theme;
    }
  } catch {}
  let resolved = preference;
  if (preference === 'system') {
    resolved = window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute(
      'content',
      preference === 'system' ? 'light dark' : preference,
    );
}

export const themeInitScript = `(${initializeTheme.toString()})();`;
