'use client';

import { useEffect, useId, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { Link } from '@/components/ui/Link';
import { SelectButton } from '@/components/ui/SelectButton';
import { StatePanel } from '@/components/ui/StatePanel';
import { raisedPanel as panel } from '@/components/ui/classes';
import { useFrameTranslations } from '@/components/proposals/useFrameTranslations';
import { useFundingGroupCopy } from '@/hooks/useFundingGroupCopy';
import { useMboUrl } from '@/hooks/useMboUrl';
import { recordHandoff } from '@/lib/external/recordHandoff';
import { unbrokenLongDate } from '@/lib/valueFormatters';
import { isPaymentRecord } from '@/lib/proposalScope';
import { mboNavigation, mboPath } from '@/lib/mboRoutes';
import type { MboGroup } from '@/lib/mboGroups';
import type {
  MboGroupDetail,
  MboGroupProcess,
  MboProcessCycle,
} from '@/lib/mboGroupDetail';
import { MboSourceLine, hostOf } from './MboSourceLine';

type Process = Extract<
  MboGroupProcess,
  { status: 'published' | 'dates-unconfirmed' }
>;
type Correction = MboGroupDetail['correction'];

// English catalogue text keeps its language unless a reviewed translation
// replaced it.
function sourceLanguage(text: string | undefined, original: string) {
  return text === original ? { lang: 'en', translate: 'no' as const } : {};
}

function CycleDates({ cycle }: { cycle: MboProcessCycle }) {
  const t = useTranslations('mboProcess');
  const locale = useLocale();
  const dates = cycle.evidence.find((item) => item.path === 'dates');
  const sources = cycle.sources.filter((source) =>
    dates?.sources.includes(source.key),
  );
  return (
    <div className="gap-space-2 flex flex-col">
      <p className="type-body">
        <time dateTime={cycle.startDate}>
          {unbrokenLongDate(cycle.startDate, locale)}
        </time>
        {' – '}
        <time dateTime={cycle.endDate}>
          {unbrokenLongDate(cycle.endDate, locale)}
        </time>
      </p>
      <p
        lang="en"
        translate="no"
        className="type-body-small text-text-secondary"
      >
        {cycle.dateMeaning}
      </p>
      {sources.length > 0 && (
        <ul aria-label={t('dateSources')} className="gap-space-2 flex flex-col">
          {sources.map((source) => (
            <li key={source.key}>
              <MboSourceLine
                url={source.url}
                readAt={source.readAt}
                label={source.label}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Steps({ cycle }: { cycle: MboProcessCycle }) {
  const t = useTranslations('mboProcess');
  const id = useId();
  return (
    <div className="gap-space-2 flex flex-col">
      <p id={id} className="type-label">
        {t('steps')}
      </p>
      <ol
        aria-labelledby={id}
        className="type-body gap-space-2 ps-space-5 flex list-decimal flex-col"
      >
        {cycle.steps.map((step) => (
          <li key={step.key}>
            <span lang="en" translate="no">
              {step.label}
            </span>{' '}
            <span className="type-body-small text-text-secondary">
              · {t(`where.${step.where}`)}
            </span>
            {step.detail.trim() && (
              <p
                lang="en"
                translate="no"
                className="type-body-small text-text-secondary"
              >
                {step.detail}
              </p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Cycle({
  slug,
  funding,
  cycle,
  chosen,
  onChoose,
}: {
  slug: string;
  funding: Process;
  cycle: MboProcessCycle;
  chosen: string;
  onChoose: (cycle: string) => void;
}) {
  const t = useTranslations('mboProcess');
  const frame = useFrameTranslations();
  const copy = useFundingGroupCopy();
  const locale = useLocale();
  const id = useId();
  // A published cycle always has at least one dated source.
  const readAt = cycle.sources
    .map((source) => source.readAt)
    .sort()
    .at(-1)!;
  const participation =
    funding.participation && cycle.state === 'open'
      ? {
          label:
            copy(slug, 'participation', funding.participation.label) ??
            funding.participation.label,
          handoff: recordHandoff(
            funding.participation.url,
            hostOf(funding.participation.url),
          ),
        }
      : undefined;
  return (
    <section aria-labelledby={id} className="gap-space-4 flex flex-col">
      <h3 id={id} className="type-title-sm">
        {t('cycle')}
      </h3>
      <div className="gap-space-3 flex min-w-0 flex-wrap items-center">
        <SelectButton
          label={frame('cycle')}
          showLabel
          options={funding.cycles.map((item) => ({
            value: item.slug,
            label: `${item.label} · ${frame(`state.${item.state}`)}`,
          }))}
          value={chosen}
          onValueChange={onChoose}
        />
        <Badge kind={cycle.state === 'closed' ? 'neutral' : 'info'}>
          {frame(`state.${cycle.state}`)}
        </Badge>
      </div>
      <p className="type-body">
        {t(`meaning.${cycle.state}`, { cycle: cycle.label })}
      </p>
      {cycle.state === 'open' && cycle.stale && (
        <Alert kind="warning" title={t('staleTitle')}>
          {t('staleBody', { date: unbrokenLongDate(readAt, locale) })}
        </Alert>
      )}
      <CycleDates cycle={cycle} />
      <Steps cycle={cycle} />
      {participation?.handoff && (
        <p>
          <ExternalLink
            handoff={participation.handoff}
            label={participation.label}
          />
        </p>
      )}
    </section>
  );
}

function Mechanism({
  slug,
  funding,
  cycle,
}: {
  slug: string;
  funding: Process;
  cycle?: MboProcessCycle;
}) {
  const t = useTranslations('mboProcess');
  const detail = useTranslations('mboDetail');
  const copy = useFundingGroupCopy();
  const id = useId();
  const mechanism = funding.mechanism;
  const known = mechanism && mechanism.kind !== 'none-published';
  const text = (field: string, value: string) => {
    const shown = copy(slug, field, value) ?? value;
    return { shown, ...sourceLanguage(shown, value) };
  };
  const title = known ? text('decisionTitle', mechanism.title) : undefined;
  const how = known ? text('decisionHow', mechanism.how) : undefined;
  const passed = known ? text('decisionPassed', mechanism.passed) : undefined;
  const threshold =
    mechanism?.kind === 'drep-poll' ? cycle?.pollThreshold : undefined;
  return (
    <section aria-labelledby={id} className="gap-space-3 flex flex-col">
      <h3 id={id} className="type-title-sm">
        {t(isPaymentRecord(mechanism?.kind) ? 'approved' : 'decided')}
      </h3>
      {!known || !title || !how || !passed ? (
        <p className="type-body">{detail('notVerified')}</p>
      ) : (
        <>
          <p
            className="type-label"
            lang={title.lang}
            translate={title.translate}
          >
            {title.shown}
          </p>
          <p className="type-body" lang={how.lang} translate={how.translate}>
            {how.shown}
          </p>
          <p
            className="type-body text-text-secondary"
            lang={passed.lang}
            translate={passed.translate}
          >
            {passed.shown}
          </p>
          {threshold && cycle && (
            <p className="type-body">
              {t.rich('threshold', {
                cycle: cycle.label,
                comparison: threshold.comparison,
                percent: threshold.percent,
                basis: () => (
                  <span lang="en" translate="no">
                    {threshold.basis}
                  </span>
                ),
              })}
            </p>
          )}
          {mechanism.kind === 'drep-poll' && (
            <p className="type-body-small text-text-secondary">
              {t('pollNote')}
            </p>
          )}
          {mechanism.recordedAt.length > 0 && (
            <ul
              aria-label={t('recordedAt')}
              className="gap-space-2 flex flex-col"
            >
              {mechanism.recordedAt.map((link) => {
                const handoff = recordHandoff(link.url, hostOf(link.url));
                return handoff ? (
                  <li
                    key={`${link.url}/${link.label}`}
                    className="type-body-small wrap-anywhere"
                  >
                    <ExternalLink handoff={handoff} label={link.label}>
                      <span lang="en" translate="no">
                        {link.label}
                      </span>
                    </ExternalLink>
                  </li>
                ) : null;
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function NoProcess({
  detail,
  groups,
}: {
  detail: MboGroupDetail;
  groups?: readonly MboGroup[];
}) {
  const t = useTranslations('mboProcess');
  const name = detail.identity.name;
  // "Does not receive, administer or deploy" is said only where both roles
  // are sourced as none.
  const noFunding =
    detail.fundingRoles.recipient.status === 'none' &&
    detail.fundingRoles.administrator.status === 'none';
  const related = detail.relationships
    .filter((relation) => relation.type === 'related-project')
    .flatMap((relation) => {
      const target = groups?.find((group) => group.slug === relation.groupSlug);
      return target ? [target] : [];
    });
  return (
    <div className={`${panel} gap-space-3 flex flex-col`}>
      <h3 className="type-title-sm">{t('noProcessTitle')}</h3>
      <p className="type-body">
        {noFunding ? t('noFunding', { name }) : t('noProcess', { name })}
        {related.map((group) => (
          <span key={group.slug}> {t('ownRecord', { name: group.name })}</span>
        ))}
      </p>
      {related.map((group) => (
        <p key={group.slug}>
          <Link href={mboPath(group.slug)} arrow>
            {t('explore', { name: group.name })}
          </Link>
        </p>
      ))}
    </div>
  );
}

function CorrectionNotice({
  notice,
  name,
  funding,
}: {
  notice: Correction;
  name: string;
  funding: MboGroupProcess;
}) {
  const t = useTranslations('mboProcess');
  const routes = useTranslations('mboRoutes');
  const shown =
    'cycles' in funding
      ? funding.cycles.find((cycle) => cycle.slug === funding.selectedCycle)
      : undefined;
  const value = notice.requestedCycle;
  let body: string;
  if (funding.status === 'no-process') body = t('cycleIgnored', { name });
  // A value the API would not echo is never quoted back.
  else if (!value) body = routes('unknownCycle');
  else if (shown) body = t('cycleCorrected', { value, cycle: shown.label });
  else body = t('cycleRemoved', { value });
  return (
    <Alert kind="info" title={t('addressUpdated')}>
      {body}
    </Alert>
  );
}

/**
 * The group's funding process (#532): how it decides, its published cycles
 * and the budget-record handoff, or why it has none.
 */
export function MboFundingProcess({
  detail,
  groups,
}: {
  detail: MboGroupDetail;
  groups?: readonly MboGroup[];
}) {
  const t = useTranslations('mboProcess');
  const routes = useTranslations('mboRoutes');
  const common = useTranslations('common');
  const id = useId();
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams().toString();
  const [retrying, startRetry] = useTransition();
  const { state, write, dropped } = useMboUrl(true);
  const { process: funding, correction, identity } = detail;
  // The API's correction is kept on screen after the address drops the cycle.
  const [notice, setNotice] = useState<Correction | null>(
    correction.corrected ? correction : null,
  );
  if (
    correction.corrected &&
    notice?.requestedCycle !== correction.requestedCycle
  )
    setNotice(correction);
  // A later valid cycle in the address (chosen, or reached by Back) ends it.
  else if (notice && !correction.corrected && state.cycle !== undefined)
    setNotice(null);
  const misaddressed =
    correction.corrected &&
    correction.requestedCycle !== null &&
    state.cycle === correction.requestedCycle;
  useEffect(() => {
    if (!misaddressed) return;
    const next = mboNavigation(current, { cycle: undefined }, true, 'replace');
    router.replace(`${pathname}${next.query ? `?${next.query}` : ''}`, {
      scroll: false,
    });
  }, [misaddressed, current, pathname, router]);
  const choose = (cycle: string) => {
    setNotice(null);
    write({ cycle });
  };
  // A team that only receives funding for its own work needs no process
  // section at all; an explicit "no funding" entry says so instead.
  if (
    funding.status === 'no-process' &&
    detail.fundingRoles.recipient.status === 'confirmed' &&
    !notice
  )
    return null;
  const published =
    funding.status === 'published' || funding.status === 'dates-unconfirmed'
      ? funding
      : undefined;
  const cycle =
    funding.status === 'published'
      ? funding.cycles.find((item) => item.slug === funding.selectedCycle)
      : undefined;
  // The menu follows the address while the chosen cycle's record loads.
  const chosen =
    published?.cycles.find((item) => item.slug === state.cycle)?.slug ??
    cycle?.slug;
  return (
    <section aria-labelledby={id} className="gap-space-5 flex flex-col">
      <h2 id={id} className="type-title-lg">
        {t('title')}
      </h2>
      {notice ? (
        <CorrectionNotice
          notice={notice}
          name={identity.name}
          funding={funding}
        />
      ) : (
        dropped.includes('cycle') && (
          <Alert kind="info" title={t('addressUpdated')}>
            {routes('unknownCycle')}
          </Alert>
        )
      )}
      {funding.status === 'read-failed' && (
        <StatePanel
          headingLevel={3}
          title={t('failed')}
          actions={[
            {
              variant: 'secondary',
              children: retrying ? common('loading') : routes('retry'),
              'aria-disabled': retrying || undefined,
              onClick: () => {
                if (!retrying) startRetry(() => router.refresh());
              },
            },
          ]}
        >
          <p>{t('failedBody')}</p>
        </StatePanel>
      )}
      {funding.status === 'no-process' &&
        detail.fundingRoles.recipient.status !== 'confirmed' && (
          <NoProcess detail={detail} groups={groups} />
        )}
      {published && (
        <>
          <div className="gap-space-2 flex flex-col">
            <p className="type-label">
              {t(`models.${published.fundingModel}.title`)}
            </p>
            <p className="type-body text-text-secondary">
              {t(`models.${published.fundingModel}.body`)}
            </p>
          </div>
          {cycle ? (
            <Cycle
              slug={identity.slug}
              funding={published}
              cycle={cycle}
              chosen={chosen ?? cycle.slug}
              onChoose={choose}
            />
          ) : (
            <div className={`${panel} gap-space-2 flex flex-col`}>
              <h3 className="type-title-sm">{t('unconfirmedTitle')}</h3>
              <p className="type-body">{t('unconfirmedBody')}</p>
            </div>
          )}
          <Mechanism slug={identity.slug} funding={published} cycle={cycle} />
          <div>
            <Button href={published.budgetRecords}>
              {t(
                isPaymentRecord(published.mechanism?.kind)
                  ? 'withdrawalRecords'
                  : 'budgetRecords',
              )}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
