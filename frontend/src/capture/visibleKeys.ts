import type { CaptureEntry } from '../../scripts/weblate/contracts';
const normalize = (text: string) => text.replace(/\s+/gu, ' ').trim();
const wordChar = /[\p{L}\p{N}]/u;
// A short string ("No", "Vote") must not match inside a longer word ("Notes").
function containsPhrase(page: string, phrase: string) {
  if (!phrase) return false;
  for (
    let at = page.indexOf(phrase);
    at !== -1;
    at = page.indexOf(phrase, at + 1)
  ) {
    const before = page[at - 1];
    const after = page[at + phrase.length];
    if (
      (!before || !wordChar.test(before) || !wordChar.test(phrase[0])) &&
      (!after || !wordChar.test(after) || !wordChar.test(phrase.at(-1)!))
    )
      return true;
  }
  return false;
}
export function exposed(element: Element) {
  if (element.closest('[hidden],[aria-hidden="true"],dialog:not([open])'))
    return false;
  const view = element.ownerDocument.defaultView!;
  const rect = element.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0'
    )
      return false;
    if (node !== element && /(auto|scroll|hidden|clip)/.test(style.overflowY)) {
      const clip = node.getBoundingClientRect();
      if (rect.bottom <= clip.top || rect.top >= clip.bottom) return false;
    }
  }
  return true;
}
export function visibleKeys(
  doc: Document,
  records: CaptureEntry[],
  isVisible: (element: Element) => boolean = exposed,
) {
  const content: string[] = [];
  const walker = doc.createTreeWalker(doc.body, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest('script,style,noscript') ||
      !isVisible(parent)
    )
      continue;
    content.push(normalize(node.textContent || ''));
  }
  for (const element of doc.body.querySelectorAll(
    '[aria-label],[aria-labelledby],[aria-describedby],[placeholder],[alt],[title]',
  )) {
    if (!isVisible(element)) continue;
    for (const attr of ['aria-labelledby', 'aria-describedby']) {
      const ids = element.getAttribute(attr)?.split(/\s+/) || [];
      const text = ids
        .map((id) => doc.getElementById(id)?.textContent || '')
        .join(' ');
      if (text) content.push(normalize(text));
    }
    for (const attr of ['aria-label', 'placeholder', 'alt', 'title']) {
      const value = element.getAttribute(attr);
      if (value) content.push(normalize(value));
    }
  }
  // Rich text spans several text nodes. Their combined output remains ordered.
  const page = content.join(' ');
  return [
    ...new Set(
      records
        .filter(
          ({ locale, text }) =>
            locale === 'en' && containsPhrase(page, normalize(text)),
        )
        .map(({ key }) => key),
    ),
  ].sort();
}
