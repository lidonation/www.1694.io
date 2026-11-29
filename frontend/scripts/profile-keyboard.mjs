import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// CDP dispatch includes the native Enter text that activates a real button.
// Cypress's synthetic activation did not exercise that default action reliably.
export async function verifyProfileKeyboard(base, id) {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CYPRESS_BROWSER,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
  ];
  let executable;
  for (const path of candidates.filter(Boolean)) {
    try {
      await access(path);
      executable = path;
      break;
    } catch {
      /* try the next installed browser */
    }
  }
  assert.ok(
    executable,
    'Set CHROME_BIN to an installed Chrome for native keyboard acceptance',
  );
  const directory = await mkdtemp(join(tmpdir(), 'profile-keyboard-'));
  const browser = spawn(
    executable,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--remote-debugging-port=0',
      `--user-data-dir=${directory}`,
    ],
    { stdio: 'ignore' },
  );
  browser.on('error', () => {});
  let socket;
  const pending = new Map();
  try {
    let port;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        port = Number(
          (await readFile(join(directory, 'DevToolsActivePort'), 'utf8')).split(
            '\n',
          )[0],
        );
        break;
      } catch {
        await delay(100);
      }
    }
    assert.ok(port, 'Chrome debugging endpoint did not become ready');
    const target = await fetch(
      `http://127.0.0.1:${port}/json/new?about:blank`,
      { method: 'PUT', signal: AbortSignal.timeout(5000) },
    ).then((r) => r.json());
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await once(socket, 'open', { signal: AbortSignal.timeout(5000) });
    let sequence = 0;
    socket.addEventListener('message', (event) => {
      const result = JSON.parse(event.data);
      const request = pending.get(result.id);
      if (request) {
        clearTimeout(request.timer);
        pending.delete(result.id);
        if (result.error)
          request.reject(new Error(JSON.stringify(result.error)));
        else request.resolve(result.result);
      }
    });
    const call = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Chrome command timed out: ${method}`));
        }, 5000);
        pending.set(id, { resolve, reject, timer });
        try {
          socket.send(JSON.stringify({ id, method, params }));
        } catch (error) {
          clearTimeout(timer);
          pending.delete(id);
          reject(error);
        }
      });
    const evaluate = async (expression) => {
      const result = await call('Runtime.evaluate', {
        expression,
        returnByValue: true,
      });
      assert.ok(
        !result.exceptionDetails,
        JSON.stringify(result.exceptionDetails),
      );
      return result.result.value;
    };
    const wait = async (expression, message) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await evaluate(expression)) return;
        await delay(100);
      }
      assert.fail(message);
    };
    const key = async (name, code, text) => {
      await call('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: name,
        code: name,
        windowsVirtualKeyCode: code,
        ...(text ? { text } : {}),
      });
      await call('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: name,
        code: name,
        windowsVirtualKeyCode: code,
      });
    };
    await call('Page.enable');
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
    console.log(
      'PASS native Chrome Enter/Escape focus return and figure focus definition',
    );
  } finally {
    for (const request of pending.values()) clearTimeout(request.timer);
    socket?.close();
    const exited =
      browser.exitCode !== null || browser.signalCode !== null
        ? Promise.resolve()
        : once(browser, 'exit').catch(() => {});
    browser.kill('SIGTERM');
    await Promise.race([exited, delay(3000)]);
    if (browser.exitCode === null) {
      browser.kill('SIGKILL');
      await Promise.race([exited, delay(3000)]);
    }
    await rm(directory, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
  }
}
