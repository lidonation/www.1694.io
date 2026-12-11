import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { PrivateUploadStore } from '../attachment/private-upload.store';
import { EntityReviewerPolicy } from '../auth/entity-reviewer.policy';
import { EntityDetailsService } from './entity-details.service';
import {
  ENTITY_LOGO_RIGHTS,
  type EditEntityDetails,
} from './entity-details.contract';
import { logoError, validateEntityLogo } from './entity-logo';
@Injectable()
export class EntityLogosService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly store: PrivateUploadStore,
    private readonly details: EntityDetailsService,
    private readonly reviewers: EntityReviewerPolicy,
  ) {}
  async edit(
    slug: string,
    stakeKey: string,
    input: EditEntityDetails,
    file?: Express.Multer.File,
  ) {
    if (!file) {
      if (input.logoRights)
        throw logoError('Upload the logo with the rights statement.');
      return this.details.save(slug, stakeKey, input);
    }
    await this.details.manager(slug, stakeKey);
    if (input.logoRights !== true)
      throw logoError(`Tick “${ENTITY_LOGO_RIGHTS}” before uploading.`);
    const bytes = await validateEntityLogo(file);
    const id = randomUUID(),
      key = `entity-logos/${id}`,
      path = `/entity-logos/${id}`;
    // Reuse the guarded-upload durable write intent and its retrying orphan cleanup.
    await this.db.query(
      "INSERT INTO upload_object_delete(object_key,created_at) VALUES($1,clock_timestamp()+interval '1 hour')",
      [key],
    );
    return this.details.save(slug, stakeKey, input, {
      value: {
        light: path,
        dark: path,
        icon: path,
        sources: [],
        fetchedAt: new Date().toISOString().slice(0, 10),
        permission: ENTITY_LOGO_RIGHTS,
        lightTreatment: 'As supplied by the entity',
        darkTreatment: 'As supplied by the entity',
      },
      persist: async (m, entityId) => {
        await m.query(
          `INSERT INTO entity_logos(id,entity_id,object_key,size_bytes,rights_statement,uploaded_by) VALUES($1,$2,$3,$4,$5,$6)`,
          [id, entityId, key, bytes.length, ENTITY_LOGO_RIGHTS, stakeKey],
        );
        await this.store.put(key, bytes, 'image/png');
        await m.query('DELETE FROM upload_object_delete WHERE object_key=$1', [
          key,
        ]);
      },
    });
  }
  async read(id: string, stakeKey?: string) {
    const [row] = await this.db.query<
      { objectKey: string; published: boolean; manager: boolean }[]
    >(
      `SELECT l.object_key AS "objectKey",
      EXISTS(SELECT 1 FROM entity_details d WHERE d.entity_id=l.entity_id AND d.field='logo' AND d.value->>'light'=$2) AS published,
      EXISTS(SELECT 1 FROM entity_claims c WHERE c.entity_id=l.entity_id AND c.stake_key=$3 AND c.state='approved') AS manager
      FROM entity_logos l WHERE l.id=$1`,
      [id, `/entity-logos/${id}`, stakeKey ?? null],
    );
    let reviewer = false;
    if (stakeKey) {
      try {
        this.reviewers.authorize(stakeKey);
        reviewer = true;
      } catch {
        /* ordinary users are not reviewers */
      }
    }
    if (!row || (!row.published && !row.manager && !reviewer))
      throw new NotFoundException();
    try {
      return new StreamableFile(await this.store.get(row.objectKey), {
        type: 'image/png',
        disposition: 'inline',
      });
    } catch {
      throw new ServiceUnavailableException(
        'File storage is unavailable. Try again later.',
      );
    }
  }
}
