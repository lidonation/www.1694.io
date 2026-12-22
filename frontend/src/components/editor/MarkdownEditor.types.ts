import type { ComponentProps, Ref } from 'react';
import type { Textarea } from '@ui-sdk/react/textarea';
import type { MarkdownReader } from '@/lib/richMarkdown';

export interface MarkdownEditorHandle {
  focus(): void;
  /** Adds an uploaded picture at the cursor, ready for its description. */
  insertImage(url: string): void;
}

export type MarkdownEditorProps = Omit<
  ComponentProps<typeof Textarea>,
  | 'value'
  | 'defaultValue'
  | 'onChange'
  | 'onValueChange'
  | 'ref'
  | 'render'
  | 'className'
> & {
  ref?: Ref<MarkdownEditorHandle>;
  /** Names the text box and its toolbar for people using a screen reader. */
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Ids of the field's own hint and error, which a text box finds by itself. */
  fieldDescription?: string;
  /** Which display rules readers of this text get. */
  reader: MarkdownReader;
  /** A shorter toolbar for responses and comments. */
  compact?: boolean;
  /** Takes pictures chosen, pasted or dropped here; omit to offer none. */
  onImages?: (files: File[]) => void;
  className?: string;
  /** Minimum height, as a utility class shared by both views. */
  minHeight?: string;
};
