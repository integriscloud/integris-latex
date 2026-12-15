import { planTermsOf, type PlanTerms } from '@integris/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BetaModule } from '../beta/beta.module.js';
import { NotificationQueue } from '../notifications/notification-queue.service.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { QuotaService } from '../projects/quota.service.js';
import { RedisService } from '../redis/redis.service.js';
import {
  type BillingTestApp,
  createBillingTestApp,
  TEST_ADMIN_REAUTH_HEADER,
} from '../test/billing-app.js';
import { TEST_USER_HEADER } from '../test/projects-app.js';
import { AdminModule } from './admin.module.js';

const DAY_MS = 86_400_000;
const ORIGIN = 'http://127.0.0.1:3000';

let t: BillingTestApp;
type Row = Record<string, unknown>;
let admin: Row;
let user: Row;

beforeAll(async () => {
  t = await createBillingTestApp({}, [AdminModule, BetaModule, OrganizationsModule, PlansModule]);
});

afterAll(async () => {
  await t.app.close();
});

beforeEach(() => {
  t.db.reset();
  t.db.addPlans();
  t.outbox.sms = [];
  t.outbox.mails = [];
  admin = t.db.addUser({
    displayName: 'Admin Integris',
    phone: '+22670000001',
    isSuperAdmin: true,
  });
  user = t.db.addUser({
    displayName: 'Awa Ouédraogo',
    phone: '+22670000002',
    email: 'awa@example.com',
    emailVerifiedAt: new Date(),
  });
});

const as = (who: Row, reauth = false) => {
  const headers = (req: request.Test) => {
    req.set(TEST_USER_HEADER, who.id as string).set('Origin', ORIGIN);
    if (reauth) req.set(TEST_ADMIN_REAUTH_HEADER, '1');
    return req;
  };
  const server = t.app.getHttpServer();
  return {
    get: (path: string) => headers(request(server).get(`/api${path}`)),
    post: (path: string, body: object = {}) =>
      headers(request(server).post(`/api${path}`)).send(body),
    put: (path: string, body: object) => headers(request(server).put(`/api${path}`)).send(body),
    patch: (path: string, body: object) => headers(request(server).patch(`/api${path}`)).send(body),
  };
};

const standardTerms = (): PlanTerms =>
  planTermsOf(
    t.db.rows('plan', { code: 'STANDARD' })[0] as unknown as Parameters<typeof planTermsOf>[0],
  );

describe('access', () => {
  it('hides the back-office from anyone but a super-administrator', async () => {
    const refused = await as(user).get('/admin/plans').expect(404);
    expect(refused.body.code).toBe('admin_not_found');
    await as(user, true)
      .put('/admin/plans/STANDARD', { terms: standardTerms(), reason: 'test' })
      .expect(404);
  });

  it('journals every consultation', async () => {
    const plans = (await as(admin).get('/admin/plans').expect(200)).body;
    expect(plans.map((plan: { code: string }) => plan.code)).toEqual([
      'FREE',
      'STANDARD',
      'TEAM',
      'BUSINESS',
    ]);
    expect(plans[1].version).toBe(1);
    const audit = t.db.rows('auditLog', { action: 'ADMIN_VIEWED', actorId: admin.id });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.targetId).toBe('/api/admin/plans');
  });

  it('needs a recent SMS code for sensitive actions', async () => {
    const terms = { ...standardTerms(), priceMonthlyXof: 2500 };
    const refused = await as(admin).put('/admin/plans/STANDARD', { terms, reason: 'Hausse' });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('admin_reauth_required');
    expect(t.db.rows('plan', { code: 'STANDARD' })[0]!.priceMonthlyXof).toBe(2000);

    await as(admin).post('/admin/reauth/otp', { locale: 'fr' }).expect(200);
    const code = /(\d{6})/.exec(t.outbox.sms.at(-1)!.text)![1]!;
    expect((await as(admin).post('/admin/reauth', { code: '000000' })).status).toBe(400);
    const ok = await as(admin).post('/admin/reauth', { code }).expect(200);
    expect(ok.body.reauthUntil).toBeGreaterThan(Date.now() / 1000);
    expect(
      t.db
        .rows('auditLog', { actorId: admin.id, targetType: 'BackOffice' })
        .map((row) => row.action),
    ).toEqual(['ADMIN_REAUTH_REQUESTED', 'ADMIN_REAUTH_CONFIRMED']);
    // A malformed id is a bad request, never a server error.
    await as(admin)
      .get(`/admin/users/${'x'.repeat(80)}`)
      .expect(400);
  });
});

describe('plans', () => {
  it('changes a price with a new version and its history, read by the public grid', async () => {
    const terms = { ...standardTerms(), priceMonthlyXof: 2500 };
    const history = (
      await as(admin, true)
        .put('/admin/plans/STANDARD', { terms, reason: 'Nouveau tarif' })
        .expect(200)
    ).body;
    expect(history[0]).toMatchObject({
      version: 2,
      reason: 'Nouveau tarif',
      changed: ['priceMonthlyXof'],
    });
    expect(history[0].changedBy).toBe('Admin Integris');
    expect(history[1].version).toBe(1);
    const audit = t.db.rows('auditLog', { action: 'ADMIN_PLAN_UPDATED' })[0]!;
    expect(audit.metadata).toMatchObject({
      code: 'STANDARD',
      version: 2,
      changes: { priceMonthlyXof: { from: 2000, to: 2500 } },
    });
    const grid = (await request(t.app.getHttpServer()).get('/api/plans').expect(200)).body;
    expect(grid.find((plan: { code: string }) => plan.code === 'STANDARD').priceMonthlyXof).toBe(
      2500,
    );
  });

  it('refuses terms that break the grid', async () => {
    const free = planTermsOf(t.db.rows('plan', { code: 'FREE' })[0] as never);
    const paidFree = await as(admin, true).put('/admin/plans/FREE', {
      terms: { ...free, priceMonthlyXof: 500 },
      reason: 'Erreur',
    });
    expect(paidFree.status).toBe(422);
    expect(paidFree.body.code).toBe('plan_terms_invalid');
    const seats = await as(admin, true).put('/admin/plans/STANDARD', {
      terms: { ...standardTerms(), maxSeats: 3 },
      reason: 'Erreur',
    });
    expect(seats.status).toBe(422);
    expect(t.db.rows('planRevision', { planId: 'STANDARD' })).toHaveLength(1);
  });

  it('applies a higher quota at once, a lower one at the next paid period, FREE at once', async () => {
    t.db.insert('subscription', {
      planId: 'STANDARD',
      userId: user.id,
      status: 'ACTIVE',
      billingPeriod: 'MONTHLY',
      currentPeriodStart: new Date(Date.now() - DAY_MS),
      currentPeriodEnd: new Date(Date.now() + 20 * DAY_MS),
      planRevisionId: 'rev1_STANDARD',
    });
    const free = t.db.addUser({ displayName: 'Free user' });
    await as(admin, true)
      .put('/admin/plans/STANDARD', {
        terms: { ...standardTerms(), maxCollaboratorsPerProject: 3, maxCompilesPerHour: 300 },
        reason: 'Grille 2027',
      })
      .expect(200);
    const freeTerms = planTermsOf(t.db.rows('plan', { code: 'FREE' })[0] as never);
    await as(admin, true)
      .put('/admin/plans/FREE', {
        terms: { ...freeTerms, maxProjects: 2 },
        reason: 'Gratuit réduit',
      })
      .expect(200);
    const quota = t.app.get(QuotaService);
    const paid = await quota.quotas(user.id as string);
    expect(paid.maxCollaborators).toBe(5);
    expect(paid.maxCompilesPerHour).toBe(300);
    expect((await quota.quotas(free.id as string)).maxProjects).toBe(2);
  });

  it('prices extra seats at the price of the current period, a new order at the new price', async () => {
    const organization = t.db.insert('organization', { type: 'TEAM', name: 'Labo' });
    t.db.insert('membership', { organizationId: organization.id, userId: user.id, role: 'OWNER' });
    const subscription = t.db.insert('subscription', {
      planId: 'TEAM',
      organizationId: organization.id,
      status: 'ACTIVE',
      billingPeriod: 'MONTHLY',
      seatCount: 2,
      currentPeriodStart: new Date(Date.now() - 10 * DAY_MS),
      currentPeriodEnd: new Date(Date.now() + 20 * DAY_MS),
      planRevisionId: 'rev1_TEAM',
    });
    const quote = (order: object) =>
      as(user).post('/billing/quote', { order, locale: 'fr' }).expect(200);
    const seats = { kind: 'SEATS', subscriptionId: subscription.id, seats: 1 };
    const newOrder = {
      kind: 'NEW',
      plan: 'TEAM',
      period: 'MONTHLY',
      seats: 2,
      organization: { name: 'Autre labo' },
    };
    const before = (await quote(seats)).body;
    expect((await quote(newOrder)).body.base).toBe(5000);
    const team = planTermsOf(t.db.rows('plan', { code: 'TEAM' })[0] as never);
    await as(admin, true)
      .put('/admin/plans/TEAM', { terms: { ...team, priceMonthlyXof: 3000 }, reason: 'Hausse' })
      .expect(200);
    expect((await quote(seats)).body.base).toBe(before.base);
    expect((await quote(newOrder)).body.base).toBe(6000);
  });
});

describe('credits and refunds', () => {
  it('adds credit and records refunds within the balance, telling the payer', async () => {
    await as(admin, true)
      .post(`/admin/users/${user.id}/credits`, { amountXof: 1000, note: 'Geste commercial' })
      .expect(201);
    expect(t.db.creditBalance(user.id as string)).toBe(1000);
    expect(t.db.rows('creditEntry', { reason: 'ADMIN_CREDIT' })[0]).toMatchObject({
      createdById: admin.id,
      note: 'Geste commercial',
    });
    const duplicate = t.db.insert('payment', {
      userId: user.id,
      purpose: 'NEW_SUBSCRIPTION',
      planCode: 'STANDARD',
      billingPeriod: 'MONTHLY',
      amountXof: 2000,
      breakdown: {},
      order: {},
      status: 'CREDITED',
    });
    t.db.insert('creditEntry', {
      userId: user.id,
      amountXof: 2000,
      reason: 'DUPLICATE_PAYMENT',
      paymentId: duplicate.id,
    });
    const tooMuch = await as(admin, true).post(`/admin/users/${user.id}/refunds`, {
      amountXof: 3500,
      note: 'Remboursement',
      reference: 'OM-123',
    });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.code).toBe('credit_insufficient');
    const partial = await as(admin, true).post(`/admin/users/${user.id}/refunds`, {
      amountXof: 500,
      note: 'Partiel',
      reference: 'OM-1',
      paymentId: duplicate.id,
    });
    expect(partial.body.code).toBe('refund_below_payment');
    const detail = (
      await as(admin, true)
        .post(`/admin/users/${user.id}/refunds`, {
          amountXof: 2000,
          note: 'Doublon remboursé',
          reference: 'OM-456',
          paymentId: duplicate.id,
        })
        .expect(201)
    ).body;
    expect(detail.creditBalance).toBe(1000);
    // Rows are copies again after a refused transaction (FakeBillingDb snapshot): read them anew.
    expect(t.db.rows('payment', { id: duplicate.id })[0]!.status).toBe('REFUNDED');
    expect(t.db.rows('auditLog', { action: 'ADMIN_CREDIT_REFUNDED' })[0]!.metadata).toMatchObject({
      amountXof: 2000,
      reference: 'OM-456',
    });
    // The payer is told in the application and by e-mail (whatever their preferences), no SMS.
    expect(
      t.db.rows('notification', { userId: user.id, channel: 'IN_APP' }).map((row) => row.type),
    ).toEqual(['CREDIT_ADDED', 'CREDIT_REFUNDED']);
    await t.app.get(NotificationQueue).flush();
    expect(t.outbox.mails.map((mail) => mail.to)).toEqual(['awa@example.com', 'awa@example.com']);
    expect(t.outbox.sms).toHaveLength(0);
  });

  it('never shows project contents in the user page', async () => {
    t.db.insert('project', { ownerId: user.id, name: 'Mémoire secret' });
    const detail = (await as(admin).get(`/admin/users/${user.id}`).expect(200)).body;
    expect(detail.usage.projects).toBe(1);
    expect(JSON.stringify(detail)).not.toContain('Mémoire secret');
  });
});

describe('BUSINESS pilot trials', () => {
  it('starts once per owner, extends up to 60 days, and is paid from its end', async () => {
    const started = (
      await as(admin, true)
        .post('/admin/business-trials', { ownerId: user.id, organizationName: 'Université pilote' })
        .expect(201)
    ).body;
    expect(started.seats).toEqual({ total: 10, used: 1 });
    expect(started.trial.extendableDays).toBe(30);
    const subscription = t.db.rows('subscription', { organizationId: started.organization.id })[0]!;
    expect(subscription).toMatchObject({
      status: 'TRIALING',
      seatCount: 10,
      planRevisionId: 'rev1_BUSINESS',
    });
    expect(t.db.rows('seat', { subscriptionId: subscription.id })).toHaveLength(10);
    expect(
      t.db.rows('notification', { userId: user.id, type: 'BUSINESS_TRIAL_STARTED' }),
    ).toHaveLength(1);

    const again = await as(admin, true).post('/admin/business-trials', {
      ownerId: user.id,
      organizationName: 'Deuxième',
    });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('business_trial_used');

    const extend = (days: number) =>
      as(admin, true).post(`/admin/organizations/${started.organization.id}/trial-extension`, {
        days,
        reason: 'Bon de commande en attente',
      });
    expect((await extend(20)).body.trial.extendableDays).toBe(10);
    const tooLong = await extend(15);
    expect(tooLong.status).toBe(409);
    expect(tooLong.body.code).toBe('business_trial_limit');
    await extend(10).expect(201);
    expect(t.db.rows('auditLog', { action: 'ADMIN_BUSINESS_TRIAL_EXTENDED' })).toHaveLength(2);

    // The owner pays during the trial: the paid period starts at its end.
    const quote = (
      await as(user)
        .post('/billing/quote', {
          order: {
            kind: 'RENEW',
            subscriptionId: subscription.id,
            plan: 'BUSINESS',
            period: 'YEARLY',
            seats: 10,
          },
          locale: 'fr',
        })
        .expect(200)
    ).body;
    const trial = t.db.rows('subscription', { id: subscription.id })[0]!;
    expect(new Date(quote.periodStart)).toEqual(trial.currentPeriodEnd);
  });

  it('sets the city of a BUSINESS after an SMS code, with an audit entry', async () => {
    const started = (
      await as(admin, true)
        .post('/admin/business-trials', { ownerId: user.id, organizationName: 'Université pilote' })
        .expect(201)
    ).body;
    const path = `/admin/organizations/${started.organization.id}/city`;
    expect(started.organization.city).toBeNull();
    expect((await as(admin).patch(path, { city: 'Ouagadougou' })).body.code).toBe(
      'admin_reauth_required',
    );
    // Hidden from anyone else, as the whole back-office.
    expect((await as(user, true).patch(path, { city: 'Ouagadougou' })).status).toBe(404);
    const detail = (await as(admin, true).patch(path, { city: ' Ouagadougou ' }).expect(200)).body;
    expect(detail.organization.city).toBe('Ouagadougou');
    const entry = t.db.rows('auditLog', { action: 'ADMIN_ORG_CITY_CHANGED' });
    expect(entry).toHaveLength(1);
    expect(entry[0]).toMatchObject({ actorId: admin.id, targetId: started.organization.id });
    expect(entry[0]!.metadata).toEqual({ from: null, to: 'Ouagadougou' });
    expect(
      (await as(admin, true).patch('/admin/organizations/nope/city', { city: 'Bobo' })).body.code,
    ).toBe('organization_not_found');
  });

  it('reminds the owner and the admins 7 and 3 days before the end', async () => {
    const started = (
      await as(admin, true)
        .post('/admin/business-trials', { ownerId: user.id, organizationName: 'Université pilote' })
        .expect(201)
    ).body;
    const { BillingScheduler } = await import('../billing/billing-scheduler.service.js');
    const scheduler = t.app.get(BillingScheduler);
    const end = new Date(started.organization.subscription.currentPeriodEnd).getTime();
    expect(await scheduler.businessTrialReminders(new Date(end - 8 * DAY_MS))).toBe(0);
    expect(await scheduler.businessTrialReminders(new Date(end - 6 * DAY_MS))).toBe(1);
    expect(await scheduler.businessTrialReminders(new Date(end - 5 * DAY_MS))).toBe(0);
    expect(await scheduler.businessTrialReminders(new Date(end - 2 * DAY_MS))).toBe(1);
    await t.app.get(NotificationQueue).flush();
    expect(t.outbox.sms.map((sms) => sms.to)).toEqual(['+22670000002', '+22670000002']);
    expect(t.outbox.sms[0]!.text).not.toContain('Université pilote');
  });
});

describe('promo codes', () => {
  it('creates codes, locks their terms after use and keeps the count', async () => {
    const created = (
      await as(admin, true)
        .post('/admin/promo-codes', {
          code: 'rentree-2027',
          percentOff: 20,
          planCodes: ['STANDARD'],
          validUntil: new Date(Date.now() + 30 * DAY_MS).toISOString(),
          maxRedemptions: 100,
        })
        .expect(201)
    ).body;
    expect(created[0]).toMatchObject({ code: 'RENTREE-2027', percentOff: 20, redemptionCount: 0 });
    const twice = await as(admin, true).post('/admin/promo-codes', {
      code: 'RENTREE-2027',
      percentOff: 10,
      planCodes: [],
      validUntil: null,
      maxRedemptions: null,
    });
    expect(twice.body.code).toBe('promo_code_taken');
    const promo = t.db.rows('promoCode')[0]!;
    promo.redemptionCount = 3;
    const locked = await as(admin, true).patch(`/admin/promo-codes/${promo.id}`, {
      percentOff: 50,
    });
    expect(locked.body.code).toBe('promo_locked');
    const below = await as(admin, true).patch(`/admin/promo-codes/${promo.id}`, {
      maxRedemptions: 2,
    });
    expect(below.body.code).toBe('promo_max_below_used');
    await as(admin, true).patch(`/admin/promo-codes/${promo.id}`, { isActive: false }).expect(200);
    expect(t.db.rows('promoCode', { id: promo.id })[0]!.isActive).toBe(false);
  });
});

describe('closed beta (step 15)', () => {
  it('creates invitation codes, keeps the ceiling above the uses and journals changes', async () => {
    await as(admin)
      .post('/admin/beta-invitations', { code: 'X-1', maxUses: 1, validUntil: null })
      .expect(403);
    const created = (
      await as(admin, true)
        .post('/admin/beta-invitations', {
          code: 'univ-ouaga',
          maxUses: 50,
          validUntil: null,
          note: 'Université pilote',
        })
        .expect(201)
    ).body;
    expect(created[0]).toMatchObject({ code: 'UNIV-OUAGA', maxUses: 50, useCount: 0 });
    const twice = await as(admin, true).post('/admin/beta-invitations', {
      code: 'UNIV-OUAGA',
      maxUses: null,
      validUntil: null,
    });
    expect(twice.body.code).toBe('beta_invitation_code_taken');
    const invitation = t.db.rows('betaInvitation')[0]!;
    invitation.useCount = 10;
    const below = await as(admin, true).patch(`/admin/beta-invitations/${invitation.id}`, {
      maxUses: 9,
    });
    expect(below.body.code).toBe('beta_invitation_max_below_used');
    await as(admin, true)
      .patch(`/admin/beta-invitations/${invitation.id}`, { isActive: false })
      .expect(200);
    expect(t.db.rows('betaInvitation', { id: invitation.id })[0]!.isActive).toBe(false);
    const actions = t.db.rows('auditLog').map((row) => row.action);
    expect(actions).toContain('ADMIN_BETA_INVITE_CREATED');
    expect(actions).toContain('ADMIN_BETA_INVITE_UPDATED');
    await as(user).get('/admin/beta-invitations').expect(404);
  });

  it('records a problem report without query, fragment nor project content', async () => {
    await as(user)
      .post('/beta/reports', {
        path: '/fr/invite?x=1#invite=secret-token',
        message: '  Le PDF ne s’affiche pas  ',
        locale: 'fr',
        viewport: '390x844',
      })
      .set('User-Agent', 'Mozilla/5.0 (Linux; Android 14)')
      .expect(204);
    expect(t.db.rows('problemReport')[0]).toMatchObject({
      userId: user.id,
      path: '/fr/invite',
      message: 'Le PDF ne s’affiche pas',
      userAgent: 'Mozilla/5.0 (Linux; Android 14)',
      viewport: '390x844',
    });
    await as(user)
      .post('/beta/reports', { path: '/fr', message: '', locale: 'fr', viewport: '1x1' })
      .expect(400);
    await request(t.app.getHttpServer())
      .post('/api/beta/reports')
      .set('Origin', ORIGIN)
      .send({ path: '/fr', message: 'x', locale: 'fr', viewport: '1x1' })
      .expect(403);
    expect(t.db.rows('problemReport')).toHaveLength(1);
  });

  it('lists problem reports and marks them handled', async () => {
    const report = t.db.insert('problemReport', {
      userId: user.id,
      path: '/fr/app/projects',
      userAgent: 'Mozilla/5.0',
      locale: 'fr',
      viewport: '390x844',
      message: 'La compilation ne démarre pas',
    });
    const listed = (await as(admin).get('/admin/problem-reports').expect(200)).body;
    expect(listed[0]).toMatchObject({
      status: 'NEW',
      message: 'La compilation ne démarre pas',
      user: { displayName: 'Awa Ouédraogo' },
    });
    await as(admin)
      .patch(`/admin/problem-reports/${report.id as string}`, { status: 'HANDLED' })
      .expect(403);
    const handled = (
      await as(admin, true)
        .patch(`/admin/problem-reports/${report.id as string}`, { status: 'HANDLED' })
        .expect(200)
    ).body;
    expect(handled[0]).toMatchObject({ status: 'HANDLED' });
    expect(handled[0].handledAt).not.toBeNull();
    const missing = await as(admin, true).patch('/admin/problem-reports/nope', {
      status: 'HANDLED',
    });
    expect(missing.body.code).toBe('problem_report_not_found');
  });
});

describe('statistics', () => {
  it('counts accounts, paying accounts, revenue and compilations', async () => {
    t.db.insert('subscription', {
      planId: 'STANDARD',
      userId: user.id,
      status: 'ACTIVE',
      billingPeriod: 'MONTHLY',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 20 * DAY_MS),
    });
    t.db.insert('payment', {
      userId: user.id,
      purpose: 'NEW_SUBSCRIPTION',
      planCode: 'STANDARD',
      billingPeriod: 'MONTHLY',
      amountXof: 2000,
      breakdown: {},
      order: {},
      status: 'SUCCEEDED',
      verifiedAt: new Date(),
    });
    t.db.insert('creditEntry', { userId: user.id, amountXof: -500, reason: 'REFUNDED' });
    const stats = (await as(admin).get('/admin/stats').expect(200)).body;
    expect(stats.totals).toMatchObject({ users: 2, payingUsers: 1, revenueXof: 1500 });
    expect(stats.months).toHaveLength(12);
    expect(stats.months.at(-1)).toMatchObject({ signups: 2, revenueXof: 1500 });
  });
});

describe('waiting list ("Demander un accès")', () => {
  const join = (body: object) =>
    request(t.app.getHttpServer()).post('/api/beta/waitlist').set('Origin', ORIGIN).send(body);
  const entry = {
    phone: '70 11 22 33',
    dialCode: '226',
    firstName: 'Mariam',
    email: 'Mariam@Example.com',
    profile: 'STUDENT',
    institution: 'Université test',
    consent: true,
    locale: 'fr',
  };

  beforeEach(async () => {
    await t.app.get(RedisService).client.flushdb();
  });

  it('keeps one row per number, without saying whether it was there', async () => {
    await join(entry).expect(204);
    await join({ ...entry, phone: '+226 70 11 22 33', firstName: 'Autre' }).expect(204);
    const rows = t.db.rows('waitlistEntry');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      phone: '+22670112233',
      firstName: 'Mariam',
      email: 'mariam@example.com',
      profile: 'STUDENT',
      locale: 'fr',
    });
    expect(rows[0]!.consentAt).toBeInstanceOf(Date);
    // Nothing is sent.
    expect(t.outbox.sms).toHaveLength(0);
    expect(t.outbox.mails).toHaveLength(0);
  });

  it('answers a robot like everyone, and stores nothing', async () => {
    await join({ ...entry, website: 'https://spam.example' }).expect(204);
    expect(t.db.rows('waitlistEntry')).toHaveLength(0);
  });

  it('checks the request on the server', async () => {
    await join({ ...entry, consent: false }).expect(400);
    await join({ ...entry, profile: 'ADMIN' }).expect(400);
    await join({ ...entry, email: 'pas-une-adresse' }).expect(400);
    await join({ ...entry, firstName: 'a\nb' }).expect(400);
    const foreign = await join({ ...entry, dialCode: '1', phone: '2025550123' }).expect(400);
    expect(foreign.body.code).toBe('country_not_allowed');
    const invalid = await join({ ...entry, phone: '1234' }).expect(400);
    expect(invalid.body.code).toBe('invalid_phone');
    expect(t.db.rows('waitlistEntry')).toHaveLength(0);
  });

  it('limits requests per number and per address', async () => {
    for (let i = 0; i < 3; i += 1) await join(entry).expect(204);
    const number = await join(entry).expect(429);
    expect(number.body.code).toBe('rate_limited');
    for (let i = 0; i < 6; i += 1) {
      await join({ ...entry, phone: `70 00 00 ${String(10 + i)}` }).expect(204);
    }
    const address = await join({ ...entry, phone: '70 00 00 99' }).expect(429);
    expect(address.body.retryAfter).toBeGreaterThan(0);
  });

  it('lists, exports and invites with a one-use code, in the back-office only', async () => {
    await join(entry).expect(204);
    await join({ ...entry, phone: '70 44 55 66', profile: 'TEACHER', email: '' }).expect(204);
    await as(user).get('/admin/waitlist').expect(404);

    const all = (await as(admin).get('/admin/waitlist').expect(200)).body;
    expect(all.total).toBe(2);
    const teachers = (await as(admin).get('/admin/waitlist?profile=TEACHER').expect(200)).body;
    expect(teachers.entries.map((row: Row) => row.phone)).toEqual(['+22670445566']);
    expect(teachers.entries[0].email).toBeNull();

    await as(admin).get('/admin/waitlist/export').expect(403);
    const exported = (await as(admin, true).get('/admin/waitlist/export').expect(200)).body;
    expect(exported.entries).toHaveLength(2);

    const id = teachers.entries[0].id as string;
    await as(admin).post(`/admin/waitlist/${id}/invite`).expect(403);
    const invited = (await as(admin, true).post(`/admin/waitlist/${id}/invite`).expect(201)).body;
    expect(invited.inviteCode).toMatch(/^WL-[2-9A-HJKMNP-TV-Z]{8}$/);
    expect(invited.invitedAt).not.toBeNull();
    const code = t.db.rows('betaInvitation', { code: invited.inviteCode })[0]!;
    expect(code).toMatchObject({ maxUses: 1, useCount: 0, isActive: true, validUntil: null });
    // Asked again: the same code, no second one.
    const again = (await as(admin, true).post(`/admin/waitlist/${id}/invite`).expect(201)).body;
    expect(again.inviteCode).toBe(invited.inviteCode);
    expect(t.db.rows('betaInvitation')).toHaveLength(1);
    expect(t.db.rows('auditLog', { action: 'ADMIN_WAITLIST_INVITED' })).toHaveLength(1);
    const missing = await as(admin, true).post('/admin/waitlist/nope/invite').expect(404);
    expect(missing.body.code).toBe('waitlist_entry_not_found');
  });
});
