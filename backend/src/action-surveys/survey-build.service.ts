import { Injectable } from '@nestjs/common';
import { blake2bHex } from 'blakejs';
import type { Request } from 'express';
import { z } from 'zod';
import { isOfflineVoterRole } from '../auth/governance-session.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { METADATA_MAX_BYTES } from '../common/metadata-limits';
import { uploadCip100Rationale } from '../ipfs/cip100-rationale';
import { IpfsService } from '../ipfs/ipfs.service';
import { BATCH_TX_SIZE_MARGIN } from '../voting-center-fees/fee-transaction';
import {
  feeChoiceSchema,
  feeError,
  feeErrorCode,
  type VotingIntent,
} from '../voting-center-fees/fees.contract';
import {
  governanceSigner,
  VotingCenterFeesService,
} from '../voting-center-fees/voting-center-fees.service';
import {
  cancellationPayload,
  definitionPayload,
  encodeCip179Metadata,
  responsePayload,
} from './cip179-metadata';
import { GatewaySurveys, type SurveyDetail } from './gateway-surveys';
import { batchTtl } from './definition-transaction';
import { surveyAnswersProblem } from './survey-answer-rules';
import {
  publicAnswerItems,
  publicAnswerRule,
  publicWalletRoleTags,
  type PublicAnswerRequest,
} from './survey-public-answer';
import {
  QUICKNET_CHAIN_HASH,
  type SurveyBuildRequest,
  type SurveyCancelRequest,
  type SurveySize,
} from './survey-build.contract';
import {
  epochEndsAt,
  firstRoundAfter,
  labelsOverflow,
  paddingSize,
  presentationDocument,
  surveyDefinition,
  surveyProblem,
} from './survey-definition';

const epochWindow = z.object({
  epoch: z.number().int().nonnegative(),
  start_time: z.number().int().nonnegative(),
  end_time: z.number().int().nonnegative(),
});
const lifetime = z.object({
  gov_action_lifetime: z.coerce.number().int().positive(),
});
const cid = /^[a-zA-Z0-9]{32,100}$/;
/** The size route never uploads: it measures with the longest address a build may get. */
const PLACEHOLDER_URI = `ipfs://${'b'.repeat(100)}`;

const offlineFunding = z.strictObject({
  offlineAddress: z.string().min(1).max(200),
  donationLovelace: feeChoiceSchema.shape.donationLovelace,
});

type Prepared = Awaited<
  ReturnType<VotingCenterFeesService['prepareSurveyBuild']>
>;

/**
 * Create and cancel build routes (spec 26 sections 12 to 14). The creator or
 * owner always pays (D3); the owner is the signed-in role's key (D5).
 */
@Injectable()
export class SurveyBuildService {
  constructor(
    private readonly fees: VotingCenterFeesService,
    private readonly chain: BlockfrostService,
    private readonly ipfs: IpfsService,
    private readonly surveys: GatewaySurveys,
  ) {}

  /** The builder's meter: the same build as `build`, without uploading or keeping it. */
  async size(request: Request, input: SurveyBuildRequest) {
    const { measured, document, owner, endEpoch, epoch } = await this.plan(
      request,
      input,
    );
    return {
      ...measured.size,
      fits: measured.draft !== undefined,
      owner,
      endEpoch,
      ...(input.survey.linked && { submitActionInEpoch: epoch.epoch }),
      externalBytes: measured.size.external ? document.length : 0,
      feeLovelace: measured.draft?.feeLovelace ?? null,
    };
  }

  async build(request: Request, input: SurveyBuildRequest) {
    const plan = await this.plan(request, input);
    let { measured } = plan;
    if (!measured.draft)
      return feeError('survey_too_large', 422, { ...measured.size });
    let presentation: { uri: string; hash: string } | undefined;
    if (measured.size.external) {
      // Verify before publishing; the final CID can change input selection, so save checks again.
      await plan.prepared.checkFunding(measured.draft);
      presentation = { uri: await this.upload(plan.document), hash: plan.hash };
      measured = plan.measure(presentation);
      if (!measured.draft)
        return feeError('survey_too_large', 422, { ...measured.size });
    }
    return {
      ...(await this.keep(plan.prepared, measured.draft)),
      size: measured.size,
      owner: plan.owner,
      endEpoch: plan.endEpoch,
      ...(input.survey.linked && { submitActionInEpoch: plan.epoch.epoch }),
      ...(plan.sealed && {
        sealed: { chainHash: QUICKNET_CHAIN_HASH, ...plan.sealed },
      }),
      ...(presentation && { presentation }),
    };
  }

  async cancel(
    request: Request,
    tx: string,
    index: number,
    input: SurveyCancelRequest,
  ) {
    creatorPays(input.payment);
    const prepared = await this.fees.prepareSurveyBuild(
      request,
      input.payment,
      true,
    );
    const owner = ownerKey(prepared);
    const [{ data: survey }, epoch] = await Promise.all([
      this.surveys.detail(tx, index),
      this.currentEpoch(),
    ]);
    if (survey.owner?.kind !== 0 || survey.owner.hash !== owner)
      return feeError('not_survey_owner', 403);
    if (survey.cancellation) return feeError('survey_already_cancelled', 409);
    if (survey.end_epoch === null || epoch.epoch > survey.end_epoch)
      return feeError('survey_closed', 409);
    const draft = prepared.measure(
      intent(prepared, cancellationPayload([[tx, index]])),
      { ttl: transactionTtl(prepared, epoch) },
    );
    return this.keep(prepared, draft);
  }

  async answer(
    request: Request,
    tx: string,
    index: number,
    input: PublicAnswerRequest,
  ) {
    // Only the DRep key has an offline witness route; stake and keyholder keys sign in a wallet.
    const offline = input.signing === 'offline';
    if (offline && input.role !== 'drep')
      return feeError('offline_signing_unavailable', 422);
    const funding = offlineFunding.safeParse(input.payment);
    // An address's key signs with Cardano Signer, so only a held offline batch can collect it.
    if (funding.success && !offline)
      return feeError('offline_payment_requires_offline_signing', 422);
    const choice = funding.success
      ? {
          success: true as const,
          data: {
            ...(await this.fees.offlineVoteFunding(
              funding.data.offlineAddress,
            )),
            ...(funding.data.donationLovelace
              ? { donationLovelace: funding.data.donationLovelace }
              : {}),
          },
        }
      : feeChoiceSchema.safeParse(input.payment);
    if (!choice.success) return feeError('invalid_fee_choice', 422);
    const prepared = await this.fees.prepareSurveyBuild(request, choice.data);
    if (
      prepared.identity.role !== input.role ||
      prepared.identity.credential !== input.credential
    )
      return feeError('survey_response_identity_changed', 403);
    const key = ownerKey(prepared);
    const role = publicWalletRoleTags[input.role];
    const [{ data: survey }, epoch] = await Promise.all([
      this.surveys.detail(tx, index),
      this.currentEpoch(),
    ]);
    if (
      !survey.valid ||
      survey.spec_version !== 5 ||
      survey.submission_mode !== 0
    )
      return feeError('survey_response_unavailable', 422);
    if (survey.cancellation || survey.status === 'cancelled')
      return feeError('survey_already_cancelled', 409);
    if (
      survey.status === 'closed' ||
      survey.end_epoch === null ||
      epoch.epoch > survey.end_epoch
    )
      return feeError('survey_closed', 409);
    if (!survey.eligible_roles?.includes(role))
      return feeError('survey_response_role_not_allowed', 403);
    const rules = survey.questions.flatMap(
      (question: SurveyDetail['questions'][number]) => {
        const rule = publicAnswerRule(question);
        return rule ? [rule] : [];
      },
    );
    if (
      rules.length !== survey.questions.length ||
      rules.some((rule) => rule.tag === 0 && rule.required)
    )
      return feeError('survey_response_unavailable', 422);
    const problem = surveyAnswersProblem(input.answers, rules);
    if (problem) return feeError(problem, 422);
    const ttl = transactionTtl(prepared, epoch, offline);
    const answers = publicAnswerItems(input.answers);
    const measure = (rationale?: { uri: string; hash: string }) =>
      prepared.measure(
        intent(
          prepared,
          responsePayload([
            {
              survey: [tx, index],
              role,
              credential: [0, key],
              answers,
              rationale,
            },
          ]),
          offline,
        ),
        { ttl },
      );
    let draft = measure(
      input.rationale?.trim()
        ? { uri: PLACEHOLDER_URI, hash: '0'.repeat(64) }
        : undefined,
    );
    if (input.rationale?.trim()) {
      await prepared.checkFunding(draft);
      const anchor = await uploadCip100Rationale(this.ipfs, input.rationale);
      if (anchor) draft = measure({ uri: anchor.url, hash: anchor.hash });
    }
    return this.keep(prepared, draft, offline);
  }

  private async plan(
    request: Request,
    { survey, payment }: SurveyBuildRequest,
  ) {
    creatorPays(payment);
    const prepared = await this.fees.prepareSurveyBuild(request, payment, true);
    const epoch = await this.currentEpoch();
    const owner = ownerKey(prepared);
    const endEpoch = survey.linked
      ? epoch.epoch + this.actionLifetime(prepared.protocol)
      : survey.endEpoch;
    const problem = surveyProblem(survey, endEpoch, epoch.epoch);
    if (problem)
      return feeError(
        problem.reason,
        422,
        problem.question === undefined ? {} : { question: problem.question },
      );
    let sealed: { round: number; paddingSize: number } | undefined;
    if (survey.sealed) {
      const earliest = firstRoundAfter(epochEndsAt(epoch, endEpoch));
      const round = survey.sealed.revealRound ?? earliest;
      if (round < earliest)
        return feeError('reveal_round_too_early', 422, { earliest });
      sealed = { round, paddingSize: paddingSize(survey) };
    }
    const ttl = transactionTtl(prepared, epoch);
    const document = presentationDocument(survey);
    const hash = blake2bHex(document, undefined, 32);
    const measure = (anchor?: { uri: string; hash: string }) => {
      const definition = surveyDefinition(survey, {
        owner,
        endEpoch,
        sealed,
        anchor,
      });
      return measureDraft(
        prepared,
        intent(prepared, definitionPayload([definition])),
        ttl,
        anchor !== undefined,
      );
    };
    let measured = labelsOverflow(survey) ? undefined : measure();
    if (!measured?.draft) measured = measure({ uri: PLACEHOLDER_URI, hash });
    // Readers fetch a presentation document only up to this size, so a larger one is never pinned.
    if (measured.size.external && document.length > METADATA_MAX_BYTES)
      return feeError('presentation_too_large', 422, {
        size: document.length,
        max: METADATA_MAX_BYTES,
      });
    return {
      prepared,
      epoch,
      owner,
      endEpoch,
      sealed,
      document,
      hash,
      measure,
      measured,
    };
  }

  private async keep(
    prepared: Prepared,
    draft: ReturnType<Prepared['measure']>,
    offline = false,
  ) {
    if (!offline && !isOfflineVoterRole(prepared.identity.role)) {
      return { ...(await prepared.save(draft)), signing: 'wallet' as const };
    }
    // A pool or committee key signs away from the browser, through the role-vote
    // signature routes, beside any vote plan the person already has.
    const batchId = await prepared.keepHeld([draft], false);
    const { txHash, unsignedTx, feeLovelace, mode } = draft;
    return {
      txHash,
      unsignedTx,
      feeLovelace,
      mode,
      signing: 'offline' as const,
      batchId,
    };
  }

  private async currentEpoch() {
    const parsed = epochWindow.safeParse(await this.chain.getEpoch('latest'));
    if (!parsed.success || parsed.data.end_time <= parsed.data.start_time)
      return feeError('chain_unavailable', 503);
    return parsed.data;
  }

  private actionLifetime(protocol: unknown) {
    const parsed = lifetime.safeParse(protocol);
    if (!parsed.success) return feeError('chain_unavailable', 503);
    return parsed.data.gov_action_lifetime;
  }

  private async upload(document: Buffer) {
    let hash: unknown;
    try {
      ({ ipfs_hash: hash } = await this.ipfs.uploadAttachmentToIPFS(document));
    } catch {
      return feeError('presentation_upload_failed', 503);
    }
    if (typeof hash !== 'string' || !cid.test(hash))
      return feeError('presentation_upload_failed', 503);
    return `ipfs://${hash}`;
  }
}

/** D3: a definition or cancellation is never sponsored; a donation is allowed. */
function creatorPays(payment: unknown) {
  const choice = feeChoiceSchema.safeParse(payment);
  if (choice.success && choice.data.mode === 'sponsored')
    feeError('creator_pays', 422);
}

function ownerKey(prepared: Prepared) {
  const key = governanceSigner(prepared.identity);
  if (!key) return feeError('invalid_governance_signer', 403);
  return key.to_hex();
}

function intent(
  prepared: Prepared,
  payload: ReturnType<typeof definitionPayload>,
  offlineWitness = false,
): VotingIntent {
  return {
    role: prepared.identity.role,
    metadata: encodeCip179Metadata(payload),
    ...(offlineWitness ? { offlineWitness } : {}),
  };
}

/**
 * The transaction must land in the epoch it was checked against, as for the
 * platform's batches (`batchTtl`): a definition built in epoch N is judged
 * against N, and a cancellation in N is no later than the end epoch. A pool
 * or committee signature is collected offline, so it gets the rest of the epoch.
 */
function transactionTtl(
  prepared: Prepared,
  epoch: z.infer<typeof epochWindow>,
  offline = false,
) {
  const { slot, time } = prepared.tip;
  if (time === undefined) return feeError('chain_unavailable', 503);
  const ttl =
    offline || isOfflineVoterRole(prepared.identity.role)
      ? slot + (epoch.end_time - time) - 1
      : batchTtl({ slot, time }, epoch.end_time);
  if (ttl === null || ttl <= slot) return feeError('epoch_ending', 409);
  return ttl;
}

function measureDraft(
  prepared: Prepared,
  votingIntent: VotingIntent,
  ttl: number,
  external: boolean,
): { draft?: ReturnType<Prepared['measure']>; size: SurveySize } {
  try {
    const draft = prepared.measure(votingIntent, { ttl });
    return {
      draft,
      size: {
        size: draft.size,
        max: draft.maxTxSize - BATCH_TX_SIZE_MARGIN,
        external,
      },
    };
  } catch (error) {
    if (feeErrorCode(error) !== 'voting_transaction_too_large') throw error;
    const { size, max } = tooLargeFigures(error);
    return { size: { size, max, external } };
  }
}

function tooLargeFigures(error: unknown) {
  const figures = z
    .object({ size: z.number(), max: z.number() })
    .safeParse(
      (error as { getResponse?: () => unknown }).getResponse?.() ?? null,
    );
  if (!figures.success) throw error;
  return figures.data;
}
