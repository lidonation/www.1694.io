import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  SurveyAnswerProgress,
  SurveyProgressIdentity,
} from './survey-answer-progress.contract';

/** Enough for every survey a voter has open; the oldest progress makes way. */
export const SURVEY_PROGRESS_PER_IDENTITY = 100;

@Injectable()
export class SurveyAnswerProgressService {
  constructor(private readonly db: DataSource) {}

  async read(
    { role, credential }: SurveyProgressIdentity,
    tx: string,
    index: number,
  ) {
    const rows: { progress: SurveyAnswerProgress; updatedAt: Date }[] =
      await this.db.query(
        `SELECT progress, updated_at AS "updatedAt" FROM survey_answer_progress
         WHERE role=$1 AND credential=$2 AND survey_tx=$3 AND survey_index=$4`,
        [role, credential, tx, index],
      );
    return rows[0] ?? null;
  }

  async save(
    identity: SurveyProgressIdentity,
    tx: string,
    index: number,
    progress: SurveyAnswerProgress,
  ) {
    const { role, credential } = identity;
    await this.db.transaction(async (db) => {
      await db.query(
        `INSERT INTO survey_answer_progress (role, credential, survey_tx, survey_index, progress)
         VALUES ($1,$2,$3,$4,$5::jsonb)
         ON CONFLICT (role, credential, survey_tx, survey_index)
         DO UPDATE SET progress=EXCLUDED.progress, updated_at=now()`,
        [role, credential, tx, index, JSON.stringify(progress)],
      );
      await db.query(
        `DELETE FROM survey_answer_progress WHERE (role, credential, survey_tx, survey_index) IN (
           SELECT role, credential, survey_tx, survey_index FROM survey_answer_progress
           WHERE role=$1 AND credential=$2
           ORDER BY updated_at DESC, survey_tx, survey_index OFFSET $3)`,
        [role, credential, SURVEY_PROGRESS_PER_IDENTITY],
      );
    });
    return this.read(identity, tx, index);
  }

  async remove(
    { role, credential }: SurveyProgressIdentity,
    tx: string,
    index: number,
  ) {
    await this.db.query(
      `DELETE FROM survey_answer_progress
       WHERE role=$1 AND credential=$2 AND survey_tx=$3 AND survey_index=$4`,
      [role, credential, tx, index],
    );
  }
}
