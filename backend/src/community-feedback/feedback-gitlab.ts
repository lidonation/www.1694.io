import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { FeedbackInput } from './community-feedback.contract';
import { outboundFetch } from '../common/http/shared/http-client';

const origin = 'https://gitlab.2lovelaces.io';
const issue = z.object({
  iid: z.number().int().positive().max(2147483647),
  state: z.enum(['opened', 'closed']),
  web_url: z.string(),
  confidential: z.boolean(),
});
const foundIssue = issue.extend({
  description: z.string().nullable(),
  author: z.object({ id: z.int().positive() }),
});

function marker(id: string) {
  // The searchable public marker must not reveal the private lookup key.
  return `1694-feedback-${createHash('sha256').update(id).digest('hex')}`;
}

const questions = {
  bug: ['What happened, and what did you expect?', 'How can we see it?'],
  feature: ['What would you like to do?', 'How would it help?'],
} as const;

// GitLab's quick-action parser is separate from Markdown rendering. Neutralize
// line-leading slash commands as well as mentions, then render literal text.
const literal = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/@/g, '＠')
    .replace(/#/g, '＃')
    .replace(/^([^\S\n]*)\//gm, '$1／')
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n');

function describe(input: FeedbackInput) {
  const [first, second] = questions[input.kind];
  return [
    marker(input.receiptId),
    `**${first}**`,
    literal(input.details),
    ...(input.more ? [`**${second}**`, literal(input.more)] : []),
    ...(input.page ? ['**Where**', literal(`Page: ${input.page}`)] : []),
  ].join('\n\n');
}

type Filed = { iid: number; isPublic: boolean };

export class FeedbackGitLab {
  constructor(
    readonly project: string,
    private readonly token: string,
    private readonly authorId: number,
  ) {}

  publicUrl(iid: number) {
    return `${origin}/${this.project}/-/work_items/${iid}`;
  }

  private request(query: string, options?: Omit<RequestInit, 'cache'>) {
    return outboundFetch(
      `${origin}/api/v4/projects/${encodeURIComponent(this.project)}/issues${query}`,
      {
        ...options,
        upstream: 'gitlab',
        redirect: 'error',
        signal: options?.signal ?? AbortSignal.timeout(6000),
        headers: {
          'PRIVATE-TOKEN': this.token,
          'Content-Type': 'application/json',
        },
      },
    );
  }

  private inProject(row: z.infer<typeof issue>) {
    const canonical = this.publicUrl(row.iid);
    return (
      row.web_url === canonical ||
      row.web_url === canonical.replace('/-/work_items/', '/-/issues/')
    );
  }

  async create(input: FeedbackInput): Promise<Filed | 'rejected' | null> {
    const response = await this.request('', {
      method: 'POST',
      body: JSON.stringify({
        title: input.title
          .replace(/@/g, '＠')
          .replace(/#/g, '＃')
          .replace(/^\//, '／'),
        description: describe(input),
        confidential: true,
        labels: input.kind,
      }),
    });
    // Authorization or rate-limit rejection cannot create an issue. Treat all
    // other unexpected responses as ambiguous rather than risking a second POST.
    if ([401, 403, 429].includes(response.status)) return 'rejected';
    if (response.status !== 201) return null;
    const row = foundIssue.parse(await response.json());
    return this.inProject(row) && row.author.id === this.authorId
      ? { iid: row.iid, isPublic: !row.confidential }
      : null;
  }

  async find(id: string): Promise<Filed | null> {
    const reference = marker(id);
    const response = await this.request(
      `?${new URLSearchParams({ search: reference, in: 'description', scope: 'all', author_id: String(this.authorId), per_page: '100' })}`,
    );
    if (!response.ok || response.headers.get('x-next-page')) return null;
    const matches = z
      .array(foundIssue)
      .parse(await response.json())
      .filter(
        (row) =>
          this.inProject(row) &&
          row.author.id === this.authorId &&
          row.description?.split('\n', 1)[0]?.trim() === reference,
      );
    return matches.length === 1
      ? { iid: matches[0].iid, isPublic: !matches[0].confidential }
      : null;
  }

  async states(iids: number[], signal: AbortSignal) {
    const query = new URLSearchParams({ scope: 'all', per_page: '100' });
    for (const iid of iids) query.append('iids[]', String(iid));
    const response = await this.request(`?${query}`, { signal });
    if (!response.ok || response.headers.get('x-next-page'))
      throw new Error('Issue states unavailable');
    const rows = z.array(issue).parse(await response.json());
    const states = new Map(
      rows
        .filter((row) => this.inProject(row))
        .map((row) => [
          row.iid,
          { state: row.state, isPublic: !row.confidential },
        ]),
    );
    if (
      rows.length !== iids.length ||
      states.size !== iids.length ||
      !iids.every((iid) => states.has(iid))
    )
      throw new Error('Incomplete issue states');
    return states;
  }
}
