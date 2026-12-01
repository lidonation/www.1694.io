import type { INestApplication } from '@nestjs/common';
import * as bodyParser from 'body-parser';

/** Register before Nest init, with Nest's implicit parser disabled. */
export function configureInteractionBodies(app: INestApplication) {
  for (const path of ['/comments', '/reactions']) {
    app.use(path, bodyParser.json({ limit: '256kb' }));
    app.use(
      path,
      bodyParser.urlencoded({
        limit: '256kb',
        extended: true,
        parameterLimit: 50000,
      }),
    );
  }
  app.use(bodyParser.json({ limit: '50mb' }));
  app.use(
    bodyParser.urlencoded({
      limit: '50mb',
      extended: true,
      parameterLimit: 50000,
    }),
  );
}
