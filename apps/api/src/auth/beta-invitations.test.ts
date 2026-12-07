import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { devSmsKey } from '../sms/log-sms-sender.js';
import { type AuthTestApp, createAuthTestApp, ORIGIN } from '../test/auth-app.js';

const PHONE = '+22670123456';
const LOCAL = { phone: '70 12 34 56', dialCode: '226' };
const PROFILE = { firstName: 'Awa', lastName: 'Kaboré', acceptTerms: true, locale: 'fr' };

// Closed beta (docs/spec.md, "décisions étape 15").
describe('closed beta sign-up', () => {
  let ctx: AuthTestApp;
  let ipCounter = 0;
  let ip: string;

  const post = (path: string, body: object) =>
    request(ctx.app.getHttpServer())
      .post(`/api/auth/${path}`)
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', ip)
      .send(body);
  const lastCode = async (phone = PHONE) =>
    /\d{6}/.exec((await ctx.redis.client.get(devSmsKey(phone))) ?? '')?.[0] ?? '';

  beforeAll(async () => {
    ctx = await createAuthTestApp({ BETA_MODE: 'closed' });
    ctx.app.set('trust proxy', true);
  });

  beforeEach(async () => {
    await ctx.redis.client.flushdb();
    ctx.prisma.users = [];
    ctx.prisma.subscriptions = [];
    ctx.prisma.auditLogs = [];
    ctx.prisma.plans[0]!.isActive = true;
    ctx.prisma.betaInvitations = [];
    ip = `10.2.0.${++ipCounter}`;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('tells the web app that the beta is closed', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/api/auth/config').expect(200);
    expect(res.body.betaMode).toBe('closed');
  });

  it('sends no signup SMS without a valid invitation code', async () => {
    // Each refused code counts as a failure: the CAPTCHA threshold is tested on its own below.
    const otp = async (inviteCode: string | undefined, code: string) => {
      await ctx.redis.client.flushdb();
      await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr', inviteCode }).expect(403, {
        code,
      });
    };
    await otp(undefined, 'invite_required');
    await otp('NOPE', 'invite_invalid');
    ctx.prisma.addBetaInvitation({ code: 'OLD', validUntil: new Date(Date.now() - 1000) });
    ctx.prisma.addBetaInvitation({ code: 'OFF', isActive: false });
    ctx.prisma.addBetaInvitation({ code: 'FULL', maxUses: 1, useCount: 1 });
    await otp('OLD', 'invite_expired');
    await otp('OFF', 'invite_invalid');
    await otp('FULL', 'invite_exhausted');
    expect(await ctx.redis.client.get(devSmsKey(PHONE))).toBeNull();
  });

  it('never treats a mistyped invitation code as a failed sign-in', async () => {
    // More wrong codes than the CAPTCHA threshold of the sign-ins: still no CAPTCHA, no lock.
    for (let i = 0; i < ctx.env.AUTH_CAPTCHA_AFTER_FAILURES + 2; i++) {
      await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr', inviteCode: 'NOPE' }).expect(
        403,
        { code: 'invite_invalid' },
      );
    }
    ctx.prisma.addBetaInvitation({ code: 'UNIV-OUAGA' });
    await post('otp', {
      ...LOCAL,
      purpose: 'signup',
      locale: 'fr',
      inviteCode: 'UNIV-OUAGA',
    }).expect(200);
    await post('signup', {
      ...LOCAL,
      ...PROFILE,
      code: await lastCode(),
      inviteCode: 'UNIV-OUAGA',
    }).expect(200);
  });

  it('limits the wrong invitation codes of a number on counters of their own', async () => {
    const limit = ctx.env.INVITE_FAILURES_PER_ID_HOUR;
    ctx.prisma.addBetaInvitation({ code: 'OLD', validUntil: new Date(Date.now() - 1000) });
    ctx.prisma.addBetaInvitation({ code: 'UNIV-OUAGA' });
    // Codes that exist (expired, valid) are not guesses: they never count.
    for (let i = 0; i < limit; i++) {
      await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr', inviteCode: 'OLD' }).expect(
        403,
        { code: 'invite_expired' },
      );
    }
    for (let i = 0; i < limit; i++) {
      // Another address each time: the limit of the number applies on its own.
      ip = `10.3.${ipCounter}.${i + 1}`;
      await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr', inviteCode: 'NOPE' }).expect(
        403,
        { code: 'invite_invalid' },
      );
    }
    const res = await post('otp', {
      ...LOCAL,
      purpose: 'signup',
      locale: 'fr',
      inviteCode: 'UNIV-OUAGA',
    }).expect(429);
    expect(res.body.code).toBe('invite_rate_limited');
    expect(res.body.retryAfter).toBeGreaterThan(0);
    // Signing in is not affected.
    ctx.prisma.addUser({ phone: PHONE, phoneVerifiedAt: new Date() });
    await post('otp', { ...LOCAL, purpose: 'login', locale: 'fr' }).expect(200);
  });

  it('creates the account with a code typed in any case and counts one use', async () => {
    const invitation = ctx.prisma.addBetaInvitation({ code: 'UNIV-OUAGA', maxUses: 2 });
    await post('otp', {
      ...LOCAL,
      purpose: 'signup',
      locale: 'fr',
      inviteCode: ' univ-ouaga ',
    }).expect(200);
    await post('signup', {
      ...LOCAL,
      ...PROFILE,
      code: await lastCode(),
      inviteCode: 'univ-ouaga',
    })
      .expect(200)
      .expect((res) => expect(res.body.existingAccount).toBe(false));
    expect(invitation.useCount).toBe(1);
    expect(ctx.prisma.users[0]?.betaInvitationId).toBe(invitation.id);
  });

  it('gives the welcome offer with the account: 30 days of STANDARD, in place of the trial', async () => {
    ctx.prisma.addBetaInvitation({ code: 'UNIV-OUAGA' });
    await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr', inviteCode: 'UNIV-OUAGA' });
    const res = await post('signup', {
      ...LOCAL,
      ...PROFILE,
      code: await lastCode(),
      inviteCode: 'UNIV-OUAGA',
    }).expect(200);
    const [account] = ctx.prisma.users;
    const [offer] = ctx.prisma.subscriptions;
    expect(ctx.prisma.subscriptions).toHaveLength(1);
    expect(offer).toMatchObject({
      planId: 'plan-standard',
      userId: account!.id,
      status: 'TRIALING',
      welcomeOffer: true,
    });
    const end = offer!.currentPeriodEnd as Date;
    expect(Math.round((end.getTime() - Date.now()) / 86_400_000)).toBe(30);
    expect(offer!.trialEndsAt).toEqual(end);
    expect(res.body.welcomeOfferEndsAt).toBe(end.toISOString());
    expect(account!.trialUsedAt).not.toBeNull();
    expect(ctx.prisma.auditLogs).toContainEqual(
      expect.objectContaining({
        action: 'SUBSCRIPTION_WELCOME_OFFER_STARTED',
        targetId: offer!.id,
        actorId: null,
      }),
    );
  });

  it('creates the account without the offer while the STANDARD plan is inactive', async () => {
    ctx.prisma.plans[0]!.isActive = false;
    ctx.prisma.addBetaInvitation({ code: 'UNIV-OUAGA' });
    await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr', inviteCode: 'UNIV-OUAGA' });
    const res = await post('signup', {
      ...LOCAL,
      ...PROFILE,
      code: await lastCode(),
      inviteCode: 'UNIV-OUAGA',
    }).expect(200);
    expect(res.body.welcomeOfferEndsAt).toBeNull();
    expect(ctx.prisma.users).toHaveLength(1);
    expect(ctx.prisma.subscriptions).toHaveLength(0);
  });

  it('refuses the account when the code ran out between the SMS and the sign-up', async () => {
    const invitation = ctx.prisma.addBetaInvitation({ code: 'LAST', maxUses: 1 });
    await post('otp', { ...LOCAL, purpose: 'signup', locale: 'fr', inviteCode: 'LAST' }).expect(
      200,
    );
    invitation.useCount = 1;
    await post('signup', {
      ...LOCAL,
      ...PROFILE,
      code: await lastCode(),
      inviteCode: 'LAST',
    }).expect(403, { code: 'invite_exhausted' });
    expect(ctx.prisma.users).toHaveLength(0);
  });

  it('signs in an existing account without code and without counting a use', async () => {
    ctx.prisma.addUser({ phone: PHONE, phoneVerifiedAt: new Date() });
    const invitation = ctx.prisma.addBetaInvitation({ code: 'UNIV-OUAGA', maxUses: 1 });
    await post('otp', { ...LOCAL, purpose: 'login', locale: 'fr' }).expect(200);
    await post('login/otp', { ...LOCAL, code: await lastCode() }).expect(200);
    // The signup form of an existing number with a valid code signs in, the code stays unused.
    await ctx.redis.client.flushdb();
    await post('otp', {
      ...LOCAL,
      purpose: 'signup',
      locale: 'fr',
      inviteCode: 'UNIV-OUAGA',
    }).expect(200);
    await post('signup', {
      ...LOCAL,
      ...PROFILE,
      code: await lastCode(),
      inviteCode: 'UNIV-OUAGA',
    })
      .expect(200)
      .expect((res) => expect(res.body.existingAccount).toBe(true))
      .expect((res) => expect(res.body.welcomeOfferEndsAt).toBeNull());
    expect(invitation.useCount).toBe(0);
    expect(ctx.prisma.users).toHaveLength(1);
    expect(ctx.prisma.subscriptions).toHaveLength(0);
  });
});

describe('open sign-up (BETA_MODE=off)', () => {
  it('needs no invitation code', async () => {
    const ctx = await createAuthTestApp();
    try {
      const res = await request(ctx.app.getHttpServer()).get('/api/auth/config').expect(200);
      expect(res.body.betaMode).toBe('off');
      await request(ctx.app.getHttpServer())
        .post('/api/auth/otp')
        .set('Origin', ORIGIN)
        .send({ ...LOCAL, purpose: 'signup', locale: 'fr' })
        .expect(200);
      // Without an invitation code, no welcome offer: the 14-day trial stays available.
      const sms = (await ctx.redis.client.get(devSmsKey(PHONE))) ?? '';
      const signup = await request(ctx.app.getHttpServer())
        .post('/api/auth/signup')
        .set('Origin', ORIGIN)
        .send({ ...LOCAL, ...PROFILE, code: /\d{6}/.exec(sms)?.[0] })
        .expect(200);
      expect(signup.body.welcomeOfferEndsAt).toBeNull();
      expect(ctx.prisma.subscriptions).toHaveLength(0);
      expect(ctx.prisma.users[0]?.trialUsedAt).toBeNull();
    } finally {
      await ctx.app.close();
    }
  });
});
