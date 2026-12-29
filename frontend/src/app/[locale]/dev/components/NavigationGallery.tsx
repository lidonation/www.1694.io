'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { Menu } from '@/components/ui/Menu';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { Table, type TableColumn } from '@/components/ui/Table';
import { Tabs } from '@/components/ui/Tabs';

type DRepRow = {
  id: string;
  name?: string;
  status: string;
  power: string;
  delegators: string;
};

const dreps: DRepRow[] = [
  {
    id: 'drep1y2x7w0qk…k9qf4',
    name: 'Ada Lovelace',
    status: 'Active',
    power: '₳ 12,345,678',
    delegators: '1,204',
  },
  {
    id: 'drep1qz8f3k7m…w4t9c',
    name: 'Cardano Governance Research Collective of East Africa and the Indian Ocean Islands',
    status: 'Active',
    power: '₳ 999,999,999',
    delegators: '123,456',
  },
  {
    id: 'drep1qf8u2m4c…7xw2a',
    status: 'Retired',
    power: '₳ 0',
    delegators: '0',
  },
];

const sorts = [
  { value: 'power', label: 'Voting power' },
  { value: 'delegators', label: 'Delegators' },
  { value: 'name', label: 'Name' },
  { value: 'recent', label: 'Recently active' },
];

const learn = [
  { value: 'cip1694', label: 'CIP-1694', href: '/learn/cip1694' },
  { value: 'dreps', label: 'About DReps', href: '/learn/dreps' },
];

const noop = () => {};

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="gap-space-4 flex flex-col">
      <h3 className="type-title-sm">{title}</h3>
      {children}
    </section>
  );
}

function DRepName({ row, missing }: { row: DRepRow; missing: string }) {
  return (
    <>
      <span
        title={row.name}
        className={`type-body-strong block truncate ${row.name ? '' : 'text-text-secondary'}`}
      >
        {row.name ?? missing}
      </span>
      <span className="type-mono text-text-secondary block truncate">
        {row.id}
      </span>
    </>
  );
}

export function NavigationGallery({ theme }: { theme: string }) {
  const t = useTranslations('ui');
  const columns: TableColumn<DRepRow>[] = [
    {
      key: 'drep',
      header: 'DRep',
      cell: (row) => <DRepName row={row} missing={t('noNameProvided')} />,
      width: '45%',
    },
    { key: 'status', header: 'Status', cell: (row) => row.status },
    {
      key: 'power',
      header: 'Voting power',
      cell: (row) => row.power,
      mono: true,
      align: 'end',
      sortable: true,
    },
    {
      key: 'delegators',
      header: 'Delegators',
      cell: (row) => row.delegators,
      mono: true,
      align: 'end',
      sortable: true,
    },
  ];
  return (
    <>
      <Block title="Tabs">
        <div className="gap-x-space-7 gap-y-space-5 flex flex-wrap">
          <Tabs
            label="Sign-in method"
            tabs={[
              { value: 'wallet', label: 'Browser wallet', content: null },
              { value: 'file', label: 'Login file', content: null },
            ]}
          />
          <Tabs
            label="DRep sections"
            defaultValue="timeline"
            tabs={[
              { value: 'profile', label: 'Profile', content: null },
              { value: 'timeline', label: 'Timeline', content: null },
              { value: 'votes', label: 'Votes', content: null },
              { value: 'delegators', label: 'Delegators', content: null },
            ]}
          />
        </div>
      </Block>
      <Block title="Breadcrumbs">
        <div className="gap-space-3 flex flex-col">
          <Breadcrumbs
            label={`Breadcrumb 1, ${theme}`}
            items={[{ label: 'Home', href: '/' }, { label: 'DReps' }]}
          />
          <Breadcrumbs
            label={`Breadcrumb 2, ${theme}`}
            items={[
              { label: 'Home', href: '/' },
              { label: 'Learn' },
              { label: 'About DReps' },
            ]}
          />
          <Breadcrumbs
            label={`Breadcrumb 3, ${theme}`}
            items={[
              { label: 'Home', href: '/' },
              { label: 'DReps', href: '/dreps' },
              { label: 'Ada Lovelace', href: '/dreps' },
              { label: 'Notes', href: '/notes' },
              {
                label: 'Why I am voting yes on the core development budget',
              },
            ]}
          />
        </div>
      </Block>
      <Block title="Menu">
        <div className="gap-space-5 flex flex-wrap">
          <Menu trigger="Sort" items={sorts} selected="power" onSelect={noop} />
          <Menu trigger="Learn" items={learn} />
          <Menu
            trigger="Focus"
            items={sorts}
            selected="power"
            onSelect={noop}
            data-preview="focus"
          />
        </div>
      </Block>
      <Block title="Pagination">
        <div className="gap-space-4 flex flex-col">
          <Pagination
            label={`Pagination, page 2, ${theme}`}
            pageCount={12}
            pageSize={20}
            defaultPage={2}
          />
          <Pagination
            label={`Pagination, page 1, ${theme}`}
            pageCount={12}
            pageSize={20}
          />
        </div>
      </Block>
      <Block title="Table">
        <Table
          caption={`DReps by voting power, ${theme}`}
          columns={columns}
          rows={dreps}
          getRowKey={(row) => row.id}
          sort={{ key: 'power', direction: 'descending' }}
          onSortChange={noop}
          data-preview-row={dreps[0].id}
        />
      </Block>
      <Block title="Modal">
        <Modal
          title="Delegate to Ada Lovelace?"
          trigger={<Button variant="secondary">Open the confirmation</Button>}
          actions={
            <>
              <Button>Continue in wallet</Button>
              <Button variant="text">Cancel</Button>
            </>
          }
        >
          <p>
            Your voting power moves to this DRep. Your ada stays in your wallet
            and you can change this at any time.
          </p>
          <p className="type-caption-strong text-text-secondary mt-space-4">
            DRep ID
          </p>
          <p className="type-mono-small break-all">
            drep1y2x7w0qk4m8c5v9d3n6t0p2r7s5f8h1j4l6z9a3e2u0k9qf4
          </p>
          <p className="text-text-secondary mt-space-4">
            Your wallet shows the network fee before you sign.
          </p>
        </Modal>
      </Block>
    </>
  );
}
