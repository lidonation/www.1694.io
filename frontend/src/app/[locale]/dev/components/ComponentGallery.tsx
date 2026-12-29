'use client';
import { externalUrl } from '@/lib/external/urls';

import type { ReactNode } from 'react';
import { FeedbackGallery } from './FeedbackGallery';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { FilterChip } from '@/components/ui/FilterChip';
import { IconButton } from '@/components/ui/IconButton';
import { Link } from '@/components/ui/Link';
import { NavigationGallery } from './NavigationGallery';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';

const themes = [
  { id: 'light', name: 'Light', scheme: 'scheme-light' },
  { id: 'dark', name: 'Dark', scheme: 'scheme-dark' },
] as const;

const languages = [
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
  { value: 'ja', label: '日本語' },
  { value: 'sw', label: 'Kiswahili' },
  { value: 'zh', label: '中文' },
  { value: 'vi', label: 'Tiếng Việt' },
];

const statuses = [
  { value: 'any', label: 'Any' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

const noop = () => {};

function State({ name, children }: { name: string; children: ReactNode }) {
  return (
    <figure className="gap-space-2 flex flex-col items-start">
      <div className="p-space-1 flex min-h-12 items-center">{children}</div>
      <figcaption className="type-caption text-text-secondary">
        {name}
      </figcaption>
    </figure>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="gap-space-4 flex flex-col">
      <h3 className="type-title-sm">{title}</h3>
      <div className="gap-x-space-5 gap-y-space-4 flex flex-wrap items-start">
        {children}
      </div>
    </section>
  );
}

function Gallery({ theme }: { theme: string }) {
  return (
    <>
      <Group title="Button: primary">
        <State name="default">
          <Button>Delegate</Button>
        </State>
        <State name="hover">
          <Button data-preview="hover">Delegate</Button>
        </State>
        <State name="focus">
          <Button data-preview="focus">Delegate</Button>
        </State>
        <State name="disabled">
          <Button disabled>Delegate</Button>
        </State>
        <State name="pending">
          <Button pending pendingLabel="Waiting for wallet…">
            Delegate
          </Button>
        </State>
      </Group>
      <Group title="Button: secondary">
        <State name="default">
          <Button variant="secondary">Claim profile</Button>
        </State>
        <State name="hover">
          <Button variant="secondary" data-preview="hover">
            Claim profile
          </Button>
        </State>
        <State name="focus">
          <Button variant="secondary" data-preview="focus">
            Claim profile
          </Button>
        </State>
        <State name="disabled">
          <Button variant="secondary" disabled>
            Claim profile
          </Button>
        </State>
        <State name="external">
          <div className="gap-space-2 flex flex-col">
            <Button
              variant="secondary"
              href={externalUrl('govtoolHome')}
              external
            >
              View on GovTool
            </Button>
            <p className="type-body-small text-text-secondary">
              Opens GovTool on the configured network in a new tab
            </p>
          </div>
        </State>
      </Group>
      <Group title="Button: text">
        <State name="default">
          <Button variant="text">Cancel</Button>
        </State>
        <State name="hover">
          <Button variant="text" data-preview="hover">
            Cancel
          </Button>
        </State>
        <State name="focus">
          <Button variant="text" data-preview="focus">
            Cancel
          </Button>
        </State>
        <State name="disabled">
          <Button variant="text" disabled>
            Cancel
          </Button>
        </State>
      </Group>
      <Group title="Icon button">
        <State name="default">
          <IconButton icon="x" label="Close" />
        </State>
        <State name="hover">
          <IconButton icon="x" label="Close" data-preview="hover" />
        </State>
        <State name="focus">
          <IconButton icon="x" label="Close" data-preview="focus" />
        </State>
        <State name="disabled">
          <IconButton icon="x" label="Close" disabled />
        </State>
      </Group>
      <Group title="Link">
        <State name="default">
          <Link href="/dreps">Check again</Link>
        </State>
        <State name="arrow">
          <Link href="/dreps/list" arrow>
            Browse all DReps
          </Link>
        </State>
        <State name="hover">
          <Link href="/dreps" data-preview="hover">
            Check again
          </Link>
        </State>
        <State name="focus">
          <Link href="/dreps" data-preview="focus">
            Check again
          </Link>
        </State>
        <State name="external">
          <Link href="https://github.com/cardano-foundation/CIPs" external>
            Read on GitHub
          </Link>
        </State>
      </Group>
      <Group title="Field">
        <div className="w-64">
          <State name="default">
            <Field label="Display name" defaultValue="Ada Lovelace" />
          </State>
        </div>
        <div className="w-64">
          <State name="focus">
            <Field
              label="Display name"
              defaultValue="Ada Lovelace"
              data-preview="focus"
            />
          </State>
        </div>
        <div className="w-64">
          <State name="placeholder">
            <Field label="Title" placeholder="What is this note about?" />
          </State>
        </div>
        <div className="w-64">
          <State name="error">
            <Field
              label="Payment address"
              defaultValue="addr1q9…"
              error="Enter a valid payment address"
            />
          </State>
        </div>
        <div className="w-64">
          <State name="disabled">
            <Field
              label="DRep ID"
              defaultValue="drep1y2x7w0qk…k9qf4"
              description="Set by your wallet"
              disabled
            />
          </State>
        </div>
      </Group>
      <Group title="Search field">
        <div className="w-full max-w-115">
          <State name="default">
            <SearchField
              label="Search DReps"
              placeholder="Search by name or DRep ID"
            />
          </State>
        </div>
        <div className="w-full max-w-115">
          <State name="focus">
            <SearchField
              label="Search DReps"
              placeholder="Search by name or DRep ID"
              data-preview="focus"
            />
          </State>
        </div>
        <div className="w-full max-w-115">
          <State name="disabled">
            <SearchField
              label="Search DReps"
              placeholder="Search by name or DRep ID"
              disabled
            />
          </State>
        </div>
        <div className="w-full max-w-115">
          <State name="with a query">
            <SearchField
              label="Search DReps"
              placeholder="Search by name or DRep ID"
              value="lovelace"
              onChange={noop}
              onClear={noop}
            />
          </State>
        </div>
      </Group>
      <Group title="Select button">
        <State name="default">
          <SelectButton
            label="Language"
            options={languages}
            defaultValue="en"
          />
        </State>
        <State name="hover">
          <SelectButton
            label="Language"
            options={languages}
            defaultValue="en"
            data-preview="hover"
          />
        </State>
        <State name="focus">
          <SelectButton
            label="Language"
            options={languages}
            defaultValue="en"
            data-preview="focus"
          />
        </State>
        <State name="disabled">
          <SelectButton
            label="Language"
            options={languages}
            defaultValue="en"
            disabled
          />
        </State>
      </Group>
      <Group title="Select button with its label">
        <State name="default">
          <SelectButton
            label="Status"
            options={statuses}
            defaultValue="inactive"
            showLabel
          />
        </State>
      </Group>
      <Group title="Checkbox">
        <State name="unchecked">
          <Checkbox label="Include retired DReps" checked={false} />
        </State>
        <State name="checked">
          <Checkbox label="Include retired DReps" checked />
        </State>
        <State name="disabled">
          <Checkbox label="Include retired DReps" checked={false} disabled />
        </State>
      </Group>
      <Group title="Radio group">
        <State name="default">
          <RadioGroup label="Status" options={statuses} value="inactive" />
        </State>
      </Group>
      <Group title="Filter chip">
        <State name="applied">
          <FilterChip label="Type: Registered" onRemove={noop} />
        </State>
        <State name="hover">
          <FilterChip
            label="Include retired"
            onRemove={noop}
            data-preview="hover"
          />
        </State>
        <State name="focus">
          <FilterChip
            label="Sort: Voting power"
            onRemove={noop}
            data-preview="focus"
          />
        </State>
        <State name="disabled">
          <FilterChip label="Type: Registered" onRemove={noop} disabled />
        </State>
      </Group>
      <NavigationGallery theme={theme} />
    </>
  );
}

export function ComponentGallery() {
  return (
    <div className="min-h-screen">
      <div className="bg-surface-page px-space-4 pt-space-6 pb-space-4 md:px-space-7">
        <h1 className="type-title-xl">Components</h1>
        <p className="type-body text-text-secondary mt-space-2 max-w-180">
          Development only. Every shared control and state from the library, in
          both themes, to compare with the Components boards. Hover and focus
          are drawn; the controls also respond to the pointer and keyboard.
        </p>
      </div>
      {themes.map((theme) => (
        <section
          key={theme.id}
          data-theme={theme.id}
          aria-labelledby={`theme-${theme.id}`}
          className={`${theme.scheme} bg-surface-page text-text-primary gap-space-6 px-space-4 py-space-6 md:px-space-7 flex flex-col`}
        >
          <h2 id={`theme-${theme.id}`} className="type-title-md">
            {theme.name}
          </h2>
          <Gallery theme={theme.name} />
          <FeedbackGallery />
        </section>
      ))}
    </div>
  );
}
