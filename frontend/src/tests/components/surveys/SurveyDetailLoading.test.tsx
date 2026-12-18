import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test } from 'vitest';
import { SurveyDetailLoading } from '@/components/surveys/SurveyDetailLoading';
import en from '../../../../messages/en.json';
import sw from '../../../../messages/sw.json';

for (const [locale, messages, label] of [
  ['en', en, 'Loading the survey…'],
  ['sw', sw, 'Inapakia utafiti…'],
] as const) {
  test(`${locale}: pending detail has a localized heading and no pretend controls`, () => {
    const { container } = render(
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={messages}
      >
        <SurveyDetailLoading />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      messages.surveyDetail.survey,
    );
    expect(screen.getByText(label)).toBeVisible();
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(
      container.querySelectorAll('[data-skeleton]').length,
    ).toBeGreaterThan(0);
  });
}
