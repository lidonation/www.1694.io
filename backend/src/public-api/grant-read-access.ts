import dataSource from '../typeorm.config';
import { grantReadAccess, waitUntil } from './database-access';

dataSource.setOptions({ logging: ['error'] });

/** Run by a Job on each deploy, with the owner's credentials. */
waitUntil(dataSource, (owner) =>
  grantReadAccess(owner, process.env.PUBLIC_API_DATABASE_ROLE ?? ''),
).then(
  () => console.log('The public API can read its tables.'),
  (error) => {
    console.error('Granting read access failed', error);
    process.exit(1);
  },
);
