import { locales } from '@/constants';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import { AppContextProvider } from '@/context/context';
import { NextIntlClientProvider } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { getFontVariables } from '@/assets/fonts';
import { notFound } from 'next/navigation';
import '@/assets/styles/globals.css';
import { AppThemeProvider } from '@/components/providers/AppThemeProvider';
import { ThemeInitScript } from '@/components/providers/ThemeInitScript';
import ClientAnalyticsWrapper from '@/components/analytics/ClientAnalyticsWrapper';

export function generateStaticParams() {
  // Generate static params for each locale, used in static generation methods.
  return locales.variants.map((locale) => ({ locale }));
}

// Define common metadata for the application.
export const metadata = {
  title: {
    default: '1694.io',
    template: '%s | 1694.io',
  },
  description:
    'DRep campaign platform on Cardano where DReps build profiles, share updates, and connect with delegators, with live voting history and CIP-1694 resources.',
};

async function RootLayout({ children, params }) {
  // Root layout component, sets up locale, loads messages, and wraps the app with providers.
  const { locale } = await params;
  setRequestLocale(locale);
  if (!locales.variants.includes(locale)) notFound();

  const fontVariables = await getFontVariables(locale);

  let messages;
  try {
    messages = (await import(`../../../messages/${locale}.json`)).default;
  } catch (error) {
    notFound();
  }

  return (
    // Set the document language
    <html lang={locale} className={fontVariables} suppressHydrationWarning>
      <head>
        <meta name="emotion-insertion-point" content="" />
        <meta name="color-scheme" content="light dark" />
        <ThemeInitScript />
      </head>
      {/* Apply font class and suppress hydration warning. */}
      <body suppressHydrationWarning={true}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AppRouterCacheProvider>
            <AppThemeProvider>
              <AppContextProvider>
                {children}
                <ClientAnalyticsWrapper />
              </AppContextProvider>
            </AppThemeProvider>
          </AppRouterCacheProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

export default RootLayout;
