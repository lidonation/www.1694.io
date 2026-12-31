import 'tsconfig-paths/register';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { configurePublicApi } from './public-api.http';
import { publicApiGuards, PublicApiModule } from './public-api.module';
import { publicApiLimit } from './public-api.settings';

async function bootstrap() {
  const app = await NestFactory.create(PublicApiModule, { bodyParser: false });
  const config = app.get(ConfigService);
  configurePublicApi(app, {
    maxRequests: publicApiLimit(config, 'PUBLIC_API_MAX_REQUESTS'),
    requestTimeoutMs: publicApiLimit(config, 'PUBLIC_API_REQUEST_TIMEOUT_MS'),
    ...publicApiGuards(app),
  });
  await app.listen(process.env.PORT || 8000);
}
bootstrap().catch((error) => {
  Logger.error('Failed to start the public API', error);
  process.exit(1);
});
