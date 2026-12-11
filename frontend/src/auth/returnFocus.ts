export function captureReturnFocus() {
  const element =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  const id = element?.id;
  const name = element?.getAttribute('name');
  const tag = element?.tagName.toLowerCase();
  const text = element?.textContent?.trim();
  return () => {
    if (element?.isConnected) return element;
    if (id) return document.getElementById(id);
    if (!tag || tag === 'body' || (!name && !text)) return null;
    // A replacement is only trusted when it is the one control that matches.
    const matches = Array.from(
      document.querySelectorAll<HTMLElement>(tag),
    ).filter((candidate) =>
      name
        ? candidate.getAttribute('name') === name
        : candidate.textContent?.trim() === text,
    );
    return matches.length === 1 ? matches[0] : null;
  };
}
