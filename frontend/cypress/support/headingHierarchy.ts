const headingSelector = 'h1,h2,h3,h4,h5,h6';
const dialogSelector = 'dialog,[role="dialog"],[role="alertdialog"]';
const hiddenSelector = '[hidden],[aria-hidden="true"]';
const level = (heading: Element) => Number(heading.tagName.slice(1));
const exposed = (element: Element) => {
  if (element.closest(hiddenSelector) || element.closest('dialog:not([open])'))
    return false;
  const view = element.ownerDocument.defaultView;
  if (!view) return true;
  // Visibility can be restored by a child; display/content-visibility cannot.
  const visibility = view.getComputedStyle(element).visibility;
  if (visibility === 'hidden' || visibility === 'collapse') return false;
  for (
    let ancestor: Element | null = element;
    ancestor;
    ancestor = ancestor.parentElement
  ) {
    const style = view.getComputedStyle(ancestor);
    if (style.display === 'none' || style.contentVisibility === 'hidden')
      return false;
  }
  return true;
};

export function headingViolations(
  root: Document | Element,
  documentContent = false,
): string[] {
  const errors: string[] = [];
  const all = Array.from(root.querySelectorAll(headingSelector)).filter(
    exposed,
  );
  const page = all.filter(
    (h) => !h.closest(`${dialogSelector},[data-user-content]`),
  );
  if (page.filter((h) => level(h) === 1).length !== 1)
    errors.push('Page must have exactly one h1');
  let previous = 0;
  for (const heading of page) {
    const current = level(heading);
    if (!documentContent && current > 3)
      errors.push(`Page heading exceeds h3: ${heading.textContent}`);
    if (current > previous + 1)
      errors.push(`Skipped page heading level: h${previous} to h${current}`);
    previous = current;
  }
  for (const region of Array.from(
    root.querySelectorAll('[data-user-content]'),
  )) {
    const headings = all.filter(
      (heading) => heading.closest('[data-user-content]') === region,
    );
    let previous = 3;
    for (const heading of headings) {
      const current = level(heading);
      if (current < 4 || current > 6)
        errors.push('User content must use h4 to h6');
      if (current > previous + 1)
        errors.push(`Skipped user heading level: h${previous} to h${current}`);
      previous = current;
    }
  }
  for (const dialog of Array.from(root.querySelectorAll(dialogSelector)).filter(
    exposed,
  )) {
    const headings = all.filter(
      (heading) => heading.closest(dialogSelector) === dialog,
    );
    const titles = headings.filter((heading) => level(heading) === 2);
    if (titles.length !== 1) errors.push('Dialog must have exactly one h2');
    if (headings.some((heading) => level(heading) === 1))
      errors.push('Dialog must not have an h1');
    const ids = (dialog.getAttribute('aria-labelledby') || '').split(/\s+/);
    if (!titles[0]?.id || !ids.includes(titles[0].id))
      errors.push('Dialog must be labelled by its h2');
  }
  return errors;
}
