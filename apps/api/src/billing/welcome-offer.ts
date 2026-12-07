import type { Prisma } from '@integris/db';
import { WELCOME_OFFER_DAYS } from '@integris/shared';
import { latestRevisionId } from '../plans/plan-terms.js';

const DAY_MS = 86_400_000;

/**
 * Welcome offer of the closed beta (lot 1): an account created with an invitation code gets
 * WELCOME_OFFER_DAYS of STANDARD, in place of the 14-day trial (marked as used). It is a TRIALING
 * subscription: back to FREE at its end without grace, reminder 3 days before, a payment during
 * the offer starts at its end, never paused by a TEAM or BUSINESS seat. Written in the transaction
 * that creates the account; nothing is given while the STANDARD plan is inactive.
 */
export async function startWelcomeOffer(
  tx: Prisma.TransactionClient,
  userId: string,
  ip: string | null,
  now = new Date(),
): Promise<Date | null> {
  const plan = await tx.plan.findUnique({ where: { code: 'STANDARD' } });
  if (!plan?.isActive) return null;
  const end = new Date(now.getTime() + WELCOME_OFFER_DAYS * DAY_MS);
  const subscription = await tx.subscription.create({
    data: {
      planId: plan.id,
      userId,
      status: 'TRIALING',
      billingPeriod: 'MONTHLY',
      currentPeriodStart: now,
      currentPeriodEnd: end,
      trialEndsAt: end,
      welcomeOffer: true,
      planRevisionId: await latestRevisionId(tx, plan.id),
    },
  });
  await tx.user.update({ where: { id: userId }, data: { trialUsedAt: now } });
  // Given by the platform with the account, not an action of the user: no actor (as for the end of
  // a subscription), so a test account stays erasable.
  await tx.auditLog.create({
    data: {
      actorId: null,
      action: 'SUBSCRIPTION_WELCOME_OFFER_STARTED',
      targetType: 'Subscription',
      targetId: subscription.id,
      metadata: { planCode: 'STANDARD', endsAt: end.toISOString(), userId },
      ip,
    },
  });
  return end;
}
