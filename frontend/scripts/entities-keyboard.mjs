import { withNativeChrome } from './native-chrome.mjs';
export async function verifyEntitiesKeyboard(base) {
  await withNativeChrome(
    'entities-keyboard',
    async ({ call, evaluate, wait, key }) => {
      await call('Page.navigate', {
        url: `${base}/en/cardano-treasury-funded-entities`,
      });
      await wait(
        "document.querySelector('[data-entity-hydrated=true]')",
        'Directory did not hydrate',
      );
      await call('Page.bringToFront');
      await evaluate("document.querySelector('[role=combobox]').focus()");
      await key('ArrowDown', 40);
      await wait(
        "document.querySelector('[role=listbox]')?.checkVisibility()",
        'Native ArrowDown did not open the kinds',
      );
      await key('Escape', 27);
      await wait(
        "document.activeElement?.getAttribute('role') === 'combobox' && !document.querySelector('[role=listbox]')?.checkVisibility()",
        'Escape did not close the list and restore trigger focus',
      );
    },
  );
  console.log('Entities native ArrowDown/Escape and trigger focus passed.');
}
