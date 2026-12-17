import * as migration_20261217_192045_initial from './20261217_192045_initial';

export const migrations = [
  {
    up: migration_20261217_192045_initial.up,
    down: migration_20261217_192045_initial.down,
    name: '20261217_192045_initial'
  },
];
