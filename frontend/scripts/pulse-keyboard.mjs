import { withNativeChrome } from './native-chrome.mjs';

export async function verifyPulseKeyboard(base) {
  await withNativeChrome(
    'pulse-keyboard',
    async ({ call, evaluate, wait, key }) => {
      await call('Page.navigate', {
        url: `${base}/en/cardano-governance-pulse`,
      });
      const selector = 'button[aria-label^="Show all 14 small delegations"]';
      await wait(
        `document.querySelector('[data-pulse-hydrated=true]') && document.querySelector(${JSON.stringify(selector)})`,
        'Pulse did not hydrate',
      );
      await call('Page.bringToFront');
      await evaluate(
        `{const button=document.querySelector(${JSON.stringify(selector)});button.scrollIntoView();button.focus()}`,
      );
      await key('Enter', 13, '\r');
      await wait(
        `document.querySelector(${JSON.stringify(selector)})?.getAttribute('aria-expanded') === 'true' && document.querySelector('[data-entry-id^="delegation_group:"] ul li')`,
        'Native Enter did not open the group',
      );
      await wait(
        `document.activeElement === document.querySelector(${JSON.stringify(selector)})`,
        'Enter moved focus',
      );
      await key(' ', 32, ' ');
      await wait(
        `document.querySelector(${JSON.stringify(selector)})?.getAttribute('aria-expanded') === 'false'`,
        'Native Space did not close the group',
      );
    },
  );
  console.log('Pulse native Enter/Space and stable trigger focus passed.');
}
