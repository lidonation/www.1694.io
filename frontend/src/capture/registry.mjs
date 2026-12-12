// A build-only formatter alias uses this registry in Node and in the browser.
const slot = '__1694_WEBLATE_CAPTURE__';
const store = () => (globalThis[slot] ??= new Map());
const text = (value) => {
  if (typeof value === 'string' || typeof value === 'number')
    return String(value);
  if (Array.isArray(value)) return value.map(text).join('');
  if (value && typeof value === 'object') return text(value.props?.children);
  return '';
};
export function record(key, value, locale) {
  if (locale !== 'en') return;
  key = key.replace(/^!\.?/, '');
  const rendered = text(value);
  if (rendered)
    store().set(`${key}\0${rendered}`, { key, text: rendered, locale });
}
export const entries = () => [...store().values()];
export const reset = () => store().clear();
