import { fireEvent, screen } from '@testing-library/react';
import { useRef } from 'react';
import { expect, test } from 'vitest';
import { UnverifiedNameBadge } from '@/components/dreps/UnverifiedNameBadge';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';

function Example() {
  const card = useRef<HTMLDivElement>(null);
  return (
    <div ref={card}>
      Everstake <UnverifiedNameBadge cardRef={card} />
    </div>
  );
}

test('the badge opens an explanation of why the name is unverified', async () => {
  renderUi(<Example />);
  expect(screen.getByText('Unverified')).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Why this name is unverified' }),
  );
  const panel = await screen.findByRole('dialog', {
    name: 'Name not verified',
  });
  expect(panel).toHaveTextContent(
    /changed after registering it on-chain.*Only the name is shown/,
  );
  await expectNoAxeViolations(panel);
});
