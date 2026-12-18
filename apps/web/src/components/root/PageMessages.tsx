'use client';

import { NextIntlClientProvider, useLocale } from 'next-intl';
import type { ReactNode } from 'react';

/**
 * More messages for the client components of a group of pages. Only the messages are given: the
 * time zone, the formats and the rest come from the providers above (the browser's time zone).
 */
export function PageMessages({
  messages,
  children,
}: {
  messages: Record<string, unknown>;
  children: ReactNode;
}) {
  const locale = useLocale();
  return (
    <NextIntlClientProvider locale={locale} messages={messages as never}>
      {children}
    </NextIntlClientProvider>
  );
}
