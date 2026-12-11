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

export async function sendEntityMail(
  settings: NonNullable<ReturnType<typeof smtpSettings>>,
  mail: { to: string; subject: string; text: string; messageId?: string },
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
  try {
    await transport.sendMail({
      from: { name: '1694.io', address: settings.from },
      to: { address: mail.to, name: '' },
      subject: mail.subject,
      text: mail.text,
      ...(mail.messageId ? { messageId: mail.messageId } : {}),
    });
  } catch {
    throw new Error('Entity SMTP delivery failed');
  } finally {
    transport.close();
  }
}
