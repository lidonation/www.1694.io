import { Controller, Get, Header, Injectable } from '@nestjs/common';
import { PUBLIC_ROUTES } from './routes';

const matchers = PUBLIC_ROUTES.map(({ path }) => ({
  path,
  pattern: new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+')}/?$`, 'i'),
}));

/** The path of a definition, or `unknown`: never what was sent. */
export const routeOf = (path: string): string =>
  matchers.find(({ pattern }) => pattern.test(path))?.path ?? 'unknown';

const family = (name: string, help: string, samples: Map<string, number>) =>
  samples.size
    ? [
        `# HELP ${name} ${help}`,
        `# TYPE ${name} counter`,
        ...[...samples].sort().map(([labels, n]) => `${name}{${labels}} ${n}`),
      ]
    : [];

/**
 * How often each route is called, how the calls end and how long they take. Each
 * pod counts its own in memory, so an outage of Redis is counted too. Nothing
 * about the client or its input is kept.
 */
@Injectable()
export class PublicApiUsage {
  private readonly requests = new Map<string, number>();
  private readonly seconds = new Map<string, number>();

  record(path: string, code: string, milliseconds: number) {
    const route = `route="${routeOf(path)}"`;
    const add = (to: Map<string, number>, labels: string, n: number) =>
      to.set(labels, (to.get(labels) ?? 0) + n);
    add(this.requests, `${route},code="${code}"`, 1);
    add(this.seconds, route, milliseconds / 1000);
  }

  /** Prometheus text. */
  text(): string {
    return [
      ...family(
        'public_api_requests_total',
        'Requests of each /v1 route by status code.',
        this.requests,
      ),
      ...family(
        'public_api_request_seconds_total',
        'Time spent on the requests of each /v1 route.',
        this.seconds,
      ),
      '',
    ].join('\n');
  }
}

/** Scraped inside the cluster: the API host sends only `/v1` to these pods. */
@Controller('metrics')
export class PublicApiMetricsController {
  constructor(private readonly usage: PublicApiUsage) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metrics() {
    return this.usage.text();
  }
}
