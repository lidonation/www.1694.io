import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  PayloadTooLargeException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { SOURCE_CEILING, SOURCE_TOO_LONG } from './source-ceiling';
import { ReactionTypeName } from '../entities/reaction.entity';
import { NoteService } from '../note/note.service';
import { getNoteReadDecision } from '../note/note-visibility';
import { noteUnavailable } from '../note/note-deleter';
import { UPLOAD_DEFAULT_API_ORIGIN } from '../attachment/upload-contract';
import {
  bindResponseUploads,
  uploadReceipts,
} from '../attachment/upload-bindings';
import {
  commentOnNoteNotification,
  reactionToCommentNotification,
  reactionToNoteNotification,
  replyToCommentNotification,
} from '../notifications/interaction-notifications';
import { descendantsSql, readResponsePage } from './response-page';
import { responseIdentities } from './response-identity';
import type { ResponsePaging, ResponseSource } from './interactions.contract';

type NoteTarget = {
  id: number;
  visibility: string;
  drepId: number;
  authorId: number;
  createdAt: Date;
};
type ReactionRow = {
  id: number;
  parentId: number;
  parentEntity: string;
  type: string;
  voter: string;
  createdAt: Date;
};
type Parent = { noteId: number; topId?: number; comment?: ResponseSource };
const reactionKinds: readonly string[] = Object.values(ReactionTypeName);
// One answer for hidden, missing and removed targets, shared with note deletion (#341).
const missing = noteUnavailable;

@Injectable()
export class InteractionService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly notes: NoteService,
    private readonly config: ConfigService,
  ) {}

  private async parent(
    manager: EntityManager,
    id: number,
    entity: string,
  ): Promise<Parent> {
    if (entity === 'note') return { noteId: id };
    if (entity !== 'comment') throw missing();
    const seen = new Set<number>();
    let current = id;
    let original: ResponseSource | undefined;
    let topId: number | undefined;
    while (!seen.has(current)) {
      seen.add(current);
      const [row] = await manager.query<ResponseSource[]>(
        `SELECT * FROM comment WHERE id=$1 AND "deletedAt" IS NULL`,
        [current],
      );
      if (!row) throw missing();
      original ??= row;
      topId = row.id;
      if (row.parentEntity === 'note')
        return { noteId: row.parentId, topId, comment: original };
      if (row.parentEntity !== 'comment') throw missing();
      current = row.parentId;
    }
    throw missing();
  }

  /** A note lock serializes visibility changes, deletion, child writes and repeated reactions. */
  private async access(
    manager: EntityManager,
    id: number,
    entity: string,
    stakeKey?: string,
    write = false,
  ) {
    const parent = await this.parent(manager, id, entity);
    const [note] = await manager.query<NoteTarget[]>(
      `SELECT id,visibility,"drepId","authorId","createdAt" FROM note WHERE id=$1 AND "deletedAt" IS NULL FOR ${write ? 'UPDATE' : 'SHARE'}`,
      [parent.noteId],
    );
    const reader = await this.notes.resolveReader(stakeKey, manager);
    if (
      !note ||
      getNoteReadDecision(note.visibility, note.drepId, reader) !== 'readable'
    )
      throw missing();
    // Re-resolve after acquiring the note lock: the parent may have been removed while waiting.
    const checked = await this.parent(manager, id, entity);
    if (checked.noteId !== note.id) throw missing();
    if (write && note.visibility === 'myself')
      throw new ForbiddenException(
        'Only-you notes do not take responses or reactions.',
      );
    return { note, parent: checked };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expireRateEvents() {
    await this.db.query(
      `DELETE FROM interaction_rate_event WHERE "createdAt"<=clock_timestamp()-interval '60 seconds'`,
    );
  }

  private actor(stakeKey: string) {
    if (!stakeKey) throw new UnauthorizedException();
  }

  private async rate(
    manager: EntityManager,
    stakeKey: string,
    kind: 'response' | 'reaction',
  ) {
    await manager.query(
      'SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',
      [stakeKey, kind],
    );
    await manager.query(
      `DELETE FROM interaction_rate_event WHERE "stakeKey"=$1 AND kind=$2 AND "createdAt"<=clock_timestamp()-interval '60 seconds'`,
      [stakeKey, kind],
    );
    const [{ count }] = await manager.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM interaction_rate_event WHERE "stakeKey"=$1 AND kind=$2`,
      [stakeKey, kind],
    );
    if (count >= (kind === 'response' ? 10 : 60))
      throw new HttpException(
        'You are doing that too quickly. Wait a minute and try again.',
        429,
      );
    await manager.query(
      `INSERT INTO interaction_rate_event ("stakeKey",kind) VALUES ($1,$2)`,
      [stakeKey, kind],
    );
  }

  /** Same text as before #342, now only for readers and in the write transaction. */
  private async notify(
    manager: EntityManager,
    note: NoteTarget,
    parent: Parent,
    actor: string,
    reaction?: string,
  ) {
    const [recipient] = await manager.query<
      { id: number; stakeKey: string; voterId: string | null }[]
    >(
      parent.comment
        ? 'SELECT id,"stakeKey","voterId" FROM signature WHERE "stakeKey"=$1 ORDER BY id LIMIT 1'
        : 'SELECT id,"stakeKey","voterId" FROM signature WHERE id=$1',
      [parent.comment ? parent.comment.voter : note.authorId],
    );
    if (!recipient || recipient.stakeKey === actor) return;
    const reader = await this.notes.resolveReader(recipient.stakeKey, manager);
    if (
      getNoteReadDecision(note.visibility, note.drepId, reader) !== 'readable'
    )
      return;
    const created = new Date(note.createdAt).getTime();
    const content = parent.comment
      ? reaction
        ? reactionToCommentNotification(reaction, actor)
        : replyToCommentNotification(actor)
      : reaction
        ? reactionToNoteNotification(
            reaction,
            actor,
            recipient.voterId,
            created,
          )
        : commentOnNoteNotification(created, recipient.voterId, actor);
    await manager.query(
      `INSERT INTO notification (title,message,type,recipient,"sourceNoteId",content) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        content.title,
        content.message,
        content.type,
        String(recipient.id),
        note.id,
        JSON.stringify(content.content),
      ],
    );
  }

  comments(
    id: number,
    entity: string,
    stakeKey?: string,
    paging: ResponsePaging = { offset: 0, limit: 10 },
  ) {
    return this.db.transaction(async (manager) => {
      const { note } = await this.access(manager, id, entity, stakeKey);
      if (note.visibility === 'myself')
        return { comments: [], total: 0, nextOffset: null };
      const page = await readResponsePage(manager, id, entity, paging);
      const rows = page.comments.flatMap((row) => [row, ...row.comments]);
      const identities = await responseIdentities(
        manager,
        [...new Set(rows.map((row) => row.voter))],
        note.authorId,
      );
      for (const row of rows) row.identity = identities.get(row.voter);
      return page;
    });
  }
  reactions(id: number, entity: string, stakeKey?: string) {
    return this.db.transaction(async (manager) => {
      const { note } = await this.access(manager, id, entity, stakeKey);
      return note.visibility === 'myself'
        ? []
        : manager.query<ReactionRow[]>(
            `SELECT * FROM reaction WHERE "parentId"=$1 AND "parentEntity"=$2 AND "deletedAt" IS NULL`,
            [id, entity],
          );
    });
  }
  addComment(id: number, entity: string, content: string, stakeKey: string) {
    this.actor(stakeKey);
    if (typeof content !== 'string' || !content.trim())
      throw new BadRequestException('Write a response before sending.');
    if (content.length > SOURCE_CEILING)
      throw new PayloadTooLargeException(SOURCE_TOO_LONG);
    return this.db.transaction(async (manager) => {
      const { note, parent } = await this.access(
        manager,
        id,
        entity,
        stakeKey,
        true,
      );
      await this.rate(manager, stakeKey, 'response');
      const [saved] = await manager.query<ResponseSource[]>(
        `INSERT INTO comment ("parentId","parentEntity",content,voter) VALUES ($1,$2,$3,$4) RETURNING *`,
        [
          parent.topId ?? note.id,
          parent.topId ? 'comment' : 'note',
          content,
          stakeKey,
        ],
      );
      await manager.query(
        'UPDATE note SET "updatedAt"=clock_timestamp() WHERE id=$1',
        [note.id],
      );
      // #343: tie only this writer's pending response uploads for this note.
      const attachments = await bindResponseUploads(
        manager,
        saved.id,
        note.id,
        stakeKey,
        content,
        this.config.get<string>('PUBLIC_API_ORIGIN') ||
          UPLOAD_DEFAULT_API_ORIGIN,
      );
      await this.notify(manager, note, parent, stakeKey);
      return {
        ...saved,
        attachments,
        uploads: await uploadReceipts(manager, saved.id, 'response'),
        reactions: [],
        comments: [],
      };
    });
  }
  removeComment(
    parentId: number,
    entity: string,
    id: number,
    stakeKey: string,
  ) {
    this.actor(stakeKey);
    return this.db.transaction(async (manager) => {
      const { parent } = await this.access(
        manager,
        id,
        'comment',
        stakeKey,
        true,
      );
      const target = parent.comment;
      const route = await this.parent(manager, parentId, entity);
      if (
        route.noteId !== parent.noteId ||
        !(
          (target.parentId === parentId && target.parentEntity === entity) ||
          (entity === 'comment' &&
            target.parentEntity === 'comment' &&
            parent.topId === parentId)
        )
      )
        throw missing();
      if (target.voter !== stakeKey)
        throw new ForbiddenException('You can only remove your own response.');
      const descendants = await manager.query<{ id: number }[]>(
        `${descendantsSql} SELECT id FROM descendants`,
        [id],
      );
      const ids = descendants.map((row) => row.id);
      await manager.query(
        `DELETE FROM reaction WHERE "parentEntity"='comment' AND "parentId"=ANY($1::int[])`,
        [ids],
      );
      await manager.query(
        `DELETE FROM attachment WHERE parententity='comment' AND parentid=ANY($1::int[])`,
        [ids],
      );
      await manager.query('DELETE FROM comment WHERE id=ANY($1::int[])', [ids]);
      return { removed: id };
    });
  }
  addReaction(id: number, entity: string, type: string, stakeKey: string) {
    return this.mutateReaction(id, entity, type, stakeKey, true);
  }
  removeReaction(id: number, entity: string, type: string, stakeKey: string) {
    return this.mutateReaction(id, entity, type, stakeKey, false);
  }
  private mutateReaction(
    id: number,
    entity: string,
    type: string,
    stakeKey: string,
    add: boolean,
  ) {
    this.actor(stakeKey);
    if (!reactionKinds.includes(type))
      throw new BadRequestException('Unknown reaction kind.');
    return this.db.transaction(async (manager) => {
      const { note, parent } = await this.access(
        manager,
        id,
        entity,
        stakeKey,
        true,
      );
      await this.rate(manager, stakeKey, 'reaction');
      if (!add) {
        await manager.query(
          `DELETE FROM reaction WHERE "parentId"=$1 AND "parentEntity"=$2 AND type=$3 AND voter=$4`,
          [id, entity, type, stakeKey],
        );
        return { removed: true };
      }
      const [saved] = await manager.query<{ id: number }[]>(
        `INSERT INTO reaction ("parentId","parentEntity",type,voter) VALUES ($1,$2,$3,$4) ON CONFLICT (voter,type,"parentId","parentEntity") DO UPDATE SET "deletedAt"=NULL,"createdAt"=clock_timestamp() WHERE reaction."deletedAt" IS NOT NULL RETURNING *`,
        [id, entity, type, stakeKey],
      );
      if (saved) await this.notify(manager, note, parent, stakeKey, type);
      return saved ?? { unchanged: true };
    });
  }
}
