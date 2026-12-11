// An unknown source language must not inherit the interface language.
export function sourceLanguage(value: unknown): string {
  if (!value || typeof value !== 'object' || !('@language' in value)) return '';
  const language = value['@language'];
  if (typeof language !== 'string' || !language.trim()) return '';
  try {
    return Intl.getCanonicalLocales(language.trim())[0] || '';
  } catch {
    return '';
  }
}
