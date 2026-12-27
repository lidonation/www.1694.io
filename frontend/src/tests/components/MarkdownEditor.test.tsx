import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createRef, useEffect, useState } from 'react';
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field';
import { beforeEach, expect, test, vi } from 'vitest';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import type {
  MarkdownEditorHandle,
  MarkdownEditorProps,
} from '@/components/editor/MarkdownEditor.types';
import { loadRichTextEditor } from '@/components/editor/loadRichTextEditor';
import * as rich from '@/components/editor/RichTextEditor';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/components/editor/loadRichTextEditor', () => ({
  loadRichTextEditor: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(loadRichTextEditor).mockResolvedValue(rich);
  // jsdom has no text layout, which the editor reads to keep the cursor in view.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

const upload = '/attachments/files/11111111-1111-4111-8111-111111111111';
const saved = vi.fn();
let replace: (value: string) => void;
function Form({
  initial = '',
  ...props
}: Partial<MarkdownEditorProps> & { initial?: string }) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    replace = setValue;
  }, []);
  return (
    <Field>
      <FieldLabel>Note</FieldLabel>
      <MarkdownEditor
        label="Note"
        reader="site"
        value={value}
        onValueChange={(next) => {
          saved(next);
          setValue(next);
        }}
        {...props}
      />
    </Field>
  );
}
beforeEach(() => saved.mockClear());

const formatted = async () => {
  const box = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(
      '[data-editor-text][contenteditable]',
    );
    expect(found).not.toBeNull();
    return found!;
  });
  return box;
};
const focused = async () => {
  const box = await formatted();
  await waitFor(() => expect(box).toHaveFocus());
};
const click = async (target: Element) => {
  await act(async () => {
    fireEvent.click(target);
  });
};
const type = (box: Element, value: string) =>
  fireEvent.input(box, { target: { value } });
const press = (name: string) => click(screen.getByRole('button', { name }));
const selectAll = async (box: HTMLElement) => {
  act(() => box.focus());
  fireEvent.keyDown(box, { key: 'a', code: 'KeyA', ctrlKey: true });
};

test('is a working text box until the formatted view loads', async () => {
  let ready!: (module: typeof rich) => void;
  vi.mocked(loadRichTextEditor).mockReturnValue(
    new Promise((resolve) => {
      ready = resolve;
    }),
  );
  renderUi(<Form />);
  const box = screen.getByRole('textbox', { name: 'Note' });
  act(() => box.focus());
  type(box, 'Hello');
  await act(async () => ready(rich));
  // It waits for the writer to pause rather than take the box away.
  expect(box).toBeInTheDocument();
  expect(box).toHaveFocus();
  act(() => box.blur());
  expect(await formatted()).toHaveTextContent('Hello');
  expect(box).not.toBeInTheDocument();
});

test('stays a text box when the formatted view cannot load', async () => {
  vi.mocked(loadRichTextEditor).mockRejectedValue(new Error('offline'));
  renderUi(<Form initial="Hello" />);
  await act(async () => {});
  const box = screen.getByRole('textbox', { name: 'Note' });
  type(box, 'Hello!');
  expect(saved).toHaveBeenLastCalledWith('Hello!');
});

test('opening a text never rewrites it', async () => {
  renderUi(<Form initial={'* one\n* __two__'} />);
  const box = await formatted();
  expect(within(box).getByText('two').tagName).toBe('STRONG');
  act(() => box.focus());
  act(() => box.blur());
  expect(saved).not.toHaveBeenCalled();
});

test('formatting from the toolbar is saved as Markdown', async () => {
  renderUi(<Form initial="Vote no" />);
  const box = await formatted();
  await selectAll(box);
  await press('Bold');
  expect(saved).toHaveBeenLastCalledWith('**Vote no**');
  await press('Bulleted list');
  expect(saved).toHaveBeenLastCalledWith('- **Vote no**');
  await press('Undo');
  expect(saved).toHaveBeenLastCalledWith('**Vote no**');
});

test('a link must be one that readers can open', async () => {
  renderUi(<Form initial="Vote" />);
  const box = await formatted();
  await selectAll(box);
  await press('Add or change a link');
  const address = await screen.findByLabelText('Web address');
  type(address, 'http://a.io');
  fireEvent.keyDown(address, { key: 'Enter' });
  expect(
    await screen.findByText('Enter an address that starts with https://'),
  ).toBeVisible();
  expect(address).toHaveAttribute('aria-invalid', 'true');
  type(address, '1694.io');
  fireEvent.keyDown(address, { key: 'Enter' });
  expect(saved).toHaveBeenLastCalledWith('[Vote](https://1694.io/)');
});

test('text the formatted view would change opens as Markdown', async () => {
  const source = 'Some <b>bold</b> text';
  renderUi(<Form initial={source} />);
  await screen.findByText(/uses Markdown that the formatted view would change/);
  const box = screen.getByRole('textbox', { name: 'Note' });
  expect(box).toHaveValue(source);
  await click(screen.getByRole('button', { name: 'Show formatting' }));
  expect(box).toHaveValue(source);
  fireEvent.input(box, { target: { value: 'Some **bold** text' } });
  await click(screen.getByRole('button', { name: 'Show formatting' }));
  await focused();
});

test('switching to Markdown and back keeps the text and the focus', async () => {
  renderUi(<Form initial="**Vote** no" />);
  await formatted();
  await press('Edit as Markdown');
  const box = screen.getByRole('textbox', { name: 'Note' });
  expect(box).toHaveValue('**Vote** no');
  expect(box).toHaveFocus();
  await press('Show formatting');
  await focused();
  expect(saved).not.toHaveBeenCalled();
});

test('shows text that changes outside it, such as a restored draft', async () => {
  renderUi(<Form initial="Old" />);
  const box = await formatted();
  act(() => replace('A **draft**'));
  expect(within(box).getByText('draft').tagName).toBe('STRONG');
  act(() => replace(''));
  expect(box).toHaveTextContent('');
  act(() => replace('Was ~~old~~'));
  expect(await screen.findByRole('textbox', { name: 'Note' })).toHaveValue(
    'Was ~~old~~',
  );
  expect(saved).not.toHaveBeenCalled();
});

test('an added picture can be described', async () => {
  const ref = createRef<MarkdownEditorHandle>();
  renderUi(<Form ref={ref} initial="Vote" />);
  const box = await formatted();
  act(() => ref.current!.focus());
  await act(async () => ref.current!.insertImage(upload));
  expect(box.querySelector('img')).not.toBeNull();
  const description = await screen.findByLabelText('Describe this picture');
  await act(async () => type(description, 'C'));
  expect(description).toBeInTheDocument();
  await act(async () => type(description, 'Chart'));
  expect(saved).toHaveBeenLastCalledWith(`![Chart](${upload})Vote`);
});

test('pictures can be chosen or pasted only where they are accepted', async () => {
  const onImages = vi.fn();
  const picture = new File(['x'], 'a.png', { type: 'image/png' });
  renderUi(<Form onImages={onImages} />);
  fireEvent.paste(await formatted(), {
    clipboardData: { files: [picture], getData: () => '', types: ['Files'] },
  });
  expect(onImages).toHaveBeenCalledWith([picture]);
  fireEvent.paste(await formatted(), {
    clipboardData: {
      files: [picture],
      getData: (type: string) => (type === 'text/plain' ? 'Words' : ''),
      types: ['Files', 'text/plain'],
    },
  });
  expect(onImages).toHaveBeenCalledTimes(1);
  expect(saved).toHaveBeenLastCalledWith('Words');
  expect(screen.getByRole('button', { name: 'Add a picture' })).toBeVisible();
});

test('a picture pasted from another site is left out', async () => {
  renderUi(<Form />);
  const html = '<p>Before<img src="https://a.io/track.png">after</p>';
  fireEvent.paste(await formatted(), {
    clipboardData: {
      files: [],
      getData: (type: string) => (type === 'text/html' ? html : ''),
      types: ['text/html'],
    },
  });
  expect(saved).toHaveBeenLastCalledWith('Beforeafter');
});

test('a locked field cannot be changed', async () => {
  renderUi(<Form initial="Vote" disabled />);
  const box = await formatted();
  expect(box).toHaveAttribute('contenteditable', 'false');
  expect(box).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute(
    'data-disabled',
  );
});

test('the formatted view follows a field that is unlocked or locked later', async () => {
  let lock!: (locked: boolean) => void;
  function LockableForm() {
    const [locked, setLocked] = useState(true);
    useEffect(() => {
      lock = setLocked;
    }, []);
    return <Form disabled={locked} />;
  }
  renderUi(<LockableForm />);
  const box = await formatted();
  expect(box).toHaveAttribute('contenteditable', 'false');
  act(() => lock(false));
  expect(box).toHaveAttribute('contenteditable', 'true');
  act(() => lock(true));
  expect(box).toHaveAttribute('contenteditable', 'false');
  expect(saved).not.toHaveBeenCalled();
});

test('the hint and any problem describe both views', async () => {
  let ready!: (module: typeof rich) => void;
  vi.mocked(loadRichTextEditor).mockReturnValue(
    new Promise((resolve) => {
      ready = resolve;
    }),
  );
  renderUi(
    <Field>
      <FieldLabel>Note</FieldLabel>
      <MarkdownEditor
        label="Note"
        reader="site"
        value=""
        onValueChange={() => {}}
        fieldDescription="hint"
        aria-describedby="problem"
      />
      <FieldDescription>
        <span id="hint">Markdown works.</span>
      </FieldDescription>
      <p id="problem">Too short.</p>
    </Field>,
  );
  const both = /^(?=.*Markdown works\.)(?=.*Too short\.)/;
  expect(screen.getByRole('textbox')).toHaveAccessibleDescription(both);
  await act(async () => ready(rich));
  expect(await formatted()).toHaveAccessibleDescription(both);
});

test('is named, described and reachable by keyboard', async () => {
  const { container } = renderUi(
    <Form
      initial="Vote"
      required
      aria-invalid
      aria-describedby="problem"
      onImages={() => {}}
    />,
  );
  const box = await formatted();
  expect(box).toHaveAccessibleName('Note');
  expect(box).toHaveAttribute('aria-invalid', 'true');
  expect(box).toHaveAttribute('aria-describedby', 'problem');
  await click(screen.getByText('Note', { selector: 'label' }));
  await waitFor(() => expect(box).toHaveFocus());
  const toolbar = screen.getByRole('toolbar', { name: 'Formatting for Note' });
  const buttons = within(toolbar).getAllByRole('button');
  expect(buttons.filter((item) => item.tabIndex === 0)).toHaveLength(1);
  act(() => buttons[0].focus());
  fireEvent.keyDown(buttons[0], { key: 'ArrowRight' });
  expect(screen.getByRole('button', { name: 'Bold' })).toHaveFocus();
  await expectNoAxeViolations(container);
});

const paste = async (data: Record<string, string>) =>
  fireEvent.paste(await formatted(), {
    clipboardData: {
      files: [],
      getData: (type: string) => data[type] ?? '',
      types: Object.keys(data),
    },
  });

test('pasted words keep the spaces around them', async () => {
  renderUi(<Form initial="Vote" />);
  const box = await formatted();
  act(() => box.focus());
  await paste({ 'text/plain': 'I **will** ' });
  expect(saved).toHaveBeenLastCalledWith('I **will** Vote');
});

test('a pasted table keeps every cell in its column', async () => {
  renderUi(<Form />);
  await paste({
    'text/html':
      '<table><tr><th><p>Cost</p><p>in ada</p></th><th><ul><li>a</li><li>b</li></ul></th></tr><tr><td colspan="2">None</td></tr></table>',
  });
  expect(saved).toHaveBeenLastCalledWith(
    '| Cost in ada | a b |\n| ----------- | --- |\n| None        |     |',
  );
});

test('a pasted table with broken spans is still a table', async () => {
  renderUi(<Form />);
  await paste({
    'text/html':
      '<table><tr><th rowspan="0">a</th><th colspan="x">b</th></tr><tr><td>1</td><td>2</td></tr></table>',
  });
  expect(saved).toHaveBeenLastCalledWith('| a | b |\n| - | - |\n| 1 | 2 |');
});

test('a rationale keeps its file links when they are cut and pasted', async () => {
  renderUi(<Form reader="anchor" />);
  await paste({
    'text/html': '<p data-pm-slice="0 0 []"><a href="ipfs://bafy">file</a></p>',
  });
  expect(saved).toHaveBeenLastCalledWith('[file](ipfs://bafy)');
});

test('a second picture does not take over the description of the first', async () => {
  const ref = createRef<MarkdownEditorHandle>();
  renderUi(<Form ref={ref} />);
  await formatted();
  const second = upload.replace(/1$/, '2');
  await act(async () => ref.current!.insertImage(upload));
  await act(async () => ref.current!.insertImage(second));
  await act(async () =>
    type(await screen.findByLabelText('Describe this picture'), 'Chart'),
  );
  expect(saved).toHaveBeenLastCalledWith(`![Chart](${upload})![](${second})`);
});

test('a table added last leaves a line to go on writing', async () => {
  renderUi(<Form />);
  const box = await formatted();
  await press('Add a table');
  expect(box.lastElementChild?.tagName).toBe('P');
});

test('phones leave out the tools that have typing shortcuts', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  try {
    renderUi(<Form />);
    await formatted();
    expect(screen.getByRole('button', { name: 'Bold' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Block of code' })).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

test('an emptied field no longer says its text is unsupported', async () => {
  renderUi(<Form initial="Was ~~old~~" />);
  await screen.findByText(/uses Markdown that the formatted view would change/);
  act(() => replace(''));
  expect(screen.getByText('You are editing the Markdown.')).toBeVisible();
});
