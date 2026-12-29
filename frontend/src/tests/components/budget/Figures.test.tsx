import { render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, test, vi } from 'vitest';
import {
  FigureBySource,
  FigureSourceGrid,
} from '@/components/budget/FigureBySource';
import { FigureStub } from '@/components/budget/FigureStub';
import type { FigureBySourceProps } from '@/components/budget/figures.types';
import messages from '../../../../messages/en.json';
import { expectNoAxeViolations } from '../ui/helpers';
import { wholeText } from '@/tests/utils/wholeText';

const preferences = vi.hoisted(() => ({ adaAmounts: 'short', dates: 'date' }));
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences,
  }),
}));
const chain = {
  id: 'chain',
  readAt: '2026-11-19T23:59:59Z',
  value: { kind: 'ada', lovelace: '5541336000000' },
} as const;
const report = {
  id: 'report',
  label: "Cardano Builder DAO's own report",
  readAt: '2026-11-20T00:00:00Z',
  value: { kind: 'ada', lovelace: '5541337000000' },
} as const;
const props: FigureBySourceProps = {
  metric: 'Paid out',
  groupName: 'Cardano Builder DAO',
  chain,
  groupReports: true,
  reports: [report],
};
function view(ui: React.ReactNode, locale = 'en') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      now={new Date('2026-11-21T00:00:00Z')}
      timeZone="UTC"
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('source figures', () => {
  test('chain first with full precision, source dates and a neutral difference', () => {
    view(<FigureBySource {...props} />);
    const figures = screen.getAllByRole('figure');
    expect(figures[0]).toHaveAccessibleName(
      'On chain, read 19 November 2026: 5,541,336 ada',
    );
    expect(figures[1]).toHaveAccessibleName(
      "Cardano Builder DAO's own report, read 20 November 2026: 5,541,337 ada",
    );
    expect(within(figures[0]).getByText('₳ 5,541,336.00')).toBeVisible();
    expect(
      screen.getByText(wholeText('The two differ by ₳ 1.00.')).tagName,
    ).toBe('STRONG');
    expect(figures[0].querySelector('time')?.textContent).toBe(
      '19\u00a0November\u00a02026',
    );
  });
  test('a primary figure can name its reporter or the entity, with its source shown', () => {
    view(
      <>
        <FigureBySource
          metric="Awarded"
          groupName=""
          groupReports={false}
          showSource
          chain={chain}
          chainLabel="Intersect"
        />
        <FigureBySource
          metric="Distributed"
          groupName=""
          groupReports={false}
          showSource
          chain={{ ...chain, from: 'entity' }}
          chainLabel="Kijani Labs"
        />
      </>,
    );
    const [reported, own] = screen.getAllByRole('figure');
    expect(reported).toHaveAccessibleName(
      'Intersect, read 19 November 2026: 5,541,336 ada',
    );
    expect(within(reported).getByText(/Intersect · read/)).not.toHaveClass(
      'sr-only',
    );
    expect(own).toHaveAccessibleName(
      'Figure from Kijani Labs, 19 November 2026: 5,541,336 ada',
    );
    expect(within(own).getByText(/Figure from Kijani Labs ·/)).toBeVisible();
    expect(screen.queryByText(/On chain/)).toBeNull();
  });
  test('chain only has no visible source rows and preserves a real zero', () => {
    view(
      <FigureBySource
        {...props}
        chain={{ ...chain, value: { kind: 'count', value: 0 } }}
        groupReports={false}
        reports={[]}
      />,
    );
    expect(screen.getAllByRole('figure')).toHaveLength(1);
    expect(screen.getByText('0')).toBeVisible();
    expect(screen.getByText(/On chain · read/)).toHaveClass('sr-only');
    expect(
      screen.queryByText('No figure from the group'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Not published')).not.toBeInTheDocument();
  });
  test('reports elsewhere but not this metric is not zero or a stub', () => {
    const { container } = view(<FigureBySource {...props} reports={[]} />);
    expect(screen.getByText('No figure from the group')).toBeVisible();
    expect(container.textContent).not.toContain('Not published');
    expect(container.textContent).not.toContain('—');
  });
  test('keeps a quotation as published and attributes group-only knowledge', () => {
    view(
      <FigureBySource
        {...props}
        chain={undefined}
        reports={[
          {
            ...report,
            value: { kind: 'quote', text: '11.1 M ADA across 34 proposals' },
          },
        ]}
      />,
    );
    expect(screen.getByText('“11.1 M ADA across 34 proposals”')).toBeVisible();
    expect(
      screen.getByText("This is Cardano Builder DAO's own figure."),
    ).toBeVisible();
    expect(screen.queryByText(/The two differ/)).not.toBeInTheDocument();
  });
  test('agreement and own-source disagreement are words, not inferred from colours', () => {
    view(
      <FigureBySource
        {...props}
        chain={{ ...chain, value: { kind: 'count', value: 20 } }}
        reports={[
          { ...report, value: { kind: 'count', value: 20 } },
          {
            ...report,
            id: 'dashboard',
            label: "Cardano Builder DAO's KPI dashboard",
            value: { kind: 'count', value: 21 },
          },
        ]}
        showAgreement
      />,
    );
    expect(screen.getByText('Both say 20')).toBeVisible();
    expect(
      screen.getByText(
        "These do not agree, and the group's pages do not explain why",
      ),
    ).toBeVisible();
    expect(screen.getAllByRole('figure')).toHaveLength(3);
  });
  test('ADA comparison remains exact beyond safe integer range', () => {
    view(
      <FigureBySource
        {...props}
        chain={{
          ...chain,
          value: { kind: 'ada', lovelace: '9007199254740993000001' },
        }}
        reports={[
          {
            ...report,
            value: { kind: 'ada', lovelace: '9007199254740993000002' },
          },
        ]}
      />,
    );
    expect(
      screen.getByText(wholeText('The two differ by ₳ 0.000001.')),
    ).toBeVisible();
  });
  test('uses the same arrangement for all rows, with a stacking three-card grid', () => {
    const { container } = view(
      <FigureSourceGrid>
        <FigureBySource {...props} arrangement="beside" />
        <FigureBySource {...props} />
        <FigureBySource {...props} />
      </FigureSourceGrid>,
    );
    expect(container.firstElementChild).toHaveClass(
      'grid-cols-1',
      'shell:grid-cols-3',
    );
    expect(
      container.querySelectorAll('[data-arrangement="beside"] figure'),
    ).toHaveLength(2);
  });
  test('uses locale grouping without compacting amounts', () => {
    view(<FigureBySource {...props} />, 'de');
    expect(screen.getByText('₳ 5.541.336,00')).toBeVisible();
  });
  test('zero ADA stays numeric while an explicit missing value uses the stub', () => {
    view(
      <FigureBySource
        {...props}
        chain={{ ...chain, value: { kind: 'ada', lovelace: '0' } }}
        reports={[{ ...report, value: { kind: 'not-imported' } }]}
      />,
    );
    expect(screen.getByText('₳ 0.00')).toBeVisible();
    expect(screen.getByText('Not imported yet')).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

test('relative dates follow preferences but the source name retains the exact read date', () => {
  preferences.dates = 'relative';
  try {
    view(<FigureBySource {...props} />);
    expect(screen.getAllByRole('figure')[0]).toHaveAccessibleName(
      'On chain, read 19 November 2026: 5,541,336 ada',
    );
    expect(
      screen.getAllByRole('figure')[0].querySelector('time')?.textContent,
    ).not.toContain('November');
  } finally {
    preferences.dates = 'date';
  }
});
test('missing source values retain provenance in their accessible name', () => {
  view(
    <FigureBySource
      {...props}
      reports={[{ ...report, value: { kind: 'not-imported' } }]}
      arrangement="beside"
    />,
  );
  expect(screen.getAllByRole('figure')[1]).toHaveAccessibleName(
    "Cardano Builder DAO's own report, read 20 November 2026: Paid out: not imported yet",
  );
});

describe('figure stub', () => {
  test.each(['not-published', 'not-imported'] as const)(
    '%s names the metric, explains the gap and only offers a wallet link when appropriate',
    (state) => {
      view(<FigureStub metric="Paid out" state={state} />);
      expect(screen.getByRole('figure')).toHaveAccessibleName(
        `Paid out: ${state === 'not-published' ? 'not published' : 'not imported yet'}`,
      );
      if (state === 'not-published') {
        expect(
          screen.getByRole('link', { name: "Link the organisation's wallet" }),
        ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities');
        expect(
          screen.getByText('The organisation has not published this figure.'),
        ).toBeVisible();
      } else {
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(
          screen.getByText('This figure has not been imported yet.'),
        ).toBeVisible();
      }
    },
  );
  test.each(['light', 'dark'])(
    'both components have no axe violations in %s',
    async (theme) => {
      const { container } = view(
        <main data-theme={theme}>
          <FigureBySource {...props} />
          <FigureStub metric="Paid out" state="not-published" />
          <FigureStub metric="Awards" state="not-imported" />
        </main>,
      );
      await expectNoAxeViolations(container);
    },
  );
});

describe('a true zero, the stub and not attributable', () => {
  const zero = {
    ...chain,
    readAt: '2026-12-02',
    value: { kind: 'ada', lovelace: '0' },
  } as const;
  test('an explained on-chain zero says the chain shows none and shows its source', () => {
    view(
      <FigureBySource
        metric="Returned to the treasury"
        groupName=""
        chain={zero}
        groupReports={false}
        explainZero
      />,
    );
    const figure = screen.getByRole('figure');
    expect(figure).toHaveAccessibleName(
      'On chain, read 2 December 2026: 0 ada. The chain shows none.',
    );
    expect(within(figure).getByText('The chain shows none.')).toBeVisible();
    expect(within(figure).getByText(/On chain · read/)).not.toHaveClass(
      'sr-only',
    );
  });
  test('a non-zero chain figure is not explained as none', () => {
    view(
      <FigureBySource
        {...props}
        groupReports={false}
        reports={[]}
        explainZero
      />,
    );
    expect(screen.queryByText('The chain shows none.')).not.toBeInTheDocument();
  });
  test('the three can be told apart by words and by mark, with colour removed', () => {
    const parts = [
      <FigureBySource
        key="zero"
        metric="Returned"
        groupName=""
        chain={zero}
        groupReports={false}
        explainZero
      />,
      <FigureStub key="stub" metric="Returned" state="not-published" />,
      <FigureStub
        key="na"
        metric="Returned"
        state="not-attributable"
        reason="It cannot be split."
      />,
    ];
    const seen = parts.map((part) => {
      const { container, unmount } = view(part);
      const result = {
        text: container.textContent,
        marks: [...container.querySelectorAll('[data-mark]')].map((node) =>
          node.getAttribute('data-mark'),
        ),
      };
      unmount();
      return result;
    });
    expect(seen.map((part) => part.marks)).toEqual([[], ['ring'], ['dash']]);
    expect(new Set(seen.map((part) => part.text)).size).toBe(3);
    expect(seen[0].text).toMatch(/₳\s0/);
    expect(seen[1].text).not.toMatch(/₳|0/);
    expect(seen[2].text).not.toMatch(/₳|0/);
  });
});
