import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { MetadataValidationStatus } from '../common/types';
import {
  MetadataFetchError,
  type MetadataFetcher,
} from '../drep/metadata-fetcher';
import type { GatewayActions } from '../governance/gateway-actions';
import context from './cip-0179.common.json';
import linkExample from './fixtures/governance-action-anchor-survey-link.json';
import type { GatewaySurveys } from './gateway-surveys';
import { SurveyAnchorsService } from './survey-anchors.service';

const url = 'https://example.org/anchor.json';
const actionId = `${'a'.repeat(64)}#1`;
const example = { ...context, body: { cip179: linkExample } };
const vectors = resolve(
  __dirname,
  '../../../docs/specs/ui-ux/assets/26-survey-vectors/documents',
);

const fetch = vi.fn<MetadataFetcher['fetch']>();
const detail = vi.fn();
const findWithPoint = vi.fn();
const getEpochParameters = vi.fn();
const service = new SurveyAnchorsService(
  { fetch } as unknown as MetadataFetcher,
  { detail } as unknown as GatewaySurveys,
  { findWithPoint } as unknown as GatewayActions,
  { getEpochParameters } as unknown as BlockfrostService,
);

beforeEach(() => {
  vi.resetAllMocks();
  detail.mockResolvedValue({
    data: { valid: true, end_epoch: 660, spec_version: 5 },
  });
  findWithPoint.mockResolvedValue({ action: { expiration: 660 } });
  getEpochParameters.mockResolvedValue({ gov_action_lifetime: 6 });
});

const pass = { status: 'pass' };
const fail = (reason: string): unknown =>
  expect.objectContaining({
    status: 'fail',
    reason,
    message: expect.any(String) as unknown,
  });

async function check(bytes: Buffer, expiry?: string) {
  fetch.mockResolvedValue(bytes);
  return service.check({
    url,
    hash: blake2bHex(bytes, undefined, 32),
    actionId: expiry,
  });
}

describe('survey anchors', () => {
  it('passes the CIP link example in its CIP-108 anchor context', async () => {
    expect(await check(Buffer.from(JSON.stringify(example)), actionId)).toEqual(
      {
        hash: pass,
        context: pass,
        kind: pass,
        survey: pass,
        surveyIndex: pass,
        endEpoch: pass,
      },
    );
    expect(detail).toHaveBeenCalledWith(linkExample.surveyTxId, 0);
    expect(findWithPoint).toHaveBeenCalledWith(actionId);
  });

  it('flags the shared expiry-mismatch vector, not the survey itself', async () => {
    findWithPoint.mockResolvedValue({ action: { expiration: 659 } });
    const result = await check(
      readFileSync(resolve(vectors, 'gov-anchor-expiry-mismatch.json')),
      actionId,
    );
    expect(result.survey).toEqual(pass);
    expect(result.endEpoch).toEqual(fail('end_epoch_mismatch'));
    expect(result.endEpoch).toMatchObject({
      message: expect.stringMatching(/660.*659/) as unknown,
    });
  });

  it('flags the missing-index vector without defaulting to zero', async () => {
    const result = await check(
      readFileSync(resolve(vectors, 'gov-anchor-missing-index.json')),
      actionId,
    );
    expect(result.kind).toEqual(pass);
    expect(result.context).toEqual(pass);
    expect(result.surveyIndex).toEqual(fail('malformed_link'));
    expect(detail).not.toHaveBeenCalled();
    expect(findWithPoint).not.toHaveBeenCalled();
  });

  it('rejects a JSON key that is dropped or remapped by the supplied context', async () => {
    const doc = structuredClone(example);
    const scope = doc['@context'].body['@context'];
    const unmapped = {
      ...doc,
      '@context': {
        ...doc['@context'],
        body: {
          ...doc['@context'].body,
          '@context': { ...scope, cip179: null },
        },
      },
    };
    expect(
      (await check(Buffer.from(JSON.stringify(unmapped)))).context,
    ).toEqual(fail('invalid_context'));
    scope.cip179['@context'].surveyTxId = 'CIP179:other';
    expect((await check(Buffer.from(JSON.stringify(doc)))).context).toEqual(
      fail('invalid_context'),
    );
  });

  it('does not let another term stand in for an unmapped CIP-179 term', async () => {
    const doc = structuredClone(example);
    const scope = doc['@context'].body['@context'].cip179['@context'];
    const remapped = {
      ...doc,
      body: {
        cip179: { ...linkExample, alternateVersion: linkExample.specVersion },
      },
    };
    Object.assign(scope, {
      specVersion: null,
      alternateVersion: 'CIP179:specVersion',
    });
    const result = await check(Buffer.from(JSON.stringify(remapped)));
    expect(result.context).toEqual(fail('invalid_context'));
  });

  it('never sends a second request to resolve a context', async () => {
    const doc = {
      ...example,
      '@context': 'https://example.org/context.jsonld',
    };
    expect((await check(Buffer.from(JSON.stringify(doc)))).context).toEqual(
      fail('invalid_context'),
    );
    expect(fetch).toHaveBeenCalledExactlyOnceWith(url);
  });

  it.each([
    MetadataValidationStatus.URL_NOT_ALLOWED,
    MetadataValidationStatus.URL_NOT_FOUND,
    MetadataValidationStatus.FILE_TOO_LARGE,
  ])('reports fetch refusal %s on the first line', async (status) => {
    fetch.mockRejectedValue(new MetadataFetchError(status));
    const result = await service.check({ url });
    expect(result.hash).toEqual(fail('anchor_unavailable'));
    expect(result.context.status).toBe('not_yet');
    expect(detail).not.toHaveBeenCalled();
  });

  it('reports the missing hash and action without claiming verification', async () => {
    fetch.mockResolvedValue(Buffer.from(JSON.stringify(example)));
    const result = await service.check({ url });
    expect(result.hash.status).toBe('not_yet');
    expect(result.endEpoch).toEqual({
      status: 'not_yet',
      message: 'Not yet: add the action id once it is on chain',
    });
    expect(findWithPoint).not.toHaveBeenCalled();
  });

  it('marks a hash mismatch on the hash line', async () => {
    fetch.mockResolvedValue(Buffer.from(JSON.stringify(example)));
    expect((await service.check({ url, hash: '0'.repeat(64) })).hash).toEqual(
      fail('hash_mismatch'),
    );
  });

  it('distinguishes invalid, missing, and unavailable survey data', async () => {
    const bytes = Buffer.from(JSON.stringify(example));
    detail.mockResolvedValueOnce({ data: { valid: false, end_epoch: 660 } });
    expect((await check(bytes)).survey).toEqual(fail('survey_invalid'));
    detail.mockRejectedValueOnce(new NotFoundException());
    expect((await check(bytes)).survey).toEqual(fail('survey_not_found'));
    detail.mockRejectedValueOnce(new ServiceUnavailableException());
    await expect(check(bytes)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('checks malformed and unsupported links with gateway reason codes', async () => {
    const withLink = (kind: string, specVersion: number) =>
      Buffer.from(
        JSON.stringify({
          ...context,
          body: { cip179: { ...linkExample, kind, specVersion } },
        }),
      );
    expect((await check(withLink('other', 5))).kind).toEqual(
      fail('malformed_link'),
    );
    expect((await check(withLink('survey-link', 4))).survey).toEqual(
      fail('unsupported_version'),
    );
    expect(detail).not.toHaveBeenCalled();
  });

  it('names the submission epoch and ships the complete local context', async () => {
    expect(await service.linkKit(linkExample.surveyTxId, 0)).toEqual({
      ...context,
      body: { cip179: linkExample },
      submitActionInEpoch: 654,
    });
    expect(getEpochParameters).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not invent a lifetime when protocol parameters are unavailable', async () => {
    getEpochParameters.mockResolvedValue({});
    await expect(
      service.linkKit(linkExample.surveyTxId, 0),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
