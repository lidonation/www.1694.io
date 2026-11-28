import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const baseUrl = 'https://preview.1694.io';
const apiUrl = 'https://preview-api.1694.io';
const deploymentSha = process.env.DIRECTORY_PREVIEW_DEPLOYMENT_SHA ?? null;
assert.match(
  deploymentSha ?? '',
  /^[a-f0-9]{40}$/,
  'Supply the recorded GitLab Preview deployment SHA before making public requests',
);
const evidenceDir = resolve(
  process.env.DIRECTORY_EVIDENCE_DIR ?? 'cypress/results/directory-preview',
);
await mkdir(evidenceDir, { recursive: true });
const report = {
  observedAt: new Date().toISOString(),
  baseUrl,
  apiUrl,
  recordedDeploymentSha: deploymentSha,
  provenance:
    'GitLab deployment record supplied by the operator, not an attestation of running image contents',
  requests: [],
  failures: [],
};
async function verify(name, action) {
  try {
    await action();
  } catch (error) {
    report.failures.push({ name, message: error.message });
  }
}
async function read(url) {
  const started = performance.now();
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  report.requests.push({
    url,
    status: response.status,
    elapsedMs: Math.round(performance.now() - started),
    bytes: Buffer.byteLength(text),
  });
  assert.equal(response.status, 200);
  return text;
}
try {
  for (const query of ['page=1', 'page=2', 'sort=voting_power&order=asc']) {
    await verify(`API ${query}`, async () => {
      const data = JSON.parse(await read(`${apiUrl}/dreps?${query}`));
      assert.equal(data.data.length, 24);
      assert.ok(data.totalItems >= 24);
      report.requests.at(-1).totalItems = data.totalItems;
      report.requests.at(-1).names = data.data
        .map((row) => row.given_name)
        .filter(Boolean);
      report.requests.at(-1).metadataUnavailable = data.data.filter(
        (row) => row.metadataStatus === 'unavailable',
      ).length;
    });
  }
  for (const locale of ['en', 'de']) {
    await verify(`raw HTML ${locale}`, async () => {
      const raw = new JSDOM(await read(`${baseUrl}/${locale}/dreps/list`));
      try {
        const doc = raw.window.document;
        doc.querySelectorAll('script').forEach((script) => script.remove());
        assert.equal(
          doc.querySelector('link[rel="canonical"]')?.href,
          `https://www.1694.io/${locale}/dreps/list`,
        );
        assert.ok(doc.querySelector('meta[name="description"]')?.content);
        assert.ok(doc.querySelector('[data-directory-frame]'));
        assert.ok(doc.querySelector('[data-testid^="drep-id-"] a[href]'));
        for (const language of ['en', 'de', 'ja', 'sw', 'zh', 'vi'])
          assert.ok(doc.querySelector(`link[hreflang="${language}"]`));
      } finally {
        raw.window.close();
      }
    });
  }
  await verify('public browser', async () => {
    const result = await require('cypress').run({
      configFile: 'cypress.preview.config.ts',
      browser: process.env.CYPRESS_BROWSER ?? 'electron',
      config: {
        baseUrl,
        video: false,
        retries: 0,
        screenshotsFolder: `${evidenceDir}/screenshots`,
        expose: { evidenceDir },
        e2e: {
          supportFile: false,
          specPattern: 'cypress/preview/directory.cy.ts',
        },
      },
    });
    report.browser = {
      name: result.browserName,
      version: result.browserVersion,
      tests: result.totalTests,
      passed: result.totalPassed,
      failed: result.totalFailed,
    };
    assert.ok(
      result.status !== 'failed' &&
        result.totalTests > 0 &&
        result.totalFailed === 0,
      'Public Preview browser checks failed',
    );
  });
} finally {
  await writeFile(
    `${evidenceDir}/public-preview.json`,
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(
    `Public Preview observations: ${evidenceDir}/public-preview.json`,
  );
}

assert.equal(report.failures.length, 0, JSON.stringify(report.failures));
