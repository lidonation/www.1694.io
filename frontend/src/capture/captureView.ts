import { exposed } from './visibleKeys';

export function captureView(doc: Document) {
  const dialog = [
    ...doc.querySelectorAll('[role="dialog"],[role="alertdialog"]'),
  ]
    .filter(exposed)
    .at(-1);
  return {
    capture: dialog ? ('viewport' as const) : ('fullPage' as const),
    isVisible(element: Element) {
      if (!exposed(element)) return false;
      if (!dialog) return true;
      const win = doc.defaultView;
      if (!win) return false;
      const rect = element.getBoundingClientRect();
      return (
        dialog.contains(element) &&
        rect.bottom > 0 &&
        rect.top < win.innerHeight &&
        rect.right > 0 &&
        rect.left < win.innerWidth
      );
    },
  };
}
