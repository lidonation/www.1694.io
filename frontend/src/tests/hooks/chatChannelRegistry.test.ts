import { describe, expect, test } from 'vitest';
import en from '../../../messages/en.json';
import {
  chatChannelConfig,
  chatChannels,
  chatConfig,
} from '@/hooks/useChatNotifications';
import { notificationChannels } from '@/hooks/useNotificationPreferences';

const copy = en.notificationMenu.subscriptions as Record<string, string>;
const suffixes = (channel: string) =>
  Object.keys(copy)
    .filter((key) => key.startsWith(channel))
    .map((key) => key.slice(channel.length));

// Every channel's card and link steps read `<channel><Key>`; the guided flow adds its steps,
// and a channel with `servers` adds the join/install copy.
const base = suffixes('telegram');
const serverOnly = [
  'InstallBot',
  'InstallHint',
  'Join',
  'JoinServer',
  'StepJoin',
];
// A channel with `code` links by a one-time code the person sends from the app.
const codeOnly = ['StepCode', 'CopyCode', 'CodeCopied'];
// A channel with `address` is linked from a form, never from an address this page opens.
const linkOnly = [
  'LinkTitle',
  'Open',
  'Refresh',
  'RelinkTitle',
  'StepOpen',
  'StepStart',
  'Verify',
];
const addressOnly = [
  'AddressHint',
  'AddressInvalid',
  'AddressLabel',
  'AddressLimited',
  'AddressRefused',
  'ConnectedTo',
  'DisabledBounced',
  'DisabledComplained',
  'SendError',
  'SendLink',
  'WaitingFor',
];
const guided = suffixes('discord').filter(
  (key) => !base.includes(key) && !serverOnly.includes(key),
);

describe('chat channel registry', () => {
  test('the preference channels are the inbox followed by every registered chat channel', () => {
    expect(chatChannels).toEqual(Object.keys(chatChannelConfig));
    expect(notificationChannels).toEqual(['site', ...chatChannels]);
  });

  test.each(chatChannels)('%s has every message its flow reads', (channel) => {
    const config = chatConfig(channel);
    const needed = [
      ...base.filter((key) => !config.address || !linkOnly.includes(key)),
      ...(config.guided ? guided : []),
      ...(config.servers ? serverOnly : []),
      ...(config.code ? codeOnly : []),
      ...(config.address ? addressOnly : []),
    ];
    expect(needed.filter((key) => !(`${channel}${key}` in copy))).toEqual([]);
  });

  test('every channel names the hosts its link may point to', () => {
    for (const channel of chatChannels)
      if (!chatConfig(channel).address)
        expect(chatConfig(channel).link?.hosts.length).toBeGreaterThan(0);
    expect(guided.length).toBeGreaterThan(0);
  });

  test('Signal is a guided, code-linked channel that opens signal.me', () => {
    expect(chatConfig('signal')).toMatchObject({
      name: 'Signal',
      guided: true,
      code: true,
      link: { hosts: ['signal.me'], path: '/' },
    });
  });
});
