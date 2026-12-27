'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { CopyCode } from '@/components/ui/CopyCode';
import { Link } from '@/components/ui/Link';
import { Tabs } from '@/components/ui/Tabs';

/** Claude Code refuses a server name with a dot. */
const serverName = '1694-io';

const pages = {
  claude: 'https://claude.ai/customize/connectors',
  chatgpt: 'https://chatgpt.com/plugins',
} as const;

const guides = {
  claude:
    'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',
  chatgpt: 'https://developers.openai.com/api/docs/guides/custom-mcp-server',
  claudeCode: 'https://code.claude.com/docs/en/mcp',
  codex: 'https://learn.chatgpt.com/docs/extend/mcp?surface=cli',
  vscode: 'https://code.visualstudio.com/docs/agent-customization/mcp-servers',
} as const;

const names: Record<keyof typeof guides, string> = {
  claude: 'Claude',
  chatgpt: 'ChatGPT',
  claudeCode: 'Claude Code',
  codex: 'Codex',
  vscode: 'VS Code',
};

const commands = {
  claudeCode: (address: string) =>
    `claude mcp add --transport http --scope user ${serverName} ${address}`,
  codex: (address: string) => `codex mcp add ${serverName} --url ${address}`,
} as const;

const settingsFile = (address: string) =>
  JSON.stringify({ mcpServers: { [serverName]: { url: address } } }, null, 2);

function Steps({ children }: { children: ReactNode[] }) {
  return (
    <ol className="space-y-space-4 ps-space-6 marker:text-text-secondary list-decimal">
      {children.map((step, index) => (
        <li key={index} className="ps-space-1">
          {step}
        </li>
      ))}
    </ol>
  );
}

/** Names of buttons and menus stay in English, as most apps show them. */
const ui = (label: ReactNode) => (
  <strong lang="en" className="font-semibold">
    {label}
  </strong>
);

export function AgentSetup({ address }: { address: string }) {
  const t = useTranslations('agentsPage.setup');
  const copied = useTranslations('agentsPage')('copied');

  const guide = (app: keyof typeof guides) => (
    <Link href={guides[app]} external>
      {t('guide', { app: names[app] })}
    </Link>
  );
  const page = (href: string) =>
    function PageLink(label: ReactNode) {
      return (
        <Link href={href} external inline>
          <span lang="en">{label}</span>
        </Link>
      );
    };
  const command = (app: keyof typeof commands) => (
    <>
      <Steps>
        {[
          <div key="1" className="space-y-space-3">
            <p>{t(`${app}.1`)}</p>
            <CopyCode
              code={commands[app](address)}
              label={names[app]}
              copyLabel={t('copyCommand')}
              copiedLabel={copied}
            />
          </div>,
          t(`${app}.2`),
        ]}
      </Steps>
      {guide(app)}
    </>
  );

  const content = {
    claude: (
      <>
        <Steps>
          {(['1', '2', '3', '4', '5'] as const).map((step) =>
            t.rich(`claude.${step}`, { ui, page: page(pages.claude) }),
          )}
        </Steps>
        <p className="type-body-small text-text-secondary">{t('claudeNote')}</p>
        {guide('claude')}
      </>
    ),
    chatgpt: (
      <>
        <Steps>
          {(['1', '2', '3', '4', '5', '6'] as const).map((step) =>
            t.rich(`chatgpt.${step}`, { ui, page: page(pages.chatgpt) }),
          )}
        </Steps>
        {guide('chatgpt')}
      </>
    ),
    claudeCode: command('claudeCode'),
    codex: command('codex'),
    vscode: (
      <>
        <Steps>
          {(['1', '2', '3', '4', '5'] as const).map((step) =>
            t.rich(`vscode.${step}`, { ui }),
          )}
        </Steps>
        {guide('vscode')}
      </>
    ),
    other: (
      <Steps>
        {[
          t('otherSteps.1'),
          t('otherSteps.2'),
          <div key="3" className="space-y-space-3">
            <p>
              {t.rich('otherSteps.3', {
                file: (name) => (
                  <code translate="no" className="type-mono-small">
                    {name}
                  </code>
                ),
              })}
            </p>
            <CopyCode
              code={settingsFile(address)}
              label={t('other')}
              copyLabel={t('copySetting')}
              copiedLabel={copied}
            />
          </div>,
        ]}
      </Steps>
    ),
  };

  return (
    <div className="space-y-space-5">
      <Tabs
        label={t('title')}
        defaultValue="claude"
        tabs={(Object.keys(content) as (keyof typeof content)[]).map((app) => ({
          value: app,
          label: app === 'other' ? t('other') : names[app],
          content: <div className="space-y-space-4">{content[app]}</div>,
          // So the page has every app's steps without JavaScript, too.
          keepMounted: true,
        }))}
      />
      <p className="type-body-small text-text-secondary">{t('changes')}</p>
    </div>
  );
}
