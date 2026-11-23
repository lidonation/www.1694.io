import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Note } from 'src/entities/note.entity';
import { DataSource, Repository } from 'typeorm';
import { NoteReader } from 'src/note/note-reader.contract';
import { noteOwnerQuery, noteVisibility } from 'src/note/note-visibility';

@Injectable()
export class NoteRepository extends Repository<Note> {
  constructor(
    @InjectDataSource('default')
    private dataSource: DataSource,
  ) {
    super(Note, dataSource.createEntityManager());
  }

  async createNote(note: Partial<Note>): Promise<Note> {
    const newNote = this.create(note);
    return this.save(newNote);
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

  async getNotesWithVisibility(
    reader: NoteReader,
    currentNote?: number,
    request?: string,
  ) {
    const queryBuilder = this.createQueryBuilder('note')
      .leftJoinAndSelect('note.drep', 'drep')
      .orderBy('note.createdAt', 'DESC')
      .limit(20);

    queryBuilder.where(noteVisibility(reader, queryBuilder));

    if (Number.isSafeInteger(Number(currentNote)) && Number(currentNote) >= 0) {
      if (request === 'before') {
        queryBuilder.andWhere('note.id <= :currentNote', {
          currentNote: Number(currentNote),
        });
      } else if (request === 'after') {
        queryBuilder.andWhere('note.id <= :currentNote', {
          currentNote: Number(currentNote) + 20,
        });
      }
    }
    return queryBuilder.getRawMany<{
      note_id: number;
      [key: string]: unknown;
    }>();
  }

  async findReadableById(id: number, reader: NoteReader) {
    const query = this.createQueryBuilder('note').where('note.id = :id', {
      id,
    });
    return query.andWhere(noteVisibility(reader, query)).getOne();
  }

  async findOwnedById(id: number, stakeKey: string) {
    const query = this.createQueryBuilder('note')
      .leftJoinAndSelect('note.drep', 'drep')
      .where('note.id = :id', { id });
    const owner = noteOwnerQuery(stakeKey, query);
    return query
      .andWhere(`EXISTS ${owner.getQuery()}`)
      .setParameters(owner.getParameters())
      .getOne();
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
