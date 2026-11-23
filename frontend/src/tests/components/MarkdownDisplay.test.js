import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import DisplayParsedContent from '@/components/atoms/DisplayParsedContent';
import MarkdownEditor from '@/components/atoms/MarkdownEditor';
import NotificationItem from '@/components/atoms/SingleNotification';
import { processContent } from '@/lib/ContentProcessor/processContent';
import { imageProcessor } from '@/lib/ContentProcessor/imageProcessor';
import { pdfProcessor } from '@/lib/ContentProcessor/pdfProcessor';

// jsdom does not provide the MessageChannel used by React's browser server build.
jest.mock('react-dom/server', () =>
  jest.requireActual('react-dom/server.node'),
);

jest.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: { isConnected: false } }),
}));
jest.mock('@/components/molecules/TextEditOptions', () => () => null);
jest.mock(
  '@/components/atoms/DrepGovActionSubmitCard',
  () =>
    function ActionCard({ hash }) {
      return <span data-testid="action-card">{hash}</span>;
    },
);

const source =
  '# Heading\n\n<img src="x" onerror="example()"><script>example()</script><a href="javascript:example()">link</a>';
const expectDisplayOnly = (container) => {
  expect(container.querySelector('script')).toBeNull();
  expect(container.querySelector('[onerror]')).toBeNull();
  expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
  expect(container.querySelector('h1')).toHaveTextContent('Heading');
};

it('displays note and response text through their shared component', () => {
  const { container } = render(
    <DisplayParsedContent content={processContent(source)} />,
  );
  expectDisplayOnly(container);
});

it('displays the editor preview through the shared renderer', () => {
  function Editor() {
    const { control } = useForm({ defaultValues: { text: source } });
    return <MarkdownEditor control={control} errors={{}} name="text" />;
  }
  const { container } = render(<Editor />);
  fireEvent.click(screen.getByText('Preview'));
  expectDisplayOnly(container);
});

it('displays notification text through the shared renderer', () => {
  const { container } = render(
    <NotificationItem
      notification={{
        id: 1,
        title: 'Update',
        message: source,
        isRead: false,
        createdAt: '2026-01-01',
      }}
      onMarkAsRead={() => {}}
      onMarkAsUnread={() => {}}
    />,
  );
  expectDisplayOnly(container);
});

it('preserves image and PDF layout and treats labels as text', () => {
  const source =
    '![Picture](https://example.org/picture.png)\n\n[Report](https://example.org/report.pdf)';
  const parts = processContent(source);
  expect(imageProcessor(source).filter(React.isValidElement)).toHaveLength(1);
  expect(pdfProcessor(source).filter(React.isValidElement)).toHaveLength(1);
  const { container } = render(<DisplayParsedContent content={parts} />);
  expect(screen.getByAltText('Picture')).toHaveClass('absolute', 'rounded-lg');
  expect(screen.getByAltText('Picture').parentElement).toHaveClass(
    'relative',
    'xl:w-3/4',
  );
  expect(screen.getByText('report.pdf').closest('a')).toHaveAttribute(
    'href',
    'https://example.org/report.pdf',
  );
  expect(screen.getByAltText('Report pdf')).toHaveAttribute(
    'src',
    '/svgs/notesvgs/pdf.svg',
  );
  expect(container.querySelector('a')).toHaveAttribute('target', '_blank');
  expect(
    container.querySelector('a').closest('.parsed-content'),
  ).not.toBeNull();
});

it('keeps attribute-like labels and filenames as literal values', () => {
  const parts = processContent(
    '![x" onerror="example](https://example.org/picture.png)\n\n[<img src=x onerror=example>](https://example.org/<img>.pdf)',
  );
  const { container } = render(<DisplayParsedContent content={parts} />);
  expect(container.querySelector('[onerror]')).toBeNull();
  expect(container.querySelectorAll('img')).toHaveLength(2);
  expect(screen.getByText('<img>.pdf')).toBeInTheDocument();
});

it.each([
  [
    '[Video](https://www.youtube.com/watch?v=abc123)',
    'https://www.youtube.com/embed/abc123',
  ],
  ['[Video](https://vimeo.com/12345)', 'https://player.vimeo.com/video/12345'],
])('keeps a supported video embed: %s', (source, url) => {
  const { container } = render(
    <DisplayParsedContent content={processContent(source)} />,
  );
  expect(container.querySelectorAll('iframe')).toHaveLength(1);
  expect(container.querySelector('iframe')).toHaveAttribute('src', url);
});

it('keeps governance action data as a React value', () => {
  render(
    <DisplayParsedContent
      content={processContent("[gov_action hash='<img onerror=example>']")}
    />,
  );
  expect(screen.getByTestId('action-card')).toHaveTextContent(
    '<img onerror=example>',
  );
  expect(screen.getByTestId('action-card').querySelector('img')).toBeNull();
});

it.each([
  '![Picture](https://example.org/picture.png)',
  '[Report](https://example.org/report.pdf)',
])('preserves list structure around media: %s', (media) => {
  const { container } = render(
    <DisplayParsedContent
      content={processContent(`- Before\n- ${media}\n- After`)}
    />,
  );
  expect(container.querySelectorAll('ul')).toHaveLength(1);
  const items = container.querySelectorAll('li');
  expect(items).toHaveLength(3);
  expect(items[0]).toHaveTextContent('Before');
  expect(items[1].querySelector('img')).not.toBeNull();
  expect(items[2]).toHaveTextContent('After');
});

it.each([
  '`![Picture](https://example.org/picture.png)`',
  '```md\n![Picture](https://example.org/picture.png)\n```',
  '```md\n[Report](https://example.org/report.pdf)\n```',
])('keeps media examples inside code: %s', (source) => {
  const { container } = render(
    <DisplayParsedContent content={processContent(source)} />,
  );
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelectorAll('code')).toHaveLength(1);
  expect(container.querySelector('code')).not.toBeEmptyDOMElement();
});

it('preserves a media list in the editor preview', () => {
  function Editor() {
    const { control } = useForm({
      defaultValues: {
        text: '- Before\n- ![Picture](https://example.org/picture.png)\n- After',
      },
    });
    return <MarkdownEditor control={control} errors={{}} name="text" />;
  }
  const { container } = render(<Editor />);
  fireEvent.click(screen.getByText('Preview'));
  expect(container.querySelectorAll('ul')).toHaveLength(1);
  expect(container.querySelectorAll('li')).toHaveLength(3);
  expect(screen.getByAltText('Picture').closest('li')).not.toBeNull();
});
