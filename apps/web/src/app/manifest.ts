import type { MetadataRoute } from 'next';
import { getTranslations } from 'next-intl/server';
import { routing } from '../i18n/routing';

/**
 * Web app manifest: name and icons of the site when it is added to a home screen (the official
 * symbol on the brand green). In the default language; the site opens in the browser as usual.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const locale = routing.defaultLocale;
  const common = await getTranslations({ locale, namespace: 'Common' });
  const landing = await getTranslations({ locale, namespace: 'Landing' });
  return {
    name: common('productName'),
    short_name: common('productName'),
    description: landing('metaDescription'),
    lang: locale,
    start_url: `/${locale}`,
    display: 'browser',
    background_color: '#1B4D36',
    theme_color: '#1B4D36',
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/brand/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
