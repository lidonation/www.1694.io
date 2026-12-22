'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  Bold,
  ChevronDown,
  Code,
  Image,
  Italic,
  Link,
  List,
  ListOrdered,
  Quote,
  Redo2,
  SquareCode,
  Table,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Field as UiField } from '@ui-sdk/react/field';
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input';
import {
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from '@ui-sdk/react/menu';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import { Toggle } from '@ui-sdk/react/toggle';
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
} from '@ui-sdk/react/toolbar';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Field } from '@/components/ui/Field';
import { httpsDestination } from '@/lib/userMarkdown';

const tool = cx(
  'rounded-small text-text-secondary ui-hover:bg-state-hover ui-hover:text-text-primary inline-flex h-9 min-w-9 cursor-pointer items-center justify-center max-md:h-11 max-md:min-w-10',
  'data-pressed:bg-state-hover data-pressed:text-action-primary',
  'data-disabled:cursor-not-allowed data-disabled:opacity-50',
  focusRing,
);
const bar =
  'border-border-subtle flex min-h-11 flex-wrap items-center gap-x-1 border-b p-1';
const panel =
  'rounded-medium border-border-control bg-surface-raised text-text-primary border shadow-lg';
/** Keeps the text selected while a button is pressed with a mouse or finger. */
const keepSelection = (event: React.MouseEvent) => event.preventDefault();

function Glyph({ icon: Shape }: { icon: LucideIcon }) {
  return <Shape aria-hidden="true" size={18} />;
}

/**
 * Phones keep the tools people reach for; the rest have typing shortcuts.
 * They are left out rather than hidden, so arrow keys never stop on them.
 */
const phoneWidth = '(width < 48rem)';
function watchWidth(notify: () => void) {
  const media = window.matchMedia?.(phoneWidth);
  media?.addEventListener('change', notify);
  return () => media?.removeEventListener('change', notify);
}
const isPhone = () => window.matchMedia?.(phoneWidth).matches ?? false;

function Rule() {
  return <ToolbarSeparator className="bg-border-subtle mx-1 h-5 w-px" />;
}

export function MarkdownBar({
  unsupported,
  blocked,
  onFormatted,
}: {
  unsupported: boolean;
  blocked?: boolean;
  onFormatted: () => void;
}) {
  const t = useTranslations('markdownEditor');
  return (
    <div className={cx(bar, 'justify-between ps-3')}>
      <p role="status" className="type-body-small text-text-secondary">
        {t(unsupported ? 'unsupported' : 'editingMarkdown')}
      </p>
      <Button
        type="button"
        variant="text"
        disabled={blocked}
        onClick={onFormatted}
      >
        {t('showFormatted')}
      </Button>
    </div>
  );
}

function LinkForm({ editor, close }: { editor: Editor; close: () => void }) {
  const t = useTranslations('markdownEditor');
  const inLink = editor.isActive('link');
  const needsText = editor.state.selection.empty && !inLink;
  const [url, setUrl] = useState(
    String(editor.getAttributes('link').href ?? ''),
  );
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const save = () => {
    const typed = url.trim();
    const href = httpsDestination(
      /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`,
    );
    if (!typed || !href) return setInvalid(true);
    const chain = editor.chain().focus();
    if (needsText)
      chain
        .insertContent({
          type: 'text',
          text: text.trim() || href,
          marks: [{ type: 'link', attrs: { href } }],
        })
        .unsetMark('link')
        .run();
    else chain.extendMarkRange('link').setLink({ href }).run();
    close();
  };
  // Not a form of its own: it opens inside the form that sends the text.
  const submitOnEnter = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    save();
  };
  return (
    <div className="flex flex-col gap-3">
      {needsText && (
        <Field
          label={t('linkText')}
          value={text}
          onValueChange={(next) => setText(next)}
          onKeyDown={submitOnEnter}
        />
      )}
      <Field
        label={t('linkAddress')}
        error={invalid ? t('linkProblem') : undefined}
        data-autofocus
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="https://"
        value={url}
        onValueChange={(next) => {
          setUrl(next);
          setInvalid(false);
        }}
        onKeyDown={submitOnEnter}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={save}>
          {t('saveLink')}
        </Button>
        {inLink && (
          <Button
            type="button"
            variant="text"
            onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run();
              close();
            }}
          >
            {t('removeLink')}
          </Button>
        )}
      </div>
    </div>
  );
}

const headings = { 2: 'heading', 3: 'subheading', 4: 'smallHeading' } as const;

export function EditorToolbar({
  editor,
  label,
  compact,
  blocked,
  onImages,
  onMarkdown,
}: {
  editor: Editor;
  label: string;
  compact?: boolean;
  blocked?: boolean;
  onImages?: (files: File[]) => void;
  onMarkdown: () => void;
}) {
  const t = useTranslations('markdownEditor');
  const [linking, setLinking] = useState(false);
  const wide = !useSyncExternalStore(watchWidth, isPhone, () => false);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      link: current.isActive('link'),
      bullets: current.isActive('bulletList'),
      numbers: current.isActive('orderedList'),
      quote: current.isActive('blockquote'),
      code: current.isActive('code'),
      codeBlock: current.isActive('codeBlock'),
      table: current.isActive('table'),
      level: current.isActive('heading')
        ? Number(current.getAttributes('heading').level)
        : 0,
      picture: current.isActive('image')
        ? String(current.getAttributes('image').alt ?? '')
        : null,
      undo: current.can().undo(),
      redo: current.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  const toggle = (
    pressed: boolean,
    name: Parameters<typeof t>[0],
    icon: LucideIcon,
    press: () => void,
  ) => (
    <Toggle
      pressed={pressed}
      onPressedChange={press}
      onMouseDown={keepSelection}
      disabled={blocked}
      aria-label={t(name)}
      title={t(name)}
      className={tool}
    >
      <Glyph icon={icon} />
    </Toggle>
  );
  const button = (
    name: Parameters<typeof t>[0],
    content: ReactNode,
    press: () => void,
    disabled = false,
  ) => (
    <ToolbarButton
      type="button"
      onMouseDown={keepSelection}
      onClick={press}
      disabled={blocked || disabled}
      aria-label={t(name)}
      title={t(name)}
      className={tool}
    >
      {content}
    </ToolbarButton>
  );
  // Levels a text already uses and the menu does not offer read as headings.
  const level = state.level === 1 ? 2 : Math.min(state.level, 4);
  const styleName = level ? headings[level as 2 | 3 | 4] : 'text';
  const tableAction = (name: Parameters<typeof t>[0], press: () => void) => (
    <Button
      type="button"
      variant="text"
      disabled={blocked}
      onMouseDown={keepSelection}
      onClick={press}
    >
      {t(name)}
    </Button>
  );
  return (
    <>
      <Toolbar aria-label={t('toolbar', { field: label })} className={bar}>
        {!compact && (
          <>
            <Menu>
              <ToolbarButton
                render={<MenuTrigger />}
                disabled={blocked}
                aria-label={t('textStyle', { style: t(styleName) })}
                className={cx(
                  tool,
                  'type-label text-text-primary justify-between gap-2 px-2',
                )}
              >
                {t(styleName)}
                <Glyph icon={ChevronDown} />
              </ToolbarButton>
              <MenuContent
                align="start"
                sideOffset={4}
                finalFocus="none"
                className={cx(panel, 'min-w-48 p-1')}
              >
                <MenuRadioGroup
                  aria-label={t('style')}
                  value={String(level)}
                  onValueChange={(next) => {
                    const chosen = Number(next);
                    if (chosen)
                      run()
                        .setHeading({ level: chosen as 2 | 3 | 4 })
                        .run();
                    else run().setParagraph().run();
                  }}
                >
                  {([0, 2, 3, 4] as const).map((option) => (
                    <MenuRadioItem
                      key={option}
                      value={String(option)}
                      closeOnSelect
                      className="type-body rounded-small data-highlighted:bg-state-hover data-checked:bg-surface-sunken flex h-11 cursor-pointer items-center px-3 data-checked:font-semibold"
                    >
                      {t(option ? headings[option] : 'text')}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
              </MenuContent>
            </Menu>
            <Rule />
          </>
        )}
        {toggle(state.bold, 'bold', Bold, () => run().toggleBold().run())}
        {toggle(state.italic, 'italic', Italic, () =>
          run().toggleItalic().run(),
        )}
        <Popover open={linking} onOpenChange={(open) => setLinking(open)}>
          <ToolbarButton
            type="button"
            render={<PopoverTrigger />}
            onMouseDown={keepSelection}
            disabled={blocked}
            aria-label={t('link')}
            title={t('link')}
            data-pressed={state.link || undefined}
            className={tool}
          >
            <Glyph icon={Link} />
          </ToolbarButton>
          <PopoverContent
            align="start"
            sideOffset={4}
            initialFocus="[data-autofocus]"
            className={cx(panel, 'w-72 max-w-[calc(100vw-2rem)] p-4')}
          >
            <PopoverTitle className="sr-only">{t('link')}</PopoverTitle>
            <LinkForm editor={editor} close={() => setLinking(false)} />
          </PopoverContent>
        </Popover>
        <Rule />
        {toggle(state.bullets, 'bullets', List, () =>
          run().toggleBulletList().run(),
        )}
        {toggle(state.numbers, 'numbers', ListOrdered, () =>
          run().toggleOrderedList().run(),
        )}
        {toggle(state.quote, 'quote', Quote, () =>
          run().toggleBlockquote().run(),
        )}
        {!compact && (
          <>
            <Rule />
            {wide &&
              toggle(state.code, 'code', Code, () => run().toggleCode().run())}
            {wide &&
              toggle(state.codeBlock, 'codeBlock', SquareCode, () =>
                run().toggleCodeBlock().run(),
              )}
            {button(
              'table',
              <Glyph icon={Table} />,
              () =>
                run()
                  .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                  .command(({ tr }) => {
                    // Leaves a line to go on writing under a last table.
                    if (tr.doc.lastChild?.type.name === 'table')
                      tr.insert(
                        tr.doc.content.size,
                        editor.schema.nodes.paragraph.create(),
                      );
                    return true;
                  })
                  .run(),
              state.table,
            )}
          </>
        )}
        {onImages && (
          // Its own field, so it does not take the label of the text's field.
          <UiField className="contents">
            <FileInput
              className="contents"
              value={[]}
              accept="image/*"
              multiple
              disabled={blocked}
              announcement={() => null}
              onValueChange={(files) => onImages([...files])}
            >
              <ToolbarButton
                render={<FileInputTrigger />}
                disabled={blocked}
                aria-label={t('image')}
                title={t('image')}
                className={tool}
              >
                <Glyph icon={Image} />
              </ToolbarButton>
            </FileInput>
          </UiField>
        )}
        {!compact && wide && (
          <>
            <Rule />
            {button(
              'undo',
              <Glyph icon={Undo2} />,
              () => run().undo().run(),
              !state.undo,
            )}
            {button(
              'redo',
              <Glyph icon={Redo2} />,
              () => run().redo().run(),
              !state.redo,
            )}
          </>
        )}
        <ToolbarButton
          type="button"
          disabled={blocked}
          onClick={onMarkdown}
          className={cx(tool, 'type-label ms-auto px-2')}
        >
          {t('showMarkdown')}
        </ToolbarButton>
      </Toolbar>
      {state.table && (
        <div
          role="group"
          aria-label={t('tableTools')}
          className="border-border-subtle flex flex-wrap border-b"
        >
          {tableAction('addRow', () => run().addRowAfter().run())}
          {tableAction('addColumn', () => run().addColumnAfter().run())}
          {tableAction('deleteRow', () => run().deleteRow().run())}
          {tableAction('deleteColumn', () => run().deleteColumn().run())}
          {tableAction('deleteTable', () => run().deleteTable().run())}
        </div>
      )}
      {state.picture !== null && (
        <div className="border-border-subtle border-b p-3">
          <Field
            label={t('describeImage')}
            value={state.picture}
            disabled={blocked}
            onValueChange={(alt) =>
              // A changed picture is a new node, so it is selected again.
              editor
                .chain()
                .updateAttributes('image', { alt })
                .setNodeSelection(editor.state.selection.from)
                .run()
            }
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                return;
              event.preventDefault();
              editor.commands.focus();
            }}
          />
        </div>
      )}
    </>
  );
}
