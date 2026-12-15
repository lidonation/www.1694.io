import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  Query,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import { Readable } from 'node:stream';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ZodValidationPipe } from '../common/validation';
import { csvFilename, csvLine } from '../voting-center/record-csv';
import { GatewaySurveys, type SurveyDetail } from './gateway-surveys';
import {
  surveyResponseHeader,
  surveyResponseRows,
  surveyTallyCsv,
} from './survey-export-csv';
import {
  publicResponse,
  questionAnswer,
  responseReason,
} from './survey-response-record';
import { surveyResponseNames } from './survey-response-names';
import { responsePageCursor, surveyResponsePage } from './survey-response-page';
import {
  SURVEY_VERSION,
  surveyIndex,
  surveyTallyQuery,
  surveyTx,
  type SurveyWeightMeasure,
} from './surveys-read.contract';
import { SurveysReadService } from './surveys-read.service';

const reference = z.object({ tx: surveyTx, index: surveyIndex });
type Reference = { tx: string; index: number };
const surveyRef = new ZodValidationPipe(reference);
const filters = z.strictObject({
  after: z.string().regex(responsePageCursor).optional(),
  role: z.enum(['0', '1', '2', '3', '4']).optional(),
  status: z
    .enum(['counted', 'replaced', 'notCounted', 'sealed', 'excludedAtClose'])
    .optional(),
  reason: z
    .string()
    .regex(/^[a-z_]{1,80}$/)
    .optional(),
});
type Filters = z.infer<typeof filters>;

function download(
  ref: Reference,
  kind: 'surveyResponses' | 'surveyTally',
  rows: AsyncIterable<string> | Iterable<string>,
) {
  const file = new StreamableFile(Readable.from(rows, { objectMode: false }), {
    type: 'text/csv; charset=utf-8',
    disposition: `attachment; filename="${csvFilename({ kind, ...ref }, new Date())}"`,
  });
  // Ending normally after a read error would present a partial file as complete.
  file.setErrorHandler((_error, response) => {
    if (!response.destroyed) response.destroy?.();
  });
  return file;
}

const externalQuestions = z.object({
  questions: z.array(
    z.object({
      prompt: z.string().nullish(),
      options: z.array(z.string()).nullish(),
    }),
  ),
});
function exportQuestions(survey: SurveyDetail, document: unknown) {
  if (!survey.content_anchor) return survey.questions;
  const parsed = externalQuestions.safeParse(document);
  const labels =
    parsed.success && parsed.data.questions.length === survey.questions.length
      ? parsed.data.questions
      : [];
  return survey.questions.map((q) => {
    const external = labels[q.question_index];
    return {
      ...q,
      prompt: external?.prompt,
      options:
        external?.options?.length === q.option_count
          ? (external.options ?? null)
          : null,
    };
  });
}

function answerText(
  answer: NonNullable<ReturnType<typeof publicResponse>['answers']>[number],
  question?: SurveyDetail['questions'][number],
) {
  const label = (index: number) =>
    (question?.type_tag === answer.tag ? question.options?.[index] : null) ??
    `#${index}`;
  if (answer.option !== undefined) return label(answer.option);
  if (answer.ranking) return answer.ranking.map(label).join(' → ');
  if (answer.options) return answer.options.map(label).join(', ');
  const pairs = answer.points ?? answer.ratings;
  if (pairs)
    return pairs
      .map(([index, value]) => `${label(index)}: ${value}`)
      .join(', ');
  const value = questionAnswer(answer);
  return typeof value === 'string' ? value : JSON.stringify(value);
}

@Controller('surveys/:tx/:index')
export class SurveyRecordsController {
  constructor(
    private readonly gateway: GatewaySurveys,
    private readonly read: SurveysReadService,
    private readonly chain: BlockfrostService,
    private readonly db: DataSource,
  ) {}

  @Get('response-records')
  @Header('Cache-Control', 'no-store')
  async responses(
    @Param(surveyRef) { tx, index }: Reference,
    @Query(new ZodValidationPipe(filters)) filter: Filters,
  ) {
    const survey = (await this.gateway.detail(tx, index)).data;
    if (survey.spec_version !== SURVEY_VERSION)
      throw new BadRequestException('Unsupported survey version');
    const [page, tally, presentation] = await Promise.all([
      surveyResponsePage(this.gateway, survey, filter),
      this.gateway.tally(tx, index),
      survey.content_anchor ? this.read.presentation(tx, index) : null,
    ]);
    const questions = new Map(
      exportQuestions(survey, presentation?.document).map((question) => [
        question.question_index,
        question,
      ]),
    );
    const name = await surveyResponseNames(page.data, this.db, this.chain);
    return {
      next_cursor: page.next_cursor,
      reasons: Object.entries(tally.data.exclusion_counts).map(
        ([reason, count]) => ({ reason, count, text: responseReason(reason) }),
      ),
      data: page.data.map((row) => ({
        ...row,
        credential_name: name(row),
        answers:
          row.answers?.map((answer) => ({
            question: answer.question,
            text: answerText(answer, questions.get(answer.question)),
          })) ?? null,
      })),
      unreadable: page.unreadable.map(
        ({ tx_hash, slot, tx_index, response_index, reason, reason_text }) => ({
          tx_hash,
          slot,
          tx_index,
          response_index,
          reason,
          reason_text,
        }),
      ),
    };
  }

  @Get('responses.csv')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async responsesCsv(@Param(surveyRef) ref: Reference) {
    const { tx, index } = ref;
    const [detail, first] = await Promise.all([
      this.gateway.detail(tx, index),
      this.gateway.responsePage(tx, index, {}),
    ]);
    const survey = detail.data;
    if (survey.spec_version !== SURVEY_VERSION)
      throw new BadRequestException('Unsupported survey version');
    if (detail.slot !== first.slot || detail.epoch !== first.epoch)
      throw new ServiceUnavailableException(
        'The survey snapshot changed; retry the export',
      );
    const presentation = survey.content_anchor
      ? await this.read.presentation(tx, index)
      : null;
    const questions = exportQuestions(survey, presentation?.document).sort(
      (a, b) => a.question_index - b.question_index,
    );
    const rows = surveyResponseRows(this.gateway, survey, first, questions);
    return download(
      ref,
      'surveyResponses',
      (async function* () {
        yield csvLine(surveyResponseHeader(questions));
        for await (const row of rows) yield csvLine(row);
      })(),
    );
  }

  @Get('tally.csv')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async tallyCsv(
    @Param(surveyRef) ref: Reference,
    @Query(new ZodValidationPipe(surveyTallyQuery))
    { count }: { count?: SurveyWeightMeasure },
  ) {
    const { data } = await this.read.tally(ref.tx, ref.index, count);
    if (!data) throw new BadRequestException('Unsupported survey version');
    return download(
      ref,
      'surveyTally',
      surveyTallyCsv(data, `${ref.tx}#${ref.index}`, count),
    );
  }
}
