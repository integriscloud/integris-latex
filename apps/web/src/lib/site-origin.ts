import { headers } from 'next/headers';
import { safeHost } from './landing';

/**
 * Public address of the site for absolute links (canonical, hreflang, Open Graph), from the Host
 * and X-Forwarded-Proto headers that Nginx sets. A host that is not a plain name falls back to
 * the local web server.
 */
export async function siteOrigin(): Promise<string> {
  const list = await headers();
  const host = safeHost(list.get('host')) ?? '127.0.0.1:3000';
  const local = /^(127\.0\.0\.1|localhost)(:|$)/.test(host);
  const proto = list.get('x-forwarded-proto') === 'http' || local ? 'http' : 'https';
  return `${proto}://${host}`;
}
