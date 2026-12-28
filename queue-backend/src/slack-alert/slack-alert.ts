import { outboundFetch } from '../common/http/shared/http-client';

/** Posts one alert to an incoming webhook. Throws when Slack did not take it. */
export async function sendSlackAlert(
  webhook: string,
  title: string,
  message: string,
): Promise<void> {
  if (
    !/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(
      webhook,
    )
  )
    throw new Error('Invalid Slack incoming webhook');
  const response = await outboundFetch(webhook, {
    upstream: 'slack',
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: title,
      blocks: [
        { type: 'section', text: { type: 'plain_text', text: message } },
      ],
    }),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error('Slack rejected alert');
}
