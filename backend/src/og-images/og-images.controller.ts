import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import {
  IMMUTABLE_CACHE,
  OG_DEFAULT_LOCALE,
  OG_FALLBACK_PATH,
  REDIRECT_CACHE,
  ogIdSchema,
  ogImagePath,
  ogLocaleSchema,
  ogTypeSchema,
  parseOgFile,
  type OgLocale,
} from './og-images.contract';
import { OgImagesService } from './og-images.service';

/** Public, content-addressed OG images. Crawlers never trigger a render. */
@Controller('og')
export class OgImagesController {
  constructor(private readonly images: OgImagesService) {}

  private object(type: string, id: string) {
    if (
      !ogTypeSchema.safeParse(type).success ||
      !ogIdSchema.safeParse(id).success ||
      !this.images.served(type)
    )
      throw new NotFoundException();
  }

  /** The image in the asked language, or in the default one until it is drawn. */
  private async current(type: string, id: string, locale: OgLocale) {
    const record = await this.images.latest(type, id, locale);
    return record || locale === OG_DEFAULT_LOCALE
      ? record
      : this.images.latest(type, id);
  }

  /** Latest hash for page metadata; 404 until a render exists. */
  @Get(':type/:id')
  @Header('Cache-Control', 'public, max-age=60')
  async latest(
    @Param('type') type: string,
    @Param('id') id: string,
    @Query('locale') locale?: string,
  ) {
    this.object(type, id);
    const asked = ogLocaleSchema.safeParse(locale);
    const record = await this.current(
      type,
      id,
      asked.success ? asked.data : OG_DEFAULT_LOCALE,
    );
    if (!record) throw new NotFoundException();
    return {
      ...record,
      path: ogImagePath(type, id, record.hash, record.locale),
    };
  }

  @Get(':type/:id/:file')
  async image(
    @Param('type') type: string,
    @Param('id') id: string,
    @Param('file') file: string,
    @Req() request: Request,
    @Res() response: Response,
  ) {
    this.object(type, id);
    const asked = parseOgFile(file);
    if (!asked) throw new NotFoundException();
    const { hash, locale } = asked;
    const record = await this.current(type, id, locale);
    const redirect = (location: string) => {
      response.setHeader('Cache-Control', REDIRECT_CACHE);
      response.redirect(302, location);
    };
    if (!record) return redirect(OG_FALLBACK_PATH);
    if (record.hash !== hash || record.locale !== locale)
      return redirect(ogImagePath(type, id, record.hash, record.locale));
    const etag = `"${hash}"`;
    if (matchesEtag(request.headers['if-none-match'], hash)) {
      response.setHeader('Cache-Control', IMMUTABLE_CACHE);
      response.setHeader('ETag', etag);
      return response.status(304).end();
    }
    const body = await this.images.open(record);
    if (!body) return redirect(OG_FALLBACK_PATH);
    response.setHeader('Content-Type', 'image/png');
    response.setHeader('Content-Length', String(record.size));
    response.setHeader('Cache-Control', IMMUTABLE_CACHE);
    response.setHeader('ETag', etag);
    // pipeline tears down the storage stream when the client disconnects.
    await pipeline(body, response).catch(() => response.destroy());
  }
}

/** RFC 9110 weak comparison: `*`, lists and W/ prefixes all match. */
const matchesEtag = (header: string | undefined, hash: string) =>
  !!header &&
  header
    .split(',')
    .map((tag) => tag.trim().replace(/^W\//, ''))
    .some((tag) => tag === '*' || tag === `"${hash}"`);
