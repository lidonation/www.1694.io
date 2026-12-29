'use client';

import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/authContext';
import type { SurveyLinkReference } from '@/services/requests/surveyLinks';
import { SurveyAnchorCheck } from './SurveyAnchorCheck';
import { SurveyLinkKit } from './SurveyLinkKit';

export function SurveyLinkPage({
  reference,
}: {
  reference?: SurveyLinkReference;
}) {
  const t = useTranslations('surveyLinks');
  const builder = useTranslations('surveyBuilder');
  const { isAuthenticated, isAuthenticating, requestSignIn, serverSession } =
    useAuth();
  return (
    <div className="space-y-space-5 py-space-5 pb-space-7 mx-auto max-w-3xl min-w-0">
      <Button href="/cardano-governance-surveys" variant="text">
        {builder('backToSurveys')}
      </Button>
      <h1 className="type-title-xl">{t('title')}</h1>
      {isAuthenticating ? (
        <p role="status">{builder('checking')}</p>
      ) : isAuthenticated ? (
        <>
          {reference ? (
            <SurveyLinkKit reference={reference} />
          ) : (
            <p>{t('chooseSurvey')}</p>
          )}
          <SurveyAnchorCheck key={serverSession?.stakeKey} />
        </>
      ) : (
        <Alert kind="info" title={t('signInRequired')}>
          <Button type="button" onClick={() => requestSignIn()}>
            {builder('signIn')}
          </Button>
        </Alert>
      )}
    </div>
  );
}
