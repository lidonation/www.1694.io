'use client';

import { useRef, useState } from 'react';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import type { MarkdownEditorHandle } from '@/components/editor/MarkdownEditor.types';
import { RationalePreview } from '@/components/governance/VoteRationale';

const note = `Withdrawals have doubled since epoch 580. This is how I decide.

## What I look for

1. A budget with **amounts in ada**.
2. A [public audit trail](https://1694.io/en/entities).

| Proposal | My vote |
| --- | --- |
| Node diversity | Yes |
| Events fund | No |

> A withdrawal without milestones is a donation.`;

const fields = [
  { name: 'note', label: 'Note', text: note, reader: 'site' },
  { name: 'response', label: 'Response', text: '', reader: 'site' },
  {
    name: 'rationale',
    label: 'Rationale',
    text: 'I vote **No**, for <u>one</u> reason.',
    reader: 'anchor',
  },
] as const;

function Example({ name, label, text, reader }: (typeof fields)[number]) {
  const [value, setValue] = useState<string>(text);
  const editor = useRef<MarkdownEditorHandle>(null);
  return (
    <section data-example={name} className="gap-space-5 grid lg:grid-cols-2">
      <Field className="gap-space-2 flex min-w-0 flex-col">
        <FieldLabel className="type-label">{label}</FieldLabel>
        <MarkdownEditor
          ref={editor}
          label={label}
          reader={reader}
          compact={name === 'response'}
          minHeight={name === 'note' ? 'min-h-60' : undefined}
          value={value}
          onValueChange={setValue}
          onImages={
            name === 'note'
              ? () =>
                  editor.current?.insertImage(
                    '/attachments/files/11111111-1111-4111-8111-111111111111',
                  )
              : undefined
          }
        />
      </Field>
      <div className="space-y-space-4 min-w-0">
        <div data-reader>
          {reader === 'site' ? (
            <UserMarkdown source={value} />
          ) : (
            <RationalePreview text={value} />
          )}
        </div>
        <pre data-source className="type-mono whitespace-pre-wrap">
          {value}
        </pre>
      </div>
    </section>
  );
}

export default function MarkdownEditorFixture() {
  return (
    <div className="bg-surface-page text-text-primary space-y-space-7 p-space-4 md:p-space-6 min-h-screen">
      <h1 className="type-title-xl">Markdown editor</h1>
      {fields.map((field) => (
        <Example key={field.name} {...field} />
      ))}
    </div>
  );
}
