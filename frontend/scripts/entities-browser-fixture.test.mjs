import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createEntitiesBrowserFixture } from './entities-browser-fixture.mjs';
import { entityProfileData } from './entity-profile-data.mjs';

test('shared archive serves the profile SSR contracts, aliases and manager copy', async () => {
  const handle = createEntitiesBrowserFixture();
  const server = createServer(async (req, res) => {
    if (!(await handle(req, res, new URL(req.url, 'http://fixture'))))
      res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const { profile, managed, record, work } = entityProfileData();
    for (const [path, status, expected] of [
      ['/entities/kijani-labs', 200, profile],
      ['/entities/kijani-managed', 200, managed],
      ['/entities/kijani-labs/record', 200, record],
      ['/entities/kijani-labs/body-of-work', 200, work],
      ['/entities/old-kijani', 200, { slug: 'kijani-labs', redirected: true }],
      ['/entities/broken', 503, { error: 'fixture unavailable' }],
      ['/entities/nobody', 404, { message: 'Not found' }],
    ]) {
      const response = await fetch(origin + path);
      assert.equal(response.status, status, path);
      assert.deepEqual(await response.json(), expected, path);
    }
    assert.equal(managed.linkedWallets.length, 2);
    assert.equal(managed.identity.status.value, 'claimed_wallet_linked');
    assert.match(profile.governanceActions.data[0].id, /^gov_action1/);
    assert.match(
      profile.governanceActions.data[0].title,
      /^Public governance action/,
    );
    const directory = await fetch(origin + '/entities');
    assert.equal(directory.status, 200);
    assert.equal((await directory.json()).totalEntities, 512);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
