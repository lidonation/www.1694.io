import { describe, it, test, expect } from 'vitest';
import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe';
import {
  hexBytes,
  intLike,
  lenientQuery,
  nonBlankString,
  numericIdString,
  pageNumber,
  pageSize,
  stringList,
} from './primitives';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(
    z.object({ name: z.string().min(1), age: intLike.optional() }),
  );

  it('returns the parsed value, stripping unknown keys', () => {
    expect(
      pipe.transform(
        { name: 'Ada', age: '36', role: 'admin' },
        { type: 'body' },
      ),
    ).toEqual({ name: 'Ada', age: 36 });
  });

  it('throws a 400 with a summary message and per-issue details', () => {
    try {
      pipe.transform({ name: '', age: 'x' }, { type: 'body' });
      throw new Error('expected a BadRequestException');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      const body = (error as BadRequestException).getResponse();
      expect(body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: expect.stringMatching(
          /^Invalid request body: name: .+; age: Expected an integer$/,
        ),
        issues: [
          expect.objectContaining({
            location: 'body',
            path: 'name',
            code: 'too_small',
          }),
          expect.objectContaining({
            location: 'body',
            path: 'age',
            code: 'invalid_union',
          }),
        ],
      });
    }
  });

  describe('required words', () => {
    const decision = new ZodValidationPipe(
      z.discriminatedUnion('decision', [
        z.object({ decision: z.literal('approve') }),
        z.object({
          decision: z.literal('decline'),
          reason: z.string().trim().min(1),
        }),
      ]),
      { required: ['reason'] },
    );
    const batch = new ZodValidationPipe(
      z.object({
        changes: z.array(
          z.object({ id: z.string(), reason: z.string().trim().min(1) }),
        ),
      }),
      { required: ['reason'] },
    );
    const status = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        if (error instanceof UnprocessableEntityException) return 422;
        if (error instanceof BadRequestException) return 400;
        throw error;
      }
      return 200;
    };

    it.each([
      ['missing', { decision: 'decline' }],
      ['null', { decision: 'decline', reason: null }],
      ['blank', { decision: 'decline', reason: ' \n ' }],
    ])('answers 422 when the reason is %s', (_label, body) => {
      expect(status(() => decision.transform(body, { type: 'body' }))).toBe(
        422,
      );
    });

    it('answers 422 for a missing reason nested in a list, with the usual issue body', () => {
      const summary: unknown = expect.stringMatching(
        /^Invalid request body: changes\.0\.reason: /,
      );
      try {
        batch.transform({ changes: [{ id: 'a' }] }, { type: 'body' });
        throw new Error('expected a 422');
      } catch (error) {
        expect(error).toBeInstanceOf(UnprocessableEntityException);
        expect((error as UnprocessableEntityException).getResponse()).toEqual({
          statusCode: 422,
          error: 'Unprocessable Entity',
          message: summary,
          issues: [
            expect.objectContaining({
              path: 'changes.0.reason',
              code: 'invalid_type',
            }),
          ],
        });
      }
    });

    it('keeps 400 for a malformed body, a wrong type or an invalid reason, even beside a missing one', () => {
      expect(
        status(() => decision.transform({ decision: 'x' }, { type: 'body' })),
      ).toBe(400);
      expect(
        status(() =>
          decision.transform(
            { decision: 'decline', reason: 5 },
            { type: 'body' },
          ),
        ),
      ).toBe(400);
      expect(
        status(() =>
          batch.transform({ changes: [{ reason: 'ok' }] }, { type: 'body' }),
        ),
      ).toBe(400);
      expect(
        status(() =>
          batch.transform(
            { changes: [{ id: 'a' }, { reason: 'ok' }] },
            { type: 'body' },
          ),
        ),
      ).toBe(400);
    });

    it('leaves a pipe without required words on 400', () => {
      const plain = new ZodValidationPipe(z.object({ reason: z.string() }));
      expect(status(() => plain.transform({}, { type: 'body' }))).toBe(400);
    });
  });

  it('prefixes the path with the named field of a field-level pipe', () => {
    const idPipe = new ZodValidationPipe(numericIdString);
    expect(() =>
      idPipe.transform('abc', { type: 'param', data: 'id' }),
    ).toThrow(BadRequestException);
    try {
      idPipe.transform('abc', { type: 'param', data: 'id' });
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: 'Invalid request param: id: Expected a positive integer id',
        issues: [{ location: 'param', path: 'id' }],
      });
    }
  });

  it('reports an undefined body as a whole-input issue', () => {
    try {
      pipe.transform(undefined, { type: 'body' });
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toMatchObject({
        issues: [{ location: 'body', path: '', code: 'invalid_type' }],
      });
    }
  });
});

describe('validation primitives', () => {
  test.each([
    [1, 1],
    ['42', 42],
    ['-3', -3],
  ])('intLike accepts %p', (input, output) => {
    expect(intLike.parse(input)).toBe(output);
  });

  test.each(['1.5', ' 1', '', 'abc', 1.5, null, '1e3'])(
    'intLike rejects %p (as ParseIntPipe did)',
    (input) => {
      expect(intLike.safeParse(input).success).toBe(false);
    },
  );

  it('pageNumber defaults and rejects < 1', () => {
    expect(pageNumber(1).parse(undefined)).toBe(1);
    expect(pageNumber(1).parse('3')).toBe(3);
    expect(pageNumber(1).safeParse('0').success).toBe(false);
  });

  it('pageSize defaults and caps', () => {
    expect(pageSize(24).parse(undefined)).toBe(24);
    expect(pageSize(24).parse('100')).toBe(100);
    expect(pageSize(24).safeParse('101').success).toBe(false);
  });

  it('stringList always yields an array', () => {
    expect(stringList.parse('va')).toEqual(['va']);
    expect(stringList.parse(['va', 'd'])).toEqual(['va', 'd']);
  });

  it('lenientQuery treats "", "undefined" and "null" as absent', () => {
    const schema = lenientQuery(intLike.optional());
    expect(schema.parse('undefined')).toBeUndefined();
    expect(schema.parse('null')).toBeUndefined();
    expect(schema.parse('')).toBeUndefined();
    expect(schema.parse('5')).toBe(5);
  });

  it('hexBytes requires whole bytes of hex', () => {
    expect(hexBytes.safeParse('84a400').success).toBe(true);
    expect(hexBytes.safeParse('84a40').success).toBe(false);
    expect(hexBytes.safeParse('zz').success).toBe(false);
  });

  it('nonBlankString keeps the value but rejects whitespace only', () => {
    expect(nonBlankString.parse(' a ')).toBe(' a ');
    expect(nonBlankString.safeParse('   ').success).toBe(false);
  });
});
