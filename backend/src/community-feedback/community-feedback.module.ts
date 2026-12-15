import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Module,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { ZodValidationPipe } from '../common/validation';
import {
  feedbackInput,
  feedbackLookup,
  type FeedbackInput,
} from './community-feedback.contract';
import { CommunityFeedbackService } from './community-feedback.service';

@Controller('footer/community-feedback')
class CommunityFeedbackController {
  constructor(private readonly service: CommunityFeedbackService) {}

  @Get('metrics')
  @Header('Cache-Control', 'no-store')
  metrics() {
    return this.service.metrics();
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  submit(
    @Body(new ZodValidationPipe(feedbackInput)) input: FeedbackInput,
    @Req() req: Request,
  ) {
    return this.service.submit(input, req);
  }

  @Post('status')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  lookup(
    @Body(new ZodValidationPipe(feedbackLookup))
    { receiptId }: { receiptId: string },
    @Req() req: Request,
  ) {
    return this.service.lookup(receiptId, req);
  }
}

@Module({
  controllers: [CommunityFeedbackController],
  providers: [CommunityFeedbackService],
})
export class CommunityFeedbackModule {}
