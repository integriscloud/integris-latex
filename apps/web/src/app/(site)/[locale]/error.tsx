'use client';

import { Button, ButtonLink } from '@integris/ui';
import { useLocale, useTranslations } from 'next-intl';
import { StatusScreen } from '../../../components/root/StatusScreen';
import { getPathname } from '../../../i18n/navigation';

/** A page that failed on the server or in the browser: try again, or go home; its reference. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('StatusPages');
  const common = useTranslations('Common');
  const locale = useLocale();
  const home = getPathname({ href: '/', locale });
  return (
    <StatusScreen
      productName={common('productName')}
      home={home}
      code="500"
      title={t('errorTitle')}
      text={t('errorText')}
      detail={error.digest ? t('reference', { digest: error.digest }) : undefined}
      actions={
        <>
          <Button size="large" onClick={reset}>
            {t('retry')}
          </Button>
          <ButtonLink href={home} size="large" variant="secondary">
            {t('home')}
          </ButtonLink>
        </>
      }
    />
  );
}
