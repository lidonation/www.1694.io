import 'tsconfig-paths/register';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureInteractionBodies } from './interactions/interaction-bodies';
import { ConfigService } from '@nestjs/config';
import { configureSessionSecurity } from './auth/session-cookie';
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configureSessionSecurity(
    app,
    app.get(ConfigService).get<string>('AUTH_ALLOWED_ORIGINS'),
  );
  configureInteractionBodies(app);

  const port = process.env.PORT || 8000;
  await app.listen(port);
}
bootstrap().catch((error) => {
  Logger.error('Failed to bootstrap the backend application', error);
  process.exit(1);
});
