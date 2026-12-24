import { runMigrations } from './common/run-migrations';
import dataSource from './typeorm.config';

// 'schema' names each migration once it is applied.
dataSource.setOptions({ logging: ['query', 'error', 'schema'] });

/** Run by the chart before a backend pod starts. */
runMigrations(dataSource).catch((error) => {
  console.error('Migrations failed', error);
  process.exit(1);
});
