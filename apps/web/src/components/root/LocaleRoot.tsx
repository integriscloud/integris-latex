import { HydrationGate, Toaster } from '@integris/ui';
import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { routing } from '../../i18n/routing';
import { BetaProvider } from '../beta/BetaProvider';
import { BrowserTimeZone } from './BrowserTimeZone';
import { NavigationProgress } from './NavigationProgress';
import { OutdatedBrowser } from './OutdatedBrowser';

/**
 * The app has two root layouts (route groups): the site, with the three faces, and the editor,
 * which only loads Plus Jakarta Sans and JetBrains Mono (docs/design/README.md). Both render
 * this document shell; going from one to the other reloads the page.
 */
export interface LocaleLayoutProps {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export function localeStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/** Namespaces of the messages read by server components only. */
const SERVER_ONLY_NAMESPACES = new Set(['Legal', 'Landing', 'Home']);

export async function localeMetadata({ params }: LocaleLayoutProps): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  return { title: t('title'), description: t('description') };
}

export async function LocaleRoot({
  params,
  fontClasses,
  bodyClassName,
  children,
}: LocaleLayoutProps & { fontClasses: string; bodyClassName?: string }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const common = await getTranslations({ locale, namespace: 'Common' });
  // Texts rendered on the server only never go to the browser with the messages of every page:
  // the legal pages (long), and the home page (its client parts get their texts as props).
  const messages = Object.fromEntries(
    Object.entries(await getMessages()).filter(
      ([namespace]) => !SERVER_ONLY_NAMESPACES.has(namespace),
    ),
  );

  return (
    <html lang={locale} className={fontClasses}>
      <body className={bodyClassName}>
        <NavigationProgress />
        <OutdatedBrowser locale={locale} />
        <NextIntlClientProvider messages={messages}>
          <BrowserTimeZone>
            {/* Buttons and fields stay disabled until the page reacts: on a slow phone, a tap on
                the server HTML would otherwise be lost without a sign. */}
            <HydrationGate>
              <BetaProvider>{children}</BetaProvider>
            </HydrationGate>
            {/* Notifications after an action, for every page (toast() of @integris/ui). */}
            <Toaster label={common('toasts')} closeLabel={common('toastClose')} />
          </BrowserTimeZone>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
