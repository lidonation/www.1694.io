import dataSource from '../typeorm.config';
import { accessReady, waitUntil } from './database-access';

dataSource.setOptions({ logging: ['error'] });

/** Run by the init container of a public pod, with the read-only credentials. */
waitUntil(dataSource, accessReady).then(
  () => console.log('The schema is ready.'),
  (error) => {
    console.error('Waiting for the schema failed', error);
    process.exit(1);
  },
);
