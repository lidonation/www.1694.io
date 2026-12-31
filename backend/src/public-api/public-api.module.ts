import {
  Global,
  type INestApplicationContext,
  Inject,
  Module,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule, type TypeOrmModuleOptions } from '@nestjs/typeorm';
import type Redis from 'ioredis';
import type { ClientLimiter } from '../common/client-limiter';
import { limitsRedis } from '../common/fixed-window';
import { MemoryHttpCacheStore } from '../common/http/shared/http-cache';
import {
  HttpClientModule,
  type HttpClientModuleOptions,
} from '../common/http/shared/http-client.module';
import { OutboundGate } from '../common/http/shared/outbound-gate';
import { UPSTREAM_TTLS } from '../common/http/upstream-ttls';
import { databaseOptions } from '../db.module';
import { HealthzModule } from '../healthz/healthz.module';
import { RuntimeConfigStore } from '../runtime-config/runtime-config.store';
import { Answers } from './answers';
import {
  PUBLIC_API_LIMITER,
  PUBLIC_API_REDIS,
  publicApiLimiter,
} from './limiter';
import { PublicApiSwitch } from './live-switch';
import { PublicEntityDataModule } from './entity-data.module';
import { PublicDataModule } from './public-data.module';
import { PublicApiController } from './public-api.controller';
import { publicApiLimit, validatePublicApiEnv } from './public-api.settings';
import { PublicApiMetricsController, PublicApiUsage } from './usage';

const MAX_WAIT_MS = 2000;

/** The app's Redis refuses its writes once full, so nothing here uses it. */
export const publicApiHttpOptions = {
  upstreamTtls: UPSTREAM_TTLS,
  store: (config) =>
    new MemoryHttpCacheStore(
      Date.now,
      publicApiLimit(config, 'PUBLIC_API_CACHE_MAX_BYTES'),
    ),
  gate: (config) =>
    new OutboundGate({
      maxConcurrent: publicApiLimit(config, 'PUBLIC_API_GATEWAY_CONCURRENCY'),
      maxWaiting: 32,
      maxWaitMs: MAX_WAIT_MS,
      timeoutMs: publicApiLimit(config, 'PUBLIC_API_REQUEST_TIMEOUT_MS'),
    }),
} satisfies HttpClientModuleOptions;

/** The init container waits for the schema; only the app backend changes it. */
export const publicApiDatabaseOptions = (config: ConfigService) =>
  ({
    ...databaseOptions(config),
    // Only what a `/v1` module registers itself, never every table of the app.
    entities: [],
    autoLoadEntities: true,
    migrations: [],
    migrationsRun: false,
    poolSize: publicApiLimit(config, 'PUBLIC_API_DATABASE_POOL_SIZE'),
    connectTimeoutMS: MAX_WAIT_MS,
  }) satisfies TypeOrmModuleOptions;

/** What stands in front of every `/v1` route. */
@Global()
@Module({
  controllers: [PublicApiMetricsController],
  providers: [
    Answers,
    PublicApiUsage,
    RuntimeConfigStore,
    PublicApiSwitch,
    // The pods' own Redis: the app's holds sessions and jobs, and must not fill up.
    {
      provide: PUBLIC_API_REDIS,
      inject: [ConfigService],
      useFactory: limitsRedis,
    },
    {
      provide: PUBLIC_API_LIMITER,
      inject: [PUBLIC_API_REDIS, ConfigService],
      useFactory: publicApiLimiter,
    },
  ],
  exports: [Answers],
})
export class PublicApiGuardsModule implements OnModuleDestroy {
  constructor(@Inject(PUBLIC_API_REDIS) private readonly redis: Redis) {}

  onModuleDestroy() {
    this.redis.disconnect();
  }
}

/** The guards, for `configurePublicApi`. */
export const publicApiGuards = (app: INestApplicationContext) => {
  const live = app.get(PublicApiSwitch);
  return {
    isOn: () => live.isOn(),
    limiter: app.get<ClientLimiter>(PUBLIC_API_LIMITER),
    usage: app.get(PublicApiUsage),
  };
};

/** The whole application of a public pod: `/v1` and what it reads. */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.development', '.env.production'],
      validate: validatePublicApiEnv,
    }),
    HttpClientModule.forRoot(publicApiHttpOptions),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: publicApiDatabaseOptions,
    }),
    HealthzModule,
    PublicApiGuardsModule,
    PublicDataModule,
    PublicEntityDataModule,
  ],
  controllers: [PublicApiController],
})
export class PublicApiModule {}
