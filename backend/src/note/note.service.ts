import { createHash } from 'node:crypto';
import type { Signature } from '../entities/signatures.entity';
import { noteResponse } from './note-writer';
import type {
  ProfileNotesQuery,
  ProfileNotesResponse,
} from './profile-notes.contract';
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { OgRenderEnqueuer } from '../og-images/og-render.enqueuer';
import { NOTE_OG_THROTTLE_MS } from '../og-images/queue';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { getNoteReadDecision, resolveNoteReader } from './note-visibility';
import type { EntityManager } from 'typeorm';
import { createNoteDto, UpdateNoteDto } from 'src/dto';
import { CommentRepository } from 'src/repository/voltaire/comment.repository';
import { NoteRepository } from 'src/repository/voltaire/note.repository';
import { ReactionRepository } from 'src/repository/voltaire/reactions.repository';

import type { GetAllNotesQuery } from './note.schemas';
import type { GlobalNotesResponse } from './global-notes.contract';
import { stakeDelegation } from './stake-delegation';
import { gatewayDrepProfile } from '../drep/gateway-drep-profile';
import { drepProfileFields } from '../common/drep-profile-fields';
import { mapBounded } from '../governance/gateway-actions';
import { authorImageUrl } from './author-image-url';
import type { DelegatorsOf } from './note-writer';
import { drepIdAliases } from '../governance/timeline-aliases';

/** The OG queue's type name for public notes (`OG_TYPE_NAMES`). */
export const NOTE_OG = 'note';

@Injectable()
export class NoteService {
  constructor(
    private readonly noteRepository: NoteRepository,
    private readonly reactionsRepository: ReactionRepository,
    private readonly commentRepository: CommentRepository,
    private readonly blockfrostService: BlockfrostService,
    @Optional() private readonly og?: OgRenderEnqueuer,
  ) {}

  /**
   * Every write queues the note's OG image (#800); the worker renders a public
   * note and removes the image of one that is no longer public. A note that
   * stops being public is queued without the one-minute hold, so its title
   * leaves the /og endpoint as soon as the worker runs. Never throws.
   */
  private async ogChanged(noteId: number, isPublic: boolean) {
    await this.og?.changed(
      NOTE_OG,
      String(noteId),
      isPublic ? NOTE_OG_THROTTLE_MS : 0,
    );
  }

  resolveReader(stakeKey?: string, manager?: EntityManager) {
    const delegation = stakeKey
      ? stakeDelegation(this.blockfrostService, stakeKey)
      : undefined;
    return manager
      ? resolveNoteReader(manager, stakeKey, delegation)
      : this.noteRepository.resolveReader(stakeKey, delegation);
  }

  async getProfileNotes(
    drepId: number,
    query: ProfileNotesQuery,
    sessionStakeKey?: string,
  ): Promise<ProfileNotesResponse> {
    const reader = await this.resolveReader(sessionStakeKey);
    const owner = reader.ownedDrepIds.includes(drepId);
    if (query.ownerOnly === 'true' && !owner)
      throw new NotFoundException('This note is not available.');
    let category: ProfileNotesResponse['reader'] = 'anonymous';
    if (owner) category = 'owner';
    else if (reader.delegationCheckFailed) category = 'unchecked';
    else if (reader.delegatedDrepIds.includes(drepId)) category = 'delegator';
    else if (sessionStakeKey) category = 'non-delegator';
    const updatedAt =
      sessionStakeKey && !reader.delegationCheckFailed
        ? new Date().toISOString()
        : null;
    const page = await this.noteRepository.getProfileNotes(
      drepId,
      reader,
      query,
    );
    return {
      ...page,
      reader: category,
      delegationCheckFailed: reader.delegationCheckFailed,
      updatedAt,
      epoch: null,
      chainEpoch: null,
    };
  }

  async getAllNotes(
    sessionStakeKey?: string,
    query: GetAllNotesQuery = {},
  ): Promise<GlobalNotesResponse> {
    const reader = await this.resolveReader(sessionStakeKey);
    const page = await this.noteRepository.getNotesWithVisibility(
      reader,
      query,
      sessionStakeKey,
    );
    await this.nameAuthors(page.notes);
    const readerScope = createHash('sha256')
      .update(
        JSON.stringify([
          sessionStakeKey ?? null,
          [...reader.ownedDrepIds].sort((a, b) => a - b),
          [...reader.delegatedDrepIds].sort((a, b) => a - b),
          reader.delegationCheckFailed,
        ]),
      )
      .digest('hex');
    return {
      ...page,
      delegationCheckFailed: reader.delegationCheckFailed,
      readerScope,
    };
  }

  /** Author names and pictures come from on-chain metadata; the credential stays the fallback. */
  private async nameAuthors(
    notes: {
      author: {
        voterId: string | null;
        displayName: string;
        imageUrl: string | null;
      };
    }[],
  ) {
    const ids = [
      ...new Set(
        notes.flatMap(({ author }) => (author.voterId ? [author.voterId] : [])),
      ),
    ];
    const profiles = new Map(
      await mapBounded(ids, async (id) => {
        const profile = await gatewayDrepProfile(this.blockfrostService, id);
        const document =
          profile.status === 'found' && profile.metadata.status === 'loaded'
            ? profile.metadata.document
            : null;
        return [id, drepProfileFields(document)] as const;
      }),
    );
    for (const { author } of notes) {
      const fields = author.voterId ? profiles.get(author.voterId) : undefined;
      const name =
        typeof fields?.given_name === 'string' ? fields.given_name.trim() : '';
      if (name) author.displayName = name;
      const image = authorImageUrl(
        typeof fields?.image_url === 'string' ? fields.image_url : null,
      );
      if (image) author.imageUrl = image;
    }
  }

  async getSingleNote(
    noteId: string,
    sessionStakeKey?: string,
    ownerOnly = false,
  ) {
    const reader = await this.resolveReader(sessionStakeKey);
    const target = await this.noteRepository.findReadTarget(Number(noteId));
    const unavailable = () =>
      new NotFoundException({
        statusCode: 404,
        error: 'Not Found',
        message: 'This note is not available.',
        delegationCheckFailed: reader.delegationCheckFailed,
      });
    if (!target || (ownerOnly && !reader.ownedDrepIds.includes(target.drepId)))
      throw unavailable();
    const decision = getNoteReadDecision(
      target.visibility,
      target.drepId,
      reader,
    );
    if (decision === 'not_available') throw unavailable();
    if (decision === 'for_delegators') {
      return {
        status: 'for_delegators',
        author: target.author,
        delegationCheckFailed: reader.delegationCheckFailed,
      };
    }
    // Re-apply permissions on the content query in case visibility changed after the target read.
    const note = await this.noteRepository.findReadableById(target.id, reader);
    if (!note) throw unavailable();
    const reactions = await this.reactionsRepository.findByParent(
      note.id,
      'note',
    );
    const comments =
      await this.commentRepository.getCommentsWithReactionsAndReplies(
        note.id,
        'note',
      );
    return {
      ...note,
      author: target.author,
      reactions,
      comments,
      delegationCheckFailed: reader.delegationCheckFailed,
    };
  }

  /** Delegation is read live per signer; one that cannot be read gets no notification. */
  private readonly delegatorsOf: DelegatorsOf = async (drepId, stakeKeys) => {
    const aliases = new Set(drepIdAliases(drepId));
    const targets = await mapBounded(stakeKeys, (key) =>
      stakeDelegation(this.blockfrostService, key)().catch(() => null),
    );
    return stakeKeys.filter((_, i) => {
      const target = targets[i];
      return target !== null && aliases.has(target);
    });
  };

  async registerNote(noteDto: createNoteDto, session: Signature) {
    const note = await this.noteRepository.write(
      session,
      noteDto,
      undefined,
      this.delegatorsOf,
    );
    await this.ogChanged(note.id, note.visibility === 'everyone');
    return {
      noteAdded: note.id,
      attachments: note.attachments,
      uploads: note.uploads,
      message: 'Note added successfully!',
      version: note.version,
    };
  }

  async updateNoteInfo(
    noteId: string,
    note: UpdateNoteDto,
    session: Signature,
  ) {
    const saved = await this.noteRepository.write(
      session,
      note,
      Number(noteId),
      this.delegatorsOf,
    );
    await this.ogChanged(saved.id, saved.visibility === 'everyone');
    return noteResponse(saved);
  }
  async deleteNote(noteId: number, session?: Signature) {
    const result = await this.noteRepository.deleteOwnedNote(noteId, session);
    await this.ogChanged(noteId, false);
    return result;
  }
}
