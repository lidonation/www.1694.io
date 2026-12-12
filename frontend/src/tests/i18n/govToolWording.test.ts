import { expect, test } from 'vitest';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import vi from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

for (const [locale, catalog] of Object.entries({ en, de, ja, sw, vi, zh })) {
  test(`${locale} no longer sends voters or registrants to GovTool`, () => {
    expect(catalog.governanceReference).not.toHaveProperty('govtool');
    expect(catalog.ownerRationale).not.toHaveProperty('votingElsewhere');
    expect(catalog.ownerRationale).not.toHaveProperty('govtool');
    expect(catalog.homePanels).not.toHaveProperty('govCaption');
    for (const body of [
      catalog.homePanels.recentBody,
      catalog.learn.aboutDreps.becomeBody,
      catalog.ownership.notRegistered.body,
    ])
      expect(body).not.toMatch(/govtool|gov\.tools/i);
    expect(catalog.learn.aboutDreps).not.toHaveProperty('govtoolDisclosure');
    expect(catalog.ownership.notRegistered).not.toHaveProperty('external');
    expect(catalog.preferences.openGovTool).toMatch(/GovTool/);
  });
}
