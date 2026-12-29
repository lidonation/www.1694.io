'use client';

import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Textarea } from '@ui-sdk/react/textarea';
import { cx } from '@/components/ui/classes';
import { useRememberedView } from '@/hooks/useSettings';
import { editorViewSetting } from '@/lib/settings/definitions';
import { loadRichTextEditor } from './loadRichTextEditor';
import type {
  MarkdownEditorHandle,
  MarkdownEditorProps,
} from './MarkdownEditor.types';

type RichModule = Awaited<ReturnType<typeof loadRichTextEditor>>;
type View = 'formatted' | 'markdown' | 'unsupported';

/** Focus follows an upload only if the writer has not moved somewhere else. */
function mayTakeFocus(field: HTMLElement) {
  const active = field.ownerDocument.activeElement;
  return (
    !field.closest('[hidden]') &&
    (active === field.ownerDocument.body ||
      active === field ||
      (active?.closest('form') === field.closest('form') &&
        !!active?.matches('[data-slot="file-input-trigger"]')))
  );
}

/**
 * A Markdown field with a formatted view. It is a plain text box until that
 * view loads, when it cannot load, and for text the view would change.
 */
export function MarkdownEditor({
  ref,
  label,
  value,
  onValueChange,
  reader,
  compact,
  onImages,
  fieldDescription,
  minHeight = 'min-h-32',
  className,
  id,
  'aria-describedby': describedBy,
  ...field
}: MarkdownEditorProps) {
  const fallbackId = useId();
  const fieldId = id ?? fallbackId;
  const [rich, setRich] = useState<RichModule | 'failed' | null>(null);
  const [remembered, remember] = useRememberedView(editorViewSetting);
  const [unsupported, setUnsupported] = useState(false);
  const view: View = unsupported ? 'unsupported' : remembered;
  const frame = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const formatted = useRef<MarkdownEditorHandle>(null);
  const caret = useRef<number | null>(null);
  const focusNext = useRef(false);
  const latest = useRef({ value, reader });
  useLayoutEffect(() => {
    latest.current = { value, reader };
  });

  useEffect(() => {
    let live = true;
    let release = () => {};
    loadRichTextEditor().then(
      (loaded) => {
        if (!live) return;
        const show = () => {
          const { value: text, reader: rules } = latest.current;
          if (!loaded.markdownToDocument(text, rules)) setUnsupported(true);
          setRich(loaded);
        };
        // Swapping the box under someone who is typing would lose the cursor,
        // and doing it as they leave could move the button they are pressing.
        const text = box.current;
        const busy = () => text?.ownerDocument.activeElement === text;
        if (!text || !busy()) return show();
        let timer: ReturnType<typeof setTimeout>;
        const leave = () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (busy()) return;
            release();
            show();
          }, 300);
        };
        text.addEventListener('blur', leave);
        release = () => {
          clearTimeout(timer);
          text.removeEventListener('blur', leave);
        };
      },
      () => {
        if (live) setRich('failed');
      },
    );
    return () => {
      live = false;
      release();
    };
  }, []);

  useLayoutEffect(() => {
    if (focusNext.current) {
      focusNext.current = false;
      (formatted.current ?? box.current)?.focus();
    }
  }, [view]);

  useLayoutEffect(() => {
    const text = box.current;
    if (!text || caret.current === null) return;
    text.setSelectionRange(caret.current, caret.current);
    caret.current = null;
    if (mayTakeFocus(text)) text.focus();
  }, [value]);

  useEffect(() => {
    // A label focuses a native field on its own, but not the formatted view.
    const name = frame.current
      ?.closest('[data-slot="field"]')
      ?.querySelector('[data-slot="field-label"]');
    const enter = () => formatted.current?.focus();
    name?.addEventListener('click', enter);
    return () => name?.removeEventListener('click', enter);
  }, []);

  useImperativeHandle(ref, () => ({
    focus: () => (formatted.current ?? box.current)?.focus(),
    insertImage: (url) => {
      if (formatted.current) return formatted.current.insertImage(url);
      const text = box.current;
      if (!text) return;
      const start = text.selectionStart;
      caret.current = start + 2;
      onValueChange(
        `${text.value.slice(0, start)}![](${url})${text.value.slice(start)}`,
      );
    },
  }));

  const loaded = rich && rich !== 'failed' ? rich : null;
  const showFormatted = loaded && view === 'formatted';
  const switchTo = (next: 'formatted' | 'markdown') => {
    focusNext.current = true;
    if (next === 'markdown') {
      setUnsupported(false);
      return remember('markdown');
    }
    const fits = loaded?.markdownToDocument(value, reader);
    focusNext.current = !!fits;
    setUnsupported(!fits);
    if (fits) remember('formatted');
  };
  const blocked = field.disabled || field.readOnly;

  return (
    <div
      ref={frame}
      data-slot="markdown-editor"
      className={cx(
        'rounded-medium border-border-control bg-surface-raised text-text-primary flex min-w-0 flex-col border',
        'has-[[data-editor-text]:focus-visible]:outline-focus-ring has-[[data-editor-text]:focus-visible]:outline-2 has-[[data-editor-text]:focus-visible]:outline-offset-2',
        'has-[[aria-invalid=true]]:border-status-danger has-[[aria-invalid=true]]:ring-status-danger has-[[aria-invalid=true]]:ring-1 has-[[aria-invalid=true]]:ring-inset',
        className,
      )}
    >
      {showFormatted ? (
        <loaded.RichTextEditor
          ref={formatted}
          id={fieldId}
          label={label}
          value={value}
          onValueChange={onValueChange}
          onUnsupported={() => setUnsupported(true)}
          onMarkdown={() => switchTo('markdown')}
          onBlur={field.onBlur}
          reader={reader}
          compact={compact}
          onImages={onImages}
          minHeight={minHeight}
          blocked={blocked}
          required={field.required}
          aria-invalid={field['aria-invalid']}
          aria-describedby={cx(fieldDescription, describedBy)}
        />
      ) : (
        <>
          {loaded ? (
            <loaded.MarkdownBar
              unsupported={view === 'unsupported' && !!value}
              blocked={blocked}
              onFormatted={() => switchTo('formatted')}
            />
          ) : (
            rich !== 'failed' && (
              <div
                aria-hidden="true"
                className="border-border-subtle h-11 border-b"
              />
            )
          )}
          <Textarea
            rows={5}
            {...field}
            // An undefined value would remove the description the field gives it.
            {...(describedBy ? { 'aria-describedby': describedBy } : {})}
            ref={box}
            id={fieldId}
            aria-label={field['aria-label']}
            value={value}
            onValueChange={(next) => onValueChange(next)}
            data-editor-text=""
            className={cx(
              'type-body text-text-primary p-space-3 w-full min-w-0 resize-y bg-transparent outline-none',
              'data-disabled:bg-surface-sunken data-disabled:text-text-secondary data-disabled:cursor-not-allowed',
              loaded && 'type-mono',
              minHeight,
            )}
          />
        </>
      )}
    </div>
  );
}
