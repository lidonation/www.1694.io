import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import {
  IMMUTABLE_CACHE,
  OG_FALLBACK_PATH,
  REDIRECT_CACHE,
  ogHashSchema,
  ogIdSchema,
  ogImagePath,
  ogTypeSchema,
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

  /** Latest hash for page metadata; 404 until a render exists. */
  @Get(':type/:id')
  @Header('Cache-Control', 'public, max-age=60')
  async latest(@Param('type') type: string, @Param('id') id: string) {
    this.object(type, id);
    const record = await this.images.latest(type, id);
    if (!record) throw new NotFoundException();
    return { ...record, path: ogImagePath(type, id, record.hash) };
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
    const hash = file.endsWith('.png') ? file.slice(0, -4) : '';
    if (!ogHashSchema.safeParse(hash).success) throw new NotFoundException();
    const record = await this.images.latest(type, id);
    const redirect = (location: string) => {
      response.setHeader('Cache-Control', REDIRECT_CACHE);
      response.redirect(302, location);
    };
    if (!record) return redirect(OG_FALLBACK_PATH);
    if (record.hash !== hash)
      return redirect(ogImagePath(type, id, record.hash));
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
