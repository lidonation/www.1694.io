import { UnsavedChangesProvider } from '@/components/providers/UnsavedChangesProvider';
import { SiteDisplayProvider } from '@/components/layout/SiteDisplay';
import { AppShell } from '@/components/layout/AppShell';
import { locales, isLocale } from '@/constants/locales';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import { AppContextProvider } from '@/context/context';
import { IntlProvider } from '@/components/providers/IntlProvider';
import { pickClientMessages, shellNamespaces } from '@/i18n/clientMessages';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { baseFontVariables } from '@/assets/fonts/base';
import { LocaleFonts } from '@/assets/fonts/LocaleFonts';
import { notFound } from 'next/navigation';
import '@/assets/styles/globals.css';
import { AppThemeProvider } from '@/components/providers/AppThemeProvider';
import { SettingsProvider } from '@/components/providers/SettingsProvider';
import { ThemeInitScript } from '@/components/providers/ThemeInitScript';
import { BrowserAgentTools } from '@/components/providers/BrowserAgentTools';
import { PublicEnvScript } from '@/components/providers/PublicEnvScript';
import { brandMetadata, siteName, siteTitle } from '@/lib/brandMetadata';
import { defaultOgMetadata, publicOrigin } from '@/lib/publicMetadata';
import ClientAnalyticsWrapper from '@/components/analytics/ClientAnalyticsWrapper';

export function generateStaticParams() {
  // Generate static params for each locale, used in static generation methods.
  return locales.variants.map((locale) => ({ locale }));
}

// Define common metadata for the application.
const baseMetadata = {
  ...brandMetadata,
  metadataBase: new URL(publicOrigin()),
  title: {
    default: siteName,
    template: siteTitle('%s'),
  },
};

export async function generateMetadata({ params }) {
  const { locale } = await params;
  return {
    ...baseMetadata,
    ...defaultOgMetadata(isLocale(locale) ? locale : locales.defaultLocale),
  };
}

async function RootLayout({ children, params }) {
  // Root layout component, sets up locale, loads messages, and wraps the app with providers.
  const { locale } = await params;
  setRequestLocale(locale);
  if (!isLocale(locale)) notFound();

  const messages = pickClientMessages(
    await getMessages({ locale }),
    shellNamespaces,
  );

  return (
    // Set the document language
    <html lang={locale} className={baseFontVariables} suppressHydrationWarning>
      <head>
        <PublicEnvScript />
        <meta name="emotion-insertion-point" content="" />
        <meta name="color-scheme" content="light dark" />
        <ThemeInitScript />
      </head>
      {/* Apply font class and suppress hydration warning. */}
      <body suppressHydrationWarning={true}>
        <LocaleFonts locale={locale} />
        <SettingsProvider>
          <IntlProvider locale={locale} messages={messages} timeZone="UTC">
            <AppRouterCacheProvider>
              <AppThemeProvider>
                <AppContextProvider>
                  <UnsavedChangesProvider>
                    <SiteDisplayProvider>
                      <AppShell>{children}</AppShell>
                    </SiteDisplayProvider>
                    <BrowserAgentTools locale={locale} />
                  </UnsavedChangesProvider>
                  <ClientAnalyticsWrapper />
                </AppContextProvider>
              </AppThemeProvider>
            </AppRouterCacheProvider>
          </IntlProvider>
        </SettingsProvider>
      </body>
    </html>
  );
}

export default RootLayout;
