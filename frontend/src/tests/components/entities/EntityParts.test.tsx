import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { EntityCard } from '@/components/entities/EntityCard';
import { EntityLine } from '@/components/entities/EntityLine';
import { EntityLinkBlock } from '@/components/entities/EntityLinkBlock';
import { EntityStatusBadge } from '@/components/entities/EntityStatusBadge';
import { entityInitials, EntityTile } from '@/components/entities/EntityTile';
import { LinkedWallet } from '@/components/entities/LinkedWallet';
import type {
  EntityCardProps,
  EntityStatus,
  LinkedWalletProps,
} from '@/components/entities/entity.types';
import { FigureStub } from '@/components/budget/FigureStub';
import en from '../../../../messages/en.json';
import de from '../../../../messages/de.json';
import ja from '../../../../messages/ja.json';
import sw from '../../../../messages/sw.json';
import viMessages from '../../../../messages/vi.json';
import zh from '../../../../messages/zh.json';
import walletLinkForbiddenTerms from '../../i18n/walletLinkForbiddenTerms.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: {
      adaAmounts: 'short',
      dates: 'date',
      explorer: 'cardanoscan',
      governanceActionView: '1694',
    },
  }),
}));

const catalogs = { en, de, ja, sw, vi: viMessages, zh } as const;
function view(ui: ReactNode, locale: keyof typeof catalogs = 'en') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={catalogs[locale]}
      now={new Date('2026-12-02T12:00:00Z')}
      timeZone="UTC"
    >
      {ui}
    </NextIntlClientProvider>,
  );
}

const kijani = { slug: 'kijani-labs', name: 'Kijani Labs' };
const card: EntityCardProps = {
  entity: { ...kijani, kind: 'company', status: 'wallet-linked' },
  governanceActions: 3,
  proposals: 5,
  figure: { kind: 'awarded', lovelace: '1840000000000' },
};
const stake = 'stake1uxmsp56yqhm2eqg0fk3e6ud3cfxr57nj98ysfqqyqlycnzcc5xe6x';
const wallet: LinkedWalletProps = {
  stakeAddress: stake,
  action: {
    title: 'Withdraw ₳ 1,240,000 for open-source stake pool tooling, 2026',
    href: '/cardano-governance-actions/gov_action1abc',
  },
  method: 'signed-message',
  provedAt: '2026-11-20',
  otherActions: 0,
};

const marks = (root: HTMLElement) =>
  [...root.querySelectorAll('[data-mark]')].map((node) =>
    node.getAttribute('data-mark'),
  );

describe('entity status', () => {
  test('each state has its own words and its own mark, never colour alone', () => {
    const states: EntityStatus[] = ['unclaimed', 'claimed', 'wallet-linked'];
    const seen = states.map((status) => {
      const { container, unmount } = view(
        <EntityStatusBadge status={status} />,
      );
      const badge = container.querySelector('[data-entity-status]')!;
      const result = {
        text: badge.textContent,
        mark: marks(container)[0],
        outlined: badge.querySelector('[data-outlined]') !== null,
      };
      unmount();
      return result;
    });
    expect(seen).toEqual([
      { text: 'Not claimed', mark: 'ring', outlined: true },
      { text: 'Claimed', mark: 'dot', outlined: false },
      { text: 'Claimed · wallet linked', mark: 'tick', outlined: false },
    ]);
  });
});

describe('initials tile', () => {
  test.each([
    ['Kijani Labs', 'KL'],
    ['Amani Node Co-op', 'AN'],
    ['Intersect', 'IN'],
    ['  ', ''],
    ['ラボ 東京', 'ラ東'],
  ])('%s reads %s', (name, initials) => {
    expect(entityInitials(name)).toBe(initials);
  });
  test('an unavailable logo falls back to initials and a replacement URL is tried', () => {
    const { container, rerender } = view(
      <EntityTile
        name="Kijani Labs"
        logoUrl="https://example.org/broken.png"
      />,
    );
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(
      container.querySelector('[data-entity-tile="initials"]'),
    ).toHaveTextContent('KL');
    rerender(
      <EntityTile name="Kijani Labs" logoUrl="https://example.org/new.png" />,
    );
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'https://example.org/new.png',
    );
  });
  test('a dark logo is drawn for the dark theme beside the light one', () => {
    const { container } = view(
      <EntityTile
        name="Intersect"
        logoUrl="/images/funding-groups/intersect.svg"
        darkLogoUrl="/images/funding-groups/intersect-dark.svg"
      />,
    );
    const light = container.querySelector('[data-logo-theme="light"]')!;
    const dark = container.querySelector('[data-logo-theme="dark"]')!;
    expect(light).toHaveAttribute(
      'src',
      '/images/funding-groups/intersect.svg',
    );
    expect(light.className).toContain('[[data-theme=dark]_&]:hidden');
    expect(dark).toHaveAttribute(
      'src',
      '/images/funding-groups/intersect-dark.svg',
    );
    expect(dark.className).toMatch(/(^| )hidden /);
    expect(dark.className).toContain('[[data-theme=dark]_&]:inline-flex');
    fireEvent.error(dark);
    expect(container.querySelector('img')).toBeNull();
    expect(
      container.querySelector('[data-entity-tile="initials"]'),
    ).toHaveTextContent('IN');
  });
  test('a logo replaces the tile only when one may be shown, and both stay decorative', () => {
    const { container, rerender } = view(<EntityTile name="Intersect" />);
    expect(container.querySelector('[data-entity-tile]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <EntityTile name="Intersect" logoUrl="https://example.org/logo.png" />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
  });
});

describe('figure stub variants', () => {
  test('unclaimed profile: the entity is named and the call to action opens the claim', () => {
    view(
      <FigureStub
        metric="Distributed"
        state="not-published"
        entity={{ ...kijani, status: 'unclaimed' }}
      />,
    );
    expect(
      screen.getByText('Kijani Labs has not published this figure.'),
    ).toBeVisible();
    expect(
      screen.getByRole('link', {
        name: 'Are you Kijani Labs? Claim this profile to publish it',
      }),
    ).toHaveAttribute(
      'href',
      '/en/cardano-treasury-funded-entities/kijani-labs/claim',
    );
  });
  test.each(['claimed', 'wallet-linked'] as const)(
    '%s profile: the call to action opens Linked wallets',
    (status) => {
      view(
        <FigureStub
          metric="Distributed"
          state="not-published"
          entity={{ ...kijani, status }}
        />,
      );
      expect(
        screen.getByRole('link', { name: 'Link a wallet for transparency' }),
      ).toHaveAttribute(
        'href',
        '/en/cardano-treasury-funded-entities/kijani-labs/wallets',
      );
    },
  );
  test('badge only, for a card: no sentence and no call to action', () => {
    view(
      <FigureStub
        metric="Awarded"
        state="not-published"
        entity={{ ...kijani, status: 'unclaimed' }}
        badgeOnly
      />,
    );
    expect(screen.getByRole('figure')).toHaveAccessibleName(
      'Awarded: not published',
    );
    expect(screen.getByText('Not published')).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText(/has not published/)).not.toBeInTheDocument();
  });
  test('not attributable is an outline badge with a dash and the reason, never a zero', () => {
    const reason =
      'The return was made for several proposals at once, so it cannot be split between them.';
    const { container } = view(
      <FigureStub
        metric="Returned to the treasury"
        state="not-attributable"
        reason={reason}
      />,
    );
    expect(screen.getByRole('figure')).toHaveAccessibleName(
      `Returned to the treasury: not attributable. ${reason}`,
    );
    expect(screen.getByText('Not attributable').parentElement).toHaveAttribute(
      'data-outlined',
      'true',
    );
    expect(marks(container)).toEqual(['dash']);
    expect(container.textContent).not.toMatch(/0/);
  });
});

describe('entity card', () => {
  test('is one link with one accessible name and the parts of spec 17 section 5', () => {
    const { container } = view(<EntityCard {...card} />);
    const article = screen.getByRole('article', { name: 'Kijani Labs' });
    const links = within(article).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName('View profile of Kijani Labs');
    expect(links[0]).toHaveTextContent('View profile');
    expect(links[0]).toHaveAttribute(
      'href',
      '/en/cardano-treasury-funded-entities/kijani-labs',
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Kijani Labs',
    );
    expect(within(article).getByText('Company')).toBeVisible();
    expect(within(article).getByText('Claimed · wallet linked')).toBeVisible();
    expect(
      within(article).getByText('Governance actions').nextSibling,
    ).toHaveTextContent('3');
    expect(
      within(article).getByText('Off-chain proposals').nextSibling,
    ).toHaveTextContent('5');
    expect(within(article).getByText('Awarded')).toBeVisible();
    expect(within(article).getByText('₳ 1.84M')).toBeVisible();
    expect(container.querySelector('[data-entity-tile]')).toHaveTextContent(
      'KL',
    );
  });
  test('a stubbed card shows the badge alone; an organisation that is also a group points to it', () => {
    const { unmount } = view(
      <EntityCard {...card} figure={{ kind: 'not-published' }} />,
    );
    expect(screen.getByRole('figure')).toHaveAccessibleName(
      'Awarded: not published',
    );
    expect(screen.getAllByRole('link')).toHaveLength(1);
    unmount();
    view(
      <EntityCard
        {...card}
        governanceActions={1234}
        figure={{ kind: 'group' }}
      />,
    );
    expect(
      screen.getByText('Governance actions').nextSibling,
    ).toHaveTextContent('1,234');
    expect(screen.getByText('Figures are on its group page')).toBeVisible();
    expect(screen.queryByText('Awarded')).not.toBeInTheDocument();
  });
  test.each(['de', 'ja'] as const)(
    'long %s labels wrap inside the card instead of clipping',
    (locale) => {
      const { container } = view(
        <EntityCard
          {...card}
          entity={{
            ...card.entity,
            kind: 'member_based_organisation',
            status: 'wallet-linked',
          }}
          figure={{ kind: 'not-published' }}
        />,
        locale,
      );
      const article = container.querySelector('article')!;
      expect(article.className).toContain('wrap-anywhere');
      expect(article.className).toContain('min-w-0');
      for (const node of article.querySelectorAll('*'))
        expect(node.className.toString()).not.toMatch(
          /\b(truncate|whitespace-nowrap|text-ellipsis)\b/,
        );
      const catalog = catalogs[locale].entityParts;
      expect(article).toHaveTextContent(
        catalog.kinds.member_based_organisation,
      );
      expect(article).toHaveTextContent(catalog.status.walletLinked);
      expect(screen.getAllByRole('link')).toHaveLength(1);
    },
  );
});

describe('entity line', () => {
  test('names the entity with its label, status and the basis of the tie', () => {
    view(
      <EntityLine
        label="entity"
        entity={{ ...kijani, status: 'claimed' }}
        basis="metadata"
      />,
    );
    expect(screen.getByRole('link')).toHaveAccessibleName(
      'Entity: Kijani Labs, Claimed',
    );
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/en/cardano-treasury-funded-entities/kijani-labs',
    );
    expect(
      screen.getByText('Tied to this action by its own metadata'),
    ).toBeVisible();
  });
  test('on a proposal it reads "Submitted by" and needs no basis', () => {
    const { container } = view(
      <EntityLine
        label="submitted-by"
        entity={{ ...kijani, status: 'unclaimed' }}
      />,
    );
    expect(screen.getByText('Submitted by')).toBeVisible();
    expect(container.querySelector('p')).toBeNull();
  });
});

describe('link block', () => {
  test('goes to the group page, the DRep profile or the entity page, as an h3 by default', () => {
    view(
      <>
        <EntityLinkBlock to="group" name="Intersect" groupSlug="intersect" />
        <EntityLinkBlock to="drep" name="Intersect" drepId="drep1abc" />
        <EntityLinkBlock to="entity" name="Intersect" slug="intersect" />
      </>,
    );
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent),
    ).toEqual(['Group page', 'DRep profile', 'Entity record']);
    expect(
      screen.getByRole('link', { name: 'Go to the entity page of Intersect' }),
    ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities/intersect');
    expect(
      screen.getByRole('link', { name: 'Go to the group page of Intersect' }),
    ).toHaveAttribute('href', '/en/cardano-mbos-groups/intersect');
    expect(
      screen.getByRole('link', { name: 'Go to the DRep profile of Intersect' }),
    ).toHaveAttribute('href', '/en/dreps/drep1abc/timeline');
  });
});

describe('linked wallet', () => {
  test.each(Object.keys(catalogs) as (keyof typeof catalogs)[])(
    '%s renders the link without implying ownership, authorship, submission or verification',
    (locale) => {
      const forbidden = Object.values(walletLinkForbiddenTerms[locale]).flat();
      view(<LinkedWallet {...wallet} otherActions={1} />, locale);
      view(
        <LinkedWallet {...wallet} method="transaction" provedAt="2025-01-01" />,
        locale,
      );
      for (const row of screen.getAllByRole('article')) {
        expect(
          within(row).getByText(catalogs[locale].entityParts.wallet.statement),
        ).toBeVisible();
        expect(
          within(row).getByText(catalogs[locale].entityParts.wallet.disclaimer),
        ).toBeVisible();
        const rendered =
          `${row.textContent} ${row.getAttribute('aria-label')}`.normalize(
            'NFC',
          );
        for (const word of forbidden) {
          const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const pattern =
            locale === 'ja' || locale === 'zh'
              ? literal
              : `(?<![\\p{L}\\p{M}])${literal}(?![\\p{L}\\p{M}])`;
          expect(rendered).not.toMatch(new RegExp(pattern, 'iu'));
        }
      }
    },
  );
  test('the row and its accessible name hold the statement, the method, the date and the disclaimer', () => {
    view(<LinkedWallet {...wallet} />);
    const row = screen.getByRole('article');
    expect(row).toHaveAccessibleName(
      `Stake address stake1uxms…c5xe6x. Controls the address this action’s deposit returns to: ${wallet.action.title}. Signed message · Proved 20 November 2026. This does not show who wrote or submitted the action.`,
    );
    expect(
      within(row).getByText('Signed message · Proved 20 November 2026'),
    ).toBeVisible();
    expect(
      within(row).getByRole('link', { name: wallet.action.title }),
    ).toHaveAttribute('href', `/en${wallet.action.href}`);
    expect(
      within(row).getByRole('button', { name: `Copy stake address ${stake}` }),
    ).toBeVisible();
    const explorer = within(row).getByRole('link', { name: /^View address/ });
    expect(explorer).toHaveAccessibleName(
      'View address stake1uxms…c5xe6x on Cardanoscan. Leaves 1694.io, opens in a new tab',
    );
    expect(explorer).toHaveAttribute('target', '_blank');
    expect(explorer.getAttribute('href')).toContain(stake);
  });
  test('a shared address shows the count; one used once shows no such line', () => {
    const { unmount } = view(<LinkedWallet {...wallet} otherActions={66} />);
    expect(
      screen.getByText(
        'This address is also the return address of 66 other governance actions.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('article')).toHaveAccessibleName(
      expect.stringContaining('66 other governance actions'),
    );
    unmount();
    view(<LinkedWallet {...wallet} otherActions={0} />);
    expect(
      screen.queryByText(/also the return address/),
    ).not.toBeInTheDocument();
  });
  test('an address whose other actions could not be counted says so, never zero', () => {
    view(<LinkedWallet {...wallet} otherActions={null} />);
    expect(
      screen.getByText(/could not be checked right now/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/also the return address/),
    ).not.toBeInTheDocument();
  });

  test('a proof older than 12 months reads "Last confirmed" in an outline badge, with no "Proved" date', () => {
    const { container } = view(
      <LinkedWallet {...wallet} provedAt="2025-11-14" />,
    );
    const badge = screen.getByText('Last confirmed 14 November 2025');
    expect(badge.parentElement).toHaveAttribute('data-outlined', 'true');
    expect(marks(container)).toContain('dash');
    expect(screen.queryByText(/Proved/)).not.toBeInTheDocument();
    expect(screen.getByText('Signed message')).toBeVisible();
    expect(container.querySelector('[data-linked-wallet]')).toHaveAttribute(
      'data-linked-wallet',
      'last-confirmed',
    );
  });
  test('exactly 12 months is still proved', () => {
    view(<LinkedWallet {...wallet} provedAt="2025-12-02T12:00:00Z" />);
    expect(screen.getByText(/Proved/)).toBeVisible();
  });
});

describe('every part', () => {
  const everything = (
    <main>
      {(['unclaimed', 'claimed', 'wallet-linked'] as const).map((status) => (
        <EntityStatusBadge key={status} status={status} />
      ))}
      <EntityCard {...card} />
      <EntityCard {...card} figure={{ kind: 'not-published' }} />
      <EntityCard {...card} figure={{ kind: 'group' }} />
      <EntityLine
        label="entity"
        entity={{ ...kijani, status: 'claimed' }}
        basis="person"
      />
      <EntityLine
        label="submitted-by"
        entity={{ ...kijani, status: 'unclaimed' }}
        basis="public-record"
      />
      <EntityLinkBlock to="group" name="Intersect" groupSlug="intersect" />
      <EntityLinkBlock to="drep" name="Intersect" drepId="drep1abc" />
      <LinkedWallet {...wallet} otherActions={1} />
      <LinkedWallet {...wallet} method="transaction" provedAt="2025-01-01" />
      <FigureStub
        metric="Distributed"
        state="not-published"
        entity={{ ...kijani, status: 'unclaimed' }}
      />
      <FigureStub
        metric="Distributed"
        state="not-published"
        entity={{ ...kijani, status: 'claimed' }}
      />
      <FigureStub
        metric="Returned"
        state="not-attributable"
        reason="It cannot be split."
      />
    </main>
  );
  test.each(Object.keys(catalogs) as (keyof typeof catalogs)[])(
    '%s link names retain the full visible wording for voice control',
    (locale) => {
      view(everything, locale);
      for (const link of screen.getAllByRole('link')) {
        const visible = link.cloneNode(true) as HTMLElement;
        for (const hidden of visible.querySelectorAll(
          '.sr-only, [aria-hidden="true"]',
        ))
          hidden.remove();
        expect(link).toHaveAccessibleName(
          expect.stringContaining(visible.textContent!.trim()),
        );
      }
    },
  );
  test('never says "verified", "owner", "submitter" or "author", in text or accessible names', () => {
    const { container } = view(everything);
    const names = [...container.querySelectorAll('*')].flatMap((node) =>
      ['aria-label', 'title', 'alt'].map(
        (name) => node.getAttribute(name) ?? '',
      ),
    );
    const words = [container.textContent ?? '', ...names].join(' ');
    expect(words).not.toMatch(/verif|owner|submitter|author/i);
    const catalog = JSON.stringify(en.entityParts);
    expect(catalog).not.toMatch(/verif|owner|submitter|author/i);
  });
  test.each(['light', 'dark'])('has no axe violations in %s', async (theme) => {
    const { container } = view(<div data-theme={theme}>{everything}</div>);
    await expectNoAxeViolations(container);
  });
});

describe('EntityTile plate', () => {
  test('a white logo sits on a dark plate in either theme', () => {
    const { container } = render(
      <EntityTile
        name="AlphaGrowth"
        logoUrl="/images/funding-groups/alphagrowth-0.svg"
        darkLogoUrl="/images/funding-groups/alphagrowth-0.svg"
        plate="dark"
      />,
    );
    const plate = container.querySelector('[data-logo-plate=dark]');
    expect(plate).toHaveAttribute('data-theme', 'dark');
    expect(plate?.querySelector('img')).toHaveAttribute(
      'src',
      '/images/funding-groups/alphagrowth-0.svg',
    );
  });

  test('a logo with its own light and dark files keeps both and no plate', () => {
    const { container } = render(
      <EntityTile
        name="Amaru"
        logoUrl="/images/funding-groups/amaru-0.svg"
        darkLogoUrl="/images/funding-groups/amaru-1.svg"
        plate="dark"
      />,
    );
    expect(container.querySelector('[data-logo-plate]')).toBeNull();
    expect(container.querySelectorAll('img')).toHaveLength(2);
  });
});
