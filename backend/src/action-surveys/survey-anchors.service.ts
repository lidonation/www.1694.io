import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import * as jsonld from 'jsonld';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { MetadataValidationStatus } from '../common/types';
import { MetadataFetchError, MetadataFetcher } from '../drep/metadata-fetcher';
import { GatewayActions } from '../governance/gateway-actions';
import cip179 from './cip-0179.common.json';
import { GatewaySurveys } from './gateway-surveys';
import type {
  AnchorCheckInput,
  AnchorCheckLine,
  AnchorCheckResult,
} from './survey-anchors.contract';
import { count, SURVEY_VERSION, surveyTx } from './surveys-read.contract';

const pass = { status: 'pass' } as const;
const wait = (message: string): AnchorCheckLine => ({
  status: 'not_yet',
  message,
});
const fail = (
  reason: Extract<AnchorCheckLine, { status: 'fail' }>['reason'],
  message: string,
): AnchorCheckLine => ({ status: 'fail', reason, message });
const object = z.record(z.string(), z.unknown());
const anchor = z.object({ body: z.object({ cip179: object }) });
const indexSchema = count.max(65535);
const parameters = z.object({
  gov_action_lifetime: z
    .union([
      count,
      z
        .string()
        .regex(/^[0-9]+$/)
        .transform(Number),
    ])
    .pipe(count.positive()),
});
const linkKind = 'survey-link';
const terms = ['specVersion', 'kind', 'surveyTxId', 'surveyIndex'] as const;
const noSurvey = wait('Correct the link fields before checking the survey.');
const noAction = wait('Not yet: add the action id once it is on chain');

function fetchFailure(error: unknown) {
  const status = error instanceof MetadataFetchError ? error.status : null;
  if (status === MetadataValidationStatus.URL_NOT_ALLOWED)
    return 'Use a publicly reachable HTTPS or supported IPFS URL.';
  if (status === MetadataValidationStatus.FILE_TOO_LARGE)
    return 'Reduce the anchor document size and try again.';
  return 'The anchor could not be fetched. Check the URL and its redirects.';
}

// Keep both traversal and expansion bounded independently of the fetch byte limit.
function withinExpansionLimits(document: unknown) {
  const pending: [unknown, number][] = [[document, 0]];
  let visited = 0;
  while (pending.length) {
    const [value, depth] = pending.pop();
    if (++visited > 4096 || depth > 32) return false;
    if (value !== null && typeof value === 'object') {
      const children = Object.values(value);
      if (visited + pending.length + children.length > 4096) return false;
      for (const child of children) pending.push([child, depth + 1]);
    }
  }
  return true;
}

type AnchorDocument = Record<string, unknown> & {
  body: Record<string, unknown>;
};

async function expandsLinkTerms(
  doc: AnchorDocument,
  link: Record<string, unknown>,
  values: Record<(typeof terms)[number], unknown>,
) {
  const expanded: unknown = await jsonld.expand(
    { ...doc, body: { ...doc.body, cip179: { ...link, ...values } } },
    {
      documentLoader: () =>
        Promise.reject(new Error('Remote JSON-LD contexts are not supported')),
    },
  );
  const context = cip179['@context'];
  const [root] = z.array(object).length(1).parse(expanded);
  const [body] = z.array(object).length(1).parse(root[`${context.CIP108}body`]);
  const [mapped] = z
    .array(object)
    .length(1)
    .parse(body[`${context.CIP179}link`]);
  return terms.every((term) => {
    const [literal] = z
      .array(object)
      .length(1)
      .parse(mapped[`${context.CIP179}${term}`]);
    return (
      literal['@value'] === values[term] && Object.keys(literal).length === 1
    );
  });
}

async function mapsLinkTerms(document: unknown, link: Record<string, unknown>) {
  if (!withinExpansionLimits(document)) return false;
  const doc = document as AnchorDocument;
  // Probe the actual spellings, not aliases that happen to carry identical values.
  const token = randomUUID();
  const probes = {
    specVersion: `${token}-version`,
    kind: `${token}-kind`,
    surveyTxId: `${token}-tx`,
    surveyIndex: `${token}-index`,
  };
  const values = { ...probes } as Record<(typeof terms)[number], unknown>;
  for (const term of terms)
    if (Object.hasOwn(link, term)) values[term] = link[term];
  if (
    Object.values(values).some(
      (value) => typeof value !== 'string' && typeof value !== 'number',
    )
  )
    return false;
  try {
    return (
      (await expandsLinkTerms(doc, link, probes)) &&
      (await expandsLinkTerms(doc, link, values))
    );
  } catch {
    return false;
  }
}

@Injectable()
export class SurveyAnchorsService {
  constructor(
    private readonly fetcher: MetadataFetcher,
    private readonly surveys: GatewaySurveys,
    private readonly actions: GatewayActions,
    private readonly chain: BlockfrostService,
  ) {}

  async linkKit(tx: string, index: number) {
    const { data } = await this.surveys.detail(tx, index);
    if (
      data.spec_version !== SURVEY_VERSION ||
      !data.valid ||
      data.end_epoch === null
    )
      throw new BadRequestException('Choose a valid CIP-179 version 5 survey.');
    // Link intent is not stored on chain. Any valid v5 survey can be linked if its epoch matches.
    let lifetime: number;
    try {
      lifetime = parameters.parse(
        await this.chain.getEpochParameters(),
      ).gov_action_lifetime;
    } catch {
      throw new ServiceUnavailableException(
        'Governance action lifetime is unavailable',
      );
    }
    return {
      ...cip179,
      body: {
        cip179: {
          specVersion: SURVEY_VERSION,
          kind: linkKind,
          surveyTxId: tx,
          surveyIndex: index,
        },
      },
      submitActionInEpoch:
        data.end_epoch >= lifetime ? data.end_epoch - lifetime : null,
    };
  }

  async check({
    url,
    hash,
    actionId,
  }: AnchorCheckInput): Promise<AnchorCheckResult> {
    const waiting = wait('Fetch the anchor before checking this line.');
    const result: AnchorCheckResult = {
      hash: wait('Add the anchor hash to verify that the bytes match.'),
      context: waiting,
      kind: waiting,
      survey: waiting,
      surveyIndex: waiting,
      endEpoch: actionId ? waiting : noAction,
    };
    let bytes: Buffer;
    try {
      bytes = await this.fetcher.fetch(url);
    } catch (error) {
      result.hash = fail('anchor_unavailable', fetchFailure(error));
      return result;
    }
    if (hash !== undefined)
      result.hash =
        blake2bHex(bytes, undefined, 32) === hash
          ? pass
          : fail(
              'hash_mismatch',
              'Use the BLAKE2b-256 hash of the exact published anchor bytes.',
            );

    let document: unknown;
    try {
      document = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      );
    } catch {
      result.context = fail(
        'invalid_context',
        'Publish the anchor as a UTF-8 JSON-LD document.',
      );
      return {
        ...result,
        kind: wait('Publish a JSON document first.'),
        survey: noSurvey,
        surveyIndex: wait('Publish a JSON document first.'),
        endEpoch: actionId ? noSurvey : noAction,
      };
    }
    const parsed = anchor.safeParse(document);
    const link = parsed.success ? parsed.data.body.cip179 : {};
    result.context =
      parsed.success && (await mapsLinkTerms(document, link))
        ? pass
        : fail(
            'invalid_context',
            'Use the complete inline CIP-179 context from the link kit so every body.cip179 term is preserved.',
          );
    result.kind =
      link.kind === linkKind
        ? pass
        : fail('malformed_link', 'Set body.cip179.kind to survey-link.');
    const index = indexSchema.safeParse(link.surveyIndex);
    result.surveyIndex = index.success
      ? pass
      : fail(
          'malformed_link',
          'Set surveyIndex to the survey index as an integer from 0 to 65535.',
        );

    const tx = surveyTx.safeParse(
      typeof link.surveyTxId === 'string'
        ? link.surveyTxId.toLowerCase()
        : undefined,
    );
    result.survey = !tx.success
      ? fail(
          'malformed_link',
          'Set surveyTxId to the 64-digit hexadecimal survey transaction ID.',
        )
      : noSurvey;
    if (actionId)
      result.endEpoch = wait(
        'Check a valid survey before comparing its end epoch with the action expiry.',
      );
    if (!tx.success || !index.success || link.kind !== linkKind) return result;
    if (link.specVersion !== SURVEY_VERSION) {
      result.survey = fail(
        'unsupported_version',
        'Set specVersion to 5 and use a version 5 survey.',
      );
      return result;
    }

    let endEpoch: number;
    try {
      const { data } = await this.surveys.detail(tx.data, index.data);
      if (
        !data.valid ||
        data.end_epoch === null ||
        data.spec_version !== SURVEY_VERSION
      ) {
        result.survey = fail(
          'survey_invalid',
          'Choose a valid survey on this network.',
        );
        return result;
      }
      endEpoch = data.end_epoch;
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      result.survey = fail(
        'survey_not_found',
        'Check the transaction ID, survey index and network.',
      );
      return result;
    }
    result.survey = pass;
    if (!actionId) return result;
    const found = await this.actions.findWithPoint(actionId);
    if (!found) {
      result.endEpoch = fail(
        'action_not_found',
        'Check the action ID and network or retry after it is indexed.',
      );
      return result;
    }
    const expiry = found.action.expiration;
    result.endEpoch =
      endEpoch === expiry
        ? pass
        : fail(
            'end_epoch_mismatch',
            expiry === null
              ? `The survey closes at epoch ${endEpoch}, but this action has no expiry to match.`
              : `The survey closes at epoch ${endEpoch}, but the action expires at epoch ${expiry}. Use a survey with the same end epoch as the action expiry.`,
          );
    return result;
  }
}
