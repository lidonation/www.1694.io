import { deleteNote } from 'src/note/note-deleter';
import { uploadReceipts } from '../../attachment/upload-bindings';
import { writeNote } from 'src/note/note-writer';
import type { createNoteDto, UpdateNoteDto } from 'src/dto';
import type { Signature } from 'src/entities/signatures.entity';
import { noteExcerpt } from 'src/note/note-excerpt';
import { PROFILE_NOTES_SQL } from 'src/note/profile-notes.sql';
import type {
  ProfileNotesPage,
  ProfileNotesQuery,
} from 'src/note/profile-notes.contract';
import { GLOBAL_NOTES_SQL } from 'src/note/global-notes.sql';
import {
  GLOBAL_NOTES_PAGE_SIZE,
  type GlobalNotesPage,
} from 'src/note/global-notes.contract';
import { authorImageUrl } from 'src/note/author-image-url';
import type { GetAllNotesQuery } from 'src/note/note.schemas';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Note } from 'src/entities/note.entity';
import { DataSource, Repository } from 'typeorm';
import {
  noteVisibilityPredicate,
  resolveNoteReader,
} from 'src/note/note-visibility';
import type { NoteAuthor, NoteReader } from 'src/note/note-access.types';
import type { DelegatorsOf } from 'src/note/note-writer';

const noteAuthorSql = `jsonb_build_object('drepId', note."drepId", 'voterId',
  (SELECT s.drep_bech32 FROM signature s WHERE s."drepId"=note."drepId"
    AND NULLIF(s.drep_bech32,'') IS NOT NULL ORDER BY s.id LIMIT 1))`;

@Injectable()
export class NoteRepository extends Repository<Note> {
  constructor(
    @InjectDataSource('default')
    private dataSource: DataSource,
  ) {
    super(Note, dataSource.createEntityManager());
  }

  write(
    session: Pick<Signature, 'id' | 'stakeKey'>,
    input: createNoteDto | UpdateNoteDto,
    id?: number,
    delegatorsOf?: DelegatorsOf,
  ) {
    return writeNote(this.dataSource, session, input, id, delegatorsOf);
  }

  deleteOwnedNote(id: number, session?: Pick<Signature, 'id' | 'stakeKey'>) {
    return deleteNote(this.dataSource, id, session);
  }

  async findWithAuthor(id: number) {
    return this.createQueryBuilder('note')
      .leftJoinAndSelect('note.author', 'signature')
      .where('note.id = :id', { id })
      .getOne();
  }

  async updateTimestamp(id: number) {
    const note = await this.findOne({ where: { id } });
    if (note) {
      return this.update({ id }, { updatedAt: new Date() });
    }
  }

  resolveReader(
    stakeKey?: string,
    currentDelegation?: () => Promise<string | null>,
  ) {
    return resolveNoteReader(this.dataSource, stakeKey, currentDelegation);
  }

  private readableQuery(reader: NoteReader) {
    const { sql, parameters } = noteVisibilityPredicate(reader);
    return this.createQueryBuilder('note').where(sql, parameters);
  }

  async getProfileNotes(
    drepId: number,
    reader: NoteReader,
    query: ProfileNotesQuery,
  ): Promise<ProfileNotesPage> {
    const owner = reader.ownedDrepIds.includes(drepId);
    const visible = this.readableQuery(reader)
      .select([
        'note.id AS id',
        'note.title AS title',
        'note.tag AS tag',
        'note.visibility AS visibility',
        'note."createdAt" AS "createdAt"',
        'note."updatedAt" AS "updatedAt"',
        'note."editedAt" AS "editedAt"',
      ])
      .andWhere('note."drepId"=:profileDrepId', { profileDrepId: drepId });
    const sql = PROFILE_NOTES_SQL.replace(':visibleQuery', () =>
      visible.getQuery(),
    );
    const [statement, parameters] =
      this.dataSource.driver.escapeQueryWithParameters(sql, {
        ...visible.getParameters(),
        sharing: owner ? (query.sharing ?? null) : null,
        cursor: query.cursor ?? null,
        owner,
        now: new Date().toISOString(),
      });
    const rows = await this.dataSource.query<{ result: ProfileNotesPage }[]>(
      statement,
      parameters,
    );
    const page = rows[0].result;
    page.notes = page.notes.map((note) => ({
      ...note,
      excerpt: noteExcerpt(note.excerpt),
    }));
    return page;
  }

  async getNotesWithVisibility(
    reader: NoteReader,
    query: GetAllNotesQuery = {},
    viewerStakeKey?: string,
  ): Promise<GlobalNotesPage> {
    const page =
      query.currentNoteCursor === undefined ? (query.page ?? 1) : null;
    const visible = this.readableQuery(reader).select([
      'note.id AS id',
      'note."drepId" AS "drepId"',
      'note.visibility AS visibility',
      'COALESCE(note."publishedAt",note."createdAt") AS published',
    ]);
    const sql = GLOBAL_NOTES_SQL.replace(':visibleQuery', () =>
      visible.getQuery(),
    );
    const [statement, parameters] =
      this.dataSource.driver.escapeQueryWithParameters(sql, {
        ...visible.getParameters(),
        viewerStakeKey: viewerStakeKey ?? null,
        cursor: query.currentNoteCursor ?? null,
        newer:
          query.currentNoteCursor !== undefined && query.request === 'after',
        pageSize: GLOBAL_NOTES_PAGE_SIZE,
        offset: page === null ? 0 : (page - 1) * GLOBAL_NOTES_PAGE_SIZE,
      });
    const [row] = await this.dataSource.query<
      {
        result: Pick<
          GlobalNotesPage,
          'notes' | 'total' | 'hasMore' | 'nextCursor'
        >;
      }[]
    >(statement, parameters);
    const result = row.result;
    for (const note of result.notes) {
      note.excerpt = noteExcerpt(note.excerpt);
      note.author.imageUrl = authorImageUrl(note.author.imageUrl);
    }
    return {
      ...result,
      page,
      pageSize: GLOBAL_NOTES_PAGE_SIZE,
      totalPages: Math.ceil(result.total / GLOBAL_NOTES_PAGE_SIZE),
    };
  }

  async findReadTarget(id: number) {
    return this.createQueryBuilder('note')
      .select([
        'note.id AS id',
        'note.visibility AS visibility',
        'note."drepId" AS "drepId"',
      ])
      .addSelect(noteAuthorSql, 'author')
      .andWhere('note.id=:id', { id })
      .getRawOne<{
        id: number;
        visibility: string;
        drepId: number;
        author: NoteAuthor;
      }>();
  }

  async findReadableById(id: number, reader: NoteReader) {
    const note = await this.readableQuery(reader)
      .andWhere('note.id=:id', { id })
      .getOne();
    return note
      ? {
          ...note,
          uploads: await uploadReceipts(this.dataSource.manager, id, 'note'),
        }
      : null;
  }

  async findById(id: number) {
    return this.findOne({ where: { id } });
  }

  async getDRepNotesWithVisibility(
    drepId: number,
    startingTime: Date,
    endingTime: Date,
    stakeKeyBech32?: string,
    delegation?: any,
  ) {
    const queryBuilder = this.createQueryBuilder('note')
      .leftJoinAndSelect('note.drep', 'drep')
      .leftJoin('drep.signatures', 'signature')
      .where('note.drep = :drepId', { drepId })
      .andWhere(
        'note."createdAt"::DATE BETWEEN :startingTime::DATE AND :endingTime::DATE',
        {
          startingTime,
          endingTime,
        },
      );

    // Prepare visibility conditions
    const visibilityConditions = ['note.visibility = :everyone'];

    const visibilityParams: {
      everyone: string;
      delegators?: string;
      drepVoterId?: string;
      myself?: string;
      stakeKeyBech32?: string;
    } = {
      everyone: 'everyone',
    };

    // 'delegators' visibility
    if (delegation) {
      visibilityConditions.push(
        'note.visibility = :delegators AND signature.drep_bech32 = :drepVoterId',
      );
      visibilityParams.delegators = 'delegators';
      visibilityParams.drepVoterId = delegation.drep_view;
    }

    // 'myself' visibility
    if (stakeKeyBech32) {
      visibilityConditions.push(
        'note.visibility = :myself AND signature.stakeKey = :stakeKeyBech32',
      );
      visibilityParams.myself = 'myself';
      visibilityParams.stakeKeyBech32 = stakeKeyBech32;
    }

    // Combine visibility conditions with OR logic
    queryBuilder.andWhere(
      `(${visibilityConditions.join(' OR ')})`,
      visibilityParams,
    );

    return queryBuilder.getRawMany();
  }
}
