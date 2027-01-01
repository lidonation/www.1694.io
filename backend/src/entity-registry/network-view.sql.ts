import { LISTED_ENTITIES_SQL } from './entities.sql';

const SOURCED_SQL = (alias: string) =>
  `jsonb_build_object('basis',${alias}.basis,'recordedOn',${alias}.recorded_on,'evidence',${alias}.evidence)`;

/**
 * Everything in the network but the awards, in one snapshot. A relationship or a role counts only
 * between entities that the directory lists, and a person only with such a role.
 */
export const NETWORK_RECORDS_SQL = `WITH listed AS MATERIALIZED (
  ${LISTED_ENTITIES_SQL}
), roles AS MATERIALIZED (
  SELECT r.* FROM person_roles r WHERE r.entity_id IN (SELECT id FROM listed)
)
SELECT
  (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',l.id,'slug',l.slug,'name',l.name,'kind',l.kind,'status',l.status,
      'groups',ARRAY(SELECT g.group_slug FROM entity_groups g WHERE g.entity_id=l.id ORDER BY g.group_slug))
    ORDER BY l.slug),'[]'::jsonb) FROM listed l) AS entities,
  (SELECT COALESCE(jsonb_agg(jsonb_build_object('entityId',r.entity_id,'ofEntityId',r.of_entity_id,'kind',r.kind,
      'startedOn',r.started_on,'endedOn',r.ended_on,'source',${SOURCED_SQL('r')})
    ORDER BY r.entity_id,r.of_entity_id,r.kind),'[]'::jsonb) FROM entity_relationships r
    WHERE r.entity_id IN (SELECT id FROM listed) AND r.of_entity_id IN (SELECT id FROM listed)) AS relationships,
  (SELECT COALESCE(jsonb_agg(jsonb_build_object('slug',p.slug,'name',p.name,
      'entityId',(SELECT id FROM listed WHERE id=p.entity_id),
      'links',(SELECT COALESCE(jsonb_agg(jsonb_build_object('url',k.url,'source',${SOURCED_SQL('k')}) ORDER BY k.url),'[]'::jsonb)
        FROM person_links k WHERE k.person_id=p.id),
      'roles',(SELECT jsonb_agg(jsonb_build_object('entityId',r.entity_id,'kind',r.kind,'startedOn',r.started_on,
          'endedOn',r.ended_on,'source',${SOURCED_SQL('r')}) ORDER BY r.entity_id,r.kind)
        FROM roles r WHERE r.person_id=p.id))
    ORDER BY p.slug),'[]'::jsonb) FROM people p WHERE p.id IN (SELECT person_id FROM roles)) AS people`;
