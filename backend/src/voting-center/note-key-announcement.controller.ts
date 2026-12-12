import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { Body, Controller, Header, Post, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { GovernanceSessionService } from '../auth/governance-session.service';
import {
  GatewayGovernanceUnavailable,
  requireCurrentTip,
} from '../blockfrost/gateway-governance';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ZodValidationPipe } from '../common/validation';
import { feeError } from '../voting-center-fees/fees.contract';
import { VotingCenterFeesService } from '../voting-center-fees/voting-center-fees.service';
import {
  encodeNoteKeyAnnouncement,
  latestAnnouncement,
  publication,
  type Publication,
} from './note-key-announcement.contract';

@Controller('voting-center/note-key')
export class NoteKeyAnnouncementController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly fees: VotingCenterFeesService,
    private readonly chain: BlockfrostService,
    private readonly config: ConfigService,
  ) {}

  @Post('build')
  @Header('Cache-Control', 'no-store')
  async build(
    @Body(new ZodValidationPipe(publication)) input: Publication,
    @Req() request: Request,
  ) {
    if (
      this.config.get('VOTING_CENTER_NOTE_KEY_PUBLICATION_ENABLED') !== 'true'
    )
      return feeError('note_key_publication_disabled', 503);
    const { credential } = await this.sessions.require(request, 'drep');
    if (input.credential !== credential)
      return feeError('note_key_credential_changed', 403);
    const signer = C.DRep.from_bech32(credential).to_key_hash();
    if (!signer) return feeError('invalid_governance_signer', 403);
    const hash = signer.to_hex();
    // The next version is derived from the index: a lagging tip would reissue one.
    const route = `dreps/${credential}/note-keys`;
    let indexed: unknown;
    try {
      indexed = requireCurrentTip(
        route,
        await this.chain.readGatewayGovernance(route, { latest: 'true' }),
      ).data;
    } catch (error) {
      const missing =
        error instanceof GatewayGovernanceUnavailable &&
        error.status === 404 &&
        error.code === 'not_found';
      if (!missing || !(await this.atCurrentTip()))
        return feeError('note_key_index_unavailable', 503);
      indexed = [];
    }
    const history = latestAnnouncement.safeParse(indexed);
    if (
      !history.success ||
      history.data.some((row) => row.credential.hash !== hash)
    )
      return feeError('note_key_index_unavailable', 503);
    const latestVersion = history.data[0]?.key_version ?? 0;
    if (input.version !== latestVersion + 1)
      return feeError('note_key_version_conflict', 409);
    return this.fees.build(
      request,
      {
        role: 'drep',
        metadata: encodeNoteKeyAnnouncement(
          signer,
          input.publicKey,
          input.version,
        ),
      },
      { mode: 'sponsored' },
    );
  }

  /** A ledger miss is definitive only when the index has reached the chain tip. */
  private async atCurrentTip(): Promise<boolean> {
    try {
      requireCurrentTip('tip', await this.chain.readGatewayGovernance('tip'));
      return true;
    } catch {
      return false;
    }
  }
}
