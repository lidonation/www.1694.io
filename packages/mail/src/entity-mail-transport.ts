import type { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { z } from 'zod';

export function smtpSettings(config: ConfigService) {
  const get = (key: string) => config.get<string>(key);
  const network = get('CARDANO_NETWORK');
  const host = get('CLAIM_MAIL_SMTP_HOST');
  const port = Number(get('CLAIM_MAIL_SMTP_PORT'));
  if (
    !['mainnet', 'preview', 'preprod'].includes(network) ||
    (network !== 'mainnet' && host !== 'sandbox.smtp.mailtrap.io') ||
    !['sandbox.smtp.mailtrap.io', 'live.smtp.mailtrap.io'].includes(host) ||
    ![2525, 587].includes(port) ||
    !get('CLAIM_MAIL_SMTP_USER') ||
    !get('CLAIM_MAIL_SMTP_PASSWORD')
  )
    return null;
  const from = get('CLAIM_MAIL_FROM_ADDRESS') ?? 'hello@1694.io';
  if (!z.email().safeParse(from).success) return null;
  return {
    host,
    port,
    from,
    user: get('CLAIM_MAIL_SMTP_USER'),
    pass: get('CLAIM_MAIL_SMTP_PASSWORD'),
  };
}

/**
 * The server answered but turned this one message down. Any other failure, such as an
 * unreachable server, a failed sign-in or a refused sender, is a plain `Error`.
 */
export class MailRefused extends Error {
  constructor() {
    super('Entity SMTP message refused');
  }
}

function refusedByServer(error: unknown) {
  const { code, command, responseCode } = error as {
    code?: string;
    command?: string;
    responseCode?: number;
  };
  return (
    (code === 'EENVELOPE' || code === 'EMESSAGE') &&
    command !== 'MAIL FROM' &&
    // 421: the server is closing the connection, whatever the message was.
    responseCode !== 421
  );
}

export async function sendEntityMail(
  settings: NonNullable<ReturnType<typeof smtpSettings>>,
  mail: {
    to: string;
    subject: string;
    text: string;
    messageId?: string;
    headers?: Record<string, string>;
  },
) {
  const transport = createTransport({
    host: settings.host,
    port: settings.port,
    secure: false,
    requireTLS: true,
    auth: { user: settings.user, pass: settings.pass },
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  let refused: boolean;
  try {
    await transport.sendMail({
      from: { name: '1694.io', address: settings.from },
      to: { address: mail.to, name: '' },
      subject: mail.subject,
      text: mail.text,
      ...(mail.messageId ? { messageId: mail.messageId } : {}),
      ...(mail.headers ? { headers: mail.headers } : {}),
    });
    return;
  } catch (error) {
    refused = refusedByServer(error);
  } finally {
    transport.close();
  }
  // Never pass the server's own error on: it can quote the address.
  throw refused ? new MailRefused() : new Error('Entity SMTP delivery failed');
}
