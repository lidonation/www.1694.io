import { HttpModule, HttpService } from '@nestjs/axios';
import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  httpCacheSettings,
  type HttpCacheStore,
  RedisHttpCacheStore,
} from './http-cache';
import type { HttpCacheSettings } from './http-cache-policy';
import {
  HTTP_CACHE_SETTINGS,
  HTTP_CACHE_STORE,
  HTTP_DEFAULT_MAX_REDIRECTS,
  HTTP_DEFAULT_TIMEOUT_MS,
  HttpClient,
  installHttpCache,
  registerSharedHttpClient,
} from './http-client';

export interface HttpClientModuleOptions {
  /**
   * The app's per-upstream TTLs in seconds (0 turns caching off for that
   * upstream). HTTP_CACHE_TTLS overrides them at runtime.
   */
  upstreamTtls: Readonly<Record<string, number>>;
}

/**
 * Registers the app's single outbound HTTP client: one axios instance with
 * shared defaults and the Redis response cache. Global, so feature modules
 * must not import HttpModule themselves (a bare import gets a separate axios
 * with no timeout and no cache). Import it once, through forRoot().
 */
@Global()
@Module({
  imports: [
    HttpModule.register({
      timeout: HTTP_DEFAULT_TIMEOUT_MS,
      maxRedirects: HTTP_DEFAULT_MAX_REDIRECTS,
    }),
  ],
  providers: [
    { provide: HTTP_CACHE_STORE, useClass: RedisHttpCacheStore },
    HttpClient,
  ],
  exports: [HttpModule, HttpClient, HTTP_CACHE_STORE, HTTP_CACHE_SETTINGS],
})
export class HttpClientModule implements OnModuleInit, OnModuleDestroy {
  static forRoot(options: HttpClientModuleOptions): DynamicModule {
    return {
      module: HttpClientModule,
      providers: [
        {
          provide: HTTP_CACHE_SETTINGS,
          inject: [ConfigService],
          useFactory: (config: ConfigService) =>
            httpCacheSettings(config, options.upstreamTtls),
        },
      ],
    };
  }

  constructor(
    private readonly http: HttpService,
    private readonly client: HttpClient,
    @Inject(HTTP_CACHE_STORE) private readonly store: HttpCacheStore,
    @Inject(HTTP_CACHE_SETTINGS) private readonly settings: HttpCacheSettings,
  ) {}

  onModuleInit() {
    installHttpCache(this.http.axiosRef, this.store, this.settings);
    registerSharedHttpClient(this.client);
  }

  onModuleDestroy() {
    registerSharedHttpClient(undefined);
  }
}
