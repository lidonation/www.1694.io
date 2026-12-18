import * as migration_20261217_192045_initial from './20261217_192045_initial';
import * as migration_20261217_200342_runtime_config_revisions from './20261217_200342_runtime_config_revisions';
import * as migration_20261217_205843_app_settings from './20261217_205843_app_settings';
import * as migration_20261217_222744_cip1694_workstreams from './20261217_222744_cip1694_workstreams';
import * as migration_20261217_224018_site_display from './20261217_224018_site_display';

export const migrations = [
  {
    up: migration_20261217_192045_initial.up,
    down: migration_20261217_192045_initial.down,
    name: '20261217_192045_initial',
  },
  {
    up: migration_20261217_200342_runtime_config_revisions.up,
    down: migration_20261217_200342_runtime_config_revisions.down,
    name: '20261217_200342_runtime_config_revisions',
  },
  {
    up: migration_20261217_205843_app_settings.up,
    down: migration_20261217_205843_app_settings.down,
    name: '20261217_205843_app_settings',
  },
  {
    up: migration_20261217_222744_cip1694_workstreams.up,
    down: migration_20261217_222744_cip1694_workstreams.down,
    name: '20261217_222744_cip1694_workstreams',
  },
  {
    up: migration_20261217_224018_site_display.up,
    down: migration_20261217_224018_site_display.down,
    name: '20261217_224018_site_display'
  },
];
