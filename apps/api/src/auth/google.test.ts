import { SESSION_COOKIE } from '@integris/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error The fake provider of the tests is a plain script (scripts/fake-oidc.mjs).
import { startFakeOidc } from '../../scripts/fake-oidc.mjs';
import { devMailKey } from '../mail/log-mail-sender.js';
import { devSmsKey } from '../sms/log-sms-sender.js';
import { type AuthTestApp, createAuthTestApp, ORIGIN } from '../test/auth-app.js';
import { GOOGLE_FLOW_COOKIE, GOOGLE_SIGNUP_COOKIE } from './google.service.js';

const CLIENT_ID = 'fake-google-client';
const CLIENT_SECRET = 'fake-google-secret';
const PHONE = '+22670123456';
const LOCAL = { phone: '70 12 34 56', dialCode: '226' };

interface Who {
  sub?: string;
  email?: string;
  email_verified?: 'true' | 'false';
  tamper?: '' | 'aud' | 'iss' | 'exp' | 'nonce' | 'signature';
  decision?: 'allow' | 'refuse';
}

const cookiesOf = (res: request.Response): string[] =>
  ([] as string[]).concat(res.headers['set-cookie'] ?? []).map((value) => value.split(';')[0]!);
const cookieValue = (res: request.Response, name: string) =>
  cookiesOf(res).find((cookie) => cookie.startsWith(`${name}=`)) ?? '';

describe('sign-in with Google (OpenID Connect)', () => {
  let ctx: AuthTestApp;
  let provider: { issuer: string; close: () => Promise<void> };
  let ipCounter = 0;
  let ip: string;

  const http = () => request(ctx.app.getHttpServer());
  const post = (path: string, body: object, cookie?: string) => {
    const req = http()
      .post(`/api/auth/${path}`)
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', ip)
      .send(body);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const lastCode = async () =>
    /\d{6}/.exec((await ctx.redis.client.get(devSmsKey(PHONE))) ?? '')?.[0] ?? '';

  /** Google's page: the identity chosen (or refused), then back to the redirect URI. */
  const atGoogle = async (authorization: string, who: Who) => {
    const url = new URL(authorization);
    const form = new URLSearchParams({
      ...Object.fromEntries(url.searchParams),
      sub: who.sub ?? 'google-sub-1',
      email: who.email ?? 'alex.demo@example.com',
      email_verified: who.email_verified ?? 'true',
      given_name: 'Alex',
      family_name: 'Démo',
      tamper: who.tamper ?? '',
      decision: who.decision ?? 'allow',
    });
    const answer = await fetch(`${provider.issuer}/authorize`, {
      method: 'POST',
      body: form,
      redirect: 'manual',
    });
    return new URL(answer.headers.get('location')!);
  };

  /** The whole round trip; answers where the browser lands and the cookies it got. */
  const roundTrip = async (
    who: Who,
    options: { intent?: string; start?: string; session?: string; flowCookie?: string } = {},
  ) => {
    let authorization = options.start;
    let flow = options.flowCookie;
    if (!authorization) {
      const start = await http()
        .get(`/api/auth/google/start?intent=${options.intent ?? 'login'}&locale=fr`)
        .set('X-Forwarded-For', ip)
        .expect(302);
      authorization = start.headers.location as string;
      flow ??= cookieValue(start, GOOGLE_FLOW_COOKIE);
    }
    const back = await atGoogle(authorization, who);
    const callback = await http()
      .get(`${back.pathname}${back.search}`)
      .set('X-Forwarded-For', ip)
      .set('Cookie', [flow, options.session].filter(Boolean).join('; '))
      .expect(302);
    return { location: callback.headers.location as string, res: callback };
  };

  /** Signs up with the number (SMS code), as the form does; answers the response. */
  const signupWithPhone = async (status: number, cookie?: string, extra: object = {}) => {
    for (const key of await ctx.redis.client.keys('otp:cooldown:*'))
      await ctx.redis.client.del(key);
    await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr' }).expect(200);
    return post(
      'signup',
      {
        ...LOCAL,
        code: await lastCode(),
        firstName: 'Awa',
        lastName: 'Kaboré',
        acceptTerms: true,
        locale: 'fr',
        ...extra,
      },
      cookie,
    ).expect(status);
  };

  const reauth = async (cookie: string) => {
    for (const key of await ctx.redis.client.keys('otp:cooldown:*'))
      await ctx.redis.client.del(key);
    await post('reauth/otp', { locale: 'fr' }, cookie).expect(200);
    await post('reauth', { code: await lastCode() }, cookie).expect(200);
  };

  beforeAll(async () => {
    provider = await startFakeOidc({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
    ctx = await createAuthTestApp({
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
      GOOGLE_ISSUER: provider.issuer,
    });
    ctx.app.set('trust proxy', true);
  });

  beforeEach(async () => {
    await ctx.redis.client.flushdb();
    ctx.prisma.users = [];
    ctx.prisma.auditLogs = [];
    ip = `10.7.0.${++ipCounter}`;
  });

  afterAll(async () => {
    await ctx.app.close();
    await provider.close();
  });

  it('sends to the provider with PKCE (S256), state, nonce, the exact redirect URI and 3 scopes', async () => {
    const start = await http()
      .get('/api/auth/google/start?intent=login&locale=fr')
      .set('X-Forwarded-For', ip)
      .expect(302);
    const url = new URL(start.headers.location as string);
    expect(url.origin).toBe(provider.issuer);
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.get('state')).toMatch(/^[\w-]{43}$/);
    expect(url.searchParams.get('nonce')).toMatch(/^[\w-]{43}$/);
    expect(cookieValue(start, GOOGLE_FLOW_COOKIE)).not.toBe('');
    const flowCookie = ([] as string[]).concat(start.headers['set-cookie'] ?? []).join(';');
    expect(flowCookie).toMatch(/HttpOnly/i);
    expect(flowCookie).toMatch(/Secure/i);
    // No secret in the address: the code is exchanged by the server only.
    expect(start.headers.location).not.toContain(CLIENT_SECRET);
  });

  it('goes on as a sign-up when no account is linked (open sign-up), then signs in directly', async () => {
    const { location, res } = await roundTrip({});
    expect(location).toBe('/fr/signup#google=signup');
    expect(cookieValue(res, SESSION_COOKIE)).toBe('');
    const pending = cookieValue(res, GOOGLE_SIGNUP_COOKIE);
    const prefill = await http().get('/api/auth/google/pending').set('Cookie', pending).expect(200);
    expect(prefill.body).toMatchObject({ email: 'alex.demo@example.com', firstName: 'Alex' });

    const created = await signupWithPhone(200, pending, {
      google: true,
      email: 'alex.demo@example.com',
    });
    expect(created.body.existingAccount).toBe(false);
    expect(created.body.user).toMatchObject({ email: 'alex.demo@example.com' });
    expect(ctx.prisma.users[0]!.googleSub).toBe('google-sub-1');
    expect(ctx.prisma.auditLogs).toContainEqual(
      expect.objectContaining({ action: 'GOOGLE_LINKED', targetId: ctx.prisma.users[0]!.id }),
    );

    const login = await roundTrip({});
    expect(login.location).toMatch(/^\/fr\/(app|spaces)$/);
    expect(cookieValue(login.res, SESSION_COOKIE)).not.toBe('');
  });

  it('never links an account that uses the same address: sign in another way, then link', async () => {
    ctx.prisma.addUser({
      phone: PHONE,
      email: 'alex.demo@example.com',
      emailVerifiedAt: new Date(),
    });
    // The address Google gives, in another case: still the same address.
    const { location, res } = await roundTrip({ email: 'Alex.Demo@Example.com' });
    expect(location).toBe('/fr/login#google=email_exists');
    expect(cookieValue(res, SESSION_COOKIE)).toBe('');
    expect(cookieValue(res, GOOGLE_SIGNUP_COOKIE)).toBe('');
    expect(ctx.prisma.users[0]!.googleSub).toBeNull();
  });

  it('says no account is linked in closed beta, or when Google has not verified the address', async () => {
    const unverified = await roundTrip({ email_verified: 'false' });
    expect(unverified.location).toBe('/fr/login#google=no_account');
    expect(cookieValue(unverified.res, GOOGLE_SIGNUP_COOKIE)).toBe('');

    ctx.env.BETA_MODE = 'closed';
    try {
      const closed = await roundTrip({ sub: 'google-sub-2' });
      expect(closed.location).toBe('/fr/login#google=no_account');
      expect(cookieValue(closed.res, GOOGLE_SIGNUP_COOKIE)).toBe('');
      // A sign-up asked as such still goes on (the invitation code is asked by the form).
      const signup = await roundTrip({ sub: 'google-sub-2' }, { intent: 'signup' });
      expect(signup.location).toBe('/fr/signup#google=signup');
    } finally {
      ctx.env.BETA_MODE = 'off';
    }
    expect(ctx.prisma.users).toEqual([]);
  });

  it('signs up with Google: number and SMS code still asked, Google account linked, then direct sign-in', async () => {
    const { location, res } = await roundTrip({}, { intent: 'signup' });
    expect(location).toBe('/fr/signup#google=signup');
    const pending = cookieValue(res, GOOGLE_SIGNUP_COOKIE);
    const prefill = await http().get('/api/auth/google/pending').set('Cookie', pending).expect(200);
    expect(prefill.body).toEqual({
      email: 'alex.demo@example.com',
      firstName: 'Alex',
      lastName: 'Démo',
    });

    // Without the cookie of this browser, no Google identity to link.
    expect((await signupWithPhone(410, undefined, { google: true })).body).toEqual({
      code: 'google_expired',
    });
    const created = await signupWithPhone(200, pending, { google: true });
    expect(created.body.existingAccount).toBe(false);
    expect(created.body.user.google).toMatchObject({ email: 'alex.demo@example.com' });
    const user = ctx.prisma.users[0]!;
    expect(user.phone).toBe(PHONE);
    expect(user.googleSub).toBe('google-sub-1');
    expect(ctx.prisma.auditLogs).toContainEqual(
      expect.objectContaining({ action: 'GOOGLE_LINKED', targetId: user.id }),
    );
    // The Google sign-up of this browser is over.
    await http().get('/api/auth/google/pending').set('Cookie', pending).expect(410);

    const login = await roundTrip({});
    expect(login.location).toMatch(/^\/fr\/(app|spaces)$/);
    expect(cookieValue(login.res, SESSION_COOKIE)).not.toBe('');
    expect(ctx.prisma.auditLogs.map((entry) => entry.action)).toContain('GOOGLE_SIGNED_IN');
  });

  it('confirms at once the address Google has verified when it is kept, else sends the link', async () => {
    const kept = await roundTrip({}, { intent: 'signup' });
    const created = await signupWithPhone(200, cookieValue(kept.res, GOOGLE_SIGNUP_COOKIE), {
      google: true,
      email: 'Alex.Demo@example.com',
    });
    expect(created.body.user).toMatchObject({ email: 'alex.demo@example.com', pendingEmail: null });
    expect(ctx.prisma.users[0]!.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await ctx.redis.client.get(devMailKey('alex.demo@example.com'))).toBeNull();
    expect(ctx.prisma.auditLogs).toContainEqual(
      expect.objectContaining({
        action: 'GOOGLE_LINKED',
        metadata: expect.objectContaining({ emailConfirmed: true }),
      }),
    );

    // Changed in the form: the new address is confirmed by the link, as for any sign-up.
    ctx.prisma.users = [];
    await ctx.redis.client.flushdb();
    const changed = await roundTrip({ sub: 'google-sub-2' }, { intent: 'signup' });
    const other = await signupWithPhone(200, cookieValue(changed.res, GOOGLE_SIGNUP_COOKIE), {
      google: true,
      email: 'awa@example.com',
    });
    expect(other.body.user).toMatchObject({ email: null, pendingEmail: 'awa@example.com' });
    expect(ctx.prisma.users[0]!.emailVerifiedAt).toBeNull();
    expect(await ctx.redis.client.get(devMailKey('awa@example.com'))).toContain('#token=');
  });

  it('sends the link instead when another account already holds the Google address', async () => {
    ctx.prisma.addUser({
      phone: '+22670999999',
      email: 'alex.demo@example.com',
      emailVerifiedAt: new Date(),
    });
    const { res } = await roundTrip({}, { intent: 'signup' });
    const created = await signupWithPhone(200, cookieValue(res, GOOGLE_SIGNUP_COOKIE), {
      google: true,
      email: 'alex.demo@example.com',
    });
    expect(created.body.user).toMatchObject({ email: null, pendingEmail: 'alex.demo@example.com' });
  });

  it('never confirms an address Google has not verified', async () => {
    const { res } = await roundTrip({ email_verified: 'false' }, { intent: 'signup' });
    const created = await signupWithPhone(200, cookieValue(res, GOOGLE_SIGNUP_COOKIE), {
      google: true,
      email: 'alex.demo@example.com',
    });
    expect(created.body.user).toMatchObject({ email: null, pendingEmail: 'alex.demo@example.com' });
  });

  it('never leaves a Google sign-up behind for the next person of a shared browser', async () => {
    // "Ce n'est pas moi": dropped at once.
    let pending = cookieValue(
      (await roundTrip({}, { intent: 'signup' })).res,
      GOOGLE_SIGNUP_COOKIE,
    );
    await post('google/pending/clear', {}, pending).expect(204);
    await http().get('/api/auth/google/pending').set('Cookie', pending).expect(410);

    // A sign-up with the number only (someone else): the Google identity is dropped, not linked.
    pending = cookieValue((await roundTrip({}, { intent: 'signup' })).res, GOOGLE_SIGNUP_COOKIE);
    const session = cookieValue(await signupWithPhone(200, pending), SESSION_COOKIE);
    expect(ctx.prisma.users[0]!.googleSub).toBeNull();
    await http().get('/api/auth/google/pending').set('Cookie', pending).expect(410);

    // A sign-out drops it too.
    pending = cookieValue((await roundTrip({}, { intent: 'signup' })).res, GOOGLE_SIGNUP_COOKIE);
    await post('logout', {}, `${session}; ${pending}`).expect(204);
    await http().get('/api/auth/google/pending').set('Cookie', pending).expect(410);
  });

  it('ends the other sessions of the account when its Google account is unlinked', async () => {
    const first = cookieValue(await signupWithPhone(200), SESSION_COOKIE);
    await reauth(first);
    const started = await post('google/link', { locale: 'fr' }, first).expect(200);
    await roundTrip(
      {},
      {
        start: started.body.url as string,
        flowCookie: cookieValue(started, GOOGLE_FLOW_COOKIE),
        session: first,
      },
    );
    const viaGoogle = cookieValue((await roundTrip({})).res, SESSION_COOKIE);
    await http().get('/api/auth/me').set('Cookie', viaGoogle).expect(200);
    await post('google/unlink', {}, first).expect(204);
    await http().get('/api/auth/me').set('Cookie', viaGoogle).expect(401);
    await http().get('/api/auth/me').set('Cookie', first).expect(200);
    expect(ctx.prisma.auditLogs).toContainEqual(
      expect.objectContaining({ action: 'GOOGLE_UNLINKED', metadata: { sub: 'google-sub-1' } }),
    );
  });

  it('keeps an unverified address out of the account', async () => {
    const { res } = await roundTrip({ email_verified: 'false' }, { intent: 'signup' });
    const prefill = await http()
      .get('/api/auth/google/pending')
      .set('Cookie', cookieValue(res, GOOGLE_SIGNUP_COOKIE))
      .expect(200);
    expect(prefill.body.email).toBeNull();
  });

  it.each(['aud', 'iss', 'exp', 'nonce', 'signature'] as const)(
    'refuses an ID token with a wrong %s',
    async (tamper) => {
      ctx.prisma.addUser({ phone: PHONE, googleSub: 'google-sub-1', googleLinkedAt: new Date() });
      const { location, res } = await roundTrip({ tamper });
      expect(location).toBe('/fr/login#google=failed');
      expect(cookieValue(res, SESSION_COOKIE)).toBe('');
    },
  );

  it('refuses an unknown state, a state brought back by another browser, and a reused one', async () => {
    ctx.prisma.addUser({ phone: PHONE, googleSub: 'google-sub-1', googleLinkedAt: new Date() });
    const start = await http()
      .get('/api/auth/google/start?intent=login&locale=fr')
      .set('X-Forwarded-For', ip)
      .expect(302);
    const authorization = start.headers.location as string;
    // Another browser: no cookie, or the cookie of another flow.
    const other = await roundTrip(
      {},
      { start: authorization, flowCookie: `${GOOGLE_FLOW_COOKIE}=forged` },
    );
    expect(other.location).toBe('/fr/login#google=failed');
    // The state was used by that try: the right browser cannot reuse it either.
    const reused = await roundTrip(
      {},
      { start: authorization, flowCookie: cookieValue(start, GOOGLE_FLOW_COOKIE) },
    );
    expect(reused.location).toBe('/fr/login#google=failed');
    const unknown = await http()
      .get('/api/auth/google/callback?code=abc&state=unknown')
      .set('X-Forwarded-For', ip)
      .expect(302);
    expect(unknown.headers.location).toBe('/fr/login#google=failed');
  });

  it('comes back to the sign-in page when the user refuses at Google', async () => {
    const { location } = await roundTrip({ decision: 'refuse' });
    expect(location).toBe('/fr/login#google=cancelled');
  });

  it('links from "Mon compte" after an SMS code, never to two accounts, and unlinks', async () => {
    const session = cookieValue(await signupWithPhone(200), SESSION_COOKIE);
    await post('google/link', { locale: 'fr' }, session).expect(403, { code: 'reauth_required' });
    await reauth(session);
    const started = await post('google/link', { locale: 'fr' }, session).expect(200);
    const flowCookie = cookieValue(started, GOOGLE_FLOW_COOKIE);
    const linked = await roundTrip({}, { start: started.body.url as string, flowCookie, session });
    expect(linked.location).toBe('/fr/account#google=linked');
    expect(ctx.prisma.users[0]!.googleSub).toBe('google-sub-1');

    // The same Google account cannot be linked to a second account.
    const second = ctx.prisma.addUser({ phone: '+22670999999' });
    expect(second.googleSub).toBeNull();
    const me = await http().get('/api/auth/me').set('Cookie', session).expect(200);
    expect(me.body.user.google).toMatchObject({ email: 'alex.demo@example.com' });

    await post('google/unlink', {}, session).expect(204);
    expect(ctx.prisma.users[0]!.googleSub).toBeNull();
    expect(ctx.prisma.auditLogs.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['GOOGLE_LINKED', 'GOOGLE_UNLINKED']),
    );
  });

  it('answers already_linked when the Google account belongs to another account', async () => {
    ctx.prisma.addUser({
      phone: '+22670999999',
      googleSub: 'google-sub-1',
      googleLinkedAt: new Date(),
    });
    const session = cookieValue(await signupWithPhone(200), SESSION_COOKIE);
    await reauth(session);
    const started = await post('google/link', { locale: 'fr' }, session).expect(200);
    const result = await roundTrip(
      {},
      {
        start: started.body.url as string,
        flowCookie: cookieValue(started, GOOGLE_FLOW_COOKIE),
        session,
      },
    );
    expect(result.location).toBe('/fr/account#google=already_linked');
    expect(ctx.prisma.users.find((user) => user.phone === PHONE)!.googleSub).toBeNull();
  });

  it('never links for a session other than the one that asked', async () => {
    const session = cookieValue(await signupWithPhone(200), SESSION_COOKIE);
    await reauth(session);
    const started = await post('google/link', { locale: 'fr' }, session).expect(200);
    const result = await roundTrip(
      {},
      { start: started.body.url as string, flowCookie: cookieValue(started, GOOGLE_FLOW_COOKIE) },
    );
    expect(result.location).toBe('/fr/account#google=failed');
    expect(ctx.prisma.users[0]!.googleSub).toBeNull();
  });

  it('limits the redirections per IP', async () => {
    for (let i = 0; i < ctx.env.GOOGLE_PER_IP_HOUR; i++) {
      await http()
        .get('/api/auth/google/start?intent=login&locale=fr')
        .set('X-Forwarded-For', ip)
        .expect(302);
    }
    const refused = await http()
      .get('/api/auth/google/start?intent=login&locale=fr')
      .set('X-Forwarded-For', ip)
      .expect(302);
    expect(refused.headers.location).toBe('/fr/login#google=failed');
  });
});

describe('sign-in with Google, not configured', () => {
  it('is hidden and its routes do not exist', async () => {
    const ctx = await createAuthTestApp();
    const config = await request(ctx.app.getHttpServer()).get('/api/auth/config').expect(200);
    expect(config.body.google).toBe(false);
    await request(ctx.app.getHttpServer()).get('/api/auth/google/start').expect(404);
    await ctx.app.close();
  });
});
