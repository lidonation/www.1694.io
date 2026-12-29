'use client';

import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type FocusEventHandler,
  type Ref,
} from 'react';
import { Slice } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import { EditorContent, useEditor } from '@tiptap/react';
import { cx } from '@/components/ui/classes';
import {
  documentToMarkdown,
  markdownToDocument,
  type MarkdownReader,
} from '@/lib/richMarkdown';
import { EditorToolbar } from './EditorToolbar';
import { editorExtensions } from './extensions';
import type { MarkdownEditorHandle } from './MarkdownEditor.types';

export { markdownToDocument };
export { MarkdownBar } from './EditorToolbar';

/** Pasted words as Markdown, keeping the spaces around a part of a line. */
function pastedDocument(text: string, reader: MarkdownReader) {
  const line = /^([ \t]*)(\S(?:.*\S)?)([ \t]*)$/.exec(text);
  if (!line) return markdownToDocument(text, reader);
  const [, before, words, after] = line;
  const document = markdownToDocument(words, reader);
  const [first, second] = document?.content ?? [];
  if (first?.type === 'paragraph' && !second)
    first.content = [
      ...(before ? [{ type: 'text', text: before }] : []),
      ...(first.content ?? []),
      ...(after ? [{ type: 'text', text: after }] : []),
    ];
  return document;
}

const imageFiles = (data: DataTransfer | null) =>
  [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'));

export function RichTextEditor({
  ref,
  id,
  label,
  value,
  onValueChange,
  onUnsupported,
  onMarkdown,
  onBlur,
  reader,
  compact,
  onImages,
  minHeight,
  blocked,
  required,
  'aria-invalid': invalid,
  'aria-describedby': describedBy,
}: {
  ref?: Ref<MarkdownEditorHandle>;
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  onUnsupported: () => void;
  onMarkdown: () => void;
  onBlur?: FocusEventHandler<HTMLTextAreaElement>;
  reader: MarkdownReader;
  compact?: boolean;
  onImages?: (files: File[]) => void;
  minHeight: string;
  blocked?: boolean;
  required?: boolean;
  'aria-invalid'?: React.AriaAttributes['aria-invalid'];
  'aria-describedby'?: string;
}) {
  // Text this editor has written and is waiting to see come back as `value`.
  const written = useRef([value]);
  const latest = useRef({
    onValueChange,
    onUnsupported,
    onBlur,
    onImages,
  });
  useEffect(() => {
    latest.current = {
      onValueChange,
      onUnsupported,
      onBlur,
      onImages,
    };
  });
  const extensions = useMemo(() => editorExtensions(reader), [reader]);
  const [opened] = useState(() => markdownToDocument(value, reader));
  const takeImages = (event: Event, data: DataTransfer | null) => {
    // Office apps add a picture of the text they copy; the text is wanted.
    if (data?.getData('text/plain')) return false;
    const files = imageFiles(data);
    if (!files.length || !latest.current.onImages) return false;
    event.preventDefault();
    latest.current.onImages(files);
    return true;
  };
  const editor = useEditor({
    extensions,
    content: opened,
    editable: !blocked,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        translate: 'no',
        'data-editor-text': '',
        'aria-multiline': 'true',
        'aria-label': label,
        ...(required ? { 'aria-required': 'true' } : {}),
        ...(blocked ? { 'aria-disabled': 'true' } : {}),
        ...(invalid ? { 'aria-invalid': 'true' } : {}),
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
        class: cx(
          'type-body min-w-0 p-space-3 whitespace-pre-wrap outline-none wrap-anywhere [&>*+*]:mt-space-3',
          '[&_:is(h1,h2)]:type-prose-h4 [&_h3]:type-prose-h5 [&_:is(h4,h5,h6)]:type-prose-h6',
          '[&_li]:ms-space-5 [&_ol]:list-decimal [&_ul]:list-disc [&_a]:text-action-primary [&_a]:underline',
          '[&_blockquote]:border-border-control [&_blockquote]:border-s-2 [&_blockquote]:ps-space-4',
          '[&_code]:bg-surface-sunken [&_code]:rounded-small [&_code]:font-mono [&_code]:text-[0.875em]',
          '[&_pre]:bg-surface-sunken [&_pre]:rounded-medium [&_pre]:overflow-x-auto [&_pre]:p-space-3',
          '[&_.tableWrapper]:overflow-x-auto [&_table]:min-w-full [&_table]:border-collapse',
          '[&_:is(td,th)]:border-border-subtle [&_:is(td,th)]:min-w-20 [&_:is(td,th)]:border [&_:is(td,th)]:p-space-2 [&_:is(td,th)]:text-start [&_:is(td,th)]:align-top [&_.selectedCell]:bg-state-hover',
          '[&_img]:inline-block [&_img]:max-w-full [&_img]:min-h-6 [&_img]:min-w-6 [&_img.ProseMirror-selectednode]:outline-focus-ring [&_img.ProseMirror-selectednode]:outline-2',
          '[&_hr]:border-border-control',
          minHeight,
          blocked && 'bg-surface-sunken text-text-secondary cursor-not-allowed',
        ),
      },
      clipboardTextParser: (text, _context, plain, view) => {
        const document = plain ? null : pastedDocument(text, reader);
        // Returning nothing keeps the pasted text exactly as it is.
        return (document
          ? Slice.maxOpen(view.state.schema.nodeFromJSON(document).content)
          : undefined) as unknown as Slice;
      },
      handlePaste: (_, event) => takeImages(event, event.clipboardData),
      // A picture moved within the text carries its file, but is not a new one.
      handleDrop: (view, event) =>
        !view.dragging && takeImages(event, event.dataTransfer),
    },
    onUpdate: ({ editor: current }) => {
      const next = documentToMarkdown(current.getJSON());
      if (next === written.current.at(-1)) return;
      written.current.push(next);
      latest.current.onValueChange(next);
    },
    onBlur: ({ event }) =>
      latest.current.onBlur?.(
        event as unknown as Parameters<NonNullable<typeof onBlur>>[0],
      ),
  });

  // useEditor reads `editable` only when it creates the editor.
  useEffect(() => {
    editor.setEditable(!blocked, false);
  }, [editor, blocked]);

  useEffect(() => {
    const at = written.current.lastIndexOf(value);
    if (at >= 0) {
      written.current = written.current.slice(at);
      return;
    }
    // The text changed elsewhere: a restored draft, a cleared form, a copy.
    const document = markdownToDocument(value, reader);
    written.current = [value];
    if (document) editor.commands.setContent(document, { emitUpdate: false });
    else latest.current.onUnsupported();
  }, [editor, reader, value]);

  useImperativeHandle(ref, () => ({
    focus: () => {
      editor.commands.focus();
    },
    insertImage: (url) => {
      const { selection } = editor.state;
      // A picture being described stays selected; the next one follows it.
      const describing =
        selection instanceof NodeSelection &&
        selection.node.type.name === 'image';
      const at = describing ? selection.to : selection.from;
      editor
        .chain()
        .insertContentAt(
          at,
          { type: 'image', attrs: { src: url, alt: '' } },
          { updateSelection: !describing },
        )
        .command(({ tr }) => {
          if (describing)
            tr.setSelection(NodeSelection.create(tr.doc, selection.from));
          else if (tr.doc.nodeAt(at)?.type.name === 'image')
            tr.setSelection(NodeSelection.create(tr.doc, at));
          return true;
        })
        .run();
    },
  }));

  return (
    <>
      <EditorToolbar
        editor={editor}
        label={label}
        compact={compact}
        blocked={blocked}
        onImages={onImages}
        onMarkdown={onMarkdown}
      />
      <EditorContent editor={editor} className="min-w-0" />
    </>
  );
}
