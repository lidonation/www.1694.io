import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import { FileInterceptor } from '@nestjs/platform-express';
import { ENTITY_LOGO_BYTES } from './entity-details.contract';
import { EntityLogoSizeFilter } from './entity-logo';
import { EntityLogosService } from './entity-logos.service';
import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Header,
  HttpCode,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UseFilters,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { ZodValidationPipe } from '../common/validation';
import { reviewEntityParamsSchema } from '../entity-review/entity-review.contract';
import { entitySlugSchema } from '../entity-registry/entity-registry.schema';
import {
  entityPageSchema,
  type EntityPageQuery,
} from '../entity-registry/entity-profile.contract';
import {
  detailChangeIdSchema,
  decideEntityDetailSchema,
  decideEntityDetailsSchema,
  type DecideEntityDetails,
  editEntityDetailsSchema,
  type DecideEntityDetail,
  type EditEntityDetails,
} from './entity-details.contract';
import { EntityDetailsService } from './entity-details.service';
export type ManagerRequest = Request & { user: { stakeKey: string } };
@Injectable()
export class EntityManagerGuard implements CanActivate {
  constructor(private readonly details: EntityDetailsService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<ManagerRequest>();
    await this.details.manager(String(req.params.slug), req.user.stakeKey);
    return true;
  }
}
@Controller('entities/:slug/details')
@UseGuards(JwtAuthGuard, EntityManagerGuard)
export class EntityDetailsController {
  constructor(
    private readonly details: EntityDetailsService,
    private readonly logos: EntityLogosService,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  own(
    @Param('slug', new ZodValidationPipe(entitySlugSchema)) slug: string,
    @Req() req: ManagerRequest,
  ) {
    return this.details.own(slug, req.user.stakeKey);
  }
  @Patch()
  @UseFilters(EntityLogoSizeFilter)
  @UseInterceptors(
    FileInterceptor('logo', {
      limits: {
        fileSize: ENTITY_LOGO_BYTES,
        files: 1,
        fields: 8,
        fieldSize: 8192,
      },
    }),
  )
  @Header('Cache-Control', 'no-store')
  save(
    @Param('slug', new ZodValidationPipe(entitySlugSchema)) slug: string,
    @Req() req: ManagerRequest,
    @Body(new ZodValidationPipe(editEntityDetailsSchema))
    input: EditEntityDetails,
    @UploadedFile() logo?: Express.Multer.File,
  ) {
    return this.logos.edit(slug, req.user.stakeKey, input, logo);
  }
}
@Controller('entity-review/details')
@UseGuards(EntityReviewerGuard)
export class EntityDetailReviewController {
  constructor(private readonly details: EntityDetailsService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  queue(@Query(new ZodValidationPipe(entityPageSchema)) page: EntityPageQuery) {
    return this.details.queue(page);
  }
  @Post(':id/decide')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decide(
    @Param('id', new ZodValidationPipe(detailChangeIdSchema)) id: string,
    @Req() req: EntityReviewRequest,
    @Body(
      new ZodValidationPipe(decideEntityDetailSchema, { required: ['reason'] }),
    )
    input: DecideEntityDetail,
  ) {
    return this.details.decide(id, req.entityReviewer, input);
  }
  @Post('entities/:entityId/decisions')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decideAll(
    @Param(new ZodValidationPipe(reviewEntityParamsSchema))
    params: { entityId: string },
    @Req() req: EntityReviewRequest,
    @Body(
      new ZodValidationPipe(decideEntityDetailsSchema, {
        required: ['reason'],
      }),
    )
    input: DecideEntityDetails,
  ) {
    return this.details.decideAll(params.entityId, req.entityReviewer, input);
  }
}

@Controller('entity-logos')
export class EntityLogoController {
  constructor(private readonly logos: EntityLogosService) {}
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  read(
    @Param('id', new ZodValidationPipe(detailChangeIdSchema)) id: string,
    @Req() req: Request & { user?: { stakeKey: string } },
  ) {
    return this.logos.read(id, req.user?.stakeKey);
  }
}
