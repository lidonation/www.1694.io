import * as migration_20261217_192045_initial from './20261217_192045_initial';
import * as migration_20261217_200342_runtime_config_revisions from './20261217_200342_runtime_config_revisions';

export const migrations = [
  {
    up: migration_20261217_192045_initial.up,
    down: migration_20261217_192045_initial.down,
    name: '20261217_192045_initial',
  },
  {
    up: migration_20261217_200342_runtime_config_revisions.up,
    down: migration_20261217_200342_runtime_config_revisions.down,
    name: '20261217_200342_runtime_config_revisions'
  },
];
