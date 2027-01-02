'use client';

import { Fragment, useId, useMemo, useState } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import type { UseQueryResult } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useSourceName } from '@/components/entities/bodyOfWork/useSourceName';
import { Money, moneyValues } from '@/components/formatting/Money';
import type {
  AwardSource,
  EntityBodyOfWork,
  WorkAward,
} from '@/lib/entityBodyOfWork';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import {
  fundedBefore,
  paidFraction,
  paidOf,
  treasuryUnread,
  type PaidShare,
  type TreasuryRecord,
} from '@/lib/treasuryRecord';
import { CastLink, CastReading, CastUnread } from './CastParts';

const useRecordTranslations = () => useTranslations('votingCenter.who.record');

function Share({ share }: { share: PaidShare }) {
  const t = useRecordTranslations();
  const format = useFormatter();
  const percent = format.number(share.fraction, {
    style: 'percent',
    maximumFractionDigits: 6,
  });
  return share.years
    ? t('shareYears', { share: percent, years: format.list(share.years) })
    : t('shareCount', { share: percent, count: share.count });
}

function Figures({ record }: { record: TreasuryRecord }) {
  const t = useRecordTranslations();
  const cards = useTranslations('entityBodyOfWork.cards');
  const format = useFormatter();
  const { awarded, paid, paymentsNotPublished: unpublished } = record;
  return (
    <dl className="cast-figures">
      <div>
        <dt>{t('awarded')}</dt>
        <dd>
          {awarded.map(({ currency, value }) => (
            <strong key={currency}>
              <Money value={value} currency={currency} context="plain" />
            </strong>
          ))}
          <span>
            {record.counted
              ? t('others', { count: record.counted })
              : t('noTotal')}
          </span>
          {record.notPublished > 0 && (
            <span>{cards('notPublished', { count: record.notPublished })}</span>
          )}
          {record.shared > 0 && (
            <span>{cards('shared', { count: record.shared })}</span>
          )}
        </dd>
      </div>
      <div>
        <dt>{t('paid')}</dt>
        <dd>
          {paid.map(({ currency, value, share }) => (
            <Fragment key={currency}>
              <strong>
                <Money value={value} currency={currency} context="plain" />
              </strong>
              {share && (
                <span>
                  <Share share={share} />
                </span>
              )}
            </Fragment>
          ))}
          {!paid.length && <span>{t('notPublished')}</span>}
          {paid.length > 0 && unpublished && (
            <span>
              {unpublished.years
                ? t('unpublishedYears', {
                    years: format.list(unpublished.years),
                  })
                : t('unpublishedCount', { count: unpublished.count })}
            </span>
          )}
          {record.notCompared > 0 && (
            <span>{t('notCompared', { count: record.notCompared })}</span>
          )}
        </dd>
      </div>
    </dl>
  );
}

function AwardAmount({ award: { amount } }: { award: WorkAward }) {
  const t = useTranslations('entityBodyOfWork.amount');
  return amount.availability === 'published' ? (
    <Money value={amount.value} currency={amount.currency} context="plain" />
  ) : (
    t('notPublished')
  );
}

function SharedNote({ award }: { award: WorkAward }) {
  const t = useTranslations('entityBodyOfWork.award');
  return award.shared && <span className="cast-quiet">{t('shared')}</span>;
}

function FundedBefore({
  work,
  earlier,
  action,
}: {
  work: EntityBodyOfWork;
  earlier: readonly WorkAward[];
  action: string;
}) {
  const t = useRecordTranslations();
  const found = useMemo(
    () => fundedBefore(work, earlier, action),
    [work, earlier, action],
  );
  return found.map(({ id, name, app, link, award }) => (
    <div
      key={`${app} ${id} ${award.id}`}
      data-funded-before={link}
      className="cast-note-box"
    >
      <strong>
        {t.rich('funded', {
          work: () => (
            <span translate="no" lang="und">
              {name}
            </span>
          ),
        })}
      </strong>
      <span>
        <AwardAmount award={award} />
        {award.round && (
          <span translate="no" lang="und">{` · ${award.round.label}`}</span>
        )}
      </span>
      <span className="cast-quiet">
        {t(link === 'confirmed' ? 'fundedConfirmed' : 'fundedSuggested')}
      </span>
      <SharedNote award={award} />
    </div>
  ));
}

function Award({ award }: { award: WorkAward }) {
  const t = useRecordTranslations();
  const words = useTranslations('entityBodyOfWork');
  const fraction = paidFraction(award);
  const paid = paidOf(award);
  return (
    <li>
      <div className="cast-pair">
        <CastLink
          href={`${governanceActionPath}/${encodeURIComponent(award.id)}`}
        >
          {award.title ? (
            <span translate="no" lang="und">
              {award.title}
            </span>
          ) : (
            words('award.noTitle')
          )}
        </CastLink>
        <AwardAmount award={award} />
      </div>
      {award.shared ? (
        <SharedNote award={award} />
      ) : (
        <div className="cast-paid cast-quiet">
          {fraction !== null && (
            <span aria-hidden="true" className="cast-bar">
              <i style={{ inlineSize: `${Math.min(fraction, 1) * 100}%` }} />
            </span>
          )}
          {paid?.map(({ currency, value }) => (
            <span key={currency}>
              {words.rich(
                'amount.paid',
                moneyValues({ amount: { value, currency, context: 'plain' } }),
              )}
            </span>
          ))}
          {!paid?.length && <span>{t('paymentsNotPublished')}</span>}
        </div>
      )}
    </li>
  );
}

function AwardList({ awards }: { awards: readonly WorkAward[] }) {
  const t = useRecordTranslations();
  const [open, setOpen] = useState(false);
  const rounds = [...new Set(awards.map(({ round }) => round?.label))];
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="cast-link">
        {open ? t('hide') : t('show', { count: awards.length })}
      </CollapsibleTrigger>
      <CollapsiblePanel className="cast-awards">
        {rounds.map((label) => (
          <div key={label ?? ''}>
            <h4>
              {label ? (
                <span translate="no" lang="und">
                  {label}
                </span>
              ) : (
                t('noRound')
              )}
            </h4>
            <ul>
              {awards
                .filter(({ round }) => round?.label === label)
                .map((award) => (
                  <Award key={award.id} award={award} />
                ))}
            </ul>
          </div>
        ))}
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** What the entity did with earlier treasury money. `record` is null when it could not be read. */
export function TreasurySide({
  name,
  action,
  record,
  unread,
  query,
  work,
}: {
  name: string;
  action: string;
  record: TreasuryRecord | null;
  unread: readonly AwardSource[];
  query: Pick<UseQueryResult, 'isPending' | 'isFetching' | 'refetch'>;
  work: UseQueryResult<EntityBodyOfWork>;
}) {
  const t = useRecordTranslations();
  const format = useFormatter();
  const sourceName = useSourceName();
  const title = useId();
  // The two reads are apart: this one can miss the treasury when the record has it.
  const unchecked = work.data
    ? treasuryUnread(work.data.sources.funding)
    : work.isError;
  const body = () => {
    if (query.isPending) return <CastReading />;
    if (!record) return <CastUnread query={query}>{t('failed')}</CastUnread>;
    if (!record.earlier.length) return <p>{t('none', { name })}</p>;
    return (
      <>
        <Figures record={record} />
        {work.data && (
          <FundedBefore
            work={work.data}
            earlier={record.earlier}
            action={action}
          />
        )}
        {work.isPending && <CastReading />}
        {unchecked && <CastUnread query={work}>{t('workFailed')}</CastUnread>}
        <AwardList awards={record.earlier} />
      </>
    );
  };
  return (
    <section aria-labelledby={title} className="cast-side">
      <h3 id={title}>{t('title')}</h3>
      {body()}
      {record && unread.length > 0 && (
        <p className="cast-quiet">
          {t('unread', { sources: format.list(unread.map(sourceName)) })}
        </p>
      )}
    </section>
  );
}
