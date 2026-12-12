import { withNativeChrome } from './native-chrome.mjs';

export async function verifyProfileKeyboard(base, id) {
  await withNativeChrome(
    'profile-keyboard',
    async ({ call, evaluate, wait, key }) => {
      await call('Page.navigate', { url: `${base}/en/dreps/${id}` });
      await wait(
        `document.querySelector('main [data-profile-kind]') && document.querySelector('main')?.textContent.includes('41 of 46 actions')`,
        'Profile did not hydrate with participation',
      );
      await call('Page.bringToFront');
      const trigger =
        'main button[aria-label="About Treasury withdrawals that passed"]';
      await evaluate(
        `{const button=document.querySelector(${JSON.stringify(trigger)});button.scrollIntoView();button.focus()}`,
      );
      await key('Enter', 13, '\r');
      await wait(
        `document.querySelector('[role="dialog"]')?.textContent.includes('Each amount is the sum')`,
        'Native Enter did not open the treasury explanation',
      );
      await key('Escape', 27);
      await wait(
        `document.activeElement === document.querySelector(${JSON.stringify(trigger)}) && !document.querySelector('[role="dialog"]')`,
        'Escape did not close the explanation and restore focus',
      );
      await key('Tab', 9);
      await evaluate(
        `{const button=document.querySelector('main button[aria-label="About Voting power"]');button.scrollIntoView();button.focus()}`,
      );
      await wait(
        `[...document.querySelectorAll('[role="tooltip"]')].some(e=>getComputedStyle(e).display!=='none' && e.textContent.includes('last epoch boundary'))`,
        'Keyboard focus did not expose the voting power definition',
      );
    },
  );
  console.log(
    'PASS native Chrome Enter/Escape focus return and figure focus definition',
  );
}
