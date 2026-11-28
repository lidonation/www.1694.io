import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { AppShell } from '@/components/layout/AppShell';
import { locales, isLocale } from '@/constants/locales';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import { AppContextProvider } from '@/context/context';
import { IntlProvider } from '@/components/providers/IntlProvider';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { getFontVariables } from '@/assets/fonts';
import { notFound } from 'next/navigation';
import '@/assets/styles/globals.css';
import { AppThemeProvider } from '@/components/providers/AppThemeProvider';
import { ThemeInitScript } from '@/components/providers/ThemeInitScript';
import { brandMetadata, siteName, siteTitle } from '@/lib/brandMetadata';
import ClientAnalyticsWrapper from '@/components/analytics/ClientAnalyticsWrapper';

export function generateStaticParams() {
  // Generate static params for each locale, used in static generation methods.
  return locales.variants.map((locale) => ({ locale }));
}

// Define common metadata for the application.
export const metadata = {
  ...brandMetadata,
  title: {
    default: siteName,
    template: siteTitle('%s'),
  },
  description:
    'DRep campaign platform on Cardano where DReps build profiles, share updates, and connect with delegators, with live voting history and CIP-1694 resources.',
};

async function RootLayout({ children, params }) {
  // Root layout component, sets up locale, loads messages, and wraps the app with providers.
  const { locale } = await params;
  setRequestLocale(locale);
  if (!isLocale(locale)) notFound();

  const fontVariables = await getFontVariables(locale);

  const messages = await getMessages();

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
        <IntlProvider locale={locale} messages={messages} timeZone="UTC">
          <AppRouterCacheProvider>
            <AppThemeProvider>
              <AppContextProvider>
                <UnsavedChangesProvider>
                  <AppShell>{children}</AppShell>
                </UnsavedChangesProvider>
                <ClientAnalyticsWrapper />
              </AppContextProvider>
            </AppThemeProvider>
          </AppRouterCacheProvider>
        </IntlProvider>
      </body>
    </html>
  );
}

export default RootLayout;
