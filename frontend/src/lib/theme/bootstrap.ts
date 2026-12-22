// Kept self-contained so the exact same function can run before React loads.
export function initializeTheme() {
  let preference = 'system';
  const root = document.documentElement;
  try {
    const stored = JSON.parse(
      localStorage.getItem('1694.preferences') || 'null',
    );
    if (stored?.v === 1) {
      if (stored.theme === 'light' || stored.theme === 'dark')
        preference = stored.theme;
      if (stored.textSize === 'large' || stored.textSize === 'largest')
        root.dataset.textSize = stored.textSize;
      if (stored.reduceMotion === 'on') root.dataset.motion = 'reduce';
    }
  } catch {}
  let resolved = preference;
  if (preference === 'system') {
    resolved = window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute(
      'content',
      preference === 'system' ? 'light dark' : preference,
    );
}

export const themeInitScript = `(${initializeTheme.toString()})();`;
