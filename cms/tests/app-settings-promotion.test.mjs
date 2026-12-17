import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { tsImport } from 'tsx/esm/api';

const { exportPromotion, importPromotion, productionEligible } = await tsImport('../src/app-settings-promotion.ts', import.meta.url);
const pem = (key) => key.export({ format: 'pem', type: key.type === 'private' ? 'pkcs8' : 'spki' });
const pair = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return { privatePem: pem(privateKey), publicPem: pem(publicKey) };
};
const keys = pair();
const now = Date.UTC(2026, 11, 18);
const change = [{ id: 'treasury-drep-turnout', before: null, after: true }];
const ticket = (diff = change, issuedAt = now, privatePem = keys.privatePem) => exportPromotion(7, diff, privatePem, issuedAt);

test('a signed Preview change applies only its own keys onto the production base', () => {
  const imported = importPromotion(ticket([...change, { id: 'claim-mail', before: false, after: null }]),
    { 'claim-mail': false, 'delegation-count': true }, keys.publicPem, now);
  assert.deepEqual(imported, { sourceRevision: 7, values: { 'delegation-count': true, 'treasury-drep-turnout': true } });
});

test('tampered, foreign-key, expired, future or malformed changes are refused', () => {
  const [body, signature] = ticket().split('.');
  const forged = Buffer.from(Buffer.from(body, 'base64url').toString().replace('true', 'false')).toString('base64url');
  const day = 24 * 60 * 60 * 1000;
  for (const candidate of [
    `${forged}.${signature}`,
    ticket(change, now, pair().privatePem),
    ticket(change, now - day),
    ticket(change, now + 2 * 60 * 1000),
    ticket([]),
    ticket([...change, change[0]]),
    ticket([{ id: 'RAW_ENV', before: null, after: true }]),
    ticket([{ id: 'govtool-budget-archive', before: null, after: true }]),
    ticket([{ id: 'treasury-drep-turnout', before: null, after: 'true' }]),
    'not-a-ticket', 42, `${'a'.repeat(8192)}.b`,
  ]) {
    assert.equal(importPromotion(candidate, {}, keys.publicPem, now), null, String(candidate).slice(0, 40));
  }
});

test('small clock skew between Preview and production is tolerated', () => {
  assert.ok(importPromotion(ticket(change, now + 30 * 1000), {}, keys.publicPem, now));
});

test('only settings registered for production are eligible', () => {
  assert.equal(productionEligible('treasury-drep-turnout'), true);
  assert.equal(productionEligible('govtool-budget-archive'), false);
  assert.equal(productionEligible('RAW_ENV'), false);
});
