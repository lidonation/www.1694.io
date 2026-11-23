/** @jest-environment node */
import { renderMarkdown } from '@/lib/renderMarkdown';

it('renders Markdown before a browser is available', () => {
  expect(typeof window).toBe('undefined');
  expect(renderMarkdown('**Text** <script>example()</script>')).toBe(
    '<p><strong>Text</strong> </p>\n',
  );
});
