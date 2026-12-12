import { ForbiddenException } from '@nestjs/common';
import type { Signature } from '../entities/signatures.entity';
import type {
  BudgetVoteInput,
  BudgetChangeInput,
  BudgetCommentInput,
} from './budget-interaction.schemas';
import { ActionsProposalsService } from './actions-proposals.service';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { HttpService } from '@nestjs/axios';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { of, throwError } from 'rxjs';
import { expect, test, vi } from 'vitest';
import { GovtoolBudgetArchiveService } from './govtool-budget-archive.service';

const archive = {
  master_id: '13',
  versions: [
    { id: 282, attributes: { is_active: true, master_id: '13' } },
    { id: 13, attributes: { is_active: false, master_id: '13' } },
  ],
  comments: [{ id: 9, attributes: { comment_text: 'Historical comment' } }],
  polls: [
    {
      id: 19,
      attributes: {
        bd_proposal_id: '13',
        poll_yes: 0,
        poll_no: 4,
        is_poll_active: true,
        createdAt: '2025-04-01T00:00:00Z',
      },
    },
  ],
};

function setup(network = 'preview', enabled = 'true') {
  const query = vi.fn().mockResolvedValue([]);
  const get = vi.fn().mockReturnValue(of({ data: archive }));
  const config = {
    get: (name: string) => (name === 'CARDANO_NETWORK' ? network : enabled),
  };
  const service = new GovtoolBudgetArchiveService(
    config as ConfigService,
    { get } as unknown as HttpService,
    { query } as unknown as DataSource,
  );
  return { service, get, query };
}

test('scopes the archive to Preview, positive numeric IDs and the historical cycle or unmapped bookmarks', async () => {
  for (const [network, flag, id] of [
    ['mainnet', 'true', '13'],
    ['preview', 'false', '13'],
    ['preview', 'true', 'not-an-archive-id'],
  ]) {
    const { service, query } = setup(network, flag);
    expect(await service.applies(id)).toBe(false);
    expect(query).not.toHaveBeenCalled();
  }
  const { service, query } = setup();
  expect(await service.applies('13')).toBe(true);
  query.mockResolvedValue([{ historical: true }]);
  expect(await service.applies('13')).toBe(true);
  query.mockResolvedValue([{ historical: false }]);
  expect(await service.applies('13')).toBe(false);
});

test('reads only the static HTTPS archive and returns the bookmarked version, comments and original counts', async () => {
  const { service, get } = setup();
  const record = await service.read('13');
  expect(get).toHaveBeenCalledWith(
    'https://preview.gov.tools/budget-proposals-2025/13.json',
    expect.objectContaining({ maxRedirects: 0, timeout: 3500 }),
  );
  expect(record.document.id).toBe(13);
  expect(record.comments[0]?.id).toBe(9);
  expect(record.poll?.attributes).toMatchObject({
    poll_yes: 0,
    poll_no: 4,
    is_poll_active: false,
  });
});

test('distinguishes a missing archive entry from malformed data or transport failure', async () => {
  const { service, get } = setup();
  get.mockReturnValueOnce(throwError(() => ({ response: { status: 404 } })));
  await expect(service.read('13')).rejects.toBeInstanceOf(NotFoundException);
  get.mockReturnValueOnce(of({ data: { ...archive, master_id: '14' } }));
  await expect(service.read('13')).rejects.toBeInstanceOf(
    ServiceUnavailableException,
  );
  get.mockReturnValueOnce(throwError(() => new Error('timeout')));
  await expect(service.read('13')).rejects.toBeInstanceOf(
    ServiceUnavailableException,
  );
});

test('serves archived routes without contacting the retired API and refuses all mutations', async () => {
  const { service, get } = setup();
  const liveGet = vi.fn();
  const actions = new ActionsProposalsService(
    { get: () => 'https://retired.example' } as unknown as ConfigService,
    { get: liveGet } as unknown as HttpService,
    undefined,
    undefined,
    undefined,
    service,
  );
  await expect(actions.findOne('13')).resolves.toMatchObject({
    data: { id: 13 },
    archive: { network: 'mainnet', readOnly: true },
  });
  await expect(actions.findComments('13')).resolves.toMatchObject({
    data: [{ id: 9 }],
  });
  await expect(actions.findPoll('13')).resolves.toMatchObject({
    data: [{ attributes: { is_poll_active: false } }],
  });
  await expect(actions.tally('13')).resolves.toMatchObject({
    state: 'final',
    totalPowerAda: null,
    responders: [],
    yes: { count: 0 },
    no: { count: 4, sharePercent: null },
  });
  get.mockClear();
  const session = {} as Signature;
  for (const write of [
    actions.createVote('13', {} as BudgetVoteInput, session),
    actions.changeVote('13', {} as BudgetChangeInput, session),
    actions.withdrawVote('13', session),
    actions.createComment('13', {} as BudgetCommentInput, session),
    actions.uploadCommentImage('13', {} as Express.Multer.File, session),
  ])
    await expect(write).rejects.toBeInstanceOf(ForbiddenException);
  await expect(actions.eligibility('13')).resolves.toMatchObject({
    reason: 'poll_closed',
    canComment: false,
    canRespond: false,
  });
  expect(liveGet).not.toHaveBeenCalled();
  expect(get).not.toHaveBeenCalled();
});
