import { BudgetCommentUploads } from './budget-comment-uploads';
import type { BudgetUploadTarget } from './budget-upload.contract';
import { migrateLegacyUploads } from './migrate-legacy-uploads';
import {
  HttpException,
  Optional,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { PrivateUploadStore } from './private-upload.store';
import {
  UploadAccess,
  missingUpload,
  requireUploadNoteRead,
  uploadNoteTarget,
} from './upload-access';
import { ownedProfileIds } from '../common/profile-owner';
import { validateUpload } from './upload-validation';
import {
  isUploadId,
  uploadPath,
  UPLOAD_HOURLY_MAX,
  UPLOAD_UNUSED_MAX_BYTES,
  UPLOAD_QUOTA_MESSAGE,
} from './upload-contract';
import type { UploadMime, UploadReceipt } from './upload-contract';
import type { AddAttachmentInput } from './attachment.schemas';

interface StoredUpload {
  id: number;
  publicId: string;
  originalName: string;
  objectKey: string | null;
  mediaType: UploadMime;
  sizeBytes: number;
  uploader: string | null;
  noteId: number | null;
  commentId: number | null;
  intendedNoteId: number | null;
  intendedDrepId: number | null;
  budgetPublicationId: string | null;
  kind: string;
  boundAt: Date | null;
  legacy: boolean;
  url: Buffer | null;
}
const receipt = (row: StoredUpload): UploadReceipt => ({
  id: row.id,
  publicId: row.publicId,
  name: row.originalName,
  url: uploadPath(row.publicId),
  mediaType: row.mediaType,
  sizeBytes: row.sizeBytes,
});
const storageUnavailable = () =>
  new ServiceUnavailableException(
    'File storage is unavailable. Try again later.',
  );
@Injectable()
export class GuardedUploadsService {
  private readonly logger = new Logger(GuardedUploadsService.name);
  private cleanupRunning = false;
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly store: PrivateUploadStore,
    private readonly access: UploadAccess,
    @Optional() private readonly budgetUploads?: BudgetCommentUploads,
  ) {}
  async upload(
    file: Express.Multer.File,
    stakeKey: string,
    input: AddAttachmentInput & {
      kind?: 'response' | 'budget-comment';
      noteId?: number;
      budget?: BudgetUploadTarget;
    },
  ): Promise<UploadReceipt> {
    if (!stakeKey) throw new UnauthorizedException();
    const kind = input.kind ?? 'note';
    if (kind === 'budget-comment') {
      if (!this.budgetUploads) throw storageUnavailable();
      this.budgetUploads.assertReleased();
    }
    const reader =
      kind === 'response' ? await this.access.reader(stakeKey) : undefined;
    const mediaType = await validateUpload(file, kind !== 'note');
    const publicId = randomUUID();
    const key = `uploads/${publicId}`;
    let putAttempted = false;
    await this.db.query(
      "INSERT INTO upload_object_delete(object_key,created_at) VALUES ($1,clock_timestamp()+interval '1 hour')",
      [key],
    );
    try {
      const result = await this.db.transaction(async (manager) => {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1,343))',
          [stakeKey],
        );
        let intendedDrepId: number | null = null;
        let intendedNoteId: number | null = null;
        if (kind === 'budget-comment') {
          if (!input.budget?.source || !input.budget?.proposalId)
            throw missingUpload();
        } else if (kind === 'response') {
          const note = await uploadNoteTarget(manager, input.noteId);
          requireUploadNoteRead(note, reader, true);
          intendedNoteId = note.id;
        } else {
          const owners = await ownedProfileIds(manager, stakeKey);
          if (!owners.length)
            throw new ForbiddenException(
              'Only a claimed DRep profile owner can upload note attachments.',
            );
          if (input.parentEntity === 'comment') throw missingUpload();
          if (input.parentEntity === 'note' && input.parentId) {
            const note = await uploadNoteTarget(manager, input.parentId);
            if (!owners.includes(note.drepId)) throw missingUpload();
            intendedNoteId = note.id;
            intendedDrepId = note.drepId;
          } else if (input.parentEntity === 'drep' && input.parentId) {
            if (!owners.includes(input.parentId)) throw missingUpload();
            intendedDrepId = input.parentId;
          } else {
            if (owners.length !== 1)
              throw new ForbiddenException(
                'Select the claimed profile for this upload.',
              );
            intendedDrepId = owners[0];
          }
        }
        const [quota] = await manager.query<
          { hourly: string; unused: string }[]
        >(
          `SELECT
     (SELECT count(*) FROM upload_event WHERE stake_key=$1 AND created_at>clock_timestamp()-interval '1 hour')::text AS hourly,
     (SELECT coalesce(sum("sizeBytes"),0) FROM attachment WHERE uploader=$1 AND "boundAt" IS NULL AND NOT legacy)::text AS unused`,
          [stakeKey],
        );
        if (
          Number(quota.hourly) >= UPLOAD_HOURLY_MAX ||
          Number(quota.unused) + file.buffer.length > UPLOAD_UNUSED_MAX_BYTES
        )
          throw new HttpException(
            { statusCode: 429, message: UPLOAD_QUOTA_MESSAGE },
            429,
          );
        // A durable write-intent survives a process exit between object PUT and the SQL commit.
        putAttempted = true;
        await this.store.put(key, file.buffer, mediaType);
        const [row] = await manager.query<StoredUpload[]>(
          `INSERT INTO attachment(name,"originalName","publicId","objectKey","mediaType","sizeBytes",uploader,kind,
      "intendedNoteId","intendedDrepId",legacy,parententity,parentid,"attachmentType",url,"budgetSource","intendedProposalId")
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false,'drep',NULL,$11,NULL,$12,$13) RETURNING *`,
          [
            publicId,
            file.originalname,
            publicId,
            key,
            mediaType,
            file.buffer.length,
            stakeKey,
            kind,
            intendedNoteId,
            intendedDrepId,
            mediaType.split('/')[1].replace('jpeg', 'jpg'),
            input.budget?.source ?? null,
            input.budget?.proposalId ?? null,
          ],
        );
        await manager.query('INSERT INTO upload_event(stake_key) VALUES ($1)', [
          stakeKey,
        ]);
        return receipt(row);
      });
      await this.db
        .query('DELETE FROM upload_object_delete WHERE object_key=$1', [key])
        .catch(() =>
          this.logger.warn(
            'A completed upload write-intent will be cleared by cleanup.',
          ),
        );
      return result;
    } catch (error) {
      if (!putAttempted)
        await this.db.query(
          'DELETE FROM upload_object_delete WHERE object_key=$1',
          [key],
        );
      if (putAttempted) {
        try {
          // A lost COMMIT acknowledgement must not delete an object whose row committed.
          const [live] = await this.db.query<{ id: number }[]>(
            'SELECT id FROM attachment WHERE "objectKey"=$1',
            [key],
          );
          if (!live) {
            await this.store.remove(key);
            await this.db.query(
              'DELETE FROM upload_object_delete WHERE object_key=$1',
              [key],
            );
          }
        } catch {
          this.logger.warn(
            'An interrupted upload object is queued for deletion.',
          );
        }
      }
      if (error instanceof HttpException) throw error;
      throw storageUnavailable();
    }
  }
  async read(address: string, stakeKey?: string) {
    const reader = await this.access.reader(stakeKey);
    return this.db.transaction(async (manager) => {
      const [file] = await manager.query<StoredUpload[]>(
        `SELECT * FROM attachment WHERE ("publicId"=$2::uuid OR (legacy AND name=$1)) AND "deletedAt" IS NULL`,
        [address, isUploadId(address) ? address : null],
      );
      if (!file) throw missingUpload();
      // A pending response upload is not yet a part of any response: uploader-only.
      let noteId: number | null = null;
      if (file.boundAt)
        noteId = file.commentId ? file.intendedNoteId : file.noteId;
      if (noteId) {
        const note = await uploadNoteTarget(manager, noteId);
        requireUploadNoteRead(note, reader);
        if (file.commentId) {
          const [response] = await manager.query<{ id: number }[]>(
            'SELECT id FROM comment WHERE id=$1 AND "deletedAt" IS NULL',
            [file.commentId],
          );
          if (!response) throw missingUpload();
        }
      } else if (
        !(
          file.kind === 'budget-comment' &&
          file.boundAt &&
          file.budgetPublicationId
        ) &&
        (file.legacy || !stakeKey || file.uploader !== stakeKey)
      )
        throw missingUpload();
      const [stillThere] = await manager.query<StoredUpload[]>(
        `SELECT * FROM attachment WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE`,
        [file.id],
      );
      if (
        !stillThere ||
        String(stillThere.boundAt) !== String(file.boundAt) ||
        stillThere.noteId !== file.noteId ||
        stillThere.commentId !== file.commentId ||
        stillThere.budgetPublicationId !== file.budgetPublicationId
      )
        throw missingUpload();
      let stream: Readable;
      if (file.objectKey) {
        try {
          stream = await this.store.get(file.objectKey);
        } catch {
          throw storageUnavailable();
        }
      } else if (file.legacy && file.url) stream = Readable.from(file.url);
      else throw missingUpload();
      return { ...receipt(file), stream };
    });
  }
  /** Called once per minute; PostgreSQL row locks coordinate multiple API replicas. */
  @Interval(60_000)
  async cleanup() {
    if (this.cleanupRunning) return;
    this.cleanupRunning = true;
    try {
      await this.db.transaction(async (manager) => {
        await manager.query(`DELETE FROM attachment a WHERE NOT legacy AND (
     a."deletedAt" IS NOT NULL OR (a."boundAt" IS NULL AND a."createdAt"<=clock_timestamp()-interval '24 hours') OR
     ((a."noteId" IS NOT NULL OR a."intendedNoteId" IS NOT NULL) AND NOT EXISTS
       (SELECT 1 FROM note n WHERE n.id=coalesce(a."noteId",a."intendedNoteId") AND n."deletedAt" IS NULL)) OR
     (a."commentId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM comment c WHERE c.id=a."commentId" AND c."deletedAt" IS NULL)))`);
        await manager.query(
          `DELETE FROM upload_event WHERE created_at<clock_timestamp()-interval '24 hours'`,
        );
      });
      await this.db.transaction(async (manager) => {
        const queued = await manager.query<{ object_key: string }[]>(
          `SELECT object_key FROM upload_object_delete WHERE created_at<=clock_timestamp() ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED`,
        );
        let failures = 0;
        for (const { object_key: key } of queued) {
          // A successful write-intent is a live attachment, never garbage.
          const [live] = await manager.query<{ id: number }[]>(
            'SELECT id FROM attachment WHERE "objectKey"=$1',
            [key],
          );
          if (!live) {
            try {
              await this.store.remove(key);
            } catch {
              failures++;
              continue;
            }
          }
          await manager.query(
            'DELETE FROM upload_object_delete WHERE object_key=$1',
            [key],
          );
        }
        if (failures)
          this.logger.warn(`${failures} file deletions will be retried.`);
      });
    } catch {
      this.logger.warn('Upload cleanup will be retried.');
    } finally {
      this.cleanupRunning = false;
    }
  }
  migrateLegacy() {
    return migrateLegacyUploads(this.db, this.store);
  }
}
