// Include Enter's character event for native activation in the Chromium runner.
export function nativeEnter() {
  return cy
    .window()
    .then((win) => {
      win.focus();
      return Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchKeyEvent',
        params: {
          type: 'keyDown',
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13,
          text: String.fromCharCode(13),
          unmodifiedText: String.fromCharCode(13),
        },
      });
    })
    .then(() =>
      Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchKeyEvent',
        params: {
          type: 'keyUp',
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13,
        },
      }),
    );
}
