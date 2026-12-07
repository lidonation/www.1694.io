import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { RouteSkeleton, TimelineSkeleton } from '@/components/ui/ShapedLoader';

test('route skeleton announces one heading and reserves the main and side regions', () => {
  const { container } = render(
    <RouteSkeleton label="Loading profile" shape="profile" />,
  );
  expect(
    screen.getByRole('heading', { level: 1, name: 'Loading profile' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Loading profile');
  expect(
    container.querySelector('[data-loading-slot="aside"]'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('timeline skeleton reserves an epoch and three date-and-entry rows', () => {
  const { container } = render(<TimelineSkeleton label="Loading activity" />);
  expect(container.querySelector('[data-epoch-skeleton]')).toBeInTheDocument();
  expect(container.querySelectorAll('[data-activity-skeleton]')).toHaveLength(
    3,
  );
});
