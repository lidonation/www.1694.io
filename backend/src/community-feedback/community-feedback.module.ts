import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Module,
  Post,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { ZodValidationPipe } from '../common/validation';
import {
  feedbackInput,
  feedbackLookup,
  feedbackMailToken,
  feedbackResend,
  type FeedbackSubmission,
} from './community-feedback.contract';
import { CommunityFeedbackService } from './community-feedback.service';
import { FeedbackContactService } from './feedback-contact.service';
import { FeedbackGuard } from './feedback-guard';

// Do not pass SQL parameter details or mail transport errors to the HTTP logger.
async function privateOperation<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch {
    throw new ServiceUnavailableException(
      'Feedback updates temporarily unavailable',
    );
  }
}

@Controller('footer/community-feedback')
class CommunityFeedbackController {
  constructor(
    private readonly service: CommunityFeedbackService,
    private readonly contacts: FeedbackContactService,
  ) {}

  @Get('metrics')
  @Header('Cache-Control', 'no-store')
  async metrics() {
    const result = await this.service.metrics();
    return result.state !== 'disabled' && this.contacts.enabled()
      ? { ...result, followUpEnabled: true }
      : result;
  }

  @Get('form')
  @Header('Cache-Control', 'no-store')
  form() {
    return this.service.form();
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  submit(
    @Body(new ZodValidationPipe(feedbackInput)) input: FeedbackSubmission,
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

  @Post('mail/resend')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  resend(
    @Body(new ZodValidationPipe(feedbackResend))
    input: {
      receiptId: string;
      resendKey: string;
    },
  ) {
    return privateOperation(() =>
      this.contacts.resend(input.receiptId, input.resendKey),
    );
  }

  @Post('mail/confirm')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  confirm(
    @Body(new ZodValidationPipe(feedbackMailToken))
    { token }: { token: string },
  ) {
    return privateOperation(() => this.contacts.confirm(token));
  }

  @Post('mail/stop')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  stop(
    @Body(new ZodValidationPipe(feedbackMailToken))
    { token }: { token: string },
  ) {
    return privateOperation(() => this.contacts.stop(token));
  }

  @Post('mail/event')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  event(
    @Headers('x-gitlab-token') secret: string | undefined,
    @Body() input: unknown,
  ) {
    return this.contacts.event(secret, input);
  }
}

@Module({
  controllers: [CommunityFeedbackController],
  providers: [CommunityFeedbackService, FeedbackContactService, FeedbackGuard],
})
export class CommunityFeedbackModule {}
