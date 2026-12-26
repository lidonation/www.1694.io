import type { INestApplication } from '@nestjs/common';
import * as bodyParser from 'body-parser';

/**
 * Register before Nest init, with Nest's implicit parser disabled. Note
 * responses, reactions and proposal comment/poll writes share the 256 KB ceiling,
 * which holds a 50,000-unit source in any script (at most 3 UTF-8 bytes per unit).
 */
export function configureInteractionBodies(app: INestApplication) {
  app.use(
    /^\/notification-events\/(?:adder|telegram)\/?$/i,
    bodyParser.json({ limit: '512kb' }),
  );
  // Mailtrap signs the exact bytes of its bounce reports, so they are kept unparsed.
  app.use(
    /^\/notification-email\/events\/?$/i,
    bodyParser.raw({ type: () => true, limit: '512kb' }),
  );
  // The MCP server answers a body it cannot parse in the protocol's own form.
  app.use(/^\/mcp\/?$/i, bodyParser.text({ type: () => true, limit: '100kb' }));
  const volunteers = /^\/translation-volunteers\/?$/i;
  app.use(volunteers, bodyParser.json({ limit: '2kb' }));
  app.use(
    volunteers,
    bodyParser.urlencoded({ limit: '2kb', extended: false, parameterLimit: 2 }),
  );
  for (const [path, limit] of [
    [/^\/footer\/community-feedback\/?$/i, '28kb'],
    [
      /^\/footer\/community-feedback\/(?:status|mail\/(?:confirm|resend|stop))\/?$/i,
      '1kb',
    ],
    [/^\/footer\/community-feedback\/mail\/event\/?$/i, '256kb'],
  ] as const) {
    app.use(path, bodyParser.json({ limit }));
    app.use(
      path,
      bodyParser.urlencoded({ limit, extended: false, parameterLimit: 4 }),
    );
  }
  for (const path of [
    /^\/entities\/[^/]+\/disputes\/?$/i,
    /^\/entity-review\/disputes\/[^/]+\/close\/?$/i,
  ]) {
    app.use(path, bodyParser.json({ limit: '32kb' }));
    app.use(
      path,
      bodyParser.urlencoded({
        limit: '32kb',
        extended: false,
        parameterLimit: 10,
      }),
    );
  }
  for (const path of ['/comments', '/reactions', '/actions-proposals']) {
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
