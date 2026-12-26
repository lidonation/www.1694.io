import { createServer, type AddressInfo, type Server } from 'node:net';
import { inspect } from 'node:util';
import type * as nodemailer from 'nodemailer';
import { afterEach, expect, it, vi } from 'vitest';
import { MailRefused, sendEntityMail } from './shared/entity-mail-transport';

// The real client against a local server, without the TLS and sign-in a local server lacks.
vi.mock('nodemailer', async (load) => {
  const real = await load<typeof nodemailer>();
  return {
    ...real,
    createTransport: (options: object) =>
      real.createTransport({
        ...options,
        requireTLS: false,
        ignoreTLS: true,
        auth: undefined,
      } as Parameters<typeof real.createTransport>[0]),
  };
});

const to = 'private@example.test';
let server: Server | undefined;
afterEach(() => server?.close());

/** An SMTP server that answers normally except where `answers` says otherwise. */
async function listen(answers: Record<string, string> = {}) {
  const received: string[] = [];
  server = createServer((socket) => {
    let body = false;
    socket.on('error', () => undefined);
    socket.write('220 local\r\n');
    socket.on('data', (chunk) => {
      const text = chunk.toString();
      received.push(text);
      if (body) {
        if (!text.endsWith('\r\n.\r\n')) return;
        body = false;
        return socket.write(`${answers.body ?? '250 queued'}\r\n`);
      }
      const command = /^(EHLO|MAIL|RCPT|DATA|QUIT)/.exec(text)?.[1] ?? 'other';
      body = command === 'DATA' && !answers.DATA;
      socket.write(
        `${answers[command] ?? (command === 'DATA' ? '354 go on' : '250 ok')}\r\n`,
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { received, port: (server.address() as AddressInfo).port };
}
const send = (port: number, headers?: Record<string, string>) =>
  sendEntityMail(
    {
      host: '127.0.0.1',
      port,
      from: 'hello@1694.io',
      user: 'test-only',
      pass: 'test-only',
    },
    { to, subject: 'Subject', text: 'Text', headers },
  );

it('hands over a message', async () => {
  const { port, received } = await listen();
  await send(port);
  expect(received.join('')).toContain(`RCPT TO:<${to}>`);
});

it.each([
  ['a refused address', { RCPT: `550 no such user ${to}` }, true],
  ['a full mailbox', { RCPT: '452 try later' }, true],
  ['refused content', { body: '554 not accepted' }, true],
  ['a refused sender', { MAIL: '550 sender not verified' }, false],
  ['a server closing down', { RCPT: '421 closing' }, false],
])('tells %s from an unreachable server', async (_name, answers, refused) => {
  const { port } = await listen(answers);
  const error = await send(port).then(
    () => null,
    (reason: Error) => reason,
  );
  expect(error).toBeInstanceOf(Error);
  expect(error instanceof MailRefused).toBe(refused);
  expect(inspect(error)).not.toContain(to);
});

it('reports a server nobody answers on as unreachable', async () => {
  const { port } = await listen();
  await new Promise((done) => server.close(done));
  const error = await send(port).catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(MailRefused);
});

it('puts extra headers on the wire, with a long link on one line', async () => {
  const { port, received } = await listen();
  const link = `<https://preview-api.1694.io/notification-email/unsubscribe/${'a'.repeat(101)}>`;
  await send(port, {
    'List-Unsubscribe': link,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  });
  const message = received.join('').replace(/\r\n[ \t]+/g, ' ');
  expect(message).toContain(`List-Unsubscribe: ${link}\r\n`);
  expect(message).toContain(
    'List-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n',
  );
});
