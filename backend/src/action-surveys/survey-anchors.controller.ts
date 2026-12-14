import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { ZodValidationPipe } from '../common/validation';
import { MetadataRateGuard } from '../drep/metadata-rate.guard';
import {
  anchorCheckInput,
  surveyAnchorReference,
  type AnchorCheckInput,
} from './survey-anchors.contract';
import { SurveyAnchorsService } from './survey-anchors.service';

@Controller('surveys')
@UseGuards(JwtAuthGuard)
export class SurveyAnchorsController {
  constructor(private readonly anchors: SurveyAnchorsService) {}

  @Get(':tx/:index/link-kit')
  @Header('Cache-Control', 'no-store')
  linkKit(
    @Param(new ZodValidationPipe(surveyAnchorReference))
    { tx, index }: z.infer<typeof surveyAnchorReference>,
  ) {
    return this.anchors.linkKit(tx, index);
  }

  @Post('anchor-check')
  @UseGuards(MetadataRateGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  check(
    @Body(new ZodValidationPipe(anchorCheckInput)) input: AnchorCheckInput,
  ) {
    return this.anchors.check(input);
  }
}
