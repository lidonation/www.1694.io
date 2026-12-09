import { epochAtSql } from '../common/epoch-calendar';
import {
  timelineNotesSql,
  TIMELINE_NOTE_PREVIEW_SQL,
} from './timeline.queries';

/**
 * The Timeline's 1694.io events: profile claims and the notes the reader may
 * see. Deleted notes and notes outside `$2` never leave the database. Chain
 * events come from the Cardano gateway (`gateway-drep-timeline.ts`).
 * `$1` aliases, `$2` permitted visibilities, `$3` current epoch, `$4` calendar,
 * `$5` row bound; all server-resolved.
 */
export const TIMELINE_SITE_SQL = `WITH notes AS (${timelineNotesSql(
  `n."deletedAt" IS NULL AND n.visibility=ANY($2::text[]) AND EXISTS(SELECT 1 FROM signature s WHERE s."drepId"=n."drepId" AND (s."voterId"=ANY($1::text[]) OR s.drep_bech32=ANY($1::text[])))`,
  false,
  `n.id,n.title,n.visibility,n."createdAt",${TIMELINE_NOTE_PREVIEW_SQL} AS preview`,
)}), site AS (
  SELECT 'site-'||s.id AS id,${epochAtSql('s.occurred_at', '$4')} AS epoch,s.occurred_at AS timestamp,'profile'::text AS filter,
    jsonb_build_object('id','site-'||s.id,'type','profile_claim','eventType','profile_claim','origin','1694.io',
      'timestamp',s.occurred_at,'epochNo',${epochAtSql('s.occurred_at', '$4')},
      'epoch',${epochAtSql('s.occurred_at', '$4')},'txHash',NULL,'tx_hash',NULL) AS entry
    FROM drep_site_event s WHERE s.drep_id=ANY($1::text[])
  UNION ALL
  SELECT 'note-'||n.id,${epochAtSql('n."createdAt"', '$4')},n."createdAt",'note',
    jsonb_build_object('id','note-'||n.id,'type','note','eventType','note','origin','1694.io','txHash',NULL,
      'timestamp',n."createdAt",'date',n."createdAt",'epochNo',${epochAtSql('n."createdAt"', '$4')},
      'title',n.title,'preview',n.preview,'visibility',n.visibility)
    FROM notes n
)
SELECT epoch,filter,entry FROM site WHERE epoch BETWEEN 0 AND $3::integer
 ORDER BY timestamp DESC,id DESC LIMIT $5::integer`;
