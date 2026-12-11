import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import {
  BreadcrumbNotice,
  BreadcrumbNoticeFrame,
} from '@/components/ui/BreadcrumbRow';

const page = (
  <BreadcrumbNoticeFrame trail={<nav aria-label="Breadcrumb">Home</nav>}>
    <section>
      <BreadcrumbNotice>
        <p>Source: Cardano preview</p>
      </BreadcrumbNotice>
    </section>
  </BreadcrumbNoticeFrame>
);

test('server HTML keeps a framed notice before the browser moves it', () => {
  expect(renderToString(page)).toContain('Source: Cardano preview');
});

test('the browser moves a framed notice to the end of the breadcrumb row', () => {
  const { container } = render(page);
  const notices = container.querySelector<HTMLElement>(
    '[data-breadcrumb-notices]',
  );
  expect(notices).toContainElement(screen.getByText('Source: Cardano preview'));
  expect(container.querySelector('section')).toBeEmptyDOMElement();
});

test('a notice outside a frame stays where it is rendered', () => {
  const { container } = render(
    <section>
      <BreadcrumbNotice>
        <p>Source: Cardano preview</p>
      </BreadcrumbNotice>
    </section>,
  );
  expect(container.querySelector('section')).toHaveTextContent(
    'Source: Cardano preview',
  );
});
