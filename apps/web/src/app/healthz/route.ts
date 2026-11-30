/**
 * Liveness probe of the web server for the monitoring (Uptime Kuma, step 15): answers without
 * calling the API, so a failure here points at the Next.js process itself.
 */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
