import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { EndpointFilter } from '@/components/apiDocs/EndpointFilter';
import { IntlProvider } from '@/components/providers/IntlProvider';
import en from '../../../../messages/en.json';

const group = (name: string, endpoints: string[]) => (
  <li key={name}>
    <div>
      <a href="#group">{name}</a>
    </div>
    <ul>
      {endpoints.map((endpoint) => (
        <li key={endpoint}>
          <a href="#endpoint">{endpoint}</a>
        </li>
      ))}
    </ul>
  </li>
);

test('shows only the endpoints that match, and says when none does', () => {
  render(
    <IntlProvider locale="en" messages={en}>
      <div className="t-doc__sidebar">
        <EndpointFilter />
        <ul className="scalar-sidebar-items">
          <li>
            <a href="#introduction">Introduction</a>
          </li>
          {group('Governance actions', [
            'List governance actions',
            'List votes',
          ])}
          {group('DReps', ['List DReps', 'List a DRep’s votes'])}
        </ul>
      </div>
    </IntlProvider>,
  );
  const type = (value: string) =>
    fireEvent.change(screen.getByLabelText('Find an endpoint'), {
      target: { value },
    });
  const shown = () =>
    screen.queryAllByRole('link').map((link) => link.textContent);
  const all = shown();

  type('VOTES');
  expect(shown()).toEqual([
    'Governance actions',
    'List votes',
    'DReps',
    'List a DRep’s votes',
  ]);
  expect(screen.getByRole('status')).toHaveTextContent('2 endpoints match.');

  // The name of a group finds everything in it.
  type('governance');
  expect(shown()).toEqual([
    'Governance actions',
    'List governance actions',
    'List votes',
  ]);

  type('zebra');
  expect(shown()).toEqual([]);
  expect(screen.getByRole('status')).toHaveTextContent('No endpoint matches.');

  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(shown()).toEqual(all);
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
});
