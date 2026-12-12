'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Tabs } from '@/components/ui/Tabs';
import { SelectButton } from '@/components/ui/SelectButton';
import type { VoterBody } from '@/lib/actionVoters';

export type VotingBodyOption = { body: VoterBody; cast: number | null };

/**
 * One voting body at a time: tabs from 768 px, one select button below.
 * Shared by the Who voted card and the votes page.
 */
export function VotingBodySwitch<Option extends VotingBodyOption>({
  bodies,
  value,
  onValueChange,
  renderPanel,
}: {
  bodies: Option[];
  value: VoterBody;
  onValueChange: (body: VoterBody) => void;
  renderPanel: (option: Option) => ReactNode;
}) {
  const t = useTranslations('governanceActionVoters');
  const choose = (next: string) => {
    const option = bodies.find(({ body }) => body === next);
    if (option) onValueChange(option.body);
  };
  const label = ({ body, cast }: Option) =>
    cast === null
      ? t(`body.${body}`)
      : t('bodyCount', { body: t(`body.${body}`), count: cast });
  const options = bodies.map((option) => ({
    value: option.body,
    label: label(option),
  }));
  return (
    <div className="gap-space-4 flex min-w-0 flex-col">
      <div className="md:hidden">
        <SelectButton
          label={t('bodyLabel')}
          showLabel
          value={value}
          options={options}
          onValueChange={choose}
        />
      </div>
      <Tabs
        label={t('bodyLabel')}
        listFrom="md"
        value={value}
        onValueChange={choose}
        tabs={bodies.map((option) => ({
          value: option.body,
          label: label(option),
          content: renderPanel(option),
        }))}
      />
    </div>
  );
}
